import { useEffect, useState } from "react";
import {
  absoluterZustand,
  auswahlBox,
  boxKanten,
  entwurfAnwenden,
  entwurfDrehpunkt,
  entwurfWirkt,
  kantenVon,
  leererEntwurf,
  teilBox,
  versatzSetzen,
  zugehoerigeLoecher,
  drehungZuruecksetzen,
  type AchsenWahl,
  type Entwurf,
  type Kante,
  type Vek,
  type Ziel,
} from "./drehung";
import type { Eigenteil } from "./zeichnen";

export const ACHSEN_FARBE = { x: "#d93636", y: "#2a9d4a", z: "#2f6fe0" } as const;

/** Zahl aus einem Text mit Komma oder Punkt; null bei ungültiger Eingabe. */
function zahlAus(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (t === "" || t === "-" || t === "+") return null;
  const z = Number(t);
  return Number.isFinite(z) ? z : null;
}

/** Zahlfeld, das den Text hält (Tippen von „-“ oder „1,“ wird nicht zerstört) und von außen (Gizmo) nachgeführt wird. */
function WertFeld({ label, wert, onChange, testid, farbe, einheit = "°" }: { label: string; wert: number; onChange: (v: number) => void; testid: string; farbe?: string; einheit?: string }) {
  const [text, setText] = useState(String(wert));
  useEffect(() => {
    if (zahlAus(text) !== wert) setText(String(wert));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wert]);
  return (
    <label style={farbe ? { borderLeft: `4px solid ${farbe}`, paddingLeft: 6 } : undefined}>
      {label} ({einheit})
      <input
        data-testid={testid}
        inputMode="decimal"
        value={text}
        aria-invalid={zahlAus(text) === null}
        onChange={(e) => {
          setText(e.target.value);
          const z = zahlAus(e.target.value);
          if (z !== null) onChange(z);
        }}
      />
    </label>
  );
}

function kurz(v: number): string {
  return String(Math.round(v * 100) / 100);
}

export interface DrehenProps {
  teil: Eigenteil;
  /** Indizes der gewählten Formen (leer, wenn nichts gewählt ist) */
  auswahl: number[];
  entwurf: Entwurf | null;
  onEntwurf: (e: Entwurf | null) => void;
  /** Bestätigte Änderung (ein Schritt im Rückgängig-Verlauf) */
  onAnwenden: (neu: Eigenteil) => void;
}

/**
 * Werkzeug „Drehen“: Ziel, Modus (relativ oder absolut), Drehachse, Drehpunkt und Winkel. Die Eingaben bilden einen Entwurf; die
 * 3D-Ansicht zeigt ihn live (vom Sidecar in FreeCAD gebaut). Erst „Drehen“ übernimmt ihn ins Teil, „Abbrechen“ verwirft ihn.
 */
