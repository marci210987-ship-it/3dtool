import { describe, expect, it } from "vitest";
import { formNummernAusFehler, pruefeMass, zahlAusText } from "./masspruefung";

describe("QA-001: zentrale Maßprüfung", () => {
  it("liest deutsche Dezimalkommas und lehnt Unsinn ab", () => {
    expect(zahlAusText("12,5")).toBe(12.5);
    expect(zahlAusText(" 7.25 ")).toBe(7.25);
    expect(zahlAusText("-3,5")).toBe(-3.5);
    for (const schlecht of ["", "  ", "abc", "1,2,3", "12mm", "--5", "Infinity", "NaN", "1e999", "0x10"]) {
      expect(zahlAusText(schlecht)).toBeNull();
    }
  });

  it("lehnt für Längenmaße leer, nicht numerisch, 0, negativ, zu klein und zu groß ab", () => {
    for (const schlecht of ["", "abc", "0", "-5", "-0,1", "0,04", "0,01", "1001", "1e9"]) {
      const r = pruefeMass(schlecht, "laenge", "Die Breite");
      expect(r.ok, schlecht).toBe(false);
      if (!r.ok) expect(r.meldung).toMatch(/^Die Breite/);
    }
    expect(pruefeMass("0,05", "laenge")).toEqual({ ok: true, wert: 0.05 });
    expect(pruefeMass("250", "laenge")).toEqual({ ok: true, wert: 250 });
    expect(pruefeMass("1000", "laenge")).toEqual({ ok: true, wert: 1000 });
  });

  it("erlaubt bei nichtnegativen Maßen die 0, aber nie negative Werte", () => {
    expect(pruefeMass("0", "nichtnegativ")).toEqual({ ok: true, wert: 0 });
    expect(pruefeMass("2,5", "nichtnegativ")).toEqual({ ok: true, wert: 2.5 });
    expect(pruefeMass("-0,5", "nichtnegativ").ok).toBe(false);
  });

  it("erlaubt bei freien Werten (Position, Winkel) negative Zahlen", () => {
    expect(pruefeMass("-12,5", "frei")).toEqual({ ok: true, wert: -12.5 });
    expect(pruefeMass("-90", "frei")).toEqual({ ok: true, wert: -90 });
    expect(pruefeMass("abc", "frei").ok).toBe(false);
  });

  it("prüft Skalierungsfaktoren auf größer als 0", () => {
    expect(pruefeMass("0,8", "faktor")).toEqual({ ok: true, wert: 0.8 });
    expect(pruefeMass("0", "faktor").ok).toBe(false);
    expect(pruefeMass("-1", "faktor").ok).toBe(false);
    expect(pruefeMass("5000", "faktor").ok).toBe(false);
  });

  it("findet Formnummern in Fehlermeldungen", () => {
    expect([...formNummernAusFehler("Form 3 (Rechteck): Der Ausschnitt berührt den Körper nicht.")]).toEqual([3]);
    expect([...formNummernAusFehler("Teil, Form 12: kleiner als 0.1 mm. Teil, Form 2: ...")].sort((a, b) => a - b)).toEqual([2, 12]);
    expect(formNummernAusFehler(undefined).size).toBe(0);
  });

  it("Grenzwerte 0,049 / 0,05 / 0,051 / 0,1 / 0,4 / normale Größen (Komma und Punkt)", () => {
    const erwartet: Array<[string, boolean]> = [
      ["0,049", false], ["0.049", false], ["0,0499999", false],
      ["0,05", true], ["0.05", true], ["0,051", true], ["0,1", true], ["0,4", true],
      ["1", true], ["12,5", true], ["250", true], ["1000", true], ["1000,1", false],
    ];
    for (const [text, gueltig] of erwartet) {
      const r = pruefeMass(text, "laenge", "Das Maß");
      expect(r.ok, text).toBe(gueltig);
      if (r.ok) expect(r.wert).toBeCloseTo(Number(text.replace(",", ".")), 12);
      else expect(r.meldung, text).toMatch(/zu klein \(mindestens 0,05 mm\)|zu groß/);
    }
  });
});
