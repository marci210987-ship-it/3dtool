import { describe, expect, it } from "vitest";
import type { Dreh3d } from "./dreh3d";
import { punktDrehen } from "./drehung";
import {
  basisAusNormal,
  fangAufEbene,
  fangZieleDerFlaeche,
  featureAusEntwurf,
  flaecheGruppieren,
  konturAusEntwurf,
  kreisAusZug,
  leererEntwurf,
  modellNachNetz,
  netzNachModell,
  rechteckAusZug,
  type FlaechenEbene,
  type LageKontext,
  type PlanareFlaeche,
} from "./flaeche";
import { teilVonServer } from "./zeichnen";

function ebene(normal: [number, number, number], ursprung: [number, number, number] = [0, 0, 0]): FlaechenEbene {
  const { u, v, n } = basisAusNormal(normal);
  return { ursprung, u, v, normal: n };
}

function lage(extra: Partial<LageKontext> = {}): LageKontext {
  return { dz: 0, cx: 0, cy: 0, gd: 0, gx: 0, gy: 0, gz: 0, drehMitte: [0, 0, 0], ...extra };
}

/** Quader 0..2, 0..2, 0..1 aus 12 Dreiecken, Normalen nach außen. */
function quaderNetz(): { punkte: number[]; dreiecke: number[] } {
  const punkte = [0, 0, 0, 2, 0, 0, 2, 2, 0, 0, 2, 0, 0, 0, 1, 2, 0, 1, 2, 2, 1, 0, 2, 1];
  const seite = (a: number, b: number, c: number, d: number) => [a, b, c, a, c, d];
  const dreiecke = [
    ...seite(4, 5, 6, 7), // oben +z
    ...seite(0, 3, 2, 1), // unten
    ...seite(0, 1, 5, 4), // vorne -y?  y=0
    ...seite(3, 7, 6, 2),
    ...seite(0, 4, 7, 3),
    ...seite(1, 2, 6, 5),
  ];
  return { punkte, dreiecke };
}

describe("Fläche: Koordinaten", () => {
  it("bildet ein rechtshändiges System und hält u waagerecht", () => {
    const { u, v, n } = basisAusNormal([0, -Math.sin((20 * Math.PI) / 180), Math.cos((20 * Math.PI) / 180)]);
    expect(u[0] * v[1] * 0 + n[2]).toBeGreaterThan(0.9);
    const kreuz = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    expect(kreuz[0]).toBeCloseTo(n[0], 5);
    expect(kreuz[1]).toBeCloseTo(n[1], 5);
    expect(kreuz[2]).toBeCloseTo(n[2], 5);
    expect(Math.abs(u[2])).toBeLessThan(1e-6);
  });

  it("rechnet eine platzierte und gedrehte Fläche in den Modellraum zurück", () => {
    const dreh: Dreh3d = { schritte: [{ art: "euler", x: 20, y: 0, z: 0, drehpunkt: "mitte" }] };
    const mitte: [number, number, number] = [30, 20, 10];
    const ctx = lage({ dreh3d: dreh, drehMitte: mitte, dz: 1.5, gx: 12, gy: -4, gz: 3, gd: 15, cx: 30, cy: 20 });
    const original: [number, number, number] = [30, 20, 20];
    const netz = modellNachNetz(original, ctx);
    const zurueck = netzNachModell(netz, ctx);
    expect(zurueck[0]).toBeCloseTo(original[0], 4);
    expect(zurueck[1]).toBeCloseTo(original[1], 4);
    expect(zurueck[2]).toBeCloseTo(original[2], 4);
    expect(punktDrehen(dreh, original, mitte)[2]).not.toBeCloseTo(original[2], 1);
  });
});

