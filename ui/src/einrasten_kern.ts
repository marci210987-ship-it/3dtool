/**
 * Intelligentes Einrasten in Weltkoordinaten (Z nach oben).
 * Reine Rechnung: kein React, kein Three.js, keine Änderung an Bauteilen.
 *
 * Baut auf `berechneSnap3D` auf (Kante/Mitte/Raster achsenparallel, inklusive Hysterese).
 * Ergänzt Ecken, Kanten, Kantenmitten, Flächenmitten, Körpermitten und parallele Flächen,
 * auch wenn die Fläche nicht auf einer Weltachse liegt. Gedrehte Quader liefern ihre
 * echten Flächen; importierte Netze liefern die Hülle plus Netzpunkte.
 *
 * Anbindung an die 3D-Ansicht (bewusst nicht in diesem Zweig geändert, parallel zur
 * Drehung und zum Messwerkzeug):
 * In `ansicht3d.tsx` beim Ziehen `berechneSnap3D(...)` durch `einrastenTeile(teile,
 * zielIds, [rohDx, rohDy, rohDz], { fangAn, toleranzMm, raster }, zustand)` ersetzen.
 * `dx/dy/dz` bleiben die Verschiebung. `achsen` hat die bisherige Form für die
 * bestehenden Hilfslinien. `aktiv` und `vorschlaege` sind die Punkte und Kanten,
 * die zusätzlich markiert werden sollen. `naechster` wird beim nächsten Ereignis
 * als `zustand` zurückgegeben. `vorschauBox` ist die Zielbox vor dem Loslassen.
 * Mehrfachauswahl schnappt mit der gemeinsamen Hülle, nicht mit jeder Innenkante.
 */

import { berechneSnap3D, type Achse3D, type AktiverSnap3D, type Box3D } from "./snap3d";
import {
  aussenBox,
  bereinigen,
  formHoehen,
  type Eigenteil,
  type Form,
  teilWeltBox,
} from "./zeichnen";

export type V3 = [number, number, number];
export type Genau = "exakt" | "ungefaehr";
export type MerkmalArt = "ecke" | "kante" | "kantenmitte" | "flaechenmitte" | "koerpermitte" | "flaeche" | "raster";

export interface EckeMerkmal { art: "ecke"; p: V3 }
export interface KanteMerkmal { art: "kante"; a: V3; b: V3 }
export interface KantenmitteMerkmal { art: "kantenmitte"; p: V3; richtung: V3 }
export interface FlaechenmitteMerkmal { art: "flaechenmitte"; p: V3; normal: V3 }
export interface KoerpermitteMerkmal { art: "koerpermitte"; p: V3 }
export interface FlaecheMerkmal { art: "flaeche"; stuetz: V3; normal: V3; mitte: V3 }
export interface RasterMerkmal { art: "raster"; p: V3 }

export type SnapMerkmal =
  | EckeMerkmal
  | KanteMerkmal
  | KantenmitteMerkmal
  | FlaechenmitteMerkmal
  | KoerpermitteMerkmal
  | FlaecheMerkmal
  | RasterMerkmal;

export interface SnapKoerper {
  id?: string;
  name?: string;
  box: Box3D;
  genau: Genau;
  merkmale: SnapMerkmal[];
}

export interface FangZustand {
  /** Schlüssel des zuletzt gehaltenen Merkmals. */
  gehalten?: string;
  /** Zuletzt gehaltene Achsenwerte, weitergegeben an `berechneSnap3D`. */
  achsen?: Partial<Record<Achse3D, number>>;
}

export interface EinrastOptionen {
  fangAn: boolean;
  toleranzMm: number;
  raster: number;
  /** Reichweite einer gehaltenen Linie als Vielfaches der Toleranz. Standard 1,35. */
  hysterese?: number;
}

export interface FangMarkierung {
  art: MerkmalArt;
  schluessel: string;
  p: V3;
  linie?: [V3, V3];
  normal?: V3;
  label: string;
  quelleName?: string;
  quelleId?: string;
}

export type EinrastGrund = "aus" | "kein-ziel" | "mehrdeutig" | "merkmal" | "achsen" | "raster";

export interface EinrastErgebnis {
  dx: number;
  dy: number;
  dz: number;
  vorschauBox: Box3D | null;
  aktiv: FangMarkierung[];
  vorschlaege: FangMarkierung[];
  achsen: AktiverSnap3D[];
  gehalten?: string;
  naechster: FangZustand;
  grund: EinrastGrund;
  /** Ziele, deren Hülle nah genug für eine Prüfung war. */
  betrachtet: number;
}

export const MERKMAL_NAME: Record<MerkmalArt, string> = {
  ecke: "Ecke",
  kante: "Kante",
  kantenmitte: "Kantenmitte",
  flaechenmitte: "Flächenmitte",
  koerpermitte: "Körpermitte",
  flaeche: "Fläche",
  raster: "Raster",
};

const EPS = 1e-9;
const PARALLEL = 0.985;
const ACHSENPARALLEL = 0.999;
const HYST_STANDARD = 1.35;
const HYST_BONUS = 0.35;
const MEHRDEUTIG = 0.05;
const MAX_PUNKTE = 300;
const MAX_DREIECKE = 4000;
const RANG: Record<MerkmalArt, number> = {
  flaeche: 0,
  kante: 0.12,
  kantenmitte: 0.16,
  ecke: 0.22,
  flaechenmitte: 0.28,
  koerpermitte: 0.34,
  raster: 0.5,
};

interface Kandidat {
  dx: number;
  dy: number;
  dz: number;
  dist: number;
  score: number;
  schluessel: string;
  art: MerkmalArt;
  p: V3;
  linie?: [V3, V3];
  normal?: V3;
  label: string;
  quelleName?: string;
  quelleId?: string;
}

