/**
 * Direkt auf einer ebenen Körperfläche zeichnen.
 *
 * Die Fläche liegt im Modellraum des Teils: vor der 3D-Drehung des ganzen Teils
 * und vor der Platzierung. u, v und die nach außen zeigende Normale sind
 * rechtshändig (u × v = Normale). Hinzufügen extrudiert entlang der Normalen,
 * Ausschneiden entgegen der Normalen; „umkehren“ dreht die Richtung um.
 * Die Rechnung hier ist dieselbe wie in sidecar/flaeche.py. Die Körper baut FreeCAD.
 */
import { MASS_MIN_MM } from "./masspruefung";
import { transformation, type Dreh3d, type Matrix, type Vek } from "./drehung";
import { hatDrehung } from "./dreh3d";
import { einrasten, polygonSelbstschnitt, type FangHalt, type Punkt } from "./zeichnen";

export type V3 = [number, number, number];

export interface FlaechenEbene {
  ursprung: V3;
  normal: V3;
  u: V3;
  v: V3;
}

export type FlaechenKontur =
  | { typ: "rechteck"; x: number; y: number; b: number; t: number }
  | { typ: "kreis"; x: number; y: number; r: number }
  | { typ: "polygon"; punkte: Punkt[] };

export interface FlaechenFeature {
  id: string;
  name?: string;
  operation: "hinzufuegen" | "ausschneiden";
  tiefe_mm: number;
  umkehren?: boolean;
  ebene: FlaechenEbene;
  kontur: FlaechenKontur;
  aktiv?: boolean;
  formbezug?: import("./flaechenbezug").FlaechenFormbezug;
}

export interface FlaechenEntwurf {
  werkzeug: "rechteck" | "kreis" | "polygon";
  rechteck: { x: number; y: number; b: number; t: number } | null;
  kreis: { x: number; y: number; r: number } | null;
  polygon: Punkt[];
  polygonGeschlossen: boolean;
  operation: "hinzufuegen" | "ausschneiden";
  tiefe_mm: number;
  durchgehend: boolean;
  umkehren: boolean;
}

export interface PlanareFlaeche {
  teilId: string;
  ebene: FlaechenEbene;
  /** Dreiecksindizes im Vorschaunetz (Koordinaten der Vorschau, nach Platzierung). */
  dreiecke: number[];
  umriss: Punkt[];
  fang: Punkt[];
  /** Kanten der Fläche in UV, für das Einrasten auf der Kante. */
  kanten: Array<[Punkt, Punkt]>;
  mitte: V3;
  netzMitte: V3;
  netzNormal: V3;
  netzOben: V3;
}

export interface LageKontext {
  dz: number;
  cx: number;
  cy: number;
  gd: number;
  gx: number;
  gy: number;
  gz: number;
  drehMitte: V3;
  dreh3d?: Dreh3d | null;
}

/** Bedienung: Ein Zug mit der Maus unter dieser Größe gilt als Klick. Hat nichts mit der geometrischen Mindestgrenze (MASS_MIN_MM) zu tun, die für Eingaben und Konturen gilt. */
const ZUG_MIN_MM = 0.4;
const COS_WACHSEN = Math.cos((2 * Math.PI) / 180);
const ABSTAND_WACHSEN = 0.08;

export function leererEntwurf(): FlaechenEntwurf {
  return {
    werkzeug: "rechteck",
    rechteck: null,
    kreis: null,
    polygon: [],
    polygonGeschlossen: false,
    operation: "ausschneiden",
    tiefe_mm: 5,
    durchgehend: false,
    umkehren: false,
  };
}

export function laenge(v: V3): number {
  return Math.hypot(v[0], v[1], v[2]);
}

export function normiert(v: V3): V3 {
  const l = laenge(v);
  if (l < 1e-9) return [0, 0, 0];
  return [v[0] / l, v[1] / l, v[2] / l];
}

export function kreuz(a: V3, b: V3): V3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

