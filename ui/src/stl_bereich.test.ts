import { describe, expect, it } from "vitest";
// @ts-expect-error -- Node built-in used by Vitest fixture test
import fs from "node:fs";
// @ts-expect-error -- Node built-in used by Vitest fixture test
import path from "node:path";
import { leseStlBuffer } from "./stl_import";
import { pruefeDreieckeWasserdicht, stlBereichStrecken, stlBereichVerschieben } from "./stl_bereich";

function baueQuaderDreiecke(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
  return [
    [[x0, y0, z0], [x1, y1, z0], [x1, y0, z0]], [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0]],
    [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1]], [[x0, y0, z1], [x1, y1, z1], [x0, y1, z1]],
    [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1]], [[x0, y0, z0], [x1, y0, z1], [x0, y0, z1]],
    [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [[x1, y0, z0], [x1, y1, z1], [x1, y0, z1]],
    [[x1, y1, z0], [x0, y1, z0], [x0, y1, z1]], [[x1, y1, z0], [x0, y1, z1], [x1, y1, z1]],
    [[x0, y1, z0], [x0, y0, z0], [x0, y0, z1]], [[x0, y1, z0], [x0, y0, z1], [x0, y1, z1]],
  ];
}

function schreibeTestStl(tris: number[][][]): ArrayBuffer {
  const buf = new ArrayBuffer(84 + tris.length * 50);
  const view = new DataView(buf);
  view.setUint32(80, tris.length, true);
  let off = 84;
  for (const [a, b, c] of tris) {
    view.setFloat32(off + 12, a[0], true); view.setFloat32(off + 16, a[1], true); view.setFloat32(off + 20, a[2], true);
    view.setFloat32(off + 24, b[0], true); view.setFloat32(off + 28, b[1], true); view.setFloat32(off + 32, b[2], true);
    view.setFloat32(off + 36, c[0], true); view.setFloat32(off + 40, c[1], true); view.setFloat32(off + 44, c[2], true);
    off += 50;
  }
  return buf;
}

