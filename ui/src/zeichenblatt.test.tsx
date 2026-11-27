import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
import * as apiMod from "./api";
import { Zeichnen } from "./zeichenblatt";
import { Eigenteil, neuesTeil } from "./zeichnen";

function Huelle({ start, extra = {} }: { start: Eigenteil[]; extra?: Partial<React.ComponentProps<typeof Zeichnen>> }) {
  const [teile, setTeile] = useState<Eigenteil[]>(start);
  return (
    <>
      <Zeichnen teile={teile} onChange={setTeile} fehler={[]} {...extra} />
      <output data-testid="anzahl">{teile.length}</output>
    </>
  );
}

describe("Zeichnen: Rückgängig und Wiederholen", () => {
  it("macht neue Teile und getippte Namen rückgängig und stellt sie wieder her", async () => {
    const benutzer = userEvent.setup();
    render(<Huelle start={[neuesTeil([])]} />);
    const zurueck = screen.getByTestId("rueckgaengig") as HTMLButtonElement;
    const vor = screen.getByTestId("wiederholen") as HTMLButtonElement;
    expect(zurueck.disabled).toBe(true);

    await benutzer.click(screen.getByTestId("teil-neu"));
    expect(screen.getByTestId("anzahl").textContent).toBe("2");
    expect(zurueck.disabled).toBe(false);

    // Mehrere Tastenanschläge in kurzer Zeit zählen als eine Änderung
    const name = screen.getByTestId("teil-name") as HTMLInputElement;
    await benutzer.clear(name);
    await benutzer.type(name, "Halter");
    expect((screen.getByTestId("teil-name") as HTMLInputElement).value).toBe("Halter");

    await benutzer.click(zurueck);
    expect((screen.getByTestId("teil-name") as HTMLInputElement).value).toBe("Eigenes Teil 2");
    expect(screen.getByTestId("anzahl").textContent).toBe("2");

    await benutzer.click(zurueck);
    expect(screen.getByTestId("anzahl").textContent).toBe("1");
    expect(zurueck.disabled).toBe(true);

    await benutzer.click(vor);
    expect(screen.getByTestId("anzahl").textContent).toBe("2");
    expect(vor.disabled).toBe(false);
    await benutzer.click(vor);
    expect((screen.getByTestId("teil-name") as HTMLInputElement).value).toBe("Halter");
    expect(vor.disabled).toBe(true);
  });
});

describe("Zeichnen: Vorlagen und Ausrichten", () => {
  it("speichert eigene Vorlagen und setzt sie als neues Teil ein", async () => {
    const benutzer = userEvent.setup();
    const gespeichert: Array<[string, string]> = [];
    render(
      <Huelle
        start={[neuesTeil([])]}
        extra={{
          meineVorlagen: [{ id: "v-1", name: "Mein Winkel", teil: { name: "Mein Winkel", hoehe_mm: 7, formen: [{ typ: "rechteck", x: 0, y: 0, b: 20, t: 10, loch: false }] } }],
          onVorlageSpeichern: async (name, teil) => {
            gespeichert.push([name, teil.name]);
            return name === "kaputt" ? "Das Teil ist noch nicht gültig." : null;
          },
          onVorlageLoeschen: () => undefined,
        }}
      />,
    );
    const sichern = screen.getByTestId("vorlage-sichern") as HTMLButtonElement;
    expect(sichern.disabled).toBe(true);
    await benutzer.type(screen.getByTestId("vorlage-name"), "kaputt");
    await benutzer.click(sichern);
    expect(screen.getByTestId("vorlage-meldung").textContent).toBe("Das Teil ist noch nicht gültig.");
    await benutzer.clear(screen.getByTestId("vorlage-name"));
    await benutzer.type(screen.getByTestId("vorlage-name"), "Gut");
    await benutzer.click(screen.getByTestId("vorlage-sichern"));
    expect(screen.getByTestId("vorlage-meldung").textContent).toBe("„Gut“ gespeichert.");
    expect(gespeichert.map((g) => g[0])).toEqual(["kaputt", "Gut"]);

    await benutzer.selectOptions(screen.getByTestId("vorlage"), "v:v-1");
    // das leere Startteil wird ersetzt, nicht ergänzt
    expect(screen.getByTestId("anzahl").textContent).toBe("1");
    expect((screen.getByTestId("teil-name") as HTMLInputElement).value).toBe("Mein Winkel");
    expect((screen.getByTestId("teil-hoehe") as HTMLInputElement).value).toBe("7");
  });

  it("richtet eine Form per Knopf an den übrigen Formen aus", async () => {
    const benutzer = userEvent.setup();
    const teil: Eigenteil = {
      ...neuesTeil([]),
      formen: [
        { typ: "rechteck", x: 0, y: 0, b: 60, t: 40, loch: false },
        { typ: "kreis", x: 5, y: 5, r: 4, loch: true },
      ],
    };
    render(<Huelle start={[teil]} />);
    await benutzer.click(screen.getAllByRole("button", { name: /Kreis/ }).find((b) => b.closest(".formliste"))!);
    const mitte = screen.getByTestId("ausrichten-mitte-x");
    expect((mitte as HTMLButtonElement).disabled).toBe(false);
    await benutzer.click(mitte);
    await benutzer.click(screen.getByTestId("ausrichten-mitte-y"));
    expect((screen.getByTestId("form-x") as HTMLInputElement).value).toBe("30");
    expect((screen.getByTestId("form-y") as HTMLInputElement).value).toBe("20");
    // Rückgängig nimmt die letzte Ausrichtung zurück
    await benutzer.click(screen.getByTestId("rueckgaengig"));
    await benutzer.click(screen.getAllByRole("button", { name: /Kreis/ }).find((b) => b.closest(".formliste"))!);
    expect((screen.getByTestId("form-y") as HTMLInputElement).value).toBe("5");
  });
});

