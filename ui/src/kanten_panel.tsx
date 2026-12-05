import { formatMm } from "./masspruefung";
import type { KantenOperation, KantenSignatur } from "./zeichnen";

interface KantenPanelProps {
  gewaehlteKanten: KantenSignatur[];
  art: "rund" | "fase";
  wertText: string;
  aktiv: boolean;
  bearbeiteOp: KantenOperation | null;
  fehler?: string | null;
  validierungAusstehend?: boolean;
  onArtChange: (art: "rund" | "fase") => void;
  onWertChange: (text: string) => void;
  onAktivChange: (aktiv: boolean) => void;
  onKantenLeeren: () => void;
  onKanteEntfernen: (id: string) => void;
  onBestaetigen: () => void;
  onAbbrechen: () => void;
  onLoeschen?: () => void;
}

export function KantenPanel({
  gewaehlteKanten,
  art,
  wertText,
  aktiv,
  bearbeiteOp,
  fehler,
  validierungAusstehend = false,
  onArtChange,
  onWertChange,
  onAktivChange,
  onKantenLeeren,
  onKanteEntfernen,
  onBestaetigen,
  onAbbrechen,
  onLoeschen,
}: KantenPanelProps) {
  const wert = Number(wertText.replace(",", "."));
  const kannBestaetigen = gewaehlteKanten.length > 0 && Number.isFinite(wert) && wert > 0 && !fehler && !validierungAusstehend;

  return (
    <div className="werkzeug-panel" data-testid="kanten-panel">
      <h3>{bearbeiteOp ? `${bearbeiteOp.name || "Kantenbearbeitung"} ändern` : "Kanten verrunden / fasen"}</h3>
      <p className="hinweis" style={{ margin: "4px 0 8px" }}>
        Klicke im 3D-Modell eine oder mehrere Kanten an. Escape hebt die Auswahl auf.
      </p>

      <div className="knopfzeile" style={{ marginBottom: 8 }}>
        <button
          type="button"
          className={art === "rund" ? "mini-knopf aktiv" : "mini-knopf"}
          data-testid="kanten-art-rund"
          onClick={() => onArtChange("rund")}
        >
          Verrunden
        </button>
        <button
          type="button"
          className={art === "fase" ? "mini-knopf aktiv" : "mini-knopf"}
          data-testid="kanten-art-fase"
          onClick={() => onArtChange("fase")}
        >
          Fase
        </button>
      </div>

      <div className="formular-kompakt">
        <label>
          {art === "rund" ? "Radius (mm)" : "Fasenmaß (mm)"}
          <input
            data-testid="kanten-wert"
            inputMode="decimal"
            value={wertText}
            onChange={(e) => onWertChange(e.target.value)}
            placeholder="z. B. 2"
          />
        </label>
        {bearbeiteOp && (
          <label className="schalter" style={{ alignSelf: "end", marginBottom: 4 }}>
            <input
              type="checkbox"
              data-testid="kanten-aktiv"
              checked={aktiv}
              onChange={(e) => onAktivChange(e.target.checked)}
            />
            <span>Schritt aktiv</span>
          </label>
        )}
      </div>

      <div style={{ margin: "8px 0" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <strong data-testid="kanten-auswahl-anzahl">
            {gewaehlteKanten.length} {gewaehlteKanten.length === 1 ? "Kante" : "Kanten"} gewählt
          </strong>
          {gewaehlteKanten.length > 0 && (
            <button type="button" className="mini-knopf" data-testid="kanten-auswahl-leeren" onClick={onKantenLeeren}>
              Auswahl leeren
            </button>
          )}
        </div>
        {gewaehlteKanten.length > 0 && (
          <ul className="kantenliste" data-testid="kanten-auswahl-liste" style={{ listStyle: "none", padding: 0, margin: "4px 0 0", maxHeight: 110, overflowY: "auto" }}>
            {gewaehlteKanten.map((k, idx) => (
              <li key={k.id}>
                <span>
                  Kante {idx + 1}: {k.typ ?? "gerade"}
                  {k.laenge ? ` (${formatMm(k.laenge, 1)} mm)` : ""}
                </span>
                <button type="button" className="mini-knopf" title="Kante abwählen" onClick={() => onKanteEntfernen(k.id)}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {fehler && (
        <p className="fehler-hinweis" data-testid="kanten-fehler" role="alert">
          {fehler}
        </p>
      )}
      {!fehler && validierungAusstehend && gewaehlteKanten.length > 0 && (
        <p className="hinweis" data-testid="kanten-prueft">
          Geometrie wird geprüft …
        </p>
      )}

      <div className="knopfzeile" style={{ marginTop: 8 }}>
        <button
          type="button"
          className="primaer"
          data-testid="kanten-bestaetigen"
          disabled={!kannBestaetigen}
          onClick={onBestaetigen}
        >
          {bearbeiteOp ? "Änderung übernehmen" : "Bestätigen"}
        </button>
        <button type="button" className="mini-knopf" data-testid="kanten-abbrechen" onClick={onAbbrechen}>
          Abbrechen
        </button>
        {bearbeiteOp && onLoeschen && (
          <button type="button" className="mini-knopf" data-testid="kanten-loeschen" onClick={onLoeschen}>
            Löschen
          </button>
        )}
      </div>
    </div>
  );
}
