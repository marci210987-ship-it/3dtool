import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { Zeichnen } from "./zeichenblatt";
import { neuesTeil, type Eigenteil, type Form } from "./zeichnen";

afterEach(cleanup);

const platte: Form = { typ: "rechteck", x: 0, y: 0, b: 60, t: 40, loch: false };
const loch: Form = { typ: "kreis", x: 30, y: 20, r: 3, loch: true };

function Huelle({ start }: { start: Eigenteil[] }) {
  const [teile, setTeile] = useState<Eigenteil[]>(start);
  return (
    <>
      <Zeichnen teile={teile} onChange={setTeile} fehler={[]} />
      <output data-testid="stand">{JSON.stringify(teile[0])}</output>
    </>
  );
}
const stand = (): Eigenteil => JSON.parse(screen.getByTestId("stand").textContent ?? "{}");
const startTeil = (formen: Form[]): Eigenteil => ({ ...neuesTeil([]), hoehe_mm: 10, formen });

async function rendere(benutzer: ReturnType<typeof userEvent.setup>, start: Eigenteil[]) {
  render(<Huelle start={start} />);
  // Das Werkzeug „Drehen“ (Taste R) in der Werkzeugleiste
  await benutzer.click(screen.getByTestId("werkzeug-drehen"));
}

async function formWaehlen(benutzer: ReturnType<typeof userEvent.setup>, index: number) {
  const liste = screen.getByTestId("formliste");
  const eintraege = Array.from(liste.querySelectorAll(":scope > li"));
  await benutzer.click(within(eintraege[index] as HTMLElement).getAllByRole("button")[0]);
}
async function schreibe(benutzer: ReturnType<typeof userEvent.setup>, testid: string, wert: string) {
  const feld = screen.getByTestId(testid) as HTMLInputElement;
  await benutzer.clear(feld);
  await benutzer.type(feld, wert);
}

