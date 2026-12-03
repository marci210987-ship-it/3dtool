import { useEffect, useState } from "react";
import { formatMm, MASS_MIN_MM, pruefeMass, type MassArt } from "./masspruefung";
import type { Bedingung, RandSeiteX, RandSeiteY } from "./bedingungen";
import { aussenBox, bodenDickeUnterLoch, bereinigen, bereinigenFein, bohrungsBezug, bohrungsOberkante, formMitte, gesamthoehe, istGedreht3d, KOPPELBARE_TYPEN, type Eigenteil, type Form } from "./zeichnen";

/**
 * Anforderungsänderung 0.9.4-beta.8: Die Vorabprüfung der Materialtiefe ist abgeschaltet. Der Anwender entscheidet selbst, ob eine
 * Bohrung durchgeht. Der Code (`bodenDickeUnterLoch`) bleibt für eine optionale spätere Verwendung erhalten.
 */
export const SACKLOCH_VORABPRUEFUNG = false;
const SACKLOCH_DURCHBRUCH = "Das Sackloch würde das Bauteil durchbrechen. Verringere die Bohrtiefe oder wähle eine Durchgangsbohrung.";

export interface Bezugsmitte {
  x: number;
  y: number;
  name: string;
  form?: Form;
  /** Index der Bezugsform in `teil.formen` */
  index?: number;
  /** Keine Form gewählt: erste bohrbare Form, im Panel sichtbar benannt */
  automatisch?: boolean;
  fehler?: string;
}

function formName(f: Form): string {
  if (f.typ === "kreis") return `Kreis Ø ${formatMm(f.r * 2)} mm`;
  if (f.typ === "rechteck") return `Rechteck ${f.b}×${f.t} mm`;
  if (f.typ === "ellipse") return `Ellipse ${formatMm(f.rx * 2)}×${formatMm(f.ry * 2)} mm`;
  if (f.typ === "kegel") return `Kegel Ø ${formatMm(f.r * 2)} mm`;
  if (f.typ === "kugel") return `Kugel Ø ${formatMm(f.r * 2)} mm`;
  if (f.typ === "polygon") return `Vieleck (${f.punkte.length} Ecken)`;
  return "Grundform";
}

/** Bezug für Bohrung und Lochkreis: die gewählte Form (jeder bohrbare Typ), nie still eine andere (B9-01). */
function bezugsMitte(teil: Eigenteil, auswahl: number | null): Bezugsmitte {
  const { bezug, fehler } = bohrungsBezug(teil, auswahl);
  if (fehler) return { x: 45, y: 45, name: "keine gültige Form gewählt", fehler };
  if (!bezug) return { x: 45, y: 45, name: "Mitte (45 / 45 mm)" };
  const [mx, my] = formMitte(bezug.form);
  return { x: mx, y: my, name: formName(bezug.form) + (bezug.automatisch ? " (erste Form, keine Form gewählt)" : ""), form: bezug.form, index: bezug.index, automatisch: bezug.automatisch };
}

export interface LochkreisVorschau {
  mx: number;
  my: number;
  anzahl: number;
  bohrungD: number;
  teilkreisD: number;
  startWinkel: number;
}

