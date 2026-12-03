import { useState } from "react";
import { pruefeMass, type MassArt } from "./masspruefung";
import type { Bedingung, RandSeiteX, RandSeiteY } from "./bedingungen";
import { bohrungsBezug, formMitte, KOPPELBARE_TYPEN, type Eigenteil, type Form } from "./zeichnen";

type Art = "platte" | "zylinder" | "ring" | "kugel" | "kegel" | "ellipse" | "bohrung";

/**
 * Einsteigerfreundliches Panel: Grundkörper und Bohrungen direkt über Maße (mm) erstellen,
 * inklusive automatischer Zentrierung oder Randabstand ohne Koordinatenrechnen.
 */
export function GrundkoerperLeiste({
  teil,
  auswahl = null,
  onAnwenden,
}: {
  teil: Eigenteil;
  /** Gewählte Form: Bezug der Schnell-Bohrung (nie still eine andere Form) */
  auswahl?: number | null;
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

  const [fehler, setFehler] = useState<Record<string, string>>({});
  const bezugsErgebnis = bohrungsBezug(teil, auswahl);
  const bezug = bezugsErgebnis.bezug?.form;

  /** Prüft ein Feld. Ungültiges wird gemerkt und nie durch einen Ersatzwert ersetzt (QA-001). */
  function pruefe(fehlerNeu: Record<string, string>, schluessel: string, name: string, text: string, art: MassArt): number {
    const p = pruefeMass(text, art, name);
    if (!p.ok) {
      fehlerNeu[schluessel] = p.meldung;
      return NaN;
    }
    return p.wert;
  }

  function hinzufuegen() {
    const f: Record<string, string> = {};
    const hoehe = art === "bohrung" || art === "kugel" ? teil.hoehe_mm : pruefe(f, "h", "Die Höhe", h, "laenge");
    const z0 = art === "bohrung" ? 0 : pruefe(f, "z", "Start-Z", zStart, "nichtnegativ");
    const bW = art === "platte" || art === "ellipse" ? pruefe(f, "b", "Die Breite", b, "laenge") : NaN;
    const tW = art === "platte" || art === "ellipse" ? pruefe(f, "t", "Die Tiefe", t, "laenge") : NaN;
    const dName = art === "kegel" ? "Der untere Durchmesser" : art === "ring" ? "Der Außendurchmesser" : "Der Durchmesser";
    const dW = art === "zylinder" || art === "kugel" || art === "kegel" || art === "ring" || art === "bohrung" ? pruefe(f, "d", dName, d, "laenge") : NaN;
    let dInnenW = NaN;
    if (art === "ring") {
      dInnenW = pruefe(f, "dInnen", "Der Innendurchmesser", dInnen, "laenge");
      if (!f.d && !f.dInnen && dInnenW >= dW) f.dInnen = "Der Innendurchmesser muss kleiner als der Außendurchmesser sein.";
    } else if (art === "kegel") {
      dInnenW = pruefe(f, "dInnen", "Der obere Durchmesser", dInnen, "laengeOderNull");
      if (!f.d && !f.dInnen && dW === 0 && dInnenW === 0) f.d = "Mindestens ein Durchmesser muss größer als 0 sein.";
    }
    let axW = 0;
    let ayW = 0;
    if (art === "bohrung" && lage === "rand") {
      if (seiteX !== "mitte") axW = pruefe(f, "ax", "Der Abstand X", abstandX, "nichtnegativ");
      if (seiteY !== "mitte") ayW = pruefe(f, "ay", "Der Abstand Y", abstandY, "nichtnegativ");
    }
    if (art === "bohrung" && bezugsErgebnis.fehler) f.bezug = bezugsErgebnis.fehler;
    if (art === "bohrung" && lage === "rand" && bezugsErgebnis.bezug && !KOPPELBARE_TYPEN.includes(bezugsErgebnis.bezug.form.typ)) {
      f.lage = "Randabstände werden für diese Form nicht unterstützt. Wähle „Mittig auf Grundform“ oder „Frei“.";
    }
    setFehler(f);
    if (Object.keys(f).length > 0) return; // keine Geometrieänderung bei ungültiger Eingabe

    const formen: Form[] = teil.formen.map((fo) => ({ ...fo, fid: fo.fid || crypto.randomUUID() }));
    const bedingungen: Bedingung[] = [...(teil.bedingungen || [])];
    const zPatch = z0 > 0 ? { z_mm: z0 } : {};
    let neuIndex = formen.length;
    const bezugForm = bezugsErgebnis.bezug ? formen[bezugsErgebnis.bezug.index] : undefined;
    const koppelbar = bezugForm !== undefined && KOPPELBARE_TYPEN.includes(bezugForm.typ);

    if (art === "platte") {
      formen.push({ typ: "rechteck", fid: crypto.randomUUID(), x: 0, y: 0, b: bW, t: tW, h_mm: hoehe, ...zPatch, loch: false });
      neuIndex = formen.length - 1;
    } else if (art === "zylinder") {
      const r = dW / 2;
      formen.push({ typ: "kreis", fid: crypto.randomUUID(), x: r, y: r, r, h_mm: hoehe, ...zPatch, loch: false });
      neuIndex = formen.length - 1;
    } else if (art === "kugel") {
      const r = dW / 2;
      formen.push({ typ: "kugel", fid: crypto.randomUUID(), x: r, y: r, r, ...zPatch, loch: false });
      neuIndex = formen.length - 1;
    } else if (art === "kegel") {
      const r1 = dW / 2;
      const r2 = dInnenW / 2;
      formen.push({ typ: "kegel", fid: crypto.randomUUID(), x: Math.max(r1, r2), y: Math.max(r1, r2), r: r1, r2, h_mm: hoehe, ...zPatch, loch: false });
      neuIndex = formen.length - 1;
    } else if (art === "ellipse") {
      const rx = bW / 2;
      const ry = tW / 2;
      formen.push({ typ: "ellipse", fid: crypto.randomUUID(), x: rx, y: ry, rx, ry, h_mm: hoehe, ...zPatch, loch: false });
      neuIndex = formen.length - 1;
    } else if (art === "ring") {
      const rA = dW / 2;
      const rI = dInnenW / 2;
      const aussenId = crypto.randomUUID();
      const innenId = crypto.randomUUID();
      formen.push({ typ: "kreis", fid: aussenId, x: rA, y: rA, r: rA, h_mm: hoehe, ...zPatch, loch: false });
      formen.push({ typ: "kreis", fid: innenId, x: rA, y: rA, r: rI, h_mm: hoehe, ...zPatch, loch: true });
      bedingungen.push({ art: "mittig", quelle: aussenId, ziel: innenId });
      neuIndex = formen.length - 2;
    } else {
      const r = dW / 2;
      const lochId = crypto.randomUUID();
      // Mittig auf einer Form ohne Kopplung (Vieleck): feste Position auf deren Mitte statt einer stillen Ersatzposition
      const [lx, ly] = bezugForm && lage === "mittig" && !koppelbar ? formMitte(bezugForm) : [r + 10, r + 10];
      formen.push({ typ: "kreis", fid: lochId, x: lx, y: ly, r, loch: true });
      neuIndex = formen.length - 1;
      if (bezugForm?.fid && koppelbar && lage === "mittig") {
        bedingungen.push({ art: "mittig", quelle: bezugForm.fid, ziel: lochId });
      } else if (bezugForm?.fid && koppelbar && lage === "rand") {
        bedingungen.push({ art: "randabstand", quelle: bezugForm.fid, ziel: lochId, seite_x: seiteX, abstand_x: axW, seite_y: seiteY, abstand_y: ayW });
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

  /** Eingabefeld mit sichtbarer Fehlermarkierung; Tippen löscht die Meldung dieses Feldes. */
  function feld(schluessel: string, testid: string, wert: string, setWert: (v: string) => void, extra: { size?: number; label?: string } = {}) {
    return (
      <input
        data-testid={testid}
        size={extra.size ?? 4}
        value={wert}
        aria-label={extra.label}
        aria-invalid={fehler[schluessel] ? true : undefined}
        className={fehler[schluessel] ? "eingabe-ungueltig" : undefined}
        title={fehler[schluessel]}
        onChange={(e) => {
          setWert(e.target.value);
          if (fehler[schluessel]) setFehler((alt) => Object.fromEntries(Object.entries(alt).filter(([k]) => k !== schluessel)));
        }}
      />
    );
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
          <label className="kompakt">B {feld("b", "gk-b", b, setB)}</label>
          <label className="kompakt">T {feld("t", "gk-t", t, setT)}</label>
          <label className="kompakt">H {feld("h", "gk-h", h, setH)}</label>
        </>
      )}
      {(art === "zylinder" || art === "bohrung" || art === "kugel") && (
        <label className="kompakt">Ø {feld("d", "gk-d", d, setD)}</label>
      )}
      {art === "zylinder" && (
        <label className="kompakt">H {feld("h", "gk-h", h, setH)}</label>
      )}
      {art === "kegel" && (
        <>
          <label className="kompakt">Unten-Ø {feld("d", "gk-d", d, setD)}</label>
          <label className="kompakt">Oben-Ø {feld("dInnen", "gk-d-innen", dInnen, setDInnen)}</label>
          <label className="kompakt">H {feld("h", "gk-h", h, setH)}</label>
        </>
      )}
      {art === "ring" && (
        <>
          <label className="kompakt">Außen-Ø {feld("d", "gk-d", d, setD)}</label>
          <label className="kompakt">Innen-Ø {feld("dInnen", "gk-d-innen", dInnen, setDInnen)}</label>
          <label className="kompakt">H {feld("h", "gk-h", h, setH)}</label>
        </>
      )}
      {art !== "bohrung" && (
        <label className="kompakt" title="Starthöhe über dem Druckbett (mm)">Start-Z {feld("z", "gk-z", zStart, setZStart)}</label>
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
              {seiteX !== "mitte" && feld("ax", "gk-ax", abstandX, setAbstandX, { size: 3, label: "Abstand X mm" })}
              <select data-testid="gk-seite-y" value={seiteY} onChange={(e) => setSeiteY(e.target.value as RandSeiteY)}>
                <option value="unten">von unten</option>
                <option value="oben">von oben</option>
                <option value="mitte">Mitte Y</option>
              </select>
              {seiteY !== "mitte" && feld("ay", "gk-ay", abstandY, setAbstandY, { size: 3, label: "Abstand Y mm" })}
            </>
          )}
        </>
      )}
      <button type="button" className="primaer" data-testid="gk-hinzu" onClick={hinzufuegen}>
        + Hinzufügen
      </button>
      {Object.keys(fehler).length > 0 && (
        <ul className="feld-fehler" role="alert" data-testid="gk-fehler" style={{ flexBasis: "100%", margin: 0, paddingLeft: "1.1rem" }}>
          {Object.values(fehler).map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
