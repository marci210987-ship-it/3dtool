import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { Zeichnen } from "./zeichenblatt";
import { bereinigenFein, masseSetzen, neuesTeil, skalierenForm, skalierungFehler, type Eigenteil, type Form } from "./zeichnen";

afterEach(() => cleanup());

let letzterStand: Eigenteil[] = [];
function Huelle({ start }: { start: Eigenteil[] }) {
  const [teile, setTeile] = useState<Eigenteil[]>(start);
  letzterStand = teile;
  return <Zeichnen teile={teile} onChange={setTeile} fehler={[]} />;
}

function teilMit(form: Form): Eigenteil {
  return { ...neuesTeil([]), hoehe_mm: 10, formen: [form] };
}

async function waehleForm(benutzer: ReturnType<typeof userEvent.setup>) {
  const knopf = screen.getByTestId("formliste").querySelector("li button") as HTMLButtonElement;
  await benutzer.click(knopf);
}

async function tippe(benutzer: ReturnType<typeof userEvent.setup>, testid: string, text: string) {
  const feld = screen.getByTestId(testid) as HTMLInputElement;
  await benutzer.click(feld);
  await benutzer.clear(feld);
  await benutzer.type(feld, text);
  await benutzer.tab();
}

const FAELLE: Array<{ name: string; form: Form; feld: string; lies: (f: Form) => number; faktor: number }> = [
  { name: "Zylinder", form: { typ: "kreis", x: 10, y: 10, r: 3, h_mm: 5, loch: false }, feld: "form-durchmesser", lies: (f) => (f as { r: number }).r, faktor: 0.5 },
  { name: "Bohrung", form: { typ: "kreis", x: 10, y: 10, r: 3, loch: true }, feld: "form-durchmesser", lies: (f) => (f as { r: number }).r, faktor: 0.5 },
  { name: "Kugel", form: { typ: "kugel", x: 10, y: 10, r: 3, loch: false }, feld: "form-durchmesser", lies: (f) => (f as { r: number }).r, faktor: 0.5 },
  { name: "Kegel (unten)", form: { typ: "kegel", x: 10, y: 10, r: 3, r2: 1, h_mm: 5, loch: false }, feld: "form-durchmesser", lies: (f) => (f as { r: number }).r, faktor: 0.5 },
  { name: "Ellipse (x)", form: { typ: "ellipse", x: 10, y: 10, rx: 3, ry: 2, h_mm: 5, loch: false }, feld: "form-rx", lies: (f) => (f as { rx: number }).rx, faktor: 0.5 },
  { name: "Ellipse (y)", form: { typ: "ellipse", x: 10, y: 10, rx: 3, ry: 2, h_mm: 5, loch: false }, feld: "form-ry", lies: (f) => (f as { ry: number }).ry, faktor: 0.5 },
];

