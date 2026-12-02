// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BohrungPanel } from "./lochkreis_panel";
import { neuesTeil, type Eigenteil } from "./zeichnen";

afterEach(cleanup);

function testQuader(b = 100, t = 60, h = 20): Eigenteil {
  return {
    ...neuesTeil([]),
    hoehe_mm: h,
    formen: [{ typ: "rechteck", fid: "f1", x: 0, y: 0, b, t, loch: false }],
  };
}

describe("BohrungPanel: Seitenflächen (vorne, hinten, links, rechts)", () => {
  it("positioniert Bohrungen auf allen vier Seitenflächen mittig und meldet die 3D-Vorschau", async () => {
    const benutzer = userEvent.setup();
    const teil = testQuader(100, 60, 20);
    const onAnwenden = vi.fn();
    const onVorschau = vi.fn();

    render(<BohrungPanel teil={teil} auswahl={0} onAnwenden={onAnwenden} onVorschau={onVorschau} />);

    for (const seite of [
      { id: "vorne", erwartetePos: 50, x: 50, y: 0 },
      { id: "hinten", erwartetePos: 50, x: 50, y: 60 },
      { id: "links", erwartetePos: 30, x: 0, y: 30 },
      { id: "rechts", erwartetePos: 30, x: 100, y: 30 },
    ] as const) {
      await benutzer.selectOptions(screen.getByTestId("bohrung-flaeche"), seite.id);
      await benutzer.selectOptions(screen.getByTestId("bohrung-wand-lage"), "mittig");
      expect(onVorschau).toHaveBeenLastCalledWith(
        expect.objectContaining({ flaeche: seite.id, x: seite.x, y: seite.y, z: 10 }),
      );
      await benutzer.click(screen.getByTestId("bohrung-setzen"));
      const [neu] = onAnwenden.mock.calls.at(-1)!;
      expect(neu.seitenloecher?.at(-1)).toEqual({
        seite: seite.id,
        art: "rund",
        pos_mm: seite.erwartetePos,
        z_mm: 10,
        d_mm: 14,
        tiefe_mm: 0,
      });
    }
  });

  it("positioniert über Randabstände (links/rechts & oben/unten) und unterstützt Sackloch", async () => {
    const benutzer = userEvent.setup();
    const teil = testQuader(100, 60, 20);
    const onAnwenden = vi.fn();

    render(<BohrungPanel teil={teil} auswahl={0} onAnwenden={onAnwenden} />);
    await benutzer.selectOptions(screen.getByTestId("bohrung-typ"), "sackloch");
    await benutzer.clear(screen.getByTestId("bohrung-tiefe"));
    await benutzer.type(screen.getByTestId("bohrung-tiefe"), "6");
    await benutzer.selectOptions(screen.getByTestId("bohrung-flaeche"), "rechts");
    await benutzer.selectOptions(screen.getByTestId("bohrung-wand-lage"), "rand");
    await benutzer.selectOptions(screen.getByTestId("bohrung-wand-seite-h"), "rechts");
    await benutzer.clear(screen.getByTestId("bohrung-wand-abstand-h"));
    await benutzer.type(screen.getByTestId("bohrung-wand-abstand-h"), "15");
    await benutzer.selectOptions(screen.getByTestId("bohrung-wand-seite-v"), "oben");
    await benutzer.clear(screen.getByTestId("bohrung-wand-abstand-v"));
    await benutzer.type(screen.getByTestId("bohrung-wand-abstand-v"), "5");

    await benutzer.click(screen.getByTestId("bohrung-setzen"));
    const [neu] = onAnwenden.mock.calls.at(-1)!;
    expect(neu.seitenloecher?.at(-1)).toEqual({
      seite: "rechts",
      art: "rund",
      pos_mm: 45,
      z_mm: 15,
      d_mm: 14,
      tiefe_mm: 6,
      sackloch: true,
    });
  });

  it("meldet Position außerhalb der Seitenfläche und sperrt Übernehmen", async () => {
    const benutzer = userEvent.setup();
    const teil = testQuader(100, 60, 20);
    render(<BohrungPanel teil={teil} auswahl={0} onAnwenden={vi.fn()} />);

    await benutzer.selectOptions(screen.getByTestId("bohrung-flaeche"), "vorne");
    await benutzer.selectOptions(screen.getByTestId("bohrung-wand-lage"), "frei");
    await benutzer.clear(screen.getByTestId("bohrung-wand-pos"));
    await benutzer.type(screen.getByTestId("bohrung-wand-pos"), "120");

    expect(screen.getByTestId("bohrung-fehler").textContent).toContain("außerhalb");
    expect((screen.getByTestId("bohrung-setzen") as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("BohrungPanel: Sackloch tiefer als das Material (Anforderungsänderung 0.9.4-beta.8)", () => {
  it("übernimmt das Sackloch ohne Durchbruchsperre, mit Marker und exakten Maßen; der Anwender entscheidet", async () => {
    const benutzer = userEvent.setup();
    const teil = testQuader(61, 43, 4);
    const onAnwenden = vi.fn();
    render(<BohrungPanel teil={teil} auswahl={0} onAnwenden={onAnwenden} />);
    await benutzer.selectOptions(screen.getByTestId("bohrung-typ"), "sackloch");
    await benutzer.clear(screen.getByTestId("bohrung-d"));
    await benutzer.type(screen.getByTestId("bohrung-d"), "3,317");
    await benutzer.clear(screen.getByTestId("bohrung-tiefe"));
    await benutzer.type(screen.getByTestId("bohrung-tiefe"), "4,7317");
    await benutzer.click(screen.getByTestId("bohrung-setzen"));
    expect(screen.queryByText(/würde das Bauteil durchbrechen/)).toBeNull();
    const [neu] = onAnwenden.mock.calls.at(-1)!;
    expect(neu.formen).toHaveLength(2);
    expect(neu.formen[1]).toMatchObject({ typ: "kreis", loch: true, sackloch: true, r: 1.6585, z_mm: 0, h_mm: 5.7317 });
  });
});
