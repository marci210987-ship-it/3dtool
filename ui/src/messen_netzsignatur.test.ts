import { describe, expect, it } from "vitest";
import { gleicheMessnetze, type Messnetz } from "./messen_kern";

const quader = (dx = 0): Messnetz => ({
  teil: "E1",
  name: "Eigenes Teil 1",
  punkte: [0 + dx, 0, 0, 80 + dx, 0, 0, 80 + dx, 40, 0, 0 + dx, 40, 0],
  dreiecke: [0, 1, 2, 0, 2, 3],
  volumen_mm3: 32000,
  bbox_mm: [dx, 0, 0, 80 + dx, 40, 10],
});

describe("Änderungen an Messnetzen", () => {
  it("erhält Messungen für die geometrisch gleiche Vorschau und nach Umbenennen", () => {
    const vorher = quader();
    const neu = { ...quader(), name: "Anderer Name", punkte: Array.from(vorher.punkte) };
    expect(gleicheMessnetze([vorher], [neu])).toBe(true);
  });

  it("erkennt Änderungen an Lage, Volumen, Abmessungen, Teil-ID und Anzahl", () => {
    const basis = [quader()];
    expect(gleicheMessnetze(basis, [quader(30)])).toBe(false);
    expect(gleicheMessnetze(basis, [{ ...quader(), volumen_mm3: 33000 }])).toBe(false);
    expect(gleicheMessnetze(basis, [{ ...quader(), bbox_mm: [0, 0, 0, 81, 40, 10] }])).toBe(false);
    expect(gleicheMessnetze(basis, [{ ...quader(), teil: "E2" }])).toBe(false);
    expect(gleicheMessnetze(basis, [quader(), quader(100)])).toBe(false);
    expect(gleicheMessnetze(basis, [])).toBe(false);
  });

  it("erkennt Änderungen feiner als ein Millionstel und sich aufhebende gewichtete Koordinaten", () => {
    const basis = quader();
    const fein = Array.from(basis.punkte);
    fein[7] += 0.0000001;
    expect(gleicheMessnetze([basis], [{ ...basis, punkte: fein }])).toBe(false);

    const punkte = Array.from(basis.punkte);
    // Die alte Signatur gewichtete beide Werte gleich, da ihre Indizes 7 auseinanderliegen.
    punkte[2] += 0.5;
    punkte[9] -= 0.5;
    expect(gleicheMessnetze([basis], [{ ...basis, punkte }])).toBe(false);
  });

  it("erkennt andere Dreiecke bei gleichen Punkten und gleicher Dreiecksanzahl", () => {
    const basis = quader();
    const andereDreiecke = { ...basis, dreiecke: [0, 1, 3, 1, 2, 3] };
    expect(gleicheMessnetze([basis], [andereDreiecke])).toBe(false);
  });
});
