import { describe, expect, it } from "vitest";
import { bedingungenAnwenden, bedingungenBereinigen } from "./bedingungen";
import { bohrungAnlegen } from "./bohrung";
import {
  bohrungsBezug,
  formAbhaengigkeitenAktualisieren,
  formMitte,
  formOberkante,
  neuesTeil,
  oberflaecheBei,
  teilDuplizieren,
  teilVonServer,
  type Eigenteil,
  type Form,
} from "./zeichnen";

// Zustandstest (Property-Test mit festem Startwert): zufällige Bearbeitungsfolgen über die reinen Funktionen der Oberfläche
// (Formen anlegen, verschieben, anheben, Höhe ändern, bohren, löschen, Bauteil duplizieren, speichern und laden). Nach jedem Schritt gelten
// die Invarianten: endliche Zahlen, eindeutige Kennungen, gekoppelte Bohrungen exakt an der Oberkante der Bezugsform, Mittig-Bedingungen
// auf der Mitte der Bezugsform, Speichern und Laden verändern nichts.

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const runde = (v: number, st = 1) => Math.round(v * 10 ** st) / 10 ** st;
const pipeline = (t: Eigenteil) => formAbhaengigkeitenAktualisieren(bedingungenAnwenden(bedingungenBereinigen(t)));

function neueForm(z: () => number): Form {
  const typ = ["rechteck", "kreis", "ellipse", "kegel", "kugel", "polygon"][Math.floor(z() * 6)];
  const x = runde(z() * 60), y = runde(z() * 40), hz = runde(1 + z() * 10), start = z() < 0.5 ? 0 : runde(z() * 8);
  const fid = `f${Math.floor(z() * 1e9)}`;
  const gemeinsam = { fid, loch: false, ...(start ? { z_mm: start } : {}) };
  if (typ === "rechteck") return { typ, x, y, b: runde(10 + z() * 40), t: runde(10 + z() * 30), h_mm: hz, ...(z() < 0.2 ? { keil_mm: runde(1 + z() * 8) } : {}), ...gemeinsam } as Form;
  if (typ === "kreis") return { typ, x, y, r: runde(4 + z() * 12), h_mm: hz, ...gemeinsam } as Form;
  if (typ === "ellipse") return { typ, x, y, rx: runde(8 + z() * 12), ry: runde(4 + z() * 6), h_mm: hz, ...gemeinsam } as Form;
  if (typ === "kegel") return { typ, x, y, r: runde(8 + z() * 8), r2: runde(2 + z() * 5), h_mm: hz, ...gemeinsam } as Form;
  if (typ === "kugel") return { typ, x, y, r: runde(5 + z() * 8), ...gemeinsam } as Form;
  return { typ: "polygon", punkte: [[x, y], [x + 20, y], [x + 20, y + 10], [x + 8, y + 10], [x + 8, y + 22], [x, y + 22]], h_mm: hz, ...gemeinsam } as Form;
}

let gekoppeltGeprueft = 0;
let mittigGeprueft = 0;

function pruefeInvarianten(teil: Eigenteil, kontext: string) {
  const ids = teil.formen.map((f) => f.fid).filter(Boolean);
  expect(new Set(ids).size, `${kontext}: Kennungen eindeutig`).toBe(ids.length);
  for (const f of teil.formen) {
    for (const [k, v] of Object.entries(f)) if (typeof v === "number") expect(Number.isFinite(v), `${kontext}: ${k} endlich`).toBe(true);
  }
  for (const loch of teil.formen) {
    if (!loch.loch || !loch.bezug_fid || loch.bezug_tiefe_mm === undefined) continue;
    const ref = teil.formen.find((f) => f.fid === loch.bezug_fid && !f.loch);
    if (!ref) continue; // gelöschte Bezugsform: Loch behält die zuletzt berechnete Lage
    gekoppeltGeprueft++;
    const [mx, my] = formMitte(loch);
    const oben = ref.typ === "rechteck" && ref.keil_mm ? oberflaecheBei(ref, teil.hoehe_mm, mx, my) : formOberkante(ref, teil.hoehe_mm);
    const sollZ = Math.max(0, Math.round((oben - loch.bezug_tiefe_mm) * 1e9) / 1e9);
    expect(loch.z_mm, `${kontext}: Lochboden an Oberkante − Tiefe`).toBeCloseTo(sollZ, 8);
    expect(loch.h_mm, `${kontext}: Werkzeughöhe Tiefe + 1`).toBeCloseTo(Math.round((loch.bezug_tiefe_mm + 1) * 1e9) / 1e9, 8);
  }
  for (const b of teil.bedingungen ?? []) {
    if (b.art !== "mittig") continue;
    const q = teil.formen.find((f) => f.fid === b.quelle);
    const z = teil.formen.find((f) => f.fid === b.ziel);
    if (!q || !z) continue;
    mittigGeprueft++;
    const [qx, qy] = formMitte(q);
    const [zx, zy] = formMitte(z);
    expect(Math.hypot(qx - zx, qy - zy), `${kontext}: mittig`).toBeLessThan(1e-3);
  }
}