describe("Zeichnen: Muster und Spiegeln", () => {
  const teilMitLoch = (): Eigenteil => ({
    ...neuesTeil([]),
    formen: [
      { typ: "rechteck", x: 0, y: 0, b: 100, t: 60, loch: false },
      { typ: "kreis", x: 20, y: 30, r: 3, loch: true },
    ],
  });
  const formAnzahl = () => document.querySelectorAll(".formliste li").length;
  const waehle = async (benutzer: ReturnType<typeof userEvent.setup>, name: RegExp) =>
    benutzer.click(screen.getAllByRole("button", { name }).find((b) => b.closest(".formliste"))!);

  it("erzeugt ein Gitter aus einer gewählten Form und macht es rückgängig", async () => {
    const benutzer = userEvent.setup();
    render(<Huelle start={[teilMitLoch()]} />);
    await waehle(benutzer, /Kreis/);
    expect(formAnzahl()).toBe(2);
    await benutzer.clear(screen.getByTestId("muster-zeilen"));
    await benutzer.type(screen.getByTestId("muster-zeilen"), "2");
    await benutzer.click(screen.getByTestId("muster-gitter")); // 3 Spalten x 2 Zeilen = 5 Kopien
    expect(formAnzahl()).toBe(7);
    expect(screen.getByTestId("muster-meldung").textContent).toContain("5 Formen");
    await benutzer.click(screen.getByTestId("rueckgaengig"));
    expect(formAnzahl()).toBe(2);
  });

  it("erzeugt ein Kreismuster um die Mitte der Platte", async () => {
    const benutzer = userEvent.setup();
    render(<Huelle start={[teilMitLoch()]} />);
    await waehle(benutzer, /Kreis/);
    // Mitte ist die Plattenmitte (50 / 30), Anzahl 6 -> 5 Kopien
    expect((screen.getByTestId("kreis-mitte-x") as HTMLInputElement).value).toBe("50");
    expect((screen.getByTestId("kreis-mitte-y") as HTMLInputElement).value).toBe("30");
    await benutzer.click(screen.getByTestId("muster-kreis"));
    expect(formAnzahl()).toBe(7);
  });

  it("spiegelt als Kopie oder ersetzt das Original und meldet das Formenlimit", async () => {
    const benutzer = userEvent.setup();
    render(<Huelle start={[teilMitLoch()]} />);
    await waehle(benutzer, /Kreis/);
    await benutzer.click(screen.getByTestId("spiegeln-x")); // Kopie an x = 50 -> 80
    expect(formAnzahl()).toBe(3);
    expect((screen.getByTestId("form-x") as HTMLInputElement).value).toBe("80");
    await benutzer.click(screen.getByTestId("spiegeln-ersetzen"));
    await benutzer.click(screen.getByTestId("spiegeln-x")); // ersetzt die Kopie: 80 -> 20
    expect(formAnzahl()).toBe(3);
    expect((screen.getByTestId("form-x") as HTMLInputElement).value).toBe("20");
    // Limit: 50 x 50 Gitter wäre 2499 Kopien
    await benutzer.clear(screen.getByTestId("muster-spalten"));
    await benutzer.type(screen.getByTestId("muster-spalten"), "50");
    await benutzer.clear(screen.getByTestId("muster-zeilen"));
    await benutzer.type(screen.getByTestId("muster-zeilen"), "50");
    await benutzer.click(screen.getByTestId("muster-gitter"));
    expect(screen.getByTestId("muster-meldung").textContent).toContain("Zu viele Formen");
    expect(formAnzahl()).toBe(3);
  });

  it("bietet das Kreismuster auch für Rechtecke an, ausgenommen mit Keil", async () => {
    const benutzer = userEvent.setup();
    const { unmount } = render(<Huelle start={[teilMitLoch()]} />);
    await waehle(benutzer, /Quader/);
    expect(screen.queryByTestId("muster-kreis")).not.toBeNull();
    // Kreismuster mit der Platte als Rechteck: Kopien drehen mit
    await benutzer.click(screen.getByTestId("muster-kreis"));
    expect(formAnzahl()).toBe(7);
    unmount();

    const keilTeil: Eigenteil = { ...neuesTeil([]), formen: [{ typ: "rechteck", x: 0, y: 0, b: 40, t: 20, loch: false, keil_mm: 5 }] };
    render(<Huelle start={[keilTeil]} />);
    await waehle(benutzer, /Quader/);
    expect(screen.queryByTestId("muster-kreis")).toBeNull();
    expect(screen.getByText(/Ein Rechteck mit Keil lässt sich nicht drehen/)).toBeTruthy();
  });

  it("dreht ein Rechteck per Feld und per Knopf", async () => {
    const benutzer = userEvent.setup();
    render(<Huelle start={[teilMitLoch()]} />);
    await waehle(benutzer, /Quader/);
    await benutzer.click(screen.getByTestId("winkel-plus90"));
    expect((screen.getByTestId("form-winkel") as HTMLInputElement).value).toBe("90");
    await benutzer.click(screen.getByTestId("winkel-plus90"));
    await benutzer.click(screen.getByTestId("winkel-plus90"));
    await benutzer.click(screen.getByTestId("winkel-plus90"));
    expect((screen.getByTestId("form-winkel") as HTMLInputElement).value).toBe(""); // 360 = keine Drehung
    await benutzer.type(screen.getByTestId("form-winkel"), "30");
    expect((screen.getByTestId("form-winkel") as HTMLInputElement).value).toBe("30");
    expect(screen.getByTestId("teil-mass").textContent).toContain("Außenmaß");
  });
});

describe("Zeichnen: Maße per Eingabe ändern", () => {
  it("ändert Breite, Tiefe und Durchmesser durch Klick auf das Maß", async () => {
    const benutzer = userEvent.setup();
    const teil: Eigenteil = {
      ...neuesTeil([]),
      formen: [
        { typ: "rechteck", x: 0, y: 0, b: 100, t: 60, loch: false },
        { typ: "kreis", x: 20, y: 30, r: 3, loch: true },
      ],
    };
    render(<Huelle start={[teil]} />);
    await benutzer.click(screen.getByTestId("ansicht-modus-split"));
    // Maß der Platte ändern
    await benutzer.click(screen.getByTestId("masse-b"));
    const eingabe = screen.getByTestId("masse-eingabe") as HTMLInputElement;
    expect(eingabe.value).toBe("100");
    await benutzer.clear(eingabe);
    await benutzer.type(eingabe, "120,5{Enter}");
    expect(screen.queryByTestId("masse-eingabe")).toBeNull();
    expect((screen.getByText("Breite (mm)").closest("label")!.querySelector("input") as HTMLInputElement).value).toBe("120.5");
    // ungültige Eingabe: Feld bleibt offen, Wert ändert sich nicht
    await benutzer.click(screen.getByTestId("masse-t"));
    await benutzer.clear(screen.getByTestId("masse-eingabe"));
    await benutzer.type(screen.getByTestId("masse-eingabe"), "abc{Enter}");
    expect(screen.queryByTestId("masse-eingabe")).not.toBeNull();
    await benutzer.keyboard("{Escape}");
    expect(screen.queryByTestId("masse-eingabe")).toBeNull();
    expect((screen.getByText("Tiefe (mm)").closest("label")!.querySelector("input") as HTMLInputElement).value).toBe("60");
    // Durchmesser des Lochs
    await benutzer.click(screen.getAllByRole("button", { name: /Kreis/ }).find((b) => b.closest(".formliste"))!);
    await benutzer.click(screen.getByTestId("masse-d"));
    const d = screen.getByTestId("masse-eingabe") as HTMLInputElement;
    expect(d.value).toBe("6");
    await benutzer.clear(d);
    await benutzer.type(d, "10{Enter}");
    expect((screen.getByTestId("form-durchmesser") as HTMLInputElement).value).toBe("10");
    // Rückgängig nimmt die Änderung zurück
    await benutzer.click(screen.getByTestId("rueckgaengig"));
    await benutzer.click(screen.getAllByRole("button", { name: /Kreis/ }).find((b) => b.closest(".formliste"))!);
    expect((screen.getByTestId("form-durchmesser") as HTMLInputElement).value).toBe("6");
  });
});

