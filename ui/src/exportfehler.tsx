import { useState } from "react";
import { api, dateiUrl } from "./api";

export interface ExportDatei {
  id: string;
  stl?: string;
  threemf?: string;
  step?: string;
  fcstd?: string;
  ok?: boolean;
}

/** Kurze Fehlermeldung im Arbeitsfluss, vollständige Diagnose auf Wunsch. */
export function ExportFehler({ fehler }: { fehler?: string[] }) {
  const texte = fehler?.length ? fehler : ["Die Prüfung ist fehlgeschlagen."];
  return <div className="alarm" role="alert" data-testid="export-fehler">
    <strong>Nicht exportiert.</strong>
    <p>{texte[0].split("\n")[0]}</p>
    <details><summary>Technische Details</summary><pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{texte.join("\n\n")}</pre></details>
  </div>;
}

/** Einheitliche Exportdatei-Liste (STL, 3MF, STEP, FCStd + Bambu Studio) für die Spezialgeneratoren. */
export function ExportDateienListe({ dateien, testid }: { dateien: ExportDatei[]; testid: string }) {
  const [bambuHinweis, setBambuHinweis] = useState("");
  async function oeffneBambu(pfad: string) {
    setBambuHinweis("");
    try {
      const r = await api<{ ok: boolean; fehler?: string }>("open_bambu", { path: pfad });
      setBambuHinweis(r.ok ? "Bambu Studio wird gestartet …" : r.fehler || "Bambu Studio konnte nicht geöffnet werden.");
    } catch (e) {
      setBambuHinweis((e as Error).message);
    }
  }
  return (
    <>
      <ul className="dateien" data-testid={testid}>
        {dateien.map((datei) => (
          <li key={datei.id}>
            {datei.id}
            {datei.stl && (
              <>
                {" "}
                <a href={dateiUrl(datei.stl)}>STL</a>
              </>
            )}
            {datei.threemf && (
              <>
                {" "}
                <a href={dateiUrl(datei.threemf)}>3MF</a>
              </>
            )}
            {datei.step && (
              <>
                {" "}
                <a href={dateiUrl(datei.step)}>STEP</a>
              </>
            )}
            {datei.fcstd && (
              <>
                {" "}
                <a href={dateiUrl(datei.fcstd)}>FCStd</a>
              </>
            )}
            {(datei.threemf || datei.stl) && (
              <>
                {" "}
                <button
                  type="button"
                  className="primaer"
                  data-testid="bambu-oeffnen"
                  style={{ padding: "0.25rem 0.7rem", fontSize: "0.86rem" }}
                  onClick={() => oeffneBambu((datei.threemf || datei.stl)!)}
                >
                  In Bambu Studio öffnen
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      {bambuHinweis && <p className="hinweis" data-testid="bambu-hinweis">{bambuHinweis}</p>}
    </>
  );
}
