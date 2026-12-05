/**
 * Messen an der echten Geometrie (Modellkoordinaten, z nach oben).
 * Reine Rechnung: keine Three.js-Objekte, kein React, keine Änderung der Netze.
 * Starrkörperlagen bilden lokale Punkte auf die Welt ab, einschließlich beliebiger Drehung.
 * Geraden und Ebenen aus einem CAD-Netz gelten als exakt; importierte STL-Netze als Näherung.
 */

import { formatMm } from "./masspruefung";
import { messen } from "./schnitt";

export type V3 = [number, number, number];
export type Genau = "exakt" | "ungefaehr";

export type MessArt =
  | "abstand"
  | "kantenlaenge"
  | "flaechenabstand"
  | "durchmesser"
  | "radius"
  | "winkel"
  | "wandstaerke"
  | "abmessung"
  | "volumen";

export interface NetzRoh {
  punkte: number[];
  dreiecke: number[];
}

/** Abbildung lokal → Welt. `r` ist zeilenweise 3×3, Spalten sind die lokalen Achsen in der Welt. */
export interface Starr {
  t: V3;
  r: [number, number, number, number, number, number, number, number, number];
}

export interface MessKontext {
  /** Ausdehnung des Körpers entlang seiner Achsen (Breite, Tiefe, Höhe). */
  ausdehnung?: V3;
  achsen?: [V3, V3, V3];
}

interface MerkmalGemeinsam {
  genau: Genau;
  versatzX?: number;
}

export interface FlaecheMerkmal extends MerkmalGemeinsam {
  art: "flaeche";
  id: string;
  form: "eben" | "zylinder" | "kugel";
  stuetz: V3;
  normal: V3;
  radius?: number;
  mitte?: V3;
  achse?: V3;
  umriss?: V3[];
}

export interface PunktMerkmal extends MerkmalGemeinsam {
  art: "punkt";
  p: V3;
  flaeche?: FlaecheMerkmal;
}

export interface KanteMerkmal extends MerkmalGemeinsam {
  art: "kante";
  a: V3;
  b: V3;
  kreis?: { mitte: V3; radius: number; achse: V3; geschlossen: boolean; umfang: number };
}

export interface KoerperMerkmal extends MerkmalGemeinsam {
  art: "koerper";
  breite: number;
  tiefe: number;
  hoehe: number;
  volumen: number;
  volumenGenau?: Genau;
  bezug?: "Welt" | "Lokal";
  ecke: V3;
  mitte: V3;
  achsen: [V3, V3, V3];
}

export type Merkmal = PunktMerkmal | KanteMerkmal | FlaecheMerkmal | KoerperMerkmal;

export interface Hervorhebung {
  punkte: V3[];
  linien: [V3, V3][];
  flaechen: V3[][];
  kreise: { mitte: V3; radius: number; achse: V3 }[];
}

export interface MessLinie {
  von: V3;
  bis: V3;
  versatzVon?: number;
  versatzBis?: number;
}

export interface Messergebnis {
  id: string;
  art: MessArt;
  wert: number;
  einheit: "mm" | "°" | "mm³";
  genau: Genau;
  beschriftung: string;
  kopiertext: string;
  labelAn: V3;
  versatzX: number;
  linien: MessLinie[];
  hilfe: [V3, V3][];
  bogen: V3[];
}

export interface MessPick {
  id: string;
  merkmal: Merkmal;
  hervorhebung: Hervorhebung;
  versatzX: number;
  kontext?: MessKontext;
  vorlaeufigeIds: string[];
}

export interface MessZustand {
  aktiv: boolean;
  picks: MessPick[];
  ergebnisse: Messergebnis[];
  ungueltig: string | null;
}

export interface TrefferEingabe {
  punkt: V3;
  normal: V3;
  dreieck?: [V3, V3, V3];
  netz: NetzRoh | null;
  genau: Genau;
  versatzX?: number;
  teilSchluessel?: string;
  kontext?: MessKontext;
  flaecheDirekt?: boolean;
  toleranz?: { punkt: number; kante: number };
}

export interface Auswertung {
  /** Zwei Merkmale ergeben ein abgeschlossenes Maß. Ein einzelnes Maß kann vorläufig stehen bleiben. */
  fertig: boolean;
  werte: Messergebnis[];
  ungueltig?: string;
}

const EPS = 1e-9;
let laufnummer = 0;

function naechsteId(prefix: string): string {
  laufnummer += 1;
  return `${prefix}${laufnummer}`;
}

export function fmt(n: number): string {
  if (!Number.isFinite(n)) return "–";
  return formatMm(n, 2);
}

function zahlMitGenau(n: number, genau: Genau): string {
  return genau === "ungefaehr" ? `≈ ${fmt(n)}` : fmt(n);
}

