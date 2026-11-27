import { expect, test } from "@playwright/test";

test.describe("Phase 10.2: Abschließende Stabilitätskorrekturen", () => {
  test("Kantenvalidierung blockiert ungültige 40-mm-Verrundung im Live-Browser und STL/3MF/STEP-Export funktioniert", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto("/");
    await page.getByTestId("neues-bauteil").click();
    await expect(page.getByTestId("zeichnen")).toBeVisible();

    await page.getByTestId("gk-b").fill("40");
    await page.getByTestId("gk-t").fill("30");
    await page.getByTestId("gk-h").fill("10");
    await page.getByTestId("gk-hinzu").click();
    await expect(page.getByTestId("historie-form-0")).toBeVisible();
    await expect(page.getByTestId("workbench-statusleiste")).toContainText("Aktuell", { timeout: 30000 });

    // Kanten-Werkzeug öffnen, 40 mm eingeben -> Bestätigen muss blockiert bleiben
    await page.getByTestId("werkzeug-kante_bearbeiten").click();
    await expect(page.getByTestId("kanten-panel")).toBeVisible();
    await page.getByTestId("kanten-wert").fill("40");
    await expect(page.getByTestId("kanten-bestaetigen")).toBeDisabled();
    await page.getByTestId("kanten-abbrechen").click();
    await expect(page.getByTestId("kanten-panel")).toBeHidden();

    // STL/3MF/STEP-Export mit gültigem Grundkörper prüfen
    if (process.env.FREECADCMD) {
      await page.getByTestId("weiter-export").click();
      await page.getByTestId("erzeugen").click();
      await expect(page.getByTestId("export-erfolg")).toBeVisible({ timeout: 90000 });
      await expect(page.locator(".dateien a", { hasText: "STL" }).first()).toBeVisible();
      await expect(page.locator(".dateien a", { hasText: "3MF" }).first()).toBeVisible();
      await expect(page.locator(".dateien a", { hasText: "STEP" }).first()).toBeVisible();
    }

    expect(errors).toEqual([]);
  });
});
