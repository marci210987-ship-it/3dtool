import vektorenDatei from "../../tests/drehung_vektoren.json";
import { describe, expect, it } from "vitest";
import {
  absoluterZustand,
  aussenmass3d,
  auswahlBox,
  boxKanten,
  drehungKopie,
  drehungVersetzt,
  drehungZuruecksetzen,
  entwurfAnwenden,
  entwurfDrehpunkt,
  entwurfWirkt,
  formBox3d,
  hatDrehung,
  kantenVon,
  koerperMitte,
  leererEntwurf,
  punktDrehen,
  versatzSetzen,
  winkelDifferenz,
  winkelUmAchse,
  zugehoerigeLoecher,
  type Dreh3d,
  type Entwurf,
  type Vek,
} from "./drehung";
import { gruppeKopieren, gruppeSpiegeln, istGedreht3d, kreismuster, neuesTeil, rechteckMm, spiegeln, teilVonServer, verschieben, type Eigenteil, type Form } from "./zeichnen";

const vektoren = vektorenDatei.faelle as unknown as Array<{ name: string; d: Dreh3d; mitte: Vek; p: Vek; soll: Vek }>;

const rechteck = (x: number, y: number, b: number, t: number, extra: Partial<Form> = {}): Form => ({ typ: "rechteck", x, y, b, t, loch: false, z_mm: 0, h_mm: 10, ...extra }) as Form;
const teilMit = (formen: Form[], extra: Partial<Eigenteil> = {}): Eigenteil => ({ ...neuesTeil([]), id: "E1", hoehe_mm: 10, formen, ...extra });
const nahe = (a: ArrayLike<number>, b: ArrayLike<number>, d = 1e-6) => {
  for (let i = 0; i < b.length; i++) expect(Math.abs(a[i] - b[i])).toBeLessThan(d);
};
const entwurf = (teil: Eigenteil, patch: Partial<Entwurf>): Entwurf => ({ ...leererEntwurf({ art: "formen", indizes: [0] }), ...patch });

describe("Rechnung (gleiche Vektoren wie der Sidecar)", () => {
  for (const f of vektoren) {
    it(f.name, () => nahe(punktDrehen(f.d, f.p, f.mitte), f.soll));
  }
});

