import { describe, expect, it } from "vitest";
import {
  abmessungenEntlang,
  achsenVonStarr,
  koerperPick,
  merkmalAusTreffer,
  merkmalWaehlen,
  messungLoeschen,
  modusBeenden,
  modusUmschalten,
  netzKugel,
  netzQuader,
  netzTransformieren,
  netzVolumen,
  netzZylinder,
  neueMessung,
  punktWelt,
  starrDrehungUm,
  starrMal,
  starrVerschiebung,
  statusText,
  werteAus,
  zustandAnfang,
  type Genau,
  type MessPick,
  type MessZustand,
  type NetzRoh,
  type Starr,
  type V3,
} from "./messen_kern";

function richtung(s: Starr, v: V3): V3 {
  const w = punktWelt(s, v);
  const o = punktWelt(s, [0, 0, 0]);
  const d: V3 = [w[0] - o[0], w[1] - o[1], w[2] - o[2]];
  const l = Math.hypot(...d);
  return [d[0] / l, d[1] / l, d[2] / l];
}

function pick(netz: NetzRoh, punkt: V3, normal: V3, genau: Genau = "exakt"): MessPick {
  return merkmalAusTreffer({ punkt, normal, netz, genau, teilSchluessel: "Q" });
}

function aktiv(): MessZustand {
  return modusUmschalten(zustandAnfang());
}

describe("Starrkörper", () => {
  it("dreht um Z im Rechtssystem", () => {
    const p = punktWelt(starrDrehungUm(90, [0, 0, 1]), [1, 0, 0]);
    expect(p[0]).toBeCloseTo(0, 6);
    expect(p[1]).toBeCloseTo(1, 6);
    expect(p[2]).toBeCloseTo(0, 6);
  });

  it("wendet Drehung und Verschiebung nacheinander an", () => {
    const s = starrMal(starrVerschiebung(10, 0, 0), starrDrehungUm(90, [0, 0, 1]));
    const p = punktWelt(s, [1, 0, 0]);
    expect(p[0]).toBeCloseTo(10, 6);
    expect(p[1]).toBeCloseTo(1, 6);
    expect(p[2]).toBeCloseTo(0, 6);
  });
});

describe("Quader mit bekannten Maßen", () => {
  const netz = netzQuader(60, 40, 25);

  it("misst Kantenlänge, Flächenabstand, Volumen und Abmessung", () => {
    expect(netzVolumen(netz)).toBeCloseTo(60000, 4);
    const kante = pick(netz, [30, 0, 0], [0, -1, 0]);
    expect(kante.merkmal.art).toBe("kante");
    const laenge = werteAus([kante.merkmal]).werte.find((w) => w.art === "kantenlaenge");
    expect(laenge?.wert).toBeCloseTo(60, 4);
    expect(laenge?.genau).toBe("exakt");
    expect(laenge?.beschriftung).not.toContain("≈");

    const unten = pick(netz, [30, 20, 0], [0, 0, -1]);
    const oben = pick(netz, [30, 20, 25], [0, 0, 1]);
    expect(unten.merkmal.art).toBe("punkt");
    expect(oben.merkmal.art).toBe("punkt");
    const paar = werteAus([unten.merkmal, oben.merkmal], unten.kontext);
    const flaeche = paar.werte.find((w) => w.art === "flaechenabstand");
    expect(flaeche?.wert).toBeCloseTo(25, 4);
    expect(paar.werte.some((w) => w.art === "wandstaerke")).toBe(false);
    const punkte = paar.werte.find((w) => w.art === "abstand");
    expect(punkte?.wert).toBeCloseTo(25, 2);
    expect(punkte?.beschriftung).toContain("Δz");

    const koerper = werteAus([koerperPick(netz, [[1, 0, 0], [0, 1, 0], [0, 0, 1]], "exakt").merkmal]).werte;
    const mass = koerper.find((w) => w.art === "abmessung");
    const vol = koerper.find((w) => w.art === "volumen");
    expect(mass?.beschriftung).toBe("Abmessung 60 × 40 × 25 mm");
    expect(mass?.genau).toBe("exakt");
    expect(vol?.wert).toBeCloseTo(60000, 4);
    expect(vol?.beschriftung).toContain("60 cm³");
    expect(vol?.einheit).toBe("mm³");
  });

  it("nutzt die bestehende Punktmessung für Abstand und Neigung", () => {
    const a = pick(netz, [10, 10, 0], [0, 0, -1]);
    const b = pick(netz, [13, 14, 0], [0, 0, -1]);
    const m = werteAus([a.merkmal, b.merkmal], a.kontext).werte.find((w) => w.art === "abstand");
    expect(m?.wert).toBe(5);
    expect(m?.beschriftung).toContain("Δx 3");
    expect(m?.beschriftung).toContain("Δy 4");
    expect(m?.beschriftung).toContain("Neigung 0");
  });

  it("fasst colineare Teilstücke einer Kante zusammen", () => {
    const geteilt: NetzRoh = {
      punkte: [0, 0, 0, 5, 0, 0, 10, 0, 0, 10, 4, 0, 0, 4, 0],
      dreiecke: [0, 1, 4, 1, 3, 4, 1, 2, 3],
    };
    const kante = pick(geteilt, [2.5, 0, 0], [0, 0, -1]);
    expect(kante.merkmal.art).toBe("kante");
    if (kante.merkmal.art === "kante") expect(Math.hypot(kante.merkmal.b[0] - kante.merkmal.a[0], kante.merkmal.b[1] - kante.merkmal.a[1], kante.merkmal.b[2] - kante.merkmal.a[2])).toBeCloseTo(10, 3);
  });
});

