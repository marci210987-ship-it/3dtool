// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BohrungPanel } from "./lochkreis_panel";
import { bedingungenAnwenden, bedingungenBereinigen } from "./bedingungen";
import { bohrungsBezug, formAbhaengigkeitenAktualisieren, neuesTeil, oberflaecheBei, teilDuplizieren, type Eigenteil, type Form } from "./zeichnen";

afterEach(cleanup);

const teilMit = (formen: Form[], hoehe = 6): Eigenteil => ({ ...neuesTeil([]), hoehe_mm: hoehe, formen });
const platte = { typ: "rechteck", fid: "p", x: 0, y: 0, b: 80, t: 60, h_mm: 6, loch: false } as Form;
const ellipse = { typ: "ellipse", fid: "e", x: 19, y: 18, rx: 12, ry: 8, z_mm: 5, h_mm: 7, loch: false } as Form;

async function bohren(teil: Eigenteil, auswahl: number | null, art: "sackloch" | "durchgang", d: string, tiefe = "", lage: "mittig" | "rand" = "mittig") {
  cleanup();
  const benutzer = userEvent.setup();
  const onAnwenden = vi.fn();
  render(<BohrungPanel teil={teil} auswahl={auswahl} onAnwenden={onAnwenden} />);
  await benutzer.selectOptions(screen.getByTestId("bohrung-typ"), art);
  if (lage === "rand") await benutzer.selectOptions(screen.getByTestId("bohrung-lage"), "rand");
  await benutzer.clear(screen.getByTestId("bohrung-d"));
  await benutzer.type(screen.getByTestId("bohrung-d"), d);
  if (art === "sackloch") {
    await benutzer.clear(screen.getByTestId("bohrung-tiefe"));
    await benutzer.type(screen.getByTestId("bohrung-tiefe"), tiefe);
  }
  const setzen = screen.getByTestId("bohrung-setzen") as HTMLButtonElement;
  if (setzen.disabled) return { neu: null, setzen };
  await benutzer.click(setzen);
  const [neu] = onAnwenden.mock.calls.at(-1) ?? [null];
  return { neu: neu as Eigenteil | null, setzen };
}

// Wie die Oberfläche bei jeder Änderung: Kennungen bereinigen, Bedingungen lösen, Abhängigkeiten (Höhenbezug) aktualisieren
const pipeline = (t: Eigenteil) => formAbhaengigkeitenAktualisieren(bedingungenAnwenden(bedingungenBereinigen(t)));

