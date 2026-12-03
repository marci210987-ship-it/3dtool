// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BohrungPanel } from "./lochkreis_panel";
import { bedingungenAnwenden } from "./bedingungen";
import { bohrungsOberkante, neuesTeil, type Eigenteil, type Form } from "./zeichnen";

afterEach(cleanup);

function teilMit(formen: Form[], hoehe = 4, extra: Partial<Eigenteil> = {}): Eigenteil {
  return { ...neuesTeil([]), hoehe_mm: hoehe, formen, ...extra };
}

const platte = (z?: number, h?: number, b = 61, t = 43): Form =>
  ({ typ: "rechteck", fid: "p1", x: 0, y: 0, b, t, loch: false, ...(z !== undefined ? { z_mm: z } : {}), ...(h !== undefined ? { h_mm: h } : {}) }) as Form;

async function sackloch(teil: Eigenteil, auswahl: number | null, d: string, tiefe: string) {
  cleanup();
  const benutzer = userEvent.setup();
  const onAnwenden = vi.fn();
  render(<BohrungPanel teil={teil} auswahl={auswahl} onAnwenden={onAnwenden} />);
  await benutzer.selectOptions(screen.getByTestId("bohrung-typ"), "sackloch");
  await benutzer.clear(screen.getByTestId("bohrung-d"));
  await benutzer.type(screen.getByTestId("bohrung-d"), d);
  await benutzer.clear(screen.getByTestId("bohrung-tiefe"));
  await benutzer.type(screen.getByTestId("bohrung-tiefe"), tiefe);
  await benutzer.click(screen.getByTestId("bohrung-setzen"));
  const [neu] = onAnwenden.mock.calls.at(-1)!;
  return neu as Eigenteil;
}

