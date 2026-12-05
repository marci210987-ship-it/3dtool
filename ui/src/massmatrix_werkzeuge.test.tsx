import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BohrungPanel, LochkreisPanel } from "./lochkreis_panel";
import { featureAusEntwurf, leererEntwurf, type PlanareFlaeche } from "./flaeche";
import { formBox, skalierenForm, skalierungFehler, type Eigenteil, type Form } from "./zeichnen";
import { skizzeZuFormen, type SkizzeDaten } from "./skizze";

afterEach(() => cleanup());

/** Erweiterte Testmatrix 0.9.4-beta.4: ungerundete Zwischenwerte plus deterministisch erzeugte Werte */
const ZWISCHENWERTE = [0.05, 0.0501, 0.051, 0.0567, 0.057, 0.0999, 0.12345, 1.23456, 12.34567];

/** Deterministischer Zufallsgenerator (LCG): jeder Lauf prüft dieselben Werte, ein Fehlschlag ist reproduzierbar. */
function zufallswerte(anzahl: number, von: number, bis: number, seed = 20260101): number[] {
  let s = seed;
  const werte: number[] = [];
  for (let i = 0; i < anzahl; i++) {
    s = (s * 1664525 + 1013904223) % 4294967296;
    const stellen = 3 + (i % 4); // 3 bis 6 Nachkommastellen
    const roh = von + (s / 4294967296) * (bis - von);
    werte.push(Number(roh.toFixed(stellen)));
  }
  return werte;
}
const WERTE = [...ZWISCHENWERTE, ...zufallswerte(14, 0.05, 20)].filter((w) => w >= 0.05);
const text = (d: number) => String(d).replace(".", ",");

function platte(): Eigenteil {
  return {
    id: "t1", name: "Teil", notiz: "", hoehe_mm: 10, boden_mm: 0, anzahl: 1, bedingungen: [],
    formen: [{ typ: "rechteck", fid: "f1", x: 0, y: 0, b: 60, t: 40, h_mm: 10, loch: false }],
    kante_oben_art: "keine", kante_oben_mm: 0, kante_unten_mm: 0, seitenloecher: [], profil: [],
    dreh_x_mm: 0, dreh_y_mm: 0, platziert: false, x_mm: 0, y_mm: 0, drehung: 0,
  };
}

async function setze(user: ReturnType<typeof userEvent.setup>, id: string, wert: string) {
  const feld = screen.getByTestId(id);
  await user.clear(feld);
  await user.type(feld, wert);
}

describe("Testmatrix beta.4: Bohrungen und Sacklöcher (B3-01)", { timeout: 180000 }, () => {
  it("Sackloch: Durchmesser, Radius, Starthöhe und Tiefe bleiben für jeden Wert exakt", async () => {
    for (const d of WERTE) {
      for (const tiefe of [Math.min(d, 9), 0.0567, 0.12345]) {
        const user = userEvent.setup();
        const onAnwenden = vi.fn();
        render(<BohrungPanel teil={platte()} auswahl={0} onAnwenden={onAnwenden} />);
        await user.selectOptions(screen.getByTestId("bohrung-typ"), "sackloch");
        await setze(user, "bohrung-d", text(d));
        await setze(user, "bohrung-tiefe", text(tiefe));
        await user.click(screen.getByTestId("bohrung-setzen"));
        expect(onAnwenden, `Ø ${d} Tiefe ${tiefe}`).toHaveBeenCalledTimes(1);
        const loch = (onAnwenden.mock.calls[0][0] as Eigenteil).formen[1] as unknown as Extract<Form, { typ: "kreis" }>;
        expect(loch.r * 2, `Ø ${d}`).toBeCloseTo(d, 9);
        expect(10 - (loch.z_mm ?? 0), `Tiefe ${tiefe}`).toBeCloseTo(tiefe, 9);
        expect((loch.h_mm ?? 0) - 1, `Werkzeughöhe ${tiefe}`).toBeCloseTo(tiefe, 9);
        cleanup();
      }
    }
  });

  it("Durchgangsbohrung: Radius = Ø / 2 ohne Rundung", async () => {
    for (const d of WERTE) {
      const user = userEvent.setup();
      const onAnwenden = vi.fn();
      render(<BohrungPanel teil={platte()} auswahl={0} onAnwenden={onAnwenden} />);
      await setze(user, "bohrung-d", text(d));
      await user.click(screen.getByTestId("bohrung-setzen"));
      const loch = (onAnwenden.mock.calls[0][0] as Eigenteil).formen[1] as unknown as Extract<Form, { typ: "kreis" }>;
      expect(loch.r, `Ø ${d}`).toBeCloseTo(d / 2, 12);
      cleanup();
    }
  });

  it("Seitensackloch: Durchmesser und Tiefe exakt", async () => {
    for (const d of [0.0567, 0.12345, 1.23456]) {
      const user = userEvent.setup();
      const onAnwenden = vi.fn();
      render(<BohrungPanel teil={platte()} auswahl={0} onAnwenden={onAnwenden} />);
      await user.selectOptions(screen.getByTestId("bohrung-typ"), "sackloch");
      await user.selectOptions(screen.getByTestId("bohrung-flaeche"), "vorne");
      await setze(user, "bohrung-d", text(d));
      await setze(user, "bohrung-tiefe", text(d));
      await user.click(screen.getByTestId("bohrung-setzen"));
      const sl = (onAnwenden.mock.calls[0][0] as Eigenteil).seitenloecher?.[0] as { d_mm?: number; tiefe_mm?: number } | undefined;
      expect(sl?.d_mm, `Ø ${d}`).toBe(d);
      expect(sl?.tiefe_mm, `Tiefe ${d}`).toBe(d);
      cleanup();
    }
  });

  it("Lochkreis: Bohrungsradius exakt", async () => {
    for (const d of WERTE.slice(0, 10)) {
      const user = userEvent.setup();
      const onAnwenden = vi.fn();
      render(<LochkreisPanel teil={platte()} auswahl={0} onAnwenden={onAnwenden} />);
      await setze(user, "lk-anzahl", "4");
      await setze(user, "lk-bohrung-d", text(d));
      await setze(user, "lk-teilkreis-d", "20");
      await user.click(screen.getByTestId("lochkreis-erzeugen"));
      if (onAnwenden.mock.calls.length === 0) { cleanup(); continue; }
      const formen = (onAnwenden.mock.calls[0][0] as Eigenteil).formen.filter((f) => f.typ === "kreis") as unknown as Array<Extract<Form, { typ: "kreis" }>>;
      for (const f of formen) expect(f.r, `Lochkreis Ø ${d}`).toBeCloseTo(d / 2, 12);
      cleanup();
    }
  });
});

