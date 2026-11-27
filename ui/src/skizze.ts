import { bereinigen, polygonSelbstschnitt, type Eigenteil, type Form, type Punkt, type Seite } from "./zeichnen";

export type SkizzeElement =
  | { id: string; typ: "linie"; x1: number; y1: number; x2: number; y2: number }
  | { id: string; typ: "kreis"; cx: number; cy: number; r: number }
  | { id: string; typ: "bogen"; cx: number; cy: number; r: number; startGrad: number; endGrad: number }
  | { id: string; typ: "rechteck"; x: number; y: number; b: number; t: number };

export type SkizzeBedingung =
  | { id: string; art: "horizontal" | "vertikal"; ziel: string }
  | { id: string; art: "parallel" | "rechtwinklig" | "gleiche_laenge"; bezug: string; ziel: string }
  | { id: string; art: "zusammenfallend"; a: string; endeA: 1 | 2; b: string; endeB: 1 | 2 }
  | { id: string; art: "laenge" | "radius" | "durchmesser"; ziel: string; wert: number }
  | { id: string; art: "abstand"; bezug: string; ziel: string; wert: number }
  | { id: string; art: "winkel"; bezug?: string; ziel: string; wert: number };

export interface SkizzeDaten {
  id: string;
  name: string;
  flaeche: "oben" | Seite;
  elemente: SkizzeElement[];
  bedingungen: SkizzeBedingung[];
  operation: "aufbauen" | "abziehen";
  tiefe_mm: number;
  aktiv?: boolean;
  /** Feste Bezugshöhe Z beim Erstellen auf einer Fläche */
  basis_z_mm?: number;
  /** Optionale Referenz auf die tragende Vorgänger-Form */
  bezug_fid?: string;
  zielFormFids?: string[];
  zielFormMap?: Record<string, string>;
  zielSeitenlochIds?: string[];
}

export interface ProfilStufe {
  tiefe: number;
  art: "poly" | "kreis";
  contourKey?: string;
  punkte?: Punkt[];
  cx?: number;
  cy?: number;
  r?: number;
}

export interface ProfilErgebnis {
  aussen: Punkt[][] | null;
  innen: Punkt[][];
  kreiseAussen: Array<{ cx: number; cy: number; r: number }>;
  kreiseInnen: Array<{ cx: number; cy: number; r: number }>;
  stufen?: ProfilStufe[];
  offen: boolean;
  fehler: string[];
  warnungen: string[];
}

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

function polyFlaeche(pts: Punkt[]): number {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s) / 2;
}

function punktInPoly(p: Punkt, poly: Punkt[]): boolean {
  let drin = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const schnitt = yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi + 1e-12) + xi;
    if (schnitt) drin = !drin;
  }
  return drin;
}

function bogenPunkte(el: Extract<SkizzeElement, { typ: "bogen" }>, segmente = 12): Punkt[] {
  const pts: Punkt[] = [];
  let span = el.endGrad - el.startGrad;
  if (Math.abs(span) < 1e-6) span = 90;
  for (let i = 0; i <= segmente; i++) {
    const w = ((el.startGrad + (span * i) / segmente) * Math.PI) / 180;
    pts.push([bereinigen(el.cx + el.r * Math.cos(w)), bereinigen(el.cy + el.r * Math.sin(w))]);
  }
  return pts;
}

