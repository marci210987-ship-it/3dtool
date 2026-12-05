/** Datenmodell und Rechenlogik für eigene, gezeichnete Teile. Die Prüfung der Formen bleibt beim Sidecar. */

import { drehungKopie, drehungVersetzt, hatDrehung, type Dreh3d } from "./dreh3d";

import { punktBox, quaderWeltEcken } from "./drehung";
import { formatMm, MASS_MIN_MM } from "./masspruefung";

export type Punkt = [number, number];

export type KantenArt = "keine" | "fase" | "rund";

export type BoolOperation = "vereinigen" | "abziehen" | "schnittmenge";

/** Optionen, die jede Form haben kann. */
export interface FormOptionen {
  fid?: string;
  name?: string;
  lochkreis_id?: string;
  operation?: BoolOperation;
  bool_gruppe?: string;
  bool_op?: BoolOperation;
  aktiv?: boolean;
  sichtbar?: boolean;
  gruppe_id?: string;
  z_mm?: number;
  h_mm?: number;
  /** Sackloch mit Lochboden: Das Backend verlangt Material unter dem Lochboden und meldet sonst einen Durchbruch (B4-01). */
  sackloch?: boolean;
  /** Bestandsmaß: Maß unter der aktuellen Mindestgröße aus einem früheren Projekt (Backend setzt es beim Laden). */
  bestand_mass?: boolean;
  /** Optionale Referenz auf die tragende Vorgänger-Form (für dynamische Flächenbindung) */
  bezug_fid?: string;
  /** Ursprüngliche Bearbeitungstiefe relativ zur Oberkante der bezug_fid-Form */
  bezug_tiefe_mm?: number;
  /** Fase oder Rundung am Oberrand der Form bzw. am Lochrand */
  kante_art?: KantenArt;
  kante_mm?: number;
  /** Material: Verjüngung nach oben; Loch: Aufweitung nach oben (Senkung) */
  schraege_mm?: number;
  /** 3D-Drehung dieser Form (Schritte und Versatz), siehe drehung.ts. Fehlt bei ungedrehten Formen. */
  dreh3d?: Dreh3d;
}

export type Form =
  | ({ typ: "rechteck"; x: number; y: number; b: number; t: number; loch: boolean; radius?: number; keil_mm?: number; winkel?: number } & FormOptionen)
  | ({ typ: "kreis"; x: number; y: number; r: number; loch: boolean } & FormOptionen & SenkOptionen)
  | ({ typ: "kugel"; x: number; y: number; r: number; loch: boolean } & FormOptionen)
  | ({ typ: "kegel"; x: number; y: number; r: number; r2?: number; loch: boolean } & FormOptionen)
  | ({ typ: "ellipse"; x: number; y: number; rx: number; ry: number; winkel?: number; loch: boolean } & FormOptionen)
  | ({ typ: "polygon"; punkte: Punkt[]; loch: boolean; radius?: number } & FormOptionen)
  | ({ typ: "text"; x: number; y: number; text: string; schrift_mm: number; loch: boolean } & FormOptionen);

export type SenkArt = "keine" | "senkung" | "gegenbohrung" | "sechskant";

/** Senkung, Gegenbohrung oder Sechskant-Tasche an einem runden Loch. */
export interface SenkOptionen {
  senk_art?: SenkArt;
  /** Senkung/Gegenbohrung: Durchmesser; Sechskant: Schlüsselweite */
  senk_d_mm?: number;
  /** Gegenbohrung/Sechskant: Tiefe (die 90°-Senkung ergibt die Tiefe aus den Durchmessern) */
  senk_t_mm?: number;
  senk_seite?: "oben" | "unten";
}

export type Seite = "vorne" | "hinten" | "links" | "rechts";

/** Bohrung oder Schlitz durch eine Seitenwand. pos_mm liegt entlang der Wand (x bei vorne/hinten, y bei links/rechts). */
export interface Seitenloch {
  id?: string;
  /** Sackloch mit Lochboden: das Backend lehnt einen Durchbruch ab (B4-01). */
  sackloch?: boolean;
  seite: Seite;
  art: "rund" | "schlitz" | "rechteck";
  operation?: "abziehen" | "aufbauen";
  aktiv?: boolean;
  bool_gruppe?: string;
  pos_mm: number;
  z_mm: number;
  d_mm?: number;
  b_mm?: number;
  h_mm?: number;
  /** 0 = durchgehend (bei abziehen), Extrusionshöhe bei aufbauen */
  tiefe_mm?: number;
}

export interface MeshStlDaten {
  dateiname?: string;
  stl_b64: string;
  bbox_mm: [number, number, number, number, number, number];
  dreiecke: number;
  skala?: [number, number, number];
}

export interface KantenSignatur {
  id: string;
  typ?: "gerade" | "kreis" | "bogen" | "sonstige";
  mitte: [number, number, number];
  rel_mitte?: [number, number, number];
  flaechen_normalen?: [number, number, number][];
  p1?: [number, number, number];
  p2?: [number, number, number];
  richtung?: [number, number, number];
  laenge?: number;
  label?: string;
}

export interface KantenOperation {
  id: string;
  name?: string;
  art: "rund" | "fase";
  wert_mm: number;
  aktiv: boolean;
  kanten: KantenSignatur[];
}

export interface Eigenteil {
  bedingungen?: import("./bedingungen").Bedingung[];
  id: string;
  name: string;
  hoehe_mm: number;
  boden_mm: number;
  anzahl: number;
  formen: Form[];
  notiz: string;
  platziert: boolean;
  x_mm: number;
  y_mm: number;
  z_mm?: number;
  drehung: number;
  sichtbar?: boolean;
  gruppe_id?: string;
  kante_oben_art: KantenArt;
  kante_oben_mm: number;
  kante_unten_mm: number;
  seitenloecher?: Seitenloch[];
  skizzen?: import("./skizze").SkizzeDaten[];
  kanten_ops?: KantenOperation[];
  /** Auswertungssemantik: Altprojekte ohne Feld nutzen 'legacy_global_cut', neue Teile 'chronologisch' */
  auswertung_modus?: "legacy_global_cut" | "chronologisch";
  /** Drehprofil (Radius, Höhe), wird um die senkrechte Achse bei (dreh_x_mm, dreh_y_mm) gedreht */
  profil?: Punkt[];
  dreh_x_mm?: number;
  dreh_y_mm?: number;
  /** Importiertes 3D-STL-Modell (ASCII/Binär normalisiert als Base64-STL) */
  mesh_stl?: MeshStlDaten;
  /** 3D-Drehung des ganzen Teils (nach allen Formen, Löchern, Seitenlöchern und Flächen-Features) */
  dreh3d?: Dreh3d;
  /** Skizzen auf ebenen Körperflächen, im Modellraum vor der Teildrehung */
  flaechen_features?: import("./flaeche").FlaechenFeature[];
}

export const MIN_MM = 0.4;

export function runden(wert: number, raster: number): number {
  if (!(raster > 0)) return wert;
  return Math.round(wert / raster) * raster;
}

/**
 * Rundet nur Gleitkommarauschen weg (9 Stellen). Für Maße, die der Benutzer eingibt und die nicht auf 0,001 mm
 * gerundet werden dürfen, etwa Durchmesser und Radius kleiner Formen (QA-FINAL-001).
 */
export function bereinigenFein(wert: number): number {
  return Math.round(wert * 1e9) / 1e9 + 0;
}

export function bereinigen(wert: number): number {
  // "+ 0" macht aus -0 eine 0
  return Math.round(wert * 1000) / 1000 + 0;
}

export function neueTeilId(vorhanden: Eigenteil[]): string {
  const belegt = new Set(vorhanden.map((t) => t.id));
  let n = 1;
  while (belegt.has(`E${n}`)) n += 1;
  return `E${n}`;
}

export function neuesTeil(vorhanden: Eigenteil[]): Eigenteil {
  const id = neueTeilId(vorhanden);
  return { id, name: `Eigenes Teil ${id.slice(1)}`, hoehe_mm: 10, boden_mm: 0, anzahl: 1, formen: [], notiz: "", platziert: false, x_mm: 0, y_mm: 0, drehung: 0, kante_oben_art: "keine", kante_oben_mm: 0, kante_unten_mm: 0, seitenloecher: [], profil: [], dreh_x_mm: 0, dreh_y_mm: 0, auswertung_modus: "chronologisch" };
}

/** Mitte eines gedrehten Rechtecks (die Drehung geschieht um diese Mitte). */
function rechteckMitte(form: { x: number; y: number; b: number; t: number }): [number, number] {
  return [form.x + form.b / 2, form.y + form.t / 2];
}