describe("B9-01: Die Bohrung gehört zur gewählten Form (keine stille Ersatzzuordnung)", () => {
  it("Codex-Reproduktion: Ellipse gewählt, Sackloch mittig: Bezug ist die Ellipse, Position und Höhe stimmen", async () => {
    const { neu } = await bohren(teilMit([platte, ellipse]), 1, "sackloch", "3,317", "2,315");
    expect(neu).not.toBeNull();
    const fertig = pipeline(neu!);
    expect(fertig.formen[2]).toMatchObject({ typ: "kreis", x: 19, y: 18, r: 1.6585, z_mm: 9.685, h_mm: 3.315, sackloch: true, bezug_fid: "e", bezug_tiefe_mm: 2.315 });
    expect(neu!.bedingungen?.[0]).toMatchObject({ art: "mittig", quelle: "e" });
    expect(screen.getByTestId("bohrung-bezug").textContent).toContain("Ellipse 24×16 mm");
  });

  it("die Ellipse wird verschoben: das Loch folgt in X, Y und Z", async () => {
    const { neu } = await bohren(teilMit([platte, ellipse]), 1, "sackloch", "3,317", "2,315");
    const verschoben = { ...neu!, formen: neu!.formen.map((f) => (f.fid === "e" ? ({ ...f, x: 30, y: 25, z_mm: 6.5 } as Form) : f)) };
    const fertig = pipeline(verschoben);
    expect(fertig.formen[2]).toMatchObject({ x: 30, y: 25, z_mm: 13.5 - 2.315, h_mm: 3.315 }); // Oberkante 6,5 + 7 = 13,5
  });

  it("andere bohrbare Typen sind eigene Bezüge: Kegel, Kugel, Vieleck", async () => {
    const kegel = { typ: "kegel", fid: "k", x: 40, y: 40, r: 10, r2: 5, h_mm: 8, z_mm: 6, loch: false } as Form;
    const kugel = { typ: "kugel", fid: "g", x: 20, y: 20, r: 8, z_mm: 6, loch: false } as Form;
    const vieleck = { typ: "polygon", fid: "v", punkte: [[10, 10], [30, 10], [30, 20], [10, 20]], z_mm: 6, h_mm: 5, loch: false } as Form;
    const teil = teilMit([platte, kegel, kugel, vieleck]);
    const k = pipeline((await bohren(teil, 1, "sackloch", "2", "3")).neu!);
    expect(k.formen[4]).toMatchObject({ x: 40, y: 40, z_mm: 11, h_mm: 4 }); // Oberkante 14
    const g = pipeline((await bohren(teil, 2, "sackloch", "2", "3")).neu!);
    expect(g.formen[4]).toMatchObject({ x: 20, y: 20, z_mm: 19, h_mm: 4 }); // Pol der Kugel bei 6 + 16 = 22
    const { neu } = await bohren(teil, 3, "sackloch", "2", "3");
    expect(neu!.bedingungen ?? []).toHaveLength(0); // Vieleck: keine Kopplung
    expect(neu!.formen[4]).toMatchObject({ x: 20, y: 15, z_mm: 8, h_mm: 4 });
    expect(screen.getByTestId("bohrung-ohne-kopplung")).toBeTruthy();
  });

  it("ein gewählter Text ist kein Bohrungsbezug: verständliche Meldung, kein Bohren, kein Wechsel auf die Grundplatte", async () => {
    const text = { typ: "text", fid: "t", x: 5, y: 5, text: "AB", schrift_mm: 6, loch: false } as Form;
    const { neu, setzen } = await bohren(teilMit([platte, text]), 1, "sackloch", "3", "2");
    expect(neu).toBeNull();
    expect(setzen.disabled).toBe(true);
    expect(screen.getByTestId("bohrung-bezug-fehler").textContent).toContain("Text");
    expect(bohrungsBezug(teilMit([platte, text]), 1).bezug).toBeUndefined();
  });

  it("ohne gewählte Form: erste Materialform, im Panel benannt; gewähltes Loch mit Bezug: dessen Form", async () => {
    const teil = teilMit([platte, ellipse]);
    expect(bohrungsBezug(teil, null).bezug).toMatchObject({ index: 0, automatisch: true });
    const { neu } = await bohren(teil, 1, "sackloch", "3", "2");
    expect(bohrungsBezug(neu!, 2).bezug).toMatchObject({ index: 1, automatisch: false }); // Loch (Index 2) hängt an der Ellipse
  });

  it("gewählte, gedrehte Form: Sackloch wird mit Hinweis auf „Auf Fläche“ abgelehnt, Durchgangsbohrung bleibt möglich", async () => {
    const gedreht = { ...platte, dreh3d: { schritte: [{ art: "euler", x: 20, y: 0, z: 0, drehpunkt: "mitte" }] } } as Form;
    const a = await bohren(teilMit([gedreht]), 0, "sackloch", "3", "2");
    expect(a.neu).toBeNull();
    expect(screen.getByTestId("bohrung-bezug-fehler").textContent).toContain("Auf Fläche");
    const b = await bohren(teilMit([gedreht]), 0, "durchgang", "3");
    expect(b.neu?.formen).toHaveLength(2);
  });
});

