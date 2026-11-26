import { useEffect, useState } from "react";

/**
 * Stabiles Zahlenfeld für die Zeichenoberfläche:
 * Hält während der Eingabe einen lokalen Textentwurf, damit Dezimaltrennzeichen ("," / ".")
 * und Zwischenzustände beim Tippen den Cursor und die Zeichenfläche nicht springen lassen.
 */
function istTeilZahl(norm: string): boolean {
  return norm === "" || norm === "-" || norm === "." || norm === "-." || /^-?\d*\.?\d*$/.test(norm);
}

export function Zahlfeld({ label, wert, onChange, testid }: { label: string; wert: number; onChange: (v: number) => void; testid?: string }) {
  const [text, setText] = useState(() => String(wert));
  const [fokus, setFokus] = useState(false);

  useEffect(() => {
    if (!fokus) setText(String(wert));
  }, [wert, fokus]);

  const norm = text.trim().replace(",", ".");
  const ungueltig = fokus && !istTeilZahl(norm);

  return (
    <label>
      {label}
      <input
        data-testid={testid}
        className={ungueltig ? "eingabe-ungueltig" : undefined}
        aria-invalid={ungueltig || undefined}
        inputMode="decimal"
        value={fokus ? text : String(wert)}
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
          if (Number.isFinite(zahl)) onChange(zahl);
        }}
        onBlur={() => {
          setFokus(false);
          const zahl = Number(norm);
          if (norm !== "" && Number.isFinite(zahl)) onChange(zahl);
          else setText(String(wert));
        }}
      />
      {ungueltig && <span className="feld-fehler">Bitte gültige Zahl eingeben</span>}
    </label>
  );
}

export function OptZahlfeld({ label, wert, onChange, testid }: { label: string; wert: number | undefined; onChange: (v: number | undefined) => void; testid?: string }) {
  const [text, setText] = useState(() => (wert === undefined ? "" : String(wert)));
  const [fokus, setFokus] = useState(false);

  useEffect(() => {
    if (!fokus) setText(wert === undefined ? "" : String(wert));
  }, [wert, fokus]);

  const norm = text.trim().replace(",", ".");
  const ungueltig = fokus && !istTeilZahl(norm);

  return (
    <label>
      {label}
      <input
        data-testid={testid}
        className={ungueltig ? "eingabe-ungueltig" : undefined}
        aria-invalid={ungueltig || undefined}
        inputMode="decimal"
        value={fokus ? text : wert === undefined ? "" : String(wert)}
        onFocus={(e) => {
          setFokus(true);
          setText(wert === undefined ? "" : String(wert));
          e.currentTarget.select();
        }}
        onChange={(e) => {
          const roh = e.target.value;
          setText(roh);
          const n = roh.trim().replace(",", ".");
          if (n === "") return onChange(undefined);
          if (n === "-" || n.endsWith(".")) return;
          const zahl = Number(n);
          if (Number.isFinite(zahl)) onChange(zahl);
        }}
        onBlur={() => {
          setFokus(false);
          if (norm === "") return onChange(undefined);
          const zahl = Number(norm);
          if (Number.isFinite(zahl)) onChange(zahl);
          else setText(wert === undefined ? "" : String(wert));
        }}
      />
      {ungueltig && <span className="feld-fehler">Bitte gültige Zahl eingeben</span>}
    </label>
  );
}
