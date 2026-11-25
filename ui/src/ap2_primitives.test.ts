import { describe, expect, it } from "vitest";
import { formBox, formEnthaelt, skalierenForm, type Form } from "./zeichnen";

describe("AP2: Kugel, Kegel, Ellipse und Skalieren", () => {
  it("berechnet Bounding-Box und Enthaltensein für Kugel, Kegel und gedrehte Ellipse", () => {
    const kugel: Form = { typ: "kugel", x: 20, y: 20, r: 10, loch: false };
    expect(formBox(kugel)).toEqual([10, 10, 30, 30]);
    expect(formEnthaelt(kugel, [25, 20])).toBe(true);

    const kegel: Form = { typ: "kegel", x: 30, y: 30, r: 15, r2: 5, loch: false };
    expect(formBox(kegel)).toEqual([15, 15, 45, 45]);

    const ellipse: Form = { typ: "ellipse", x: 40, y: 40, rx: 20, ry: 10, winkel: 90, loch: false };
    const [x0, y0, x1, y1] = formBox(ellipse);
    expect(x1 - x0).toBeCloseTo(20, 3);
    expect(y1 - y0).toBeCloseTo(40, 3);
    expect(formEnthaelt(ellipse, [40, 58])).toBe(true);
    expect(formEnthaelt(ellipse, [58, 40])).toBe(false);
  });

  it("skaliert Formen gleichmäßig um ihren Mittelpunkt", () => {
    const rechteck: Form = { typ: "rechteck", x: 10, y: 10, b: 40, t: 20, loch: false };
    const gross = skalierenForm(rechteck, 1.5) as Extract<Form, { typ: "rechteck" }>;
    expect(gross.b).toBe(60);
    expect(gross.t).toBe(30);
    expect(gross.x).toBe(0);
    expect(gross.y).toBe(5);
  });
});
