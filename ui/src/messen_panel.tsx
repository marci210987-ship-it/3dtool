/** Bedienung des Messens: ein Schalter, die Werte, Kopieren und Beenden. */

import { useState } from "react";
import { statusText, type MessZustand } from "./messen_kern";

export function MessenKnopf({ aktiv, onToggle }: { aktiv: boolean; onToggle: () => void }) {
  return (
    <button type="button" data-testid="messen-an" aria-pressed={aktiv} className={aktiv ? "messen-knopf aktiv" : "messen-knopf"} onClick={onToggle}>
      Messen
    </button>
  );
}

export function MessenAktionen({
  zustand,
  onNeu,
  onLoeschen,
  onBeenden,
  onKoerper,
  koerperMoeglich,
  geometrieRechnet = false,
  geometrieFehler = false,
}: {
  zustand: MessZustand;
  onNeu: () => void;
  onLoeschen: () => void;
  onBeenden: () => void;
  onKoerper: (lokal?: boolean) => void;
  koerperMoeglich: boolean;
  geometrieRechnet?: boolean;
  geometrieFehler?: boolean;
}) {
  if (!zustand.aktiv) return null;
  const hat = zustand.picks.length > 0 || zustand.ergebnisse.length > 0 || Boolean(zustand.ungueltig);
  return (
    <>
      <button type="button" data-testid="messen-neu" onClick={onNeu}>Neu</button>
      {hat && (
        <button type="button" data-testid="messen-loeschen" onClick={onLoeschen}>Löschen</button>
      )}
      {koerperMoeglich && (
        <button
          type="button"
          data-testid="messen-koerper"
          disabled={geometrieFehler}
          onClick={(e) => onKoerper(!e.shiftKey)}
          title={
            geometrieFehler ? "Die aktuelle Geometrie konnte nicht berechnet werden." :
            geometrieRechnet ? "Die Messung erfolgt, sobald die Geometrie berechnet ist." :
            "Lokale Maße. Umschalt + Klick misst an den Weltachsen."
          }
        >
          Gesamtmaß
        </button>
      )}
      <button type="button" data-testid="messen-fertig" onClick={onBeenden}>Fertig</button>
    </>
  );
}

async function inZwischenablage(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    const feld = document.createElement("textarea");
    feld.value = text;
    feld.setAttribute("readonly", "true");
    feld.style.position = "fixed";
    feld.style.left = "-9999px";
    document.body.appendChild(feld);
    feld.select();
    document.execCommand("copy");
    feld.remove();
  }
}

export function MessenBericht({ zustand, onEntfernen }: { zustand: MessZustand; onEntfernen: (id: string) => void }) {
  const [kopiert, setKopiert] = useState<string | null>(null);
  if (!zustand.aktiv) return null;
  const annaeherung = zustand.ergebnisse.some((e) => e.genau === "ungefaehr");
  return (
    <div>
      <p className="leise" data-testid="messen-info">{statusText(zustand)}</p>
      <p className="leise">Umschalt + Klick wählt eine Fläche oder misst das Gesamtmaß an den Weltachsen.</p>
      {zustand.ergebnisse.length > 0 && (
        <div className="messen-liste">
          {zustand.ergebnisse.map((e) => (
            <div key={e.id} className="messen-zeile" data-testid={`messen-wert-${e.art}`}>
              <span>{e.beschriftung}</span>
              <button
                type="button"
                data-testid="messen-kopieren"
                onClick={() => {
                  void inZwischenablage(e.kopiertext).then(() => setKopiert(e.id));
                }}
              >
                {kopiert === e.id ? "Kopiert" : "Kopieren"}
              </button>
              <button type="button" data-testid="messen-entfernen" onClick={() => onEntfernen(e.id)}>
                Entfernen
              </button>
            </div>
          ))}
        </div>
      )}
      {annaeherung && (
        <p className="leise" data-testid="messen-annaeherung">≈ ist eine Näherung am Dreiecksnetz, kein exaktes CAD-Maß.</p>
      )}
    </div>
  );
}
