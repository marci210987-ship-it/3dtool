import type { Box } from "./layout";
import type { Schublade } from "./api";
import type { ErsatzArt, Ersatzteil } from "./ersatzteile";
import type { GehaeuseDaten } from "./gehaeuse";
import type { KabelArt, Kabelteil } from "./kabel";
import type { Eigenteil } from "./zeichnen";

export interface Plan {
  ok: boolean;
  fehler: string[];
  hinweise: string[];
  text: string;
  einheiten_x: number;
  einheiten_y: number;
  nutz_x: number;
  nutz_y: number;
  rest_x: number;
  rest_y: number;
  plattenhoehe_mm: number;
  ursprung_x_mm: number;
  ursprung_y_mm: number;
  raster_mm: number;
  platten: Array<{
    id: string;
    einheiten_x: number;
    einheiten_y: number;
    breite_mm: number;
    tiefe_mm: number;
    passt_in_bauraum: boolean;
    lage: { links_mm: number; vorne_mm: number; breite_mm: number; tiefe_mm: number };
  }>;
  verbinder_anzahl: number;
  randstreifen: Array<{ seite: string; breite_mm: number; laenge_mm: number }>;
  randstreifen_hinweis: string;
  freie_zellen: Array<{ x: number; y: number }>;
  boxen_mm?: Array<{ id: string; links_mm: number; vorne_mm: number; breite_mm: number; tiefe_mm: number }>;
}

export interface Ergebnis {
  ok: boolean;
  fehler?: string[];
  teile?: Array<{
    id: string;
    name?: string;
    ok: boolean;
    anzahl?: number;
    dateien?: Array<{ id: string; stl?: string; threemf?: string; step?: string; fcstd?: string; ok?: boolean; platz?: Record<string, number | boolean> }>;
  }>;
  montage?: { html?: string; pdf?: string; png?: string; svg?: string };
  gesamt_3mf?: string;
  stueckliste?: string;
  hinweise?: string[];
}

export const BEREICHE = [
  { id: "schublade", titel: "Schubladen-Konfigurator", text: "Schublade ausmessen, Raster legen, Boxen verteilen, Druckdateien erzeugen.", bereit: true },
  { id: "zeichnen", titel: "Eigene Teile zeichnen", text: "Formen zeichnen, extrudieren und als STL/FCStd ausgeben, ohne Schublade.", bereit: true },
  { id: "ersatz", titel: "Ersatzteile", text: "Clip, Hülse, Scheibe, Haken und andere kleine Teile erzeugen.", bereit: true },
  { id: "kabel", titel: "Kabelmanagement", text: "Kanäle, Ecken und Halter mit gemeinsamer Steckverbindung.", bereit: true },
  { id: "gehaeuse", titel: "Elektronikgehäuse", text: "Gehäuse mit Deckel, Platinenstützen und Wandöffnungen.", bereit: true },
];

export const PROJEKT_FORMAT = "cadstudio.projekt";
export const PROJEKT_FORMAT_VERSION = 2;

export function anProjekt(
  name: string,
  schublade: Schublade,
  boxen: Box[],
  eigene: Eigenteil[] = [],
  nurEigene = false,
  ersatzteile: Ersatzteil[] = [],
  nurErsatz = false,
  kabel: Kabelteil[] = [],
  nurKabel = false,
  gehaeuse: GehaeuseDaten = { oeffnungen: [] },
  nurGehaeuse = false,
  notiz = "",
) {
  return {
    format: PROJEKT_FORMAT,
    version: PROJEKT_FORMAT_VERSION,
    name,
    schublade,
    notiz,
    eigene,
    nur_eigene: nurEigene,
    ersatzteile,
    nur_ersatz: nurErsatz,
    kabel,
    nur_kabel: nurKabel,
    gehaeuse,
    nur_gehaeuse: nurGehaeuse,
    boxen: boxen.map((box) => ({
      id: box.id,
      name: box.name,
      notiz: box.notiz ?? "",
      x: box.x,
      y: box.y,
      ex: box.ex,
      ey: box.ey,
      ez: box.ez,
      rotation: box.rotation,
      fach_x: box.fachX,
      fach_y: box.fachY,
      stapellippe: box.stapellippe,
      deckel: box.deckel,
      herausnehmbar: box.herausnehmbar,
      kabelkerben: box.kabelkerben,
      art: box.art,
    })),
  };
}

export function parameterZahlen(parameter: Record<string, string | number>) {
  const aus: Record<string, string | number> = {};
  for (const [key, wert] of Object.entries(parameter)) {
    if (typeof wert === "string" && /^-?\d+(\.\d+)?$/.test(wert)) aus[key] = Number(wert);
    else aus[key] = wert;
  }
  return aus;
}

export function neuesErsatzteil(katalog: ErsatzArt[], art: string, vorhanden: Ersatzteil[]): Ersatzteil | null {
  const vorlage = katalog.find((e) => e.id === art);
  if (!vorlage) return null;
  const nummern = vorhanden.map((t) => Number(/^ET(\d+)$/.exec(t.id)?.[1] || 0));
  const id = `ET${Math.max(0, ...nummern) + 1}`;
  return { id, art, name: `${vorlage.name} ${id}`, parameter: { ...vorlage.standard } };
}

export function neuesKabelteil(katalog: KabelArt[], art: string, vorhanden: Kabelteil[], vonId?: string | null): Kabelteil | null {
  const vorlage = katalog.find((e) => e.id === art);
  if (!vorlage) return null;
  const nummern = vorhanden.map((t) => Number(/^K(\d+)$/.exec(t.id)?.[1] || 0));
  const id = `K${Math.max(0, ...nummern) + 1}`;
  const quelle = (vorhanden.find((t) => t.id === vonId) ?? vorhanden[0])?.parameter;
  const parameter = { ...vorlage.standard };
  if (quelle) {
    for (const key of ["innenbreite_mm", "innenhoehe_mm", "wand_mm", "spiel_mm", "zapfen_mm"]) {
      if (quelle[key] !== undefined) parameter[key] = quelle[key];
    }
  }
  return { id, art, name: `${vorlage.name} ${id}`, parameter };
}

export function kabelStart(katalog: KabelArt[]): Kabelteil[] {
  const kanal = katalog.find((e) => e.id === "kanal") ?? katalog[0];
  if (!kanal) return [];
  return [{ id: "K1", art: kanal.id, name: kanal.name, parameter: { ...kanal.standard } }];
}

export function ersatzStart(katalog: ErsatzArt[]): Ersatzteil[] {
  const clip = katalog.find((e) => e.id === "kabelclip") ?? katalog[0];
  if (!clip) return [];
  return [{ id: "ET1", art: clip.id, name: clip.name, parameter: { ...clip.standard } }];
}

export function boxVonServer(roh: Record<string, unknown>): Box {
  return {
    id: String(roh.id),
    name: String(roh.name || roh.id),
    notiz: typeof roh.notiz === "string" ? roh.notiz : "",
    x: Number(roh.x),
    y: Number(roh.y),
    ex: Number(roh.ex),
    ey: Number(roh.ey),
    ez: Number(roh.ez),
    rotation: Number(roh.rotation || 0),
    fachX: Number(roh.fach_x ?? 1),
    fachY: Number(roh.fach_y ?? 1),
    stapellippe: Boolean(roh.stapellippe),
    deckel: Boolean(roh.deckel),
    herausnehmbar: Boolean(roh.herausnehmbar),
    kabelkerben: Boolean(roh.kabelkerben),
    art: (roh.art as Box["art"]) || "raster",
  };
}
