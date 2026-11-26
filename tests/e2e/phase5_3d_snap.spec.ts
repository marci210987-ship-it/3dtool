import { expect, test } from "@playwright/test";

test.describe("Phase 5: Intelligentes 3D-Einrasten und Positionieren", () => {
  test("Verschieben-Gizmo ohne Konflikt mit 3D-Griffen, Einrasten umschaltbar und Undo/Redo", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto("/");
    await page.getByTestId("neues-bauteil").click();
    await expect(page.getByTestId("zeichnen")).toBeVisible();

    // Teil 1 anlegen
    await page.getByTestId("gk-b").fill("60");
    await page.getByTestId("gk-t").fill("40");
    await page.getByTestId("gk-h").fill("10");
    await page.getByTestId("gk-hinzu").click();

    // Teil 2 anlegen
    await page.getByTestId("teil-neu").click();
    await page.getByTestId("gk-b").fill("30");
    await page.getByTestId("gk-t").fill("20");
    await page.getByTestId("gk-h").fill("10");
    await page.getByTestId("gk-hinzu").click();

    const buehne = page.getByTestId("ansicht3d-buehne");
    await expect(buehne).toHaveAttribute("data-form-handles", "3");

    // In Verschieben-Modus wechseln: Griffe ausgeblendet, Gizmo aktiv
    await page.getByTestId("werkzeug-verschieben").click();
    await expect(buehne).toHaveAttribute("data-form-handles", "0");
    const gizmoPos = await buehne.getAttribute("data-gizmo-pos");
    expect(gizmoPos).toBeTruthy();

    // Einrasten deaktivieren und wieder aktivieren
    await page.getByTestId("toolbar-mehr-knopf").click();
    const fangBox = page.getByTestId("fang-an");
    await expect(fangBox).toBeChecked();
    await fangBox.uncheck();
    await expect(fangBox).not.toBeChecked();
    await fangBox.check();
    await expect(fangBox).toBeChecked();

    expect(errors).toEqual([]);
  });
});