export function add(a: V3, b: V3): V3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
export function sub(a: V3, b: V3): V3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
export function mul(a: V3, s: number): V3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}
export function dot(a: V3, b: V3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
export function cross(a: V3, b: V3): V3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
export function len(a: V3): number {
  return Math.hypot(a[0], a[1], a[2]);
}
export function dist(a: V3, b: V3): number {
  return len(sub(a, b));
}
export function norm(a: V3): V3 {
  const l = len(a);
  return l < EPS ? [0, 0, 0] : mul(a, 1 / l);
}
function mitte(a: V3, b: V3): V3 {
  return mul(add(a, b), 0.5);
}
function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
function durchschnitt(ps: V3[]): V3 {
  const s = ps.reduce<V3>((a, p) => add(a, p), [0, 0, 0]);
  return mul(s, 1 / Math.max(1, ps.length));
}
function kombiniereGenau(a: Genau, b: Genau = a): Genau {
  return a === "ungefaehr" || b === "ungefaehr" ? "ungefaehr" : "exakt";
}

/** Winkel zwischen zwei Richtungen, 0° parallel (auch gegenläufig), 90° senkrecht. */
export function winkelGrad(a: V3, b: V3): number {
  const d = Math.abs(dot(norm(a), norm(b)));
  return (Math.acos(clamp(d, 0, 1)) * 180) / Math.PI;
}

/** 0° gleiche Richtung, 180° entgegengesetzt. */
function abweichung(a: V3, b: V3): number {
  return (Math.acos(clamp(dot(norm(a), norm(b)), -1, 1)) * 180) / Math.PI;
}

function applyR(r: Starr["r"], p: V3): V3 {
  return [
    r[0] * p[0] + r[1] * p[1] + r[2] * p[2],
    r[3] * p[0] + r[4] * p[1] + r[5] * p[2],
    r[6] * p[0] + r[7] * p[1] + r[8] * p[2],
  ];
}

function mulR(a: Starr["r"], b: Starr["r"]): Starr["r"] {
  const z = (r: number, c: number) => a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
  return [z(0, 0), z(0, 1), z(0, 2), z(1, 0), z(1, 1), z(1, 2), z(2, 0), z(2, 1), z(2, 2)];
}

export function starrVerschiebung(x: number, y: number, z: number): Starr {
  return { r: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [x, y, z] };
}

/** Drehung um `achse` durch `pivot`, rechtsdrehend, Grad. */
export function starrDrehungUm(grad: number, achse: V3, pivot: V3 = [0, 0, 0]): Starr {
  const [x, y, z] = norm(achse);
  const rad = (grad * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const t = 1 - c;
  const r: Starr["r"] = [
    t * x * x + c, t * x * y - s * z, t * x * z + s * y,
    t * x * y + s * z, t * y * y + c, t * y * z - s * x,
    t * x * z - s * y, t * y * z + s * x, t * z * z + c,
  ];
  const gedreht = applyR(r, pivot);
  return { r, t: sub(pivot, gedreht) };
}

/** `a` nach `b`: Welt = a(b(lokal)). */
export function starrMal(a: Starr, b: Starr): Starr {
  return { r: mulR(a.r, b.r), t: add(applyR(a.r, b.t), a.t) };
}

export function punktWelt(s: Starr, p: V3): V3 {
  return add(applyR(s.r, p), s.t);
}

export function achsenVonStarr(s: Starr): [V3, V3, V3] {
  return [
    [s.r[0], s.r[3], s.r[6]],
    [s.r[1], s.r[4], s.r[7]],
    [s.r[2], s.r[5], s.r[8]],
  ];
}

/** Z-Drehung wie die Bauteillage (`drehung` in Grad). */
export function achsenZ(grad: number): [V3, V3, V3] {
  return achsenVonStarr(starrDrehungUm(grad, [0, 0, 1]));
}

export function modellZuSzene(p: V3, versatzX = 0): V3 {
  return [p[0] + versatzX, p[2], -p[1]];
}

export function szeneRichtungZuModell(p: V3): V3 {
  return norm([p[0], -p[2], p[1]]);
}

export function messToleranz(diagonale: number): { punkt: number; kante: number } {
  const basis = Math.min(2, Math.max(0.4, diagonale * 0.02));
  return { punkt: basis, kante: basis * 0.85 };
}

export function punkteAusNetz(netz: NetzRoh): V3[] {
  const out: V3[] = [];
  for (let i = 0; i < netz.punkte.length; i += 3) out.push([netz.punkte[i], netz.punkte[i + 1], netz.punkte[i + 2]]);
  return out;
}

export function netzVolumen(netz: NetzRoh): number {
  const p = netz.punkte;
  const d = netz.dreiecke;
  let v = 0;
  for (let i = 0; i + 2 < d.length; i += 3) {
    const a = d[i] * 3;
    const b = d[i + 1] * 3;
    const c = d[i + 2] * 3;
    const ax = p[a];
    const ay = p[a + 1];
    const az = p[a + 2];
    const bx = p[b];
    const by = p[b + 1];
    const bz = p[b + 2];
    const cx = p[c];
    const cy = p[c + 1];
    const cz = p[c + 2];
    v += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  return Math.abs(v) / 6;
}

export function netzTransformieren(netz: NetzRoh, s: Starr): NetzRoh {
  const punkte: number[] = [];
  for (let i = 0; i < netz.punkte.length; i += 3) {
    const w = punktWelt(s, [netz.punkte[i], netz.punkte[i + 1], netz.punkte[i + 2]]);
    punkte.push(w[0], w[1], w[2]);
  }
  return { punkte, dreiecke: netz.dreiecke.slice() };
}

export function abmessungenEntlang(punkte: V3[], achsen: [V3, V3, V3]): {
  breite: number;
  tiefe: number;
  hoehe: number;
  ecke: V3;
  mitte: V3;
  achsen: [V3, V3, V3];
} {
  const ax = achsen.map((a) => norm(a)) as [V3, V3, V3];
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const p of punkte) {
    for (let i = 0; i < 3; i++) {
      const s = dot(p, ax[i]);
      if (s < min[i]) min[i] = s;
      if (s > max[i]) max[i] = s;
    }
  }
  const ecke = add(add(mul(ax[0], min[0]), mul(ax[1], min[1])), mul(ax[2], min[2]));
  const breite = max[0] - min[0];
  const tiefe = max[1] - min[1];
  const hoehe = max[2] - min[2];
  const mitteP = add(ecke, add(add(mul(ax[0], breite / 2), mul(ax[1], tiefe / 2)), mul(ax[2], hoehe / 2)));
  return { breite, tiefe, hoehe, ecke, mitte: mitteP, achsen: ax };
}

function pack(verts: V3[], tris: number[]): NetzRoh {
  const punkte: number[] = [];
  for (const v of verts) punkte.push(v[0], v[1], v[2]);
  return { punkte, dreiecke: tris };
}

/** Geschlossener Quader, Außen normalen nach außen. Ursprung ist die Ecke mit den kleinsten Koordinaten. */
export function netzQuader(b: number, t: number, h: number, ursprung: V3 = [0, 0, 0]): NetzRoh {
  const [x, y, z] = ursprung;
  const v: V3[] = [
    [x, y, z], [x + b, y, z], [x + b, y + t, z], [x, y + t, z],
    [x, y, z + h], [x + b, y, z + h], [x + b, y + t, z + h], [x, y + t, z + h],
  ];
  const tris = [
    0, 2, 1, 0, 3, 2,
    4, 5, 6, 4, 6, 7,
    0, 1, 5, 0, 5, 4,
    3, 7, 6, 3, 6, 2,
    0, 4, 7, 0, 7, 3,
    1, 2, 6, 1, 6, 5,
  ];
  return pack(v, tris);
}

/** Zylinder entlang Z, Mittelachse durch `basis`, Vertices liegen auf dem Sollradius. */
export function netzZylinder(radius: number, hoehe: number, segmente: number, basis: V3 = [0, 0, 0]): NetzRoh {
  const n = Math.max(12, Math.round(segmente));
  const [cx, cy, z0] = basis;
  const verts: V3[] = [[cx, cy, z0], [cx, cy, z0 + hoehe]];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    verts.push([cx + radius * Math.cos(a), cy + radius * Math.sin(a), z0]);
  }
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    verts.push([cx + radius * Math.cos(a), cy + radius * Math.sin(a), z0 + hoehe]);
  }
  const tris: number[] = [];
  const b0 = 2;
  const t0 = 2 + n;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    tris.push(0, b0 + j, b0 + i);
    tris.push(1, t0 + i, t0 + j);
    tris.push(b0 + i, b0 + j, t0 + j);
    tris.push(b0 + i, t0 + j, t0 + i);
  }
  return pack(verts, tris);
}

export function netzKugel(radius: number, segU: number, segV: number, mitteP: V3 = [0, 0, 0]): NetzRoh {
  const verts: V3[] = [];
  for (let iv = 0; iv <= segV; iv++) {
    const phi = (iv / segV) * Math.PI;
    for (let iu = 0; iu <= segU; iu++) {
      const theta = (iu / segU) * Math.PI * 2;
      verts.push([
        mitteP[0] + radius * Math.sin(phi) * Math.cos(theta),
        mitteP[1] + radius * Math.sin(phi) * Math.sin(theta),
        mitteP[2] + radius * Math.cos(phi),
      ]);
    }
  }
  const tris: number[] = [];
  const idx = (iv: number, iu: number) => iv * (segU + 1) + iu;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = idx(iv, iu);
      const b = idx(iv, iu + 1);
      const c = idx(iv + 1, iu);
      const d = idx(iv + 1, iu + 1);
      if (iv !== 0) tris.push(a, c, b);
      if (iv !== segV - 1) tris.push(b, c, d);
    }
  }
  return pack(verts, tris);
}

interface RohSeg {
  i: number;
  ia: number;
  ib: number;
  a: V3;
  b: V3;
  kreis: number | null;
}

interface KreisInfo {
  mitte: V3;
  radius: number;
  achse: V3;
  fehler: number;
  punkte: V3[];
  geschlossen: boolean;
  umfang: number;
}

interface ZylinderInfo {
  achsePunkt: V3;
  achse: V3;
  radius: number;
  von: number;
  bis: number;
}

interface FlaecheInfo {
  id: number;
  normal: V3;
  stuetz: V3;
  umriss: V3[];
  kreis: number | null;
}

interface KugelInfo {
  mitte: V3;
  radius: number;
  fehler: number;
}

interface NetzAnalyse {
  ecken: V3[];
  segmente: RohSeg[];
  flaechen: FlaecheInfo[];
  kreise: KreisInfo[];
  zylinder: ZylinderInfo[];
  kugel: KugelInfo | null;
}

const analyseCache = new Map<string, NetzAnalyse>();

function finger(netz: NetzRoh): string {
  const p = netz.punkte;
  const n = p.length;
  let s = n * 17 + netz.dreiecke.length;
  const step = Math.max(1, Math.floor(n / 24));
  for (let i = 0; i < n; i += step) s = (Math.imul(s, 33) + Math.round((p[i] ?? 0) * 100)) | 0;
  return `${s}:${n}:${netz.dreiecke.length}`;
}

function schweissen(flach: number[]): { verts: V3[]; index: number[] } {
  const map = new Map<string, number>();
  const verts: V3[] = [];
  const index: number[] = [];
  for (let i = 0; i + 2 < flach.length; i += 3) {
    const p: V3 = [flach[i], flach[i + 1], flach[i + 2]];
    const key = `${Math.round(p[0] * 1000)}:${Math.round(p[1] * 1000)}:${Math.round(p[2] * 1000)}`;
    let id = map.get(key);
    if (id === undefined) {
      id = verts.length;
      map.set(key, id);
      verts.push(p);
    }
    index.push(id);
  }
  return { verts, index };
}

