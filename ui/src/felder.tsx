import { useEffect, useState } from "react";
import { pruefeMass, type MassArt } from "./masspruefung";

/**
 * Stabiles Zahlenfeld für die Zeichenoberfläche:
 * Hält während der Eingabe einen lokalen Textentwurf, damit Dezimaltrennzeichen ("," / ".")
 * und Zwischenzustände beim Tippen den Cursor und die Zeichenfläche nicht springen lassen.
 */
function istTeilZahl(norm: string): boolean {
  return norm === "" || norm === "-" || norm === "." || norm === "-." || /^-?\d*\.?\d*$/.test(norm);
}

/**
 * `art` schaltet die Maßprüfung ein (QA-001): Ungültige Werte werden sichtbar markiert, mit Meldung
 * erklärt und nie weitergegeben. Der zuletzt gültige Wert bleibt erhalten, nichts wird stillschweigend ersetzt.
 */
export function Zahlfeld({ label, wert, onChange, testid, art }: { label: string; wert: number; onChange: (v: number) => void; testid?: string; art?: MassArt }) {
  const [text, setText] = useState(() => String(wert));
  const [fokus, setFokus] = useState(false);
  const [meldung, setMeldung] = useState<string | null>(null);

  useEffect(() => {
    if (!fokus) setText(String(wert));
  }, [wert, fokus]);
  useEffect(() => setMeldung(null), [wert]);

  const norm = text.trim().replace(",", ".");
  const pruefung = art ? pruefeMass(text, art, "Dieses Maß") : null;
  const ungueltig = (fokus && !istTeilZahl(norm)) || meldung !== null;
  const hinweis = meldung ?? (pruefung && !pruefung.ok && fokus && istTeilZahl(norm) && norm !== "-" && !norm.endsWith(".") ? pruefung.meldung : null);
  const markiert = ungueltig || hinweis !== null;

  return (
    <label>
      {label}
      <input
        data-testid={testid}
        className={markiert ? "eingabe-ungueltig" : undefined}
        aria-invalid={markiert || undefined}
        inputMode="decimal"
        value={fokus || meldung !== null ? text : String(wert)}
        onFocus={(e) => {
          setFokus(true);
          setText(String(wert));
          e.currentTarget.select();
        }}
        onChange={(e) => {
          const roh = e.target.value;
          setText(roh);
          const n = roh.trim().replace(",", ".");
          if (n === "" || n === "-" || n.endsWith(".")) return;
          const zahl = Number(n);
          if (!Number.isFinite(zahl)) return;
          if (art) {
            const p = pruefeMass(roh, art, "Dieses Maß");
            if (!p.ok) return setMeldung(null);
            // Beim Tippen von „0,051“ ist „0“ nur ein Zwischenstand: Die Null (z. B. Kegelspitze) gilt erst beim Verlassen des Feldes.
            if (art === "laengeOderNull" && zahl === 0) return;
          }
          onChange(zahl);
        }}
        onBlur={() => {
          setFokus(false);
          if (art) {
            const p = pruefeMass(text, art, "Dieses Maß");
            if (!p.ok) return setMeldung(p.meldung);
            // Ein unveränderter Wert erzeugt keine Änderung (und keinen Historieneintrag), z. B. beim Klick auf „Rückgängig“.
            return p.wert === wert ? undefined : onChange(p.wert);
          }
          const zahl = Number(norm);
          if (norm !== "" && Number.isFinite(zahl)) {
            if (zahl !== wert) onChange(zahl);
          } else setText(String(wert));
        }}
      />
      {hinweis ? <span className="feld-fehler" role="alert">{hinweis}</span> : ungueltig && <span className="feld-fehler">Bitte gültige Zahl eingeben</span>}
    </label>
  );
}

export function OptZahlfeld({ label, wert, onChange, testid, art, pflicht }: { label: string; wert: number | undefined; onChange: (v: number | undefined) => void; testid?: string; art?: MassArt; /** Pflichtfeld (z. B. Lochtiefe eines Sacklochs): leer ist beim Tippen erlaubt und ändert nichts, beim Verlassen wird die Lücke gemeldet. */ pflicht?: string }) {
  const [text, setText] = useState(() => (wert === undefined ? "" : String(wert)));
  const [fokus, setFokus] = useState(false);
  const [meldung, setMeldung] = useState<string | null>(null);

  useEffect(() => {
    if (!fokus) setText(wert === undefined ? "" : String(wert));
  }, [wert, fokus]);
  useEffect(() => setMeldung(null), [wert]);

  const norm = text.trim().replace(",", ".");
  const pruefung = art && norm !== "" ? pruefeMass(text, art, "Dieses Maß") : null;
  const fehltPflicht = pflicht !== undefined && wert === undefined && !fokus;
  const ungueltig = (fokus && !istTeilZahl(norm)) || meldung !== null || fehltPflicht;
  const hinweis = meldung ?? (fehltPflicht ? pflicht : null) ?? (pruefung && !pruefung.ok && fokus && istTeilZahl(norm) && norm !== "-" && !norm.endsWith(".") ? pruefung.meldung : null);
  const markiert = ungueltig || hinweis !== null;

  return (
    <label>
      {label}
      <input
        data-testid={testid}
        className={markiert ? "eingabe-ungueltig" : undefined}
        aria-invalid={markiert || undefined}
        inputMode="decimal"
        value={fokus || meldung !== null ? text : wert === undefined ? "" : String(wert)}
        onFocus={(e) => {
          setFokus(true);
          setText(wert === undefined ? "" : String(wert));
          e.currentTarget.select();
        }}
        onChange={(e) => {
          const roh = e.target.value;
          setText(roh);
          const n = roh.trim().replace(",", ".");
          if (n === "") return pflicht ? undefined : onChange(undefined);
          if (n === "-" || n.endsWith(".")) return;
          const zahl = Number(n);
          if (!Number.isFinite(zahl)) return;
          if (art && !pruefeMass(roh, art, "Dieses Maß").ok) return setMeldung(null);
          onChange(zahl);
        }}
        onBlur={() => {
          setFokus(false);
          if (norm === "") {
            if (pflicht) setMeldung(pflicht);
            return wert === undefined ? undefined : onChange(undefined);
          }
          if (art) {
            const p = pruefeMass(text, art, "Dieses Maß");
            if (!p.ok) return setMeldung(p.meldung);
            return p.wert === wert ? undefined : onChange(p.wert);
          }
          const zahl = Number(norm);
          if (Number.isFinite(zahl)) {
            if (zahl !== wert) onChange(zahl);
          } else setText(wert === undefined ? "" : String(wert));
        }}
      />
      {hinweis ? <span className="feld-fehler" role="alert">{hinweis}</span> : ungueltig && <span className="feld-fehler">Bitte gültige Zahl eingeben</span>}
    </label>
  );
}
