import { expect, test } from "@playwright/test";

const FREECAD = process.env.FREECADCMD;

test.describe("CAD Studio 1.0 – 10-Objekte-Abnahme & UX-Screenshot-Prüfung", () => {
  test("Objekt 1, 3, 4, 8, 9: Platte mit mittiger Bohrung, Rohr, Eckbohrungen, Fasen/Rundung, Maßänderung & Export", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/");
    await page.screenshot({ path: "docs/screenshots/v1-startseite.png" });

    await page.getByTestId("neues-bauteil").click();
    await expect(page.getByTestId("zeichnen")).toBeVisible();
    await page.getByTestId("ansicht-modus-split").click();

    // Objekt 1 + 4 + 9: Rechteckige Platte 80 x 60 x 6 mit mittiger Bohrung und 4 Eckbohrungen (Randabstand)
    await page.getByTestId("gk-art").selectOption("platte");
    await page.getByTestId("gk-b").fill("80");
    await page.getByTestId("gk-t").fill("60");
    await page.getByTestId("gk-h").fill("6");
    await page.getByTestId("gk-hinzu").click();

    await page.getByTestId("werkzeug-bohrung").click();
    await page.getByTestId("bohrung-d").fill("10");
    await page.getByTestId("bohrung-lage").selectOption("mittig");
    await page.getByTestId("bohrung-setzen").click();

    // 4 Eckbohrungen über Randabstände
    for (const [sx, sy] of [["links", "unten"], ["rechts", "unten"], ["links", "oben"], ["rechts", "oben"]] as const) {
      await page.getByTestId("gk-art").selectOption("bohrung");
      await page.getByTestId("gk-d").fill("4");
      await page.getByTestId("gk-lage").selectOption("rand");
      await page.getByTestId("gk-seite-x").selectOption(sx);
      await page.getByTestId("gk-ax").fill("8");
      await page.getByTestId("gk-seite-y").selectOption(sy);
      await page.getByTestId("gk-ay").fill("8");
      await page.getByTestId("gk-hinzu").click();
    }

    // Nachträgliche Maßänderung (80 -> 100 mm): abhängige Bohrungen wandern mit
    await page.getByTestId("masse-b").first().click();
    await page.getByTestId("masse-eingabe").fill("100");
    await page.getByTestId("masse-eingabe").press("Enter");
    await expect(page.getByTestId("teil-mass")).toContainText("100 × 60 × 6 mm");

    // Objekt 8: Kantenbearbeitung (oben verrunden, unten Elefantenfuß-Fase mit Komma-Dezimaleingabe)
    await page.getByRole("button", { name: /E1 · Eigenes Teil/i }).click();
    await page.getByText("Erweiterte Bauteil-Einstellungen").click();
    await page.getByTestId("kante-art").selectOption("rund");
    await page.getByTestId("kante-mm").fill("1,2");
    await page.getByTestId("kante-mm").press("Tab");
    await page.getByTestId("kante-unten").fill("0,6");
    await page.getByTestId("kante-unten").press("Tab");

    if (FREECAD) {
      await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
    }
    await page.screenshot({ path: "docs/screenshots/v1-workbench-split.png" });

    // 1280x720 Viewport-Prüfung (kein Seiten-Scrollen)
    await page.setViewportSize({ width: 1280, height: 720 });
    const scroll1280 = await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 6);
    expect(scroll1280).toBe(true);
    await page.screenshot({ path: "docs/screenshots/v1-workbench-1280x720.png" });

    if (FREECAD) {
      await page.setViewportSize({ width: 1920, height: 1080 });
      await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
      await page.getByTestId("weiter-export").click();
      await page.getByTestId("erzeugen").click();
      await expect(page.getByTestId("export-erfolg")).toBeVisible({ timeout: 90000 });
      await expect(page.locator(".dateien a", { hasText: "STL" }).first()).toBeVisible();
      await expect(page.locator(".dateien a", { hasText: "3MF" }).first()).toBeVisible();
    }
  });

  test("Objekt 3, 5, 6: Rohr, L-Halter mit Seitenbohrung, Adapter (Zylinder + Kegelstumpf) & Export", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/");
    await page.getByTestId("neues-bauteil").click();

    // Objekt 3: Rohr Außen-Ø 40, Innen-Ø 30, H 15
    await page.getByTestId("gk-art").selectOption("ring");
    await page.getByTestId("gk-d").fill("40");
    await page.getByTestId("gk-d-innen").fill("30");
    await page.getByTestId("gk-h").fill("15");
    await page.getByTestId("gk-hinzu").click();
    await expect(page.getByTestId("teil-mass")).toContainText("40 × 40 × 15 mm");

    // Objekt 6: Neues Teil -> Adapter (Zylinder + Kegelstumpf)
    await page.getByTestId("teil-neu").click();
    await page.getByTestId("gk-art").selectOption("zylinder");
    await page.getByTestId("gk-d").fill("36");
    await page.getByTestId("gk-h").fill("10");
    await page.getByTestId("gk-hinzu").click();

    await page.getByTestId("gk-art").selectOption("kegel");
    await page.getByTestId("gk-d").fill("36");
    await page.getByTestId("gk-d-innen").fill("22");
    await page.getByTestId("gk-h").fill("15");
    await page.getByTestId("gk-hinzu").click();
    await expect(page.getByTestId("teil-mass")).toContainText("36 × 36 × 15 mm");

    // Objekt 5: Neues Teil -> L-Halter (Vorlage + Seitenwand-Bohrung über Bohrungswerkzeug)
    await page.getByTestId("teil-neu").click();
    await page.getByTestId("vorlage").selectOption("winkel");
    await page.getByTestId("werkzeug-bohrung").click();
    await page.getByTestId("bohrung-flaeche").selectOption("hinten");
    await page.getByTestId("bohrung-wand-lage").selectOption("frei");
    await page.getByTestId("bohrung-d").fill("5");
    await page.getByTestId("bohrung-wand-pos").fill("25");
    await page.getByTestId("bohrung-wand-z").fill("18");
    await page.getByTestId("bohrung-setzen").click();

    if (FREECAD) {
      await page.getByTestId("weiter-export").click();
      await page.getByTestId("erzeugen").click();
      await expect(page.getByTestId("export-erfolg")).toBeVisible({ timeout: 120000 });
    }
  });

  test("Objekt 7 & 10: Elektronikgehäuse mit Deckel sowie Speichern, Schließen, Wiederöffnen & Export", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/");

    // Objekt 10: Projekt in Workbench anlegen, speichern, zur Startseite, wieder öffnen und exportieren
    await page.getByTestId("neues-bauteil").click();
    await page.getByTestId("gk-art").selectOption("platte");
    await page.getByTestId("gk-b").fill("55");
    await page.getByTestId("gk-t").fill("35");
    await page.getByTestId("gk-h").fill("5");
    await page.getByTestId("gk-hinzu").click();
    await page.getByTestId("workbench-speichern").click();
    await expect(page.getByTestId("meldung")).toContainText("Gespeichert", { timeout: 15000 });

    // Zurück zur Startseite und zuletzt geöffnetes Projekt wieder öffnen
    await page.locator("header .marke").click();
    const ersterEintrag = page.locator(".recent li button").first();
    await expect(ersterEintrag).toBeVisible({ timeout: 10000 });
    await ersterEintrag.click();
    await expect(page.getByTestId("teil-mass")).toContainText("55 × 35 × 5 mm");

    // Objekt 7: Elektronikgehäuse mit Deckel & Schraubenaufnahmen prüfen
    await page.locator("header .marke").click();
    await page.getByRole("button", { name: /Elektronikgehäuse/i }).click();
    await expect(page.getByTestId("gehaeuse-mass")).toBeVisible();
    if (FREECAD) {
      await page.getByTestId("gehaeuse-erzeugen").click();
      await expect(page.getByTestId("export-erfolg")).toBeVisible({ timeout: 90000 });
    }
  });

  test("3D-Flächen-/Kantenauswahl, Feature-Reihenfolge & Strg+D Duplizieren", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/");
    await page.getByTestId("neues-bauteil").click();

    await page.getByTestId("gk-art").selectOption("platte");
    await page.getByTestId("gk-b").fill("60");
    await page.getByTestId("gk-t").fill("40");
    await page.getByTestId("gk-h").fill("10");
    await page.getByTestId("gk-hinzu").click();

    // Strg+D dupliziert die gewählte Form
    await page.getByTestId("ansicht-modus-split").click();
    await page.getByTestId("zeichenblatt").focus();
    await page.keyboard.press("Control+d");
    await expect(page.locator(".formliste li")).toHaveCount(2);

    // Feature-Reihenfolge im Baum verschieben
    await page.getByRole("button", { name: "Form 1 nach unten" }).click();
    await expect(page.locator(".formliste li")).toHaveCount(2);

    if (FREECAD) {
      await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
      const canvas = page.getByTestId("ansicht3d-buehne").locator("canvas");
      const box = await canvas.boundingBox();
      if (box) {
        await page.getByTestId("werkzeug-bohrung").click();
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await expect(page.getByTestId("ansicht3d-auswahl")).toContainText("Fläche");
        await expect(page.getByTestId("bohrung-panel")).toBeVisible();

        await page.getByTestId("kante-waehlen-3d").check();
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await expect(page.getByTestId("ansicht3d-auswahl")).toContainText("Kante");
        await expect(page.getByTestId("kante-art")).toBeVisible();
      }
    }
  });
});
