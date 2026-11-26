import { expect, test } from "@playwright/test";

test.describe("Phase 7: Direkt auf Flächen konstruieren", () => {
  test("Auf Ober- und Seitenfläche zeichnen (Aufbauen & Ausschneiden), Undo/Redo und Export", async ({ page }) => {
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

    // Auf Oberseite Kreis aufbauen (Ø 12, H 8 mm)
    await page.getByTestId("werkzeug-flaeche_skizze").click();
    await expect(page.getByTestId("flaeche-skizze-panel")).toBeVisible();
    await page.getByTestId("flaeche-skizze-seite").selectOption("oben");
    await page.getByTestId("flaeche-skizze-kontur").selectOption("kreis");
    await page.getByTestId("flaeche-skizze-op").selectOption("aufbauen");
    await page.getByTestId("flaeche-skizze-d").fill("12");
    await page.getByTestId("flaeche-skizze-tiefe").fill("8");
    await page.getByTestId("flaeche-skizze-anwenden").click();
    await expect(page.locator(".formliste li")).toHaveCount(2);

    // Undo / Redo prüfen
    await page.getByTestId("rueckgaengig").click();
    await expect(page.locator(".formliste li")).toHaveCount(1);
    await page.getByTestId("wiederholen").click();
    await expect(page.locator(".formliste li")).toHaveCount(2);

    // Auf Seitenwand vorne Rechteck-Tasche ausschneiden (10 x 6 mm, Tiefe 5 mm)
    await page.getByTestId("werkzeug-flaeche_skizze").click();
    await page.getByTestId("flaeche-skizze-seite").selectOption("vorne");
    await page.getByTestId("flaeche-skizze-kontur").selectOption("rechteck");
    await page.getByTestId("flaeche-skizze-op").selectOption("abziehen");
    await page.getByTestId("flaeche-skizze-b").fill("10");
    await page.getByTestId("flaeche-skizze-h").fill("6");
    await page.getByTestId("flaeche-skizze-tiefe").fill("5");
    await page.getByTestId("flaeche-skizze-anwenden").click();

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