function sub(a: V3, b: V3): V3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function add(a: V3, b: V3): V3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function scale(a: V3, f: number): V3 {
  return [a[0] * f, a[1] * f, a[2] * f];
}

function dot(a: V3, b: V3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function kreuz(a: V3, b: V3): V3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function laenge(a: V3): number {
  return Math.hypot(a[0], a[1], a[2]);
}

function norm(a: V3): V3 | null {
  const l = laenge(a);
  if (l < 1e-12) return null;
  return scale(a, 1 / l);
}

function mittel(punkte: V3[]): V3 {
  const s = punkte.reduce<V3>((a, p) => add(a, p), [0, 0, 0]);
  return scale(s, 1 / punkte.length);
}

function v3(x: number, y: number, z: number): V3 {
  return [bereinigen(x), bereinigen(y), bereinigen(z)];
}

function endlich(p: V3): boolean {
  return Number.isFinite(p[0]) && Number.isFinite(p[1]) && Number.isFinite(p[2]);
}

export function boxNormal(box: Box3D): Box3D | null {
  if (!box || box.length !== 6 || !box.every(Number.isFinite)) return null;
  const r = [...box] as Box3D;
  for (let i = 0; i < 3; i++) {
    if (r[i] > r[i + 3]) {
      const t = r[i];
      r[i] = r[i + 3];
      r[i + 3] = t;
    }
  }
  return r;
}

export function verschiebeBox(box: Box3D, d: V3): Box3D {
  return [
    bereinigen(box[0] + d[0]), bereinigen(box[1] + d[1]), bereinigen(box[2] + d[2]),
    bereinigen(box[3] + d[0]), bereinigen(box[4] + d[1]), bereinigen(box[5] + d[2]),
  ];
}

/** Größter Achsabstand zweier Hüllen. 0, wenn sie sich überlappen oder berühren. */
export function boxLuecke(a: Box3D, b: Box3D): number {
  let l = 0;
  for (let i = 0; i < 3; i++) {
    const gap = Math.max(a[i] - b[i + 3], b[i] - a[i + 3]);
    if (gap > l) l = gap;
  }
  return l;
}

function achsenparallel(n: V3): boolean {
  return Math.max(Math.abs(n[0]), Math.abs(n[1]), Math.abs(n[2])) >= ACHSENPARALLEL;
}

function schluessel(art: string, quelle: string, index: number): string {
  return `${art}:${quelle}:${index}`;
}

function eckenAusBox(box: Box3D): V3[] {
  const [x0, y0, z0, x1, y1, z1] = box;
  return [
    [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0],
    [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1],
  ];
}

const KANTEN_IDX: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 0],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

const FLAECHEN_IDX: Array<[number, number, number, number]> = [
  [0, 1, 2, 3],
  [4, 5, 6, 7],
  [0, 1, 5, 4],
  [3, 2, 6, 7],
  [0, 3, 7, 4],
  [1, 2, 6, 5],
];

function merkmaleAusEcken(ecken: V3[], optionen?: { ecken?: boolean; kanten?: boolean }): SnapMerkmal[] {
  if (ecken.length !== 8 || ecken.some((p) => !endlich(p))) return [];
  const mitEcken = optionen?.ecken !== false;
  const mitKanten = optionen?.kanten !== false;
  const mitte = mittel(ecken);
  const aus: SnapMerkmal[] = [];
  if (mitEcken) {
    for (const p of ecken) aus.push({ art: "ecke", p: v3(p[0], p[1], p[2]) });
  }
  if (mitKanten) {
    for (const [i, j] of KANTEN_IDX) {
      const a = ecken[i];
      const b = ecken[j];
      const r = norm(sub(b, a));
      if (!r) continue;
      const m = mittel([a, b]);
      aus.push({ art: "kante", a: v3(a[0], a[1], a[2]), b: v3(b[0], b[1], b[2]) });
      aus.push({ art: "kantenmitte", p: v3(m[0], m[1], m[2]), richtung: r });
    }
  }
  for (const idx of FLAECHEN_IDX) {
    const p = idx.map((i) => ecken[i]);
    let n = norm(kreuz(sub(p[1], p[0]), sub(p[2], p[0])));
    if (!n) continue;
    const fm = mittel(p);
    if (dot(n, sub(fm, mitte)) < 0) n = scale(n, -1);
    aus.push({ art: "flaeche", stuetz: v3(fm[0], fm[1], fm[2]), normal: n, mitte: v3(fm[0], fm[1], fm[2]) });
    aus.push({ art: "flaechenmitte", p: v3(fm[0], fm[1], fm[2]), normal: n });
  }
  aus.push({ art: "koerpermitte", p: v3(mitte[0], mitte[1], mitte[2]) });
  return aus;
}

/** Ecken, Kanten, Kantenmitten, Flächen, Flächenmitten und Körpermitte einer achsenparallelen Hülle. */
export function merkmaleAusBox(box: Box3D, optionen?: { ecken?: boolean; kanten?: boolean }): SnapMerkmal[] {
  const normal = boxNormal(box);
  if (!normal) return [];
  return merkmaleAusEcken(eckenAusBox(normal), optionen);
}

function richtungSchraeg(richtung: V3): boolean {
  const n = norm(richtung);
  return n !== null && !achsenparallel(n);
}

/** Echte Flächen oder Kanten, die nicht auf einer Weltachse liegen. Deren Hülle wäre ein falsches Ziel. */
function hatSchraegesMerkmal(merkmale: SnapMerkmal[]): boolean {
  return merkmale.some((m) => {
    if ((m.art === "flaeche" || m.art === "flaechenmitte") && laenge(m.normal) > 1e-8) return !achsenparallel(m.normal);
    if (m.art === "kante") return richtungSchraeg(sub(m.b, m.a));
    if (m.art === "kantenmitte") return richtungSchraeg(m.richtung);
    return false;
  });
}

