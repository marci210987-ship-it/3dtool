import { MASS_MIN_MM } from "./masspruefung";
import { useRef, useState } from "react";
import { Zahlfeld } from "./felder";
import {
  fangAufEbene,
  fangZieleDerFlaeche,
  konturAusEntwurf,
  kreisAusZug,
  rechteckAusZug,
  type FlaechenEntwurf,
  type FlaechenFeature,
  type PlanareFlaeche,
} from "./flaeche";
import type { FangHalt, Punkt } from "./zeichnen";

interface Props {
  flaeche: PlanareFlaeche | null;
  gebogen: string;
  zeichnet: boolean;
  entwurf: FlaechenEntwurf;
  fehler: string;
  features: FlaechenFeature[];
  onZeichnen: () => void;
  onKamera: () => void;
  onEntwurf: (neu: FlaechenEntwurf) => void;
  onBestaetigen: (entwurf: FlaechenEntwurf) => void;
  onAbbrechen: () => void;
  onFeatureLoeschen: (index: number) => void;
  fangAn: boolean;
  raster: number;
}

/** Skizze auf der gewählten ebenen Fläche: vorhandene Werkzeuge in den Flächenkoordinaten, Maße als Zahl. */
export function FlaecheDirektPanel({
  flaeche,
  gebogen,
  zeichnet,
  entwurf,
  fehler,
  features,
  onZeichnen,
  onKamera,
  onEntwurf,
  onBestaetigen,
  onAbbrechen,
  onFeatureLoeschen,
  fangAn,
  raster,
}: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const zug = useRef<{ a: Punkt } | null>(null);
  const halt = useRef<FangHalt>({});
  const [ziehen, setZiehen] = useState(false);

  const box = flaeche ? uvBox(flaeche.umriss.length ? flaeche.umriss : [[-20, -20], [20, 20]]) : null;

  function zuUv(e: React.PointerEvent): Punkt {
    const svg = svgRef.current;
    if (!svg || !box) return [0, 0];
    const m = svg.getScreenCTM?.();
    if (!m) return [0, 0];
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(m.inverse());
    const roh: Punkt = [p.x, -p.y];
    if (!fangAn || !flaeche) return roh;
    const gefangen = fangAufEbene(roh, fangZieleDerFlaeche(flaeche), Math.max(raster, (box.w + box.h) / 40), raster, halt.current);
    halt.current = gefangen.halt;
    return gefangen.punkt;
  }

  function setzen(teil: Partial<FlaechenEntwurf>) {
    onEntwurf({ ...entwurf, ...teil });
  }

  function runter(e: React.PointerEvent<SVGSVGElement>) {
    if (!zeichnet || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const p = zuUv(e);
    if (entwurf.werkzeug === "polygon") {
      const pts = entwurf.polygon;
      if (pts.length >= 3 && Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]) <= Math.max(1, raster)) {
        setzen({ polygonGeschlossen: true });
        return;
      }
      setzen({ polygon: [...pts, p], polygonGeschlossen: false });
      return;
    }
    svgRef.current?.setPointerCapture(e.pointerId);
    zug.current = { a: p };
    setZiehen(true);
  }

  function bewegt(e: React.PointerEvent<SVGSVGElement>) {
    if (!zug.current) return;
    const b = zuUv(e);
    const a = zug.current.a;
    if (entwurf.werkzeug === "kreis") setzen({ kreis: kreisAusZug(a, b) ?? entwurf.kreis });
    else setzen({ rechteck: rechteckAusZug(a, b) ?? entwurf.rechteck });
  }

  function hoch() {
    zug.current = null;
    setZiehen(false);
  }

  function anwenden(operation: "hinzufuegen" | "ausschneiden") {
    const neu: FlaechenEntwurf = {
      ...entwurf,
      operation,
      durchgehend: operation === "hinzufuegen" ? false : entwurf.durchgehend,
    };
    onEntwurf(neu);
    onBestaetigen(neu);
  }

  const kontur = konturAusEntwurf(entwurf);
  const masse = entwurf.werkzeug === "kreis" ? entwurf.kreis : entwurf.rechteck;

  return (
    <div className="werkzeug-panel" data-testid="flaeche-direkt-panel">
      <h3>Auf Fläche zeichnen</h3>
      {!flaeche && !gebogen && (
        <p className="hinweis" data-testid="flaeche-direkt-hinweis">
          Ebene Fläche im 3D-Modell anklicken. Die Zeichenfläche legt sich automatisch auf diese Fläche.
        </p>
      )}
      {gebogen && (
        <p className="hinweis" data-testid="flaeche-direkt-gebogen" style={{ color: "#b45309" }}>
          {gebogen}
        </p>
      )}
      {flaeche && !zeichnet && (
        <div className="aktionen">
          <button type="button" data-testid="flaeche-direkt-zeichnen" onClick={onZeichnen}>
            Auf Fläche zeichnen
          </button>
          <button type="button" data-testid="flaeche-direkt-kamera" onClick={onKamera}>
            Kamera senkrecht
          </button>
        </div>
      )}
      {flaeche && zeichnet && box && (
        <>
          <div className="werkzeug-wahl" role="group" aria-label="Kontur">
            {(
              [
                ["rechteck", "Rechteck"],
                ["kreis", "Kreis"],
                ["polygon", "Linien"],
              ] as const
            ).map(([id, titel]) => (
              <button
                key={id}
                type="button"
                className={entwurf.werkzeug === id ? "aktiv" : ""}
                data-testid={`flaeche-direkt-werkzeug-${id}`}
                onClick={() => setzen({ werkzeug: id })}
              >
                {titel}
              </button>
            ))}
          </div>
          <svg
            ref={svgRef}
            data-testid="flaeche-direkt-svg"
            viewBox={`${box.x0} ${-box.y1} ${box.w} ${box.h}`}
            style={{ width: "100%", height: 180, background: "var(--canvas-bg, #f8fafc)", border: "1px solid var(--linie, #cbd5e1)", touchAction: "none" }}
            onPointerDown={runter}
            onPointerMove={bewegt}
            onPointerUp={hoch}
            onPointerCancel={hoch}
          >
            <g transform="scale(1,-1)">
              {flaeche.umriss.length >= 3 && (
                <polygon points={flaeche.umriss.map((p) => p.join(",")).join(" ")} fill="rgba(100,116,139,0.18)" stroke="#334155" strokeWidth={box.w / 180} />
              )}
              {flaeche.kanten.map((k, i) => (
                <line key={i} x1={k[0][0]} y1={k[0][1]} x2={k[1][0]} y2={k[1][1]} stroke="#64748b" strokeWidth={box.w / 220} />
              ))}
              {kontur?.typ === "rechteck" && (
                <rect x={kontur.x} y={kontur.y} width={kontur.b} height={kontur.t} fill="rgba(37,99,235,0.25)" stroke="#1d4ed8" strokeWidth={box.w / 160} />
              )}
              {kontur?.typ === "kreis" && <circle cx={kontur.x} cy={kontur.y} r={kontur.r} fill="rgba(37,99,235,0.25)" stroke="#1d4ed8" strokeWidth={box.w / 160} />}
              {entwurf.werkzeug === "polygon" && entwurf.polygon.length > 0 && (
                <polyline
                  points={[...entwurf.polygon, ...(entwurf.polygonGeschlossen ? [entwurf.polygon[0]] : [])].map((p) => p.join(",")).join(" ")}
                  fill={entwurf.polygonGeschlossen ? "rgba(37,99,235,0.25)" : "none"}
                  stroke="#1d4ed8"
                  strokeWidth={box.w / 160}
                />
              )}
              {ziehen && <rect x={0} y={0} width={0} height={0} />}
            </g>
          </svg>
          {entwurf.werkzeug === "polygon" && (
            <button type="button" data-testid="flaeche-direkt-schliessen" disabled={entwurf.polygon.length < 3} onClick={() => setzen({ polygonGeschlossen: true })}>
              Kontur schließen
            </button>
          )}
          {entwurf.werkzeug === "rechteck" && (
            <div className="felder">
              <Zahlfeld art="laenge" label="Breite (mm)" wert={masse && "b" in masse ? masse.b : 10} testid="flaeche-direkt-b" onChange={(b) => masseSetzen(entwurf, flaeche, { b }, onEntwurf)} />
              <Zahlfeld art="laenge" label="Höhe der Kontur (mm)" wert={masse && "t" in masse ? masse.t : 10} testid="flaeche-direkt-h" onChange={(t) => masseSetzen(entwurf, flaeche, { t }, onEntwurf)} />
              <Zahlfeld label="Position U (mm)" wert={masse ? masse.x : 0} testid="flaeche-direkt-u" onChange={(x) => masseSetzen(entwurf, flaeche, { x }, onEntwurf)} />
              <Zahlfeld label="Position V (mm)" wert={masse ? masse.y : 0} testid="flaeche-direkt-v" onChange={(y) => masseSetzen(entwurf, flaeche, { y }, onEntwurf)} />
            </div>
          )}
          {entwurf.werkzeug === "kreis" && (
            <div className="felder">
              <Zahlfeld art="laenge"
                label="Durchmesser Ø (mm)"
                wert={entwurf.kreis ? entwurf.kreis.r * 2 : 8}
                testid="flaeche-direkt-d"
                onChange={(d) => masseSetzen(entwurf, flaeche, { r: d / 2 }, onEntwurf)}
              />
              <Zahlfeld label="Mitte U (mm)" wert={entwurf.kreis ? entwurf.kreis.x : 0} testid="flaeche-direkt-u" onChange={(x) => masseSetzen(entwurf, flaeche, { x }, onEntwurf)} />
              <Zahlfeld label="Mitte V (mm)" wert={entwurf.kreis ? entwurf.kreis.y : 0} testid="flaeche-direkt-v" onChange={(y) => masseSetzen(entwurf, flaeche, { y }, onEntwurf)} />
            </div>
          )}
          <div className="felder">
            <Zahlfeld art="laenge"
              label={entwurf.operation === "hinzufuegen" ? "Höhe (mm)" : "Tiefe (mm)"}
              wert={entwurf.durchgehend ? 0 : entwurf.tiefe_mm}
              testid="flaeche-direkt-tiefe"
              onChange={(tiefe) => setzen({ tiefe_mm: tiefe, durchgehend: false })}
            />
          </div>
          <label>
            <input type="checkbox" data-testid="flaeche-direkt-umkehren" checked={Boolean(entwurf.umkehren)} onChange={(e) => setzen({ umkehren: e.target.checked })} /> Richtung umkehren
          </label>
          <label>
            <input
              type="checkbox"
              data-testid="flaeche-direkt-durchgehend"
              checked={entwurf.durchgehend}
              onChange={(e) => setzen({ durchgehend: e.target.checked, operation: "ausschneiden" })}
            />{" "}
            Durchgehend ausschneiden
          </label>
          {fehler && (
            <p className="hinweis" data-testid="flaeche-direkt-fehler" style={{ color: "#dc2626" }}>
              {fehler}
            </p>
          )}
          <div className="aktionen">
            <button type="button" data-testid="flaeche-direkt-op-hinzufuegen" onClick={() => anwenden("hinzufuegen")}>
              Hinzufügen
            </button>
            <button type="button" data-testid="flaeche-direkt-op-ausschneiden" onClick={() => anwenden("ausschneiden")}>
              Ausschneiden
            </button>
            <button type="button" data-testid="flaeche-direkt-abbrechen" onClick={onAbbrechen}>
              Abbrechen
            </button>
          </div>
        </>
      )}
      {features.length > 0 && (
        <ul className="formliste" data-testid="flaeche-feature-liste">
          {features.map((f, i) => (
            <li key={f.id || i}>
              <span>{f.name || `Fläche ${i + 1}`}</span>
              <button type="button" data-testid={`flaeche-feature-loeschen-${i}`} onClick={() => onFeatureLoeschen(i)}>
                Entfernen
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function uvBox(punkte: Punkt[]): { x0: number; y0: number; y1: number; w: number; h: number } {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of punkte) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  if (!Number.isFinite(x0)) {
    x0 = -10;
    y0 = -10;
    x1 = 10;
    y1 = 10;
  }
  const rand = Math.max(4, (x1 - x0 + (y1 - y0)) * 0.08);
  return { x0: x0 - rand, y0: y0 - rand, y1: y1 + rand, w: x1 - x0 + 2 * rand, h: y1 - y0 + 2 * rand };
}

function masseSetzen(
  entwurf: FlaechenEntwurf,
  flaeche: PlanareFlaeche,
  teil: { x?: number; y?: number; b?: number; t?: number; r?: number },
  onEntwurf: (neu: FlaechenEntwurf) => void,
) {
  if (entwurf.werkzeug === "kreis") {
    const basis = entwurf.kreis ?? { x: 0, y: 0, r: 4 };
    onEntwurf({ ...entwurf, kreis: { x: teil.x ?? basis.x, y: teil.y ?? basis.y, r: teil.r ?? basis.r } });
    return;
  }
  const mitte = flaeche.umriss.length ? schwerpunkt(flaeche.umriss) : [0, 0];
  const basis = entwurf.rechteck ?? { x: mitte[0] - 5, y: mitte[1] - 5, b: 10, t: 10 };
  onEntwurf({
    ...entwurf,
    rechteck: {
      x: teil.x ?? basis.x,
      y: teil.y ?? basis.y,
      b: Math.max(MASS_MIN_MM, teil.b ?? basis.b),
      t: Math.max(MASS_MIN_MM, teil.t ?? basis.t),
    },
  });
}

function schwerpunkt(punkte: Punkt[]): Punkt {
  const s = punkte.reduce((a, p) => [a[0] + p[0], a[1] + p[1]] as Punkt, [0, 0] as Punkt);
  return [s[0] / punkte.length, s[1] / punkte.length];
}
