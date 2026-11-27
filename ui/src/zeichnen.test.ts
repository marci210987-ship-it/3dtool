import { describe, expect, it } from "vitest";
import { bedingungenAnwenden } from "./bedingungen";
import { abstandsvorschlag, aenderungMitBezugPruefen, alteBezuegeRekonstruieren, alteBezuegeVorAenderungUebernehmen, bauteileAusrichten, booleschKombinieren, flaecheSkizzeAnwenden, formAbhaengigkeitenAktualisieren, masseSetzen, masswertText, aussenmass, fangpunkteVon, ausrichten, formAnzeigename, formDrehen, formHatDrehachse, formMitte, formVerschieben3D, gitter, kopieren, kreismuster, laesstSichDrehen, reihe, spiegeln, bezugsrahmen, einrasten, fangpunkte, formBox, formHoehen, formOberkante, gesamthoehe, hoehenanteil, massangaben, VORLAGEN, zahlText, kreisAus, neuesTeil, polygonAus, polygonSelbstschnitt, gruppeBox, gruppeKopieren, gruppeSpiegeln, gruppeVerschieben, langlochAus, traghoehe, formEnthaelt, textMasse, textNormal, aussenBox, punktEinfuegen, punktLoeschen, punktVerschieben, rechteckAus, rechteckMm, runden, teilDuplizieren, teilVerschieben3D, teilVonServer, teilWeltBox, verloreneFormBezuege, verschieben, verschiebenMitFang, type Eigenteil, type Form } from "./zeichnen";