export function skalar(a: V3, b: V3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function add(a: V3, b: V3): V3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function sub(a: V3, b: V3): V3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function mal(v: V3, s: number): V3 {
  return [v[0] * s, v[1] * s, v[2] * s];
}

/** Rechtshändige Achsen. u liegt möglichst waagerecht, v = n × u. */
export function basisAusNormal(normal: V3, bezug?: V3): { u: V3; v: V3; n: V3 } {
  const n = normiert(normal);
  let hilf: V3 = bezug ?? (Math.abs(n[2]) > 0.99 ? [1, 0, 0] : [0, 0, 1]);
  let u = kreuz(hilf, n);
  if (laenge(u) < 1e-6) {
    hilf = [0, 1, 0];
    u = kreuz(hilf, n);
  }
  u = normiert(u);
  const v = normiert(kreuz(n, u));
  return { u, v, n };
}

export function punktVonUv(ebene: FlaechenEbene, u: number, v: number): V3 {
  return add(ebene.ursprung, add(mal(ebene.u, u), mal(ebene.v, v)));
}

export function uvVonPunkt(ebene: FlaechenEbene, p: V3): Punkt {
  const d = sub(p, ebene.ursprung);
  return [skalar(d, ebene.u), skalar(d, ebene.v)];
}

export function richtungFeature(feature: Pick<FlaechenFeature, "ebene" | "operation" | "umkehren">): V3 {
  const nachAussen = (feature.operation === "hinzufuegen") !== Boolean(feature.umkehren);
  return nachAussen ? feature.ebene.normal : mal(feature.ebene.normal, -1);
}

function matrixTransponiert(m: Matrix, v: Vek): V3 {
  return [
    m[0][0] * v[0] + m[1][0] * v[1] + m[2][0] * v[2],
    m[0][1] * v[0] + m[1][1] * v[1] + m[2][1] * v[2],
    m[0][2] * v[0] + m[1][2] * v[1] + m[2][2] * v[2],
  ];
}

export function inversPunkt(dreh3d: Dreh3d | null | undefined, p: V3, mitte: V3): V3 {
  if (!hatDrehung(dreh3d)) return [p[0], p[1], p[2]];
  const { R, t } = transformation(dreh3d, mitte);
  return matrixTransponiert(R, [p[0] - t[0], p[1] - t[1], p[2] - t[2]]);
}

export function inversRichtung(dreh3d: Dreh3d | null | undefined, v: V3, mitte: V3): V3 {
  if (!hatDrehung(dreh3d)) return normiert(v);
  const { R } = transformation(dreh3d, mitte);
  return normiert(matrixTransponiert(R, v));
}

function drucklageNachModell(p: V3, lage: LageKontext): V3 {
  return inversPunkt(lage.dreh3d, [p[0], p[1], p[2] - lage.dz], lage.drehMitte);
}

function dreheZ(p: V3, cx: number, cy: number, grad: number): V3 {
  if (Math.abs(grad) < 1e-9) return p;
  const w = (grad * Math.PI) / 180;
  const c = Math.cos(w);
  const s = Math.sin(w);
  const x = p[0] - cx;
  const y = p[1] - cy;
  return [cx + x * c - y * s, cy + x * s + y * c, p[2]];
}

function dreheZRichtung(v: V3, grad: number): V3 {
  if (Math.abs(grad) < 1e-9) return v;
  const w = (grad * Math.PI) / 180;
  const c = Math.cos(w);
  const s = Math.sin(w);
  return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]];
}

/** Modellraum (vor Drehung und Platzierung) → Koordinaten des Vorschaunetzes. */
export function modellNachNetz(p: V3, lage: LageKontext): V3 {
  let q: V3 = p;
  if (hatDrehung(lage.dreh3d)) {
    const { R, t } = transformation(lage.dreh3d, lage.drehMitte);
    const r = [R[0][0] * p[0] + R[0][1] * p[1] + R[0][2] * p[2], R[1][0] * p[0] + R[1][1] * p[1] + R[1][2] * p[2], R[2][0] * p[0] + R[2][1] * p[1] + R[2][2] * p[2]];
    q = [r[0] + t[0], r[1] + t[1], r[2] + t[2]];
  }
  q = [q[0], q[1], q[2] + lage.dz];
  q = dreheZ(q, lage.cx, lage.cy, lage.gd);
  return [q[0] + lage.gx, q[1] + lage.gy, q[2] + lage.gz];
}

