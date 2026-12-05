import type { Bedingung, RandSeiteX, RandSeiteY } from "./bedingungen";
import { bereinigen, bereinigenFein, bodenDickeUnterLoch, bohrungsOberkante, KOPPELBARE_TYPEN, type Eigenteil, type Form } from "./zeichnen";

/**
 * Anforderungsänderung 0.9.4-beta.8: Die Vorabprüfung der Materialtiefe ist abgeschaltet. Der Anwender entscheidet selbst, ob eine
 * Bohrung durchgeht. Der Code (`bodenDickeUnterLoch`) bleibt für eine optionale spätere Verwendung erhalten.
 */
export const SACKLOCH_VORABPRUEFUNG = false;
export const SACKLOCH_DURCHBRUCH = "Das Sackloch würde das Bauteil durchbrechen. Verringere die Bohrtiefe oder wähle eine Durchgangsbohrung.";

/** Bezug einer Bohrung von oben: Mitte und Lage der gewählten Form (siehe `bohrungsBezug`). */
export interface BohrBezugsmitte {
  x: number;
  y: number;
  form?: Form;
  /** Index der Bezugsform in `teil.formen` */
  index?: number;
}

export interface BohrungEingabe {
  art: "durchgang" | "sackloch" | "senkung" | "schraube";
  /** Wirksamer Bohrungsdurchmesser (bei „schraube“ der Durchgangsdurchmesser der Schraube) */
  durchmesser: number;
  /** Sacklochtiefe von der Oberkante der Bezugsform */
  tiefe?: number;
  /** Senkungsdurchmesser („senkung“ und „schraube“) */
  senkD?: number;
  lage: "mittig" | "rand" | "polar";
  istRund: boolean;
  seiteX?: RandSeiteX;
  abstandX?: number;
  seiteY?: RandSeiteY;
  abstandY?: number;
  /** Polar (runde Form): Abstand vom Außenrand und Winkel */
  randAbstand?: number;
  winkel?: number;
}

/**
 * Legt eine Bohrung von oben auf der Bezugsform an (reine Funktion, vom Bohrungs-Panel und den Tests verwendet).
 * Die Bezugsform ist die gewählte Form (nie still eine andere); ein Sackloch misst seine Tiefe von deren Oberkante an der Bohrstelle
 * (`z_mm + Höhe`, beim Keil die schräge Fläche) und bleibt über `bezug_fid`/`bezug_tiefe_mm` an Position, Höhe und Z der Form gekoppelt.
 * Mittig- und Randabstand-Bedingungen binden das Loch an die gewählte Form, sofern deren Typ Bedingungen unterstützt.
 */
export function bohrungAnlegen(teil: Eigenteil, bezug: BohrBezugsmitte, e: BohrungEingabe): { teil: Eigenteil; index: number } | { fehler: string } {
  const r = bereinigenFein(e.durchmesser / 2);
  const formen: Form[] = teil.formen.map((f) => ({ ...f, fid: f.fid || crypto.randomUUID() }));
  const bedingungen: Bedingung[] = [...(teil.bedingungen || [])];
  const bezugForm = bezug.index !== undefined ? formen[bezug.index] : undefined;
  const koppelbar = bezugForm !== undefined && KOPPELBARE_TYPEN.includes(bezugForm.typ);
  const lochId = crypto.randomUUID();
  let x = bezug.x;
  let y = bezug.y;

  if (e.istRund && e.lage === "polar" && bezug.form?.typ === "kreis") {
    const w = ((e.winkel ?? 0) * Math.PI) / 180;
    const rad = Math.max(0, bezug.form.r - (e.randAbstand ?? 0));
    x = bereinigen(bezug.x + rad * Math.cos(w));
    y = bereinigen(bezug.y + rad * Math.sin(w));
  }

  const extra: Partial<Extract<Form, { typ: "kreis" }>> = {};
  if (e.art === "sackloch") {
    const t = e.tiefe ?? 0;
    // Der Bohrungsstart ist die Oberkante der gewählten Form (z_mm + Höhe) an der Bohrstelle, nicht die Standardhöhe des Bauteils (B8-01).
    const oberkante = bohrungsOberkante(teil, bezug.form, x, y);
    const boden = SACKLOCH_VORABPRUEFUNG ? bodenDickeUnterLoch(teil, x, y, bereinigenFein(oberkante - t)) : null;
    if (boden !== null && boden <= 1e-9) return { fehler: SACKLOCH_DURCHBRUCH };
    extra.sackloch = true;
    extra.z_mm = Math.max(0, bereinigenFein(oberkante - t));
    extra.h_mm = bereinigenFein(t + 1);
    // Tiefe von der Oberkante der Bezugsform: Das Loch folgt Änderungen von Z, Höhe und Position der Form (B9-02)
    if (bezugForm?.fid) {
      extra.bezug_fid = bezugForm.fid;
      extra.bezug_tiefe_mm = t;
    }
  } else if (e.art === "senkung" || e.art === "schraube") {
    extra.senk_art = "senkung";
    extra.senk_d_mm = e.senkD;
    extra.senk_seite = "oben";
  }

  formen.push({ typ: "kreis", fid: lochId, x, y, r, loch: true, ...extra });
  if (bezugForm?.fid && koppelbar && e.lage === "mittig") {
    bedingungen.push({ art: "mittig", quelle: bezugForm.fid, ziel: lochId });
  } else if (bezugForm?.fid && koppelbar && e.lage === "rand" && !e.istRund) {
    bedingungen.push({
      art: "randabstand",
      quelle: bezugForm.fid,
      ziel: lochId,
      seite_x: e.seiteX,
      abstand_x: e.abstandX ?? 0,
      seite_y: e.seiteY,
      abstand_y: e.abstandY ?? 0,
    });
  }
  return { teil: { ...teil, formen, bedingungen }, index: formen.length - 1 };
}
