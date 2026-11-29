/**
 * 3D-Drehung von Formen und Teilen: Datenmodell, Rechenregeln und das Anwenden eines Entwurfs.
 *
 * Konvention (identisch zu sidecar/drehung.py und dem FreeCAD-Worker): x nach rechts, y nach hinten, z nach oben,
 * rechtshändig, Millimeter und Grad. Positiv dreht nach der Rechte-Hand-Regel. Ein Euler-Schritt dreht erst um x, dann um y,
 * dann um z, jeweils um die festen globalen Achsen (R = Rz·Ry·Rx). Die Schritte folgen einander; danach kommt der Versatz.
 *
 * Das Frontend dreht keine Geometrie. Es verwaltet nur diese Daten; die Körper dreht der Sidecar in FreeCAD. Die 3D-Ansicht
 * zeigt die vom Sidecar gebaute Geometrie, Vorschau und Export sind also dieselbe Rechnung.
 */
import { EPS, MAX_SCHRITTE, hatDrehung, type Dreh3d, type DrehpunktArt, type EulerSchritt, type Schritt, type Vek } from "./dreh3d";
import { bereinigen, formBox, type Eigenteil, type Form, type Punkt } from "./zeichnen";

export { EPS, MAX_SCHRITTE, drehungKopie, drehungVersetzt, hatDrehung } from "./dreh3d";
export type { AchsenSchritt, Dreh3d, DrehpunktArt, EulerSchritt, Schritt, Vek } from "./dreh3d";

export type Matrix = [Vek, Vek, Vek];
const rad = (grad: number) => (grad * Math.PI) / 180;

export function matrixMal(a: Matrix, b: Matrix): Matrix {
  const z = (i: number, j: number) => a[i][0] * b[0][j] + a[i][1] * b[1][j] + a[i][2] * b[2][j];
  return [
    [z(0, 0), z(0, 1), z(0, 2)],
    [z(1, 0), z(1, 1), z(1, 2)],
    [z(2, 0), z(2, 1), z(2, 2)],
  ];
}
export function matrixVek(m: Matrix, v: Vek): Vek {
  return [m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2], m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2], m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2]];
}
export const drehungX = (g: number): Matrix => [[1, 0, 0], [0, Math.cos(rad(g)), -Math.sin(rad(g))], [0, Math.sin(rad(g)), Math.cos(rad(g))]];
export const drehungY = (g: number): Matrix => [[Math.cos(rad(g)), 0, Math.sin(rad(g))], [0, 1, 0], [-Math.sin(rad(g)), 0, Math.cos(rad(g))]];
export const drehungZ = (g: number): Matrix => [[Math.cos(rad(g)), -Math.sin(rad(g)), 0], [Math.sin(rad(g)), Math.cos(rad(g)), 0], [0, 0, 1]];
export const drehungEuler = (x: number, y: number, z: number): Matrix => matrixMal(drehungZ(z), matrixMal(drehungY(y), drehungX(x)));

export function drehungAchse(r: Vek, grad: number): Matrix {
  const n = Math.hypot(r[0], r[1], r[2]);
  const [ux, uy, uz] = [r[0] / n, r[1] / n, r[2] / n];
  const c = Math.cos(rad(grad));
  const s = Math.sin(rad(grad));
  const k = 1 - c;
  return [
    [c + ux * ux * k, ux * uy * k - uz * s, ux * uz * k + uy * s],
    [uy * ux * k + uz * s, c + uy * uy * k, uy * uz * k - ux * s],
    [uz * ux * k - uy * s, uz * uy * k + ux * s, c + uz * uz * k],
  ];
}

