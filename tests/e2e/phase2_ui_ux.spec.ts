import { expect, test } from "@playwright/test";

test.describe("Phase 2 Oberfläche & Responsive Layout", () => {
  for (const vp of [
    { width: 920, height: 720 },
    { width: 1280, height: 720 },
    { width: 1366, height: 768 },
    { width: 1920, height: 1080 },
  ]) {
    test(`kein horizontales Scrollen und sauberer Ansichts-Wechsel (${vp.width}x${vp.height})`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (err) => errors.push(err.message));

      await page.setViewportSize(vp);
      await page.goto("/");
      await page.getByTestId("neues-bauteil").click();
      await expect(page.getByTestId("zeichnen")).toBeVisible();

      // Prüfe horizontales Scrollen
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      expect(overflow).toBe(false);

      // Auswahlkarte sichtbar
      await expect(page.getByTestId("auswahl-karte")).toBeVisible();

      // Zwischen 3D, Geteilt und 2D wechseln
      await page.getByTestId("ansicht-modus-split").click();
      await expect(page.locator(".flaeche-2d")).toBeVisible();
      await expect(page.locator(".flaeche-3d")).toBeVisible();

      await page.getByTestId("ansicht-modus-2d").click();
      await expect(page.locator(".flaeche-2d")).toBeVisible();

      await page.getByTestId("ansicht-modus-3d").click();
      await expect(page.locator(".flaeche-3d")).toBeVisible();

      expect(errors).toEqual([]);
    });
  }

  test("Bedienhinweis für 2D-Werkzeug in 3D-Ansicht und Wechsel in geteilte Ansicht", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/");
    await page.getByTestId("neues-bauteil").click();

    await page.getByTestId("toolbar-mehr-knopf").click();
    await page.getByTestId("werkzeug-langloch").click();
    await expect(page.getByTestId("werkzeug-bedienhinweis")).toContainText("2D- oder geteilte Ansicht");
    await page.getByTestId("hinweis-zu-2d").click();
    await expect(page.locator(".flaeche-2d")).toBeVisible();
  });
});