function punktHinzu(liste: V3[], p: V3, gesehen: Set<string>) {
  if (!endlich(p)) return;
  const q = v3(p[0], p[1], p[2]);
  const k = `${q[0]},${q[1]},${q[2]}`;
  if (gesehen.has(k) || liste.length >= MAX_PUNKTE) return;
  gesehen.add(k);
  liste.push(q);
}

function netzPunkteLokal(teil: Eigenteil): V3[] | null {
  const mesh = teil.mesh_stl;
  if (!mesh?.stl_b64) return null;
  try {
    const bytes = Uint8Array.from(atob(mesh.stl_b64), (zeichen) => zeichen.charCodeAt(0));
    if (bytes.length < 84) return null;
    const daten = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const anzahl = daten.getUint32(80, true);
    if (!anzahl || bytes.length < 84 + anzahl * 50) return null;
    const [sx, sy, sz] = mesh.skala ?? [1, 1, 1];
    const roh: V3[] = [];
    const gesehen = new Set<string>();
    const bis = Math.min(anzahl, MAX_DREIECKE);
    for (let i = 0; i < bis; i++) {
      const start = 84 + i * 50 + 12;
      for (let ecke = 0; ecke < 3; ecke++) {
        const o = start + ecke * 12;
        punktHinzu(roh, [daten.getFloat32(o, true) * sx, daten.getFloat32(o + 4, true) * sy, daten.getFloat32(o + 8, true) * sz], gesehen);
      }
    }
    return roh;
  } catch {
    return null;
  }
}

function dreheZ(x: number, y: number, cx: number, cy: number, grad: number): [number, number] {
  if (Math.abs(grad) < 1e-9) return [x, y];
  const w = (grad * Math.PI) / 180;
  const dx = x - cx;
  const dy = y - cy;
  const c = Math.cos(w);
  const s = Math.sin(w);
  return [cx + dx * c - dy * s, cy + dx * s + dy * c];
}

function istQuaderEcken(punkte: V3[], box: Box3D): boolean {
  if (punkte.length !== 8) return false;
  const xs = [box[0], box[3]];
  const ys = [box[1], box[4]];
  const zs = [box[2], box[5]];
  const nah = (a: number, b: number) => Math.abs(a - b) <= 0.05;
  return punkte.every((p) => xs.some((x) => nah(p[0], x)) && ys.some((y) => nah(p[1], y)) && zs.some((z) => nah(p[2], z)));
}

/** Körperbeschreibung eines Bauteils. STL-Netze bleiben eine Näherung, außer das Netz ist selbst ein Quader. */
export function koerperAusTeil(teil: Eigenteil): SnapKoerper | null {
  const box = teilWeltBox(teil);
  if (!box) return null;
  if (teil.mesh_stl) {
    const lokal = netzPunkteLokal(teil);
    const mb = teil.mesh_stl.bbox_mm;
    const [sx, sy] = teil.mesh_stl.skala ?? [1, 1, 1];
    const cx = ((mb[0] + mb[3]) / 2) * sx;
    const cy = ((mb[1] + mb[4]) / 2) * sy;
    const grad = teil.drehung ?? 0;
    const gx = teil.x_mm ?? 0;
    const gy = teil.y_mm ?? 0;
    const gz = teil.z_mm ?? 0;
    const welt = (lokal ?? []).map((p) => {
      const [x, y] = dreheZ(p[0], p[1], cx, cy, grad);
      return v3(x + gx, y + gy, p[2] + gz);
    });
    if (welt.length && istQuaderEcken(welt, box)) {
      return { id: teil.id, name: teil.name, box, genau: "exakt", merkmale: merkmaleAusBox(box) };
    }
    const merkmale = [
      ...merkmaleAusBox(box, { ecken: false, kanten: false }),
      ...welt.map((p): EckeMerkmal => ({ art: "ecke", p })),
    ];
    return { id: teil.id, name: teil.name, box, genau: "ungefaehr", merkmale };
  }

  const ab = aussenBox(teil);
  const cx = ab ? (ab[0] + ab[2]) / 2 : 0;
  const cy = ab ? (ab[1] + ab[3]) / 2 : 0;
  const grad = teil.drehung ?? 0;
  const gx = teil.x_mm ?? 0;
  const gy = teil.y_mm ?? 0;
  const gz = teil.z_mm ?? 0;
  const nachWelt = (x: number, y: number, z: number): V3 => {
    const [rx, ry] = dreheZ(x, y, cx, cy, grad);
    return [rx + gx, ry + gy, z + gz];
  };

  const merkmale: SnapMerkmal[] = [];
  let ungefaehr = false;
  const material = teil.formen.filter((f) => !f.loch && f.sichtbar !== false);
  for (const form of material) {
    const gebaut = merkmaleAusForm(form, teil.hoehe_mm, nachWelt);
    if (!gebaut) {
      ungefaehr = true;
      continue;
    }
    if (gebaut.ungefaehr) ungefaehr = true;
    merkmale.push(...gebaut.merkmale);
  }
  if (!merkmale.length) {
    return { id: teil.id, name: teil.name, box, genau: "ungefaehr", merkmale: merkmaleAusBox(box, { ecken: false, kanten: false }) };
  }
  return { id: teil.id, name: teil.name, box, genau: ungefaehr ? "ungefaehr" : "exakt", merkmale };
}

