import { describe, expect, it } from "vitest";
import {
  booleschKombinieren,
  flaecheSkizzeAnwenden,
  formAbhaengigkeitenAktualisieren,
  formVerschieben3D,
  gruppeKopieren,
  neuesTeil,
  type Eigenteil,
  type Form,
} from "./zeichnen";

// Regressionstests zu den Befunden der unabhängigen Reviews (beta.10).

function basisMitLoch(): Eigenteil {
  const t = neuesTeil([]);
  const basis = { typ: "rechteck", fid: "B", x: 0, y: 0, b: 40, t: 30, h_mm: 10, loch: false } as Form;
  const loch = { typ: "kreis", fid: "L", x: 20, y: 15, r: 2, z_mm: 7, h_mm: 4, loch: true, operation: "abziehen", sackloch: true, bezug_fid: "B", bezug_tiefe_mm: 3 } as Form;
  return { ...t, hoehe_mm: 10, formen: [basis, loch] };
}

describe("Review: Z-Verschiebung gekoppelter Bohrung", () => {
  it("bleibt nach der Normalisierung an der neuen Lage", () => {
    const t = basisMitLoch();
    const verschoben = formVerschieben3D(t.formen[1], 0, 0, -2);
    expect(verschoben.bezug_tiefe_mm).toBe(5);
    const neu = formAbhaengigkeitenAktualisieren({ ...t, formen: [t.formen[0], verschoben] });
    expect(neu.formen[1].z_mm).toBe(5);
    expect(neu.formen[1].bezug_tiefe_mm).toBe(5);
  });
  it("Verschieben nach oben verringert die Tiefe exakt, ohne zu runden", () => {
    const t = basisMitLoch();
    const v = formVerschieben3D({ ...t.formen[1], bezug_tiefe_mm: 3.0625 }, 0, 0, 1);
    expect(v.bezug_tiefe_mm).toBeCloseTo(2.0625, 9);
  });
});

describe("Codex-Review: Gruppenverschiebung und Anheben bis über die Oberkante", () => {
  it("Basis und Bohrung gemeinsam in Z verschoben behalten die Tiefe", () => {
    const t = basisMitLoch();
    const basis = formVerschieben3D(t.formen[0], 0, 0, 1);
    const loch = formVerschieben3D(t.formen[1], 0, 0, 1, true);
    expect(loch.bezug_tiefe_mm).toBe(3);
    const neu = formAbhaengigkeitenAktualisieren({ ...t, formen: [basis, loch] });
    expect(neu.formen[1].z_mm).toBe(8);
  });
  it("Anheben um die ganze Tiefe löst die Kopplung statt zur Durchgangsbohrung zu werden", () => {
    const t = basisMitLoch();
    const v = formVerschieben3D(t.formen[1], 0, 0, 3);
    expect(v.bezug_fid).toBeUndefined();
    expect(v.bezug_tiefe_mm).toBeUndefined();
    expect(v.z_mm).toBe(10);
  });
});

describe("Review: Kopien behalten ihren Bezug", () => {
  it("Basis und Bohrung gemeinsam kopiert: Kopie der Bohrung zeigt auf Kopie der Basis", () => {
    const t = basisMitLoch();
    const { formen, neu } = gruppeKopieren(t.formen, [0, 1], 50, 0);
    const kopieBasis = formen[neu[0]];
    const kopieLoch = formen[neu[1]];
    expect(kopieBasis.fid).not.toBe("B");
    expect(kopieLoch.bezug_fid).toBe(kopieBasis.fid);
    expect(kopieLoch.bezug_tiefe_mm).toBe(3);
    // Höhe der Kopie ändern: nur die Kopie der Bohrung folgt, das Original bleibt
    const geaendert = formen.map((f) => (f === kopieBasis ? { ...f, h_mm: 20 } : f));
    const aktuell = formAbhaengigkeitenAktualisieren({ ...t, formen: geaendert });
    expect(aktuell.formen[neu[1]].z_mm).toBe(17);
    expect(aktuell.formen[1].z_mm).toBe(7);
  });
});

describe("Review: Tiefe wird nicht gerundet", () => {
  it("Tasche mit 0,0625 mm Tiefe behält das Maß", () => {
    const t = neuesTeil([]);
    const mit = { ...t, hoehe_mm: 10, formen: [{ typ: "rechteck", fid: "B", x: 0, y: 0, b: 40, t: 30, h_mm: 10, loch: false } as Form] };
    const neu = flaecheSkizzeAnwenden(mit, { flaeche: "oben", kontur: "kreis", operation: "abziehen", u_mm: 20, v_mm: 15, d_mm: 4, b_mm: 4, h_mm: 4, tiefe_mm: 0.0625 });
    const f = neu.formen[1];
    expect(f.bezug_tiefe_mm).toBe(0.0625);
    expect(f.z_mm).toBeCloseTo(9.9375, 9);
    expect(f.h_mm).toBeCloseTo(1.0625, 9);
  });
  it("sehr kleine Tiefe wird nicht zur Durchgangsbohrung", () => {
    const t = neuesTeil([]);
    const mit = { ...t, hoehe_mm: 10, formen: [{ typ: "rechteck", fid: "B", x: 0, y: 0, b: 40, t: 30, h_mm: 10, loch: false } as Form] };
    const neu = flaecheSkizzeAnwenden(mit, { flaeche: "oben", kontur: "kreis", operation: "abziehen", u_mm: 20, v_mm: 15, d_mm: 4, b_mm: 4, h_mm: 4, tiefe_mm: 0.0004 });
    expect(neu.formen[1].z_mm).toBeCloseTo(9.9996, 9);
  });
});

describe("Review: Kombinieren verliert keine Flächenfeatures", () => {
  it("lehnt ein Bauteil mit Flächenfeatures ab, statt sie zu verwerfen", () => {
    const a = { ...neuesTeil([]), id: "A", formen: [{ typ: "rechteck", x: 0, y: 0, b: 10, t: 10, loch: false } as Form] };
    const b = {
      ...neuesTeil([]),
      id: "B",
      formen: [{ typ: "rechteck", x: 0, y: 0, b: 10, t: 10, loch: false } as Form],
      flaechen_features: [{ name: "F1" }],
    } as unknown as Eigenteil;
    const r = booleschKombinieren([a, b], "A", ["A", "B"], [], "vereinigen");
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.fehler).toContain("Flächenfeatures");
  });
});