const einheit = (): Matrix => [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

function umPunkt(rot: Matrix, p: Vek): { rot: Matrix; t: Vek } {
  const rp = matrixVek(rot, p);
  return { rot, t: [p[0] - rp[0], p[1] - rp[1], p[2] - rp[2]] };
}

/** Gesamte Transformation q' = R·q + t. `mitte` gilt für den Drehpunkt „mitte“ (Mitte der Umrissbox vor jeder Drehung). */
export function transformation(d: Dreh3d | undefined | null, mitte: Vek = [0, 0, 0]): { R: Matrix; t: Vek } {
  let R = einheit();
  let t: Vek = [0, 0, 0];
  for (const s of d?.schritte ?? []) {
    let schritt: { rot: Matrix; t: Vek };
    if (s.art === "achse") schritt = umPunkt(drehungAchse(s.r, s.w), s.p);
    else {
      const p: Vek = s.drehpunkt === "mitte" ? mitte : s.drehpunkt === "ursprung" ? [0, 0, 0] : (s.p ?? [0, 0, 0]);
      schritt = umPunkt(drehungEuler(s.x || 0, s.y || 0, s.z || 0), p);
    }
    const mt = matrixVek(schritt.rot, t);
    R = matrixMal(schritt.rot, R);
    t = [mt[0] + schritt.t[0], mt[1] + schritt.t[1], mt[2] + schritt.t[2]];
  }
  const v = d?.versatz ?? [0, 0, 0];
  return { R, t: [t[0] + v[0], t[1] + v[1], t[2] + v[2]] };
}

export function punktDrehen(d: Dreh3d | undefined | null, p: Vek, mitte: Vek = [0, 0, 0]): Vek {
  const { R, t } = transformation(d, mitte);
  const q = matrixVek(R, p);
  return [q[0] + t[0], q[1] + t[1], q[2] + t[2]];
}

// ---------------------------------------------------------------- Hüllen und Mitte

type Box3 = [number, number, number, number, number, number];
interface Huelle {
  box: Box3;
  punkte: Vek[];
  scheiben: Array<{ c: Vek; r: number }>;
  /** Kugeln (Mittelpunkt, Radius): dehnen sich in jeder Achse um r aus */
  kugeln?: Array<{ c: Vek; r: number }>;
}

const formBox2 = (form: Form): [number, number, number, number] => formBox(form);

function zHoehen(form: Form, teilHoehe: number): [number, number] {
  const z = form.z_mm ?? 0;
  // Wie im Sidecar (form_hoehen): Kugel ohne Höhe = Durchmesser, sonst bis zur Teilhöhe
  const h = form.h_mm ?? (form.typ === "kugel" ? 2 * form.r : teilHoehe - z);
  return [z, h];
}

/** Umrissbox, Eckpunkte und Kreisscheiben der ungedrehten Form (wie `form_huelle` im Sidecar). */
export function formHuelle(form: Form, teilHoehe: number): Huelle {
  const [z0, h] = zHoehen(form, teilHoehe);
  const keil = form.typ === "rechteck" ? form.keil_mm ?? 0 : 0;
  const z1 = z0 + h + Math.max(0, keil);
  const [x0, y0, x1, y1] = formBox2(form);
  const box: Box3 = [x0, y0, z0, x1, y1, z1];
  if (form.typ === "kreis") return { box, punkte: [], scheiben: [{ c: [form.x, form.y, z0], r: form.r }, { c: [form.x, form.y, z0 + h], r: form.r }] };
  if (form.typ === "kugel") return { box, punkte: [], scheiben: [], kugeln: [{ c: [form.x, form.y, z0 + form.r], r: form.r }] };
  if (form.typ === "kegel") {
    const r2 = Math.max(0, form.r2 ?? 0);
    return { box, punkte: [], scheiben: [{ c: [form.x, form.y, z0], r: form.r }, { c: [form.x, form.y, z0 + h], r: r2 }] };
  }
  if (form.typ === "ellipse") {
    const w = rad(form.winkel ?? 0);
    const punkte: Vek[] = [];
    for (let k = 0; k < 72; k++) {
      const t = (2 * Math.PI * k) / 72;
      const ex = form.rx * Math.cos(t);
      const ey = form.ry * Math.sin(t);
      const px = form.x + ex * Math.cos(w) - ey * Math.sin(w);
      const py = form.y + ex * Math.sin(w) + ey * Math.cos(w);
      punkte.push([px, py, z0], [px, py, z0 + h]);
    }
    return { box, punkte, scheiben: [] };
  }
  if (form.typ === "rechteck") {
    if (keil) {
      const punkte: Vek[] = [];
      for (const xx of [form.x, form.x + form.b]) for (const [yy, zz] of [[form.y, z0], [form.y + form.t, z0], [form.y + form.t, z0 + h + keil], [form.y, z0 + h]]) punkte.push([xx, yy, zz]);
      return { box, punkte, scheiben: [] };
    }
    const w = rad(form.winkel ?? 0);
    const mx = form.x + form.b / 2;
    const my = form.y + form.t / 2;
    const punkte: Vek[] = [];
    for (const [ex, ey] of [[-form.b / 2, -form.t / 2], [form.b / 2, -form.t / 2], [form.b / 2, form.t / 2], [-form.b / 2, form.t / 2]]) {
      const px = mx + ex * Math.cos(w) - ey * Math.sin(w);
      const py = my + ex * Math.sin(w) + ey * Math.cos(w);
      punkte.push([px, py, z0], [px, py, z0 + h]);
    }
    return { box, punkte, scheiben: [] };
  }
  if (form.typ === "polygon") return { box, punkte: form.punkte.flatMap((p) => [[p[0], p[1], z0], [p[0], p[1], z0 + h]] as Vek[]), scheiben: [] };
  return { box, punkte: boxEcken(box), scheiben: [] };
}

export function boxEcken(b: Box3): Vek[] {
  const e: Vek[] = [];
  for (const x of [b[0], b[3]]) for (const y of [b[1], b[4]]) for (const z of [b[2], b[5]]) e.push([x, y, z]);
  return e;
}
export const boxMitte = (b: Box3): Vek => [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2];

function huelleTransformiert(R: Matrix, t: Vek, h: Huelle): Box3 {
  const lo: Vek = [Infinity, Infinity, Infinity];
  const hi: Vek = [-Infinity, -Infinity, -Infinity];
  for (const p of h.punkte) {
    const q = matrixVek(R, p);
    for (let i = 0; i < 3; i++) {
      lo[i] = Math.min(lo[i], q[i] + t[i]);
      hi[i] = Math.max(hi[i], q[i] + t[i]);
    }
  }
  for (const s of h.scheiben) {
    const q = matrixVek(R, s.c);
    const n: Vek = [R[0][2], R[1][2], R[2][2]];
    for (let i = 0; i < 3; i++) {
      const a = s.r * Math.sqrt(Math.max(0, 1 - n[i] * n[i]));
      lo[i] = Math.min(lo[i], q[i] + t[i] - a);
      hi[i] = Math.max(hi[i], q[i] + t[i] + a);
    }
  }
  for (const k of h.kugeln ?? []) {
    const q = matrixVek(R, k.c);
    for (let i = 0; i < 3; i++) {
      lo[i] = Math.min(lo[i], q[i] + t[i] - k.r);
      hi[i] = Math.max(hi[i], q[i] + t[i] + k.r);
    }
  }
  return [lo[0], lo[1], lo[2], hi[0], hi[1], hi[2]];
}

function huelleGedreht(d: Dreh3d | undefined, h: Huelle, mitte: Vek): Box3 {
  const { R, t } = transformation(d, mitte);
  return huelleTransformiert(R, t, h);
}

/** Körpermittelpunkt: Mitte der Umrissbox der ungedrehten Form. */
export const koerperMitte = (form: Form, teilHoehe: number): Vek => boxMitte(formHuelle(form, teilHoehe).box);

/** Box der Form nach ihrer 3D-Drehung. */
export function formBox3d(form: Form, teilHoehe: number): Box3 {
  const h = formHuelle(form, teilHoehe);
  return hatDrehung(form.dreh3d) ? huelleGedreht(form.dreh3d, h, boxMitte(h.box)) : h.box;
}

function vereinigung(boxen: Box3[]): Box3 | null {
  if (!boxen.length) return null;
  return [Math.min(...boxen.map((b) => b[0])), Math.min(...boxen.map((b) => b[1])), Math.min(...boxen.map((b) => b[2])), Math.max(...boxen.map((b) => b[3])), Math.max(...boxen.map((b) => b[4])), Math.max(...boxen.map((b) => b[5]))];
}

/** Gemeinsame Box der gewählten Formen: in der aktuellen Lage (gedreht) oder vor jeder Drehung. */
export function auswahlBox(formen: Form[], indizes: number[], teilHoehe: number, gedreht: boolean): Box3 | null {
  return vereinigung(indizes.filter((i) => formen[i]).map((i) => (gedreht ? formBox3d(formen[i], teilHoehe) : formHuelle(formen[i], teilHoehe).box)));
}

/** Box des ganzen Teils (Material-Formen und Drehprofil) in der aktuellen Lage der Formen. */
export function teilBox(teil: Eigenteil): Box3 | null {
  const boxen = teil.formen.filter((f) => !f.loch).map((f) => formBox3d(f, teil.hoehe_mm));
  if (teil.profil?.length) {
    const rmax = Math.max(...teil.profil.map((p) => p[0]));
    const zmax = Math.max(...teil.profil.map((p) => p[1]));
    boxen.push([(teil.dreh_x_mm ?? 0) - rmax, (teil.dreh_y_mm ?? 0) - rmax, 0, (teil.dreh_x_mm ?? 0) + rmax, (teil.dreh_y_mm ?? 0) + rmax, zmax]);
  }
  return vereinigung(boxen);
}

/** Welt-Ecken eines einfachen Quaders nach den Transformationen des Workers.
 * Wie in FreeCAD wird der tiefste Punkt vor der globalen Positionierung auf Z=0 gelegt.
 */
export function quaderWeltEcken(teil: Eigenteil): Vek[] | null {
  const [form] = teil.formen;
  if (teil.formen.length !== 1 || !form || form.typ !== "rechteck" || form.loch || form.aktiv === false ||
      form.radius || form.keil_mm || form.kante_mm || teil.mesh_stl || teil.profil?.length) return null;
  const h = formHuelle(form, teil.hoehe_mm);
  const lokal = h.punkte.map((p) => punktDrehen(form.dreh3d, p, boxMitte(h.box)));
  const lokalBox = punktBox(lokal);
  if (!lokalBox) return null;
  const gedreht = lokal.map((p) => punktDrehen(teil.dreh3d, p, boxMitte(lokalBox)));
  const box = punktBox(gedreht);
  if (!box) return null;
  const gd = teil.drehung ?? 0;
  const rot = umPunkt(drehungEuler(0, 0, gd), boxMitte(box));
  return [0, 2, 4, 6, 1, 3, 5, 7].map((i) => gedreht[i]).map((p) => {
    const q = matrixVek(rot.rot, p);
    return [q[0] + rot.t[0] + (teil.x_mm ?? 0), q[1] + rot.t[1] + (teil.y_mm ?? 0), q[2] - box[2] + (teil.z_mm ?? 0)];
  });
}

export function punktBox(punkte: readonly Vek[]): Box3 | null {
  if (!punkte.length) return null;
  const box: Box3 = [...punkte[0], ...punkte[0]];
  for (const p of punkte) {
    for (let i = 0; i < 3; i++) {
      box[i] = Math.min(box[i], p[i]);
      box[i + 3] = Math.max(box[i + 3], p[i]);
    }
  }
  return box;
}

/**
 * Außenmaß (Breite, Tiefe, Höhe) des Teils nach allen 3D-Drehungen der Formen und des Teils. Höhe = Abstand vom tiefsten zum
 * höchsten Punkt (die Drucklage legt den tiefsten Punkt auf z = 0). Ohne Drehung null; dann gelten die gezeichneten Maße.
 * Eine Schätzung aus den Umrissen (Rechteck, Vieleck, Kreis exakt; abgerundete Ecken konservativ); der Dienst misst die echte Geometrie.
 */
export function aussenmass3d(teil: Eigenteil): { breite: number; tiefe: number; hoehe: number } | null {
  const formenGedreht = teil.formen.some((f) => !f.loch && hatDrehung(f.dreh3d));
  if (!formenGedreht && !hatDrehung(teil.dreh3d)) return null;
  const huellen: Array<{ R: Matrix; t: Vek; h: Huelle }> = [];
  for (const f of teil.formen) {
    if (f.loch) continue;
    const h = formHuelle(f, teil.hoehe_mm);
    // Ohne Drehung zählt die Umrissbox (wie der Sidecar), mit Drehung die Hülle aus Ecken und Kreisscheiben
    const huelle: Huelle = hatDrehung(f.dreh3d) ? h : { box: h.box, punkte: boxEcken(h.box), scheiben: [] };
    const { R, t } = transformation(f.dreh3d, boxMitte(h.box));
    huellen.push({ R, t, h: huelle });
  }
  if (teil.profil?.length) {
    // Drehprofil: Zylinder um die senkrechte Achse bei (dreh_x_mm, dreh_y_mm) mit dem größten Radius
    const rmax = Math.max(...teil.profil.map((p) => p[0]));
    const zmax = Math.max(...teil.profil.map((p) => p[1]));
    const c: Vek = [teil.dreh_x_mm ?? 0, teil.dreh_y_mm ?? 0, 0];
    const box: Box3 = [c[0] - rmax, c[1] - rmax, 0, c[0] + rmax, c[1] + rmax, zmax];
    huellen.push({ R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0], h: { box, punkte: [], scheiben: [{ c, r: rmax }, { c: [c[0], c[1], zmax], r: rmax }] } });
  }
  if (!huellen.length) return null;
  let boxen = huellen.map(({ R, t, h }) => huelleTransformiert(R, t, h));
  if (hatDrehung(teil.dreh3d)) {
    const mitte = boxMitte(vereinigung(boxen)!);
    const { R: Rp, t: tp } = transformation(teil.dreh3d, mitte);
    boxen = huellen.map(({ R, t, h }) => {
      const gesamtR = matrixMal(Rp, R);
      const rt = matrixVek(Rp, t);
      return huelleTransformiert(gesamtR, [rt[0] + tp[0], rt[1] + tp[1], rt[2] + tp[2]], h);
    });
  }
  const b = vereinigung(boxen)!;
  return { breite: bereinigen(b[3] - b[0]), tiefe: bereinigen(b[4] - b[1]), hoehe: bereinigen(b[5] - b[2]) };
}