describe("Zylinder mit bekanntem Durchmesser", () => {
  const netz = netzZylinder(10, 20, 32);

  it("liefert Durchmesser und Radius am Mantel und an der Kreisfläche", () => {
    const mantel = pick(netz, [10, 0, 10], [1, 0, 0]);
    expect(mantel.merkmal.art).toBe("flaeche");
    const vomMantel = werteAus([mantel.merkmal]).werte;
    expect(vomMantel.find((w) => w.art === "durchmesser")?.wert).toBeCloseTo(20, 3);
    expect(vomMantel.find((w) => w.art === "radius")?.wert).toBeCloseTo(10, 3);
    expect(vomMantel[0]?.genau).toBe("ungefaehr");
    expect(vomMantel[0]?.beschriftung).toContain("≈");

    const winkel = Math.PI / 32;
    const rand: V3 = [10 * Math.cos(winkel), 10 * Math.sin(winkel), 20];
    const kreis = pick(netz, rand, [0, 0, 1]);
    const vomRand = werteAus([kreis.merkmal]).werte;
    expect(vomRand.find((w) => w.art === "durchmesser")?.wert).toBeCloseTo(20, 3);
    expect(vomRand.find((w) => w.art === "radius")?.wert).toBeCloseTo(10, 3);
  });

  it("misst die Höhe als Abstand der Deckelflächen", () => {
    const unten = pick(netz, [0, 0, 0], [0, 0, -1]);
    const oben = pick(netz, [0, 0, 20], [0, 0, 1]);
    const werte = werteAus([unten.merkmal, oben.merkmal], unten.kontext).werte;
    expect(werte.find((w) => w.art === "flaechenabstand")?.wert).toBeCloseTo(20, 3);
    expect(werte.find((w) => w.art === "durchmesser")?.wert).toBeCloseTo(20, 3);
  });
});

describe("Abstände und Wandstärke", () => {
  it("erkennt die Wandstärke einer dünnen Platte und nicht die eines Vollkörpers", () => {
    const platte = netzQuader(50, 40, 3);
    const oben = pick(platte, [25, 20, 3], [0, 0, 1]);
    const unten = pick(platte, [25, 20, 0], [0, 0, -1]);
    const werte = werteAus([oben.merkmal, unten.merkmal], oben.kontext).werte;
    expect(werte.find((w) => w.art === "wandstaerke")?.wert).toBeCloseTo(3, 4);
    expect(werte.find((w) => w.art === "flaechenabstand")?.wert).toBeCloseTo(3, 4);
    expect(werte.find((w) => w.art === "wandstaerke")?.einheit).toBe("mm");

    const voll = netzQuader(60, 40, 25);
    const a = pick(voll, [30, 20, 25], [0, 0, 1]);
    const b = pick(voll, [30, 20, 0], [0, 0, -1]);
    const ohne = werteAus([a.merkmal, b.merkmal], a.kontext).werte;
    expect(ohne.some((w) => w.art === "wandstaerke")).toBe(false);
    expect(ohne.find((w) => w.art === "flaechenabstand")?.wert).toBeCloseTo(25, 4);
  });

  it("misst die Wandstärke koaxialer Zylinder", () => {
    const aussen = {
      art: "flaeche" as const,
      id: "aussen",
      form: "zylinder" as const,
      stuetz: [10, 0, 5] as V3,
      normal: [1, 0, 0] as V3,
      mitte: [0, 0, 0] as V3,
      achse: [0, 0, 1] as V3,
      radius: 10,
      genau: "exakt" as const,
    };
    const innen = { ...aussen, id: "innen", radius: 8, stuetz: [8, 0, 5] as V3, normal: [-1, 0, 0] as V3 };
    const wand = werteAus([aussen, innen]).werte.find((w) => w.art === "wandstaerke");
    expect(wand?.wert).toBeCloseTo(2, 4);
  });

  it("misst den Abstand paralleler Kanten", () => {
    const k1 = { art: "kante" as const, a: [0, 0, 0] as V3, b: [10, 0, 0] as V3, genau: "exakt" as const };
    const k2 = { art: "kante" as const, a: [0, 5, 0] as V3, b: [10, 5, 0] as V3, genau: "exakt" as const };
    const abstand = werteAus([k1, k2]).werte.find((w) => w.art === "abstand");
    expect(abstand?.wert).toBeCloseTo(5, 4);
  });
});