describe("Zeichnen: Umriss importieren", () => {
  const svgText =
    '<svg xmlns="http://www.w3.org/2000/svg" width="80mm" height="50mm" viewBox="0 0 80 50"><rect x="0" y="0" width="80" height="50" rx="4"/><circle cx="40" cy="25" r="6"/></svg>';

  it("liest eine SVG-Datei, zeigt Größe und Hinweise und fügt sie als neues Teil ein", async () => {
    const benutzer = userEvent.setup();
    render(<Huelle start={[neuesTeil([])]} />);
    const datei = new File([svgText], "Gehaeuse Deckel.svg", { type: "image/svg+xml" });
    await benutzer.upload(screen.getByTestId("import-datei"), datei);
    const vorschau = await screen.findByTestId("import-vorschau");
    expect(vorschau.textContent).toContain("2 Formen, davon 1 Löcher, 80 × 50 mm");
    expect((screen.getByTestId("import-massstab") as HTMLInputElement).value).toBe("1");
    // Maßstab ändern: doppelte Größe
    await benutzer.clear(screen.getByTestId("import-massstab"));
    await benutzer.type(screen.getByTestId("import-massstab"), "2");
    expect(screen.getByTestId("import-vorschau").textContent).toContain("160 × 100 mm");
    await benutzer.clear(screen.getByTestId("import-hoehe"));
    await benutzer.type(screen.getByTestId("import-hoehe"), "8");
    await benutzer.click(screen.getByTestId("import-einfuegen"));
    expect(screen.getByTestId("anzahl").textContent).toBe("1");
    expect((screen.getByTestId("teil-name") as HTMLInputElement).value).toBe("Gehaeuse Deckel");
    expect((screen.getByTestId("teil-hoehe") as HTMLInputElement).value).toBe("8");
    expect(document.querySelectorAll(".formliste li")).toHaveLength(2);
    expect(screen.queryByTestId("import-vorschau")).toBeNull();
  });

  it("sperrt das Einfügen bei ungültigem Maßstab oder fehlender Außenform und meldet ungültige Dateien", async () => {
    const benutzer = userEvent.setup();
    render(<Huelle start={[neuesTeil([])]} />);
    await benutzer.upload(screen.getByTestId("import-datei"), new File([svgText], "a.svg", { type: "image/svg+xml" }));
    await screen.findByTestId("import-vorschau");
    await benutzer.clear(screen.getByTestId("import-massstab"));
    await benutzer.type(screen.getByTestId("import-massstab"), "0");
    expect((screen.getByTestId("import-einfuegen") as HTMLButtonElement).disabled).toBe(true);
    await benutzer.clear(screen.getByTestId("import-massstab"));
    await benutzer.type(screen.getByTestId("import-massstab"), "1");
    expect((screen.getByTestId("import-einfuegen") as HTMLButtonElement).disabled).toBe(false);
    await benutzer.clear(screen.getByTestId("import-hoehe"));
    await benutzer.type(screen.getByTestId("import-hoehe"), "300");
    expect((screen.getByTestId("import-einfuegen") as HTMLButtonElement).disabled).toBe(true);
    // keine SVG
    await benutzer.upload(screen.getByTestId("import-datei"), new File(["Hallo"], "kaputt.svg", { type: "image/svg+xml" }));
    const hinweise = await screen.findByTestId("import-hinweise");
    expect(hinweise.textContent).toContain("keine gültige SVG");
    expect((screen.getByTestId("import-einfuegen") as HTMLButtonElement).disabled).toBe(true);
  });

  it("erkennt DXF an der Endung und liest einen Umriss", async () => {
    const benutzer = userEvent.setup();
    render(<Huelle start={[neuesTeil([])]} />);
    const dxf = "0\nSECTION\n2\nENTITIES\n0\nLWPOLYLINE\n90\n4\n70\n1\n10\n0\n20\n0\n10\n30\n20\n0\n10\n30\n20\n20\n10\n0\n20\n20\n0\nENDSEC\n0\nEOF\n";
    await benutzer.upload(screen.getByTestId("import-datei"), new File([dxf], "platte.dxf"));
    const vorschau = await screen.findByTestId("import-vorschau");
    expect(vorschau.textContent).toContain("1 Formen, davon 0 Löcher, 30 × 20 mm");
  });
});

describe("Zeichnen: Vorlagen ersetzen nur leere Teile", () => {
  it("ergänzt ein neues Teil, wenn das aktive Teil schon Formen hat", async () => {
    const benutzer = userEvent.setup();
    const belegt: Eigenteil = { ...neuesTeil([]), formen: [{ typ: "rechteck", x: 0, y: 0, b: 10, t: 10, loch: false }] };
    render(<Huelle start={[belegt]} />);
    await benutzer.selectOptions(screen.getByTestId("vorlage"), "platte");
    expect(screen.getByTestId("anzahl").textContent).toBe("2");
    expect((screen.getByTestId("teil-name") as HTMLInputElement).value).toBe("Platte mit Bohrungen");
    // jetzt ist das aktive Teil belegt: eine zweite Vorlage ergänzt wieder
    await benutzer.selectOptions(screen.getByTestId("vorlage"), "stufe");
    expect(screen.getByTestId("anzahl").textContent).toBe("3");
  });

  it("ersetzt das leere Startteil durch eine mitgelieferte Vorlage und behält die Id", async () => {
    const benutzer = userEvent.setup();
    render(<Huelle start={[neuesTeil([])]} />);
    await benutzer.selectOptions(screen.getByTestId("vorlage"), "winkel");
    expect(screen.getByTestId("anzahl").textContent).toBe("1");
    expect((screen.getByTestId("teil-name") as HTMLInputElement).value).toBe("Winkelhalter");
    expect(document.querySelector(".teileliste > ul > li .baum-text")!.textContent).toContain("E1");
    // Rückgängig stellt das leere Teil wieder her
    await benutzer.click(screen.getByTestId("rueckgaengig"));
    expect((screen.getByTestId("teil-name") as HTMLInputElement).value).toBe("Eigenes Teil 1");
  });
});

describe("Phase 1 UX: Direkter Import-Button", () => {
  it("öffnet beim Klick auf den direkten Import-Button das Import-Panel mit STL-/SVG-/DXF-Optionen", async () => {
    const benutzer = userEvent.setup();
    render(<Huelle start={[neuesTeil([])]} />);
    const importBtn = screen.getByTestId("workbench-import-knopf");
    expect(importBtn).toBeTruthy();
    const details = screen.getByTestId("import-stl-datei").closest("details") as HTMLDetailsElement | null;
    expect(details).toBeTruthy();
    expect(details!.open).toBe(false);
    await benutzer.click(importBtn);
    expect(details!.open).toBe(true);
    expect(screen.getByTestId("import-datei")).toBeTruthy();
  });
});