function schleifen(segmente: RohSeg[]): RohSeg[][] {
  const adj = new Map<number, RohSeg[]>();
  const dazu = (k: number, s: RohSeg) => {
    const liste = adj.get(k) ?? [];
    liste.push(s);
    adj.set(k, liste);
  };
  for (const s of segmente) {
    dazu(s.ia, s);
    dazu(s.ib, s);
  }
  const benutzt = new Set<number>();
  const loops: RohSeg[][] = [];
  for (const start of segmente) {
    if (benutzt.has(start.i)) continue;
    const loop: RohSeg[] = [start];
    benutzt.add(start.i);
    let cur = start.ib;
    let guard = 0;
    let geschlossen = false;
    while (guard++ < segmente.length + 2) {
      if (cur === start.ia) {
        geschlossen = true;
        break;
      }
      const naechste = (adj.get(cur) ?? []).find((s) => !benutzt.has(s.i));
      if (!naechste) break;
      benutzt.add(naechste.i);
      loop.push(naechste);
      cur = naechste.ia === cur ? naechste.ib : naechste.ia;
    }
    if (geschlossen && loop.length >= 3) loops.push(loop);
  }
  return loops;
}

function punkteDerSchleife(loop: RohSeg[]): V3[] {
  const pts: V3[] = [];
  if (!loop.length) return pts;
  let cur = loop[0].ia;
  for (const s of loop) {
    pts.push(s.ia === cur ? s.a : s.b);
    cur = s.ia === cur ? s.ib : s.ia;
  }
  return pts;
}

function kreisPassen(pts: V3[], normal: V3, stuetz: V3): KreisInfo | null {
  if (pts.length < 10) return null;
  const n = norm(normal);
  const c0 = durchschnitt(pts);
  const mitteP = sub(c0, mul(n, dot(n, sub(c0, stuetz))));
  const rs = pts.map((p) => dist(p, mitteP));
  const radius = rs.reduce((a, b) => a + b, 0) / rs.length;
  if (radius < 0.4) return null;
  const fehler = Math.max(...rs.map((r) => Math.abs(r - radius)));
  if (fehler > Math.max(0.12, radius * 0.02)) return null;
  return { mitte: mitteP, radius, achse: n, fehler, punkte: pts, geschlossen: true, umfang: 2 * Math.PI * radius };
}

function analysiere(netz: NetzRoh): NetzAnalyse {
  const key = finger(netz);
  const vorhanden = analyseCache.get(key);
  if (vorhanden) return vorhanden;
  const { verts, index } = schweissen(netz.punkte);
  const dreiecke: [number, number, number][] = [];
  const normalen: V3[] = [];
  for (let i = 0; i + 2 < netz.dreiecke.length; i += 3) {
    const a = index[netz.dreiecke[i]];
    const b = index[netz.dreiecke[i + 1]];
    const c = index[netz.dreiecke[i + 2]];
    if (a === b || b === c || a === c) continue;
    const cr = cross(sub(verts[b], verts[a]), sub(verts[c], verts[a]));
    if (len(cr) < 1e-12) continue;
    dreiecke.push([a, b, c]);
    normalen.push(norm(cr));
  }
  const kantenMap = new Map<string, number[]>();
  const schluessel = (i: number, j: number) => (i < j ? `${i}:${j}` : `${j}:${i}`);
  for (let t = 0; t < dreiecke.length; t++) {
    const [a, b, c] = dreiecke[t];
    for (const [u, v] of [[a, b], [b, c], [c, a]] as const) {
      const k = schluessel(u, v);
      const liste = kantenMap.get(k);
      if (liste) liste.push(t);
      else kantenMap.set(k, [t]);
    }
  }
  const faceId = new Array<number>(dreiecke.length).fill(-1);
  const gruppen: number[][] = [];
  const cosPlan = Math.cos((12 * Math.PI) / 180);
  const planTol = 0.12;
  for (let t = 0; t < dreiecke.length; t++) {
    if (faceId[t] >= 0) continue;
    const id = gruppen.length;
    const gruppe = [t];
    faceId[t] = id;
    const seedN = normalen[t];
    const seedP = verts[dreiecke[t][0]];
    const queue = [t];
    while (queue.length) {
      const cur = queue.pop() as number;
      const [a, b, c] = dreiecke[cur];
      for (const [u, v] of [[a, b], [b, c], [c, a]] as const) {
        for (const nb of kantenMap.get(schluessel(u, v)) ?? []) {
          if (faceId[nb] >= 0) continue;
          if (dot(normalen[nb], seedN) < cosPlan) continue;
          const [na, nbv, nc] = dreiecke[nb];
          const weit = [na, nbv, nc].some((vi) => Math.abs(dot(seedN, sub(verts[vi], seedP))) > planTol);
          if (weit) continue;
          faceId[nb] = id;
          gruppe.push(nb);
          queue.push(nb);
        }
      }
    }
    gruppen.push(gruppe);
  }

  const cosGlatt = Math.cos((35 * Math.PI) / 180);
  const segmente: RohSeg[] = [];
  for (const [k, tris] of kantenMap) {
    if (tris.length >= 2) {
      const n1 = normalen[tris[0]];
      const n2 = normalen[tris[1]];
      if (dot(n1, n2) > cosGlatt) continue;
      const faces = new Set(tris.map((ti) => faceId[ti]));
      if (faces.size < 2) continue;
    }
    const [is, js] = k.split(":").map(Number);
    const a = verts[is];
    const b = verts[js];
    if (dist(a, b) < 0.05) continue;
    segmente.push({ i: segmente.length, ia: is, ib: js, a, b, kreis: null });
  }

  const flaechen: FlaecheInfo[] = gruppen.map((gruppe, id) => {
    let summe: V3 = [0, 0, 0];
    for (const ti of gruppe) {
      const [a, b, c] = dreiecke[ti];
      summe = add(summe, cross(sub(verts[b], verts[a]), sub(verts[c], verts[a])));
    }
    return { id, normal: norm(summe), stuetz: verts[dreiecke[gruppe[0]][0]], umriss: [], kreis: null };
  });

  const kreise: KreisInfo[] = [];
  for (const flaeche of flaechen) {
    const dazu = segmente.filter((s) => {
      const k = schluessel(s.ia, s.ib);
      return (kantenMap.get(k) ?? []).some((ti) => faceId[ti] === flaeche.id);
    });
    for (const loop of schleifen(dazu)) {
      const pts = punkteDerSchleife(loop);
      const kreis = kreisPassen(pts, flaeche.normal, flaeche.stuetz);
      if (!kreis) continue;
      const idx = kreise.length;
      kreise.push(kreis);
      flaeche.kreis = idx;
      flaeche.umriss = pts;
      for (const s of loop) s.kreis = idx;
    }
    if (!flaeche.umriss.length) {
      const loops = schleifen(dazu);
      const groesste = loops.sort((a, b) => b.length - a.length)[0];
      if (groesste) flaeche.umriss = punkteDerSchleife(groesste);
    }
  }

  const zylinder: ZylinderInfo[] = [];
  for (let i = 0; i < kreise.length; i++) {
    for (let j = i + 1; j < kreise.length; j++) {
      const a = kreise[i];
      const b = kreise[j];
      if (winkelGrad(a.achse, b.achse) > 2) continue;
      if (Math.abs(a.radius - b.radius) > Math.max(0.15, a.radius * 0.02)) continue;
      const achse = norm(a.achse);
      const delta = sub(b.mitte, a.mitte);
      const entlang = Math.abs(dot(delta, achse));
      const seitlich = len(sub(delta, mul(achse, dot(delta, achse))));
      if (seitlich > Math.max(0.25, a.radius * 0.02) || entlang < 0.2) continue;
      zylinder.push({
        achsePunkt: a.mitte,
        achse,
        radius: (a.radius + b.radius) / 2,
        von: Math.min(dot(a.mitte, achse), dot(b.mitte, achse)),
        bis: Math.max(dot(a.mitte, achse), dot(b.mitte, achse)),
      });
    }
  }

  let flaecheSumme = 0;
  for (const [a, b, c] of dreiecke) {
    flaecheSumme += len(cross(sub(verts[b], verts[a]), sub(verts[c], verts[a]))) * 0.5;
  }
  let kugel: KugelInfo | null = null;
  if (verts.length >= 40) {
    const m = durchschnitt(verts);
    const rs = verts.map((v) => dist(v, m)).sort((a, b) => a - b);
    const radius = rs[Math.floor(rs.length / 2)] ?? 0;
    const fehler = Math.max(...rs.map((r) => Math.abs(r - radius)));
    const soll = 4 * Math.PI * radius * radius;
    if (radius >= 0.4 && fehler <= Math.max(0.15, radius * 0.03) && flaecheSumme > soll * 0.8 && flaecheSumme < soll * 1.2) {
      kugel = { mitte: m, radius, fehler };
    }
  }

  const adj = new Map<number, V3[]>();
  for (const s of segmente) {
    const da = sub(s.b, s.a);
    const db = sub(s.a, s.b);
    adj.set(s.ia, [...(adj.get(s.ia) ?? []), da]);
    adj.set(s.ib, [...(adj.get(s.ib) ?? []), db]);
  }
  const ecken: V3[] = [];
  for (const [vi, dirs] of adj) {
    if (dirs.length === 0) continue;
    let glatt = false;
    for (let i = 0; i < dirs.length && !glatt; i++) {
      for (let j = i + 1; j < dirs.length; j++) {
        if (winkelGrad(dirs[i], dirs[j]) < 28) {
          glatt = true;
          break;
        }
      }
    }
    if (!glatt) ecken.push(verts[vi]);
  }

  const ergebnis: NetzAnalyse = { ecken, segmente, flaechen, kreise, zylinder, kugel };
  if (analyseCache.size > 12) analyseCache.clear();
  analyseCache.set(key, ergebnis);
  return ergebnis;
}

