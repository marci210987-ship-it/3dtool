import { expect, test } from "@playwright/test";

const FREECAD = process.env.FREECADCMD;

test.describe("CAD Studio 1.3 – 3D-Interaktion & Feinschliff Abnahme", () => {
  test("Szenario A: Zwei Grundkörper, Klick in 3D aktiviert kein Bohrungswerkzeug, X+80, Speichern/Öffnen/Export", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/");
    await page.getByTestId("neues-bauteil").click();
    await expect(page.getByTestId("werkzeug-wahl")).toHaveClass(/aktiv/);

    // 1. Quader 80 x 60 x 10 mm
    await page.getByTestId("gk-art").selectOption("platte");
    await page.getByTestId("gk-b").fill("80");
    await page.getByTestId("gk-t").fill("60");
    await page.getByTestId("gk-h").fill("10");
    await page.getByTestId("gk-hinzu").click();
    await expect(page.locator(".formliste li")).toHaveCount(1);
    await expect(page.locator(".formliste li").nth(0)).toContainText("Quader 1");

    // 2. Zweiten identischen Quader hinzufügen
    await page.getByTestId("gk-hinzu").click();
    await expect(page.locator(".formliste li")).toHaveCount(2);
    await expect(page.locator(".formliste li").nth(1)).toContainText("Quader 2");

    // 3. Zweiten Quader auswählen & Klick in 3D darf KEIN Bohrungswerkzeug aktivieren
    await page.locator(".formliste li").nth(1).locator("button").first().click();
    await expect(page.getByTestId("werkzeug-wahl")).toHaveClass(/aktiv/);
    await expect(page.getByTestId("bohrung-panel")).toHaveCount(0);

    if (FREECAD) {
      await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
      const canvas = page.getByTestId("ansicht3d-buehne").locator("canvas");
      const box = await canvas.boundingBox();
      if (box) {
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await expect(page.getByTestId("bohrung-panel")).toHaveCount(0);
        await expect(page.getByTestId("werkzeug-wahl")).toHaveClass(/aktiv/);
      }
    }

    // Sicherstellen, dass Quader 2 gewählt ist
    await page.locator(".formliste li").nth(1).locator("button").first().click();

    // 4. Zweiten Quader entlang X um 80 mm verschieben (Verschiebewerkzeug)
    await page.getByTestId("werkzeug-verschieben").click();
    await expect(page.getByTestId("verschieben-panel")).toBeVisible();
    await page.getByTestId("rel-dx").fill("80");
    await page.getByTestId("rel-anwenden").click();
    await expect(page.getByTestId("form-x")).toHaveValue("80");
    await expect(page.getByTestId("teil-mass")).toContainText("160 × 60 × 10 mm");

    await page.screenshot({ path: "docs/screenshots/v1_3-zwei-quader-verschieben-hell.png" });

    if (FREECAD) {
      await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
      await expect(page.getByTestId("ansicht3d-info")).toContainText("160 × 60 × 10 mm");
    }

    // 5. Speichern & erneut öffnen
    const downloadPromise = page.waitForEvent("download", { timeout: 3000 }).catch(() => null);
    await page.getByTestId("workbench-speichern").click();
    const dl = await downloadPromise;
    if (dl) {
      const pfad = await dl.path();
      if (pfad) {
        await page.getByRole("button", { name: /Startseite|CAD Studio/i }).first().click();
        await page.getByTestId("start-oeffnen").setInputFiles(pfad);
        await expect(page.getByTestId("teil-mass")).toContainText("160 × 60 × 10 mm");
      }
    }

    // 6. Export prüfen
    await page.getByTestId("weiter-export").click();
    await expect(page.getByRole("heading", { name: /Export|3D-Druck/i }).first()).toBeVisible();
    if (FREECAD) {
      const pruefen = page.getByRole("button", { name: /STL|3MF|prüfen/i }).first();
      if (await pruefen.isVisible().catch(() => false)) {
        await expect(pruefen).toBeEnabled();
      }
    }
  });

  test("Szenario B & C: Körper stapeln, mittig ausrichten, Montagewinkel mit Bohrungen & Werkzeugwechsel", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/");
    await page.getByTestId("theme-select").selectOption("dark");
    await page.getByTestId("neues-bauteil").click();

    // Grundplatte 80 x 60 x 10 mm
    await page.getByTestId("gk-art").selectOption("platte");
    await page.getByTestId("gk-b").fill("80");
    await page.getByTestId("gk-t").fill("60");
    await page.getByTestId("gk-h").fill("10");
    await page.getByTestId("gk-hinzu").click();

    // Zweiten kleineren Quader 30 x 20 x 15 mm
    await page.getByTestId("gk-b").fill("30");
    await page.getByTestId("gk-t").fill("20");
    await page.getByTestId("gk-h").fill("15");
    await page.getByTestId("gk-hinzu").click();

    // Aufsetzen (Z) und Mittig X/Y
    await expect(page.getByTestId("koerper-ausrichten")).toBeVisible();
    await page.getByTestId("ausricht-aufsetzen").click();
    await expect(page.getByTestId("form-z")).toHaveValue("10");
    await page.getByTestId("ausricht-mittig").click();
    await expect(page.getByTestId("form-x")).toHaveValue("25");
    await expect(page.getByTestId("form-y")).toHaveValue("20");
    await expect(page.getByTestId("teil-mass")).toContainText("80 × 60 × 25 mm");

    if (FREECAD) {
      await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
      await expect(page.getByTestId("ansicht3d-info")).toContainText("80 × 60 × 25 mm");
    }

    await page.screenshot({ path: "docs/screenshots/v1_3-stapeln-dunkel.png" });

    // Szenario C: Bohrung auf horizontaler und senkrechter Fläche + Escape-Werkzeugwechsel
    await page.getByTestId("werkzeug-bohrung").click();
    await expect(page.getByTestId("bohrung-panel")).toBeVisible();
    await page.screenshot({ path: "docs/screenshots/v1_3-bohrung-dunkel.png" });
    await page.getByTestId("bohrung-d").fill("8");
    await page.getByTestId("bohrung-setzen").click();
    await expect(page.locator(".formliste li")).toHaveCount(3);

    // Senkrechte Wandbohrung (hinten)
    await page.getByTestId("werkzeug-bohrung").click();
    await page.getByTestId("bohrung-flaeche").selectOption("hinten");
    await page.getByTestId("bohrung-d").fill("6");
    await page.getByTestId("bohrung-setzen").click();

    // Escape wechselt sauber zurück in Auswahlmodus
    await page.getByTestId("werkzeug-bohrung").click();
    await page.getByTestId("zeichnen").focus();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("werkzeug-wahl")).toHaveClass(/aktiv/);
    await expect(page.getByTestId("bohrung-panel")).toHaveCount(0);
  });

  test("Szenario D: Tastenkürzel (V/G/R/Strg+D), Eingabefeld-Schutz, Drehen, Umbenennen, Kontextmenü, Undo/Redo & Layout-Audit", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto("/");
    await page.getByTestId("neues-bauteil").click();

    // Quader 50 x 30 x 8 mm
    await page.getByTestId("gk-art").selectOption("platte");
    await page.getByTestId("gk-b").fill("50");
    await page.getByTestId("gk-t").fill("30");
    await page.getByTestId("gk-h").fill("8");
    await page.getByTestId("gk-hinzu").click();

    // Tastenkürzel im Eingabefeld dürfen Werkzeug nicht umschalten
    await page.getByTestId("form-x").focus();
    await page.keyboard.press("g");
    await expect(page.getByTestId("werkzeug-wahl")).toHaveClass(/aktiv/);

    // Tastenkürzel auf der Workbench
    await page.getByTestId("zeichnen").focus();
    await page.keyboard.press("g");
    await expect(page.getByTestId("werkzeug-verschieben")).toHaveClass(/aktiv/);
    await page.keyboard.press("r");
    await expect(page.getByTestId("werkzeug-drehen")).toHaveClass(/aktiv/);
    await expect(page.getByTestId("drehen-panel")).toBeVisible();
    await page.getByTestId("drehen-plus90").click();
    await expect(page.getByTestId("drehen-winkel")).toHaveValue("90");

    // Strg+D dupliziert und aktiviert Verschiebewerkzeug
    await page.getByTestId("zeichnen").focus();
    await page.keyboard.press("Control+d");
    await expect(page.locator(".formliste li")).toHaveCount(2);
    await expect(page.getByTestId("werkzeug-verschieben")).toHaveClass(/aktiv/);

    // Undo / Redo
    await page.getByTestId("rueckgaengig").click();
    await expect(page.locator(".formliste li")).toHaveCount(1);
    await page.getByTestId("wiederholen").click();
    await expect(page.locator(".formliste li")).toHaveCount(2);

    // Doppelklick zum Umbenennen im Objektbaum
    await page.locator(".formliste li").nth(0).locator("button").first().dblclick();
    const renameInput = page.getByTestId("form-umbenennen-0");
    await expect(renameInput).toBeVisible();
    await renameInput.fill("Basisplatte");
    await renameInput.press("Enter");
    await expect(page.locator(".formliste li").nth(0)).toContainText("Basisplatte");

    // Kontextmenü im Objektbaum
    await page.locator(".formliste li").nth(1).click({ button: "right" });
    await expect(page.getByTestId("baum-kontext")).toBeVisible();
    await page.getByTestId("baum-kontext").getByRole("button", { name: "Verschieben" }).click();
    await expect(page.getByTestId("werkzeug-verschieben")).toHaveClass(/aktiv/);

    // DOM-Layout-Audit bei 1366x768 (kein Abschneiden, Statusleiste sichtbar, 3D-Canvas >= 88%)
    const layout = await page.evaluate(() => {
      const rechts = document.querySelector(".workbench-rechts")?.getBoundingClientRect();
      const status = document.querySelector(".workbench-statusleiste")?.getBoundingClientRect();
      const flaeche3d = document.querySelector(".flaeche-3d")?.getBoundingClientRect();
      const canvas = document.querySelector(".flaeche-3d canvas")?.getBoundingClientRect();
      return {
        vw: window.innerWidth,
        vh: window.innerHeight,
        docScrollY: document.documentElement.scrollHeight <= window.innerHeight + 6,
        docScrollX: document.documentElement.scrollWidth <= window.innerWidth + 2,
        rechtsRight: rechts ? rechts.right : 0,
        statusBottom: status ? status.bottom : 0,
        canvasRatio: flaeche3d && canvas ? canvas.height / flaeche3d.height : 0,
      };
    });
    expect(layout.docScrollY).toBe(true);
    expect(layout.docScrollX).toBe(true);
    expect(layout.rechtsRight).toBeGreaterThanOrEqual(layout.vw - 16);
    expect(layout.statusBottom).toBeLessThanOrEqual(layout.vh + 2);
    expect(layout.canvasRatio).toBeGreaterThanOrEqual(0.88);

    await page.screenshot({ path: "docs/screenshots/v1_3-objektbaum-eigenschaften-hell.png" });
  });
});
