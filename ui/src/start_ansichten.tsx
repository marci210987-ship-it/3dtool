import { useState, type ReactNode } from "react";
import { api, dateiUrl, type Schublade } from "./api";
import { ExportFehler } from "./exportfehler";
import { IconOeffnen, IconQuader } from "./icons";
import type { Box } from "./layout";
import { Vorschau } from "./preview";
import { BEREICHE, type Ergebnis, type Plan } from "./projekt_mapper";

export function Start({
  recent,
  onNeu,
  onOeffnen,
  onDateiOeffnen,
  onBereich,
}: {
  recent: Array<{ pfad: string; name: string }>;
  onNeu: () => void;
  onOeffnen: (pfad: string) => void;
  onDateiOeffnen?: (file: File) => void;
  onBereich: (id: string) => void;
}) {
  const haupt = BEREICHE.find((b) => b.id === "zeichnen");
  const spezial = BEREICHE.filter((b) => b.id !== "zeichnen");
  return (
    <main className="startseite">
      <h1>CAD Studio</h1>
      <p className="leise start-sub">Parametrische Bauteile für den 3D-Druck konstruieren · Maße in Millimeter</p>
      {haupt && (
        <div className="start-hero">
          <div>
            <h2>{haupt.titel} (CAD-Workbench)</h2>
            <p className="leise">Grundkörper per Maß anlegen, direkt in 3D &amp; 2D konstruieren, Bohrungen und Lochkreise platzieren und als 3MF / STL / STEP exportieren.</p>
          </div>
          <div className="knopfzeile">
            <button type="button" className="primaer" data-testid="neues-bauteil" onClick={() => onBereich("zeichnen")}>
              <IconQuader size={16} /> Neues Bauteil
            </button>
            {onDateiOeffnen && (
              <label className="knopf-datei" data-testid="start-oeffnen-label">
                <IconOeffnen size={16} /> Projekt öffnen
                <input
                  type="file"
                  data-testid="start-oeffnen"
                  accept="application/json,.json,.cadstudio.json"
                  style={{ display: "none" }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onDateiOeffnen(f);
                    e.target.value = "";
                  }}
                />
              </label>
            )}
          </div>
        </div>
      )}

      <section aria-label="Projektverwaltung">
        <h2>Zuletzt geöffnete Projekte</h2>
        {recent.length === 0 && <p className="leise">Noch keine Projekte auf diesem Rechner.</p>}
        <ul className="recent" data-testid="recent-liste">
          {recent.map((eintrag) => {
            const dateiName = eintrag.pfad.split(/[/\\]/).pop() || eintrag.pfad;
            const titel = eintrag.name?.trim() || dateiName.replace(/\.(cadstudio\.)?json$/i, "");
            return (
              <li key={eintrag.pfad}>
                <button type="button" title={eintrag.pfad} onClick={() => onOeffnen(eintrag.pfad)}>
                  <strong>{titel}</strong>
                  <small>{dateiName}</small>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-label="Spezialgeneratoren" style={{ marginTop: "1.4rem" }}>
        <h2>Spezialgeneratoren</h2>
        <div className="kacheln">
          {spezial.map((bereich) => (
            <button
              key={bereich.id}
              type="button"
              data-testid={bereich.id === "schublade" ? "neue-schublade" : `bereich-${bereich.id}`}
              className={bereich.bereit ? "kachel" : "kachel vorbereitung"}
              disabled={!bereich.bereit}
              onClick={() => (bereich.id === "schublade" ? onNeu() : onBereich(bereich.id))}
            >
              <strong>{bereich.titel}</strong>
              <span>{bereich.text}</span>
              {!bereich.bereit && <em>in Vorbereitung</em>}
            </button>
          ))}
        </div>
      </section>
    </main>
  );
}

export function Einstellungen({
  profile,
  werte,
  freecad,
  onChange,
  onSave,
  onPruefen,
}: {
  profile: ReactNode;
  werte: Record<string, unknown>;
  freecad: Record<string, unknown> | null;
  onChange: (werte: Record<string, unknown>) => void;
  onSave: () => void;
  onPruefen: () => void;
}) {
  function set(key: string, value: unknown) {
    onChange({ ...werte, [key]: value });
  }
  const hinweis = String(freecad?.hinweis || "");
  return (
    <main>
      <h1>Einstellungen</h1>
      {profile}
      <div className="formular">
        <label>
          Pfad zu FreeCADCmd
          <input value={String(werte.freecad_pfad || "")} onChange={(e) => set("freecad_pfad", e.target.value)} placeholder="C:\Program Files\FreeCAD 1.1\bin\FreeCADCmd.exe" />
        </label>
        <label>
          Material
          <select value={String(werte.material || "PLA")} onChange={(e) => set("material", e.target.value)}>
            <option>PLA</option>
            <option>PETG</option>
            <option>ABS</option>
          </select>
        </label>
        <label>
          Standard-Spiel zur Wand (mm)
          <input value={String(werte.schubladenspiel_mm ?? 1)} onChange={(e) => set("schubladenspiel_mm", Number(e.target.value.replace(",", ".")))} />
        </label>
        <label>
          Standard-Verbinder-Spiel (mm)
          <input value={String(werte.verbinder_spiel_mm ?? 0.2)} onChange={(e) => set("verbinder_spiel_mm", Number(e.target.value.replace(",", ".")))} />
        </label>
        <label>
          Wandstärke (mm)
          <input value={String(werte.wandstaerke_mm ?? 1.2)} onChange={(e) => set("wandstaerke_mm", Number(e.target.value.replace(",", ".")))} />
        </label>
        <label>
          Nutzbare Höhe, Vorschlag (mm)
          <input value={String(werte.nutzhoehe_mm ?? 80)} onChange={(e) => set("nutzhoehe_mm", Number(e.target.value.replace(",", ".")))} />
        </label>
      </div>
      <p className="hinweis">Bauraum des Bambu Lab P2S: 256 × 256 × 256 mm. FreeCAD 1.1 wird getrennt installiert und nicht mitgeliefert (LGPL).</p>
      <div className="knopfzeile">
        <button type="button" onClick={onPruefen}>
          FreeCAD suchen
        </button>
        <button type="button" className="primaer" onClick={onSave}>
          Speichern
        </button>
      </div>
      {hinweis && <p className={freecad?.geeignet ? "meldung" : "alarm"}>{hinweis}</p>}
    </main>
  );
}

export function ErgebnisAnsicht({
  ergebnis,
  schublade,
  boxen,
  plan,
}: {
  ergebnis: Ergebnis;
  schublade: Schublade;
  boxen: Box[];
  plan: Plan | null;
}) {
  const [bambuHinweis, setBambuHinweis] = useState("");
  if (!ergebnis.ok) {
    return <ExportFehler fehler={ergebnis.fehler} />;
  }
  const dateien = (ergebnis.teile || []).flatMap((teil) =>
    (teil.dateien || []).map((d) => ({ ...d, platz: d.platz })),
  );
  async function oeffneBambu(pfad: string) {
    setBambuHinweis("");
    try {
      const r = await api("open_bambu", { path: pfad });
      setBambuHinweis(r.ok ? "Bambu Studio wird gestartet …" : r.fehler || "Bambu Studio konnte nicht geöffnet werden.");
    } catch (e) {
      setBambuHinweis((e as Error).message);
    }
  }
  return (
    <div data-testid="export-erfolg">
      <p className="erfolg">Alle Teile sind erzeugt. Dateien sind vorhanden, die Netze sind geschlossen und die FCStd-Dateien enthalten einen gültigen Körper.</p>
      {plan && (
        <Vorschau
          breite={schublade.innenbreite_mm}
          tiefe={schublade.innentiefe_mm}
          boxen={boxen}
          ursprungX={plan.ursprung_x_mm}
          ursprungY={plan.ursprung_y_mm}
          plattenhoehe={plan.plattenhoehe_mm}
          dateien={dateien as never}
        />
      )}
      <ul className="dateien">
        {ergebnis.gesamt_3mf && (
          <li data-testid="gesamt-3mf">
            <strong>Gesamtes Projekt (getrennte 3MF-Objekte)</strong>{" "}
            <a href={dateiUrl(ergebnis.gesamt_3mf)}>3MF (Alle Bauteile)</a>{" "}
            <button type="button" className="primaer" data-testid="bambu-oeffnen-projekt" style={{ padding: "0.25rem 0.7rem", fontSize: "0.86rem" }} onClick={() => oeffneBambu(ergebnis.gesamt_3mf!)}>
              Projekt in Bambu Studio öffnen
            </button>
          </li>
        )}
        {ergebnis.stueckliste && (
          <li>
            <a href={dateiUrl(ergebnis.stueckliste)}>Stückliste</a>
          </li>
        )}
        {ergebnis.montage?.html && (
          <li>
            <a href={dateiUrl(ergebnis.montage.html)}>Montageübersicht (HTML)</a>
          </li>
        )}
        {ergebnis.montage?.pdf && (
          <li>
            <a href={dateiUrl(ergebnis.montage.pdf)}>Montageübersicht (PDF)</a>
          </li>
        )}
        {ergebnis.montage?.png && (
          <li>
            <a href={dateiUrl(ergebnis.montage.png)}>Montageübersicht (PNG)</a>
          </li>
        )}
        {dateien.map((d) => (
          <li key={d.id}>
            {d.id}
            {d.stl && (
              <>
                {" "}
                <a href={dateiUrl(d.stl)}>STL</a>
              </>
            )}
            {d.threemf && (
              <>
                {" "}
                <a href={dateiUrl(d.threemf)}>3MF</a>
              </>
            )}
            {d.step && (
              <>
                {" "}
                <a href={dateiUrl(d.step)}>STEP</a>
              </>
            )}
            {d.fcstd && (
              <>
                {" "}
                <a href={dateiUrl(d.fcstd)}>FCStd</a>
              </>
            )}
            {(d.threemf || d.stl) && (
              <>
                {" "}
                <button type="button" className="primaer" data-testid="bambu-oeffnen" style={{ padding: "0.25rem 0.7rem", fontSize: "0.86rem" }} onClick={() => oeffneBambu((d.threemf || d.stl)!)}>
                  In Bambu Studio öffnen
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      {bambuHinweis && <p className="hinweis" data-testid="bambu-hinweis">{bambuHinweis}</p>}
      {(ergebnis.hinweise || []).map((h) => (
        <p key={h} className="leise">
          {h}
        </p>
      ))}
    </div>
  );
}
