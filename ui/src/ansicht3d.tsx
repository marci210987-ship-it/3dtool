import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatMm, MASS_MIN_MM } from "./masspruefung";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { api } from "./api";
import { AnsichtenWuerfel } from "./AnsichtenWuerfel";
import { empfehlung, type Empfehlung } from "./ausrichtung";
import { drehungEuler, matrixMal, quaderWeltEcken, transformation, winkelDifferenz, winkelUmAchse } from "./drehung";
import { bereichModell, schnittEbene, schnittPosition, szeneZuModell, type Achse, type Vek } from "./schnitt";
import { ergebnisEntfernen, gleicheMessnetze, koerperPick, merkmalWaehlen, messungLoeschen, messungZuruecksetzen, modusBeenden, modusUmschalten, neueMessung, zustandAnfang, type MessZustand } from "./messen_kern";
import { leereGruppe, messHover, pickAusHit, zeichneMessungen } from "./messen_darstellung";
import { MessenAktionen, MessenBericht, MessenKnopf } from "./messen_panel";
import { snapToleranzMm, type Box3D } from "./snap3d";
import { berechneEinrasten, koerperAusTeil, merkmaleAusBox, type FangZustand, type SnapKoerper } from "./einrasten_kern";
import type { AusrichtVorschau } from "./ausrichten_kern";
import {
  entwurfFehler,
  fangAufEbene,
  fangZieleDerFlaeche,
  featureAusEntwurf,
  flaecheAusNetz,
  kreisAusZug,
  modellNachNetz,
  netzNachModell,
  rechteckAusZug,
  richtungNachNetz,
  uvVonPunkt,
  vorschauDreiecke,
  type FlaechenEntwurf,
  type LageKontext,
  type PlanareFlaeche,
} from "./flaeche";
import { aussenBox, bereinigen, bereinigenFein, formAnzeigename, formBox, formHatDrehachse, gesamthoehe, meshStlBox, MIN_MM, teilWeltBox, type Eigenteil, type FlaechenSkizze, type Form, type KantenSignatur, type MassFeld, type Punkt } from "./zeichnen";

export interface NetzKante {
  id: string;
  typ: "gerade" | "kreis" | "bogen" | "sonstige";
  mitte: [number, number, number];
  rel_mitte?: [number, number, number];
  flaechen_normalen?: [number, number, number][];
  p1?: [number, number, number];
  p2?: [number, number, number];
  richtung?: [number, number, number];
  laenge?: number;
  punkte?: [number, number, number][];
}

export interface Netz {
  teil: string;
  name: string;
  punkte: number[];
  dreiecke: number[];
  bbox_mm: number[];
  volumen_mm3: number;
  kanten?: NetzKante[];
  /** Verschiebung der Drucklage in z (das Teil wird mit dem tiefsten Punkt auf z = 0 gebaut) */
  versatz_z_mm?: number;
  /** Lage des Teils: Zeichenkoordinaten → Szene (Drucklage, globale Drehung um die Mitte, globale Verschiebung) */
  lage?: { dz: number; cx: number; cy: number; gd: number; gx: number; gy: number; gz: number; dreh_mitte?: [number, number, number] };
}

/** Dreh-Hilfe (Gizmo) für das Werkzeug „Drehen“: Ringe um den Drehpunkt in den Achsenfarben, Ziehen ändert den Winkel. */
export interface Drehhilfe {
  /** Drehpunkt in den Zeichenkoordinaten des Teils (vor der Drucklage) */
  pivot: [number, number, number];
  radius: number;
  aktiv: "x" | "y" | "z" | "kante";
  winkel: { x: number; y: number; z: number; w: number };
  /** Gewählte Kante: Mitte p und Richtung r (Zeichenkoordinaten) */
  kante?: { p: [number, number, number]; r: [number, number, number] };
  /** Neuer Wert (Grad) für die Achse, die am Ring gezogen wird */
  onWinkel: (achse: "x" | "y" | "z" | "kante", grad: number) => void;
}

const GIZMO_FARBE = { x: 0xd93636, y: 0x2a9d4a, z: 0x2f6fe0, kante: 0xe0a100 } as const;
type GizmoAchse = keyof typeof GIZMO_FARBE;
const NORMALE: Record<"x" | "y" | "z", [number, number, number]> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
// Nullrichtung des Winkels je Achse (so dreht +Winkel von u nach n × u: x: y→z, y: z→x, z: x→y)
const NULLRICHTUNG: Record<"x" | "y" | "z", [number, number, number]> = { x: [0, 1, 0], y: [0, 0, 1], z: [1, 0, 0] };

function achsenBasis(a: GizmoAchse, kante?: { r: [number, number, number] }): { n: [number, number, number]; u: [number, number, number] } {
  if (a !== "kante") return { n: NORMALE[a], u: NULLRICHTUNG[a] };
  const r = kante?.r ?? [1, 0, 0];
  const l = Math.hypot(r[0], r[1], r[2]) || 1;
  const n: [number, number, number] = [r[0] / l, r[1] / l, r[2] / l];
  const hilf: [number, number, number] = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const u: [number, number, number] = [n[1] * hilf[2] - n[2] * hilf[1], n[2] * hilf[0] - n[0] * hilf[2], n[0] * hilf[1] - n[1] * hilf[0]];
  const lu = Math.hypot(u[0], u[1], u[2]) || 1;
  return { n, u: [u[0] / lu, u[1] / lu, u[2] / lu] };
}

interface VorschauAntwort {
  ok: boolean;
  fehler: string[];
  netze: Netz[];
  hinweise: string[];
  ohne_freecad?: boolean;
  teile_gesamt?: number;
  teile_gezeigt?: number;
}

type Blick = "iso" | "vorne" | "hinten" | "oben" | "links" | "rechts";

const FARBEN = ["#64748b", "#4c82a8", "#8b7355", "#6d6896"];

function istDunkel(): boolean {
  return typeof document !== "undefined" && document.documentElement.dataset.theme === "dark";
}

/** Teile nebeneinander legen (nur bei mehreren Körpern, z. B. Gehäuse und Deckel). Liefert den x-Versatz je Netz. */
export function versaetze(netze: Pick<Netz, "bbox_mm">[], abstand = 10): number[] {
  if (netze.length <= 1) return netze.map(() => 0);
  let x = 0;
  return netze.map((n) => {
    const versatz = x - n.bbox_mm[0];
    x += n.bbox_mm[3] - n.bbox_mm[0] + abstand;
    return versatz;
  });
}

/**
 * Echte Geometrie als 3D-Ansicht. Der Dienst baut die Körper in FreeCAD (wie beim Export) und liefert Dreiecksnetze.
 * Änderungen werden nach kurzer Pause neu berechnet. Ohne FreeCAD oder bei ungültigen Eingaben steht die Meldung da.
 */
export type Flaeche3D = "oben" | "unten" | "vorne" | "hinten" | "links" | "rechts";

export interface BohrVorschau3D {
  flaeche: Flaeche3D;
  x: number;
  y: number;
  z: number;
  d: number;
  tiefe: number;
}

export type InteraktionModus3D = "auswahl" | "verschieben" | "drehen" | "flaeche" | "kante" | "kante_bearbeiten";

function weltPunktZuLokal(punkt: [number, number, number], tObj?: Eigenteil): [number, number, number] {
  if (!tObj) return [...punkt];
  const gx = tObj.x_mm ?? 0;
  const gy = tObj.y_mm ?? 0;
  const gz = tObj.z_mm ?? 0;
  let lx = punkt[0] - gx;
  let ly = punkt[1] - gy;
  const lz = Math.max(0, punkt[2] - gz);
  const gd = tObj.drehung ?? 0;
  if (Math.abs(gd) > 1e-6) {
    const rad = (-gd * Math.PI) / 180;
    const c = Math.cos(rad);
    const si = Math.sin(rad);
    const ab = aussenBox(tObj);
    const cx = ab ? (ab[0] + ab[2]) / 2 : 0;
    const cy = ab ? (ab[1] + ab[3]) / 2 : 0;
    const dx = lx - cx;
    const dy = ly - cy;
    lx = bereinigen(cx + dx * c - dy * si);
    ly = bereinigen(cy + dx * si + dy * c);
  }
  return [bereinigen(lx), bereinigen(ly), bereinigen(lz)];
}

function lokaleKantenFuerTeil(teil: Eigenteil | undefined, netze: Netz[]): NetzKante[] {
  if (!teil) return [];
  const netz = netze.find((n) => n.teil === teil.id);
  if (netz?.kanten?.length) return netz.kanten;
  const ergebnis: NetzKante[] = [];
  const hTeil = gesamthoehe(teil);
  for (const f of teil.formen) {
    if (f.aktiv === false) continue;
    if (f.typ === "rechteck") {
      const z0 = f.z_mm ?? 0;
      const h0 = Math.max(0.4, f.h_mm ?? hTeil - z0);
      const z1 = z0 + h0;
      const x0 = f.x;
      const y0 = f.y;
      const x1 = f.x + f.b;
      const y1 = f.y + f.t;
      const paare: [[number, number, number], [number, number, number]][] = [
        [[x0, y0, z1], [x1, y0, z1]],
        [[x1, y0, z1], [x1, y1, z1]],
        [[x1, y1, z1], [x0, y1, z1]],
        [[x0, y1, z1], [x0, y0, z1]],
        [[x0, y0, z0], [x1, y0, z0]],
        [[x1, y0, z0], [x1, y1, z0]],
        [[x1, y1, z0], [x0, y1, z0]],
        [[x0, y1, z0], [x0, y0, z0]],
        [[x0, y0, z0], [x0, y0, z1]],
        [[x1, y0, z0], [x1, y0, z1]],
        [[x1, y1, z0], [x1, y1, z1]],
        [[x0, y1, z0], [x0, y1, z1]],
      ];
      for (const [p1, p2] of paare) {
        const dx = p2[0] - p1[0];
        const dy = p2[1] - p1[1];
        const dz = p2[2] - p1[2];
        const laenge = Math.hypot(dx, dy, dz);
        const mitte: [number, number, number] = [
          bereinigen((p1[0] + p2[0]) / 2),
          bereinigen((p1[1] + p2[1]) / 2),
          bereinigen((p1[2] + p2[2]) / 2),
        ];
        ergebnis.push({
          id: `k_g_${mitte[0].toFixed(2)}_${mitte[1].toFixed(2)}_${mitte[2].toFixed(2)}_${laenge.toFixed(2)}`,
          typ: "gerade",
          mitte,
          p1,
          p2,
          richtung: [dx / laenge, dy / laenge, dz / laenge],
          laenge: bereinigen(laenge),
          punkte: [p1, p2],
        });
      }
    }
  }
  return ergebnis;
}

function abstandPunktSegment(p: [number, number, number], a: [number, number, number], b: [number, number, number]): number {
  const vx = b[0] - a[0];
  const vy = b[1] - a[1];
  const vz = b[2] - a[2];
  const l2 = vx * vx + vy * vy + vz * vz;
  if (l2 <= 1e-9) return Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy + (p[2] - a[2]) * vz) / l2));
  return Math.hypot(p[0] - (a[0] + t * vx), p[1] - (a[1] + t * vy), p[2] - (a[2] + t * vz));
}

function naechsteKante(lokalPunkt: [number, number, number], kanten: NetzKante[], maxDist = 10): NetzKante | null {
  let beste: NetzKante | null = null;
  let bestDist = maxDist;
  for (const k of kanten) {
    const pts = k.punkte && k.punkte.length >= 2 ? k.punkte : k.p1 && k.p2 ? [k.p1, k.p2] : [k.mitte];
    let d = Infinity;
    if (pts.length === 1) {
      d = Math.hypot(lokalPunkt[0] - pts[0][0], lokalPunkt[1] - pts[0][1], lokalPunkt[2] - pts[0][2]);
    } else {
      for (let i = 0; i < pts.length - 1; i++) {
        d = Math.min(d, abstandPunktSegment(lokalPunkt, pts[i], pts[i + 1]));
      }
    }
    if (d < bestDist) {
      bestDist = d;
      beste = k;
    }
  }
  return beste;
}

function formGeometrie(f: Form, teilHoehe: number): { geo: THREE.BufferGeometry; mitte: [number, number, number]; rotZ: number } {
  const z = f.z_mm ?? 0;
  const h = Math.max(0.4, f.h_mm ?? (f.typ === "kugel" ? f.r * 2 : Math.max(0.4, teilHoehe - z)));
  if (f.typ === "rechteck") {
    const geo = new THREE.BoxGeometry(Math.max(0.4, f.b), Math.max(0.4, f.t), h);
    return { geo, mitte: [f.x + f.b / 2, f.y + f.t / 2, z + h / 2], rotZ: ((f.winkel ?? 0) * Math.PI) / 180 };
  }
  if (f.typ === "kreis") {
    const geo = new THREE.CylinderGeometry(f.r, f.r, h, 24);
    geo.rotateX(Math.PI / 2);
    return { geo, mitte: [f.x, f.y, z + h / 2], rotZ: 0 };
  }
  if (f.typ === "kegel") {
    const geo = new THREE.CylinderGeometry(f.r2 ?? 0, f.r, h, 24);
    geo.rotateX(Math.PI / 2);
    return { geo, mitte: [f.x, f.y, z + h / 2], rotZ: 0 };
  }
  if (f.typ === "kugel") {
    const geo = new THREE.SphereGeometry(f.r, 20, 14);
    return { geo, mitte: [f.x, f.y, z + f.r], rotZ: 0 };
  }
  if (f.typ === "ellipse") {
    const geo = new THREE.CylinderGeometry(1, 1, h, 24);
    geo.rotateX(Math.PI / 2);
    geo.scale(Math.max(0.2, f.rx), Math.max(0.2, f.ry), 1);
    return { geo, mitte: [f.x, f.y, z + h / 2], rotZ: ((f.winkel ?? 0) * Math.PI) / 180 };
  }
  const [x0, y0, x1, y1] = formBox(f);
  const geo = new THREE.BoxGeometry(Math.max(0.4, x1 - x0), Math.max(0.4, y1 - y0), h);
  return { geo, mitte: [(x0 + x1) / 2, (y0 + y1) / 2, z + h / 2], rotZ: 0 };
}

function messAchsen(teil?: Eigenteil): [Vek, Vek, Vek] {
  const form = teil?.formen.length === 1 ? teil.formen[0] : undefined;
  const lokal = matrixMal(transformation(teil?.dreh3d).R, matrixMal(transformation(form?.dreh3d).R,
    drehungEuler(0, 0, form?.typ === "rechteck" ? form.winkel ?? 0 : 0)));
  const R = matrixMal(drehungEuler(0, 0, teil?.drehung ?? 0), lokal);
  return [[R[0][0], R[1][0], R[2][0]], [R[0][1], R[1][1], R[2][1]], [R[0][2], R[1][2], R[2][2]]];
}

function disposeGroup(g: THREE.Group) {
  for (const kind of [...g.children]) {
    g.remove(kind);
    kind.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
  }
}

export interface AuswahlZiel3D {
  teilId: string;
  formIndex: number | null;
}

export interface StlKlickInfo {
  achse: "x" | "y" | "z";
  vor: 1 | -1;
  wandDicke: number;
  flaechenBox?: { min: [number, number, number]; max: [number, number, number] };
  triIndices?: number[];
  stegBox?: { min: [number, number, number]; max: [number, number, number] };
  stegTris?: number[];
  multi?: boolean;
}

function findeFlaechenBereich(
  hitMesh: THREE.Mesh,
  startFace: number,
  hitNormalWorld: THREE.Vector3,
  tObj: Eigenteil,
  achse?: "x" | "y" | "z",
  vor?: 1 | -1,
  wandDicke = 0,
): {
  min: [number, number, number];
  max: [number, number, number];
  triIndices: number[];
  stegBox?: { min: [number, number, number]; max: [number, number, number] };
  stegTris?: number[];
} | undefined {
  const geo = hitMesh.geometry;
  const pos = geo.getAttribute("position");
  if (!pos) return undefined;
  const idx = geo.getIndex();
  const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
  if (triCount <= 0 || triCount > 30000 || startFace < 0 || startFace >= triCount) return undefined;

  const gd = tObj.drehung ?? 0;
  const mb = meshStlBox(tObj);
  const cx = mb ? (mb[0] + mb[3]) / 2 : 0;
  const cy = mb ? (mb[1] + mb[4]) / 2 : 0;
  const rad = (-gd * Math.PI) / 180;
  const cosR = Math.cos(rad);
  const sinR = Math.sin(rad);
  const gx = tObj.x_mm ?? 0;
  const gy = tObj.y_mm ?? 0;
  const gz = tObj.z_mm ?? 0;

  const zuLokal = (vi: number): [number, number, number] => {
    const v = new THREE.Vector3().fromBufferAttribute(pos, vi).applyMatrix4(hitMesh.matrixWorld);
    let lx = v.x - gx;
    let ly = -v.z - gy;
    const lz = Math.max(0, v.y - gz);
    if (gd % 360 !== 0) {
      const rx = (lx - cx) * cosR - (ly - cy) * sinR + cx;
      const ry = (lx - cx) * sinR + (ly - cy) * cosR + cy;
      lx = rx;
      ly = ry;
    }
    return [lx, ly, lz];
  };

  const triIndices = (ti: number): [number, number, number] =>
    idx ? [idx.getX(ti * 3), idx.getX(ti * 3 + 1), idx.getX(ti * 3 + 2)] : [ti * 3, ti * 3 + 1, ti * 3 + 2];

  const vKey = (p: [number, number, number]) => `${Math.round(p[0] * 50)}_${Math.round(p[1] * 50)}_${Math.round(p[2] * 50)}`;
  const punktZuTris = new Map<string, number[]>();
  const lokalCache: Array<[number, number, number][]> = new Array(triCount);

  for (let ti = 0; ti < triCount; ti++) {
    const [i0, i1, i2] = triIndices(ti);
    const pts = [zuLokal(i0), zuLokal(i1), zuLokal(i2)];
    lokalCache[ti] = pts;
    for (const p of pts) {
      const k = vKey(p);
      const list = punktZuTris.get(k);
      if (list) list.push(ti);
      else punktZuTris.set(k, [ti]);
    }
  }

  const nm = new THREE.Matrix3().getNormalMatrix(hitMesh.matrixWorld);
  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  const vc = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const triNormWorld = (ti: number): THREE.Vector3 => {
    const [i0, i1, i2] = triIndices(ti);
    va.fromBufferAttribute(pos, i0);
    vb.fromBufferAttribute(pos, i1);
    vc.fromBufferAttribute(pos, i2);
    e1.subVectors(vb, va);
    e2.subVectors(vc, va);
    return e1.cross(e2).applyMatrix3(nm).normalize();
  };

  const besucht = new Set<number>([startFace]);
  const queue: number[] = [startFace];
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  while (queue.length > 0) {
    const ti = queue.shift()!;
    const pts = lokalCache[ti];
    for (const p of pts) {
      if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
      if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1];
      if (p[2] < minZ) minZ = p[2]; if (p[2] > maxZ) maxZ = p[2];
    }
    for (const p of pts) {
      const nachbarn = punktZuTris.get(vKey(p)) ?? [];
      for (const nb of nachbarn) {
        if (besucht.has(nb)) continue;
        if (triNormWorld(nb).dot(hitNormalWorld) > 0.96) {
          besucht.add(nb);
          queue.push(nb);
        }
      }
    }
  }

  if (!Number.isFinite(minX)) return undefined;

  // Prüfen, ob die angeklickte Fläche die Stirn-/Seitenfläche eines zusammenhängenden Stegs ist:
  // Wenn >= 3 angrenzende senkrechte Seitenflächen an derselben inneren Ebene enden,
  // ergibt das die exakte Steg-Box inklusive aller Seitenflächen des Stegs.
  let stegBox: { min: [number, number, number]; max: [number, number, number] } | undefined;
  let stegTris: number[] | undefined;
  if (achse && vor) {
    const ai = achse === "x" ? 0 : achse === "y" ? 1 : 2;
    const fCoord = vor > 0 ? [maxX, maxY, maxZ][ai] : [minX, minY, minZ][ai];
    const grenzTris = new Set<number>();
    for (const ti of besucht) {
      for (const p of lokalCache[ti]) {
        for (const nb of punktZuTris.get(vKey(p)) ?? []) {
          if (besucht.has(nb)) continue;
          if (Math.abs(triNormWorld(nb).dot(hitNormalWorld)) < 0.25) grenzTris.add(nb);
        }
      }
    }
    const seitenEnden: number[] = [];
    const seitenTris = new Set<number>(besucht);
    const seitenBesucht = new Set<number>();
    for (const startNb of grenzTris) {
      if (seitenBesucht.has(startNb)) continue;
      const nRef = triNormWorld(startNb).clone();
      const q = [startNb];
      seitenBesucht.add(startNb);
      const gruppe: number[] = [startNb];
      let gMin = Infinity, gMax = -Infinity;
      let gueltig = true;
      while (q.length > 0 && gruppe.length < 250) {
        const cur = q.shift()!;
        for (const p of lokalCache[cur]) {
          if (p[ai] < gMin) gMin = p[ai];
          if (p[ai] > gMax) gMax = p[ai];
          if ((vor > 0 && p[ai] > fCoord + 0.5) || (vor < 0 && p[ai] < fCoord - 0.5)) {
            gueltig = false;
          }
          for (const nb2 of punktZuTris.get(vKey(p)) ?? []) {
            if (seitenBesucht.has(nb2) || besucht.has(nb2)) continue;
            if (triNormWorld(nb2).dot(nRef) > 0.96) {
              seitenBesucht.add(nb2);
              q.push(nb2);
              gruppe.push(nb2);
            }
          }
        }
      }
      if (gueltig && Number.isFinite(gMin)) {
        const ende = vor > 0 ? gMin : gMax;
        if (Math.abs(fCoord - ende) > 0.4) {
          seitenEnden.push(ende);
          for (const t of gruppe) seitenTris.add(t);
        }
      }
    }
    if (seitenEnden.length >= 3) {
      const sortiert = [...seitenEnden].sort((a, b) => a - b);
      const median = sortiert[Math.floor(sortiert.length / 2)];
      const uebereinstimmend = seitenEnden.filter((v) => Math.abs(v - median) < 0.5).length;
      const achsenLaenge = mb ? (ai === 0 ? mb[3] - mb[0] : ai === 1 ? mb[4] - mb[1] : mb[5] - mb[2]) : 40;
      const tiefe = Math.abs(fCoord - median);
      if (
        uebereinstimmend === seitenEnden.length &&
        (wandDicke <= 0.4 || tiefe <= wandDicke + 0.5) &&
        tiefe < achsenLaenge * 0.85
      ) {
        const r4 = (v: number) => Math.round(v * 10000) / 10000;
        const sMin: [number, number, number] = [r4(Math.max(0, minX)), r4(Math.max(0, minY)), r4(Math.max(0, minZ))];
        const sMax: [number, number, number] = [r4(maxX), r4(maxY), r4(maxZ)];
        if (vor > 0) sMin[ai] = r4(Math.max(0, median));
        else sMax[ai] = r4(median);
        if (sMax[ai] - sMin[ai] >= 0.4) {
          stegBox = { min: sMin, max: sMax };
          stegTris = [...seitenTris];
        }
      }
    }
  }

  let auswahlTris = [...besucht];
  if (!stegBox && besucht.size <= 8 && achse && vor && wandDicke && wandDicke > 0.4) {
    const ai = achse === "x" ? 0 : achse === "y" ? 1 : 2;
    const expMin: [number, number, number] = [Math.max(0, minX), Math.max(0, minY), Math.max(0, minZ)];
    const expMax: [number, number, number] = [maxX, maxY, maxZ];
    if (vor > 0) expMin[ai] = Math.max(0, expMin[ai] - wandDicke);
    else expMax[ai] = expMax[ai] + wandDicke;
    const tol = 0.15;
    const imSteg = new Set<number>(besucht);
    for (let ti = 0; ti < triCount; ti++) {
      const pts = lokalCache[ti];
      const cx2 = (pts[0][0] + pts[1][0] + pts[2][0]) / 3;
      const cy2 = (pts[0][1] + pts[1][1] + pts[2][1]) / 3;
      const cz2 = (pts[0][2] + pts[1][2] + pts[2][2]) / 3;
      if (
        cx2 >= expMin[0] - tol && cx2 <= expMax[0] + tol &&
        cy2 >= expMin[1] - tol && cy2 <= expMax[1] + tol &&
        cz2 >= expMin[2] - tol && cz2 <= expMax[2] + tol
      ) {
        imSteg.add(ti);
      }
    }
    if (imSteg.size > besucht.size) auswahlTris = [...imSteg];
  }

  const r4 = (v: number) => Math.round(v * 10000) / 10000;
  return {
    min: [r4(Math.max(0, minX)), r4(Math.max(0, minY)), r4(Math.max(0, minZ))],
    max: [r4(maxX), r4(maxY), r4(maxZ)],
    triIndices: auswahlTris,
    stegBox,
    stegTris,
  };
}