describe("Entwurf anwenden", () => {
  it("relativ hängt genau einen Schritt an, absolut ersetzt und ist wiederholbar", () => {
    const teil = teilMit([rechteck(0, 0, 40, 20)]);
    const rel = entwurf(teil, { z: 30 });
    const einmal = entwurfAnwenden(teil, rel);
    expect(einmal.formen[0].dreh3d?.schritte).toHaveLength(1);
    const zweimal = entwurfAnwenden(einmal, rel);
    expect(zweimal.formen[0].dreh3d?.schritte).toHaveLength(2); // bewusst zweite Drehung: der Entwurf selbst wird nach dem Bestätigen verworfen
    const abs = entwurf(teil, { z: 30, modus: "absolut" });
    const a1 = entwurfAnwenden(teil, abs);
    const a2 = entwurfAnwenden(a1, abs);
    expect(a2.formen[0].dreh3d).toEqual(a1.formen[0].dreh3d);
    expect(a2.formen[0].dreh3d?.schritte).toHaveLength(1);
  });

  it("Entwurf ohne Winkel verändert nichts", () => {
    const teil = teilMit([rechteck(0, 0, 40, 20)]);
    const e = entwurf(teil, {});
    expect(entwurfWirkt(e)).toBe(false);
    expect(entwurfAnwenden(teil, e)).toBe(teil);
  });

  it("mitte bleibt bei einer einzelnen ungedrehten Form „mitte“, danach gilt ein fester Punkt", () => {
    const teil = teilMit([rechteck(0, 0, 40, 20)]);
    const erste = entwurfAnwenden(teil, entwurf(teil, { z: 90 }));
    expect(erste.formen[0].dreh3d?.schritte[0]).toMatchObject({ art: "euler", drehpunkt: "mitte", z: 90 });
    const zweite = entwurfAnwenden(erste, entwurf(erste, { x: 90 }));
    const schritt = zweite.formen[0].dreh3d!.schritte[1];
    expect(schritt).toMatchObject({ art: "euler", drehpunkt: "punkt" });
    // Der feste Punkt ist die aktuelle Mitte des gedrehten Körpers: Mitte (20,10,5) bleibt bei z-Drehung um die Mitte stehen
    nahe((schritt as { p: Vek }).p, [20, 10, 5]);
  });

  it("mehrere Formen drehen um denselben gemeinsamen Punkt", () => {
    const teil = teilMit([rechteck(0, 0, 40, 20), rechteck(40, 0, 20, 20)]);
    const e: Entwurf = { ...leererEntwurf({ art: "formen", indizes: [0, 1] }), z: 90 };
    const neu = entwurfAnwenden(teil, e);
    const s0 = neu.formen[0].dreh3d!.schritte[0] as { drehpunkt: string; p: Vek };
    const s1 = neu.formen[1].dreh3d!.schritte[0] as { drehpunkt: string; p: Vek };
    expect(s0.drehpunkt).toBe("punkt");
    expect(s1.p).toEqual(s0.p);
    nahe(s0.p, [30, 10, 5]);
    // Ergebnis: beide Formen liegen wie ein starres Ganzes gedreht (Punkt (60,0) → um (30,10) um 90° → (40,40))
    nahe(punktDrehen(neu.formen[1].dreh3d, [60, 0, 0]), [40, 40, 0]);
  });

  it("Ursprung, freier Punkt und Kante", () => {
    const teil = teilMit([rechteck(10, 5, 40, 20)]);
    const ursprung = entwurfAnwenden(teil, entwurf(teil, { z: 90, drehpunkt: "ursprung" }));
    nahe(punktDrehen(ursprung.formen[0].dreh3d, [10, 0, 0]), [0, 10, 0]);
    const frei = entwurfAnwenden(teil, entwurf(teil, { z: 90, drehpunkt: "punkt", p: [10, 0, 0] }));
    nahe(punktDrehen(frei.formen[0].dreh3d, [20, 0, 0]), [10, 10, 0]);
    const kante = entwurfAnwenden(teil, entwurf(teil, { achse: "kante", w: 90, drehpunkt: "kante", kante: { p: [30, 5, 0], r: [40, 0, 0] } }));
    expect(kante.formen[0].dreh3d?.schritte[0]).toMatchObject({ art: "achse", w: 90 });
    // Untere Vorderkante bleibt, die Hinterkante klappt nach oben
    nahe(punktDrehen(kante.formen[0].dreh3d, [30, 5, 0]), [30, 5, 0]);
    nahe(punktDrehen(kante.formen[0].dreh3d, [30, 25, 0]), [30, 5, 20]);
  });

  it("Kantendrehung nur relativ; ganzes Teil bekommt dreh3d am Teil", () => {
    const teil = teilMit([rechteck(0, 0, 40, 20)]);
    const ganz = entwurfAnwenden(teil, { ...leererEntwurf({ art: "teil" }), x: 15, drehpunkt: "ursprung" });
    expect(ganz.dreh3d?.schritte[0]).toMatchObject({ art: "euler", x: 15, drehpunkt: "ursprung" });
    expect(ganz.formen[0].dreh3d).toBeUndefined();
    const abs = entwurfAnwenden(ganz, { ...leererEntwurf({ art: "teil" }), modus: "absolut", x: 40, drehpunkt: "mitte" });
    expect(abs.dreh3d?.schritte).toHaveLength(1);
    expect(abs.dreh3d?.schritte[0]).toMatchObject({ x: 40, drehpunkt: "mitte" });
  });

  it("zurücksetzen entfernt die Drehung, auch den Versatz", () => {
    const teil = teilMit([rechteck(0, 0, 40, 20)]);
    const gedreht = versatzSetzen(entwurfAnwenden(teil, entwurf(teil, { z: 30 })), { art: "formen", indizes: [0] }, [5, 6, 7]);
    expect(gedreht.formen[0].dreh3d?.versatz).toEqual([5, 6, 7]);
    const weg = drehungZuruecksetzen(gedreht, { art: "formen", indizes: [0] });
    expect(weg.formen[0].dreh3d).toBeUndefined();
    expect("dreh3d" in weg.formen[0]).toBe(false);
    expect(hatDrehung(weg.formen[0].dreh3d)).toBe(false);
    // Versatz 0 ohne Schritte entfernt das Objekt ganz
    const ohne = versatzSetzen(teil, { art: "formen", indizes: [0] }, [0, 0, 0]);
    expect("dreh3d" in ohne.formen[0]).toBe(false);
  });

  it("absoluter Zustand wird für die Anzeige erkannt", () => {
    expect(absoluterZustand(undefined)).toEqual({ art: "keine" });
    expect(absoluterZustand({ schritte: [{ art: "euler", x: 0, y: 0, z: 0, drehpunkt: "mitte" }] })).toEqual({ art: "keine" });
    expect(absoluterZustand({ schritte: [{ art: "euler", x: 1, y: 2, z: 3, drehpunkt: "mitte" }] })).toMatchObject({ art: "einfach", x: 1, y: 2, z: 3 });
    expect(absoluterZustand({ schritte: [{ art: "euler", x: 1, y: 0, z: 0, drehpunkt: "mitte" }, { art: "achse", w: 5, p: [0, 0, 0], r: [1, 0, 0] }] })).toEqual({ art: "zusammengesetzt", schritte: 2 });
  });
});