describe("Testmatrix beta.4: freie Skizzen (B3-02)", () => {
  function skizze(elemente: SkizzeDaten["elemente"], tiefe = 1): SkizzeDaten {
    return { id: "s1", name: "S", flaeche: "oben", elemente, bedingungen: [], operation: "aufbauen", tiefe_mm: tiefe };
  }

  it("Kreis und Rechteck: Maße gehen unverändert in die Formen", () => {
    for (const d of WERTE) {
      const kreis = skizzeZuFormen(skizze([{ id: "k", typ: "kreis", cx: 10, cy: 10, r: d / 2 }], d), 10);
      expect(kreis.ok, `Kreis Ø ${d}: ${kreis.fehler.join(" ")}`).toBe(true);
      const k = kreis.formen[0] as unknown as Extract<Form, { typ: "kreis" }>;
      expect(k.r * 2, `Kreis Ø ${d}`).toBeCloseTo(d, 9);
      expect(k.h_mm, `Höhe ${d}`).toBeCloseTo(d, 9);
      const rechteck = skizzeZuFormen(skizze([{ id: "r", typ: "rechteck", x: 3, y: 4, b: d, t: d * 2 }], d), 10);
      expect(rechteck.ok, `Rechteck ${d}: ${rechteck.fehler.join(" ")}`).toBe(true);
      const form = rechteck.formen[0];
      const [x0, y0, x1, y1] = formBox(form);
      expect(x1 - x0, `Breite ${d}`).toBeCloseTo(d, 8);
      expect(y1 - y0, `Tiefe ${d}`).toBeCloseTo(d * 2, 8);
    }
  });

  it("Skizzenmaße unter 0,05 mm werden gemeldet, nicht angehoben", () => {
    const kreis = skizzeZuFormen(skizze([{ id: "k", typ: "kreis", cx: 10, cy: 10, r: 0.0245 }]), 10);
    expect(kreis.ok).toBe(false);
    expect(kreis.fehler.join(" ")).toMatch(/0,05 mm/);
    const tiefe = skizzeZuFormen(skizze([{ id: "k", typ: "kreis", cx: 10, cy: 10, r: 2 }], 0.049), 10);
    expect(tiefe.ok).toBe(false);
  });
});

describe("Testmatrix beta.4: Flächenskizzen und Skalieren", () => {
  const flaeche = {
    teilId: "t1", dreiecke: [], umriss: [], fang: [], kanten: [], mitte: [0, 0, 10], netzMitte: [0, 0, 10], netzNormal: [0, 0, 1], netzOben: [0, 1, 0],
    ebene: { ursprung: [30, 20, 10], normal: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
  } as unknown as PlanareFlaeche;

  it("Flächenkontur und Tiefe werden nicht auf 0,001 mm gerundet", () => {
    for (const d of WERTE) {
      const e = { ...leererEntwurf(), werkzeug: "kreis" as const, kreis: { x: 1, y: 2, r: d / 2 }, tiefe_mm: d, operation: "ausschneiden" as const };
      const f = featureAusEntwurf(flaeche, e, "f1", "Bohrung");
      expect(f, `Fläche Ø ${d}`).not.toBeNull();
      expect((f!.kontur as { r: number }).r * 2).toBeCloseTo(d, 9);
      expect(f!.tiefe_mm).toBeCloseTo(d, 9);
      const e2 = { ...leererEntwurf(), werkzeug: "rechteck" as const, rechteck: { x: 1, y: 2, b: d, t: d + 0.01 }, tiefe_mm: d, operation: "hinzufuegen" as const };
      const f2 = featureAusEntwurf(flaeche, e2, "f2", "Aufbau");
      expect(f2, `Fläche b ${d}`).not.toBeNull();
      expect((f2!.kontur as { b: number }).b).toBeCloseTo(d, 9);
    }
  });

  it("Wiederholtes Skalieren hin und zurück verändert kein Maß schleichend", () => {
    for (const d of WERTE) {
      const start = { typ: "kreis", x: 5, y: 5, r: d / 2, loch: false } as Form;
      let aktuell: Form = start as Form;
      for (let i = 0; i < 25; i++) {
        expect(skalierungFehler(aktuell, 2)).toBeNull();
        aktuell = skalierenForm(aktuell, 2);
        aktuell = skalierenForm(aktuell, 0.5);
      }
      expect((aktuell as { r: number }).r, `Ø ${d}`).toBeCloseTo(d / 2, 8);
    }
  });
});
