import { describe, expect, it } from "vitest";
import { bodenDickeUnterLoch, istBestandsmass, type Eigenteil, type Form } from "./zeichnen";

function platte(h: number, extra: Form[] = []): Eigenteil {
  return {
    id: "t1",
    name: "Teil",
    hoehe_mm: h,
    boden_mm: 0,
    anzahl: 1,
    formen: [{ typ: "rechteck", x: 0, y: 0, b: 61, t: 43, loch: false }, ...extra],
  } as unknown as Eigenteil;
}

describe("B4-01 Materialdicke unter dem Lochboden", () => {
  it("Boden bleibt: Dicke = Bodenhöhe", () => {
    expect(bodenDickeUnterLoch(platte(4), 30, 20, 4 - 3.9)).toBeCloseTo(0.1, 9);
  });
  it("Tiefe gleich oder größer als die Höhe: kein Boden", () => {
    expect(bodenDickeUnterLoch(platte(4), 30, 20, 0)).toBe(0);
    expect(bodenDickeUnterLoch(platte(4), 30, 20, 4 - 4.7317)).toBe(0);
  });
  it("vorhandene Tasche unter dem Loch zählt als Abtrag", () => {
    const tasche = { typ: "rechteck", x: 28, y: 18, b: 5, t: 5, z_mm: 0, h_mm: 3, loch: true } as Form;
    expect(bodenDickeUnterLoch(platte(4, [tasche]), 30, 20, 1.5)).toBe(0);
  });
  it("unsichere Fälle (gedrehte Form) liefern null", () => {
    const t = platte(4);
    (t.formen[0] as { dreh3d?: unknown }).dreh3d = { schritte: [], versatz: [0, 0, 5] };
    expect(bodenDickeUnterLoch(t, 30, 20, 1)).toBeNull();
  });
});

describe("B4-02 Bestandsmaß", () => {
  it("Kegel mit Ø 0,025 ist Bestand, Ø 0 und Ø 0,05 nicht", () => {
    const k = (r2: number) => ({ typ: "kegel", x: 0, y: 0, r: 8, r2, loch: false }) as Form;
    expect(istBestandsmass(k(0.0125))).toBe(true);
    expect(istBestandsmass(k(0))).toBe(false);
    expect(istBestandsmass(k(0.025))).toBe(false);
  });
});