function abstandPunktStrecke(p: V3, a: V3, b: V3): { dist: number; fuss: V3 } {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  if (l2 < EPS) return { dist: dist(p, a), fuss: a };
  const t = clamp(dot(sub(p, a), ab) / l2, 0, 1);
  const fuss = add(a, mul(ab, t));
  return { dist: dist(p, fuss), fuss };
}

function volleGerade(start: RohSeg, segs: RohSeg[]): { a: V3; b: V3 } {
  const anVertex = new Map<number, RohSeg[]>();
  for (const s of segs) {
    if (s.kreis != null) continue;
    anVertex.set(s.ia, [...(anVertex.get(s.ia) ?? []), s]);
    anVertex.set(s.ib, [...(anVertex.get(s.ib) ?? []), s]);
  }
  const gesehen = new Set<number>([start.i]);
  let pa = start.a;
  let pb = start.b;
  const lauf = (startIdx: number, richtung: V3, setzen: (p: V3) => void) => {
    let cur = startIdx;
    let dir = richtung;
    for (let n = 0; n < segs.length; n++) {
      const kandidaten = (anVertex.get(cur) ?? []).filter((s) => !gesehen.has(s.i));
      if (kandidaten.length !== 1) break;
      const naechste = kandidaten[0];
      const vorwaerts = naechste.ia === cur;
      const np = vorwaerts ? naechste.b : naechste.a;
      const nd = sub(np, vorwaerts ? naechste.a : naechste.b);
      if (abweichung(dir, nd) > 12) break;
      gesehen.add(naechste.i);
      dir = nd;
      cur = vorwaerts ? naechste.ib : naechste.ia;
      setzen(np);
    }
  };
  lauf(start.ia, sub(start.a, start.b), (p) => { pa = p; });
  lauf(start.ib, sub(start.b, start.a), (p) => { pb = p; });
  return { a: pa, b: pb };
}

function leerHervor(): Hervorhebung {
  return { punkte: [], linien: [], flaechen: [], kreise: [] };
}

function flaecheMerkmal(f: FlaecheInfo, kreise: KreisInfo[], prefix: string, genau: Genau, versatzX: number): FlaecheMerkmal {
  const kreis = f.kreis != null ? kreise[f.kreis] : undefined;
  return {
    art: "flaeche",
    id: `${prefix}:f${f.id}`,
    form: "eben",
    stuetz: f.stuetz,
    normal: f.normal,
    genau: kreis ? "ungefaehr" : genau,
    radius: kreis?.radius,
    mitte: kreis?.mitte,
    achse: kreis?.achse,
    umriss: f.umriss,
    versatzX,
  };
}

function naechsteEbene(analyse: NetzAnalyse, punkt: V3, normal: V3): FlaecheInfo | null {
  const n = norm(normal);
  let beste: FlaecheInfo | null = null;
  let best = 0.6;
  for (const f of analyse.flaechen) {
    if (len(f.normal) < 0.5) continue;
    if (Math.abs(dot(f.normal, n)) < 0.82) continue;
    const d = Math.abs(dot(f.normal, sub(punkt, f.stuetz)));
    if (d <= best) {
      best = d;
      beste = f;
    }
  }
  return beste;
}

function netzAusDreieck(d: [V3, V3, V3]): NetzRoh {
  return { punkte: [...d[0], ...d[1], ...d[2]], dreiecke: [0, 1, 2] };
}

