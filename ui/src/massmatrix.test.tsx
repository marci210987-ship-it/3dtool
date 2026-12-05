import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GrundkoerperLeiste } from "./grundkoerper";
import type { Eigenteil } from "./zeichnen";

afterEach(() => cleanup());

/** Prüfmaße der Testmatrix 0.9.4-beta.3 (mm) */
const MASSE = [0.049, 0.05, 0.051, 0.1, 0.4, 1, 10, 100];
const GUELTIG = (d: number) => d >= 0.05;
const text = (d: number) => String(d).replace(".", ",");

function leeresTeil(): Eigenteil {
  return {
    id: "t1", name: "Teil", notiz: "", hoehe_mm: 5, boden_mm: 0, anzahl: 1, formen: [], bedingungen: [],
    kante_oben_art: "keine", kante_oben_mm: 0, kante_unten_mm: 0, seitenloecher: [], profil: [],
    dreh_x_mm: 0, dreh_y_mm: 0, platziert: false, x_mm: 0, y_mm: 0, drehung: 0,
  };
}

async function setze(user: ReturnType<typeof userEvent.setup>, id: string, wert: string) {
  const feld = screen.getByTestId(id);
  await user.clear(feld);
  await user.type(feld, wert);
}

interface Fall {
  art: string;
  felder: (d: number) => Array<[string, string]>;
  pruefe: (teil: Eigenteil, d: number) => void;
}

const FAELLE: Fall[] = [
  {
    art: "platte",
    felder: (d) => [["gk-b", text(d)], ["gk-t", text(d)], ["gk-h", text(d)]],
    pruefe: (t, d) => expect(t.formen[0]).toMatchObject({ typ: "rechteck", b: d, t: d, h_mm: d }),
  },
  {
    art: "zylinder",
    felder: (d) => [["gk-d", text(d)], ["gk-h", text(d)]],
    pruefe: (t, d) => expect(t.formen[0]).toMatchObject({ typ: "kreis", r: d / 2, h_mm: d }),
  },
  {
    art: "kugel",
    felder: (d) => [["gk-d", text(d)]],
    pruefe: (t, d) => expect(t.formen[0]).toMatchObject({ typ: "kugel", r: d / 2 }),
  },
  {
    art: "kegel",
    felder: (d) => [["gk-d", text(d)], ["gk-d-innen", "0"], ["gk-h", text(d)]],
    pruefe: (t, d) => expect(t.formen[0]).toMatchObject({ typ: "kegel", r: d / 2, r2: 0, h_mm: d }),
  },
  {
    art: "kegel",
    felder: (d) => [["gk-d", text(3 * d)], ["gk-d-innen", text(d)], ["gk-h", text(d)]],
    pruefe: (t, d) => expect(t.formen[0]).toMatchObject({ typ: "kegel", r: (3 * d) / 2, r2: d / 2, h_mm: d }),
  },
  {
    art: "ellipse",
    felder: (d) => [["gk-b", text(d)], ["gk-t", text(2 * d)], ["gk-h", text(d)]],
    pruefe: (t, d) => expect(t.formen[0]).toMatchObject({ typ: "ellipse", rx: d / 2, ry: d, h_mm: d }),
  },
  {
    art: "ring",
    felder: (d) => [["gk-d", text(3 * d)], ["gk-d-innen", text(d)], ["gk-h", text(d)]],
    pruefe: (t, d) => {
      expect(t.formen[0]).toMatchObject({ typ: "kreis", r: (3 * d) / 2, loch: false });
      expect(t.formen[1]).toMatchObject({ typ: "kreis", r: d / 2, loch: true });
    },
  },
];

describe("Testmatrix 0.9.4-beta.3: Schnell-Einfügen über alle Prüfmaße", () => {
  for (const fall of FAELLE) {
    for (const d of MASSE) {
      const kennung = `${fall.art}${fall.art === "kegel" ? (fall.felder(d)[1][1] === "0" ? " (Spitze)" : " (Stumpf)") : ""} bei ${text(d)} mm`;
      it(`${kennung}: ${GUELTIG(d) ? "wird exakt übernommen" : "wird abgewiesen"}`, async () => {
        const user = userEvent.setup();
        const onAnwenden = vi.fn();
        render(<GrundkoerperLeiste teil={leeresTeil()} onAnwenden={onAnwenden} />);
        await user.selectOptions(screen.getByTestId("gk-art"), fall.art);
        for (const [id, wert] of fall.felder(d)) await setze(user, id, wert);
        await user.click(screen.getByTestId("gk-hinzu"));
        if (GUELTIG(d)) {
          expect(onAnwenden, kennung).toHaveBeenCalledTimes(1);
          expect(screen.queryByTestId("gk-fehler")).toBeNull();
          fall.pruefe(onAnwenden.mock.calls[0][0] as Eigenteil, d);
        } else {
          expect(onAnwenden, kennung).not.toHaveBeenCalled();
          expect(screen.getByTestId("gk-fehler").textContent).toMatch(/0,05 mm/);
        }
      });
    }
  }

  it("Bohrung: gültige Durchmesser exakt, 0,049 mm abgewiesen", async () => {
    for (const d of MASSE) {
      const user = userEvent.setup();
      const onAnwenden = vi.fn();
      const teil = { ...leeresTeil(), formen: [{ typ: "rechteck" as const, fid: "f1", x: 0, y: 0, b: 300, t: 300, h_mm: 5, loch: false }] };
      render(<GrundkoerperLeiste teil={teil} onAnwenden={onAnwenden} />);
      await user.selectOptions(screen.getByTestId("gk-art"), "bohrung");
      await setze(user, "gk-d", text(d));
      await user.click(screen.getByTestId("gk-hinzu"));
      if (GUELTIG(d)) {
        expect(onAnwenden, `Bohrung ${d}`).toHaveBeenCalledTimes(1);
        const neu = onAnwenden.mock.calls[0][0] as Eigenteil;
        expect(neu.formen[1]).toMatchObject({ typ: "kreis", r: d / 2, loch: true });
      } else {
        expect(onAnwenden).not.toHaveBeenCalled();
      }
      cleanup();
    }
  });

  it("Kegel oben: Ø 0 (Spitze) gültig, Ø 0,049 mm abgewiesen, Ø 0,05 und 0,051 mm gültig", async () => {
    for (const [oben, gueltig] of [["0", true], ["0,049", false], ["0,05", true], ["0,051", true]] as const) {
      const user = userEvent.setup();
      const onAnwenden = vi.fn();
      render(<GrundkoerperLeiste teil={leeresTeil()} onAnwenden={onAnwenden} />);
      await user.selectOptions(screen.getByTestId("gk-art"), "kegel");
      await setze(user, "gk-d", "6");
      await setze(user, "gk-d-innen", oben);
      await user.click(screen.getByTestId("gk-hinzu"));
      expect(onAnwenden.mock.calls.length > 0, `oben ${oben}`).toBe(gueltig);
      if (gueltig) expect((onAnwenden.mock.calls[0][0] as Eigenteil).formen[0]).toMatchObject({ r2: Number(oben.replace(",", ".")) / 2 });
      else expect(screen.getByTestId("gk-fehler").textContent).toMatch(/0 \(Spitze\) oder mindestens 0,05 mm/);
      cleanup();
    }
  });
});