/** Erkennt geschlossene Außen- und Innenprofile sowie doppelte Linien, kleine Spalten und Selbstüberschneidungen. */
export function profileErkennen(elemente: SkizzeElement[], tol = 0.25): ProfilErgebnis {
  const fehler: string[] = [];
  const warnungen: string[] = [];
  const polygone: Array<{ punkte: Punkt[]; key: string }> = [];
  const kreise: Array<{ cx: number; cy: number; r: number; key: string }> = [];

  // 1. Rechtecke und Kreise direkt aufnehmen
  const segmente: Array<{ start: Punkt; ende: Punkt; punkte: Punkt[]; id: string }> = [];
  for (const el of elemente) {
    if (el.typ === "rechteck") {
      if (el.b >= 0.4 && el.t >= 0.4) {
        polygone.push({
          key: `rect:${el.id}`,
          punkte: [
            [bereinigen(el.x), bereinigen(el.y)],
            [bereinigen(el.x + el.b), bereinigen(el.y)],
            [bereinigen(el.x + el.b), bereinigen(el.y + el.t)],
            [bereinigen(el.x), bereinigen(el.y + el.t)],
          ],
        });
      } else {
        fehler.push("Rechteck ist kleiner als 0,4 mm.");
      }
    } else if (el.typ === "kreis") {
      if (el.r * 2 >= 0.4) {
        kreise.push({ cx: bereinigen(el.cx), cy: bereinigen(el.cy), r: bereinigen(el.r), key: `kreis:${el.id}` });
      } else {
        fehler.push("Kreisdurchmesser ist kleiner als 0,4 mm.");
      }
    } else if (el.typ === "linie") {
      if (dist(el.x1, el.y1, el.x2, el.y2) < 0.05) {
        warnungen.push("Sehr kurze Linie (< 0,05 mm) ignoriert.");
        continue;
      }
      segmente.push({ start: [el.x1, el.y1], ende: [el.x2, el.y2], punkte: [[el.x1, el.y1], [el.x2, el.y2]], id: el.id });
    } else if (el.typ === "bogen") {
      const pts = bogenPunkte(el);
      if (pts.length >= 2) segmente.push({ start: pts[0], ende: pts[pts.length - 1], punkte: pts, id: el.id });
    }
  }

  // 2. Doppelte Linien prüfen
  for (let i = 0; i < segmente.length; i++) {
    for (let j = i + 1; j < segmente.length; j++) {
      const a = segmente[i];
      const b = segmente[j];
      const gleich =
        (dist(a.start[0], a.start[1], b.start[0], b.start[1]) <= tol && dist(a.ende[0], a.ende[1], b.ende[0], b.ende[1]) <= tol) ||
        (dist(a.start[0], a.start[1], b.ende[0], b.ende[1]) <= tol && dist(a.ende[0], a.ende[1], b.start[0], b.start[1]) <= tol);
      if (gleich) {
        fehler.push("Doppelte Linie in der Skizze erkannt.");
        break;
      }
    }
  }

  // 3. Geschlossene Linienzüge zusammenhängen
  const verbraucht = new Set<number>();
  let offen = false;
  for (let i = 0; i < segmente.length; i++) {
    if (verbraucht.has(i)) continue;
    verbraucht.add(i);
    const kette: Punkt[] = [...segmente[i].punkte];
    const ketteIds: string[] = [segmente[i].id];
    let aktuellEnde = segmente[i].ende;
    let geschlossen = false;

    for (let step = 0; step < segmente.length; step++) {
      if (kette.length >= 3 && dist(aktuellEnde[0], aktuellEnde[1], kette[0][0], kette[0][1]) <= tol) {
        geschlossen = true;
        break;
      }
      let naechster = -1;
      let umdrehen = false;
      for (let j = 0; j < segmente.length; j++) {
        if (verbraucht.has(j)) continue;
        if (dist(aktuellEnde[0], aktuellEnde[1], segmente[j].start[0], segmente[j].start[1]) <= tol) {
          naechster = j;
          umdrehen = false;
          break;
        }
        if (dist(aktuellEnde[0], aktuellEnde[1], segmente[j].ende[0], segmente[j].ende[1]) <= tol) {
          naechster = j;
          umdrehen = true;
          break;
        }
      }
      if (naechster < 0) {
        // Prüfe kleinen Spalt zum Anfang oder zu anderem Segment
        const spaltStart = dist(aktuellEnde[0], aktuellEnde[1], kette[0][0], kette[0][1]);
        if (spaltStart > tol && spaltStart <= 1.5) {
          warnungen.push(`Kleiner Spalt zwischen Endpunkten (${bereinigen(spaltStart)} mm).`);
        }
        break;
      }
      verbraucht.add(naechster);
      ketteIds.push(segmente[naechster].id);
      const pts = umdrehen ? [...segmente[naechster].punkte].reverse() : segmente[naechster].punkte;
      kette.push(...pts.slice(1));
      aktuellEnde = pts[pts.length - 1];
      if (kette.length >= 3 && dist(aktuellEnde[0], aktuellEnde[1], kette[0][0], kette[0][1]) <= tol) {
        geschlossen = true;
        break;
      }
    }

    if (geschlossen) {
      const bereinigt = kette.slice(0, -1).map(([x, y]) => [bereinigen(x), bereinigen(y)] as Punkt);
      if (bereinigt.length >= 3) {
        if (polygonSelbstschnitt(bereinigt)) {
          fehler.push("Selbstüberschneidung in der Kontur erkannt.");
        } else if (polyFlaeche(bereinigt) < 0.1) {
          fehler.push("Geschlossene Kontur hat keine gültige Fläche.");
        } else {
          polygone.push({ punkte: bereinigt, key: `poly:${[...ketteIds].sort().join(",")}` });
        }
      }
    } else {
      offen = true;
    }
  }

  if (offen && polygone.length === 0 && kreise.length === 0) {
    fehler.push("Die Kontur ist noch offen (Endpunkte verbinden, um ein Profil zu schließen).");
  }

  // 4. Einheitliche Verschachtelungslogik für Polygone und Kreise (beliebige Tiefe + Schnittprüfung)
  type Kontur =
    | { art: "poly"; punkte: Punkt[]; flaeche: number; key: string }
    | { art: "kreis"; cx: number; cy: number; r: number; flaeche: number; key: string };
  const konturen: Kontur[] = [
    ...polygone.map((p) => ({ art: "poly" as const, punkte: p.punkte, flaeche: polyFlaeche(p.punkte), key: p.key })),
    ...kreise.map((k) => ({ art: "kreis" as const, cx: k.cx, cy: k.cy, r: k.r, flaeche: Math.PI * k.r * k.r, key: k.key })),
  ].sort((a, b) => b.flaeche - a.flaeche);

  const abstandPunktSegment2D = (px: number, py: number, ax: number, ay: number, bx: number, by: number): number => {
    const vx = bx - ax;
    const vy = by - ay;
    const l2 = vx * vx + vy * vy;
    if (l2 <= 1e-12) return Math.hypot(px - ax, py - ay);
    const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / l2));
    return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
  };

  const minAbstandKreisPoly = (cx: number, cy: number, poly: Punkt[]): number => {
    let m = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      m = Math.min(m, abstandPunktSegment2D(cx, cy, a[0], a[1], b[0], b[1]));
    }
    return m;
  };

  const segmenteSchneiden = (a: Punkt, b: Punkt, c: Punkt, d: Punkt): boolean => {
    const ccw = (p1: Punkt, p2: Punkt, p3: Punkt) => (p3[1] - p1[1]) * (p2[0] - p1[0]) > (p2[1] - p1[1]) * (p3[0] - p1[0]);
    return ccw(a, c, d) !== ccw(b, c, d) && ccw(a, b, c) !== ccw(a, b, d);
  };

  const konturenSchneidenSich = (a: Kontur, b: Kontur): boolean => {
    if (a.art === "kreis" && b.art === "kreis") {
      const d = dist(a.cx, a.cy, b.cx, b.cy);
      return d < a.r + b.r - 0.05 && d > Math.abs(a.r - b.r) + 0.05;
    }
    if (a.art === "poly" && b.art === "kreis") {
      const minD = minAbstandKreisPoly(b.cx, b.cy, a.punkte);
      if (minD < b.r - 0.05) return true;
      return false;
    }
    if (a.art === "kreis" && b.art === "poly") {
      const minD = minAbstandKreisPoly(a.cx, a.cy, b.punkte);
      if (minD < a.r - 0.05) return true;
      return false;
    }
    if (a.art === "poly" && b.art === "poly") {
      for (let i = 0; i < a.punkte.length; i++) {
        const a1 = a.punkte[i];
        const a2 = a.punkte[(i + 1) % a.punkte.length];
        for (let j = 0; j < b.punkte.length; j++) {
          const b1 = b.punkte[j];
          const b2 = b.punkte[(j + 1) % b.punkte.length];
          if (segmenteSchneiden(a1, a2, b1, b2)) return true;
        }
      }
      return false;
    }
    return false;
  };

  for (let i = 0; i < konturen.length; i++) {
    for (let j = i + 1; j < konturen.length; j++) {
      if (konturenSchneidenSich(konturen[i], konturen[j])) {
        fehler.push("Sich schneidende oder überlappende Konturen erkannt.");
        break;
      }
    }
  }

  const konturEnthaelt = (aussen: Kontur, innen: Kontur): boolean => {
    if (aussen.art === "poly" && innen.art === "poly") {
      return innen.punkte.every((p) => punktInPoly(p, aussen.punkte));
    }
    if (aussen.art === "poly" && innen.art === "kreis") {
      return punktInPoly([innen.cx, innen.cy], aussen.punkte) && minAbstandKreisPoly(innen.cx, innen.cy, aussen.punkte) >= innen.r - 0.05;
    }
    if (aussen.art === "kreis" && innen.art === "kreis") {
      return dist(aussen.cx, aussen.cy, innen.cx, innen.cy) + innen.r <= aussen.r + 0.05;
    }
    if (aussen.art === "kreis" && innen.art === "poly") {
      return innen.punkte.every((p) => dist(aussen.cx, aussen.cy, p[0], p[1]) <= aussen.r + 0.05);
    }
    return false;
  };

  const aussenPolys: Punkt[][] = [];
  const innenPoly: Punkt[][] = [];
  const kreiseAussen: Array<{ cx: number; cy: number; r: number }> = [];
  const kreiseInnen: Array<{ cx: number; cy: number; r: number }> = [];
  const stufen: ProfilStufe[] = [];

  for (let i = 0; i < konturen.length; i++) {
    let tiefe = 0;
    for (let j = 0; j < i; j++) {
      if (konturEnthaelt(konturen[j], konturen[i])) tiefe++;
    }
    const k = konturen[i];
    const istInnen = tiefe % 2 === 1;
    if (k.art === "poly") {
      stufen.push({ tiefe, art: "poly", contourKey: k.key, punkte: k.punkte });
      if (istInnen) innenPoly.push(k.punkte);
      else aussenPolys.push(k.punkte);
    } else {
      stufen.push({ tiefe, art: "kreis", contourKey: k.key, cx: k.cx, cy: k.cy, r: k.r });
      if (istInnen) kreiseInnen.push({ cx: k.cx, cy: k.cy, r: k.r });
      else kreiseAussen.push({ cx: k.cx, cy: k.cy, r: k.r });
    }
  }
  stufen.sort((a, b) => a.tiefe - b.tiefe);

  return {
    aussen: aussenPolys.length > 0 ? aussenPolys : null,
    innen: innenPoly,
    kreiseAussen,
    kreiseInnen,
    stufen,
    offen,
    fehler,
    warnungen,
  };
}

