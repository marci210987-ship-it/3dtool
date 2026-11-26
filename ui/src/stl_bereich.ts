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
  return cx * cx + cy * cy + cz * cz > 1e-16;
}

/**
 * Vereinheitlicht Koordinaten auf exakte Float32-Werte pro punktKey, entfernt entartete
 * Null-Kanten-Dreiecke sowie exakt entgegengesetzt orientierte Falt-Paare (Volumen 0),
 * damit FreeCAD / Slicer das STL ohne offene oder nicht-mannigfaltige Kanten laden.
 */
function bereinigeFuerStlExport(dreiecke: Dreieck[]): Dreieck[] {
  const kanonisch = new Map<string, [number, number, number]>();
  const normPunkt = (p: [number, number, number]): [string, [number, number, number]] => {
    const k = punktKey(p);
    let cp = kanonisch.get(k);
    if (!cp) {
      cp = [Math.fround(p[0]), Math.fround(p[1]), Math.fround(p[2])];
      kanonisch.set(k, cp);
    }
    return [k, cp];
  };

  const gefiltert: { d: Dreieck; sig: string; rot: string }[] = [];
  for (const t of dreiecke) {
    const [ka, a] = normPunkt(t.a);
    const [kb, b] = normPunkt(t.b);
    const [kc, c] = normPunkt(t.c);
    if (ka === kb || kb === kc || kc === ka) continue;
    if (!hatFlaeche(a, b, c)) continue;
    const sig = [ka, kb, kc].sort().join("|");
    const rot = `${ka}>${kb}>${kc}`;
    gefiltert.push({ d: { a, b, c }, sig, rot });
  }

  // Exakte Gegen-Paare (gleiche 3 Vertices, umgekehrte Umlaufrichtung) paarweise entfernen
  const aktiv = new Array<boolean>(gefiltert.length).fill(true);
  const nachSig = new Map<string, number[]>();
  for (let i = 0; i < gefiltert.length; i++) {
    const { sig } = gefiltert[i];
    const list = nachSig.get(sig) ?? [];
    list.push(i);
    nachSig.set(sig, list);
  }
  for (const idxs of nachSig.values()) {
    if (idxs.length < 2) continue;
    for (let i = 0; i < idxs.length; i++) {
      const ia = idxs[i];
      if (!aktiv[ia]) continue;
      const [ka, kb, kc] = [punktKey(gefiltert[ia].d.a), punktKey(gefiltert[ia].d.b), punktKey(gefiltert[ia].d.c)];
      const gegen1 = `${kb}>${ka}>${kc}`;
      const gegen2 = `${ka}>${kc}>${kb}`;
      const gegen3 = `${kc}>${kb}>${ka}`;
      for (let j = i + 1; j < idxs.length; j++) {
        const ib = idxs[j];
        if (!aktiv[ib]) continue;
        const r = gefiltert[ib].rot;
        if (r === gegen1 || r === gegen2 || r === gegen3) {
          aktiv[ia] = false;
          aktiv[ib] = false;
          break;
        }
      }
    }
  }

  const out: Dreieck[] = [];
  for (let i = 0; i < gefiltert.length; i++) {
    if (aktiv[i]) out.push(gefiltert[i].d);
  }
  return out;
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

  const rohDreiecke = leseBinaerDreiecke(meshStl.stl_b64);
  let meshMinAi = Infinity;
  let meshMaxAi = -Infinity;
  const meshMin = [Infinity, Infinity, Infinity];
  const meshMax = [-Infinity, -Infinity, -Infinity];
  for (const d of rohDreiecke) {
    for (const p of [d.a, d.b, d.c]) {
      for (let k = 0; k < 3; k++) {
        if (p[k] < meshMin[k]) meshMin[k] = p[k];
        if (p[k] > meshMax[k]) meshMax[k] = p[k];
      }
      if (p[ai] < meshMinAi) meshMinAi = p[ai];
      if (p[ai] > meshMaxAi) meshMaxAi = p[ai];
    }
  }
  const istTeilQuerschnitt = [0, 1, 2].some(
    (k) => k !== ai && (boxRaw.min[k] > meshMin[k] + 0.05 || boxRaw.max[k] < meshMax[k] - 0.05),
  );
  let splitEbene = (boxRaw.min[ai] + boxRaw.max[ai]) / 2;
  const cutBox: StlBereichBox = {
    min: [...boxRaw.min] as [number, number, number],
    max: [...boxRaw.max] as [number, number, number],
  };
  if (deltaRaw > 0 && istTeilQuerschnitt) {
    if (richtung === -1 && boxRaw.min[ai] <= meshMinAi + 0.05) {
      splitEbene = boxRaw.min[ai];
      cutBox.max[ai] = Math.min(boxRaw.max[ai], splitEbene + 0.05);
    } else if (richtung === 1 && boxRaw.max[ai] >= meshMaxAi - 0.05) {
      splitEbene = boxRaw.max[ai];
      cutBox.min[ai] = Math.max(boxRaw.min[ai], splitEbene - 0.05);
    }
  }

  // 1. Dreiecke, die den Zielbereich überlappen, an den 4 Quer-Ebenen sauber trennen,
  // und Dreiecke im Querschnitt zusätzlich an `splitEbene` teilen.
  const andereAchsen = [0, 1, 2].filter((k) => k !== ai);
  let arbeitsDreiecke: Dreieck[] = [];
  const splitPunkte: [number, number, number][] = [];
  for (const d of rohDreiecke) {
    if (!ueberlapptBox(d, cutBox)) {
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
    const kp = punktKey(p);
    if (kp === punktKey(a) || kp === punktKey(b)) return false;
    const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
    const apx = p[0] - a[0], apy = p[1] - a[1], apz = p[2] - a[2];
    const ab2 = abx * abx + aby * aby + abz * abz;
    if (ab2 < 1e-10) return false;
    const t = (apx * abx + apy * aby + apz * abz) / ab2;
    if (t <= 1e-4 || t >= 1 - 1e-4) return false;
    const dx = apx - t * abx, dy = apy - t * aby, dz = apz - t * abz;
    return dx * dx + dy * dy + dz * dz < 1e-10;
  };

  // T-Junctions an Schnittkanten vor dem Partitionieren auflösen
  loeseTJunctions(arbeitsDreiecke);

  // 2. Partitionieren in bewegt (M) und unbewegt (U) und alle Grenz-Kanten von M wasserdicht schließen
  const versatz = richtung * deltaRaw;
  const bewegt: Dreieck[] = [];
  const unbewegt: Dreieck[] = [];
  const bewegtKantenCount = new Map<string, number>();

  for (const d of arbeitsDreiecke) {
    const imBereich = ueberlapptBox(d, boxRaw) && mitteImQuerschnitt(d, boxRaw, ai);
    const m = (d.a[ai] + d.b[ai] + d.c[ai]) / 3;
    const sollBewegen = imBereich && (richtung === 1 ? m >= splitEbene - EPS : m <= splitEbene + EPS);
    if (sollBewegen) {
      bewegt.push(d);
      for (const [u, v] of [[d.a, d.b], [d.b, d.c], [d.c, d.a]] as const) {
        const k = kanteKey(u, v);
        bewegtKantenCount.set(k, (bewegtKantenCount.get(k) ?? 0) + 1);
      }
    } else {
      unbewegt.push(d);
    }
  }

  const ergebnis: Dreieck[] = [...unbewegt];
  const gebrueckt = new Map<string, number>();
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
      const ek = kanteKey(p1, p2);
      const vorCount = bewegtKantenCount.get(ek) ?? 0;
      const rueckCount = bewegtKantenCount.get(kanteKey(p2, p1)) ?? 0;
      const schon = gebrueckt.get(ek) ?? 0;
      if (vorCount - rueckCount > schon) {
        gebrueckt.set(ek, schon + 1);
        const s1 = punktVerschieben(p1, ai, versatz);
        const s2 = punktVerschieben(p2, ai, versatz);
        if (hatFlaeche(p1, p2, s2)) ergebnis.push({ a: p1, b: p2, c: s2 });
        if (hatFlaeche(p1, s2, s1)) ergebnis.push({ a: p1, b: s2, c: s1 });
      }
    }
  }

  // 3. T-Junctions an offenen Kanten auflösen, damit alle Kanten exakt paarweise geschlossen sind
  for (let pass = 0; pass < 6; pass++) {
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
    for (const t of naechsteErgebnis) ergebnis.push(t);
    if (!geaendert || ergebnis.length > 50000) break;
  }

  // 4. Bereinigen, direkt auf Wasserdichtheit/Mannigfaltigkeit prüfen und als binäres STL verpacken
  const vorherPruefung = pruefeDreieckeWasserdicht(rohDreiecke);
  const bereinigt = bereinigeFuerStlExport(ergebnis);
  const pruefung = pruefeDreieckeWasserdicht(bereinigt);
  if (!pruefung.ok || (vorherPruefung.mehrfachKanten === 0 && pruefung.mehrfachKanten > 0)) {
    throw new Error(
      `Strecken würde zu einer ungültigen STL-Geometrie führen (${pruefung.offeneKanten + pruefung.mehrfachKanten} fehlerhafte Kanten). Das bisherige Modell bleibt erhalten.`,
    );
  }
  const buf = schreibeBinaerStlBuffer(bereinigt);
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

