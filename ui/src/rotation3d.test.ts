import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import { gemeinsameMitte, gradWert, rotationsDelta, rotationsErsetzen, rotationsMatrix, type Rotation3D } from "./rotation3d";
import { neuesTeil, teilVonServer, VORLAGEN } from "./zeichnen";

const r = (winkel: [number, number, number], punkt: [number, number, number] = [0, 0, 0]): Rotation3D => ({ id: "r", winkel, punkt, drehpunkt: "ursprung" });
const punkt = (p: [number, number, number], rs: Rotation3D[]) => new Vector3(...p).applyMatrix4(rotationsMatrix(rs)).toArray();
function nahe(ist: number[], soll: number[]) { ist.forEach((v, i) => expect(v).toBeCloseTo(soll[i], 9)); }
describe("3D-Rotationen", () => {
  it("dreht um jede Achse mit rechtshändiger Orientierung", () => {
    nahe(punkt([0, 1, 0], [r([90, 0, 0])]), [0, 0, 1]);
    nahe(punkt([0, 0, 1], [r([0, 90, 0])]), [1, 0, 0]);
    nahe(punkt([1, 0, 0], [r([0, 0, 90])]), [0, 1, 0]);
  });
  it("kombiniert Weltachsen X → Y → Z und erhält negative Dezimalwinkel", () => {
    nahe(punkt([1, 2, 3], [r([90, 90, 0])]), [2, -3, -1]);
    const a = -20.125;
    nahe(punkt([0, 1, 0], [r([a, 0, 0])]), [0, Math.cos(a * Math.PI / 180), Math.sin(a * Math.PI / 180)]);
    expect(gradWert("-20,125")).toBe(-20.125);
    expect(gradWert("−20,125")).toBe(-20.125);
    expect(gradWert(".25")).toBe(0.25);
    expect(gradWert("-")).toBeNull(); expect(gradWert("Infinity")).toBeNull();
  });
  it("hält Drehpunkte fest und Mehrfachauswahlen starr zusammen", () => {
    const rotation = r([20, 30, -12.5], [10, 20, 3]);
    nahe(punkt([10, 20, 3], [rotation]), [10, 20, 3]);
    const a = new Vector3(...punkt([0, 0, 0], [rotation]));
    const b = new Vector3(...punkt([30, 0, 0], [rotation]));
    expect(a.distanceTo(b)).toBeCloseTo(30, 9);
    expect(gemeinsameMitte([[0, 0, 0, 10, 10, 10], [30, 0, 0, 40, 10, 10]])).toEqual([20, 5, 5]);
  });
  it("bearbeitet frühere Schritte einschließlich nachfolgender Rotationen", () => {
    const alt = [r([10, 0, 0]), { ...r([0, 30, 0]), id: "r2" }];
    const neu = rotationsErsetzen(alt, r([-25, 0, 0]));
    const p = new Vector3(4, 5, 6);
    nahe(p.clone().applyMatrix4(rotationsMatrix(alt)).applyMatrix4(rotationsDelta(alt, neu)).toArray(), p.clone().applyMatrix4(rotationsMatrix(neu)).toArray());
    expect(alt[0].winkel).toEqual([10, 0, 0]);
  });
  it("lädt, speichert und dupliziert ohne gemeinsam veränderliche Rotationsdaten", () => {
    const t = { ...neuesTeil([]), rotationen3d: [r([12.25, -20, 90])] };
    const geladen = teilVonServer(JSON.parse(JSON.stringify(t)));
    expect(geladen.rotationen3d).toEqual(t.rotationen3d);
    geladen.rotationen3d![0].winkel[0] = 22;
    expect(t.rotationen3d[0].winkel[0]).toBe(12.25);
    expect(teilVonServer({ id: "alt", formen: [] }).rotationen3d).toEqual([]);
  });
  it("liefert die Rückenlehne als 20°-Drehung um ihre untere Kante", () => {
    const t = VORLAGEN.find((v) => v.id === "handyhalter20")!.erzeuge();
    const rotation = t.formen![1].rotationen3d![0];
    expect(rotation.winkel).toEqual([20, 0, 0]);
    nahe(punkt([0, 45, 4], [rotation]), [0, 45, 4]);
    nahe(punkt([70, 45, 4], [rotation]), [70, 45, 4]);
  });
});