export function LochkreisPanel({
  teil,
  auswahl,
  onAnwenden,
  onVorschau,
  onAbbrechen,
}: {
  teil: Eigenteil;
  auswahl: number | null;
  onAnwenden: (neu: Eigenteil, auswahlIndex: number) => void;
  onVorschau?: (v: LochkreisVorschau | null) => void;
  onAbbrechen?: () => void;
}) {
  const [anzahl, setAnzahl] = useState("10");
  const [bohrungD, setBohrungD] = useState("12");
  const [teilkreisD, setTeilkreisD] = useState("65");
  const [startWinkel, setStartWinkel] = useState("0");
  const [bearbeiteId, setBearbeiteId] = useState<string>("");
  const [fehler, setFehler] = useState("");

  const bezug = bezugsMitte(teil, auswahl);
  const kreise = Array.from(
    new Set(teil.formen.map((f) => f.lochkreis_id).filter((id): id is string => Boolean(id))),
  );

  const nNum = Math.round(Number(anzahl.replace(",", ".")));
  const bdNum = Number(bohrungD.replace(",", "."));
  const tdNum = Number(teilkreisD.replace(",", "."));
  const swNum = Number(startWinkel.replace(",", ".")) || 0;

  useEffect(() => {
    if (!onVorschau) return;
    if (Number.isFinite(nNum) && nNum >= 2 && Number.isFinite(bdNum) && bdNum >= MASS_MIN_MM && Number.isFinite(tdNum) && tdNum > 0) {
      onVorschau({ mx: bezug.x, my: bezug.y, anzahl: nNum, bohrungD: bdNum, teilkreisD: tdNum, startWinkel: swNum });
    } else {
      onVorschau(null);
    }
    return () => onVorschau(null);
  }, [bezug.x, bezug.y, nNum, bdNum, tdNum, swNum, onVorschau]);

  const warnungen: string[] = [];
  if (Number.isFinite(nNum) && nNum >= 2 && Number.isFinite(bdNum) && Number.isFinite(tdNum) && tdNum > 0) {
    const abstand = tdNum * Math.sin(Math.PI / nNum);
    if (abstand < bdNum - 0.05) {
      warnungen.push(`Bohrungen überschneiden sich (Abstand ${formatMm(abstand)} mm < Ø ${formatMm(bdNum)} mm).`);
    }
    if (bezug.form?.typ === "kreis" && tdNum / 2 + bdNum / 2 > bezug.form.r) {
      warnungen.push("Mindestens eine Bohrung ragt über den Außenrand hinaus.");
    }
    if (bezug.form?.typ === "rechteck" && (tdNum / 2 + bdNum / 2 > Math.min(bezug.form.b, bezug.form.t) / 2)) {
      warnungen.push("Mindestens eine Bohrung ragt über die Grundplatte hinaus.");
    }
  }

  function erzeugen() {
    if (bezug.fehler) return setFehler(bezug.fehler);
    if (!Number.isFinite(nNum) || nNum < 2 || nNum > 100) return setFehler("Anzahl muss zwischen 2 und 100 liegen.");
    if (!Number.isFinite(bdNum) || bdNum < MASS_MIN_MM) return setFehler("Bohrungsdurchmesser muss mindestens 0,05 mm sein.");
    if (!Number.isFinite(tdNum) || tdNum <= 0) return setFehler("Teilkreisdurchmesser muss größer als 0 mm sein.");

    const basisFormen = bearbeiteId ? teil.formen.filter((f) => f.lochkreis_id !== bearbeiteId) : [...teil.formen];
    if (basisFormen.length + nNum > 200) return setFehler("Zu viele Formen im Teil (höchstens 200).");

    const lkId = bearbeiteId || `lk-${crypto.randomUUID().slice(0, 8)}`;
    const rLoch = bereinigenFein(bdNum / 2);
    const rKreis = tdNum / 2;
    const formen: Form[] = [...basisFormen];
    for (let k = 0; k < nNum; k++) {
      const grad = swNum + (360 * k) / nNum;
      const rad = (grad * Math.PI) / 180;
      formen.push({
        typ: "kreis",
        fid: crypto.randomUUID(),
        lochkreis_id: lkId,
        name: `Lochkreis ${k + 1}/${nNum}`,
        x: bereinigen(bezug.x + rKreis * Math.cos(rad)),
        y: bereinigen(bezug.y + rKreis * Math.sin(rad)),
        r: rLoch,
        loch: true,
      });
    }
    setFehler("");
    setBearbeiteId(lkId);
    onAnwenden({ ...teil, formen }, formen.length - 1);
  }

  return (
    <div className="werkzeug-panel" data-testid="lochkreis-panel">
      <h3>Lochkreis erstellen</h3>
      <p className="leise">Mittelpunkt automatisch von: <strong>{bezug.name}</strong> ({bezug.x} / {bezug.y} mm)</p>
      {bezug.fehler && <p className="alarm" role="alert" data-testid="lk-bezug-fehler">{bezug.fehler}</p>}
      <svg viewBox="0 0 120 68" style={{ width: "100%", maxHeight: 68, marginBottom: "0.35rem" }} aria-hidden="true">
        <circle cx="36" cy="34" r="24" fill="none" stroke="currentColor" strokeOpacity="0.45" strokeDasharray="3 2" />
        <circle cx="36" cy="34" r="2" fill="currentColor" />
        {[0, 60, 120, 180, 240, 300].map((g) => (
          <circle key={g} cx={36 + 24 * Math.cos((g * Math.PI) / 180)} cy={34 - 24 * Math.sin((g * Math.PI) / 180)} r="3.6" fill="#00ae42" fillOpacity="0.28" stroke="#00ae42" />
        ))}
        <line x1="36" y1="34" x2="60" y2="34" stroke="#00ae42" strokeWidth="1" />
        <text x="66" y="24" fontSize="8" fill="currentColor">TK-Ø: gestrichelter Kreis</text>
        <text x="66" y="38" fontSize="8" fill="currentColor">0°: rechts (3 Uhr)</text>
        <text x="66" y="52" fontSize="8" fill="currentColor">Ø: Bohrungsgröße</text>
      </svg>
      {kreise.length > 0 && (
        <label style={{ marginBottom: "0.4rem" }}>
          Vorhandenen Lochkreis bearbeiten
          <select
            data-testid="lk-bestand"
            value={bearbeiteId}
            onChange={(e) => {
              const id = e.target.value;
              setBearbeiteId(id);
              const gruppe = teil.formen.filter((f) => f.lochkreis_id === id && f.typ === "kreis");
              if (gruppe.length >= 2 && gruppe[0].typ === "kreis") {
                setAnzahl(String(gruppe.length));
                setBohrungD(String(bereinigenFein(gruppe[0].r * 2)).replace(".", ","));
                const dMitte = Math.hypot(gruppe[0].x - bezug.x, gruppe[0].y - bezug.y) * 2;
                if (dMitte > 0.5) setTeilkreisD(String(bereinigen(dMitte)));
                const w0 = (Math.atan2(gruppe[0].y - bezug.y, gruppe[0].x - bezug.x) * 180) / Math.PI;
                setStartWinkel(String(Math.round(w0)));
              }
            }}
          >
            <option value="">Neuen Lochkreis anlegen</option>
            {kreise.map((id, idx) => (
              <option key={id} value={id}>Lochkreis {idx + 1} ({teil.formen.filter((f) => f.lochkreis_id === id).length} Bohrungen)</option>
            ))}
          </select>
        </label>
      )}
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
      {warnungen.length > 0 && (
        <div className="alarm" role="alert" data-testid="lk-warnung">
          {warnungen.map((w) => (<p key={w}>{w}</p>))}
        </div>
      )}
      {fehler && <p className="alarm" role="alert">{fehler}</p>}
      <div className="knopfzeile">
        <button type="button" className="primaer" data-testid="lochkreis-erzeugen" onClick={erzeugen}>
          {bearbeiteId ? "Lochkreis aktualisieren" : "Lochkreis erzeugen"}
        </button>
        {onAbbrechen && (
          <button type="button" onClick={onAbbrechen}>
            Abbrechen
          </button>
        )}
      </div>
    </div>
  );
}

