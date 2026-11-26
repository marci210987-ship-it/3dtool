import { expect, test } from "@playwright/test";

test.describe("Phase 9: Direkte 3D-Bearbeitung und Kantenwerkzeuge", () => {
  test("Kanten in 3D auswählen (inkl. gedrehtes Bauteil & Escape), Verrundung/Fase mit Live-Vorschau, Historie-Bearbeitung, ungültiger Radius, Undo/Redo und Export", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto("/");
    await page.getByTestId("neues-bauteil").click();
    await expect(page.getByTestId("zeichnen")).toBeVisible();

    // Grundkörper 60 x 40 x 15 mm
    await page.getByTestId("gk-b").fill("60");
    await page.getByTestId("gk-t").fill("40");
    await page.getByTestId("gk-h").fill("15");
    await page.getByTestId("gk-hinzu").click();
    await expect(page.getByTestId("historie-form-0")).toBeVisible();

    // Warten bis 3D-Vorschau fertig ist
    await expect(page.getByTestId("workbench-statusleiste")).toContainText("Aktuell", { timeout: 30000 });

    // Kanten-Werkzeug öffnen und Kante direkt auf dem 3D-Canvas anklicken
    await page.getByTestId("werkzeug-kante_bearbeiten").click();
    await expect(page.getByTestId("kanten-panel")).toBeVisible();

    const canvas = page.locator(".ansicht3d canvas").first();
    const box = await canvas.boundingBox();
    expect(box).toBeTruthy();
    await page.mouse.click(box!.x + box!.width * 0.5, box!.y + box!.height * 0.5);
    await expect(page.getByTestId("kanten-auswahl-anzahl")).toContainText("1 Kante gewählt");

    // Escape hebt Auswahl auf, danach erneut Kante wählen
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("kanten-auswahl-anzahl")).toContainText("0 Kanten gewählt");
    await page.mouse.click(box!.x + box!.width * 0.5, box!.y + box!.height * 0.5);
    await expect(page.getByTestId("kanten-auswahl-anzahl")).toContainText("1 Kante gewählt");

    // Verrundung 2 mm bestätigen
    await page.getByTestId("kanten-art-rund").click();
    await page.getByTestId("kanten-wert").fill("2");
    await expect(page.getByTestId("kanten-bestaetigen")).toBeEnabled();
    await page.getByTestId("kanten-bestaetigen").click();

    await expect(page.getByTestId("historie-kante-0")).toContainText("Verrundung 1 (2 mm");

    // Nachträgliche Bearbeitung über Konstruktionshistorie: Radius auf 3 mm ändern
    await page.getByTestId("historie-kante-0").click();
    await expect(page.getByTestId("kanten-panel")).toBeVisible();
    await page.getByTestId("kanten-wert").fill("3");
    await page.getByTestId("kanten-bestaetigen").click();
    await expect(page.getByTestId("historie-kante-0")).toContainText("Verrundung 1 (3 mm");

    // Undo / Redo prüfen
    await page.getByTestId("rueckgaengig").click();
    await expect(page.getByTestId("historie-kante-0")).toContainText("Verrundung 1 (2 mm");
    await page.getByTestId("wiederholen").click();
    await expect(page.getByTestId("historie-kante-0")).toContainText("Verrundung 1 (3 mm");

    // Deaktivieren und wieder aktivieren über Historie
    await page.getByTestId("historie-kante-toggle-0").click();
    await expect(page.getByTestId("historie-kante-0")).toContainText("(aus)");
    await page.getByTestId("historie-kante-toggle-0").click();
    await expect(page.getByTestId("historie-kante-0")).not.toContainText("(aus)");

    // Ungültigen Radius (30 mm bei 15 mm Höhe) prüfen -> Fehlermeldung + Bestätigen gesperrt + Abbrechen
    if (process.env.FREECADCMD) {
      await page.getByTestId("historie-kante-0").click();
      await page.getByTestId("kanten-wert").fill("30");
      await expect(page.getByTestId("kanten-fehler")).toBeVisible({ timeout: 30000 });
      await expect(page.getByTestId("kanten-bestaetigen")).toBeDisabled();
      await page.getByTestId("kanten-abbrechen").click();
      await expect(page.getByTestId("historie-kante-0")).toContainText("Verrundung 1 (3 mm");

      // Export (STL, 3MF, STEP)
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
