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
const mitte = (f: Form): [number, number] => {
  if (f.typ === "kreis") return [f.x, f.y];
  if (f.typ === "rechteck") return [f.x + f.b / 2, f.y + f.t / 2];
  throw new Error("Bedingungen unterstützen Rechtecke und Kreise.");
};
const box = (f: Form): [number, number, number, number] => {
  if (f.typ === "kreis") return [f.x - f.r, f.y - f.r, f.x + f.r, f.y + f.r];
  if (f.typ === "rechteck") return [f.x, f.y, f.x + f.b, f.y + f.t];
  throw new Error("Bedingungen unterstützen Rechtecke und Kreise.");
};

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
        ziel.b = Math.max(0.4, Math.round((quelle.b + (r.dx ?? 0)) * 1000) / 1000);
        if (ziel.radius) ziel.radius = Math.min(ziel.radius, ziel.b / 2, ziel.t / 2);
      } else if (r.art === "tiefe_gleich") {
        if (quelle.typ !== "rechteck" || ziel.typ !== "rechteck") throw new Error("Tiefe koppeln benötigt zwei Rechtecke.");
        ziel.t = Math.max(0.4, Math.round((quelle.t + (r.dy ?? 0)) * 1000) / 1000);
        if (ziel.radius) ziel.radius = Math.min(ziel.radius, ziel.b / 2, ziel.t / 2);
      } else if (r.art === "verteilt_x" || r.art === "verteilt_y") {
        const [qx0, qy0, qx1, qy1] = box(quelle);
        const anzahl = Math.max(1, Math.round(r.anzahl ?? 1));
        const idx = Math.max(1, Math.min(anzahl, Math.round(r.index ?? 1)));
        if (r.art === "verteilt_x" && (ziel.typ === "rechteck" || ziel.typ === "kreis")) {
          const rand = r.abstand_x ?? 0;
          const zb = ziel.typ === "rechteck" ? ziel.b : 0;
          const innen = qx1 - qx0 - 2 * rand;
          const fach = (innen - anzahl * zb) / (anzahl + 1);
          ziel.x = Math.round((qx0 + rand + idx * fach + (idx - 1) * zb + (ziel.typ === "kreis" ? zb / 2 : 0)) * 1000) / 1000;
        } else if (r.art === "verteilt_y" && (ziel.typ === "rechteck" || ziel.typ === "kreis")) {
          const rand = r.abstand_y ?? 0;
          const zt = ziel.typ === "rechteck" ? ziel.t : 0;
          const innen = qy1 - qy0 - 2 * rand;
          const fach = (innen - anzahl * zt) / (anzahl + 1);
          ziel.y = Math.round((qy0 + rand + idx * fach + (idx - 1) * zt + (ziel.typ === "kreis" ? zt / 2 : 0)) * 1000) / 1000;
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
        if (sx === "links" && (ziel.typ === "kreis" || ziel.typ === "rechteck")) ziel.x = qx0 + ax;
        else if (sx === "rechts" && ziel.typ === "kreis") ziel.x = qx1 - ax;
        else if (sx === "rechts" && ziel.typ === "rechteck") ziel.x = qx1 - ax - ziel.b;
        else if (sx === "mitte" && ziel.typ === "kreis") ziel.x = (qx0 + qx1) / 2;
        else if (sx === "mitte" && ziel.typ === "rechteck") ziel.x = (qx0 + qx1) / 2 - ziel.b / 2;
        if (sy === "unten" && (ziel.typ === "kreis" || ziel.typ === "rechteck")) ziel.y = qy0 + ay;
        else if (sy === "oben" && ziel.typ === "kreis") ziel.y = qy1 - ay;
        else if (sy === "oben" && ziel.typ === "rechteck") ziel.y = qy1 - ay - ziel.t;
        else if (sy === "mitte" && ziel.typ === "kreis") ziel.y = (qy0 + qy1) / 2;
        else if (sy === "mitte" && ziel.typ === "rechteck") ziel.y = (qy0 + qy1) / 2 - ziel.t / 2;
      } else {
        const [x, y] = mitte(quelle);
        const dx = r.art === "abstand" ? r.dx : 0; const dy = r.art === "abstand" ? r.dy : 0;
        if (!Number.isFinite(dx) || !Number.isFinite(dy)) throw new Error("Abstände müssen endliche Zahlen sein.");
        if (ziel.typ === "kreis") { ziel.x = x + dx!; ziel.y = y + dy!; }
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
  const [quelle, setQuelle] = useState(0); const [ziel, setZiel] = useState(1);
  const [art, setArt] = useState<Bedingung["art"]>("mittig");
  const [dx, setDx] = useState("0"); const [dy, setDy] = useState("0"); const [fehler, setFehler] = useState("");
  const optionen = teil.formen.map((f, i) => [f, i] as const).filter(([f]) => f.typ === "rechteck" || f.typ === "kreis");
  return <fieldset className="bedingungen-panel" data-testid="bedingungen"><legend>Skizzenbedingungen</legend>
    <p className="leise">Die abhängige Form folgt der Bezugsform. Unterstützt Rechtecke und Kreise; Abstände gelten zwischen den Mittelpunkten entlang der Zeichenachsen.</p>
    <label>Bezugsform<select value={quelle} onChange={(e) => setQuelle(Number(e.target.value))}>{optionen.map(([f, i]) => <option key={i} value={i}>{i + 1}: {f.typ}{f.loch ? " (Loch)" : ""}</option>)}</select></label>
    <label>Abhängige Form<select value={ziel} onChange={(e) => setZiel(Number(e.target.value))}>{optionen.map(([f, i]) => <option key={i} value={i}>{i + 1}: {f.typ}{f.loch ? " (Loch)" : ""}</option>)}</select></label>
    <label>Beziehung<select value={art} onChange={(e) => setArt(e.target.value as Bedingung["art"])}><option value="mittig">Mittig</option><option value="randabstand">Randabstand</option><option value="abstand">Fester Abstand</option><option value="gleich">Gleiche Größe</option><option value="breite_gleich">Breite koppeln</option><option value="tiefe_gleich">Tiefe koppeln</option><option value="verteilt_y">Gleichmäßig verteilen (Y)</option><option value="verteilt_x">Gleichmäßig verteilen (X)</option><option value="parallel">Parallel (Rechtecke)</option></select></label>
    {art === "abstand" && <><label>Abstand X (mm)<input value={dx} onChange={(e) => setDx(e.target.value)} /></label><label>Abstand Y (mm)<input value={dy} onChange={(e) => setDy(e.target.value)} /></label></>}
    <button type="button" disabled={optionen.length < 2} onClick={() => {
      try {
        const formen = teil.formen.map((f) => ({ ...f, fid: f.fid || crypto.randomUUID() }));
        if (!formen[quelle] || !formen[ziel]) throw new Error("Bitte zwei vorhandene Formen wählen.");
        const zahl = (s: string) => s.trim() ? Number(s.replace(",", ".")) : NaN;
        const r: Bedingung = { art, quelle: formen[quelle].fid, ziel: formen[ziel].fid, ...(art === "abstand" ? { dx: zahl(dx), dy: zahl(dy) } : {}) };
        onChange(bedingungenAnwenden({ ...teil, formen, bedingungen: [...(teil.bedingungen || []), r] })); setFehler("");
      } catch (e) { setFehler((e as Error).message); }
    }}>Bedingung hinzufügen</button>
    {(teil.bedingungen || []).map((r, i) => <p key={i}>Form {teil.formen.findIndex((f) => f.fid === r.ziel) + 1} → Form {teil.formen.findIndex((f) => f.fid === r.quelle) + 1}: {r.art}{r.art === "abstand" ? ` (${r.dx}, ${r.dy} mm)` : ""} <button type="button" onClick={() => onChange({ ...teil, bedingungen: teil.bedingungen!.filter((_, j) => i !== j) })}>Bedingung entfernen</button></p>)}
    {fehler && <p role="alert">{fehler}</p>}
  </fieldset>;
}