// ---------------------------------------------------------------- Kanten

export interface Kante {
  id: string;
  name: string;
  /** Anfangs- und Endpunkt in der aktuellen Lage */
  p: Vek;
  q: Vek;
}

function richtungsName(m: [number, number], mitte: [number, number]): string {
  const dx = m[0] - mitte[0];
  const dy = m[1] - mitte[1];
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? "rechts" : "links";
  return dy >= 0 ? "hinten" : "vorne";
}

/** Kanten einer Form (zum Drehen um eine Bauteilkante), in der aktuellen Lage der Form. */
export function kantenVon(form: Form, teilHoehe: number, praefix = ""): Kante[] {
  const huelle = formHuelle(form, teilHoehe);
  const mitte = boxMitte(huelle.box);
  const lage = (p: Vek) => punktDrehen(form.dreh3d, p, mitte);
  const [zb, zh] = zHoehen(form, teilHoehe);
  const keil = form.typ === "rechteck" ? form.keil_mm ?? 0 : 0;
  const roh: Array<{ id: string; name: string; p: Vek; q: Vek }> = [];
  if (form.typ === "kreis") {
    roh.push({ id: "achse", name: "Mittelachse (senkrecht)", p: [form.x, form.y, zb], q: [form.x, form.y, zb + zh] });
    roh.push({ id: "ux", name: "Mittellinie unten (x-Richtung)", p: [form.x - form.r, form.y, zb], q: [form.x + form.r, form.y, zb] });
    roh.push({ id: "uy", name: "Mittellinie unten (y-Richtung)", p: [form.x, form.y - form.r, zb], q: [form.x, form.y + form.r, zb] });
  } else {
    let ring: Punkt[];
    if (form.typ === "polygon") ring = form.punkte;
    else if (form.typ === "rechteck") {
      const w = rad(form.winkel ?? 0);
      const mx = form.x + form.b / 2;
      const my = form.y + form.t / 2;
      ring = ([[-form.b / 2, -form.t / 2], [form.b / 2, -form.t / 2], [form.b / 2, form.t / 2], [-form.b / 2, form.t / 2]] as Punkt[]).map(([ex, ey]) => [mx + ex * Math.cos(w) - ey * Math.sin(w), my + ex * Math.sin(w) + ey * Math.cos(w)] as Punkt);
    } else {
      const [bx0, by0, bx1, by1] = formBox2(form);
      ring = [[bx0, by0], [bx1, by0], [bx1, by1], [bx0, by1]];
    }
    const cx = ring.reduce((sum, q) => sum + q[0], 0) / ring.length;
    const cy = ring.reduce((sum, q) => sum + q[1], 0) / ring.length;
    // Beim Keil ist die hintere Oberkante um keil höher
    const oben = (q: Punkt) => zb + zh + (keil && q[1] > cy ? keil : 0);
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length];
      const zusatz = ring.length <= 4 ? richtungsName([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], [cx, cy]) : String(i + 1);
      const ecke = ring.length <= 4 ? `${a[1] >= cy ? "hinten" : "vorne"} ${a[0] >= cx ? "rechts" : "links"}` : String(i + 1);
      roh.push({ id: `u${i}`, name: `Unterkante ${zusatz}`, p: [a[0], a[1], zb], q: [b[0], b[1], zb] });
      roh.push({ id: `o${i}`, name: `Oberkante ${zusatz}`, p: [a[0], a[1], oben(a)], q: [b[0], b[1], oben(b)] });
      roh.push({ id: `s${i}`, name: `Senkrechte Kante ${ecke}`, p: [a[0], a[1], zb], q: [a[0], a[1], oben(a)] });
    });
  }
  return roh.map((k) => ({ id: `${praefix}${k.id}`, name: k.name, p: lage(k.p), q: lage(k.q) }));
}