/** Löst geometrische Abhängigkeiten und Maßeingaben iterativ auf und meldet Konflikte. */
export function skizzeLoesen(
  elemente: SkizzeElement[],
  bedingungen: SkizzeBedingung[],
): { ok: boolean; elemente: SkizzeElement[]; fehler: string[] } {
  const kopie: SkizzeElement[] = elemente.map((e) => ({ ...e }));
  const byId = new Map<string, SkizzeElement>();
  for (const e of kopie) byId.set(e.id, e);
  const fehler: string[] = [];

  // Konflikt- und Referenz-Vorprüfung
  const laengenProZiel = new Map<string, number>();
  const radienProZiel = new Map<string, number>();
  const winkelProZiel = new Map<string, number>();
  for (const b of bedingungen) {
    if ("ziel" in b && !byId.has(b.ziel)) {
      fehler.push(`Fehlende Element-Referenz (${b.ziel}).`);
    }
    if ("bezug" in b && b.bezug && !byId.has(b.bezug)) {
      fehler.push(`Fehlende Bezugs-Referenz (${b.bezug}).`);
    }
    if (b.art === "zusammenfallend" && (!byId.has(b.a) || !byId.has(b.b))) {
      fehler.push("Fehlende Referenz bei Punkt-Verbindung.");
    }
    if ((b.art === "laenge" || b.art === "radius" || b.art === "durchmesser" || b.art === "abstand") && (!Number.isFinite(b.wert) || b.wert < 0.4)) {
      fehler.push(`Ungültiger Maßwert (${b.wert} mm).`);
    }
    if (b.art === "winkel" && !Number.isFinite(b.wert)) {
      fehler.push(`Ungültiger Winkel (${b.wert}°).`);
    }
    if (b.art === "laenge") {
      const prev = laengenProZiel.get(b.ziel);
      if (prev !== undefined && Math.abs(prev - b.wert) > 1e-3) {
        fehler.push(`Widersprüchliche Längenmaße (${prev} mm und ${b.wert} mm) an derselben Linie.`);
      }
      laengenProZiel.set(b.ziel, b.wert);
    }
    if (b.art === "radius" || b.art === "durchmesser") {
      const rZiel = b.art === "durchmesser" ? b.wert / 2 : b.wert;
      const prev = radienProZiel.get(b.ziel);
      if (prev !== undefined && Math.abs(prev - rZiel) > 1e-3) {
        fehler.push(`Widersprüchliche Radius-/Durchmessermaße an demselben Element.`);
      }
      radienProZiel.set(b.ziel, rZiel);
    }
    if (b.art === "winkel" && !b.bezug) {
      const wNorm = ((b.wert % 180) + 180) % 180;
      const prev = winkelProZiel.get(b.ziel);
      if (prev !== undefined && Math.abs(prev - wNorm) > 0.1) {
        fehler.push("Widersprüchliche Winkelbedingungen an derselben Linie.");
      }
      winkelProZiel.set(b.ziel, wNorm);
    }
    if (b.art === "horizontal") {
      if (bedingungen.some((x) => x.art === "vertikal" && x.ziel === b.ziel)) {
        fehler.push("Widersprüchliche Bedingungen: Linie kann nicht gleichzeitig horizontal und vertikal sein.");
      }
      const w = bedingungen.find((x) => x.art === "winkel" && !x.bezug && x.ziel === b.ziel);
      if (w && w.art === "winkel") {
        const wNorm = ((w.wert % 180) + 180) % 180;
        if (Math.min(wNorm, 180 - wNorm) > 0.5) {
          fehler.push("Widerspruch: Linie kann nicht gleichzeitig horizontal und schräg sein.");
        }
      }
    }
    if (b.art === "vertikal") {
      const w = bedingungen.find((x) => x.art === "winkel" && !x.bezug && x.ziel === b.ziel);
      if (w && w.art === "winkel") {
        const wNorm = ((w.wert % 180) + 180) % 180;
        if (Math.abs(wNorm - 90) > 0.5) {
          fehler.push("Widerspruch: Linie kann nicht gleichzeitig vertikal und nicht-90° sein.");
        }
      }
    }
    if (b.art === "parallel" && bedingungen.some((x) => x.art === "rechtwinklig" && x.ziel === b.ziel && x.bezug === b.bezug)) {
      fehler.push("Widersprüchliche Bedingungen: Linie kann nicht gleichzeitig parallel und rechtwinklig zur selben Bezugslinie sein.");
    }
  }
  if (fehler.length > 0) return { ok: false, elemente, fehler };

  for (let iter = 0; iter < 12; iter++) {
    for (const b of bedingungen) {
      if (b.art === "horizontal") {
        const l = byId.get(b.ziel);
        if (l?.typ === "linie") l.y2 = bereinigen(l.y1);
      } else if (b.art === "vertikal") {
        const l = byId.get(b.ziel);
        if (l?.typ === "linie") l.x2 = bereinigen(l.x1);
      } else if (b.art === "laenge") {
        const l = byId.get(b.ziel);
        if (l?.typ === "linie") {
          const len = dist(l.x1, l.y1, l.x2, l.y2);
          const ang = len > 1e-6 ? Math.atan2(l.y2 - l.y1, l.x2 - l.x1) : 0;
          l.x2 = bereinigen(l.x1 + b.wert * Math.cos(ang));
          l.y2 = bereinigen(l.y1 + b.wert * Math.sin(ang));
        }
      } else if (b.art === "radius" || b.art === "durchmesser") {
        const kr = byId.get(b.ziel);
        const rNeu = b.art === "durchmesser" ? bereinigen(b.wert / 2) : bereinigen(b.wert);
        if (kr?.typ === "kreis" || kr?.typ === "bogen") kr.r = rNeu;
      } else if (b.art === "parallel" || b.art === "rechtwinklig") {
        const ref = byId.get(b.bezug);
        const ziel = byId.get(b.ziel);
        if (ref?.typ === "linie" && ziel?.typ === "linie") {
          const len = Math.max(0.4, dist(ziel.x1, ziel.y1, ziel.x2, ziel.y2));
          let ang = Math.atan2(ref.y2 - ref.y1, ref.x2 - ref.x1);
          if (b.art === "rechtwinklig") ang += Math.PI / 2;
          ziel.x2 = bereinigen(ziel.x1 + len * Math.cos(ang));
          ziel.y2 = bereinigen(ziel.y1 + len * Math.sin(ang));
        }
      } else if (b.art === "gleiche_laenge") {
        const ref = byId.get(b.bezug);
        const ziel = byId.get(b.ziel);
        if (ref?.typ === "linie" && ziel?.typ === "linie") {
          const refLen = dist(ref.x1, ref.y1, ref.x2, ref.y2);
          const len = dist(ziel.x1, ziel.y1, ziel.x2, ziel.y2);
          const ang = len > 1e-6 ? Math.atan2(ziel.y2 - ziel.y1, ziel.x2 - ziel.x1) : 0;
          ziel.x2 = bereinigen(ziel.x1 + refLen * Math.cos(ang));
          ziel.y2 = bereinigen(ziel.y1 + refLen * Math.sin(ang));
        }
      } else if (b.art === "winkel") {
        const ziel = byId.get(b.ziel);
        if (ziel?.typ === "linie") {
          const len = Math.max(0.4, dist(ziel.x1, ziel.y1, ziel.x2, ziel.y2));
          let basisAng = 0;
          if (b.bezug) {
            const ref = byId.get(b.bezug);
            if (ref?.typ === "linie") basisAng = Math.atan2(ref.y2 - ref.y1, ref.x2 - ref.x1);
          }
          const ang = basisAng + (b.wert * Math.PI) / 180;
          ziel.x2 = bereinigen(ziel.x1 + len * Math.cos(ang));
          ziel.y2 = bereinigen(ziel.y1 + len * Math.sin(ang));
        }
      } else if (b.art === "abstand") {
        const ref = byId.get(b.bezug);
        const ziel = byId.get(b.ziel);
        if (ref?.typ === "linie" && ziel?.typ === "linie") {
          const rdx = ref.x2 - ref.x1;
          const rdy = ref.y2 - ref.y1;
          const rlen = Math.hypot(rdx, rdy);
          if (rlen > 1e-6) {
            const nx = -rdy / rlen;
            const ny = rdx / rlen;
            const zdx = ziel.x2 - ziel.x1;
            const zdy = ziel.y2 - ziel.y1;
            const sign = (ziel.x1 - ref.x1) * nx + (ziel.y1 - ref.y1) * ny >= 0 ? 1 : -1;
            ziel.x1 = bereinigen(ref.x1 + sign * b.wert * nx);
            ziel.y1 = bereinigen(ref.y1 + sign * b.wert * ny);
            ziel.x2 = bereinigen(ziel.x1 + zdx);
            ziel.y2 = bereinigen(ziel.y1 + zdy);
          }
        }
      } else if (b.art === "zusammenfallend") {
        const ea = byId.get(b.a);
        const eb = byId.get(b.b);
        if (ea?.typ === "linie" && eb?.typ === "linie") {
          const px = b.endeA === 1 ? ea.x1 : ea.x2;
          const py = b.endeA === 1 ? ea.y1 : ea.y2;
          if (b.endeB === 1) {
            eb.x1 = px;
            eb.y1 = py;
          } else {
            eb.x2 = px;
            eb.y2 = py;
          }
        }
      }
    }
  }

  // Nachprüfung auf Endlichkeit und Konvergenz aller Bedingungen
  for (const e of kopie) {
    const werte =
      e.typ === "linie"
        ? [e.x1, e.y1, e.x2, e.y2]
        : e.typ === "kreis"
          ? [e.cx, e.cy, e.r]
          : e.typ === "bogen"
            ? [e.cx, e.cy, e.r, e.startGrad, e.endGrad]
            : [e.x, e.y, e.b, e.t];
    if (werte.some((w) => !Number.isFinite(w))) {
      return { ok: false, elemente, fehler: ["Ungültige nicht-endliche Koordinaten beim Lösen."] };
    }
  }

  for (const b of bedingungen) {
    if (b.art === "horizontal") {
      const l = byId.get(b.ziel);
      if (l?.typ === "linie" && Math.abs(l.y2 - l.y1) > 0.05) {
        fehler.push("Horizontale Bedingung konnte nicht aufgelöst werden.");
      }
    } else if (b.art === "vertikal") {
      const l = byId.get(b.ziel);
      if (l?.typ === "linie" && Math.abs(l.x2 - l.x1) > 0.05) {
        fehler.push("Vertikale Bedingung konnte nicht aufgelöst werden.");
      }
    } else if (b.art === "laenge") {
      const l = byId.get(b.ziel);
      if (l?.typ === "linie" && Math.abs(dist(l.x1, l.y1, l.x2, l.y2) - b.wert) > 0.05) {
        fehler.push(`Längenbedingung (${b.wert} mm) konnte nicht erfüllt werden.`);
      }
    } else if (b.art === "radius" || b.art === "durchmesser") {
      const kr = byId.get(b.ziel);
      const rZiel = b.art === "durchmesser" ? b.wert / 2 : b.wert;
      if ((kr?.typ === "kreis" || kr?.typ === "bogen") && Math.abs(kr.r - rZiel) > 0.05) {
        fehler.push("Radius-/Durchmesserbedingung konnte nicht erfüllt werden.");
      }
    } else if (b.art === "gleiche_laenge") {
      const ref = byId.get(b.bezug);
      const ziel = byId.get(b.ziel);
      if (ref?.typ === "linie" && ziel?.typ === "linie") {
        if (Math.abs(dist(ref.x1, ref.y1, ref.x2, ref.y2) - dist(ziel.x1, ziel.y1, ziel.x2, ziel.y2)) > 0.05) {
          fehler.push("Bedingung „Gleiche Länge“ konnte nicht aufgelöst werden.");
        }
      }
    } else if (b.art === "parallel" || b.art === "rechtwinklig") {
      const ref = byId.get(b.bezug);
      const ziel = byId.get(b.ziel);
      if (ref?.typ === "linie" && ziel?.typ === "linie") {
        const a1 = Math.atan2(ref.y2 - ref.y1, ref.x2 - ref.x1);
        const a2 = Math.atan2(ziel.y2 - ziel.y1, ziel.x2 - ziel.x1);
        if (b.art === "parallel" && Math.abs(Math.sin(a2 - a1)) > 0.02) {
          fehler.push("Bedingung „Parallel“ konnte nicht aufgelöst werden.");
        }
        if (b.art === "rechtwinklig" && Math.abs(Math.cos(a2 - a1)) > 0.02) {
          fehler.push("Bedingung „Rechtwinklig“ konnte nicht aufgelöst werden.");
        }
      }
    } else if (b.art === "winkel") {
      const ziel = byId.get(b.ziel);
      if (ziel?.typ === "linie") {
        let basisAng = 0;
        if (b.bezug) {
          const ref = byId.get(b.bezug);
          if (ref?.typ === "linie") basisAng = Math.atan2(ref.y2 - ref.y1, ref.x2 - ref.x1);
        }
        const sollAng = basisAng + (b.wert * Math.PI) / 180;
        const istAng = Math.atan2(ziel.y2 - ziel.y1, ziel.x2 - ziel.x1);
        if (Math.abs(Math.sin(istAng - sollAng)) > 0.02 || Math.cos(istAng - sollAng) < 0.99) {
          fehler.push(`Winkelbedingung (${b.wert}°) konnte nicht erfüllt werden.`);
        }
      }
    } else if (b.art === "zusammenfallend") {
      const ea = byId.get(b.a);
      const eb = byId.get(b.b);
      if (ea?.typ === "linie" && eb?.typ === "linie") {
        const ax = b.endeA === 1 ? ea.x1 : ea.x2;
        const ay = b.endeA === 1 ? ea.y1 : ea.y2;
        const bx = b.endeB === 1 ? eb.x1 : eb.x2;
        const by = b.endeB === 1 ? eb.y1 : eb.y2;
        if (dist(ax, ay, bx, by) > 0.05) {
          fehler.push("Punkt-Verbindung (zusammenfallend) konnte nicht aufgelöst werden.");
        }
      }
    }
  }
  if (fehler.length > 0) return { ok: false, elemente, fehler };

  return { ok: true, elemente: kopie, fehler: [] };
}

