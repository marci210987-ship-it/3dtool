import { useState } from "react";
import type { Bedingung, RandSeiteX, RandSeiteY } from "./bedingungen";
import { bereinigen, formMitte, type Eigenteil, type Form } from "./zeichnen";

function bezugsMitte(teil: Eigenteil, auswahl: number | null): { x: number; y: number; name: string; form?: Form } {
  const gewaehlt = auswahl !== null ? teil.formen[auswahl] : undefined;
  const ziel =
    gewaehlt && !gewaehlt.loch && (gewaehlt.typ === "rechteck" || gewaehlt.typ === "kreis")
      ? gewaehlt
      : teil.formen.find((f) => !f.loch && (f.typ === "rechteck" || f.typ === "kreis"));
  if (!ziel) return { x: 45, y: 45, name: "Mitte (45 / 45 mm)" };
  const [mx, my] = formMitte(ziel);
  return { x: mx, y: my, name: ziel.typ === "kreis" ? `Kreis Ø ${bereinigen(ziel.r * 2)} mm` : ziel.typ === "rechteck" ? `Rechteck ${ziel.b}×${ziel.t} mm` : "Grundform", form: ziel };
}

export function LochkreisPanel({
  teil,
  auswahl,
  onAnwenden,
}: {
  teil: Eigenteil;
  auswahl: number | null;
  onAnwenden: (neu: Eigenteil, auswahlIndex: number) => void;
}) {
  const [anzahl, setAnzahl] = useState("10");
  const [bohrungD, setBohrungD] = useState("12");
  const [teilkreisD, setTeilkreisD] = useState("65");
  const [startWinkel, setStartWinkel] = useState("0");
  const [fehler, setFehler] = useState("");

  const bezug = bezugsMitte(teil, auswahl);

  function erzeugen() {
    const n = Math.round(Number(anzahl.replace(",", ".")));
    const bd = Number(bohrungD.replace(",", "."));
    const td = Number(teilkreisD.replace(",", "."));
    const sw = Number(startWinkel.replace(",", ".")) || 0;
    if (!Number.isFinite(n) || n < 2 || n > 100) return setFehler("Anzahl muss zwischen 2 und 100 liegen.");
    if (!Number.isFinite(bd) || bd < 0.4) return setFehler("Bohrungsdurchmesser muss mindestens 0,4 mm sein.");
    if (!Number.isFinite(td) || td <= 0) return setFehler("Teilkreisdurchmesser muss größer als 0 mm sein.");
    if (teil.formen.length + n > 200) return setFehler("Zu viele Formen im Teil (höchstens 200).");

    const rLoch = bereinigen(bd / 2);
    const rKreis = td / 2;
    const formen: Form[] = [...teil.formen];
    for (let k = 0; k < n; k++) {
      const grad = sw + (360 * k) / n;
      const rad = (grad * Math.PI) / 180;
      formen.push({
        typ: "kreis",
        fid: crypto.randomUUID(),
        x: bereinigen(bezug.x + rKreis * Math.cos(rad)),
        y: bereinigen(bezug.y + rKreis * Math.sin(rad)),
        r: rLoch,
        loch: true,
      });
    }
    setFehler("");
    onAnwenden({ ...teil, formen }, formen.length - 1);
  }

  return (
    <div className="werkzeug-panel" data-testid="lochkreis-panel">
      <h3>Lochkreis erstellen</h3>
      <p className="leise">Mittelpunkt automatisch von: <strong>{bezug.name}</strong> ({bezug.x} / {bezug.y} mm)</p>
      <div className="formular-kompakt">
        <label>
          Anzahl Bohrungen
          <input data-testid="lk-anzahl" inputMode="numeric" value={anzahl} onChange={(e) => setAnzahl(e.target.value)} />
        </label>
        <label>
          Bohrungs-Ø (mm)
          <input data-testid="lk-bohrung-d" inputMode="decimal" value={bohrungD} onChange={(e) => setBohrungD(e.target.value)} />
        </label>
        <label>
          Teilkreis-Ø (mm)
          <input data-testid="lk-teilkreis-d" inputMode="decimal" value={teilkreisD} onChange={(e) => setTeilkreisD(e.target.value)} />
        </label>
        <label>
          Startwinkel (°)
          <input data-testid="lk-startwinkel" inputMode="decimal" value={startWinkel} onChange={(e) => setStartWinkel(e.target.value)} />
        </label>
      </div>
      {fehler && <p className="alarm" role="alert">{fehler}</p>}
      <button type="button" className="primaer" data-testid="lochkreis-erzeugen" onClick={erzeugen}>
        Lochkreis erzeugen
      </button>
    </div>
  );
}