/** Die zwölf Kanten einer Box (für das ganze Teil). */
export function boxKanten(b: Box3): Kante[] {
  const [x0, y0, z0, x1, y1, z1] = b;
  const k: Kante[] = [];
  const horizontal = (z: number, ebene: string) => {
    k.push({ id: `${ebene}-vorne`, name: `${ebene === "u" ? "Unterkante" : "Oberkante"} vorne`, p: [x0, y0, z], q: [x1, y0, z] });
    k.push({ id: `${ebene}-hinten`, name: `${ebene === "u" ? "Unterkante" : "Oberkante"} hinten`, p: [x0, y1, z], q: [x1, y1, z] });
    k.push({ id: `${ebene}-links`, name: `${ebene === "u" ? "Unterkante" : "Oberkante"} links`, p: [x0, y0, z], q: [x0, y1, z] });
    k.push({ id: `${ebene}-rechts`, name: `${ebene === "u" ? "Unterkante" : "Oberkante"} rechts`, p: [x1, y0, z], q: [x1, y1, z] });
  };
  horizontal(z0, "u");
  horizontal(z1, "o");
  for (const [x, y, n] of [[x0, y0, "vorne links"], [x1, y0, "vorne rechts"], [x0, y1, "hinten links"], [x1, y1, "hinten rechts"]] as Array<[number, number, string]>) {
    k.push({ id: `s-${n}`, name: `Senkrechte Kante ${n}`, p: [x, y, z0], q: [x, y, z1] });
  }
  return k;
}

