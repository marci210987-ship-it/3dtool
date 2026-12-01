import { describe, expect, it } from "vitest";
import { bedingungenAnwenden } from "./bedingungen";
import type { Eigenteil } from "./zeichnen";

function teil(bQuelle: number, dx: number, art: "breite_gleich" | "tiefe_gleich" = "breite_gleich"): Eigenteil {
  return {
    id: "t",
    name: "T",
    hoehe_mm: 4,
    boden_mm: 0,
    anzahl: 1,
    formen: [
      { typ: "rechteck", fid: "a", x: 0, y: 0, b: bQuelle, t: bQuelle, loch: false },
      { typ: "rechteck", fid: "b", x: 0, y: 0, b: 3.27, t: 3.27, loch: false },
    ],
    bedingungen: [{ art, quelle: "a", ziel: "b", dx, dy: dx }],
  } as unknown as Eigenteil;
}

describe("B4-04 Kopplung unter dem Mindestmaß", () => {
  it("wirft statt still auf 0,05 mm zu begrenzen", () => {
    expect(() => bedingungenAnwenden(teil(8.12731, -8.07831))).toThrow(/0,049/);
    expect(() => bedingungenAnwenden(teil(8.12731, -8.07831, "tiefe_gleich"))).toThrow(/Tiefe/);
  });
  it("gültiges Ergebnis wird exakt übernommen", () => {
    const e = bedingungenAnwenden(teil(8.12731, -8.0773));
    expect((e.formen[1] as { b: number }).b).toBeCloseTo(0.05001, 9);
  });
  it("Ergebnis 0 oder negativ wird abgelehnt", () => {
    expect(() => bedingungenAnwenden(teil(5, -5))).toThrow();
    expect(() => bedingungenAnwenden(teil(5, -6))).toThrow();
  });
});
