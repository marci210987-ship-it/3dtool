import { expect, test } from "@playwright/test";

test("Phase 2.1 Abnahmeszenario: Flansch Ø 90×5 mm, Mittelloch Ø 14 mm, 10er Lochkreis Ø 12 mm auf TK Ø 65 mm ohne Scrollen", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/");

  // 1. Startseite: CAD-Editor als Hauptfunktion starten
  await page.getByTestId("neues-bauteil").click();
  await expect(page.getByTestId("zeichnen")).toBeVisible();
  await page.getByTestId("ansicht-modus-split").click();

  // Kein vertikales Scrollen der gesamten Seite
  const scrollOk = await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 4);
  expect(scrollOk).toBe(true);

  // 2. Grundkörper: Zylinder Ø 90 mm, Dicke 5 mm
  await page.getByTestId("gk-art").selectOption("zylinder");
  await page.getByTestId("gk-d").fill("90");
  await page.getByTestId("gk-h").fill("5");
  await page.getByTestId("gk-hinzu").click();

  // 3. Eigenständiges Bohrungswerkzeug: Mittelloch Ø 14 mm
  await page.getByTestId("werkzeug-bohrung").click();
  await page.getByTestId("bohrung-d").fill("14");
  await page.getByTestId("bohrung-lage").selectOption("mittig");
  await page.getByTestId("bohrung-setzen").click();

  // 4. Eigenständiges Lochkreis-Werkzeug: 10 Bohrungen Ø 12 mm auf Teilkreis Ø 65 mm
  await page.getByTestId("werkzeug-lochkreis").click();
  await page.getByTestId("lk-anzahl").fill("10");
  await page.getByTestId("lk-bohrung-d").fill("12");
  await page.getByTestId("lk-teilkreis-d").fill("65");
  await page.getByTestId("lk-startwinkel").fill("0");
  await page.getByTestId("lochkreis-erzeugen").click();

  // Keine Geometrie-Warnung (alle Bohrungen liegen im 90 mm Grundkörper)
  await expect(page.getByTestId("geometrie-warnung")).toHaveCount(0);
  await expect(page.getByTestId("teil-mass")).toContainText("90 × 90 × 5 mm");

  // 5. Ansichts-Umschalter prüfen (Geteilt ist aktiv, 2D/3D/Einpassen funktionieren)
  await expect(page.getByTestId("ansicht-modus-split")).toHaveClass(/aktiv/);
  await page.getByTestId("ansicht-einpassen").click();

  // 6. Live-3D-Vorschau & Export (mit FreeCAD)
  if (process.env.FREECADCMD) {
    await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
    await expect(page.getByTestId("ansicht3d-info")).toContainText("90 × 90 × 5 mm");

    await page.getByTestId("weiter-export").click();
    await page.getByTestId("erzeugen").click();
    await expect(page.getByTestId("export-erfolg")).toBeVisible({ timeout: 90000 });
    await expect(page.locator(".dateien a", { hasText: "STL" }).first()).toBeVisible();
    await expect(page.locator(".dateien a", { hasText: "3MF" }).first()).toBeVisible();
  }
});
