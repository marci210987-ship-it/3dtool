import { leseStlBuffer } from "./stl_import";
import type { MeshStlDaten } from "./zeichnen";

export type Achse = "x" | "y" | "z";

export interface StlBereichBox {
  min: [number, number, number];
  max: [number, number, number];
}

interface Dreieck {
  a: [number, number, number];
  b: [number, number, number];
  c: [number, number, number];
}

const EPS = 1e-5;

function leseBinaerDreiecke(stlB64: string): Dreieck[] {
  const raw = atob(stlB64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 84) throw new Error("Ungültige binäre STL-Daten.");
  const count = view.getUint32(80, true);
  const dreiecke: Dreieck[] = [];
  for (let i = 0; i < count; i++) {
    const off = 84 + i * 50;
    if (off + 50 > bytes.byteLength) break;
    dreiecke.push({
      a: [view.getFloat32(off + 12, true), view.getFloat32(off + 16, true), view.getFloat32(off + 20, true)],
      b: [view.getFloat32(off + 24, true), view.getFloat32(off + 28, true), view.getFloat32(off + 32, true)],
      c: [view.getFloat32(off + 36, true), view.getFloat32(off + 40, true), view.getFloat32(off + 44, true)],
    });
  }
  return dreiecke;
}

function schreibeBinaerStlBuffer(dreiecke: Dreieck[]): ArrayBuffer {
  const buf = new ArrayBuffer(84 + dreiecke.length * 50);
  const bytes = new Uint8Array(buf);
  const header = "CAD Studio STL Bereich";
  for (let i = 0; i < header.length; i++) bytes[i] = header.charCodeAt(i);
  const view = new DataView(buf);
  view.setUint32(80, dreiecke.length, true);
  let off = 84;
  for (const d of dreiecke) {
    const ux = d.b[0] - d.a[0];
    const uy = d.b[1] - d.a[1];
    const uz = d.b[2] - d.a[2];
    const vx = d.c[0] - d.a[0];
    const vy = d.c[1] - d.a[1];
    const vz = d.c[2] - d.a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-12) {
      nx /= len;
      ny /= len;
      nz /= len;
    } else {
      nx = 0;
      ny = 0;
      nz = 0;
    }
    view.setFloat32(off, nx, true);
    view.setFloat32(off + 4, ny, true);
    view.setFloat32(off + 8, nz, true);
    view.setFloat32(off + 12, d.a[0], true);
    view.setFloat32(off + 16, d.a[1], true);
    view.setFloat32(off + 20, d.a[2], true);
    view.setFloat32(off + 24, d.b[0], true);
    view.setFloat32(off + 28, d.b[1], true);
    view.setFloat32(off + 32, d.b[2], true);
    view.setFloat32(off + 36, d.c[0], true);
    view.setFloat32(off + 40, d.c[1], true);
    view.setFloat32(off + 44, d.c[2], true);
    off += 50;
  }
  return buf;
}

function interp(p: [number, number, number], q: [number, number, number], ai: number, ebene: number): [number, number, number] {
  const dp = p[ai] - ebene;
  const dq = q[ai] - ebene;
  const denom = dp - dq;
  const t = Math.abs(denom) < 1e-12 ? 0.5 : dp / denom;
  const out: [number, number, number] = [
    p[0] + t * (q[0] - p[0]),
    p[1] + t * (q[1] - p[1]),
    p[2] + t * (q[2] - p[2]),
  ];
  out[ai] = ebene;
  return out;
}

/**
 * Teilt ein Dreieck an einer achsenparallelen Ebene `coord[ai] = ebene`.
 */