describe("Zeichnen", () => {
  it("rastet auf das Raster ein", () => {
    expect(runden(12.4, 1)).toBe(12);
    expect(runden(12.6, 5)).toBe(15);
    expect(runden(3.3, 0)).toBe(3.3);
  });

  it("baut Formen aus zwei Punkten und verwirft zu kleine", () => {
    expect(rechteckAus([10, 5], [0, 25], false)).toEqual({ typ: "rechteck", x: 0, y: 5, b: 10, t: 20, loch: false });
    expect(rechteckAus([0, 0], [0.1, 20], false)).toBeNull();
    expect(kreisAus([5, 5], [8, 9], true)).toEqual({ typ: "kreis", x: 5, y: 5, r: 5, loch: true });
    expect(kreisAus([5, 5], [5, 5], false)).toBeNull();
    expect(polygonAus([[0, 0], [1, 1]], false)).toBeNull();
  });

  it("berechnet das Außenmaß nur aus Material, nicht aus Löchern", () => {
    const teil = neuesTeil([]);
    teil.formen = [
      { typ: "rechteck", x: 0, y: 0, b: 40, t: 30, loch: false },
      { typ: "kreis", x: 20, y: 15, r: 100, loch: true },
      { typ: "polygon", punkte: [[40, 0], [60, 0], [40, 30]], loch: false },
    ];
    expect(aussenmass(teil.formen)).toEqual({ breite: 60, tiefe: 30 });
    expect(aussenmass([{ typ: "kreis", x: 0, y: 0, r: 5, loch: true }])).toBeNull();
  });

  it("vergibt eindeutige Ids und verschiebt Formen", () => {
    const a = neuesTeil([]);
    const b = neuesTeil([a]);
    expect(a.id).toBe("E1");
    expect(b.id).toBe("E2");
    expect(verschieben({ typ: "rechteck", x: 1, y: 1, b: 2, t: 2, loch: false }, 4, -1)).toMatchObject({ x: 5, y: 0 });
    expect(verschieben({ typ: "polygon", punkte: [[0, 0], [2, 0], [0, 2]], loch: false }, 1, 1)).toMatchObject({
      punkte: [[1, 1], [3, 1], [1, 3]],
    });
  });

  it("berechnet die belegte Fläche in der Schublade mit Drehung", () => {
    const teil = neuesTeil([]);
    teil.formen = [{ typ: "rechteck", x: 5, y: 5, b: 40, t: 30, loch: false }];
    teil.x_mm = 12;
    teil.y_mm = 7;
    expect(rechteckMm(teil)).toEqual({ x: 12, y: 7, b: 40, t: 30 });
    teil.drehung = 90;
    expect(rechteckMm(teil)).toEqual({ x: 12, y: 7, b: 30, t: 40 });
    teil.formen = [];
    expect(rechteckMm(teil)).toBeNull();
  });

  it("hat Standardwerte für Kanten und liest alte Dateien", () => {
    const teil = neuesTeil([]);
    expect([teil.kante_oben_art, teil.kante_oben_mm, teil.kante_unten_mm]).toEqual(["keine", 0, 0]);
    const alt = teilVonServer({ id: "E1", name: "Alt", formen: [] });
    expect([alt.kante_oben_art, alt.kante_oben_mm, alt.kante_unten_mm]).toEqual(["keine", 0, 0]);
    const neu = teilVonServer({ id: "E2", kante_oben_art: "rund", kante_oben_mm: 1.5, kante_unten_mm: 0.6 });
    expect([neu.kante_oben_art, neu.kante_oben_mm, neu.kante_unten_mm]).toEqual(["rund", 1.5, 0.6]);
    expect(teilVonServer({ id: "E3", kante_oben_art: "quatsch" }).kante_oben_art).toBe("keine");
  });

  it("liefert Maßangaben mit deutscher Zahlenschreibweise", () => {
    expect(zahlText(12)).toBe("12");
    expect(zahlText(12.54)).toBe("12,5");
    expect(zahlText(0.04)).toBe("0");
    const rechteck = massangaben({ typ: "rechteck", x: 10, y: 5, b: 40, t: 30, loch: false }, 4);
    expect(rechteck.map((m) => m.text)).toEqual(["40", "30"]);
    expect(rechteck[0]).toMatchObject({ x: 30, y: 39 });
    expect(rechteck[1]).toMatchObject({ x: 54, y: 20 });
    expect(massangaben({ typ: "kreis", x: 5, y: 5, r: 4.25, loch: true }, 4)[0].text).toBe("Ø 8,5");
    const dreieck = { typ: "polygon" as const, punkte: [[0, 0], [30, 0], [0, 40]] as [number, number][], loch: false };
    expect(massangaben(dreieck, 4)[0].text).toBe("30 × 40");
    expect(massangaben(dreieck, 4, true).map((m) => m.text)).toEqual(["30", "50", "40"]);
  });

  it("berechnet Höhen von Formen und die Gesamthöhe", () => {
    const teil = neuesTeil([]);
    teil.hoehe_mm = 5;
    teil.formen = [
      { typ: "rechteck", x: 0, y: 0, b: 60, t: 40, loch: false },
      { typ: "rechteck", x: 20, y: 10, b: 20, t: 20, loch: false, z_mm: 5, h_mm: 20 },
      { typ: "kreis", x: 10, y: 20, r: 4, loch: true, z_mm: 2, h_mm: 2 },
    ];
    expect(formHoehen(teil.formen[0], 5)).toEqual({ z: 0, h: 5 });
    expect(formHoehen({ typ: "rechteck", x: 0, y: 0, b: 1, t: 1, loch: false, z_mm: 3 }, 10)).toEqual({ z: 3, h: 7 });
    expect(gesamthoehe(teil)).toBe(25);
    expect(hoehenanteil(teil.formen[0], teil)).toBeCloseTo(0.2);
    expect(hoehenanteil(teil.formen[1], teil)).toBe(1);
    const nurLoch = { hoehe_mm: 8, formen: [{ typ: "kreis" as const, x: 0, y: 0, r: 2, loch: true }] };
    expect(gesamthoehe(nurLoch)).toBe(8);
  });

  it("zeigt Höhenangaben in den Maßen und hat brauchbare Vorlagen", () => {
    const m = massangaben({ typ: "rechteck", x: 0, y: 0, b: 10, t: 10, loch: false, z_mm: 5, h_mm: 20 }, 4);
    expect(m.map((x) => x.text)).toContain("z 5 · h 20");
    expect(VORLAGEN.length).toBeGreaterThanOrEqual(4);
    for (const v of VORLAGEN) {
      const teil = { ...neuesTeil([]), ...v.erzeuge() };
      expect(teil.formen.length).toBeGreaterThan(0);
      expect(aussenmass(teil.formen)).not.toBeNull();
      expect(gesamthoehe(teil)).toBeGreaterThan(0);
      expect(gesamthoehe(teil)).toBeLessThanOrEqual(256);
    }
    expect(new Set(VORLAGEN.map((v) => v.id)).size).toBe(VORLAGEN.length);
  });

  it("rechnet Keil und Optionen in Höhen und Maße ein", () => {
    const keil = { typ: "rechteck" as const, x: 0, y: 0, b: 40, t: 30, loch: false, keil_mm: 10 };
    expect(formOberkante(keil, 5)).toBe(15);
    expect(formOberkante({ ...keil, keil_mm: -3 }, 5)).toBe(5);
    expect(gesamthoehe({ hoehe_mm: 5, formen: [keil] })).toBe(15);
    const m = massangaben({ ...keil, schraege_mm: 0, kante_art: "fase", kante_mm: 1 } as never, 4);
    expect(m.map((x) => x.text).join("|")).toContain("Keil 10");
    expect(m.map((x) => x.text).join("|")).toContain("Fase 1");
    const loch = massangaben({ typ: "kreis", x: 0, y: 0, r: 2, loch: true, schraege_mm: 1.5 }, 4);
    expect(loch.map((x) => x.text)).toContain("Schräge 1,5");
  });

  it("rastet Punkte an Fluchtlinien anderer Formen ein", () => {
    const platte: Form = { typ: "rechteck", x: 0, y: 0, b: 60, t: 40, loch: false };
    const punkte = fangpunkte([platte]);
    expect(punkte).toContainEqual([30, 20]);
    expect(punkte).toContainEqual([60, 40]);
    const r = einrasten([29.2, 15], punkte, 2);
    expect(r.punkt).toEqual([30, 15]);
    expect(r.fangX).toBe(30);
    expect(r.fangY).toBeUndefined();
    expect(einrasten([29.2, 20.5], punkte, 2).punkt).toEqual([30, 20]);
    expect(einrasten([45, 10], punkte, 1).fangX).toBeUndefined();
    expect(fangpunkte([platte], 0)).toEqual([]);
  });

  it("rastet beim Verschieben mit Kanten und Mitten ein", () => {
    const platte: Form = { typ: "rechteck", x: 0, y: 0, b: 60, t: 40, loch: false };
    const loch: Form = { typ: "kreis", x: 10, y: 10, r: 4, loch: true };
    // Loch um (19.2, 9.1) schieben: Mitte x 29.2 -> 30 (Mitte der Platte), Mitte y 19.1 -> 20
    const r = verschiebenMitFang(loch, 19.2, 9.1, [platte], 1.5);
    expect(r.dx).toBeCloseTo(20);
    expect(r.dy).toBeCloseTo(10);
    expect(r.fangX).toBe(30);
    expect(r.fangY).toBe(20);
    // weit weg: keine Korrektur
    const f = verschiebenMitFang(loch, 100, 100, [platte], 1.5);
    expect(f).toEqual({ dx: 100, dy: 100, fangX: undefined, fangY: undefined });
  });

  it("richtet Formen am Bezugsrahmen aus", () => {
    const formen: Form[] = [
      { typ: "rechteck", x: 0, y: 0, b: 60, t: 40, loch: false },
      { typ: "rechteck", x: 5, y: 7, b: 10, t: 10, loch: false },
      { typ: "kreis", x: 3, y: 3, r: 2, loch: true },
    ];
    const rahmen = bezugsrahmen(formen, 1);
    expect(rahmen).toEqual([0, 0, 60, 40]);
    expect(formBox(ausrichten(formen[1], "mitte-x", rahmen))).toEqual([25, 7, 35, 17]);
    expect(formBox(ausrichten(formen[1], "mitte-y", rahmen))).toEqual([5, 15, 15, 25]);
    expect(formBox(ausrichten(formen[1], "rechts", rahmen))).toEqual([50, 7, 60, 17]);
    expect(formBox(ausrichten(formen[1], "oben", rahmen))).toEqual([5, 30, 15, 40]);
    expect(formBox(ausrichten(formen[1], "links", rahmen))[0]).toBe(0);
    expect(formBox(ausrichten(formen[1], "unten", rahmen))[1]).toBe(0);
    // Loch wird an der Platte zentriert; Löcher zählen nicht zum Rahmen
    expect(bezugsrahmen(formen, 2)).toEqual([0, 0, 60, 40]);
    expect(bezugsrahmen([formen[2]], 5)).toBeNull();
    expect(ausrichten(formen[2], "mitte-x", null)).toBe(formen[2]);
  });

  it("erzeugt Reihen und Gitter ohne das Original", () => {
    const loch: Form = { typ: "kreis", x: 5, y: 5, r: 2, loch: true };
    const r = reihe(loch, 4, 10, 0);
    expect(r.map((f) => (f as { x: number }).x)).toEqual([15, 25, 35]);
    expect(reihe(loch, 1, 10, 0)).toEqual([]);
    const g = gitter(loch, 3, 2, 10, 8);
    expect(g).toHaveLength(5);
    expect(g.map((f) => [(f as { x: number }).x, (f as { y: number }).y])).toEqual([[15, 5], [25, 5], [5, 13], [15, 13], [25, 13]]);
    expect(gitter(loch, 1, 1, 10, 8)).toEqual([]);
    expect(kopieren(loch, 3, -2)).toMatchObject({ x: 8, y: 3 });
  });

  it("erzeugt Kreismuster für Kreise und Vielecke, nicht für Rechtecke", () => {
    const loch: Form = { typ: "kreis", x: 20, y: 10, r: 2, loch: true };
    const kopien = kreismuster(loch, [10, 10], 4, 360);
    expect(kopien).toHaveLength(3);
    expect(kopien.map((f) => [(f as { x: number }).x, (f as { y: number }).y])).toEqual([[10, 20], [0, 10], [10, 0]]);
    // Bogen: 3 Formen über 90 Grad -> 45 und 90 Grad
    const bogen = kreismuster(loch, [10, 10], 3, 90);
    expect(bogen.map((f) => [(f as { x: number }).x, (f as { y: number }).y])).toEqual([[17.071, 17.071], [10, 20]]);
    const dreieck: Form = { typ: "polygon", punkte: [[20, 10], [24, 10], [20, 14]], loch: false };
    const p = kreismuster(dreieck, [10, 10], 2, 360)[0] as { punkte: number[][] };
    expect(p.punkte).toEqual([[0, 10], [-4, 10], [0, 6]]);
    expect(kreismuster({ typ: "rechteck", x: 0, y: 0, b: 5, t: 5, loch: false, keil_mm: 2 }, [0, 0], 4)).toEqual([]);
    expect(laesstSichDrehen({ typ: "rechteck", x: 0, y: 0, b: 5, t: 5, loch: false, keil_mm: 2 })).toBe(false);
    expect(laesstSichDrehen({ typ: "rechteck", x: 0, y: 0, b: 5, t: 5, loch: false })).toBe(true);
    expect(kreismuster(loch, [10, 10], 1)).toEqual([]);
  });

  it("spiegelt Formen an Achsen und dreht den Keil um", () => {
    const rechteck: Form = { typ: "rechteck", x: 10, y: 5, b: 20, t: 10, loch: false };
    expect(spiegeln(rechteck, "x", 30, 5)).toMatchObject({ x: 30, y: 5, b: 20 });
    expect(spiegeln(rechteck, "x", 20, 5)).toMatchObject({ x: 10 });
    expect(spiegeln(rechteck, "y", 20, 5)).toMatchObject({ x: 10, y: 25, t: 10 });
    expect(spiegeln({ typ: "kreis", x: 4, y: 6, r: 2, loch: true }, "x", 10, 5)).toMatchObject({ x: 16, y: 6 });
    const dreieck: Form = { typ: "polygon", punkte: [[0, 0], [10, 0], [0, 6]], loch: false };
    expect(spiegeln(dreieck, "x", 5, 5)).toMatchObject({ punkte: [[10, 0], [0, 0], [10, 6]] });
    const keil: Form = { typ: "rechteck", x: 0, y: 0, b: 20, t: 10, loch: false, keil_mm: 6, h_mm: 4 };
    const k = spiegeln(keil, "y", 5, 4) as { y: number; h_mm: number; keil_mm: number };
    expect(k).toMatchObject({ y: 0, h_mm: 10, keil_mm: -6 });
    // doppelt gespiegelt = Ausgangsform
    expect(spiegeln(k as unknown as Form, "y", 5, 4)).toMatchObject({ y: 0, h_mm: 4, keil_mm: 6 });
    expect(abstandsvorschlag(rechteck)).toEqual({ x: 25, y: 15 });
    expect(formMitte(rechteck)).toEqual([20, 10]);
  });

  it("rechnet gedrehte Rechtecke: Bounding-Box, Fangpunkte, Kreismuster, Spiegeln", () => {
    const quadrat: Form = { typ: "rechteck", x: 0, y: 0, b: 10, t: 10, loch: false, winkel: 45 };
    const [x0, y0, x1, y1] = formBox(quadrat);
    expect(x1 - x0).toBeCloseTo(14.142, 2);
    expect((x0 + x1) / 2).toBeCloseTo(5, 3);
    expect((y0 + y1) / 2).toBeCloseTo(5, 3);
    expect(formBox({ ...quadrat, winkel: 180 })).toEqual([0, 0, 10, 10]);
    expect(formBox({ typ: "rechteck", x: 0, y: 0, b: 40, t: 20, loch: false, winkel: 90 })).toEqual([10, -10, 30, 30]);
    // Eckpunkte des gedrehten Rechtecks gehören zu den Fangpunkten
    const ecken = fangpunkteVon(quadrat);
    expect(ecken.some(([x, y]) => Math.abs(x - 5) < 1e-6 && Math.abs(y - (5 + 5 * Math.SQRT2)) < 1e-3)).toBe(true);
    // Kreismuster: Rechteck wandert auf den Kreis und dreht mit
    const platte: Form = { typ: "rechteck", x: 18, y: -2, b: 4, t: 4, loch: true };
    const kopien = kreismuster(platte, [0, 0], 4, 360);
    expect(kopien).toHaveLength(3);
    const k = kopien[0] as { x: number; y: number; winkel: number };
    expect(k.x + 2).toBeCloseTo(0, 3);
    expect(k.y + 2).toBeCloseTo(20, 3);
    expect(k.winkel).toBe(90);
    expect((kopien[1] as { winkel: number }).winkel).toBe(180);
    // Spiegeln: Mitte wird gespiegelt, Winkel wechselt das Vorzeichen
    const schraeg: Form = { typ: "rechteck", x: 0, y: 0, b: 10, t: 4, loch: false, winkel: 30 };
    const g = spiegeln(schraeg, "x", 20, 5) as { x: number; y: number; winkel: number };
    expect(g.x + 5).toBeCloseTo(35, 3);
    expect(g.y).toBe(0);
    expect(g.winkel).toBe(-30);
    expect((spiegeln(g as unknown as Form, "x", 20, 5) as { winkel: number }).winkel).toBe(30);
    expect(massangaben(schraeg, 3)[0].text).toBe("10 × 4 ∠ 30°");
  });

  it("ändert Maße per Eingabe und lehnt ungültige Werte ab", () => {
    const rechteck: Form = { typ: "rechteck", x: 5, y: 5, b: 40, t: 20, loch: false, radius: 9 };
    expect(masseSetzen(rechteck, "b", "55,5")).toMatchObject({ x: 5, y: 5, b: 55.5, t: 20, radius: 9 });
    // Radius schrumpft mit der kürzeren Seite mit
    expect(masseSetzen(rechteck, "t", "10")).toMatchObject({ t: 10, radius: 5 });
    expect(masseSetzen({ ...rechteck, radius: undefined }, "t", "10")).not.toHaveProperty("radius", 5);
    const kreis: Form = { typ: "kreis", x: 10, y: 10, r: 3, loch: true };
    expect(masseSetzen(kreis, "d", "8")).toMatchObject({ x: 10, y: 10, r: 4 });
    expect(masseSetzen(kreis, "d", "")).toBeNull();
    expect(masseSetzen(kreis, "d", "abc")).toBeNull();
    expect(masseSetzen(kreis, "d", "0,2")).toBeNull();
    expect(masseSetzen(kreis, "b", "5")).toBeNull();
    expect(masswertText(rechteck, "b")).toBe("40");
    expect(masswertText(kreis, "d")).toBe("6");
    expect(masswertText({ ...rechteck, b: 12.5 }, "b")).toBe("12,5");
    // nur Rechteck und Kreis haben änderbare Maße
    expect(massangaben(rechteck, 4).map((m) => m.feld)).toEqual(["b", "t"]);
    expect(massangaben(kreis, 4).map((m) => m.feld)).toEqual(["d"]);
    expect(massangaben({ typ: "polygon", punkte: [[0, 0], [5, 0], [0, 5]], loch: false }, 4)[0].feld).toBeUndefined();
  });
});