describe("Fläche: Auswahl", () => {
  it("wählt die Deckfläche eines Quaders und weist eine gewölbte Fläche ab", () => {
    const netz = quaderNetz();
    const oben = flaecheGruppieren(netz.punkte, netz.dreiecke, 0);
    expect(oben.planar).toBe(true);
    expect(oben.normal[2]).toBeCloseTo(1, 5);
    expect(oben.dreiecke).toHaveLength(2);

    const winkel = (i: number) => (i / 24) * Math.PI * 2;
    const punkte: number[] = [];
    const dreiecke: number[] = [];
    for (let i = 0; i < 24; i++) {
      punkte.push(Math.cos(winkel(i)) * 10, Math.sin(winkel(i)) * 10, 0, Math.cos(winkel(i)) * 10, Math.sin(winkel(i)) * 10, 8);
    }
    for (let i = 0; i < 24; i++) {
      const j = (i + 1) % 24;
      dreiecke.push(i * 2, j * 2, j * 2 + 1, i * 2, j * 2 + 1, i * 2 + 1);
    }
    const gewoelbt = flaecheGruppieren(punkte, dreiecke, 0);
    expect(gewoelbt.planar).toBe(false);
    expect(gewoelbt.meldung).toContain("Gewölbte Flächen");
  });

  it("rastet auf Ecken und Kanten der Fläche ein", () => {
    const flaeche: PlanareFlaeche = {
      teilId: "E1",
      ebene: ebene([0, 0, 1], [0, 0, 10]),
      dreiecke: [],
      umriss: [[0, 0], [40, 0], [40, 20], [0, 20]],
      fang: [[0, 0], [40, 0], [20, 0]],
      kanten: [[[0, 0], [40, 0]]],
      mitte: [20, 10, 10],
      netzMitte: [20, 10, 10],
      netzNormal: [0, 0, 1],
      netzOben: [0, 1, 0],
    };
    const ecke = fangAufEbene([-0.4, -0.3], fangZieleDerFlaeche(flaeche), 1.5, 0);
    expect(ecke.punkt).toEqual([0, 0]);
    const kante = fangAufEbene([11, 0.4], fangZieleDerFlaeche(flaeche), 1.5, 0);
    expect(kante.punkt[1]).toBeCloseTo(0, 3);
    expect(kante.punkt[0]).toBeCloseTo(11, 2);
    expect(kante.art === "kante" || kante.art === "flucht").toBe(true);
  });
});

describe("Fläche: Entwurf", () => {
  it("übernimmt Rechteck, Kreis und geschlossenes Vieleck mit Maßen", () => {
    const flaeche: PlanareFlaeche = {
      teilId: "E1",
      ebene: ebene([1, 0, 0], [0, 10, 8]),
      dreiecke: [],
      umriss: [],
      fang: [],
      kanten: [],
      mitte: [0, 10, 8],
      netzMitte: [0, 10, 8],
      netzNormal: [1, 0, 0],
      netzOben: [0, 0, 1],
    };
    const rechteck = { ...leererEntwurf(), rechteck: rechteckAusZug([1, 2], [11, 8]) };
    const feature = featureAusEntwurf(flaeche, rechteck, "f1", "Tasche auf Fläche 1");
    expect(feature?.kontur).toEqual({ typ: "rechteck", x: 1, y: 2, b: 10, t: 6 });
    expect(feature?.operation).toBe("ausschneiden");
    expect(feature?.tiefe_mm).toBe(5);

    const kreis = { ...leererEntwurf(), werkzeug: "kreis" as const, operation: "hinzufuegen" as const, tiefe_mm: 4, kreis: kreisAusZug([0, 0], [3, 0]) };
    expect(konturAusEntwurf(kreis)).toEqual({ typ: "kreis", x: 0, y: 0, r: 3 });
    const offen = { ...leererEntwurf(), werkzeug: "polygon" as const, polygon: [[0, 0], [5, 0], [5, 5]] as [number, number][], polygonGeschlossen: false };
    expect(featureAusEntwurf(flaeche, offen, "f2", "x")).toBeNull();
  });

  it("lädt Flächen-Features aus einem älteren Projekt ohne das Feld und erhält sie beim erneuten Lesen", () => {
    const alt = teilVonServer({ id: "E1", name: "Alt", formen: [] });
    expect(alt.flaechen_features).toBeUndefined();
    const mit = teilVonServer({
      id: "E1",
      formen: [{ typ: "rechteck", x: 0, y: 0, b: 10, t: 10, loch: false }],
      flaechen_features: [
        {
          id: "abc",
          name: "Bohrung auf Fläche 1",
          operation: "ausschneiden",
          tiefe_mm: 6,
          ebene: ebene([0, 0, 1], [5, 5, 10]),
          kontur: { typ: "kreis", x: 0, y: 0, r: 2 },
        },
      ],
    });
    const nochmal = teilVonServer(JSON.parse(JSON.stringify(mit)) as Record<string, unknown>);
    expect(nochmal.flaechen_features?.[0].id).toBe("abc");
    expect(nochmal.flaechen_features?.[0].kontur).toEqual({ typ: "kreis", x: 0, y: 0, r: 2 });
    expect(nochmal.flaechen_features).not.toBe(mit.flaechen_features);
  });
});