describe("Winkel", () => {
  it("misst 90° zwischen Flächen und Kanten eines Quaders und 45° zwischen Kanten", () => {
    const netz = netzQuader(60, 40, 25);
    const vorne = pick(netz, [30, 0, 12], [0, -1, 0]);
    const oben = pick(netz, [30, 20, 25], [0, 0, 1]);
    const flaechen = werteAus([vorne.merkmal, oben.merkmal], vorne.kontext).werte.find((w) => w.art === "winkel");
    expect(flaechen?.wert).toBeCloseTo(90, 2);
    expect(flaechen?.einheit).toBe("°");

    const kanteX = { art: "kante" as const, a: [0, 0, 0] as V3, b: [10, 0, 0] as V3, genau: "exakt" as const };
    const kanteY = { art: "kante" as const, a: [0, 0, 0] as V3, b: [0, 10, 0] as V3, genau: "exakt" as const };
    const kante45 = { art: "kante" as const, a: [0, 0, 0] as V3, b: [10, 10, 0] as V3, genau: "exakt" as const };
    expect(werteAus([kanteX, kanteY]).werte.find((w) => w.art === "winkel")?.wert).toBeCloseTo(90, 3);
    expect(werteAus([kanteX, kante45]).werte.find((w) => w.art === "winkel")?.wert).toBeCloseTo(45, 3);
  });
});

describe("importierte STL-Netze", () => {
  it("bleibt innerhalb der Netzgenauigkeit und kennzeichnet die Näherung", () => {
    const kasten = netzQuader(60, 40, 25);
    const kante = pick(kasten, [30, 0, 0], [0, -1, 0], "ungefaehr");
    const laenge = werteAus([kante.merkmal]).werte.find((w) => w.art === "kantenlaenge");
    expect(laenge?.genau).toBe("ungefaehr");
    expect(Math.abs((laenge?.wert ?? 0) - 60)).toBeLessThan(0.05);
    expect(laenge?.beschriftung).toContain("≈");
    expect(netzVolumen(kasten)).toBeCloseTo(60000, 2);

    const zylinder = netzZylinder(10, 20, 24);
    const mantel = pick(zylinder, [10, 0, 10], [1, 0, 0], "ungefaehr");
    const durchmesser = werteAus([mantel.merkmal]).werte.find((w) => w.art === "durchmesser");
    expect(durchmesser?.genau).toBe("ungefaehr");
    expect(Math.abs((durchmesser?.wert ?? 0) - 20)).toBeLessThan(0.05);
    expect(durchmesser?.beschriftung).toContain("≈");
    const soll = Math.PI * 100 * 20;
    expect(Math.abs(netzVolumen(zylinder) - soll) / soll).toBeLessThan(0.02);

    const kugel = netzKugel(8, 24, 16);
    const treffer = pick(kugel, [8, 0, 0], [1, 0, 0], "ungefaehr");
    const d = werteAus([treffer.merkmal]).werte.find((w) => w.art === "durchmesser");
    expect(treffer.merkmal.art).toBe("flaeche");
    expect(Math.abs((d?.wert ?? 0) - 16)).toBeLessThan(0.15);
    expect(d?.beschriftung).toContain("≈");
  });
});

