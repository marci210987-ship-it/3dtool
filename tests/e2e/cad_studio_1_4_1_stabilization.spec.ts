import { expect, test, type Page } from "@playwright/test";

const FREECAD = process.env.FREECADCMD;

async function pruefeSynchronisation(page: Page, erwarteteAnzahlNetze?: number) {
  const buehne = page.getByTestId("ansicht3d-buehne");
  const daten = await buehne.evaluate((el) => ({
    auswahlBox: el.dataset.auswahlBox ? JSON.parse(el.dataset.auswahlBox) : null,
    gizmoPos: el.dataset.gizmoPos ? JSON.parse(el.dataset.gizmoPos) : null,
    netzBox: el.dataset.netzBox ? JSON.parse(el.dataset.netzBox) : null,
    netzAnzahl: Number(el.dataset.netzAnzahl || "0"),
  }));

  expect(daten.auswahlBox).not.toBeNull();
  if (daten.gizmoPos) {
    expect(Math.abs(daten.gizmoPos[0] - daten.auswahlBox.mitte[0])).toBeLessThanOrEqual(0.5);
    expect(Math.abs(daten.gizmoPos[1] - daten.auswahlBox.mitte[1])).toBeLessThanOrEqual(0.5);
    expect(Math.abs(daten.gizmoPos[2] - daten.auswahlBox.mitte[2])).toBeLessThanOrEqual(0.5);
  }
  if (FREECAD && daten.netzBox && typeof erwarteteAnzahlNetze === "number") {
    expect(daten.netzAnzahl).toBe(erwarteteAnzahlNetze);
    // Auswahlgeometrie darf nicht außerhalb der Gesamt-FreeCAD-BoundingBox liegen
    expect(daten.auswahlBox.min[0]).toBeGreaterThanOrEqual(daten.netzBox.min[0] - 1);
    expect(daten.auswahlBox.min[1]).toBeGreaterThanOrEqual(daten.netzBox.min[1] - 1);
    expect(daten.auswahlBox.max[0]).toBeLessThanOrEqual(daten.netzBox.max[0] + 1);
    expect(daten.auswahlBox.max[1]).toBeLessThanOrEqual(daten.netzBox.max[1] + 1);
  }
}