export function richtungNachNetz(v: V3, lage: LageKontext): V3 {
  let q = v;
  if (hatDrehung(lage.dreh3d)) {
    const { R } = transformation(lage.dreh3d, lage.drehMitte);
    q = [R[0][0] * v[0] + R[0][1] * v[1] + R[0][2] * v[2], R[1][0] * v[0] + R[1][1] * v[1] + R[1][2] * v[2], R[2][0] * v[0] + R[2][1] * v[1] + R[2][2] * v[2]];
  }
  return normiert(dreheZRichtung(q, lage.gd));
}

/** Vorschaunetz → Modellraum. */
export function netzNachModell(p: V3, lage: LageKontext): V3 {
  let q: V3 = [p[0] - lage.gx, p[1] - lage.gy, p[2] - lage.gz];
  q = dreheZ(q, lage.cx, lage.cy, -lage.gd);
  q = [q[0], q[1], q[2] - lage.dz];
  return inversPunkt(lage.dreh3d, q, lage.drehMitte);
}

export function richtungNachModell(v: V3, lage: LageKontext): V3 {
  const ohnePlatz = dreheZRichtung(v, -lage.gd);
  return inversRichtung(lage.dreh3d, ohnePlatz, lage.drehMitte);
}

function ecke(punkte: ArrayLike<number>, index: number): V3 {
  return [punkte[index * 3], punkte[index * 3 + 1], punkte[index * 3 + 2]];
}

function dreieckNormal(punkte: ArrayLike<number>, a: number, b: number, c: number): V3 | null {
  const n = kreuz(sub(ecke(punkte, b), ecke(punkte, a)), sub(ecke(punkte, c), ecke(punkte, a)));
  if (laenge(n) < 1e-10) return null;
  return normiert(n);
}

export interface FlaechenGruppe {
  planar: boolean;
  meldung?: string;
  dreiecke: number[];
  normal: V3;
  ursprung: V3;
}

/**
 * Fasst koplanare Dreiecke um das getroffene Dreieck zu einer ebenen Fläche zusammen.
 * Gewölbte Stellen (Zylinder, Kugel) bleiben markiert und werden nicht als Fläche angeboten.
 */
