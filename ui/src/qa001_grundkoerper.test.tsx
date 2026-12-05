import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GrundkoerperLeiste } from "./grundkoerper";
import type { Eigenteil, Form } from "./zeichnen";

afterEach(() => cleanup());

function teil(formen: Form[] = []): Eigenteil {
  return {
    id: "t1", name: "Teil", notiz: "", hoehe_mm: 5, boden_mm: 0, anzahl: 1, formen, bedingungen: [],
    kante_oben_art: "keine", kante_oben_mm: 0, kante_unten_mm: 0, seitenloecher: [], profil: [],
    dreh_x_mm: 0, dreh_y_mm: 0, platziert: false, x_mm: 0, y_mm: 0, drehung: 0,
  };
}

async function fuelle(user: ReturnType<typeof userEvent.setup>, id: string, wert: string) {
  const feld = screen.getByTestId(id);
  await user.clear(feld);
  if (wert) await user.type(feld, wert);
}

describe("QA-001: ungültige Maße im Schnell-Einfügen", () => {
  const schlecht: Array<[string, string]> = [
    ["negativ", "-5"], ["null", "0"], ["leer", ""], ["Text", "abc"], ["zu klein", "0,01"], ["zu groß", "99999"],
  ];

  it.each(schlecht)("erzeugt bei Breite %s keinen Körper und zeigt eine Meldung", async (_name, wert) => {
    const user = userEvent.setup();
    const onAnwenden = vi.fn();
    render(<GrundkoerperLeiste teil={teil()} onAnwenden={onAnwenden} />);
    await fuelle(user, "gk-b", wert);
    await fuelle(user, "gk-t", "25");
    await fuelle(user, "gk-h", "8");
    await user.click(screen.getByTestId("gk-hinzu"));
    expect(onAnwenden).not.toHaveBeenCalled();
    expect(screen.getByTestId("gk-fehler").textContent).toMatch(/Breite/);
    expect(screen.getByTestId("gk-b").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByTestId("gk-t").getAttribute("aria-invalid")).toBeNull();
    // Eingabe bleibt unverändert stehen, nichts wurde durch 80 ersetzt
    expect((screen.getByTestId("gk-b") as HTMLInputElement).value).toBe(wert);
  });

  it("legt mit korrigierter Eingabe und deutschem Komma den Körper mit genau den Maßen an", async () => {
    const user = userEvent.setup();
    const onAnwenden = vi.fn();
    render(<GrundkoerperLeiste teil={teil()} onAnwenden={onAnwenden} />);
    await fuelle(user, "gk-b", "-5");
    await user.click(screen.getByTestId("gk-hinzu"));
    expect(onAnwenden).not.toHaveBeenCalled();
    await fuelle(user, "gk-b", "42,5");
    expect(screen.queryByTestId("gk-fehler")).toBeNull();
    await fuelle(user, "gk-t", "25");
    await fuelle(user, "gk-h", "8");
    await user.click(screen.getByTestId("gk-hinzu"));
    expect(onAnwenden).toHaveBeenCalledTimes(1);
    const neu = onAnwenden.mock.calls[0][0] as Eigenteil;
    expect(neu.formen).toHaveLength(1);
    expect(neu.formen[0]).toMatchObject({ typ: "rechteck", b: 42.5, t: 25, h_mm: 8 });
  });

  it("lässt bestehende Körper bei ungültiger Eingabe unverändert (kein Aufruf)", async () => {
    const user = userEvent.setup();
    const onAnwenden = vi.fn();
    const vorhanden: Form = { typ: "rechteck", fid: "f1", x: 0, y: 0, b: 60, t: 40, h_mm: 5, loch: false };
    render(<GrundkoerperLeiste teil={teil([vorhanden])} onAnwenden={onAnwenden} />);
    await fuelle(user, "gk-t", "-1");
    await user.click(screen.getByTestId("gk-hinzu"));
    expect(onAnwenden).not.toHaveBeenCalled();
  });

  it("prüft Durchmesser, Ring-Innenmaß und negative Start-Z", async () => {
    const user = userEvent.setup();
    const onAnwenden = vi.fn();
    render(<GrundkoerperLeiste teil={teil()} onAnwenden={onAnwenden} />);
    await user.selectOptions(screen.getByTestId("gk-art"), "ring");
    await fuelle(user, "gk-d", "20");
    await fuelle(user, "gk-d-innen", "20");
    await user.click(screen.getByTestId("gk-hinzu"));
    expect(onAnwenden).not.toHaveBeenCalled();
    expect(screen.getByTestId("gk-fehler").textContent).toMatch(/Innendurchmesser muss kleiner/);
    await fuelle(user, "gk-d-innen", "8");
    await fuelle(user, "gk-z", "-2");
    await user.click(screen.getByTestId("gk-hinzu"));
    expect(onAnwenden).not.toHaveBeenCalled();
    expect(screen.getByTestId("gk-fehler").textContent).toMatch(/Start-Z/);
    await fuelle(user, "gk-z", "0");
    await user.click(screen.getByTestId("gk-hinzu"));
    expect(onAnwenden).toHaveBeenCalledTimes(1);
    const neu = onAnwenden.mock.calls[0][0] as Eigenteil;
    expect(neu.formen).toHaveLength(2);
    expect(neu.formen[1]).toMatchObject({ loch: true, r: 4 });
  });
});