describe("Werkzeug Drehen", () => {
  it("ohne Auswahl ist nur das ganze Teil drehbar", async () => {
    const benutzer = userEvent.setup();
    await rendere(benutzer, [startTeil([platte])]);
    expect((screen.getByTestId("dreh-oeffnen") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("dreh-oeffnen-teil") as HTMLButtonElement).disabled).toBe(false);
  });

  it("Ablauf: Form wählen, Achse, Drehpunkt, Winkel, bestätigen; Rückgängig und Wiederholen", async () => {
    const benutzer = userEvent.setup();
    await rendere(benutzer, [startTeil([platte])]);
    await formWaehlen(benutzer, 0);
    await benutzer.click(screen.getByTestId("dreh-oeffnen"));
    expect(screen.getByTestId("dreh-ziel").textContent).toBe("Form 1");
    // Vorschau wirkt erst nach Bestätigung: das Teil ist noch unverändert
    await schreibe(benutzer, "dreh-z", "-12,5");
    expect(stand().formen[0]).toEqual(platte);
    await benutzer.click(screen.getByTestId("dreh-anwenden"));
    const gedreht = stand().formen[0] as Form;
    expect(gedreht.dreh3d?.schritte).toEqual([{ art: "euler", x: 0, y: 0, z: -12.5, drehpunkt: "mitte" }]);
    // Panel schließt nach dem Bestätigen
    expect(screen.queryByTestId("dreh-panel")).toBeNull();
    // Rückgängig stellt die ungedrehte Form her, Wiederholen die gedrehte
    await benutzer.click(screen.getByTestId("rueckgaengig"));
    expect(stand().formen[0].dreh3d).toBeUndefined();
    await benutzer.click(screen.getByTestId("wiederholen"));
    expect(stand().formen[0].dreh3d?.schritte).toHaveLength(1);
  });

  it("Abbrechen verwirft den Entwurf, ohne das Teil zu ändern", async () => {
    const benutzer = userEvent.setup();
    await rendere(benutzer, [startTeil([platte])]);
    await formWaehlen(benutzer, 0);
    await benutzer.click(screen.getByTestId("dreh-oeffnen"));
    await schreibe(benutzer, "dreh-x", "45");
    expect((screen.getByTestId("dreh-anwenden") as HTMLButtonElement).disabled).toBe(false);
    await benutzer.click(screen.getByTestId("dreh-abbrechen"));
    expect(screen.queryByTestId("dreh-panel")).toBeNull();
    expect(stand().formen[0]).toEqual(platte);
    // Nach erneutem Öffnen startet der Entwurf wieder bei 0
    await benutzer.click(screen.getByTestId("dreh-oeffnen"));
    expect((screen.getByTestId("dreh-x") as HTMLInputElement).value).toBe("0");
    expect((screen.getByTestId("dreh-anwenden") as HTMLButtonElement).disabled).toBe(true);
  });

  it("Auswahlwechsel verwirft den Entwurf", async () => {
    const benutzer = userEvent.setup();
    await rendere(benutzer, [startTeil([platte, { typ: "rechteck", x: 70, y: 0, b: 10, t: 10, loch: false }])]);
    await formWaehlen(benutzer, 0);
    await benutzer.click(screen.getByTestId("dreh-oeffnen"));
    await schreibe(benutzer, "dreh-y", "30");
    await formWaehlen(benutzer, 1);
    expect(screen.queryByTestId("dreh-panel")).toBeNull();
    expect(stand().formen[0].dreh3d).toBeUndefined();
  });

  it("relative Drehungen summieren sich, absolute setzen den Wert", async () => {
    const benutzer = userEvent.setup();
    await rendere(benutzer, [startTeil([platte])]);
    await formWaehlen(benutzer, 0);
    for (let i = 0; i < 2; i++) {
      await benutzer.click(screen.getByTestId("dreh-oeffnen"));
      await schreibe(benutzer, "dreh-z", "30");
      await benutzer.click(screen.getByTestId("dreh-anwenden"));
    }
    expect(stand().formen[0].dreh3d?.schritte).toHaveLength(2);
    // Absolut: ersetzt beide Schritte durch einen, zeigt zunächst den Zustand „zusammengesetzt“
    await benutzer.click(screen.getByTestId("dreh-oeffnen"));
    expect(screen.getByTestId("dreh-aktuell").textContent).toMatch(/zusammengesetzt aus 2 Schritten/);
    await benutzer.click(screen.getByTestId("dreh-modus-absolut"));
    await schreibe(benutzer, "dreh-z", "45");
    await benutzer.click(screen.getByTestId("dreh-anwenden"));
    expect(stand().formen[0].dreh3d?.schritte).toEqual([{ art: "euler", x: 0, y: 0, z: 45, drehpunkt: "mitte" }]);
    // Absolut mit gleichem Wert noch einmal: keine Änderung der Daten (keine Mehrfachanwendung)
    const vorher = JSON.stringify(stand());
    await benutzer.click(screen.getByTestId("dreh-oeffnen"));
    expect((screen.getByTestId("dreh-aktuell").textContent ?? "")).toMatch(/Z 45°/);
    expect((screen.getByTestId("dreh-z") as HTMLInputElement).value).toBe("0"); // relativ startet immer bei 0
    await benutzer.click(screen.getByTestId("dreh-modus-absolut"));
    expect((screen.getByTestId("dreh-z") as HTMLInputElement).value).toBe("45"); // absolut zeigt den Ausgangswert
    await benutzer.click(screen.getByTestId("dreh-anwenden"));
    expect(JSON.stringify(stand())).toBe(vorher);
  });

  it("Zurücksetzen entfernt die Drehung und ist rückgängig zu machen", async () => {
    const benutzer = userEvent.setup();
    await rendere(benutzer, [startTeil([{ ...platte, dreh3d: { schritte: [{ art: "euler", x: 10, y: 0, z: 0, drehpunkt: "mitte" }] } } as Form])]);
    await formWaehlen(benutzer, 0);
    await benutzer.click(screen.getByTestId("dreh-oeffnen"));
    await benutzer.click(screen.getByTestId("dreh-zuruecksetzen"));
    expect(stand().formen[0].dreh3d).toBeUndefined();
    await benutzer.click(screen.getByTestId("rueckgaengig"));
    expect(stand().formen[0].dreh3d?.schritte).toHaveLength(1);
  });

  it("freier Drehpunkt, Ursprung und Kante werden gespeichert", async () => {
    const benutzer = userEvent.setup();
    await rendere(benutzer, [startTeil([platte])]);
    await formWaehlen(benutzer, 0);
    await benutzer.click(screen.getByTestId("dreh-oeffnen"));
    await benutzer.selectOptions(screen.getByTestId("dreh-punkt-art"), "punkt");
    await schreibe(benutzer, "dreh-p-x", "10");
    await schreibe(benutzer, "dreh-p-y", "5");
    await schreibe(benutzer, "dreh-p-z", "2,5");
    await schreibe(benutzer, "dreh-x", "90");
    await benutzer.click(screen.getByTestId("dreh-anwenden"));
    expect(stand().formen[0].dreh3d?.schritte[0]).toEqual({ art: "euler", x: 90, y: 0, z: 0, drehpunkt: "punkt", p: [10, 5, 2.5] });

    await benutzer.click(screen.getByTestId("dreh-oeffnen"));
    await benutzer.selectOptions(screen.getByTestId("dreh-punkt-art"), "ursprung");
    await schreibe(benutzer, "dreh-z", "15");
    await benutzer.click(screen.getByTestId("dreh-anwenden"));
    expect(stand().formen[0].dreh3d?.schritte[1]).toMatchObject({ drehpunkt: "ursprung", z: 15 });

    await benutzer.click(screen.getByTestId("dreh-oeffnen"));
    await benutzer.click(screen.getByTestId("dreh-achse-kante"));
    await benutzer.selectOptions(screen.getByTestId("dreh-kante"), screen.getByRole("option", { name: "Unterkante vorne" }));
    await schreibe(benutzer, "dreh-w", "-20");
    await benutzer.click(screen.getByTestId("dreh-anwenden"));
    const k = stand().formen[0].dreh3d!.schritte[2];
    expect(k).toMatchObject({ art: "achse", w: -20 });
  });

  it("ungültige Eingabe wird markiert und nicht übernommen", async () => {
    const benutzer = userEvent.setup();
    await rendere(benutzer, [startTeil([platte])]);
    await formWaehlen(benutzer, 0);
    await benutzer.click(screen.getByTestId("dreh-oeffnen"));
    await schreibe(benutzer, "dreh-z", "abc");
    expect(screen.getByTestId("dreh-z").getAttribute("aria-invalid")).toBe("true");
    expect((screen.getByTestId("dreh-anwenden") as HTMLButtonElement).disabled).toBe(true);
  });

  it("Mehrfachauswahl: gemeinsamer Drehpunkt für alle gewählten Formen; Löcher der Form drehen mit", async () => {
    const benutzer = userEvent.setup();
    await rendere(benutzer, [startTeil([platte, loch, { typ: "rechteck", x: 70, y: 0, b: 10, t: 10, loch: false }])]);
    await formWaehlen(benutzer, 0);
    // Das Loch liegt in der Platte: es dreht mit
    expect(screen.getByTestId("dreh-loecher")).toBeTruthy();
    await benutzer.click(screen.getByTestId("dreh-oeffnen"));
    expect(screen.getByTestId("dreh-ziel").textContent).toBe("2 Formen (gemeinsamer Drehpunkt)");
    await schreibe(benutzer, "dreh-z", "90");
    await benutzer.click(screen.getByTestId("dreh-anwenden"));
    const f = stand().formen;
    const s0 = f[0].dreh3d!.schritte[0];
    const s1 = f[1].dreh3d!.schritte[0];
    expect(s0).toMatchObject({ drehpunkt: "punkt", p: [30, 20, 5] });
    expect(s1).toEqual(s0);
    expect(f[2].dreh3d).toBeUndefined();
  });

  it("ganzes Teil drehen schreibt dreh3d am Teil", async () => {
    const benutzer = userEvent.setup();
    await rendere(benutzer, [startTeil([platte])]);
    await benutzer.click(screen.getByTestId("dreh-oeffnen-teil"));
    expect(screen.getByTestId("dreh-ziel").textContent).toMatch(/Ganzes Teil/);
    await schreibe(benutzer, "dreh-y", "90");
    await benutzer.click(screen.getByTestId("dreh-anwenden"));
    expect(stand().dreh3d?.schritte[0]).toMatchObject({ art: "euler", y: 90, drehpunkt: "mitte" });
    expect(stand().formen[0].dreh3d).toBeUndefined();
  });

  it("Versatz global setzen", async () => {
    const benutzer = userEvent.setup();
    await rendere(benutzer, [startTeil([platte])]);
    await formWaehlen(benutzer, 0);
    await benutzer.click(screen.getByTestId("dreh-oeffnen"));
    await benutzer.click(screen.getByText("Verschieben (global, nach der Drehung)"));
    await schreibe(benutzer, "dreh-versatz-x", "5");
    await schreibe(benutzer, "dreh-versatz-z", "-2");
    await benutzer.click(screen.getByTestId("dreh-versatz-setzen"));
    expect(stand().formen[0].dreh3d).toEqual({ schritte: [], versatz: [5, 0, -2] });
  });

  it("Spiegeln ist bei einer gedrehten Form gesperrt", async () => {
    const benutzer = userEvent.setup();
    await rendere(benutzer, [startTeil([{ ...platte, dreh3d: { schritte: [{ art: "euler", x: 10, y: 0, z: 0, drehpunkt: "mitte" }] } } as Form])]);
    await formWaehlen(benutzer, 0);
    await benutzer.click(screen.getByText(/Muster, Kopie und Spiegeln/, { selector: "summary" }));
    expect((screen.getByTestId("spiegeln-x") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("spiegeln-gedreht")).toBeTruthy();
  });
});