/** Wandelt eine gelöste Skizze auf der Oberseite in parametrische Formen (inkl. Innenkonturen) um. */
export function skizzeZuFormen(
  skizze: SkizzeDaten,
  teilHoehe: number,
): { ok: boolean; formen: Form[]; zielFormMap: Record<string, string>; fehler: string[] } {
  const geloest = skizzeLoesen(skizze.elemente, skizze.bedingungen);
  if (!geloest.ok) return { ok: false, formen: [], zielFormMap: {}, fehler: geloest.fehler };
  const prof = profileErkennen(geloest.elemente);
  if (prof.fehler.length > 0) return { ok: false, formen: [], zielFormMap: {}, fehler: prof.fehler };

  const tiefe = skizze.operation === "aufbauen" ? Math.max(0.4, bereinigen(skizze.tiefe_mm)) : Math.max(0, bereinigen(skizze.tiefe_mm));
  const z0 = skizze.operation === "aufbauen" ? teilHoehe : tiefe <= 0 ? 0 : Math.max(0, bereinigen(teilHoehe - tiefe));
  const h0 = skizze.operation === "aufbauen" ? tiefe : tiefe <= 0 ? undefined : bereinigen(tiefe + 1);
  const op = skizze.operation === "aufbauen" ? "vereinigen" : "abziehen";
  const loch = skizze.operation === "abziehen";
  const bezugOpt = skizze.bezug_fid
    ? { bezug_fid: skizze.bezug_fid, ...(skizze.operation === "abziehen" ? { bezug_tiefe_mm: tiefe } : {}) }
    : {};

  const alteFids = skizze.zielFormFids ?? [];
  const zielMap = skizze.zielFormMap ?? {};
  const neuMap: Record<string, string> = {};
  const benutzte = new Set<string>();
  const formen: Form[] = [];
  let fidIdx = 0;
  const fidFuerStufe = (key?: string): string => {
    const gemappt = key ? zielMap[key] : undefined;
    if (gemappt && !benutzte.has(gemappt)) {
      benutzte.add(gemappt);
      if (key) neuMap[key] = gemappt;
      return gemappt;
    }
    while (fidIdx < alteFids.length) {
      const alt = alteFids[fidIdx++];
      if (alt && !benutzte.has(alt)) {
        benutzte.add(alt);
        if (key) neuMap[key] = alt;
        return alt;
      }
    }
    const neu = crypto.randomUUID();
    benutzte.add(neu);
    if (key) neuMap[key] = neu;
    return neu;
  };
  if (prof.stufen && prof.stufen.length > 0) {
    for (const s of prof.stufen) {
      const istInnen = s.tiefe % 2 === 1;
      const stufeOp = istInnen ? "abziehen" : op;
      const stufeLoch = istInnen ? true : loch;
      if (s.art === "poly" && s.punkte) {
        formen.push({ typ: "polygon", fid: fidFuerStufe(s.contourKey), punkte: s.punkte, z_mm: z0, ...(h0 !== undefined ? { h_mm: h0 } : {}), ...bezugOpt, loch: stufeLoch, operation: stufeOp });
      } else if (s.art === "kreis" && s.cx !== undefined && s.cy !== undefined && s.r !== undefined) {
        formen.push({ typ: "kreis", fid: fidFuerStufe(s.contourKey), x: s.cx, y: s.cy, r: s.r, z_mm: z0, ...(h0 !== undefined ? { h_mm: h0 } : {}), ...bezugOpt, loch: stufeLoch, operation: stufeOp });
      }
    }
  } else {
    for (const poly of prof.aussen ?? []) {
      formen.push({ typ: "polygon", fid: fidFuerStufe(), punkte: poly, z_mm: z0, ...(h0 !== undefined ? { h_mm: h0 } : {}), ...bezugOpt, loch, operation: op });
    }
    for (const kr of prof.kreiseAussen) {
      formen.push({ typ: "kreis", fid: fidFuerStufe(), x: kr.cx, y: kr.cy, r: kr.r, z_mm: z0, ...(h0 !== undefined ? { h_mm: h0 } : {}), ...bezugOpt, loch, operation: op });
    }
    // Innenkonturen werden immer ausgeschnitten
    for (const poly of prof.innen) {
      formen.push({ typ: "polygon", fid: fidFuerStufe(), punkte: poly, z_mm: z0, ...(h0 !== undefined ? { h_mm: h0 } : {}), ...bezugOpt, loch: true, operation: "abziehen" });
    }
    for (const kr of prof.kreiseInnen) {
      formen.push({ typ: "kreis", fid: fidFuerStufe(), x: kr.cx, y: kr.cy, r: kr.r, z_mm: z0, ...(h0 !== undefined ? { h_mm: h0 } : {}), ...bezugOpt, loch: true, operation: "abziehen" });
    }
  }
  if (formen.length === 0) return { ok: false, formen: [], zielFormMap: {}, fehler: ["Kein geschlossenes Profil gefunden."] };
  return { ok: true, formen, zielFormMap: neuMap, fehler: [] };
}

