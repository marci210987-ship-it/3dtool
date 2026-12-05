import { formatMm, MASS_MIN_MM } from "./masspruefung";
import { useState } from "react";
import type { Eigenteil, Form } from "./zeichnen";

export type RandSeiteX = "links" | "rechts" | "mitte" | "frei";
export type RandSeiteY = "unten" | "oben" | "mitte" | "frei";

export interface Bedingung {
  art: "mittig" | "abstand" | "randabstand" | "gleich" | "parallel" | "breite_gleich" | "tiefe_gleich" | "verteilt_x" | "verteilt_y";
  quelle: string;
  ziel: string;
  dx?: number;
  dy?: number;
  seite_x?: RandSeiteX;
  abstand_x?: number;
  seite_y?: RandSeiteY;
  abstand_y?: number;
  index?: number;
  anzahl?: number;
}
/** Formen, deren Position der Mittelpunkt (x, y) festlegt; beim Rechteck ist (x, y) die Ecke links unten. */
const zentriert = (f: Form): boolean => f.typ === "kreis" || f.typ === "ellipse" || f.typ === "kegel" || f.typ === "kugel";
const FEHLER_TYP = "Bedingungen unterstützen Rechtecke, Kreise, Ellipsen, Kegel und Kugeln.";
const mitte = (f: Form): [number, number] => {
  if (zentriert(f)) return [(f as { x: number }).x, (f as { y: number }).y];
  if (f.typ === "rechteck") return [f.x + f.b / 2, f.y + f.t / 2];
  throw new Error(FEHLER_TYP);
};
const box = (f: Form): [number, number, number, number] => {
  if (f.typ === "kreis" || f.typ === "kugel") return [f.x - f.r, f.y - f.r, f.x + f.r, f.y + f.r];
  if (f.typ === "kegel") {
    const rm = Math.max(f.r, f.r2 ?? 0);
    return [f.x - rm, f.y - rm, f.x + rm, f.y + rm];
  }
  if (f.typ === "ellipse") {
    const w = ((f.winkel ?? 0) * Math.PI) / 180;
    const hx = Math.hypot(f.rx * Math.cos(w), f.ry * Math.sin(w));
    const hy = Math.hypot(f.rx * Math.sin(w), f.ry * Math.cos(w));
    return [f.x - hx, f.y - hy, f.x + hx, f.y + hy];
  }
  if (f.typ === "rechteck") return [f.x, f.y, f.x + f.b, f.y + f.t];
  throw new Error(FEHLER_TYP);
};

/**
 * Maß aus einer Kopplung (Breite/Tiefe koppeln). Liegt das Ergebnis unter der geometrischen Mindestgröße, wird die Bedingung
 * abgelehnt, statt das Maß still auf die Mindestgröße anzuheben (B4-04). Der Aufrufer behält die letzte gültige Geometrie.
 */
function kopplungsmass(wert: number, name: string): number {
  const fein = Math.round(wert * 1e9) / 1e9;
  if (!Number.isFinite(fein) || fein < MASS_MIN_MM) {
    throw new Error(
      `Die Kopplung ergibt für die ${name} ${Number.isFinite(fein) ? formatMm(fein, 3, true) : "keinen gültigen Wert"} mm, mindestens ${String(MASS_MIN_MM).replace(".", ",")} mm sind nötig. Bitte den Versatz ändern.`,
    );
  }
  return fein;
}