describe("Zustandstest: zufällige Bearbeitungsfolgen (Startwerte 1 bis 60)", () => {
  for (let seed = 1; seed <= 60; seed++) {
    it(`Folge ${seed}`, () => {
      const z = lcg(seed * 7919);
      let teil: Eigenteil = { ...neuesTeil([]), hoehe_mm: 8 };
      let teile: Eigenteil[] = [];
      for (let schritt = 0; schritt < 18; schritt++) {
        const op = Math.floor(z() * 8);
        const kontext = `Folge ${seed}, Schritt ${schritt}, Operation ${op}`;
        let kandidat: Eigenteil | null = null;
        const material = teil.formen.map((f, i) => ({ f, i })).filter((x) => !x.f.loch);
        if (op === 0 || material.length === 0) kandidat = { ...teil, formen: [...teil.formen, neueForm(z)] };
        else if (op === 1) {
          const { i } = material[Math.floor(z() * material.length)];
          const dx = runde(z() * 20 - 10), dy = runde(z() * 20 - 10);
          kandidat = { ...teil, formen: teil.formen.map((f, k) => (k === i ? ({ ...f, ...("x" in f ? { x: runde((f as { x: number }).x + dx) } : {}), ...("y" in f ? { y: runde((f as { y: number }).y + dy) } : {}) } as Form) : f)) };
        } else if (op === 2) {
          const { i } = material[Math.floor(z() * material.length)];
          kandidat = { ...teil, formen: teil.formen.map((f, k) => (k === i ? ({ ...f, z_mm: runde(z() * 10) } as Form) : f)) };
        } else if (op === 3) {
          const { i } = material[Math.floor(z() * material.length)];
          kandidat = { ...teil, formen: teil.formen.map((f, k) => (k === i && f.typ !== "kugel" ? ({ ...f, h_mm: runde(1 + z() * 12) } as Form) : f)) };
        } else if (op === 4 || op === 5) {
          const auswahl = z() < 0.8 ? material[Math.floor(z() * material.length)].i : null;
          const { bezug, fehler } = bohrungsBezug(teil, auswahl);
          if (fehler || !bezug) continue;
          if (bezug.form.dreh3d) continue;
          const [mx, my] = formMitte(bezug.form);
          const art = z() < 0.6 ? "sackloch" : "durchgang";
          const ergebnis = bohrungAnlegen(teil, { x: mx, y: my, form: bezug.form, index: bezug.index }, {
            art,
            durchmesser: runde(1 + z() * 3, 3),
            tiefe: runde(0.5 + z() * 4, 3),
            lage: z() < 0.7 ? "mittig" : "rand",
            istRund: bezug.form.typ === "kreis",
            seiteX: "links", abstandX: runde(z() * 8), seiteY: "unten", abstandY: runde(z() * 8),
          });
          if ("fehler" in ergebnis) continue;
          kandidat = ergebnis.teil;
        } else if (op === 6 && teil.formen.length > 1) {
          const k = Math.floor(z() * teil.formen.length);
          kandidat = { ...teil, formen: teil.formen.filter((_, i) => i !== k) };
        } else if (op === 7) {
          // Speichern und Laden; Bauteil duplizieren
          const roh = JSON.parse(JSON.stringify(teil));
          const geladen = teilVonServer(roh);
          expect(JSON.parse(JSON.stringify(geladen.formen)), `${kontext}: Laden verändert Formen`).toEqual(JSON.parse(JSON.stringify(teil.formen)));
          expect(geladen.bedingungen ?? []).toEqual(teil.bedingungen ?? []);
          teile = [teil];
          kandidat = z() < 0.5 ? geladen : teilDuplizieren(teil, teile);
        }
        if (!kandidat) continue;
        try {
          teil = pipeline(kandidat); // wie die Oberfläche: bei einem Konflikt bleibt der letzte gültige Stand
        } catch {
          continue;
        }
        pruefeInvarianten(teil, kontext);
      }
    });
  }
});

describe("Zustandstest: Abdeckung", () => {
  it("die Folgen haben gekoppelte Sacklöcher und Mittig-Bedingungen tatsächlich geprüft", () => {
    expect(gekoppeltGeprueft).toBeGreaterThan(100);
    expect(mittigGeprueft).toBeGreaterThan(100);
  });
});