function merkmaleAusForm(
  form: Form,
  teilHoehe: number,
  nachWelt: (x: number, y: number, z: number) => V3,
): { merkmale: SnapMerkmal[]; ungefaehr: boolean } | null {
  const { z, h } = formHoehen(form, teilHoehe);
  if (!(h > EPS)) return null;
  if (form.typ === "rechteck") {
    if ((form.radius ?? 0) > EPS || (form.keil_mm ?? 0) !== 0) return null;
    const w = ((form.winkel ?? 0) * Math.PI) / 180;
    const c = Math.cos(w);
    const s = Math.sin(w);
    const mx = form.x + form.b / 2;
    const my = form.y + form.t / 2;
    const boden: V3[] = [];
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const ox = sx * form.b / 2;
      const oy = sy * form.t / 2;
      const p = nachWelt(mx + ox * c - oy * s, my + ox * s + oy * c, z);
      boden.push(v3(p[0], p[1], p[2]));
    }
    // Die Höhe liegt auf Z und bleibt bei einer Drehung um Z unverändert.
    const oben = boden.map((p) => v3(p[0], p[1], p[2] + h));
    return { merkmale: merkmaleAusEcken([...boden, ...oben]), ungefaehr: false };
  }
  if (form.typ === "kreis" || form.typ === "kugel") {
    const r = form.r;
    const boden = nachWelt(form.x, form.y, z);
    const z0 = boden[2];
    const z1 = form.typ === "kugel" ? boden[2] + 2 * r : boden[2] + h;
    const kreisBox: Box3D = [boden[0] - r, boden[1] - r, z0, boden[0] + r, boden[1] + r, z1];
    return { merkmale: merkmaleAusBox(kreisBox, { ecken: false, kanten: false }), ungefaehr: false };
  }
  if (form.typ === "polygon" && form.punkte.length >= 3) {
    if ((form.radius ?? 0) > EPS) return null;
    const boden = form.punkte.map(([x, y]) => nachWelt(x, y, z));
    const oben = boden.map((p) => v3(p[0], p[1], p[2] + h));
    const aus: SnapMerkmal[] = [];
    for (const p of [...boden, ...oben]) aus.push({ art: "ecke", p: v3(p[0], p[1], p[2]) });
    const schwer = mittel(boden);
    for (let i = 0; i < boden.length; i++) {
      const a = boden[i];
      const b = boden[(i + 1) % boden.length];
      const ao = oben[i];
      const bo = oben[(i + 1) % oben.length];
      const richtung = norm(sub(b, a));
      if (richtung) {
        const m = mittel([a, b]);
        aus.push({ art: "kante", a: v3(a[0], a[1], a[2]), b: v3(b[0], b[1], b[2]) });
        aus.push({ art: "kantenmitte", p: v3(m[0], m[1], m[2]), richtung });
      }
      let n = norm(kreuz(sub(b, a), sub(ao, a)));
      if (!n) continue;
      const fm = mittel([a, b, bo, ao]);
      if (dot(n, sub(fm, schwer)) < 0) n = scale(n, -1);
      aus.push({ art: "flaeche", stuetz: v3(fm[0], fm[1], fm[2]), normal: n, mitte: v3(fm[0], fm[1], fm[2]) });
      aus.push({ art: "flaechenmitte", p: v3(fm[0], fm[1], fm[2]), normal: n });
    }
    const bodenMitte = mittel(boden);
    const obenMitte = v3(bodenMitte[0], bodenMitte[1], bodenMitte[2] + h);
    aus.push({ art: "flaeche", stuetz: v3(bodenMitte[0], bodenMitte[1], bodenMitte[2]), normal: [0, 0, -1], mitte: v3(bodenMitte[0], bodenMitte[1], bodenMitte[2]) });
    aus.push({ art: "flaeche", stuetz: obenMitte, normal: [0, 0, 1], mitte: obenMitte });
    aus.push({ art: "koerpermitte", p: v3(bodenMitte[0], bodenMitte[1], bodenMitte[2] + h / 2) });
    return { merkmale: aus, ungefaehr: false };
  }
  return null;
}

function vereinigeBoxen(boxen: Box3D[]): Box3D | null {
  if (!boxen.length) return null;
  const r: Box3D = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const b of boxen) {
    for (let i = 0; i < 3; i++) {
      r[i] = Math.min(r[i], b[i]);
      r[i + 3] = Math.max(r[i + 3], b[i + 3]);
    }
  }
  return boxNormal(r.map(bereinigen) as Box3D);
}

function leer(delta: V3, grund: EinrastGrund, betrachtet = 0): EinrastErgebnis {
  return {
    dx: bereinigen(delta[0]),
    dy: bereinigen(delta[1]),
    dz: bereinigen(delta[2]),
    vorschauBox: null,
    aktiv: [],
    vorschlaege: [],
    achsen: [],
    naechster: {},
    grund,
    betrachtet,
  };
}

function achseFrei(korr: V3, roh: V3): boolean {
  for (let i = 0; i < 3; i++) {
    if (Math.abs(roh[i]) < 1e-6 && Math.abs(korr[i]) > 1e-4) return false;
  }
  return true;
}

function merkmalVerschieben(m: SnapMerkmal, d: V3): SnapMerkmal {
  const p = (q: V3): V3 => add(q, d);
  if (m.art === "ecke" || m.art === "raster") return { ...m, p: p(m.p) };
  if (m.art === "kantenmitte" || m.art === "flaechenmitte" || m.art === "koerpermitte") return { ...m, p: p(m.p) };
  if (m.art === "kante") return { ...m, a: p(m.a), b: p(m.b) };
  return { ...m, stuetz: p(m.stuetz), mitte: p(m.mitte) };
}