describe("Phase 2 UX: Auswahlkarte, Bedienhinweise und Zahlenfelder", () => {
  it("zeigt aktive Auswahlkarte, kontextabhängige Bedienhinweise und erlaubt Dezimal-/Leer-Eingaben im Zahlenfeld", async () => {
    const benutzer = userEvent.setup();
    render(<Huelle start={[neuesTeil([])]} />);

    // Auswahlkarte sichtbar
    expect(screen.getByTestId("auswahl-karte").textContent).toContain("Eigenes Teil 1");

    // Verschieben ohne Auswahl zeigt Bedienhinweis
    await benutzer.click(screen.getByTestId("werkzeug-verschieben"));
    expect(screen.getByTestId("werkzeug-bedienhinweis").textContent).toContain("Zuerst ein Bauteil oder eine Form");

    // Zahlenfeld: Leeren & Dezimalzahl mit Komma, sowie ungültige Eingabe
    const hoeheInput = screen.getByTestId("teil-hoehe") as HTMLInputElement;
    await benutzer.clear(hoeheInput);
    expect(hoeheInput.value).toBe("");
    await benutzer.type(hoeheInput, "abc");
    expect(hoeheInput.getAttribute("aria-invalid")).toBe("true");
    await benutzer.clear(hoeheInput);
    await benutzer.type(hoeheInput, "12,5");
    expect(hoeheInput.getAttribute("aria-invalid")).toBeNull();
    await benutzer.tab();
    expect(hoeheInput.value).toBe("12.5");
  });
});

describe("Phase 3 Schritt 2: Zwei Bauteile ausrichten mit Undo/Redo", () => {
  it("richtet zwei ausgewählte Bauteile aneinander aus, erlaubt Referenztausch und unterstützt Rückgängig/Wiederholen", async () => {
    const benutzer = userEvent.setup();
    const t1: Eigenteil = {
      ...neuesTeil([]),
      name: "Basis",
      x_mm: 0,
      y_mm: 0,
      hoehe_mm: 10,
      formen: [{ typ: "rechteck", fid: "a1", x: 0, y: 0, b: 80, t: 40, h_mm: 10, loch: false }],
    };
    const t2: Eigenteil = {
      ...neuesTeil([t1]),
      name: "Deckel",
      x_mm: 120,
      y_mm: 50,
      hoehe_mm: 6,
      formen: [{ typ: "rechteck", fid: "a2", x: 0, y: 0, b: 40, t: 20, h_mm: 6, loch: false }],
    };

    render(<Huelle start={[t1, t2]} />);
    const teilKnoepfe = Array.from(document.querySelectorAll(".teileliste > ul > li > .baum-zeile .baum-text"));
    expect(teilKnoepfe.length).toBe(2);

    // Zweites Bauteil mit Strg+Klick hinzufügen
    await benutzer.keyboard("{Control>}");
    await benutzer.click(teilKnoepfe[1].closest("button")!);
    await benutzer.keyboard("{/Control}");

    expect(screen.getByTestId("bauteile-ausrichten-panel")).toBeTruthy();
    expect(screen.getByTestId("ausrichten-referenz-name").textContent).toBe("Basis");

    // Referenz tauschen und wieder zurücktauschen
    await benutzer.click(screen.getByTestId("ausrichten-referenz-tauschen"));
    expect(screen.getByTestId("ausrichten-referenz-name").textContent).toBe("Deckel");
    await benutzer.click(screen.getByTestId("ausrichten-referenz-tauschen"));
    expect(screen.getByTestId("ausrichten-referenz-name").textContent).toBe("Basis");

    // Aufsetzen (Z) -> Deckel z_mm = 10
    await benutzer.click(screen.getByTestId("ausrichten-aufsetzen-z"));
    await benutzer.click(teilKnoepfe[1].closest("button")!);
    expect((screen.getByTestId("teil-z") as HTMLInputElement).value).toBe("10");

    // Rückgängig -> Deckel z_mm = 0, Wiederholen -> z_mm = 10
    await benutzer.click(screen.getByTestId("rueckgaengig"));
    expect((screen.getByTestId("teil-z") as HTMLInputElement).value).toBe("0");
    await benutzer.click(screen.getByTestId("wiederholen"));
    expect((screen.getByTestId("teil-z") as HTMLInputElement).value).toBe("10");
  });
});

describe("Phase 4A: Direkte Maßeingabe im 3D-Modell", () => {
  it("zeigt Breite, Tiefe und Höhe für Quader, erlaubt Dezimal-Edit mit Enter/Escape/Validierung und Undo/Redo", async () => {
    const benutzer = userEvent.setup();
    const quader: Eigenteil = {
      ...neuesTeil([]),
      hoehe_mm: 10,
      formen: [{ typ: "rechteck", fid: "q1", x: 0, y: 0, b: 40, t: 25, h_mm: 10, loch: false }],
    };
    render(<Huelle start={[quader]} />);

    expect(screen.getByTestId("dim3d-breite").textContent).toContain("40 mm");
    expect(screen.getByTestId("dim3d-tiefe").textContent).toContain("25 mm");
    expect(screen.getByTestId("dim3d-hoehe").textContent).toContain("10 mm");

    // Ungültige Eingabe bleibt gesperrt
    await benutzer.click(screen.getByTestId("dim3d-breite"));
    const eingabe = screen.getByTestId("dim3d-eingabe") as HTMLInputElement;
    await benutzer.clear(eingabe);
    await benutzer.type(eingabe, "-5{Enter}");
    expect(eingabe.getAttribute("aria-invalid")).toBe("true");

    // Escape verwirft
    await benutzer.keyboard("{Escape}");
    expect(screen.getByTestId("dim3d-breite").textContent).toContain("40 mm");

    // Gültige Dezimalzahl mit Komma + Enter
    await benutzer.click(screen.getByTestId("dim3d-breite"));
    const eingabe2 = screen.getByTestId("dim3d-eingabe") as HTMLInputElement;
    await benutzer.clear(eingabe2);
    await benutzer.type(eingabe2, "55,5{Enter}");
    expect(screen.getByTestId("dim3d-breite").textContent).toContain("55,5 mm");
    expect(screen.getByTestId("teil-mass").textContent).toContain("55.5 × 25 × 10 mm");

    // Undo / Redo in einem Schritt
    await benutzer.click(screen.getByTestId("rueckgaengig"));
    expect(screen.getByTestId("dim3d-breite").textContent).toContain("40 mm");
    await benutzer.click(screen.getByTestId("wiederholen"));
    expect(screen.getByTestId("dim3d-breite").textContent).toContain("55,5 mm");
  });

  it("zeigt für Zylinder Durchmesser und Höhe sowie für STL-Modelle nur schreibgeschützte Außenmaße", async () => {
    const benutzer = userEvent.setup();
    const zyl: Eigenteil = {
      ...neuesTeil([]),
      hoehe_mm: 12,
      formen: [{ typ: "kreis", fid: "z1", x: 15, y: 15, r: 15, h_mm: 12, loch: false }],
    };
    render(<Huelle start={[zyl]} />);
    expect(screen.getByTestId("dim3d-durchmesser").textContent).toContain("30 mm");
    expect(screen.getByTestId("dim3d-hoehe").textContent).toContain("12 mm");

    await benutzer.click(screen.getByTestId("dim3d-durchmesser"));
    const ein = screen.getByTestId("dim3d-eingabe");
    await benutzer.clear(ein);
    await benutzer.type(ein, "42{Enter}");
    expect(screen.getByTestId("dim3d-durchmesser").textContent).toContain("42 mm");

    cleanup();
    const stlTeil: Eigenteil = {
      ...neuesTeil([]),
      mesh_stl: {
        stl_b64: "",
        dateiname: "test.stl",
        bbox_mm: [0, 0, 0, 50, 30, 15],
        dreiecke: 12,
      },
    };
    render(<Huelle start={[stlTeil]} />);
    expect(screen.getByTestId("dim3d-stl-info").textContent).toContain("50 × 30 × 15 mm");
    expect(screen.queryByTestId("dim3d-breite")).toBeNull();
  });
});

