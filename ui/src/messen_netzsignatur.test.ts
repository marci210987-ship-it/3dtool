import { describe, expect, it } from "vitest";
import { netzSignatur, type SignaturNetz } from "./messen_kern";

const quader = (dx = 0): SignaturNetz => ({
  teil: "E1",
  name: "Eigenes Teil 1",
  punkte: [0 + dx, 0, 0, 80 + dx, 0, 0, 80 + dx, 40, 0, 0 + dx, 40, 0],
  dreiecke: [0, 1, 2, 0, 2, 3],
  volumen_mm3: 32000,
  bbox_mm: [dx, 0, 0, 80 + dx, 40, 10],
});

describe("netzSignatur: wann eine Neuberechnung Messungen zurücksetzen darf", () => {
  it("liefert für dieselbe Geometrie aus einer Neuberechnung dieselbe Signatur (Messung bleibt)", () => {
    const vorher = netzSignatur([quader()]);
    const neu = netzSignatur([{ ...quader(), punkte: [...(quader().punkte as number[])] }]);
    expect(neu).toBe(vorher);
  });

  it("ignoriert den Anzeigenamen (Umbenennen ändert keine Geometrie)", () => {
    expect(netzSignatur([{ ...quader(), name: "Anderer Name" }])).toBe(netzSignatur([quader()]));
  });

  it("ändert sich bei Verschieben, Maßänderung, Volumen und anderer Teilezahl", () => {
    const basis = netzSignatur([quader()]);
    expect(netzSignatur([quader(30)])).not.toBe(basis);
    expect(netzSignatur([{ ...quader(), volumen_mm3: 33000 }])).not.toBe(basis);
    expect(netzSignatur([{ ...quader(), bbox_mm: [0, 0, 0, 81, 40, 10] }])).not.toBe(basis);
    expect(netzSignatur([quader(), quader(100)])).not.toBe(basis);
    expect(netzSignatur([])).not.toBe(basis);
  });

  it("erkennt eine einzelne verschobene Ecke bei gleicher Punktzahl", () => {
    const geaendert = quader();
    (geaendert.punkte as number[])[7] = 40.5;
    expect(netzSignatur([geaendert])).not.toBe(netzSignatur([quader()]));
  });
});