describe("Hüllen, Mitte, Kanten", () => {
  it("Körpermittelpunkt und Box nach der Drehung stimmen mit dem Sidecar überein", () => {
    const f = rechteck(0, 0, 40, 20, { dreh3d: { schritte: [{ art: "euler", x: 0, y: 0, z: 90, drehpunkt: "mitte" }] } });
    nahe(koerperMitte(f, 10), [20, 10, 5]);
    nahe(formBox3d(f, 10), [10, -10, 0, 30, 30, 10]);
    const stehend = rechteck(0, 0, 40, 20, { dreh3d: { schritte: [{ art: "euler", x: 90, y: 0, z: 0, drehpunkt: "mitte" }] } });
    expect(formBox3d(stehend, 10)[5]).toBeCloseTo(15, 9);
  });

  it("Kreisscheibe: exakte Ausdehnung nach Drehung", () => {
    const k: Form = { typ: "kreis", x: 0, y: 0, r: 10, loch: false, z_mm: 0, h_mm: 4, dreh3d: { schritte: [{ art: "euler", x: 90, y: 0, z: 0, drehpunkt: "mitte" }] } };
    const b = formBox3d(k, 4);
    nahe([b[0], b[3]], [-10, 10]);
    expect(b[5] - b[2]).toBeCloseTo(20, 9); // Scheibe steht: Höhe = Durchmesser
  });

  it("Fold-Handyhalter: Rückenlehne um die untere Vorderkante", () => {
    const lehne = rechteck(5, 84, 150, 6, { z_mm: 3, h_mm: 100 });
    const kanten = kantenVon(lehne, 6, "f0-");
    const kante = kanten.find((k) => k.name === "Unterkante vorne")!;
    nahe(kante.p, [5, 84, 3]);
    nahe(kante.q, [155, 84, 3]);
    const teil = teilMit([lehne], { hoehe_mm: 6 });
    const e: Entwurf = { ...leererEntwurf({ art: "formen", indizes: [0] }), achse: "kante", w: -20, drehpunkt: "kante", kante: { p: [80, 84, 3], r: [150, 0, 0] } };
    const neu = entwurfAnwenden(teil, e);
    const box = formBox3d(neu.formen[0], 6);
    expect(box[5]).toBeCloseTo(3 + 100 * Math.cos((20 * Math.PI) / 180), 9);
    expect(box[4]).toBeCloseTo(84 + 6 * Math.cos((20 * Math.PI) / 180) + 100 * Math.sin((20 * Math.PI) / 180), 9);
  });

  it("Kanten folgen der aktuellen Lage der Form", () => {
    const f = rechteck(0, 0, 40, 20, { dreh3d: { schritte: [{ art: "euler", x: 0, y: 0, z: 90, drehpunkt: "mitte" }] } });
    const u = kantenVon(f, 10).filter((k) => k.name.startsWith("Unterkante"));
    expect(u).toHaveLength(4);
    // um die Mitte (20,10) um 90°: die Vorderkante (0,0)–(40,0) liegt danach bei x = 30 von y = −10 bis 30
    const vorne = u.find((k) => k.name === "Unterkante vorne")!;
    nahe(vorne.p, [30, -10, 0]);
    nahe(vorne.q, [30, 30, 0]);
  });

  it("Box- und Teilkanten, Löcher der Auswahl", () => {
    expect(boxKanten([0, 0, 0, 10, 20, 30])).toHaveLength(12);
    const platte = rechteck(0, 0, 60, 40);
    const loch: Form = { typ: "kreis", x: 30, y: 20, r: 3, loch: true };
    const draussen: Form = { typ: "kreis", x: 100, y: 20, r: 3, loch: true };
    expect(zugehoerigeLoecher([platte, loch, draussen], [0], 10)).toEqual([1]);
    expect(auswahlBox([platte, loch], [0, 1], 10, false)).toEqual([0, 0, 0, 60, 40, 10]);
  });

  it("Drehpunktanzeige: Mitte der Auswahl, Ursprung, frei, Kante", () => {
    const teil = teilMit([rechteck(0, 0, 40, 20), rechteck(40, 0, 20, 20)]);
    const grund = { ...leererEntwurf({ art: "formen", indizes: [0, 1] }) };
    nahe(entwurfDrehpunkt(teil, grund), [30, 10, 5]);
    expect(entwurfDrehpunkt(teil, { ...grund, drehpunkt: "ursprung" })).toEqual([0, 0, 0]);
    expect(entwurfDrehpunkt(teil, { ...grund, drehpunkt: "punkt", p: [1, 2, 3] })).toEqual([1, 2, 3]);
    expect(entwurfDrehpunkt(teil, { ...grund, drehpunkt: "kante", kante: { p: [7, 8, 9], r: [1, 0, 0] } })).toEqual([7, 8, 9]);
  });
});