describe("Phase 4B: 3D-Ziehgriffe, Rasterung und 1-Schritt-Undo", () => {
  it("versteckt Griffe im Verschiebe-/Bohrungsmodus und unterstützt 1-Schritt-Undo über Phase-4A/4B-Pipeline", async () => {
    const benutzer = userEvent.setup();
    const quader: Eigenteil = {
      ...neuesTeil([]),
      hoehe_mm: 10,
      formen: [{ typ: "rechteck", fid: "q1", x: 0, y: 0, b: 40, t: 25, h_mm: 10, loch: false }],
    };
    render(<Huelle start={[quader]} />);
    await benutzer.click(screen.getByTestId("werkzeug-verschieben"));
    expect(screen.getByTestId("ansicht3d-buehne").getAttribute("data-form-handles")).not.toBe("3");
    await benutzer.click(screen.getByTestId("werkzeug-wahl"));
    await benutzer.click(screen.getByTestId("dim3d-hoehe"));
    const ein = screen.getByTestId("dim3d-eingabe");
    await benutzer.clear(ein);
    await benutzer.type(ein, "22{Enter}");
    expect(screen.getByTestId("teil-mass").textContent).toContain("40 × 25 × 22 mm");
    await benutzer.click(screen.getByTestId("rueckgaengig"));
    expect(screen.getByTestId("teil-mass").textContent).toContain("40 × 25 × 10 mm");
  });
});

describe("Phase 6: Boolesche Körperoperationen (Körper kombinieren)", () => {
  it("zeigt Grund- und Schneidkörper, erlaubt Tauschen, Vorschau-Abbruch, Bestätigung und 1-Schritt-Undo", async () => {
    const benutzer = userEvent.setup();
    const quader: Eigenteil = {
      ...neuesTeil([]),
      name: "Quader",
      hoehe_mm: 10,
      formen: [{ typ: "rechteck", fid: "q1", x: 0, y: 0, b: 40, t: 30, h_mm: 10, loch: false }],
    };
    const zylinder: Eigenteil = {
      ...neuesTeil([quader]),
      name: "Zylinder",
      x_mm: 15,
      y_mm: 10,
      hoehe_mm: 12,
      formen: [{ typ: "kreis", fid: "z1", x: 5, y: 5, r: 5, h_mm: 12, loch: false }],
    };
    render(<Huelle start={[quader, zylinder]} />);

    const teilKnoepfe = Array.from(document.querySelectorAll(".teileliste > ul > li > .baum-zeile .baum-text"));
    await benutzer.keyboard("{Control>}");
    await benutzer.click(teilKnoepfe[1].closest("button")!);
    await benutzer.keyboard("{/Control}");

    expect(screen.getByTestId("koerper-kombinieren-panel")).toBeTruthy();
    expect(screen.getByTestId("bool-basis-name").textContent).toBe("Quader");
    expect(screen.getByTestId("bool-werkzeug-name").textContent).toBe("Zylinder");

    // Tauschen und zurücktauschen
    await benutzer.click(screen.getByTestId("bool-tausch"));
    expect(screen.getByTestId("bool-basis-name").textContent).toBe("Zylinder");
    await benutzer.click(screen.getByTestId("bool-tausch"));
    expect(screen.getByTestId("bool-basis-name").textContent).toBe("Quader");

    // Vorschau abbrechen lässt beide Teile unverändert
    await benutzer.click(screen.getByTestId("bool-vorschau-abziehen"));
    expect(screen.getByTestId("bool-vorschau-status")).toBeTruthy();
    await benutzer.click(screen.getByTestId("bool-abbrechen"));
    expect(screen.queryByTestId("bool-vorschau-status")).toBeNull();
    expect(screen.getByTestId("anzahl").textContent).toBe("2");

    // Abziehen direkt bestätigen -> 1 Teil, 2 Formen (nicht-destruktiv), Undo -> wieder 2 Teile
    await benutzer.click(screen.getByTestId("bool-subtrahieren"));
    expect(screen.getByTestId("anzahl").textContent).toBe("1");
    expect(document.querySelectorAll(".formliste li")).toHaveLength(2);
    await benutzer.click(screen.getByTestId("rueckgaengig"));
    expect(screen.getByTestId("anzahl").textContent).toBe("2");
  });
});

describe("Phase 7: Direkt auf Flächen konstruieren", () => {
  it("ermöglicht Skizze auf Ober- und Seitenflächen mit Aufbau/Tasche, Validierung und Undo/Redo", async () => {
    const benutzer = userEvent.setup();
    const quader: Eigenteil = {
      ...neuesTeil([]),
      hoehe_mm: 10,
      formen: [{ typ: "rechteck", fid: "q1", x: 0, y: 0, b: 60, t: 40, h_mm: 10, loch: false }],
    };
    render(<Huelle start={[quader]} />);

    await benutzer.click(screen.getByTestId("werkzeug-flaeche_skizze"));
    expect(screen.getByTestId("flaeche-skizze-panel")).toBeTruthy();

    // Ungültige Position auf Seitenwand vorne -> Fehlermeldung + Button gesperrt
    await benutzer.selectOptions(screen.getByTestId("flaeche-skizze-seite"), "vorne");
    await benutzer.clear(screen.getByTestId("flaeche-skizze-u"));
    await benutzer.type(screen.getByTestId("flaeche-skizze-u"), "120");
    expect(screen.getByTestId("flaeche-skizze-fehler").textContent).toContain("außerhalb");
    expect((screen.getByTestId("flaeche-skizze-anwenden") as HTMLButtonElement).disabled).toBe(true);

    // Gültig auf Oberseite -> Kreis aufbauen -> 2 Formen, Undo -> 1 Form
    await benutzer.selectOptions(screen.getByTestId("flaeche-skizze-seite"), "oben");
    await benutzer.selectOptions(screen.getByTestId("flaeche-skizze-kontur"), "kreis");
    await benutzer.selectOptions(screen.getByTestId("flaeche-skizze-op"), "aufbauen");
    await benutzer.click(screen.getByTestId("flaeche-skizze-anwenden"));
    expect(document.querySelectorAll(".formliste li")).toHaveLength(2);

    await benutzer.click(screen.getByTestId("rueckgaengig"));
    expect(document.querySelectorAll(".formliste li")).toHaveLength(1);
    await benutzer.click(screen.getByTestId("wiederholen"));
    expect(document.querySelectorAll(".formliste li")).toHaveLength(2);
  });
});