describe("B8-01: Das Sackloch beginnt an der Oberkante der gewählten Form (z_mm + Höhe)", () => {
  // [Name, Teil, Auswahl, Tiefe, erwartetes z_mm, erwartetes h_mm]
  const faelle: Array<[string, Eigenteil, number | null, string, number, number]> = [
    ["unverschobene Platte", teilMit([platte(undefined, 4)], 4), 0, "3,2", 0.8, 4.2],
    ["Codex-Reproduktion: Platte 4 mm lokal um 2 mm angehoben", teilMit([platte(2, 4)], 4), 0, "3,2", 2.8, 4.2],
    ["angehoben, Standardhöhe der Teilvorgabe größer", teilMit([platte(2, 4)], 10), 0, "3,2", 2.8, 4.2],
    ["abgesenkt: Standardhöhe 10, Platte nur 4 mm hoch", teilMit([platte(0, 4)], 10), 0, "3,2", 0.8, 4.2],
    ["angehoben ohne eigene Höhe (Höhe = Standardhöhe minus z)", teilMit([platte(2)], 8), 0, "3", 5, 4],
    ["stark angehoben", teilMit([platte(30, 5)], 4), 0, "2,5", 32.5, 3.5],
    ["Restboden exakt 0,8 mm bei Platte 4 mm", teilMit([platte(2, 4)], 4), 0, "3,2", 2.8, 4.2],
    ["Tiefe gleich Höhe: Boden bündig mit der Unterseite", teilMit([platte(2, 4)], 4), 0, "4", 2, 5],
    ["Tiefe 5,5 mm bei Oberkante 6: Start 0,5, durchgehend durch die Platte (Anwender entscheidet)", teilMit([platte(2, 4)], 4), 0, "5,5", 0.5, 6.5],
    ["Tiefe über der Oberkante: Start auf 0 begrenzt, nie negativ", teilMit([platte(2, 4)], 4), 0, "7", 0, 8],
    ["Teilposition global verschoben (Z 7): lokale Koordinaten bleiben", teilMit([platte(2, 4)], 4, { z_mm: 7, x_mm: 10, y_mm: -5 }), 0, "3,2", 2.8, 4.2],
  ];
  for (const [name, teil, auswahl, tiefe, z, h] of faelle) {
    it(name, async () => {
      const neu = await sackloch(teil, auswahl, "3,317", tiefe);
      const loch = neu.formen[neu.formen.length - 1];
      expect(loch).toMatchObject({ typ: "kreis", loch: true, sackloch: true, r: 1.6585, z_mm: z, h_mm: h });
    });
  }

  it("gestapelte Körper: die Oberkante der gewählten (oberen) Form gilt", async () => {
    const unten = platte(0, 4);
    const oben = { typ: "kreis", fid: "z1", x: 30, y: 20, r: 10, loch: false, z_mm: 4, h_mm: 10 } as Form;
    const teil = teilMit([unten, oben], 4);
    const gewaehltOben = await sackloch(teil, 1, "3", "6");
    expect(gewaehltOben.formen[2]).toMatchObject({ z_mm: 8, h_mm: 7 }); // Oberkante 14 minus Tiefe 6
    const gewaehltUnten = await sackloch(teil, 0, "3", "3");
    expect(gewaehltUnten.formen[2]).toMatchObject({ z_mm: 1, h_mm: 4 }); // Oberkante 4 minus Tiefe 3
  });

  it("mehrere Sacklöcher am selben Körper behalten denselben Höhenbezug", async () => {
    const teil1 = await sackloch(teilMit([platte(2, 4)], 4), 0, "3,317", "3,2");
    const teil2 = await sackloch(teil1, 0, "2", "1,5");
    const l1 = teil2.formen[1];
    const l2 = teil2.formen[2];
    expect(l1).toMatchObject({ z_mm: 2.8, h_mm: 4.2 });
    expect(l2).toMatchObject({ z_mm: 4.5, h_mm: 2.5 });
  });

  it("bohrungsOberkante: gewählte Form, sonst höchste Oberkante des Bauteils", () => {
    const teil = teilMit([platte(2, 4), { typ: "kreis", fid: "z", x: 5, y: 5, r: 2, loch: false, z_mm: 6, h_mm: 3 } as Form], 4);
    expect(bohrungsOberkante(teil, teil.formen[0])).toBe(6);
    expect(bohrungsOberkante(teil, teil.formen[1])).toBe(9);
    expect(bohrungsOberkante(teil)).toBe(9);
    expect(bohrungsOberkante(teil, { typ: "kreis", fid: "l", x: 0, y: 0, r: 1, loch: true } as Form)).toBe(9);
  });

  it("die 3D-Vorschau des Sacklochs liegt an der Oberkante der angehobenen Platte", async () => {
    const benutzer = userEvent.setup();
    const onVorschau = vi.fn();
    render(<BohrungPanel teil={teilMit([platte(2, 4)], 4)} auswahl={0} onAnwenden={vi.fn()} onVorschau={onVorschau} />);
    await benutzer.selectOptions(screen.getByTestId("bohrung-typ"), "sackloch");
    await benutzer.clear(screen.getByTestId("bohrung-d"));
    await benutzer.type(screen.getByTestId("bohrung-d"), "3,317");
    await benutzer.clear(screen.getByTestId("bohrung-tiefe"));
    await benutzer.type(screen.getByTestId("bohrung-tiefe"), "3,2");
    // Mitte des Werkzeugs: Start 2,8 + Tiefe 3,2 / 2 = 4,4 (nicht 0,8 + 1,6 = 2,4 wie mit der Standardhöhe)
    expect(onVorschau).toHaveBeenLastCalledWith(expect.objectContaining({ flaeche: "oben", z: 4.4, tiefe: 3.2 }));
  });

  it("mehrere Körper: Das Loch bleibt auf der Mitte des gewählten Körpers (Bedingung bindet an die gewählte Form)", async () => {
    const a = { typ: "rechteck", fid: "a", x: 0, y: 0, b: 40, t: 30, loch: false } as Form;
    const b = { typ: "rechteck", fid: "b", x: 100, y: 0, b: 20, t: 20, loch: false, z_mm: 2, h_mm: 4 } as Form;
    const neu = await sackloch(teilMit([a, b], 4), 1, "4", "3");
    const geloest = bedingungenAnwenden(neu);
    const loch = geloest.formen[2];
    expect(loch).toMatchObject({ x: 110, y: 10, z_mm: 3, h_mm: 4 }); // Mitte von b, Oberkante 6 minus Tiefe 3
    expect(neu.bedingungen?.[0]).toMatchObject({ art: "mittig", quelle: "b" });
    // gewählt ist die erste Form: Verhalten wie bisher
    const erste = bedingungenAnwenden(await sackloch(teilMit([a, b], 4), 0, "4", "3"));
    expect(erste.formen[2]).toMatchObject({ x: 20, y: 15 });
  });
});
