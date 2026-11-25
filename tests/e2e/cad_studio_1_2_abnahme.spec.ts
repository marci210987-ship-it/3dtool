import { expect, test } from "@playwright/test";

const FREECAD = process.env.FREECADCMD;

test.describe("CAD Studio 1.2 – DOM-Layout- & Visuelle Abnahme", () => {
  test("Verbindliche Layout-Kriterien, 3D-Canvas >= 90%, leeres Projekt ohne Fehler, Hell & Dunkel", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/");

    // Startseite Hell & Dunkel
    await expect(page.getByTestId("neues-bauteil")).toBeVisible();
    await expect(page.getByTestId("start-oeffnen-label")).toBeVisible();
    await page.screenshot({ path: "docs/screenshots/v1_2-startseite-hell.png" });
    await page.getByTestId("theme-select").selectOption("dark");
    await page.waitForTimeout(150);
    await page.screenshot({ path: "docs/screenshots/v1_2-startseite-dunkel.png" });

    // Leeres Projekt öffnen -> Standardansicht ist 3D, keine roten Fehlermeldungen
    await page.getByTestId("neues-bauteil").click();
    await expect(page.getByTestId("zeichnen")).toBeVisible();
    await expect(page.getByTestId("ansicht-modus-3d")).toHaveClass(/aktiv/);
    await expect(page.getByTestId("ansicht3d-fehler")).toHaveCount(0);
    await expect(page.getByTestId("zeichnen-fehler")).toHaveCount(0);
    await expect(page.getByTestId("ansicht3d-leer")).toBeVisible();
    await expect(page.getByTestId("ansichten-wuerfel")).toBeVisible();
    await expect(page.getByTestId("workbench-statusleiste")).toBeVisible();

    await page.screenshot({ path: "docs/screenshots/v1_2-leer-dunkel.png" });
    await page.getByTestId("theme-select").selectOption("light");
    await page.waitForTimeout(150);
    await page.screenshot({ path: "docs/screenshots/v1_2-leer-hell.png" });

    // DOM-Abmessungen prüfen: volle Breite, rechts abschließend, 3D-Canvas >= 90% der Fläche-3D-Höhe
    const layout3d = await page.evaluate(() => {
      const rechts = document.querySelector(".workbench-rechts")?.getBoundingClientRect();
      const flaeche3d = document.querySelector(".flaeche-3d")?.getBoundingClientRect();
      const canvas = document.querySelector(".flaeche-3d canvas")?.getBoundingClientRect();
      return {
        vw: window.innerWidth,
        vh: window.innerHeight,
        docScrollY: document.documentElement.scrollHeight <= window.innerHeight + 4,
        docScrollX: document.documentElement.scrollWidth <= window.innerWidth + 2,
        rechtsRight: rechts ? rechts.right : 0,
        canvasRatio: flaeche3d && canvas ? canvas.height / flaeche3d.height : 0,
      };
    });
    expect(layout3d.docScrollY).toBe(true);
    expect(layout3d.docScrollX).toBe(true);
    expect(layout3d.rechtsRight).toBeGreaterThanOrEqual(layout3d.vw - 16);
    expect(layout3d.canvasRatio).toBeGreaterThanOrEqual(0.9);

    // Montagewinkel konstruieren (60x40x5 + 60x5x40)
    await page.getByTestId("gk-art").selectOption("platte");
    await page.getByTestId("gk-b").fill("60");
    await page.getByTestId("gk-t").fill("40");
    await page.getByTestId("gk-h").fill("5");
    await page.getByTestId("gk-hinzu").click();

    await page.getByTestId("gk-b").fill("60");
    await page.getByTestId("gk-t").fill("5");
    await page.getByTestId("gk-h").fill("40");
    await page.getByTestId("gk-hinzu").click();

    // Abmessungen (Breite, Tiefe, Höhe) stehen unmittelbar zusammen am Anfang des Inspectors
    const abmText = await page.locator(".prop-gruppe").first().innerText();
    expect(abmText).toContain("Breite");
    expect(abmText).toContain("Tiefe");
    expect(abmText).toContain("Höhe");

    if (FREECAD) {
      await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
    }
    await page.screenshot({ path: "docs/screenshots/v1_2-3d-hell.png" });
    await page.getByTestId("theme-select").selectOption("dark");
    await page.waitForTimeout(150);
    await page.screenshot({ path: "docs/screenshots/v1_2-3d-dunkel.png" });

    // Geteilte Ansicht (Hell & Dunkel)
    await page.getByTestId("ansicht-modus-split").click();
    await page.waitForTimeout(150);
    await page.screenshot({ path: "docs/screenshots/v1_2-split-dunkel.png" });
    await page.getByTestId("theme-select").selectOption("light");
    await page.waitForTimeout(150);
    await page.screenshot({ path: "docs/screenshots/v1_2-split-hell.png" });

    // 2D-Ansicht im Dark Mode prüfen (Hintergrund muss dunkel sein, nicht weiß)
    await page.getByTestId("theme-select").selectOption("dark");
    await page.getByTestId("ansicht-modus-2d").click();
    await page.waitForTimeout(150);
    const svgBgDark = await page.getByTestId("zeichenblatt").evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(svgBgDark).not.toBe("rgb(255, 255, 255)");
    await page.screenshot({ path: "docs/screenshots/v1_2-2d-dunkel.png" });

    // Bohrungswerkzeug & Lochkreiswerkzeug Screenshots
    await page.getByTestId("theme-select").selectOption("light");
    await page.getByTestId("ansicht-modus-split").click();
    await page.getByTestId("werkzeug-bohrung").click();
    await expect(page.getByTestId("bohrung-panel")).toBeVisible();
    await page.screenshot({ path: "docs/screenshots/v1_2-bohrung-hell.png" });

    await page.getByTestId("theme-select").selectOption("dark");
    await page.getByTestId("werkzeug-lochkreis").click();
    await expect(page.getByTestId("lochkreis-panel")).toBeVisible();
    await page.waitForTimeout(150);
    await page.screenshot({ path: "docs/screenshots/v1_2-lochkreis-dunkel.png" });

    // Exportdialog Screenshot
    await page.getByTestId("theme-select").selectOption("light");
    await page.getByTestId("weiter-export").click();
    await expect(page.getByTestId("export-dialog")).toBeVisible();
    await page.waitForTimeout(150);
    await page.screenshot({ path: "docs/screenshots/v1_2-export-hell.png" });
  });
});