// ---------------------------------------------------------------- Entwurf (Drehen-Werkzeug)

export type Ziel = { art: "formen"; indizes: number[] } | { art: "teil" };
export type Modus = "relativ" | "absolut";
export type AchsenWahl = "x" | "y" | "z" | "kante";

export interface Entwurf {
  ziel: Ziel;
  modus: Modus;
  /** Gewählte Drehachse (hebt sie im Gizmo hervor; bei „kante“ dreht nur w) */
  achse: AchsenWahl;
  x: number;
  y: number;
  z: number;
  /** Winkel um die gewählte Kante */
  w: number;
  drehpunkt: DrehpunktArt | "kante";
  /** Frei gewählter Drehpunkt (drehpunkt === "punkt") */
  p: Vek;
  /** Gewählte Kante: p ist die Mitte der Kante, r ihre Richtung (Länge = Kantenlänge) */
  kante?: { p: Vek; r: Vek };
}

export function leererEntwurf(ziel: Ziel): Entwurf {
  return { ziel, modus: "relativ", achse: "z", x: 0, y: 0, z: 0, w: 0, drehpunkt: "mitte", p: [0, 0, 0] };
}

/** Wirkt der Entwurf überhaupt (mindestens ein Winkel ungleich 0)? */
export function entwurfWirkt(e: Entwurf): boolean {
  return e.achse === "kante" && e.modus === "relativ" ? Math.abs(e.w) > EPS && Boolean(e.kante) : Math.abs(e.x) > EPS || Math.abs(e.y) > EPS || Math.abs(e.z) > EPS;
}