/** Rekonstruiert für alte Skizzen ohne zielFormMap eine eindeutige Kontur->fid-Zuordnung anhand der bestehenden Formen. */
export function skizzeZielFormMapRekonstruieren(
  teil: Eigenteil,
  skizze: SkizzeDaten,
): { ok: true; zielFormMap: Record<string, string> } | { ok: false; fehler: string } {
  if (skizze.zielFormMap && Object.keys(skizze.zielFormMap).length > 0) {
    return { ok: true, zielFormMap: skizze.zielFormMap };
  }
  const alteFids = skizze.zielFormFids ?? [];
  if (alteFids.length === 0) {
    return { ok: true, zielFormMap: {} };
  }
  const zielSet = new Set(alteFids);
  const zielFormen = teil.formen.filter((f) => f.fid && zielSet.has(f.fid));
  if (zielFormen.length === 0) {
    return { ok: true, zielFormMap: {} };
  }

  const quelleSkizze = teil.skizzen?.find((s) => s.id === skizze.id) ?? skizze;
  const quelleGeloest = skizzeLoesen(quelleSkizze.elemente, quelleSkizze.bedingungen);
  if (!quelleGeloest.ok) {
    return { ok: false, fehler: "Alte Skizzenkonturen konnten nicht eindeutig zugeordnet werden (Skizze ungelöst)." };
  }
  const quelleProf = profileErkennen(quelleGeloest.elemente);
  if (quelleProf.fehler.length > 0 || !quelleProf.stufen || quelleProf.stufen.length === 0) {
    return { ok: false, fehler: "Alte Skizzenkonturen konnten nicht eindeutig zugeordnet werden." };
  }

  const tol = 0.05;
  const polyMitte = (pts: Punkt[]): Punkt => {
    const sx = pts.reduce((a, p) => a + p[0], 0);
    const sy = pts.reduce((a, p) => a + p[1], 0);
    return [sx / pts.length, sy / pts.length];
  };
  const passtForm = (f: Form, s: ProfilStufe): boolean => {
    const stufeLoch = s.tiefe % 2 === 1 ? true : skizze.operation === "abziehen";
    const formLoch = Boolean(f.loch || f.operation === "abziehen");
    if (formLoch !== stufeLoch) return false;
    if (s.art === "kreis" && f.typ === "kreis" && s.cx !== undefined && s.cy !== undefined) {
      return dist(f.x, f.y, s.cx, s.cy) <= tol;
    }
    if (s.art === "poly" && f.typ === "polygon" && s.punkte && s.punkte.length > 0 && f.punkte.length > 0) {
      const m1 = polyMitte(f.punkte);
      const m2 = polyMitte(s.punkte);
      return dist(m1[0], m1[1], m2[0], m2[1]) <= tol;
    }
    return false;
  };
  const passtExakt = (f: Form, s: ProfilStufe): boolean => {
    if (!passtForm(f, s)) return false;
    if (s.art === "kreis" && f.typ === "kreis" && s.r !== undefined) {
      return Math.abs(f.r - s.r) <= tol;
    }
    return true;
  };

  const map: Record<string, string> = {};
  const benutzteFids = new Set<string>();
  const offen: ProfilStufe[] = [];
  // 1. Durchgang: Exakte Geometrie- & Rollentreffer (z. B. unveränderter Innenkreis einer Ringskizze)
  for (const s of quelleProf.stufen) {
    if (!s.contourKey) continue;
    const exakt = zielFormen.filter((f) => !benutzteFids.has(f.fid!) && passtExakt(f, s));
    if (exakt.length === 1) {
      const fid = exakt[0].fid!;
      benutzteFids.add(fid);
      map[s.contourKey] = fid;
    } else {
      offen.push(s);
    }
  }
  // 2. Durchgang: Verbleibende eindeutige Treffer (z. B. vergrößerter Außenkreis einer Ringskizze)
  for (const s of offen) {
    const kandidaten = zielFormen.filter((f) => !benutzteFids.has(f.fid!) && passtForm(f, s));
    if (kandidaten.length !== 1) {
      return {
        ok: false,
        fehler:
          "Kontur-Referenzen dieser alten Skizze sind mehrdeutig und konnten nicht sicher zugeordnet werden. Bitte Konturen trennen oder Skizze neu anlegen.",
      };
    }
    const fid = kandidaten[0].fid!;
    benutzteFids.add(fid);
    map[s.contourKey!] = fid;
  }
  return { ok: true, zielFormMap: map };
}

