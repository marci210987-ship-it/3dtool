/**
 * Zentrale Prüfung numerischer Maßeingaben (QA-001).
 * Ungültige Eingaben werden nie durch Ersatzwerte ersetzt, sondern mit einer verständlichen
 * Meldung abgelehnt. Das Backend prüft unabhängig davon noch einmal (`sidecar/eigenteil.py`).
 */

/** Kleinstes zulässige Längenmaß (mm), wie `MIN_MASS_MM` im Backend. */
export const MASS_MIN_MM = 0.05;
/** Größtes zulässige Längenmaß (mm); der Druckbauraum ist deutlich kleiner. */
export const MASS_MAX_MM = 1000;

/**
 * - `laenge`: echtes Maß, größer als 0 (mindestens MASS_MIN_MM) und höchstens MASS_MAX_MM.
 * - `nichtnegativ`: 0 ist erlaubt (z. B. Verrundung, Randabstand), negativ nicht.
 * - `faktor`: Skalierungsfaktor, größer als 0 und höchstens 1000.
 * - `frei`: jede endliche Zahl (Position, Drehwinkel).
 */
export type MassArt = "laenge" | "nichtnegativ" | "faktor" | "frei";

export type MassErgebnis = { ok: true; wert: number } | { ok: false; meldung: string };

/** Wandelt deutsche Schreibweise (Komma) um. Liefert null, wenn der Text keine Zahl ist. */
export function zahlAusText(text: string): number | null {
  const roh = text.trim().replace(/\s+/g, "");
  if (roh === "") return null;
  const norm = roh.replace(",", ".");
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(norm)) return null;
  const n = Number(norm);
  return Number.isFinite(n) ? n : null;
}

export function pruefeMass(text: string, art: MassArt, name = "Das Maß"): MassErgebnis {
  if (text.trim() === "") return { ok: false, meldung: `${name} fehlt. Bitte eine Zahl eingeben.` };
  const n = zahlAusText(text);
  if (n === null) return { ok: false, meldung: `${name} ist keine gültige Zahl.` };
  return pruefeZahl(n, art, name);
}

export function pruefeZahl(n: number, art: MassArt, name = "Das Maß"): MassErgebnis {
  if (!Number.isFinite(n)) return { ok: false, meldung: `${name} ist keine gültige Zahl.` };
  if (art === "frei") return { ok: true, wert: n };
  if (n < 0) return { ok: false, meldung: `${name} darf nicht negativ sein.` };
  if (art === "nichtnegativ") return { ok: true, wert: n };
  if (art === "faktor") {
    if (n === 0) return { ok: false, meldung: `${name} muss größer als 0 sein.` };
    if (n > 1000) return { ok: false, meldung: `${name} ist zu groß (höchstens 1000).` };
    return { ok: true, wert: n };
  }
  if (n === 0) return { ok: false, meldung: `${name} muss größer als 0 sein.` };
  if (n < MASS_MIN_MM) return { ok: false, meldung: `${name} ist zu klein (mindestens ${String(MASS_MIN_MM).replace(".", ",")} mm).` };
  if (n > MASS_MAX_MM) return { ok: false, meldung: `${name} ist zu groß (höchstens ${MASS_MAX_MM} mm).` };
  return { ok: true, wert: n };
}

/** Nummern (1-basiert) der Formen, die eine Fehlermeldung nennt („Form 3 (Rechteck): …“, „Bauteil, Form 3: …“). */
export function formNummernAusFehler(text: string | undefined): Set<number> {
  const menge = new Set<number>();
  if (!text) return menge;
  for (const m of text.matchAll(/\bForm (\d+)\b/g)) menge.add(Number(m[1]));
  return menge;
}
