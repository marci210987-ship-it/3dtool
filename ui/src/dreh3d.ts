/** Blatt-Modul ohne Abhängigkeiten: Datenmodell der 3D-Drehung und starre Verschiebung (siehe drehung.ts für die Rechnung). */

export type Vek = [number, number, number];
export type DrehpunktArt = "mitte" | "ursprung" | "punkt";

export interface EulerSchritt {
  art: "euler";
  x: number;
  y: number;
  z: number;
  drehpunkt: DrehpunktArt;
  p?: Vek;
}
export interface AchsenSchritt {
  art: "achse";
  w: number;
  p: Vek;
  r: Vek;
}
export type Schritt = EulerSchritt | AchsenSchritt;
export interface Dreh3d {
  schritte: Schritt[];
  versatz?: Vek;
}

export const EPS = 1e-9;
export const MAX_SCHRITTE = 16;

const r3 = (wert: number): number => Math.round(wert * 1000) / 1000 + 0;

export function hatDrehung(d: Dreh3d | undefined | null): boolean {
  if (!d) return false;
  for (const s of d.schritte ?? []) {
    if (s.art === "achse" ? Math.abs(s.w || 0) > EPS : [s.x, s.y, s.z].some((w) => Math.abs(w || 0) > EPS)) return true;
  }
  return (d.versatz ?? [0, 0, 0]).some((v) => Math.abs(v) > EPS);
}

/** Starre Verschiebung des gedrehten Körpers um (dx, dy, dz): Drehpunkte und Achsen wandern mit, der Versatz bleibt. */
export function drehungVersetzt(d: Dreh3d | undefined, dx: number, dy: number, dz = 0): Dreh3d | undefined {
  if (!d) return d;
  const schritte = (d.schritte ?? []).map((s): Schritt => {
    if (s.art === "achse") return { ...s, p: [r3(s.p[0] + dx), r3(s.p[1] + dy), r3(s.p[2] + dz)] };
    if (s.drehpunkt === "punkt") {
      const p = s.p ?? [0, 0, 0];
      return { ...s, p: [r3(p[0] + dx), r3(p[1] + dy), r3(p[2] + dz)] };
    }
    if (s.drehpunkt === "ursprung") return { ...s, drehpunkt: "punkt", p: [r3(dx), r3(dy), r3(dz)] };
    return s;
  });
  return { ...d, schritte };
}

/** Kopie, die keine Referenz mit dem Original teilt. */
export function drehungKopie(d: Dreh3d | undefined): Dreh3d | undefined {
  if (!d) return d;
  return {
    schritte: (d.schritte ?? []).map((s) => (s.art === "achse" ? { ...s, p: [...s.p] as Vek, r: [...s.r] as Vek } : { ...s, ...(s.p ? { p: [...s.p] as Vek } : {}) })),
    ...(d.versatz ? { versatz: [...d.versatz] as Vek } : {}),
  };
}
