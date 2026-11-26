import { describe, expect, it } from "vitest";
import { berechneSnap3D, snapToleranzMm, type Box3D } from "./snap3d";
import { bauteileAusrichten, neuesTeil, teilWeltBox } from "./zeichnen";

describe("snap3d: Intelligentes 3D-Einrasten", () => {
  const fest: Box3D = [0, 0, 0, 80, 40, 20];
  const bewegt: Box3D = [100, 0, 0, 140, 20, 10];

  it("rastet bündig und anstoßend an Außenkanten sowie Mittelpunkten ein", () => {
    // Anstoßend an rechte Kante von fest (x=80): Roh-Verschiebung -18 -> sMin = 82 (innerhalb Tol 4 -> 80)
    const kante = berechneSnap3D(bewegt, [-18, 0, 0], [{ name: "Basis", box: fest }], {
      fangAn: true,
      raster: 1,
      toleranzMm: 4,
    });
    expect(kante.dx).toBe(-20);
    expect(kante.aktiv[0]).toMatchObject({ achse: "x", typ: "kante", wert: 80 });

    // Mittelpunkt Y (fest mitte=20, bewegt mitte=10 -> delta +8.5 -> mitte=18.5 -> snap auf 20 -> dy=+10)
    const mitte = berechneSnap3D(bewegt, [0, 8.5, 0], [{ name: "Basis", box: fest }], {
      fangAn: true,
      raster: 1,
      toleranzMm: 4,
    });
    expect(mitte.dy).toBe(10);
    expect(mitte.aktiv[0]).toMatchObject({ achse: "y", typ: "mitte", wert: 20 });
  });

  it("fällt auf das Raster zurück, wenn kein Bauteil-Ziel in Toleranz liegt, und respektiert Deaktivierung", () => {
    const raster = berechneSnap3D(bewegt, [12.3, 0, 0], [{ name: "Basis", box: fest }], {
      fangAn: true,
      raster: 5,
      toleranzMm: 2,
    });
    expect(raster.dx).toBe(10);
    expect(raster.aktiv[0]).toMatchObject({ achse: "x", typ: "raster", wert: 10 });

    const aus = berechneSnap3D(bewegt, [-18.3, 0, 0], [{ name: "Basis", box: fest }], {
      fangAn: false,
      raster: 5,
      toleranzMm: 4,
    });
    expect(aus.dx).toBe(-18.3);
    expect(aus.aktiv).toEqual([]);
  });

  it("nutzt Hysterese gegen Hin- und Herspringen und skaliert Toleranz mit Zoom", () => {
    expect(snapToleranzMm(60, 1)).toBeLessThan(snapToleranzMm(300, 1));
    const ziele = [
      { name: "A", box: [0, 0, 0, 80, 40, 20] as Box3D },
      { name: "B", box: [83, 0, 0, 89, 40, 20] as Box3D },
    ];
    // Ohne vorherigen Snap näher an 83 (sMin = 81.8 -> Korr +1.2 vs -1.8)
    const ohne = berechneSnap3D(bewegt, [-18.2, 0, 0], ziele, { fangAn: true, raster: 1, toleranzMm: 3 });
    expect(ohne.aktiv[0].wert).toBe(83);
    // Mit vorherigem Snap auf 80 bleibt 80 stabil
    const mit = berechneSnap3D(bewegt, [-18.2, 0, 0], ziele, {
      fangAn: true,
      raster: 1,
      toleranzMm: 3,
      vorher: { x: 80 },
    });
    expect(mit.aktiv[0].wert).toBe(80);
  });

  it("funktioniert mit gedrehten Bauteilen und importierten STL-Boxen ohne Geometrieveränderung", () => {
    const gedreht = {
      ...neuesTeil([]),
      x_mm: 0,
      y_mm: 0,
      drehung: 90,
      formen: [{ typ: "rechteck" as const, x: 0, y: 0, b: 40, t: 20, h_mm: 10, loch: false }],
    };
    const stl = {
      ...neuesTeil([]),
      x_mm: 50,
      y_mm: 0,
      mesh_stl: { stl_b64: "", dateiname: "t.stl", bbox_mm: [0, 0, 0, 20, 20, 10] as [number, number, number, number, number, number], dreiecke: 12 },
    };
    const bGedreht = teilWeltBox(gedreht)!; // x=[10..30], y=[-10..30]
    const bStl = teilWeltBox(stl)!; // x=[50..70], y=[0..20]
    const res = berechneSnap3D(bStl, [-19, 0, 0], [{ name: "Gedreht", box: bGedreht }], {
      fangAn: true,
      raster: 1,
      toleranzMm: 3,
    });
    expect(res.dx).toBe(-20);
  });

  it("verwendet bei einem gedrehten Zylinder die Kontur für Snap und Ausrichtung", () => {
    const basis = neuesTeil([]);
    basis.drehung = 45;
    basis.formen = [{ typ: "kreis", x: 0, y: 0, r: 10, h_mm: 5, loch: false }];
    const ziel = neuesTeil([basis]);
    ziel.x_mm = 20;
    ziel.formen = [{ typ: "rechteck", x: 0, y: -5, b: 10, t: 10, h_mm: 5, loch: false }];
    const box = teilWeltBox(basis)!;
    expect(box).toEqual([-10, -10, 0, 10, 10, 5]);
    const res = berechneSnap3D(teilWeltBox(ziel)!, [-9, 0, 0], [{ box }], {
      fangAn: true, raster: 1, toleranzMm: 2,
    });
    expect(res.dx).toBe(-10);
    expect(bauteileAusrichten(basis, ziel, "abstand_x").x_mm).toBe(10);
  });
});