function aktuellWirksam(d: Dreh3d | undefined): boolean {
  return (d?.schritte ?? []).some((s) => (s.art === "achse" ? Math.abs(s.w) > EPS : [s.x, s.y, s.z].some((w) => Math.abs(w) > EPS)));
}

/** Drehpunkt (Welt) für die Anzeige im Gizmo; bei „mitte“ die Mitte der Auswahl in der aktuellen Lage. */
export function entwurfDrehpunkt(teil: Eigenteil, e: Entwurf): Vek {
  if (e.drehpunkt === "ursprung") return [0, 0, 0];
  if (e.drehpunkt === "punkt") return e.p;
  if (e.drehpunkt === "kante" && e.kante) return e.kante.p;
  const b = e.ziel.art === "teil" ? teilBox(teil) : auswahlBox(teil.formen, e.ziel.indizes, teil.hoehe_mm, e.modus === "relativ");
  return b ? boxMitte(b) : [0, 0, 0];
}

const runde = (v: number): number => bereinigen(v);
const rundeVek = (v: Vek): Vek => [runde(v[0]), runde(v[1]), runde(v[2])];

function anhaengen(d: Dreh3d | undefined, schritt: Schritt): Dreh3d {
  return { ...(d ?? { schritte: [] }), schritte: [...(d?.schritte ?? []), schritt].slice(-MAX_SCHRITTE) };
}