describe("stlBereichStrecken", () => {
  it("verbreitert nur den gewählten Schenkel in +X und lässt den anderen Schenkel unverändert", () => {
    // Geschlossenes Einzel-Mesh in U-Form (ohne innenliegende Trennflächen)
    const quad = (a: number[], b: number[], c: number[], d: number[]) => [
      [a, b, c],
      [a, c, d],
    ];
    const H = 20;
    const boden = (x0: number, y0: number, x1: number, y1: number) =>
      quad([x0, y0, 0], [x0, y1, 0], [x1, y1, 0], [x1, y0, 0]);
    const deckel = (x0: number, y0: number, x1: number, y1: number) =>
      quad([x0, y0, H], [x1, y0, H], [x1, y1, H], [x0, y1, H]);
    const wand = (p0: number[], p1: number[]) =>
      quad([p0[0], p0[1], 0], [p1[0], p1[1], 0], [p1[0], p1[1], H], [p0[0], p0[1], H]);
    const kontur = [
      [0, 0], [10, 0], [30, 0], [40, 0], [40, 10], [40, 50], [30, 50], [30, 10], [10, 10], [10, 50], [0, 50], [0, 10],
    ];
    const tris = [
      ...boden(0, 0, 10, 10),
      ...boden(10, 0, 30, 10),
      ...boden(30, 0, 40, 10),
      ...boden(0, 10, 10, 50),
      ...boden(30, 10, 40, 50),
      ...deckel(0, 0, 10, 10),
      ...deckel(10, 0, 30, 10),
      ...deckel(30, 0, 40, 10),
      ...deckel(0, 10, 10, 50),
      ...deckel(30, 10, 40, 50),
      ...kontur.flatMap((p, i) => wand(p, kontur[(i + 1) % kontur.length])),
    ];
    const stl = leseStlBuffer(schreibeTestStl(tris), "u_halter.stl");

    // Nur den rechten Schenkel [30..40, 10..50, 0..20] um +6 mm in +X verbreitern
    const res = stlBereichStrecken(
      stl,
      { min: [30, 10, 0], max: [40, 50, 20] },
      "x",
      1,
      6,
    );

    expect(res.verschobenBasis).toEqual([0, 0, 0]);
    expect(res.meshStl.bbox_mm[0]).toBeCloseTo(0, 3);
    expect(res.meshStl.bbox_mm[3]).toBeCloseTo(46, 3);
    expect(res.meshStl.bbox_mm[4]).toBeCloseTo(50, 3);
    expect(res.meshStl.bbox_mm[5]).toBeCloseTo(20, 3);
    expect(res.meshStl.dreiecke).toBeGreaterThan(stl.dreiecke);

    // Prüfen, dass jede gerichtete Kante genau eine Gegenkante hat (wasserdichtes Manifold)
    const raw = atob(res.meshStl.stl_b64);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    const view = new DataView(bytes.buffer);
    const n = view.getUint32(80, true);
    const key = (x: number, y: number, z: number) => `${Math.round(x * 100)}_${Math.round(y * 100)}_${Math.round(z * 100)}`;
    const kanten = new Map<string, number>();
    for (let i = 0; i < n; i++) {
      const off = 84 + i * 50;
      const p = [0, 1, 2].map((k) =>
        key(view.getFloat32(off + 12 + k * 12, true), view.getFloat32(off + 16 + k * 12, true), view.getFloat32(off + 20 + k * 12, true)),
      );
      for (let k = 0; k < 3; k++) {
        const e = `${p[k]}>${p[(k + 1) % 3]}`;
        kanten.set(e, (kanten.get(e) ?? 0) + 1);
      }
    }
    const offene: string[] = [];
    for (const [e, cnt] of kanten) {
      const [a, b] = e.split(">");
      if (kanten.get(`${b}>${a}`) !== cnt) offene.push(`${e} (${cnt} vs ${kanten.get(`${b}>${a}`) ?? 0})`);
    }
    expect(offene).toEqual([]);
  });

  it("verbreitert auch den gegenüberliegenden linken Schenkel in -X ohne den rechten Schenkel zu verändern", () => {
    const quad = (a: number[], b: number[], c: number[], d: number[]) => [
      [a, b, c],
      [a, c, d],
    ];
    const H = 20;
    const boden = (x0: number, y0: number, x1: number, y1: number) =>
      quad([x0, y0, 0], [x0, y1, 0], [x1, y1, 0], [x1, y0, 0]);
    const deckel = (x0: number, y0: number, x1: number, y1: number) =>
      quad([x0, y0, H], [x1, y0, H], [x1, y1, H], [x0, y1, H]);
    const wand = (p0: number[], p1: number[]) =>
      quad([p0[0], p0[1], 0], [p1[0], p1[1], 0], [p1[0], p1[1], H], [p0[0], p0[1], H]);
    const kontur = [
      [0, 0], [10, 0], [30, 0], [40, 0], [40, 10], [40, 50], [30, 50], [30, 10], [10, 10], [10, 50], [0, 50], [0, 10],
    ];
    const tris = [
      ...boden(0, 0, 10, 10),
      ...boden(10, 0, 30, 10),
      ...boden(30, 0, 40, 10),
      ...boden(0, 10, 10, 50),
      ...boden(30, 10, 40, 50),
      ...deckel(0, 0, 10, 10),
      ...deckel(10, 0, 30, 10),
      ...deckel(30, 0, 40, 10),
      ...deckel(0, 10, 10, 50),
      ...deckel(30, 10, 40, 50),
      ...kontur.flatMap((p, i) => wand(p, kontur[(i + 1) % kontur.length])),
    ];
    const stl = leseStlBuffer(schreibeTestStl(tris), "u_halter_links.stl");

    const res = stlBereichStrecken(
      stl,
      { min: [0, 10, 0], max: [10, 50, 20] },
      "x",
      -1,
      5,
    );

    expect(res.verschobenBasis).toEqual([-5, 0, 0]);
    expect(res.meshStl.bbox_mm[3]).toBeCloseTo(45, 3);
    expect(res.meshStl.bbox_mm[4]).toBeCloseTo(50, 3);
    expect(res.meshStl.bbox_mm[5]).toBeCloseTo(20, 3);
  });

  it("lehnt eine zu große Verkürzung mit verständlicher Fehlermeldung ab", () => {
    const stl = leseStlBuffer(schreibeTestStl(baueQuaderDreiecke(0, 0, 0, 10, 10, 10)), "klein.stl");
    expect(() =>
      stlBereichStrecken(stl, { min: [5, 0, 0], max: [10, 10, 10] }, "x", 1, -6),
    ).toThrow(/Verkürzung/);
  });

  it("verbreitert gezielt nur einen schmalen senkrechten Steg an einer U-Halterung", () => {
    // U-Halterung [0..40, 0..50, 0..20] mit schmalem Steg [40..43, 24..28, 6..20]
    const tris = [
      ...baueQuaderDreiecke(0, 0, 0, 40, 10, 20),
      ...baueQuaderDreiecke(0, 10, 0, 10, 50, 20),
      ...baueQuaderDreiecke(30, 10, 0, 40, 50, 20),
      ...baueQuaderDreiecke(40, 24, 6, 43, 28, 20),
    ];
    const stl = leseStlBuffer(schreibeTestStl(tris), "u_mit_steg.stl");

    const res = stlBereichStrecken(
      stl,
      { min: [38, 24, 6], max: [43, 28, 20] },
      "x",
      1,
      4,
    );

    expect(res.verschobenBasis).toEqual([0, 0, 0]);
    expect(res.meshStl.bbox_mm[3]).toBeCloseTo(47, 3);
    expect(res.meshStl.bbox_mm[4]).toBeCloseTo(50, 3);
    expect(res.meshStl.bbox_mm[5]).toBeCloseTo(20, 3);
  });

  it("lehnt eine zu große Verkürzung mit verständlicher Fehlermeldung ab", () => {
    const stl = leseStlBuffer(schreibeTestStl(baueQuaderDreiecke(0, 0, 0, 10, 10, 10)), "klein.stl");
    expect(() =>
      stlBereichStrecken(stl, { min: [5, 0, 0], max: [10, 10, 10] }, "x", 1, -6),
    ).toThrow(/Verkürzung/);
  });

  it("kompensiert bei Erweiterung nach -X die globale Basisposition", () => {
    const stl = leseStlBuffer(schreibeTestStl(baueQuaderDreiecke(0, 0, 0, 20, 20, 10)), "quader.stl");
    const res = stlBereichStrecken(
      stl,
      { min: [0, 0, 0], max: [20, 20, 10] },
      "x",
      -1,
      5,
    );
    expect(res.verschobenBasis).toEqual([-5, 0, 0]);
    expect(res.meshStl.bbox_mm[3]).toBeCloseTo(25, 3);
  });
});

