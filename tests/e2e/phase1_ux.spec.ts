import { expect, test } from "@playwright/test";

test.describe("Phase 1 UX Verbesserungen", () => {
  for (const vp of [
    { width: 1280, height: 720 },
    { width: 1400, height: 900 },
  ]) {
    test(`Import-Button, Navigation und Bohrung ohne Konsolenfehler (${vp.width}x${vp.height})`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (err) => errors.push(err.message));

      await page.setViewportSize(vp);
      await page.goto("/");

      // CAD-Workbench öffnen
      await page.getByTestId("neues-bauteil").click();
      await expect(page.getByTestId("zeichnen")).toBeVisible();

      // Aufgabe 1: Direkter Import-Button sichtbar & öffnet Import-Panel
      const importBtn = page.getByTestId("workbench-import-knopf");
      await expect(importBtn).toBeVisible();
      await importBtn.click();
      await expect(page.getByTestId("import-stl-datei")).toBeVisible();
      await expect(page.getByTestId("import-datei")).toBeVisible();

      // Bauteil anlegen, damit ungespeicherter Projektzustand entsteht
      await page.getByTestId("gk-b").fill("80");
      await page.getByTestId("gk-t").fill("50");
      await page.getByTestId("gk-h").fill("6");
      await page.getByTestId("gk-hinzu").click();
      await expect(page.getByTestId("teil-mass")).toContainText("80 × 50 × 6 mm");

      // Aufgabe 3: Bohrung-Werkzeug aktivieren & wieder abbrechen
      await page.getByTestId("werkzeug-bohrung").click();
      await expect(page.getByTestId("bohrung-setzen")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("bohrung-setzen")).toBeHidden();

      // Aufgabe 2: Header-Button "Zur Startseite" + Projekt bleibt erhalten
      await page.getByTestId("zur-startseite").click();
      await expect(page.getByTestId("neues-bauteil")).toBeVisible();
      const fortsetzen = page.getByRole("button", { name: /Aktuelles Projekt fortsetzen/i });
      await expect(fortsetzen).toBeVisible();

      // Einstellungen öffnen und per "Zurück zum Projekt" wieder zurückkehren -> Maße noch da
      await page.getByTestId("einstellungen-oeffnen").click();
      const zurueck = page.getByTestId("einstellungen-zurueck");
      await expect(zurueck).toBeVisible();
      await zurueck.click();
      await expect(page.getByTestId("teil-mass")).toContainText("80 × 50 × 6 mm");

      expect(errors).toEqual([]);
    });
  }
});