describe("Phase 8: Freie Skizzen und geometrische Abhängigkeiten", () => {
  it("Freie Skizze zeichnen, schließen, bemaßen, mit Innenkontur extrudieren, neu laden und Undo/Redo", async () => {
    const benutzer = userEvent.setup();
    const quader: Eigenteil = {
      ...neuesTeil([]),
      hoehe_mm: 10,
      formen: [{ typ: "rechteck", fid: "q1", x: 0, y: 0, b: 60, t: 40, h_mm: 10, loch: false }],
    };
    render(<Huelle start={[quader]} />);
    expect(document.querySelectorAll(".formliste li")).toHaveLength(1);

    // Skizzen-Modus öffnen und 40 x 30 mm Kontur aus Linien + Schlusslinie zeichnen
    await benutzer.click(screen.getByTestId("werkzeug-skizze"));
    expect(screen.getByTestId("skizze-panel")).toBeTruthy();

    await benutzer.click(screen.getByTestId("skizze-add-linie"));
    await benutzer.clear(screen.getByLabelText("X2"));
    await benutzer.type(screen.getByLabelText("X2"), "40");

    await benutzer.click(screen.getByTestId("skizze-add-linie"));
    await benutzer.clear(screen.getByLabelText("X2"));
    await benutzer.type(screen.getByLabelText("X2"), "40");
    await benutzer.clear(screen.getByLabelText("Y2"));
    await benutzer.type(screen.getByLabelText("Y2"), "30");

    await benutzer.click(screen.getByTestId("skizze-add-linie"));
    await benutzer.clear(screen.getByLabelText("X2"));
    await benutzer.type(screen.getByLabelText("X2"), "0");
    await benutzer.clear(screen.getByLabelText("Y2"));
    await benutzer.type(screen.getByLabelText("Y2"), "30");

    await benutzer.click(screen.getByTestId("skizze-kontur-schliessen"));

    // Erste Linie auswählen, Horizontal + Längenmaß setzen
    await benutzer.click(screen.getByTestId("skizze-elemente-liste").querySelectorAll("button")[0]);
    await benutzer.click(screen.getByTestId("skizze-bed-horizontal"));
    await benutzer.clear(screen.getByTestId("skizze-mass-wert"));
    await benutzer.type(screen.getByTestId("skizze-mass-wert"), "40");
    await benutzer.click(screen.getByTestId("skizze-bed-laenge"));
    expect(screen.getByTestId("skizze-bedingungen-liste").textContent).toContain("horizontal");

    // Innenkreis hinzufügen und auf Oberseite extrudieren
    await benutzer.click(screen.getByTestId("skizze-add-kreis"));
    expect(screen.getByTestId("skizze-profil-status").textContent).toContain("Geschlossenes Profil");
    await benutzer.click(screen.getByTestId("skizze-anwenden"));

    // Basisrechteck + Polygon + Innenkreis = 3 Formen
    expect(document.querySelectorAll(".formliste li")).toHaveLength(3);

    // Undo / Redo prüfen
    await benutzer.click(screen.getByTestId("rueckgaengig"));
    expect(document.querySelectorAll(".formliste li")).toHaveLength(1);
    await benutzer.click(screen.getByTestId("wiederholen"));
    expect(document.querySelectorAll(".formliste li")).toHaveLength(3);

    // Gespeicherte Skizze erneut zum Bearbeiten laden (Skizzen-Modus wieder öffnen)
    await benutzer.click(screen.getByTestId("werkzeug-skizze"));
    const ladenSelect = screen.getByTestId("skizze-laden") as HTMLSelectElement;
    expect(ladenSelect.options.length).toBeGreaterThan(1);
    await benutzer.selectOptions(ladenSelect, ladenSelect.options[1].value);
    expect(screen.getByTestId("skizze-elemente-liste").querySelectorAll("li").length).toBeGreaterThanOrEqual(4);
  });
});

describe("Phase 9: Direkte 3D-Bearbeitung und Kantenwerkzeuge", () => {
  it("Konstruktionshistorie öffnet, deaktiviert und löscht Schritte, bearbeitet Seiten-OP direkt in-place und unterstützt Undo/Redo", async () => {
    const benutzer = userEvent.setup();
    const quader: Eigenteil = {
      ...neuesTeil([]),
      hoehe_mm: 15,
      formen: [{ typ: "rechteck", fid: "q1", x: 0, y: 0, b: 60, t: 40, h_mm: 15, loch: false }],
      seitenloecher: [
        { seite: "vorne", art: "rechteck", operation: "aufbauen", pos_mm: 30, z_mm: 7, b_mm: 12, h_mm: 6, tiefe_mm: 8 },
      ],
      kanten_ops: [
        {
          id: "kop_1",
          name: "Verrundung 1",
          art: "rund",
          wert_mm: 2,
          aktiv: true,
          kanten: [{ id: "k_g_30.00_0.00_15.00_60.00", typ: "gerade", mitte: [30, 0, 15], laenge: 60 }],
        },
      ],
    };
    vi.spyOn(apiMod, "api").mockImplementation(async (pfad: string) => {
      if (pfad === "vorschau") {
        return { ok: true, result: { ok: true, fehler: [], netze: [], hinweise: [], teile_gesamt: 1, teile_gezeigt: 1 } as never };
      }
      return { ok: true };
    });
    render(<Huelle start={[quader]} />);

    // Konstruktionshistorie zeigt Grundkörper, Seitenaufbau und Verrundung
    expect(screen.getByTestId("historie-panel")).toBeTruthy();
    expect(screen.getByTestId("historie-form-0").textContent).toContain("Grundkörper");
    expect(screen.getByTestId("historie-seite-0").textContent).toContain("Seitenaufbau 1");
    expect(screen.getByTestId("historie-kante-0").textContent).toContain("Verrundung 1 (2 mm, 1K)");

    // Bestehende Kantenbearbeitung direkt über Historie öffnen und auf Fase 1.5 mm ändern
    await benutzer.click(screen.getByTestId("historie-kante-0"));
    expect(screen.getByTestId("kanten-panel")).toBeTruthy();
    await benutzer.click(screen.getByTestId("kanten-art-fase"));
    await benutzer.clear(screen.getByTestId("kanten-wert"));
    await benutzer.type(screen.getByTestId("kanten-wert"), "1.5");
    await waitFor(() => expect((screen.getByTestId("kanten-bestaetigen") as HTMLButtonElement).disabled).toBe(false));
    await benutzer.click(screen.getByTestId("kanten-bestaetigen"));
    expect(screen.getByTestId("historie-kante-0").textContent).toContain("Verrundung 1 (1.5 mm, 1K)");

    // Deaktivieren & Löschen + Undo
    await benutzer.click(screen.getByTestId("historie-kante-toggle-0"));
    expect(screen.getByTestId("historie-kante-0").textContent).toContain("(aus)");
    await benutzer.click(screen.getByTestId("historie-kante-del-0"));
    expect(screen.queryByTestId("historie-kante-0")).toBeNull();
    await benutzer.click(screen.getByTestId("rueckgaengig"));
    expect(screen.getByTestId("historie-kante-0")).toBeTruthy();

    // Bestehende Seiten-Operation direkt in-place bearbeiten (kein zweiter Eintrag!)
    await benutzer.click(screen.getByTestId("historie-seite-0"));
    expect(screen.getByTestId("flaeche-skizze-panel")).toBeTruthy();
    await benutzer.clear(screen.getByTestId("flaeche-skizze-tiefe"));
    await benutzer.type(screen.getByTestId("flaeche-skizze-tiefe"), "12");
    await benutzer.click(screen.getByTestId("flaeche-skizze-anwenden"));
    expect(screen.queryByTestId("historie-seite-1")).toBeNull();

    // Kanten-Werkzeug über Toolbar öffnen
    await benutzer.click(screen.getByTestId("werkzeug-kante_bearbeiten"));
    expect(screen.getByTestId("kanten-panel")).toBeTruthy();
    await benutzer.click(screen.getByTestId("kanten-abbrechen"));
    expect(screen.queryByTestId("kanten-panel")).toBeNull();
  });
});