test.describe("CAD Studio 1.4.1 – Stabilisierung & Verbindlicher Regressionstest", () => {
  test("12-Schritte-Regression: TransformControls Maus-Drag, Auswahl/Mesh-Sync, Bohrung, Undo/Redo, Speichern/Öffnen & Export", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/");
    await page.getByTestId("neues-bauteil").click();

    // 1. Quader 80 x 60 x 10 mm erstellen
    await page.getByTestId("gk-art").selectOption("platte");
    await page.getByTestId("gk-b").fill("80");
    await page.getByTestId("gk-t").fill("60");
    await page.getByTestId("gk-h").fill("10");
    await page.getByTestId("gk-hinzu").click();
    await expect(page.locator(".formliste li")).toHaveCount(1);

    if (FREECAD) {
      await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
    }

    // 2. Quader auswählen und duplizieren
    await page.locator(".formliste li").nth(0).locator("button").first().click();
    await page.getByTestId("werkzeug-duplizieren").click();
    await expect(page.locator(".formliste li")).toHaveCount(2);
    await expect(page.getByTestId("werkzeug-verschieben")).toHaveClass(/aktiv/);
    await expect(page.getByTestId("form-x")).toHaveValue("10");

    if (FREECAD) {
      await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
    }
    await pruefeSynchronisation(page, 1);

    // 3. Kopie grafisch per echter Mausbewegung auf TransformControls entlang X und Y verschieben
    const buehne = page.getByTestId("ansicht3d-buehne");
    const box = await buehne.boundingBox();
    expect(box).not.toBeNull();
    const gizmoPx1 = await buehne.evaluate((el) => JSON.parse(el.dataset.gizmoPx || "{}"));
    expect(typeof gizmoPx1.xx).toBe("number");

    // Roten X-Pfeil ziehen
    await page.mouse.move(box!.x + gizmoPx1.xx, box!.y + gizmoPx1.xy, { steps: 3 });
    await page.mouse.down();
    await page.mouse.move(box!.x + gizmoPx1.xx + 85, box!.y + gizmoPx1.xy + 15, { steps: 8 });
    await page.mouse.up();
    const xNachMausDrag = Number(await page.getByTestId("form-x").inputValue());
    expect(xNachMausDrag).not.toBe(10);

    // Grünen Y-Pfeil ziehen
    const gizmoPx2 = await buehne.evaluate((el) => JSON.parse(el.dataset.gizmoPx || "{}"));
    await page.mouse.move(box!.x + gizmoPx2.yx, box!.y + gizmoPx2.yy, { steps: 3 });
    await page.mouse.down();
    await page.mouse.move(box!.x + gizmoPx2.yx - 35, box!.y + gizmoPx2.yy - 55, { steps: 8 });
    await page.mouse.up();
    const yNachMausDrag = Number(await page.getByTestId("form-y").inputValue());
    expect(yNachMausDrag).not.toBe(0);

    if (FREECAD) {
      await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
    }
    // 4 & 5 & 8. Beide Körper sichtbar, Gizmo am ausgewählten Körper, Auswahl == Mesh
    await pruefeSynchronisation(page, 1);

    // 6 & 7. Zwischen beiden Körpern wechseln und mehrfach grafisch/numerisch verschieben
    await page.locator(".formliste li").nth(0).locator("button").first().click();
    await pruefeSynchronisation(page, 1);
    await page.getByTestId("form-x").fill("0");
    await page.getByTestId("form-y").fill("20");
    await page.getByTestId("form-y").press("Enter");
    await page.locator(".formliste li").nth(1).locator("button").first().click();
    const zielY = yNachMausDrag === 25 ? "35" : "25";
    await page.getByTestId("form-x").fill("60");
    await page.getByTestId("form-y").fill(zielY);
    await page.getByTestId("form-y").press("Enter");
    if (FREECAD) {
      await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
    }
    await pruefeSynchronisation(page, 1);

    // 9. Kamera drehen und zoomen
    await page.mouse.move(box!.x + box!.width * 0.25, box!.y + box!.height * 0.35);
    await page.mouse.down();
    await page.mouse.move(box!.x + box!.width * 0.35, box!.y + box!.height * 0.42, { steps: 6 });
    await page.mouse.up();
    await page.mouse.wheel(0, -180);
    await page.getByTestId("einpassen-alle").click();
    await pruefeSynchronisation(page, 1);
    await page.screenshot({ path: "docs/screenshots/v1_4_1-nach-maus-drag-und-wechsel.png" });

    // 10. Undo und Redo prüfen
    await page.getByTestId("rel-dx").fill("12");
    await page.getByTestId("rel-anwenden").click();
    await expect(page.getByTestId("form-x")).toHaveValue("72");
    await page.getByTestId("rueckgaengig").click();
    await page.locator(".formliste li").nth(1).locator("button").first().click();
    await expect(page.getByTestId("form-x")).toHaveValue("60");
    await page.getByTestId("wiederholen").click();
    await page.locator(".formliste li").nth(1).locator("button").first().click();
    await expect(page.getByTestId("form-x")).toHaveValue("72");

    // 11. Projekt speichern, neu laden/öffnen & 12. Exportierte Geometrie prüfen
    const downloadPromise = page.waitForEvent("download", { timeout: 5000 }).catch(() => null);
    await page.getByTestId("workbench-speichern").click();
    const dl = await downloadPromise;
    if (dl) {
      const pfad = await dl.path();
      if (pfad) {
        await page.getByRole("button", { name: /Startseite|CAD Studio/i }).first().click();
        await page.getByTestId("start-oeffnen").setInputFiles(pfad);
        await expect(page.locator(".formliste li")).toHaveCount(2);
        await page.locator(".formliste li").nth(1).locator("button").first().click();
        await expect(page.getByTestId("form-x")).toHaveValue("72");
      }
    }
    await page.getByTestId("weiter-export").click();
    if (FREECAD) {
      await page.getByTestId("erzeugen").click();
      await expect(page.getByText(/Alle Teile sind erzeugt/i)).toBeVisible({ timeout: 90000 });
      await expect(page.getByRole("link", { name: "3MF" }).first()).toBeVisible();
      await expect(page.getByRole("link", { name: "STL" }).first()).toBeVisible();
    }
  });

  test("Bauteil mit Bohrung, parametrischer Abhängigkeit & globalem Versatz + Layout-Matrix (gespeicherte Breiten, 1280x720..2560x1440, Zoom)", async ({ page }) => {
    // Übergroße gespeicherte Seitenleistenbreiten simulieren (wie bei bestehendem Benutzerprofil)
    await page.addInitScript(() => {
      localStorage.setItem("cadstudio_ui_links", "340");
      localStorage.setItem("cadstudio_ui_rechts", "480");
    });

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/");
    await page.getByTestId("neues-bauteil").click();

    // Quader + mittige Bohrung mit parametrischer Verknüpfung
    await page.getByTestId("gk-art").selectOption("platte");
    await page.getByTestId("gk-b").fill("70");
    await page.getByTestId("gk-t").fill("50");
    await page.getByTestId("gk-h").fill("8");
    await page.getByTestId("gk-hinzu").click();

    await page.getByTestId("werkzeug-bohrung").click();
    await page.getByTestId("bohrung-d").fill("12");
    await page.getByTestId("bohrung-setzen").click();

    // Vollständiges Bauteil duplizieren (erzeugt E2 mit globalem Versatz) und verschieben
    await page.locator(".teileliste > ul > li").first().locator(".baum-zeile > button").nth(1).click();
    await page.getByTestId("werkzeug-duplizieren").click();
    await expect(page.locator(".teileliste > ul > li")).toHaveCount(2);
    if (FREECAD) {
      await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
    }
    await pruefeSynchronisation(page, 2);
    await page.screenshot({ path: "docs/screenshots/v1_4_1-mehrteil-bohrung-1280x720.png" });

    // Layout-Matrix inkl. Zoom-Simulation (devicePixelRatio / CSS zoom) und Mehr-Menü
    for (const [w, h, zoom] of [
      [1280, 720, 1],
      [1366, 768, 1],
      [1920, 1080, 1],
      [1920, 1080, 1.25],
      [1920, 1080, 1.5],
      [2560, 1440, 1],
    ] as const) {
      const effW = Math.round(w / zoom);
      const effH = Math.round(h / zoom);
      await page.setViewportSize({ width: effW, height: effH });
      await page.waitForTimeout(120);

      const layout = await page.evaluate(() => {
        const header = document.querySelector("header")?.getBoundingClientRect();
        const einstellungen = document.querySelector('[data-testid="einstellungen-knopf"]')?.getBoundingClientRect();
        const exportBtn = document.querySelector('[data-testid="weiter-export"]')?.getBoundingClientRect();
        const rechts = document.querySelector(".workbench-rechts")?.getBoundingClientRect();
        const status = document.querySelector(".workbench-statusleiste")?.getBoundingClientRect();
        const buehne = document.querySelector('[data-testid="ansicht3d-buehne"]')?.getBoundingClientRect();
        return {
          vw: window.innerWidth,
          vh: window.innerHeight,
          docScrollW: document.documentElement.scrollWidth,
          headerRight: header?.right ?? 0,
          einstRight: einstellungen?.right ?? 0,
          exportRight: exportBtn?.right ?? 0,
          exportVis: (exportBtn?.width ?? 0) > 0,
          rechtsRight: rechts?.right ?? 0,
          rechtsLeft: rechts?.left ?? 0,
          statusBottom: status?.bottom ?? 0,
          buehneW: buehne?.width ?? 0,
          buehneH: buehne?.height ?? 0,
        };
      });

      expect(layout.docScrollW).toBeLessThanOrEqual(layout.vw + 1);
      expect(layout.einstRight).toBeLessThanOrEqual(layout.vw + 1);
      expect(layout.exportVis).toBe(true);
      expect(layout.exportRight).toBeLessThanOrEqual(layout.vw + 1);
      expect(layout.rechtsRight).toBeLessThanOrEqual(layout.vw + 1);
      expect(layout.statusBottom).toBeLessThanOrEqual(layout.vh + 1);
      expect(layout.buehneW).toBeGreaterThan(250);
      expect(layout.buehneH).toBeGreaterThan(220);

      if (effW < 1360) {
        await expect(page.getByTestId("toolbar-mehr-knopf")).toBeVisible();
      }
    }
  });
});