export function flaecheGruppieren(punkte: ArrayLike<number>, dreiecke: ArrayLike<number>, start: number): FlaechenGruppe {
  const nTri = Math.floor(dreiecke.length / 3);
  const leer: FlaechenGruppe = { planar: false, meldung: "Diese Stelle gehört zu keiner Fläche.", dreiecke: [], normal: [0, 0, 1], ursprung: [0, 0, 0] };
  if (start < 0 || start >= nTri) return leer;
  const ia = dreiecke[start * 3];
  const ib = dreiecke[start * 3 + 1];
  const ic = dreiecke[start * 3 + 2];
  const referenz = dreieckNormal(punkte, ia, ib, ic);
  if (!referenz) return { ...leer, meldung: "Das getroffene Dreieck ist entartet." };
  const ursprung0 = ecke(punkte, ia);

  const kanten = new Map<string, number[]>();
  const schluessel = (p: number, q: number) => (p < q ? `${p}:${q}` : `${q}:${p}`);
  for (let t = 0; t < nTri; t++) {
    const a = dreiecke[t * 3];
    const b = dreiecke[t * 3 + 1];
    const c = dreiecke[t * 3 + 2];
    for (const [p, q] of [[a, b], [b, c], [c, a]] as const) {
      const k = schluessel(p, q);
      const liste = kanten.get(k);
      if (liste) liste.push(t);
      else kanten.set(k, [t]);
    }
  }

  const drin = new Set<number>([start]);
  const warteschlange = [start];
  while (warteschlange.length) {
    const t = warteschlange.pop()!;
    const a = dreiecke[t * 3];
    const b = dreiecke[t * 3 + 1];
    const c = dreiecke[t * 3 + 2];
    for (const [p, q] of [[a, b], [b, c], [c, a]] as const) {
      const nachbarn = kanten.get(schluessel(p, q)) ?? [];
      for (const nachbar of nachbarn) {
        if (drin.has(nachbar)) continue;
        const na = dreiecke[nachbar * 3];
        const nb = dreiecke[nachbar * 3 + 1];
        const nc = dreiecke[nachbar * 3 + 2];
        const nn = dreieckNormal(punkte, na, nb, nc);
        if (!nn || skalar(nn, referenz) < COS_WACHSEN) continue;
        const zuWeit = [na, nb, nc].some((idx) => Math.abs(skalar(sub(ecke(punkte, idx), ursprung0), referenz)) > ABSTAND_WACHSEN);
        if (zuWeit) continue;
        drin.add(nachbar);
        warteschlange.push(nachbar);
      }
    }
  }

  let sx = 0;
  let sy = 0;
  let sz = 0;
  let nx = 0;
  let ny = 0;
  let nz = 0;
  const gesehen = new Set<number>();
  let maxAbstand = 0;
  for (const t of drin) {
    const a = dreiecke[t * 3];
    const b = dreiecke[t * 3 + 1];
    const c = dreiecke[t * 3 + 2];
    const nn = dreieckNormal(punkte, a, b, c);
    if (nn) {
      nx += nn[0];
      ny += nn[1];
      nz += nn[2];
    }
    for (const idx of [a, b, c]) {
      if (gesehen.has(idx)) continue;
      gesehen.add(idx);
      const p = ecke(punkte, idx);
      sx += p[0];
      sy += p[1];
      sz += p[2];
    }
  }
  const anzahl = Math.max(1, gesehen.size);
  const ursprung: V3 = [sx / anzahl, sy / anzahl, sz / anzahl];
  const normal = normiert([nx, ny, nz]);
  for (const idx of gesehen) {
    maxAbstand = Math.max(maxAbstand, Math.abs(skalar(sub(ecke(punkte, idx), ursprung), normal)));
  }

  let glatt = 0;
  let scharf = 0;
  const rand = new Set<string>();
  for (const t of drin) {
    const a = dreiecke[t * 3];
    const b = dreiecke[t * 3 + 1];
    const c = dreiecke[t * 3 + 2];
    for (const [p, q] of [[a, b], [b, c], [c, a]] as const) {
      const k = schluessel(p, q);
      const nachbarn = (kanten.get(k) ?? []).filter((ander) => ander !== t);
      const draussen = nachbarn.filter((ander) => !drin.has(ander));
      if (draussen.length === 0 && nachbarn.length > 0) continue;
      if (rand.has(k)) continue;
      rand.add(k);
      if (draussen.length === 0) continue;
      const ander = draussen[0];
      const nn = dreieckNormal(punkte, dreiecke[ander * 3], dreiecke[ander * 3 + 1], dreiecke[ander * 3 + 2]);
      if (!nn) continue;
      const cos = skalar(nn, normal);
      if (cos > Math.cos((35 * Math.PI) / 180)) glatt += 1;
      else scharf += 1;
    }
  }

  // Scharfe Kanten begrenzen eine ebene Fläche. Überwiegen sanfte Nachbarn (Zylinder, Kugel, Verrundung),
  // ist die Stelle in dieser Version keine Zeichenfläche.
  const gewoelbt = maxAbstand > 0.12 || (glatt >= 2 && glatt >= scharf);
  if (gewoelbt) {
    return {
      planar: false,
      meldung: "Gewölbte Flächen werden in dieser Version nicht unterstützt. Bitte eine ebene Fläche wählen.",
      dreiecke: [...drin],
      normal,
      ursprung,
    };
  }
  return { planar: true, dreiecke: [...drin], normal, ursprung };
}

