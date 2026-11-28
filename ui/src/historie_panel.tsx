import { formAnzeigename, type Eigenteil } from "./zeichnen";

interface HistoriePanelProps {
  teil: Eigenteil;
  auswahlForm: number | null;
  aktivesSeitenlochIdx: number | null;
  aktiveSkizzeId: string | null;
  aktiveKantenOpId: string | null;
  kantenFehlerText?: string;
  onFormWaehlen: (idx: number) => void;
  onFormToggleAktiv: (idx: number) => void;
  onFormLoeschen: (idx: number) => void;
  onSkizzeOeffnen: (skizzeId: string) => void;
  onSkizzeToggleAktiv?: (skizzeId: string) => void;
  onSkizzeLoeschen: (skizzeId: string) => void;
  onSeitenlochOeffnen: (idx: number) => void;
  onSeitenlochToggleAktiv: (idx: number) => void;
  onSeitenlochLoeschen: (idx: number) => void;
  onKantenOpOeffnen: (opId: string) => void;
  onKantenOpToggleAktiv: (opId: string) => void;
  onKantenOpLoeschen: (opId: string) => void;
}

export function HistoriePanel({
  teil,
  auswahlForm,
  aktivesSeitenlochIdx,
  aktiveSkizzeId,
  aktiveKantenOpId,
  kantenFehlerText,
  onFormWaehlen,
  onFormToggleAktiv,
  onFormLoeschen,
  onSkizzeOeffnen,
  onSkizzeToggleAktiv,
  onSkizzeLoeschen,
  onSeitenlochOeffnen,
  onSeitenlochToggleAktiv,
  onSeitenlochLoeschen,
  onKantenOpOeffnen,
  onKantenOpToggleAktiv,
  onKantenOpLoeschen,
}: HistoriePanelProps) {
  const skizzen = teil.skizzen ?? [];
  const seitenloecher = teil.seitenloecher ?? [];
  const kantenOps = teil.kanten_ops ?? [];
  const hatEintraege = teil.formen.length > 0 || skizzen.length > 0 || seitenloecher.length > 0 || kantenOps.length > 0;

  return (
    <div className="prop-gruppe" data-testid="historie-panel" style={{ marginTop: 8 }}>
      <p className="prop-titel">Konstruktionshistorie ({teil.name})</p>
      {!hatEintraege && <p className="hinweis">Noch keine Bearbeitungsschritte.</p>}
      <ul className="historieliste" data-testid="historie-liste" style={{ listStyle: "none", padding: 0, margin: 0, maxHeight: 210, overflowY: "auto" }}>
        {teil.formen.map((f, i) => {
          const aktiv = f.aktiv !== false;
          const istBasis = i === 0 && !f.loch && f.typ === "rechteck";
          return (
            <li key={f.fid ?? `f_${i}`} className={auswahlForm === i ? "aktiv" : undefined} style={{ opacity: aktiv ? 1 : 0.55 }}>
              <button
                type="button"
                className="form-waehl"
                data-testid={`historie-form-${i}`}
                onClick={() => onFormWaehlen(i)}
                title="Schritt auswählen und Maße bearbeiten"
              >
                {istBasis ? "Grundkörper: " : ""}
                {formAnzeigename(f, i, teil.formen)}
                {!aktiv ? " (aus)" : ""}
              </button>
              <span className="knopfzeile" style={{ gap: 2 }}>
                <button
                  type="button"
                  className="mini-knopf"
                  data-testid={`historie-form-toggle-${i}`}
                  title={aktiv ? "Deaktivieren" : "Aktivieren"}
                  onClick={() => onFormToggleAktiv(i)}
                >
                  {aktiv ? "An" : "Aus"}
                </button>
                <button
                  type="button"
                  className="mini-knopf"
                  data-testid={`historie-form-del-${i}`}
                  title="Schritt löschen"
                  onClick={() => onFormLoeschen(i)}
                >
                  ×
                </button>
              </span>
            </li>
          );
        })}

        {skizzen.map((sk, idx) => {
          const aktiv = sk.aktiv !== false;
          return (
          <li key={sk.id} className={aktiveSkizzeId === sk.id ? "aktiv" : undefined} style={{ opacity: aktiv ? 1 : 0.55 }}>
            <button
              type="button"
              className="form-waehl"
              data-testid={`historie-skizze-${idx}`}
              onClick={() => onSkizzeOeffnen(sk.id)}
              title="Skizze zum Bearbeiten öffnen"
            >
              {sk.name || `Skizze ${idx + 1}`} ({sk.flaeche}){!aktiv ? " (aus)" : ""}
            </button>
            <span className="knopfzeile" style={{ gap: 2 }}>
              {onSkizzeToggleAktiv && (
                <button
                  type="button"
                  className="mini-knopf"
                  data-testid={`historie-skizze-toggle-${idx}`}
                  title={aktiv ? "Deaktivieren" : "Aktivieren"}
                  onClick={() => onSkizzeToggleAktiv(sk.id)}
                >
                  {aktiv ? "An" : "Aus"}
                </button>
              )}
              <button
                type="button"
                className="mini-knopf"
                data-testid={`historie-skizze-del-${idx}`}
                title="Skizze und erzeugte Formen löschen"
                onClick={() => onSkizzeLoeschen(sk.id)}
              >
                ×
              </button>
            </span>
          </li>
          );
        })}

        {seitenloecher.map((sl, idx) => {
          const aktiv = sl.aktiv !== false;
          const titel = sl.operation === "aufbauen" ? "Seitenaufbau" : sl.art === "rund" ? "Seitenbohrung" : "Tasche";
          return (
            <li key={`sl_${idx}`} className={aktivesSeitenlochIdx === idx ? "aktiv" : undefined} style={{ opacity: aktiv ? 1 : 0.55 }}>
              <button
                type="button"
                className="form-waehl"
                data-testid={`historie-seite-${idx}`}
                onClick={() => onSeitenlochOeffnen(idx)}
                title="Flächen-Operation direkt bearbeiten"
              >
                {titel} {idx + 1} ({sl.seite})
                {!aktiv ? " (aus)" : ""}
              </button>
              <span className="knopfzeile" style={{ gap: 2 }}>
                <button
                  type="button"
                  className="mini-knopf"
                  data-testid={`historie-seite-toggle-${idx}`}
                  title={aktiv ? "Deaktivieren" : "Aktivieren"}
                  onClick={() => onSeitenlochToggleAktiv(idx)}
                >
                  {aktiv ? "An" : "Aus"}
                </button>
                <button
                  type="button"
                  className="mini-knopf"
                  data-testid={`historie-seite-del-${idx}`}
                  title="Schritt löschen"
                  onClick={() => onSeitenlochLoeschen(idx)}
                >
                  ×
                </button>
              </span>
            </li>
          );
        })}

        {kantenOps.map((kop, idx) => {
          const titel = kop.name || `${kop.art === "rund" ? "Verrundung" : "Fase"} ${idx + 1}`;
          const hatFehler = Boolean(kop.aktiv && kantenFehlerText && kantenFehlerText.includes(titel));
          return (
            <li key={kop.id} className={aktiveKantenOpId === kop.id ? "aktiv" : undefined} style={{ opacity: kop.aktiv ? 1 : 0.55 }}>
              <button
                type="button"
                className="form-waehl"
                data-testid={`historie-kante-${idx}`}
                onClick={() => onKantenOpOeffnen(kop.id)}
                title={hatFehler ? kantenFehlerText : "Kantenbearbeitung ändern"}
                style={hatFehler ? { color: "#dc2626", fontWeight: 600 } : undefined}
              >
                {titel} ({kop.wert_mm} mm, {kop.kanten.length}K)
                {!kop.aktiv ? " (aus)" : hatFehler ? " !" : ""}
              </button>
              <span className="knopfzeile" style={{ gap: 2 }}>
                <button
                  type="button"
                  className="mini-knopf"
                  data-testid={`historie-kante-toggle-${idx}`}
                  title={kop.aktiv ? "Deaktivieren" : "Aktivieren"}
                  onClick={() => onKantenOpToggleAktiv(kop.id)}
                >
                  {kop.aktiv ? "An" : "Aus"}
                </button>
                <button
                  type="button"
                  className="mini-knopf"
                  data-testid={`historie-kante-del-${idx}`}
                  title="Kantenbearbeitung löschen"
                  onClick={() => onKantenOpLoeschen(kop.id)}
                >
                  ×
                </button>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