/**
 * Prüft, ob ein Dreiecksnetz geschlossen (wasserdicht) ist:
 * jede gerichtete Kante (u -> v) muss exakt gleich oft als Gegenkante (v -> u) vorkommen.
 */
export function pruefeDreieckeWasserdicht(dreiecke: Dreieck[]): { ok: boolean; offeneKanten: number; mehrfachKanten: number } {
  if (dreiecke.length === 0) return { ok: false, offeneKanten: 0, mehrfachKanten: 0 };
  const k4 = (p: [number, number, number]) =>
    `${Math.round(p[0] * 10000)}_${Math.round(p[1] * 10000)}_${Math.round(p[2] * 10000)}`;
  const kantenCounts = new Map<string, number>();
  const kantenPaare = new Map<string, [string, string]>();
  for (const d of dreiecke) {
    const ks = [k4(d.a), k4(d.b), k4(d.c)];
    for (let i = 0; i < 3; i++) {
      const u = ks[i];
      const v = ks[(i + 1) % 3];
      if (u === v) continue;
      const k = `${u}>${v}`;
      kantenCounts.set(k, (kantenCounts.get(k) ?? 0) + 1);
      if (!kantenPaare.has(k)) kantenPaare.set(k, [u, v]);
    }
  }
  let offeneKanten = 0;
  let mehrfachKanten = 0;
  for (const [k, cnt] of kantenCounts) {
    const [u, v] = kantenPaare.get(k)!;
    const gegen = kantenCounts.get(`${v}>${u}`) ?? 0;
    if (cnt !== gegen) offeneKanten++;
    else if (cnt !== 1) mehrfachKanten++;
  }
  return { ok: offeneKanten === 0, offeneKanten, mehrfachKanten };
}

