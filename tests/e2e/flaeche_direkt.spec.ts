import { expect, test } from "@playwright/test";

test.describe("Direkt auf einer Körperfläche zeichnen", () => {
  test("Fläche wählen, Kontur bemaßen, ausschneiden, rückgängig und Werkzeuge bleiben nutzbar", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await page.getByTestId("neues-bauteil").click();
    await expect(page.getByTestId("zeichnen")).toBeVisible();

    await page.getByTestId("gk-b").fill("60");
    await page.getByTestId("gk-t").fill("40");
    await page.getByTestId("gk-h").fill("20");
    await page.getByTestId("gk-hinzu").click();

    await page.getByTestId("werkzeug-flaeche_skizze").click();
    await expect(page.getByTestId("flaeche-direkt-panel")).toBeVisible();
    await expect(page.getByTestId("flaeche-direkt-hinweis")).toBeVisible();
    await expect(page.getByTestId("flaeche-skizze-panel")).toBeVisible();

    const buehne = page.getByTestId("ansicht3d-buehne");
    if (process.env.FREECADCMD) {
      await expect(buehne).toHaveAttribute("data-netz-anzahl", "1", { timeout: 90000 });
      const box = await buehne.boundingBox();
      expect(box).toBeTruthy();
      const ziele = [
        [0.5, 0.42],
        [0.58, 0.48],
        [0.42, 0.5],
        [0.5, 0.55],
      ];
      for (const [fx, fy] of ziele) {
        if (await page.getByTestId("flaeche-direkt-zeichnen").isVisible().catch(() => false)) break;
        await buehne.click({ position: { x: box!.width * fx, y: box!.height * fy } });
      }
      const gezeichnet = page.getByTestId("flaeche-direkt-zeichnen");
      await expect(gezeichnet, "Klick auf den Körper hat keine ebene Fläche gewählt").toBeVisible();
      if (await gezeichnet.isVisible().catch(() => false)) {
        await gezeichnet.click();
        await page.getByTestId("flaeche-direkt-werkzeug-rechteck").click();
        await page.getByTestId("flaeche-direkt-b").fill("12");
        await page.getByTestId("flaeche-direkt-h").fill("8");
        await page.getByTestId("flaeche-direkt-tiefe").fill("4");
        await page.getByTestId("flaeche-direkt-op-ausschneiden").click();
        await expect(page.getByTestId("flaeche-feature-liste")).toContainText("Tasche");
        await page.getByTestId("rueckgaengig").click();
        await expect(page.getByTestId("flaeche-feature-liste")).toHaveCount(0);
        await page.getByTestId("wiederholen").click();
        await expect(page.getByTestId("flaeche-feature-liste")).toContainText("Tasche");
      } else {
        const meldung = await page.getByTestId("flaeche-direkt-gebogen").textContent().catch(() => "");
        expect(meldung ?? "", "Klick auf die Vorschau hat keine ebene Fläche gewählt").toContain("Fläche");
      }
    }

    await page.getByTestId("messen-an").click();
    await expect(page.getByTestId("messen-an")).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("messen-an").click();
    await page.getByTestId("werkzeug-drehen").click();
    await page.getByTestId("werkzeug-wahl").click();
    await expect(page.getByTestId("fang-an").first()).toBeVisible();
    expect(errors).toEqual([]);
  });
});
