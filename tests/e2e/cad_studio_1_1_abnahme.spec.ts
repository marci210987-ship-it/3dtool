import { expect, test } from "@playwright/test";

const FREECAD = process.env.FREECADCMD;

test.describe("CAD Studio 1.1 – AP9 Abnahme, Layout- & Theme-Prüfung", () => {
  test("Montagewinkel (60x40x5 + 60x5x40), Lochkreis-Bearbeitung, 3D-Ansichtenwürfel & Export", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/");
    await page.screenshot({ path: "docs/screenshots/v1_1-startseite.png" });

    await page.getByTestId("neues-bauteil").click();
    await expect(page.getByTestId("zeichnen")).toBeVisible();

    // AP1: 1. Quader 60 x 40 x 5 mm
    await page.getByTestId("gk-art").selectOption("platte");
    await page.getByTestId("gk-b").fill("60");
    await page.getByTestId("gk-t").fill("40");
    await page.getByTestId("gk-h").fill("5");
    await page.getByTestId("gk-hinzu").click();

    // AP1: 2. Quader 60 x 5 x 40 mm -> Höhe 40 mm muss direkt übernommen werden
    await page.getByTestId("gk-b").fill("60");
    await page.getByTestId("gk-t").fill("5");
    await page.getByTestId("gk-h").fill("40");
    await page.getByTestId("gk-hinzu").click();
    await expect(page.getByTestId("teil-mass")).toContainText("60 × 40 × 40 mm");

    // AP5: Lochkreis Live-Vorschau + Erzeugen + nachträgliche Bearbeitung + Warnung
    await page.getByTestId("ansicht-modus-split").click();
    await page.getByTestId("werkzeug-lochkreis").click();
    await expect(page.getByTestId("lochkreis-vorschau")).toBeVisible();
    await page.getByTestId("lk-anzahl").fill("6");
    await page.getByTestId("lk-bohrung-d").fill("5");
    await page.getByTestId("lk-teilkreis-d").fill("24");
    await page.getByTestId("lochkreis-erzeugen").click();
    await expect(page.getByTestId("lk-bestand")).toBeVisible();
    await page.getByTestId("lk-anzahl").fill("8");
    await page.getByTestId("lochkreis-erzeugen").click();
    await expect(page.locator(".formliste li")).toHaveCount(10); // 2 Quader + 8 Bohrungen

    // AP3: Kein horizontales Scrollen in der rechten Eigenschaftenleiste bei Bohrung/Lochkreis
    const rechtsUeberlauf = await page.locator(".workbench-rechts").evaluate((el) => el.scrollWidth <= el.clientWidth + 2);
    expect(rechtsUeberlauf).toBe(true);

    // AP4: Ansichtenwürfel-Knöpfe (Oben/Vorne/Hinten/Links/Rechts)
    if (FREECAD) {
      await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
      await page.getByRole("button", { name: "Hinten", exact: true }).click();
      await page.getByRole("button", { name: "Schräg", exact: true }).click();
    }

    await page.screenshot({ path: "docs/screenshots/v1_1-workbench-hell.png" });

    // AP2: Dunkles Design prüfen & Screenshot
    await page.getByTestId("theme-select").selectOption("dark");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.waitForTimeout(200);
    await page.screenshot({ path: "docs/screenshots/v1_1-workbench-dunkel.png" });
    await page.getByTestId("theme-select").selectOption("light");

    if (FREECAD) {
      await page.getByTestId("weiter-export").click();
      await expect(page.getByTestId("export-dialog")).toBeVisible();
      await page.getByTestId("erzeugen").click();
      await expect(page.getByTestId("export-erfolg")).toBeVisible({ timeout: 90000 });
      await expect(page.getByTestId("bambu-oeffnen").first()).toBeVisible();
      await expect(page.locator(".dateien a", { hasText: "3MF" }).first()).toBeVisible();
      await expect(page.locator(".dateien a", { hasText: "STL" }).first()).toBeVisible();
      await expect(page.locator(".dateien a", { hasText: "STEP" }).first()).toBeVisible();
      await expect(page.locator(".dateien a", { hasText: "FCStd" }).first()).toBeVisible();
    }
  });

  test("Responsive Layout-Matrix (1280x720, 1366x768, 1920x1080, 2560x1440 & Seitenleisten)", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("neues-bauteil").click();
    await page.getByTestId("werkzeug-bohrung").click();

    for (const vp of [
      { width: 1280, height: 720 },
      { width: 1366, height: 768 },
      { width: 1920, height: 1080 },
      { width: 2560, height: 1440 },
    ]) {
      await page.setViewportSize(vp);
      const check = await page.evaluate(() => {
        const rechts = document.querySelector(".workbench-rechts");
        return {
          docScrollY: document.documentElement.scrollHeight <= window.innerHeight + 6,
          docScrollX: document.documentElement.scrollWidth <= window.innerWidth + 2,
          rechtsScrollX: rechts ? rechts.scrollWidth <= rechts.clientWidth + 2 : true,
        };
      });
      expect(check.docScrollY).toBe(true);
      expect(check.docScrollX).toBe(true);
      expect(check.rechtsScrollX).toBe(true);
    }

    // Seitenleisten einklappen & wieder ausklappen
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.getByTestId("links-klappen").click();
    await expect(page.locator(".workbench-links")).toHaveClass(/eingeklappt/);
    await page.getByTestId("rechts-klappen").click();
    await expect(page.locator(".workbench-rechts")).toHaveClass(/eingeklappt/);
    await page.getByTestId("links-klappen").click();
    await page.getByTestId("rechts-klappen").click();
  });
});
