import { describe, expect, it } from "vitest";
import { leseStlBuffer, stlZuEigenteil } from "./stl_import";
import { aussenBox, gesamthoehe, teilDuplizieren } from "./zeichnen";

function baueAsciiQuaderStl(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): ArrayBuffer {
  const f = (a: number[], b: number[], c: number[]) =>
    `facet normal 0 0 0\nouter loop\nvertex ${a[0]} ${a[1]} ${a[2]}\nvertex ${b[0]} ${b[1]} ${b[2]}\nvertex ${c[0]} ${c[1]} ${c[2]}\nendloop\nendfacet\n`;
  const p000 = [x0, y0, z0];
  const p100 = [x1, y0, z0];
  const p110 = [x1, y1, z0];
  const p010 = [x0, y1, z0];
  const p001 = [x0, y0, z1];
  const p101 = [x1, y0, z1];
  const p111 = [x1, y1, z1];
  const p011 = [x0, y1, z1];
  const text =
    "solid quader\n" +
    f(p000, p110, p100) + f(p000, p010, p110) +
    f(p001, p101, p111) + f(p001, p111, p011) +
    f(p000, p100, p101) + f(p000, p101, p001) +
    f(p100, p110, p111) + f(p100, p111, p101) +
    f(p110, p010, p011) + f(p110, p011, p111) +
    f(p010, p000, p001) + f(p010, p001, p011) +
    "endsolid quader\n";
  return new TextEncoder().encode(text).buffer;
}

function baueBinaerQuaderStl(b: number, t: number, h: number): ArrayBuffer {
  const tris: number[][][] = [
    [[0, 0, 0], [b, t, 0], [b, 0, 0]], [[0, 0, 0], [0, t, 0], [b, t, 0]],
    [[0, 0, h], [b, 0, h], [b, t, h]], [[0, 0, h], [b, t, h], [0, t, h]],
    [[0, 0, 0], [b, 0, 0], [b, 0, h]], [[0, 0, 0], [b, 0, h], [0, 0, h]],
    [[b, 0, 0], [b, t, 0], [b, t, h]], [[b, 0, 0], [b, t, h], [b, 0, h]],
    [[b, t, 0], [0, t, 0], [0, t, h]], [[b, t, 0], [0, t, h], [b, t, h]],
    [[0, t, 0], [0, 0, 0], [0, 0, h]], [[0, t, 0], [0, 0, h], [0, t, h]],
  ];
  const buf = new ArrayBuffer(84 + tris.length * 50);
  const view = new DataView(buf);
  view.setUint32(80, tris.length, true);
  let off = 84;
  for (const [v0, v1, v2] of tris) {
    view.setFloat32(off + 12, v0[0], true); view.setFloat32(off + 16, v0[1], true); view.setFloat32(off + 20, v0[2], true);
    view.setFloat32(off + 24, v1[0], true); view.setFloat32(off + 28, v1[1], true); view.setFloat32(off + 32, v1[2], true);
    view.setFloat32(off + 36, v2[0], true); view.setFloat32(off + 40, v2[1], true); view.setFloat32(off + 44, v2[2], true);
    off += 50;
  }
  return buf;
}

describe("STL-Import", () => {
  it("liest ASCII-STL mit negativem Ursprung, übernimmt Originalmaße in mm und normalisiert lokal", () => {
    const buf = baueAsciiQuaderStl(-20, -10, 5, 25, 20, 17);
    const stl = leseStlBuffer(buf, "halter.stl");
    expect(stl.dreiecke).toBe(12);
    expect(stl.bbox_mm).toEqual([0, 0, 0, 45, 30, 12]);
    expect(stl.skala).toEqual([1, 1, 1]);

    const teil = stlZuEigenteil(stl, [], "halter.stl");
    expect(teil.name).toBe("halter");
    expect(aussenBox(teil)).toEqual([0, 0, 45, 30]);
    expect(gesamthoehe(teil)).toBe(12);
  });

  it("liest binäre STL und unterstützt Skalierung sowie Duplizieren", () => {
    const buf = baueBinaerQuaderStl(30, 20, 8);
    const stl = leseStlBuffer(buf, "clip.stl");
    expect(stl.dreiecke).toBe(12);
    expect(stl.bbox_mm).toEqual([0, 0, 0, 30, 20, 8]);

    const teil = stlZuEigenteil(stl, [], "clip.stl");
    teil.mesh_stl!.skala = [2, 1.5, 1];
    expect(aussenBox(teil)).toEqual([0, 0, 60, 30]);
    expect(gesamthoehe(teil)).toBe(8);

    const kopie = teilDuplizieren(teil, [teil]);
    expect(kopie.mesh_stl?.stl_b64).toBe(teil.mesh_stl?.stl_b64);
    expect(kopie.mesh_stl?.skala).toEqual([2, 1.5, 1]);
  });

  it("lehnt ungültige oder leere STL-Dateien verständlich ab", () => {
    expect(() => leseStlBuffer(new TextEncoder().encode("kein stl").buffer)).toThrow(/STL/i);
    expect(() => leseStlBuffer(new ArrayBuffer(8))).toThrow(/leer|beschädigt/i);
  });
});
