import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as apiMod from "./api";
import { Ansicht3D } from "./ansicht3d";
import { TextPanel } from "./erweitert";
import { Zeichnen } from "./zeichenblatt";
import { Eigenteil, neuesTeil } from "./zeichnen";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const PLATTE = { typ: "rechteck" as const, fid: "p", x: 0, y: 0, b: 100, t: 60, z_mm: 0, h_mm: 10, loch: false };
const AUFSATZ = { typ: "rechteck" as const, fid: "a", x: 0, y: 0, b: 10, t: 10, z_mm: 10, h_mm: 10, loch: false };

function stufenteil(id = "A", name = "Stufenteil"): Eigenteil {
  return { ...neuesTeil([]), id, name, hoehe_mm: 10, formen: [{ ...PLATTE }, { ...AUFSATZ }] };
}

function zeigeZeichnen(start: Eigenteil[]) {
  let letzter: Eigenteil[] = start;
  function Huelle() {
    const [teile, setTeile] = useState<Eigenteil[]>(start);
    return (
      <Zeichnen
        teile={teile}
        onChange={(neu) => {
          letzter = neu;
          setTeile(neu);
        }}
        fehler={[]}
      />
    );
  }
  render(<Huelle />);
  return () => letzter;
}

describe("Codex-Review 2: Ausschnitt, Text, Status, Start-Z, Positionen", () => {
  it("F1: Ausschnitt 'Auf Oberseite' nutzt die lokale Oberfläche (Z=10) statt des Eckaufsatzes (Z=20)", async () => {
    const benutzer = userEvent.setup();
    const stand = zeigeZeichnen([stufenteil()]);
    await benutzer.selectOptions(screen.getByTestId("gk-op"), "abziehen");
    await benutzer.click(screen.getByTestId("gk-oben"));
    await benutzer.clear(screen.getByTestId("gk-b"));
    await benutzer.type(screen.getByTestId("gk-b"), "20");
    await benutzer.clear(screen.getByTestId("gk-t"));
    await benutzer.type(screen.getByTestId("gk-t"), "20");
    await benutzer.clear(screen.getByTestId("gk-h"));
    await benutzer.type(screen.getByTestId("gk-h"), "2");
    await benutzer.click(screen.getByTestId("gk-hinzu"));

    const cut = stand()[0].formen[2];
    expect(cut).toMatchObject({ typ: "rechteck", x: 40, y: 20, b: 20, t: 20, loch: true, operation: "abziehen", bezug_fid: "p", z_mm: 8, h_mm: 3 });
  });

  it("F3: Text 'Auf Oberseite platzieren' nutzt an der Textposition die Plattenhöhe, nicht den Eckaufsatz", async () => {
    const benutzer = userEvent.setup();
    const stand = zeigeZeichnen([stufenteil()]);
    await benutzer.click(screen.getByTestId("werkzeug-text"));
    await benutzer.selectOptions(screen.getByTestId("text-neu-art"), "vertieft");
    await benutzer.click(screen.getByTestId("text-hinzu"));
    const gravur = stand()[0].formen[2];
    expect(gravur).toMatchObject({ typ: "text", loch: true, bezug_fid: "p", z_mm: 9.4, h_mm: 1.6 });

    await benutzer.click(screen.getByTestId("rueckgaengig"));
    await benutzer.selectOptions(screen.getByTestId("text-neu-art"), "erhaben");
    await benutzer.click(screen.getByTestId("text-hinzu"));
    expect(stand()[0].formen[2]).toMatchObject({ typ: "text", loch: false, bezug_fid: "p", z_mm: 10 });
  });

  it("F4: Nach fehlgeschlagener Berechnung und Wechsel auf ein anderes Projekt gibt die Statusleiste kein altes Volumen aus", async () => {
    const netzA = { teil: "E1", name: "Alt", punkte: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1], dreiecke: [0, 1, 2, 0, 1, 3, 0, 2, 3, 1, 2, 3], bbox_mm: [0, 0, 0, 1, 1, 1], volumen_mm3: 12000 };
    const spy = vi.spyOn(apiMod, "api");
    spy.mockResolvedValueOnce({ ok: true, result: { netze: [netzA], hinweise: [] } } as never);
    spy.mockResolvedValue({ ok: false, fehler: "Verrundung 5 nicht möglich", result: { fehler: ["Verrundung 5 nicht möglich"] } } as never);
    const info = vi.fn();
    const projektA = { eigene: [{ ...stufenteil("E1", "Alt") }], nur_eigene: true };
    const projektB = { eigene: [{ ...stufenteil("E1", "Neu") }], nur_eigene: true };
    const { rerender } = render(<Ansicht3D projekt={projektA} teilIds={["E1"]} onStatusInfo={info} />);
    await waitFor(() => expect(info).toHaveBeenLastCalledWith(expect.objectContaining({ status: "fertig", volumenCm3: 12 })), { timeout: 4000 });

    rerender(<Ansicht3D projekt={projektB} teilIds={["E1"]} onStatusInfo={info} />);
    await waitFor(() => expect(info).toHaveBeenLastCalledWith(expect.objectContaining({ status: "fehler" })), { timeout: 4000 });
    const letzte = info.mock.calls[info.mock.calls.length - 1][0] as { volumenCm3: number };
    expect(letzte.volumenCm3).toBe(0);
  });

  it("F5: Manuell gesetztes Start-Z bleibt bei Änderung der Gravurtiefe erhalten", () => {
    const onChange = vi.fn();
    const form = { typ: "text" as const, x: 10, y: 10, text: "A", schrift_mm: 7, loch: true, operation: "abziehen" as const, z_mm: 9.4, h_mm: 1.6 };
    render(<TextPanel form={form} traegerHoehe={10} onChange={onChange} />);
    fireEvent.change(screen.getByTestId("text-z"), { target: { value: "6" } });
    const handPatch = onChange.mock.calls[onChange.mock.calls.length - 1][0] as Record<string, unknown>;
    expect(handPatch).toMatchObject({ z_mm: 6, z_manuell: true });

    onChange.mockClear();
    cleanup();
    render(<TextPanel form={{ ...form, z_mm: 6, z_manuell: true }} traegerHoehe={10} onChange={onChange} />);
    fireEvent.change(screen.getByTestId("text-tiefe"), { target: { value: "1" } });
    const tiefePatch = onChange.mock.calls[onChange.mock.calls.length - 1][0] as Record<string, unknown>;
    expect(tiefePatch).not.toHaveProperty("z_mm");
    expect(tiefePatch).toMatchObject({ h_mm: 2 });
  });

  it("F6: Freie X-/Y-Positionen werden beim Bauteilwechsel nicht übernommen", async () => {
    const benutzer = userEvent.setup();
    zeigeZeichnen([stufenteil("A", "Teil_A"), stufenteil("B", "Teil_B")]);
    await benutzer.selectOptions(screen.getByTestId("gk-lage"), "ursprung");
    fireEvent.change(screen.getByTestId("gk-x"), { target: { value: "33" } });
    fireEvent.change(screen.getByTestId("gk-y"), { target: { value: "44" } });
    expect((screen.getByTestId("gk-x") as HTMLInputElement).value).toBe("33");

    await benutzer.click(screen.getByTitle("B · Teil_B"));
    expect((screen.getByTestId("gk-lage") as HTMLSelectElement).value).toBe("mittig");
    await benutzer.selectOptions(screen.getByTestId("gk-lage"), "ursprung");
    expect((screen.getByTestId("gk-x") as HTMLInputElement).value).toBe("0");
    expect((screen.getByTestId("gk-y") as HTMLInputElement).value).toBe("0");
  });
});