/** Gerichteter, zyklenfreier Graph: zuerst Bezug, dann davon abhängige Formen berechnen. */
export function bedingungenAnwenden(teil: Eigenteil): Eigenteil {
  const regeln = teil.bedingungen || [];
  if (!regeln.length) return teil;
  const formen = teil.formen.map((f) => ({ ...f }));
  const ids = new Map<string, Form>();
  formen.forEach((f) => {
    if (f.fid) {
      if (ids.has(f.fid)) throw new Error("Formkennungen sind doppelt vorhanden.");
      ids.set(f.fid, f);
    }
  });
  const felder = new Set<string>();
  regeln.forEach((r) => {
    if (!ids.has(r.quelle) || !ids.has(r.ziel)) throw new Error("Bezugsform fehlt.");
    if (r.quelle === r.ziel) throw new Error("Eine Form kann nicht ihr eigener Bezug sein.");
    if (!["mittig", "abstand", "randabstand", "gleich", "parallel", "breite_gleich", "tiefe_gleich", "verteilt_x", "verteilt_y"].includes(r.art)) throw new Error("Unbekannte Bedingung.");
    const prop =
      r.art === "mittig" || r.art === "abstand" || r.art === "randabstand" || r.art === "verteilt_x" || r.art === "verteilt_y"
        ? "lage"
        : r.art;
    const key = `${r.ziel}:${prop}`;
    if (felder.has(key)) throw new Error("Für diese Eigenschaft besteht bereits eine Bedingung. Zuerst entfernen.");
    felder.add(key);
  });
  const fertig = new Set<string>(); const besucht = new Set<string>();
  const istLage = (art: Bedingung["art"]) =>
    art === "mittig" || art === "abstand" || art === "randabstand" || art === "verteilt_x" || art === "verteilt_y";
  function loese(id: string) {
    if (fertig.has(id)) return;
    if (besucht.has(id)) throw new Error("Kreisbezug: Diese Bedingungen hängen gegenseitig voneinander ab.");
    besucht.add(id);
    const ziel = ids.get(id)!;
    const regelnZiel = regeln.filter((r) => r.ziel === id);
    // Größe und Richtung vor der Lage; Zentrierung bleibt dadurch erhalten.
    regelnZiel.sort((a, b) => Number(istLage(a.art)) - Number(istLage(b.art)));
    for (const r of regelnZiel) {
      loese(r.quelle);
      const quelle = ids.get(r.quelle)!;
      mitte(quelle); mitte(ziel);
      if (r.art === "gleich") {
        if (quelle.typ === "kreis" && ziel.typ === "kreis") ziel.r = quelle.r;
        else if (quelle.typ === "rechteck" && ziel.typ === "rechteck") {
          ziel.b = quelle.b; ziel.t = quelle.t;
          if (ziel.radius) ziel.radius = Math.min(ziel.radius, ziel.b / 2, ziel.t / 2);
        } else throw new Error("Gleiche Größe benötigt zwei Kreise oder zwei Rechtecke.");
      } else if (r.art === "breite_gleich") {
        if (quelle.typ !== "rechteck" || ziel.typ !== "rechteck") throw new Error("Breite koppeln benötigt zwei Rechtecke.");
        ziel.b = kopplungsmass(quelle.b + (r.dx ?? 0), "Breite");
        if (ziel.radius) ziel.radius = Math.min(ziel.radius, ziel.b / 2, ziel.t / 2);
      } else if (r.art === "tiefe_gleich") {
        if (quelle.typ !== "rechteck" || ziel.typ !== "rechteck") throw new Error("Tiefe koppeln benötigt zwei Rechtecke.");
        ziel.t = kopplungsmass(quelle.t + (r.dy ?? 0), "Tiefe");
        if (ziel.radius) ziel.radius = Math.min(ziel.radius, ziel.b / 2, ziel.t / 2);
      } else if (r.art === "verteilt_x" || r.art === "verteilt_y") {
        const [qx0, qy0, qx1, qy1] = box(quelle);
        const anzahl = Math.max(1, Math.round(r.anzahl ?? 1));
        const idx = Math.max(1, Math.min(anzahl, Math.round(r.index ?? 1)));
        if (r.art === "verteilt_x" && (ziel.typ === "rechteck" || zentriert(ziel))) {
          const rand = r.abstand_x ?? 0;
          const zb = ziel.typ === "rechteck" ? ziel.b : 0;
          const innen = qx1 - qx0 - 2 * rand;
          const fach = (innen - anzahl * zb) / (anzahl + 1);
          (ziel as { x: number }).x = Math.round((qx0 + rand + idx * fach + (idx - 1) * zb + (zentriert(ziel) ? zb / 2 : 0)) * 1000) / 1000;
        } else if (r.art === "verteilt_y" && (ziel.typ === "rechteck" || zentriert(ziel))) {
          const rand = r.abstand_y ?? 0;
          const zt = ziel.typ === "rechteck" ? ziel.t : 0;
          const innen = qy1 - qy0 - 2 * rand;
          const fach = (innen - anzahl * zt) / (anzahl + 1);
          (ziel as { y: number }).y = Math.round((qy0 + rand + idx * fach + (idx - 1) * zt + (zentriert(ziel) ? zt / 2 : 0)) * 1000) / 1000;
        }
      } else if (r.art === "parallel") {
        if (quelle.typ !== "rechteck" || ziel.typ !== "rechteck") throw new Error("Parallel benötigt zwei Rechtecke.");
        ziel.winkel = quelle.winkel || 0;
      } else if (r.art === "randabstand") {
        const [qx0, qy0, qx1, qy1] = box(quelle);
        const sx = r.seite_x ?? "frei";
        const sy = r.seite_y ?? "frei";
        const ax = r.abstand_x ?? 0;
        const ay = r.abstand_y ?? 0;
        if (!Number.isFinite(ax) || !Number.isFinite(ay)) throw new Error("Abstände müssen endliche Zahlen sein.");
        if (sx === "links" && (zentriert(ziel) || ziel.typ === "rechteck")) (ziel as { x: number }).x = qx0 + ax;
        else if (sx === "rechts" && zentriert(ziel)) (ziel as { x: number }).x = qx1 - ax;
        else if (sx === "rechts" && ziel.typ === "rechteck") ziel.x = qx1 - ax - ziel.b;
        else if (sx === "mitte" && zentriert(ziel)) (ziel as { x: number }).x = (qx0 + qx1) / 2;
        else if (sx === "mitte" && ziel.typ === "rechteck") ziel.x = (qx0 + qx1) / 2 - ziel.b / 2;
        if (sy === "unten" && (zentriert(ziel) || ziel.typ === "rechteck")) (ziel as { y: number }).y = qy0 + ay;
        else if (sy === "oben" && zentriert(ziel)) (ziel as { y: number }).y = qy1 - ay;
        else if (sy === "oben" && ziel.typ === "rechteck") ziel.y = qy1 - ay - ziel.t;
        else if (sy === "mitte" && zentriert(ziel)) (ziel as { y: number }).y = (qy0 + qy1) / 2;
        else if (sy === "mitte" && ziel.typ === "rechteck") ziel.y = (qy0 + qy1) / 2 - ziel.t / 2;
      } else {
        const [x, y] = mitte(quelle);
        const dx = r.art === "abstand" ? r.dx : 0; const dy = r.art === "abstand" ? r.dy : 0;
        if (!Number.isFinite(dx) || !Number.isFinite(dy)) throw new Error("Abstände müssen endliche Zahlen sein.");
        if (zentriert(ziel)) { (ziel as { x: number }).x = x + dx!; (ziel as { y: number }).y = y + dy!; }
        else if (ziel.typ === "rechteck") { ziel.x = x + dx! - ziel.b / 2; ziel.y = y + dy! - ziel.t / 2; }
      }
    }
    besucht.delete(id); fertig.add(id);
  }
  ids.forEach((_, id) => loese(id));
  return { ...teil, formen };
}

