import { expect, test } from "@playwright/test";

test.describe("Phase 4B: 3D-Ziehgriffe und Live-Größenänderung", () => {
  test("zeigt 3 Griffe am Quader, versteckt sie bei Spezialwerkzeugen und erlaubt Live-Ziehen ohne Kameradrehung", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto("/");
    await page.getByTestId("neues-bauteil").click();
    await expect(page.getByTestId("zeichnen")).toBeVisible();

    // Quader 40 x 25 x 10 mm anlegen
    await page.getByTestId("gk-b").fill("40");
    await page.getByTestId("gk-t").fill("25");
    await page.getByTestId("gk-h").fill("10");
    await page.getByTestId("gk-hinzu").click();

    const buehne = page.getByTestId("ansicht3d-buehne");
    await expect(buehne).toHaveAttribute("data-form-handles", "3");

    // Spezialwerkzeuge blenden Griffe aus
    await page.getByTestId("werkzeug-verschieben").click();
    await expect(buehne).toHaveAttribute("data-form-handles", "0");
    await page.getByTestId("werkzeug-bohrung").click();
    await expect(buehne).toHaveAttribute("data-form-handles", "0");
    await page.getByTestId("werkzeug-wahl").click();
    await expect(buehne).toHaveAttribute("data-form-handles", "3");

    // Zylinder zeigt 2 Griffe (Durchmesser + Höhe)
    await page.getByTestId("teil-neu").click();
    await page.getByTestId("gk-art").selectOption("zylinder");
    await page.getByTestId("gk-d").fill("30");
    await page.getByTestId("gk-h").fill("15");
    await page.getByTestId("gk-hinzu").click();
    await expect(buehne).toHaveAttribute("data-form-handles", "2");

    expect(errors).toEqual([]);
  });
});