describe("Phase 10.2: Abschließende Stabilitätskorrekturen", () => {
  it("erzwingt Kantenvalidierung auch ohne WebGL und blockiert ungültige 40-mm-Verrundung", async () => {
    const benutzer = userEvent.setup();
    vi.spyOn(apiMod, "api").mockImplementation(async (pfad: string, daten?: Record<string, unknown>) => {
      if (pfad === "vorschau") {
        const body = daten as { projekt?: { eigene?: Array<{ kanten_ops?: Array<{ wert_mm?: number }> }> } };
        const wert = body?.projekt?.eigene?.[0]?.kanten_ops?.[0]?.wert_mm ?? 0;
        if (wert >= 10) {
          return { ok: false, fehler: `Verrundung mit ${wert} mm ist zu groß.` };
        }
        return { ok: true, result: { ok: true, fehler: [], netze: [], hinweise: [], teile_gesamt: 1, teile_gezeigt: 1 } as never };
      }
      return { ok: true };
    });

    const quader: Eigenteil = {
      ...neuesTeil([]),
      hoehe_mm: 15,
      formen: [{ typ: "rechteck", fid: "f_1", x: 0, y: 0, b: 60, t: 40, h_mm: 15, loch: false }],
      kanten_ops: [
        {
          id: "kop_1",
          name: "Verrundung 1",
          art: "rund",
          wert_mm: 2,
          aktiv: true,
          kanten: [{ id: "k_1", typ: "gerade", mitte: [30, 0, 15], laenge: 60 }],
        },
      ],
    };
    render(<Huelle start={[quader]} />);

    await benutzer.click(screen.getByTestId("historie-kante-0"));
    await benutzer.clear(screen.getByTestId("kanten-wert"));
    await benutzer.type(screen.getByTestId("kanten-wert"), "40");
    await waitFor(() => expect(screen.getByTestId("kanten-fehler").textContent).toContain("40 mm"));
    expect((screen.getByTestId("kanten-bestaetigen") as HTMLButtonElement).disabled).toBe(true);

    await benutzer.clear(screen.getByTestId("kanten-wert"));
    await benutzer.type(screen.getByTestId("kanten-wert"), "2,5");
    await waitFor(() => expect((screen.getByTestId("kanten-bestaetigen") as HTMLButtonElement).disabled).toBe(false));
    await benutzer.click(screen.getByTestId("kanten-bestaetigen"));
    expect(screen.getByTestId("historie-kante-0").textContent).toContain("Verrundung 1 (2.5 mm, 1K)");
  });

  it("löscht eindeutige alte Seiten-Skizzen atomar mit Undo/Redo und blockiert mehrdeutige Löschungen", async () => {
    const benutzer = userEvent.setup();
    const eindeutig: Eigenteil = {
      ...neuesTeil([]),
      hoehe_mm: 15,
      formen: [{ typ: "rechteck", fid: "f_1", x: 0, y: 0, b: 60, t: 40, h_mm: 15, loch: false }],
      skizzen: [
        {
          id: "sk_alt",
          name: "Alte Seitenskizze",
          flaeche: "vorne",
          operation: "abziehen",
          tiefe_mm: 4,
          elemente: [{ id: "c1", typ: "kreis", cx: 20, cy: 6, r: 3 }],
          bedingungen: [],
        },
      ],
      seitenloecher: [
        { seite: "vorne", art: "rund", operation: "abziehen", pos_mm: 20, z_mm: 6, d_mm: 6, tiefe_mm: 4 },
      ],
    };
    const { unmount } = render(<Huelle start={[eindeutig]} />);
    expect(screen.getByTestId("historie-skizze-0")).toBeTruthy();
    expect(screen.getByTestId("historie-seite-0")).toBeTruthy();

    await benutzer.click(screen.getByTestId("historie-skizze-del-0"));
    expect(screen.queryByTestId("historie-skizze-0")).toBeNull();
    expect(screen.queryByTestId("historie-seite-0")).toBeNull();

    await benutzer.click(screen.getByTestId("rueckgaengig"));
    expect(screen.getByTestId("historie-skizze-0")).toBeTruthy();
    expect(screen.getByTestId("historie-seite-0")).toBeTruthy();
    unmount();

    const mehrdeutig: Eigenteil = {
      ...eindeutig,
      seitenloecher: [
        { seite: "vorne", art: "rund", operation: "abziehen", pos_mm: 20, z_mm: 6, d_mm: 6, tiefe_mm: 4 },
        { seite: "vorne", art: "rund", operation: "abziehen", pos_mm: 20, z_mm: 6, d_mm: 6, tiefe_mm: 4 },
      ],
    };
    render(<Huelle start={[mehrdeutig]} />);
    await benutzer.click(screen.getByTestId("historie-skizze-del-0"));
    expect(screen.getByTestId("historie-fehler").textContent).toContain("nicht eindeutig");
    expect(screen.getByTestId("historie-skizze-0")).toBeTruthy();
    expect(screen.getByTestId("historie-seite-0")).toBeTruthy();
  });

  it("Phase 10.3: Repariert alte Projektdatei bei Aufsatz-Änderung und blockiert Löschen gemeinsamer Seitenskizzen", async () => {
    const benutzer = userEvent.setup();
    const altProjekt: Eigenteil = {
      ...neuesTeil([]),
      hoehe_mm: 10,
      formen: [
        { typ: "rechteck", x: 0, y: 0, b: 40, t: 40, z_mm: 0, h_mm: 10, loch: false },
        { typ: "rechteck", x: 5, y: 5, b: 20, t: 20, z_mm: 10, h_mm: 3, loch: false },
        { typ: "rechteck", x: 10, y: 10, b: 8, t: 8, z_mm: 11, h_mm: 3, loch: true, operation: "abziehen" },
      ],
      skizzen: [
        {
          id: "sk_s1",
          name: "Seite 1",
          flaeche: "vorne",
          operation: "abziehen",
          tiefe_mm: 4,
          elemente: [{ id: "c1", typ: "kreis", cx: 20, cy: 6, r: 3 }],
          bedingungen: [],
        },
        {
          id: "sk_s2",
          name: "Seite 2",
          flaeche: "vorne",
          operation: "abziehen",
          tiefe_mm: 4,
          elemente: [{ id: "c2", typ: "kreis", cx: 20, cy: 6, r: 3 }],
          bedingungen: [],
        },
      ],
      seitenloecher: [{ seite: "vorne", art: "rund", operation: "abziehen", pos_mm: 20, z_mm: 6, d_mm: 6, tiefe_mm: 4 }],
    };
    render(<Huelle start={[altProjekt]} />);

    // Aufsatz (Form 1) Höhe von 3 auf 5 mm erhöhen -> Tasche (Form 2) wandert auf z=13 mm
    await benutzer.click(screen.getByTestId("historie-form-1"));
    const hInput = screen.getByTestId("form-h") as HTMLInputElement;
    await benutzer.clear(hInput);
    await benutzer.type(hInput, "5");
    await benutzer.click(screen.getByTestId("historie-form-2"));
    expect((screen.getByTestId("form-z") as HTMLInputElement).value).toBe("13");

    // Zwei Skizzen auf derselben Seiten-OP: Löschen & Deaktivieren blockiert!
    await benutzer.click(screen.getByTestId("historie-skizze-del-0"));
    expect(screen.getByTestId("historie-fehler").textContent).toContain("mehrere Skizzen");
    expect(screen.getByTestId("historie-skizze-0")).toBeTruthy();
    expect(screen.getByTestId("historie-seite-0")).toBeTruthy();

    await benutzer.click(screen.getByTestId("historie-skizze-toggle-0"));
    expect(screen.getByTestId("historie-fehler").textContent).toContain("mehrere Skizzen");
  });

  it("Phase 10.4: Blockiert Änderungen bei mehrdeutiger Referenz vollständig und erlaubt sie nach manueller Neuauswahl inkl. Undo/Redo", async () => {
    const benutzer = userEvent.setup();
    const mehrdeutig: Eigenteil = {
      ...neuesTeil([]),
      hoehe_mm: 10,
      formen: [
        { typ: "rechteck", fid: "g0", x: 0, y: 0, b: 50, t: 50, z_mm: 0, h_mm: 10, loch: false },
        { typ: "rechteck", fid: "a1", x: 5, y: 5, b: 25, t: 25, z_mm: 10, h_mm: 3, loch: false },
        { typ: "rechteck", fid: "a2", x: 10, y: 10, b: 25, t: 25, z_mm: 10, h_mm: 3, loch: false },
        { typ: "rechteck", fid: "t1", x: 12, y: 12, b: 8, t: 8, z_mm: 11, h_mm: 3, loch: true, operation: "abziehen" },
      ],
    };
    render(<Huelle start={[mehrdeutig]} />);
    expect(screen.getByTestId("bezug-mehrdeutig-warnung")).toBeTruthy();

    // Höhe von Aufsatz 1 ändern -> muss vollständig blockiert werden!
    await benutzer.click(screen.getByTestId("historie-form-1"));
    const hInput = screen.getByTestId("form-h") as HTMLInputElement;
    await benutzer.clear(hInput);
    await benutzer.type(hInput, "5");
    expect(screen.getByTestId("historie-fehler").textContent).toContain("Mehrdeutige Abhängigkeit");
    await benutzer.click(screen.getByTestId("historie-form-3"));
    expect((screen.getByTestId("form-z") as HTMLInputElement).value).toBe("11");
    await benutzer.click(screen.getByTestId("historie-form-1"));
    expect((screen.getByTestId("form-h") as HTMLInputElement).value).toBe("3");

    // Vorgänger manuell auf Aufsatz 1 (Index 1) setzen -> Warnung verschwindet, Änderung wird möglich
    await benutzer.selectOptions(screen.getByTestId("bezug-neuauswahl-3"), "1");
    expect(screen.queryByTestId("bezug-mehrdeutig-warnung")).toBeNull();

    await benutzer.click(screen.getByTestId("historie-form-1"));
    await benutzer.clear(screen.getByTestId("form-h"));
    await benutzer.type(screen.getByTestId("form-h"), "5");
    await benutzer.click(screen.getByTestId("historie-form-3"));
    expect((screen.getByTestId("form-z") as HTMLInputElement).value).toBe("13");

    // Undo setzt z_mm zurück
    await benutzer.click(screen.getByTestId("rueckgaengig"));
    await benutzer.click(screen.getByTestId("historie-form-3"));
    expect((screen.getByTestId("form-z") as HTMLInputElement).value).toBe("11");
  });

  it("Phase 10.5: Blockiert Löschen und Deaktivieren eines mehrdeutigen Trägers ohne fid (kein Undo-Eintrag) und erlaubt es nach Neuauswahl", async () => {
    const benutzer = userEvent.setup();
    const altOhneFid: Eigenteil = {
      ...neuesTeil([]),
      hoehe_mm: 10,
      formen: [
        { typ: "rechteck", x: 0, y: 0, b: 50, t: 50, z_mm: 0, h_mm: 10, loch: false },
        { typ: "rechteck", x: 5, y: 5, b: 25, t: 25, z_mm: 10, h_mm: 3, loch: false },
        { typ: "rechteck", x: 10, y: 10, b: 25, t: 25, z_mm: 10, h_mm: 3, loch: false },
        { typ: "rechteck", x: 12, y: 12, b: 8, t: 8, z_mm: 11, h_mm: 3, loch: true, operation: "abziehen" },
      ],
    };
    render(<Huelle start={[altOhneFid]} />);
    const undo = screen.getByTestId("rueckgaengig") as HTMLButtonElement;
    expect(undo.disabled).toBe(true);

    // Träger 1 löschen -> blockiert, kein Undo-Eintrag, alle 4 Formen bleiben vorhanden
    await benutzer.click(screen.getByTestId("historie-form-del-1"));
    expect(screen.getByTestId("historie-fehler").textContent).toContain("Mehrdeutige Abhängigkeit");
    expect(screen.getByTestId("historie-form-3")).toBeTruthy();
    expect(undo.disabled).toBe(true);

    // Träger 1 deaktivieren -> ebenfalls blockiert
    await benutzer.click(screen.getByTestId("historie-form-toggle-1"));
    expect(screen.getByTestId("historie-fehler").textContent).toContain("Mehrdeutige Abhängigkeit");
    expect(undo.disabled).toBe(true);

    // Manuell auf Aufsatz 1 (Index 1) zuordnen -> danach lässt sich der ungenutzte Träger 2 regulär löschen
    await benutzer.selectOptions(screen.getByTestId("bezug-neuauswahl-3"), "1");
    expect(screen.queryByTestId("bezug-mehrdeutig-warnung")).toBeNull();
    await benutzer.click(screen.getByTestId("historie-form-del-2"));
    expect(screen.queryByTestId("historie-form-3")).toBeNull();
    expect(screen.getByTestId("historie-form-2")).toBeTruthy();
  });
});