describe("Vieleck-Punkte bearbeiten", () => {
  const dreieck = polygonAus([[0, 0], [10, 0], [0, 10]], false) as Extract<Form, { typ: "polygon" }>;
  it("verschiebt einen Punkt", () => {
    const f = punktVerschieben(dreieck, 1, [20, 5]) as typeof dreieck;
    expect(f.punkte).toEqual([[0, 0], [20, 5], [0, 10]]);
    expect(dreieck.punkte[1]).toEqual([10, 0]);
  });
  it("fügt in der Kantenmitte ein, auch an der Schlusskante", () => {
    expect((punktEinfuegen(dreieck, 0) as typeof dreieck).punkte).toEqual([[0, 0], [5, 0], [10, 0], [0, 10]]);
    expect((punktEinfuegen(dreieck, 2) as typeof dreieck).punkte).toEqual([[0, 0], [10, 0], [0, 10], [0, 5]]);
  });
  it("löscht, behält aber drei Punkte", () => {
    const vier = punktEinfuegen(dreieck, 0);
    expect((punktLoeschen(vier, 1) as typeof dreieck).punkte).toHaveLength(3);
    expect(punktLoeschen(dreieck, 0)).toBe(dreieck);
  });
  it("erkennt Selbstschnitt", () => {
    expect(polygonSelbstschnitt([[0, 0], [10, 10], [10, 0], [0, 10]])).toBe(true);
    expect(polygonSelbstschnitt([[0, 0], [10, 0], [10, 10], [0, 10]])).toBe(false);
  });
});