export function BohrungPanel({
  teil,
  auswahl,
  onAnwenden,
}: {
  teil: Eigenteil;
  auswahl: number | null;
  onAnwenden: (neu: Eigenteil, auswahlIndex: number) => void;
}) {
  const [durchmesser, setDurchmesser] = useState("14");
  const [lage, setLage] = useState<"mittig" | "rand" | "polar">("mittig");
  const [seiteX, setSeiteX] = useState<RandSeiteX>("links");
  const [abstandX, setAbstandX] = useState("10");
  const [seiteY, setSeiteY] = useState<RandSeiteY>("unten");
  const [abstandY, setAbstandY] = useState("10");
  const [randAbstandRund, setRandAbstandRund] = useState("10");
  const [winkelRund, setWinkelRund] = useState("0");

  const bezug = bezugsMitte(teil, auswahl);
  const istRund = bezug.form?.typ === "kreis";

  function setzen() {
    const d = Number(durchmesser.replace(",", "."));
    if (!Number.isFinite(d) || d < 0.4) return;
    const r = bereinigen(d / 2);
    const formen: Form[] = teil.formen.map((f) => ({ ...f, fid: f.fid || crypto.randomUUID() }));
    const bedingungen: Bedingung[] = [...(teil.bedingungen || [])];
    const bezugForm = formen.find((f) => !f.loch && (f.typ === "rechteck" || f.typ === "kreis"));
    const lochId = crypto.randomUUID();
    let x = bezug.x;
    let y = bezug.y;

    if (istRund && lage === "polar" && bezug.form?.typ === "kreis") {
      const ab = Number(randAbstandRund.replace(",", ".")) || 0;
      const w = ((Number(winkelRund.replace(",", ".")) || 0) * Math.PI) / 180;
      const rad = Math.max(0, bezug.form.r - ab);
      x = bereinigen(bezug.x + rad * Math.cos(w));
      y = bereinigen(bezug.y + rad * Math.sin(w));
    }

    formen.push({ typ: "kreis", fid: lochId, x, y, r, loch: true });
    if (bezugForm?.fid && lage === "mittig") {
      bedingungen.push({ art: "mittig", quelle: bezugForm.fid, ziel: lochId });
    } else if (bezugForm?.fid && lage === "rand" && !istRund) {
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
    onAnwenden({ ...teil, formen, bedingungen }, formen.length - 1);
  }

  return (
    <div className="werkzeug-panel" data-testid="bohrung-panel">
      <h3>Bohrung setzen</h3>
      <p className="leise">Bezug: <strong>{bezug.name}</strong></p>
      <div className="formular-kompakt">
        <label>
          Durchmesser Ø (mm)
          <input data-testid="bohrung-d" inputMode="decimal" value={durchmesser} onChange={(e) => setDurchmesser(e.target.value)} />
        </label>
        <label>
          Platzierung
          <select data-testid="bohrung-lage" value={istRund && lage === "rand" ? "polar" : lage} onChange={(e) => setLage(e.target.value as "mittig" | "rand" | "polar")}>
            <option value="mittig">Mittig auf Grundform</option>
            {istRund ? (
              <option value="polar">Abstand vom Außenrand (rund)</option>
            ) : (
              <option value="rand">Über Randabstände</option>
            )}
          </select>
        </label>
        {!istRund && lage === "rand" && (
          <>
            <label>
              X-Richtung
              <select value={seiteX} onChange={(e) => setSeiteX(e.target.value as RandSeiteX)}>
                <option value="links">von links</option>
                <option value="rechts">von rechts</option>
                <option value="mitte">Mitte X</option>
              </select>
            </label>
            {seiteX !== "mitte" && (
              <label>
                Abstand X (mm)
                <input inputMode="decimal" value={abstandX} onChange={(e) => setAbstandX(e.target.value)} />
              </label>
            )}
            <label>
              Y-Richtung
              <select value={seiteY} onChange={(e) => setSeiteY(e.target.value as RandSeiteY)}>
                <option value="unten">von unten</option>
                <option value="oben">von oben</option>
                <option value="mitte">Mitte Y</option>
              </select>
            </label>
            {seiteY !== "mitte" && (
              <label>
                Abstand Y (mm)
                <input inputMode="decimal" value={abstandY} onChange={(e) => setAbstandY(e.target.value)} />
              </label>
            )}
          </>
        )}
        {istRund && (lage === "polar" || lage === "rand") && (
          <>
            <label>
              Abstand vom Außenrand (mm)
              <input inputMode="decimal" value={randAbstandRund} onChange={(e) => setRandAbstandRund(e.target.value)} />
            </label>
            <label>
              Winkel (°)
              <input inputMode="decimal" value={winkelRund} onChange={(e) => setWinkelRund(e.target.value)} />
            </label>
          </>
        )}
      </div>
      <button type="button" className="primaer" data-testid="bohrung-setzen" onClick={setzen}>
        Bohrung setzen
      </button>
    </div>
  );
}
