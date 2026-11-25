import { useEffect, useState } from "react";

/**
 * Stabiles Zahlenfeld für die Zeichenoberfläche:
 * Hält während der Eingabe einen lokalen Textentwurf, damit Dezimaltrennzeichen ("," / ".")
 * und Zwischenzustände beim Tippen den Cursor und die Zeichenfläche nicht springen lassen.
 */
export function Zahlfeld({ label, wert, onChange, testid }: { label: string; wert: number; onChange: (v: number) => void; testid?: string }) {
  const [text, setText] = useState(() => String(wert));
  const [fokus, setFokus] = useState(false);

  useEffect(() => {
    if (!fokus) setText(String(wert));
  }, [wert, fokus]);

  return (
    <label>
      {label}
      <input
        data-testid={testid}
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
          const norm = roh.trim().replace(",", ".");
          if (norm === "" || norm === "-" || norm.endsWith(".")) return;
          const zahl = Number(norm);
          if (Number.isFinite(zahl)) onChange(zahl);
        }}
        onBlur={() => {
          setFokus(false);
          const norm = text.trim().replace(",", ".");
          const zahl = Number(norm);
          if (norm !== "" && Number.isFinite(zahl)) onChange(zahl);
          else setText(String(wert));
        }}
      />
    </label>
  );
}

export function OptZahlfeld({ label, wert, onChange, testid }: { label: string; wert: number | undefined; onChange: (v: number | undefined) => void; testid?: string }) {
  const [text, setText] = useState(() => (wert === undefined ? "" : String(wert)));
  const [fokus, setFokus] = useState(false);

  useEffect(() => {
    if (!fokus) setText(wert === undefined ? "" : String(wert));
  }, [wert, fokus]);

  return (
    <label>
      {label}
      <input
        data-testid={testid}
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
          const norm = roh.trim().replace(",", ".");
          if (norm === "") return onChange(undefined);
          if (norm === "-" || norm.endsWith(".")) return;
          const zahl = Number(norm);
          if (Number.isFinite(zahl)) onChange(zahl);
        }}
        onBlur={() => {
          setFokus(false);
          const norm = text.trim().replace(",", ".");
          if (norm === "") return onChange(undefined);
          const zahl = Number(norm);
          if (Number.isFinite(zahl)) onChange(zahl);
          else setText(wert === undefined ? "" : String(wert));
        }}
      />
    </label>
  );
}