describe("QA-FINAL-001: Durchmesser und Radius bleiben maßtreu", () => {
  for (const fall of FAELLE) {
    it(`${fall.name}: gültige Durchmesser werden exakt als halber Radius gespeichert`, async () => {
      const benutzer = userEvent.setup();
      render(<Huelle start={[teilMit(fall.form)]} />);
      await waehleForm(benutzer);
      for (const [text, radius] of [["0,05", 0.025], ["0,051", 0.0255], ["0,1", 0.05], ["0,4", 0.2], ["12,34", 6.17]] as const) {
        await tippe(benutzer, fall.feld, text);
        expect(fall.lies(letzterStand[0].formen[0]), `Ø ${text}`).toBeCloseTo(radius, 9);
        expect(screen.getByTestId(fall.feld).getAttribute("aria-invalid")).toBeNull();
      }
    });

    it(`${fall.name}: 0,049 mm wird abgewiesen, das letzte gültige Maß bleibt`, async () => {
      const benutzer = userEvent.setup();
      render(<Huelle start={[teilMit(fall.form)]} />);
      await waehleForm(benutzer);
      const vorher = fall.lies(letzterStand[0].formen[0]);
      await tippe(benutzer, fall.feld, "0,049");
      expect(fall.lies(letzterStand[0].formen[0])).toBe(vorher);
      expect(screen.getByTestId(fall.feld).getAttribute("aria-invalid")).toBe("true");
      expect(screen.getByRole("alert").textContent).toMatch(/0,05 mm/);
    });
  }

  it("Kegelspitze (oberer Durchmesser 0) bleibt gültig, 0,05 mm oben wird exakt übernommen", async () => {
    const benutzer = userEvent.setup();
    render(<Huelle start={[teilMit({ typ: "kegel", x: 10, y: 10, r: 3, r2: 1, h_mm: 5, loch: false })]} />);
    await waehleForm(benutzer);
    await tippe(benutzer, "form-durchmesser-oben", "0");
    expect((letzterStand[0].formen[0] as { r2: number }).r2).toBe(0);
    await tippe(benutzer, "form-durchmesser-oben", "0,05");
    expect((letzterStand[0].formen[0] as { r2: number }).r2).toBeCloseTo(0.025, 9);
    // B2-01: Ø 0,051 mm bleibt unverändert, Ø 0,049 mm wird abgewiesen und das letzte gültige Maß bleibt
    await tippe(benutzer, "form-durchmesser-oben", "0,051");
    expect((letzterStand[0].formen[0] as { r2: number }).r2).toBeCloseTo(0.0255, 9);
    await tippe(benutzer, "form-durchmesser-oben", "0,049");
    expect((letzterStand[0].formen[0] as { r2: number }).r2).toBeCloseTo(0.0255, 9);
    expect(screen.getByTestId("form-durchmesser-oben").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("alert").textContent).toMatch(/0 \(Spitze\) oder mindestens 0,05 mm/);
  });

  it("Skalieren eines Kegels: Spitze bleibt, ein oberer Durchmesser unter 0,05 mm wird gemeldet", () => {
    const kegel: Form = { typ: "kegel", x: 0, y: 0, r: 2, r2: 0.04, h_mm: 5, loch: false };
    expect(skalierungFehler(kegel, 0.5)).toMatch(/Skalieren nicht möglich/);
    expect(skalierungFehler({ ...kegel, r2: 0 }, 0.025)).toBeNull();
    expect(skalierungFehler(kegel, 1)).toBeNull();
  });

  it("Maßeingabe im Blatt (masseSetzen) rundet nicht auf 0,001 mm", () => {
    const kreis: Form = { typ: "kreis", x: 0, y: 0, r: 3, loch: false };
    expect((masseSetzen(kreis, "d", "0,051") as { r: number }).r).toBeCloseTo(0.0255, 9);
    expect(masseSetzen(kreis, "d", "0,049")).toBeNull();
    const rechteck: Form = { typ: "rechteck", x: 0, y: 0, b: 10, t: 5, loch: false };
    expect((masseSetzen(rechteck, "b", "0,0505") as { b: number }).b).toBeCloseTo(0.0505, 9);
    expect(masseSetzen(rechteck, "b", "0,0499")).toBeNull();
  });

  it("Skalieren klemmt nie still: gültige Ergebnisse exakt, zu kleine werden gemeldet", () => {
    const kreis: Form = { typ: "kreis", x: 0, y: 0, r: 0.0505, loch: false };
    expect(skalierungFehler(kreis, 0.4)).toMatch(/Skalieren nicht möglich/);
    expect(skalierungFehler(kreis, 1)).toBeNull();
    expect((skalierenForm(kreis, 1.5) as { r: number }).r).toBeCloseTo(0.07575, 9);
    const rechteck: Form = { typ: "rechteck", x: 0, y: 0, b: 0.2, t: 8, loch: false };
    expect(skalierungFehler(rechteck, 0.25)).toBeNull();
    expect((skalierenForm(rechteck, 0.25) as { b: number }).b).toBeCloseTo(0.05, 9);
    expect(skalierungFehler(rechteck, 0.24)).not.toBeNull();
    const kegel: Form = { typ: "kegel", x: 0, y: 0, r: 2, r2: 0, h_mm: 5, loch: false };
    expect(skalierungFehler(kegel, 0.025)).toBeNull();
    expect((skalierenForm(kegel, 0.025) as { r2: number }).r2).toBe(0);
    expect(bereinigenFein(0.1 + 0.2)).toBe(0.3);
  });

  it("Skalier-Knopf meldet statt still zu klemmen und ändert die Form nicht", async () => {
    const benutzer = userEvent.setup();
    render(<Huelle start={[teilMit({ typ: "kreis", x: 10, y: 10, r: 0.03, h_mm: 5, loch: false })]} />);
    await waehleForm(benutzer);
    await benutzer.click(screen.getByTestId("skalieren-050"));
    expect(screen.getByTestId("skalieren-meldung").textContent).toMatch(/Skalieren nicht möglich/);
    expect((letzterStand[0].formen[0] as { r: number }).r).toBe(0.03);
    await benutzer.click(screen.getByTestId("skalieren-150"));
    expect((letzterStand[0].formen[0] as { r: number }).r).toBeCloseTo(0.045, 9);
    expect(screen.queryByTestId("skalieren-meldung")).toBeNull();
  });

  it("B3-03: Bestandsmaße (Kegelstumpf oben Ø 0,025 mm) bleiben beim Bearbeiten anderer Eigenschaften, Duplizieren und Undo/Redo erhalten", async () => {
    const benutzer = userEvent.setup();
    render(<Huelle start={[teilMit({ typ: "kegel", x: 10, y: 10, r: 3, r2: 0.0125, h_mm: 10, loch: false })]} />);
    await waehleForm(benutzer);
    // Anzeige: das Bestandsmaß erscheint unverändert, ohne Fehlermarkierung
    const oben = screen.getByTestId("form-durchmesser-oben") as HTMLInputElement;
    expect(oben.value).toBe("0.025");
    expect(oben.getAttribute("aria-invalid")).toBeNull();
    // andere Eigenschaft ändern
    await tippe(benutzer, "form-h", "7,5");
    const kegel = () => letzterStand[0].formen[0] as { r: number; r2: number; h_mm: number };
    expect([kegel().r, kegel().r2, kegel().h_mm]).toEqual([3, 0.0125, 7.5]);
    // Duplizieren
    await benutzer.click(screen.getByTestId("werkzeug-duplizieren"));
    expect(letzterStand[0].formen.length).toBeGreaterThanOrEqual(2);
    for (const f of letzterStand[0].formen) expect([(f as { r: number }).r, (f as { r2: number }).r2]).toEqual([3, 0.0125]);
    // Undo / Redo
    await benutzer.click(screen.getByTestId("rueckgaengig"));
    await benutzer.click(screen.getByTestId("wiederholen"));
    for (const f of letzterStand[0].formen) expect((f as { r2: number }).r2).toBe(0.0125);
    // Ein neuer Wert für dieses Maß unterliegt dagegen der aktuellen Grenze
    await benutzer.click(screen.getByTestId("formliste").querySelector("li button") as HTMLButtonElement);
    await tippe(benutzer, "form-durchmesser-oben", "0,03");
    expect(screen.getByTestId("form-durchmesser-oben").getAttribute("aria-invalid")).toBe("true");
    expect((letzterStand[0].formen[0] as { r2: number }).r2).toBe(0.0125);
  });
});