function kandidatAus(
  art: MerkmalArt,
  korr: V3,
  roh: V3,
  tol: number,
  hyst: number,
  gehalten: string | undefined,
  key: string,
  p: V3,
  extra: Partial<Pick<Kandidat, "linie" | "normal" | "quelleName" | "quelleId">>,
): Kandidat | null {
  if (!endlich(korr) || !achseFrei(korr, roh)) return null;
  const dist = laenge(korr);
  if (dist < 1e-6) return null;
  const ist = gehalten === key;
  const tolEff = ist ? tol * hyst : tol;
  if (dist > tolEff + 1e-9) return null;
  const score = dist + RANG[art] - (ist ? tol * HYST_BONUS : 0);
  return {
    dx: roh[0] + korr[0],
    dy: roh[1] + korr[1],
    dz: roh[2] + korr[2],
    dist,
    score,
    schluessel: key,
    art,
    p,
    label: MERKMAL_NAME[art],
    ...extra,
  };
}

function gleicheVerschiebung(a: Kandidat, b: Kandidat): boolean {
  return Math.hypot(a.dx - b.dx, a.dy - b.dy, a.dz - b.dz) <= MEHRDEUTIG;
}

function punktPaar(
  art: MerkmalArt,
  von: V3,
  nach: V3,
  roh: V3,
  tol: number,
  hyst: number,
  gehalten: string | undefined,
  key: string,
  extra: Partial<Pick<Kandidat, "linie" | "normal" | "quelleName" | "quelleId">>,
): Kandidat | null {
  return kandidatAus(art, sub(nach, von), roh, tol, hyst, gehalten, key, nach, extra);
}

function flaechenPaar(
  bewegt: FlaecheMerkmal,
  ziel: FlaecheMerkmal,
  roh: V3,
  tol: number,
  hyst: number,
  gehalten: string | undefined,
  key: string,
  extra: Partial<Pick<Kandidat, "quelleName" | "quelleId">>,
): Kandidat | null {
  const gleich = dot(bewegt.normal, ziel.normal);
  let korr: V3 | null = null;
  if (gleich > PARALLEL) {
    const deltaD = dot(bewegt.normal, ziel.stuetz) - dot(bewegt.normal, bewegt.stuetz);
    korr = scale(bewegt.normal, deltaD);
  } else if (gleich < -PARALLEL) {
    const gap = dot(bewegt.normal, sub(ziel.stuetz, bewegt.stuetz));
    korr = scale(bewegt.normal, gap);
  }
  if (!korr) return null;
  return kandidatAus(bewegt.art, korr, roh, tol, hyst, gehalten, key, ziel.mitte, { ...extra, normal: ziel.normal });
}

function kantenPaar(
  bewegt: KanteMerkmal,
  ziel: KanteMerkmal,
  roh: V3,
  tol: number,
  hyst: number,
  gehalten: string | undefined,
  key: string,
  extra: Partial<Pick<Kandidat, "quelleName" | "quelleId">>,
): Kandidat | null {
  const u = norm(sub(ziel.b, ziel.a));
  const v = norm(sub(bewegt.b, bewegt.a));
  if (!u || !v || Math.abs(dot(u, v)) < PARALLEL) return null;
  const m = mittel([bewegt.a, bewegt.b]);
  const w = sub(m, ziel.a);
  const entlang = dot(w, u);
  const laengeZiel = laenge(sub(ziel.b, ziel.a));
  if (entlang < -tol || entlang > laengeZiel + tol) return null;
  const korr = scale(sub(w, scale(u, entlang)), -1);
  return kandidatAus("kante", korr, roh, tol, hyst, gehalten, key, add(m, korr), { ...extra, linie: [ziel.a, ziel.b] });
}

function zieleInNaehe(punkte: Array<{ p: V3; index: number }>, ort: V3, tol: number): number[] {
  if (punkte.length <= 24) return punkte.map((p) => p.index);
  const z = Math.max(tol, 0.5);
  const schluesselZelle = (p: V3) => `${Math.floor(p[0] / z)}|${Math.floor(p[1] / z)}|${Math.floor(p[2] / z)}`;
  const gitter = new Map<string, number[]>();
  for (const eintrag of punkte) {
    const k = schluesselZelle(eintrag.p);
    const liste = gitter.get(k);
    if (liste) liste.push(eintrag.index);
    else gitter.set(k, [eintrag.index]);
  }
  const ix = Math.floor(ort[0] / z);
  const iy = Math.floor(ort[1] / z);
  const iz = Math.floor(ort[2] / z);
  const treffer: number[] = [];
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dz = -1; dz <= 1; dz++) {
        const liste = gitter.get(`${ix + dx}|${iy + dy}|${iz + dz}`);
        if (liste) treffer.push(...liste);
      }
    }
  }
  return treffer;
}

