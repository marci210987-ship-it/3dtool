import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Zahlfeld } from "./felder";
import { bohrungsWarnungen, type Form } from "./zeichnen";

describe("Phase 2.1: Dezimaleingabe und Bohrungswarnungen", () => {
  it("erlaubt die Eingabe von Dezimalzahlen mit Komma ohne Zurückspringen", async () => {
    const benutzer = userEvent.setup();
    const onChange = vi.fn();
    render(<Zahlfeld label="Mitte x" wert={45} testid="num" onChange={onChange} />);

    const input = screen.getByTestId("num") as HTMLInputElement;
    await benutzer.clear(input);
    await benutzer.type(input, "12,5");
    expect(input.value).toBe("12,5");
    expect(onChange).toHaveBeenLastCalledWith(12.5);
  });

  it("meldet teilweise außerhalb liegende Bohrungen und bleibt bei gültigem Lochkreis still", () => {
    const scheibe: Form = { typ: "kreis", x: 45, y: 45, r: 45, loch: false };
    const gueltigeBohrungen: Form[] = Array.from({ length: 10 }, (_, k) => {
      const w = (2 * Math.PI * k) / 10;
      return { typ: "kreis", x: 45 + 32.5 * Math.cos(w), y: 45 + 32.5 * Math.sin(w), r: 6, loch: true };
    });
    expect(bohrungsWarnungen([scheibe, ...gueltigeBohrungen]).meldungen).toEqual([]);

    const zuWeitAussen: Form = { typ: "kreis", x: 88, y: 45, r: 6, loch: true };
    const warn = bohrungsWarnungen([scheibe, zuWeitAussen]);
    expect(warn.indizes).toEqual([1]);
    expect(warn.meldungen[0]).toContain("außerhalb des Grundkörpers");
  });
});
