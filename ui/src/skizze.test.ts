import { describe, expect, it } from "vitest";
import { profileErkennen, seitenloecherFuerAlteSkizzeAufloesen, skizzeLoesen, skizzeZuFormen, teilMitSkizzeAktualisieren, type SkizzeDaten, type SkizzeElement } from "./skizze";
import { neuesTeil, type Eigenteil } from "./zeichnen";

describe("skizze: Freie Skizzen, Profilerkennung und geometrische Abhängigkeiten", () => {
  it("erkennt geschlossenes L-Profil aus verbundenen Linien inkl. Kreis-Innenkontur", () => {
    const elemente: SkizzeElement[] = [
      { id: "l1", typ: "linie", x1: 0, y1: 0, x2: 40, y2: 0 },
      { id: "l2", typ: "linie", x1: 40, y1: 0, x2: 40, y2: 15 },
      { id: "l3", typ: "linie", x1: 40, y1: 15, x2: 15, y2: 15 },
      { id: "l4", typ: "linie", x1: 15, y1: 15, x2: 15, y2: 40 },
      { id: "l5", typ: "linie", x1: 15, y1: 40, x2: 0, y2: 40 },
      { id: "l6", typ: "linie", x1: 0, y1: 40, x2: 0, y2: 0 },
      { id: "k1", typ: "kreis", cx: 8, cy: 8, r: 3 },
    ];
    const prof = profileErkennen(elemente);
    expect(prof.fehler).toEqual([]);
    expect(prof.aussen).toHaveLength(1);
    expect(prof.aussen![0]).toHaveLength(6);
    expect(prof.kreiseInnen).toHaveLength(1);
  });

  it("meldet offene Konturen, doppelte Linien, kleine Spalten und Selbstüberschneidungen", () => {
    const offen = profileErkennen([
      { id: "a", typ: "linie", x1: 0, y1: 0, x2: 20, y2: 0 },
      { id: "b", typ: "linie", x1: 20, y1: 0, x2: 20, y2: 20 },
    ]);
    expect(offen.offen).toBe(true);
    expect(offen.fehler.length).toBeGreaterThan(0);

    const doppelt = profileErkennen([
      { id: "a", typ: "linie", x1: 0, y1: 0, x2: 20, y2: 0 },
      { id: "b", typ: "linie", x1: 0, y1: 0, x2: 20, y2: 0 },
    ]);
    expect(doppelt.fehler.some((f) => f.includes("Doppelte"))).toBe(true);

    const schnitt = profileErkennen([
      { id: "a", typ: "linie", x1: 0, y1: 0, x2: 20, y2: 20 },
      { id: "b", typ: "linie", x1: 20, y1: 20, x2: 20, y2: 0 },
      { id: "c", typ: "linie", x1: 20, y1: 0, x2: 0, y2: 20 },
      { id: "d", typ: "linie", x1: 0, y1: 20, x2: 0, y2: 0 },
    ]);
    expect(schnitt.fehler.some((f) => f.includes("Selbstüberschneidung"))).toBe(true);
  });

  it("löst geometrische Abhängigkeiten (horizontal, parallel, rechtwinklig, Länge, Winkel) und lehnt Widersprüche ab", () => {
    const elemente: SkizzeElement[] = [
      { id: "l1", typ: "linie", x1: 0, y1: 0, x2: 30, y2: 5 },
      { id: "l2", typ: "linie", x1: 0, y1: 10, x2: 15, y2: 20 },
    ];
    const ok = skizzeLoesen(elemente, [
      { id: "c1", art: "horizontal", ziel: "l1" },
      { id: "c2", art: "laenge", ziel: "l1", wert: 45 },
      { id: "c3", art: "parallel", bezug: "l1", ziel: "l2" },
      { id: "c4", art: "gleiche_laenge", bezug: "l1", ziel: "l2" },
    ]);
    expect(ok.ok).toBe(true);
    expect(ok.elemente[0]).toMatchObject({ x2: 45, y2: 0 });
    expect(ok.elemente[1]).toMatchObject({ x2: 45, y2: 10 });

    const konflikt = skizzeLoesen(elemente, [
      { id: "k1", art: "horizontal", ziel: "l1" },
      { id: "k2", art: "vertikal", ziel: "l1" },
    ]);
    expect(konflikt.ok).toBe(false);
    expect(konflikt.fehler[0]).toContain("Widersprüchliche");
  });

  it("wandelt geschlossene Skizzen mit Bogen und Innenkontur in extrudierbare Formen um", () => {
    const sk: SkizzeDaten = {
      id: "sk1",
      name: "Skizze 1",
      flaeche: "oben",
      operation: "aufbauen",
      tiefe_mm: 15,
      elemente: [
        { id: "r1", typ: "rechteck", x: 0, y: 0, b: 40, t: 30 },
        { id: "k1", typ: "kreis", cx: 20, cy: 15, r: 5 },
      ],
      bedingungen: [],
    };
    const res = skizzeZuFormen(sk, 10);
    expect(res.ok).toBe(true);
    expect(res.formen).toHaveLength(2);
    expect(res.formen[0]).toMatchObject({ typ: "polygon", z_mm: 10, h_mm: 15, loch: false });
    expect(res.formen[1]).toMatchObject({ typ: "kreis", z_mm: 10, h_mm: 15, loch: true });
  });

  it("Phase 10: erkennt konzentrische Kreise als Innenkontur, disjunkte Außenkonturen und Solver-Konflikte", () => {
    // Zwei konzentrische Kreise -> innerer Kreis wird zu loch: true (abziehen)
    const ring = profileErkennen([
      { id: "k_out", typ: "kreis", cx: 25, cy: 25, r: 20 },
      { id: "k_in", typ: "kreis", cx: 25, cy: 25, r: 10 },
    ]);
    expect(ring.kreiseAussen).toHaveLength(1);
    expect(ring.kreiseInnen).toHaveLength(1);
    expect(ring.kreiseInnen[0].r).toBe(10);

    // Zwei disjunkte Rechtecke -> beide sind Außenkonturen (keine falsche Innenkontur!)
    const zwei = profileErkennen([
      { id: "r1", typ: "rechteck", x: 0, y: 0, b: 20, t: 20 },
      { id: "r2", typ: "rechteck", x: 30, y: 0, b: 15, t: 15 },
    ]);
    expect(zwei.aussen).toHaveLength(2);
    expect(zwei.innen).toHaveLength(0);

    // Widersprüchliche Längenbedingungen (10 mm und 20 mm) werden abgelehnt
    const doppel = skizzeLoesen(
      [{ id: "l1", typ: "linie", x1: 0, y1: 0, x2: 10, y2: 0 }],
      [
        { id: "b1", art: "laenge", ziel: "l1", wert: 10 },
        { id: "b2", art: "laenge", ziel: "l1", wert: 20 },
      ],
    );
    expect(doppel.ok).toBe(false);

    // Fehlende Referenz wird abgelehnt
    const fehlRef = skizzeLoesen(
      [{ id: "l1", typ: "linie", x1: 0, y1: 0, x2: 10, y2: 0 }],
      [{ id: "b1", art: "laenge", ziel: "unbekannt", wert: 10 }],
    );
    expect(fehlRef.ok).toBe(false);
  });

  it("Phase 10.1: 3 und 4 konzentrische Konturen, Kreis-Polygon-Schnitt, parallel+rechtwinklig Konflikt und stabile Z-Referenz", () => {
    // 4 konzentrische Kreise -> Außen (vereinigen), Loch (abziehen), Insel (vereinigen), Innenloch (abziehen)
    const sk4: SkizzeDaten = {
      id: "sk4",
      name: "Vierfach",
      flaeche: "oben",
      operation: "aufbauen",
      tiefe_mm: 5,
      elemente: [
        { id: "c1", typ: "kreis", cx: 40, cy: 40, r: 30 },
        { id: "c2", typ: "kreis", cx: 40, cy: 40, r: 20 },
        { id: "c3", typ: "kreis", cx: 40, cy: 40, r: 12 },
        { id: "c4", typ: "kreis", cx: 40, cy: 40, r: 5 },
      ],
      bedingungen: [],
    };
    const res4 = skizzeZuFormen(sk4, 10);
    expect(res4.ok).toBe(true);
    expect(res4.formen.map((f) => [f.typ === "kreis" ? f.r : 0, f.operation])).toEqual([
      [30, "vereinigen"],
      [20, "abziehen"],
      [12, "vereinigen"],
      [5, "abziehen"],
    ]);

    // Kreis schneidet äußere Polygonkante -> Fehler!
    const schnitt = profileErkennen([
      { id: "r1", typ: "rechteck", x: 0, y: 0, b: 20, t: 20 },
      { id: "k1", typ: "kreis", cx: 18, cy: 10, r: 5 },
    ]);
    expect(schnitt.fehler.length).toBeGreaterThan(0);

    // Parallel und rechtwinklig zur selben Bezugslinie -> Fehler!
    const parRecht = skizzeLoesen(
      [
        { id: "l1", typ: "linie", x1: 0, y1: 0, x2: 20, y2: 0 },
        { id: "l2", typ: "linie", x1: 0, y1: 10, x2: 20, y2: 10 },
      ],
      [
        { id: "b1", art: "parallel", bezug: "l1", ziel: "l2" },
        { id: "b2", art: "rechtwinklig", bezug: "l1", ziel: "l2" },
      ],
    );
    expect(parRecht.ok).toBe(false);

    // Stabile Z-Referenz und Feature-ID bei erneuter Skizzenbearbeitung
    const basis = {
      ...neuesTeil([]),
      hoehe_mm: 10,
      formen: [{ typ: "rechteck" as const, fid: "basis_1", x: 0, y: 0, b: 40, t: 30, h_mm: 10, loch: false }],
    };
    const skAufsatz: SkizzeDaten = {
      id: "sk_auf",
      name: "Aufsatz",
      flaeche: "oben",
      operation: "aufbauen",
      tiefe_mm: 3,
      elemente: [{ id: "r1", typ: "rechteck", x: 5, y: 5, b: 10, t: 10 }],
      bedingungen: [],
    };
    const nach1 = teilMitSkizzeAktualisieren(basis, skAufsatz, 10);
    expect(nach1.ok).toBe(true);
    const fid1 = nach1.teil.formen[1].fid;
    expect(nach1.teil.formen[1].z_mm).toBe(10);

    // Aufsatz bearbeiten (Höhe 3 -> 6 mm): Z muss bei 10 mm bleiben (nicht 13 mm!) und fid identisch!
    const skEdit: SkizzeDaten = { ...nach1.teil.skizzen![0], tiefe_mm: 6 };
    const nach2 = teilMitSkizzeAktualisieren(nach1.teil, skEdit, 13);
    expect(nach2.ok).toBe(true);
    expect(nach2.teil.formen[1].z_mm).toBe(10);
    expect(nach2.teil.formen[1].h_mm).toBe(6);
    expect(nach2.teil.formen[1].fid).toBe(fid1);
  });

  it("Phase 10.2: Zwei Kreise tauschen beim Größerziehen ihre fid nicht und Seiten-Skizzen lösen eindeutig auf", () => {
    const basis = { ...neuesTeil([]), hoehe_mm: 10, formen: [{ typ: "rechteck" as const, fid: "b1", x: 0, y: 0, b: 80, t: 80, h_mm: 10, loch: false }] };
    const sk: SkizzeDaten = {
      id: "sk_2k",
      name: "Zwei Kreise",
      flaeche: "oben",
      operation: "aufbauen",
      tiefe_mm: 4,
      elemente: [
        { id: "k_a", typ: "kreis", cx: 20, cy: 20, r: 10 },
        { id: "k_b", typ: "kreis", cx: 60, cy: 60, r: 5 },
      ],
      bedingungen: [],
    };
    const res1 = teilMitSkizzeAktualisieren(basis, sk, 10);
    expect(res1.ok).toBe(true);
    const kreise1 = res1.teil.formen.slice(1);
    const fidA1 = kreise1.find((f) => f.typ === "kreis" && f.x === 20)?.fid;
    const fidB1 = kreise1.find((f) => f.typ === "kreis" && f.x === 60)?.fid;
    expect(fidA1).toBeTruthy();
    expect(fidB1).toBeTruthy();
    expect(fidA1).not.toBe(fidB1);

    // Kreis B größer als Kreis A ziehen (r=5 -> r=15): profileErkennen sortiert B vor A, fids müssen bleiben!
    const skEdit: SkizzeDaten = {
      ...res1.teil.skizzen![0],
      elemente: [
        { id: "k_a", typ: "kreis", cx: 20, cy: 20, r: 10 },
        { id: "k_b", typ: "kreis", cx: 60, cy: 60, r: 15 },
      ],
    };
    const res2 = teilMitSkizzeAktualisieren(res1.teil, skEdit, 14);
    expect(res2.ok).toBe(true);
    const kreise2 = res2.teil.formen.slice(1);
    expect(kreise2.find((f) => f.typ === "kreis" && f.x === 20)?.fid).toBe(fidA1);
    expect(kreise2.find((f) => f.typ === "kreis" && f.x === 60)?.fid).toBe(fidB1);

    // Alte Seiten-Skizze ohne zielSeitenlochIds: eindeutig vs. mehrdeutig
    const altTeilEindeutig = {
      ...basis,
      seitenloecher: [{ seite: "vorne" as const, art: "rund" as const, operation: "abziehen" as const, pos_mm: 20, z_mm: 5, d_mm: 6, tiefe_mm: 4 }],
    };
    const altSkizze: SkizzeDaten = {
      id: "sk_alt",
      name: "Alt",
      flaeche: "vorne",
      operation: "abziehen",
      tiefe_mm: 4,
      elemente: [{ id: "c1", typ: "kreis", cx: 20, cy: 5, r: 3 }],
      bedingungen: [],
    };
    const m1 = seitenloecherFuerAlteSkizzeAufloesen(altTeilEindeutig, altSkizze);
    expect(m1.ok).toBe(true);
    if (m1.ok) expect(Array.from(m1.indizes)).toEqual([0]);

    const altTeilMehrdeutig = {
      ...altTeilEindeutig,
      seitenloecher: [
        ...altTeilEindeutig.seitenloecher!,
        { seite: "vorne" as const, art: "rund" as const, operation: "abziehen" as const, pos_mm: 20, z_mm: 5, d_mm: 6, tiefe_mm: 4 },
      ],
    };
    const m2 = seitenloecherFuerAlteSkizzeAufloesen(altTeilMehrdeutig, altSkizze);
    expect(m2.ok).toBe(false);
  });

  it("Phase 10.3: Rekonstruiert alte Skizzen ohne zielFormMap beim Kreis-Resize (6->2 mm) und blockiert gemeinsame Seiten-OP", () => {
    const basisAlt: Eigenteil = {
      ...neuesTeil([]),
      hoehe_mm: 10,
      formen: [
        { typ: "rechteck", fid: "b1", x: 0, y: 0, b: 60, t: 40, z_mm: 0, h_mm: 10, loch: false },
        { typ: "kreis", fid: "fid_15", x: 15, y: 15, r: 6, z_mm: 10, h_mm: 4, loch: false, operation: "vereinigen" },
        { typ: "kreis", fid: "fid_35", x: 35, y: 15, r: 4, z_mm: 10, h_mm: 4, loch: false, operation: "vereinigen" },
        { typ: "kreis", fid: "tasche_15", x: 15, y: 15, r: 1, z_mm: 12, h_mm: 3, loch: true, operation: "abziehen", bezug_fid: "fid_15", bezug_tiefe_mm: 2 },
      ],
      skizzen: [
        {
          id: "sk_legacy",
          name: "Alte Kreisskizze",
          flaeche: "oben",
          operation: "aufbauen",
          tiefe_mm: 4,
          basis_z_mm: 10,
          zielFormFids: ["fid_15", "fid_35"],
          elemente: [
            { id: "k1", typ: "kreis", cx: 15, cy: 15, r: 6 },
            { id: "k2", typ: "kreis", cx: 35, cy: 15, r: 4 },
          ],
          bedingungen: [],
        },
      ],
    };

    // Kreis bei X=15 von r=6 auf r=2 mm verkleinern -> Sortierreihenfolge kehrt sich um, fids müssen bleiben!
    const skBearbeitet: SkizzeDaten = {
      ...basisAlt.skizzen![0],
      elemente: [
        { id: "k1", typ: "kreis", cx: 15, cy: 15, r: 2 },
        { id: "k2", typ: "kreis", cx: 35, cy: 15, r: 4 },
      ],
    };
    const res = teilMitSkizzeAktualisieren(basisAlt, skBearbeitet, 10);
    expect(res.ok).toBe(true);
    const f15 = res.teil.formen.find((f) => f.fid === "fid_15");
    const f35 = res.teil.formen.find((f) => f.fid === "fid_35");
    expect(f15).toMatchObject({ typ: "kreis", x: 15, r: 2 });
    expect(f35).toMatchObject({ typ: "kreis", x: 35, r: 4 });
    expect(res.teil.formen.find((f) => f.fid === "tasche_15")?.bezug_fid).toBe("fid_15");

    // Zwei alte Seitenskizzen passen zu derselben Seiten-Operation -> beide Richtungen blockieren!
    const teilZweiSkizzen: Eigenteil = {
      ...neuesTeil([]),
      hoehe_mm: 15,
      formen: [{ typ: "rechteck", fid: "g", x: 0, y: 0, b: 40, t: 30, h_mm: 15, loch: false }],
      skizzen: [
        {
          id: "sk_s1",
          name: "Seite 1",
          flaeche: "vorne",
          operation: "abziehen",
          tiefe_mm: 4,
          elemente: [{ id: "c1", typ: "kreis", cx: 20, cy: 6, r: 3 }],
          bedingungen: [],
        },
        {
          id: "sk_s2",
          name: "Seite 2",
          flaeche: "vorne",
          operation: "abziehen",
          tiefe_mm: 4,
          elemente: [{ id: "c2", typ: "kreis", cx: 20, cy: 6, r: 3 }],
          bedingungen: [],
        },
      ],
      seitenloecher: [{ seite: "vorne", art: "rund", operation: "abziehen", pos_mm: 20, z_mm: 6, d_mm: 6, tiefe_mm: 4 }],
    };
    const rDual = seitenloecherFuerAlteSkizzeAufloesen(teilZweiSkizzen, teilZweiSkizzen.skizzen![0]);
    expect(rDual.ok).toBe(false);
  });

  it("Phase 10.4: Rekonstruiert alte Ringskizze (Außen 6->7 mm, Innen 3 mm, gleicher Mittelpunkt) eindeutig", () => {
    const ringAlt: Eigenteil = {
      ...neuesTeil([]),
      hoehe_mm: 10,
      formen: [
        { typ: "rechteck", fid: "basis", x: 0, y: 0, b: 60, t: 60, z_mm: 0, h_mm: 10, loch: false },
        { typ: "kreis", fid: "ring_aussen", x: 25, y: 25, r: 6, z_mm: 10, h_mm: 4, loch: false, operation: "vereinigen" },
        { typ: "kreis", fid: "ring_innen", x: 25, y: 25, r: 3, z_mm: 10, h_mm: 4, loch: true, operation: "abziehen" },
      ],
      skizzen: [
        {
          id: "sk_ring",
          name: "Alter Ring",
          flaeche: "oben",
          operation: "aufbauen",
          tiefe_mm: 4,
          basis_z_mm: 10,
          zielFormFids: ["ring_aussen", "ring_innen"],
          elemente: [
            { id: "k_out", typ: "kreis", cx: 25, cy: 25, r: 6 },
            { id: "k_in", typ: "kreis", cx: 25, cy: 25, r: 3 },
          ],
          bedingungen: [],
        },
      ],
    };
    const ringEdit: SkizzeDaten = {
      ...ringAlt.skizzen![0],
      elemente: [
        { id: "k_out", typ: "kreis", cx: 25, cy: 25, r: 7 },
        { id: "k_in", typ: "kreis", cx: 25, cy: 25, r: 3 },
      ],
    };
    const res = teilMitSkizzeAktualisieren(ringAlt, ringEdit, 10);
    expect(res.ok).toBe(true);
    const fOut = res.teil.formen.find((f) => f.fid === "ring_aussen");
    const fIn = res.teil.formen.find((f) => f.fid === "ring_innen");
    expect(fOut).toMatchObject({ typ: "kreis", x: 25, y: 25, r: 7, loch: false });
    expect(fIn).toMatchObject({ typ: "kreis", x: 25, y: 25, r: 3, loch: true });

    // Tatsächlich mehrdeutiger Fall (zwei identische Kreise gleicher Rolle und Radius am selben Mittelpunkt) bleibt blockiert
    const doppelt: Eigenteil = {
      ...ringAlt,
      formen: [
        ringAlt.formen[0],
        { typ: "kreis", fid: "d1", x: 25, y: 25, r: 5, z_mm: 10, h_mm: 4, loch: false, operation: "vereinigen" },
        { typ: "kreis", fid: "d2", x: 25, y: 25, r: 5, z_mm: 10, h_mm: 4, loch: false, operation: "vereinigen" },
      ],
      skizzen: [
        {
          id: "sk_dup",
          name: "Doppelt",
          flaeche: "oben",
          operation: "aufbauen",
          tiefe_mm: 4,
          basis_z_mm: 10,
          zielFormFids: ["d1", "d2"],
          elemente: [
            { id: "c1", typ: "kreis", cx: 25, cy: 25, r: 5 },
            { id: "c2", typ: "kreis", cx: 25, cy: 25, r: 5 },
          ],
          bedingungen: [],
        },
      ],
    };
    const rDoppelt = teilMitSkizzeAktualisieren(doppelt, doppelt.skizzen![0], 10);
    expect(rDoppelt.ok).toBe(false);
  });
});
