import { expect, test } from "@playwright/test";

test.describe("Phase 10: Stabilisierung, parametrische Konstruktion und Bedienbarkeit", () => {
  test("Keine blauen Auswahlmarkierungen ohne Auswahl, Nachbarformen beim Verschieben sichtbar, Escape und Kanten-Revisionsschutz", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto("/");
    await page.getByTestId("neues-bauteil").click();
    await expect(page.getByTestId("zeichnen")).toBeVisible();

    // Grundkörper 60 x 40 x 10 mm + zweite Form hinzufügen
    await page.getByTestId("gk-b").fill("60");
    await page.getByTestId("gk-t").fill("40");
    await page.getByTestId("gk-h").fill("10");
    await page.getByTestId("gk-hinzu").click();
    await page.getByTestId("gk-b").fill("20");
    await page.getByTestId("gk-t").fill("20");
    await page.getByTestId("gk-h").fill("25");
    await page.getByTestId("gk-hinzu").click();
    await expect(page.locator(".formliste li")).toHaveCount(2);
    await expect(page.getByTestId("workbench-statusleiste")).toContainText("Aktuell", { timeout: 30000 });

    // Escape hebt Auswahl auf -> danach keine blaue Auswahlbox (data-auswahl-box fehlt/leer)
    await page.keyboard.press("Escape");
    const buehne = page.locator(".buehne").first();
    await expect(buehne).not.toHaveAttribute("data-auswahl-box", /.+/);

    // Einzelne Form wählen und Verschieben aktivieren -> alle sichtbaren Netz-Teile bleiben erhalten
    await page.getByTestId("historie-form-1").click();
    await page.getByTestId("werkzeug-verschieben").click();
    await expect(buehne).toHaveAttribute("data-netz-anzahl", "1");
    await expect(buehne).toHaveAttribute("data-sichtbare-mesh-teile", "1");

    // Position per Eingabe verschieben -> alle Formen bleiben sichtbar
    await page.getByTestId("form-x").fill("15");
    await page.getByTestId("form-x").press("Enter");
    await expect(page.getByTestId("workbench-statusleiste")).toContainText("Aktuell", { timeout: 30000 });
    await expect(buehne).toHaveAttribute("data-netz-anzahl", "1");

    // Kanten-Werkzeug: keine blauen Formmarkierungen, ungültiger Radius sperrt Bestätigen
    await page.getByTestId("werkzeug-kante_bearbeiten").click();
    await expect(page.getByTestId("kanten-panel")).toBeVisible();
    const canvas = page.locator(".ansicht3d canvas").first();
    const box = await canvas.boundingBox();
    expect(box).toBeTruthy();
    await page.mouse.click(box!.x + box!.width * 0.5, box!.y + box!.height * 0.5);
    await expect(page.getByTestId("kanten-auswahl-anzahl")).toContainText("1 Kante gewählt");

    if (process.env.FREECADCMD) {
      await page.getByTestId("kanten-wert").fill("40");
      await expect(page.getByTestId("kanten-bestaetigen")).toBeDisabled();
      await expect(page.getByTestId("kanten-fehler")).toBeVisible({ timeout: 30000 });
      await page.getByTestId("kanten-abbrechen").click();
    }

    expect(errors).toEqual([]);
  });
});