describe("Gruppen", () => {
  const a = rechteckAus([0, 0], [10, 10], false) as Form;
  const b = kreisAus([30, 5], [35, 5], false) as Form;
  const c = rechteckAus([100, 100], [110, 110], false) as Form;
  it("gemeinsame Box und Verschieben nur der Gewählten", () => {
    expect(gruppeBox([a, b, c], [0, 1])).toEqual([0, 0, 35, 10]);
    const neu = gruppeVerschieben([a, b, c], [0, 1], 5, 2);
    expect(formBox(neu[0])).toEqual([5, 2, 15, 12]);
    expect(formBox(neu[2])).toEqual([100, 100, 110, 110]);
  });
  it("Kopieren hängt an und liefert die Indizes", () => {
    const r = gruppeKopieren([a, b, c], [1, 0], 0, 20);
    expect(r.formen).toHaveLength(5);
    expect(r.neu).toEqual([3, 4]);
    expect(formBox(r.formen[3])).toEqual([0, 20, 10, 30]);
  });
  it("Spiegeln an der Gruppenmitte lässt die Gruppenbox stehen", () => {
    const sp = gruppeSpiegeln([a, b, c], [0, 1], "x", 10);
    expect(gruppeBox(sp, [0, 1])).toEqual([0, 0, 35, 10]);
    expect(formBox(sp[0])[0]).toBeCloseTo(25);
    expect(sp[2]).toBe(c);
  });
});

describe("Langloch, Text und Drehteil", () => {
  it("Langloch ist ein Rechteck mit vollem Radius und Winkel", () => {
    const f = langlochAus([10, 10], [30, 10], 6, true) as Extract<Form, { typ: "rechteck" }>;
    expect(f).toMatchObject({ typ: "rechteck", x: 7, y: 7, b: 26, t: 6, radius: 3, loch: true });
    expect(f.winkel).toBeUndefined();
    const schraeg = langlochAus([0, 0], [10, 10], 4, false) as Extract<Form, { typ: "rechteck" }>;
    expect(schraeg.winkel).toBe(45);
    expect(langlochAus([0, 0], [0, 0], 4, false)).toBeNull();
    expect(langlochAus([0, 0], [10, 0], 0.1, false)).toBeNull();
  });
  it("Text: Maße wie im Sidecar", () => {
    expect(textMasse("AB", 7)).toEqual({ b: 11, t: 7 });
    expect(textNormal("Größe")).toBe("GROESSE");
    expect(textMasse("", 7).b).toBe(0);
  });
  it("Außenbox enthält das Drehprofil", () => {
    const teil = { formen: [], profil: [[0, 0], [10, 0], [5, 8]] as [number, number][], dreh_x_mm: 12, dreh_y_mm: 12 };
    expect(aussenBox(teil)).toEqual([2, 2, 22, 22]);
    expect(aussenBox({ formen: [], profil: [], dreh_x_mm: 0, dreh_y_mm: 0 })).toBeNull();
  });
});

describe("Texthöhe", () => {
  it("zweiter erhabener Text sitzt auf der Platte, nicht auf dem ersten Text", () => {
    const platte = rechteckAus([0, 0], [60, 40], false) as Form;
    const text1: Form = { typ: "text", x: 2, y: 2, text: "A", schrift_mm: 5, loch: false, z_mm: 10, h_mm: 0.6 };
    const teil = { formen: [platte, text1], hoehe_mm: 10, profil: [], dreh_x_mm: 0, dreh_y_mm: 0 };
    expect(traghoehe(teil, [30, 20])).toBe(10);
    expect(traghoehe({ ...teil, formen: [platte] }, [30, 20])).toBe(10);
  });
  it("Stufe: Text auf der höheren Form", () => {
    const platte = rechteckAus([0, 0], [60, 40], false) as Form;
    const stufe = { ...(rechteckAus([10, 10], [30, 30], false) as Form), z_mm: 5, h_mm: 15 } as Form;
    const teil = { formen: [platte, stufe], hoehe_mm: 5, profil: [], dreh_x_mm: 0, dreh_y_mm: 0 };
    expect(traghoehe(teil, [20, 20])).toBe(20);
    expect(traghoehe(teil, [50, 5])).toBe(5);
  });
  it("Punkt außerhalb aller Formen nimmt die höchste Oberkante ohne Text", () => {
    const platte = rechteckAus([0, 0], [60, 40], false) as Form;
    expect(traghoehe({ formen: [platte], hoehe_mm: 8, profil: [], dreh_x_mm: 0, dreh_y_mm: 0 }, [100, 100])).toBe(8);
  });
});

