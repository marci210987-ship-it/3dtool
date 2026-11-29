import { describe, expect, it } from "vitest";
import { ausrichtVorschlag, teileAusrichten, vorschauAusrichten } from "./ausrichten_kern";
import { bauteileAusrichten, neuesTeil, teilWeltBox, type Eigenteil } from "./zeichnen";

function quader(vorhanden: Eigenteil[], name: string, x: number, y: number, z: number, b: number, t: number, h: number, drehung = 0): Eigenteil {
  return {
    ...neuesTeil(vorhanden),
    name,
    x_mm: x,
    y_mm: y,
    z_mm: z,
    hoehe_mm: h,
    drehung,
    formen: [{ typ: "rechteck", x: 0, y: 0, b, t, h_mm: h, loch: false }],
  };
}

describe("Bauteile ausrichten", () => {
  const basis = quader([], "Basis", 0, 0, 0, 40, 30, 20);
  const ziel = quader([basis], "Ziel", 50, 0, 0, 20, 10, 10);

  it("setzt zwei Quader bündig aneinander", () => {
    const v = vorschauAusrichten(basis, ziel, "buendig", 0);
    expect(v.gueltig).toBe(true);
    expect(v.verschiebung[0]).toBe(-10);
    expect(v.nachher?.[0]).toBe(40);
    expect(v.vorher?.[0]).toBe(50);
    expect(teilWeltBox(basis)?.[3]).toBe(v.nachher?.[0]);
    const angewandt = bauteileAusrichten(basis, ziel, "buendig", 0);
    expect(teilWeltBox(angewandt)?.[0]).toBe(40);
    expect(basis.x_mm).toBe(0);
    expect(ziel.x_mm).toBe(50);
  });

  it("zentriert einen Körper auf X, Y und Z", () => {
    const klein = quader([basis], "Klein", 10, 0, 5, 20, 10, 4);
    const mx = bauteileAusrichten(basis, klein, "mitte_x");
    const my = bauteileAusrichten(basis, klein, "mitte_y");
    const mz = bauteileAusrichten(basis, klein, "mitte_z");
    const bb = teilWeltBox(basis)!;
    const bx = teilWeltBox(mx)!;
    const by = teilWeltBox(my)!;
    const bz = teilWeltBox(mz)!;
    expect((bx[0] + bx[3]) / 2).toBe((bb[0] + bb[3]) / 2);
    expect((by[1] + by[4]) / 2).toBe((bb[1] + bb[4]) / 2);
    expect((bz[2] + bz[5]) / 2).toBe((bb[2] + bb[5]) / 2);
  });

  it("hält einen definierten Abstand von 5 mm", () => {
    const mit = bauteileAusrichten(basis, ziel, "abstand_x", 5);
    expect(teilWeltBox(mit)?.[0]).toBe(45);
    expect((teilWeltBox(mit)?.[0] ?? 0) - (teilWeltBox(basis)?.[3] ?? 0)).toBe(5);
    const buendig = bauteileAusrichten(basis, ziel, "buendig", 5);
    expect(teilWeltBox(buendig)?.[0]).toBe(45);
  });

  it("richtet unten, oben und die Mitte in Z aus", () => {
    const oben = quader([basis], "Oben", 0, 0, 5, 10, 10, 4);
    expect(teilWeltBox(bauteileAusrichten(basis, oben, "unten_z"))?.[2]).toBe(0);
    expect(teilWeltBox(bauteileAusrichten(basis, oben, "oben_z"))?.[5]).toBe(20);
    const mitte = teilWeltBox(bauteileAusrichten(basis, oben, "mitte_z"))!;
    expect((mitte[2] + mitte[5]) / 2).toBe(10);
  });

  it("richtet mehrere Körper an der unveränderten Referenz aus", () => {
    const zweites = quader([basis, ziel], "Zweites", 80, 4, 0, 10, 10, 8);
    const { teile, vorschauen } = teileAusrichten([basis, ziel, zweites], basis.id, [ziel.id, zweites.id, basis.id], "links");
    expect(teile[0]).toBe(basis);
    expect(basis.x_mm).toBe(0);
    expect(teilWeltBox(teile[1])?.[0]).toBe(0);
    expect(teilWeltBox(teile[2])?.[0]).toBe(0);
    expect(vorschauen).toHaveLength(2);
    expect(vorschauen.every((v) => v.gueltig)).toBe(true);
  });

  it("setzt parallele schräge Quaderflächen mit numerischem Abstand bündig", () => {
    const a = quader([], "Schräg A", 0, 0, 0, 20, 8, 10, 45);
    const n = Math.SQRT1_2;
    const b = quader([a], "Schräg B", -12 * n, 12 * n, 0, 20, 8, 10, 45);
    const v = vorschauAusrichten(a, b, "buendig", 1);
    expect(v.verschiebung[0]).toBeCloseTo(3 * n, 2);
    expect(v.verschiebung[1]).toBeCloseTo(-3 * n, 2);
    expect(v.verschiebung[2]).toBe(0);
    const [unveraendert, verschoben] = teileAusrichten([a, b], a.id, [b.id], "buendig", 1).teile;
    expect(unveraendert).toBe(a);
    expect(teilWeltBox(verschoben)).toEqual(v.nachher);
    const spalt = (verschoben.y_mm - verschoben.x_mm) * n - 8;
    // Das Projekt speichert X und Y auf 0,001 mm. Die Projektion beider
    // gerundeten Koordinaten darf daher etwas mehr als ein Mikrometer abweichen.
    expect(Math.abs(spalt - 1)).toBeLessThan(0.002);
  });

  it("positioniert auf der Z-Achse auch unterhalb des Ursprungs", () => {
    const v = vorschauAusrichten(basis, ziel, "abstand_z", -100);
    expect(v.verschiebung[2]).toBe(-80);
    expect(teilWeltBox(bauteileAusrichten(basis, ziel, "abstand_z", -100))?.[2]).toBe(-80);
  });

  it("schlägt Flächen bündig vor, solange die Körper auseinanderstehen", () => {
    const v = ausrichtVorschlag(basis, ziel, 0);
    expect(v?.art).toBe("buendig");
    expect(v?.vorschau.nachher?.[0]).toBe(40);
    expect(v?.vorschau.text).toContain("Zielposition X 40");
  });

  it("lässt einen gedrehten Quader in seiner Drehung und setzt ihn maßlich korrekt", () => {
    const gedreht = quader([basis], "Drehung", 100, 0, 0, 40, 20, 10, 90);
    const rechts = bauteileAusrichten(basis, gedreht, "rechts");
    expect(rechts.drehung).toBe(90);
    expect(teilWeltBox(rechts)?.[3]).toBe(teilWeltBox(basis)?.[3]);
  });
});
