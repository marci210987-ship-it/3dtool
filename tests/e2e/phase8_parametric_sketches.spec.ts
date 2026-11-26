import { expect, test } from "@playwright/test";

test.describe("Phase 8: Freie Skizzen und geometrische Abhängigkeiten", () => {
  test("Freie Skizze mit Rechteck und Innenkreis erstellen, bemaßen, extrudieren, Undo/Redo, neu laden und exportieren", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto("/");
    await page.getByTestId("neues-bauteil").click();
    await expect(page.getByTestId("zeichnen")).toBeVisible();

    // Grundkörper 60 x 40 x 10 mm
    await page.getByTestId("gk-b").fill("60");
    await page.getByTestId("gk-t").fill("40");
    await page.getByTestId("gk-h").fill("10");
    await page.getByTestId("gk-hinzu").click();
    await expect(page.locator(".formliste li")).toHaveCount(1);

    // Skizzen-Modus öffnen
    await page.getByTestId("werkzeug-skizze").click();
    await expect(page.getByTestId("skizze-panel")).toBeVisible();

    // Rechteck + Innenkreis hinzufügen
    await page.getByTestId("skizze-add-rechteck").click();
    await page.getByTestId("skizze-add-kreis").click();
    await expect(page.getByTestId("skizze-profil-status")).toContainText("Geschlossenes Profil");

    // Skizze auf Oberseite anwenden (Rechteck-Polygon + Innenkreis)
    await page.getByTestId("skizze-anwenden").click();
    await expect(page.locator(".formliste li")).toHaveCount(3);

    // Undo / Redo prüfen
    await page.getByTestId("rueckgaengig").click();
    await expect(page.locator(".formliste li")).toHaveCount(1);
    await page.getByTestId("wiederholen").click();
    await expect(page.locator(".formliste li")).toHaveCount(3);

    // Gespeicherte Skizze über Auswahlfeld erneut laden (Skizzen-Modus wieder öffnen)
    await page.getByTestId("werkzeug-skizze").click();
    const laden = page.getByTestId("skizze-laden");
    const optionWert = await laden.locator("option").nth(1).getAttribute("value");
    expect(optionWert).toBeTruthy();
    await laden.selectOption(optionWert!);
    await expect(page.getByTestId("skizze-elemente-liste").locator("li")).toHaveCount(2);

    // Export (STL, 3MF, STEP)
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