function teileDreieckAnEbene(d: Dreieck, ai: number, ebene: number): Dreieck[] {
  const pts: [number, number, number][] = [d.a, d.b, d.c];
  const dists = pts.map((p) => p[ai] - ebene);
  const pos = dists.map((v) => v > EPS);
  const neg = dists.map((v) => v < -EPS);

  const posCount = pos.filter(Boolean).length;
  const negCount = neg.filter(Boolean).length;
  if (posCount === 0 || negCount === 0) {
    return [d];
  }

  const soloIsPos = posCount === 1 && negCount >= 1;
  const soloIdx = soloIsPos ? pos.findIndex(Boolean) : neg.findIndex(Boolean);
  const i0 = soloIdx;
  const i1 = (soloIdx + 1) % 3;
  const i2 = (soloIdx + 2) % 3;

  const p0 = pts[i0];
  const p1 = pts[i1];
  const p2 = pts[i2];

  const q1 = interp(p0, p1, ai, ebene);
  const q2 = interp(p0, p2, ai, ebene);

  return [
    { a: p0, b: q1, c: q2 },
    { a: q1, b: p1, c: p2 },
    { a: q1, b: p2, c: q2 },
  ];
}

function punktKey(p: [number, number, number]): string {
  return `${Math.round(p[0] * 1000)}_${Math.round(p[1] * 1000)}_${Math.round(p[2] * 1000)}`;
}

function kanteKey(p: [number, number, number], q: [number, number, number]): string {
  return `${punktKey(p)}>${punktKey(q)}`;
}

function hatFlaeche(a: [number, number, number], b: [number, number, number], c: [number, number, number]): boolean {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const cx = uy * vz - uz * vy;
  const cy = uz * vx - ux * vz;
  const cz = ux * vy - uy * vx;
  return cx * cx + cy * cy + cz * cz > 1e-10;
}

function ueberlapptBox(d: Dreieck, box: StlBereichBox): boolean {
  for (let i = 0; i < 3; i++) {
    const minD = Math.min(d.a[i], d.b[i], d.c[i]);
    const maxD = Math.max(d.a[i], d.b[i], d.c[i]);
    if (maxD < box.min[i] - EPS || minD > box.max[i] + EPS) return false;
  }
  return true;
}

function mitteImQuerschnitt(d: Dreieck, box: StlBereichBox, ai: number): boolean {
  for (let i = 0; i < 3; i++) {
    if (i === ai) continue;
    const m = (d.a[i] + d.b[i] + d.c[i]) / 3;
    if (m < box.min[i] - EPS || m > box.max[i] + EPS) return false;
  }
  return true;
}

function punktVerschieben(p: [number, number, number], ai: number, delta: number): [number, number, number] {
  const out: [number, number, number] = [p[0], p[1], p[2]];
  out[ai] += delta;
  return out;
}

/**
 * Streckt oder versetzt einen ausgewählten Quader-Bereich eines importierten STL-Modells
 * entlang einer Achse (+1 oder -1) um `deltaMm` (in skalierten Modell-Millimetern).
 * Bereiche außerhalb der Auswahl bleiben maßhaltig unverändert; Schnittkanten werden wasserdicht geschlossen.
 */