/** Randkanten einer ausgewählten Dreiecksmenge, als Indexpaare. */
export function randKanten(dreiecke: ArrayLike<number>, gewaehlt: ReadonlySet<number>): Array<[number, number]> {
  const zaehler = new Map<string, { a: number; b: number; n: number }>();
  const schluessel = (p: number, q: number) => (p < q ? `${p}:${q}` : `${q}:${p}`);
  gewaehlt.forEach((t) => {
    const a = dreiecke[t * 3];
    const b = dreiecke[t * 3 + 1];
    const c = dreiecke[t * 3 + 2];
    for (const [p, q] of [[a, b], [b, c], [c, a]] as const) {
      const k = schluessel(p, q);
      const eintrag = zaehler.get(k);
      if (eintrag) eintrag.n += 1;
      else zaehler.set(k, { a: p, b: q, n: 1 });
    }
  });
  const rand: Array<[number, number]> = [];
  zaehler.forEach((eintrag) => {
    if (eintrag.n === 1) rand.push([eintrag.a, eintrag.b]);
  });
  return rand;
}

/** Ordnet Randkanten zu einer oder mehreren geschlossenen Punktfolgen in UV. */
export function umrissAusKanten(kanten: Array<[Punkt, Punkt]>, tol = 0.05): Punkt[] {
  if (!kanten.length) return [];
  const rest = kanten.map((k) => [k[0], k[1]] as [Punkt, Punkt]);
  const nah = (a: Punkt, b: Punkt) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= tol;
  let beste: Punkt[] = [];
  while (rest.length) {
    const erste = rest.pop()!;
    const kette: Punkt[] = [erste[0], erste[1]];
    let fortschritt = true;
    while (fortschritt && !nah(kette[0], kette[kette.length - 1])) {
      fortschritt = false;
      for (let i = 0; i < rest.length; i++) {
        const [a, b] = rest[i];
        const ende = kette[kette.length - 1];
        if (nah(ende, a)) {
          kette.push(b);
          rest.splice(i, 1);
          fortschritt = true;
          break;
        }
        if (nah(ende, b)) {
          kette.push(a);
          rest.splice(i, 1);
          fortschritt = true;
          break;
        }
      }
    }
    if (kette.length > beste.length) beste = kette;
  }
  if (beste.length > 1 && Math.hypot(beste[0][0] - beste[beste.length - 1][0], beste[0][1] - beste[beste.length - 1][1]) <= tol) {
    beste = beste.slice(0, -1);
  }
  return beste;
}

