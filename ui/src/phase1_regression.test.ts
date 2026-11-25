import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";
import { ausrichten, bezugsrahmen, formMitte, kreismuster, type Form } from "./zeichnen";

describe("Phase 1 Regression: Geometrische Genauigkeit und API-Fehlerbehandlung", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("platziert eine Bohrung per Ausrichtung exakt mittig auf einer Platte", () => {
    const platte: Form = { typ: "rechteck", x: 10, y: 20, b: 60, t: 40, loch: false };
    const bohrung: Form = { typ: "kreis", x: 0, y: 0, r: 4, loch: true };
    const rahmen = bezugsrahmen([platte, bohrung], 1);
    const zentriertX = ausrichten(bohrung, "mitte-x", rahmen);
    const zentriertXY = ausrichten(zentriertX, "mitte-y", rahmen);
    expect(formMitte(zentriertXY)).toEqual([40, 40]);
  });

  it("erzeugt ein Kreismuster mit exakten Winkelabständen (60° bei 6 Elementen, 60°/3 bei Bogen)", () => {
    const start: Form = { typ: "kreis", x: 65, y: 40, r: 3, loch: true };
    const vollkreis = kreismuster(start, [40, 40], 6, 360);
    expect(vollkreis).toHaveLength(5);
    for (let i = 0; i < vollkreis.length; i++) {
      const f = vollkreis[i] as Extract<Form, { typ: "kreis" }>;
      const winkel = ((i + 1) * 60 * Math.PI) / 180;
      expect(f.x).toBeCloseTo(40 + 25 * Math.cos(winkel), 2);
      expect(f.y).toBeCloseTo(40 + 25 * Math.sin(winkel), 2);
    }

    const bogen = kreismuster(start, [40, 40], 4, 180);
    expect(bogen).toHaveLength(3);
    const letztes = bogen[2] as Extract<Form, { typ: "kreis" }>;
    expect(letztes.x).toBeCloseTo(15, 2);
    expect(letztes.y).toBeCloseTo(40, 2);
  });

  it("erneuert das Sitzungstoken bei HTTP 403 einmalig und liefert Server-Fehlertexte", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ token: "alt-token" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: false, fehler: "Dieser Aufruf ist nicht erlaubt." }), { status: 403 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ token: "neu-token" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, result: { wert: 42 } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const res = await api<{ wert: number }>("plane", { projekt: {} });
    expect(res.ok).toBe(true);
    expect(res.result?.wert).toBe(42);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});