describe("B9-02: Gekoppelte Bohrungen folgen der Bezugsform in X, Y und Z", () => {
  const unten = { typ: "rechteck", fid: "u", x: 0, y: 0, b: 80, t: 60, h_mm: 6, loch: false } as Form;
  const oben = { typ: "rechteck", fid: "o", x: 12, y: 14, b: 30, t: 20, h_mm: 6, z_mm: 4, loch: false } as Form;

  async function zweiLoecher() {
    const a = (await bohren(teilMit([unten, oben]), 1, "sackloch", "3,417", "2,7")).neu!;
    const b = (await bohren(a, 1, "sackloch", "2,137", "1,8", "rand")).neu!;
    return pipeline(b);
  }

  it("Codex-Reproduktion: Z der Form von 4 auf 5,4: Löcher behalten Öffnung und Tiefe", async () => {
    const teil = await zweiLoecher();
    expect(teil.formen[2]).toMatchObject({ z_mm: 10 - 2.7, h_mm: 3.7, x: 27, y: 24 });
    expect(teil.formen[3]).toMatchObject({ z_mm: 10 - 1.8, h_mm: 2.8, x: 22, y: 24 });
    const angehoben = pipeline({ ...teil, formen: teil.formen.map((f) => (f.fid === "o" ? ({ ...f, z_mm: 5.4 } as Form) : f)) });
    expect(angehoben.formen[2]).toMatchObject({ z_mm: 11.4 - 2.7, h_mm: 3.7 });
    expect(angehoben.formen[3]).toMatchObject({ z_mm: 11.4 - 1.8, h_mm: 2.8 });
  });

  it("Höhe und Position der Form ändern: X, Y und Z folgen gemeinsam, die Tiefe bleibt exakt", async () => {
    const teil = await zweiLoecher();
    const neu = pipeline({ ...teil, formen: teil.formen.map((f) => (f.fid === "o" ? ({ ...f, x: 18, y: 19, h_mm: 8.123456789, z_mm: 3 } as Form) : f)) });
    expect(neu.formen[2]).toMatchObject({ x: 33, y: 29, z_mm: bereinigt(11.123456789 - 2.7), bezug_tiefe_mm: 2.7 });
    expect(neu.formen[3]).toMatchObject({ x: 28, y: 29, z_mm: bereinigt(11.123456789 - 1.8) });
  });

  it("Rundung: die Tiefe wird nie auf drei Stellen gerundet (Ø 0,057 mm / 0,0567 mm Tiefe)", async () => {
    const teil = pipeline((await bohren(teilMit([{ ...unten, h_mm: 10 } as Form]), 0, "sackloch", "0,057", "0,0567")).neu!);
    expect(teil.formen[1]).toMatchObject({ r: 0.0285, z_mm: 9.9433, h_mm: 1.0567 });
  });

  it("Bezugsform löschen: die Bohrung behält ihre zuletzt berechnete Lage (kein stilles Verschieben)", async () => {
    const teil = await zweiLoecher();
    const ohne = pipeline({ ...teil, formen: teil.formen.filter((f) => f.fid !== "o") });
    expect(ohne.formen[0]).toMatchObject({ fid: "u" });
    expect(ohne.formen.find((f) => f.bezug_fid === "o")).toMatchObject({ z_mm: 7.3 });
  });
});

function bereinigt(v: number) {
  return Math.round(v * 1e9) / 1e9;
}

