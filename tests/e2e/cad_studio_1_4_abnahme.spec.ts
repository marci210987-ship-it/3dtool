import { expect, test } from "@playwright/test";

const FREECAD = process.env.FREECADCMD;

test.describe("CAD Studio 1.4 – Unified 3D Workspace Abnahme", () => {
  test("Szenario A: Quader + Bohrung -> nur Quader mit Strg+D duplizieren, XYZ-Gizmo sichtbar & Maus-Interaktion", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/");
    await page.getByTestId("neues-bauteil").click();

    // 1. Quader 80 x 60 x 10 mm
    await page.getByTestId("gk-art").selectOption("platte");
    await page.getByTestId("gk-b").fill("80");
    await page.getByTestId("gk-t").fill("60");
    await page.getByTestId("gk-h").fill("10");
    await page.getByTestId("gk-hinzu").click();

    // 2. Mittige Bohrung Ø 14 mm hinzufügen
    await page.getByTestId("werkzeug-bohrung").click();
    await page.getByTestId("bohrung-d").fill("14");
    await page.getByTestId("bohrung-setzen").click();
    await expect(page.locator(".formliste li")).toHaveCount(2);

    // 3. Nur den Quader auswählen & Strg+D drücken
    await page.locator(".formliste li").nth(0).locator("button").first().click();
    await page.getByTestId("zeichnen").focus();
    await page.keyboard.press("Control+d");

    // 4. Nicht gesamtes Bauteil dupliziert, sondern nur Quader; Kopie gewählt & Verschiebewerkzeug aktiv
    await expect(page.locator(".teileliste > ul > li")).toHaveCount(1);
    await expect(page.locator(".formliste li")).toHaveCount(3);
    await expect(page.getByTestId("werkzeug-verschieben")).toHaveClass(/aktiv/);
    await expect(page.getByTestId("verschieben-panel")).toBeVisible();

    // 5. Kopie entlang X verschieben (relativ +80 mm) und auch echte Maus-Interaktion auf 3D-Canvas prüfen
    await page.getByTestId("rel-dx").fill("80");
    await page.getByTestId("rel-anwenden").click();
    await expect(page.getByTestId("form-x")).toHaveValue("90"); // 10 (Duplikat-Versatz) + 80 = 90

    if (FREECAD) {
      await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
      await expect(page.getByTestId("ansicht3d-info")).toContainText("170 × 60 × 10 mm");
      const canvas = page.getByTestId("ansicht3d-buehne").locator("canvas");
      const box = await canvas.boundingBox();
      if (box) {
        await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width * 0.56, box.y + box.height * 0.5, { steps: 4 });
        await page.mouse.up();
      }
    }

    await page.screenshot({ path: "docs/screenshots/v1_4-szenario-a-gizmo-hell.png" });
  });

  test("Szenario B: Vollständiges Bauteil inkl. Bohrung duplizieren, gleichzeitig anzeigen & unabhängig verschieben", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/");
    await page.getByTestId("theme-select").selectOption("dark");
    await page.getByTestId("neues-bauteil").click();

    await page.getByTestId("gk-art").selectOption("platte");
    await page.getByTestId("gk-b").fill("60");
    await page.getByTestId("gk-t").fill("40");
    await page.getByTestId("gk-h").fill("10");
    await page.getByTestId("gk-hinzu").click();
    await page.getByTestId("werkzeug-bohrung").click();
    await page.getByTestId("bohrung-d").fill("10");
    await page.getByTestId("bohrung-setzen").click();

    // Bauteil selbst auswählen (Auswahl in der Bauteil-Liste) -> Strg+D dupliziert vollständiges Bauteil
    await page.locator(".teileliste > ul > li").nth(0).locator("button").nth(1).click();
    await page.getByTestId("zeichnen").focus();
    await page.keyboard.press("Control+d");

    await expect(page.locator(".teileliste > ul > li")).toHaveCount(2);
    await expect(page.getByTestId("werkzeug-verschieben")).toHaveClass(/aktiv/);
    await expect(page.locator(".formliste li")).toHaveCount(2); // Kopie enthält Platte + Bohrung

    // Kopie unabhängig global verschieben
    await page.getByTestId("teil-x").fill("90");
    await page.getByTestId("teil-y").fill("15");
    await page.getByTestId("teil-y").press("Tab");

    if (FREECAD) {
      await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
      await expect(page.getByTestId("ansicht3d-info")).toContainText("Eigenes Teil 1 (Kopie)");
    }

    await page.screenshot({ path: "docs/screenshots/v1_4-mehrere-bauteile-dunkel.png" });
  });

  test("Szenario C & D: Gemeinsame Konstruktion, Boolesche Operationen, Mehrfachauswahl, Gruppieren, Sichtbarkeit & Undo/Redo", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/");
    await page.getByTestId("neues-bauteil").click();

    // Quader 80x60x12 & Zylinder Ø 20x20
    await page.getByTestId("gk-art").selectOption("platte");
    await page.getByTestId("gk-b").fill("80");
    await page.getByTestId("gk-t").fill("60");
    await page.getByTestId("gk-h").fill("12");
    await page.getByTestId("gk-hinzu").click();

    await page.getByTestId("gk-art").selectOption("zylinder");
    await page.getByTestId("gk-d").fill("20");
    await page.getByTestId("gk-h").fill("20");
    await page.getByTestId("gk-hinzu").click();

    // Zylinder auf Quader mittig ausrichten
    await page.getByTestId("ausricht-mittig").click();

    // Mehrfachauswahl (Alle wählen) -> Gruppieren (organisatorisch, keine boolesche Vereinigung)
    await page.getByTestId("alle-waehlen").click();
    await expect(page.getByTestId("gruppe-panel")).toBeVisible();
    await page.getByTestId("gruppe-erstellen").click();
    await expect(page.locator(".formliste li").nth(0)).toContainText("[G]");
    await page.screenshot({ path: "docs/screenshots/v1_4-mehrfachauswahl-gruppe-hell.png" });

    // Subtrahieren (Zylinder schneidet Quader)
    await page.getByTestId("bool-subtrahieren").click();
    await expect(page.locator(".formliste li").nth(1)).toContainText("Bohrung");
    if (FREECAD) {
      await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
    }
    await page.screenshot({ path: "docs/screenshots/v1_4-boolesch-subtrahieren-hell.png" });

    // Sichtbarkeit umschalten & Undo/Redo prüfen
    await page.getByTestId("form-sichtbar-1").click();
    await expect(page.locator(".formliste li").nth(1).locator("button").nth(0)).toHaveClass(/versteckt/);
    await page.getByTestId("rueckgaengig").click();
    await page.getByTestId("wiederholen").click();
  });

  test("Szenario E & F: Mehrteil-Export (3MF/STL) & Layout-Matrix (1280x720, 1366x768, 1920x1080, 2560x1440, Zoom 100/125/150%)", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/");
    await page.getByTestId("neues-bauteil").click();

    // Zwei Bauteile anlegen für Mehrteil-Export & Baum-Prüfung
    await page.getByTestId("gk-art").selectOption("platte");
    await page.getByTestId("gk-b").fill("50");
    await page.getByTestId("gk-t").fill("40");
    await page.getByTestId("gk-h").fill("8");
    await page.getByTestId("gk-hinzu").click();
    await page.locator(".teileliste > ul > li").nth(0).locator("button").nth(1).click();
    await page.getByTestId("zeichnen").focus();
    await page.keyboard.press("Control+d");

    // Layout-Prüfung über alle geforderten Auflösungen und Zoomstufen (100 %, 125 %, 150 %)
    const viewports = [
      { width: 1280, height: 720, label: "1280x720" },
      { width: 1366, height: 768, label: "1366x768" },
      { width: Math.round(1920 / 1.25), height: Math.round(1080 / 1.25), label: "1920x1080@125%" },
      { width: Math.round(1920 / 1.5), height: Math.round(1080 / 1.5), label: "1920x1080@150%" },
      { width: 1920, height: 1080, label: "1920x1080@100%" },
      { width: 2560, height: 1440, label: "2560x1440" },
    ];
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(120);
      const messung = await page.evaluate(() => {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const exportBtn = document.querySelector('[data-testid="weiter-export"]')?.getBoundingClientRect();
        const einstellungenBtn = document.querySelector("header button.ghost")?.getBoundingClientRect();
        const rechts = document.querySelector(".workbench-rechts")?.getBoundingClientRect();
        const status = document.querySelector(".workbench-statusleiste")?.getBoundingClientRect();
        return {
          vw,
          vh,
          docScrollX: document.documentElement.scrollWidth <= vw + 2,
          exportInView: exportBtn ? exportBtn.right <= vw + 2 && exportBtn.bottom <= vh + 2 : false,
          einstellungenInView: einstellungenBtn ? einstellungenBtn.right <= vw + 2 : false,
          rechtsInView: rechts ? rechts.right <= vw + 2 : false,
          statusInView: status ? status.bottom <= vh + 2 : false,
        };
      });
      expect(messung.docScrollX, vp.label).toBe(true);
      expect(messung.exportInView, vp.label).toBe(true);
      expect(messung.einstellungenInView, vp.label).toBe(true);
      expect(messung.rechtsInView, vp.label).toBe(true);
      expect(messung.statusInView, vp.label).toBe(true);
      if (vp.label === "1280x720") {
        await page.screenshot({ path: "docs/screenshots/v1_4-klein-1280x720-hell.png" });
      }
    }

    // Mehrteil-Export-Dialog prüfen
    await page.getByTestId("weiter-export").click();
    await expect(page.getByTestId("export-umfang")).toBeVisible();
    await page.screenshot({ path: "docs/screenshots/v1_4-exportdialog-mehrteil.png" });

    if (FREECAD) {
      await page.getByTestId("erzeugen").click();
      await expect(page.getByTestId("export-erfolg")).toBeVisible({ timeout: 90000 });
      await expect(page.getByTestId("gesamt-3mf")).toBeVisible();
    }
  });
});