function ohneNullSchritte(d: Dreh3d): Dreh3d | undefined {
  return hatDrehung(d) ? d : undefined;
}

function mitDreh3d<T extends { dreh3d?: Dreh3d }>(objekt: T, d: Dreh3d | undefined): T {
  const kopie = { ...objekt };
  if (d) kopie.dreh3d = d;
  else delete kopie.dreh3d;
  return kopie;
}

/**
 * Wendet den Entwurf auf eine Kopie des Teils an. Dieselbe Funktion liefert die Vorschau (live) und die Bestätigung; es gibt
 * keine zweite Rechnung. Relativ hängt genau einen Schritt an, absolut ersetzt alle Schritte durch einen.
 */
export function entwurfAnwenden(teil: Eigenteil, e: Entwurf): Eigenteil {
  if (!entwurfWirkt(e)) return teil;
  const euler = (d: Dreh3d | undefined, punktModus: DrehpunktArt, p: Vek | undefined): Dreh3d => {
    const schritt: EulerSchritt = { art: "euler", x: runde(e.x), y: runde(e.y), z: runde(e.z), drehpunkt: punktModus, ...(punktModus === "punkt" ? { p: rundeVek(p!) } : {}) };
    return e.modus === "absolut" ? { schritte: [schritt], ...(d?.versatz ? { versatz: d.versatz } : {}) } : anhaengen(d, schritt);
  };
  const achse = (d: Dreh3d | undefined): Dreh3d => anhaengen(d, { art: "achse", w: runde(e.w), p: rundeVek(e.kante!.p), r: rundeVek(e.kante!.r) });
  const alsKante = e.achse === "kante" && e.modus === "relativ";

  if (e.ziel.art === "teil") {
    const aktuell = teil.dreh3d as Dreh3d | undefined;
    if (alsKante) return mitDreh3d(teil, achse(aktuell)) as Eigenteil;
    // Beim Teil rechnet der Sidecar „mitte“ aus der echten Box; die Anzeige im Gizmo schätzt sie aus den Formen
    const modus = e.drehpunkt === "kante" ? "punkt" : e.drehpunkt;
    const nutzeMitte = modus === "mitte" && (e.modus === "absolut" || !aktuellWirksam(aktuell));
    if (modus === "mitte" && !nutzeMitte) return mitDreh3d(teil, euler(aktuell, "punkt", entwurfDrehpunkt(teil, e))) as Eigenteil;
    return mitDreh3d(teil, euler(aktuell, modus, e.p)) as Eigenteil;
  }
  const menge = new Set(e.ziel.indizes);
  const einzeln = menge.size === 1;
  const gemeinsam = entwurfDrehpunkt(teil, e);
  return {
    ...teil,
    formen: teil.formen.map((f, i) => {
      if (!menge.has(i)) return f;
      const aktuell = f.dreh3d;
      if (alsKante) return mitDreh3d(f, achse(aktuell));
      const modus = e.drehpunkt === "kante" ? "punkt" : e.drehpunkt;
      if (modus === "mitte") {
        // Einzelne Form ohne frühere Drehung (oder absolut): Mitte der Form, vom Sidecar berechnet, folgt Maßänderungen.
        if (einzeln && (e.modus === "absolut" || !aktuellWirksam(aktuell))) return mitDreh3d(f, euler(aktuell, "mitte", undefined));
        // Sonst gilt ein fester Punkt: die gemeinsame Mitte der Auswahl (bei mehreren Formen immer derselbe Drehpunkt)
        const p: Vek = einzeln ? punktDrehen(aktuell, koerperMitte(f, teil.hoehe_mm), koerperMitte(f, teil.hoehe_mm)) : gemeinsam;
        return mitDreh3d(f, euler(aktuell, "punkt", p));
      }
      return mitDreh3d(f, euler(aktuell, modus, e.p));
    }),
  } as Eigenteil;
}