function dreieckNormale(d: Dreieck): [number, number, number] {
  const ux = d.b[0] - d.a[0], uy = d.b[1] - d.a[1], uz = d.b[2] - d.a[2];
  const vx = d.c[0] - d.a[0], vy = d.c[1] - d.a[1], vz = d.c[2] - d.a[2];
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

function zentroid(d: Dreieck): [number, number, number] {
  return [(d.a[0] + d.b[0] + d.c[0]) / 3, (d.a[1] + d.b[1] + d.c[1]) / 3, (d.a[2] + d.b[2] + d.c[2]) / 3];
}

function istImBewegtenBereich(d: Dreieck, box: StlBereichBox): boolean {
  const c = zentroid(d);
  for (let i = 0; i < 3; i++) {
    if (c[i] < box.min[i] - EPS || c[i] > box.max[i] + EPS) return false;
  }
  // Liegt das Dreieck exakt auf einer Box-Grenzebene, entscheidet die Normale:
  // Nur Flächen, deren Normale nach außen aus der Auswahlbox zeigt, gehören zum ausgewählten Steg;
  // angrenzende Wandflächen mit nach innen zeigender Normale bleiben unbewegt.
  const n = dreieckNormale(d);
  for (let i = 0; i < 3; i++) {
    if (
      Math.abs(d.a[i] - box.min[i]) < EPS &&
      Math.abs(d.b[i] - box.min[i]) < EPS &&
      Math.abs(d.c[i] - box.min[i]) < EPS
    ) {
      if (n[i] > 0.5) return false;
    }
    if (
      Math.abs(d.a[i] - box.max[i]) < EPS &&
      Math.abs(d.b[i] - box.max[i]) < EPS &&
      Math.abs(d.c[i] - box.max[i]) < EPS
    ) {
      if (n[i] < -0.5) return false;
    }
  }
  return true;
}

function schneideDreieckeAnBox(dreiecke: Dreieck[], box: StlBereichBox): Dreieck[] {
  const out: Dreieck[] = [];
  for (const d of dreiecke) {
    if (!ueberlapptBox(d, box)) {
      out.push(d);
      continue;
    }
    let stuecke: Dreieck[] = [d];
    for (let k = 0; k < 3; k++) {
      for (const ebene of [box.min[k], box.max[k]]) {
        const naechste: Dreieck[] = [];
        for (const s of stuecke) naechste.push(...teileDreieckAnEbene(s, k, ebene));
        stuecke = naechste;
      }
    }
    for (const s of stuecke) {
      if (hatFlaeche(s.a, s.b, s.c)) out.push(s);
    }
  }
  return out;
}

function loeseTJunctions(ergebnis: Dreieck[], maxPasses = 3): void {
  const punktAufSegment = (p: [number, number, number], a: [number, number, number], b: [number, number, number]): boolean => {
    const kp = punktKey(p);
    if (kp === punktKey(a) || kp === punktKey(b)) return false;
    const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
    const apx = p[0] - a[0], apy = p[1] - a[1], apz = p[2] - a[2];
    const ab2 = abx * abx + aby * aby + abz * abz;
    if (ab2 < 1e-10) return false;
    const t = (apx * abx + apy * aby + apz * abz) / ab2;
    if (t <= 1e-4 || t >= 1 - 1e-4) return false;
    const dx = apx - t * abx, dy = apy - t * aby, dz = apz - t * abz;
    return dx * dx + dy * dy + dz * dz < 1e-10;
  };
  for (let pass = 0; pass < maxPasses; pass++) {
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
        if (!kantenPunkte.has(k)) kantenPaarSet(kantenPunkte, k, u, v);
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
    for (const t of naechsteErgebnis) ergebnis.push(t);
    if (!geaendert || ergebnis.length > 50000) break;
  }
}

function kantenPaarSet(
  map: Map<string, [[number, number, number], [number, number, number]]>,
  k: string,
  u: [number, number, number],
  v: [number, number, number],
): void {
  map.set(k, [u, v]);
}

function punktInPolygon2D(px: number, py: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-18) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function triangulierePolygon3D(
  loop: [number, number, number][],
  pa: number,
  normalSign?: 1 | -1,
): Dreieck[] {
  if (loop.length < 3) return [];
  let pts2d: [number, number][];
  let area2 = 0;
  if (normalSign === undefined) {
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i];
      const b = loop[(i + 1) % loop.length];
      nx += (a[1] - b[1]) * (a[2] + b[2]);
      ny += (a[2] - b[2]) * (a[0] + b[0]);
      nz += (a[0] - b[0]) * (a[1] + b[1]);
    }
    const nLen = Math.hypot(nx, ny, nz);
    if (nLen > 1e-6) {
      const nn: [number, number, number] = [nx / nLen, ny / nLen, nz / nLen];
      const ref: [number, number, number] = Math.abs(nn[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0];
      const ux = ref[1] * nn[2] - ref[2] * nn[1];
      const uy = ref[2] * nn[0] - ref[0] * nn[2];
      const uz = ref[0] * nn[1] - ref[1] * nn[0];
      const uLen = Math.hypot(ux, uy, uz) || 1;
      const uVec: [number, number, number] = [ux / uLen, uy / uLen, uz / uLen];
      const vVec: [number, number, number] = [
        nn[1] * uVec[2] - nn[2] * uVec[1],
        nn[2] * uVec[0] - nn[0] * uVec[2],
        nn[0] * uVec[1] - nn[1] * uVec[0],
      ];
      pts2d = loop.map((p) => [
        p[0] * uVec[0] + p[1] * uVec[1] + p[2] * uVec[2],
        p[0] * vVec[0] + p[1] * vVec[1] + p[2] * vVec[2],
      ]);
    } else {
      const uAx = (pa + 1) % 3;
      const vAx = (pa + 2) % 3;
      pts2d = loop.map((p) => [p[uAx], p[vAx]]);
    }
  } else {
    const uAx = (pa + 1) % 3;
    const vAx = (pa + 2) % 3;
    pts2d = loop.map((p) => [p[uAx], p[vAx]]);
  }
  for (let i = 0; i < pts2d.length; i++) {
    const a = pts2d[i];
    const b = pts2d[(i + 1) % pts2d.length];
    area2 += a[0] * b[1] - b[0] * a[1];
  }
  const effSign: 1 | -1 = normalSign ?? (area2 >= 0 ? 1 : -1);
  // In rechtshändigem System (uAx, vAx, pa) entspricht positive 2D-Fläche der Normalen +pa
  const ring = [...loop];
  const ring2d = [...pts2d];
  if ((area2 >= 0 ? 1 : -1) !== effSign) {
    ring.reverse();
    ring2d.reverse();
  }
  const idx = ring.map((_, i) => i);
  const tris: Dreieck[] = [];
  let guard = 0;
  while (idx.length > 3 && guard++ < ring.length * ring.length) {
    let geschnitten = false;
    for (let i = 0; i < idx.length; i++) {
      const i0 = idx[(i + idx.length - 1) % idx.length];
      const i1 = idx[i];
      const i2 = idx[(i + 1) % idx.length];
      const a = ring2d[i0], b = ring2d[i1], c = ring2d[i2];
      const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (cross * effSign < -1e-9) continue;
      let punktDrin = false;
      if (cross * effSign > 1e-9) {
        for (const k of idx) {
          if (k === i0 || k === i1 || k === i2) continue;
          if (punktInPolygon2D(ring2d[k][0], ring2d[k][1], [a, b, c])) {
            punktDrin = true;
            break;
          }
        }
      }
      if (!punktDrin) {
        if (hatFlaeche(ring[i0], ring[i1], ring[i2])) {
          tris.push({ a: ring[i0], b: ring[i1], c: ring[i2] });
        }
        idx.splice(i, 1);
        geschnitten = true;
        break;
      }
    }
    if (!geschnitten) break;
  }
  if (idx.length === 3 && hatFlaeche(ring[idx[0]], ring[idx[1]], ring[idx[2]])) {
    tris.push({ a: ring[idx[0]], b: ring[idx[1]], c: ring[idx[2]] });
  } else if (idx.length > 3) {
    // Fallback bei nicht-ebenen / verrundeten 3D-Schleifen: Fächer-Triangulierung zum Schwerpunkt,
    // damit alle Randkanten exakt paarweise geschlossen bleiben.
    const cx = idx.reduce((s, k) => s + ring[k][0], 0) / idx.length;
    const cy = idx.reduce((s, k) => s + ring[k][1], 0) / idx.length;
    const cz = idx.reduce((s, k) => s + ring[k][2], 0) / idx.length;
    const c: [number, number, number] = [cx, cy, cz];
    for (let i = 0; i < idx.length; i++) {
      const a = ring[idx[i]];
      const b = ring[idx[(i + 1) % idx.length]];
      if (hatFlaeche(a, b, c)) tris.push({ a, b, c });
    }
  }
  return tris;
}