describe("Verschieben, Duplizieren, Spiegeln, Muster", () => {
  const fest: Dreh3d = { schritte: [{ art: "euler", x: 20, y: 0, z: 40, drehpunkt: "punkt", p: [100, 100, 0] }, { art: "achse", w: 10, p: [1, 2, 3], r: [1, 0, 0] }, { art: "euler", x: 0, y: 0, z: 5, drehpunkt: "ursprung" }], versatz: [1, 2, 3] };

  it("starre Verschiebung nimmt Drehpunkte und Achsen mit", () => {
    const verschoben = drehungVersetzt(fest, 7, -3)!;
    const p: Vek = [4, 5, 6];
    const vorher = punktDrehen(fest, p);
    const nachher = punktDrehen(verschoben, [p[0] + 7, p[1] - 3, p[2]]);
    nahe(nachher, [vorher[0] + 7, vorher[1] - 3, vorher[2]]);
    expect(fest.schritte[0]).toMatchObject({ p: [100, 100, 0] }); // Original unverändert
  });

  it("verschieben() und gruppeKopieren() erhalten die Drehung, die Kopie teilt keine Referenz", () => {
    const f = rechteck(0, 0, 40, 20, { dreh3d: fest });
    const v = verschieben(f, 10, 5);
    expect((v as { x: number }).x).toBe(10);
    expect(v.dreh3d).not.toBe(f.dreh3d);
    nahe(punktDrehen(v.dreh3d, [14, 10, 6]), (() => { const q = punktDrehen(f.dreh3d, [4, 5, 6]); return [q[0] + 10, q[1] + 5, q[2]]; })());
    const r = gruppeKopieren([f], [0], 100, 0);
    expect(r.formen).toHaveLength(2);
    expect(r.formen[1].dreh3d).toBeDefined();
    expect(r.formen[1].dreh3d).not.toBe(r.formen[0].dreh3d);
    // Das Original bleibt beim Verschieben der Kopie unverändert
    expect(r.formen[0].dreh3d).toEqual(fest);
  });

  it("drehungKopie ist tief", () => {
    const k = drehungKopie(fest)!;
    (k.schritte[0] as { p: Vek }).p[0] = 999;
    expect((fest.schritte[0] as { p: Vek }).p[0]).toBe(100);
  });

  it("gedrehte Formen lassen sich nicht spiegeln und nicht im Kreis anordnen", () => {
    const f = rechteck(0, 0, 40, 20, { dreh3d: fest });
    expect(istGedreht3d(f)).toBe(true);
    expect(spiegeln(f, "x", 50, 10)).toBe(f);
    expect(gruppeSpiegeln([f], [0], "x", 10)[0]).toBe(f);
    const k: Form = { typ: "kreis", x: 10, y: 10, r: 5, loch: false, dreh3d: fest };
    expect(kreismuster(k, [0, 0], 4)).toEqual([]);
  });
});

