// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExportDateienListe } from "./exportfehler";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("ExportDateienListe: Einheitliche Exportformate für Spezialgeneratoren", () => {
  it("zeigt STL, 3MF, STEP, FCStd und den Button 'In Bambu Studio öffnen' und ruft open_bambu auf", async () => {
    const benutzer = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true }),
    } as Response);

    render(
      <ExportDateienListe
        testid="ersatz-dateien"
        dateien={[
          {
            id: "teil_1",
            stl: "/tmp/teil_1.stl",
            threemf: "/tmp/teil_1.3mf",
            step: "/tmp/teil_1.step",
            fcstd: "/tmp/teil_1.FCStd",
            ok: true,
          },
        ]}
      />,
    );

    const liste = screen.getByTestId("ersatz-dateien");
    expect(liste.textContent).toContain("STL");
    expect(liste.textContent).toContain("3MF");
    expect(liste.textContent).toContain("STEP");
    expect(liste.textContent).toContain("FCStd");

    await benutzer.click(screen.getByTestId("bambu-oeffnen"));
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api"),
      expect.objectContaining({
        method: "POST",
        body: expect.stringContaining("open_bambu"),
      }),
    );
    expect(await screen.findByTestId("bambu-hinweis")).toBeTruthy();
  });
});
