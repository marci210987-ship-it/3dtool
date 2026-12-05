import { describe, expect, it } from "vitest";
import { basisAusNormal, punktVonUv, type FlaechenEbene, type FlaechenFeature } from "./flaeche";
import { flaechenBezuegeAktualisieren, flaechenFormbezug, hatFesteFlaechenbearbeitungen } from "./flaechenbezug";
import { formDrehen, formVerschieben3D, neuesTeil, teilDuplizieren, type Eigenteil, type Form } from "./zeichnen";

const quader: Form = { typ: "rechteck", x: 0, y: 0, b: 60, t: 40, h_mm: 20, z_mm: 0, loch: false, fid: "quader" };
function ebene(ursprung: [number, number, number], normal: [number, number, number]): FlaechenEbene {
  const { u, v, n } = basisAusNormal(normal);
  return { ursprung, normal: n, u, v };
}
function teilMitTasche(form = quader, flaeche = ebene([30, 20, 20], [0, 0, 1])): Eigenteil {
  const teil = { ...neuesTeil([]), formen: [form] };
  const bindung = flaechenFormbezug(teil, { ebene: flaeche, umriss: [[-5, -5], [5, -5], [5, 5], [-5, 5]] });
  expect(bindung?.index).toBe(0);
  const feature: FlaechenFeature = {
    id: "tasche",
    operation: "ausschneiden",
    tiefe_mm: 4,
    ebene: flaeche,
    kontur: { typ: "kreis", x: 6, y: 0, r: 3 },
    formbezug: { ...bindung!.seite, fid: "quader" },
  };
  return { ...teil, flaechen_features: [feature] };
}
function verschoben(teil: Eigenteil, form: Form) {
  return flaechenBezuegeAktualisieren(teil, { ...teil, formen: [form] });
}

describe("Bezugsform einer ebenen Flächenbearbeitung", () => {
  it("folgt X, Y, Z und Oberkantenmaß bei identischer Kontur und Tiefe", () => {
    const teil = teilMitTasche();
    const neu = verschoben(teil, { ...formVerschieben3D(quader, 10, -3, 2), h_mm: 23 });
    const feature = neu.flaechen_features![0];
    expect(feature.ebene.ursprung).toEqual([40, 17, 25]);
    expect(feature.kontur).toEqual(teil.flaechen_features![0].kontur);
    expect(feature.tiefe_mm).toBe(4);
  });

  it("dreht die Kontur um den Formmittelpunkt und weist die Richtung bei einer 3D-Drehung nach", () => {
    const teil = teilMitTasche();
    const start = teil.flaechen_features![0];
    const z90 = verschoben(teil, formDrehen(quader, 90)).flaechen_features![0];
    const p = punktVonUv(z90.ebene, 6, 0);
    const p0 = punktVonUv(start.ebene, 6, 0);
    expect(p[0]).toBeCloseTo(30 - (p0[1] - 20));
    expect(p[1]).toBeCloseTo(20 + (p0[0] - 30));
    const x90 = verschoben(teil, { ...quader, dreh3d: { schritte: [{ art: "euler", x: 90, y: 0, z: 0, drehpunkt: "mitte" }] } }).flaechen_features![0];
    expect(x90.ebene.normal[1]).toBeCloseTo(-1);
    expect(x90.ebene.ursprung[1]).toBeCloseTo(10);
    expect(x90.ebene.ursprung[2]).toBeCloseTo(10);
  });

  it("folgt der rechten Seitenwand bei Änderung der Breite und erhält einen eindeutigen Bezug in der Kopie", () => {
    const teil = teilMitTasche(quader, ebene([60, 20, 10], [1, 0, 0]));
    const neu = verschoben(teil, { ...quader, b: 70 });
    expect(neu.flaechen_features![0].ebene.ursprung).toEqual([70, 20, 10]);
    const kopie = teilDuplizieren(neu, [neu]);
    expect(kopie.flaechen_features![0].formbezug?.fid).toBe(kopie.formen[0].fid);
    expect(kopie.formen[0].fid).not.toBe(neu.formen[0].fid);
  });

  it("bindet eine eindeutige Stufe, lässt eine gemeinsame Ebene mehrerer Körper frei", () => {
    const aufbau: Form = { ...quader, x: 20, y: 10, b: 20, t: 20, z_mm: 19, h_mm: 6, fid: "aufbau" };
    const teil = { ...neuesTeil([]), formen: [quader, aufbau] };
    const flaeche = { ebene: ebene([30, 20, 25], [0, 0, 1]),
      umriss: [[-10, -10], [10, -10], [10, 10], [-10, 10]] as [number, number][] };
    expect(flaechenFormbezug(teil, flaeche)).toEqual({ index: 1, seite: { achse: 2, vorzeichen: 1 } });
    expect(flaechenFormbezug(teil, { ...flaeche, umriss: [...flaeche.umriss, [11, 0]] })).toBeUndefined();
    expect(flaechenFormbezug({ ...teil, formen: [quader, { ...aufbau, h_mm: 1 }] },
      { ...flaeche, ebene: ebene([30, 20, 20], [0, 0, 1]) })).toBeUndefined();
  });

  it("meldet den verlorenen Bezug eines Keils und erhält die aktuelle Teilebene", () => {
    const teil = teilMitTasche();
    const neu = verschoben(teil, { ...quader, keil_mm: 6 });
    expect(hatFesteFlaechenbearbeitungen(teil)).toBe(false);
    expect(hatFesteFlaechenbearbeitungen(neu)).toBe(true);
    expect(neu.flaechen_features![0].formbezug).toBeUndefined();
    expect(neu.flaechen_features![0].ebene).toEqual(teil.flaechen_features![0].ebene);
  });

  it("erhält Altprojekte und bindet zusammengesetzte Flächen nicht an eine beliebige Form", () => {
    const teil = teilMitTasche();
    delete teil.flaechen_features![0].formbezug;
    const neu = verschoben(teil, { ...quader, z_mm: 2 });
    expect(neu.flaechen_features).toBe(teil.flaechen_features);
    expect(flaechenFormbezug({ ...teil, formen: [quader, { ...quader, fid: "quader-2" }] },
      { ebene: teil.flaechen_features![0].ebene, umriss: [[-5, -5], [5, -5], [5, 5], [-5, 5]] })).toBeUndefined();
  });
});
