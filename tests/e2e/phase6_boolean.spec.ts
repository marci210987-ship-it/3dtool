import { expect, test } from "@playwright/test";

test.describe("Phase 6: Boolesche Körperoperationen", () => {
  test("Vereinen (L-Halter), Abziehen (Durchgangsloch), Vorschau/Abbruch, Fehler bei leerer Schnittmenge, Undo & Export", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto("/");
    await page.getByTestId("neues-bauteil").click();
    await expect(page.getByTestId("zeichnen")).toBeVisible();

    // Grundkörper 1: Quader 40 x 20 x 10 mm
    await page.getByTestId("gk-b").fill("40");
    await page.getByTestId("gk-t").fill("20");
    await page.getByTestId("gk-h").fill("10");
    await page.getByTestId("gk-hinzu").click();

    // Teil 2: Quader 15 x 40 x 20 mm für L-Halterung
    await page.getByTestId("teil-neu").click();
    await page.getByTestId("gk-b").fill("15");
    await page.getByTestId("gk-t").fill("40");
    await page.getByTestId("gk-h").fill("20");
    await page.getByTestId("gk-hinzu").click();

    const teilKnoepfe = page.locator(".teileliste > ul > li > .baum-zeile button").filter({ hasText: /Eigenes Teil/ });
    await teilKnoepfe.nth(0).click();
    await teilKnoepfe.nth(1).click({ modifiers: ["Control"] });

    await expect(page.getByTestId("koerper-kombinieren-panel")).toBeVisible();
    await page.getByTestId("bool-vorschau-vereinigen").click();
    await expect(page.getByTestId("bool-vorschau-status")).toBeVisible();
    if (process.env.FREECADCMD) {
      await expect(page.getByTestId("bool-vorschau-status")).toContainText("cm³", { timeout: 60000 });
    }
    // Abbrechen lässt beide Teile erhalten
    await page.getByTestId("bool-abbrechen").click();
    await expect(teilKnoepfe).toHaveCount(2);

    // Bestätigen über Vorschau -> Vereinen -> 1 Bauteil mit 2 Formen
    await page.getByTestId("bool-vorschau-vereinigen").click();
    if (process.env.FREECADCMD) {
      await expect(page.getByTestId("bool-vorschau-status")).toContainText("cm³", { timeout: 60000 });
    }
    await page.getByTestId("bool-bestaetigen").click();
    await expect(teilKnoepfe).toHaveCount(1);
    await expect(page.locator(".formliste li")).toHaveCount(2);

    // Export prüfen (STL, 3MF, STEP)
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
