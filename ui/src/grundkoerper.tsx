import { useEffect, useState } from "react";
import { bedingungenAnwenden, type Bedingung, type RandSeiteX, type RandSeiteY } from "./bedingungen";
import { bereinigen, gesamthoehe, lokaleTragForm, type Eigenteil, type Form, type Punkt } from "./zeichnen";

type Art = "platte" | "zylinder" | "ring" | "kugel" | "kegel" | "ellipse" | "bohrung";

/**
 * Einsteigerfreundliches Panel: Grundkörper und Bohrungen direkt über Maße (mm) erstellen,
 * inklusive automatischer Zentrierung, Randabstand, Ausschneiden und Live-Vorschau.
 */
export function GrundkoerperLeiste({
  teil,
  onAnwenden,
  onVorschauChange,
}: {
  teil: Eigenteil;
  onAnwenden: (neu: Eigenteil, auswahlIndex: number) => void;
  onVorschauChange?: (vorschau: { form: Form; op: "vereinigen" | "abziehen" } | null) => void;
}) {
  const [art, setArt] = useState<Art>("platte");
  const [op, setOp] = useState<"vereinigen" | "abziehen">("vereinigen");
  const [b, setB] = useState("80");
  const [t, setT] = useState("60");
  const [d, setD] = useState("30");
  const [dInnen, setDInnen] = useState("10");
  const [h, setH] = useState(String(teil.hoehe_mm));
  const [xPos, setXPos] = useState("0");
  const [yPos, setYPos] = useState("0");
  const [zStart, setZStart] = useState("0");
  const [aufOberseite, setAufOberseite] = useState(false);
  // Vorgabe: Quader und Zylinder entstehen wie bisher frei bei (X/Y) = 0; Bohrungen mittig. Die Platzierung bleibt wählbar.
  const [lage, setLage] = useState<"mittig" | "rand" | "ursprung">("ursprung");
  const [seiteX, setSeiteX] = useState<RandSeiteX>("links");
  const [abstandX, setAbstandX] = useState("10");
  const [seiteY, setSeiteY] = useState<RandSeiteY>("unten");
  const [abstandY, setAbstandY] = useState("10");

  const zahl = (s: string, fallback = 0) => {
    const n = Number(s.trim().replace(",", "."));
    return Number.isFinite(n) && n > 0 ? n : fallback;
  };
  const num = (s: string, fallback = 0) => {
    const n = Number(s.trim().replace(",", "."));
    return Number.isFinite(n) ? n : fallback;
  };
  const bezug = teil.formen.find((f) => !f.loch && (f.typ === "rechteck" || f.typ === "kreis"));

  useEffect(() => {
    setH(String(teil.hoehe_mm));
    setXPos("0");
    setYPos("0");
    setZStart("0");
    setAufOberseite(false);
    setOp("vereinigen");
    setLage(art === "bohrung" ? "mittig" : "ursprung");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teil.id]);

  // Beim Wechsel der Art die passende Vorgabe setzen (Bohrung mittig, Körper frei bei 0/0)
  useEffect(() => {
    if (art === "bohrung") setLage("mittig");
    else if (art === "platte" || art === "zylinder") setLage("ursprung");
  }, [art]);

  useEffect(() => {
    if (!bezug) {
      setOp("vereinigen");
      setAufOberseite(false);
    }
  }, [bezug]);

  function bauePlatteOderZylinder(formenBasis: Form[], bedBasis: Bedingung[]) {
    const hoehe = zahl(h, teil.hoehe_mm);
    const bezugForm = formenBasis.find((f) => !f.loch && (f.typ === "rechteck" || f.typ === "kreis"));
    const istAbzug = Boolean(bezugForm) && op === "abziehen";
    const nutzeOberseite = Boolean(bezugForm) && aufOberseite;
    const fid = crypto.randomUUID();
    const x0 = num(xPos, 0);
    const y0 = num(yPos, 0);
    let vorab: Form;
    if (art === "platte") {
      vorab = { typ: "rechteck", fid, x: x0, y: y0, b: zahl(b, 80), t: zahl(t, 60), h_mm: hoehe, loch: istAbzug, operation: istAbzug ? "abziehen" : "vereinigen" };
    } else {
      const r = zahl(d, 30) / 2;
      vorab = { typ: "kreis", fid, x: lage === "ursprung" ? x0 + r : r, y: lage === "ursprung" ? y0 + r : r, r, h_mm: hoehe, loch: istAbzug, operation: istAbzug ? "abziehen" : "vereinigen" };
    }
    if (bezugForm?.fid && lage === "mittig") {
      bedBasis.push({ art: "mittig", quelle: bezugForm.fid, ziel: fid });
    } else if (bezugForm?.fid && lage === "rand") {
      bedBasis.push({
        art: "randabstand",
        quelle: bezugForm.fid,
        ziel: fid,
        seite_x: seiteX,
        abstand_x: num(abstandX, 0),
        seite_y: seiteY,
        abstand_y: num(abstandY, 0),
      });
    }
    const xyGeloest = bedingungenAnwenden({ ...teil, formen: [...formenBasis, vorab], bedingungen: bedBasis });
    const posForm = xyGeloest.formen[xyGeloest.formen.length - 1] ?? vorab;
    const mittelpunkt: Punkt =
      posForm.typ === "rechteck"
        ? [posForm.x + posForm.b / 2, posForm.y + posForm.t / 2]
        : posForm.typ === "kreis"
          ? [posForm.x, posForm.y]
          : [x0, y0];

    const trag = nutzeOberseite ? lokaleTragForm({ ...teil, formen: formenBasis }, mittelpunkt) : null;
    const lokalTrag = lokaleTragForm({ ...teil, formen: formenBasis }, mittelpunkt);
    const obenZ = trag ? trag.topZ : lokalTrag ? lokalTrag.topZ : gesamthoehe({ ...teil, formen: formenBasis });
    const z0 = nutzeOberseite
      ? (istAbzug ? Math.max(0, bereinigen(obenZ - hoehe)) : bereinigen(obenZ))
      : Math.max(0, num(zStart, 0));
    const koplanarOben = istAbzug && !nutzeOberseite && z0 + hoehe >= obenZ - 1e-6;
    const hEff = istAbzug && (nutzeOberseite || koplanarOben) ? bereinigen(hoehe + 1) : hoehe;
    const zPatch = z0 > 0 ? { z_mm: z0 } : {};
    const bezugOpt = trag && nutzeOberseite
      ? { bezug_fid: trag.fid, ...(istAbzug ? { bezug_tiefe_mm: hoehe } : {}) }
      : {};
    const opOpt = istAbzug ? { loch: true, operation: "abziehen" as const } : { loch: false, operation: "vereinigen" as const };

    if (posForm.typ === "rechteck") {
      return { ...posForm, h_mm: hEff, ...zPatch, ...bezugOpt, ...opOpt };
    }
    return { ...posForm, h_mm: hEff, ...zPatch, ...bezugOpt, ...opOpt };
  }

  useEffect(() => {
    if (!onVorschauChange) return;
    if ((art !== "platte" && art !== "zylinder") || !bezug) {
      onVorschauChange(null);
      return;
    }
    const formenKopie: Form[] = teil.formen.map((f) => ({ ...f, fid: f.fid || crypto.randomUUID() }));
    const bedKopie: Bedingung[] = [...(teil.bedingungen || [])];
    const f = bauePlatteOderZylinder(formenKopie, bedKopie);
    const geloest = bedingungenAnwenden({ ...teil, formen: [...formenKopie, f], bedingungen: bedKopie });
    const vorschauForm = geloest.formen[geloest.formen.length - 1] ?? f;
    onVorschauChange({ form: vorschauForm, op });
    return () => onVorschauChange(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [art, op, b, t, d, h, xPos, yPos, zStart, aufOberseite, lage, seiteX, abstandX, seiteY, abstandY, teil]);

  function hinzufuegen() {
    const formen: Form[] = teil.formen.map((f) => ({ ...f, fid: f.fid || crypto.randomUUID() }));
    const bedingungen: Bedingung[] = [...(teil.bedingungen || [])];
    const hoehe = zahl(h, teil.hoehe_mm);
    const z0 = Math.max(0, Number(zStart.trim().replace(",", ".")) || 0);
    const zPatch = z0 > 0 ? { z_mm: z0 } : {};
    let neuIndex = formen.length;
    const bezugForm = formen.find((f) => !f.loch && (f.typ === "rechteck" || f.typ === "kreis"));

    if (art === "platte" || art === "zylinder") {
      const f = bauePlatteOderZylinder(formen, bedingungen);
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
      {(art === "platte" || art === "zylinder") && bezug && (
        <>
          <select data-testid="gk-op" aria-label="Operation" value={op} onChange={(e) => setOp(e.target.value as "vereinigen" | "abziehen")}>
            <option value="vereinigen">Aufbauen</option>
            <option value="abziehen">Ausschneiden</option>
          </select>
          <select data-testid="gk-lage" aria-label="Platzierung" value={lage} onChange={(e) => setLage(e.target.value as "mittig" | "rand" | "ursprung")}>
            <option value="mittig">Mittig auf Grundform</option>
            <option value="rand">Über Randabstände</option>
            <option value="ursprung">Frei (X/Y)</option>
          </select>
          {lage === "ursprung" && (
            <>
              <label className="kompakt">X <input data-testid="gk-x" size={3} value={xPos} onChange={(e) => setXPos(e.target.value)} /></label>
              <label className="kompakt">Y <input data-testid="gk-y" size={3} value={yPos} onChange={(e) => setYPos(e.target.value)} /></label>
            </>
          )}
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
          <label className="kompakt" title="Automatisch auf der Oberseite der Grundform platzieren bzw. von oben einschneiden">
            <input type="checkbox" data-testid="gk-oben" checked={aufOberseite} onChange={(e) => setAufOberseite(e.target.checked)} />
            Auf Oberseite
          </label>
        </>
      )}
      {art !== "bohrung" && !aufOberseite && (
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