describe("Auswahl und Abbruch", () => {
  const netz = netzQuader(60, 40, 25);

  it("führt eine Messung, löscht sie und bricht mit Escape ab", () => {
    let z = aktiv();
    expect(statusText(z)).toContain("Zwei Punkte");
    z = merkmalWaehlen(z, pick(netz, [10, 10, 0], [0, 0, -1]));
    expect(statusText(z)).toContain("Punkt 1");
    expect(z.picks).toHaveLength(1);
    z = merkmalWaehlen(z, pick(netz, [16, 18, 0], [0, 0, -1]));
    expect(statusText(z)).toContain("Abstand");
    expect(statusText(z)).not.toContain("NaN");
    expect(z.picks).toHaveLength(0);
    expect(z.ergebnisse.find((e) => e.art === "abstand")?.wert).toBe(10);

    z = merkmalWaehlen(z, pick(netz, [20, 20, 0], [0, 0, -1]));
    expect(statusText(z)).toContain("Punkt 1");
    expect(z.ergebnisse.some((e) => e.art === "abstand")).toBe(true);
    z = neueMessung(z);
    expect(statusText(z)).not.toContain("Punkt 1");
    expect(z.ergebnisse.length).toBeGreaterThan(0);

    z = messungLoeschen(z);
    expect(statusText(z)).toContain("Zwei Punkte");
    expect(z.ergebnisse).toHaveLength(0);
    z = modusBeenden(z);
    expect(z.aktiv).toBe(false);
    expect(statusText(z)).toBe("");
  });

  it("übernimmt eine Kantenlänge und ersetzt sie beim Winkel durch die Paarung", () => {
    let z = aktiv();
    z = merkmalWaehlen(z, pick(netz, [30, 0, 0], [0, -1, 0]));
    expect(statusText(z)).toContain("Kantenlänge");
    expect(z.ergebnisse.find((e) => e.art === "kantenlaenge")?.wert).toBeCloseTo(60, 3);
    z = merkmalWaehlen(z, pick(netz, [60, 20, 0], [1, 0, 0]));
    expect(z.ergebnisse.find((e) => e.art === "winkel")?.wert).toBeCloseTo(90, 2);
  });
});

describe("ungültige Kombinationen", () => {
  it("lehnt entartete Kanten und Kugel mit Zylinder ab", () => {
    const kurz = werteAus([{ art: "kante", a: [1, 1, 1], b: [1, 1, 1], genau: "exakt" }]);
    expect(kurz.ungueltig).toMatch(/kurz/);
    const kugel = {
      art: "flaeche" as const,
      id: "k",
      form: "kugel" as const,
      stuetz: [5, 0, 0] as V3,
      normal: [1, 0, 0] as V3,
      mitte: [0, 0, 0] as V3,
      radius: 5,
      genau: "exakt" as const,
    };
    const zylinder = {
      art: "flaeche" as const,
      id: "z",
      form: "zylinder" as const,
      stuetz: [30, 4, 0] as V3,
      normal: [0, 1, 0] as V3,
      mitte: [30, 0, 0] as V3,
      achse: [0, 0, 1] as V3,
      radius: 4,
      genau: "exakt" as const,
    };
    const paar = werteAus([kugel, zylinder]);
    expect(paar.ungueltig).toMatch(/nicht/);
    let z = aktiv();
    z = merkmalWaehlen(z, {
      id: "p",
      merkmal: { art: "kante", a: [0, 0, 0], b: [0, 0, 0], genau: "exakt" },
      hervorhebung: { punkte: [], linien: [], flaechen: [], kreise: [] },
      versatzX: 0,
      vorlaeufigeIds: [],
    });
    expect(statusText(z)).toMatch(/kurz/);
    expect(z.aktiv).toBe(true);
  });
});