export function flaecheAusNetz(
  punkte: ArrayLike<number>,
  dreiecke: ArrayLike<number>,
  start: number,
  lage: LageKontext,
  teilId: string,
  kanten: Array<{ p1?: number[]; p2?: number[] }> = [],
): PlanareFlaeche | { gebogen: true; meldung: string } {
  const gruppe = flaecheGruppieren(punkte, dreiecke, start);
  if (!gruppe.planar) return { gebogen: true, meldung: gruppe.meldung ?? "Diese Fläche wird nicht unterstützt." };
  const ursprung = netzNachModell(gruppe.ursprung, lage);
  const normal = richtungNachModell(gruppe.normal, lage);
  const { u, v, n } = basisAusNormal(normal);
  const ebene: FlaechenEbene = { ursprung, normal: n, u, v };
  const gewaehlt = new Set(gruppe.dreiecke);
  const kantenIdx = randKanten(dreiecke, gewaehlt);
  const kantenUv: Array<[Punkt, Punkt]> = kantenIdx.map(([a, b]) => [
    uvVonPunkt(ebene, netzNachModell(ecke(punkte, a), lage)),
    uvVonPunkt(ebene, netzNachModell(ecke(punkte, b), lage)),
  ]);
  const umriss = umrissAusKanten(kantenUv);
  const fang: Punkt[] = [];
  for (const [a, b] of kantenUv) {
    fang.push(a, b, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  }
  for (const kante of kanten) {
    if (!kante.p1 || !kante.p2 || kante.p1.length < 3 || kante.p2.length < 3) continue;
    const p1 = drucklageNachModell([kante.p1[0], kante.p1[1], kante.p1[2]], lage);
    const p2 = drucklageNachModell([kante.p2[0], kante.p2[1], kante.p2[2]], lage);
    const d1 = Math.abs(skalar(sub(p1, ursprung), n));
    const d2 = Math.abs(skalar(sub(p2, ursprung), n));
    if (d1 > 0.35 || d2 > 0.35) continue;
    const a = uvVonPunkt(ebene, p1);
    const b = uvVonPunkt(ebene, p2);
    kantenUv.push([a, b]);
    fang.push(a, b, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  }
  const netzNormal = richtungNachNetz(n, lage);
  const netzOben = richtungNachNetz(v, lage);
  return {
    teilId,
    ebene,
    dreiecke: gruppe.dreiecke,
    umriss,
    fang,
    kanten: kantenUv,
    mitte: ursprung,
    netzMitte: gruppe.ursprung,
    netzNormal,
    netzOben,
  };
}

export interface FangZiel {
  uv: Punkt;
  art: "ecke" | "kantenmitte" | "kante";
  kante?: [Punkt, Punkt];
}

/** Rastet einen Punkt auf Ecken, Kanten und Kantenmitten der Fläche ein und nutzt die Achsenflucht von `einrasten`. */
export function fangAufEbene(roh: Punkt, ziele: FangZiel[], schwelle: number, raster: number, halt?: FangHalt): { punkt: Punkt; art: string | null; halt: FangHalt } {
  const ecken = ziele.filter((z) => z.art === "ecke" || z.art === "kantenmitte").map((z) => z.uv);
  const achse = einrasten(
    [raster > 0 ? Math.round(roh[0] / raster) * raster : roh[0], raster > 0 ? Math.round(roh[1] / raster) * raster : roh[1]],
    ecken,
    schwelle,
    halt,
  );
  let bestePunkt: Punkt | null = null;
  let besteArt = "";
  let besteAbstand = Infinity;
  const pruefe = (p: Punkt, art: string) => {
    const abstand = Math.hypot(p[0] - roh[0], p[1] - roh[1]);
    if (abstand <= schwelle && abstand < besteAbstand) {
      bestePunkt = p;
      besteArt = art;
      besteAbstand = abstand;
    }
  };
  for (const ziel of ziele) {
    if (ziel.art === "kante" && ziel.kante) {
      const [a, b] = ziel.kante;
      const abx = b[0] - a[0];
      const aby = b[1] - a[1];
      const lang2 = abx * abx + aby * aby;
      if (lang2 < 1e-9) continue;
      let t = ((roh[0] - a[0]) * abx + (roh[1] - a[1]) * aby) / lang2;
      t = Math.max(0, Math.min(1, t));
      pruefe([a[0] + abx * t, a[1] + aby * t], "kante");
    } else {
      pruefe(ziel.uv, ziel.art);
    }
  }
  if (bestePunkt && besteAbstand + 1e-6 < Math.hypot(achse.punkt[0] - roh[0], achse.punkt[1] - roh[1])) {
    return { punkt: [runde(bestePunkt[0]), runde(bestePunkt[1])], art: besteArt, halt: {} };
  }
  const art = achse.fangX !== undefined || achse.fangY !== undefined ? "flucht" : raster > 0 ? "raster" : null;
  return { punkt: [runde(achse.punkt[0]), runde(achse.punkt[1])], art, halt: { x: achse.fangX, y: achse.fangY } };
}

export function fangZieleDerFlaeche(flaeche: Pick<PlanareFlaeche, "fang" | "kanten">): FangZiel[] {
  const ziele: FangZiel[] = [];
  const gesehen = new Set<string>();
  for (const p of flaeche.fang) {
    const key = `${p[0].toFixed(3)}:${p[1].toFixed(3)}`;
    if (gesehen.has(key)) continue;
    gesehen.add(key);
    const istMitte = flaeche.kanten.some(([a, b]) => Math.hypot((a[0] + b[0]) / 2 - p[0], (a[1] + b[1]) / 2 - p[1]) < 1e-3);
    ziele.push({ uv: p, art: istMitte ? "kantenmitte" : "ecke" });
  }
  for (const kante of flaeche.kanten) ziele.push({ uv: kante[0], art: "kante", kante });
  return ziele;
}

/** Koordinatenraster 0,001 mm für Positionen (Mausfang); Maße und Richtungsvektoren dagegen mit `rundeFein`. */
function runde(v: number): number {
  return Math.round(v * 1000) / 1000 + 0;
}

/** Rundet nur Gleitkommarauschen (9 Stellen): Maße und Richtungsvektoren bleiben so, wie sie eingegeben wurden. */
function rundeFein(v: number): number {
  return Math.round(v * 1e9) / 1e9 + 0;
}

export function rechteckAusZug(a: Punkt, b: Punkt): { x: number; y: number; b: number; t: number } | null {
  const x = Math.min(a[0], b[0]);
  const y = Math.min(a[1], b[1]);
  const breite = Math.abs(b[0] - a[0]);
  const hoehe = Math.abs(b[1] - a[1]);
  if (breite < ZUG_MIN_MM || hoehe < ZUG_MIN_MM) return null;
  return { x: runde(x), y: runde(y), b: rundeFein(breite), t: rundeFein(hoehe) };
}

export function kreisAusZug(mitte: Punkt, rand: Punkt): { x: number; y: number; r: number } | null {
  const r = Math.hypot(rand[0] - mitte[0], rand[1] - mitte[1]);
  if (r * 2 < ZUG_MIN_MM) return null;
  return { x: runde(mitte[0]), y: runde(mitte[1]), r: rundeFein(r) };
}

export function konturAusEntwurf(entwurf: FlaechenEntwurf): FlaechenKontur | null {
  if (entwurf.werkzeug === "rechteck" && entwurf.rechteck && entwurf.rechteck.b >= MASS_MIN_MM && entwurf.rechteck.t >= MASS_MIN_MM) {
    return { typ: "rechteck", ...entwurf.rechteck };
  }
  if (entwurf.werkzeug === "kreis" && entwurf.kreis && entwurf.kreis.r * 2 >= MASS_MIN_MM) {
    return { typ: "kreis", ...entwurf.kreis };
  }
  if (entwurf.werkzeug === "polygon" && entwurf.polygonGeschlossen && entwurf.polygon.length >= 3) {
    return { typ: "polygon", punkte: entwurf.polygon.map(([x, y]) => [runde(x), runde(y)] as Punkt) };
  }
  return null;
}

export function entwurfFehler(entwurf: FlaechenEntwurf): string {
  const kontur = konturAusEntwurf(entwurf);
  if (!kontur) {
    if (entwurf.werkzeug === "polygon" && entwurf.polygon.length > 0 && !entwurf.polygonGeschlossen) {
      return "Die Kontur ist noch nicht geschlossen.";
    }
    return "Zuerst eine geschlossene Kontur zeichnen oder die Maße eingeben.";
  }
  if (kontur.typ === "polygon" && polygonSelbstschnitt(kontur.punkte)) return "Die Kontur schneidet sich selbst.";
  if (entwurf.operation === "hinzufuegen" && entwurf.tiefe_mm < MASS_MIN_MM) return `Die Höhe muss mindestens ${String(MASS_MIN_MM).replace(".", ",")} mm sein.`;
  if (entwurf.operation === "ausschneiden" && !entwurf.durchgehend && (entwurf.tiefe_mm <= 0 || entwurf.tiefe_mm < MASS_MIN_MM)) {
    return `Die Tiefe muss mindestens ${String(MASS_MIN_MM).replace(".", ",")} mm sein oder der Ausschnitt ist durchgehend.`;
  }
  return "";
}

export function featureAusEntwurf(flaeche: PlanareFlaeche, entwurf: FlaechenEntwurf, id: string, name: string): FlaechenFeature | null {
  const kontur = konturAusEntwurf(entwurf);
  if (!kontur || entwurfFehler(entwurf)) return null;
  return {
    id,
    name,
    operation: entwurf.operation,
    tiefe_mm: entwurf.operation === "ausschneiden" && entwurf.durchgehend ? 0 : rundeFein(entwurf.tiefe_mm),
    ...(entwurf.umkehren ? { umkehren: true } : {}),
    ebene: {
      ursprung: flaeche.ebene.ursprung.map(runde) as V3,
      normal: flaeche.ebene.normal.map((v) => rundeFein(v)) as V3,
      u: flaeche.ebene.u.map((v) => rundeFein(v)) as V3,
      v: flaeche.ebene.v.map((v) => rundeFein(v)) as V3,
    },
    kontur,
  };
}

export function featureName(operation: "hinzufuegen" | "ausschneiden", kontur: FlaechenKontur, index: number): string {
  if (kontur.typ === "kreis") return operation === "ausschneiden" ? `Bohrung auf Fläche ${index}` : `Zapfen auf Fläche ${index}`;
  return operation === "ausschneiden" ? `Tasche auf Fläche ${index}` : `Aufbau auf Fläche ${index}`;
}

/** Dreieckspunkte des Werkzeugs im Vorschaunetz, für die Live-Anzeige. Kein Ersatz für die FreeCAD-Geometrie. */
export function vorschauDreiecke(feature: FlaechenFeature, lage: LageKontext, segmente = 24): number[] {
  const tiefe = feature.operation === "ausschneiden" && feature.tiefe_mm <= 0 ? 20 : Math.max(feature.tiefe_mm, MASS_MIN_MM);
  const richtung = richtungFeature(feature);
  const kontur = feature.kontur;
  let boden: V3[] = [];
  if (kontur.typ === "kreis") {
    for (let i = 0; i < segmente; i++) {
      const w = (i / segmente) * Math.PI * 2;
      boden.push(punktVonUv(feature.ebene, kontur.x + kontur.r * Math.cos(w), kontur.y + kontur.r * Math.sin(w)));
    }
  } else if (kontur.typ === "rechteck") {
    const { x, y, b, t } = kontur;
    boden = [punktVonUv(feature.ebene, x, y), punktVonUv(feature.ebene, x + b, y), punktVonUv(feature.ebene, x + b, y + t), punktVonUv(feature.ebene, x, y + t)];
  } else {
    boden = kontur.punkte.map(([u, v]) => punktVonUv(feature.ebene, u, v));
  }
  const deckel = boden.map((p) => add(p, mal(richtung, tiefe)));
  const alle = [...boden, ...deckel].map((p) => modellNachNetz(p, lage));
  const n = boden.length;
  const dreiecke: number[] = [];
  const push = (a: V3, b: V3, c: V3) => {
    dreiecke.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };
  for (let i = 1; i < n - 1; i++) {
    push(alle[0], alle[i], alle[i + 1]);
    push(alle[n], alle[n + i + 1], alle[n + i]);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    push(alle[i], alle[j], alle[n + j]);
    push(alle[i], alle[n + j], alle[n + i]);
  }
  return dreiecke;
}

/** Strahl (Ursprung, Richtung) gegen die Ebene. Liefert den UV-Punkt im Modellraum. */
export function strahlAufEbene(ursprung: V3, richtung: V3, ebene: FlaechenEbene): Punkt | null {
  const nenner = skalar(richtung, ebene.normal);
  if (Math.abs(nenner) < 1e-8) return null;
  const t = skalar(sub(ebene.ursprung, ursprung), ebene.normal) / nenner;
  if (t < 0) return null;
  return uvVonPunkt(ebene, add(ursprung, mal(richtung, t)));
}
