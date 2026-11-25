import { useState } from "react";
import type { Bedingung, RandSeiteX, RandSeiteY } from "./bedingungen";
import type { Eigenteil, Form } from "./zeichnen";

type Art = "platte" | "zylinder" | "ring" | "kugel" | "kegel" | "ellipse" | "bohrung";

/**
 * Einsteigerfreundliches Panel: Grundkörper und Bohrungen direkt über Maße (mm) erstellen,
 * inklusive automatischer Zentrierung oder Randabstand ohne Koordinatenrechnen.
 */
export function GrundkoerperLeiste({
  teil,
  onAnwenden,
}: {
  teil: Eigenteil;
  onAnwenden: (neu: Eigenteil, auswahlIndex: number) => void;
}) {
  const [art, setArt] = useState<Art>("platte");
  const [b, setB] = useState("80");
  const [t, setT] = useState("60");
  const [d, setD] = useState("30");
  const [dInnen, setDInnen] = useState("10");
  const [h, setH] = useState(String(teil.hoehe_mm));
  const [zStart, setZStart] = useState("0");
  const [lage, setLage] = useState<"mittig" | "rand" | "ursprung">("mittig");
  const [seiteX, setSeiteX] = useState<RandSeiteX>("links");
  const [abstandX, setAbstandX] = useState("10");
  const [seiteY, setSeiteY] = useState<RandSeiteY>("unten");
  const [abstandY, setAbstandY] = useState("10");

  const zahl = (s: string, fallback = 0) => {
    const n = Number(s.trim().replace(",", "."));
    return Number.isFinite(n) && n > 0 ? n : fallback;
  };
  const bezug = teil.formen.find((f) => !f.loch && (f.typ === "rechteck" || f.typ === "kreis"));

  function hinzufuegen() {
    const formen: Form[] = teil.formen.map((f) => ({ ...f, fid: f.fid || crypto.randomUUID() }));
    const bedingungen: Bedingung[] = [...(teil.bedingungen || [])];
    const hoehe = zahl(h, teil.hoehe_mm);
    const z0 = Math.max(0, Number(zStart.trim().replace(",", ".")) || 0);
    const zPatch = z0 > 0 ? { z_mm: z0 } : {};
    let neuIndex = formen.length;
    const bezugForm = formen.find((f) => !f.loch && (f.typ === "rechteck" || f.typ === "kreis"));

    if (art === "platte") {
      const f: Form = { typ: "rechteck", fid: crypto.randomUUID(), x: 0, y: 0, b: zahl(b, 80), t: zahl(t, 60), h_mm: hoehe, ...zPatch, loch: false };
      formen.push(f);
      neuIndex = formen.length - 1;
    } else if (art === "zylinder") {
      const r = zahl(d, 30) / 2;
      const f: Form = { typ: "kreis", fid: crypto.randomUUID(), x: r, y: r, r, h_mm: hoehe, ...zPatch, loch: false };
      formen.push(f);
      neuIndex = formen.length - 1;
    } else if (art === "kugel") {
      const r = zahl(d, 30) / 2;
      formen.push({ typ: "kugel", fid: crypto.randomUUID(), x: r, y: r, r, ...zPatch, loch: false });
      neuIndex = formen.length - 1;
    } else if (art === "kegel") {
      const r1 = zahl(d, 30) / 2;
      const r2 = Math.max(0, Number(dInnen.replace(",", ".")) || 0) / 2;
      formen.push({ typ: "kegel", fid: crypto.randomUUID(), x: Math.max(r1, r2), y: Math.max(r1, r2), r: r1, r2, h_mm: hoehe, ...zPatch, loch: false });
      neuIndex = formen.length - 1;
    } else if (art === "ellipse") {
      const rx = zahl(b, 60) / 2;
      const ry = zahl(t, 40) / 2;
      formen.push({ typ: "ellipse", fid: crypto.randomUUID(), x: rx, y: ry, rx, ry, h_mm: hoehe, ...zPatch, loch: false });
      neuIndex = formen.length - 1;
    } else if (art === "ring") {
      const rA = zahl(d, 30) / 2;
      const rI = Math.min(rA - 0.5, zahl(dInnen, 10) / 2);
      const aussenId = crypto.randomUUID();
      const innenId = crypto.randomUUID();
      formen.push({ typ: "kreis", fid: aussenId, x: rA, y: rA, r: rA, h_mm: hoehe, ...zPatch, loch: false });
      formen.push({ typ: "kreis", fid: innenId, x: rA, y: rA, r: Math.max(0.4, rI), h_mm: hoehe, ...zPatch, loch: true });
      bedingungen.push({ art: "mittig", quelle: aussenId, ziel: innenId });
      neuIndex = formen.length - 2;
    } else {
      const r = zahl(d, 6) / 2;
      const lochId = crypto.randomUUID();
      formen.push({ typ: "kreis", fid: lochId, x: r + 10, y: r + 10, r, loch: true });
      neuIndex = formen.length - 1;
      if (bezugForm?.fid && lage === "mittig") {
        bedingungen.push({ art: "mittig", quelle: bezugForm.fid, ziel: lochId });
      } else if (bezugForm?.fid && lage === "rand") {
        bedingungen.push({
          art: "randabstand",
          quelle: bezugForm.fid,
          ziel: lochId,
          seite_x: seiteX,
          abstand_x: Number(abstandX.replace(",", ".")) || 0,
          seite_y: seiteY,
          abstand_y: Number(abstandY.replace(",", ".")) || 0,
        });
      }
    }

    const zielTeil: Eigenteil = {
      ...teil,
      hoehe_mm: formen.length === (art === "ring" ? 2 : 1) ? hoehe : teil.hoehe_mm,
      formen,
      bedingungen,
    };
    onAnwenden(zielTeil, neuIndex);
  }

  return (
    <div className="grundkoerper-leiste" data-testid="grundkoerper-leiste">
      <strong>Schnell einfügen (Maße in mm):</strong>
      <select data-testid="gk-art" aria-label="Grundkörper-Art" value={art} onChange={(e) => setArt(e.target.value as Art)}>
        <option value="platte">Platte / Quader</option>
        <option value="zylinder">Zylinder / Scheibe</option>
        <option value="ring">Rohr / Ring</option>
        <option value="kugel">Kugel</option>
        <option value="kegel">Kegel / Kegelstumpf</option>
        <option value="ellipse">Ellipse</option>
        <option value="bohrung">Bohrung (Loch)</option>
      </select>
      {(art === "platte" || art === "ellipse") && (
        <>
          <label className="kompakt">B <input data-testid="gk-b" size={4} value={b} onChange={(e) => setB(e.target.value)} /></label>
          <label className="kompakt">T <input data-testid="gk-t" size={4} value={t} onChange={(e) => setT(e.target.value)} /></label>
          <label className="kompakt">H <input data-testid="gk-h" size={4} value={h} onChange={(e) => setH(e.target.value)} /></label>
        </>
      )}
      {(art === "zylinder" || art === "bohrung" || art === "kugel") && (
        <label className="kompakt">Ø <input data-testid="gk-d" size={4} value={d} onChange={(e) => setD(e.target.value)} /></label>
      )}
      {art === "zylinder" && (
        <label className="kompakt">H <input data-testid="gk-h" size={4} value={h} onChange={(e) => setH(e.target.value)} /></label>
      )}
      {art === "kegel" && (
        <>
          <label className="kompakt">Unten-Ø <input data-testid="gk-d" size={4} value={d} onChange={(e) => setD(e.target.value)} /></label>
          <label className="kompakt">Oben-Ø <input data-testid="gk-d-innen" size={4} value={dInnen} onChange={(e) => setDInnen(e.target.value)} /></label>
          <label className="kompakt">H <input data-testid="gk-h" size={4} value={h} onChange={(e) => setH(e.target.value)} /></label>
        </>
      )}
      {art === "ring" && (
        <>
          <label className="kompakt">Außen-Ø <input data-testid="gk-d" size={4} value={d} onChange={(e) => setD(e.target.value)} /></label>
          <label className="kompakt">Innen-Ø <input data-testid="gk-d-innen" size={4} value={dInnen} onChange={(e) => setDInnen(e.target.value)} /></label>
          <label className="kompakt">H <input data-testid="gk-h" size={4} value={h} onChange={(e) => setH(e.target.value)} /></label>
        </>
      )}
      {art !== "bohrung" && (
        <label className="kompakt" title="Starthöhe über dem Druckbett (mm)">Start-Z <input data-testid="gk-z" size={4} value={zStart} onChange={(e) => setZStart(e.target.value)} /></label>
      )}
      {art === "bohrung" && bezug && (
        <>
          <select data-testid="gk-lage" aria-label="Bohrungs-Platzierung" value={lage} onChange={(e) => setLage(e.target.value as "mittig" | "rand" | "ursprung")}>
            <option value="mittig">Mittig auf Grundform</option>
            <option value="rand">Über Randabstände</option>
            <option value="ursprung">Frei (ohne Bindung)</option>
          </select>
          {lage === "rand" && (
            <>
              <select data-testid="gk-seite-x" value={seiteX} onChange={(e) => setSeiteX(e.target.value as RandSeiteX)}>
                <option value="links">von links</option>
                <option value="rechts">von rechts</option>
                <option value="mitte">Mitte X</option>
              </select>
              {seiteX !== "mitte" && <input data-testid="gk-ax" size={3} value={abstandX} onChange={(e) => setAbstandX(e.target.value)} aria-label="Abstand X mm" />}
              <select data-testid="gk-seite-y" value={seiteY} onChange={(e) => setSeiteY(e.target.value as RandSeiteY)}>
                <option value="unten">von unten</option>
                <option value="oben">von oben</option>
                <option value="mitte">Mitte Y</option>
              </select>
              {seiteY !== "mitte" && <input data-testid="gk-ay" size={3} value={abstandY} onChange={(e) => setAbstandY(e.target.value)} aria-label="Abstand Y mm" />}
            </>
          )}
        </>
      )}
      <button type="button" className="primaer" data-testid="gk-hinzu" onClick={hinzufuegen}>
        + Hinzufügen
      </button>
    </div>
  );
}