describe("Keil: Die Tiefe wird von der schrägen Fläche an der Bohrstelle gemessen", () => {
  const keil = { typ: "rechteck", fid: "k", x: 0, y: 0, b: 60, t: 40, h_mm: 4, keil_mm: 12, loch: false } as Form;

  it("oberflaecheBei steigt linear von vorne (y) nach hinten (y + t)", () => {
    expect(oberflaecheBei(keil, 4, 30, 0)).toBe(4);
    expect(oberflaecheBei(keil, 4, 30, 20)).toBe(10);
    expect(oberflaecheBei(keil, 4, 30, 40)).toBe(16);
    expect(oberflaecheBei(keil, 4, 30, 100)).toBe(16);
  });

  it("Sackloch mittig im Keil: Start 2,2 mm unter der Fläche an der Bohrstelle (Mitte: 10 mm)", async () => {
    const teil = pipeline((await bohren(teilMit([keil], 4), 0, "sackloch", "3,1", "2,2")).neu!);
    expect(teil.formen[1]).toMatchObject({ x: 30, y: 20, z_mm: 7.8, h_mm: 3.2 });
  });

  it("Randabstand: die Tiefe folgt der Fläche an der endgültigen Position; Verschieben des Keils und Ändern des Anstiegs wirken", async () => {
    const { neu } = await bohren(teilMit([keil], 4), 0, "sackloch", "3", "2", "rand"); // 10 mm von links, 10 mm von unten (y = 10)
    const teil = pipeline(neu!);
    expect(teil.formen[1]).toMatchObject({ x: 10, y: 10, z_mm: 7 - 2 }); // Fläche bei y = 10: 4 + 12 * 0.25 = 7
    const steiler = pipeline({ ...teil, formen: teil.formen.map((f) => (f.fid === "k" ? ({ ...f, keil_mm: 20 } as Form) : f)) });
    expect(steiler.formen[1]).toMatchObject({ z_mm: 4 + 20 * 0.25 - 2 });
  });
});

describe("Duplizieren eines Bauteils behält die Höhenkopplung der Kopie an die eigenen Formen", () => {
  it("Bohrung der Kopie folgt der Form der Kopie, nicht der des Originals", async () => {
    const unten = { typ: "rechteck", fid: "u", x: 0, y: 0, b: 80, t: 60, h_mm: 6, loch: false } as Form;
    const oben = { typ: "rechteck", fid: "o", x: 12, y: 14, b: 30, t: 20, h_mm: 6, z_mm: 4, loch: false } as Form;
    const original = pipeline((await bohren(teilMit([unten, oben]), 1, "sackloch", "3,417", "2,7")).neu!);
    const kopie = teilDuplizieren(original, [original]);
    const kopieOben = kopie.formen[1];
    const kopieLoch = kopie.formen[2];
    expect(kopieLoch.bezug_fid).toBe(kopieOben.fid);
    expect(kopieOben.fid).not.toBe("o");
    // Die Kopie anheben: nur ihr Loch folgt
    const kopieAngehoben = pipeline({ ...kopie, formen: kopie.formen.map((f) => (f.fid === kopieOben.fid ? ({ ...f, z_mm: 5.4 } as Form) : f)) });
    expect(kopieAngehoben.formen[2]).toMatchObject({ z_mm: 11.4 - 2.7 });
    expect(original.formen[2]).toMatchObject({ z_mm: 10 - 2.7 });
  });

  it("Skizzenbezüge der Kopie zeigen auf die Formen der Kopie", () => {
    const basis = { typ: "rechteck", fid: "b", x: 0, y: 0, b: 10, t: 10, h_mm: 5, loch: false } as Form;
    const flaeche = { typ: "rechteck", fid: "s1", x: 2, y: 2, b: 4, t: 4, z_mm: 5, h_mm: 3, bezug_fid: "b", loch: false } as Form;
    const teil = { ...teilMit([basis, flaeche], 5), skizzen: [{ id: "sk", name: "S", flaeche: "oben", elemente: [], bedingungen: [], operation: "aufbauen", tiefe_mm: 3, bezug_fid: "b", zielFormFids: ["s1"], zielFormMap: { k1: "s1" } }] } as unknown as Eigenteil;
    const kopie = teilDuplizieren(teil, [teil]);
    const sk = kopie.skizzen![0];
    expect(sk.bezug_fid).toBe(kopie.formen[0].fid);
    expect(sk.zielFormFids).toEqual([kopie.formen[1].fid]);
    expect(sk.zielFormMap).toEqual({ k1: kopie.formen[1].fid });
    expect(kopie.formen[1].bezug_fid).toBe(kopie.formen[0].fid);
  });
});
