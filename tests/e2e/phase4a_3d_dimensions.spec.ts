import { expect, test } from "@playwright/test";

test.describe("Phase 4A: Direkte Maßeingabe im 3D-Modell", () => {
  test("Quader in 3D direkt per Maßeingabe ändern, Escape verwerfen, Undo/Redo und Kamerabewegung", async ({ page }) => {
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
    await expect(page.getByTestId("teil-mass")).toContainText("40 × 25 × 10 mm");

    // 3D-Maßlabels sichtbar
    await expect(page.getByTestId("dim3d-breite")).toContainText("40 mm");
    await expect(page.getByTestId("dim3d-tiefe")).toContainText("25 mm");
    await expect(page.getByTestId("dim3d-hoehe")).toContainText("10 mm");

    // Breite direkt auf 55,5 mm ändern
    await page.getByTestId("dim3d-breite").click();
    const eingabe = page.getByTestId("dim3d-eingabe");
    await eingabe.fill("55,5");
    await eingabe.press("Enter");
    await expect(page.getByTestId("dim3d-breite")).toContainText("55,5 mm");
    await expect(page.getByTestId("teil-mass")).toContainText("55.5 × 25 × 10 mm");

    // Escape verwirft Änderung
    await page.getByTestId("dim3d-tiefe").click();
    await page.getByTestId("dim3d-eingabe").fill("99");
    await page.getByTestId("dim3d-eingabe").press("Escape");
    await expect(page.getByTestId("dim3d-tiefe")).toContainText("25 mm");

    // Undo / Redo
    await page.getByTestId("rueckgaengig").click();
    await expect(page.getByTestId("dim3d-breite")).toContainText("40 mm");
    await page.getByTestId("wiederholen").click();
    await expect(page.getByTestId("dim3d-breite")).toContainText("55,5 mm");

    // Kamerabewegung (Orbit + Zoom) lässt Maßlabels sichtbar und ohne Fehler
    const box = await page.getByTestId("ansicht3d-buehne").boundingBox();
    if (box) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 + 30);
      await page.mouse.up();
      await page.mouse.wheel(0, -120);
    }
    await expect(page.getByTestId("dim3d-breite")).toBeVisible();

    expect(errors).toEqual([]);
  });
});