/** Aktualisiert ein Bauteil mit einer gespeicherten Skizze (inkl. Neulösen & Ersetzen der verknüpften Formen mit stabiler Bezugshöhe). */
export function teilMitSkizzeAktualisieren(teil: Eigenteil, skizze: SkizzeDaten, basisHoehe: number): { ok: boolean; teil: Eigenteil; fehler: string[] } {
  const geloest = skizzeLoesen(skizze.elemente, skizze.bedingungen);
  if (!geloest.ok) return { ok: false, teil, fehler: geloest.fehler };

  const mapRek = skizzeZielFormMapRekonstruieren(teil, skizze);
  if (!mapRek.ok) return { ok: false, teil, fehler: [mapRek.fehler] };

  const alteFidsList = skizze.zielFormFids ?? [];
  const alteFids = new Set(alteFidsList);
  const erstIdx = teil.formen.findIndex((f) => f.fid && alteFids.has(f.fid));

  // Ursprüngliche Bezugshöhe Z beibehalten bzw. aus referenzierter Vorgänger-Form neu ableiten
  let bezugZ = skizze.basis_z_mm;
  if (skizze.bezug_fid) {
    const refForm = teil.formen.find((f) => f.fid === skizze.bezug_fid && f.aktiv !== false && !f.loch && f.operation !== "abziehen");
    if (refForm) {
      const zf = refForm.z_mm ?? 0;
      const hf = refForm.h_mm ?? Math.max(0.4, teil.hoehe_mm - zf);
      bezugZ = bereinigen(zf + hf);
    }
  }
  if (bezugZ === undefined) {
    if (erstIdx >= 0) {
      let maxZ = 0;
      for (const f of teil.formen.slice(0, erstIdx)) {
        if (f.aktiv === false || f.loch || f.operation === "abziehen") continue;
        const zf = f.z_mm ?? 0;
        const hf = f.h_mm ?? Math.max(0.4, teil.hoehe_mm - zf);
        maxZ = Math.max(maxZ, zf + hf);
      }
      bezugZ = maxZ > 0 ? maxZ : basisHoehe;
    } else {
      bezugZ = basisHoehe;
    }
  }

  const aktualisierteSkizze: SkizzeDaten = { ...skizze, zielFormMap: mapRek.zielFormMap, basis_z_mm: bezugZ, elemente: geloest.elemente };
  const res = skizzeZuFormen(aktualisierteSkizze, bezugZ);
  if (!res.ok) return { ok: false, teil, fehler: res.fehler };

  const aktivFlag = skizze.aktiv === false ? false : undefined;
  const neueFormenMitAktiv = aktivFlag === false ? res.formen.map((f) => ({ ...f, aktiv: false })) : res.formen;
  const neueFids = neueFormenMitAktiv.map((f) => f.fid!).filter(Boolean);
  const skizzeMitFids: SkizzeDaten = { ...aktualisierteSkizze, zielFormFids: neueFids, zielFormMap: res.zielFormMap };
  const skizzenListe =
    teil.skizzen?.some((s) => s.id === skizze.id)
      ? teil.skizzen.map((s) => (s.id === skizze.id ? skizzeMitFids : s))
      : [...(teil.skizzen ?? []), skizzeMitFids];

  let aktualisierteFormen: Form[];
  if (erstIdx >= 0) {
    const vor = teil.formen.slice(0, erstIdx).filter((f) => !f.fid || !alteFids.has(f.fid));
    const nach = teil.formen.slice(erstIdx).filter((f) => !f.fid || !alteFids.has(f.fid));
    aktualisierteFormen = [...vor, ...neueFormenMitAktiv, ...nach];
  } else {
    aktualisierteFormen = [...teil.formen, ...neueFormenMitAktiv];
  }
  return {
    ok: true,
    teil: { ...teil, formen: aktualisierteFormen, skizzen: skizzenListe },
    fehler: [],
  };
}

