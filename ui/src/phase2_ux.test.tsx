import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { Zeichnen } from "./zeichenblatt";
import { neuesTeil, type Eigenteil } from "./zeichnen";

function Host() {
  const [teile, setTeile] = useState<Eigenteil[]>([neuesTeil([])]);
  return <Zeichnen teile={teile} onChange={setTeile} fehler={[]} />;
}

describe("Phase 2 UX: Grundkörper per Maß, Randabstände und Vollbild", () => {
  it("erstellt Platte, zentrierte Bohrung und Randabstands-Bohrung ohne Koordinatenrechnen und behält sie bei Maßänderung", async () => {
    const benutzer = userEvent.setup();
    render(<Host />);
    await benutzer.click(screen.getByTestId("ansicht-modus-split"));

    // 1. Platte 100 x 60 mm über Grundkörper-Leiste erstellen
    await benutzer.clear(screen.getByTestId("gk-b"));
    await benutzer.type(screen.getByTestId("gk-b"), "100");
    await benutzer.clear(screen.getByTestId("gk-t"));
    await benutzer.type(screen.getByTestId("gk-t"), "60");
    await benutzer.click(screen.getByTestId("gk-hinzu"));

    // 2. Mittige Bohrung Ø 12 mm hinzufügen
    await benutzer.selectOptions(screen.getByTestId("gk-art"), "bohrung");
    await benutzer.clear(screen.getByTestId("gk-d"));
    await benutzer.type(screen.getByTestId("gk-d"), "12");
    await benutzer.selectOptions(screen.getByTestId("gk-lage"), "mittig");
    await benutzer.click(screen.getByTestId("gk-hinzu"));

    // 3. Eck-Bohrung Ø 5 mm per Randabstand (10 mm von rechts, 10 mm von oben) hinzufügen
    await benutzer.clear(screen.getByTestId("gk-d"));
    await benutzer.type(screen.getByTestId("gk-d"), "5");
    await benutzer.selectOptions(screen.getByTestId("gk-lage"), "rand");
    await benutzer.selectOptions(screen.getByTestId("gk-seite-x"), "rechts");
    await benutzer.selectOptions(screen.getByTestId("gk-seite-y"), "oben");
    await benutzer.click(screen.getByTestId("gk-hinzu"));

    // Prüfen: Randabstands-Bohrung liegt bei x = 90, y = 50
    const bohrungKreis = screen.getByTestId("form-2").querySelector("circle")!;
    expect(Number(bohrungKreis.getAttribute("cx"))).toBe(90);
    expect(Number(bohrungKreis.getAttribute("cy"))).toBe(50);

    // 4. Breite der Platte per Klick auf das Maß von 100 auf 140 ändern -> Bohrungen müssen mitwandern!
    await benutzer.click(screen.getAllByTestId("masse-b")[0]);
    const eingabe = screen.getByTestId("masse-eingabe");
    await benutzer.clear(eingabe);
    await benutzer.type(eingabe, "140{Enter}");

    const mitteKreis = screen.getByTestId("form-1").querySelector("circle")!;
    expect(Number(mitteKreis.getAttribute("cx"))).toBe(70);
    expect(Number(bohrungKreis.getAttribute("cx"))).toBe(130);

    // 5. Vollbild-Umschalter prüfen
    const zeichnen = screen.getByTestId("zeichnen");
    expect(zeichnen.className).not.toContain("vollbild");
    await benutzer.click(screen.getByTestId("vollbild-an"));
    expect(zeichnen.className).toContain("vollbild");
  });
});