function paareSammeln(
  bewegt: SnapMerkmal[],
  ziele: SnapKoerper[],
  roh: V3,
  tol: number,
  hyst: number,
  gehalten?: string,
): Kandidat[] {
  const aus: Kandidat[] = [];
  for (const ziel of ziele) {
    const id = ziel.id ?? ziel.name ?? "ziel";
    const extra = { quelleName: ziel.name, quelleId: ziel.id };
    const zielEcken = ziel.merkmale.flatMap((m, index) => (m.art === "ecke" ? [{ p: m.p, index }] : []));
    for (let i = 0; i < bewegt.length; i++) {
      const m = bewegt[i];
      if (m.art === "ecke") {
        const nah = new Set(zieleInNaehe(zielEcken, m.p, tol * hyst));
        for (const e of zielEcken) {
          if (zielEcken.length > 24 && !nah.has(e.index)) continue;
          const k = punktPaar("ecke", m.p, e.p, roh, tol, hyst, gehalten, schluessel("ecke", id, e.index), extra);
          if (k) aus.push(k);
        }
      } else if (m.art === "kantenmitte") {
        ziel.merkmale.forEach((z, j) => {
          if (z.art !== "kantenmitte") return;
          const k = punktPaar("kantenmitte", m.p, z.p, roh, tol, hyst, gehalten, schluessel("kantenmitte", id, j), extra);
          if (k) aus.push(k);
        });
      } else if (m.art === "flaechenmitte") {
        ziel.merkmale.forEach((z, j) => {
          if (z.art !== "flaechenmitte") return;
          if (Math.abs(dot(m.normal, z.normal)) < PARALLEL) return;
          const k = punktPaar("flaechenmitte", m.p, z.p, roh, tol, hyst, gehalten, schluessel("flaechenmitte", id, j), { ...extra, normal: z.normal });
          if (k) aus.push(k);
        });
      } else if (m.art === "koerpermitte") {
        ziel.merkmale.forEach((z, j) => {
          if (z.art !== "koerpermitte") return;
          const k = punktPaar("koerpermitte", m.p, z.p, roh, tol, hyst, gehalten, schluessel("koerpermitte", id, j), extra);
          if (k) aus.push(k);
        });
      } else if (m.art === "flaeche") {
        ziel.merkmale.forEach((z, j) => {
          if (z.art !== "flaeche") return;
          const k = flaechenPaar(m, z, roh, tol, hyst, gehalten, schluessel("flaeche", id, j), extra);
          if (k) aus.push(k);
        });
      } else if (m.art === "kante") {
        ziel.merkmale.forEach((z, j) => {
          if (z.art !== "kante") return;
          const k = kantenPaar(m, z, roh, tol, hyst, gehalten, schluessel("kante", id, j), extra);
          if (k) aus.push(k);
        });
      }
    }
  }
  return aus;
}

function besterKandidat(liste: Kandidat[], gehalten?: string): { best: Kandidat | null; mehrdeutig: boolean } {
  if (!liste.length) return { best: null, mehrdeutig: false };
  const sortiert = [...liste].sort((a, b) => a.score - b.score || a.schluessel.localeCompare(b.schluessel));
  const best = sortiert[0];
  const konkurenz = sortiert.filter((k) => k.score <= best.score + 1e-6 && !gleicheVerschiebung(k, best));
  if (!konkurenz.length) return { best, mehrdeutig: false };
  const gehaltene = [best, ...konkurenz].find((k) => k.schluessel === gehalten);
  if (gehaltene && gehaltene.score <= best.score + 1e-9) return { best: gehaltene, mehrdeutig: false };
  return { best: null, mehrdeutig: true };
}

function achsenMehrdeutig(
  bewegt: Box3D,
  roh: V3,
  ziele: SnapKoerper[],
  tol: number,
  hyst: number,
  vorher?: Partial<Record<Achse3D, number>>,
): boolean {
  const achsen: Achse3D[] = ["x", "y", "z"];
  for (let ai = 0; ai < 3; ai++) {
    if (Math.abs(roh[ai]) < 1e-6) continue;
    const sMin = bewegt[ai] + roh[ai];
    const sMax = bewegt[ai + 3] + roh[ai];
    const sMid = (sMin + sMax) / 2;
    const eigene = [
      { pos: sMin, typ: "kante" as const },
      { pos: sMid, typ: "mitte" as const },
      { pos: sMax, typ: "kante" as const },
    ];
    const prev = vorher?.[achsen[ai]];
    const liste: Array<{ wert: number; score: number }> = [];
    for (const q of ziele) {
      const qMin = q.box[ai];
      const qMax = q.box[ai + 3];
      const qMid = (qMin + qMax) / 2;
      const fremd = [
        { pos: qMin, typ: "kante" as const },
        { pos: qMid, typ: "mitte" as const },
        { pos: qMax, typ: "kante" as const },
      ];
      for (const e of eigene) {
        for (const f of fremd) {
          const korr = f.pos - e.pos;
          const dist = Math.abs(korr);
          const ist = prev !== undefined && Math.abs(f.pos - prev) < 1e-4;
          const tolEff = ist ? tol * hyst : tol;
          if (dist > tolEff) continue;
          const strafe = e.typ === "mitte" && f.typ === "mitte" ? -0.15 : e.typ === f.typ ? 0 : 0.2;
          liste.push({ wert: f.pos, score: dist + (ist ? -tol * HYST_BONUS : 0) + strafe });
        }
      }
    }
    if (liste.length < 2) continue;
    liste.sort((a, b) => a.score - b.score || a.wert - b.wert);
    const best = liste[0];
    const zweite = liste.find((k) => Math.abs(k.wert - best.wert) > 1e-4 && k.score <= best.score + 1e-6);
    if (zweite && !(prev !== undefined && Math.abs(best.wert - prev) < 1e-4 && best.score < zweite.score - 1e-9)) return true;
  }
  return false;
}

function ergaenzt(axisDx: number, axisDy: number, axisDz: number, aktiv: AktiverSnap3D[], k: Kandidat, roh: V3): boolean {
  const axis = [axisDx, axisDy, axisDz];
  const kandidat = [k.dx, k.dy, k.dz];
  for (const a of aktiv) {
    const i = a.achse === "x" ? 0 : a.achse === "y" ? 1 : 2;
    if (Math.abs(kandidat[i] - axis[i]) > MEHRDEUTIG) return false;
  }
  const geschnappt = new Set(aktiv.map((a) => a.achse));
  const namen: Achse3D[] = ["x", "y", "z"];
  return namen.some((name, i) => Math.abs(roh[i]) >= 1e-6 && !geschnappt.has(name) && Math.abs(kandidat[i] - roh[i]) > MEHRDEUTIG);
}