export function formBox(form: Form): [number, number, number, number] {
  if (form.typ === "rechteck") {
    const winkel = form.winkel ?? 0;
    if (winkel % 180 === 0) return [form.x, form.y, form.x + form.b, form.y + form.t];
    const w = (winkel * Math.PI) / 180;
    const c = Math.abs(Math.cos(w));
    const s = Math.abs(Math.sin(w));
    const r = form.radius ?? 0;
    const hx = (form.b / 2 - r) * c + (form.t / 2 - r) * s + r;
    const hy = (form.b / 2 - r) * s + (form.t / 2 - r) * c + r;
    const [mx, my] = rechteckMitte(form);
    return [bereinigen(mx - hx), bereinigen(my - hy), bereinigen(mx + hx), bereinigen(my + hy)];
  }
  if (form.typ === "kreis" || form.typ === "kugel") return [form.x - form.r, form.y - form.r, form.x + form.r, form.y + form.r];
  if (form.typ === "kegel") {
    const rm = Math.max(form.r, form.r2 ?? 0);
    return [form.x - rm, form.y - rm, form.x + rm, form.y + rm];
  }
  if (form.typ === "ellipse") {
    const w = ((form.winkel ?? 0) * Math.PI) / 180;
    const hx = Math.hypot(form.rx * Math.cos(w), form.ry * Math.sin(w));
    const hy = Math.hypot(form.rx * Math.sin(w), form.ry * Math.cos(w));
    return [bereinigen(form.x - hx), bereinigen(form.y - hy), bereinigen(form.x + hx), bereinigen(form.y + hy)];
  }
  if (form.typ === "text") {
    const { b, t } = textMasse(form.text, form.schrift_mm);
    return [form.x, form.y, form.x + b, form.y + t];
  }
  const xs = form.punkte.map((p) => p[0]);
  const ys = form.punkte.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** Ä, Ö, Ü und ß werden in der Pixelschrift zu AE, OE, UE und SS (wie im Sidecar). */
export function textNormal(text: string): string {
  return text.toUpperCase().replace(/Ä/g, "AE").replace(/Ö/g, "OE").replace(/Ü/g, "UE").replace(/ß/g, "SS");
}

/** Breite und Höhe eines Textes in der 5×7-Pixelschrift (ein Pixel = Schrifthöhe / 7). */
export function textMasse(text: string, schrift: number): { b: number; t: number } {
  const n = textNormal(text).length;
  const px = schrift / 7;
  return { b: bereinigen(Math.max(0, 6 * n - 1) * px), t: bereinigen(7 * px) };
}

/** Langloch als Rechteck mit vollem Eckenradius: von Mitte A bis Mitte B, mit Breite w. */
export function langlochAus(a: Punkt, b: Punkt, breite: number, loch: boolean): Form | null {
  const laenge = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (breite < MIN_MM || laenge < 1e-6) return null;
  const mx = (a[0] + b[0]) / 2;
  const my = (a[1] + b[1]) / 2;
  const grad = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  const winkel = bereinigen(((grad % 180) + 180) % 180);
  return {
    typ: "rechteck",
    x: bereinigen(mx - (laenge + breite) / 2),
    y: bereinigen(my - breite / 2),
    b: bereinigen(laenge + breite),
    t: bereinigen(breite),
    radius: bereinigen(breite / 2),
    ...(winkel ? { winkel } : {}),
    loch,
  };
}

/** Außenmaß der Formen, die Material hinzufügen (wie im Sidecar). */
/** Starthöhe und Höhe einer Material-Form: ohne Angabe von 0 bis zur Teilhöhe, mit z_mm bis zur Teilhöhe. */
/**
 * Dicke (mm) des Materials unterhalb eines Lochbodens bei (x, y) und Bodenhöhe `zBoden`, soweit die Form-Liste das sicher
 * beurteilen lässt; `null`, wenn sie unsicher bleibt (gedrehte Formen, Kegel/Kugel/STL, Profil, Seitenausschnitte, Kantenbearbeitung,
 * Flächenfunktionen). Nur für die Vorabmeldung in der Oberfläche; verbindlich prüft das Backend an der echten FreeCAD-Geometrie.
 */
export function bodenDickeUnterLoch(teil: Eigenteil, x: number, y: number, zBoden: number): number | null {
  if (teil.mesh_stl || (teil.profil && teil.profil.length) || hatDrehung(teil.dreh3d ?? null)) return null;
  const intervalle: Array<[number, number]> = [];
  const abzug: Array<[number, number]> = [];
  for (const f of teil.formen) {
    if (f.aktiv === false) continue;
    if (f.typ === "text") continue;
    if (!formEnthaelt(f, [x, y])) continue;
    if (f.dreh3d && hatDrehung(f.dreh3d)) return null;
    if (f.typ === "kegel" || f.typ === "kugel" || (f as { keil_mm?: number }).keil_mm || (f as FormOptionen).schraege_mm) return null;
    const { z, h } = formHoehen(f, teil.hoehe_mm);
    if (f.loch || f.operation === "abziehen") abzug.push([f.loch && f.z_mm === undefined ? teil.boden_mm ?? 0 : z, f.loch && f.h_mm === undefined ? 1e9 : z + h]);
    else if (f.operation === "schnittmenge") return null;
    else intervalle.push([z, z + h]);
  }
  // vereinigen
  intervalle.sort((a, b) => a[0] - b[0]);
  const fest: Array<[number, number]> = [];
  for (const iv of intervalle) {
    const letzter = fest[fest.length - 1];
    if (letzter && iv[0] <= letzter[1] + 1e-9) letzter[1] = Math.max(letzter[1], iv[1]);
    else fest.push([iv[0], iv[1]]);
  }
  // Abzüge herausnehmen
  let rest = fest;
  for (const [a0, a1] of abzug) {
    const neu: Array<[number, number]> = [];
    for (const [s0, s1] of rest) {
      if (a1 <= s0 || a0 >= s1) neu.push([s0, s1]);
      else {
        if (a0 > s0) neu.push([s0, a0]);
        if (a1 < s1) neu.push([a1, s1]);
      }
    }
    rest = neu;
  }
  const treffer = rest.find(([s0, s1]) => zBoden - 1e-9 >= s0 && zBoden <= s1 + 1e-9);
  return treffer ? Math.max(0, zBoden - treffer[0]) : 0;
}

/** Bestandsmaß (B4-02): Kegel mit Ø > 0 und < Mindestgröße stammt aus einem früheren Stand (neue Eingaben sind dort nicht möglich). */
export function istBestandsmass(form: Form): boolean {
  if (form.bestand_mass) return true;
  if (form.typ !== "kegel") return false;
  const d1 = 2 * form.r;
  const d2 = form.r2 === undefined ? undefined : 2 * form.r2;
  return (d1 > 0 && d1 < MASS_MIN_MM) || (d2 !== undefined && d2 > 0 && d2 < MASS_MIN_MM);
}

export function formHoehen(form: Form, teilHoehe: number): { z: number; h: number } {
  const z = form.z_mm ?? 0;
  const h = form.h_mm ?? (form.typ === "kugel" ? 2 * form.r : teilHoehe - z);
  return { z, h };
}

/** Höchster Punkt einer Material-Form; bei einem Keil die hintere, höhere Kante. */
export function formOberkante(form: Form, teilHoehe: number): number {
  const { z, h } = formHoehen(form, teilHoehe);
  const keil = form.typ === "rechteck" ? form.keil_mm ?? 0 : 0;
  return z + h + Math.max(0, keil);
}

/** Höhe der Oberfläche einer Form an der Stelle (x, y): Oberkante `z_mm + Höhe`, beim Keil die schräge Fläche (steigt von vorne y nach hinten y + t um `keil_mm`). */
export function oberflaecheBei(form: Form, teilHoehe: number, x: number, y: number): number {
  const { z, h } = formHoehen(form, teilHoehe);
  if (form.typ === "rechteck" && form.keil_mm) {
    const anteil = form.t > 0 ? Math.min(1, Math.max(0, (y - form.y) / form.t)) : 0;
    return bereinigenFein(z + h + form.keil_mm * anteil);
  }
  return bereinigenFein(z + h);
}

/**
 * Oberkante der Fläche, auf der eine Bohrung von oben beginnt (lokale Z-Koordinate des Bauteils): die Oberfläche der gewählten Form an
 * der Bohrstelle (`z_mm + Höhe`, beim Keil die schräge Fläche an dieser Stelle), bei fehlender Form die höchste Oberkante des Bauteils.
 * Nie die Standardhöhe `teil.hoehe_mm`: Sie ist nur die Voreinstellung für Formen ohne eigene Höhe (B8-01).
 */
export function bohrungsOberkante(teil: Pick<Eigenteil, "formen" | "hoehe_mm" | "mesh_stl">, form?: Form, x?: number, y?: number): number {
  if (form && !form.loch) {
    if (x !== undefined && y !== undefined) return oberflaecheBei(form, teil.hoehe_mm, x, y);
    const { z, h } = formHoehen(form, teil.hoehe_mm);
    return bereinigenFein(z + h);
  }
  return gesamthoehe(teil);
}

/** Formtypen, auf denen eine Bohrung von oben gesetzt werden kann (Mitte und Oberfläche sind bestimmt). */
const BOHRBARE_TYPEN: Form["typ"][] = ["rechteck", "kreis", "ellipse", "kegel", "kugel", "polygon"];
/** Formtypen, deren Lage Bedingungen (Mittig, Randabstand, Abstand) festlegen können. */
export const KOPPELBARE_TYPEN: Form["typ"][] = ["rechteck", "kreis", "ellipse", "kegel", "kugel"];

export interface BohrBezug {
  index: number;
  form: Form;
  /** Keine Form gewählt: die erste bohrbare Materialform wurde (sichtbar im Panel) als Bezug genommen. */
  automatisch: boolean;
}

/**
 * Bezugsform einer Bohrung. Ist eine Materialform gewählt, ist sie der Bezug (jeder bohrbare Typ); nie wird still eine andere Form
 * genommen. Ist ein Loch gewählt, das an einer Form hängt (`bezug_fid`), ist es deren Form. Ohne gewählte Materialform gilt die erste
 * bohrbare Materialform (`automatisch`). Eine gewählte, nicht bohrbare Form (Text) ergibt eine Fehlermeldung.
 */
export function bohrungsBezug(teil: Pick<Eigenteil, "formen">, auswahl: number | null): { bezug?: BohrBezug; fehler?: string } {
  const gewaehlt = auswahl !== null ? teil.formen[auswahl] : undefined;
  if (gewaehlt && !gewaehlt.loch && gewaehlt.operation !== "abziehen") {
    if (!BOHRBARE_TYPEN.includes(gewaehlt.typ)) {
      return { fehler: "Auf einem Text lässt sich keine Bohrung setzen. Wähle eine andere Form oder das Werkzeug „Auf Fläche“." };
    }
    return { bezug: { index: auswahl as number, form: gewaehlt, automatisch: false } };
  }
  if (gewaehlt?.bezug_fid) {
    const idx = teil.formen.findIndex((f) => f.fid === gewaehlt.bezug_fid && !f.loch);
    if (idx >= 0 && BOHRBARE_TYPEN.includes(teil.formen[idx].typ)) return { bezug: { index: idx, form: teil.formen[idx], automatisch: false } };
  }
  const erste = teil.formen.findIndex((f) => !f.loch && f.operation !== "abziehen" && f.aktiv !== false && BOHRBARE_TYPEN.includes(f.typ));
  return erste >= 0 ? { bezug: { index: erste, form: teil.formen[erste], automatisch: true } } : {};
}

export function meshStlBox(teil: Pick<Eigenteil, "mesh_stl">): [number, number, number, number, number, number] | null {
  const m = teil.mesh_stl;
  if (!m) return null;
  const [sx, sy, sz] = m.skala ?? [1, 1, 1];
  return [
    bereinigen(m.bbox_mm[0] * sx),
    bereinigen(m.bbox_mm[1] * sy),
    bereinigen(m.bbox_mm[2] * sz),
    bereinigen(m.bbox_mm[3] * sx),
    bereinigen(m.bbox_mm[4] * sy),
    bereinigen(m.bbox_mm[5] * sz),
  ];
}

/** Höchste Oberkante aller Formen, die Material hinzufügen (sonst die Standardhöhe). */
export function gesamthoehe(teil: Pick<Eigenteil, "formen" | "hoehe_mm" | "mesh_stl">): number {
  const mb = meshStlBox(teil);
  let hoechste = mb ? Math.max(MASS_MIN_MM, bereinigen(mb[5] - mb[2])) : 0;
  for (const f of teil.formen) {
    if (f.loch) continue;
    hoechste = Math.max(hoechste, formOberkante(f, teil.hoehe_mm));
  }
  for (const p of (teil as { profil?: Punkt[] }).profil ?? []) hoechste = Math.max(hoechste, p[1]);
  return hoechste > 0 ? bereinigen(hoechste) : teil.hoehe_mm;
}

/** Grundfläche des Drehprofils (Kreis um die Drehachse mit dem größten Radius) als Box. */
export function profilBox(teil: Pick<Eigenteil, "profil" | "dreh_x_mm" | "dreh_y_mm">): [number, number, number, number] | null {
  const profil = teil.profil ?? [];
  if (!profil.length) return null;
  const r = Math.max(...profil.map((p) => p[0]));
  const dx = teil.dreh_x_mm ?? 0;
  const dy = teil.dreh_y_mm ?? 0;
  return [dx - r, dy - r, dx + r, dy + r];
}

/** Außenbox (x0, y0, x1, y1) aller Formen, die Material hinzufügen, und des Drehprofils. */
export function aussenBox(teil: Pick<Eigenteil, "formen" | "profil" | "dreh_x_mm" | "dreh_y_mm" | "mesh_stl">): [number, number, number, number] | null {
  const mb = meshStlBox(teil);
  const boxen = teil.formen.filter((f) => !f.loch).map(formBox);
  if (mb) boxen.push([mb[0], mb[1], mb[3], mb[4]]);
  const pb = profilBox(teil);
  if (pb) boxen.push(pb);
  if (!boxen.length) return null;
  return [Math.min(...boxen.map((b) => b[0])), Math.min(...boxen.map((b) => b[1])), Math.max(...boxen.map((b) => b[2])), Math.max(...boxen.map((b) => b[3]))];
}

export function aussenmass(formen: Form[], drehteil?: Pick<Eigenteil, "profil" | "dreh_x_mm" | "dreh_y_mm" | "mesh_stl">): { breite: number; tiefe: number } | null {
  const hinzu = formen.filter((f) => !f.loch);
  const boxen = hinzu.map(formBox);
  const mb = drehteil ? meshStlBox(drehteil) : null;
  if (mb) boxen.push([mb[0], mb[1], mb[3], mb[4]]);
  const pb = drehteil ? profilBox(drehteil) : null;
  if (pb) boxen.push(pb);
  if (!boxen.length) return null;
  const x0 = Math.min(...boxen.map((b) => b[0]));
  const y0 = Math.min(...boxen.map((b) => b[1]));
  const x1 = Math.max(...boxen.map((b) => b[2]));
  const y1 = Math.max(...boxen.map((b) => b[3]));
  return { breite: bereinigen(x1 - x0), tiefe: bereinigen(y1 - y0) };
}

export function verschieben(form: Form, dx: number, dy: number): Form {
  // Eine gedrehte Form wandert starr: feste Drehpunkte und Drehachsen werden mitverschoben
  const dreh = form.dreh3d ? { dreh3d: drehungVersetzt(form.dreh3d, dx, dy) } : {};
  if (form.typ === "polygon") {
    return { ...form, ...dreh, punkte: form.punkte.map(([x, y]) => [bereinigen(x + dx), bereinigen(y + dy)] as Punkt) };
  }
  return { ...form, ...dreh, x: bereinigen(form.x + dx), y: bereinigen(form.y + dy) };
}

export function rechteckAus(a: Punkt, b: Punkt, loch: boolean): Form | null {
  const x = Math.min(a[0], b[0]);
  const y = Math.min(a[1], b[1]);
  const breite = Math.abs(a[0] - b[0]);
  const tiefe = Math.abs(a[1] - b[1]);
  if (breite < MIN_MM || tiefe < MIN_MM) return null;
  return { typ: "rechteck", x: bereinigen(x), y: bereinigen(y), b: bereinigen(breite), t: bereinigen(tiefe), loch };
}

export function kreisAus(mitte: Punkt, rand: Punkt, loch: boolean): Form | null {
  const r = Math.hypot(rand[0] - mitte[0], rand[1] - mitte[1]);
  if (r * 2 < MIN_MM) return null;
  return { typ: "kreis", x: bereinigen(mitte[0]), y: bereinigen(mitte[1]), r: bereinigen(r), loch };
}

/** Verschiebt einen Eckpunkt eines Vielecks auf die Position p. */
export function punktVerschieben(form: Form, index: number, p: Punkt): Form {
  if (form.typ !== "polygon" || index < 0 || index >= form.punkte.length) return form;
  return { ...form, punkte: form.punkte.map((q, i) => (i === index ? ([bereinigen(p[0]), bereinigen(p[1])] as Punkt) : q)) };
}

/** Fügt in der Mitte der Kante nach dem Punkt `index` einen neuen Eckpunkt ein. */
export function punktEinfuegen(form: Form, index: number): Form {
  if (form.typ !== "polygon" || index < 0 || index >= form.punkte.length) return form;
  const a = form.punkte[index];
  const b = form.punkte[(index + 1) % form.punkte.length];
  const neu: Punkt = [bereinigen((a[0] + b[0]) / 2), bereinigen((a[1] + b[1]) / 2)];
  return { ...form, punkte: [...form.punkte.slice(0, index + 1), neu, ...form.punkte.slice(index + 1)] };
}

/** Entfernt einen Eckpunkt; ein Vieleck behält mindestens drei Punkte. */
export function punktLoeschen(form: Form, index: number): Form {
  if (form.typ !== "polygon" || form.punkte.length <= 3 || index < 0 || index >= form.punkte.length) return form;
  return { ...form, punkte: form.punkte.filter((_, i) => i !== index) };
}

function _kreuz(a: Punkt, b: Punkt, c: Punkt): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

/** Wahr, wenn sich zwei nicht benachbarte Kanten des Vielecks schneiden (wie die Prüfung im Dienst). */
export function polygonSelbstschnitt(punkte: Punkt[]): boolean {
  const n = punkte.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      const a = punkte[i], b = punkte[(i + 1) % n], c = punkte[j], d = punkte[(j + 1) % n];
      if (_kreuz(a, b, c) * _kreuz(a, b, d) < 0 && _kreuz(c, d, a) * _kreuz(c, d, b) < 0) return true;
    }
  }
  return false;
}

