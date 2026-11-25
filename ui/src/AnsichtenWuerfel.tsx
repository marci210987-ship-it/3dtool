export type WuerfelBlick = "iso" | "oben" | "vorne" | "hinten" | "links" | "rechts";

/**
 * Interaktiver grafischer 3D-Ansichtenwürfel (isometrisches SVG-Overlay)
 * zum direkten Drehen der Kamera auf Oben, Vorne, Rechts, Hinten, Links oder Schräg.
 */
export function AnsichtenWuerfel({ onBlick }: { onBlick: (blick: WuerfelBlick) => void }) {
  return (
    <div className="viewcube-wrap" data-testid="ansichten-wuerfel" aria-label="3D-Ansichtenwürfel">
      <svg viewBox="0 0 110 112" className="viewcube-svg">
        {/* Oben */}
        <polygon
          points="55,14 91,34 55,54 19,34"
          className="viewcube-face viewcube-top"
          onClick={() => onBlick("oben")}
        >
          <title>Ansicht von oben</title>
        </polygon>
        <text x="55" y="38" className="viewcube-label" pointerEvents="none">Oben</text>

        {/* Vorne (links-unten im Iso-Würfel) */}
        <polygon
          points="19,34 55,54 55,94 19,74"
          className="viewcube-face viewcube-front"
          onClick={() => onBlick("vorne")}
        >
          <title>Ansicht von vorne</title>
        </polygon>
        <text x="37" y="66" className="viewcube-label" pointerEvents="none">Vorne</text>

        {/* Rechts (rechts-unten im Iso-Würfel) */}
        <polygon
          points="55,54 91,34 91,74 55,94"
          className="viewcube-face viewcube-right"
          onClick={() => onBlick("rechts")}
        >
          <title>Ansicht von rechts</title>
        </polygon>
        <text x="73" y="66" className="viewcube-label" pointerEvents="none">Rechts</text>

        {/* Iso-Ecke */}
        <circle
          cx="55"
          cy="54"
          r="6"
          className="viewcube-iso"
          onClick={() => onBlick("iso")}
        >
          <title>Schräge Standardansicht</title>
        </circle>
      </svg>
      <div className="viewcube-sub">
        <button type="button" onClick={() => onBlick("links")} title="Ansicht von links">Links</button>
        <button type="button" onClick={() => onBlick("hinten")} title="Ansicht von hinten">Hinten</button>
        <button type="button" onClick={() => onBlick("iso")} title="Schräg (Standard)">Schräg</button>
      </div>
    </div>
  );
}