describe("Außenmaß mit Drehung", () => {
  it("ohne Drehung gibt es keine Schätzung", () => {
    expect(aussenmass3d(teilMit([rechteck(0, 0, 40, 20)]))).toBeNull();
  });
  it("gedrehte Form, gedrehtes Teil und Fold-Handyhalter", () => {
    const stehend = teilMit([rechteck(0, 0, 40, 20, { dreh3d: { schritte: [{ art: "euler", x: 90, y: 0, z: 0, drehpunkt: "mitte" }] } })]);
    expect(aussenmass3d(stehend)).toEqual({ breite: 40, tiefe: 10, hoehe: 20 });
    const teilGedreht = teilMit([rechteck(0, 0, 40, 20)], { dreh3d: { schritte: [{ art: "euler", x: 0, y: 0, z: 90, drehpunkt: "mitte" }] } });
    expect(aussenmass3d(teilGedreht)).toEqual({ breite: 20, tiefe: 40, hoehe: 10 });
    const fold = teilMit(
      [
        rechteck(0, 0, 160, 90, { z_mm: 0, h_mm: 6 }),
        rechteck(5, 84, 150, 6, { z_mm: 3, h_mm: 100, dreh3d: { schritte: [{ art: "achse", w: -20, p: [5, 84, 3], r: [1, 0, 0] }] } }),
        rechteck(0, 0, 160, 6, { z_mm: 0, h_mm: 16 }),
      ],
      { hoehe_mm: 6 },
    );
    const m = aussenmass3d(fold)!;
    expect(m.breite).toBe(160);
    expect(m.tiefe).toBeCloseTo(123.84, 2);
    expect(m.hoehe).toBeCloseTo(96.97, 2);
  });
});