function extrahiereSchleifen(kanten: [[number, number, number], [number, number, number]][]): [number, number, number][][] {
  const adj = new Map<string, [number, number, number][][]>();
  const startAdj = new Map<string, { to: [number, number, number]; used: boolean }[]>();
  const keyToPt = new Map<string, [number, number, number]>();
  for (const [u, v] of kanten) {
    const ku = punktKey(u);
    const kv = punktKey(v);
    keyToPt.set(ku, u);
    keyToPt.set(kv, v);
    const list = startAdj.get(ku) ?? [];
    list.push({ to: v, used: false });
    startAdj.set(ku, list);
  }
  void adj;
  const loops: [number, number, number][][] = [];
  for (const [ku, list] of startAdj) {
    for (const edge of list) {
      if (edge.used) continue;
      edge.used = true;
      const loop: [number, number, number][] = [keyToPt.get(ku)!, edge.to];
      let curKey = punktKey(edge.to);
      let steps = 0;
      while (curKey !== ku && steps++ < kanten.length + 2) {
        const nextList = startAdj.get(curKey);
        const nextEdge = nextList?.find((e) => !e.used);
        if (!nextEdge) break;
        nextEdge.used = true;
        if (punktKey(nextEdge.to) !== ku) loop.push(nextEdge.to);
        curKey = punktKey(nextEdge.to);
      }
      if (curKey === ku && loop.length >= 3) loops.push(loop);
    }
  }
  return loops;
}