describe("gedrehter Körper", () => {
  const starr = starrMal(
    starrVerschiebung(12, -4, 7),
    starrMal(starrDrehungUm(28, [1, 0.2, 0]), starrDrehungUm(-15, [0, 1, 0], [3, 1, 0])),
  );

  it("liefert dieselben Maße wie am ungedrehten Körper", () => {
    const lokal = netzQuader(60, 40, 25);
    const welt = netzTransformieren(lokal, starr);
    const achsen = achsenVonStarr(starr);
    const mass = abmessungenEntlang(
      Array.from({ length: welt.punkte.length / 3 }, (_, i) => [welt.punkte[i * 3], welt.punkte[i * 3 + 1], welt.punkte[i * 3 + 2]] as V3),
      achsen,
    );
    expect(mass.breite).toBeCloseTo(60, 3);
    expect(mass.tiefe).toBeCloseTo(40, 3);
    expect(mass.hoehe).toBeCloseTo(25, 3);
    expect(netzVolumen(welt)).toBeCloseTo(netzVolumen(lokal), 2);

    const kanteLokal = pick(lokal, [30, 0, 0], [0, -1, 0]);
    const kanteWelt = merkmalAusTreffer({
      punkt: punktWelt(starr, [30, 0, 0]),
      normal: richtung(starr, [0, -1, 0]),
      netz: welt,
      genau: "exakt",
      teilSchluessel: "R",
      kontext: { ausdehnung: [mass.breite, mass.tiefe, mass.hoehe], achsen },
    });
    const l1 = werteAus([kanteLokal.merkmal]).werte.find((w) => w.art === "kantenlaenge")?.wert ?? 0;
    const l2 = werteAus([kanteWelt.merkmal]).werte.find((w) => w.art === "kantenlaenge")?.wert ?? 0;
    expect(l2).toBeCloseTo(l1, 3);
    expect(l2).toBeCloseTo(60, 3);

    const oben = merkmalAusTreffer({
      punkt: punktWelt(starr, [30, 20, 25]),
      normal: richtung(starr, [0, 0, 1]),
      netz: welt,
      genau: "exakt",
      teilSchluessel: "R",
      kontext: { ausdehnung: [60, 40, 25], achsen },
    });
    const unten = merkmalAusTreffer({
      punkt: punktWelt(starr, [30, 20, 0]),
      normal: richtung(starr, [0, 0, -1]),
      netz: welt,
      genau: "exakt",
      teilSchluessel: "R",
      kontext: { ausdehnung: [60, 40, 25], achsen },
    });
    const abstand = werteAus([oben.merkmal, unten.merkmal], oben.kontext).werte.find((w) => w.art === "flaechenabstand");
    expect(abstand?.wert).toBeCloseTo(25, 3);

    const vorne = merkmalAusTreffer({
      punkt: punktWelt(starr, [30, 0, 12]),
      normal: richtung(starr, [0, -1, 0]),
      netz: welt,
      genau: "exakt",
      teilSchluessel: "R",
      kontext: oben.kontext,
    });
    const winkel = werteAus([vorne.merkmal, oben.merkmal], oben.kontext).werte.find((w) => w.art === "winkel");
    expect(winkel?.wert).toBeCloseTo(90, 2);

    const koerper = werteAus([koerperPick(welt, achsen, "exakt").merkmal]).werte.find((w) => w.art === "abmessung");
    expect(koerper?.beschriftung).toContain("60");
    expect(koerper?.beschriftung).toContain("40");
    expect(koerper?.beschriftung).toContain("25");
  });

  it("behält die Wandstärke einer gedrehten Platte", () => {
    const starrPlatte = starrMal(starrVerschiebung(-8, 15, 3), starrDrehungUm(47, [0.3, 1, 0.2]));
    const welt = netzTransformieren(netzQuader(50, 40, 3), starrPlatte);
    const achsen = achsenVonStarr(starrPlatte);
    const ctx = { ausdehnung: [50, 40, 3] as V3, achsen };
    const oben = merkmalAusTreffer({ punkt: punktWelt(starrPlatte, [25, 20, 3]), normal: richtung(starrPlatte, [0, 0, 1]), netz: welt, genau: "exakt", kontext: ctx, teilSchluessel: "P" });
    const unten = merkmalAusTreffer({ punkt: punktWelt(starrPlatte, [25, 20, 0]), normal: richtung(starrPlatte, [0, 0, -1]), netz: welt, genau: "exakt", kontext: ctx, teilSchluessel: "P" });
    expect(werteAus([oben.merkmal, unten.merkmal], ctx).werte.find((w) => w.art === "wandstaerke")?.wert).toBeCloseTo(3, 3);
  });
});

describe("Geometrie bleibt unverändert", () => {
  it("schreibt nicht in das Netz", () => {
    const netz = netzQuader(60, 40, 25);
    const punkte = netz.punkte.slice();
    const dreiecke = netz.dreiecke.slice();
    const a = pick(netz, [30, 0, 0], [0, -1, 0]);
    const b = pick(netz, [30, 20, 25], [0, 0, 1]);
    werteAus([a.merkmal, b.merkmal], a.kontext);
    netzTransformieren(netz, starrDrehungUm(20, [0, 0, 1]));
    expect(netz.punkte).toEqual(punkte);
    expect(netz.dreiecke).toEqual(dreiecke);
  });
});

describe("Gerichtete Kantenwinkel", () => {
  it.each([120, 180])("misst %s Grad am gemeinsamen Eckpunkt", (grad) => {
    const rad = grad * Math.PI / 180;
    const messung = werteAus([
      { art: "kante", genau: "exakt", a: [0, 0, 0], b: [10, 0, 0] },
      { art: "kante", genau: "exakt", a: [10 * Math.cos(rad), 10 * Math.sin(rad), 0], b: [0, 0, 0] },
    ]).werte[0];
    expect(messung.wert).toBeCloseTo(grad);
    expect(messung.beschriftung).toContain("Gerichteter Winkel");
    expect(messung.bogen.length).toBeGreaterThan(4);
  });
});
