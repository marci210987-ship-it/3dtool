import { Matrix4, Euler, Vector3 } from "three";
import type { Eigenteil, Form } from "./zeichnen";
import { formBox, gesamthoehe } from "./zeichnen";

export type Vektor3 = [number, number, number];
export interface Rotation3D {
  id: string;
  winkel: Vektor3;
  punkt: Vektor3;
  drehpunkt: "mitte" | "kante" | "ursprung";
  kante?: { von: Vektor3; bis: Vektor3 };
}
export interface Kante3D { koerper?: string; id: number; von: Vektor3; bis: Vektor3; mitte: Vektor3; punkte: Vektor3[] }
export interface DrehVorschau {
  auswahl: string[];
  deltas: Record<string, Matrix4>;
  punkt: Vektor3;
  winkel: Vektor3;
  aktiv: boolean;
  gizmoAktiv: boolean;
  kanteWaehlen: boolean;
  onWinkel: (winkel: Vektor3) => void;
  onKante: (kante: Kante3D) => void;
}

/** Extrinsische X/Y/Z-Reihenfolge: Rz * Ry * Rx; entspricht exakt sidecar.rotation3d. */
export function rotationsMatrix(liste: Rotation3D[] = []): Matrix4 {
  const gesamt = new Matrix4();
  for (const r of liste) {
    if (r.winkel.length !== 3 || r.punkt.length !== 3 || [...r.winkel, ...r.punkt].some((n) => !Number.isFinite(n))) throw new Error("Winkel und Drehpunkt müssen endliche Zahlen sein.");
    const [x, y, z] = r.winkel.map((a) => (a % 360) * Math.PI / 180);
    const rotation = new Matrix4().makeRotationFromEuler(new Euler(x, y, z, "ZYX"));
    const p = new Vector3(...r.punkt);
    const verschoben = p.clone().sub(p.clone().applyMatrix4(rotation));
    rotation.setPosition(verschoben);
    gesamt.premultiply(rotation);
  }
  return gesamt;
}
export function rotationsDelta(vorher: Rotation3D[], nachher: Rotation3D[]): Matrix4 {
  return rotationsMatrix(nachher).multiply(rotationsMatrix(vorher).invert());
}
export function gradWert(text: string): number | null {
  text = text.trim().replace("−", "-");
  if (!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(text.trim())) return null;
  const n = Number(text.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}
export function rotationsErsetzen(liste: Rotation3D[] = [], r: Rotation3D): Rotation3D[] {
  return liste.some((x) => x.id === r.id) ? liste.map((x) => x.id === r.id ? structuredClone(r) : x) : [...liste, structuredClone(r)];
}
export function formSchluessel(teil: string, index: number): string { return `${teil}:form:${index}`; }
export function koerperBox(teil: Eigenteil, formen?: number[]): number[] | null {
  const boxes = teil.formen.flatMap((f, i) => {
    if (formen && !formen.includes(i)) return [];
    if (f.loch && !formen) return [];
    const [x0, y0, x1, y1] = formBox(f);
    const z = f.z_mm ?? (f.loch ? teil.boden_mm : 0);
    const h = f.h_mm ?? (f.loch ? gesamthoehe(teil) - z + 1 : teil.hoehe_mm - z);
    const m = rotationsMatrix(f.rotationen3d);
    const points = [x0, x1].flatMap((x) => [y0, y1].flatMap((y) => [z, z + h + Math.max(0, f.typ === "rechteck" ? f.keil_mm || 0 : 0)].map((v) => new Vector3(x, y, v).applyMatrix4(m))));
    return [points];
  });
  if (!boxes.length) return null;
  const points = boxes.flat();
  if (!formen) { const m = rotationsMatrix(teil.rotationen3d); points.forEach((p) => p.applyMatrix4(m)); }
  return [0, 1, 2].map((i) => Math.min(...points.map((p) => p.getComponent(i)))).concat([0, 1, 2].map((i) => Math.max(...points.map((p) => p.getComponent(i)))));
}
export function gemeinsameMitte(boxes: number[][]): Vektor3 {
  if (!boxes.length) return [0, 0, 0];
  return [0, 1, 2].map((i) => (Math.min(...boxes.map((b) => b[i])) + Math.max(...boxes.map((b) => b[i + 3]))) / 2) as Vektor3;
}
export function rotationsKopie<T extends { rotationen3d?: Rotation3D[] }>(obj: T): T { return structuredClone(obj); }
