/**
 * Ausrichten von Bauteilen an einer festen Referenz.
 * Reine Rechnung auf den Welt-Hüllen aus `teilWeltBox` / `bauteileAusrichten`.
 * Die Referenz bleibt dasselbe Objekt. Eine Ausrichtung ist ein neues Feld
 * und damit genau ein Rückgängig-Schritt, wenn die Oberfläche es einmal übergibt.
 */

import {
  bauteileAusrichten,
  bereinigen,
  buendigVerschiebung,
  teilWeltBox,
  teilVerschieben3D,
  type BauteilAusrichtung,
  type Eigenteil,
} from "./zeichnen";
import type { Box3D } from "./snap3d";
import { koerperAusTeil, type V3 } from "./einrasten_kern";
import { cross, dot, mul, norm, sub } from "./messen_kern";

export interface AusrichtVorschau {
  zielId: string;
  zielName: string;
  art: BauteilAusrichtung;
  abstandMm: number;
  gueltig: boolean;
  mehrdeutig: boolean;
  text: string;
  verschiebung: V3;
  vorher: Box3D | null;
  nachher: Box3D | null;
}

const ART_NAME: Record<BauteilAusrichtung, string> = {
  links: "Links bündig",
  rechts: "Rechts bündig",
  mitte_x: "Mittig X",
  vorne: "Vorne bündig",
  hinten: "Hinten bündig",
  mitte_y: "Mittig Y",
  unten_z: "Unten bündig",
  oben_z: "Oben bündig",
  mitte_z: "Mittig Z",
  aufsetzen_z: "Aufsetzen",
  abstand_x: "Abstand X",
  abstand_y: "Abstand Y",
  abstand_z: "Abstand Z",
  buendig: "Flächen bündig",
};

const ARTEN: BauteilAusrichtung[] = [
  "buendig",
  "links",
  "rechts",
  "mitte_x",
  "vorne",
  "hinten",
  "mitte_y",
  "unten_z",
  "oben_z",
  "mitte_z",
  "aufsetzen_z",
];

export function artName(art: BauteilAusrichtung): string {
  return ART_NAME[art];
}