describe("Laden und Speichern", () => {
  it("teilVonServer behält 3D-Drehungen an Formen und Teil (tiefe Kopie) und initialisiert alte Dateien ohne Drehung", () => {
    const d: Dreh3d = { schritte: [{ art: "euler", x: 1, y: 2, z: 3, drehpunkt: "punkt", p: [4, 5, 6] }], versatz: [7, 8, 9] };
    const roh = { id: "E1", name: "x", hoehe_mm: 10, formen: [{ typ: "rechteck", x: 0, y: 0, b: 5, t: 5, loch: false, dreh3d: d }], dreh3d: d };
    const teil = teilVonServer(roh as unknown as Record<string, unknown>);
    expect(teil.formen[0].dreh3d).toEqual(d);
    expect(teil.dreh3d).toEqual(d);
    expect(teil.formen[0].dreh3d).not.toBe(d);
    expect(teil.dreh3d).not.toBe(d);
    // Hin und zurück (JSON) ändert nichts
    expect(JSON.parse(JSON.stringify(teil))).toEqual(teil);
    // Unvollständige oder wirkungslose Drehungen (ältere Dateien, von Hand bearbeitet) laden ohne Fehler und ohne Feld
    for (const leer of [{}, { versatz: [0, 0, 0] }, { schritte: [] }, { schritte: [{ art: "euler", x: 0, y: 0, z: 0, drehpunkt: "mitte" }] }]) {
      const t = teilVonServer({ id: "E3", formen: [{ typ: "rechteck", x: 0, y: 0, b: 5, t: 5, loch: false, dreh3d: leer }], dreh3d: leer });
      expect("dreh3d" in t).toBe(false);
      expect("dreh3d" in t.formen[0]).toBe(false);
    }
    // Nur ein Versatz ohne Schritte bleibt erhalten und die Kopie ist ohne Fehler möglich
    const nurVersatz = teilVonServer({ id: "E4", formen: [{ typ: "rechteck", x: 0, y: 0, b: 5, t: 5, loch: false, dreh3d: { versatz: [1, 2, 3] } }] });
    expect(nurVersatz.formen[0].dreh3d).toEqual({ schritte: [], versatz: [1, 2, 3] });
    expect(drehungKopie({ versatz: [1, 2, 3] } as unknown as Dreh3d)).toEqual({ schritte: [], versatz: [1, 2, 3] });
    expect(drehungVersetzt({ versatz: [1, 2, 3] } as unknown as Dreh3d, 5, 5)).toEqual({ schritte: [], versatz: [1, 2, 3] });
    const alt = teilVonServer({ id: "E2", name: "alt", formen: [{ typ: "rechteck", x: 0, y: 0, b: 5, t: 5, loch: false }] });
    expect("dreh3d" in alt).toBe(false);
    expect("dreh3d" in alt.formen[0]).toBe(false);
  });

  it("Außenmaß bezieht das Drehprofil ein, ungedrehte Formen zählen mit ihrer Umrissbox", () => {
    const teil = teilMit([rechteck(0, 0, 10, 10, { dreh3d: { schritte: [{ art: "euler", x: 0, y: 0, z: 90, drehpunkt: "mitte" }] } })], { profil: [[0, 0], [20, 0], [20, 15], [0, 15]], dreh_x_mm: 40, dreh_y_mm: 20 });
    const m = aussenmass3d(teil)!;
    expect(m.breite).toBe(60); // von 0 bis x = 60 (Profil: 40 ± 20)
    expect(m.tiefe).toBe(40);
    expect(m.hoehe).toBe(15);
  });

  it("Belegte Fläche in der Schublade folgt den gedrehten Formen", () => {
    const f = rechteck(0, 0, 40, 20, { dreh3d: { schritte: [{ art: "euler", x: 0, y: 0, z: 90, drehpunkt: "mitte" }] } });
    const teil = { ...teilMit([f]), platziert: true };
    const mass = aussenmass3d(teil)!;
    expect(rechteckMm(teil, mass)).toMatchObject({ b: 20, t: 40 });
    expect(rechteckMm(teil)).toMatchObject({ b: 40, t: 20 }); // ohne Drehung: gezeichnetes Maß
  });
});

describe("Gizmo-Winkel", () => {
  it("Winkel um eine Achse, Sprünge über ±180° werden geglättet", () => {
    expect(winkelUmAchse([0, 1, 0], [0, 0, 0], [0, 0, 1], [1, 0, 0])).toBeCloseTo(90, 9);
    expect(winkelUmAchse([0, 0, 1], [0, 0, 0], [1, 0, 0], [0, 1, 0])).toBeCloseTo(90, 9); // x: y → z
    expect(winkelUmAchse([1, 0, 0], [0, 0, 0], [0, 1, 0], [0, 0, 1])).toBeCloseTo(90, 9); // y: z → x
    expect(winkelDifferenz(-179, 179)).toBeCloseTo(2, 9);
    expect(winkelDifferenz(179, -179)).toBeCloseTo(-2, 9);
    expect(winkelDifferenz(10, 5)).toBeCloseTo(5, 9);
  });
});