export function DrehenPanel({ teil, auswahl, entwurf, onEntwurf, onAnwenden }: DrehenProps) {
  const [versatz, setVersatz] = useState<Vek>([0, 0, 0]);
  const [loecherMit, setLoecherMit] = useState(true);
  const [kantenAuswahl, setKantenAuswahl] = useState("");

  // Ziel aus der Auswahl; zugehörige Löcher dazunehmen
  const loecher = auswahl.length ? zugehoerigeLoecher(teil.formen, auswahl, teil.hoehe_mm) : [];

  function oeffnen(ziel: Ziel) {
    setKantenAuswahl("");
    onEntwurf(leererEntwurf(ziel));
  }

  if (!entwurf) {
    return (
      <div className="drehen" data-testid="dreh-start">
        <h3>Drehen (3D)</h3>
        <p className="leise">Dreht Formen um die x-, y- oder z-Achse, um einen Punkt oder eine Kante. Die echte Geometrie wird gedreht, auch im Export.</p>
        <div className="knopfzeile">
          <button
            type="button"
            data-testid="dreh-oeffnen"
            disabled={auswahl.length === 0}
            title={auswahl.length === 0 ? "Erst eine Form wählen" : undefined}
            onClick={() => oeffnen({ art: "formen", indizes: loecherMit && loecher.length ? [...auswahl, ...loecher] : auswahl })}
          >
            {auswahl.length > 1 ? `${auswahl.length} Formen drehen …` : "Form drehen …"}
          </button>
          <button type="button" data-testid="dreh-oeffnen-teil" onClick={() => oeffnen({ art: "teil" })}>
            Ganzes Teil drehen …
          </button>
        </div>
        {auswahl.length > 0 && loecher.length > 0 && (
          <label className="reihe">
            <input type="checkbox" data-testid="dreh-loecher" checked={loecherMit} onChange={(e) => setLoecherMit(e.target.checked)} />
            {loecher.length === 1 ? "Das Loch in der Form mitdrehen" : `${loecher.length} Löcher in der Form mitdrehen`}
          </label>
        )}
      </div>
    );
  }

  const e = entwurf;
  const ziel = e.ziel;
  const ziele = ziel.art === "teil" ? null : ziel.indizes;
  const zielText = ziel.art === "teil" ? "Ganzes Teil (Formen, Löcher, Seitenlöcher)" : ziel.indizes.length === 1 ? `Form ${ziel.indizes[0] + 1}` : `${ziel.indizes.length} Formen (gemeinsamer Drehpunkt)`;
  const aktuell = ziel.art === "teil" ? absoluterZustand(teil.dreh3d) : ziele!.length === 1 ? absoluterZustand(teil.formen[ziele![0]]?.dreh3d) : null;
  const aktuellText = !aktuell
    ? "Mehrere Formen: jede behält ihre eigene Drehung."
    : aktuell.art === "keine"
      ? "Aktuell nicht gedreht."
      : aktuell.art === "einfach"
        ? `Aktuell: X ${kurz(aktuell.x)}°, Y ${kurz(aktuell.y)}°, Z ${kurz(aktuell.z)}° (${aktuell.drehpunkt === "mitte" ? "um die Mitte" : aktuell.drehpunkt === "ursprung" ? "um den Ursprung" : `um Punkt ${(aktuell.p ?? []).map(kurz).join(" / ")}`}).`
        : `Aktuell: zusammengesetzt aus ${aktuell.schritte} Schritten.`;

  // Kanten zur Auswahl: einer Form oder, beim Teil und bei mehreren Formen, die Umrissbox der Auswahl
  let kanten: Array<{ gruppe: string; liste: Kante[] }> = [];
  if (ziel.art === "teil") {
    const b = teilBox(teil);
    kanten = b ? [{ gruppe: "Umrissbox des Teils", liste: boxKanten(b) }] : [];
  } else if (ziel.indizes.length === 1) {
    const f = teil.formen[ziel.indizes[0]];
    kanten = f ? [{ gruppe: `Form ${ziel.indizes[0] + 1}`, liste: kantenVon(f, teil.hoehe_mm, "f0-") }] : [];
  } else {
    const b = auswahlBox(teil.formen, ziel.indizes, teil.hoehe_mm, true);
    kanten = b ? [{ gruppe: "Umrissbox der Auswahl", liste: boxKanten(b) }] : [];
  }
  const alleKanten = kanten.flatMap((k) => k.liste);

  const setze = (patch: Partial<Entwurf>) => onEntwurf({ ...e, ...patch });
  const wirkt = entwurfWirkt(e);
  const pivot = entwurfDrehpunkt(teil, e);
  const alsKante = e.achse === "kante";

  function waehleAchse(achse: AchsenWahl) {
    if (achse === "kante") {
      const k = alleKanten.find((x) => x.id === kantenAuswahl) ?? alleKanten[0];
      if (k) {
        setKantenAuswahl(k.id);
        // Um eine Kante gibt es nur relative Drehungen. Absolute Achsenwinkel gelten dann nicht mehr und werden verworfen;
        // relative Eingaben bleiben stehen (sie wirken nicht, solange die Kante gewählt ist).
        setze({ achse, modus: "relativ", drehpunkt: "kante", kante: kanteVon(k), w: e.w, ...(e.modus === "absolut" ? { x: 0, y: 0, z: 0 } : {}) });
      }
      return;
    }
    setze({ achse, drehpunkt: e.drehpunkt === "kante" ? "mitte" : e.drehpunkt, kante: undefined });
  }

  function waehleKante(id: string) {
    const k = alleKanten.find((x) => x.id === id);
    setKantenAuswahl(id);
    if (k) setze({ achse: "kante", modus: "relativ", drehpunkt: "kante", kante: kanteVon(k) });
  }

  function modusWechsel(modus: "relativ" | "absolut") {
    if (modus === e.modus) return;
    if (modus === "absolut") {
      // Absolut: die aktuellen Werte der Ziele als Ausgangspunkt anbieten
      const z = aktuell && aktuell.art === "einfach" ? aktuell : null;
      onEntwurf({ ...e, modus, achse: e.achse === "kante" ? "z" : e.achse, kante: undefined, drehpunkt: z ? z.drehpunkt : e.drehpunkt === "kante" ? "mitte" : e.drehpunkt, p: z?.p ?? e.p, x: z?.x ?? 0, y: z?.y ?? 0, z: z?.z ?? 0, w: 0 });
    } else {
      onEntwurf({ ...e, modus, x: 0, y: 0, z: 0, w: 0 });
    }
  }

  function bestaetigen() {
    if (!wirkt) return;
    onAnwenden(entwurfAnwenden(teil, e));
    onEntwurf(null);
  }

  const schnell = (grad: number) => {
    if (alsKante) setze({ w: Math.round((e.w + grad) * 1000) / 1000 });
    else setze({ [e.achse]: Math.round(((e[e.achse as "x" | "y" | "z"] as number) + grad) * 1000) / 1000 } as Partial<Entwurf>);
  };

  return (
    <div className="drehen" data-testid="dreh-panel">
      <h3>Drehen (3D)</h3>
      <ol className="dreh-schritte">
        <li>
          <strong>Ziel:</strong> <span data-testid="dreh-ziel">{zielText}</span>
        </li>
        <li>
          <strong>Art:</strong>
          <div className="reihe" role="radiogroup" aria-label="Art der Drehung">
            <label className="reihe">
              <input type="radio" name="dreh-modus" data-testid="dreh-modus-relativ" checked={e.modus === "relativ"} onChange={() => modusWechsel("relativ")} />
              Relativ (dreht um den Winkel weiter)
            </label>
            <label className="reihe">
              <input type="radio" name="dreh-modus" data-testid="dreh-modus-absolut" checked={e.modus === "absolut"} onChange={() => modusWechsel("absolut")} />
              Absolut (setzt die Gesamtdrehung)
            </label>
          </div>
          <p className="leise" data-testid="dreh-aktuell">{aktuellText}</p>
        </li>
        <li>
          <strong>Drehachse:</strong>
          <div className="knopfzeile" role="group" aria-label="Drehachse">
            {(["x", "y", "z"] as const).map((a) => (
              <button
                key={a}
                type="button"
                data-testid={`dreh-achse-${a}`}
                aria-pressed={e.achse === a}
                className={e.achse === a ? "gewaehlt" : ""}
                style={{ borderColor: ACHSEN_FARBE[a], borderWidth: 2, color: ACHSEN_FARBE[a], background: e.achse === a ? `${ACHSEN_FARBE[a]}22` : undefined }}
                onClick={() => waehleAchse(a)}
              >
                {a.toUpperCase()}
              </button>
            ))}
            <button type="button" data-testid="dreh-achse-kante" aria-pressed={alsKante} className={alsKante ? "gewaehlt" : ""} disabled={!alleKanten.length || e.modus === "absolut"} title={e.modus === "absolut" ? "Um eine Kante gibt es nur relative Drehungen" : undefined} onClick={() => waehleAchse("kante")}>
              Kante
            </button>
          </div>
          {alsKante && (
            <label>
              Kante
              <select data-testid="dreh-kante" value={kantenAuswahl} onChange={(ev) => waehleKante(ev.target.value)}>
                {kanten.map((g) => (
                  <optgroup key={g.gruppe} label={g.gruppe}>
                    {g.liste.map((k) => (
                      <option key={k.id} value={k.id}>{k.name}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
          )}
        </li>
        {!alsKante && (
          <li>
            <strong>Drehpunkt:</strong>
            <select data-testid="dreh-punkt-art" value={e.drehpunkt === "kante" ? "mitte" : e.drehpunkt} onChange={(ev) => setze({ drehpunkt: ev.target.value as Entwurf["drehpunkt"] })} aria-label="Drehpunkt">
              <option value="mitte">{ziel.art === "formen" && ziel.indizes.length === 1 ? "Mittelpunkt der Form" : "Mittelpunkt der Auswahl"}</option>
              <option value="ursprung">Koordinatenursprung (0 / 0 / 0)</option>
              <option value="punkt">Frei wählbarer Punkt</option>
            </select>
            {e.drehpunkt === "punkt" && (
              <div className="dreh-felder">
                {(["x", "y", "z"] as const).map((a, i) => (
                  <WertFeld key={a} label={a.toUpperCase()} einheit="mm" testid={`dreh-p-${a}`} wert={e.p[i]} onChange={(v) => setze({ p: e.p.map((c, k) => (k === i ? v : c)) as Vek })} />
                ))}
              </div>
            )}
          </li>
        )}
        <li>
          <strong>Winkel:</strong>
          {alsKante ? (
            <div className="dreh-felder">
              <WertFeld label="Winkel um die Kante" testid="dreh-w" wert={e.w} onChange={(v) => setze({ w: v })} />
            </div>
          ) : (
            <div className="dreh-felder">
              {(["x", "y", "z"] as const).map((a) => (
                <WertFeld key={a} label={`Um ${a.toUpperCase()}`} testid={`dreh-${a}`} farbe={ACHSEN_FARBE[a]} wert={e[a]} onChange={(v) => setze({ [a]: v } as Partial<Entwurf>)} />
              ))}
            </div>
          )}
          <div className="knopfzeile" aria-label="Schnellwahl">
            {[-90, -15, 15, 90].map((g) => (
              <button key={g} type="button" data-testid={`dreh-schnell-${g}`} onClick={() => schnell(g)}>
                {g > 0 ? `+${g}°` : `${g}°`}
              </button>
            ))}
          </div>
          <p className="leise">
            Reihenfolge: erst X, dann Y, dann Z um die festen Achsen. Positiv dreht nach der Rechte-Hand-Regel (um Z gegen den Uhrzeigersinn von oben). Drehpunkt: {pivot.map(kurz).join(" / ")} mm.
          </p>
        </li>
      </ol>
      <div className="knopfzeile">
        <button type="button" className="haupt" data-testid="dreh-anwenden" disabled={!wirkt} onClick={bestaetigen}>
          Drehen
        </button>
        <button type="button" data-testid="dreh-abbrechen" onClick={() => onEntwurf(null)}>
          Abbrechen
        </button>
        <button
          type="button"
          data-testid="dreh-zuruecksetzen"
          title="Entfernt die Drehung (Rückgängig stellt sie wieder her)"
          onClick={() => {
            onAnwenden(drehungZuruecksetzen(teil, ziel));
            onEntwurf(null);
          }}
        >
          Zurücksetzen
        </button>
      </div>
      {!wirkt && <p className="leise" data-testid="dreh-hinweis">Winkel eingeben oder am Ring in der 3D-Ansicht ziehen. Vorschau und Export zeigen dieselbe Geometrie.</p>}

      <details>
        <summary>Verschieben (global, nach der Drehung)</summary>
        <div className="dreh-felder">
          {(["x", "y", "z"] as const).map((a, i) => (
            <WertFeld key={a} label={a.toUpperCase()} einheit="mm" testid={`dreh-versatz-${a}`} wert={versatz[i]} onChange={(v) => setVersatz(versatz.map((c, k) => (k === i ? v : c)) as Vek)} />
          ))}
        </div>
        <button
          type="button"
          data-testid="dreh-versatz-setzen"
          onClick={() => {
            onAnwenden(versatzSetzen(teil, ziel, versatz));
            onEntwurf(null);
          }}
        >
          Versatz setzen
        </button>
      </details>
    </div>
  );
}

function kanteVon(k: Kante): { p: Vek; r: Vek } {
  return { p: [(k.p[0] + k.q[0]) / 2, (k.p[1] + k.q[1]) / 2, (k.p[2] + k.q[2]) / 2], r: [k.q[0] - k.p[0], k.q[1] - k.p[1], k.q[2] - k.p[2]] };
}