export function abstandLesen(text: string): number {
  const n = Number(text.trim().replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}

function mm(wert: number): string {
  return String(bereinigen(wert)).replace(".", ",");
}

function vektor(v: V3): string {
  const teile = [
    ["X", v[0]],
    ["Y", v[1]],
    ["Z", v[2]],
  ].filter(([, wert]) => Math.abs(wert as number) > 1e-6);
  if (!teile.length) return "keine Verschiebung";
  return teile.map(([name, wert]) => `${name} ${mm(wert as number)} mm`).join(", ");
}

/** Find two opposing oblique planes whose face projections overlap. */
function schraegBuendig(basis: Eigenteil, ziel: Eigenteil, abstand: number): V3 | null {
  const a = koerperAusTeil(basis);
  const b = koerperAusTeil(ziel);
  if (a?.genau !== "exakt" || b?.genau !== "exakt") return null;
  const aEcken = a.merkmale.filter((m) => m.art === "ecke");
  const bEcken = b.merkmale.filter((m) => m.art === "ecke");
  if (aEcken.length !== 8 || bEcken.length !== 8) return null;
  const kandidaten: { verschiebung: V3; distanz: number }[] = [];
  for (const fa of a.merkmale) {
    if (fa.art !== "flaeche" || Math.max(...fa.normal.map(Math.abs)) > 0.9999) continue;
    const n = fa.normal;
    const u = norm(cross(n, Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
    const v = cross(n, u);
    const eckenA = aEcken.filter((e) => Math.abs(dot(sub(e.p, fa.stuetz), n)) < 0.003);
    for (const fb of b.merkmale) {
      if (fb.art !== "flaeche" || dot(n, fb.normal) > -0.99999) continue;
      const spalt = dot(sub(fb.stuetz, fa.stuetz), n);
      if (spalt < -0.003) continue;
      const eckenB = bEcken.filter((e) => Math.abs(dot(sub(e.p, fb.stuetz), n)) < 0.003);
      const ueberlappt = [u, v].every((achse) => {
        const pa = eckenA.map((e) => dot(e.p, achse));
        const pb = eckenB.map((e) => dot(e.p, achse));
        return Math.min(Math.max(...pa), Math.max(...pb)) - Math.max(Math.min(...pa), Math.min(...pb)) > 0.003;
      });
      if (ueberlappt) kandidaten.push({ verschiebung: mul(n, abstand - spalt), distanz: Math.abs(abstand - spalt) });
    }
  }
  kandidaten.sort((a, b) => a.distanz - b.distanz);
  return kandidaten[0]?.verschiebung ?? null;
}

export function vorschauAusrichten(
  basis: Eigenteil,
  ziel: Eigenteil,
  art: BauteilAusrichtung,
  abstandMm = 0,
): AusrichtVorschau {
  const vorher = teilWeltBox(ziel);
  const basisBox = teilWeltBox(basis);
  const abstand = Number.isFinite(abstandMm) ? abstandMm : 0;
  if (!vorher || !basisBox) {
    return {
      zielId: ziel.id,
      zielName: ziel.name,
      art,
      abstandMm: abstand,
      gueltig: false,
      mehrdeutig: false,
      text: `${ziel.name}: kein Außenmaß, Ausrichten entfällt.`,
      verschiebung: [0, 0, 0],
      vorher: null,
      nachher: null,
    };
  }
  const schraeg = art === "buendig" ? schraegBuendig(basis, ziel, abstand) : null;
  const neu = schraeg ? teilVerschieben3D(ziel, ...schraeg) : bauteileAusrichten(basis, ziel, art, abstand);
  const nachher = teilWeltBox(neu);
  const verschiebung: V3 = [
    bereinigen((neu.x_mm ?? 0) - (ziel.x_mm ?? 0)),
    bereinigen((neu.y_mm ?? 0) - (ziel.y_mm ?? 0)),
    bereinigen((neu.z_mm ?? 0) - (ziel.z_mm ?? 0)),
  ];
  const buendig = art === "buendig" && !schraeg ? buendigVerschiebung(basisBox, vorher, abstand) : null;
  const zielOrt = nachher
    ? `Zielposition X ${mm(nachher[0])} · Y ${mm(nachher[1])} · Z ${mm(nachher[2])} mm`
    : "Zielposition unverändert";
  const mehrdeutig = Boolean(buendig?.mehrdeutig);
  const hinweis = [
    mehrdeutig && buendig ? `Zwei Achsen sind gleich nah, es wird ${buendig.achse.toUpperCase()} verwendet.` : "",
  ].filter(Boolean).join(" ");
  const still = Math.hypot(...verschiebung) <= 1e-6;
  const text = `${ziel.name}: ${ART_NAME[art]}${art.startsWith("abstand") || art === "buendig" ? ` ${mm(abstand)} mm` : ""} · ${zielOrt} · Verschiebung ${still ? "keine" : vektor(verschiebung)}${hinweis ? ` · ${hinweis}` : ""}`;
  return {
    zielId: ziel.id,
    zielName: ziel.name,
    art,
    abstandMm: abstand,
    gueltig: true,
    mehrdeutig,
    text,
    verschiebung,
    vorher,
    nachher,
  };
}

/**
 * Vorschlag für den Knopf „Ausrichten“: Flächen aneinander, wenn die Körper
 * auf einer Achse auseinanderstehen. Sonst die kleinste sinnvolle Verschiebung.
 */
export function ausrichtVorschlag(
  basis: Eigenteil,
  ziel: Eigenteil,
  abstandMm = 0,
): { art: BauteilAusrichtung; vorschau: AusrichtVorschau } | null {
  const basisBox = teilWeltBox(basis);
  const zielBox = teilWeltBox(ziel);
  if (!basisBox || !zielBox) return null;
  const buendig = buendigVerschiebung(basisBox, zielBox, abstandMm);
  if (buendig && buendig.spalt > 0.05) {
    return { art: "buendig", vorschau: vorschauAusrichten(basis, ziel, "buendig", abstandMm) };
  }
  const kandidaten = ARTEN.map((art) => ({ art, vorschau: vorschauAusrichten(basis, ziel, art, abstandMm) }))
    .filter((k) => k.vorschau.gueltig);
  kandidaten.sort((a, b) => Math.hypot(...a.vorschau.verschiebung) - Math.hypot(...b.vorschau.verschiebung));
  return kandidaten[0] ?? null;
}

export interface AusrichtenErgebnis {
  teile: Eigenteil[];
  vorschauen: AusrichtVorschau[];
}

/**
 * Richtet jedes Ziel an der Referenz aus. Die Referenz und nicht gewählte
 * Bauteile bleiben dieselben Objekte. Ein Aufruf ist ein Rückgängig-Schritt.
 */
export function teileAusrichten(
  teile: Eigenteil[],
  referenzId: string,
  zielIds: readonly string[],
  art: BauteilAusrichtung,
  abstandMm = 0,
): AusrichtenErgebnis {
  const basis = teile.find((t) => t.id === referenzId);
  if (!basis) return { teile, vorschauen: [] };
  const ziele = new Set(zielIds.filter((id) => id !== referenzId));
  const vorschauen: AusrichtVorschau[] = [];
  const neu = teile.map((teil) => {
    if (!ziele.has(teil.id)) return teil;
    const vorschau = vorschauAusrichten(basis, teil, art, abstandMm);
    vorschauen.push(vorschau);
    if (!vorschau.gueltig) return teil;
    return teilVerschieben3D(teil, ...vorschau.verschiebung);
  });
  return { teile: neu, vorschauen };
}