function markierung(k: Kandidat): FangMarkierung {
  return {
    art: k.art,
    schluessel: k.schluessel,
    p: v3(k.p[0], k.p[1], k.p[2]),
    linie: k.linie,
    normal: k.normal,
    label: k.label,
    quelleName: k.quelleName,
    quelleId: k.quelleId,
  };
}

function rasterKandidaten(box: Box3D, roh: V3, raster: number, tol: number): { delta: V3; marken: FangMarkierung[] } | "mehrdeutig" | null {
  if (!(raster > 0)) return null;
  const delta: V3 = [roh[0], roh[1], roh[2]];
  const marken: FangMarkierung[] = [];
  let irgend = false;
  const namen: Achse3D[] = ["x", "y", "z"];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(roh[i]) < 1e-6) continue;
    const werte = [box[i] + roh[i], (box[i] + box[i + 3]) / 2 + roh[i], box[i + 3] + roh[i]];
    const moeglich: Array<{ korr: number; wert: number; dist: number }> = [];
    for (const wert of werte) {
      const unten = Math.floor(wert / raster) * raster;
      const oben = unten + raster;
      for (const ziel of [unten, oben]) {
        const dist = Math.abs(ziel - wert);
        if (dist > 1e-6 && dist <= tol + 1e-9) moeglich.push({ korr: ziel - wert, wert: ziel, dist });
      }
    }
    if (!moeglich.length) continue;
    moeglich.sort((a, b) => a.dist - b.dist || a.wert - b.wert);
    const best = moeglich[0];
    const zweite = moeglich.find((m) => Math.abs(m.korr - best.korr) > MEHRDEUTIG && m.dist <= best.dist + 1e-6);
    if (zweite) return "mehrdeutig";
    delta[i] = roh[i] + best.korr;
    irgend = true;
    const p: V3 = [
      i === 0 ? best.wert : (box[0] + box[3]) / 2 + delta[0],
      i === 1 ? best.wert : (box[1] + box[4]) / 2 + delta[1],
      i === 2 ? best.wert : (box[2] + box[5]) / 2 + delta[2],
    ];
    marken.push({
      art: "raster",
      schluessel: schluessel("raster", "gitter", i),
      p: v3(p[0], p[1], p[2]),
      label: `${MERKMAL_NAME.raster} ${namen[i].toUpperCase()}`,
      linie: undefined,
    });
  }
  return irgend ? { delta, marken } : null;
}

function ausKandidat(bewegt: SnapKoerper, k: Kandidat, andere: Kandidat[], betrachtet: number): EinrastErgebnis {
  const delta: V3 = [k.dx, k.dy, k.dz];
  const vorschlaege = andere
    .filter((x) => x.schluessel !== k.schluessel && !gleicheVerschiebung(x, k))
    .sort((a, b) => a.score - b.score)
    .slice(0, 6)
    .map(markierung);
  return {
    dx: bereinigen(delta[0]),
    dy: bereinigen(delta[1]),
    dz: bereinigen(delta[2]),
    vorschauBox: verschiebeBox(bewegt.box, delta),
    aktiv: [markierung(k)],
    vorschlaege,
    achsen: [],
    gehalten: k.schluessel,
    naechster: { gehalten: k.schluessel },
    grund: "merkmal",
    betrachtet,
  };
}

/**
 * Wählt eine Einrastverschiebung. Achsenparallele Körper nutzen `berechneSnap3D`.
 * Gedrehte Flächen und einzelne Ecken, Kanten oder Mitten ergänzen das, wenn sie
 * eine freie Achse besser treffen. Ein unentschiedenes Paar wird nicht gefangen.
 */