/** Ordnet einer alten Seitenflächen-Skizze ohne zielSeitenlochIds eindeutig ihre erzeugten Seitenlöcher zu. */
export function seitenloecherFuerAlteSkizzeAufloesen(
  teil: Eigenteil,
  skizze: SkizzeDaten,
): { ok: true; indizes: Set<number> } | { ok: false; fehler: string } {
  if (skizze.flaeche === "oben" || (skizze.zielSeitenlochIds && skizze.zielSeitenlochIds.length > 0)) {
    return { ok: true, indizes: new Set<number>() };
  }
  const seitenloecher = teil.seitenloecher ?? [];
  const fremdeIds = new Set<string>();
  for (const s of teil.skizzen ?? []) {
    if (s.id === skizze.id) continue;
    for (const slId of s.zielSeitenlochIds ?? []) fremdeIds.add(slId);
  }
  const indizes = new Set<number>();
  const tol = 0.05;
  const passtSeitenloch = (
    sl: NonNullable<Eigenteil["seitenloecher"]>[number],
    el: SkizzeElement,
    sk: SkizzeDaten,
  ): boolean => {
    const tiefe = sk.operation === "aufbauen" ? Math.max(0.4, bereinigen(sk.tiefe_mm)) : Math.max(0, bereinigen(sk.tiefe_mm));
    if (sl.seite !== sk.flaeche) return false;
    if ((sl.operation ?? "abziehen") !== sk.operation) return false;
    if (Math.abs((sl.tiefe_mm ?? 0) - tiefe) > tol) return false;
    if (el.typ === "kreis") {
      return (
        sl.art === "rund" &&
        Math.abs(sl.pos_mm - bereinigen(el.cx)) <= tol &&
        Math.abs(sl.z_mm - bereinigen(el.cy)) <= tol &&
        Math.abs((sl.d_mm ?? 0) - bereinigen(el.r * 2)) <= tol
      );
    }
    if (el.typ === "rechteck") {
      return (
        sl.art === "rechteck" &&
        Math.abs(sl.pos_mm - bereinigen(el.x + el.b / 2)) <= tol &&
        Math.abs(sl.z_mm - bereinigen(el.y + el.t / 2)) <= tol &&
        Math.abs((sl.b_mm ?? 0) - bereinigen(el.b)) <= tol &&
        Math.abs((sl.h_mm ?? 0) - bereinigen(el.t)) <= tol
      );
    }
    return false;
  };

  for (const el of skizze.elemente) {
    if (el.typ !== "kreis" && el.typ !== "rechteck") continue;
    const kandidaten: number[] = [];
    for (let i = 0; i < seitenloecher.length; i++) {
      if (indizes.has(i)) continue;
      const sl = seitenloecher[i];
      if (sl.id && fremdeIds.has(sl.id)) continue;
      if (passtSeitenloch(sl, el, skizze)) {
        kandidaten.push(i);
      }
    }
    if (kandidaten.length !== 1) {
      return {
        ok: false,
        fehler:
          "Alte Seitenflächen-Skizze konnte nicht eindeutig zugeordnet werden (Aktion blockiert, um verwaiste oder falsche Seiten-Operationen zu verhindern).",
      };
    }
    const trefferIdx = kandidaten[0];
    const trefferSl = seitenloecher[trefferIdx];
    for (const andere of teil.skizzen ?? []) {
      if (andere.id === skizze.id || andere.flaeche !== skizze.flaeche) continue;
      if (andere.zielSeitenlochIds && andere.zielSeitenlochIds.length > 0) continue;
      if (andere.elemente.some((ael) => (ael.typ === "kreis" || ael.typ === "rechteck") && passtSeitenloch(trefferSl, ael, andere))) {
        return {
          ok: false,
          fehler:
            "Alte Seitenflächen-Skizze konnte nicht eindeutig zugeordnet werden: mehrere Skizzen passen auf dieselbe Seiten-Operation (Aktion blockiert).",
        };
      }
    }
    indizes.add(trefferIdx);
  }
  return { ok: true, indizes };
}