/** Kopien erhalten neue Kennungen; beim Löschen einer Form entfallen deren Beziehungen. */
export function bedingungenBereinigen(teil: Eigenteil): Eigenteil {
  const belegt = new Set<string>();
  const formen = teil.formen.map((f) => {
    if (!f.fid) return f;
    const fid = belegt.has(f.fid) ? crypto.randomUUID() : f.fid;
    belegt.add(fid);
    return fid === f.fid ? f : { ...f, fid };
  });
  return { ...teil, formen, bedingungen: (teil.bedingungen || []).filter((r) => belegt.has(r.quelle) && belegt.has(r.ziel)) };
}

export function BedingungenPanel({ teil, onChange }: { teil: Eigenteil; onChange: (teil: Eigenteil) => void }) {
  const [quelle, setQuelle] = useState(0);
  const [ziel, setZiel] = useState(1);
  const [art, setArt] = useState<Bedingung["art"]>("mittig");
  const [dx, setDx] = useState("0");
  const [dy, setDy] = useState("0");
  const [seiteX, setSeiteX] = useState<RandSeiteX>("links");
  const [abstandX, setAbstandX] = useState("0");
  const [seiteY, setSeiteY] = useState<RandSeiteY>("oben");
  const [abstandY, setAbstandY] = useState("0");
  const [indexText, setIndexText] = useState("1");
  const [anzahlText, setAnzahlText] = useState("5");
  const [randVerteilt, setRandVerteilt] = useState("2");
  const [bearbeiteIdx, setBearbeiteIdx] = useState<number | null>(null);
  const [fehler, setFehler] = useState("");
  const optionen = teil.formen.map((f, i) => [f, i] as const).filter(([f]) => f.typ === "rechteck" || f.typ === "kreis" || f.typ === "ellipse" || f.typ === "kegel" || f.typ === "kugel");
  const zahl = (s: string) => (s.trim() ? Number(s.replace(",", ".")) : NaN);

  const ladeRegel = (r: Bedingung, idx: number) => {
    const qIdx = teil.formen.findIndex((f) => f.fid === r.quelle);
    const zIdx = teil.formen.findIndex((f) => f.fid === r.ziel);
    if (qIdx >= 0) setQuelle(qIdx);
    if (zIdx >= 0) setZiel(zIdx);
    setArt(r.art);
    setDx(String(r.dx ?? 0));
    setDy(String(r.dy ?? 0));
    setSeiteX(r.seite_x ?? "links");
    setAbstandX(String(r.abstand_x ?? 0));
    setSeiteY(r.seite_y ?? "oben");
    setAbstandY(String(r.abstand_y ?? 0));
    setIndexText(String(r.index ?? 1));
    setAnzahlText(String(r.anzahl ?? 1));
    setRandVerteilt(String(r.art === "verteilt_x" ? (r.abstand_x ?? 0) : (r.abstand_y ?? 0)));
    setBearbeiteIdx(idx);
    setFehler("");
  };

  const regelText = (r: Bedingung) => {
    if (r.art === "abstand") return ` (${r.dx ?? 0}, ${r.dy ?? 0} mm)`;
    if (r.art === "breite_gleich") return r.dx ? ` (Versatz ${r.dx} mm)` : "";
    if (r.art === "tiefe_gleich") return r.dy ? ` (Versatz ${r.dy} mm)` : "";
    if (r.art === "randabstand") return ` (X: ${r.seite_x ?? "frei"} ${r.abstand_x ?? 0} mm, Y: ${r.seite_y ?? "frei"} ${r.abstand_y ?? 0} mm)`;
    if (r.art === "verteilt_x" || r.art === "verteilt_y") {
      const rand = r.art === "verteilt_x" ? (r.abstand_x ?? 0) : (r.abstand_y ?? 0);
      return ` (${r.index ?? 1}/${r.anzahl ?? 1}, Rand ${rand} mm)`;
    }
    return "";
  };

  return (
    <fieldset className="bedingungen-panel" data-testid="bedingungen">
      <legend>Skizzenbedingungen</legend>
      <p className="leise">Die abhängige Form folgt der Bezugsform automatisch bei Maßänderungen.</p>
      <label>
        Bezugsform
        <select data-testid="bed-quelle" value={quelle} onChange={(e) => setQuelle(Number(e.target.value))}>
          {optionen.map(([f, i]) => (
            <option key={i} value={i}>{i + 1}: {f.name || f.typ}{f.loch ? " (Loch)" : ""}</option>
          ))}
        </select>
      </label>
      <label>
        Abhängige Form
        <select data-testid="bed-ziel" value={ziel} onChange={(e) => setZiel(Number(e.target.value))}>
          {optionen.map(([f, i]) => (
            <option key={i} value={i}>{i + 1}: {f.name || f.typ}{f.loch ? " (Loch)" : ""}</option>
          ))}
        </select>
      </label>
      <label>
        Beziehung
        <select data-testid="bed-art" value={art} onChange={(e) => setArt(e.target.value as Bedingung["art"])}>
          <option value="mittig">Mittig</option>
          <option value="randabstand">Randabstand</option>
          <option value="abstand">Fester Abstand</option>
          <option value="gleich">Gleiche Größe</option>
          <option value="breite_gleich">Breite koppeln</option>
          <option value="tiefe_gleich">Tiefe koppeln</option>
          <option value="verteilt_y">Gleichmäßig verteilen (Y)</option>
          <option value="verteilt_x">Gleichmäßig verteilen (X)</option>
          <option value="parallel">Parallel (Rechtecke)</option>
        </select>
      </label>
      {art === "abstand" && (
        <>
          <label>Abstand X (mm)<input data-testid="bed-dx" value={dx} onChange={(e) => setDx(e.target.value)} /></label>
          <label>Abstand Y (mm)<input data-testid="bed-dy" value={dy} onChange={(e) => setDy(e.target.value)} /></label>
        </>
      )}
      {art === "breite_gleich" && (
        <label>Versatz Breite (mm, z. B. -4)<input data-testid="bed-dx" value={dx} onChange={(e) => setDx(e.target.value)} /></label>
      )}
      {art === "tiefe_gleich" && (
        <label>Versatz Tiefe (mm, z. B. -4)<input data-testid="bed-dy" value={dy} onChange={(e) => setDy(e.target.value)} /></label>
      )}
      {art === "randabstand" && (
        <>
          <label>
            Seite X
            <select data-testid="bed-seite-x" value={seiteX} onChange={(e) => setSeiteX(e.target.value as RandSeiteX)}>
              <option value="frei">frei</option>
              <option value="links">links</option>
              <option value="rechts">rechts</option>
              <option value="mitte">mitte</option>
            </select>
          </label>
          {seiteX !== "frei" && seiteX !== "mitte" && (
            <label>Abstand X (mm)<input data-testid="bed-ax" value={abstandX} onChange={(e) => setAbstandX(e.target.value)} /></label>
          )}
          <label>
            Seite Y
            <select data-testid="bed-seite-y" value={seiteY} onChange={(e) => setSeiteY(e.target.value as RandSeiteY)}>
              <option value="frei">frei</option>
              <option value="unten">unten (vorne)</option>
              <option value="oben">oben (hinten)</option>
              <option value="mitte">mitte</option>
            </select>
          </label>
          {seiteY !== "frei" && seiteY !== "mitte" && (
            <label>Abstand Y (mm)<input data-testid="bed-ay" value={abstandY} onChange={(e) => setAbstandY(e.target.value)} /></label>
          )}
        </>
      )}
      {(art === "verteilt_x" || art === "verteilt_y") && (
        <>
          <label>Position Nr. (index)<input data-testid="bed-index" value={indexText} onChange={(e) => setIndexText(e.target.value)} /></label>
          <label>Anzahl gesamt<input data-testid="bed-anzahl" value={anzahlText} onChange={(e) => setAnzahlText(e.target.value)} /></label>
          <label>Randabstand (mm)<input data-testid="bed-rand" value={randVerteilt} onChange={(e) => setRandVerteilt(e.target.value)} /></label>
        </>
      )}
      <div className="knopfzeile">
        <button
          type="button"
          data-testid="bed-hinzu"
          disabled={optionen.length < 2}
          onClick={() => {
            try {
              const formen = teil.formen.map((f) => ({ ...f, fid: f.fid || crypto.randomUUID() }));
              if (!formen[quelle] || !formen[ziel]) throw new Error("Bitte zwei vorhandene Formen wählen.");
              const extra: Partial<Bedingung> = {};
              if (art === "abstand") {
                const vx = zahl(dx);
                const vy = zahl(dy);
                if (!Number.isFinite(vx) || !Number.isFinite(vy)) throw new Error("Abstände müssen gültige Zahlen sein.");
                extra.dx = vx;
                extra.dy = vy;
              } else if (art === "breite_gleich") {
                const vx = zahl(dx);
                if (!Number.isFinite(vx)) throw new Error("Versatz Breite muss eine Zahl sein.");
                extra.dx = vx;
              } else if (art === "tiefe_gleich") {
                const vy = zahl(dy);
                if (!Number.isFinite(vy)) throw new Error("Versatz Tiefe muss eine Zahl sein.");
                extra.dy = vy;
              } else if (art === "randabstand") {
                const ax = seiteX === "frei" || seiteX === "mitte" ? 0 : zahl(abstandX);
                const ay = seiteY === "frei" || seiteY === "mitte" ? 0 : zahl(abstandY);
                if (!Number.isFinite(ax) || !Number.isFinite(ay)) throw new Error("Randabstände müssen gültige Zahlen sein.");
                extra.seite_x = seiteX;
                extra.abstand_x = ax;
                extra.seite_y = seiteY;
                extra.abstand_y = ay;
              } else if (art === "verteilt_x" || art === "verteilt_y") {
                const idxN = Math.round(zahl(indexText));
                const anzN = Math.round(zahl(anzahlText));
                const randN = zahl(randVerteilt);
                if (!Number.isFinite(anzN) || anzN < 1) throw new Error("Anzahl muss mindestens 1 sein.");
                if (!Number.isFinite(idxN) || idxN < 1 || idxN > anzN) throw new Error(`Position Nr. muss zwischen 1 und ${anzN} liegen.`);
                if (!Number.isFinite(randN) || randN < 0) throw new Error("Randabstand darf nicht negativ sein.");
                extra.index = idxN;
                extra.anzahl = anzN;
                if (art === "verteilt_x") extra.abstand_x = randN;
                else extra.abstand_y = randN;
              }
              const r: Bedingung = { art, quelle: formen[quelle].fid, ziel: formen[ziel].fid, ...extra };
              const liste =
                bearbeiteIdx !== null
                  ? (teil.bedingungen || []).map((alt, idx) => (idx === bearbeiteIdx ? r : alt))
                  : [...(teil.bedingungen || []), r];
              onChange(bedingungenAnwenden({ ...teil, formen, bedingungen: liste }));
              setBearbeiteIdx(null);
              setFehler("");
            } catch (e) {
              setFehler((e as Error).message);
            }
          }}
        >
          {bearbeiteIdx !== null ? "Bedingung übernehmen" : "Bedingung hinzufügen"}
        </button>
        {bearbeiteIdx !== null && (
          <button type="button" onClick={() => { setBearbeiteIdx(null); setFehler(""); }}>
            Abbrechen
          </button>
        )}
      </div>
      {(teil.bedingungen || []).map((r, i) => (
        <p key={i}>
          Form {teil.formen.findIndex((f) => f.fid === r.ziel) + 1} → Form {teil.formen.findIndex((f) => f.fid === r.quelle) + 1}: {r.art}
          {regelText(r)}{" "}
          <button type="button" className="mini-knopf" data-testid={`bed-edit-${i}`} onClick={() => ladeRegel(r, i)}>
            Bearbeiten
          </button>{" "}
          <button
            type="button"
            className="mini-knopf"
            data-testid={`bed-del-${i}`}
            onClick={() => {
              if (bearbeiteIdx === i) setBearbeiteIdx(null);
              onChange({ ...teil, bedingungen: teil.bedingungen!.filter((_, j) => i !== j) });
            }}
          >
            Bedingung entfernen
          </button>
        </p>
      ))}
      {fehler && <p role="alert">{fehler}</p>}
    </fieldset>
  );
}