/**
 * Verschiebt einen ausgewählten geometrischen Bereich (z. B. einen schmalen Steg)
 * entlang einer Achse um `versatzMm`, ohne seine Abmessungen zu verändern.
 * Angrenzende Flächen werden rekonstruiert und das Ergebnis vor Rückgabe auf Wasserdichtheit geprüft.
 */
export function stlBereichVerschieben(
  meshStl: MeshStlDaten,
  bereichSkaliert: StlBereichBox,
  achse: Achse,
  versatzMm: number,
): { meshStl: MeshStlDaten; verschobenBasis: [number, number, number] } {
  const ai = achse === "x" ? 0 : achse === "y" ? 1 : 2;
  const sk = meshStl.skala ?? [1, 1, 1];
  const skalaAchse = sk[ai] || 1;
  const versatzRaw = versatzMm / skalaAchse;
  if (Math.abs(versatzRaw) < 1e-4) {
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

  const rohDreiecke = leseBinaerDreiecke(meshStl.stl_b64);
  const rawMinVorher: [number, number, number] = [Infinity, Infinity, Infinity];
  for (const d of rohDreiecke) {
    for (const p of [d.a, d.b, d.c]) {
      for (let k = 0; k < 3; k++) rawMinVorher[k] = Math.min(rawMinVorher[k], p[k]);
    }
  }

  // Auswahlbox auf nahegelegene exakte Mesh-Ebenen einrasten (verhindert Rundungsabweichungen durch UI-2-Dezimal-Rundung)
  const SNAP_TOL = 0.025;
  for (let k = 0; k < 3; k++) {
    let bestMin = boxRaw.min[k], bestMinD = SNAP_TOL;
    let bestMax = boxRaw.max[k], bestMaxD = SNAP_TOL;
    for (const d of rohDreiecke) {
      for (const p of [d.a, d.b, d.c]) {
        const dm0 = Math.abs(p[k] - boxRaw.min[k]);
        if (dm0 < bestMinD) { bestMinD = dm0; bestMin = p[k]; }
        const dm1 = Math.abs(p[k] - boxRaw.max[k]);
        if (dm1 < bestMaxD) { bestMaxD = dm1; bestMax = p[k]; }
      }
    }
    boxRaw.min[k] = bestMin;
    boxRaw.max[k] = bestMax;
  }

  const geschnitten = schneideDreieckeAnBox(rohDreiecke, boxRaw);
  loeseTJunctions(geschnitten);
  const bewegt: Dreieck[] = [];
  let unbewegt: Dreieck[] = [];
  for (const d of geschnitten) {
    if (istImBewegtenBereich(d, boxRaw)) bewegt.push(d);
    else unbewegt.push(d);
  }
  if (bewegt.length === 0) {
    throw new Error("Im ausgewählten Bereich wurde keine verschiebbare Geometrie gefunden.");
  }

  // Grenz-Kanten von R (alle gerichteten Kanten von R ohne Gegenkante in R) ermitteln
  const rKantenCount = new Map<string, number>();
  for (const d of bewegt) {
    for (const [u, v] of [[d.a, d.b], [d.b, d.c], [d.c, d.a]] as const) {
      const k = kanteKey(u, v);
      rKantenCount.set(k, (rKantenCount.get(k) ?? 0) + 1);
    }
  }
  const grenzKanten: [[number, number, number], [number, number, number]][] = [];
  for (const d of bewegt) {
    const kanten: [[number, number, number], [number, number, number]][] = [
      [d.a, d.b],
      [d.b, d.c],
      [d.c, d.a],
    ];
    for (const [u, v] of kanten) {
      const vorCnt = rKantenCount.get(kanteKey(u, v)) ?? 0;
      const rueckCnt = rKantenCount.get(kanteKey(v, u)) ?? 0;
      if (vorCnt > rueckCnt) grenzKanten.push([u, v]);
    }
  }

  const boxMoved: StlBereichBox = {
    min: [...boxRaw.min] as [number, number, number],
    max: [...boxRaw.max] as [number, number, number],
  };
  boxMoved.min[ai] += versatzRaw;
  boxMoved.max[ai] += versatzRaw;

  const extraKappen: Dreieck[] = [];

  if (grenzKanten.length > 0) {
    // Grenz-Kanten den Ebenen coord[pa] = ebene zuordnen (Ebenen mit den meisten Kanten zuerst,
    // damit Eckkanten nicht auf Seitenebenen zersplittert werden)
    const PLANE_EPS = 0.015;
    const kandidaten: { pa: number; ebene: number; gk: string; treffer: number }[] = [];
    for (let pa = 0; pa < 3; pa++) {
      for (const ebene of [boxRaw.min[pa], boxRaw.max[pa]]) {
        const treffer = grenzKanten.filter(([u, v]) => Math.abs(u[pa] - ebene) < PLANE_EPS && Math.abs(v[pa] - ebene) < PLANE_EPS).length;
        if (treffer > 0) kandidaten.push({ pa, ebene, gk: `${pa}_${Math.round(ebene * 1000)}`, treffer });
      }
    }
    kandidaten.sort((a, b) => {
      if (b.treffer !== a.treffer) return b.treffer - a.treffer;
      if (a.pa !== ai && b.pa === ai) return -1;
      if (a.pa === ai && b.pa !== ai) return 1;
      return 0;
    });

    const gruppen = new Map<string, { pa: number; ebene: number; kanten: [[number, number, number], [number, number, number]][] }>();
    let alleInEbenen = true;
    for (const [u, v] of grenzKanten) {
      const match = kandidaten.find((k) => Math.abs(u[k.pa] - k.ebene) < PLANE_EPS && Math.abs(v[k.pa] - k.ebene) < PLANE_EPS);
      if (!match) {
        alleInEbenen = false;
        break;
      }
      const g = gruppen.get(match.gk) ?? { pa: match.pa, ebene: match.ebene, kanten: [] };
      g.kanten.push([u, v]);
      gruppen.set(match.gk, g);
    }

    // Auch wenn alle Kanten auf Box-Ebenen liegen, aber durch Aufteilung auf mehrere Gruppen
    // keine geschlossenen Einzelschleifen entstehen, auf gemeinsamen 3D-Randloop zurückfallen.
    const gruppenLoops = new Map<string, [number, number, number][][]>();
    if (alleInEbenen) {
      for (const [gk, g] of gruppen) {
        const ls = extrahiereSchleifen(g.kanten);
        if (ls.length === 0) {
          alleInEbenen = false;
          break;
        }
        gruppenLoops.set(gk, ls);
      }
    }

    if (!alleInEbenen) {
      // Fall für Stege mit Rundungen / Fasen an der Anschlussstelle:
      // Alle Grenzkanten gemeinsam zu geschlossenen 3D-Randloops verbinden
      const loops = extrahiereSchleifen(grenzKanten);
      if (loops.length === 0) {
        throw new Error("Die Anschlusskanten des Stegs konnten nicht eindeutig geschlossen werden.");
      }
      const movedLoops: { loop: [number, number, number][]; bestPa: number }[] = [];
      for (const loop of loops) {
        let bestPa = (ai + 2) % 3;
        let bestSpan = Infinity;
        for (let pa = 0; pa < 3; pa++) {
          if (pa === ai) continue;
          const vals = loop.map((p) => p[pa]);
          const sp = Math.max(...vals) - Math.min(...vals);
          if (sp < bestSpan) {
            bestSpan = sp;
            bestPa = pa;
          }
        }
        // Alte Öffnung in B exakt entlang loop-Orientierung schließen
        unbewegt.push(...triangulierePolygon3D(loop, bestPa));
        movedLoops.push({ loop: loop.map((p) => punktVerschieben(p, ai, versatzRaw)), bestPa });
      }
      // Zuerst versuchen, den verschobenen Steg direkt mit einer koplanaren Zielfläche in B
      // zu einer einzigen mannigfaltigen Schale zu verschmelzen (vermeidet doppelte Kanten an Bündig-Übergängen).
      let alsEinzelSchaleGeloest = false;
      if (movedLoops.length > 0) {
        const ref = movedLoops[0];
        const pa = ref.bestPa;
        const uAx = (pa + 1) % 3;
        const vAx = (pa + 2) % 3;
        const ebene =
          Math.abs(boxMoved.max[pa] - boxRaw.max[pa]) <= Math.abs(boxMoved.min[pa] - boxRaw.min[pa])
            ? boxRaw.max[pa]
            : boxRaw.min[pa];
        const normalZuBewegt: 1 | -1 = Math.abs(ebene - boxRaw.min[pa]) < PLANE_EPS ? 1 : -1;
        const geschnitteneB: Dreieck[] = [];
        let geloescht = 0;
        const hauptPoly2d: [number, number][] = ref.loop.map((p) => [p[uAx], p[vAx]]);
        for (const bd of unbewegt) {
          const aufEbene =
            Math.abs(bd.a[pa] - ebene) < 0.002 &&
            Math.abs(bd.b[pa] - ebene) < 0.002 &&
            Math.abs(bd.c[pa] - ebene) < 0.002 &&
            dreieckNormale(bd)[pa] * normalZuBewegt > 0.5;
          if (!aufEbene || !ueberlapptBox(bd, boxMoved)) {
            geschnitteneB.push(bd);
            continue;
          }
          let stuecke: Dreieck[] = [bd];
          for (const oa of [uAx, vAx]) {
            for (const cutEb of [boxMoved.min[oa], boxMoved.max[oa]]) {
              const naechste: Dreieck[] = [];
              for (const s of stuecke) naechste.push(...teileDreieckAnEbene(s, oa, cutEb));
              stuecke = naechste;
            }
          }
          for (const s of stuecke) {
            if (!hatFlaeche(s.a, s.b, s.c)) continue;
            const c = zentroid(s);
            if (punktInPolygon2D(c[uAx], c[vAx], hauptPoly2d)) {
              geloescht++;
            } else {
              geschnitteneB.push(s);
            }
          }
        }
        if (geloescht > 0) {
          const merged: Dreieck[] = [
            ...geschnitteneB,
            ...bewegt.map((d) => ({
              a: punktVerschieben(d.a, ai, versatzRaw),
              b: punktVerschieben(d.b, ai, versatzRaw),
              c: punktVerschieben(d.c, ai, versatzRaw),
            })),
          ];
          loeseTJunctions(merged, 6);
          const mCounts = new Map<string, number>();
          const mPts = new Map<string, [[number, number, number], [number, number, number]]>();
          for (const d of merged) {
            for (const [u, v] of [[d.a, d.b], [d.b, d.c], [d.c, d.a]] as const) {
              const k = kanteKey(u, v);
              mCounts.set(k, (mCounts.get(k) ?? 0) + 1);
              if (!mPts.has(k)) mPts.set(k, [u, v]);
            }
          }
          const offeneKanten: [[number, number, number], [number, number, number]][] = [];
          for (const [k, cnt] of mCounts) {
            const [u, v] = mPts.get(k)!;
            const gegen = mCounts.get(kanteKey(v, u)) ?? 0;
            for (let r = 0; r < cnt - gegen; r++) {
              // Gegenrichtung (v -> u) schließen
              offeneKanten.push([v, u]);
            }
          }
          if (offeneKanten.length > 0) {
            const oLoops = extrahiereSchleifen(offeneKanten);
            for (const oLoop of oLoops) {
              let oPa = 0;
              let oSpan = Infinity;
              for (let k = 0; k < 3; k++) {
                const vals = oLoop.map((p) => p[k]);
                const sp = Math.max(...vals) - Math.min(...vals);
                if (sp < oSpan) {
                  oSpan = sp;
                  oPa = k;
                }
              }
              merged.push(...triangulierePolygon3D(oLoop, oPa));
            }
            loeseTJunctions(merged, 6);
          }
          const prMerge = pruefeDreieckeWasserdicht(bereinigeFuerStlExport(merged));
          if (prMerge.ok) {
            unbewegt = merged;
            alsEinzelSchaleGeloest = true;
          }
        }
      }
      if (!alsEinzelSchaleGeloest) {
        for (const { loop: movedLoop, bestPa } of movedLoops) {
          extraKappen.push(...triangulierePolygon3D([...movedLoop].reverse(), bestPa));
        }
      }
      // Flag am Ende nutzen, damit bewegtVerschoben nicht doppelt eingefügt wird
      if (alsEinzelSchaleGeloest) {
        const ergebnisEinzel = bereinigeFuerStlExport(unbewegt);
        const pruefEinzel = pruefeDreieckeWasserdicht(ergebnisEinzel);
        if (!pruefEinzel.ok) {
          throw new Error(
            `Verschieben würde zu einer offenen STL-Geometrie führen (${pruefEinzel.offeneKanten} offene Kanten). Bitte Auswahl oder Zielposition anpassen.`,
          );
        }
        const rawMinNachher: [number, number, number] = [Infinity, Infinity, Infinity];
        for (const d of ergebnisEinzel) {
          for (const p of [d.a, d.b, d.c]) {
            for (let k = 0; k < 3; k++) rawMinNachher[k] = Math.min(rawMinNachher[k], p[k]);
          }
        }
        const buf = schreibeBinaerStlBuffer(ergebnisEinzel);
        const neuStl = leseStlBuffer(buf, meshStl.dateiname ?? "modell.stl");
        neuStl.skala = [...sk] as [number, number, number];
        const verschobenBasis: [number, number, number] = [
          (rawMinNachher[0] - rawMinVorher[0]) * (sk[0] || 1),
          (rawMinNachher[1] - rawMinVorher[1]) * (sk[1] || 1),
          (rawMinNachher[2] - rawMinVorher[2]) * (sk[2] || 1),
        ];
        return { meshStl: neuStl, verschobenBasis };
      }
    } else {
      for (const [gk, g] of gruppen) {
        const loops = gruppenLoops.get(gk) ?? extrahiereSchleifen(g.kanten);
        if (loops.length === 0) {
          throw new Error("Die Anschlusskanten des Stegs konnten nicht eindeutig geschlossen werden.");
        }
        const normalZuBewegt: 1 | -1 = Math.abs(g.ebene - boxRaw.min[g.pa]) < PLANE_EPS ? 1 : -1;
        if (g.pa === ai) {
          const hatParalleleAuflage = [...gruppen.values()].some((og) => og.pa !== ai);
          if (!hatParalleleAuflage) {
            throw new Error("Der ausgewählte Steg würde sich vollständig von der Wand ablösen.");
          }
          if (versatzRaw * normalZuBewegt < 0) {
            throw new Error("Der ausgewählte Steg würde in die angrenzende Wand hineingeschoben werden.");
          }
          for (const loop of loops) {
            unbewegt.push(...triangulierePolygon3D(loop, g.pa, normalZuBewegt));
            const movedLoop = loop.map((p) => punktVerschieben(p, ai, versatzRaw));
            extraKappen.push(...triangulierePolygon3D(movedLoop, g.pa, (normalZuBewegt * -1) as 1 | -1));
          }
          continue;
        }
        for (const loop of loops) {
          // 1. Altes Loch im Restkörper B schließen
          const altKappe = triangulierePolygon3D(loop, g.pa, normalZuBewegt);
          unbewegt.push(...altKappe);

          // 2. Neues Loch an der Zielposition in B öffnen (falls B dort eine koplanare Fläche hat)
          const uAx = (g.pa + 1) % 3;
          const vAx = (g.pa + 2) % 3;
          const movedLoop = loop.map((p) => punktVerschieben(p, ai, versatzRaw));
          const movedPoly2d: [number, number][] = movedLoop.map((p) => [p[uAx], p[vAx]]);

          // Koplanare Flächen von B auf Ebene coord[g.pa] = g.ebene an boxMoved schneiden
          const geschnitteneB: Dreieck[] = [];
          const geloeschteB: Dreieck[] = [];
          for (const bd of unbewegt) {
            const aufEbene =
              Math.abs(bd.a[g.pa] - g.ebene) < 0.002 &&
              Math.abs(bd.b[g.pa] - g.ebene) < 0.002 &&
              Math.abs(bd.c[g.pa] - g.ebene) < 0.002 &&
              dreieckNormale(bd)[g.pa] * normalZuBewegt > 0.5;
            if (!aufEbene || !ueberlapptBox(bd, boxMoved)) {
              geschnitteneB.push(bd);
              continue;
            }
            let stuecke: Dreieck[] = [bd];
            for (const oa of [uAx, vAx]) {
              for (const eb of [boxMoved.min[oa], boxMoved.max[oa]]) {
                const naechste: Dreieck[] = [];
                for (const s of stuecke) naechste.push(...teileDreieckAnEbene(s, oa, eb));
                stuecke = naechste;
              }
            }
            for (const s of stuecke) {
              if (!hatFlaeche(s.a, s.b, s.c)) continue;
              const c = zentroid(s);
              if (punktInPolygon2D(c[uAx], c[vAx], movedPoly2d)) {
                geloeschteB.push(s);
              } else {
                geschnitteneB.push(s);
              }
            }
          }
          // Prüfen, ob das gestanzte Loch in B exakt die neue Kante schließt; falls B die Zielposition
          // wegen Rundungen nicht vollständig abdeckt, beide Körper sauber geschlossen halten.
          const probeArr = [
            ...geschnitteneB,
            ...bewegt.map((d) => ({
              a: punktVerschieben(d.a, ai, versatzRaw),
              b: punktVerschieben(d.b, ai, versatzRaw),
              c: punktVerschieben(d.c, ai, versatzRaw),
            })),
          ];
          loeseTJunctions(probeArr, 6);
          const testProbe = pruefeDreieckeWasserdicht(bereinigeFuerStlExport(probeArr));
          if (geloeschteB.length > 0 && testProbe.ok && testProbe.mehrfachKanten === 0) {
            unbewegt = geschnitteneB;
          } else {
            const neuKappe = triangulierePolygon3D(movedLoop, g.pa, (normalZuBewegt * -1) as 1 | -1);
            extraKappen.push(...neuKappe);
          }
        }
      }
    }
  }

  const bewegtVerschoben = bewegt.map((d) => ({
    a: punktVerschieben(d.a, ai, versatzRaw),
    b: punktVerschieben(d.b, ai, versatzRaw),
    c: punktVerschieben(d.c, ai, versatzRaw),
  }));

  let ergebnis: Dreieck[];
  if (extraKappen.length > 0) {
    const shell1 = [...unbewegt];
    const shell2 = [...bewegtVerschoben, ...extraKappen];
    loeseTJunctions(shell1, 12);
    loeseTJunctions(shell2, 12);
    ergebnis = [...shell1, ...shell2];
  } else {
    ergebnis = [...unbewegt, ...bewegtVerschoben];
    loeseTJunctions(ergebnis, 12);
  }

  const vorherPruefung = pruefeDreieckeWasserdicht(rohDreiecke);
  const bereinigt = bereinigeFuerStlExport(ergebnis);
  const pruefung = pruefeDreieckeWasserdicht(bereinigt);
  if (!pruefung.ok || (vorherPruefung.mehrfachKanten === 0 && pruefung.mehrfachKanten > 0)) {
    throw new Error(
      `Verschieben würde zu einer offenen STL-Geometrie führen (${pruefung.offeneKanten + pruefung.mehrfachKanten} offene oder mehrfache Kanten). Bitte Auswahl oder Zielposition anpassen.`,
    );
  }

  const rawMinNachher: [number, number, number] = [Infinity, Infinity, Infinity];
  for (const d of bereinigt) {
    for (const p of [d.a, d.b, d.c]) {
      for (let k = 0; k < 3; k++) rawMinNachher[k] = Math.min(rawMinNachher[k], p[k]);
    }
  }

  const buf = schreibeBinaerStlBuffer(bereinigt);
  const neuStl = leseStlBuffer(buf, meshStl.dateiname ?? "modell.stl");
  neuStl.skala = [...sk] as [number, number, number];

  const verschobenBasis: [number, number, number] = [
    (rawMinNachher[0] - rawMinVorher[0]) * (sk[0] || 1),
    (rawMinNachher[1] - rawMinVorher[1]) * (sk[1] || 1),
    (rawMinNachher[2] - rawMinVorher[2]) * (sk[2] || 1),
  ];

  return { meshStl: neuStl, verschobenBasis };
}