function teilFormWeltPunkt(t: Eigenteil, f: Form, lokalMitte: [number, number, number]): { mitte: [number, number, number]; rotZ: number } {
  const gx = t.x_mm ?? 0;
  const gy = t.y_mm ?? 0;
  const gz = t.z_mm ?? 0;
  const gd = t.drehung ?? 0;
  let [wx, wy, wz] = [lokalMitte[0], lokalMitte[1], lokalMitte[2]];
  if (gd % 360 !== 0) {
    const sichtbarTeil = { ...t, formen: t.formen.filter((x) => x.sichtbar !== false) };
    const m = aussenBox(sichtbarTeil);
    if (m) {
      const cx = (m[0] + m[2]) / 2;
      const cy = (m[1] + m[3]) / 2;
      const rad = (gd * Math.PI) / 180;
      const dx = wx - cx;
      const dy = wy - cy;
      wx = cx + dx * Math.cos(rad) - dy * Math.sin(rad);
      wy = cy + dx * Math.sin(rad) + dy * Math.cos(rad);
    }
  }
  return {
    mitte: [wx + gx, wy + gy, wz + gz],
    rotZ: ((gd + ("winkel" in f ? f.winkel ?? 0 : 0)) * Math.PI) / 180,
  };
}

export function Ansicht3D({
  projekt,
  teilIds,
  freecadPfad,
  modus,
  titel = "3D-Ansicht",
  teile,
  aktivTeilId,
  auswahlZiele,
  formen,
  teilHoehe = 10,
  auswahl = null,
  interaktionModus = "auswahl",
  raster = 1,
  fangAn = true,
  ausrichtVorschau,
  onZielWaehlen,
  onZieleVerschieben,
  onZieleDrehen,
  onFormWaehlen,
  onFormVerschieben,
  onFormDrehen,
  onFormMasseStart,
  onFormMasse,
  onFormMasseEnd,
  onFormMasseCancel,
  formGriffeAktiv = true,
  onFlaecheKlick,
  onKanteKlick,
  gewaehlteKanten,
  onKanteWaehlen,
  kantenAuswahlAktiv = false,
  drehhilfe,
  vorschauRevision,
  bohrVorschau,
  boolPreview,
  flaecheSkizzeVorschau,
  flaecheBlick,
  flaecheDirekt = null,
  onPlanareFlaeche,
  onFlaecheEntwurf,
  flaecheKamera = null,
  onStatusInfo,
  stlBereich,
  stlBereichKlickAktiv = false,
  onStlBereichPunkt,
  onStlBereichBoxChange,
  stlAuswahlTris,
  stlStreckenAktiv = false,
  stlVerschiebenAktiv = false,
  stlPraeziseAktiv = false,
  onStlDeltaChange,
}: {
  projekt: unknown;
  teilIds?: string[];
  /** Bereich, aus dem gebaut wird: ersatz, kabel oder gehaeuse (sonst gezeichnete Teile aus teilIds) */
  modus?: "ersatz" | "kabel" | "gehaeuse";
  freecadPfad?: string;
  titel?: string;
  teile?: Eigenteil[];
  aktivTeilId?: string;
  auswahlZiele?: AuswahlZiel3D[];
  formen?: Form[];
  teilHoehe?: number;
  auswahl?: number | null;
  interaktionModus?: InteraktionModus3D;
  raster?: number;
  fangAn?: boolean;
  ausrichtVorschau?: readonly AusrichtVorschau[];
  onZielWaehlen?: (ziel: AuswahlZiel3D | null, multi: boolean) => void;
  onZieleVerschieben?: (dx: number, dy: number, dz: number) => void;
  onZieleDrehen?: (deltaGrad: number) => void;
  onFormWaehlen?: (index: number | null) => void;
  onFormVerschieben?: (index: number, dx: number, dy: number, dz: number) => void;
  onFormDrehen?: (index: number, deltaGrad: number) => void;
  onFormMasseStart?: () => void;
  onFormMasse?: (index: number, feld: MassFeld, text: string, art?: "einmal" | "zug") => boolean;
  onFormMasseEnd?: (geaendert: boolean) => void;
  onFormMasseCancel?: () => void;
  formGriffeAktiv?: boolean;
  onFlaecheKlick?: (flaeche: Flaeche3D, punkt: Vek) => void;
  onKanteKlick?: (lage: "oben" | "unten") => void;
  gewaehlteKanten?: KantenSignatur[];
  onKanteWaehlen?: (kante: KantenSignatur) => void;
  kantenAuswahlAktiv?: boolean;
  /** Dreh-Gizmo anzeigen (Werkzeug „Drehen“) */
  drehhilfe?: Drehhilfe;
  vorschauRevision?: string;
  bohrVorschau?: BohrVorschau3D | null;
  boolPreview?: { op: "vereinigen" | "abziehen" | "schnittmenge"; cutterZiele: AuswahlZiel3D[] } | null;
  flaecheSkizzeVorschau?: FlaechenSkizze | null;
  flaecheBlick?: { flaeche: "oben" | "vorne" | "hinten" | "links" | "rechts"; key: number } | null;
  /** Gewählte ebene Fläche und, während des Zeichnens, der Entwurf für Markierung und Live-Prisma. */
  flaecheDirekt?: {
    flaeche: PlanareFlaeche;
    zeichnet: boolean;
    entwurf: FlaechenEntwurf;
    fangAn: boolean;
    raster: number;
  } | null;
  onPlanareFlaeche?: (ergebnis: PlanareFlaeche | { gebogen: true; meldung: string }) => void;
  onFlaecheEntwurf?: (neu: FlaechenEntwurf) => void;
  flaecheKamera?: { key: number; mitte: [number, number, number]; normal: [number, number, number]; oben: [number, number, number] } | null;
  onStatusInfo?: (info: { status: "leer" | "rechnet" | "fertig" | "fehler"; volumenCm3: number; volumenMm3?: number; fehlerText?: string; revision?: string; ohneWebGL?: boolean }) => void;
  stlBereich?: {
    teilId: string;
    box: { min: [number, number, number]; max: [number, number, number] };
    richtung?: "+x" | "-x" | "+y" | "-y" | "+z" | "-z";
    deltaMm?: number;
    modus?: "strecken" | "verschieben" | "ausrichten";
    zielKante?: { p1: [number, number, number]; p2: [number, number, number] } | null;
  } | null;
  stlBereichKlickAktiv?: boolean;
  onStlBereichPunkt?: (
    teilId: string,
    lokalPunkt: [number, number, number],
    info?: StlKlickInfo,
  ) => void;
  onStlBereichBoxChange?: (box: { min: [number, number, number]; max: [number, number, number] }) => void;
  stlAuswahlTris?: number[];
  stlStreckenAktiv?: boolean;
  stlVerschiebenAktiv?: boolean;
  stlPraeziseAktiv?: boolean;
  onStlDeltaChange?: (deltaMm: number) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const szene = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    transformControls: TransformControls;
    transformAnker: THREE.Group;
    gruppe: THREE.Group;
    stlGruppe: THREE.Group;
    formGruppe: THREE.Group;
    auswahlGruppe: THREE.Group;
    messGruppe: THREE.Group;
    hoverGruppe: THREE.Group;
    vorschauGruppe: THREE.Group;
    flaechenGruppe: THREE.Group;
    stlBereichGruppe: THREE.Group;
    formHandleGruppe: THREE.Group;
    snapGruppe: THREE.Group;
    ausrichtGruppe: THREE.Group;
    hilfGruppe: THREE.Group;
    lokalGruppe: THREE.Group;
    ebene: THREE.Plane;
    zeichnen: () => void;
  } | null>(null);
  const [offen, setOffen] = useState(true);
  const [status, setStatus] = useState<"leer" | "rechnet" | "fertig" | "fehler">("leer");
  const [fertigRevision, setFertigRevision] = useState<string | undefined>(undefined);
  const vorschauRevisionRef = useRef(vorschauRevision);
  vorschauRevisionRef.current = vorschauRevision;
  const [fehler, setFehler] = useState<string[]>([]);
  const [hinweise, setHinweise] = useState<string[]>([]);
  const [netze, setNetze] = useState<Netz[]>([]);
  const [keinWebGL, setKeinWebGL] = useState(false);
  // Schnittebene: Achse, Anteil entlang der Achse (0 bis 1) und Seite
  const [schnittAchse, setSchnittAchse] = useState<Achse | "aus">("aus");
  const [schnittAnteil, setSchnittAnteil] = useState(0.5);
  const [schnittUmkehr, setSchnittUmkehr] = useState(false);
  const [schnittMm, setSchnittMm] = useState<{ pos: number; von: number; bis: number } | null>(null);
  const [kanteModus, setKanteModus] = useState(false);
  const [auswahlInfo, setAuswahlInfo] = useState("");
  const [transformInfo, setTransformInfo] = useState("");
  const [messZustand, setMessZustand] = useState<MessZustand>(() => zustandAnfang());
  const messModus = messZustand.aktiv;
  const wartendeMessungen = useRef<Array<{ messen: () => void; direktesStl: boolean }>>([]);
  useEffect(() => {
    wartendeMessungen.current = [];
    setMessZustand((z) => z.aktiv ? modusBeenden(z) : z);
    const s = szene.current;
    if (s) {
      leereGruppe(s.hoverGruppe);
      s.renderer.domElement.style.cursor = "";
      s.zeichnen();
    }
  }, [interaktionModus, drehhilfe?.aktiv]);
  const messModusRef = useRef(false);
  messModusRef.current = messModus;
  const kanteModusRef = useRef(false);
  kanteModusRef.current = kanteModus;
  const interaktionRef = useRef<InteraktionModus3D>(interaktionModus);
  interaktionRef.current = interaktionModus;
  const auswahlRef = useRef<number | null>(auswahl);
  auswahlRef.current = auswahl;
  const formenRef = useRef<Form[] | undefined>(formen);
  formenRef.current = formen;
  const teilHoeheRef = useRef<number>(teilHoehe);
  teilHoeheRef.current = teilHoehe;
  const onFormWaehlenRef = useRef(onFormWaehlen);
  onFormWaehlenRef.current = onFormWaehlen;
  const onFormVerschiebenRef = useRef(onFormVerschieben);
  onFormVerschiebenRef.current = onFormVerschieben;
  const onFormDrehenRef = useRef(onFormDrehen);
  onFormDrehenRef.current = onFormDrehen;
  const onFormMasseStartRef = useRef(onFormMasseStart);
  onFormMasseStartRef.current = onFormMasseStart;
  const onFormMasseRef = useRef(onFormMasse);
  onFormMasseRef.current = onFormMasse;
  const onFormMasseEndRef = useRef(onFormMasseEnd);
  onFormMasseEndRef.current = onFormMasseEnd;
  const onFormMasseCancelRef = useRef(onFormMasseCancel);
  onFormMasseCancelRef.current = onFormMasseCancel;
  const formGriffeAktivRef = useRef(formGriffeAktiv);
  formGriffeAktivRef.current = formGriffeAktiv;
  const formMassZugAbbrechenRef = useRef<(() => void) | null>(null);
  const rasterRef = useRef(raster);
  rasterRef.current = raster;
  const fangAnRef = useRef(fangAn);
  fangAnRef.current = fangAn;
  const auswahlZieleRef = useRef(auswahlZiele);
  auswahlZieleRef.current = auswahlZiele;
  const onZielWaehlenRef = useRef(onZielWaehlen);
  onZielWaehlenRef.current = onZielWaehlen;
  const onZieleVerschiebenRef = useRef(onZieleVerschieben);
  onZieleVerschiebenRef.current = onZieleVerschieben;
  const onZieleDrehenRef = useRef(onZieleDrehen);
  onZieleDrehenRef.current = onZieleDrehen;
  const teileRef = useRef<Eigenteil[] | undefined>(teile);
  teileRef.current = teile;
  const netzeRef = useRef<Netz[]>(netze);
  netzeRef.current = netze;
  const onFlaecheRef = useRef(onFlaecheKlick);
  onFlaecheRef.current = onFlaecheKlick;
  const onPlanareRef = useRef(onPlanareFlaeche);
  onPlanareRef.current = onPlanareFlaeche;
  const onFlaecheEntwurfRef = useRef(onFlaecheEntwurf);
  onFlaecheEntwurfRef.current = onFlaecheEntwurf;
  const flaecheDirektRef = useRef(flaecheDirekt);
  flaecheDirektRef.current = flaecheDirekt;
  const onKanteRef = useRef(onKanteKlick);
  onKanteRef.current = onKanteKlick;
  const onKanteWaehlenRef = useRef(onKanteWaehlen);
  onKanteWaehlenRef.current = onKanteWaehlen;
  const kantenAuswahlAktivRef = useRef(kantenAuswahlAktiv);
  kantenAuswahlAktivRef.current = kantenAuswahlAktiv;
  const stlBereichKlickRef = useRef(stlBereichKlickAktiv);
  stlBereichKlickRef.current = stlBereichKlickAktiv;
  const onStlBereichPunktRef = useRef(onStlBereichPunkt);
  onStlBereichPunktRef.current = onStlBereichPunkt;
  const onStlBereichBoxChangeRef = useRef(onStlBereichBoxChange);
  onStlBereichBoxChangeRef.current = onStlBereichBoxChange;
  const onStlDeltaChangeRef = useRef(onStlDeltaChange);
  onStlDeltaChangeRef.current = onStlDeltaChange;
  const stlBereichRef = useRef(stlBereich);
  stlBereichRef.current = stlBereich;
  const aktivTeilIdRef = useRef(aktivTeilId);
  aktivTeilIdRef.current = aktivTeilId;
  const drehhilfeRef = useRef<Drehhilfe | undefined>(undefined);
  drehhilfeRef.current = drehhilfe;
  const gizmoZiehen = useRef<{ achse: GizmoAchse; letzter: number; summe: number; ausgang: number } | null>(null);
  // Prüfmarken: Position eines Punkts auf jedem Ring relativ zur Zeichenfläche in CSS-Pixeln (Attribute data-gizmo-x/y/z/kante,
  // nur für automatische Bedientests)
  const gizmoMarken = useRef<Array<{ achse: GizmoAchse; punkt: THREE.Vector3 }>>([]);
  const transformZiehenRef = useRef(false);
  const transformAbgebrochenRef = useRef(false);
  const gizmoWarAktivRef = useRef(false);
  const letzteKameraAuto = useRef(0);
  const zaehler = useRef(0);
  const kanal = useRef(crypto.randomUUID());
  const [versteckt, setVersteckt] = useState<string[]>([]);
  // Geometrie, auf die sich die vorhandene Messung bezieht: nur eine echte Änderung setzt sie zurück.
  // Gleiche Netze aus einer Neuberechnung lassen Messeinträge und einen halb gewählten Punkt stehen.
  const messNetzeRef = useRef(netze);
  const messNetzRevision = useRef(0);
  const messVerstecktRef = useRef(versteckt);
  const statusRef = useRef(status);
  statusRef.current = status;
  const messaktion = useCallback((messen: () => void, direktesStl = false) => {
    if (statusRef.current === "rechnet") wartendeMessungen.current.push({ messen, direktesStl });
    else if (statusRef.current === "fertig" || (direktesStl && statusRef.current === "fehler")) messen();
  }, []);
  const [umfang, setUmfang] = useState("");
  const schluessel = JSON.stringify([projekt, teilIds, freecadPfad, modus]);

  // Bühne einmal aufbauen
  useEffect(() => {
    const el = host.current;
    if (!el || !offen) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setKeinWebGL(true);
      return;
    }
    setKeinWebGL(false);
    const breite = Math.max(240, el.clientWidth || 600);
    const hoehe = Math.max(220, el.clientHeight || 420);
    renderer.localClippingEnabled = true;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(breite, hoehe);
    el.innerHTML = "";
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const dunkel = istDunkel();
    scene.background = new THREE.Color(dunkel ? "#0d1219" : "#eef2f6");
    const camera = new THREE.PerspectiveCamera(35, breite / hoehe, 0.5, 5000);
    camera.position.set(160, 140, 220);
    scene.add(new THREE.AmbientLight(0xffffff, 0.85));
    const licht = new THREE.DirectionalLight(0xffffff, 1.05);
    licht.position.set(150, 300, 200);
    scene.add(licht);
    const gegenlicht = new THREE.DirectionalLight(0xffffff, 0.35);
    gegenlicht.position.set(-200, 100, -150);
    scene.add(gegenlicht);
    // Druckbett 256 × 256 mm: x nach rechts, y (hinten) nach hinten
    let bett = new THREE.GridHelper(256, 25.6, dunkel ? 0x2b3a4f : 0xcbd5e1, dunkel ? 0x17202e : 0xe2e8f0);
    bett.position.set(128, 0, -128);
    scene.add(bett);
    const themeObs = typeof MutationObserver !== "undefined"
      ? new MutationObserver(() => {
          const d = istDunkel();
          scene.background = new THREE.Color(d ? "#0d1219" : "#eef2f6");
          scene.remove(bett);
          bett.geometry.dispose();
          (bett.material as THREE.Material).dispose();
          bett = new THREE.GridHelper(256, 25.6, d ? 0x2b3a4f : 0xcbd5e1, d ? 0x17202e : 0xe2e8f0);
          bett.position.set(128, 0, -128);
          scene.add(bett);
          renderer.render(scene, camera);
        })
      : null;
    themeObs?.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const gruppe = new THREE.Group();
    gruppe.rotation.x = -Math.PI / 2; // Modell: z nach oben, y nach hinten
    scene.add(gruppe);
    const stlGruppe = new THREE.Group();
    stlGruppe.rotation.x = -Math.PI / 2;
    scene.add(stlGruppe);
    const formGruppe = new THREE.Group();
    formGruppe.rotation.x = -Math.PI / 2;
    scene.add(formGruppe);
    const auswahlGruppe = new THREE.Group();
    auswahlGruppe.rotation.x = -Math.PI / 2;
    scene.add(auswahlGruppe);
    const messGruppe = new THREE.Group();
    scene.add(messGruppe);
    const hoverGruppe = new THREE.Group();
    scene.add(hoverGruppe);
    const vorschauGruppe = new THREE.Group();
    vorschauGruppe.rotation.x = -Math.PI / 2;
    scene.add(vorschauGruppe);
    const flaechenGruppe = new THREE.Group();
    flaechenGruppe.rotation.x = -Math.PI / 2;
    scene.add(flaechenGruppe);
    const stlBereichGruppe = new THREE.Group();
    stlBereichGruppe.rotation.x = -Math.PI / 2;
    scene.add(stlBereichGruppe);
    const formHandleGruppe = new THREE.Group();
    formHandleGruppe.rotation.x = -Math.PI / 2;
    scene.add(formHandleGruppe);
    const snapGruppe = new THREE.Group();
    snapGruppe.rotation.x = -Math.PI / 2;
    scene.add(snapGruppe);
    const ausrichtGruppe = new THREE.Group();
    scene.add(ausrichtGruppe);
    const transformAnker = new THREE.Group();
    transformAnker.rotation.x = -Math.PI / 2;
    scene.add(transformAnker);
    // Dreh-Gizmo: lokalGruppe trägt die Lage des Teils (Zeichenkoordinaten → Modell), damit alles in Zeichenkoordinaten gebaut wird
    const hilfGruppe = new THREE.Group();
    hilfGruppe.rotation.x = -Math.PI / 2;
    const lokalGruppe = new THREE.Group();
    lokalGruppe.matrixAutoUpdate = false;
    hilfGruppe.add(lokalGruppe);
    scene.add(hilfGruppe);
    const ebene = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6); // ohne Schnitt: alles bleibt sichtbar
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.set(60, 10, -40);
    const transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.setSpace("local");
    const transformHelper = transformControls.getHelper();
    transformHelper.visible = false;
    transformControls.enabled = false;
    scene.add(transformHelper);
    const zeichnen = () => {
      renderer.render(scene, camera);
      dim3dSyncRef.current?.();
      // Position der Ring-Marken relativ zur Zeichenfläche (unabhängig vom Scrollen), nur für Bedientests
      if (gizmoMarken.current.length) {
        camera.updateMatrixWorld();
        const breite = renderer.domElement.clientWidth;
        const hoehe = renderer.domElement.clientHeight;
        for (const m of gizmoMarken.current) {
          const v = m.punkt.clone().applyMatrix4(lokalGruppe.matrixWorld).project(camera);
          el.setAttribute(`data-gizmo-${m.achse}`, `${Math.round(((v.x + 1) / 2) * breite)},${Math.round(((1 - v.y) / 2) * hoehe)}`);
        }
      }
    };
    controls.addEventListener("change", zeichnen);
    transformControls.addEventListener("change", zeichnen);

    let dragStartQuat = new THREE.Quaternion();
    let dragBaseAnker = new THREE.Vector3();
    let dragBewegteBox: Box3D | null = null;
    let dragKoerper: SnapKoerper | undefined;
    let dragAndere: SnapKoerper[] = [];
    let vorherSnap: FangZustand = {};
    let aktSnapDelta = { dx: 0, dy: 0, dz: 0 };
    const weltYGrad = (von: THREE.Quaternion, bis: THREE.Quaternion): number => {
      const v0 = new THREE.Vector3(1, 0, 0).applyQuaternion(von);
      const v1 = new THREE.Vector3(1, 0, 0).applyQuaternion(bis);
      const a0 = Math.atan2(-v0.z, v0.x);
      const a1 = Math.atan2(-v1.z, v1.x);
      let d = THREE.MathUtils.radToDeg(a1 - a0);
      while (d > 180) d -= 360;
      while (d <= -180) d += 360;
      return bereinigen(d);
    };
    transformControls.addEventListener("dragging-changed", (ev) => {
      const aktiv = Boolean(ev.value);
      transformZiehenRef.current = aktiv;
      controls.enabled = !aktiv;
      if (aktiv) {
        gizmoWarAktivRef.current = true;
        transformAbgebrochenRef.current = false;
        dragStartQuat.copy(transformAnker.quaternion);
        dragBaseAnker.copy(transformAnker.position);
        vorherSnap = {};
        aktSnapDelta = { dx: 0, dy: 0, dz: 0 };
        dragBewegteBox = null;
        dragAndere = [];
        dragKoerper = undefined;
        try {
          const rohBox = host.current?.dataset.auswahlBox;
          if (rohBox) {
            const parsed = JSON.parse(rohBox) as { min: [number, number, number]; max: [number, number, number] };
            dragBewegteBox = [...parsed.min, ...parsed.max] as Box3D;
          }
        } catch {
          dragBewegteBox = null;
        }
        const ziele = auswahlZieleRef.current ?? [];
        const zieleIds = new Set(ziele.map((z) => z.teilId));
        if (zieleIds.size === 0 && aktivTeilIdRef.current) zieleIds.add(aktivTeilIdRef.current);
        for (const t of teileRef.current ?? []) {
          if (t.sichtbar === false) continue;
          const koerper = koerperAusTeil(t);
          if (!koerper) continue;
          if (!zieleIds.has(t.id)) dragAndere.push(koerper);
          else if (zieleIds.size === 1 && ziele.every((z) => z.formIndex === null)) dragKoerper = koerper;
        }
        if (!dragKoerper && dragBewegteBox) {
          dragKoerper = { box: dragBewegteBox, genau: "ungefaehr", merkmale: merkmaleAusBox(dragBewegteBox) };
        }
      } else {
        window.setTimeout(() => { gizmoWarAktivRef.current = false; }, 0);
        auswahlGruppe.position.set(0, 0, 0);
        auswahlGruppe.rotation.set(-Math.PI / 2, 0, 0);
        disposeGroup(snapGruppe);
        setTransformInfo("");
        if (transformAbgebrochenRef.current) {
          zeichnen();
          return;
        }
        const modusAktuell = interaktionRef.current;
        if (modusAktuell === "verschieben") {
          const { dx, dy, dz } = aktSnapDelta;
          if (dx !== 0 || dy !== 0 || dz !== 0) {
            if (onZieleVerschiebenRef.current) {
              onZieleVerschiebenRef.current(dx, dy, dz);
            } else if (auswahlRef.current !== null) {
              onFormVerschiebenRef.current?.(auswahlRef.current, dx, dy, dz);
            }
          }
        } else if (modusAktuell === "drehen") {
          const dGrad = weltYGrad(dragStartQuat, transformAnker.quaternion);
          if (Math.abs(dGrad) > 0.05) {
            if (onZieleDrehenRef.current) {
              onZieleDrehenRef.current(dGrad);
            } else if (auswahlRef.current !== null) {
              onFormDrehenRef.current?.(auswahlRef.current, dGrad);
            }
          }
        }
        zeichnen();
      }
    });
    transformControls.addEventListener("objectChange", () => {
      if (!transformZiehenRef.current || transformAbgebrochenRef.current) return;
      const rohDx = bereinigen(transformAnker.position.x - dragBaseAnker.x);
      const rohDy = bereinigen(-(transformAnker.position.z - dragBaseAnker.z));
      const rohDz = bereinigen(transformAnker.position.y - dragBaseAnker.y);
      const idx = auswahlRef.current;
      const f = idx !== null ? formenRef.current?.[idx] : undefined;
      if (interaktionRef.current === "verschieben") {
        // Nur der Einrastkern entscheidet über Ziel und Hysterese. Die Darstellung
        // zeigt dieselbe Verschiebung, die beim Loslassen in den Verlauf geschrieben wird.
        let snap = dragKoerper && berechneEinrasten(dragKoerper, [rohDx, rohDy, rohDz], dragAndere, {
          fangAn: fangAnRef.current,
          raster: rasterRef.current,
          toleranzMm: snapToleranzMm(camera.position.distanceTo(transformAnker.position), rasterRef.current),
        }, vorherSnap);
        let { dx, dy, dz } = snap || { dx: rohDx, dy: rohDy, dz: rohDz };
        const achse = transformControls.axis;
        if (achse && /^[XYZ]{1,2}$/.test(achse)) {
          if (!achse.includes("X")) dx = rohDx;
          if (!achse.includes("Y")) dy = rohDy;
          if (!achse.includes("Z")) dz = rohDz;
        }
        if (snap && (dx !== snap.dx || dy !== snap.dy || dz !== snap.dz)) snap = undefined;
        aktSnapDelta = { dx, dy, dz };
        vorherSnap = snap ? snap.naechster : {};
        disposeGroup(snapGruppe);
        const snapLabels = snap ? snap.aktiv.map((m) => m.label) : [];
        if (snap) {
          const gehalten = new Set(snap.aktiv.map((m) => m.schluessel));
          const markierungen = [...snap.aktiv, ...snap.vorschlaege.filter((m) => !gehalten.has(m.schluessel)).slice(0, 4)];
          for (const m of markierungen) {
            const fest = gehalten.has(m.schluessel);
            const farbe = fest ? 0x00e0d6 : 0xf59e0b;
            const marker = new THREE.Mesh(new THREE.SphereGeometry(fest ? 1.1 : 0.65, 8, 6),
              new THREE.MeshBasicMaterial({ color: farbe, depthTest: false }));
            marker.position.set(...m.p);
            marker.renderOrder = 12;
            snapGruppe.add(marker);
            if (m.linie) {
              const linie = new THREE.Line(new THREE.BufferGeometry().setFromPoints(m.linie.map((p) => new THREE.Vector3(...p))),
                new THREE.LineBasicMaterial({ color: farbe, depthTest: false }));
              linie.renderOrder = 12;
              snapGruppe.add(linie);
            }
          }
        }
        auswahlGruppe.position.set(dx, dz, -dy);
        const snapSuffix = snapLabels.length > 0 ? ` · Eingerastet: ${snapLabels.join(", ")}` : "";
        if (f && "x" in f && typeof f.x === "number" && typeof f.y === "number") {
          const nx = bereinigen(f.x + dx);
          const ny = bereinigen(f.y + dy);
          const nz = bereinigen(Math.max(0, (f.z_mm ?? 0) + dz));
          setTransformInfo(`X ${nx} · Y ${ny} · Z ${nz} mm (Δ ${dx >= 0 ? "+" : ""}${dx}, ${dy >= 0 ? "+" : ""}${dy}, ${dz >= 0 ? "+" : ""}${dz})${snapSuffix}`);
        } else {
          setTransformInfo(`ΔX ${dx} · ΔY ${dy} · ΔZ ${dz} mm${snapSuffix}`);
        }
      } else if (interaktionRef.current === "drehen") {
        const dGrad = weltYGrad(dragStartQuat, transformAnker.quaternion);
        setTransformInfo(`Drehung: ${dGrad >= 0 ? "+" : ""}${dGrad}°`);
      }
    });

    szene.current = { renderer, scene, camera, controls, transformControls, transformAnker, gruppe, stlGruppe, formGruppe, auswahlGruppe, messGruppe, hoverGruppe, vorschauGruppe, flaechenGruppe, stlBereichGruppe, formHandleGruppe, snapGruppe, ausrichtGruppe, hilfGruppe, lokalGruppe, ebene, zeichnen };
    const groesseAnpassen = () => {
      const b = el.clientWidth;
      const h = el.clientHeight;
      if (b < 20 || h < 20) return;
      renderer.setSize(b, h);
      camera.aspect = b / h;
      camera.updateProjectionMatrix();
      zeichnen();
    };
    const beobachter = new ResizeObserver(() => {
      requestAnimationFrame(groesseAnpassen);
    });
    beobachter.observe(el);
    window.addEventListener("resize", groesseAnpassen);
    zeichnen();
    return () => {
      window.removeEventListener("resize", groesseAnpassen);
      themeObs?.disconnect();
      beobachter.disconnect();
      transformControls.detach();
      transformControls.disconnect();
      transformHelper.traverse((child) => {
        const m = child as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
      controls.dispose();
      renderer.dispose();
      szene.current = null;
    };
  }, [offen]);

  // Netze in die Bühne setzen
  useEffect(() => {
    const s = szene.current;
    if (!s) return;
    for (const kind of [...s.gruppe.children]) {
      s.gruppe.remove(kind);
      kind.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
    }
    const dx = modus === "gehaeuse" ? versaetze(netze) : netze.map(() => 0);
    netze.forEach((netz, i) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(netz.punkte, 3));
      geo.setIndex(netz.dreiecke);
      const flach = geo.toNonIndexed();
      flach.computeVertexNormals();
      geo.dispose();
      const mesh = new THREE.Mesh(flach, new THREE.MeshStandardMaterial({ color: FARBEN[i % FARBEN.length], roughness: 0.6, metalness: 0.05, clippingPlanes: [s.ebene] }));
      mesh.userData.teil = i;
      // Schnittfläche: im aufgeschnittenen Körper sieht man die Rückseiten, die in Signalfarbe erscheinen
      const innen = new THREE.Mesh(flach, new THREE.MeshBasicMaterial({ color: 0xd4572b, side: THREE.BackSide, clippingPlanes: [s.ebene] }));
      const kanten = new THREE.LineSegments(new THREE.EdgesGeometry(flach, 24), new THREE.LineBasicMaterial({ color: 0x162235, clippingPlanes: [s.ebene] }));
      const teilGruppe = new THREE.Group();
      teilGruppe.userData.teil = i;
      teilGruppe.add(mesh, innen, kanten);
      teilGruppe.position.x = dx[i];
      s.gruppe.add(teilGruppe);
    });
    if (netze.length && letzteKameraAuto.current === 0) {
      letzteKameraAuto.current = 1;
      const box = new THREE.Box3().setFromObject(s.gruppe);
      const mitte = box.getCenter(new THREE.Vector3());
      const groesse = box.getSize(new THREE.Vector3());
      s.controls.target.copy(mitte);
      const radius = Math.max(groesse.length() / 2, 10);
      const abstand = (radius / Math.tan((s.camera.fov * Math.PI) / 360)) * 0.9;
      const richtung = new THREE.Vector3(0.55, 0.45, 0.75).normalize();
      s.camera.position.copy(mitte).addScaledVector(richtung, abstand);
      s.camera.near = Math.max(0.5, abstand / 200);
      s.camera.far = abstand * 40;
      s.camera.updateProjectionMatrix();
      s.controls.update();
    } else if (!netze.length) {
      letzteKameraAuto.current = 0;
    }
    const andereMessnetze = !gleicheMessnetze(messNetzeRef.current, netze);
    messNetzeRef.current = netze;
    if (andereMessnetze) {
      messNetzRevision.current++;
      leereGruppe(s.messGruppe);
      setMessZustand((z) => messungZuruecksetzen(z));
    }
    if (host.current) {
      const grpBox = new THREE.Box3().setFromObject(s.gruppe);
      host.current.dataset.netzAnzahl = String(s.gruppe.children.length);
      host.current.dataset.netzSignatur = String(messNetzRevision.current);
      host.current.dataset.sichtbareMeshTeile = String(s.gruppe.children.length + s.stlGruppe.children.length);
      host.current.dataset.netzBox = grpBox.isEmpty()
        ? ""
        : JSON.stringify({
            min: [bereinigen(grpBox.min.x), bereinigen(-grpBox.max.z), bereinigen(grpBox.min.y)],
            max: [bereinigen(grpBox.max.x), bereinigen(-grpBox.min.z), bereinigen(grpBox.max.y)],
          });
      host.current.dataset.netzTeile = JSON.stringify(
        s.gruppe.children.map((kind) => {
          const kb = new THREE.Box3().setFromObject(kind);
          return {
            min: [bereinigen(kb.min.x), bereinigen(-kb.max.z), bereinigen(kb.min.y)],
            max: [bereinigen(kb.max.x), bereinigen(-kb.min.z), bereinigen(kb.max.y)],
          };
        }),
      );
    }
    s.zeichnen();
  }, [netze, offen]);

  useEffect(() => {
    const s = szene.current;
    if (!s || !offen) return;
    s.stlGruppe.traverse((o) => {
      const m = o as THREE.Mesh | THREE.LineSegments;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else if (mat) mat.dispose();
    });
    s.stlGruppe.clear();
    const loader = new STLLoader();
    (teile ?? []).forEach((t, idx) => {
      if (!t.mesh_stl || t.sichtbar === false) return;
      if (netze.some((n) => n.teil === t.id)) return;
      if (versteckt.includes(`${t.id}:${t.name}`)) return;
      try {
        const raw = window.atob(t.mesh_stl.stl_b64);
        const bytes = new Uint8Array(raw.length);
        for (let k = 0; k < raw.length; k++) bytes[k] = raw.charCodeAt(k);
        const geo = loader.parse(bytes.buffer);
        const posAttr = geo.getAttribute("position");
        if (!posAttr || posAttr.count === 0) {
          geo.dispose();
          return;
        }
        const [sx, sy, sz] = t.mesh_stl.skala ?? [1, 1, 1];
        if (sx !== 1 || sy !== 1 || sz !== 1) geo.scale(sx, sy, sz);
        geo.computeBoundingBox();
        geo.computeVertexNormals();
        const mesh = new THREE.Mesh(
          geo,
          new THREE.MeshStandardMaterial({
            color: FARBEN[idx % FARBEN.length],
            roughness: 0.6,
            metalness: 0.05,
            clippingPlanes: [s.ebene],
          }),
        );
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const kanten = new THREE.LineSegments(
          new THREE.EdgesGeometry(geo, 24),
          new THREE.LineBasicMaterial({ color: 0x1e293b, transparent: true, opacity: 0.35, clippingPlanes: [s.ebene] }),
        );
        const bb = geo.boundingBox;
        const ab = aussenBox(t);
        const cx = ab ? (ab[0] + ab[2]) / 2 : bb ? (bb.min.x + bb.max.x) / 2 : 0;
        const cy = ab ? (ab[1] + ab[3]) / 2 : bb ? (bb.min.y + bb.max.y) / 2 : 0;
        const drehGruppe = new THREE.Group();
        mesh.position.set(-cx, -cy, 0);
        kanten.position.set(-cx, -cy, 0);
        drehGruppe.add(mesh, kanten);
        drehGruppe.position.set(cx, cy, 0);
        drehGruppe.rotation.z = ((t.drehung || 0) * Math.PI) / 180;
        const teilGruppe = new THREE.Group();
        teilGruppe.userData.teilId = t.id;
        teilGruppe.add(drehGruppe);
        teilGruppe.position.set(t.x_mm, t.y_mm, t.z_mm ?? 0);
        s.stlGruppe.add(teilGruppe);
      } catch {
        // Ungültige STL-Daten ignorieren
      }
    });
    if (s.stlGruppe.children.length > 0 && s.gruppe.children.length === 0 && letzteKameraAuto.current === 0) {
      letzteKameraAuto.current = 1;
      const box = new THREE.Box3().setFromObject(s.stlGruppe);
      const mitte = box.getCenter(new THREE.Vector3());
      const groesse = box.getSize(new THREE.Vector3());
      s.controls.target.copy(mitte);
      const radius = Math.max(groesse.length() / 2, 10);
      const abstand = (radius / Math.tan((s.camera.fov * Math.PI) / 360)) * 0.9;
      const richtung = new THREE.Vector3(0.55, 0.45, 0.75).normalize();
      s.camera.position.copy(mitte).addScaledVector(richtung, abstand);
      s.camera.near = Math.max(0.5, abstand / 200);
      s.camera.far = abstand * 40;
      s.camera.updateProjectionMatrix();
      s.controls.update();
    }
    if (host.current) {
      host.current.dataset.stlVorschauAnzahl = String(s.stlGruppe.children.length);
      host.current.dataset.sichtbareMeshTeile = String(s.gruppe.children.length + s.stlGruppe.children.length);
    }
    s.zeichnen();
  }, [teile, netze, versteckt, offen]);

  // Parametrische Form-Proxies, Auswahl-Hervorhebung und TransformControls synchronisieren
  useEffect(() => {
    const s = szene.current;
    if (!s) return;
    disposeGroup(s.formGruppe);
    disposeGroup(s.auswahlGruppe);
    s.auswahlGruppe.position.set(0, 0, 0);
    s.auswahlGruppe.rotation.set(-Math.PI / 2, 0, 0);
    s.auswahlGruppe.updateMatrixWorld(true);

    const teileListe: Eigenteil[] = teile ?? (formen ? [{
      id: aktivTeilId || "E1",
      name: "Teil",
      hoehe_mm: teilHoehe,
      boden_mm: 0,
      anzahl: 1,
      formen,
      notiz: "",
      platziert: false,
      x_mm: 0,
      y_mm: 0,
      z_mm: 0,
      drehung: 0,
      kante_oben_art: "keine",
      kante_oben_mm: 0,
      kante_unten_mm: 0,
    }] : []);

    for (const t of teileListe) {
      if (t.sichtbar === false) continue;
      if (t.mesh_stl) {
        const mb = meshStlBox(t);
        if (mb) {
          const geo = new THREE.BoxGeometry(Math.max(0.4, mb[3] - mb[0]), Math.max(0.4, mb[4] - mb[1]), Math.max(0.4, mb[5] - mb[2]));
          const proxy = new THREE.Mesh(
            geo,
            new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }),
          );
          proxy.position.set((t.x_mm ?? 0) + (mb[0] + mb[3]) / 2, (t.y_mm ?? 0) + (mb[1] + mb[4]) / 2, (t.z_mm ?? 0) + (mb[2] + mb[5]) / 2);
          proxy.rotation.z = ((t.drehung ?? 0) * Math.PI) / 180;
          proxy.userData.teilId = t.id;
          proxy.userData.formIndex = null;
          s.formGruppe.add(proxy);
        }
      }
      if (netze.length === 0 && !modus) {
        t.formen.forEach((f, i) => {
          if (f.sichtbar === false || f.aktiv === false || f.loch || f.operation === "abziehen") return;
          const { geo, mitte: lokalMitte } = formGeometrie(f, t.hoehe_mm);
          const { mitte, rotZ } = teilFormWeltPunkt(t, f, lokalMitte);
          const fb = new THREE.Mesh(
            geo,
            new THREE.MeshStandardMaterial({ color: FARBEN[0], roughness: 0.65, metalness: 0.05 }),
          );
          fb.position.set(mitte[0], mitte[1], mitte[2]);
          fb.rotation.z = rotZ;
          const fbKanten = new THREE.LineSegments(
            new THREE.EdgesGeometry(geo, 24),
            new THREE.LineBasicMaterial({ color: 0x162235 }),
          );
          fbKanten.position.copy(fb.position);
          fbKanten.rotation.z = rotZ;
          s.formGruppe.add(fb, fbKanten);
        });
      }
      t.formen.forEach((f, i) => {
        if (f.sichtbar === false) return;
        const { geo, mitte: lokalMitte } = formGeometrie(f, t.hoehe_mm);
        const { mitte, rotZ } = teilFormWeltPunkt(t, f, lokalMitte);
        const proxy = new THREE.Mesh(
          geo,
          new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }),
        );
        proxy.position.set(mitte[0], mitte[1], mitte[2]);
        proxy.rotation.z = rotZ;
        proxy.userData.teilId = t.id;
        proxy.userData.formIndex = i;
        proxy.userData.istLoch = Boolean(f.loch);
        s.formGruppe.add(proxy);
      });
    }

    const ziele: AuswahlZiel3D[] = auswahlZiele !== undefined
      ? auswahlZiele
      : auswahl !== null && (aktivTeilId || teileListe[0]?.id)
        ? [{ teilId: aktivTeilId || teileListe[0].id, formIndex: auswahl }]
        : [];

    const gewaehlteEintraege: Array<{ teil: Eigenteil; form: Form; index: number }> = [];
    for (const z of ziele) {
      const t = teileListe.find((x) => x.id === z.teilId);
      if (!t || t.sichtbar === false) continue;
      if (z.formIndex !== null) {
        const f = t.formen[z.formIndex];
        if (f && f.sichtbar !== false) gewaehlteEintraege.push({ teil: t, form: f, index: z.formIndex });
      } else {
        if (t.mesh_stl) {
          const mb = meshStlBox(t);
          if (mb) {
            gewaehlteEintraege.push({
              teil: t,
              form: { typ: "rechteck", x: mb[0], y: mb[1], b: mb[3] - mb[0], t: mb[4] - mb[1], z_mm: mb[2], h_mm: mb[5] - mb[2], loch: false },
              index: -1,
            });
          }
        }
        t.formen.forEach((f, idx) => {
          if (f.sichtbar !== false && !f.loch) gewaehlteEintraege.push({ teil: t, form: f, index: idx });
        });
      }
    }

    if (gewaehlteEintraege.length > 0) {
      const gesamtBox = new THREE.Box3();
      let ersterRotZ = 0;
      gewaehlteEintraege.forEach(({ teil: t, form: f, index }, idx) => {
        const { geo, mitte: lokalMitte } = formGeometrie(f, t.hoehe_mm);
        const { mitte, rotZ } = teilFormWeltPunkt(t, f, lokalMitte);
        if (idx === 0) ersterRotZ = rotZ;
        const istCutter = Boolean(
          boolPreview?.cutterZiele.some((cz) => cz.teilId === t.id && (cz.formIndex === null || cz.formIndex === index)),
        );
        const previewFarbe =
          boolPreview?.op === "abziehen" ? 0xef4444 : boolPreview?.op === "schnittmenge" ? 0x0284c7 : 0x00ae42;
        const huelle = new THREE.Mesh(
          geo,
          new THREE.MeshBasicMaterial({
            color: istCutter ? previewFarbe : f.loch ? 0xe11d48 : 0x0ea5e9,
            transparent: true,
            opacity: istCutter ? 0.42 : 0.16,
            depthTest: false,
          }),
        );
        huelle.position.set(mitte[0], mitte[1], mitte[2]);
        huelle.rotation.z = rotZ;
        huelle.renderOrder = 7;

        const rahmen = new THREE.LineSegments(
          new THREE.EdgesGeometry(geo, 15),
          new THREE.LineBasicMaterial({ color: f.loch ? 0xf43f5e : 0x38bdf8, depthTest: !boolPreview }),
        );
        rahmen.position.copy(huelle.position);
        rahmen.rotation.z = rotZ;
        rahmen.renderOrder = 8;
        s.auswahlGruppe.add(huelle, rahmen);
        huelle.updateMatrixWorld(true);
        const meshBox = index === -1 ? teilWeltBox(t) : null;
        if (meshBox) {
          const [x0, y0, z0, x1, y1, z1] = meshBox;
          gesamtBox.expandByPoint(new THREE.Vector3(x0, z0, -y1));
          gesamtBox.expandByPoint(new THREE.Vector3(x1, z1, -y0));
        } else {
          gesamtBox.expandByObject(huelle, true);
        }
      });

      const boxMitte = gesamtBox.getCenter(new THREE.Vector3());
      const drehbar = gewaehlteEintraege.length === 1 && (ziele[0]?.formIndex === null || formHatDrehachse(gewaehlteEintraege[0].form));
      const zeigeGizmo =
        !messModus &&
        !kanteModus &&
        (interaktionModus === "verschieben" || (interaktionModus === "drehen" && drehbar));

      if (zeigeGizmo) {
        // boxMitte ist bereits in Weltkoordinaten (x, y_oben, z_hinten)
        s.transformAnker.position.copy(boxMitte);
        s.transformAnker.rotation.set(-Math.PI / 2, 0, interaktionModus === "drehen" && drehbar ? ersterRotZ : 0);
        s.transformAnker.updateMatrixWorld(true);
        s.transformControls.attach(s.transformAnker);
        if (interaktionModus === "verschieben") {
          s.transformControls.setMode("translate");
          s.transformControls.showX = true;
          s.transformControls.showY = true;
          s.transformControls.showZ = true;
          s.transformControls.setTranslationSnap(null);
        } else {
          s.transformControls.setMode("rotate");
          s.transformControls.showX = false;
          s.transformControls.showY = false;
          s.transformControls.showZ = true;
          s.transformControls.setRotationSnap(fangAn ? THREE.MathUtils.degToRad(15) : null);
        }
        s.transformControls.getHelper().visible = true;
        s.transformControls.enabled = true;
      } else {
        s.transformControls.detach();
        s.transformControls.getHelper().visible = false;
        s.transformControls.enabled = false;
      }
      if (host.current) {
        host.current.dataset.auswahlBox = JSON.stringify({
          min: [bereinigen(gesamtBox.min.x), bereinigen(-gesamtBox.max.z), bereinigen(gesamtBox.min.y)],
          max: [bereinigen(gesamtBox.max.x), bereinigen(-gesamtBox.min.z), bereinigen(gesamtBox.max.y)],
          mitte: [bereinigen(boxMitte.x), bereinigen(-boxMitte.z), bereinigen(boxMitte.y)],
        });
        host.current.dataset.gizmoPos = zeigeGizmo
          ? JSON.stringify([bereinigen(s.transformAnker.position.x), bereinigen(-s.transformAnker.position.z), bereinigen(s.transformAnker.position.y)])
          : "";
        if (zeigeGizmo) {
          s.camera.updateMatrixWorld();
          const rect = s.renderer.domElement.getBoundingClientRect();
          const dist = s.camera.position.distanceTo(s.transformAnker.position);
          const arm = Math.max(3, dist * 0.085);
          const proj = (v: THREE.Vector3) => {
            const p = v.clone().project(s.camera);
            return [Math.round(((p.x + 1) / 2) * rect.width), Math.round(((1 - p.y) / 2) * rect.height)];
          };
          const [cx, cy] = proj(s.transformAnker.position);
          const [xx, xy] = proj(s.transformAnker.position.clone().add(new THREE.Vector3(arm, 0, 0)));
          const [yx, yy] = proj(s.transformAnker.position.clone().add(new THREE.Vector3(0, 0, -arm)));
          host.current.dataset.gizmoPx = JSON.stringify({ cx, cy, xx, xy, yx, yy });
        } else {
          host.current.dataset.gizmoPx = "";
        }
      }
    } else {
      s.transformControls.detach();
      s.transformControls.getHelper().visible = false;
      s.transformControls.enabled = false;
      if (host.current) {
        host.current.dataset.auswahlBox = "";
        host.current.dataset.gizmoPos = "";
        host.current.dataset.gizmoPx = "";
      }
    }
    s.zeichnen();
  }, [teile, aktivTeilId, auswahlZiele, formen, teilHoehe, auswahl, interaktionModus, raster, fangAn, messModus, kanteModus, boolPreview, offen]);

  // Schnittebene setzen
  useEffect(() => {
    const s = szene.current;
    if (!s) return;
    if (schnittAchse === "aus" || (!netze.length && !s.stlGruppe.children.length)) {
      s.ebene.set(new THREE.Vector3(0, -1, 0), 1e6);
      setSchnittMm(null);
      s.zeichnen();
      return;
    }
    const box = new THREE.Box3();
    if (s.gruppe.children.length) box.expandByObject(s.gruppe);
    if (s.stlGruppe.children.length) box.expandByObject(s.stlGruppe);
    if (box.isEmpty()) return;
    const bereich = bereichModell([box.min.x, box.min.y, box.min.z], [box.max.x, box.max.y, box.max.z], schnittAchse);
    const pos = schnittPosition(bereich, schnittAnteil);
    const e = schnittEbene(schnittAchse, pos, schnittUmkehr);
    s.ebene.set(new THREE.Vector3(...e.normal), e.konstante);
    setSchnittMm({ pos, von: bereich[0], bis: bereich[1] });
    s.zeichnen();
  }, [schnittAchse, schnittAnteil, schnittUmkehr, netze, teile, offen]);

  const messTreffer = useCallback((strahl: THREE.Raycaster) => {
    const s = szene.current;
    if (!s) return;
    // Bei einem Vorschaufehler darf nur das direkt geladene STL-Netz getroffen werden.
    const gruppen = statusRef.current === "fehler" ? [s.stlGruppe] : [s.gruppe, s.stlGruppe];
    const sichtbareNetze = gruppen.flatMap((gruppe) => gruppe.children.filter((kind) => kind.visible));
    return strahl
      .intersectObjects(sichtbareNetze, true)
      .find((t) => (t.object as THREE.Mesh).isMesh && (t.object as THREE.Mesh).material instanceof THREE.MeshStandardMaterial
        && s.ebene.distanceToPoint(t.point) >= 0);
  }, []);

  const messKlick = useCallback((strahl: THREE.Raycaster, flaecheDirekt: boolean) => {
    const treffer = messTreffer(strahl);
    if (!treffer?.face) return;
    const mesh = treffer.object as THREE.Mesh;
    let versatz = 0;
    let teilIndex = -1;
    let teilId = "";
    let knoten: THREE.Object3D | null = mesh;
    while (knoten) {
      if (teilIndex < 0 && typeof knoten.userData?.teil === "number") {
        teilIndex = knoten.userData.teil;
        versatz = knoten.position.x;
      }
      if (!teilId && knoten.userData?.teilId) teilId = String(knoten.userData.teilId);
      knoten = knoten.parent;
    }
    const netzState = teilIndex >= 0 ? netzeRef.current[teilIndex] : undefined;
    if (!teilId && netzState?.teil) teilId = netzState.teil;
    const tObj = teileRef.current?.find((t) => t.id === teilId);
    const pick = pickAusHit({
      mesh,
      face: treffer.face,
      point: treffer.point,
      versatzX: versatz,
      netz: netzState ? { punkte: netzState.punkte, dreiecke: netzState.dreiecke } : null,
      genau: tObj?.mesh_stl ? "ungefaehr" : "exakt",
      teilSchluessel: teilId || `i${teilIndex}`,
      achsen: messAchsen(tObj),
      flaecheDirekt,
    });
    setMessZustand((z) => merkmalWaehlen(z, pick));
  }, [messTreffer]);

  useEffect(() => {
    const s = szene.current;
    if (!s) return;
    const box = new THREE.Box3();
    if (s.gruppe.children.length) box.expandByObject(s.gruppe);
    if (s.stlGruppe.children.length) box.expandByObject(s.stlGruppe);
    const massstab = box.isEmpty() ? 80 : Math.max(box.getSize(new THREE.Vector3()).length(), 20);
    zeichneMessungen(s.messGruppe, messZustand, massstab);
    s.zeichnen();
  }, [messZustand, offen]);

  // Klick zum Auswählen, Messen, Flächen-/Kantenwahl
  useEffect(() => {
    const el = host.current;
    if (!el || !offen) return;
    let start: { x: number; y: number } | null = null;
    let handleDrag: {
      achse: "x" | "y" | "z";
      seite: "min" | "max";
      startBox: { min: [number, number, number]; max: [number, number, number] };
      origin: THREE.Vector3;
      axisWorld: THREE.Vector3;
      startT: number;
      maxBounds: [number, number, number];
      istDelta?: boolean;
      startDelta?: number;
      vor?: 1 | -1;
    } | null = null;
    let formHandleDrag: {
      pointerId: number;
      formIndex: number;
      feld: MassFeld;
      label: string;
      startWert: number;
      aktWert: number;
      origin: THREE.Vector3;
      axisWorld: THREE.Vector3;
      startT: number;
      faktor: number;
      vor: 1 | -1;
    } | null = null;

    const rayLineParam = (ray: THREE.Ray, origin: THREE.Vector3, dir: THREE.Vector3): number => {
      const w0 = ray.origin.clone().sub(origin);
      const a = ray.direction.dot(ray.direction);
      const b = ray.direction.dot(dir);
      const c = dir.dot(dir);
      const d = ray.direction.dot(w0);
      const e = dir.dot(w0);
      const denom = a * c - b * b;
      if (Math.abs(denom) < 1e-8) return 0;
      return (a * e - b * d) / denom;
    };

    let flaecheZug: { art: "rechteck" | "kreis" | "polygon"; start: Punkt; pointerId: number } | null = null;
    const lageVon = (teilId: string): LageKontext | null => {
      const netz = netzeRef.current.find((n) => n.teil === teilId);
      const teil = teileRef.current?.find((t) => t.id === teilId);
      if (!netz?.lage) return null;
      return { ...netz.lage, drehMitte: netz.lage.dreh_mitte ?? [0, 0, 0], dreh3d: teil?.dreh3d };
    };
    const uvVomStrahl = (strahl: THREE.Raycaster): Punkt | null => {
      const direkt = flaecheDirektRef.current;
      const s = szene.current;
      if (!direkt || !s) return null;
      const lage = lageVon(direkt.flaeche.teilId);
      if (!lage) return null;
      s.gruppe.updateMatrixWorld(true);
      const inv = s.gruppe.matrixWorld.clone().invert();
      const o = strahl.ray.origin.clone().applyMatrix4(inv);
      const dir = strahl.ray.direction.clone().transformDirection(inv);
      const ursprung = modellNachNetz(direkt.flaeche.ebene.ursprung, lage);
      const normal = richtungNachNetz(direkt.flaeche.ebene.normal, lage);
      const nenner = dir.x * normal[0] + dir.y * normal[1] + dir.z * normal[2];
      if (Math.abs(nenner) < 1e-8) return null;
      const tt = ((ursprung[0] - o.x) * normal[0] + (ursprung[1] - o.y) * normal[1] + (ursprung[2] - o.z) * normal[2]) / nenner;
      if (tt < 0) return null;
      const treffer: [number, number, number] = [o.x + dir.x * tt, o.y + dir.y * tt, o.z + dir.z * tt];
      return uvVonPunkt(direkt.flaeche.ebene, netzNachModell(treffer, lage));
    };
    const uvGefangen = (uv: Punkt): Punkt => {
      const direkt = flaecheDirektRef.current;
      if (!direkt?.fangAn) return uv;
      return fangAufEbene(uv, fangZieleDerFlaeche(direkt.flaeche), Math.max(direkt.raster, 1.5), direkt.raster).punkt;
    };
    const strahlVonEreignis = (e: PointerEvent, s: NonNullable<typeof szene.current>): THREE.Raycaster => {
      const rect = s.renderer.domElement.getBoundingClientRect();
      const mausPos = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      const strahl = new THREE.Raycaster();
      strahl.setFromCamera(mausPos, s.camera);
      return strahl;
    };

    const runter = (e: PointerEvent) => {
      const s = szene.current;
      if (!s || e.target !== s.renderer.domElement) {
        start = null;
        return;
      }
      start = { x: e.clientX, y: e.clientY };
      if (flaecheDirektRef.current?.zeichnet && !messModusRef.current && e.button === 0 && interaktionRef.current === "flaeche") {
        const uv = uvVomStrahl(strahlVonEreignis(e, s));
        if (uv) {
          const p = uvGefangen(uv);
          const art = flaecheDirektRef.current.entwurf.werkzeug;
          if (art !== "polygon") s.controls.enabled = false;
          flaecheZug = { art, start: p, pointerId: e.pointerId };
          return;
        }
      }
      if (formGriffeAktivRef.current && interaktionRef.current === "auswahl" && !stlBereichKlickRef.current && !messModusRef.current && !kanteModusRef.current && s.formHandleGruppe.children.length > 0 && e.button === 0 && !formHandleDrag) {
        const rect = s.renderer.domElement.getBoundingClientRect();
        const mausPos = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
        const strahl = new THREE.Raycaster();
        strahl.setFromCamera(mausPos, s.camera);
        const fhHit = strahl.intersectObjects(s.formHandleGruppe.children, false)[0];
        if (fhHit && fhHit.object.userData?.formHandle) {
          const fh = fhHit.object.userData.formHandle as {
            formIndex: number;
            feld: MassFeld;
            label: string;
            wert: number;
            localAxis: [number, number, number];
            faktor: number;
            vor: 1 | -1;
          };
          const [lx, ly, lz] = fh.localAxis;
          const axisWorld = new THREE.Vector3(lx, lz, -ly).normalize();
          const origin = fhHit.object.getWorldPosition(new THREE.Vector3());
          const startT = rayLineParam(strahl.ray, origin, axisWorld);
          s.controls.enabled = false;
          s.renderer.domElement.style.cursor = "grabbing";
          onFormMasseStartRef.current?.();
          formHandleDrag = {
            pointerId: e.pointerId,
            formIndex: fh.formIndex,
            feld: fh.feld,
            label: fh.label,
            startWert: fh.wert,
            aktWert: fh.wert,
            origin,
            axisWorld,
            startT,
            faktor: fh.faktor,
            vor: fh.vor,
          };
          e.stopPropagation();
          return;
        }
      }
      if (stlBereichKlickRef.current && stlBereichRef.current && onStlBereichBoxChangeRef.current) {
        const rect = s.renderer.domElement.getBoundingClientRect();
        const mausPos = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
        const strahl = new THREE.Raycaster();
        strahl.setFromCamera(mausPos, s.camera);
        const handles = s.stlBereichGruppe.children.filter((c) => Boolean(c.userData?.stlHandle || c.userData?.stlDeltaHandle));
        const hHit = strahl.intersectObjects(handles, false)[0];
        if (hHit) {
          const istDelta = Boolean(hHit.object.userData?.stlDeltaHandle);
          const rStr = stlBereichRef.current.richtung ?? "+x";
          const { achse, seite } = istDelta
            ? { achse: rStr.slice(1) as "x" | "y" | "z", seite: (rStr.startsWith("-") ? "min" : "max") as "min" | "max" }
            : (hHit.object.userData.stlHandle as { achse: "x" | "y" | "z"; seite: "min" | "max" });
          const tObj = teileRef.current?.find((t) => t.id === stlBereichRef.current?.teilId);
          const mb = tObj ? meshStlBox(tObj) : null;
          if (tObj && mb) {
            const gd = ((tObj.drehung ?? 0) * Math.PI) / 180;
            const localDir = achse === "x"
              ? new THREE.Vector3(Math.cos(gd), Math.sin(gd), 0)
              : achse === "y"
                ? new THREE.Vector3(-Math.sin(gd), Math.cos(gd), 0)
                : new THREE.Vector3(0, 0, 1);
            // Modell -> Szene (-PI/2 um X): (x, y, z) -> (x, z, -y)
            const axisWorld = new THREE.Vector3(localDir.x, localDir.z, -localDir.y).normalize();
            const origin = hHit.object.getWorldPosition(new THREE.Vector3());
            const startT = rayLineParam(strahl.ray, origin, axisWorld);
            s.controls.enabled = false;
            handleDrag = {
              achse,
              seite,
              startBox: {
                min: [...stlBereichRef.current.box.min] as [number, number, number],
                max: [...stlBereichRef.current.box.max] as [number, number, number],
              },
              origin,
              axisWorld,
              startT,
              maxBounds: [bereinigen(mb[3] - mb[0]), bereinigen(mb[4] - mb[1]), bereinigen(mb[5] - mb[2])],
              istDelta,
              startDelta: stlBereichRef.current.deltaMm ?? 0,
              vor: seite === "min" ? -1 : 1,
            };
            e.stopPropagation();
          }
        }
      }
    };

    const bewegenHandle = (e: PointerEvent) => {
      const s = szene.current;
      if (s && flaecheZug && flaecheZug.art !== "polygon" && flaecheDirektRef.current) {
        const uv = uvVomStrahl(strahlVonEreignis(e, s));
        if (!uv) return;
        const p = uvGefangen(uv);
        const basis = flaecheDirektRef.current.entwurf;
        if (flaecheZug.art === "kreis") {
          const kreis = kreisAusZug(flaecheZug.start, p);
          if (kreis) onFlaecheEntwurfRef.current?.({ ...basis, kreis });
        } else {
          const rechteck = rechteckAusZug(flaecheZug.start, p);
          if (rechteck) onFlaecheEntwurfRef.current?.({ ...basis, rechteck });
        }
        return;
      }
      if (s && formHandleDrag) {
        if (e.pointerId !== formHandleDrag.pointerId) return;
        if (!formGriffeAktivRef.current || interaktionRef.current !== "auswahl") {
          formMassZugAbbrechenRef.current?.();
          return;
        }
        const rect = s.renderer.domElement.getBoundingClientRect();
        const mausPos = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
        const strahl = new THREE.Raycaster();
        strahl.setFromCamera(mausPos, s.camera);
        const curT = rayLineParam(strahl.ray, formHandleDrag.origin, formHandleDrag.axisWorld);
        const delta = (curT - formHandleDrag.startT) * formHandleDrag.vor * formHandleDrag.faktor;
        const schritt = e.altKey ? 0.1 : rasterRef.current > 0 ? rasterRef.current : 1;
        const gerastet = Math.round((formHandleDrag.startWert + delta) / schritt) * schritt;
        const neuWert = bereinigen(Math.max(MASS_MIN_MM, Math.min(500, gerastet)));
        if (neuWert !== formHandleDrag.aktWert) {
          formHandleDrag.aktWert = neuWert;
          onFormMasseRef.current?.(formHandleDrag.formIndex, formHandleDrag.feld, String(neuWert), "zug");
        }
        setTransformInfo(`${formHandleDrag.label}: ${String(neuWert).replace(".", ",")} mm`);
        return;
      }
      if (!s || !handleDrag || !onStlBereichBoxChangeRef.current) return;
      const rect = s.renderer.domElement.getBoundingClientRect();
      const mausPos = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      const strahl = new THREE.Raycaster();
      strahl.setFromCamera(mausPos, s.camera);
      const curT = rayLineParam(strahl.ray, handleDrag.origin, handleDrag.axisWorld);
      const delta = bereinigen(curT - handleDrag.startT);
      if (handleDrag.istDelta && onStlDeltaChangeRef.current) {
        const vor = handleDrag.vor ?? 1;
        const neuDelta = bereinigen(Math.round(((handleDrag.startDelta ?? 0) + vor * delta) * 2) / 2);
        onStlDeltaChangeRef.current(neuDelta);
        return;
      }
      const ai = handleDrag.achse === "x" ? 0 : handleDrag.achse === "y" ? 1 : 2;
      const neuMin = [...handleDrag.startBox.min] as [number, number, number];
      const neuMax = [...handleDrag.startBox.max] as [number, number, number];
      if (handleDrag.seite === "min") {
        neuMin[ai] = bereinigen(Math.max(0, Math.min(neuMax[ai] - 0.5, handleDrag.startBox.min[ai] + delta)));
      } else {
        neuMax[ai] = bereinigen(Math.min(handleDrag.maxBounds[ai], Math.max(neuMin[ai] + 0.5, handleDrag.startBox.max[ai] + delta)));
      }
      onStlBereichBoxChangeRef.current({ min: neuMin, max: neuMax });
    };

    const hoch = (e: PointerEvent) => {
      const s = szene.current;
      if (flaecheZug && s) {
        const zug = flaecheZug;
        flaecheZug = null;
        s.controls.enabled = true;
        const gezogen = start ? Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4 : false;
        if (zug.art === "polygon" && !gezogen && flaecheDirektRef.current) {
          const basis = flaecheDirektRef.current.entwurf;
          const erste = basis.polygon[0];
          const nah = erste && Math.hypot(zug.start[0] - erste[0], zug.start[1] - erste[1]) <= Math.max(1.2, flaecheDirektRef.current.raster);
          if (basis.polygon.length >= 3 && nah) onFlaecheEntwurfRef.current?.({ ...basis, polygonGeschlossen: true });
          else onFlaecheEntwurfRef.current?.({ ...basis, polygon: [...basis.polygon, zug.start], polygonGeschlossen: false });
        }
        start = null;
        return;
      }
      if (formHandleDrag) {
        if (e.pointerId !== formHandleDrag.pointerId) return;
        const geaendert = formHandleDrag.aktWert !== formHandleDrag.startWert;
        formHandleDrag = null;
        if (s) {
          s.controls.enabled = true;
          s.renderer.domElement.style.cursor = "grab";
        }
        setTransformInfo("");
        onFormMasseEndRef.current?.(geaendert);
        start = null;
        return;
      }
      if (handleDrag) {
        const gezogen = start ? Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4 : false;
        handleDrag = null;
        if (s) s.controls.enabled = true;
        if (gezogen) {
          start = null;
          return;
        }
      }
      if (!s || !start || e.target !== s.renderer.domElement) return;
      if (transformZiehenRef.current || gizmoWarAktivRef.current || s.transformControls.dragging || s.transformControls.axis !== null) return;
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4) return; // gezogen = gedreht, nicht geklickt
      const rect = s.renderer.domElement.getBoundingClientRect();
      const mausPos = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      const strahl = new THREE.Raycaster();
      strahl.setFromCamera(mausPos, s.camera);

      const sichtbareNetze = [...s.gruppe.children.filter((o) => o.visible), ...s.stlGruppe.children.filter((o) => o.visible)];

      // 1. Messmodus: bei laufender Vorschau denselben Klick am aktuellen Netz auswerten.
      if (messModusRef.current) {
        const flaecheDirekt = e.shiftKey;
        messaktion(() => messKlick(strahl, flaecheDirekt), true);
        return;
      }

      // 1b. Selektive 3D-Kantenauswahl (Phase 9)
      if ((kantenAuswahlAktivRef.current || interaktionRef.current === "kante_bearbeiten") && onKanteWaehlenRef.current) {
        const treffer = strahl
          .intersectObjects(sichtbareNetze, true)
          .filter((t) => (t.object as THREE.Mesh).isMesh && (t.object as THREE.Mesh).material instanceof THREE.MeshStandardMaterial)
          .filter((t) => s.ebene.distanceToPoint(t.point) >= 0)[0];
        if (!treffer) return;
        const versatz = (treffer.object.parent as THREE.Object3D).position.x;
        const modellPunkt = szeneZuModell([treffer.point.x, treffer.point.y, treffer.point.z], versatz);
        const tObj = teileRef.current?.find((t) => t.id === aktivTeilIdRef.current) ?? teileRef.current?.[0];
        const lokalPunkt = weltPunktZuLokal(modellPunkt, tObj);
        const kanten = lokaleKantenFuerTeil(tObj, netzeRef.current);
        const kante = naechsteKante(lokalPunkt, kanten);
        if (kante) {
          setAuswahlInfo(`Kante gewählt (${kante.typ}, ${kante.laenge ?? 0} mm).`);
          onKanteWaehlenRef.current({
            id: kante.id,
            typ: kante.typ,
            mitte: kante.mitte,
            rel_mitte: kante.rel_mitte,
            flaechen_normalen: kante.flaechen_normalen,
            p1: kante.p1,
            p2: kante.p2,
            richtung: kante.richtung,
            laenge: kante.laenge,
          });
        }
        return;
      }

      // 2. Kantenwahl (nur wenn Kanten-Checkbox aktiv oder in Flächenmodus mit Shift)
      if ((kanteModusRef.current || (e.shiftKey && interaktionRef.current === "flaeche")) && onKanteRef.current) {
        const treffer = strahl
          .intersectObjects(sichtbareNetze, true)
          .filter((t) => (t.object as THREE.Mesh).isMesh && (t.object as THREE.Mesh).material instanceof THREE.MeshStandardMaterial)
          .filter((t) => s.ebene.distanceToPoint(t.point) >= 0)[0];
        if (!treffer) return;
        const versatz = (treffer.object.parent as THREE.Object3D).position.x;
        const modellPunkt = szeneZuModell([treffer.point.x, treffer.point.y, treffer.point.z], versatz);
        const box = new THREE.Box3().setFromObject(treffer.object);
        const zMitte = (box.min.y + box.max.y) / 2;
        const lage: "oben" | "unten" = treffer.point.y >= zMitte ? "oben" : "unten";
        setAuswahlInfo(`Kante „${lage}“ gewählt (z ${modellPunkt[2]} mm).`);
        onKanteRef.current(lage);
        return;
      }

      // 3. Flächenwahl für Bohrung (NUR bei ausdrücklich aktiviertem Bohrungswerkzeug)
      if (interaktionRef.current === "flaeche" && onFlaecheRef.current) {
        const treffer = strahl
          .intersectObjects(sichtbareNetze, true)
          .filter((t) => (t.object as THREE.Mesh).isMesh && (t.object as THREE.Mesh).material instanceof THREE.MeshStandardMaterial)
          .filter((t) => s.ebene.distanceToPoint(t.point) >= 0)[0];
        if (!treffer || !treffer.face) return;
        if (onPlanareRef.current && typeof treffer.faceIndex === "number") {
          let knoten: THREE.Object3D | null = treffer.object;
          let teilIndex = -1;
          while (knoten) {
            if (typeof knoten.userData?.teil === "number") {
              teilIndex = knoten.userData.teil;
              break;
            }
            knoten = knoten.parent;
          }
          const netzWahl = teilIndex >= 0 ? netzeRef.current[teilIndex] : undefined;
          const lageWahl = netzWahl ? lageVon(netzWahl.teil) : null;
          if (netzWahl && lageWahl) {
            const ergebnis = flaecheAusNetz(netzWahl.punkte, netzWahl.dreiecke, treffer.faceIndex, lageWahl, netzWahl.teil, netzWahl.kanten ?? []);
            onPlanareRef.current(ergebnis);
            setAuswahlInfo("gebogen" in ergebnis ? ergebnis.meldung : "Ebene Fläche gewählt.");
          }
        }
        const versatz = (treffer.object.parent as THREE.Object3D).position.x;
        const modellPunkt = szeneZuModell([treffer.point.x, treffer.point.y, treffer.point.z], versatz);
        const nm = new THREE.Matrix3().getNormalMatrix(treffer.object.matrixWorld);
        const n = treffer.face.normal.clone().applyMatrix3(nm).normalize();
        let [nx, ny, nz] = [n.x, -n.z, n.y];
        let lokalPunkt: Vek = [...modellPunkt];
        const tObj = teileRef.current?.find((t) => t.id === aktivTeilIdRef.current) ?? teileRef.current?.[0];
        if (tObj) {
          const gx = tObj.x_mm ?? 0;
          const gy = tObj.y_mm ?? 0;
          const gz = tObj.z_mm ?? 0;
          let lx = modellPunkt[0] - gx;
          let ly = modellPunkt[1] - gy;
          const lz = Math.max(0, modellPunkt[2] - gz);
          const gd = tObj.drehung ?? 0;
          if (Math.abs(gd) > 1e-6) {
            const rad = (-gd * Math.PI) / 180;
            const c = Math.cos(rad);
            const si = Math.sin(rad);
            const ab = aussenBox(tObj);
            const cx = ab ? (ab[0] + ab[2]) / 2 : 0;
            const cy = ab ? (ab[1] + ab[3]) / 2 : 0;
            const dx = lx - cx;
            const dy = ly - cy;
            lx = bereinigen(cx + dx * c - dy * si);
            ly = bereinigen(cy + dx * si + dy * c);
            const rnx = nx * c - ny * si;
            const rny = nx * si + ny * c;
            nx = rnx;
            ny = rny;
          }
          lokalPunkt = [bereinigen(lx), bereinigen(ly), bereinigen(lz)];
        }
        const ax = Math.abs(nx);
        const ay = Math.abs(ny);
        const az = Math.abs(nz);
        const flaeche: Flaeche3D =
          az >= ax && az >= ay ? (nz >= 0 ? "oben" : "unten") : ay >= ax ? (ny >= 0 ? "hinten" : "vorne") : nx >= 0 ? "rechts" : "links";
        setAuswahlInfo(`Fläche „${flaeche}“ gewählt (${lokalPunkt[0]} / ${lokalPunkt[1]} / ${lokalPunkt[2]} mm).`);
        onFlaecheRef.current(flaeche, lokalPunkt);
        return;
      }

      // 3b. STL-Bereich per Klick markieren (inkl. Flächennormale & Wandstärke)
      if (stlBereichKlickRef.current && onStlBereichPunktRef.current) {
        const tObj = teileRef.current?.find((t) => t.id === aktivTeilIdRef.current && Boolean(t.mesh_stl));
        const zielNetze = tObj
          ? sichtbareNetze.filter((obj) => {
              if (obj.userData?.teilId === tObj.id) return true;
              if (typeof obj.userData?.teil === "number" && netzeRef.current[obj.userData.teil]?.teil === tObj.id) return true;
              return false;
            })
          : sichtbareNetze;
        const suchListe = zielNetze.length > 0 ? zielNetze : sichtbareNetze;
        const treffer = strahl
          .intersectObjects(suchListe, true)
          .filter((t) => (t.object as THREE.Mesh).isMesh && (t.object as THREE.Mesh).material instanceof THREE.MeshStandardMaterial)
          .filter((t) => s.ebene.distanceToPoint(t.point) >= 0)[0];
        if (treffer && tObj && tObj.mesh_stl) {
          const modellPunkt = szeneZuModell([treffer.point.x, treffer.point.y, treffer.point.z], 0);
          let lx = modellPunkt[0] - (tObj.x_mm ?? 0);
          let ly = modellPunkt[1] - (tObj.y_mm ?? 0);
          const lz = Math.max(0, modellPunkt[2] - (tObj.z_mm ?? 0));
          const gd = tObj.drehung ?? 0;
          const mb = meshStlBox(tObj);
          if (gd % 360 !== 0 && mb) {
            const cx = (mb[0] + mb[3]) / 2;
            const cy = (mb[1] + mb[4]) / 2;
            const rad = (-gd * Math.PI) / 180;
            const rx = (lx - cx) * Math.cos(rad) - (ly - cy) * Math.sin(rad) + cx;
            const ry = (lx - cx) * Math.sin(rad) + (ly - cy) * Math.cos(rad) + cy;
            lx = rx;
            ly = ry;
          }
          let info: StlKlickInfo | undefined;
          if (treffer.face) {
            const hitMesh = treffer.object as THREE.Mesh;
            const nm = new THREE.Matrix3().getNormalMatrix(hitMesh.matrixWorld);
            const nWorld = treffer.face.normal.clone().applyMatrix3(nm).normalize();
            let lnx = nWorld.x;
            let lny = -nWorld.z;
            const lnz = nWorld.y;
            if (gd % 360 !== 0) {
              const rad = (-gd * Math.PI) / 180;
              const rnx = lnx * Math.cos(rad) - lny * Math.sin(rad);
              const rny = lnx * Math.sin(rad) + lny * Math.cos(rad);
              lnx = rnx;
              lny = rny;
            }
            const ax = Math.abs(lnx);
            const ay = Math.abs(lny);
            const az = Math.abs(lnz);
            const achse: "x" | "y" | "z" = az >= ax && az >= ay ? "z" : ay >= ax ? "y" : "x";
            const vor: 1 | -1 = achse === "z" ? (lnz >= 0 ? 1 : -1) : achse === "y" ? (lny >= 0 ? 1 : -1) : lnx >= 0 ? 1 : -1;

            // Wandstärke entlang der negierten Flächennormale messen
            let wandDicke = 0;
            const mat = hitMesh.material as THREE.MeshStandardMaterial;
            const altSide = mat.side;
            try {
              mat.side = THREE.DoubleSide;
              const innenStrahl = new THREE.Raycaster(
                treffer.point.clone().addScaledVector(nWorld, -0.05),
                nWorld.clone().negate(),
              );
              const achsenLaenge = mb ? (achse === "x" ? mb[3] - mb[0] : achse === "y" ? mb[4] - mb[1] : mb[5] - mb[2]) : 40;
              const innenTreffer = innenStrahl
                .intersectObject(hitMesh, false)
                .find((t) => t.distance > 0.4 && t.distance <= achsenLaenge * 0.6);
              if (innenTreffer) {
                wandDicke = bereinigen(innenTreffer.distance + 0.05);
              }
            } finally {
              mat.side = altSide;
            }
            const flaechenInfo = typeof treffer.faceIndex === "number"
              ? findeFlaechenBereich(hitMesh, treffer.faceIndex, nWorld, tObj, achse, vor, wandDicke)
              : undefined;
            info = {
              achse,
              vor,
              wandDicke,
              flaechenBox: flaechenInfo ? { min: flaechenInfo.min, max: flaechenInfo.max } : undefined,
              triIndices: flaechenInfo?.triIndices,
              stegBox: flaechenInfo?.stegBox,
              stegTris: flaechenInfo?.stegTris,
              multi: e.ctrlKey || e.metaKey || e.shiftKey,
            };
          }
          onStlBereichPunktRef.current(tObj.id, [bereinigen(lx), bereinigen(ly), bereinigen(lz)], info);
          return;
        }
      }

      // 4. Auswahl / Verschieben / Drehen: einzelnen Grundkörper wählen (Strg+Klick für Mehrfachauswahl) oder Auswahl aufheben
      if (onZielWaehlenRef.current || onFormWaehlenRef.current) {
        const multi = e.ctrlKey || e.metaKey || e.shiftKey;
        const formTreffer = strahl.intersectObjects(s.formGruppe.children, false);
        if (formTreffer.length > 0) {
          const lochTreffer = formTreffer.find((tr) => tr.object.userData?.istLoch && tr.distance <= formTreffer[0].distance + 1.5);
          const hit = (lochTreffer ?? formTreffer[0]).object;
          const teilId = String(hit.userData.teilId || "");
          const idx = hit.userData.formIndex === null || hit.userData.formIndex === undefined ? null : Number(hit.userData.formIndex);
          const tObj = teileRef.current?.find((t) => t.id === teilId);
          const liste = tObj?.formen ?? formenRef.current ?? [];
          const name = idx !== null && liste[idx] ? formAnzeigename(liste[idx], idx, liste) : (tObj?.name ?? "Modell");
          setAuswahlInfo(`${tObj ? `${tObj.name} › ` : ""}${name} ausgewählt`);
          if (onZielWaehlenRef.current) onZielWaehlenRef.current({ teilId, formIndex: idx }, multi);
          else if (idx !== null) onFormWaehlenRef.current?.(idx);
          return;
        }
        const netzTreffer = strahl
          .intersectObjects(sichtbareNetze, true)
          .filter((t) => (t.object as THREE.Mesh).isMesh && (t.object as THREE.Mesh).material instanceof THREE.MeshStandardMaterial)[0];
        if (netzTreffer && onZielWaehlenRef.current) {
          let cur: THREE.Object3D | null = netzTreffer.object;
          let stlTeilId = "";
          while (cur) {
            if (cur.userData?.teilId) {
              stlTeilId = String(cur.userData.teilId);
              break;
            }
            cur = cur.parent;
          }
          if (stlTeilId) {
            const tObj = teileRef.current?.find((t) => t.id === stlTeilId);
            setAuswahlInfo(`${tObj ? `${tObj.name} › ` : ""}${tObj?.name ?? "STL-Modell"} ausgewählt`);
            onZielWaehlenRef.current({ teilId: stlTeilId, formIndex: null }, multi);
            return;
          }
        }
        if (!netzTreffer && !multi) {
          setAuswahlInfo("");
          if (onZielWaehlenRef.current) onZielWaehlenRef.current(null, false);
          else onFormWaehlenRef.current?.(null);
        }
      }
    };
    const bewegen = (e: PointerEvent) => {
      const s = szene.current;
      if (!s) return;
      if (e.buttons !== 0 || transformZiehenRef.current) return;
      if (messModusRef.current) {
        s.renderer.domElement.style.cursor = "crosshair";
        const rectH = s.renderer.domElement.getBoundingClientRect();
        const mausH = new THREE.Vector2(((e.clientX - rectH.left) / rectH.width) * 2 - 1, -((e.clientY - rectH.top) / rectH.height) * 2 + 1);
        const strahlH = new THREE.Raycaster();
        strahlH.setFromCamera(mausH, s.camera);
        const trefferH = statusRef.current === "rechnet" ? undefined : messTreffer(strahlH);
        messHover(s.hoverGruppe, trefferH);
        s.zeichnen();
        return;
      }
      leereGruppe(s.hoverGruppe);
      const rect = s.renderer.domElement.getBoundingClientRect();
      const mausPos = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      const strahl = new THREE.Raycaster();
      strahl.setFromCamera(mausPos, s.camera);

      if (kantenAuswahlAktivRef.current || interaktionRef.current === "kante_bearbeiten") {
        const treffer = strahl
          .intersectObjects(s.gruppe.children.filter((o) => o.visible), true)
          .filter((t) => (t.object as THREE.Mesh).isMesh && (t.object as THREE.Mesh).material instanceof THREE.MeshStandardMaterial)
          .filter((t) => s.ebene.distanceToPoint(t.point) >= 0)[0];
        if (!treffer) {
          s.renderer.domElement.style.cursor = "grab";
          s.zeichnen();
          return;
        }
        s.renderer.domElement.style.cursor = "crosshair";
        const versatz = (treffer.object.parent as THREE.Object3D).position.x;
        const modellPunkt = szeneZuModell([treffer.point.x, treffer.point.y, treffer.point.z], versatz);
        const tObj = teileRef.current?.find((t) => t.id === aktivTeilIdRef.current) ?? teileRef.current?.[0];
        const lokalPunkt = weltPunktZuLokal(modellPunkt, tObj);
        const kante = naechsteKante(lokalPunkt, lokaleKantenFuerTeil(tObj, netzeRef.current));
        if (kante && tObj) {
          const box = aussenBox(tObj);
          const cxLocal = box ? (box[0] + box[2]) / 2 : 0;
          const cyLocal = box ? (box[1] + box[3]) / 2 : 0;
          const kGrp = new THREE.Group();
          kGrp.position.set((tObj.x_mm ?? 0) + cxLocal, (tObj.y_mm ?? 0) + cyLocal, tObj.z_mm ?? 0);
          kGrp.rotation.z = ((tObj.drehung ?? 0) * Math.PI) / 180;
          const pts = (kante.punkte && kante.punkte.length >= 2 ? kante.punkte : kante.p1 && kante.p2 ? [kante.p1, kante.p2] : []).map(
            (p) => new THREE.Vector3(p[0] - cxLocal, p[1] - cyLocal, p[2]),
          );
          if (pts.length >= 2) {
            const line = new THREE.Line(
              new THREE.BufferGeometry().setFromPoints(pts),
              new THREE.LineBasicMaterial({ color: 0xf59e0b, depthTest: false }),
            );
            line.renderOrder = 10;
            kGrp.add(line);
            s.hoverGruppe.add(kGrp);
          }
        }
        s.zeichnen();
        return;
      }

      if (kanteModusRef.current || interaktionRef.current === "flaeche") {
        const treffer = strahl
          .intersectObjects(s.gruppe.children.filter((o) => o.visible), true)
          .filter((t) => (t.object as THREE.Mesh).isMesh && (t.object as THREE.Mesh).material instanceof THREE.MeshStandardMaterial)
          .filter((t) => s.ebene.distanceToPoint(t.point) >= 0)[0];
        if (!treffer || !treffer.face) {
          s.renderer.domElement.style.cursor = "grab";
          s.zeichnen();
          return;
        }
        s.renderer.domElement.style.cursor = "crosshair";
        const nm = new THREE.Matrix3().getNormalMatrix(treffer.object.matrixWorld);
        const n = treffer.face.normal.clone().applyMatrix3(nm).normalize();
        const scheibe = new THREE.Mesh(
          new THREE.CircleGeometry(3.2, 20),
          new THREE.MeshBasicMaterial({ color: kanteModusRef.current ? 0xf59e0b : 0x00b7ed, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthTest: false }),
        );
        scheibe.position.copy(treffer.point).addScaledVector(n, 0.15);
        scheibe.lookAt(treffer.point.clone().add(n));
        scheibe.renderOrder = 8;
        s.hoverGruppe.add(scheibe);
        s.zeichnen();
        return;
      }

      const fhTreffer = interaktionRef.current === "auswahl" && s.formHandleGruppe.children.length > 0
        ? strahl.intersectObjects(s.formHandleGruppe.children, false)[0]
        : undefined;
      for (const c of s.formHandleGruppe.children) {
        const mat = (c as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined;
        if (mat && c.userData?.baseColor) mat.color.setHex(fhTreffer?.object === c ? 0x38bdf8 : c.userData.baseColor);
      }
      if (fhTreffer?.object.userData?.formHandle) {
        const fh = fhTreffer.object.userData.formHandle as { label: string };
        s.renderer.domElement.style.cursor = "grab";
        s.renderer.domElement.title = `${fh.label} ziehen (Alt = 0,1 mm)`;
        s.zeichnen();
        return;
      }
      s.renderer.domElement.title = "";
      const formTreffer = strahl.intersectObjects(s.formGruppe.children, false);
      s.renderer.domElement.style.cursor = formTreffer.length > 0 ? "pointer" : "grab";
    };
    const formMassZugAbbrechen = () => {
      if (!formHandleDrag) return;
      const s = szene.current;
      formHandleDrag = null;
      if (s) {
        s.controls.enabled = true;
        s.renderer.domElement.style.cursor = "grab";
      }
      setTransformInfo("");
      onFormMasseCancelRef.current?.();
      start = null;
    };
    formMassZugAbbrechenRef.current = formMassZugAbbrechen;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      formMassZugAbbrechen();
      const ziel = e.target as HTMLElement | null;
      if (ziel && (ziel.tagName === "INPUT" || ziel.tagName === "TEXTAREA" || ziel.tagName === "SELECT")) return;
      wartendeMessungen.current = [];
      setMessZustand((z) => (z.aktiv ? modusBeenden(z) : z));
      const s = szene.current;
      if (s && transformZiehenRef.current) {
        transformAbgebrochenRef.current = true;
        s.transformControls.reset();
        s.auswahlGruppe.position.set(0, 0, 0);
        disposeGroup(s.snapGruppe);
        setTransformInfo("");
        s.zeichnen();
      }
    };
    const pointerAbbruch = (e: PointerEvent) => {
      if (e.pointerId === formHandleDrag?.pointerId) formMassZugAbbrechen();
    };
    el.addEventListener("pointerdown", runter);
    el.addEventListener("pointermove", bewegen);
    window.addEventListener("pointermove", bewegenHandle);
    window.addEventListener("pointerup", hoch);
    window.addEventListener("pointercancel", pointerAbbruch);
    window.addEventListener("blur", formMassZugAbbrechen);
    window.addEventListener("keydown", handleEsc);
    return () => {
      el.removeEventListener("pointerdown", runter);
      el.removeEventListener("pointermove", bewegen);
      window.removeEventListener("pointermove", bewegenHandle);
      window.removeEventListener("pointerup", hoch);
      window.removeEventListener("pointercancel", pointerAbbruch);
      window.removeEventListener("blur", formMassZugAbbrechen);
      window.removeEventListener("keydown", handleEsc);
      formMassZugAbbrechenRef.current = null;
    };
  }, [offen]);

  useEffect(() => {
    if (!formGriffeAktiv || interaktionModus !== "auswahl") formMassZugAbbrechenRef.current?.();
  }, [formGriffeAktiv, interaktionModus]);

  // Dreh-Gizmo: Ringe in den Achsenfarben um den Drehpunkt (Zeichenkoordinaten des aktiven Teils)
  const aktivNetz = netze.find((n) => n.teil === aktivTeilId);
  const gizmoSchluessel = drehhilfe ? JSON.stringify([drehhilfe.pivot, drehhilfe.radius, drehhilfe.aktiv, drehhilfe.winkel, drehhilfe.kante, aktivNetz?.lage ?? aktivNetz?.versatz_z_mm ?? 0]) : "";
  useEffect(() => {
    const s = szene.current;
    if (!s) return;
    const alt = [...s.lokalGruppe.children];
    s.lokalGruppe.clear();
    for (const o of alt) {
      o.traverse((m) => {
        const mesh = m as THREE.Mesh;
        mesh.geometry?.dispose();
        (mesh.material as THREE.Material | undefined)?.dispose?.();
      });
    }
    const el = host.current;
    if (el) for (const k of ["x", "y", "z", "kante"]) el.removeAttribute(`data-gizmo-${k}`);
    gizmoMarken.current = [];
    const h = drehhilfeRef.current;
    if (!h) {
      s.zeichnen();
      return;
    }
    // Lage des Teils: Drucklage (z), globale Drehung um die Mitte, globale Verschiebung
    const lage = aktivNetz?.lage ?? { dz: aktivNetz?.versatz_z_mm ?? 0, cx: 0, cy: 0, gd: 0, gx: 0, gy: 0, gz: 0 };
    const m1 = new THREE.Matrix4().makeTranslation(0, 0, lage.dz);
    const m2 = new THREE.Matrix4()
      .makeTranslation(lage.cx, lage.cy, 0)
      .multiply(new THREE.Matrix4().makeRotationZ((lage.gd * Math.PI) / 180))
      .multiply(new THREE.Matrix4().makeTranslation(-lage.cx, -lage.cy, 0));
    const m3 = new THREE.Matrix4().makeTranslation(lage.gx, lage.gy, lage.gz);
    s.lokalGruppe.matrix.copy(m3.multiply(m2).multiply(m1));
    s.lokalGruppe.matrixWorldNeedsUpdate = true;
    s.hilfGruppe.updateMatrixWorld(true);

    const mitte = new THREE.Vector3(h.pivot[0], h.pivot[1], h.pivot[2]);
    const achsen: GizmoAchse[] = h.aktiv === "kante" ? ["kante"] : ["x", "y", "z"];
    const grundRad = Math.max(h.radius, 8);
    const material = (farbe: number, deckkraft: number) => new THREE.MeshBasicMaterial({ color: farbe, transparent: true, opacity: deckkraft, depthTest: false });
    const kugel = new THREE.Mesh(new THREE.SphereGeometry(grundRad * 0.04, 12, 12), material(0x1b2a3f, 1));
    kugel.position.copy(mitte);
    kugel.renderOrder = 20;
    s.lokalGruppe.add(kugel);
    if (h.kante) {
      // Gewählte Kante als gelbe Achse, deutlich über das Teil hinaus
      const r = new THREE.Vector3(...h.kante.r);
      const richtung = r.clone().normalize();
      const halb = Math.max(r.length() / 2, grundRad) * 1.3;
      const p = new THREE.Vector3(...h.kante.p);
      const geo = new THREE.BufferGeometry().setFromPoints([p.clone().addScaledVector(richtung, -halb), p.clone().addScaledVector(richtung, halb)]);
      const linie = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: GIZMO_FARBE.kante, depthTest: false }));
      linie.renderOrder = 20;
      s.lokalGruppe.add(linie);
    }
    for (const a of achsen) {
      const { n, u } = achsenBasis(a, h.kante);
      const aktiv = a === h.aktiv || (a !== "kante" && h.aktiv === "kante");
      const farbe = GIZMO_FARBE[a];
      const radius = grundRad;
      const zentrum = a === "kante" && h.kante ? new THREE.Vector3(...h.kante.p) : mitte;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, radius * (aktiv ? 0.025 : 0.015), 8, 72), material(farbe, aktiv ? 1 : 0.55));
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...n));
      ring.position.copy(zentrum);
      ring.renderOrder = 19;
      s.lokalGruppe.add(ring);
      // Unsichtbarer, dickerer Ring zum Greifen
      const griff = new THREE.Mesh(new THREE.TorusGeometry(radius, radius * 0.07, 6, 48), new THREE.MeshBasicMaterial({ visible: false }));
      griff.quaternion.copy(ring.quaternion);
      griff.position.copy(ring.position);
      griff.userData.gizmoAchse = a;
      griff.userData.griff = true;
      s.lokalGruppe.add(griff);
      // Zeiger: Punkt auf dem Ring beim aktuellen Winkel, und die Nullrichtung
      const grad = a === "kante" ? h.winkel.w : h.winkel[a];
      const v = new THREE.Vector3().crossVectors(new THREE.Vector3(...n), new THREE.Vector3(...u));
      const winkel = (grad * Math.PI) / 180;
      const punkt = zentrum.clone().addScaledVector(new THREE.Vector3(...u), Math.cos(winkel) * radius).addScaledVector(v, Math.sin(winkel) * radius);
      const nullpunkt = zentrum.clone().addScaledVector(new THREE.Vector3(...u), radius);
      const nullLinie = new THREE.Line(new THREE.BufferGeometry().setFromPoints([zentrum, nullpunkt]), new THREE.LineBasicMaterial({ color: farbe, transparent: true, opacity: 0.35, depthTest: false }));
      nullLinie.renderOrder = 19;
      s.lokalGruppe.add(nullLinie);
      if (Math.abs(grad) > 1e-6) {
        const zeiger = new THREE.Line(new THREE.BufferGeometry().setFromPoints([zentrum, punkt]), new THREE.LineBasicMaterial({ color: farbe, depthTest: false }));
        zeiger.renderOrder = 21;
        s.lokalGruppe.add(zeiger);
      }
      gizmoMarken.current.push({ achse: a, punkt: zentrum.clone().addScaledVector(new THREE.Vector3(...u), Math.cos(Math.PI / 4) * radius).addScaledVector(v, Math.sin(Math.PI / 4) * radius) });
      const knopf = new THREE.Mesh(new THREE.SphereGeometry(radius * (aktiv ? 0.05 : 0.035), 10, 10), material(farbe, 1));
      knopf.position.copy(punkt);
      knopf.renderOrder = 22;
      s.lokalGruppe.add(knopf);
    }
    s.zeichnen();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gizmoSchluessel, offen]);

  // Ziehen am Ring ändert den Winkel: Der Strahl wird mit der Ringebene geschnitten und der Winkel um die Achse gemessen.
  useEffect(() => {
    const el = host.current;
    if (!el || !offen) return;
    const strahlLokal = (e: PointerEvent): THREE.Ray | null => {
      const s = szene.current;
      if (!s) return null;
      const rect = s.renderer.domElement.getBoundingClientRect();
      const maus = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      const rc = new THREE.Raycaster();
      rc.setFromCamera(maus, s.camera);
      s.hilfGruppe.updateMatrixWorld(true);
      return rc.ray.clone().applyMatrix4(s.lokalGruppe.matrixWorld.clone().invert());
    };
    const winkelAm = (e: PointerEvent, achse: GizmoAchse): number | null => {
      const h = drehhilfeRef.current;
      const ray = strahlLokal(e);
      if (!h || !ray) return null;
      const { n, u } = achsenBasis(achse, h.kante);
      const c = achse === "kante" && h.kante ? new THREE.Vector3(...h.kante.p) : new THREE.Vector3(...h.pivot);
      const ebene = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(...n), c);
      const treffer = ray.intersectPlane(ebene, new THREE.Vector3());
      if (!treffer) return null;
      return winkelUmAchse([treffer.x, treffer.y, treffer.z], [c.x, c.y, c.z], n, u);
    };
    const runter = (e: PointerEvent) => {
      const h = drehhilfeRef.current;
      const s = szene.current;
      if (!h || !s || messModusRef.current || e.button !== 0) return;
      const rect = s.renderer.domElement.getBoundingClientRect();
      const maus = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      const rc = new THREE.Raycaster();
      rc.setFromCamera(maus, s.camera);
      s.hilfGruppe.updateMatrixWorld(true);
      const treffer = rc.intersectObjects(s.lokalGruppe.children.filter((o) => o.userData.griff), false)[0];
      if (!treffer) return;
      const achse = treffer.object.userData.gizmoAchse as GizmoAchse;
      const w0 = winkelAm(e, achse);
      if (w0 === null) return;
      e.stopPropagation();
      e.preventDefault();
      s.controls.enabled = false;
      gizmoZiehen.current = { achse, letzter: w0, summe: 0, ausgang: achse === "kante" ? h.winkel.w : h.winkel[achse] };
    };
    const bewegt = (e: PointerEvent) => {
      const z = gizmoZiehen.current;
      const h = drehhilfeRef.current;
      if (!z || !h) return;
      const w = winkelAm(e, z.achse);
      if (w === null) return;
      z.summe += winkelDifferenz(w, z.letzter);
      z.letzter = w;
      const schritt = e.shiftKey ? 15 : 1;
      h.onWinkel(z.achse, Math.round((z.ausgang + z.summe) / schritt) * schritt);
    };
    const hoch = () => {
      if (!gizmoZiehen.current) return;
      gizmoZiehen.current = null;
      const s = szene.current;
      if (s) s.controls.enabled = true;
    };
    el.addEventListener("pointerdown", runter, true);
    window.addEventListener("pointermove", bewegt);
    window.addEventListener("pointerup", hoch);
    return () => {
      el.removeEventListener("pointerdown", runter, true);
      window.removeEventListener("pointermove", bewegt);
      window.removeEventListener("pointerup", hoch);
    };
  }, [offen]);

  // Berechnen nach kurzer Pause
  useEffect(() => {
    if (!offen) {
      setStatus((alt) => (alt === "rechnet" ? (netzeRef.current.length > 0 ? "fertig" : "leer") : alt));
      return;
    }
    const p = projekt as { eigene?: Array<{ formen?: Array<{ loch?: boolean }>; profil?: unknown[]; mesh_stl?: unknown }> };
    if (!modus && Array.isArray(p?.eigene)) {
      const hatInhalt = p.eigene.some((t) => (t.formen ?? []).some((f) => !f.loch) || (t.profil ?? []).length > 0 || Boolean(t.mesh_stl));
      if (!hatInhalt) {
        setNetze([]);
        setFehler([]);
        setHinweise([]);
        setStatus("leer");
        return;
      }
    }
    const nr = ++zaehler.current;
    const revBeiStart = vorschauRevisionRef.current;
    const controller = new AbortController();
    setStatus("rechnet");
    const timer = window.setTimeout(async () => {
      try {
        const antwort = await api<VorschauAntwort>("vorschau", { projekt, teil_ids: teilIds ?? [], freecad_pfad: freecadPfad ?? "", modus: modus ?? "", kanal: kanal.current, folge: nr }, controller.signal);
        if (nr !== zaehler.current) return;
        const r = antwort.result;
        if (antwort.ok && r) {
          setNetze(r.netze);
          setUmfang(`${r.teile_gezeigt ?? r.netze.length} von ${r.teile_gesamt ?? r.netze.length} Teilen berechnet`);
          setFehler([]);
          setHinweise(r.hinweise || []);
          setFertigRevision(revBeiStart);
          setStatus("fertig");
        } else {
          if (teilIds?.length && netzeRef.current.some((netz) => !teilIds.includes(netz.teil))) setNetze([]);
          setFehler(r?.fehler?.length ? r.fehler : [antwort.fehler || "Die Vorschau ist fehlgeschlagen."]);
          setHinweise([]);
          setFertigRevision(revBeiStart);
          setStatus("fehler");
        }
      } catch (err) {
        if (nr !== zaehler.current) return;
        if (teilIds?.length && netzeRef.current.some((netz) => !teilIds.includes(netz.teil))) setNetze([]);
        const meldung = err instanceof TypeError ? "Der Dienst antwortet nicht." : err instanceof Error ? err.message : "Die Vorschau ist fehlgeschlagen.";
        setFehler([meldung]);
        setFertigRevision(revBeiStart);
        setStatus("fehler");
      }
    }, 350);
    return () => { window.clearTimeout(timer); ++zaehler.current; controller.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schluessel, offen]);

  const blick = useCallback((b: Blick) => {
    const s = szene.current;
    if (!s) return;
    const box = new THREE.Box3();
    if (s.gruppe.children.length) box.expandByObject(s.gruppe);
    if (s.stlGruppe.children.length) box.expandByObject(s.stlGruppe);
    const mitte = box.isEmpty() ? new THREE.Vector3(60, 10, -40) : box.getCenter(new THREE.Vector3());
    const gr = box.isEmpty() ? new THREE.Vector3(100, 20, 100) : box.getSize(new THREE.Vector3());
    const radius = Math.max(gr.length() / 2, 10);
    const r = (radius / Math.tan((s.camera.fov * Math.PI) / 360)) * 0.9;
    const pos = {
      iso: [mitte.x + r * 0.55 * 0.78, mitte.y + r * 0.45 * 0.78, mitte.z + r * 0.75 * 0.78],
      oben: [mitte.x, mitte.y + r, mitte.z + 0.001],
      vorne: [mitte.x, mitte.y, mitte.z + r],
      hinten: [mitte.x, mitte.y, mitte.z - r],
      links: [mitte.x - r, mitte.y, mitte.z],
      rechts: [mitte.x + r, mitte.y, mitte.z],
    }[b] as [number, number, number];
    s.controls.target.copy(mitte);
    s.camera.position.set(...pos);
    s.controls.update();
    s.zeichnen();
  }, []);

  useEffect(() => {
    const s = szene.current;
    if (!s) return;
    s.vorschauGruppe.clear();
    if (bohrVorschau && bohrVorschau.d > 0) {
      const zyl = new THREE.Mesh(
        new THREE.CylinderGeometry(bohrVorschau.d / 2, bohrVorschau.d / 2, Math.max(2, bohrVorschau.tiefe), 24),
        new THREE.MeshBasicMaterial({ color: 0xe11d48, transparent: true, opacity: 0.48, depthTest: false }),
      );
      if (bohrVorschau.flaeche === "oben" || bohrVorschau.flaeche === "unten") {
        zyl.rotation.x = Math.PI / 2;
      } else if (bohrVorschau.flaeche === "links" || bohrVorschau.flaeche === "rechts") {
        zyl.rotation.z = Math.PI / 2;
      }
      zyl.position.set(bohrVorschau.x, bohrVorschau.y, bohrVorschau.z);
      zyl.renderOrder = 9;
      s.vorschauGruppe.add(zyl);
    }

    if (flaecheSkizzeVorschau) {
      const aktivTeil = teile?.find((t) => t.id === aktivTeilId) ?? teile?.[0];
      const box = aktivTeil ? aussenBox(aktivTeil) ?? [0, 0, 40, 40] : [0, 0, 40, 40];
      const hTeil = aktivTeil ? gesamthoehe(aktivTeil) : teilHoehe;
      const gx = aktivTeil?.x_mm ?? 0;
      const gy = aktivTeil?.y_mm ?? 0;
      const gz = aktivTeil?.z_mm ?? 0;
      const sk = flaecheSkizzeVorschau;
      const flaecheGruppe = new THREE.Group();
      const cxLocal = (box[0] + box[2]) / 2;
      const cyLocal = (box[1] + box[3]) / 2;
      flaecheGruppe.position.set(gx + cxLocal, gy + cyLocal, gz);
      flaecheGruppe.rotation.z = ((aktivTeil?.drehung ?? 0) * Math.PI) / 180;

      // Hervorhebung der gewählten Fläche
      const fw = sk.flaeche === "oben" || sk.flaeche === "vorne" || sk.flaeche === "hinten" ? box[2] - box[0] : box[3] - box[1];
      const fh = sk.flaeche === "oben" ? box[3] - box[1] : hTeil;
      const ebeneMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(Math.max(1, fw), Math.max(1, fh)),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthTest: false }),
      );
      if (sk.flaeche === "oben") {
        ebeneMesh.position.set(0, 0, hTeil + 0.15);
      } else if (sk.flaeche === "vorne") {
        ebeneMesh.rotation.x = Math.PI / 2;
        ebeneMesh.position.set(0, box[1] - cyLocal - 0.15, hTeil / 2);
      } else if (sk.flaeche === "hinten") {
        ebeneMesh.rotation.x = Math.PI / 2;
        ebeneMesh.position.set(0, box[3] - cyLocal + 0.15, hTeil / 2);
      } else if (sk.flaeche === "links") {
        ebeneMesh.rotation.y = Math.PI / 2;
        ebeneMesh.rotation.x = Math.PI / 2;
        ebeneMesh.position.set(box[0] - cxLocal - 0.15, 0, hTeil / 2);
      } else {
        ebeneMesh.rotation.y = Math.PI / 2;
        ebeneMesh.rotation.x = Math.PI / 2;
        ebeneMesh.position.set(box[2] - cxLocal + 0.15, 0, hTeil / 2);
      }
      ebeneMesh.renderOrder = 8;
      flaecheGruppe.add(ebeneMesh);

      // Kontur + Extrusions-/Taschen-Vorschau
      const tiefe = sk.operation === "aufbauen" ? Math.max(MASS_MIN_MM, sk.tiefe_mm) : sk.tiefe_mm > 0 ? sk.tiefe_mm : sk.flaeche === "oben" ? hTeil : Math.max(box[2] - box[0], box[3] - box[1]);
      const meshGeo =
        sk.kontur === "kreis"
          ? new THREE.CylinderGeometry(Math.max(MASS_MIN_MM / 2, sk.d_mm / 2), Math.max(MASS_MIN_MM / 2, sk.d_mm / 2), Math.max(MASS_MIN_MM, tiefe), 24)
          : new THREE.BoxGeometry(Math.max(MASS_MIN_MM, sk.b_mm), Math.max(MASS_MIN_MM, sk.h_mm), Math.max(MASS_MIN_MM, tiefe));
      const mesh = new THREE.Mesh(
        meshGeo,
        new THREE.MeshBasicMaterial({
          color: sk.operation === "aufbauen" ? 0x00ae42 : 0xe11d48,
          transparent: true,
          opacity: 0.48,
          depthTest: false,
        }),
      );
      if (sk.flaeche === "oben") {
        if (sk.kontur === "kreis") mesh.rotation.x = Math.PI / 2;
        const zCenter = sk.operation === "aufbauen" ? hTeil + tiefe / 2 : hTeil - tiefe / 2;
        mesh.position.set(sk.u_mm - cxLocal, sk.v_mm - cyLocal, zCenter);
      } else if (sk.flaeche === "vorne" || sk.flaeche === "hinten") {
        if (sk.kontur === "rechteck") mesh.rotation.x = Math.PI / 2;
        const sign = sk.flaeche === "vorne" ? -1 : 1;
        const wandY = (sk.flaeche === "vorne" ? box[1] : box[3]) - cyLocal;
        const yCenter = sk.operation === "aufbauen" ? wandY + sign * (tiefe / 2) : wandY - sign * (tiefe / 2);
        mesh.position.set(sk.u_mm - cxLocal, yCenter, sk.v_mm);
      } else {
        if (sk.kontur === "kreis") mesh.rotation.z = Math.PI / 2;
        else {
          mesh.rotation.y = Math.PI / 2;
          mesh.rotation.x = Math.PI / 2;
        }
        const sign = sk.flaeche === "links" ? -1 : 1;
        const wandX = (sk.flaeche === "links" ? box[0] : box[2]) - cxLocal;
        const xCenter = sk.operation === "aufbauen" ? wandX + sign * (tiefe / 2) : wandX - sign * (tiefe / 2);
        mesh.position.set(xCenter, sk.u_mm - cyLocal, sk.v_mm);
      }
      mesh.renderOrder = 9;
      flaecheGruppe.add(mesh);
      s.vorschauGruppe.add(flaecheGruppe);
    }

    if (gewaehlteKanten && gewaehlteKanten.length > 0) {
      const aktivTeil = teile?.find((t) => t.id === aktivTeilId) ?? teile?.[0];
      if (aktivTeil) {
        const box = aussenBox(aktivTeil);
        const cxLocal = box ? (box[0] + box[2]) / 2 : 0;
        const cyLocal = box ? (box[1] + box[3]) / 2 : 0;
        const alleKanten = lokaleKantenFuerTeil(aktivTeil, netze);
        const kGrp = new THREE.Group();
        kGrp.position.set((aktivTeil.x_mm ?? 0) + cxLocal, (aktivTeil.y_mm ?? 0) + cyLocal, aktivTeil.z_mm ?? 0);
        kGrp.rotation.z = ((aktivTeil.drehung ?? 0) * Math.PI) / 180;
        for (const sig of gewaehlteKanten) {
          const gef = alleKanten.find((k) => k.id === sig.id) ?? naechsteKante(sig.mitte, alleKanten, 2.0);
          const pts = (gef?.punkte && gef.punkte.length >= 2 ? gef.punkte : sig.p1 && sig.p2 ? [sig.p1, sig.p2] : []).map(
            (p) => new THREE.Vector3(p[0] - cxLocal, p[1] - cyLocal, p[2]),
          );
          if (pts.length >= 2) {
            const line = new THREE.Line(
              new THREE.BufferGeometry().setFromPoints(pts),
              new THREE.LineBasicMaterial({ color: 0x00e5ff, depthTest: false }),
            );
            line.renderOrder = 11;
            kGrp.add(line);
          }
        }
        s.vorschauGruppe.add(kGrp);
      }
    }

    s.zeichnen();
  }, [bohrVorschau, flaecheSkizzeVorschau, gewaehlteKanten, netze, teile, aktivTeilId, teilHoehe, offen]);

  useEffect(() => {
    if (!flaecheBlick) return;
    blick(flaecheBlick.flaeche);
  }, [flaecheBlick, blick]);

  useEffect(() => {
    const s = szene.current;
    if (!s || !offen) return;
    const alt = [...s.flaechenGruppe.children];
    s.flaechenGruppe.clear();
    for (const o of alt) {
      o.traverse((m) => {
        const mesh = m as THREE.Mesh;
        mesh.geometry?.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
    }
    const direkt = flaecheDirekt;
    if (direkt) {
      const netz = netze.find((n) => n.teil === direkt.flaeche.teilId);
      if (netz && direkt.flaeche.dreiecke.length) {
        const pos: number[] = [];
        for (const t of direkt.flaeche.dreiecke) {
          for (let e = 0; e < 3; e++) {
            const idx = netz.dreiecke[t * 3 + e];
            pos.push(netz.punkte[idx * 3], netz.punkte[idx * 3 + 1], netz.punkte[idx * 3 + 2]);
          }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        const mark = new THREE.Mesh(
          geo,
          new THREE.MeshBasicMaterial({ color: 0x2563eb, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthTest: false }),
        );
        mark.renderOrder = 8;
        s.flaechenGruppe.add(mark);
      }
      if (direkt.zeichnet && !entwurfFehler(direkt.entwurf)) {
        const lageNetz = netz?.lage;
        const teil = teile?.find((t) => t.id === direkt.flaeche.teilId);
        const lage: LageKontext | null = lageNetz
          ? { ...lageNetz, drehMitte: lageNetz.dreh_mitte ?? [0, 0, 0], dreh3d: teil?.dreh3d }
          : null;
        const vorschau = lage ? featureAusEntwurf(direkt.flaeche, direkt.entwurf, "vorschau", "Vorschau") : null;
        if (vorschau && lage) {
          const geo = new THREE.BufferGeometry();
          geo.setAttribute("position", new THREE.Float32BufferAttribute(vorschauDreiecke(vorschau, lage), 3));
          geo.computeVertexNormals();
          const farbe = vorschau.operation === "hinzufuegen" ? 0x15803d : 0xbe123c;
          const prisma = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: farbe, transparent: true, opacity: 0.42, side: THREE.DoubleSide }));
          prisma.renderOrder = 7;
          s.flaechenGruppe.add(prisma);
        }
      }
    }
    s.zeichnen();
  }, [flaecheDirekt, netze, teile, offen]);

  useEffect(() => {
    const s = szene.current;
    if (!s || !flaecheKamera) return;
    const mitte = new THREE.Vector3(flaecheKamera.mitte[0], flaecheKamera.mitte[2], -flaecheKamera.mitte[1]);
    const normal = new THREE.Vector3(flaecheKamera.normal[0], flaecheKamera.normal[2], -flaecheKamera.normal[1]).normalize();
    const oben = new THREE.Vector3(flaecheKamera.oben[0], flaecheKamera.oben[2], -flaecheKamera.oben[1]).normalize();
    if (oben.lengthSq() < 1e-6) oben.set(0, 1, 0);
    const dist = Math.max(80, s.camera.position.distanceTo(s.controls.target));
    s.camera.up.copy(oben);
    s.controls.target.copy(mitte);
    s.camera.position.copy(mitte).addScaledVector(normal, dist);
    s.camera.up.copy(oben);
    s.controls.update();
    s.camera.up.copy(oben);
    s.zeichnen();
  }, [flaecheKamera]);

  useEffect(() => {
    const s = szene.current;
    if (!s) return;
    s.stlBereichGruppe.traverse((o) => {
      const m = o as THREE.Mesh | THREE.LineSegments;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else if (mat) mat.dispose();
    });
    s.stlBereichGruppe.clear();
    if (!stlBereich) {
      if (host.current) {
        host.current.dataset.stlBereichBox = "";
        host.current.dataset.stlAuswahlDreiecke = String(stlAuswahlTris?.length ?? 0);
      }
      s.zeichnen();
      return;
    }
    const tObj = (teile ?? []).find((t) => t.id === stlBereich.teilId);
    if (!tObj) {
      s.zeichnen();
      return;
    }
    // Ausgewählte STL-Dreiecke direkt auf dem Modell hervorheben
    if (stlAuswahlTris && stlAuswahlTris.length > 0) {
      const kandidaten = [...s.gruppe.children, ...s.stlGruppe.children].filter((obj) => {
        if (obj.userData?.teilId === tObj.id) return true;
        if (typeof obj.userData?.teil === "number" && netze[obj.userData.teil]?.teil === tObj.id) return true;
        return false;
      });
      let zielMesh: THREE.Mesh | null = null;
      for (const k of kandidaten) {
        k.traverse((o) => {
          if (!zielMesh && (o as THREE.Mesh).isMesh && (o as THREE.Mesh).material instanceof THREE.MeshStandardMaterial) {
            zielMesh = o as THREE.Mesh;
          }
        });
      }
      if (zielMesh) {
        const m = zielMesh as THREE.Mesh;
        m.updateMatrixWorld(true);
        const pos = m.geometry.getAttribute("position");
        const idx = m.geometry.getIndex();
        if (pos) {
          const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
          const pts: number[] = [];
          const v = new THREE.Vector3();
          const invGroup = new THREE.Matrix4().copy(s.stlBereichGruppe.matrixWorld).invert();
          const toGroup = new THREE.Matrix4().multiplyMatrices(invGroup, m.matrixWorld);
          for (const ti of stlAuswahlTris) {
            if (ti < 0 || ti >= triCount) continue;
            const i0 = idx ? idx.getX(ti * 3) : ti * 3;
            const i1 = idx ? idx.getX(ti * 3 + 1) : ti * 3 + 1;
            const i2 = idx ? idx.getX(ti * 3 + 2) : ti * 3 + 2;
            for (const vi of [i0, i1, i2]) {
              v.fromBufferAttribute(pos, vi).applyMatrix4(toGroup);
              pts.push(v.x, v.y, v.z);
            }
          }
          if (pts.length >= 9) {
            const hlGeo = new THREE.BufferGeometry();
            hlGeo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
            const hlMesh = new THREE.Mesh(
              hlGeo,
              new THREE.MeshBasicMaterial({
                color: 0x0ea5e9,
                transparent: true,
                opacity: 0.34,
                side: THREE.DoubleSide,
                depthTest: true,
                polygonOffset: true,
                polygonOffsetFactor: -2,
                polygonOffsetUnits: -2,
              }),
            );
            hlMesh.renderOrder = 8;
            s.stlBereichGruppe.add(hlMesh);
          }
        }
      }
    }
    if (host.current) {
      host.current.dataset.stlAuswahlDreiecke = String(stlAuswahlTris?.length ?? 0);
    }
    const { min, max } = stlBereich.box;
    const bx = Math.max(0.4, Math.abs(max[0] - min[0]));
    const by = Math.max(0.4, Math.abs(max[1] - min[1]));
    const bz = Math.max(0.4, Math.abs(max[2] - min[2]));
    const geo = new THREE.BoxGeometry(bx, by, bz);
    const lokalMitte: [number, number, number] = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
    const { mitte, rotZ } = teilFormWeltPunkt(tObj, { typ: "rechteck", x: min[0], y: min[1], b: bx, t: by, z_mm: min[2], h_mm: bz, loch: false }, lokalMitte);
    const hatTris = (stlAuswahlTris?.length ?? 0) > 0;
    const fuellung = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: hatTris ? 0.07 : 0.14, depthTest: false }),
    );
    fuellung.position.set(mitte[0], mitte[1], mitte[2]);
    fuellung.rotation.z = rotZ;
    fuellung.renderOrder = 9;
    const rahmen = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo, 15),
      new THREE.LineBasicMaterial({ color: 0xd97706, transparent: true, opacity: hatTris ? 0.55 : 0.85, depthTest: false }),
    );
    rahmen.position.copy(fuellung.position);
    rahmen.rotation.z = rotZ;
    rahmen.renderOrder = 10;
    s.stlBereichGruppe.add(fuellung, rahmen);
    if ((stlStreckenAktiv || stlVerschiebenAktiv) && stlBereich.richtung) {
      const istMove = stlVerschiebenAktiv;
      const r = stlBereich.richtung;
      const ai = r.endsWith("x") ? 0 : r.endsWith("y") ? 1 : 2;
      const vor = r.startsWith("-") ? -1 : 1;
      const d = stlBereich.deltaMm ?? 0;
      const lokalStart: [number, number, number] = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
      lokalStart[ai] = vor === 1 ? max[ai] : min[ai];
      const lokalGriff: [number, number, number] = [...lokalStart];
      lokalGriff[ai] = lokalStart[ai] + vor * d;
      const wStart = teilFormWeltPunkt(tObj, { typ: "rechteck", x: min[0], y: min[1], b: bx, t: by, z_mm: min[2], h_mm: bz, loch: false }, lokalStart);
      const wGriff = teilFormWeltPunkt(tObj, { typ: "rechteck", x: min[0], y: min[1], b: bx, t: by, z_mm: min[2], h_mm: bz, loch: false }, lokalGriff);
      const gdRad = ((tObj.drehung ?? 0) * Math.PI) / 180;
      const dirVec = new THREE.Vector3(
        ai === 0 ? vor * Math.cos(gdRad) : ai === 1 ? -vor * Math.sin(gdRad) : 0,
        ai === 0 ? vor * Math.sin(gdRad) : ai === 1 ? vor * Math.cos(gdRad) : 0,
        ai === 2 ? vor : 0,
      ).normalize();
      const pfeilLaenge = Math.max(6, Math.min(18, Math.max(bx, by, bz) * 0.45));
      const pfeil = new THREE.ArrowHelper(
        dirVec,
        new THREE.Vector3(...wStart.mitte),
        pfeilLaenge,
        0x059669,
        Math.min(3.6, pfeilLaenge * 0.35),
        Math.min(2.2, pfeilLaenge * 0.22),
      );
      pfeil.renderOrder = 11;
      s.stlBereichGruppe.add(pfeil);
      const griffGeo = new THREE.SphereGeometry(Math.max(0.9, Math.min(2.2, Math.max(bx, by, bz) * 0.045)), 12, 12);
      const griffMesh = new THREE.Mesh(griffGeo, new THREE.MeshBasicMaterial({ color: 0x059669, depthTest: false }));
      griffMesh.position.set(wGriff.mitte[0], wGriff.mitte[1], wGriff.mitte[2]);
      griffMesh.renderOrder = 12;
      griffMesh.userData.stlDeltaHandle = true;
      void istMove;
      s.stlBereichGruppe.add(griffMesh);
    }
    if (stlBereichKlickAktiv && stlPraeziseAktiv) {
      const handleRadius = Math.max(0.7, Math.min(1.8, Math.max(bx, by, bz) * 0.035));
      const handleGeo = new THREE.SphereGeometry(handleRadius, 12, 12);
      const handleMat = new THREE.MeshBasicMaterial({ color: 0xd97706, depthTest: false });
      const seiten: Array<{ achse: "x" | "y" | "z"; seite: "min" | "max"; lokal: [number, number, number] }> = [
        { achse: "x", seite: "min", lokal: [min[0], (min[1] + max[1]) / 2, (min[2] + max[2]) / 2] },
        { achse: "x", seite: "max", lokal: [max[0], (min[1] + max[1]) / 2, (min[2] + max[2]) / 2] },
        { achse: "y", seite: "min", lokal: [(min[0] + max[0]) / 2, min[1], (min[2] + max[2]) / 2] },
        { achse: "y", seite: "max", lokal: [(min[0] + max[0]) / 2, max[1], (min[2] + max[2]) / 2] },
        { achse: "z", seite: "min", lokal: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, min[2]] },
        { achse: "z", seite: "max", lokal: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, max[2]] },
      ];
      for (const h of seiten) {
        const w = teilFormWeltPunkt(tObj, { typ: "rechteck", x: min[0], y: min[1], b: bx, t: by, z_mm: min[2], h_mm: bz, loch: false }, h.lokal);
        const griff = new THREE.Mesh(handleGeo, handleMat);
        griff.position.set(w.mitte[0], w.mitte[1], w.mitte[2]);
        griff.renderOrder = 11;
        griff.userData.stlHandle = { achse: h.achse, seite: h.seite };
        s.stlBereichGruppe.add(griff);
      }
    }
    if (stlBereich.zielKante) {
      const k1 = teilFormWeltPunkt(tObj, { typ: "rechteck", x: min[0], y: min[1], b: bx, t: by, z_mm: min[2], h_mm: bz, loch: false }, stlBereich.zielKante.p1);
      const k2 = teilFormWeltPunkt(tObj, { typ: "rechteck", x: min[0], y: min[1], b: bx, t: by, z_mm: min[2], h_mm: bz, loch: false }, stlBereich.zielKante.p2);
      const kGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(...k1.mitte),
        new THREE.Vector3(...k2.mitte),
      ]);
      const kLinie = new THREE.Line(kGeo, new THREE.LineBasicMaterial({ color: 0x0284c7, depthTest: false }));
      kLinie.renderOrder = 13;
      s.stlBereichGruppe.add(kLinie);
    }
    if (host.current) {
      host.current.dataset.stlBereichBox = JSON.stringify(stlBereich.box);
    }
    if (stlBereich.richtung && stlBereich.deltaMm && Math.abs(stlBereich.deltaMm) >= 0.1) {
      const d = stlBereich.deltaMm;
      const r = stlBereich.richtung;
      const ai = r.endsWith("x") ? 0 : r.endsWith("y") ? 1 : 2;
      const vor = r.startsWith("-") ? -1 : 1;
      const vMin: [number, number, number] = [...min];
      const vMax: [number, number, number] = [...max];
      if (stlBereich.modus === "verschieben" || stlBereich.modus === "ausrichten") {
        vMin[ai] = min[ai] + vor * d;
        vMax[ai] = max[ai] + vor * d;
      } else {
        if (vor === 1) {
          vMin[ai] = max[ai];
          vMax[ai] = max[ai] + d;
        } else {
          vMin[ai] = min[ai] - d;
          vMax[ai] = min[ai];
        }
      }
      const vx = Math.max(0.4, Math.abs(vMax[0] - vMin[0]));
      const vy = Math.max(0.4, Math.abs(vMax[1] - vMin[1]));
      const vz = Math.max(0.4, Math.abs(vMax[2] - vMin[2]));
      const vGeo = new THREE.BoxGeometry(vx, vy, vz);
      const vLokalMitte: [number, number, number] = [(vMin[0] + vMax[0]) / 2, (vMin[1] + vMax[1]) / 2, (vMin[2] + vMax[2]) / 2];
      const vWelt = teilFormWeltPunkt(tObj, { typ: "rechteck", x: vMin[0], y: vMin[1], b: vx, t: vy, z_mm: vMin[2], h_mm: vz, loch: false }, vLokalMitte);
      const vFuellung = new THREE.Mesh(
        vGeo,
        new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.25, depthTest: false }),
      );
      vFuellung.position.set(vWelt.mitte[0], vWelt.mitte[1], vWelt.mitte[2]);
      vFuellung.rotation.z = vWelt.rotZ;
      vFuellung.renderOrder = 9;
      const vRahmen = new THREE.LineSegments(
        new THREE.EdgesGeometry(vGeo, 15),
        new THREE.LineBasicMaterial({ color: 0x059669, depthTest: false }),
      );
      vRahmen.position.copy(vFuellung.position);
      vRahmen.rotation.z = vWelt.rotZ;
      vRahmen.renderOrder = 10;
      s.stlBereichGruppe.add(vFuellung, vRahmen);
    }
    s.zeichnen();
  }, [stlBereich, stlBereichKlickAktiv, stlAuswahlTris, stlStreckenAktiv, stlVerschiebenAktiv, stlPraeziseAktiv, teile, netze, offen]);

  useEffect(() => {
    const s = szene.current;
    if (!s) return;
    s.gruppe.children.forEach((obj) => {
      const index = obj.userData.teil;
      if (typeof index === "number") obj.visible = !versteckt.includes(`${netze[index]?.teil}:${netze[index]?.name}`);
    });
    if (messVerstecktRef.current !== versteckt) {
      messVerstecktRef.current = versteckt;
      setMessZustand((z) => messungZuruecksetzen(z));
    }
    s.zeichnen();
  }, [versteckt, netze, offen]);

  const einpassen3D = useCallback((nurAuswahl: boolean) => {
    const s = szene.current;
    if (!s) return;
    const box = new THREE.Box3();
    if (nurAuswahl && s.auswahlGruppe.children.length > 0) {
      box.expandByObject(s.auswahlGruppe);
    } else {
      if (s.gruppe.children.length > 0) box.expandByObject(s.gruppe);
      if (s.stlGruppe.children.length > 0) box.expandByObject(s.stlGruppe);
    }
    if (box.isEmpty()) return;
    const mitte = box.getCenter(new THREE.Vector3());
    const groesse = box.getSize(new THREE.Vector3());
    const radius = Math.max(groesse.length() / 2, 10);
    const abstand = (radius / Math.tan((s.camera.fov * Math.PI) / 360)) * 0.95;
    const richtung = s.camera.position.clone().sub(s.controls.target).normalize();
    if (richtung.lengthSq() < 0.01) richtung.set(0.55, 0.45, 0.75).normalize();
    s.controls.target.copy(mitte);
    s.camera.position.copy(mitte).addScaledVector(richtung, abstand);
    s.controls.update();
    s.zeichnen();
  }, []);

  const gesamtMessen = useCallback((teilId: string | undefined, lokal = true) => {
    const teil = teileRef.current?.find((t) => t.id === teilId);
    const netze = netzeRef.current;
    const index = teilId ? netze.findIndex((n) => n.teil === teilId) : 0;
    const netz = netze[index];
    if (!netz || (teilId && !teil)) return;
    const gruppe = szene.current?.gruppe.children.find((c) => c.userData.teil === index);
    const pick = koerperPick(
      { punkte: netz.punkte, dreiecke: netz.dreiecke },
      lokal ? messAchsen(teil) : messAchsen(),
      teil?.mesh_stl || (lokal && !(teil && quaderWeltEcken(teil))) || !netz.bbox_mm ? "ungefaehr" : "exakt",
      netz.volumen_mm3,
      gruppe?.position.x ?? 0,
      { bezug: lokal ? "Lokal" : "Welt", nativeBox: !lokal && !teil?.mesh_stl ? netz.bbox_mm : undefined,
        volumenGenau: teil?.mesh_stl ? "ungefaehr" : "exakt" },
    );
    setMessZustand((z) => merkmalWaehlen(z, pick));
  }, []);

  // Erst nach dem Austausch der Szene samt Schnitt und Sichtbarkeit die Klicks ausführen.
  useEffect(() => {
    if (status === "rechnet") return;
    const aktionen = wartendeMessungen.current;
    wartendeMessungen.current = [];
    if (!offen || !messModus) return;
    if (status === "fehler") setMessZustand(messungZuruecksetzen);
    for (const { messen, direktesStl } of aktionen) {
      if (status === "fertig" || (status === "fehler" && direktesStl)) messen();
    }
  }, [status, offen, messModus]);

  useEffect(() => {
    const s = szene.current;
    if (!s) return;
    disposeGroup(s.ausrichtGruppe);
    if (!messModus) {
      for (const ziel of ausrichtVorschau ?? []) {
        if (!ziel.gueltig || !ziel.nachher || !ziel.verschiebung.some((wert) => Math.abs(wert) > 1e-6)) continue;
        const [dx, dy, dz] = ziel.verschiebung;
        const quelle = s.gruppe.children.find((obj) => netze[obj.userData.teil]?.teil === ziel.zielId);
        quelle?.updateWorldMatrix(true, true);
        quelle?.traverseVisible((obj) => {
          if (!(obj instanceof THREE.Mesh) || !(obj.material instanceof THREE.MeshStandardMaterial)) return;
          const ghost = new THREE.Mesh(obj.geometry.clone(),
            new THREE.MeshBasicMaterial({ color: 0x00b9b2, transparent: true, opacity: 0.27, depthWrite: false }));
          ghost.applyMatrix4(obj.matrixWorld);
          ghost.position.add(new THREE.Vector3(dx, dz, -dy));
          s.ausrichtGruppe.add(ghost);
        });
        const [x0, y0, z0, x1, y1, z1] = ziel.nachher;
        const box = new THREE.Box3(new THREE.Vector3(x0, z0, -y1), new THREE.Vector3(x1, z1, -y0));
        s.ausrichtGruppe.add(new THREE.Box3Helper(box, 0x00b9b2));
      }
    }
    s.zeichnen();
    return () => disposeGroup(s.ausrichtGruppe);
  }, [ausrichtVorschau, messModus, netze, offen]);

  const gesamt = netze.reduce((a, n) => a + n.volumen_mm3, 0);
  useEffect(() => {
    onStatusInfo?.({ status, volumenCm3: status === "fertig" ? Math.round(gesamt / 100) / 10 : 0, volumenMm3: status === "fertig" ? gesamt : 0, fehlerText: status === "fehler" ? fehler.join(" ") : undefined, revision: fertigRevision, ohneWebGL: keinWebGL });
  }, [status, gesamt, fehler, fertigRevision, keinWebGL, onStatusInfo]);
  // Druckausrichtung je Körper (rechnet auf dem Netz, nur nach neuer Geometrie)
  const ausrichtungen: Empfehlung[] = useMemo(() => netze.map((n) => empfehlung(n)), [netze]);
  const nurStlVorschauAktiv =
    status === "fehler" &&
    netze.length === 0 &&
    (teile ?? []).some((t) => Boolean(t.mesh_stl) && t.sichtbar !== false);

  const dim3dPillRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const dim3dSyncRef = useRef<(() => void) | null>(null);
  const [dimEdit, setDimEdit] = useState<{ feld: MassFeld; formIndex: number; text: string; fehler: boolean } | null>(null);

  const dim3dDaten = useMemo(() => {
    if (stlBereichKlickAktiv || messModus || kanteModus) return null;
    if ((auswahlZiele?.length ?? 0) > 1) return null;
    const aktivTeil = teile?.find((t) => t.id === aktivTeilId) ?? teile?.[0] ?? null;
    if (aktivTeil?.mesh_stl) {
      const mb = meshStlBox(aktivTeil);
      if (!mb) return null;
      const b = bereinigen(mb[3] - mb[0]);
      const t = bereinigen(mb[4] - mb[1]);
      const h = bereinigen(mb[5] - mb[2]);
      return { stlText: `${b} × ${t} × ${h} mm`, eintraege: [] as Array<{ feld: MassFeld; label: string; wert: number; testid: string; anker: [number, number, number] }>, formIndex: -1 };
    }
    const zielFormen = aktivTeil?.formen ?? formen ?? [];
    const formIndex =
      auswahl !== null && zielFormen[auswahl]
        ? auswahl
        : zielFormen.filter((f) => !f.loch).length === 1
          ? zielFormen.findIndex((f) => !f.loch)
          : -1;
    if (formIndex < 0) return null;
    const f = zielFormen[formIndex];
    if (!f || f.loch) return null;
    const [fx0, fy0, fx1, fy1] = formBox(f);
    const gx = aktivTeil?.x_mm ?? 0;
    const gy = aktivTeil?.y_mm ?? 0;
    const gz = aktivTeil?.z_mm ?? 0;
    const z0 = gz + (f.z_mm ?? 0);
    const h = f.h_mm ?? aktivTeil?.hoehe_mm ?? teilHoehe;
    const z1 = z0 + h;
    const x0 = gx + fx0;
    const x1 = gx + fx1;
    const y0 = gy + fy0;
    const y1 = gy + fy1;
    const eintraege: Array<{ feld: MassFeld; label: string; wert: number; testid: string; anker: [number, number, number] }> = [];
    if (f.typ === "rechteck") {
      eintraege.push(
        { feld: "b", label: "Breite", wert: f.b, testid: "dim3d-breite", anker: [(x0 + x1) / 2, y0, z0] },
        { feld: "t", label: "Tiefe", wert: f.t, testid: "dim3d-tiefe", anker: [x1, (y0 + y1) / 2, z0] },
        { feld: "h", label: "Höhe", wert: h, testid: "dim3d-hoehe", anker: [x1, y0, (z0 + z1) / 2] },
      );
    } else if (f.typ === "kreis") {
      eintraege.push(
        { feld: "d", label: "Ø", wert: bereinigenFein(f.r * 2), testid: "dim3d-durchmesser", anker: [(x0 + x1) / 2, y0, z0] },
        { feld: "h", label: "Höhe", wert: h, testid: "dim3d-hoehe", anker: [x1, y0, (z0 + z1) / 2] },
      );
    } else if (f.typ === "kugel") {
      eintraege.push({ feld: "d", label: "Ø", wert: bereinigenFein(f.r * 2), testid: "dim3d-durchmesser", anker: [(x0 + x1) / 2, y0, z0] });
    } else if (f.typ === "ellipse") {
      eintraege.push(
        { feld: "b", label: "Breite", wert: bereinigenFein(f.rx * 2), testid: "dim3d-breite", anker: [(x0 + x1) / 2, y0, z0] },
        { feld: "t", label: "Tiefe", wert: bereinigenFein(f.ry * 2), testid: "dim3d-tiefe", anker: [x1, (y0 + y1) / 2, z0] },
        { feld: "h", label: "Höhe", wert: h, testid: "dim3d-hoehe", anker: [x1, y0, (z0 + z1) / 2] },
      );
    }
    if (eintraege.length === 0) return null;
    return { stlText: null as string | null, eintraege, formIndex };
  }, [stlBereichKlickAktiv, messModus, kanteModus, auswahlZiele, teile, aktivTeilId, formen, auswahl, teilHoehe]);

  useEffect(() => {
    setDimEdit(null);
  }, [aktivTeilId, auswahl]);

  useEffect(() => {
    const s = szene.current;
    if (!s) return;
    disposeGroup(s.formHandleGruppe);
    if (
      !offen ||
      !formGriffeAktiv ||
      interaktionModus !== "auswahl" ||
      !dim3dDaten ||
      dim3dDaten.stlText ||
      dim3dDaten.formIndex < 0 ||
      !onFormMasse
    ) {
      if (host.current) host.current.dataset.formHandles = "0";
      s.zeichnen();
      return;
    }
    const aktivTeil = teile?.find((t) => t.id === aktivTeilId) ?? teile?.[0] ?? null;
    const f = (aktivTeil?.formen ?? formen ?? [])[dim3dDaten.formIndex];
    if (!f || f.loch) return;
    const [fx0, fy0, fx1, fy1] = formBox(f);
    const gx = aktivTeil?.x_mm ?? 0;
    const gy = aktivTeil?.y_mm ?? 0;
    const gz = aktivTeil?.z_mm ?? 0;
    const z0 = gz + (f.z_mm ?? 0);
    const h = f.h_mm ?? aktivTeil?.hoehe_mm ?? teilHoehe;
    const gd = ((aktivTeil?.drehung ?? 0) * Math.PI) / 180;
    const cxLocal = (fx0 + fx1) / 2;
    const cyLocal = (fy0 + fy1) / 2;
    const rotPunkt = (lx: number, ly: number, lz: number): [number, number, number] => {
      if (Math.abs(gd) <= 1e-6) return [gx + lx, gy + ly, lz];
      const dx = lx - cxLocal;
      const dy = ly - cyLocal;
      return [
        gx + cxLocal + dx * Math.cos(gd) - dy * Math.sin(gd),
        gy + cyLocal + dx * Math.sin(gd) + dy * Math.cos(gd),
        lz,
      ];
    };
    const rotAchse = (ax: number, ay: number, az: number): [number, number, number] => {
      if (Math.abs(gd) <= 1e-6) return [ax, ay, az];
      return [ax * Math.cos(gd) - ay * Math.sin(gd), ax * Math.sin(gd) + ay * Math.cos(gd), az];
    };
    const skaliert = f.typ === "kreis" || f.typ === "kugel" || f.typ === "ellipse";
    const griffe: Array<{
      feld: MassFeld;
      label: string;
      wert: number;
      pos: [number, number, number];
      localAxis: [number, number, number];
      faktor: number;
      vor: 1 | -1;
      farbe: number;
    }> = [];
    for (const e of dim3dDaten.eintraege) {
      if (e.feld === "b" || e.feld === "d") {
        griffe.push({
          feld: e.feld,
          label: e.label,
          wert: e.wert,
          pos: rotPunkt(fx1 + 2.2, cyLocal, z0 + h / 2),
          localAxis: rotAchse(1, 0, 0),
          faktor: skaliert ? 2 : 1,
          vor: 1,
          farbe: 0x0284c7,
        });
      } else if (e.feld === "t") {
        griffe.push({
          feld: "t",
          label: e.label,
          wert: e.wert,
          pos: rotPunkt(cxLocal, fy0 - 2.2, z0 + h / 2),
          localAxis: rotAchse(0, 1, 0),
          faktor: skaliert ? 2 : 1,
          vor: -1,
          farbe: 0x00ae42,
        });
      } else if (e.feld === "h") {
        griffe.push({
          feld: "h",
          label: e.label,
          wert: e.wert,
          pos: rotPunkt(cxLocal, cyLocal, z0 + h + 2.2),
          localAxis: [0, 0, 1],
          faktor: 1,
          vor: 1,
          farbe: 0xf59e0b,
        });
      }
    }
    for (const g of griffe) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(3.2, 3.2, 3.2),
        new THREE.MeshBasicMaterial({ color: g.farbe, depthTest: false }),
      );
      mesh.position.set(g.pos[0], g.pos[1], g.pos[2]);
      mesh.renderOrder = 11;
      mesh.userData.baseColor = g.farbe;
      mesh.userData.formHandle = {
        formIndex: dim3dDaten.formIndex,
        feld: g.feld,
        label: g.label,
        wert: g.wert,
        localAxis: g.localAxis,
        faktor: g.faktor,
        vor: g.vor,
      };
      s.formHandleGruppe.add(mesh);
    }
    if (host.current) host.current.dataset.formHandles = String(griffe.length);
    s.zeichnen();
  }, [offen, formGriffeAktiv, interaktionModus, dim3dDaten, teile, aktivTeilId, formen, teilHoehe, onFormMasse]);

  useEffect(() => {
    dim3dSyncRef.current = () => {
      const s = szene.current;
      const el = host.current;
      if (!s || !el || !dim3dDaten || dim3dDaten.eintraege.length === 0) return;
      const b = el.clientWidth;
      const h = el.clientHeight;
      if (b < 40 || h < 40) return;
      const belegt: Array<{ x: number; y: number }> = [];
      dim3dDaten.eintraege.forEach((e, idx) => {
        const node = dim3dPillRefs.current[e.feld];
        if (!node) return;
        const v = new THREE.Vector3(e.anker[0], e.anker[2], -e.anker[1]);
        v.project(s.camera);
        let px = (v.x * 0.5 + 0.5) * b;
        let py = (-v.y * 0.5 + 0.5) * h + idx * 2;
        if (!Number.isFinite(px) || !Number.isFinite(py) || v.z > 1) {
          px = 14;
          py = 48 + idx * 32;
        }
        let cx = Math.max(12, Math.min(b - 132, Math.round(px - 36)));
        let cy = Math.max(44, Math.min(h - 48, Math.round(py - 12)));
        for (let schritt = 0; schritt < 6; schritt++) {
          const kollidiert = belegt.some((o) => Math.abs(cx - o.x) < 108 && Math.abs(cy - o.y) < 30);
          if (!kollidiert) break;
          const versuchY = cy + 32 <= h - 48 ? cy + 32 : cy - 32;
          if (versuchY >= 44 && versuchY <= h - 48 && versuchY !== cy) {
            cy = versuchY;
          } else {
            cx = cx + 112 <= b - 132 ? cx + 112 : Math.max(12, cx - 112);
          }
        }
        belegt.push({ x: cx, y: cy });
        node.style.transform = `translate(${cx}px, ${cy}px)`;
      });
    };
    dim3dSyncRef.current();
  }, [dim3dDaten]);

  return (
    <div className="ansicht3d" data-testid="ansicht3d">
      <div className="buehne-wrap">
        {keinWebGL && <p className="hinweis">Diese Oberfläche kann kein WebGL darstellen. Die 3D-Ansicht ist nicht verfügbar.</p>}
        <div ref={host} className="buehne" style={{ opacity: status === "rechnet" ? 0.75 : 1 }} data-testid="ansicht3d-buehne" />
        {dim3dDaten && (
          <div className="dim3d-overlay" data-testid="dim3d-overlay">
            {dim3dDaten.stlText ? (
              <div className="dim3d-pill" data-testid="dim3d-stl-info" style={{ transform: "translate(12px, 44px)" }}>
                <span>STL: {dim3dDaten.stlText} · Zum Verändern STL-Werkzeuge nutzen</span>
              </div>
            ) : (
              dim3dDaten.eintraege.map((e, idx) => {
                const aktivEdit = dimEdit && dimEdit.feld === e.feld && dimEdit.formIndex === dim3dDaten.formIndex;
                return (
                  <div
                    key={e.feld}
                    ref={(node) => { dim3dPillRefs.current[e.feld] = node; }}
                    className="dim3d-pill"
                    style={{ transform: `translate(14px, ${48 + idx * 32}px)` }}
                    onPointerDown={(ev) => ev.stopPropagation()}
                    onMouseDown={(ev) => ev.stopPropagation()}
                    onWheel={(ev) => ev.stopPropagation()}
                  >
                    {aktivEdit ? (
                      <>
                        <span>{e.label}:</span>
                        <input
                          data-testid="dim3d-eingabe"
                          className={dimEdit.fehler ? "eingabe-ungueltig" : undefined}
                          aria-invalid={dimEdit.fehler || undefined}
                          aria-label={`${e.label} in mm`}
                          autoFocus
                          inputMode="decimal"
                          value={dimEdit.text}
                          onFocus={(ev) => ev.currentTarget.select()}
                          onChange={(ev) => {
                            const txt = ev.target.value;
                            const z = Number(txt.trim().replace(",", "."));
                            const ungueltig = txt.trim() !== "" && (!Number.isFinite(z) || z < MASS_MIN_MM || z > 500);
                            setDimEdit({ ...dimEdit, text: txt, fehler: ungueltig });
                          }}
                          onKeyDown={(ev) => {
                            if (ev.key === "Escape") {
                              ev.stopPropagation();
                              setDimEdit(null);
                            } else if (ev.key === "Enter") {
                              ev.stopPropagation();
                              const ok = onFormMasse?.(dim3dDaten.formIndex, e.feld, dimEdit.text) ?? false;
                              if (ok) setDimEdit(null);
                              else setDimEdit({ ...dimEdit, fehler: true });
                            }
                          }}
                          onBlur={() => setDimEdit(null)}
                        />
                        <span>mm</span>
                      </>
                    ) : (
                      <button
                        type="button"
                        data-testid={e.testid}
                        title={`${e.label} direkt in 3D ändern`}
                        onClick={() => setDimEdit({ feld: e.feld, formIndex: dim3dDaten.formIndex, text: String(e.wert).replace(".", ","), fehler: false })}
                      >
                        {e.label}: {String(e.wert).replace(".", ",")} mm
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
        <div className="overlay-oben-links">
          <span className="overlay-badge" title={nurStlVorschauAktiv ? "FreeCAD-Vorschau nicht aktiv – direkte 3D-STL-Ansicht wird verwendet" : undefined}>
            {titel} · <span data-testid="ansicht3d-status">{status === "rechnet" ? "rechnet …" : status === "fertig" ? "aktuell" : nurStlVorschauAktiv ? "STL-Vorschau" : status === "fehler" ? "nicht möglich" : "leer"}</span>
          </span>
          {stlBereichKlickAktiv && (
            <span className="overlay-badge overlay-akzent" data-testid="ansicht3d-stl-bereich-modus">
              Bereich bearbeiten · Bereich in 3D anklicken (Esc zum Beenden)
            </span>
          )}
          {transformInfo && (
            <span className="overlay-badge overlay-akzent" data-testid="ansicht3d-transform">{transformInfo}</span>
          )}
          {!transformInfo && auswahlInfo && !messModus && (
            <span className="overlay-badge overlay-akzent" data-testid="ansicht3d-auswahl">{auswahlInfo}</span>
          )}
          {status === "leer" && (
            <span className="overlay-badge" data-testid="ansicht3d-leer">Leeres Bauteil – Grundkörper hinzufügen</span>
          )}
        </div>
        <AnsichtenWuerfel onBlick={blick} />
        <div className="overlay-unten-links" data-testid="ansicht3d-werkzeuge">
          <label className="overlay-feld">
            Schnitt
            <select data-testid="schnitt-achse" value={schnittAchse} onChange={(e) => setSchnittAchse(e.target.value as Achse | "aus")}>
              <option value="aus">aus</option>
              <option value="z">Z (Höhe)</option>
              <option value="x">X (quer)</option>
              <option value="y">Y (längs)</option>
            </select>
          </label>
          {schnittAchse !== "aus" && (
            <>
              <input data-testid="schnitt-pos" type="range" min={0} max={1000} value={Math.round(schnittAnteil * 1000)} onChange={(e) => setSchnittAnteil(Number(e.target.value) / 1000)} aria-label="Schnittposition" />
              <span className="leise" data-testid="schnitt-mm">{schnittMm ? `${schnittMm.pos} mm` : ""}</span>
              <button type="button" data-testid="schnitt-umkehren" onClick={() => setSchnittUmkehr(!schnittUmkehr)}>
                Seite wechseln
              </button>
            </>
          )}
          <MessenKnopf aktiv={messModus} onToggle={() => { wartendeMessungen.current = []; setMessZustand(modusUmschalten); setKanteModus(false); }} />
          <MessenAktionen
            zustand={messZustand}
            onNeu={() => { wartendeMessungen.current = []; setMessZustand(neueMessung); }}
            onLoeschen={() => { wartendeMessungen.current = []; setMessZustand(messungLoeschen); }}
            onBeenden={() => { wartendeMessungen.current = []; setMessZustand(modusBeenden); }}
            onKoerper={(lokal) => messaktion(() => gesamtMessen(aktivTeilId ?? teile?.[0]?.id, lokal))}
            koerperMoeglich={netze.length > 0}
            geometrieRechnet={status === "rechnet"}
            geometrieFehler={status === "fehler"}
          />
          {onKanteKlick && (
            <label className="check">
              <input type="checkbox" data-testid="kante-waehlen-3d" checked={kanteModus} onChange={(e) => { setKanteModus(e.target.checked); if (e.target.checked) { wartendeMessungen.current = []; setMessZustand(modusBeenden); } }} />
              Kante
            </label>
          )}
          <button type="button" data-testid="einpassen-alle" title="Alle sichtbaren Objekte einpassen" onClick={() => einpassen3D(false)}>
            Alle einpassen
          </button>
          {(auswahlZiele?.length || auswahl !== null || Boolean(aktivTeilId)) && (
            <button type="button" data-testid="einpassen-auswahl" title="Ausgewähltes Objekt einpassen" onClick={() => einpassen3D(true)}>
              Auswahl einpassen
            </button>
          )}
        </div>
      </div>
      {(messModus || fehler.length > 0 || (netze.length > 0 && status !== "fehler") || hinweise.length > 0) && (
        <div className="ansicht3d-fuss">
          {messModus && <MessenBericht zustand={messZustand} onEntfernen={(id) => setMessZustand((z) => ergebnisEntfernen(z, id))} />}
          {fehler.length > 0 && (
            <ul className="fehlerliste" data-testid="ansicht3d-fehler">
              {fehler.map((f, i) => (
                <li key={i}>{f}</li>
              ))}
            </ul>
          )}
          {netze.length > 0 && status !== "fehler" && (
            <p className="leise" data-testid="ansicht3d-info">
              {netze.map((n) => `${n.name}: ${formatMm(n.bbox_mm[3] - n.bbox_mm[0])} × ${formatMm(n.bbox_mm[4] - n.bbox_mm[1])} × ${formatMm(n.bbox_mm[5] - n.bbox_mm[2])} mm`).join(" · ")}
              {" · "}Volumen {gesamt >= 1000 ? `${Math.round(gesamt / 100) / 10} cm³` : `${formatMm(gesamt, 1)} mm³`}
            </p>
          )}
          {netze.length > 1 && <fieldset><legend>Teile · {umfang}</legend>
            {netze.map((n, i) => <label key={i} className="check"><input type="checkbox" checked={!versteckt.includes(`${n.teil}:${n.name}`)} onChange={(e) => setVersteckt((alt) => e.target.checked ? alt.filter((x) => x !== `${n.teil}:${n.name}`) : [...alt, `${n.teil}:${n.name}`])} />{n.name}</label>)}
          </fieldset>}
          {ausrichtungen.length > 0 && status !== "fehler" && (
            <details className="ausrichtung" data-testid="ausrichtung">
              <summary>
                Druckausrichtung:{" "}
                <span className="leise" data-testid="ausrichtung-kurz">
                  {ausrichtungen.every((e) => e.bereitsBeste) ? "gezeichnete Lage ist gut" : "andere Lage wäre besser"}
                </span>
              </summary>
              {ausrichtungen.map((e, i) => (
                <div key={i} data-testid={`ausrichtung-${i}`}>
                  <p className="leise">
                    <strong>{netze[i].name}:</strong> {e.text}
                  </p>
                </div>
              ))}
            </details>
          )}
          {hinweise.map((h, i) => (
            <p key={i} className="hinweis" data-testid="ansicht3d-hinweis">{h}</p>
          ))}
        </div>
      )}
    </div>
  );
}