export function polygonAus(punkte: Punkt[], loch: boolean): Form | null {
  if (punkte.length < 3) return null;
  return { typ: "polygon", punkte: punkte.map(([x, y]) => [bereinigen(x), bereinigen(y)] as Punkt), loch };
}

/** Wie der Sidecar: ein Eigenteil aus dem Projekt wird mit Standardwerten ergänzt. */
export function teilVonServer(roh: Record<string, unknown>): Eigenteil {
  return {
    bedingungen: (roh.bedingungen as import("./bedingungen").Bedingung[]) || [],
    id: String(roh.id),
    name: String(roh.name || roh.id),
    hoehe_mm: Number(roh.hoehe_mm ?? 10),
    boden_mm: Number(roh.boden_mm ?? 0),
    anzahl: Number(roh.anzahl ?? 1),
    // dreh3d tief kopieren: Formen und Teil teilen mit dem Rohdatensatz keine Referenzen
    formen: ((roh.formen as Form[]) || []).map((f) => (hatDrehung(f.dreh3d) ? { ...f, dreh3d: drehungKopie(f.dreh3d) } : (({ dreh3d: _leer, ...rest }) => rest)(f)) as Form),
    notiz: String(roh.notiz || ""),
    platziert: Boolean(roh.platziert),
    x_mm: Number(roh.x_mm ?? 0),
    y_mm: Number(roh.y_mm ?? 0),
    z_mm: Number(roh.z_mm ?? 0),
    drehung: Number(roh.drehung ?? 0),
    sichtbar: roh.sichtbar === undefined ? true : Boolean(roh.sichtbar),
    gruppe_id: typeof roh.gruppe_id === "string" ? roh.gruppe_id : "",
    kante_oben_art: (["fase", "rund"].includes(String(roh.kante_oben_art)) ? roh.kante_oben_art : "keine") as KantenArt,
    kante_oben_mm: Number(roh.kante_oben_mm ?? 0),
    kante_unten_mm: Number(roh.kante_unten_mm ?? 0),
    seitenloecher: ((roh.seitenloecher as Seitenloch[]) || []).map((l) => ({ ...l })),
    ...(Array.isArray(roh.skizzen) ? { skizzen: roh.skizzen as import("./skizze").SkizzeDaten[] } : {}),
    ...(Array.isArray(roh.kanten_ops) ? { kanten_ops: roh.kanten_ops as KantenOperation[] } : {}),
    ...(roh.auswertung_modus === "chronologisch" || roh.auswertung_modus === "legacy_global_cut" ? { auswertung_modus: roh.auswertung_modus } : {}),
    ...(roh.mesh_stl && typeof roh.mesh_stl === "object" ? { mesh_stl: structuredClone(roh.mesh_stl) as MeshStlDaten } : {}),
    profil: ((roh.profil as Punkt[]) || []).map((p) => [Number(p[0]), Number(p[1])] as Punkt),
    dreh_x_mm: Number(roh.dreh_x_mm ?? 0),
    dreh_y_mm: Number(roh.dreh_y_mm ?? 0),
    // Fehlt die 3D-Drehung (ältere Dateien) oder hat sie keine Wirkung, bleibt das Feld weg
    ...(roh.dreh3d && typeof roh.dreh3d === "object" && hatDrehung(roh.dreh3d as Dreh3d) ? { dreh3d: drehungKopie(roh.dreh3d as Dreh3d) } : {}),
    ...(Array.isArray(roh.flaechen_features) ? { flaechen_features: structuredClone(roh.flaechen_features) as import("./flaeche").FlaechenFeature[] } : {}),
  };
}

/** Belegte Fläche in der Schublade nach Drehung, in Millimetern (x, y, Breite, Tiefe). */
export function rechteckMm(teil: Eigenteil, mass3d?: { breite: number; tiefe: number } | null): { x: number; y: number; b: number; t: number } | null {
  // Mit 3D-Drehung zählt die Fläche der gedrehten Formen (wie im Sidecar), sonst das gezeichnete Außenmaß
  const mass = mass3d ?? aussenmass(teil.formen, teil);
  if (!mass) return null;
  const gedreht = teil.drehung % 180 === 90;
  return { x: teil.x_mm, y: teil.y_mm, b: gedreht ? mass.tiefe : mass.breite, t: gedreht ? mass.breite : mass.tiefe };
}

export interface Massangabe {
  text: string;
  x: number;
  y: number;
  /** Maßlinie in Weltkoordinaten (x1, y1, x2, y2), falls vorhanden */
  linie?: [number, number, number, number];
  /** Welches Maß der Form diese Angabe ist; nur dann lässt sie sich per Eingabe ändern */
  feld?: MassFeld;
}

export type MassFeld = "b" | "t" | "d" | "h";

/** Zahl für die Anzeige: deutsch, höchstens eine Nachkommastelle, ohne ",0". */
export function zahlText(wert: number): string {
  return formatMm(wert, 1, true);
}

/**
 * Maßangaben einer Form in Weltkoordinaten (mm, y nach oben).
 * abstand: Abstand der Maßlinie von der Kante; mitKanten: Kantenlängen eines Vielecks.
 */
export function massangaben(form: Form, abstand: number, mitKanten = false): Massangabe[] {
  const liste = formMasse(form, abstand, mitKanten);
  const teile = [
    form.z_mm !== undefined ? `z ${zahlText(form.z_mm)}` : "",
    form.h_mm !== undefined ? `h ${zahlText(form.h_mm)}` : "",
    form.typ === "rechteck" && form.keil_mm ? `Keil ${zahlText(form.keil_mm)}` : "",
    form.schraege_mm ? `Schräge ${zahlText(form.schraege_mm)}` : "",
    form.kante_art && form.kante_art !== "keine" && form.kante_mm ? `${form.kante_art === "fase" ? "Fase" : "Rundung"} ${zahlText(form.kante_mm)}` : "",
  ].filter(Boolean);
  if (teile.length) {
    const [x0, y0, x1, y1] = formBox(form);
    liste.push({ text: teile.join(" · "), x: (x0 + x1) / 2, y: (y0 + y1) / 2 - abstand });
  }
  return liste;
}

function formMasse(form: Form, abstand: number, mitKanten: boolean): Massangabe[] {
  if (form.typ === "rechteck" && (form.winkel ?? 0) % 180 !== 0) {
    const [, , , y1] = formBox(form);
    const [mx] = rechteckMitte(form);
    return [{ text: `${zahlText(form.b)} × ${zahlText(form.t)} ∠ ${zahlText(form.winkel ?? 0)}°`, x: mx, y: y1 + abstand }];
  }
  if (form.typ === "rechteck") {
    const oben = form.y + form.t + abstand;
    const rechts = form.x + form.b + abstand;
    return [
      { text: zahlText(form.b), x: form.x + form.b / 2, y: oben, feld: "b", linie: [form.x, oben - abstand / 2, form.x + form.b, oben - abstand / 2] },
      { text: zahlText(form.t), x: rechts, y: form.y + form.t / 2, feld: "t", linie: [rechts - abstand / 2, form.y, rechts - abstand / 2, form.y + form.t] },
    ];
  }
  if (form.typ === "kreis" || form.typ === "kugel") {
    return [{ text: `Ø ${zahlText(form.r * 2)}`, x: form.x, y: form.y, feld: "d" }];
  }
  if (form.typ === "kegel") {
    const r2 = form.r2 ?? 0;
    return [{ text: `Ø ${zahlText(form.r * 2)} → ${zahlText(r2 * 2)}`, x: form.x, y: form.y }];
  }
  if (form.typ === "ellipse") {
    return [{ text: `${zahlText(form.rx * 2)} × ${zahlText(form.ry * 2)}`, x: form.x, y: form.y }];
  }
  if (!mitKanten) {
    const [x0, y0, x1, y1] = formBox(form);
    return [{ text: `${zahlText(x1 - x0)} × ${zahlText(y1 - y0)}`, x: (x0 + x1) / 2, y: y1 + abstand }];
  }
  if (form.typ !== "polygon") return [];
  return form.punkte.map((p, i) => {
    const q = form.punkte[(i + 1) % form.punkte.length];
    return { text: zahlText(Math.hypot(q[0] - p[0], q[1] - p[1])), x: (p[0] + q[0]) / 2, y: (p[1] + q[1]) / 2 };
  });
}

export interface Vorlage {
  id: string;
  name: string;
  text: string;
  erzeuge: () => Partial<Eigenteil>;
}

const rechteck = (x: number, y: number, b: number, t: number, extra: Partial<Extract<Form, { typ: "rechteck" }>> = {}): Form => ({
  typ: "rechteck", x, y, b, t, loch: false, ...extra,
});
const bohrung = (x: number, y: number, r: number, extra: Partial<Extract<Form, { typ: "kreis" }>> = {}): Form => ({
  typ: "kreis", x, y, r, loch: true, ...extra,
});

/** Startpunkte zum Weiterbearbeiten; alle Maße in mm. */
export const VORLAGEN: Vorlage[] = [
  {
    id: "platte",
    name: "Platte mit Bohrungen",
    text: "60 × 40 × 4 mm, runde Ecken, vier Löcher Ø 4",
    erzeuge: () => ({
      name: "Platte mit Bohrungen",
      hoehe_mm: 4,
      formen: [rechteck(0, 0, 60, 40, { radius: 4 }), bohrung(8, 8, 2), bohrung(52, 8, 2), bohrung(8, 32, 2), bohrung(52, 32, 2)],
    }),
  },
  {
    id: "winkel",
    name: "Winkelhalter",
    text: "Grundplatte mit Wand, 50 × 30 mm, 30 mm hoch",
    erzeuge: () => ({
      name: "Winkelhalter",
      hoehe_mm: 4,
      formen: [rechteck(0, 0, 50, 30), rechteck(0, 26, 50, 4, { z_mm: 0, h_mm: 30 }), bohrung(25, 12, 2.5)],
    }),
  },
  {
    id: "stufe",
    name: "Stufenblock",
    text: "Sockel 60 × 40 × 6 mm mit Aufsatz bis 12 mm",
    erzeuge: () => ({
      name: "Stufenblock",
      hoehe_mm: 6,
      formen: [rechteck(0, 0, 60, 40), rechteck(10, 5, 40, 30, { z_mm: 6, h_mm: 6 })],
    }),
  },
  {
    id: "mulde",
    name: "Schale mit Mulde",
    text: "50 × 50 × 20 mm, Mulde mit 2 mm Boden, Rundung oben",
    erzeuge: () => ({
      name: "Schale",
      hoehe_mm: 20,
      boden_mm: 2,
      kante_oben_art: "rund" as KantenArt,
      kante_oben_mm: 1,
      formen: [rechteck(0, 0, 50, 50, { radius: 6 }), rechteck(3, 3, 44, 44, { radius: 4, loch: true })],
    }),
  },
  {
    id: "rampe",
    name: "Rampe (Keil)",
    text: "Platte 60 × 40 mit Keil: vorn 3 mm, hinten 13 mm hoch",
    erzeuge: () => ({
      name: "Rampe",
      hoehe_mm: 3,
      formen: [rechteck(0, 0, 60, 40, { keil_mm: 10 })],
    }),
  },
  {
    id: "senkung",
    name: "Platte mit Senkungen",
    text: "60 × 30 × 4 mm, zwei konische Senkungen für Schrauben",
    erzeuge: () => ({
      name: "Platte mit Senkungen",
      hoehe_mm: 4,
      formen: [rechteck(0, 0, 60, 30, { radius: 3 }), bohrung(12, 15, 1.75, { schraege_mm: 1.75 }), bohrung(48, 15, 1.75, { schraege_mm: 1.75 })],
    }),
  },
  {
    id: "stabhalter",
    name: "Stabhalter",
    text: "40 × 20 × 25 mm mit zwei Bohrungen Ø 8, Fase oben",
    erzeuge: () => ({
      name: "Stabhalter",
      hoehe_mm: 25,
      kante_oben_art: "fase" as KantenArt,
      kante_oben_mm: 1,
      formen: [rechteck(0, 0, 40, 20), bohrung(10, 10, 4), bohrung(30, 10, 4)],
    }),
  },
];

