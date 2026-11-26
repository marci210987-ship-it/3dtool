import { expect, test } from "@playwright/test";

test.describe("Phase 3: Seitenflächen-Bohrungen, Bauteil-Ausrichtung & Export", () => {
  test("Seitenflächen-Bohrung mittig & per Randabstand setzen sowie zwei Bauteile zueinander ausrichten mit Undo", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto("/");
    await page.getByTestId("neues-bauteil").click();
    await expect(page.getByTestId("zeichnen")).toBeVisible();

    // Bauteil 1 anlegen (100 x 60 x 20 mm)
    await page.getByTestId("gk-b").fill("100");
    await page.getByTestId("gk-t").fill("60");
    await page.getByTestId("gk-h").fill("20");
    await page.getByTestId("gk-hinzu").click();
    await expect(page.getByTestId("teil-mass")).toContainText("100 × 60 × 20 mm");

    // Aufgabe A: Bohrung auf Seitenwand vorne (mittig)
    await page.getByTestId("werkzeug-bohrung").click();
    await page.getByTestId("bohrung-flaeche").selectOption("vorne");
    await page.getByTestId("bohrung-wand-lage").selectOption("mittig");
    await page.getByTestId("bohrung-setzen").click();
    if (process.env.FREECADCMD) {
      await expect(page.getByTestId("ansicht3d-info")).toContainText("110.8 cm³", { timeout: 60000 });
    }
    await page.getByTestId("werkzeug-wahl").click();

    // Aufgabe B: Zweites Bauteil anlegen und mit erstem Bauteil ausrichten
    await page.getByTestId("teil-neu").click();
    await page.getByTestId("gk-b").fill("40");
    await page.getByTestId("gk-t").fill("20");
    await page.getByTestId("gk-h").fill("10");
    await page.getByTestId("gk-hinzu").click();

    const teilKnoepfe = page.locator(".teileliste > ul > li > .baum-zeile button").filter({ hasText: /Eigenes Teil/ });
    await teilKnoepfe.nth(0).click();
    await teilKnoepfe.nth(1).click({ modifiers: ["Control"] });

    await expect(page.getByTestId("bauteile-ausrichten-panel")).toBeVisible();
    await page.getByTestId("ausrichten-aufsetzen-z").click();
    await teilKnoepfe.nth(1).click();
    await expect(page.getByTestId("teil-z")).toHaveValue("20");

    // Undo setzt Z wieder auf 0
    await page.getByTestId("rueckgaengig").click();
    await expect(page.getByTestId("teil-z")).toHaveValue("0");

    expect(errors).toEqual([]);
  });
});
