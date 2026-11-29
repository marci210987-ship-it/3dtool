import { describe, expect, it } from "vitest";
import {
  berechneEinrasten,
  boxLuecke,
  einrastenTeile,
  koerperAusTeil,
  merkmaleAusBox,
  type SnapKoerper,
  type V3,
} from "./einrasten_kern";
import { berechneSnap3D, type Box3D } from "./snap3d";
import { neuesTeil, teilWeltBox, type Eigenteil } from "./zeichnen";

function quader(vorhanden: Eigenteil[], name: string, box: { x: number; y: number; z?: number; b: number; t: number; h: number }, drehung = 0): Eigenteil {
  return {
    ...neuesTeil(vorhanden),
    name,
    x_mm: box.x,
    y_mm: box.y,
    z_mm: box.z ?? 0,
    hoehe_mm: box.h,
    drehung,
    formen: [{ typ: "rechteck", x: 0, y: 0, b: box.b, t: box.t, h_mm: box.h, loch: false }],
  };
}

function koerper(box: Box3D, merkmale = merkmaleAusBox(box), id = "k"): SnapKoerper {
  return { id, name: id, box, genau: "exakt", merkmale };
}

describe("Merkmale eines Quaders", () => {
  const box: Box3D = [0, 0, 0, 10, 20, 30];
  const alle = merkmaleAusBox(box);

  it("findet Ecken, Kantenmitten, Flächenmitten und die Körpermitte an den Sollstellen", () => {
    const ecken = alle.filter((m) => m.art === "ecke").map((m) => m.p);
    expect(ecken).toContainEqual([0, 0, 0]);
    expect(ecken).toContainEqual([10, 20, 30]);
    expect(ecken).toHaveLength(8);

    const mitten = alle.filter((m) => m.art === "kantenmitte").map((m) => m.p);
    expect(mitten).toContainEqual([5, 0, 0]);
    expect(mitten).toContainEqual([0, 10, 0]);
    expect(mitten).toContainEqual([0, 0, 15]);
    expect(mitten).toHaveLength(12);

    const flaechen = alle.filter((m) => m.art === "flaechenmitte").map((m) => m.p);
    expect(flaechen).toContainEqual([10, 10, 15]);
    expect(flaechen).toContainEqual([5, 10, 30]);
    expect(flaechen).toHaveLength(6);

    expect(alle.find((m) => m.art === "koerpermitte")?.p).toEqual([5, 10, 15]);
    expect(alle.filter((m) => m.art === "kante")).toHaveLength(12);
    expect(alle.filter((m) => m.art === "flaeche")).toHaveLength(6);
  });
});