/** Farbanteil 0..1 einer Form nach ihrer Oberkante im Verhältnis zur Gesamthöhe (für die Vorschau). */
export function hoehenanteil(form: Form, teil: Pick<Eigenteil, "formen" | "hoehe_mm">): number {
  const gesamt = gesamthoehe(teil);
  if (!(gesamt > 0)) return 1;
  return Math.max(0, Math.min(1, formOberkante(form, teil.hoehe_mm) / gesamt));
}

// ---------------------------------------------------------------- Einrasten und Ausrichten

export interface FangErgebnis {
  punkt: Punkt;
  /** x- bzw. y-Linie, an der eingerastet wurde (für die Anzeige der Hilfslinien) */
  fangX?: number;
  fangY?: number;
}

/** Gehaltene Fluchtlinie. Verhindert, dass der Fang zwischen zwei nahen Zielen springt. */
export interface FangHalt {
  x?: number;
  y?: number;
  /** Wie viel weiter eine gehaltene Linie reicht. Standard 1,35. */
  faktor?: number;
}

function fangWerte(punkte: Punkt[], achse: 0 | 1): number[] {
  const werte: number[] = [];
  for (const p of punkte) {
    const wert = p[achse];
    if (!Number.isFinite(wert)) continue;
    if (!werte.some((v) => Math.abs(v - wert) < 1e-4)) werte.push(wert);
  }
  return werte;
}

/**
 * Wählt eine Fluchtlinie. Zwei verschieden weit entfernte Ziele mit gleichem Abstand
 * gelten als mehrdeutig und werden nicht gefangen. Eine gehaltene Linie bleibt,
 * bis ein anderes Ziel um den Hysterese-Bonus näher ist.
 */
function waehleFlucht(wert: number, ziele: number[], schwelle: number, gehalten?: number, faktor = 1.35): number | undefined {
  if (!(schwelle >= 0) || !Number.isFinite(wert)) return undefined;
  const bonus = schwelle * 0.35;
  const liste: Array<{ z: number; score: number }> = [];
  for (const z of ziele) {
    const ist = gehalten !== undefined && Math.abs(z - gehalten) <= 1e-4;
    const tol = ist ? schwelle * faktor : schwelle;
    const dist = Math.abs(z - wert);
    if (dist > tol + 1e-9) continue;
    liste.push({ z, score: dist - (ist ? bonus : 0) });
  }
  if (!liste.length) return undefined;
  liste.sort((a, b) => a.score - b.score || a.z - b.z);
  const best = liste[0];
  const konkurenz = liste.find((k) => Math.abs(k.z - best.z) > 1e-4 && k.score <= best.score + 1e-6);
  if (konkurenz) return undefined;
  return best.z;
}

/** Punkte einer Form, an denen andere einrasten: Ecken, Kantenmitten, Mitte, Vieleck-Ecken. */
export function fangpunkteVon(form: Form): Punkt[] {
  const [x0, y0, x1, y1] = formBox(form);
  const xm = (x0 + x1) / 2;
  const ym = (y0 + y1) / 2;
  const punkte: Punkt[] = [
    [x0, y0], [xm, y0], [x1, y0],
    [x0, ym], [xm, ym], [x1, ym],
    [x0, y1], [xm, y1], [x1, y1],
  ];
  if (form.typ === "polygon") punkte.push(...form.punkte.map((p) => [p[0], p[1]] as Punkt));
  if (form.typ === "rechteck" && (form.winkel ?? 0) % 180 !== 0) {
    const [mx, my] = rechteckMitte(form);
    for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      punkte.push(drehePunkt([mx + (dx * form.b) / 2, my + (dy * form.t) / 2], [mx, my], form.winkel ?? 0));
    }
  }
  return punkte;
}

export function fangpunkte(formen: Form[], ausser: number | null = null): Punkt[] {
  return formen.flatMap((f, i) => (i === ausser ? [] : fangpunkteVon(f)));
}

/** Rastet einen Punkt je Achse an der nächsten Fluchtlinie der Fangpunkte ein (innerhalb der Schwelle). */
export function einrasten(p: Punkt, punkte: Punkt[], schwelle: number, halt?: FangHalt): FangErgebnis {
  const faktor = halt?.faktor ?? 1.35;
  const bestX = waehleFlucht(p[0], fangWerte(punkte, 0), schwelle, halt?.x, faktor);
  const bestY = waehleFlucht(p[1], fangWerte(punkte, 1), schwelle, halt?.y, faktor);
  return { punkt: [bestX ?? p[0], bestY ?? p[1]], fangX: bestX, fangY: bestY };
}

/**
 * Verschiebt eine Form um (dx, dy) und rastet dabei ihre Kanten und Mitte an Kanten und Mitten
 * der anderen Formen ein. Liefert die korrigierte Verschiebung.
 */
function waehleKantenpaar(
  meine: number[],
  ziele: number[],
  schwelle: number,
  gehalten?: number,
  faktor = 1.35,
): { delta: number; linie: number } | undefined {
  const bonus = schwelle * 0.35;
  const liste: Array<{ delta: number; linie: number; score: number }> = [];
  for (const ziel of ziele) {
    if (!Number.isFinite(ziel)) continue;
    const ist = gehalten !== undefined && Math.abs(ziel - gehalten) <= 1e-4;
    const tol = ist ? schwelle * faktor : schwelle;
    for (const mein of meine) {
      const delta = ziel - mein;
      const dist = Math.abs(delta);
      if (dist > tol + 1e-9) continue;
      liste.push({ delta, linie: ziel, score: dist - (ist ? bonus : 0) });
    }
  }
  if (!liste.length) return undefined;
  liste.sort((a, b) => a.score - b.score || a.linie - b.linie || a.delta - b.delta);
  const best = liste[0];
  const konkurenz = liste.find((k) => Math.abs(k.delta - best.delta) > 1e-4 && k.score <= best.score + 1e-6);
  if (konkurenz) return undefined;
  return { delta: best.delta, linie: best.linie };
}

export function verschiebenMitFang(
  form: Form,
  dx: number,
  dy: number,
  andere: Form[],
  schwelle: number,
  halt?: FangHalt,
): { dx: number; dy: number; fangX?: number; fangY?: number } {
  const [x0, y0, x1, y1] = formBox(form);
  const meineX = [x0 + dx, (x0 + x1) / 2 + dx, x1 + dx];
  const meineY = [y0 + dy, (y0 + y1) / 2 + dy, y1 + dy];
  const ziele = andere.flatMap(fangpunkteVon);
  const faktor = halt?.faktor ?? 1.35;
  const besteX = waehleKantenpaar(meineX, fangWerte(ziele, 0), schwelle, halt?.x, faktor);
  const besteY = waehleKantenpaar(meineY, fangWerte(ziele, 1), schwelle, halt?.y, faktor);
  return { dx: bereinigen(dx + (besteX?.delta ?? 0)), dy: bereinigen(dy + (besteY?.delta ?? 0)), fangX: besteX?.linie, fangY: besteY?.linie };
}

export type AusrichtModus = "mitte-x" | "mitte-y" | "links" | "rechts" | "unten" | "oben";

/** Bezugsrahmen: Außenmaß aller anderen Formen, die Material hinzufügen. */
export function bezugsrahmen(formen: Form[], ausser: number): [number, number, number, number] | null {
  const boxen = formen.filter((f, i) => i !== ausser && !f.loch).map(formBox);
  if (!boxen.length) return null;
  return [
    Math.min(...boxen.map((b) => b[0])),
    Math.min(...boxen.map((b) => b[1])),
    Math.max(...boxen.map((b) => b[2])),
    Math.max(...boxen.map((b) => b[3])),
  ];
}

/** Richtet eine Form am Bezugsrahmen aus. Gibt die Form unverändert zurück, wenn es keinen Rahmen gibt. */
export function ausrichten(form: Form, modus: AusrichtModus, rahmen: [number, number, number, number] | null): Form {
  if (!rahmen) return form;
  const [x0, y0, x1, y1] = formBox(form);
  const [rx0, ry0, rx1, ry1] = rahmen;
  switch (modus) {
    case "mitte-x": return verschieben(form, (rx0 + rx1) / 2 - (x0 + x1) / 2, 0);
    case "mitte-y": return verschieben(form, 0, (ry0 + ry1) / 2 - (y0 + y1) / 2);
    case "links": return verschieben(form, rx0 - x0, 0);
    case "rechts": return verschieben(form, rx1 - x1, 0);
    case "unten": return verschieben(form, 0, ry0 - y0);
    case "oben": return verschieben(form, 0, ry1 - y1);
  }
}

// ---------------------------------------------------------------- Muster und Spiegeln

/** Höchstzahl an Formen je Teil (wie im Sidecar). */
export const MAX_FORMEN = 200;

/** Kleinste Abmessung einer Form (mm) nach dem Skalieren, `null` wenn die Form kein Längenmaß hat. */
function kleinsteAbmessung(form: Form, faktor: number): number | null {
  switch (form.typ) {
    case "rechteck": return Math.min(form.b, form.t) * faktor;
    case "kreis":
    case "kugel": return form.r * 2 * faktor;
    case "kegel": {
      // Kegelspitze (Ø 0) bleibt gültig; jeder von 0 verschiedene Durchmesser muss die Mindestgröße einhalten
      const durchmesser = [form.r * 2, (form.r2 ?? 0) * 2].filter((d) => d > 0);
      return durchmesser.length ? Math.min(...durchmesser) * faktor : null;
    }
    case "ellipse": return Math.min(form.rx, form.ry) * 2 * faktor;
    case "polygon": {
      const [x0, y0, x1, y1] = formBox(form);
      return Math.min(x1 - x0, y1 - y0) * faktor;
    }
    default: return null;
  }
}

/** Meldung, wenn die Skalierung ein Maß unter die geometrische Mindestgröße bringen würde, sonst `null`. */
export function skalierungFehler(form: Form, faktor: number): string | null {
  if (!(faktor > 0) || !Number.isFinite(faktor)) return "Der Skalierungsfaktor muss größer als 0 sein.";
  const klein = kleinsteAbmessung(form, faktor);
  // Vergrößern (Faktor ≥ 1) schafft kein kleineres Maß als das vorhandene: bestehende kleine Maße (Bestandsprojekte) bleiben bearbeitbar.
  if (klein !== null && klein < MASS_MIN_MM - 1e-12 && faktor < 1) {
    return `Skalieren nicht möglich: Das kleinste Maß würde ${String(bereinigenFein(klein)).replace(".", ",")} mm betragen (mindestens ${String(MASS_MIN_MM).replace(".", ",")} mm).`;
  }
  return null;
}

/** Skaliert eine Form gleichmäßig um ihren Mittelpunkt. Maße werden nie stillschweigend geklemmt: `skalierungFehler` vorher prüfen. */
export function skalierenForm(form: Form, faktor: number): Form {
  if (!(faktor > 0) || !Number.isFinite(faktor)) return form;
  if (form.typ === "rechteck") {
    const nb = bereinigenFein(form.b * faktor);
    const nt = bereinigenFein(form.t * faktor);
    const [mx, my] = rechteckMitte(form);
    return {
      ...form,
      x: bereinigen(mx - nb / 2),
      y: bereinigen(my - nt / 2),
      b: nb,
      t: nt,
      ...(form.radius !== undefined ? { radius: Math.min(bereinigenFein(form.radius * faktor), Math.min(nb, nt) / 2) } : {}),
    };
  }
  if (form.typ === "kreis" || form.typ === "kugel") {
    return { ...form, r: bereinigenFein(form.r * faktor) };
  }
  if (form.typ === "kegel") {
    return {
      ...form,
      r: bereinigenFein(form.r * faktor),
      r2: form.r2 !== undefined ? bereinigenFein(form.r2 * faktor) : undefined,
    };
  }
  if (form.typ === "ellipse") {
    return {
      ...form,
      rx: bereinigenFein(form.rx * faktor),
      ry: bereinigenFein(form.ry * faktor),
    };
  }
  if (form.typ === "polygon") {
    const [mx, my] = formMitte(form);
    return {
      ...form,
      punkte: form.punkte.map(([x, y]) => [bereinigenFein(mx + (x - mx) * faktor), bereinigenFein(my + (y - my) * faktor)] as Punkt),
    };
  }
  return { ...form, schrift_mm: Math.max(MIN_MM * 7, bereinigen(form.schrift_mm * faktor)) };
}

/** Kopie einer Form, um (dx, dy) verschoben. */
export function kopieren(form: Form, dx: number, dy: number): Form {
  return verschieben(form, dx, dy);
}

/** Gitter aus Spalten × Zeilen. Gibt nur die Kopien zurück, nicht das Original (Position 0/0). */
export function gitter(form: Form, spalten: number, zeilen: number, abstandX: number, abstandY: number): Form[] {
  const kopien: Form[] = [];
  for (let z = 0; z < Math.max(1, zeilen); z++) {
    for (let sp = 0; sp < Math.max(1, spalten); sp++) {
      if (sp === 0 && z === 0) continue;
      kopien.push(verschieben(form, bereinigen(sp * abstandX), bereinigen(z * abstandY)));
    }
  }
  return kopien;
}