export function merkmalAusTreffer(eingabe: TrefferEingabe): MessPick {
  const versatzX = eingabe.versatzX ?? 0;
  const prefix = eingabe.teilSchluessel ?? "t";
  const quelle = eingabe.netz ?? (eingabe.dreieck ? netzAusDreieck(eingabe.dreieck) : null);
  const analyse = quelle ? analysiere(quelle) : null;
  let kontext = eingabe.kontext;
  if (!kontext && quelle) {
    const mass = abmessungenEntlang(punkteAusNetz(quelle), [[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
    kontext = { ausdehnung: [mass.breite, mass.tiefe, mass.hoehe], achsen: mass.achsen };
  }
  const diag = kontext?.ausdehnung ? Math.hypot(...kontext.ausdehnung) : 40;
  const tol = eingabe.toleranz ?? messToleranz(diag);
  const genau = eingabe.genau;
  const punkt = eingabe.punkt;

  const basisPick = (merkmal: Merkmal, hervorhebung: Hervorhebung): MessPick => ({
    id: naechsteId("p"),
    merkmal,
    hervorhebung,
    versatzX,
    kontext,
    vorlaeufigeIds: [],
  });

  if (!analyse) {
    return basisPick({ art: "punkt", p: punkt, genau, versatzX }, { ...leerHervor(), punkte: [punkt] });
  }

  if (eingabe.flaecheDirekt) {
    const eben = naechsteEbene(analyse, punkt, eingabe.normal);
    if (eben) {
      const flaeche = flaecheMerkmal(eben, analyse.kreise, prefix, genau, versatzX);
      return basisPick(flaeche, { ...leerHervor(), flaechen: flaeche.umriss ? [flaeche.umriss] : [] });
    }
  }
  let ecke: V3 | null = null;
  let dEcke = tol.punkt;
  for (const e of analyse.ecken) {
    const d = dist(e, punkt);
    if (d <= dEcke) {
      dEcke = d;
      ecke = e;
    }
  }
  let seg: RohSeg | null = null;
  let dSeg = tol.kante;
  for (const s of analyse.segmente) {
    const d = abstandPunktStrecke(punkt, s.a, s.b).dist;
    if (d <= dSeg) {
      dSeg = d;
      seg = s;
    }
  }
  if (ecke && (seg == null || dEcke <= dSeg)) {
    const f = naechsteEbene(analyse, ecke, eingabe.normal);
    const flaeche = f ? flaecheMerkmal(f, analyse.kreise, prefix, genau, versatzX) : undefined;
    return basisPick(
      { art: "punkt", p: ecke, genau: flaeche?.genau ?? genau, versatzX, flaeche },
      { punkte: [ecke], linien: [], flaechen: flaeche?.umriss && flaeche.umriss.length ? [flaeche.umriss] : [], kreise: [] },
    );
  }
  if (seg) {
    if (seg.kreis != null) {
      const kreis = analyse.kreise[seg.kreis];
      const g: Genau = "ungefaehr";
      return basisPick(
        { art: "kante", a: seg.a, b: seg.b, genau: g, versatzX, kreis: { mitte: kreis.mitte, radius: kreis.radius, achse: kreis.achse, geschlossen: true, umfang: kreis.umfang } },
        { punkte: [], linien: [], flaechen: [], kreise: [{ mitte: kreis.mitte, radius: kreis.radius, achse: kreis.achse }] },
      );
    }
    const voll = volleGerade(seg, analyse.segmente);
    const g: Genau = genau;
    return basisPick(
      { art: "kante", a: voll.a, b: voll.b, genau: g, versatzX },
      { punkte: [], linien: [[voll.a, voll.b]], flaechen: [], kreise: [] },
    );
  }

  if (analyse.kugel && Math.abs(dist(punkt, analyse.kugel.mitte) - analyse.kugel.radius) <= Math.max(tol.punkt, analyse.kugel.radius * 0.04)) {
    const g: Genau = "ungefaehr";
    const k = analyse.kugel;
    return basisPick(
      { art: "flaeche", id: `${prefix}:kugel`, form: "kugel", stuetz: punkt, normal: norm(sub(punkt, k.mitte)), mitte: k.mitte, radius: k.radius, genau: g, versatzX },
      { punkte: [], linien: [], flaechen: [], kreise: [{ mitte: k.mitte, radius: k.radius, achse: [0, 0, 1] }] },
    );
  }

  for (const z of analyse.zylinder) {
    const rel = sub(punkt, z.achsePunkt);
    const proj = dot(rel, z.achse);
    const radial = len(sub(rel, mul(z.achse, proj)));
    const anEnde = Math.min(Math.abs(proj - z.von), Math.abs(proj - z.bis));
    const aufDeckel = anEnde <= 0.25 && radial < z.radius - tol.kante;
    if (aufDeckel) continue;
    if (proj < z.von - tol.kante || proj > z.bis + tol.kante) continue;
    if (Math.abs(radial - z.radius) > Math.max(tol.kante, 0.45)) continue;
    const g: Genau = "ungefaehr";
    return basisPick(
      { art: "flaeche", id: `${prefix}:z${z.radius.toFixed(3)}`, form: "zylinder", stuetz: punkt, normal: norm(sub(rel, mul(z.achse, proj))), mitte: z.achsePunkt, achse: z.achse, radius: z.radius, genau: g, versatzX },
      { punkte: [], linien: [], flaechen: [], kreise: [{ mitte: add(z.achsePunkt, mul(z.achse, proj)), radius: z.radius, achse: z.achse }] },
    );
  }

  const f = naechsteEbene(analyse, punkt, eingabe.normal);
  const flaeche = f ? flaecheMerkmal(f, analyse.kreise, prefix, genau, versatzX) : undefined;
  return basisPick(
    { art: "punkt", p: punkt, genau: flaeche?.genau ?? genau, versatzX, flaeche },
    { punkte: [punkt], linien: [], flaechen: flaeche?.umriss && flaeche.umriss.length ? [flaeche.umriss] : [], kreise: flaeche?.radius && flaeche.mitte && flaeche.achse ? [{ mitte: flaeche.mitte, radius: flaeche.radius, achse: flaeche.achse }] : [] },
  );
}

export function koerperPick(netz: NetzRoh, achsen: [V3, V3, V3], genau: Genau, volumenHinweis?: number, versatzX = 0,
  optionen?: { bezug: "Welt" | "Lokal"; nativeBox?: number[]; volumenGenau: Genau }): MessPick {
  const box = optionen?.nativeBox;
  const mass = abmessungenEntlang(box?.length === 6
    ? [[box[0], box[1], box[2]], [box[3], box[4], box[5]]]
    : punkteAusNetz(netz), achsen);
  const volumen = volumenHinweis ?? netzVolumen(netz);
  const merkmal: KoerperMerkmal = { art: "koerper", genau, versatzX, ...mass, volumen,
    bezug: optionen?.bezug, volumenGenau: optionen?.volumenGenau };
  return { id: naechsteId("p"), merkmal, hervorhebung: leerHervor(), versatzX, vorlaeufigeIds: [], kontext: { ausdehnung: [mass.breite, mass.tiefe, mass.hoehe], achsen: mass.achsen } };
}

function seitlich(dir: V3, skala: number): V3 {
  const d = norm(dir);
  const hilf: V3 = Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const s = norm(cross(d, hilf));
  return mul(len(s) < 0.5 ? [0, 0, skala] : s, skala);
}

function ergebnis(teil: Omit<Messergebnis, "id" | "hilfe" | "bogen" | "linien"> & { hilfe?: [V3, V3][]; bogen?: V3[]; linien?: MessLinie[] }): Messergebnis {
  return { id: naechsteId("m"), hilfe: teil.hilfe ?? [], bogen: teil.bogen ?? [], linien: teil.linien ?? [], ...teil };
}

function abstandErgebnis(a: V3, b: V3, genau: Genau, versatzA = 0, versatzB = 0): Messergebnis {
  const m = messen(a, b);
  const zeichen = genau === "ungefaehr" ? `≈ ${fmt(m.abstand)}` : fmt(m.abstand);
  return ergebnis({
    art: "abstand",
    wert: m.abstand,
    einheit: "mm",
    genau,
    beschriftung: `Abstand ${zeichen} mm · Δx ${fmt(m.dx)} · Δy ${fmt(m.dy)} · Δz ${fmt(m.dz)} mm · Neigung ${fmt(m.steigung)}°`,
    kopiertext: `${zeichen} mm`,
    labelAn: mitte(a, b),
    versatzX: versatzA,
    linien: [{ von: a, bis: b, versatzVon: versatzA, versatzBis: versatzB }],
  });
}

function laengeErgebnis(k: KanteMerkmal): Messergebnis {
  const laenge = dist(k.a, k.b);
  const off = seitlich(sub(k.b, k.a), Math.max(1.5, laenge * 0.06));
  const von = add(k.a, off);
  const bis = add(k.b, off);
  const zeichen = zahlMitGenau(laenge, k.genau);
  return ergebnis({
    art: "kantenlaenge",
    wert: laenge,
    einheit: "mm",
    genau: k.genau,
    beschriftung: `Kantenlänge ${zeichen} mm`,
    kopiertext: `${zeichen} mm`,
    labelAn: mitte(von, bis),
    versatzX: k.versatzX ?? 0,
    linien: [{ von, bis, versatzVon: k.versatzX, versatzBis: k.versatzX }],
    hilfe: [[k.a, von], [k.b, bis]],
  });
}

function kreisErgebnisse(mitteP: V3, radius: number, achse: V3, genau: Genau, versatzX: number): Messergebnis[] {
  const n = norm(achse);
  const hilf: V3 = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const u = norm(cross(hilf, n));
  const von = add(mitteP, mul(u, -radius));
  const bis = add(mitteP, mul(u, radius));
  const dZ = zahlMitGenau(radius * 2, genau);
  const rZ = zahlMitGenau(radius, genau);
  return [
    ergebnis({
      art: "durchmesser",
      wert: radius * 2,
      einheit: "mm",
      genau,
      beschriftung: `Durchmesser ${dZ} mm`,
      kopiertext: `${dZ} mm`,
      labelAn: bis,
      versatzX,
      linien: [{ von, bis, versatzVon: versatzX, versatzBis: versatzX }],
    }),
    ergebnis({
      art: "radius",
      wert: radius,
      einheit: "mm",
      genau,
      beschriftung: `Radius ${rZ} mm`,
      kopiertext: `${rZ} mm`,
      labelAn: mitte(mitteP, bis),
      versatzX,
      linien: [{ von: mitteP, bis, versatzVon: versatzX, versatzBis: versatzX }],
    }),
  ];
}

function winkelErgebnis(grad: number, scheitel: V3, d1: V3, d2: V3, genau: Genau, versatzX: number, gerichtet = false): Messergebnis {
  const u = norm(d1);
  const ziel = !gerichtet && dot(u, d2) < 0 ? mul(d2, -1) : d2;
  let rest = sub(ziel, mul(u, dot(norm(ziel), u)));
  if (len(rest) < 1e-6 && grad > 179) rest = cross(u, Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
  const v = norm(rest);
  const bogen: V3[] = [];
  if (len(rest) > 1e-6) {
    const ang = grad * Math.PI / 180;
    const schritte = Math.max(4, Math.round(grad / 8));
    for (let i = 0; i <= schritte; i++) {
      const t = ang * (i / schritte);
      bogen.push(add(scheitel, add(mul(u, Math.cos(t) * 6), mul(v, Math.sin(t) * 6))));
    }
  }
  const zeichen = zahlMitGenau(grad, genau);
  return ergebnis({
    art: "winkel",
    wert: grad,
    einheit: "°",
    genau,
    beschriftung: `${gerichtet ? "Gerichteter Winkel" : "Winkel"} ${zeichen}°`,
    kopiertext: `${zeichen}°`,
    labelAn: bogen[Math.floor(bogen.length / 2)] ?? scheitel,
    versatzX,
    bogen,
  });
}

function abstandParallele(p1: V3, richtung: V3, p2: V3): { dist: number; a: V3; b: V3 } {
  const n = norm(richtung);
  const fuss = add(p1, mul(n, dot(sub(p2, p1), n)));
  return { dist: dist(p2, fuss), a: fuss, b: p2 };
}

function duennwand(abstand: number, normal: V3, ctx?: MessKontext): boolean {
  if (!(abstand > 0.15) || !ctx?.ausdehnung || !ctx.achsen) return false;
  const n = norm(normal);
  let achse = 0;
  let best = -1;
  for (let i = 0; i < 3; i++) {
    const d = Math.abs(dot(n, ctx.achsen[i]));
    if (d > best) {
      best = d;
      achse = i;
    }
  }
  if (best < 0.85) return false;
  const andere = [0, 1, 2].filter((i) => i !== achse).map((i) => ctx.ausdehnung?.[i] ?? 0);
  const quer = Math.min(...andere);
  return abstand < quer * 0.5 - 1e-6;
}

function ebenenPaar(f1: FlaecheMerkmal, f2: FlaecheMerkmal, anker: V3, ctx: MessKontext | undefined, genau: Genau): Messergebnis[] | Auswertung {
  const n1 = norm(f1.normal);
  const n2 = norm(f2.normal);
  if (len(n1) < 0.5 || len(n2) < 0.5) return { fertig: true, werte: [], ungueltig: "Die Fläche hat keine gültige Richtung." };
  const parallel = winkelGrad(n1, n2) < 0.8;
  if (!parallel) {
    const grad = winkelGrad(n1, n2);
    return [winkelErgebnis(grad, anker, n1, n2, genau, f1.versatzX ?? 0)];
  }
  const abstand = Math.abs(dot(n1, sub(f2.stuetz, f1.stuetz)));
  if (abstand < 0.05) return { fertig: true, werte: [], ungueltig: "Die Flächen liegen in derselben Ebene." };
  const signed = dot(n1, sub(f2.stuetz, anker));
  const bis = add(anker, mul(n1, signed));
  const zeichen = zahlMitGenau(abstand, genau);
  const linie: MessLinie = { von: anker, bis, versatzVon: f1.versatzX, versatzBis: f2.versatzX };
  const werte: Messergebnis[] = [];
  if (dot(n1, n2) < -0.85 && duennwand(abstand, n1, ctx)) {
    werte.push(ergebnis({
      art: "wandstaerke",
      wert: abstand,
      einheit: "mm",
      genau,
      beschriftung: `Wandstärke ${zeichen} mm`,
      kopiertext: `${zeichen} mm`,
      labelAn: mitte(anker, bis),
      versatzX: f1.versatzX ?? 0,
      linien: [linie],
    }));
  }
  werte.push(ergebnis({
    art: "flaechenabstand",
    wert: abstand,
    einheit: "mm",
    genau,
    beschriftung: `Flächenabstand ${zeichen} mm`,
    kopiertext: `${zeichen} mm`,
    labelAn: mitte(anker, bis),
    versatzX: f1.versatzX ?? 0,
    linien: werte.length ? [] : [linie],
  }));
  return werte;
}

function zylinderPaar(f1: FlaecheMerkmal, f2: FlaecheMerkmal, genau: Genau): Auswertung {
  const a1 = norm(f1.achse ?? f1.normal);
  const a2 = norm(f2.achse ?? f2.normal);
  if (len(a1) < 0.5 || len(a2) < 0.5 || f1.radius == null || f2.radius == null || !f1.mitte || !f2.mitte) {
    return { fertig: true, werte: [], ungueltig: "Diese Auswahl lässt sich nicht messen." };
  }
  const grad = winkelGrad(a1, a2);
  if (grad >= 0.8) return { fertig: true, werte: [winkelErgebnis(grad, f1.mitte, a1, a2, genau, f1.versatzX ?? 0)] };
  const delta = sub(f2.mitte, f1.mitte);
  const seitlich = len(sub(delta, mul(a1, dot(delta, a1))));
  if (seitlich > Math.max(0.6, Math.min(f1.radius, f2.radius) * 0.08)) {
    return { fertig: true, werte: [], ungueltig: "Diese Auswahl lässt sich nicht messen." };
  }
  const dr = Math.abs(f1.radius - f2.radius);
  if (dr > 0.15) {
    const zeichen = zahlMitGenau(dr, genau);
    return {
      fertig: true,
      werte: [ergebnis({
        art: "wandstaerke",
        wert: dr,
        einheit: "mm",
        genau,
        beschriftung: `Wandstärke ${zeichen} mm`,
        kopiertext: `${zeichen} mm`,
        labelAn: mitte(f1.stuetz, f2.stuetz),
        versatzX: f1.versatzX ?? 0,
        linien: [{ von: f1.stuetz, bis: f2.stuetz, versatzVon: f1.versatzX, versatzBis: f2.versatzX }],
      })],
    };
  }
  return { fertig: true, werte: kreisErgebnisse(f1.mitte, f1.radius, a1, genau, f1.versatzX ?? 0) };
}

function koerperErgebnisse(k: KoerperMerkmal): Messergebnis[] {
  const [ax, ay, az] = k.achsen;
  const b0 = k.ecke;
  const b1 = add(b0, mul(ax, k.breite));
  const t1 = add(b0, mul(ay, k.tiefe));
  const h1 = add(b0, mul(az, k.hoehe));
  const roh = `${fmt(k.breite)} × ${fmt(k.tiefe)} × ${fmt(k.hoehe)}`;
  const zeichen = k.genau === "ungefaehr" ? `≈ ${roh}` : roh;
  const volumenGenau = k.volumenGenau ?? k.genau;
  const volZeichen = zahlMitGenau(k.volumen, volumenGenau);
  const cm = k.volumen / 1000;
  const volumenText = cm >= 0.1 ? `Volumen ${volZeichen} mm³ (${zahlMitGenau(cm, volumenGenau)} cm³)` : `Volumen ${volZeichen} mm³`;
  return [
    ergebnis({
      art: "abmessung",
      wert: k.breite,
      einheit: "mm",
      genau: k.genau,
      beschriftung: `Abmessung${k.bezug ? ` (${k.bezug})` : ""} ${zeichen} mm`,
      kopiertext: `${zeichen} mm`,
      labelAn: k.mitte,
      versatzX: k.versatzX ?? 0,
      linien: [
        { von: b0, bis: b1, versatzVon: k.versatzX, versatzBis: k.versatzX },
        { von: b0, bis: t1, versatzVon: k.versatzX, versatzBis: k.versatzX },
        { von: b0, bis: h1, versatzVon: k.versatzX, versatzBis: k.versatzX },
      ],
    }),
    ergebnis({
      art: "volumen",
      wert: k.volumen,
      einheit: "mm³",
      genau: volumenGenau,
      beschriftung: volumenText,
      kopiertext: `${volZeichen} mm³`,
      labelAn: add(k.mitte, mul(az, k.hoehe * 0.18 + 2)),
      versatzX: k.versatzX ?? 0,
    }),
  ];
}

function ungueltig(text: string): Auswertung {
  return { fertig: true, werte: [], ungueltig: text };
}

function kreisVonKante(k: KanteMerkmal): { mitte: V3; radius: number; achse: V3 } | null {
  return k.kreis ? { mitte: k.kreis.mitte, radius: k.kreis.radius, achse: k.kreis.achse } : null;
}

function kreisVonFlaeche(f: FlaecheMerkmal): { mitte: V3; radius: number; achse: V3 } | null {
  if (f.radius == null || !f.mitte) return null;
  return { mitte: f.mitte, radius: f.radius, achse: f.achse ?? f.normal };
}

export function werteAus(merkmale: Merkmal[], kontext?: MessKontext): Auswertung {
  if (merkmale.length === 0) return { fertig: false, werte: [] };
  if (merkmale.some((m) => (m.art === "punkt" && m.p.some((v) => !Number.isFinite(v))) || (m.art === "kante" && (m.a.some((v) => !Number.isFinite(v)) || m.b.some((v) => !Number.isFinite(v)))))) {
    return ungueltig("Die Messung ist ungültig.");
  }
  if (merkmale.length === 1) {
    const m = merkmale[0];
    if (m.art === "koerper") return { fertig: true, werte: koerperErgebnisse(m) };
    if (m.art === "kante") {
      if (dist(m.a, m.b) < 1e-4 && !m.kreis) return ungueltig("Die Kante ist zu kurz zum Messen.");
      if (m.kreis) return { fertig: false, werte: kreisErgebnisse(m.kreis.mitte, m.kreis.radius, m.kreis.achse, m.genau, m.versatzX ?? 0) };
      return { fertig: false, werte: [laengeErgebnis(m)] };
    }
    if (m.art === "flaeche") {
      const kreis = kreisVonFlaeche(m);
      if (kreis && (m.form === "kugel" || m.form === "zylinder" || m.form === "eben")) {
        if (m.form === "eben" && m.radius == null) return { fertig: false, werte: [] };
        if (m.form === "eben") return { fertig: false, werte: kreisErgebnisse(kreis.mitte, kreis.radius, kreis.achse, m.genau, m.versatzX ?? 0) };
        return { fertig: false, werte: kreisErgebnisse(kreis.mitte, kreis.radius, kreis.achse, m.genau, m.versatzX ?? 0) };
      }
      return { fertig: false, werte: [] };
    }
    const extra = m.flaeche ? werteAus([m.flaeche], kontext).werte : [];
    return { fertig: false, werte: extra };
  }

  const [a, b] = merkmale;
  const genau = kombiniereGenau(a.genau, b.genau);
  if (a.art === "punkt" && b.art === "punkt") {
    const werte = [abstandErgebnis(a.p, b.p, genau, a.versatzX, b.versatzX)];
    if (a.flaeche && b.flaeche && a.flaeche.id !== b.flaeche.id) {
      const paar = ebenenPaar(a.flaeche, b.flaeche, a.p, kontext, genau);
      if (Array.isArray(paar)) werte.push(...paar);
    }
    const kreisA = a.flaeche ? kreisVonFlaeche(a.flaeche) : null;
    const kreisB = b.flaeche ? kreisVonFlaeche(b.flaeche) : null;
    const kreis = kreisA ?? kreisB;
    if (kreis) werte.push(...kreisErgebnisse(kreis.mitte, kreis.radius, kreis.achse, genau, a.versatzX ?? 0));
    return { fertig: true, werte };
  }
  if ((a.art === "punkt" && b.art === "kante") || (a.art === "kante" && b.art === "punkt")) {
    const p = a.art === "punkt" ? a : b;
    const k = a.art === "kante" ? a : b;
    if (p.art !== "punkt" || k.art !== "kante") return ungueltig("Diese Auswahl lässt sich nicht messen.");
    if (k.kreis) {
      const radial = Math.abs(dist(p.p, k.kreis.mitte) - k.kreis.radius);
      const zeichen = zahlMitGenau(radial, genau);
      return { fertig: true, werte: [ergebnis({ art: "abstand", wert: radial, einheit: "mm", genau, beschriftung: `Abstand ${zeichen} mm`, kopiertext: `${zeichen} mm`, labelAn: mitte(p.p, k.kreis.mitte), versatzX: p.versatzX ?? 0, linien: [{ von: p.p, bis: k.kreis.mitte }] })] };
    }
    const { dist: d, fuss } = abstandPunktStrecke(p.p, k.a, k.b);
    const zeichen = zahlMitGenau(d, genau);
    return { fertig: true, werte: [ergebnis({ art: "abstand", wert: d, einheit: "mm", genau, beschriftung: `Abstand ${zeichen} mm`, kopiertext: `${zeichen} mm`, labelAn: mitte(p.p, fuss), versatzX: p.versatzX ?? 0, linien: [{ von: p.p, bis: fuss, versatzVon: p.versatzX, versatzBis: k.versatzX }] })] };
  }
  if (a.art === "kante" && b.art === "kante") {
    if ((dist(a.a, a.b) < 1e-4 && !a.kreis) || (dist(b.a, b.b) < 1e-4 && !b.kreis)) return ungueltig("Die Kante ist zu kurz zum Messen.");
    if (a.kreis && b.kreis) {
      const grad = winkelGrad(a.kreis.achse, b.kreis.achse);
      if (grad < 0.8) {
        const d = abstandParallele(a.kreis.mitte, a.kreis.achse, b.kreis.mitte).dist;
        const zeichen = zahlMitGenau(d, genau);
        return { fertig: true, werte: [ergebnis({ art: "abstand", wert: d, einheit: "mm", genau, beschriftung: `Abstand ${zeichen} mm`, kopiertext: `${zeichen} mm`, labelAn: mitte(a.kreis.mitte, b.kreis.mitte), versatzX: a.versatzX ?? 0, linien: [{ von: a.kreis.mitte, bis: b.kreis.mitte }] }), ...kreisErgebnisse(a.kreis.mitte, a.kreis.radius, a.kreis.achse, a.genau, a.versatzX ?? 0)] };
      }
      return { fertig: true, werte: [winkelErgebnis(grad, a.kreis.mitte, a.kreis.achse, b.kreis.achse, genau, a.versatzX ?? 0)] };
    }
    const r1 = sub(a.b, a.a);
    const r2 = sub(b.b, b.a);
    if (len(r1) < 1e-4 || len(r2) < 1e-4) return ungueltig("Die Kante ist zu kurz zum Messen.");
    const paare: [V3, V3][] = [[a.a, b.a], [a.a, b.b], [a.b, b.a], [a.b, b.b]];
    const ecke = paare.find(([p, q]) => dist(p, q) < 1e-3);
    if (ecke) {
      const s = mitte(...ecke);
      const d1 = dist(s, a.a) < dist(s, a.b) ? r1 : mul(r1, -1);
      const d2 = dist(s, b.a) < dist(s, b.b) ? r2 : mul(r2, -1);
      const grad = Math.acos(clamp(dot(norm(d1), norm(d2)), -1, 1)) * 180 / Math.PI;
      return { fertig: true, werte: [winkelErgebnis(grad, s, d1, d2, genau, a.versatzX ?? 0, true), laengeErgebnis(a), laengeErgebnis(b)] };
    }
    const grad = winkelGrad(r1, r2);
    if (grad < 0.8) {
      const ab = abstandParallele(mitte(a.a, a.b), r1, mitte(b.a, b.b));
      const zeichen = zahlMitGenau(ab.dist, genau);
      return { fertig: true, werte: [ergebnis({ art: "abstand", wert: ab.dist, einheit: "mm", genau, beschriftung: `Abstand ${zeichen} mm`, kopiertext: `${zeichen} mm`, labelAn: mitte(ab.a, ab.b), versatzX: a.versatzX ?? 0, linien: [{ von: ab.a, bis: ab.b, versatzVon: a.versatzX, versatzBis: b.versatzX }] }), laengeErgebnis(a), laengeErgebnis(b)] };
    }
    const s = mitte(mitte(a.a, a.b), mitte(b.a, b.b));
    return { fertig: true, werte: [winkelErgebnis(grad, s, r1, r2, genau, a.versatzX ?? 0), laengeErgebnis(a), laengeErgebnis(b)] };

  }
  if ((a.art === "punkt" && b.art === "flaeche") || (a.art === "flaeche" && b.art === "punkt")) {
    const p = a.art === "punkt" ? a : b;
    const f = a.art === "flaeche" ? a : b;
    if (p.art !== "punkt" || f.art !== "flaeche") return ungueltig("Diese Auswahl lässt sich nicht messen.");
    if (f.form === "eben") {
      const n = norm(f.normal);
      const signed = dot(n, sub(p.p, f.stuetz));
      const d = Math.abs(signed);
      const fuss = sub(p.p, mul(n, signed));
      const zeichen = zahlMitGenau(d, genau);
      return { fertig: true, werte: [ergebnis({ art: "abstand", wert: d, einheit: "mm", genau, beschriftung: `Abstand ${zeichen} mm`, kopiertext: `${zeichen} mm`, labelAn: mitte(p.p, fuss), versatzX: p.versatzX ?? 0, linien: [{ von: p.p, bis: fuss }] })] };
    }
    return ungueltig("Diese Auswahl lässt sich nicht messen.");
  }
  if ((a.art === "kante" && b.art === "flaeche") || (a.art === "flaeche" && b.art === "kante")) {
    const k = a.art === "kante" ? a : b;
    const f = a.art === "flaeche" ? a : b;
    if (k.art !== "kante" || f.art !== "flaeche" || f.form !== "eben") return ungueltig("Diese Auswahl lässt sich nicht messen.");
    const r = k.kreis ? k.kreis.achse : sub(k.b, k.a);
    const gradLinie = winkelGrad(r, f.normal);
    const zurEbene = 90 - gradLinie;
    if (zurEbene < 0.8) {
      const n = norm(f.normal);
      const d = Math.abs(dot(n, sub(mitte(k.a, k.b), f.stuetz)));
      const zeichen = zahlMitGenau(d, genau);
      return { fertig: true, werte: [ergebnis({ art: "abstand", wert: d, einheit: "mm", genau, beschriftung: `Abstand ${zeichen} mm`, kopiertext: `${zeichen} mm`, labelAn: mitte(k.a, k.b), versatzX: k.versatzX ?? 0, linien: [{ von: mitte(k.a, k.b), bis: sub(mitte(k.a, k.b), mul(n, dot(n, sub(mitte(k.a, k.b), f.stuetz)))) }] })] };
    }
    return { fertig: true, werte: [winkelErgebnis(zurEbene, mitte(k.a, k.b), r, cross(f.normal, cross(r, f.normal)), genau, k.versatzX ?? 0)] };
  }
  if (a.art === "flaeche" && b.art === "flaeche") {
    if (a.form === "eben" && b.form === "eben") {
      const paar = ebenenPaar(a, b, a.stuetz, kontext, genau);
      if (Array.isArray(paar)) return { fertig: true, werte: paar };
      return paar;
    }
    if (a.form === "zylinder" && b.form === "zylinder") return zylinderPaar(a, b, genau);
    if (a.form === "kugel" && b.form === "kugel" && a.mitte && b.mitte && a.radius != null && b.radius != null) {
      if (dist(a.mitte, b.mitte) < 0.3) return { fertig: true, werte: kreisErgebnisse(a.mitte, a.radius, a.achse ?? a.normal, genau, a.versatzX ?? 0) };
      const luecke = dist(a.mitte, b.mitte) - a.radius - b.radius;
      if (luecke < -0.05) return ungueltig("Die Körper schneiden sich.");
      const wert = Math.max(0, luecke);
      const zeichen = zahlMitGenau(wert, genau);
      return { fertig: true, werte: [ergebnis({ art: "abstand", wert, einheit: "mm", genau, beschriftung: `Abstand ${zeichen} mm`, kopiertext: `${zeichen} mm`, labelAn: mitte(a.mitte, b.mitte), versatzX: a.versatzX ?? 0, linien: [{ von: a.mitte, bis: b.mitte }] })] };
    }
    return ungueltig("Diese Auswahl lässt sich nicht messen.");
  }
  return ungueltig("Diese Auswahl lässt sich nicht messen.");
}

export function zustandAnfang(): MessZustand {
  return { aktiv: false, picks: [], ergebnisse: [], ungueltig: null };
}

export function modusUmschalten(z: MessZustand): MessZustand {
  if (z.aktiv) return modusBeenden(z);
  return { aktiv: true, picks: [], ergebnisse: [], ungueltig: null };
}

export function modusBeenden(z: MessZustand): MessZustand {
  return { aktiv: false, picks: [], ergebnisse: [], ungueltig: null };
}

export function messungLoeschen(z: MessZustand): MessZustand {
  return { ...z, picks: [], ergebnisse: [], ungueltig: null };
}

export function neueMessung(z: MessZustand): MessZustand {
  return { ...z, picks: [], ungueltig: null };
}

export function ergebnisEntfernen(z: MessZustand, id: string): MessZustand {
  return {
    ...z,
    ergebnisse: z.ergebnisse.filter((e) => e.id !== id),
    picks: z.picks.map((p) => ({ ...p, vorlaeufigeIds: p.vorlaeufigeIds.filter((x) => x !== id) })),
  };
}

/** Netz in der Form, wie die Vorschau es liefert (nur die für die Signatur nötigen Felder). */
export interface SignaturNetz {
  teil?: string;
  name?: string;
  punkte: ArrayLike<number>;
  dreiecke: ArrayLike<number>;
  volumen_mm3?: number;
  bbox_mm?: ArrayLike<number>;
}

/**
 * Kennzeichnet die Geometrie einer Netzliste. Trifft nach einer Neuberechnung dieselbe Geometrie ein
 * (gleiche Netze, gleiche Punkte), bleiben Messungen erhalten; nur eine echte Änderung setzt sie zurück.
 * Der Anzeigename gehört nicht dazu: Umbenennen ändert keine Geometrie, Messungen hängen an der Teil-ID.
 */
export function netzSignatur(netze: readonly SignaturNetz[]): string {
  return netze
    .map((n) => {
      let summe = 0;
      for (let i = 0; i < n.punkte.length; i++) summe += n.punkte[i] * ((i % 7) + 1);
      let tri = 0;
      for (let i = 0; i < n.dreiecke.length; i++) tri += n.dreiecke[i] * ((i % 5) + 1);
      const bbox = n.bbox_mm ? Array.from(n.bbox_mm).map((w) => w.toFixed(6)).join(",") : "";
      return [n.teil ?? "", n.punkte.length, n.dreiecke.length, summe.toFixed(6), tri, (n.volumen_mm3 ?? 0).toFixed(6), bbox].join("|");
    })
    .join(";");
}

export function messungZuruecksetzen(z: MessZustand): MessZustand {
  if (z.picks.length === 0 && z.ergebnisse.length === 0 && !z.ungueltig) return z;
  return { ...z, picks: [], ergebnisse: [], ungueltig: null };
}

export function merkmalWaehlen(z: MessZustand, pick: MessPick): MessZustand {
  if (!z.aktiv) return z;
  if (z.ungueltig) return merkmalWaehlen({ ...z, ungueltig: null, picks: [] }, pick);
  if (pick.merkmal.art === "koerper") {
    const aus = werteAus([pick.merkmal], pick.kontext);
    return { ...z, picks: [], ungueltig: null, ergebnisse: [...z.ergebnisse, ...aus.werte] };
  }
  if (z.picks.length === 0) {
    const aus = werteAus([pick.merkmal], pick.kontext);
    if (aus.ungueltig) return { ...z, picks: [], ungueltig: aus.ungueltig };
    return { ...z, picks: [{ ...pick, vorlaeufigeIds: aus.werte.map((w) => w.id) }], ergebnisse: [...z.ergebnisse, ...aus.werte], ungueltig: null };
  }
  const first = z.picks[0];
  const aus = werteAus([first.merkmal, pick.merkmal], first.kontext ?? pick.kontext);
  if (aus.ungueltig) return { ...z, picks: [], ungueltig: aus.ungueltig };
  const ohne = z.ergebnisse.filter((e) => !first.vorlaeufigeIds.includes(e.id));
  return { ...z, picks: [], ungueltig: null, ergebnisse: [...ohne, ...aus.werte] };
}

export function statusText(z: MessZustand): string {
  if (!z.aktiv) return "";
  if (z.ungueltig) return z.ungueltig;
  const offen = z.picks[0];
  if (offen?.merkmal.art === "punkt") {
    const p = offen.merkmal.p;
    const extra = offen.vorlaeufigeIds
      .map((id) => z.ergebnisse.find((e) => e.id === id)?.beschriftung)
      .filter((t): t is string => Boolean(t));
    const basis = `Punkt 1: x ${fmt(p[0])}, y ${fmt(p[1])}, z ${fmt(p[2])} mm. Zweiten Punkt anklicken.`;
    return extra.length ? `${basis} ${extra.join(" · ")}` : basis;
  }
  if (offen) {
    const extra = offen.vorlaeufigeIds
      .map((id) => z.ergebnisse.find((e) => e.id === id)?.beschriftung)
      .filter((t): t is string => Boolean(t));
    if (extra.length) return `${extra.join(" · ")}. Weitere Auswahl oder Neu.`;
  }
  if (z.ergebnisse.length === 0) return "Zwei Punkte am Modell anklicken. Fertig oder Escape beendet.";
  return z.ergebnisse.map((e) => e.beschriftung).join(" · ");
}
