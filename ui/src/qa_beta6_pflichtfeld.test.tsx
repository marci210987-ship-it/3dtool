import { describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { OptZahlfeld } from "./felder";
import { afterEach } from "vitest";

afterEach(cleanup);

describe("B5-02 Pflichtfeld (Lochtiefe/Z eines Sacklochs)", () => {
  it("leer beim Tippen ändert nichts, beim Verlassen wird die Lücke gemeldet", async () => {
    const benutzer = userEvent.setup();
    const onChange = vi.fn();
    render(<OptZahlfeld label="Lochtiefe (mm)" testid="t" wert={3} onChange={onChange} pflicht="Das Sackloch braucht eine Lochtiefe." />);
    const feld = screen.getByTestId("t") as HTMLInputElement;
    await benutzer.clear(feld);
    expect(onChange).not.toHaveBeenCalled();
    await benutzer.tab();
    expect(onChange).toHaveBeenCalledWith(undefined);
  });

  it("zeigt den Hinweis, solange der Wert fehlt, und ersetzt ihn nie durch einen Standardwert", () => {
    render(<OptZahlfeld label="Z (mm)" testid="z" wert={undefined} onChange={vi.fn()} pflicht="Das Sackloch braucht eine Z-Position." />);
    expect(screen.getByRole("alert").textContent).toContain("Z-Position");
    expect((screen.getByTestId("z") as HTMLInputElement).value).toBe("");
  });

  it("gültige Eingaben werden übernommen, ohne Pflicht bleibt das Verhalten unverändert", async () => {
    const benutzer = userEvent.setup();
    const onChange = vi.fn();
    render(<OptZahlfeld label="Z (mm)" testid="z" wert={1} onChange={onChange} pflicht="x" />);
    const feld = screen.getByTestId("z");
    await benutzer.clear(feld);
    await benutzer.type(feld, "2,5");
    expect(onChange).toHaveBeenLastCalledWith(2.5);
    const onChange2 = vi.fn();
    render(<OptZahlfeld label="Höhe" testid="h" wert={4} onChange={onChange2} />);
    await benutzer.clear(screen.getByTestId("h"));
    expect(onChange2).toHaveBeenCalledWith(undefined);
  });
});

describe("B6-04 Unveränderter Wert beim Verlassen erzeugt keine Änderung", () => {
  it("OptZahlfeld und Zahlfeld melden beim bloßen Verlassen nichts (kein Historieneintrag)", async () => {
    const benutzer = userEvent.setup();
    const onOpt = vi.fn();
    const onZahl = vi.fn();
    const { Zahlfeld } = await import("./felder");
    render(
      <>
        <OptZahlfeld label="Z" testid="zo" wert={2} onChange={onOpt} pflicht="x" />
        <Zahlfeld label="B" testid="zz" wert={5} onChange={onZahl} />
      </>,
    );
    await benutzer.click(screen.getByTestId("zo"));
    await benutzer.click(screen.getByTestId("zz"));
    await benutzer.click(document.body);
    expect(onOpt).not.toHaveBeenCalled();
    expect(onZahl).not.toHaveBeenCalled();
  });

  it("ein geänderter Wert wird beim Verlassen weiter übernommen", async () => {
    const benutzer = userEvent.setup();
    const onChange = vi.fn();
    render(<OptZahlfeld label="Z" testid="zo" wert={2} onChange={onChange} />);
    const feld = screen.getByTestId("zo");
    await benutzer.clear(feld);
    await benutzer.type(feld, "3");
    await benutzer.tab();
    expect(onChange).toHaveBeenLastCalledWith(3);
  });
});