export function stlBereichStrecken(
  meshStl: MeshStlDaten,
  bereichSkaliert: StlBereichBox,
  achse: Achse,
  richtung: 1 | -1,
  deltaMm: number,
): { meshStl: MeshStlDaten; verschobenBasis: [number, number, number] } {
  const ai = achse === "x" ? 0 : achse === "y" ? 1 : 2;
  const sk = meshStl.skala ?? [1, 1, 1];
  const skalaAchse = sk[ai] || 1;
  const deltaRaw = deltaMm / skalaAchse;
  if (Math.abs(deltaRaw) < 1e-4) {
    return { meshStl, verschobenBasis: [0, 0, 0] };
  }

  const boxRaw: StlBereichBox = {
    min: [
      Math.min(bereichSkaliert.min[0], bereichSkaliert.max[0]) / (sk[0] || 1),
      Math.min(bereichSkaliert.min[1], bereichSkaliert.max[1]) / (sk[1] || 1),
      Math.min(bereichSkaliert.min[2], bereichSkaliert.max[2]) / (sk[2] || 1),
    ],
    max: [
      Math.max(bereichSkaliert.min[0], bereichSkaliert.max[0]) / (sk[0] || 1),
      Math.max(bereichSkaliert.min[1], bereichSkaliert.max[1]) / (sk[1] || 1),
      Math.max(bereichSkaliert.min[2], bereichSkaliert.max[2]) / (sk[2] || 1),
    ],
  };

  if (deltaRaw < 0 && -deltaRaw >= (boxRaw.max[ai] - boxRaw.min[ai]) - 0.2) {
    throw new Error("Die Verkürzung ist größer als der ausgewählte Bereich.");
  }

  const splitEbene = (boxRaw.min[ai] + boxRaw.max[ai]) / 2;
  const rohDreiecke = leseBinaerDreiecke(meshStl.stl_b64);

  // 1. Dreiecke, die den Zielbereich überlappen, an den 4 Quer-Ebenen sauber trennen,
  // und Dreiecke im Querschnitt zusätzlich an `splitEbene` teilen.
  const andereAchsen = [0, 1, 2].filter((k) => k !== ai);
  let arbeitsDreiecke: Dreieck[] = [];
  const splitPunkte: [number, number, number][] = [];
  for (const d of rohDreiecke) {
    if (!ueberlapptBox(d, boxRaw)) {
      arbeitsDreiecke.push(d);
      continue;
    }
    let stuecke: Dreieck[] = [d];
    for (const oa of andereAchsen) {
      for (const ebene of [boxRaw.min[oa], boxRaw.max[oa]]) {
        const naechste: Dreieck[] = [];
        for (const s of stuecke) {
          naechste.push(...teileDreieckAnEbene(s, oa, ebene));
        }
        stuecke = naechste;
      }
    }
    for (const s of stuecke) {
      if (ueberlapptBox(s, boxRaw) && mitteImQuerschnitt(s, boxRaw, ai)) {
        const teile = teileDreieckAnEbene(s, ai, splitEbene);
        if (teile.length > 1) {
          for (const t of teile) {
            for (const pt of [t.a, t.b, t.c]) {
              if (Math.abs(pt[ai] - splitEbene) < EPS) splitPunkte.push(pt);
            }
          }
        }
        arbeitsDreiecke.push(...teile);
      } else {
        arbeitsDreiecke.push(s);
      }
    }
  }

  const punktAufSegment = (p: [number, number, number], a: [number, number, number], b: [number, number, number]): boolean => {
    const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
    const apx = p[0] - a[0], apy = p[1] - a[1], apz = p[2] - a[2];
    const ab2 = abx * abx + aby * aby + abz * abz;
    if (ab2 < 1e-10) return false;
    const t = (apx * abx + apy * aby + apz * abz) / ab2;
    if (t <= 1e-4 || t >= 1 - 1e-4) return false;
    const dx = apx - t * abx, dy = apy - t * aby, dz = apz - t * abz;
    return dx * dx + dy * dy + dz * dz < 1e-6;
  };

  // 2. Partitionieren in bewegt (M) und unbewegt (U) und alle Grenz-Kanten wasserdicht schließen
  const versatz = richtung * deltaRaw;
  const bewegt: Dreieck[] = [];
  const unbewegt: Dreieck[] = [];
  const unbewegtKanten = new Set<string>();

  for (const d of arbeitsDreiecke) {
    const imBereich = ueberlapptBox(d, boxRaw) && mitteImQuerschnitt(d, boxRaw, ai);
    const m = (d.a[ai] + d.b[ai] + d.c[ai]) / 3;
    const sollBewegen = imBereich && (richtung === 1 ? m >= splitEbene - EPS : m <= splitEbene + EPS);
    if (sollBewegen) {
      bewegt.push(d);
    } else {
      unbewegt.push(d);
      unbewegtKanten.add(kanteKey(d.a, d.b));
      unbewegtKanten.add(kanteKey(d.b, d.c));
      unbewegtKanten.add(kanteKey(d.c, d.a));
    }
  }

  const ergebnis: Dreieck[] = [...unbewegt];
  for (const d of bewegt) {
    ergebnis.push({
      a: punktVerschieben(d.a, ai, versatz),
      b: punktVerschieben(d.b, ai, versatz),
      c: punktVerschieben(d.c, ai, versatz),
    });
    const kanten: [[number, number, number], [number, number, number]][] = [
      [d.a, d.b],
      [d.b, d.c],
      [d.c, d.a],
    ];
    for (const [p1, p2] of kanten) {
      if (unbewegtKanten.has(kanteKey(p2, p1))) {
        const s1 = punktVerschieben(p1, ai, versatz);
        const s2 = punktVerschieben(p2, ai, versatz);
        if (hatFlaeche(p1, p2, s2)) ergebnis.push({ a: p1, b: p2, c: s2 });
        if (hatFlaeche(p1, s2, s1)) ergebnis.push({ a: p1, b: s2, c: s1 });
      }
    }
  }

  // 3. T-Junctions an offenen Kanten auflösen, damit alle Kanten exakt paarweise geschlossen sind
  for (let pass = 0; pass < 3; pass++) {
    const kantenCounts = new Map<string, number>();
    const kantenPunkte = new Map<string, [[number, number, number], [number, number, number]]>();
    for (const d of ergebnis) {
      const pairs: [[number, number, number], [number, number, number]][] = [
        [d.a, d.b],
        [d.b, d.c],
        [d.c, d.a],
      ];
      for (const [u, v] of pairs) {
        const k = kanteKey(u, v);
        kantenCounts.set(k, (kantenCounts.get(k) ?? 0) + 1);
        if (!kantenPunkte.has(k)) kantenPunkte.set(k, [u, v]);
      }
    }
    const offenePunkteMap = new Map<string, [number, number, number]>();
    for (const [k, cnt] of kantenCounts) {
      const [u, v] = kantenPunkte.get(k)!;
      if ((kantenCounts.get(kanteKey(v, u)) ?? 0) !== cnt) {
        offenePunkteMap.set(punktKey(u), u);
        offenePunkteMap.set(punktKey(v), v);
      }
    }
    if (offenePunkteMap.size === 0) break;
    const offenePunkte = [...offenePunkteMap.values()];
    let geaendert = false;
    const naechsteErgebnis: Dreieck[] = [];
    for (const d of ergebnis) {
      let liste = [d];
      for (const sp of offenePunkte) {
        const naechste: Dreieck[] = [];
        for (const t of liste) {
          if (punktAufSegment(sp, t.a, t.b)) {
            naechste.push({ a: t.a, b: sp, c: t.c }, { a: sp, b: t.b, c: t.c });
            geaendert = true;
          } else if (punktAufSegment(sp, t.b, t.c)) {
            naechste.push({ a: t.b, b: sp, c: t.a }, { a: sp, b: t.c, c: t.a });
            geaendert = true;
          } else if (punktAufSegment(sp, t.c, t.a)) {
            naechste.push({ a: t.c, b: sp, c: t.b }, { a: sp, b: t.a, c: t.b });
            geaendert = true;
          } else {
            naechste.push(t);
          }
        }
        liste = naechste;
      }
      naechsteErgebnis.push(...liste);
    }
    ergebnis.length = 0;
    ergebnis.push(...naechsteErgebnis);
    if (!geaendert) break;
  }

  // 4. Als normalisiertes binäres STL neu verpacken und Skalierung beibehalten
  const buf = schreibeBinaerStlBuffer(ergebnis);
  const neuStl = leseStlBuffer(buf, meshStl.dateiname ?? "modell.stl");
  neuStl.skala = [...sk] as [number, number, number];

  // Falls nach -Achse erweitert wurde, hat leseStlBuffer das Minimum auf 0 verschoben;
  // damit der unveränderte Teil an Ort und Stelle bleibt, kompensieren wir die globale Position.
  const verschobenBasis: [number, number, number] = [0, 0, 0];
  if (richtung === -1 && deltaMm > 0) {
    verschobenBasis[ai] = -deltaMm;
  }

  return { meshStl: neuStl, verschobenBasis };
}