describe("Einrasten", () => {
  const fest: Box3D = [0, 0, 0, 80, 40, 20];
  const bewegt: Box3D = [100, 0, 0, 140, 20, 10];

  it("rastet bündig wie der bestehende Achsenfang und lässt sich abschalten", () => {
    const an = berechneEinrasten(koerper(bewegt, merkmaleAusBox(bewegt), "bewegt"), [-18, 0, 0], [koerper(fest, merkmaleAusBox(fest), "fest")], {
      fangAn: true,
      raster: 1,
      toleranzMm: 4,
    });
    const alt = berechneSnap3D(bewegt, [-18, 0, 0], [{ name: "fest", box: fest }], { fangAn: true, raster: 1, toleranzMm: 4 });
    expect(an.dx).toBe(alt.dx);
    expect(an.dx).toBe(-20);
    expect(an.grund).toBe("achsen");
    expect(an.vorschauBox?.[0]).toBe(80);

    const aus = berechneEinrasten(koerper(bewegt), [-18.3, 0, 0], [koerper(fest)], {
      fangAn: false,
      raster: 5,
      toleranzMm: 4,
    });
    expect(aus.dx).toBe(-18.3);
    expect(aus.aktiv).toEqual([]);
    expect(aus.grund).toBe("aus");
    expect(aus.vorschauBox).toBeNull();
  });

  it("hält ein Ziel per Hysterese, bis ein anderes deutlich näher ist", () => {
    const ziele = [
      koerper([0, 0, 0, 80, 40, 20], merkmaleAusBox([0, 0, 0, 80, 40, 20]), "A"),
      koerper([83, 0, 0, 89, 40, 20], merkmaleAusBox([83, 0, 0, 89, 40, 20]), "B"),
    ];
    const ohne = berechneEinrasten(koerper(bewegt), [-18.2, 0, 0], ziele, { fangAn: true, raster: 1, toleranzMm: 3 });
    expect(ohne.achsen[0]?.wert).toBe(83);
    const mit = berechneEinrasten(koerper(bewegt), [-18.2, 0, 0], ziele, { fangAn: true, raster: 1, toleranzMm: 3 }, { achsen: { x: 80 } });
    expect(mit.achsen[0]?.wert).toBe(80);
    expect(mit.dx).toBe(-20);
  });

  it("fängt eine einzelne Ecke, die nicht auf der Hülle liegt, und lässt gleich gute Ziele aus", () => {
    const bewegtTeil: SnapKoerper = {
      id: "L",
      name: "L",
      box: [0, 0, 0, 20, 20, 20],
      genau: "exakt",
      merkmale: [{ art: "ecke", p: [10, 5, 0] }],
    };
    const ziel: SnapKoerper = {
      id: "P",
      name: "P",
      box: [10, 5, 2, 10, 5, 2],
      genau: "exakt",
      merkmale: [{ art: "ecke", p: [10, 5, 2] }],
    };
    const getroffen = berechneEinrasten(bewegtTeil, [0, 0.4, 0.5], [ziel], { fangAn: true, raster: 0, toleranzMm: 3 });
    expect(getroffen.grund).toBe("merkmal");
    expect(getroffen.aktiv[0]?.art).toBe("ecke");
    expect(getroffen.dy).toBe(0);
    expect(getroffen.dz).toBe(2);

    const a: SnapKoerper = { id: "A", name: "A", box: [0, 0, 0, 0, 0, 0], genau: "exakt", merkmale: [{ art: "ecke", p: [0, 0, 0] }] };
    const b: SnapKoerper = { id: "B", name: "B", box: [2, 0, 0, 2, 0, 0], genau: "exakt", merkmale: [{ art: "ecke", p: [2, 0, 0] }] };
    const start: SnapKoerper = { id: "S", name: "S", box: [0, 0, 0, 0, 0, 0], genau: "exakt", merkmale: [{ art: "ecke", p: [0, 0, 0] }] };
    const unklar = berechneEinrasten(start, [1, 0.2, 0.2], [a, b], { fangAn: true, raster: 0, toleranzMm: 2 });
    expect(unklar.grund).toBe("mehrdeutig");
    expect(unklar.dx).toBe(1);
    expect(unklar.dy).toBe(0.2);
    expect(unklar.aktiv).toEqual([]);
  });

  it("ignoriert ungültige Flächen und ferne Körper", () => {
    const bewegtTeil = koerper([0, 0, 0, 10, 10, 10], [{ art: "flaeche", stuetz: [10, 5, 5], normal: [0, 0, 0], mitte: [10, 5, 5] }], "kaputt");
    const ziel = koerper([12, 0, 0, 20, 10, 10]);
    const ungueltig = berechneEinrasten(bewegtTeil, [1, 0, 0], [ziel], { fangAn: true, raster: 0, toleranzMm: 3 });
    expect(ungueltig.grund).toBe("achsen");
    expect(ungueltig.dx).toBe(2);
    expect(ungueltig.aktiv.every((m) => m.schluessel.startsWith("kante:") || m.schluessel.startsWith("mitte:"))).toBe(true);

    const nah = koerper([12, 0, 0, 22, 10, 10], merkmaleAusBox([12, 0, 0, 22, 10, 10]), "nah");
    const fern: SnapKoerper[] = Array.from({ length: 30 }, (_, i) => {
      const x = 1000 + i * 50;
      const box: Box3D = [x, 0, 0, x + 10, 10, 10];
      return koerper(box, merkmaleAusBox(box), `f${i}`);
    });
    const res = berechneEinrasten(koerper([0, 0, 0, 10, 10, 10]), [1.5, 0, 0], [nah, ...fern], { fangAn: true, raster: 0, toleranzMm: 2 });
    expect(res.betrachtet).toBe(1);
    expect(res.dx).toBe(2);
    expect(res.vorschauBox?.[3]).toBe(12);
    expect(boxLuecke([0, 0, 0, 10, 10, 10], fern[0].box)).toBeGreaterThan(2);
  });

  it("rastet auf Rasterpunkte nur innerhalb der Toleranz und nicht auf der Mitte zwischen zwei Linien", () => {
    const teil = koerper([100, 0, 0, 140, 20, 10], [], "leer");
    const ausserhalb = berechneEinrasten(teil, [12.3, 0, 0], [], { fangAn: true, raster: 5, toleranzMm: 2 });
    expect(ausserhalb.dx).toBe(12.3);
    expect(ausserhalb.grund).toBe("kein-ziel");

    const innen = berechneEinrasten(teil, [12.3, 0, 0], [], { fangAn: true, raster: 5, toleranzMm: 3 });
    expect(innen.grund).toBe("raster");
    expect(innen.dx).toBe(10);
    expect(innen.aktiv[0]?.art).toBe("raster");

    const halb = berechneEinrasten(koerper([0, 0, 0, 10, 10, 10], [], "h"), [2.5, 0, 0], [], { fangAn: true, raster: 5, toleranzMm: 3 });
    expect(halb.grund).toBe("mehrdeutig");
    expect(halb.dx).toBe(2.5);
  });

  it("legt eine gedrehte Kante auf eine parallele Kante", () => {
    const bewegtKante: SnapKoerper = {
      id: "bk",
      name: "bewegt",
      box: [-5, -5, 0, 5, 5, 0],
      genau: "exakt",
      merkmale: [{ art: "kante", a: [-5, -5, 0], b: [5, 5, 0] }],
    };
    const zielKante: SnapKoerper = {
      id: "zk",
      name: "ziel",
      box: [-5, -4, 0, 5, 6, 0],
      genau: "exakt",
      merkmale: [{ art: "kante", a: [-5, -4, 0], b: [5, 6, 0] }],
    };
    const res = berechneEinrasten(bewegtKante, [0.2, 0.2, 0], [zielKante], { fangAn: true, raster: 0, toleranzMm: 2 });
    expect(res.grund).toBe("merkmal");
    expect(res.aktiv[0]?.art).toBe("kante");
    expect(res.dx).toBeCloseTo(-0.3, 3);
    expect(res.dy).toBeCloseTo(0.7, 3);
    expect(res.dz).toBe(0);
  });
});

