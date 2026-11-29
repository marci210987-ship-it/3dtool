import { useEffect, useMemo, useState } from "react";
import { abstandLesen, artName, ausrichtVorschlag, teileAusrichten, vorschauAusrichten, type AusrichtVorschau } from "./ausrichten_kern";
import type { BauteilAusrichtung, Eigenteil } from "./zeichnen";

const WAHL: Array<{ art: BauteilAusrichtung; testid: string; titel: string }> = [
  { art: "links", testid: "ausrichten-links", titel: "Links bündig" },
  { art: "mitte_x", testid: "ausrichten-mitte-x", titel: "Mittig X" },
  { art: "rechts", testid: "ausrichten-rechts", titel: "Rechts bündig" },
  { art: "vorne", testid: "ausrichten-vorne", titel: "Vorne bündig" },
  { art: "mitte_y", testid: "ausrichten-mitte-y", titel: "Mittig Y" },
  { art: "hinten", testid: "ausrichten-hinten", titel: "Hinten bündig" },
  { art: "unten_z", testid: "ausrichten-unten-z", titel: "Unten bündig" },
  { art: "mitte_z", testid: "ausrichten-mitte-z", titel: "Mittig Z" },
  { art: "oben_z", testid: "ausrichten-oben-z", titel: "Oben bündig" },
  { art: "aufsetzen_z", testid: "ausrichten-aufsetzen-z", titel: "Aufsetzen (Z)" },
];

const ABSTAND: Array<{ art: BauteilAusrichtung; testid: string; titel: string }> = [
  { art: "abstand_x", testid: "ausrichten-abstand-x", titel: "Abstand X" },
  { art: "abstand_y", testid: "ausrichten-abstand-y", titel: "Abstand Y" },
  { art: "abstand_z", testid: "ausrichten-abstand-z", titel: "Abstand Z" },
  { art: "buendig", testid: "ausrichten-buendig", titel: "Flächen bündig" },
];

/**
 * Eine Ausrichtung, eine Vorschau, ein Knopf „Ausrichten“.
 * Die einzelnen Lagen bleiben direkt anklickbar; die Vorschau zeigt die Lage,
 * bevor sie angewendet wird. Anwenden ersetzt die Teileliste genau einmal.
 */
export function AusrichtenPanel({
  teile,
  referenzId,
  zielIds,
  abstandText,
  onAbstand,
  onReferenzTauschen,
  onAnwenden,
  onVorschau,
}: {
  teile: Eigenteil[];
  referenzId: string;
  zielIds: string[];
  abstandText: string;
  onAbstand: (text: string) => void;
  onReferenzTauschen?: () => void;
  onAnwenden: (teile: Eigenteil[]) => void;
  onVorschau?: (werte: AusrichtVorschau[]) => void;
}) {
  const [hover, setHover] = useState<BauteilAusrichtung | null>(null);
  const basis = teile.find((t) => t.id === referenzId);
  const ziele = useMemo(() => zielIds
    .map((id) => teile.find((t) => t.id === id))
    .filter((t): t is Eigenteil => t !== undefined && t.id !== referenzId), [teile, zielIds, referenzId]);
  const abstand = abstandLesen(abstandText);
  const vorschlag = basis && ziele[0] ? ausrichtVorschlag(basis, ziele[0], abstand) : null;
  const art = hover ?? vorschlag?.art ?? "buendig";
  const vorschauen = useMemo(() => basis && hover ? ziele.map((ziel) => vorschauAusrichten(basis, ziel, hover, abstand)) : [], [basis, ziele, hover, abstand]);
  useEffect(() => {
    onVorschau?.(vorschauen);
    return () => { onVorschau?.([]); };
  }, [onVorschau, vorschauen]);
  if (!basis || ziele.length === 0) return null;
  const beschreibungen = hover ? vorschauen : ziele.map((ziel) => vorschauAusrichten(basis, ziel, art, abstand));
  const bewegung = beschreibungen.some((v) => Math.hypot(...v.verschiebung) > 1e-6);
  const stl = Boolean(basis.mesh_stl || ziele.some((z) => z.mesh_stl));

  function anwenden(gewaehlt: BauteilAusrichtung) {
    setHover(null);
    onAnwenden(teileAusrichten(teile, referenzId, ziele.map((z) => z.id), gewaehlt, abstand).teile);
  }

  return (
    <div className="prop-gruppe" data-testid="bauteile-ausrichten-panel" onMouseLeave={() => setHover(null)}>
      <p className="prop-titel">Ausrichten</p>
      <p className="leise" style={{ gridColumn: "1 / -1", margin: 0 }}>
        Referenz (fest): <strong data-testid="ausrichten-referenz-name">{basis.name}</strong>
        {" · "}Bewegt: <strong>{ziele.map((z) => z.name).join(", ")}</strong>
      </p>
      {onReferenzTauschen && (
        <div className="knopfzeile" style={{ gridColumn: "1 / -1" }}>
          <button type="button" className="mini-knopf" data-testid="ausrichten-referenz-tauschen" onClick={onReferenzTauschen}>
            Referenz tauschen
          </button>
        </div>
      )}
      <div className="knopfzeile" style={{ gridColumn: "1 / -1" }}>
        <button
          type="button"
          className="primaer"
          data-testid="ausrichten-uebernehmen"
          disabled={!bewegung}
          onClick={() => anwenden(art)}
        >
          Ausrichten
        </button>
      </div>
      <div className="knopfzeile" style={{ gridColumn: "1 / -1" }}>
        {WAHL.map((eintrag) => (
          <button
            key={eintrag.art}
            type="button"
            data-testid={eintrag.testid}
            aria-pressed={art === eintrag.art}
            onMouseEnter={() => setHover(eintrag.art)}
            onFocus={() => setHover(eintrag.art)}
            onClick={() => anwenden(eintrag.art)}
          >
            {eintrag.titel}
          </button>
        ))}
      </div>
      <label style={{ gridColumn: "1 / -1" }}>
        Abstand (mm)
        <input data-testid="ausrichten-abstand" inputMode="decimal" value={abstandText} onChange={(e) => onAbstand(e.target.value)} />
      </label>
      <div className="knopfzeile" style={{ gridColumn: "1 / -1" }}>
        {ABSTAND.map((eintrag) => (
          <button
            key={eintrag.art}
            type="button"
            data-testid={eintrag.testid}
            aria-pressed={art === eintrag.art}
            onMouseEnter={() => setHover(eintrag.art)}
            onFocus={() => setHover(eintrag.art)}
            onClick={() => anwenden(eintrag.art)}
          >
            {eintrag.titel}
          </button>
        ))}
      </div>
      <p className="hinweis" data-testid="ausrichten-vorschau" aria-live="polite" style={{ gridColumn: "1 / -1", margin: 0 }}>
        {beschreibungen.map((v) => v.text).join(" ")}
        {vorschlag && !hover ? ` Vorschlag: ${artName(vorschlag.art)}.` : ""}
      </p>
      {stl && (
        <p className="leise" style={{ gridColumn: "1 / -1", margin: 0 }}>
          Bei importierten STL-Modellen wird nur die Position geändert. Die Dreiecksgeometrie bleibt unverändert.
        </p>
      )}
    </div>
  );
}