describe("Tragende Fläche genau bestimmen", () => {
  const platte = { ...(rechteckAus([0, 0], [100, 100], false) as Form), h_mm: 4 } as Form;
  const zylinder = { typ: "kreis", x: 30, y: 30, r: 20, loch: false, z_mm: 0, h_mm: 12 } as Form;
  const teil = { formen: [platte, zylinder], hoehe_mm: 4, profil: [], dreh_x_mm: 0, dreh_y_mm: 0 };
  it("Punkt in der Umrissbox des Zylinders, aber außerhalb des Kreises: Plattenhöhe", () => {
    expect(formEnthaelt(zylinder, [49, 49])).toBe(false); // Abstand 26,9 mm > 20
    expect(traghoehe(teil, [49, 49])).toBe(4);
  });
  it("Punkt im Kreis: die höhere Form trägt", () => {
    expect(formEnthaelt(zylinder, [40, 30])).toBe(true);
    expect(traghoehe(teil, [40, 30])).toBe(12);
  });
  it("Vieleck, gedrehtes und abgerundetes Rechteck", () => {
    const dreieck: Form = { typ: "polygon", punkte: [[0, 0], [40, 0], [0, 40]], loch: false };
    expect(formEnthaelt(dreieck, [10, 10])).toBe(true);
    expect(formEnthaelt(dreieck, [30, 30])).toBe(false); // in der Umrissbox, hinter der Hypotenuse
    const gedreht = { ...(rechteckAus([0, 0], [40, 10], false) as Form), winkel: 90 } as Form;
    expect(formEnthaelt(gedreht, [20, 25])).toBe(true); // um die Mitte (20/5) gedreht: ragt nach oben und unten
    expect(formEnthaelt(gedreht, [35, 5])).toBe(false);
    const rund = { ...(rechteckAus([0, 0], [20, 20], false) as Form), radius: 8 } as Form;
    expect(formEnthaelt(rund, [0.5, 0.5])).toBe(false); // Ecke abgerundet
    expect(formEnthaelt(rund, [10, 10])).toBe(true);
  });

  it("liefert automatische Baumnamen, 3D-Verschiebung und Z-Drehung", () => {
    const q1: Form = { typ: "rechteck", x: 0, y: 0, b: 80, t: 60, h_mm: 10, loch: false };
    const q2: Form = { typ: "rechteck", x: 0, y: 0, b: 80, t: 60, h_mm: 10, loch: false };
    const b1: Form = { typ: "kreis", x: 40, y: 30, r: 5, loch: true };
    const alle = [q1, q2, b1];
    expect(formAnzeigename(q1, 0, alle)).toBe("Quader 1");
    expect(formAnzeigename(q2, 1, alle)).toBe("Quader 2");
    expect(formAnzeigename(b1, 2, alle)).toBe("Bohrung (Kreis) 1");
    expect(formVerschieben3D(q2, 80, 0, 10)).toMatchObject({ x: 80, y: 0, z_mm: 10 });
    expect(formHatDrehachse(q1)).toBe(true);
    expect(formHatDrehachse(b1)).toBe(false);
    expect(formDrehen(q1, 90)).toMatchObject({ winkel: 90 });

    const basis = {
      ...neuesTeil([]),
      formen: [{ ...q1, fid: "f-q1" }, { ...b1, fid: "f-b1" }],
      bedingungen: [{ art: "mittig" as const, quelle: "f-q1", ziel: "f-b1" }],
    };
    const kopie = teilDuplizieren(basis, [basis], [90, 0, 0]);
    expect(kopie.id).toBe("E2");
    expect(kopie.x_mm).toBe(90);
    expect(kopie.formen[0].fid).not.toBe("f-q1");
    expect(kopie.bedingungen?.[0].quelle).toBe(kopie.formen[0].fid);
    expect(kopie.bedingungen?.[0].ziel).toBe(kopie.formen[1].fid);
    expect(teilVerschieben3D(kopie, 10, 5, 3)).toMatchObject({ x_mm: 100, y_mm: 5, z_mm: 3 });
  });

  it("richtet zwei getrennte Bauteile (inkl. Drehung, Z-Aufsetzen und Abstand) sauber zueinander aus", () => {
    const basis = {
      ...neuesTeil([]),
      x_mm: 10,
      y_mm: 20,
      z_mm: 0,
      hoehe_mm: 15,
      formen: [{ typ: "rechteck" as const, x: 0, y: 0, b: 80, t: 40, h_mm: 15, loch: false }],
    };
    const ziel = {
      ...neuesTeil([basis]),
      x_mm: 150,
      y_mm: 100,
      z_mm: 0,
      hoehe_mm: 10,
      drehung: 90,
      formen: [{ typ: "rechteck" as const, x: 0, y: 0, b: 40, t: 20, h_mm: 10, loch: false }],
    };
    // Gedrehtes Ziel (40x20 um 90° um Zentrum (20,10)) hat effektive lokale Box x=[10..30], y=[-10..30]
    expect(teilWeltBox(basis)).toEqual([10, 20, 0, 90, 60, 15]);
    expect(teilWeltBox(ziel)).toEqual([160, 90, 0, 180, 130, 10]);

    const rechts = bauteileAusrichten(basis, ziel, "rechts");
    expect(teilWeltBox(rechts)?.[3]).toBe(90);
    expect(rechts.drehung).toBe(90);

    const mittigX = bauteileAusrichten(basis, ziel, "mitte_x");
    const mBox = teilWeltBox(mittigX)!;
    expect((mBox[0] + mBox[3]) / 2).toBe(50);

    const aufgesetzt = bauteileAusrichten(basis, ziel, "aufsetzen_z");
    expect(teilWeltBox(aufgesetzt)?.[2]).toBe(15);

    const mitAbstand = bauteileAusrichten(basis, ziel, "abstand_x", 5);
    expect(teilWeltBox(mitAbstand)?.[0]).toBe(95);
  });

  it("setzt 3D-Maße (inkl. Höhe und Ellipse) sicher und lehnt ungültige Werte ab", () => {
    const q: Form = { typ: "rechteck", x: 0, y: 0, b: 40, t: 25, h_mm: 10, loch: false };
    expect(masseSetzen(q, "b", "55,5")).toMatchObject({ b: 55.5, t: 25 });
    expect(masseSetzen(q, "h", "14.2")).toMatchObject({ h_mm: 14.2 });
    expect(masseSetzen(q, "b", "-5")).toBeNull();
    expect(masseSetzen(q, "h", "0")).toBeNull();
    expect(masseSetzen(q, "b", "abc")).toBeNull();

    const el: Form = { typ: "ellipse", x: 20, y: 10, rx: 20, ry: 10, loch: false };
    expect(masseSetzen(el, "b", "60")).toMatchObject({ rx: 30 });
    expect(masseSetzen(el, "t", "30")).toMatchObject({ ry: 15 });
  });

  it("kombiniert zwei Bauteile nicht-destruktiv (inkl. Drehung) und lehnt STL-Modelle ab", () => {
    const t1 = {
      ...neuesTeil([]),
      x_mm: 0,
      y_mm: 0,
      hoehe_mm: 10,
      formen: [{ typ: "rechteck" as const, fid: "b1", x: 0, y: 0, b: 40, t: 30, h_mm: 10, loch: false }],
    };
    const t2 = {
      ...neuesTeil([t1]),
      x_mm: 20,
      y_mm: 15,
      hoehe_mm: 12,
      drehung: 45,
      formen: [{ typ: "rechteck" as const, fid: "b2", x: 0, y: 0, b: 10, t: 10, loch: false }],
    };
    const abzug = booleschKombinieren([t1, t2], t1.id, [t1.id, t2.id], [], "abziehen");
    expect(abzug.ok).toBe(true);
    if (abzug.ok) {
      expect(abzug.teile).toHaveLength(1);
      expect(abzug.teile[0].formen).toHaveLength(2);
      expect(abzug.teile[0].formen[1]).toMatchObject({ operation: "abziehen", loch: true, h_mm: 12, winkel: 45 });
    }

    const stl = {
      ...neuesTeil([t1]),
      mesh_stl: { stl_b64: "", dateiname: "a.stl", bbox_mm: [0, 0, 0, 10, 10, 10] as [number, number, number, number, number, number], dreiecke: 12 },
    };
    const fehler = booleschKombinieren([t1, stl], t1.id, [t1.id, stl.id], [], "vereinigen");
    expect(fehler.ok).toBe(false);
  });

  it("erzeugt aus Flächen-Skizzen parametrische Extrusionen und Taschen auf Ober- und Seitenflächen", () => {
    const basis = {
      ...neuesTeil([]),
      hoehe_mm: 10,
      formen: [{ typ: "rechteck" as const, fid: "b1", x: 0, y: 0, b: 60, t: 40, h_mm: 10, loch: false }],
    };
    const obenAufbau = flaecheSkizzeAnwenden(basis, {
      flaeche: "oben",
      kontur: "kreis",
      operation: "aufbauen",
      u_mm: 30,
      v_mm: 20,
      b_mm: 12,
      h_mm: 12,
      d_mm: 10,
      tiefe_mm: 8,
    });
    expect(obenAufbau.formen).toHaveLength(2);
    expect(obenAufbau.formen[1]).toMatchObject({ typ: "kreis", z_mm: 10, h_mm: 8, loch: false, operation: "vereinigen" });

    const seiteAufbau = flaecheSkizzeAnwenden(basis, {
      flaeche: "vorne",
      kontur: "rechteck",
      operation: "aufbauen",
      u_mm: 30,
      v_mm: 5,
      b_mm: 12,
      h_mm: 6,
      d_mm: 10,
      tiefe_mm: 5,
    });
    expect(seiteAufbau.seitenloecher).toHaveLength(1);
    expect(seiteAufbau.seitenloecher?.[0]).toMatchObject({
      seite: "vorne",
      art: "rechteck",
      operation: "aufbauen",
      tiefe_mm: 5,
    });
  });

  it("Phase 10: erhält Bohrungen beim Booleschen Vereinigen und verkürzt Organizer (180 -> 170 mm) parametrisch", () => {
    const t1 = {
      ...neuesTeil([]),
      id: "E1",
      hoehe_mm: 10,
      formen: [{ typ: "rechteck" as const, fid: "b1", x: 0, y: 0, b: 30, t: 30, h_mm: 10, loch: false }],
    };
    const t2 = {
      ...neuesTeil([t1]),
      id: "E2",
      x_mm: 30,
      hoehe_mm: 10,
      formen: [
        { typ: "rechteck" as const, fid: "b2", x: 0, y: 0, b: 30, t: 30, h_mm: 10, loch: false },
        { typ: "kreis" as const, fid: "loch2", x: 15, y: 15, r: 5, loch: true, operation: "abziehen" as const },
      ],
    };
    const kombi = booleschKombinieren([t1, t2], "E1", ["E1", "E2"], [], "vereinigen");
    expect(kombi.ok).toBe(true);
    if (!kombi.ok) return;
    const loch = kombi.teile[0].formen.find((f) => f.typ === "kreis");
    expect(loch).toMatchObject({ loch: true, operation: "abziehen" });

    // Organizer 144 x 170 x 50 mm mit gekoppelten Außenwänden + 5 gleichmäßig verteilten Trennwänden
    const org = {
      ...neuesTeil([]),
      hoehe_mm: 50,
      formen: [
        { typ: "rechteck" as const, fid: "boden", x: 0, y: 0, b: 144, t: 170, z_mm: 0, h_mm: 2, loch: false },
        { typ: "rechteck" as const, fid: "wand_h", x: 0, y: 178, b: 144, t: 2, z_mm: 2, h_mm: 48, loch: false },
        { typ: "rechteck" as const, fid: "wand_l", x: 0, y: 0, b: 2, t: 180, z_mm: 2, h_mm: 48, loch: false },
        { typ: "rechteck" as const, fid: "trenn_1", x: 2, y: 30, b: 140, t: 2, z_mm: 2, h_mm: 48, loch: false },
        { typ: "rechteck" as const, fid: "trenn_5", x: 2, y: 148, b: 140, t: 2, z_mm: 2, h_mm: 48, loch: false },
      ],
      bedingungen: [
        { art: "breite_gleich" as const, quelle: "boden", ziel: "wand_h" },
        { art: "randabstand" as const, quelle: "boden", ziel: "wand_h", seite_x: "links" as const, abstand_x: 0, seite_y: "oben" as const, abstand_y: 0 },
        { art: "tiefe_gleich" as const, quelle: "boden", ziel: "wand_l" },
        { art: "breite_gleich" as const, quelle: "boden", ziel: "trenn_1", dx: -4 },
        { art: "verteilt_y" as const, quelle: "boden", ziel: "trenn_1", index: 1, anzahl: 5, abstand_y: 2 },
        { art: "breite_gleich" as const, quelle: "boden", ziel: "trenn_5", dx: -4 },
        { art: "verteilt_y" as const, quelle: "boden", ziel: "trenn_5", index: 5, anzahl: 5, abstand_y: 2 },
      ],
    };
    const geloest = bedingungenAnwenden(org);
    expect(geloest.formen[1]).toMatchObject({ y: 168, b: 144, t: 2 });
    expect(geloest.formen[2]).toMatchObject({ b: 2, t: 170 });
    expect(geloest.formen[3]).toMatchObject({ y: 28, b: 140, t: 2 });
    expect(geloest.formen[4]).toMatchObject({ y: 140, b: 140, t: 2 });

    // Phase 10.1: Subtraktion eines Schneidkörpers mit Loch erhält bool_gruppe
    const schneiderMitLoch = {
      ...neuesTeil([t1]),
      id: "E3",
      formen: [
        { typ: "rechteck" as const, fid: "s1", x: 5, y: 5, b: 20, t: 20, h_mm: 10, loch: false },
        { typ: "kreis" as const, fid: "s2", x: 15, y: 15, r: 4, loch: true, operation: "abziehen" as const },
      ],
    };
    const sub = booleschKombinieren([t1, schneiderMitLoch], "E1", ["E1", "E3"], [], "abziehen");
    expect(sub.ok).toBe(true);
    if (sub.ok) {
      expect(sub.teile[0].formen[1].bool_gruppe).toBeTruthy();
      expect(sub.teile[0].formen[2].bool_gruppe).toBe(sub.teile[0].formen[1].bool_gruppe);
      expect(sub.teile[0].formen[2]).toMatchObject({ loch: true, operation: "abziehen", bool_op: "abziehen" });
    }
  });

  it("Phase 10.2: Übernimmt Seiten-Features beim booleschen Kombinieren und führt abhängige Taschen nach", () => {
    const t1 = {
      ...neuesTeil([]),
      id: "B1",
      hoehe_mm: 15,
      formen: [{ typ: "rechteck" as const, fid: "f1", x: 0, y: 0, b: 20, t: 20, h_mm: 15, loch: false }],
    };
    const t2 = {
      ...neuesTeil([t1]),
      id: "B2",
      x_mm: 20,
      hoehe_mm: 15,
      formen: [{ typ: "rechteck" as const, fid: "f2", x: 0, y: 0, b: 20, t: 20, h_mm: 15, loch: false }],
      seitenloecher: [
        { id: "sl_1", seite: "vorne" as const, art: "rechteck" as const, operation: "abziehen" as const, pos_mm: 10, z_mm: 7.5, b_mm: 4, h_mm: 4, tiefe_mm: 3 },
      ],
    };
    const komb = booleschKombinieren([t1, t2], "B1", ["B1", "B2"], [], "vereinigen");
    expect(komb.ok).toBe(true);
    if (komb.ok) {
      const ergebnis = komb.teile[0];
      expect(ergebnis.seitenloecher?.length).toBe(1);
      expect(ergebnis.seitenloecher![0].bool_gruppe).toBe(ergebnis.formen[1].bool_gruppe);
      expect(ergebnis.seitenloecher![0].pos_mm).toBe(30);
    }

    // Grundkörper -> Aufsatz (h=3 -> 5) -> Tasche (bezug_fid auf Aufsatz)
    let teil: Eigenteil = {
      ...neuesTeil([]),
      hoehe_mm: 10,
      formen: [{ typ: "rechteck" as const, fid: "grund", x: 0, y: 0, b: 40, t: 40, z_mm: 0, h_mm: 10, loch: false }],
    };
    teil = flaecheSkizzeAnwenden(teil, {
      flaeche: "oben",
      kontur: "rechteck",
      operation: "aufbauen",
      u_mm: 20,
      v_mm: 20,
      b_mm: 20,
      h_mm: 20,
      d_mm: 20,
      tiefe_mm: 3,
    });
    const aufsatzFid = teil.formen[1].fid!;
    teil = flaecheSkizzeAnwenden(teil, {
      flaeche: "oben",
      kontur: "rechteck",
      operation: "abziehen",
      u_mm: 20,
      v_mm: 20,
      b_mm: 8,
      h_mm: 8,
      d_mm: 8,
      tiefe_mm: 2,
    });
    expect(teil.formen[2].bezug_fid).toBe(aufsatzFid);
    expect(teil.formen[2].z_mm).toBe(11);

    // Aufsatzhöhe 3 -> 5 mm ändern und Abhängigkeiten nachführen
    const geaendert = {
      ...teil,
      formen: teil.formen.map((f, i) => (i === 1 ? { ...f, h_mm: 5 } : f)),
    };
    const nach = formAbhaengigkeitenAktualisieren(geaendert);
    expect(nach.formen[2].z_mm).toBe(13);
    expect(nach.formen[2].h_mm).toBe(3);

    // Verlorene Referenz erkennen, wenn Aufsatz gelöscht wird
    const ohneAufsatz = { ...nach, formen: [nach.formen[0], nach.formen[2]] };
    expect(verloreneFormBezuege(ohneAufsatz).length).toBe(1);
  });

  it("Phase 10.3: Rekonstruiert fehlende bezug_fid in alten Projekten und blockiert mehrdeutige Zuordnungen", () => {
    const altTeil: Eigenteil = {
      ...neuesTeil([]),
      hoehe_mm: 10,
      formen: [
        { typ: "rechteck", x: 0, y: 0, b: 40, t: 40, z_mm: 0, h_mm: 10, loch: false },
        { typ: "rechteck", x: 5, y: 5, b: 20, t: 20, z_mm: 10, h_mm: 3, loch: false },
        { typ: "rechteck", x: 10, y: 10, b: 8, t: 8, z_mm: 11, h_mm: 3, loch: true, operation: "abziehen" },
      ],
    };
    const geaendert: Eigenteil = {
      ...altTeil,
      formen: altTeil.formen.map((f, i) => (i === 1 ? { ...f, h_mm: 5 } : f)),
    };
    const nach = formAbhaengigkeitenAktualisieren(alteBezuegeVorAenderungUebernehmen(altTeil, geaendert));
    expect(nach.formen[2].z_mm).toBe(13);
    expect(nach.formen[2].h_mm).toBe(3);
    expect(nach.formen[2].bezug_fid).toBeTruthy();

    // Mehrdeutig: Zwei Aufsätze bei Z=10..13 überlappen dieselbe Tasche -> nicht raten!
    const mehrdeutig: Eigenteil = {
      ...neuesTeil([]),
      hoehe_mm: 10,
      formen: [
        { typ: "rechteck", x: 0, y: 0, b: 40, t: 40, z_mm: 0, h_mm: 10, loch: false },
        { typ: "rechteck", x: 5, y: 5, b: 20, t: 20, z_mm: 10, h_mm: 3, loch: false },
        { typ: "rechteck", x: 8, y: 8, b: 20, t: 20, z_mm: 10, h_mm: 3, loch: false },
        { typ: "rechteck", x: 10, y: 10, b: 6, t: 6, z_mm: 11, h_mm: 3, loch: true, operation: "abziehen" },
      ],
    };
    const rek = alteBezuegeRekonstruieren(mehrdeutig);
    expect(rek.mehrdeutig.length).toBe(1);
    expect(rek.teil.formen[3].bezug_fid).toBeUndefined();

    // Phase 10.4 (1): Unabhängige Körper ohne XY-Überlappung dürfen bei gleicher Z-Höhe NICHT verknüpft werden
    const unabhaengig: Eigenteil = {
      ...neuesTeil([]),
      hoehe_mm: 10,
      formen: [
        { typ: "rechteck", fid: "u1", x: 0, y: 0, b: 20, t: 20, z_mm: 0, h_mm: 10, loch: false },
        { typ: "rechteck", fid: "u2", x: 40, y: 0, b: 20, t: 20, z_mm: 10, h_mm: 5, loch: false },
        { typ: "rechteck", fid: "u_touch", x: 20, y: 0, b: 10, t: 20, z_mm: 10, h_mm: 5, loch: false },
        { typ: "rechteck", fid: "u_gestapelt", x: 5, y: 5, b: 10, t: 10, z_mm: 10, h_mm: 5, loch: false },
      ],
    };
    const uEdit: Eigenteil = {
      ...unabhaengig,
      formen: unabhaengig.formen.map((f, i) => (i === 0 ? { ...f, h_mm: 12 } : f)),
    };
    const uRes = aenderungMitBezugPruefen(unabhaengig, uEdit);
    expect(uRes.ok).toBe(true);
    if (uRes.ok) {
      expect(uRes.teil.formen[1].z_mm).toBe(10);
      expect(uRes.teil.formen[1].bezug_fid).toBeUndefined();
      expect(uRes.teil.formen[2].z_mm).toBe(10);
      expect(uRes.teil.formen[2].bezug_fid).toBeUndefined();
      expect(uRes.teil.formen[3].z_mm).toBe(12);
      expect(uRes.teil.formen[3].bezug_fid).toBe("u1");
    }

    // Phase 10.4 (2): Mehrdeutige Referenz blockiert Änderung vollständig, bis Vorgänger manuell gewählt wird
    const mEdit = {
      ...mehrdeutig,
      formen: mehrdeutig.formen.map((f, i) => (i === 1 ? { ...f, h_mm: 5 } : f)),
    };
    const mBlock = aenderungMitBezugPruefen(mehrdeutig, mEdit);
    expect(mBlock.ok).toBe(false);

    // Nach manueller Neuauswahl + Speichern/Laden funktioniert die Änderung
    const manuell: Eigenteil = {
      ...mehrdeutig,
      formen: mehrdeutig.formen.map((f, i) =>
        i === 1 ? { ...f, fid: "aufsatz_1" } : i === 3 ? { ...f, bezug_fid: "aufsatz_1", bezug_tiefe_mm: 2 } : f,
      ),
    };
    const geladen = teilVonServer(JSON.parse(JSON.stringify(manuell)) as Record<string, unknown>);
    const nachManuell = aenderungMitBezugPruefen(geladen, {
      ...geladen,
      formen: geladen.formen.map((f, i) => (i === 1 ? { ...f, h_mm: 5 } : f)),
    });
    expect(nachManuell.ok).toBe(true);
    if (nachManuell.ok) {
      expect(nachManuell.teil.formen[3].z_mm).toBe(13);
      expect(nachManuell.teil.formen[3].bezug_fid).toBe("aufsatz_1");
    }

    // Phase 10.5 (1): Zwei Kreise (10,10, r=10) und (27,27, r=10) haben überlappende BBox, sind aber getrennt -> keine Verknüpfung!
    const kreisGetrennt: Eigenteil = {
      ...neuesTeil([]),
      hoehe_mm: 10,
      formen: [
        { typ: "kreis", fid: "kA", x: 10, y: 10, r: 10, z_mm: 0, h_mm: 10, loch: false },
        { typ: "kreis", fid: "kB", x: 27, y: 27, r: 10, z_mm: 10, h_mm: 5, loch: false },
        { typ: "kreis", fid: "kC", x: 22, y: 10, r: 10, z_mm: 10, h_mm: 5, loch: false },
      ],
    };
    const kRes = aenderungMitBezugPruefen(kreisGetrennt, {
      ...kreisGetrennt,
      formen: kreisGetrennt.formen.map((f, i) => (i === 0 ? { ...f, h_mm: 12 } : f)),
    });
    expect(kRes.ok).toBe(true);
    if (kRes.ok) {
      expect(kRes.teil.formen[1].z_mm).toBe(10);
      expect(kRes.teil.formen[1].bezug_fid).toBeUndefined();
      expect(kRes.teil.formen[2].z_mm).toBe(12);
      expect(kRes.teil.formen[2].bezug_fid).toBe("kA");
    }

    // Phase 10.5 (2): Alte Tasche OHNE fid + zwei Träger -> Löschen, Deaktivieren, Ersetzen eines Trägers blockiert!
    const altOhneFid: Eigenteil = {
      ...neuesTeil([]),
      hoehe_mm: 10,
      formen: [
        { typ: "rechteck", x: 0, y: 0, b: 50, t: 50, z_mm: 0, h_mm: 10, loch: false },
        { typ: "rechteck", x: 5, y: 5, b: 25, t: 25, z_mm: 10, h_mm: 3, loch: false },
        { typ: "rechteck", x: 10, y: 10, b: 25, t: 25, z_mm: 10, h_mm: 3, loch: false },
        { typ: "rechteck", x: 12, y: 12, b: 8, t: 8, z_mm: 11, h_mm: 3, loch: true, operation: "abziehen" },
      ],
    };
    expect(aenderungMitBezugPruefen(altOhneFid, { ...altOhneFid, formen: altOhneFid.formen.filter((_, i) => i !== 1) }).ok).toBe(false);
    expect(
      aenderungMitBezugPruefen(altOhneFid, {
        ...altOhneFid,
        formen: altOhneFid.formen.map((f, i) => (i === 1 ? { ...f, aktiv: false } : f)),
      }).ok,
    ).toBe(false);
    expect(
      aenderungMitBezugPruefen(altOhneFid, {
        ...altOhneFid,
        formen: altOhneFid.formen.map((f, i) => (i === 1 ? { ...f, b: 12 } : f)),
      }).ok,
    ).toBe(false);
    // Tasche selbst löschen bleibt erlaubt
    expect(aenderungMitBezugPruefen(altOhneFid, { ...altOhneFid, formen: altOhneFid.formen.filter((_, i) => i !== 3) }).ok).toBe(true);
  });
});