function pruefeStlWasserdicht(stlB64: string): { ok: boolean; offeneKanten: number; dreiecke: { a: number[]; b: number[]; c: number[] }[] } {
  const raw = atob(stlB64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  const view = new DataView(bytes.buffer);
  const n = view.getUint32(80, true);
  const dreiecke: { a: [number, number, number]; b: [number, number, number]; c: [number, number, number] }[] = [];
  for (let i = 0; i < n; i++) {
    const off = 84 + i * 50;
    dreiecke.push({
      a: [view.getFloat32(off + 12, true), view.getFloat32(off + 16, true), view.getFloat32(off + 20, true)],
      b: [view.getFloat32(off + 24, true), view.getFloat32(off + 28, true), view.getFloat32(off + 32, true)],
      c: [view.getFloat32(off + 36, true), view.getFloat32(off + 40, true), view.getFloat32(off + 44, true)],
    });
  }
  return { ...pruefeDreieckeWasserdicht(dreiecke), dreiecke };
}

function baueBasisplatteMitSteg(): number[][][] {
  const quad = (a: number[], b: number[], c: number[], d: number[]) => [
    [a, b, c],
    [a, c, d],
  ];
  const xs = [0, 30, 34, 40];
  const ys = [0, 2, 6, 10];
  const tris: number[][][] = [];
  for (let ix = 0; ix < xs.length - 1; ix++) {
    const x0 = xs[ix], x1 = xs[ix + 1];
    tris.push(...quad([x0, 0, 0], [x1, 0, 0], [x1, 0, 4], [x0, 0, 4]));
    tris.push(...quad([x1, 10, 0], [x0, 10, 0], [x0, 10, 4], [x1, 10, 4]));
    for (let iy = 0; iy < ys.length - 1; iy++) {
      const y0 = ys[iy], y1 = ys[iy + 1];
      tris.push(...quad([x0, y0, 0], [x0, y1, 0], [x1, y1, 0], [x1, y0, 0]));
      if (!(ix === 1 && iy === 1)) {
        tris.push(...quad([x0, y0, 4], [x1, y0, 4], [x1, y1, 4], [x0, y1, 4]));
      }
    }
  }
  for (let iy = 0; iy < ys.length - 1; iy++) {
    const y0 = ys[iy], y1 = ys[iy + 1];
    tris.push(...quad([40, y0, 0], [40, y1, 0], [40, y1, 4], [40, y0, 4]));
    tris.push(...quad([0, y1, 0], [0, y0, 0], [0, y0, 4], [0, y1, 4]));
  }
  // Steg-Wände z=4..18 und Steg-Deckel z=18
  tris.push(...quad([30, 2, 4], [34, 2, 4], [34, 2, 18], [30, 2, 18]));
  tris.push(...quad([34, 2, 4], [34, 6, 4], [34, 6, 18], [34, 2, 18]));
  tris.push(...quad([34, 6, 4], [30, 6, 4], [30, 6, 18], [34, 6, 18]));
  tris.push(...quad([30, 6, 4], [30, 2, 4], [30, 2, 18], [30, 6, 18]));
  tris.push(...quad([30, 2, 18], [34, 2, 18], [34, 6, 18], [30, 6, 18]));
  return tris;
}

describe("stlBereichVerschieben", () => {
  it("verschiebt einen aufgesetzten Steg im geschlossenen Einzel-Mesh an die Außenkante und bleibt wasserdicht", () => {
    const stl = leseStlBuffer(schreibeTestStl(baueBasisplatteMitSteg()), "steg_einzelmesh.stl");
    expect(pruefeStlWasserdicht(stl.stl_b64).ok).toBe(true);

    // Steg [30..34, 2..6, 4..18] um +6 mm nach X=36..40 (bündig an Außenkante 40) verschieben
    const res = stlBereichVerschieben(stl, { min: [30, 2, 4], max: [34, 6, 18] }, "x", 6);
    expect(res.verschobenBasis).toEqual([0, 0, 0]);
    expect(res.meshStl.bbox_mm[3]).toBeCloseTo(40, 3);
    expect(res.meshStl.bbox_mm[4]).toBeCloseTo(10, 3);
    expect(res.meshStl.bbox_mm[5]).toBeCloseTo(18, 3);

    const check = pruefeStlWasserdicht(res.meshStl.stl_b64);
    expect(check.ok).toBe(true);
    expect(check.offeneKanten).toBe(0);

    // Prüfen, dass der Steg bei z > 5 nun exakt in X=[36..40] liegt (Breite unverändert 4 mm)
    const stegXs = check.dreiecke
      .filter((d) => (d.a[2] + d.b[2] + d.c[2]) / 3 > 5)
      .flatMap((d) => [d.a[0], d.b[0], d.c[0]]);
    expect(Math.min(...stegXs)).toBeCloseTo(36, 3);
    expect(Math.max(...stegXs)).toBeCloseTo(40, 3);

    // Denselben Steg anschließend wieder um 5 mm nach links (-X) verschieben -> X=[31..35]
    const resLinks = stlBereichVerschieben(res.meshStl, { min: [36, 2, 4], max: [40, 6, 18] }, "x", -5);
    const checkLinks = pruefeStlWasserdicht(resLinks.meshStl.stl_b64);
    expect(checkLinks.ok).toBe(true);
    expect(checkLinks.offeneKanten).toBe(0);
    const stegXsLinks = checkLinks.dreiecke
      .filter((d) => (d.a[2] + d.b[2] + d.c[2]) / 3 > 5)
      .flatMap((d) => [d.a[0], d.b[0], d.c[0]]);
    expect(Math.min(...stegXsLinks)).toBeCloseTo(31, 3);
    expect(Math.max(...stegXsLinks)).toBeCloseTo(35, 3);
  });

  it("lehnt das Ablösen eines seitlich verwachsenen Stegs mit verständlicher Fehlermeldung ab", () => {
    const stl = leseStlBuffer(schreibeTestStl(baueBasisplatteMitSteg()), "steg_abloesen.stl");
    // Steg um +10 mm in +Z abheben (weg von z=4) -> muss abgelehnt werden, da er sich von der Wand ablöst
    expect(() => stlBereichVerschieben(stl, { min: [30, 2, 4], max: [34, 6, 18] }, "z", 10)).toThrow(
      /verwachsen|offen|verschoben|Anschlusskanten|ablösen/i,
    );
  });

  it("Regression: Obere Fläche nach links verbreitern und Steg (inkl. 2-Dezimal-Rundung) bündig nach X=0 verschieben", () => {
    // Basisplatte [0..40, 0..10, 0..4.004] mit Steg [0..3, 2..6, 4.004..18]
    const quad = (a: number[], b: number[], c: number[], d: number[]) => [
      [a, b, c],
      [a, c, d],
    ];
    const zTop = 4.004;
    const xs = [0, 3, 20, 40];
    const ys = [0, 2, 6, 10];
    const tris: number[][][] = [];
    for (let ix = 0; ix < xs.length - 1; ix++) {
      const x0 = xs[ix], x1 = xs[ix + 1];
      tris.push(...quad([x0, 0, 0], [x1, 0, 0], [x1, 0, zTop], [x0, 0, zTop]));
      tris.push(...quad([x1, 10, 0], [x0, 10, 0], [x0, 10, zTop], [x1, 10, zTop]));
      for (let iy = 0; iy < ys.length - 1; iy++) {
        const y0 = ys[iy], y1 = ys[iy + 1];
        tris.push(...quad([x0, y0, 0], [x0, y1, 0], [x1, y1, 0], [x1, y0, 0]));
        if (!(ix === 0 && iy === 1)) {
          tris.push(...quad([x0, y0, zTop], [x1, y0, zTop], [x1, y1, zTop], [x0, y1, zTop]));
        }
      }
    }
    for (let iy = 0; iy < ys.length - 1; iy++) {
      const y0 = ys[iy], y1 = ys[iy + 1];
      tris.push(...quad([40, y0, 0], [40, y1, 0], [40, y1, zTop], [40, y0, zTop]));
      if (iy !== 1) {
        tris.push(...quad([0, y1, 0], [0, y0, 0], [0, y0, zTop], [0, y1, zTop]));
      } else {
        tris.push(...quad([0, y1, 0], [0, y0, 0], [0, y0, zTop], [0, y1, zTop]));
        tris.push(...quad([0, y1, zTop], [0, y0, zTop], [0, y0, 18], [0, y1, 18]));
      }
    }
    tris.push(
      ...quad([0, 2, zTop], [3, 2, zTop], [3, 2, 18], [0, 2, 18]),
      ...quad([3, 2, zTop], [3, 6, zTop], [3, 6, 18], [3, 2, 18]),
      ...quad([3, 6, zTop], [0, 6, zTop], [0, 6, 18], [3, 6, 18]),
      ...quad([0, 2, 18], [3, 2, 18], [3, 6, 18], [0, 6, 18]),
    );
    const stl0 = leseStlBuffer(schreibeTestStl(tris), "u_steg_links.stl");
    expect(pruefeStlWasserdicht(stl0.stl_b64).ok).toBe(true);

    // 1. Linken Bereich [0..10, 0..10, 0..zTop] um 5 mm nach -X verbreitern -> Steg liegt nun bei X=[5..8]
    const gestreckt = stlBereichStrecken(stl0, { min: [0, 0, 0], max: [10, 10, zTop] }, "x", -1, 5);
    expect(gestreckt.meshStl.bbox_mm[3]).toBeCloseTo(45, 3);
    expect(pruefeStlWasserdicht(gestreckt.meshStl.stl_b64).ok).toBe(true);

    // 2. Steg [5..8, 2..6, 4.00..18] (mit 2-Dezimal-Rundung) um -5 mm zurück an die linke Außenkante (X=0..3) verschieben
    const verschoben = stlBereichVerschieben(
      gestreckt.meshStl,
      { min: [5, 2, 4], max: [8, 6, 18] },
      "x",
      -5,
    );
    const check = pruefeStlWasserdicht(verschoben.meshStl.stl_b64);
    expect(check.ok).toBe(true);
    expect(check.offeneKanten).toBe(0);
    expect(verschoben.meshStl.bbox_mm[3]).toBeCloseTo(45, 3);

    const stegXs = check.dreiecke
      .filter((d) => (d.a[2] + d.b[2] + d.c[2]) / 3 > 5)
      .flatMap((d) => [d.a[0], d.b[0], d.c[0]]);
    expect(Math.min(...stegXs)).toBeCloseTo(0, 3);
    expect(Math.max(...stegXs)).toBeCloseTo(3, 3);
  });

  it("Reale Batterie_Halterung_3mf.stl: Obere Platte um 5 mm nach links verbreitern und senkrechten Steg um 5 mm nach links verschieben", () => {
    // @ts-expect-error -- process available in Vitest Node environment
    const stlPfad = path.resolve(process.cwd(), "tests/fixtures/Batterie_Halterung_3mf.stl");
    const buf = fs.readFileSync(stlPfad);
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const stl0 = leseStlBuffer(ab, "Batterie_Halterung_3mf.stl");
    expect(pruefeStlWasserdicht(stl0.stl_b64).ok).toBe(true);

    // 1. Obere Platte (X=0..18, Y=0..80, Z=55..57) um 5 mm nach links (-X) verbreitern
    const gestreckt = stlBereichStrecken(stl0, { min: [0, 0, 55], max: [18, 80, 57] }, "x", -1, 5);
    expect(gestreckt.meshStl.bbox_mm[3]).toBeCloseTo(46.3, 2);
    const wCheck1 = pruefeStlWasserdicht(gestreckt.meshStl.stl_b64);
    expect(wCheck1.ok).toBe(true);
    expect(wCheck1.offeneKanten).toBe(0);

    // 2. Senkrechten Steg (X=5..6.6, Y=0..80, Z=44.3..55) um 5 mm nach links (-X) verschieben -> bündig bei X=0..1.6
    const verschoben = stlBereichVerschieben(
      gestreckt.meshStl,
      { min: [5, 0, 44.3], max: [6.6, 80, 55] },
      "x",
      -5,
    );
    const check = pruefeStlWasserdicht(verschoben.meshStl.stl_b64);
    expect(check.ok).toBe(true);
    expect(check.offeneKanten).toBe(0);
    expect(verschoben.meshStl.bbox_mm[3]).toBeCloseTo(46.3, 2);
    expect(verschoben.meshStl.bbox_mm[4]).toBeCloseTo(80, 2);
    expect(verschoben.meshStl.bbox_mm[5]).toBeCloseTo(57, 2);

    // Steg liegt nach dem Verschieben bündig an der neuen linken Außenkante (X=0..1.6 mm)
    const stegXs = check.dreiecke
      .filter((d) => {
        const cz = (d.a[2] + d.b[2] + d.c[2]) / 3;
        const cx = (d.a[0] + d.b[0] + d.c[0]) / 3;
        return cz >= 44.3 && cz < 54 && cx < 5;
      })
      .flatMap((d) => [d.a[0], d.b[0], d.c[0]]);
    expect(stegXs.length).toBeGreaterThan(0);
    expect(Math.min(...stegXs)).toBeCloseTo(0, 2);
    expect(Math.max(...stegXs)).toBeCloseTo(1.6, 2);
  });
});
