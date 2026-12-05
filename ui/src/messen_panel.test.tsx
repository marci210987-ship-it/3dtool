import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { MessenAktionen, MessenBericht, MessenKnopf } from "./messen_panel";
import { merkmalWaehlen, modusUmschalten, zustandAnfang, type MessZustand } from "./messen_kern";

function mitAbstand(): MessZustand {
  let z = modusUmschalten(zustandAnfang());
  const punkt = (p: [number, number, number]): Parameters<typeof merkmalWaehlen>[1] => ({
    id: p.join("-"),
    merkmal: { art: "punkt", p, genau: "exakt" },
    hervorhebung: { punkte: [p], linien: [], flaechen: [], kreise: [] },
    versatzX: 0,
    vorlaeufigeIds: [],
  });
  z = merkmalWaehlen(z, punkt([0, 0, 0]));
  z = merkmalWaehlen(z, punkt([3, 4, 0]));
  return z;
}

describe("Messleiste", () => {
  it("schaltet Messen und beendet über Fertig", async () => {
    const benutzer = userEvent.setup();
    const onToggle = vi.fn();
    const onBeenden = vi.fn();
    const aktiv = modusUmschalten(zustandAnfang());
    const { rerender } = render(<MessenKnopf aktiv={false} onToggle={onToggle} />);
    await benutzer.click(screen.getByTestId("messen-an"));
    expect(onToggle).toHaveBeenCalledOnce();
    rerender(
      <>
        <MessenKnopf aktiv onToggle={onToggle} />
        <MessenAktionen zustand={aktiv} onNeu={vi.fn()} onLoeschen={vi.fn()} onBeenden={onBeenden} onKoerper={vi.fn()} koerperMoeglich={false} />
      </>,
    );
    expect(screen.getByTestId("messen-an").getAttribute("aria-pressed")).toBe("true");
    await benutzer.click(screen.getByTestId("messen-fertig"));
    expect(onBeenden).toHaveBeenCalledOnce();
  });

  it("zeigt Punkt 1, danach den Abstand, und lässt löschen", async () => {
    const benutzer = userEvent.setup();
    const onLoeschen = vi.fn();
    let z = modusUmschalten(zustandAnfang());
    const { rerender } = render(<MessenBericht zustand={z} onEntfernen={vi.fn()} />);
    expect(screen.getByTestId("messen-info").textContent).toContain("Zwei Punkte");
    z = merkmalWaehlen(z, {
      id: "a",
      merkmal: { art: "punkt", p: [1, 2, 3], genau: "exakt" },
      hervorhebung: { punkte: [], linien: [], flaechen: [], kreise: [] },
      versatzX: 0,
      vorlaeufigeIds: [],
    });
    rerender(<MessenBericht zustand={z} onEntfernen={vi.fn()} />);
    expect(screen.getByTestId("messen-info").textContent).toContain("Punkt 1");
    const fertig = mitAbstand();
    rerender(
      <>
        <MessenBericht zustand={fertig} onEntfernen={vi.fn()} />
        <MessenAktionen zustand={fertig} onNeu={vi.fn()} onLoeschen={onLoeschen} onBeenden={vi.fn()} onKoerper={vi.fn()} koerperMoeglich />
      </>,
    );
    expect(screen.getByTestId("messen-info").textContent).toContain("Abstand");
    expect(screen.getByTestId("messen-info").textContent).not.toContain("NaN");
    expect(screen.getByTestId("messen-kopieren")).toBeTruthy();
    await benutzer.click(screen.getByTestId("messen-loeschen"));
    expect(onLoeschen).toHaveBeenCalledOnce();
  });

  it("sperrt Gesamtmaß, solange die Geometrie neu berechnet wird (Messung ginge sonst verloren)", async () => {
    cleanup();
    const benutzer = userEvent.setup();
    const onKoerper = vi.fn();
    const aktiv = modusUmschalten(zustandAnfang());
    const { rerender } = render(
      <MessenAktionen zustand={aktiv} onNeu={vi.fn()} onLoeschen={vi.fn()} onBeenden={vi.fn()} onKoerper={onKoerper} koerperMoeglich geometrieRechnet />,
    );
    const knopf = screen.getByTestId("messen-koerper") as HTMLButtonElement;
    expect(knopf.disabled).toBe(true);
    await benutzer.click(knopf);
    expect(onKoerper).not.toHaveBeenCalled();
    rerender(
      <MessenAktionen zustand={aktiv} onNeu={vi.fn()} onLoeschen={vi.fn()} onBeenden={vi.fn()} onKoerper={onKoerper} koerperMoeglich geometrieRechnet={false} />,
    );
    expect((screen.getByTestId("messen-koerper") as HTMLButtonElement).disabled).toBe(false);
    await benutzer.click(screen.getByTestId("messen-koerper"));
    expect(onKoerper).toHaveBeenCalledOnce();
  });
});