import type { Seite } from "./zeichnen";

export interface BohrungVorschau {
  flaeche: "oben" | "unten" | Seite;
  x: number;
  y: number;
  z: number;
  d: number;
  tiefe: number;
}

export function BohrungPanel({
  teil,
  auswahl,
  vorgabeFlaeche,
  onAnwenden,
  onVorschau,
  onAbbrechen,
}: {
  teil: Eigenteil;
  auswahl: number | null;
  vorgabeFlaeche?: { flaeche: "oben" | Seite; x: number; y: number; z: number; key: number } | null;
  onAnwenden: (neu: Eigenteil, auswahlIndex: number) => void;
  onVorschau?: (v: BohrungVorschau | null) => void;
  onAbbrechen?: () => void;
}) {
  const [bohrArt, setBohrArt] = useState<"durchgang" | "sackloch" | "senkung" | "schraube">("durchgang");
  const [flaeche, setFlaeche] = useState<"oben" | Seite>("oben");
  const [tiefe, setTiefe] = useState("4");
  const [senkD, setSenkD] = useState("10");
  const [schraube, setSchraube] = useState<"m3" | "m4" | "m5">("m4");
  const [durchmesser, setDurchmesser] = useState("14");
  const [lage, setLage] = useState<"mittig" | "rand" | "polar">("mittig");
  const [seiteX, setSeiteX] = useState<RandSeiteX>("links");
  const [abstandX, setAbstandX] = useState("10");
  const [seiteY, setSeiteY] = useState<RandSeiteY>("unten");
  const [abstandY, setAbstandY] = useState("10");
  const [randAbstandRund, setRandAbstandRund] = useState("10");
  const [winkelRund, setWinkelRund] = useState("0");
  const [wandPos, setWandPos] = useState("20");
  const [wandZ, setWandZ] = useState(String(bereinigen(teil.hoehe_mm / 2)));
  const [wandLage, setWandLage] = useState<"mittig" | "rand" | "frei">("mittig");
  const [wandSeiteH, setWandSeiteH] = useState<"links" | "rechts" | "mitte">("links");
  const [wandAbstandH, setWandAbstandH] = useState("10");
  const [wandSeiteV, setWandSeiteV] = useState<"unten" | "oben" | "mitte">("mitte");
  const [wandAbstandV, setWandAbstandV] = useState("5");
  const [bohrFehler, setBohrFehler] = useState<Record<string, string>>({});
  /** Markierung eines ungültigen Feldes (QA-001); Tippen löscht die Meldung des Feldes. */
  const fk = (schluessel: string) => ({
    className: bohrFehler[schluessel] ? "eingabe-ungueltig" : undefined,
    "aria-invalid": bohrFehler[schluessel] ? (true as const) : undefined,
    title: bohrFehler[schluessel],
  });
  const loescheFehler = (schluessel: string) =>
    setBohrFehler((alt) => (alt[schluessel] ? Object.fromEntries(Object.entries(alt).filter(([k]) => k !== schluessel)) : alt));

  useEffect(() => {
    if (!vorgabeFlaeche) return;
    setFlaeche(vorgabeFlaeche.flaeche);
    if (vorgabeFlaeche.flaeche !== "oben") {
      const pos = vorgabeFlaeche.flaeche === "vorne" || vorgabeFlaeche.flaeche === "hinten" ? vorgabeFlaeche.x : vorgabeFlaeche.y;
      setWandPos(String(bereinigen(pos)));
      setWandZ(String(bereinigen(Math.max(1, vorgabeFlaeche.z))));
      setWandLage("frei");
    }
  }, [vorgabeFlaeche]);

  const bezug = bezugsMitte(teil, auswahl);
  const istRund = bezug.form?.typ === "kreis";
  // Ein Sackloch misst seine Tiefe von der Oberseite: an einer gedrehten Form ist sie nicht waagerecht (Hinweis auf „Auf Fläche“).
  const bezugGedreht = bohrArt === "sackloch" && flaeche === "oben" && bezug.form !== undefined && istGedreht3d(bezug.form);
  const bezugsHinweis =
    bezug.fehler ??
    (bezugGedreht
      ? "Die gewählte Form ist gedreht: Eine Sacklochtiefe von der Oberseite ist dort nicht eindeutig. Für Bohrungen auf geneigten Flächen das Werkzeug „Auf Fläche“ verwenden."
      : null);
  const ohneKopplung = flaeche === "oben" && bezug.form !== undefined && !KOPPELBARE_TYPEN.includes(bezug.form.typ);

  const SCHRAUBE_WERTE = {
    m3: { d: 3.4, senk: 6.2 },
    m4: { d: 4.5, senk: 8.4 },
    m5: { d: 5.5, senk: 10.4 },
  };

  function seitenPosition(box: [number, number, number, number]): { pos: number; z: number; fehler: string | null } {
    const [hMin, hMax] = flaeche === "vorne" || flaeche === "hinten" ? [box[0], box[2]] : [box[1], box[3]];
    const h = gesamthoehe(teil);
    let pos: number;
    let z: number;
    if (wandLage === "mittig") {
      pos = (hMin + hMax) / 2;
      z = h / 2;
    } else if (wandLage === "rand") {
      const ah = Number(wandAbstandH.replace(",", "."));
      const av = Number(wandAbstandV.replace(",", "."));
      if ((wandSeiteH !== "mitte" && !Number.isFinite(ah)) || (wandSeiteV !== "mitte" && !Number.isFinite(av))) {
        return { pos: NaN, z: NaN, fehler: "Bitte gültige Zahlen für die Randabstände eingeben." };
      }
      pos = wandSeiteH === "links" ? hMin + ah : wandSeiteH === "rechts" ? hMax - ah : (hMin + hMax) / 2;
      z = wandSeiteV === "unten" ? av : wandSeiteV === "oben" ? h - av : h / 2;
    } else {
      pos = Number(wandPos.replace(",", "."));
      z = Number(wandZ.replace(",", "."));
      if (!Number.isFinite(pos) || !Number.isFinite(z)) {
        return { pos: NaN, z: NaN, fehler: "Bitte gültige Zahlen für Position und Höhe eingeben." };
      }
    }
    if (pos < hMin || pos > hMax || z < 0 || z > h) {
      return { pos, z, fehler: "Position liegt außerhalb der ausgewählten Seitenfläche." };
    }
    return { pos: bereinigen(pos), z: bereinigen(z), fehler: null };
  }

  const seitenBox = aussenBox(teil) ?? [0, 0, 90, 90];
  const seitenErgebnis = flaeche !== "oben" ? seitenPosition(seitenBox) : null;

  useEffect(() => {
    if (!onVorschau) return;
    const effD = bohrArt === "schraube" ? SCHRAUBE_WERTE[schraube].d : Number(durchmesser.replace(",", "."));
    if (!Number.isFinite(effD) || effD < MASS_MIN_MM) {
      onVorschau(null);
      return;
    }
    const gx = teil.x_mm ?? 0;
    const gy = teil.y_mm ?? 0;
    const gz = teil.z_mm ?? 0;
    const box = aussenBox(teil) ?? [0, 0, 90, 90];
    if (flaeche !== "oben") {
      const { pos, z, fehler } = seitenPosition(box);
      if (fehler || !Number.isFinite(pos) || !Number.isFinite(z)) {
        onVorschau(null);
        return;
      }
      const tTiefe = bohrArt === "sackloch" ? Math.max(MASS_MIN_MM, Number(tiefe.replace(",", ".")) || 4) : Math.max(6, (box[2] - box[0]) * 0.4);
      const x = flaeche === "links" ? gx + box[0] : flaeche === "rechts" ? gx + box[2] : gx + pos;
      const y = flaeche === "vorne" ? gy + box[1] : flaeche === "hinten" ? gy + box[3] : gy + pos;
      onVorschau({ flaeche, x, y, z: gz + z, d: effD, tiefe: tTiefe });
      return;
    }
    let vx = bezug.x;
    let vy = bezug.y;
    if (istRund && lage === "polar" && bezug.form?.typ === "kreis") {
      const ab = Number(randAbstandRund.replace(",", ".")) || 0;
      const w = ((Number(winkelRund.replace(",", ".")) || 0) * Math.PI) / 180;
      const rad = Math.max(0, bezug.form.r - ab);
      vx = bereinigen(bezug.x + rad * Math.cos(w));
      vy = bereinigen(bezug.y + rad * Math.sin(w));
    } else if (lage === "rand" && bezug.form) {
      const ax = Number(abstandX.replace(",", ".")) || 0;
      const ay = Number(abstandY.replace(",", ".")) || 0;
      const [bx0, by0, bx1, by1] =
        bezug.form.typ === "rechteck"
          ? [bezug.form.x, bezug.form.y, bezug.form.x + bezug.form.b, bezug.form.y + bezug.form.t]
          : [box[0], box[1], box[2], box[3]];
      vx = seiteX === "links" ? bx0 + ax : seiteX === "rechts" ? bx1 - ax : (bx0 + bx1) / 2;
      vy = seiteY === "unten" ? by0 + ay : seiteY === "oben" ? by1 - ay : (by0 + by1) / 2;
    }
    // Oberkante der gewählten Form (nicht die Standardhöhe des Bauteils): B8-01
    const oben = bohrungsOberkante(teil, bezug.form, vx, vy);
    const h = bohrArt === "sackloch" ? Math.max(MASS_MIN_MM, Number(tiefe.replace(",", ".")) || 4) : Math.max(2, oben + 2);
    const zStart = bohrArt === "sackloch" ? Math.max(0, oben - h) : -1;
    onVorschau({ flaeche: "oben", x: gx + vx, y: gy + vy, z: gz + zStart + h / 2, d: effD, tiefe: h });
  }, [onVorschau, teil, auswahl, bohrArt, flaeche, tiefe, schraube, durchmesser, lage, seiteX, abstandX, seiteY, abstandY, randAbstandRund, winkelRund, wandPos, wandZ, wandLage, wandSeiteH, wandAbstandH, wandSeiteV, wandAbstandV, bezug.x, bezug.y, bezug.form, istRund]);

  useEffect(() => () => onVorschau?.(null), [onVorschau]);

  function setzen() {
    const f: Record<string, string> = {};
    const gepr = (k: string, name: string, text: string, art: MassArt) => {
      const p = pruefeMass(text, art, name);
      if (!p.ok) {
        f[k] = p.meldung;
        return NaN;
      }
      return p.wert;
    };
    const effD = bohrArt === "schraube" ? SCHRAUBE_WERTE[schraube].d : gepr("d", "Der Durchmesser", durchmesser, "laenge");
    if (bohrArt !== "schraube" && !f.d && effD < MASS_MIN_MM) f.d = "Der Durchmesser muss mindestens 0,05 mm betragen.";
    const tiefeW = bohrArt === "sackloch" ? gepr("tiefe", "Die Tiefe", tiefe, "laenge") : 0;
    const senkW = bohrArt === "senkung" ? gepr("senkD", "Der Senkungsdurchmesser", senkD, "laenge") : 0;
    if (bohrArt === "senkung" && !f.senkD && !f.d && senkW <= effD) f.senkD = "Der Senkungsdurchmesser muss größer als der Bohrungsdurchmesser sein.";
    let axW = 0;
    let ayW = 0;
    let abRund = 0;
    let wRund = 0;
    if (flaeche === "oben" && lage === "rand" && !istRund) {
      if (seiteX !== "mitte") axW = gepr("ax", "Der Abstand X", abstandX, "nichtnegativ");
      if (seiteY !== "mitte") ayW = gepr("ay", "Der Abstand Y", abstandY, "nichtnegativ");
    }
    if (flaeche === "oben" && istRund && lage === "polar") {
      abRund = gepr("abRund", "Der Randabstand", randAbstandRund, "nichtnegativ");
      wRund = gepr("wRund", "Der Winkel", winkelRund, "frei");
    }
    if (flaeche === "oben" && bezugsHinweis) f.bezug = bezugsHinweis;
    setBohrFehler(f);
    if (Object.keys(f).length > 0) return; // keine Geometrieänderung bei ungültiger Eingabe
    if (flaeche !== "oben") {
      const { pos, z, fehler } = seitenPosition(seitenBox);
      if (fehler) return;
      const sl = {
        seite: flaeche,
        art: "rund" as const,
        pos_mm: pos,
        z_mm: z,
        d_mm: effD,
        tiefe_mm: bohrArt === "sackloch" ? tiefeW : 0,
        ...(bohrArt === "sackloch" ? { sackloch: true } : {}),
      };
      onAnwenden({ ...teil, seitenloecher: [...(teil.seitenloecher ?? []), sl] }, auswahl ?? 0);
      return;
    }

    const r = bereinigenFein(effD / 2);
    const formen: Form[] = teil.formen.map((f) => ({ ...f, fid: f.fid || crypto.randomUUID() }));
    const bedingungen: Bedingung[] = [...(teil.bedingungen || [])];
    // Bezug der Mittig-/Randabstand-Bedingung ist die gewählte Form (dieselbe, auf deren Mitte und Oberkante gebohrt wird), nicht
    // zwingend die erste: sonst springt das Loch bei mehreren Körpern auf den ersten.
    const bezugForm = bezug.index !== undefined ? formen[bezug.index] : undefined;
    const koppelbar = bezugForm !== undefined && KOPPELBARE_TYPEN.includes(bezugForm.typ);
    const lochId = crypto.randomUUID();
    let x = bezug.x;
    let y = bezug.y;

    if (istRund && lage === "polar" && bezug.form?.typ === "kreis") {
      const ab = abRund;
      const w = (wRund * Math.PI) / 180;
      const rad = Math.max(0, bezug.form.r - ab);
      x = bereinigen(bezug.x + rad * Math.cos(w));
      y = bereinigen(bezug.y + rad * Math.sin(w));
    }

    const extra: Partial<Extract<Form, { typ: "kreis" }>> = {};
    if (bohrArt === "sackloch") {
      const t = tiefeW;
      // Vorabprüfung (B4-01): Unter dem Lochboden muss Material bleiben. Keine automatische Kürzung; verbindlich prüft das Backend.
      // Der Bohrungsstart ist die Oberkante der gewählten Form (z_mm + Höhe), nicht die Standardhöhe des Bauteils (B8-01).
      const oberkante = bohrungsOberkante(teil, bezug.form, x, y);
      const boden = SACKLOCH_VORABPRUEFUNG ? bodenDickeUnterLoch(teil, x, y, bereinigenFein(oberkante - t)) : null;
      if (boden !== null && boden <= 1e-9) {
        setBohrFehler({ tiefe: SACKLOCH_DURCHBRUCH });
        return;
      }
      extra.sackloch = true;
      extra.z_mm = Math.max(0, bereinigenFein(oberkante - t));
      extra.h_mm = bereinigenFein(t + 1);
      // Tiefe von der Oberkante der Bezugsform: Das Loch folgt Änderungen von Z, Höhe und Position der Form (B9-02)
      if (bezugForm?.fid) {
        extra.bezug_fid = bezugForm.fid;
        extra.bezug_tiefe_mm = t;
      }
    } else if (bohrArt === "senkung") {
      extra.senk_art = "senkung";
      extra.senk_d_mm = senkW;
      extra.senk_seite = "oben";
    } else if (bohrArt === "schraube") {
      extra.senk_art = "senkung";
      extra.senk_d_mm = SCHRAUBE_WERTE[schraube].senk;
      extra.senk_seite = "oben";
    }

    formen.push({ typ: "kreis", fid: lochId, x, y, r, loch: true, ...extra });
    if (bezugForm?.fid && koppelbar && lage === "mittig") {
      bedingungen.push({ art: "mittig", quelle: bezugForm.fid, ziel: lochId });
    } else if (bezugForm?.fid && koppelbar && lage === "rand" && !istRund) {
      bedingungen.push({
        art: "randabstand",
        quelle: bezugForm.fid,
        ziel: lochId,
        seite_x: seiteX,
        abstand_x: axW,
        seite_y: seiteY,
        abstand_y: ayW,
      });
    }
    onAnwenden({ ...teil, formen, bedingungen }, formen.length - 1);
  }

  return (
    <div className="werkzeug-panel" data-testid="bohrung-panel">
      <h3>Bohrung setzen</h3>
      <p className="leise" data-testid="bohrung-bezug">Bezug: <strong>{bezug.name}</strong></p>
      {flaeche === "oben" && ohneKopplung && !bezug.fehler && (
        <p className="leise" data-testid="bohrung-ohne-kopplung">Diese Form unterstützt keine Kopplung: Das Loch wird mittig gesetzt, folgt der Form aber nicht bei einer späteren Verschiebung.</p>
      )}
      <div className="formular-kompakt">
        <label>
          Bohrungsart
          <select data-testid="bohrung-typ" value={bohrArt} onChange={(e) => setBohrArt(e.target.value as typeof bohrArt)}>
            <option value="durchgang">Durchgangsbohrung</option>
            <option value="sackloch">Sackloch</option>
            <option value="senkung">Senkung (90°)</option>
            <option value="schraube">Schraubenloch</option>
          </select>
        </label>
        <label>
          Fläche / Seite
          <select data-testid="bohrung-flaeche" value={flaeche} onChange={(e) => setFlaeche(e.target.value as typeof flaeche)}>
            <option value="oben">Oberseite (Draufsicht)</option>
            <option value="vorne">Seitenwand vorne</option>
            <option value="hinten">Seitenwand hinten</option>
            <option value="links">Seitenwand links</option>
            <option value="rechts">Seitenwand rechts</option>
          </select>
        </label>
        {bohrArt === "schraube" ? (
          <label>
            Schraube
            <select data-testid="bohrung-schraube" value={schraube} onChange={(e) => setSchraube(e.target.value as "m3" | "m4" | "m5")}>
              <option value="m3">M3 (Ø 3,4 mm)</option>
              <option value="m4">M4 (Ø 4,5 mm)</option>
              <option value="m5">M5 (Ø 5,5 mm)</option>
            </select>
          </label>
        ) : (
          <label>
            Durchmesser Ø (mm)
            <input data-testid="bohrung-d" inputMode="decimal" value={durchmesser} {...fk("d")} onChange={(e) => { setDurchmesser(e.target.value); loescheFehler("d"); }} />
          </label>
        )}
        {bohrArt === "sackloch" && (
          <label>
            Tiefe (mm)
            <input data-testid="bohrung-tiefe" inputMode="decimal" value={tiefe} {...fk("tiefe")} onChange={(e) => { setTiefe(e.target.value); loescheFehler("tiefe"); }} />
          </label>
        )}
        {bohrArt === "senkung" && flaeche === "oben" && (
          <label>
            Senkungs-Ø (mm)
            <input data-testid="bohrung-senk-d" inputMode="decimal" value={senkD} {...fk("senkD")} onChange={(e) => { setSenkD(e.target.value); loescheFehler("senkD"); }} />
          </label>
        )}
        {flaeche !== "oben" ? (
          <>
            <label>
              Platzierung auf Fläche
              <select data-testid="bohrung-wand-lage" value={wandLage} onChange={(e) => setWandLage(e.target.value as "mittig" | "rand" | "frei")}>
                <option value="mittig">Mittig auf Seitenfläche</option>
                <option value="rand">Über Randabstände</option>
                <option value="frei">Freie Position (mm)</option>
              </select>
            </label>
            {wandLage === "rand" && (
              <>
                <label>
                  Horizontal
                  <select data-testid="bohrung-wand-seite-h" value={wandSeiteH} onChange={(e) => setWandSeiteH(e.target.value as "links" | "rechts" | "mitte")}>
                    <option value="links">von linker Kante</option>
                    <option value="rechts">von rechter Kante</option>
                    <option value="mitte">Mittig (horizontal)</option>
                  </select>
                </label>
                {wandSeiteH !== "mitte" && (
                  <label>
                    Abstand horizontal (mm)
                    <input data-testid="bohrung-wand-abstand-h" inputMode="decimal" value={wandAbstandH} onChange={(e) => setWandAbstandH(e.target.value)} />
                  </label>
                )}
                <label>
                  Vertikal
                  <select data-testid="bohrung-wand-seite-v" value={wandSeiteV} onChange={(e) => setWandSeiteV(e.target.value as "unten" | "oben" | "mitte")}>
                    <option value="unten">von unterer Kante</option>
                    <option value="oben">von oberer Kante</option>
                    <option value="mitte">Mittig (Höhe)</option>
                  </select>
                </label>
                {wandSeiteV !== "mitte" && (
                  <label>
                    Abstand vertikal (mm)
                    <input data-testid="bohrung-wand-abstand-v" inputMode="decimal" value={wandAbstandV} onChange={(e) => setWandAbstandV(e.target.value)} />
                  </label>
                )}
              </>
            )}
            {wandLage === "frei" && (
              <>
                <label>
                  Entlang Wand (mm)
                  <input data-testid="bohrung-wand-pos" inputMode="decimal" value={wandPos} onChange={(e) => setWandPos(e.target.value)} />
                </label>
                <label>
                  Höhe z (mm)
                  <input data-testid="bohrung-wand-z" inputMode="decimal" value={wandZ} onChange={(e) => setWandZ(e.target.value)} />
                </label>
              </>
            )}
            {seitenErgebnis?.fehler && (
              <p className="hinweis" data-testid="bohrung-fehler" style={{ color: "#dc2626" }}>
                {seitenErgebnis.fehler}
              </p>
            )}
          </>
        ) : (
          <>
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
                    <input inputMode="decimal" value={abstandX} {...fk("ax")} onChange={(e) => { setAbstandX(e.target.value); loescheFehler("ax"); }} />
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
                    <input inputMode="decimal" value={abstandY} {...fk("ay")} onChange={(e) => { setAbstandY(e.target.value); loescheFehler("ay"); }} />
                  </label>
                )}
              </>
            )}
            {istRund && (lage === "polar" || lage === "rand") && (
              <>
                <label>
                  Abstand vom Außenrand (mm)
                  <input inputMode="decimal" value={randAbstandRund} {...fk("abRund")} onChange={(e) => { setRandAbstandRund(e.target.value); loescheFehler("abRund"); }} />
                </label>
                <label>
                  Winkel (°)
                  <input inputMode="decimal" value={winkelRund} {...fk("wRund")} onChange={(e) => { setWinkelRund(e.target.value); loescheFehler("wRund"); }} />
                </label>
              </>
            )}
          </>
        )}
      </div>
      <div className="knopfzeile">
        <button type="button" className="primaer" data-testid="bohrung-setzen" disabled={Boolean(seitenErgebnis?.fehler) || (flaeche === "oben" && Boolean(bezugsHinweis))} onClick={setzen}>
          Bohrung setzen
        </button>
        {onAbbrechen && (
          <button type="button" onClick={onAbbrechen}>
            Abbrechen
          </button>
        )}
      </div>
      {flaeche === "oben" && bezugsHinweis && (
        <p className="alarm" role="alert" data-testid="bohrung-bezug-fehler">{bezugsHinweis}</p>
      )}
      {Object.keys(bohrFehler).length > 0 && (
        <ul className="feld-fehler" role="alert" data-testid="bohrung-fehler">
          {Object.values(bohrFehler).map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