/** Zurücksetzen: entfernt die Drehung der Ziele ganz (Rückgängig stellt sie wieder her). */
export function drehungZuruecksetzen(teil: Eigenteil, ziel: Ziel): Eigenteil {
  if (ziel.art === "teil") return mitDreh3d(teil, undefined) as Eigenteil;
  const menge = new Set(ziel.indizes);
  return { ...teil, formen: teil.formen.map((f, i) => (menge.has(i) ? mitDreh3d(f, undefined) : f)) } as Eigenteil;
}

/** Globalen Versatz (nach der Drehung) absolut setzen. */
export function versatzSetzen(teil: Eigenteil, ziel: Ziel, v: Vek): Eigenteil {
  const setze = <T extends { dreh3d?: Dreh3d }>(objekt: T): T => {
    const d: Dreh3d = { schritte: objekt.dreh3d?.schritte ?? [], ...(v.some((c) => Math.abs(c) > EPS) ? { versatz: rundeVek(v) } : {}) };
    return mitDreh3d(objekt, ohneNullSchritte(d));
  };
  if (ziel.art === "teil") return setze(teil) as Eigenteil;
  const menge = new Set(ziel.indizes);
  return { ...teil, formen: teil.formen.map((f, i) => (menge.has(i) ? setze(f) : f)) } as Eigenteil;
}

/** Aktueller absoluter Zustand eines Ziels für die Anzeige: genau ein Euler-Schritt oder „zusammengesetzt“. */
export function absoluterZustand(d: Dreh3d | undefined): { art: "keine" } | { art: "einfach"; x: number; y: number; z: number; drehpunkt: DrehpunktArt; p?: Vek } | { art: "zusammengesetzt"; schritte: number } {
  const wirksam = (d?.schritte ?? []).filter((s) => (s.art === "achse" ? Math.abs(s.w) > EPS : [s.x, s.y, s.z].some((w) => Math.abs(w) > EPS)));
  if (!wirksam.length) return { art: "keine" };
  if (wirksam.length === 1 && wirksam[0].art === "euler") {
    const s = wirksam[0];
    return { art: "einfach", x: s.x, y: s.y, z: s.z, drehpunkt: s.drehpunkt, p: s.p };
  }
  return { art: "zusammengesetzt", schritte: wirksam.length };
}

/** Löcher (Formen mit loch), die innerhalb der Umrissbox einer gewählten Form liegen und sie schneiden. */
export function zugehoerigeLoecher(formen: Form[], indizes: number[], teilHoehe: number): number[] {
  const koerper = indizes.filter((i) => formen[i] && !formen[i].loch);
  const boxen = koerper.map((i) => formBox3d(formen[i], teilHoehe));
  const treffer: number[] = [];
  formen.forEach((f, i) => {
    if (!f.loch || indizes.includes(i)) return;
    const [x0, y0, x1, y1] = formBox2(f);
    const innen = boxen.some((b) => x0 >= b[0] - EPS && y0 >= b[1] - EPS && x1 <= b[3] + EPS && y1 <= b[4] + EPS);
    if (innen) treffer.push(i);
  });
  return treffer;
}

/** Zeiger-Winkel für das Gizmo: Winkel (Grad) des Punkts q um die Achse durch c mit Richtung n (Einheitsvektor), gemessen von u aus. */
export function winkelUmAchse(q: Vek, c: Vek, n: Vek, u: Vek): number {
  const d: Vek = [q[0] - c[0], q[1] - c[1], q[2] - c[2]];
  const v: Vek = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  const a = d[0] * u[0] + d[1] * u[1] + d[2] * u[2];
  const b = d[0] * v[0] + d[1] * v[1] + d[2] * v[2];
  return (Math.atan2(b, a) * 180) / Math.PI;
}

/** Winkeldifferenz in (−180, 180], damit das Ziehen über die ±180°-Grenze nicht springt. */
export function winkelDifferenz(neu: number, alt: number): number {
  let d = (neu - alt) % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
}