export function berechneEinrasten(
  bewegt: SnapKoerper,
  rohDelta: V3,
  ziele: SnapKoerper[],
  optionen: EinrastOptionen,
  zustand?: FangZustand,
): EinrastErgebnis {
  const roh: V3 = [rohDelta[0], rohDelta[1], rohDelta[2]];
  if (!optionen.fangAn) return leer(roh, "aus");
  const box = boxNormal(bewegt.box);
  if (!box || !roh.every(Number.isFinite)) return leer(roh, "kein-ziel");
  const tol = Math.max(0, optionen.toleranzMm);
  const hyst = optionen.hysterese ?? HYST_STANDARD;
  const reichweite = tol * (zustand?.gehalten || zustand?.achsen ? hyst : 1);
  const bewegtLage = verschiebeBox(box, roh);
  const nah = ziele.filter((z) => {
    const zb = boxNormal(z.box);
    return zb !== null && boxLuecke(bewegtLage, zb) <= reichweite + 1e-6;
  });
  const bewegteMerkmale = bewegt.merkmale
    .filter((m) => (m.art === "flaeche" ? laenge(m.normal) > 1 - 1e-6 : true))
    .map((m) => merkmalVerschieben(m, roh));
  const kandidaten = paareSammeln(bewegteMerkmale, nah, roh, tol, hyst, zustand?.gehalten);
  const wahl = besterKandidat(kandidaten, zustand?.gehalten);

  const schraeg = hatSchraegesMerkmal(bewegt.merkmale);
  const achsenZiele = nah.filter((z) => !hatSchraegesMerkmal(z.merkmale));
  const axis = !schraeg
    ? berechneSnap3D(box, [roh[0], roh[1], roh[2]], achsenZiele.map((z) => ({ name: z.name, box: z.box })), {
        fangAn: true,
        raster: 0,
        toleranzMm: tol,
        vorher: zustand?.achsen,
      })
    : null;
  const axisUnklar = axis ? achsenMehrdeutig(box, roh, achsenZiele, tol, hyst, zustand?.achsen) : false;
  const axisTrifft = Boolean(axis && axis.aktiv.length && !axisUnklar);
  const axisHaelt = Boolean(
    axis && zustand?.achsen && axis.aktiv.some((a) => zustand.achsen?.[a.achse] !== undefined && Math.abs(a.wert - (zustand.achsen?.[a.achse] ?? NaN)) < 1e-4),
  );

  // Zwei gleich gute Flächen auf verschiedenen Achsen sind für den Achsenfang kein Widerspruch:
  // der fasst jede freie Achse für sich. Mehrdeutig bleibt es, wenn auch der Achsenfang nicht entscheidet.
  if (wahl.mehrdeutig && !axisTrifft) return leer(roh, "mehrdeutig", nah.length);

  const merkmalPasst = Boolean(
    wahl.best && (!axis || axis.aktiv.length === 0 || ergaenzt(axis.dx, axis.dy, axis.dz, axis.aktiv, wahl.best, roh)),
  );
  const haeltGegenMerkmal = Boolean(
    axis && axisHaelt && wahl.best && !ergaenzt(axis.dx, axis.dy, axis.dz, axis.aktiv, wahl.best, roh),
  );
  if (wahl.best && merkmalPasst && !haeltGegenMerkmal) {
    return ausKandidat(bewegt, wahl.best, kandidaten, nah.length);
  }

  if (axisUnklar && !axisHaelt) return leer(roh, "mehrdeutig", nah.length);

  if (axis && axis.aktiv.length) {
    const delta: V3 = [axis.dx, axis.dy, axis.dz];
    const achsenZustand: Partial<Record<Achse3D, number>> = {};
    for (const a of axis.aktiv) {
      if (a.typ === "kante" || a.typ === "mitte") achsenZustand[a.achse] = a.wert;
    }
    return {
      dx: bereinigen(delta[0]),
      dy: bereinigen(delta[1]),
      dz: bereinigen(delta[2]),
      vorschauBox: verschiebeBox(box, delta),
      aktiv: axis.aktiv.map((a) => {
        const i = a.achse === "x" ? 0 : a.achse === "y" ? 1 : 2;
        const p: V3 = [
          (box[0] + box[3]) / 2 + delta[0],
          (box[1] + box[4]) / 2 + delta[1],
          (box[2] + box[5]) / 2 + delta[2],
        ];
        p[i] = a.wert;
        const art: MerkmalArt = a.typ === "mitte" ? "koerpermitte" : a.typ === "raster" ? "raster" : "flaeche";
        return {
          art,
          schluessel: schluessel(a.typ, a.quelleName ?? "achse", i),
          p: v3(p[0], p[1], p[2]),
          label: `${a.typ === "mitte" ? "Mitte" : a.typ === "raster" ? "Raster" : "Fläche"} ${a.achse.toUpperCase()}`,
          quelleName: a.quelleName,
        };
      }),
      vorschlaege: kandidaten
        .filter((k) => laenge([k.dx - delta[0], k.dy - delta[1], k.dz - delta[2]]) > MEHRDEUTIG)
        .sort((a, b) => a.score - b.score)
        .slice(0, 6)
        .map(markierung),
      achsen: axis.aktiv,
      naechster: { achsen: achsenZustand },
      grund: "achsen",
      betrachtet: nah.length,
    };
  }

  const raster = rasterKandidaten(box, roh, optionen.raster, tol);
  if (raster === "mehrdeutig") return leer(roh, "mehrdeutig", nah.length);
  if (raster) {
    return {
      dx: bereinigen(raster.delta[0]),
      dy: bereinigen(raster.delta[1]),
      dz: bereinigen(raster.delta[2]),
      vorschauBox: verschiebeBox(box, raster.delta),
      aktiv: raster.marken,
      vorschlaege: [],
      achsen: raster.marken.map((m) => {
        const index = Number(m.schluessel.split(":")[2]);
        const achse = (["x", "y", "z"] as const)[index] ?? "x";
        return { achse, typ: "raster" as const, wert: m.p[index] };
      }),
      naechster: {},
      grund: "raster",
      betrachtet: nah.length,
    };
  }
  return leer(roh, "kein-ziel", nah.length);
}

/** Einrastung für ein Bauteil oder eine Mehrfachauswahl. Die Auswahl bewegt sich als gemeinsame Hülle. */
export function einrastenTeile(
  teile: Eigenteil[],
  bewegteIds: readonly string[],
  delta: V3,
  optionen: EinrastOptionen,
  zustand?: FangZustand,
): EinrastErgebnis {
  const ids = new Set(bewegteIds);
  const bewegte = teile.filter((t) => ids.has(t.id) && t.sichtbar !== false);
  const andere = teile.filter((t) => !ids.has(t.id) && t.sichtbar !== false);
  if (!bewegte.length) return leer(delta, "kein-ziel");
  const koerper = bewegte.map(koerperAusTeil).filter((k): k is SnapKoerper => Boolean(k));
  if (!koerper.length) return leer(delta, "kein-ziel");
  let bewegt: SnapKoerper;
  if (koerper.length === 1) bewegt = koerper[0];
  else {
    const box = vereinigeBoxen(koerper.map((k) => k.box));
    if (!box) return leer(delta, "kein-ziel");
    bewegt = {
      id: "auswahl",
      name: "Auswahl",
      box,
      genau: "ungefaehr",
      merkmale: merkmaleAusBox(box),
    };
  }
  const ziele = andere.map(koerperAusTeil).filter((k): k is SnapKoerper => Boolean(k));
  return berechneEinrasten(bewegt, delta, ziele, optionen, zustand);
}
