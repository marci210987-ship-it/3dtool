import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GrundkoerperLeiste } from "./grundkoerper";
import { gesamthoehe, type Eigenteil } from "./zeichnen";

afterEach(() => cleanup());

function basisTeil(): Eigenteil {
  return {
    id: "t1",
    name: "Montagewinkel",
    notiz: "",
    hoehe_mm: 5,
    boden_mm: 0,
    anzahl: 1,
    formen: [{ typ: "rechteck", fid: "f1", x: 0, y: 0, b: 60, t: 40, h_mm: 5, loch: false }],
    bedingungen: [],
    kante_oben_art: "keine",
    kante_oben_mm: 0,
    kante_unten_mm: 0,
    seitenloecher: [],
    profil: [],
    dreh_x_mm: 0,
    dreh_y_mm: 0,
    platziert: false,
    x_mm: 0,
    y_mm: 0,
    drehung: 0,
  };
}

describe("AP1 Regression: Individuelle Körperhöhe und Starthöhe beim Schnell-Einfügen", () => {
  it("übernimmt 40 mm Höhe für einen zweiten Quader (60 × 5 × 40 mm), ohne von der Standardhöhe überschrieben zu werden", async () => {
    const user = userEvent.setup();
    let aktuell = basisTeil();
    const onAnwenden = vi.fn((neu: Eigenteil) => {
      aktuell = neu;
    });

    render(<GrundkoerperLeiste teil={aktuell} onAnwenden={onAnwenden} />);

    await user.clear(screen.getByTestId("gk-b"));
    await user.type(screen.getByTestId("gk-b"), "60");
    await user.clear(screen.getByTestId("gk-t"));
    await user.type(screen.getByTestId("gk-t"), "5");
    await user.clear(screen.getByTestId("gk-h"));
    await user.type(screen.getByTestId("gk-h"), "40");
    await user.click(screen.getByTestId("gk-hinzu"));

    expect(onAnwenden).toHaveBeenCalledTimes(1);
    expect(aktuell.hoehe_mm).toBe(5);
    expect(aktuell.formen[1]).toMatchObject({ typ: "rechteck", b: 60, t: 5, h_mm: 40 });
    expect(gesamthoehe(aktuell)).toBe(40);
  });

  it("übernimmt Starthöhe z_mm für gestapelte Körper", async () => {
    const user = userEvent.setup();
    let aktuell = basisTeil();
    const onAnwenden = vi.fn((neu: Eigenteil) => {
      aktuell = neu;
    });

    render(<GrundkoerperLeiste teil={aktuell} onAnwenden={onAnwenden} />);
    await user.selectOptions(screen.getByTestId("gk-art"), "zylinder");
    await user.clear(screen.getByTestId("gk-d"));
    await user.type(screen.getByTestId("gk-d"), "20");
    await user.clear(screen.getByTestId("gk-h"));
    await user.type(screen.getByTestId("gk-h"), "15");
    await user.clear(screen.getByTestId("gk-z"));
    await user.type(screen.getByTestId("gk-z"), "5");
    await user.click(screen.getByTestId("gk-hinzu"));

    expect(aktuell.formen[1]).toMatchObject({ typ: "kreis", r: 10, h_mm: 15, z_mm: 5 });
    expect(gesamthoehe(aktuell)).toBe(20);
  });
});