/** Reihe: wie ein Gitter mit einer Zeile, in beliebiger Richtung. Anzahl zählt das Original mit. */
export function reihe(form: Form, anzahl: number, dx: number, dy: number): Form[] {
  const kopien: Form[] = [];
  for (let i = 1; i < Math.max(1, anzahl); i++) kopien.push(verschieben(form, bereinigen(i * dx), bereinigen(i * dy)));
  return kopien;
}

function drehePunkt(p: Punkt, mitte: Punkt, grad: number): Punkt {
  const w = (grad * Math.PI) / 180;
  const dx = p[0] - mitte[0];
  const dy = p[1] - mitte[1];
  return [bereinigen(mitte[0] + dx * Math.cos(w) - dy * Math.sin(w)), bereinigen(mitte[1] + dx * Math.sin(w) + dy * Math.cos(w))];
}

/** Hat die Form eine wirksame 3D-Drehung? Gedrehte Formen lassen sich nicht spiegeln oder im Kreis anordnen. */
export function istGedreht3d(form: Form): boolean {
  return hatDrehung(form.dreh3d);
}

/** Ob sich die Form drehen lässt: Rechtecke (ohne Keil), Ellipsen und Vielecke um Z. */
export function laesstSichDrehen(form: Form): boolean {
  if (form.typ === "text" || istGedreht3d(form)) return false;
  return !(form.typ === "rechteck" && form.keil_mm);
}

/** Ob eine interaktive Z-Drehung der Form sichtbar Wirkung hat (nicht rotationssymmetrisch). */
export function formHatDrehachse(form: Form): boolean {
  return form.typ === "rechteck" && !form.keil_mm || form.typ === "ellipse" || form.typ === "polygon";
}

/** Dreht eine Form um ihren Mittelpunkt um deltaGrad um die Z-Achse. */
export function formDrehen(form: Form, deltaGrad: number): Form {
  if (!formHatDrehachse(form) || !Number.isFinite(deltaGrad) || deltaGrad === 0) return form;
  if (form.typ === "rechteck" || form.typ === "ellipse") {
    const neu = bereinigen((((form.winkel ?? 0) + deltaGrad) % 360 + 360) % 360);
    return { ...form, winkel: neu === 0 ? undefined : neu };
  }
  if (form.typ === "polygon") {
    const [mx, my] = formMitte(form);
    return { ...form, punkte: form.punkte.map((p) => drehePunkt(p, [mx, my], deltaGrad)) };
  }
  return form;
}

/** Verschiebt eine Form in 3D (X, Y, Z) um (dx, dy, dz). */
export function formVerschieben3D(form: Form, dx: number, dy: number, dz: number, bezugWandertMit = false): Form {
  const verschoben = dx !== 0 || dy !== 0 ? verschieben(form, bereinigen(dx), bereinigen(dy)) : form;
  if (dz === 0) return verschoben;
  const neuZ = bereinigen(Math.max(0, (verschoben.z_mm ?? 0) + dz));
  const echtesDz = neuZ - (verschoben.z_mm ?? 0);
  // Eine gedrehte Form wandert starr: auch in z wandern Drehpunkte und Drehachsen mit
  const dreh = verschoben.dreh3d && echtesDz !== 0 ? { dreh3d: drehungVersetzt(verschoben.dreh3d, 0, 0, echtesDz) } : {};
  // Eine an ihre Bezugsform gekoppelte Bohrung behält die Kopplung: die Tiefe unter der Oberkante folgt der Verschiebung.
  // Wandert die Bezugsform starr mit (Gruppenverschiebung), bleibt die Tiefe unverändert. Reicht die Verschiebung bis über die
  // Oberkante (Tiefe <= 0), wird die Kopplung gelöst statt die Tiefe zur Durchgangsmarke 0 zu klemmen oder zu kürzen.
  const gekoppelt = verschoben.bezug_fid && verschoben.bezug_tiefe_mm !== undefined && echtesDz !== 0 && !bezugWandertMit;
  const neueTiefe = gekoppelt ? bereinigenFein((verschoben.bezug_tiefe_mm as number) - echtesDz) : 0;
  const kopplung = !gekoppelt
    ? {}
    : neueTiefe > 0
      ? { bezug_tiefe_mm: neueTiefe }
      : { bezug_fid: undefined, bezug_tiefe_mm: undefined };
  return { ...verschoben, ...dreh, ...kopplung, z_mm: neuZ === 0 ? undefined : neuZ };
}

/** Verschiebt ein vollständiges Bauteil global um (dx, dy, dz). */
export function teilVerschieben3D(teil: Eigenteil, dx: number, dy: number, dz: number): Eigenteil {
  return {
    ...teil,
    x_mm: bereinigen((teil.x_mm ?? 0) + dx),
    y_mm: bereinigen((teil.y_mm ?? 0) + dy),
    z_mm: bereinigen((teil.z_mm ?? 0) + dz),
  };
}

export type BauteilAusrichtung =
  | "links"
  | "rechts"
  | "mitte_x"
  | "vorne"
  | "hinten"
  | "mitte_y"
  | "unten_z"
  | "oben_z"
  | "mitte_z"
  | "aufsetzen_z"
  | "abstand_x"
  | "abstand_y"
  | "abstand_z"
  | "buendig";

export type AusrichtAchse = "x" | "y" | "z";

/**
 * Verschiebung, die zwei Körper an der Achse mit dem größten Abstand bündig setzt.
 * Positive Lücke: die Körper stehen auseinander und rücken auf `abstandMm` zusammen
 * bzw. auseinander. Überlappende Achsen haben eine negative Lücke und verlieren
 * gegen eine echte Lücke. Bei Gleichstand gewinnt die kleinere Verschiebung, dann X, Y, Z.
 */
export function buendigVerschiebung(
  basis: [number, number, number, number, number, number],
  ziel: [number, number, number, number, number, number],
  abstandMm = 0,
): { achse: AusrichtAchse; delta: [number, number, number]; spalt: number; mehrdeutig: boolean } | null {
  if (![...basis, ...ziel, abstandMm].every(Number.isFinite)) return null;
  const namen: AusrichtAchse[] = ["x", "y", "z"];
  const kandidaten: Array<{ i: number; spalt: number; tr: number }> = [];
  for (let i = 0; i < 3; i++) {
    const b0 = basis[i];
    const b1 = basis[i + 3];
    const z0 = ziel[i];
    const z1 = ziel[i + 3];
    const lueckePositiv = z0 - b1;
    const lueckeNegativ = b0 - z1;
    const nachPlus = lueckePositiv >= lueckeNegativ;
    kandidaten.push({
      i,
      spalt: nachPlus ? lueckePositiv : lueckeNegativ,
      tr: nachPlus ? b1 + abstandMm - z0 : b0 - abstandMm - z1,
    });
  }
  kandidaten.sort((a, b) => b.spalt - a.spalt || Math.abs(a.tr) - Math.abs(b.tr) || a.i - b.i);
  const best = kandidaten[0];
  const zweit = kandidaten[1];
  const delta: [number, number, number] = [0, 0, 0];
  delta[best.i] = best.tr;
  const mehrdeutig = Math.abs(best.spalt - zweit.spalt) <= 0.05 && Math.abs(best.tr - zweit.tr) > 0.05 && best.i !== zweit.i;
  return { achse: namen[best.i], delta, spalt: best.spalt, mehrdeutig };
}

/** Verschiebung von `ziel` relativ zu `basis` für eine Ausrichtung. Die Referenz bleibt unverändert. */
export function ausrichtDelta(
  basis: [number, number, number, number, number, number],
  ziel: [number, number, number, number, number, number],
  art: BauteilAusrichtung,
  abstandMm = 0,
): [number, number, number] {
  const ab = Number.isFinite(abstandMm) ? abstandMm : 0;
  let dx = 0;
  let dy = 0;
  let dz = 0;
  if (art === "links") dx = basis[0] - ziel[0];
  else if (art === "rechts") dx = basis[3] - ziel[3];
  else if (art === "mitte_x") dx = (basis[0] + basis[3]) / 2 - (ziel[0] + ziel[3]) / 2;
  else if (art === "vorne") dy = basis[1] - ziel[1];
  else if (art === "hinten") dy = basis[4] - ziel[4];
  else if (art === "mitte_y") dy = (basis[1] + basis[4]) / 2 - (ziel[1] + ziel[4]) / 2;
  else if (art === "unten_z") dz = basis[2] - ziel[2];
  else if (art === "oben_z") dz = basis[5] - ziel[5];
  else if (art === "mitte_z") dz = (basis[2] + basis[5]) / 2 - (ziel[2] + ziel[5]) / 2;
  else if (art === "aufsetzen_z") dz = basis[5] - ziel[2];
  else if (art === "abstand_x") dx = basis[3] + ab - ziel[0];
  else if (art === "abstand_y") dy = basis[4] + ab - ziel[1];
  else if (art === "abstand_z") dz = basis[5] + ab - ziel[2];
  else if (art === "buendig") {
    const v = buendigVerschiebung(basis, ziel, ab);
    if (v) [dx, dy, dz] = v.delta;
  }
  return [dx, dy, dz];
}

