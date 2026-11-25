import { expect, test } from "@playwright/test";

test("Phase 2: Einsteiger-Konstruktionsablauf im Eigenteil-Editor mit Randabständen, 3D-Vorschau und Export", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/");

  // Eigene Teile zeichnen direkt öffnen
  await page.getByTestId("neues-bauteil").click();
  await expect(page.getByTestId("zeichnen")).toBeVisible();
  await page.getByTestId("ansicht-modus-split").click();

  // Vollbild aktivieren und prüfen
  await page.getByTestId("vollbild-an").click();
  await expect(page.getByTestId("zeichnen")).toHaveClass(/vollbild/);

  // Grundkörper Platte 100 x 60 x 6 mm per Maß hinzufügen
  await page.getByTestId("gk-b").fill("100");
  await page.getByTestId("gk-t").fill("60");
  await page.getByTestId("gk-h").fill("6");
  await page.getByTestId("gk-hinzu").click();

  // Mittige Bohrung Ø 12 mm hinzufügen
  await page.getByTestId("gk-art").selectOption("bohrung");
  await page.getByTestId("gk-d").fill("12");
  await page.getByTestId("gk-lage").selectOption("mittig");
  await page.getByTestId("gk-hinzu").click();

  // Eck-Bohrung Ø 5 mm über Randabstände (10 mm von rechts, 10 mm von unten)
  await page.getByTestId("gk-d").fill("5");
  await page.getByTestId("gk-lage").selectOption("rand");
  await page.getByTestId("gk-seite-x").selectOption("rechts");
  await page.getByTestId("gk-ax").fill("10");
  await page.getByTestId("gk-seite-y").selectOption("unten");
  await page.getByTestId("gk-ay").fill("10");
  await page.getByTestId("gk-hinzu").click();

  // Maß direkt an der Platte ändern (100 -> 140 mm) und Mitwandern prüfen
  await page.getByTestId("masse-b").first().click();
  await page.getByTestId("masse-eingabe").fill("140");
  await page.getByTestId("masse-eingabe").press("Enter");
  await expect(page.getByTestId("teil-mass")).toContainText("140 × 60 × 6 mm");

  // 3D-Vorschau aktualisiert sich automatisch (sofern FreeCADCmd verfügbar ist)
  const freecad = process.env.FREECADCMD;
  if (freecad) {
    await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
    await expect(page.getByTestId("ansicht3d-info")).toContainText("140 × 60 × 6 mm");

    // Weiter zur Konstruktion & Export (STL, 3MF, STEP, FCStd)
    await page.getByTestId("weiter-export").click();
    await page.getByTestId("erzeugen").click();
    await expect(page.getByTestId("export-erfolg")).toBeVisible({ timeout: 90000 });
    await expect(page.locator(".dateien a", { hasText: "STL" }).first()).toBeVisible();
    await expect(page.locator(".dateien a", { hasText: "3MF" }).first()).toBeVisible();
    await expect(page.locator(".dateien a", { hasText: "STEP" }).first()).toBeVisible();
    await expect(page.locator(".dateien a", { hasText: "FCStd" }).first()).toBeVisible();
  }
});
