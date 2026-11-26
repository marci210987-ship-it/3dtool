import { bereinigen } from "./zeichnen";

export type Box3D = [number, number, number, number, number, number];
export type Achse3D = "x" | "y" | "z";

export interface SnapQuelle {
  name?: string;
  box: Box3D;
}

export interface AktiverSnap3D {
  achse: Achse3D;
  typ: "kante" | "mitte" | "raster";
  wert: number;
  quelleBox?: Box3D;
  quelleName?: string;
}

export interface SnapErgebnis3D {
  dx: number;
  dy: number;
  dz: number;
  aktiv: AktiverSnap3D[];
}

export interface SnapOptionen3D {
  fangAn: boolean;
  raster: number;
  toleranzMm: number;
  vorher?: Partial<Record<Achse3D, number>>;
}

/** Berechnet eine sinnvolle Snap-Toleranz in Millimetern abhängig vom Kameraabstand (Zoom). */
export function snapToleranzMm(kameraAbstand: number, raster = 1): number {
  const basis = Number.isFinite(kameraAbstand) && kameraAbstand > 0 ? kameraAbstand * 0.022 : 4;
  return bereinigen(Math.max(1.5, Math.min(10, Math.max(basis, raster > 0 ? Math.min(raster, 3) : 1.5))));
}

/**
 * Berechnet das intelligente 3D-Einrasten für eine Verschiebung:
 * 1) Außenkanten und Mittelpunkte anderer Bauteile (inkl. bündig & anstoßend)
 * 2) Hysterese gegen Hin- und Herspringen zwischen nahen Zielen
 * 3) Fallback auf das eingestellte Raster
 */
export function berechneSnap3D(
  bewegteBox: Box3D,
  rohDelta: [number, number, number],
  andere: SnapQuelle[],
  optionen: SnapOptionen3D,
): SnapErgebnis3D {
  const [rx, ry, rz] = rohDelta;
  if (!optionen.fangAn) {
    return { dx: bereinigen(rx), dy: bereinigen(ry), dz: bereinigen(rz), aktiv: [] };
  }

  const achsen: Achse3D[] = ["x", "y", "z"];
  const ergebnis: [number, number, number] = [bereinigen(rx), bereinigen(ry), bereinigen(rz)];
  const aktiv: AktiverSnap3D[] = [];
  const tol = Math.max(0.5, optionen.toleranzMm);

  for (let ai = 0; ai < 3; ai++) {
    const achse = achsen[ai];
    const delta = rohDelta[ai];
    if (Math.abs(delta) < 1e-6) {
      ergebnis[ai] = 0;
      continue;
    }

    const sMin = bewegteBox[ai] + delta;
    const sMax = bewegteBox[ai + 3] + delta;
    const sMid = (sMin + sMax) / 2;
    const eigenAnker: Array<{ pos: number; typ: "kante" | "mitte" }> = [
      { pos: sMin, typ: "kante" },
      { pos: sMid, typ: "mitte" },
      { pos: sMax, typ: "kante" },
    ];

    const prevWert = optionen.vorher?.[achse];
    let bestKorrektur = 0;
    let bestBewertung = Infinity;
    let bestSnap: AktiverSnap3D | null = null;

    for (const q of andere) {
      const qb = q.box;
      const qMin = qb[ai];
      const qMax = qb[ai + 3];
      const qMid = (qMin + qMax) / 2;
      const zielAnker: Array<{ pos: number; typ: "kante" | "mitte" }> = [
        { pos: qMin, typ: "kante" },
        { pos: qMid, typ: "mitte" },
        { pos: qMax, typ: "kante" },
      ];

      for (const ea of eigenAnker) {
        for (const za of zielAnker) {
          const korr = za.pos - ea.pos;
          const dist = Math.abs(korr);
          const istVorher = prevWert !== undefined && Math.abs(za.pos - prevWert) < 1e-4;
          const effektiveTol = istVorher ? tol * 1.35 : tol;
          if (dist > effektiveTol) continue;
          const typStrafe = ea.typ === "mitte" && za.typ === "mitte" ? -0.15 : ea.typ === za.typ ? 0 : 0.2;
          const bewertung = dist + (istVorher ? -tol * 0.35 : 0) + typStrafe;
          if (bewertung < bestBewertung) {
            bestBewertung = bewertung;
            bestKorrektur = korr;
            bestSnap = {
              achse,
              typ: ea.typ === "mitte" && za.typ === "mitte" ? "mitte" : "kante",
              wert: bereinigen(za.pos),
              quelleBox: qb,
              quelleName: q.name,
            };
          }
        }
      }
    }

    if (bestSnap) {
      ergebnis[ai] = bereinigen(delta + bestKorrektur);
      aktiv.push(bestSnap);
    } else if (optionen.raster > 0) {
      const gerastet = bereinigen(Math.round(delta / optionen.raster) * optionen.raster);
      ergebnis[ai] = gerastet;
      aktiv.push({ achse, typ: "raster", wert: gerastet });
    }
  }

  return { dx: ergebnis[0], dy: ergebnis[1], dz: ergebnis[2], aktiv };
}