/** Berechnet die Welt-Bounding-Box [minX, minY, minZ, maxX, maxY, maxZ] eines Bauteils inklusive Drehung und Position. */
export function teilWeltBox(teil: Eigenteil): [number, number, number, number, number, number] | null {
  if (hatDrehung(teil.dreh3d) || teil.formen.some((f) => hatDrehung(f.dreh3d))) {
    const ecken = quaderWeltEcken(teil);
    if (ecken) return punktBox(ecken);
  }
  const mb = meshStlBox(teil);
  let x0: number;
  let y0: number;
  let z0: number;
  let x1: number;
  let y1: number;
  let z1: number;
  if (mb) {
    [x0, y0, z0, x1, y1, z1] = mb;
  } else {
    const ab = aussenBox(teil);
    if (!ab) return null;
    [x0, y0, x1, y1] = ab;
    const zMinFormen = teil.formen.filter((f) => !f.loch).map((f) => f.z_mm ?? 0);
    z0 = zMinFormen.length ? Math.min(...zMinFormen) : 0;
    z1 = gesamthoehe(teil);
  }
  const grad = teil.drehung ?? 0;
  if (Math.abs(grad) > 1e-6) {
    const rad = (grad * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const drehen = (x: number, y: number): Punkt => [
      cx + (x - cx) * cos - (y - cy) * sin,
      cy + (x - cx) * sin + (y - cy) * cos,
    ];
    let rx0 = Infinity;
    let ry0 = Infinity;
    let rx1 = -Infinity;
    let ry1 = -Infinity;
    const aufnehmen = (minX: number, minY: number, maxX: number, maxY: number) => {
      rx0 = Math.min(rx0, minX);
      ry0 = Math.min(ry0, minY);
      rx1 = Math.max(rx1, maxX);
      ry1 = Math.max(ry1, maxY);
    };
    const punktAufnehmen = (x: number, y: number) => {
      const [px, py] = drehen(x, y);
      aufnehmen(px, py, px, py);
    };
    const eckenAufnehmen = (links: number, unten: number, rechts: number, oben: number) => {
      punktAufnehmen(links, unten);
      punktAufnehmen(links, oben);
      punktAufnehmen(rechts, unten);
      punktAufnehmen(rechts, oben);
    };

    if (mb) {
      const mesh = teil.mesh_stl!;
      // Der Import normalisiert STL zu binären Facetten. Für gedrehte Netze
      // liefern deren Eckpunkte die Außenmaße, unabhängig von der lokalen Box.
      try {
        const bytes = Uint8Array.from(atob(mesh.stl_b64), (zeichen) => zeichen.charCodeAt(0));
        const daten = new DataView(bytes.buffer);
        const anzahl = daten.getUint32(80, true);
        if (anzahl && bytes.length === 84 + anzahl * 50) {
          const [sx, sy] = mesh.skala ?? [1, 1, 1];
          for (let start = 96; start < bytes.length; start += 50) {
            for (let ecke = start; ecke < start + 36; ecke += 12) {
              const x = daten.getFloat32(ecke, true) * sx;
              const y = daten.getFloat32(ecke + 4, true) * sy;
              if (Number.isFinite(x) && Number.isFinite(y)) punktAufnehmen(x, y);
            }
          }
        }
      } catch {
        // Projektdateien ohne auswertbare Facetten behalten ihre gespeicherte Außenbox.
      }
      if (!Number.isFinite(rx0 + ry0 + rx1 + ry1)) eckenAufnehmen(x0, y0, x1, y1);
    } else {
      for (const form of teil.formen) {
        if (form.loch) continue;
        if (form.typ === "polygon") {
          form.punkte.forEach(([x, y]) => punktAufnehmen(x, y));
        } else if (form.typ === "rechteck") {
          const [x, y] = drehen(...rechteckMitte(form));
          aufnehmen(...formBox({ ...form, x: x - form.b / 2, y: y - form.t / 2, winkel: (form.winkel ?? 0) + grad }));
        } else if (form.typ === "text") {
          eckenAufnehmen(...formBox(form));
        } else {
          const [x, y] = drehen(form.x, form.y);
          const gedreht = form.typ === "ellipse" ? { ...form, x, y, winkel: (form.winkel ?? 0) + grad } : { ...form, x, y };
          aufnehmen(...formBox(gedreht));
        }
      }
      const profil = profilBox(teil);
      if (profil) {
        const [x, y] = drehen((profil[0] + profil[2]) / 2, (profil[1] + profil[3]) / 2);
        const r = (profil[2] - profil[0]) / 2;
        aufnehmen(x - r, y - r, x + r, y + r);
      }
    }
    x0 = rx0;
    y0 = ry0;
    x1 = rx1;
    y1 = ry1;
  }
  const gx = teil.x_mm ?? 0;
  const gy = teil.y_mm ?? 0;
  const gz = teil.z_mm ?? 0;
  return [
    bereinigen(x0 + gx),
    bereinigen(y0 + gy),
    bereinigen(z0 + gz),
    bereinigen(x1 + gx),
    bereinigen(y1 + gy),
    bereinigen(z1 + gz),
  ];
}

/** Richtet `ziel` relativ zur festen Referenz `basis` aus, ohne `basis` oder Geometrie/Drehung zu verändern. */
export function bauteileAusrichten(basis: Eigenteil, ziel: Eigenteil, art: BauteilAusrichtung, abstandMm = 0): Eigenteil {
  const b = teilWeltBox(basis);
  const z = teilWeltBox(ziel);
  if (!b || !z) return ziel;
  const [dx, dy, dz] = ausrichtDelta(b, z, art, abstandMm);
  return teilVerschieben3D(ziel, dx, dy, dz);
}

export type BoolKombinierErgebnis =
  | { ok: true; teile: Eigenteil[]; basisId: string; auswahlIndex: number }
  | { ok: false; fehler: string };

/**
 * Kombiniert ausgewählte parametrische Bauteile oder Formen nicht-destruktiv über `operation`
 * (`vereinigen`, `abziehen`, `schnittmenge`), sodass die Ausgangsformen editierbar bleiben.
 */
export function booleschKombinieren(
  teile: Eigenteil[],
  aktivTeilId: string,
  auswahlTeile: string[],
  gruppe: number[],
  op: BoolOperation,
): BoolKombinierErgebnis {
  if (gruppe.length >= 2) {
    const aktiv = teile.find((t) => t.id === aktivTeilId) ?? teile[0];
    if (!aktiv) return { ok: false, fehler: "Kein aktives Bauteil ausgewählt." };
    if (aktiv.mesh_stl) {
      return { ok: false, fehler: "Importierte STL-Modelle können nicht direkt boolesch kombiniert werden – nutzen Sie parametrische Grundkörper." };
    }
    const [basisIdx, ...werkzeuge] = gruppe;
    const werkzeugMenge = new Set(werkzeuge);
    const neuTeile = teile.map((t) =>
      t.id !== aktiv.id
        ? t
        : {
            ...t,
            formen: t.formen.map((f, i) => {
              if (i === basisIdx) return { ...f, operation: f.operation ?? "vereinigen", loch: false };
              if (werkzeugMenge.has(i)) return { ...f, operation: op, loch: op === "abziehen" };
              return f;
            }),
          },
    );
    return { ok: true, teile: neuTeile, basisId: aktiv.id, auswahlIndex: basisIdx };
  }
  if (auswahlTeile.length >= 2) {
    const basis = teile.find((t) => t.id === auswahlTeile[0]);
    if (!basis) return { ok: false, fehler: "Kein Grundkörper ausgewählt." };
    const andere = auswahlTeile
      .slice(1)
      .map((id) => teile.find((t) => t.id === id))
      .filter((t): t is Eigenteil => Boolean(t));
    if (basis.mesh_stl || andere.some((t) => Boolean(t.mesh_stl))) {
      return {
        ok: false,
        fehler: "Importierte STL-Modelle können nicht direkt boolesch kombiniert werden – nutzen Sie parametrische Grundkörper.",
      };
    }
    if (basis.formen.length === 0 || andere.some((t) => t.formen.length === 0)) {
      return { ok: false, fehler: "Mindestens ein ausgewähltes Bauteil enthält keine parametrischen Formen." };
    }
    const mitFeatures = andere.find(
      (t) => (t.flaechen_features ?? []).length > 0 || (t.kanten_ops ?? []).length > 0 || (t.profil ?? []).length > 0 || Boolean(t.dreh3d),
    );
    if (mitFeatures) {
      return {
        ok: false,
        fehler: `„${mitFeatures.name}“ enthält Flächenfeatures, Kantenbearbeitungen, ein Drehprofil oder eine 3D-Drehung, die beim Kombinieren verloren gingen. Wähle dieses Bauteil als Basis oder entferne diese Bearbeitungen zuerst.`,
      };
    }
    const importierteFormen: Form[] = [];
    const importierteSeiten: Seitenloch[] = [];
    const seitenReihe: Seite[] = ["vorne", "rechts", "hinten", "links"];
    for (const t of andere) {
      const aktiveFormen = t.formen.filter((f) => f.aktiv !== false);
      const aktiveSeiten = (t.seitenloecher ?? []).filter((sl) => sl.aktiv !== false);
      const nutzeGruppe =
        aktiveFormen.length > 1 ||
        aktiveSeiten.length > 0 ||
        (op === "vereinigen" && basis.formen.some((f) => f.loch || f.operation === "abziehen"));
      const grpId = nutzeGruppe ? crypto.randomUUID() : undefined;
      const dx = (t.x_mm ?? 0) - (basis.x_mm ?? 0);
      const dy = (t.y_mm ?? 0) - (basis.y_mm ?? 0);
      const dz = (t.z_mm ?? 0) - (basis.z_mm ?? 0);
      const relWinkel = bereinigen((t.drehung ?? 0) - (basis.drehung ?? 0));
      for (const f of aktiveFormen) {
        const warLoch = Boolean(f.loch || f.operation === "abziehen");
        const verschoben = formVerschieben3D(f, dx, dy, dz);
        const mitHoehe = { ...verschoben, h_mm: verschoben.h_mm ?? t.hoehe_mm } as Form;
        const mitDrehung =
          Math.abs(relWinkel) > 1e-6 && mitHoehe.typ === "rechteck"
            ? { ...mitHoehe, winkel: bereinigen((mitHoehe.winkel ?? 0) + relWinkel) }
            : mitHoehe;
        if (grpId) {
          importierteFormen.push({
            ...mitDrehung,
            fid: crypto.randomUUID(),
            operation: warLoch ? "abziehen" : (f.operation ?? "vereinigen"),
            loch: warLoch,
            bool_gruppe: grpId,
            bool_op: op,
          });
        } else {
          importierteFormen.push({
            ...mitDrehung,
            fid: crypto.randomUUID(),
            operation: op,
            loch: op === "abziehen",
          });
        }
      }
      if (grpId) {
        const schritte90 =
          Math.abs(relWinkel) > 1e-6 && Math.abs(relWinkel - Math.round(relWinkel / 90) * 90) < 1e-3
            ? ((Math.round(relWinkel / 90) % 4) + 4) % 4
            : 0;
        for (const sl of aktiveSeiten) {
          const seiteIdx = seitenReihe.indexOf(sl.seite);
          const zielSeite = schritte90 > 0 && seiteIdx >= 0 ? seitenReihe[(seiteIdx + schritte90) % 4] : sl.seite;
          const posDelta = zielSeite === "vorne" || zielSeite === "hinten" ? dx : dy;
          importierteSeiten.push({
            ...sl,
            id: crypto.randomUUID(),
            seite: zielSeite,
            bool_gruppe: grpId,
            pos_mm: bereinigen(sl.pos_mm + posDelta),
            z_mm: bereinigen(sl.z_mm + dz),
          });
        }
      }
    }
    const entfernte = new Set(andere.map((t) => t.id));
    const neuTeile = teile
      .filter((t) => !entfernte.has(t.id))
      .map((t) =>
        t.id === basis.id
          ? {
              ...t,
              formen: [...t.formen, ...importierteFormen],
              ...(importierteSeiten.length > 0 ? { seitenloecher: [...(t.seitenloecher ?? []), ...importierteSeiten] } : {}),
            }
          : t,
      );
    return { ok: true, teile: neuTeile, basisId: basis.id, auswahlIndex: 0 };
  }
  return { ok: false, fehler: "Bitte mindestens zwei Körper auswählen." };
}

export interface FlaechenSkizze {
  flaeche: "oben" | Seite;
  kontur: "rechteck" | "kreis";
  operation: "aufbauen" | "abziehen";
  /** Position entlang der Fläche (bei oben = X, bei Seitenwand = pos_mm) */
  u_mm: number;
  /** Position quer auf der Fläche (bei oben = Y, bei Seitenwand = z_mm) */
  v_mm: number;
  b_mm: number;
  h_mm: number;
  d_mm: number;
  /** Höhe beim Aufbauen, Tiefe beim Ausschneiden (0 = durchgehend) */
  tiefe_mm: number;
}

/**
 * Erzeugt aus einer Flächen-Skizze ein parametrisches Form- oder Seitenfeature auf `teil`,
 * sodass Maße, Position und Operation nachträglich editierbar und speicherbar bleiben.
 */
/** Ermittelt die oberste aktive additive Form eines Bauteils (und vergibt bei Bedarf eine fid). */
export function obersteTragForm(teil: Eigenteil): { fid: string; topZ: number; formen: Form[] } | null {
  let besterIdx = -1;
  let besterTop = -Infinity;
  for (let i = 0; i < teil.formen.length; i++) {
    const f = teil.formen[i];
    if (f.aktiv === false || f.loch || f.operation === "abziehen") continue;
    const topZ = formOberkante(f, teil.hoehe_mm);
    if (topZ >= besterTop) {
      besterTop = topZ;
      besterIdx = i;
    }
  }
  if (besterIdx < 0) return null;
  const formen = [...teil.formen];
  const ziel = formen[besterIdx];
  const fid = ziel.fid || crypto.randomUUID();
  if (!ziel.fid) {
    formen[besterIdx] = { ...ziel, fid };
  }
  return { fid, topZ: bereinigen(besterTop), formen };
}

/** Aktualisiert abhängige Formen und Skizzen eines Bauteils anhand ihrer bezug_fid-Vorgänger. */
export function formAbhaengigkeitenAktualisieren(teil: Eigenteil): Eigenteil {
  const oberkanten = new Map<string, number>();
  const bezugsFormen = new Map<string, Form>();
  let geaendert = false;
  const formen = teil.formen.map((f) => {
    let aktualisiert = f;
    if (f.bezug_fid) {
      let refTop = oberkanten.get(f.bezug_fid);
      const refForm = bezugsFormen.get(f.bezug_fid);
      if (refTop !== undefined && refForm && f.loch && refForm.typ === "rechteck" && refForm.keil_mm && f.typ !== "polygon" && f.typ !== "text") {
        // Bohrung in einem Keil: Die Tiefe wird von der schrägen Fläche an der Bohrstelle gemessen, nicht von der höchsten Kante.
        const [mx, my] = formMitte(f);
        refTop = oberflaecheBei(refForm, teil.hoehe_mm, mx, my);
      }
      if (refTop !== undefined) {
        const istAbziehen = Boolean(f.loch || f.operation === "abziehen");
        if (istAbziehen) {
          const tiefe = f.bezug_tiefe_mm ?? (f.h_mm !== undefined ? Math.max(0, bereinigenFein(f.h_mm - 1)) : 0);
          const neuZ = tiefe <= 0 ? 0 : Math.max(0, bereinigenFein(refTop - tiefe));
          const neuH = tiefe <= 0 ? undefined : bereinigenFein(tiefe + 1);
          if (f.z_mm !== neuZ || f.h_mm !== neuH) {
            geaendert = true;
            aktualisiert = { ...f, z_mm: neuZ, ...(neuH !== undefined ? { h_mm: neuH } : {}) };
          }
        } else if (f.z_mm !== refTop) {
          geaendert = true;
          aktualisiert = { ...f, z_mm: refTop };
        }
      }
    }
    if (aktualisiert.fid && aktualisiert.aktiv !== false && !aktualisiert.loch && aktualisiert.operation !== "abziehen") {
      // Maße und Z-Positionen exakt (nur Gleitkommarauschen bereinigen): keine stille Rundung der Bohrtiefe
      oberkanten.set(aktualisiert.fid, bereinigenFein(formOberkante(aktualisiert, teil.hoehe_mm)));
      bezugsFormen.set(aktualisiert.fid, aktualisiert);
    }
    return aktualisiert;
  });
  const skizzen = (teil.skizzen ?? []).map((sk) => {
    if (!sk.bezug_fid) return sk;
    const refTop = oberkanten.get(sk.bezug_fid);
    if (refTop !== undefined && sk.basis_z_mm !== refTop) {
      geaendert = true;
      return { ...sk, basis_z_mm: refTop };
    }
    return sk;
  });
  if (!geaendert) return teil;
  return { ...teil, formen, ...(teil.skizzen ? { skizzen } : {}) };
}

/** Prüft, ob abhängige Formen auf eine gelöschte oder deaktivierte Vorgänger-Form verweisen. */
export function verloreneFormBezuege(teil: Eigenteil): Array<{ fid: string; name: string; bezug_fid: string }> {
  const gueltige = new Set<string>();
  const verlorene: Array<{ fid: string; name: string; bezug_fid: string }> = [];
  teil.formen.forEach((f, idx) => {
    if (f.aktiv !== false && f.bezug_fid && !gueltige.has(f.bezug_fid)) {
      verlorene.push({
        fid: f.fid ?? `form_${idx}`,
        name: formAnzeigename(f, idx, teil.formen),
        bezug_fid: f.bezug_fid,
      });
    }
    if (f.fid && f.aktiv !== false && !f.loch && f.operation !== "abziehen") {
      gueltige.add(f.fid);
    }
  });
  return verlorene;
}

export function flaecheSkizzeAnwenden(teil: Eigenteil, skizze: FlaechenSkizze): Eigenteil {
  const tiefe = skizze.operation === "aufbauen" ? bereinigenFein(skizze.tiefe_mm) : Math.max(0, bereinigenFein(skizze.tiefe_mm));
  if (skizze.flaeche === "oben") {
    const trag = obersteTragForm(teil);
    const basisFormen = trag ? trag.formen : teil.formen;
    const obenZ = trag ? trag.topZ : gesamthoehe(teil);
    const bezugOpt = trag
      ? { bezug_fid: trag.fid, ...(skizze.operation === "abziehen" ? { bezug_tiefe_mm: tiefe } : {}) }
      : {};
    const z0 =
      skizze.operation === "aufbauen"
        ? obenZ
        : tiefe <= 0
          ? 0
          : Math.max(0, bereinigenFein(obenZ - tiefe));
    const h0 =
      skizze.operation === "aufbauen"
        ? tiefe
        : tiefe <= 0
          ? undefined
          : bereinigenFein(tiefe + 1);
    const f: Form =
      skizze.kontur === "kreis"
        ? {
            typ: "kreis",
            fid: crypto.randomUUID(),
            x: bereinigen(skizze.u_mm),
            y: bereinigen(skizze.v_mm),
            r: bereinigenFein(skizze.d_mm / 2),
            z_mm: z0,
            ...(h0 !== undefined ? { h_mm: h0 } : {}),
            ...bezugOpt,
            loch: skizze.operation === "abziehen",
            operation: skizze.operation === "aufbauen" ? "vereinigen" : "abziehen",
          }
        : {
            typ: "rechteck",
            fid: crypto.randomUUID(),
            x: bereinigen(skizze.u_mm - skizze.b_mm / 2),
            y: bereinigen(skizze.v_mm - skizze.h_mm / 2),
            b: bereinigenFein(skizze.b_mm),
            t: bereinigenFein(skizze.h_mm),
            z_mm: z0,
            ...(h0 !== undefined ? { h_mm: h0 } : {}),
            ...bezugOpt,
            loch: skizze.operation === "abziehen",
            operation: skizze.operation === "aufbauen" ? "vereinigen" : "abziehen",
          };
    return { ...teil, formen: [...basisFormen, f] };
  }
  const sl: Seitenloch =
    skizze.kontur === "kreis"
      ? {
          seite: skizze.flaeche,
          art: "rund",
          operation: skizze.operation,
          pos_mm: bereinigen(skizze.u_mm),
          z_mm: bereinigen(skizze.v_mm),
          d_mm: bereinigenFein(skizze.d_mm),
          tiefe_mm: tiefe,
        }
      : {
          seite: skizze.flaeche,
          art: "rechteck",
          operation: skizze.operation,
          pos_mm: bereinigen(skizze.u_mm),
          z_mm: bereinigen(skizze.v_mm),
          b_mm: bereinigenFein(skizze.b_mm),
          h_mm: bereinigenFein(skizze.h_mm),
          tiefe_mm: tiefe,
        };
  return { ...teil, seitenloecher: [...(teil.seitenloecher ?? []), sl] };
}

/** Dupliziert ein vollständiges Bauteil inklusive Formen, Features und neu zugeordneten Abhängigkeiten. */
export function teilDuplizieren(teil: Eigenteil, vorhandene: Eigenteil[], versatz: [number, number, number] = [20, 0, 0]): Eigenteil {
  const basis = neuesTeil(vorhandene);
  const idMap = new Map<string, string>();
  const formen = teil.formen.map((f) => {
    const neuFid = crypto.randomUUID();
    if (f.fid) idMap.set(f.fid, neuFid);
    return { ...f, fid: neuFid, ...(f.dreh3d ? { dreh3d: drehungKopie(f.dreh3d) } : {}) } as Form;
  });
  // Höhenkopplung (bezug_fid) der Kopie zeigt auf die Formen der Kopie, nicht auf die des Originals
  for (let i = 0; i < formen.length; i++) {
    const bezug = formen[i].bezug_fid;
    if (bezug && idMap.has(bezug)) formen[i] = { ...formen[i], bezug_fid: idMap.get(bezug)! } as Form;
  }
  const kennung = (id: string) => idMap.get(id) ?? id;
  const skizzen = teil.skizzen?.map((sk) => ({
    ...sk,
    ...(sk.bezug_fid ? { bezug_fid: kennung(sk.bezug_fid) } : {}),
    ...(sk.zielFormFids ? { zielFormFids: sk.zielFormFids.map(kennung) } : {}),
    ...(sk.zielFormMap ? { zielFormMap: Object.fromEntries(Object.entries(sk.zielFormMap).map(([k, v]) => [kennung(k), kennung(v)])) } : {}),
  }));
  const bedingungen = (teil.bedingungen ?? [])
    .filter((b) => idMap.has(b.quelle) && idMap.has(b.ziel))
    .map((b) => ({ ...b, quelle: idMap.get(b.quelle)!, ziel: idMap.get(b.ziel)! }));
  const vergeben = new Set(vorhandene.map((t) => t.name));
  const stamm = teil.name.replace(/\s+\(Kopie(?:\s+\d+)?\)$/, "");
  let kopieName = `${stamm} (Kopie)`;
  let nr = 2;
  while (vergeben.has(kopieName)) {
    kopieName = `${stamm} (Kopie ${nr})`;
    nr += 1;
  }
  return {
    ...teil,
    id: basis.id,
    name: kopieName,
    x_mm: bereinigen((teil.x_mm ?? 0) + versatz[0]),
    y_mm: bereinigen((teil.y_mm ?? 0) + versatz[1]),
    z_mm: bereinigen(Math.max(0, (teil.z_mm ?? 0) + versatz[2])),
    formen,
    bedingungen,
    ...(skizzen ? { skizzen } : {}),
    seitenloecher: (teil.seitenloecher ?? []).map((l) => ({ ...l })),
    profil: (teil.profil ?? []).map((p) => [...p] as Punkt),
    ...(teil.dreh3d ? { dreh3d: drehungKopie(teil.dreh3d) } : {}),
    ...(teil.flaechen_features?.length
      ? {
          flaechen_features: teil.flaechen_features.map((f) => ({
            ...f,
            id: crypto.randomUUID(),
            ...(f.formbezug ? { formbezug: { ...f.formbezug, fid: idMap.get(f.formbezug.fid) ?? f.formbezug.fid } } : {}),
            ebene: {
              ursprung: [...f.ebene.ursprung] as [number, number, number],
              normal: [...f.ebene.normal] as [number, number, number],
              u: [...f.ebene.u] as [number, number, number],
              v: [...f.ebene.v] as [number, number, number],
            },
            kontur:
              f.kontur.typ === "polygon"
                ? { typ: "polygon" as const, punkte: f.kontur.punkte.map((p) => [p[0], p[1]] as Punkt) }
                : { ...f.kontur },
          })),
        }
      : {}),
    mesh_stl: teil.mesh_stl ? { ...teil.mesh_stl, bbox_mm: [...teil.mesh_stl.bbox_mm] as [number, number, number, number, number, number], skala: teil.mesh_stl.skala ? ([...teil.mesh_stl.skala] as [number, number, number]) : undefined } : undefined,
  };
}

/** Aussagekräftiger automatischer Name für den Objektbaum (z. B. „Quader 1“, „Bohrung 1“). */
export function formAnzeigename(form: Form, index: number, alle: Form[]): string {
  if (form.name?.trim()) return form.name.trim();
  if (form.typ === "text") return `Text „${form.text}“`;
  const klasse = (f: Form): string => {
    if (f.typ === "rechteck") {
      if (f.radius && f.radius >= Math.min(f.b, f.t) / 2 - 1e-6) return f.loch ? "Langloch (Loch)" : "Langloch";
      if (f.loch) return "Ausschnitt";
      return "Quader";
    }
    if (f.typ === "kreis") {
      if (f.lochkreis_id) return "Lochkreis-Bohrung";
      return f.loch ? "Bohrung (Kreis)" : "Zylinder (Kreis)";
    }
    if (f.typ === "kugel") return f.loch ? "Kugel (Loch)" : "Kugel";
    if (f.typ === "kegel") return f.loch ? "Kegel (Loch)" : "Kegel";
    if (f.typ === "ellipse") return f.loch ? "Ellipse (Loch)" : "Ellipse";
    if (f.typ === "polygon") return f.loch ? "Vieleck (Loch)" : "Vieleck";
    return "Form";
  };
  const meinTyp = klasse(form);
  let nr = 0;
  for (let i = 0; i <= index; i++) {
    if (!alle[i]?.name?.trim() && klasse(alle[i]) === meinTyp) nr += 1;
  }
  return `${meinTyp} ${nr}`;
}

/**
 * Kreismuster um eine Mitte. Anzahl zählt das Original mit. Bei 360° oder mehr verteilen sich die Formen
 * gleichmäßig auf den Vollkreis, sonst über den Bogen von der Ausgangslage bis zum Winkel (gegen den Uhrzeigersinn).
 * Gibt nur die Kopien zurück; Rechtecke ergeben eine leere Liste.
 */
export function kreismuster(form: Form, mitte: Punkt, anzahl: number, gesamtWinkel = 360): Form[] {
  if (!laesstSichDrehen(form) || anzahl < 2) return [];
  const schritt = gesamtWinkel >= 360 ? gesamtWinkel / anzahl : gesamtWinkel / (anzahl - 1);
  const kopien: Form[] = [];
  for (let i = 1; i < anzahl; i++) {
    const grad = i * schritt;
    if (form.typ === "kreis" || form.typ === "kugel" || form.typ === "kegel") {
      const [x, y] = drehePunkt([form.x, form.y], mitte, grad);
      kopien.push({ ...form, x, y });
    } else if (form.typ === "ellipse") {
      const [x, y] = drehePunkt([form.x, form.y], mitte, grad);
      kopien.push({ ...form, x, y, winkel: bereinigen(((form.winkel ?? 0) + grad) % 360) });
    } else if (form.typ === "polygon") {
      kopien.push({ ...form, punkte: form.punkte.map((p) => drehePunkt(p, mitte, grad)) });
    } else if (form.typ === "rechteck") {
      // Rechteck: Mitte auf den Kreis, Drehwinkel um denselben Betrag erhöhen
      const [cx, cy] = rechteckMitte(form);
      const [nx, ny] = drehePunkt([cx, cy], mitte, grad);
      kopien.push({ ...form, x: bereinigen(nx - form.b / 2), y: bereinigen(ny - form.t / 2), winkel: bereinigen(((form.winkel ?? 0) + grad) % 360) });
    }
  }
  return kopien;
}

/**
 * Spiegelt eine Form an einer senkrechten (achse "x": x = pos) oder waagrechten Achse (achse "y": y = pos).
 * Ein Keil läuft nach dem Spiegeln an der waagrechten Achse in die Gegenrichtung (vorn und hinten tauschen).
 */
export function spiegeln(form: Form, achse: "x" | "y", pos: number, teilHoehe: number): Form {
  // Eine 3D-Drehung spiegelt sich nicht mit der Zeichnung mit; gedrehte Formen bleiben unverändert
  if (istGedreht3d(form)) return form;
  const sp = (v: number) => bereinigen(2 * pos - v);
  if (form.typ === "kreis" || form.typ === "kugel" || form.typ === "kegel") {
    return achse === "x" ? { ...form, x: sp(form.x) } : { ...form, y: sp(form.y) };
  }
  if (form.typ === "ellipse") {
    const [nx, ny] = achse === "x" ? [sp(form.x), form.y] : [form.x, sp(form.y)];
    return { ...form, x: nx, y: ny, ...(form.winkel ? { winkel: bereinigen(-form.winkel) } : {}) };
  }
  if (form.typ === "polygon") {
    return { ...form, punkte: form.punkte.map(([x, y]) => (achse === "x" ? [sp(x), y] : [x, sp(y)]) as Punkt) };
  }
  if (form.typ === "text") {
    // Die Schrift selbst bleibt lesbar; nur die Lage wird gespiegelt
    const { b, t } = textMasse(form.text, form.schrift_mm);
    return achse === "x" ? { ...form, x: sp(form.x + b) } : { ...form, y: sp(form.y + t) };
  }
  if (form.winkel && form.winkel % 180 !== 0) {
    // Gedrehtes Rechteck: Mitte spiegeln, Drehwinkel ändert das Vorzeichen
    const [cx, cy] = rechteckMitte(form);
    const [nx, ny] = achse === "x" ? [sp(cx), cy] : [cx, sp(cy)];
    return { ...form, x: bereinigen(nx - form.b / 2), y: bereinigen(ny - form.t / 2), winkel: bereinigen(-form.winkel) };
  }
  if (achse === "x") return { ...form, x: sp(form.x + form.b) };
  const gespiegelt = { ...form, y: sp(form.y + form.t) };
  if (form.keil_mm) {
    const { z, h } = formHoehen(form, teilHoehe);
    // Vorn war h, hinten h + keil. Nach dem Spiegeln ist vorn h + keil und hinten h.
    gespiegelt.h_mm = bereinigen(h + form.keil_mm);
    gespiegelt.z_mm = z;
    gespiegelt.keil_mm = -form.keil_mm;
  }
  return gespiegelt;
}

/** Vorschlag für den Abstand zweier Kopien: Breite bzw. Tiefe der Form plus 5 mm. */
export function abstandsvorschlag(form: Form): { x: number; y: number } {
  const [x0, y0, x1, y1] = formBox(form);
  return { x: bereinigen(x1 - x0 + 5), y: bereinigen(y1 - y0 + 5) };
}

/** Mittelpunkt der Form (Mitte ihrer Bounding-Box). */
export function formMitte(form: Form): Punkt {
  const [x0, y0, x1, y1] = formBox(form);
  return [bereinigen((x0 + x1) / 2), bereinigen((y0 + y1) / 2)];
}

/** Wert in der Anzeige-Schreibweise (deutsch, mit Komma) für das Eingabefeld eines Maßes. */
export function masswertText(form: Form, feld: MassFeld): string {
  if (form.typ === "rechteck") return String(feld === "b" ? form.b : form.t).replace(".", ",");
  if (form.typ === "kreis") return String(bereinigenFein(form.r * 2)).replace(".", ",");
  return "";
}

/** Setzt ein Maß (Breite, Tiefe, Durchmesser oder Höhe). Liefert null, wenn der Wert ungültig oder zu klein ist. */
export function masseSetzen(form: Form, feld: MassFeld, text: string): Form | null {
  const wert = Number(text.trim().replace(",", "."));
  if (text.trim() === "" || !Number.isFinite(wert) || wert < MASS_MIN_MM || wert > 500) return null;
  if (feld === "h") {
    if (form.typ === "kugel") return null;
    return { ...form, h_mm: bereinigenFein(wert) };
  }
  if (form.typ === "rechteck" && (feld === "b" || feld === "t")) {
    const neu = bereinigenFein(wert);
    // Eckenradius darf nicht größer werden als die halbe kürzere Seite
    const b = feld === "b" ? neu : form.b;
    const t = feld === "t" ? neu : form.t;
    const radius = form.radius ? Math.min(form.radius, bereinigen(Math.min(b, t) / 2)) : form.radius;
    return { ...form, b, t, ...(form.radius !== undefined ? { radius } : {}) };
  }
  if (form.typ === "ellipse" && (feld === "b" || feld === "t")) {
    const rNeu = bereinigenFein(wert / 2);
    return feld === "b" ? { ...form, rx: rNeu } : { ...form, ry: rNeu };
  }
  if (form.typ === "kreis" && feld === "d") return { ...form, r: bereinigenFein(wert / 2) };
  if (form.typ === "kugel" && feld === "d") return { ...form, r: bereinigenFein(wert / 2) };
  return null;
}

/** Gemeinsame Box (x0, y0, x1, y1) der gewählten Formen. */
export function gruppeBox(formen: Form[], indizes: number[]): [number, number, number, number] | null {
  const boxen = indizes.filter((i) => formen[i]).map((i) => formBox(formen[i]));
  if (!boxen.length) return null;
  return [Math.min(...boxen.map((b) => b[0])), Math.min(...boxen.map((b) => b[1])), Math.max(...boxen.map((b) => b[2])), Math.max(...boxen.map((b) => b[3]))];
}

/** Verschiebt die gewählten Formen gemeinsam. */
export function gruppeVerschieben(formen: Form[], indizes: number[], dx: number, dy: number): Form[] {
  const menge = new Set(indizes);
  return formen.map((f, i) => (menge.has(i) ? verschieben(f, dx, dy) : f));
}

/** Gibt Kopien neue fid und lässt gekoppelte Bohrungen auf die mitkopierte Bezugsform zeigen (Original-Tiefe bleibt). */
export function kopienNeuVerbinden(originale: Form[], kopien: Form[]): Form[] {
  const idMap = new Map<string, string>();
  const mitId = kopien.map((k, i) => {
    const alt = originale[i]?.fid;
    const fid = crypto.randomUUID();
    if (alt) idMap.set(alt, fid);
    return { ...k, fid } as Form;
  });
  return mitId.map((k, i) => {
    const neuBezug = k.bezug_fid ? idMap.get(k.bezug_fid) : undefined;
    if (!neuBezug) return k;
    return { ...k, bezug_fid: neuBezug, ...(originale[i].bezug_tiefe_mm !== undefined ? { bezug_tiefe_mm: originale[i].bezug_tiefe_mm } : {}) } as Form;
  });
}

/** Hängt verschobene Kopien der gewählten Formen an. Liefert die neue Liste und die Indizes der Kopien. */
export function gruppeKopieren(formen: Form[], indizes: number[], dx: number, dy: number): { formen: Form[]; neu: number[] } {
  const geordnet = [...indizes].filter((i) => formen[i]).sort((a, b) => a - b);
  const kopien = kopienNeuVerbinden(geordnet.map((i) => formen[i]), geordnet.map((i) => verschieben(formen[i], dx, dy)));
  return { formen: [...formen, ...kopien], neu: kopien.map((_, k) => formen.length + k) };
}

/** Spiegelt die gewählten Formen an der Mittellinie ihrer gemeinsamen Box (achse "x": senkrechte Linie). */
export function gruppeSpiegeln(formen: Form[], indizes: number[], achse: "x" | "y", teilHoehe: number): Form[] {
  const box = gruppeBox(formen, indizes);
  if (!box) return formen;
  const pos = achse === "x" ? (box[0] + box[2]) / 2 : (box[1] + box[3]) / 2;
  const menge = new Set(indizes);
  return formen.map((f, i) => (menge.has(i) ? spiegeln(f, achse, pos, teilHoehe) : f));
}

/** Verteilt 3 oder mehr gewählte Formen gleichmäßig zwischen dem ersten und letzten Element entlang X oder Y. */
export function gruppeVerteilen(formen: Form[], indizes: number[], achse: "x" | "y"): Form[] {
  const gueltig = indizes.filter((i) => formen[i]);
  if (gueltig.length < 3) return formen;
  const sortiert = [...gueltig].sort((a, b) => formMitte(formen[a])[achse === "x" ? 0 : 1] - formMitte(formen[b])[achse === "x" ? 0 : 1]);
  const start = formMitte(formen[sortiert[0]])[achse === "x" ? 0 : 1];
  const ende = formMitte(formen[sortiert[sortiert.length - 1]])[achse === "x" ? 0 : 1];
  const schritt = (ende - start) / (sortiert.length - 1);
  const ziel = new Map<number, number>();
  sortiert.forEach((idx, pos) => ziel.set(idx, start + pos * schritt));
  return formen.map((f, i) => {
    const neuMitte = ziel.get(i);
    if (neuMitte === undefined) return f;
    const alt = formMitte(f)[achse === "x" ? 0 : 1];
    return achse === "x" ? verschieben(f, bereinigen(neuMitte - alt), 0) : verschieben(f, 0, bereinigen(neuMitte - alt));
  });
}

/** Liegt der Punkt in der Fläche der Form (Rechteck auch gedreht und mit Eckenradius, Kreis, Vieleck)? Texte zählen nie. */
export function formEnthaelt(form: Form, p: Punkt): boolean {
  const eps = 1e-9;
  if (form.typ === "text") return false;
  if (form.typ === "kreis" || form.typ === "kugel") return Math.hypot(p[0] - form.x, p[1] - form.y) <= form.r + eps;
  if (form.typ === "kegel") return Math.hypot(p[0] - form.x, p[1] - form.y) <= Math.max(form.r, form.r2 ?? 0) + eps;
  if (form.typ === "ellipse") {
    const w = (-(form.winkel ?? 0) * Math.PI) / 180;
    const dx = p[0] - form.x;
    const dy = p[1] - form.y;
    const lx = dx * Math.cos(w) - dy * Math.sin(w);
    const ly = dx * Math.sin(w) + dy * Math.cos(w);
    return (lx * lx) / (form.rx * form.rx) + (ly * ly) / (form.ry * form.ry) <= 1 + eps;
  }
  if (form.typ === "rechteck") {
    const [mx, my] = [form.x + form.b / 2, form.y + form.t / 2];
    const w = (-(form.winkel ?? 0) * Math.PI) / 180;
    const dx = p[0] - mx;
    const dy = p[1] - my;
    const lx = dx * Math.cos(w) - dy * Math.sin(w);
    const ly = dx * Math.sin(w) + dy * Math.cos(w);
    const r = form.radius ?? 0;
    const qx = Math.abs(lx) - (form.b / 2 - r);
    const qy = Math.abs(ly) - (form.t / 2 - r);
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r <= eps;
  }
  // Vieleck: gerade-ungerade Regel (abgerundete Ecken zählen als eckig)
  let innen = false;
  const pk = form.punkte;
  for (let i = 0, j = pk.length - 1; i < pk.length; j = i++) {
    const [xi, yi] = pk[i];
    const [xj, yj] = pk[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) innen = !innen;
  }
  return innen;
}

/**
 * Höhe der Fläche, auf der ein Text oder Dom an Punkt p sitzt: Oberkante der Material-Formen (ohne Texte), die den Punkt wirklich
 * enthalten (nicht nur ihre Umrissbox), sonst die höchste Oberkante ohne Texte. So schweben mehrere Beschriftungen auf derselben
 * Platte nicht übereinander und ein Dom neben einer erhabenen Form nicht in der Luft.
 */
export function traghoehe(teil: Pick<Eigenteil, "formen" | "hoehe_mm" | "profil" | "dreh_x_mm" | "dreh_y_mm">, p: Punkt): number {
  const traeger = teil.formen.filter((f) => !f.loch && f.typ !== "text");
  const darunter = traeger.filter((f) => formEnthaelt(f, p));
  const oberkanten = (liste: Form[]) => liste.map((f) => formOberkante(f, teil.hoehe_mm));
  const profil = teil.profil ?? [];
  let hoehe = 0;
  if (darunter.length) hoehe = Math.max(...oberkanten(darunter));
  const pb = profilBox(teil);
  if (pb && profil.length && Math.hypot(p[0] - (teil.dreh_x_mm ?? 0), p[1] - (teil.dreh_y_mm ?? 0)) <= (pb[2] - pb[0]) / 2) {
    hoehe = Math.max(hoehe, ...profil.map((q) => q[1]));
  }
  if (hoehe > 0) return bereinigen(hoehe);
  const alle = oberkanten(traeger);
  return bereinigen(alle.length ? Math.max(...alle) : teil.hoehe_mm);
}

/**
 * Prüft, ob Bohrungen/Löcher teilweise oder vollständig außerhalb der Material-Grundformen liegen.
 * Liefert Indizes der betroffenen Formen und verständliche deutsche Warnmeldungen.
 */
export function bohrungsWarnungen(formen: Form[]): { indizes: number[]; meldungen: string[] } {
  const traeger = formen.filter((f) => !f.loch && f.typ !== "text");
  if (!traeger.length) return { indizes: [], meldungen: [] };
  const indizes: number[] = [];
  const meldungen: string[] = [];

  const kreisInnen = (cx: number, cy: number, r: number, m: Form): boolean => {
    if (m.typ === "kreis") {
      return Math.hypot(cx - m.x, cy - m.y) + r <= m.r + 1e-6;
    }
    if (m.typ === "rechteck") {
      // 8 Randpunkte auf dem Kreisumfang prüfen (exakt für achsparallele und gedrehte Rechtecke)
      for (let k = 0; k < 8; k++) {
        const w = (k * Math.PI) / 4;
        if (!formEnthaelt(m, [cx + r * Math.cos(w), cy + r * Math.sin(w)])) return false;
      }
      return formEnthaelt(m, [cx, cy]);
    }
    return formEnthaelt(m, [cx, cy]);
  };

  formen.forEach((f, i) => {
    if (!f.loch) return;
    if (f.typ === "kreis") {
      const liegtInEinem = traeger.some((m) => kreisInnen(f.x, f.y, f.r, m));
      if (!liegtInEinem) {
        indizes.push(i);
        meldungen.push(`Bohrung ${i + 1} (Ø ${formatMm(f.r * 2, 2)} mm) liegt teilweise oder vollständig außerhalb des Grundkörpers.`);
      }
    } else if (f.typ === "rechteck" || f.typ === "polygon") {
      const [x0, y0, x1, y1] = formBox(f);
      const ecken: Punkt[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
      const liegtInEinem = traeger.some((m) => ecken.every((p) => formEnthaelt(m, p)));
      if (!liegtInEinem) {
        indizes.push(i);
        meldungen.push(`Ausschnitt ${i + 1} ragt teilweise oder vollständig über den Rand des Grundkörpers hinaus.`);
      }
    }
  });

  return { indizes, meldungen };
}