describe("Gedrehte Körper und STL", () => {
  it("legt die echte Fläche eines um 90° gedrehten Quaders an die bekannte Weltkante", () => {
    const basis = quader([], "Basis", { x: 0, y: 0, b: 40, t: 20, h: 10 }, 90);
    const koerper = koerperAusTeil(basis);
    expect(koerper?.genau).toBe("exakt");
    const flaeche = koerper?.merkmale.find((m) => m.art === "flaeche" && Math.abs(m.normal[1] - 1) < 1e-6 && Math.abs(m.mitte[1] - 30) < 1e-3);
    expect(flaeche).toBeTruthy();
    expect(teilWeltBox(basis)).toEqual([10, -10, 0, 30, 30, 10]);
  });

  it("schiebt zwei um 45° gedrehte Quader entlang der Flächennormalen bündig", () => {
    const n = Math.SQRT1_2;
    const a = quader([], "A", { x: 0, y: 0, b: 20, t: 20, h: 10 }, 45);
    a.formen = [{ typ: "rechteck", x: -10, y: -10, b: 20, t: 20, h_mm: 10, loch: false }];
    const b = quader([a], "B", { x: bereinigen(21 * n), y: bereinigen(21 * n), b: 20, t: 20, h: 10 }, 45);
    b.formen = [{ typ: "rechteck", x: -10, y: -10, b: 20, t: 20, h_mm: 10, loch: false }];
    const ka = koerperAusTeil(a)!;
    const schraeg = ka.merkmale.find((m) => m.art === "flaeche" && Math.abs(Math.abs(m.normal[0]) - n) < 1e-3);
    expect(schraeg && schraeg.art === "flaeche" ? Math.abs(schraeg.normal[0] * schraeg.stuetz[0] + schraeg.normal[1] * schraeg.stuetz[1]) : 0).toBeCloseTo(10, 2);

    const res = einrastenTeile([a, b], [b.id], [-0.3, -0.3, 0], { fangAn: true, raster: 0, toleranzMm: 2 });
    expect(res.grund).toBe("merkmal");
    expect(res.aktiv[0]?.art).toBe("flaeche");
    expect(res.dx).toBeCloseTo(-n, 2);
    expect(res.dy).toBeCloseTo(-n, 2);
    expect(res.dz).toBe(0);
  });

  it("übernimmt Eckpunkte eines STL-Netzes und dreht sie mit dem Bauteil", () => {
    const dreiecke: Array<[V3, V3, V3]> = [
      [[0, 0, 0], [10, 0, 0], [0, 20, 5]],
    ];
    const anzahl = dreiecke.length;
    const puff = new ArrayBuffer(84 + anzahl * 50);
    const sicht = new DataView(puff);
    sicht.setUint32(80, anzahl, true);
    let o = 84;
    for (const [a, b, c] of dreiecke) {
      o += 12;
      for (const p of [a, b, c]) {
        sicht.setFloat32(o, p[0], true); o += 4;
        sicht.setFloat32(o, p[1], true); o += 4;
        sicht.setFloat32(o, p[2], true); o += 4;
      }
      o += 2;
    }
    let roh = "";
    for (const byte of new Uint8Array(puff)) roh += String.fromCharCode(byte);
    const teil = quader([], "Netz", { x: 0, y: 0, b: 1, t: 1, h: 1 });
    teil.formen = [];
    teil.drehung = 90;
    teil.mesh_stl = {
      stl_b64: btoa(roh),
      bbox_mm: [0, 0, 0, 10, 20, 5],
      dreiecke: 1,
    };
    const k = koerperAusTeil(teil)!;
    expect(k.genau).toBe("ungefaehr");
    // Lokal (10, 0, 0), Mitte der Hülle (5, 10), Drehung 90° um Z, dann Welt.
    expect(k.merkmale.some((m) => m.art === "ecke" && Math.abs(m.p[0] - 15) < 1e-3 && Math.abs(m.p[1] - 15) < 1e-3 && Math.abs(m.p[2]) < 1e-3)).toBe(true);
  });
});

describe("Mehrfachauswahl", () => {
  it("rastet die gemeinsame Hülle ein und nicht ein einzelnes Innenteil", () => {
    const a = quader([], "A", { x: 0, y: 0, b: 20, t: 10, h: 10 });
    const b = quader([a], "B", { x: 30, y: 0, b: 20, t: 10, h: 10 });
    const c = quader([a, b], "C", { x: 60, y: 0, b: 10, t: 10, h: 10 });
    const res = einrastenTeile([a, b, c], [a.id, b.id], [8, 0, 0], { fangAn: true, raster: 0, toleranzMm: 3 });
    expect(res.dx).toBe(10);
    expect(res.vorschauBox?.[3]).toBe(60);
  });
});

function bereinigen(wert: number): number {
  return Math.round(wert * 1000) / 1000 + 0;
}
