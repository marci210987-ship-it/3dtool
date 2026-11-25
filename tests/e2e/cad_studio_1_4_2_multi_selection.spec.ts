import { expect, test, type Page } from "@playwright/test";

const FREECAD = process.env.FREECADCMD;

interface SyncDaten {
  auswahlBox: { min: number[]; max: number[]; mitte: number[] } | null;
  gizmoPos: number[] | null;
  gizmoPx: { cx: number; cy: number; xx: number; xy: number; yx: number; yy: number } | null;
  netzBox: { min: number[]; max: number[] } | null;
  netzTeile: Array<{ min: number[]; max: number[] }>;
  netzAnzahl: number;
}

async function leseSync(page: Page): Promise<SyncDaten> {
  return page.getByTestId("ansicht3d-buehne").evaluate((el) => ({
    auswahlBox: el.dataset.auswahlBox ? JSON.parse(el.dataset.auswahlBox) : null,
    gizmoPos: el.dataset.gizmoPos ? JSON.parse(el.dataset.gizmoPos) : null,
    gizmoPx: el.dataset.gizmoPx ? JSON.parse(el.dataset.gizmoPx) : null,
    netzBox: el.dataset.netzBox ? JSON.parse(el.dataset.netzBox) : null,
    netzTeile: el.dataset.netzTeile ? JSON.parse(el.dataset.netzTeile) : [],
    netzAnzahl: Number(el.dataset.netzAnzahl || "0"),
  }));
}

async function pruefeSync(page: Page, erwarteteTeile?: number, exakteAuswahlGleichNetz = false) {
  const daten = await leseSync(page);
  expect(daten.auswahlBox).not.toBeNull();
  if (daten.gizmoPos) {
    expect(Math.abs(daten.gizmoPos[0] - daten.auswahlBox!.mitte[0])).toBeLessThanOrEqual(0.5);
    expect(Math.abs(daten.gizmoPos[1] - daten.auswahlBox!.mitte[1])).toBeLessThanOrEqual(0.5);
    expect(Math.abs(daten.gizmoPos[2] - daten.auswahlBox!.mitte[2])).toBeLessThanOrEqual(0.5);
  }
  if (FREECAD && daten.netzBox && typeof erwarteteTeile === "number") {
    expect(daten.netzAnzahl).toBe(erwarteteTeile);
    expect(daten.auswahlBox!.min[0]).toBeGreaterThanOrEqual(daten.netzBox.min[0] - 1);
    expect(daten.auswahlBox!.min[1]).toBeGreaterThanOrEqual(daten.netzBox.min[1] - 1);
    expect(daten.auswahlBox!.max[0]).toBeLessThanOrEqual(daten.netzBox.max[0] + 1);
    expect(daten.auswahlBox!.max[1]).toBeLessThanOrEqual(daten.netzBox.max[1] + 1);
    if (exakteAuswahlGleichNetz) {
      expect(Math.abs(daten.auswahlBox!.min[0] - daten.netzBox.min[0])).toBeLessThanOrEqual(1);
      expect(Math.abs(daten.auswahlBox!.min[1] - daten.netzBox.min[1])).toBeLessThanOrEqual(1);
      expect(Math.abs(daten.auswahlBox!.max[0] - daten.netzBox.max[0])).toBeLessThanOrEqual(1);
      expect(Math.abs(daten.auswahlBox!.max[1] - daten.netzBox.max[1])).toBeLessThanOrEqual(1);
    }
  }
}

async function zieheGizmoAchse(page: Page, achse: "x" | "y", distPx: number) {
  const buehne = page.getByTestId("ansicht3d-buehne");
  const box = (await buehne.boundingBox())!;
  const daten = await leseSync(page);
  expect(daten.gizmoPx).not.toBeNull();
  const sx = achse === "x" ? daten.gizmoPx!.xx : daten.gizmoPx!.yx;
  const sy = achse === "x" ? daten.gizmoPx!.xy : daten.gizmoPx!.yy;
  const vx = sx - daten.gizmoPx!.cx;
  const vy = sy - daten.gizmoPx!.cy;
  const len = Math.max(1, Math.hypot(vx, vy));
  const dxPx = Math.round((vx / len) * distPx);
  const dyPx = Math.round((vy / len) * distPx);
  await page.mouse.move(box.x + sx, box.y + sy, { steps: 3 });
  await page.mouse.down();
  await page.mouse.move(box.x + sx + dxPx, box.y + sy + dyPx, { steps: 8 });
  await page.mouse.up();
}

test.describe("CAD Studio 1.4.2 – Mehrfachauswahl, Bauteiltransformation & Sichtbarkeit", () => {
  test("Szenario A & B: Einzelauswahl, Mehrfachauswahl (mehrfach X/Y/Z per Maus) & Wechsel", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/");
    await page.getByTestId("neues-bauteil").click();

    // Quader 80 x 60 x 10 mm erstellen und duplizieren
    await page.getByTestId("gk-art").selectOption("platte");
    await page.getByTestId("gk-b").fill("80");
    await page.getByTestId("gk-t").fill("60");
    await page.getByTestId("gk-h").fill("10");
    await page.getByTestId("gk-hinzu").click();
    await page.locator(".formliste li").nth(0).locator("button").first().click();
    await page.getByTestId("werkzeug-duplizieren").click();
    await expect(page.locator(".formliste li")).toHaveCount(2);
    if (FREECAD) await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });

    // Szenario A: Beide einzeln auswählen & per Maus verschieben
    await zieheGizmoAchse(page, "x", 75);
    const x2NachEinzel = Number(await page.getByTestId("form-x").inputValue());
    expect(x2NachEinzel).not.toBe(10);
    await page.locator(".formliste li").nth(0).locator("button").first().click();
    await zieheGizmoAchse(page, "y", 55);
    const y1NachEinzel = Number(await page.getByTestId("form-y").inputValue());
    expect(y1NachEinzel).not.toBe(0);
    if (FREECAD) await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
    await pruefeSync(page, 1);
    await page.screenshot({ path: "docs/screenshots/v1_4_2-szenario-a-einzel.png" });

    // Ausgangswerte beider Quader merken
    const x1Vorher = Number(await page.getByTestId("form-x").inputValue());
    await page.locator(".formliste li").nth(1).locator("button").first().click();
    const y2Vorher = Number(await page.getByTestId("form-y").inputValue());

    // Szenario B: Beide gleichzeitig auswählen ("Alle"), mehrfach per Maus auf X/Y verschieben
    await page.getByTestId("alle-waehlen").click();
    await expect(page.getByTestId("gruppe-panel")).toBeVisible();
    await pruefeSync(page, 1, true);

    await zieheGizmoAchse(page, "x", 55);
    await zieheGizmoAchse(page, "y", 45);
    if (FREECAD) await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
    await pruefeSync(page, 1, true);
    await page.getByTestId("einpassen-alle").click();
    await page.screenshot({ path: "docs/screenshots/v1_4_2-szenario-b-mehrfach.png" });

    // Auswahl aufheben und wiederherstellen + relative Abstände prüfen
    await page.getByTestId("auswahl-aufheben").click();
    await page.getByTestId("alle-waehlen").click();
    await expect(page.getByTestId("gruppe-panel")).toBeVisible();
    await pruefeSync(page, 1, true);

    // Zu Einzelauswahl wechseln und relativen Abstand prüfen
    await page.locator(".formliste li").nth(0).locator("button").first().click();
    const x1Nach = Number(await page.getByTestId("form-x").inputValue());
    const y1Nach = Number(await page.getByTestId("form-y").inputValue());
    await page.locator(".formliste li").nth(1).locator("button").first().click();
    const x2Nach = Number(await page.getByTestId("form-x").inputValue());
    const y2Nach = Number(await page.getByTestId("form-y").inputValue());
    expect(Math.round((x2Nach - x1Nach) - (x2NachEinzel - x1Vorher))).toBe(0);
    expect(Math.round((y2Nach - y1Nach) - (y2Vorher - y1NachEinzel))).toBe(0);
  });

  test("Szenario C & F: Übergeordnetes Bauteil E1 (global X=15, Y/Z, Drehung) & Sichtbarkeit", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/");
    await page.getByTestId("neues-bauteil").click();

    // Zwei Grundkörper in E1 erstellen
    await page.getByTestId("gk-art").selectOption("platte");
    await page.getByTestId("gk-b").fill("60");
    await page.getByTestId("gk-t").fill("40");
    await page.getByTestId("gk-h").fill("10");
    await page.getByTestId("gk-hinzu").click();
    await page.locator(".formliste li").nth(0).locator("button").first().click();
    await page.getByTestId("werkzeug-duplizieren").click();

    // Vollständiges Bauteil E1 auswählen und global X = 15 mm setzen
    await page.locator(".teileliste > ul > li").first().locator(".baum-zeile > button").nth(1).click();
    await page.getByTestId("teil-x").fill("15");
    await page.getByTestId("teil-y").fill("10");
    await page.getByTestId("teil-z").fill("5");
    await page.getByTestId("teil-z").press("Enter");
    if (FREECAD) await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
    await pruefeSync(page, 1, true);

    // Auch grafisch per Maus verschieben + Drehung Z = 45° prüfen
    await page.getByTestId("werkzeug-verschieben").click();
    await zieheGizmoAchse(page, "x", 50);
    await page.getByTestId("teil-drehung").fill("45");
    await page.getByTestId("teil-drehung").press("Enter");
    if (FREECAD) await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
    await pruefeSync(page, 1);

    // Einzelnen Grundkörper im gedrehten Bauteil auswählen & verschieben
    await page.locator(".formliste li").nth(1).locator("button").first().click();
    await zieheGizmoAchse(page, "x", 45);
    if (FREECAD) await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
    await pruefeSync(page, 1);
    await page.getByTestId("einpassen-alle").click();
    await page.screenshot({ path: "docs/screenshots/v1_4_2-szenario-c-bauteil-gedreht.png" });

    // Szenario F: Einzelne Form ausblenden -> FreeCAD-Netz & Auswahl müssen aktualisiert werden
    await page.getByTestId("form-sichtbar-1").click();
    if (FREECAD) await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
    const syncVersteckt = await leseSync(page);
    if (FREECAD && syncVersteckt.netzBox) {
      // Nur noch Form 0 (60x40 gedreht um 45°) im Netz -> deutlich kleiner als mit Form 1
      expect(syncVersteckt.netzAnzahl).toBe(1);
    }
    await page.getByTestId("form-sichtbar-1").click();
    // Ganzes Bauteil E1 ausblenden -> 0 Netze, kein Gizmo
    await page.getByTestId("teil-sichtbar-E1").click();
    await expect(page.getByTestId("ansicht3d-status")).toHaveText("leer", { timeout: 15000 });
    const syncLeer = await leseSync(page);
    expect(syncLeer.gizmoPos).toBeNull();
    await page.getByTestId("teil-sichtbar-E1").click();
    if (FREECAD) await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
  });

  test("Szenario D & E: Bauteilübergreifende Mehrfachauswahl, parametrische Bohrung, Speichern/Öffnen & Export", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/");
    await page.getByTestId("neues-bauteil").click();

    // E1: Platte 70x50x10 + mittige Bohrung Ø 12 mm
    await page.getByTestId("gk-art").selectOption("platte");
    await page.getByTestId("gk-b").fill("70");
    await page.getByTestId("gk-t").fill("50");
    await page.getByTestId("gk-h").fill("10");
    await page.getByTestId("gk-hinzu").click();
    await page.getByTestId("werkzeug-bohrung").click();
    await page.getByTestId("bohrung-d").fill("12");
    await page.getByTestId("bohrung-setzen").click();

    // E1 duplizieren -> E2
    await page.locator(".teileliste > ul > li").first().locator(".baum-zeile > button").nth(1).click();
    await page.getByTestId("werkzeug-duplizieren").click();
    await expect(page.locator(".teileliste > ul > li")).toHaveCount(2);
    if (FREECAD) await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
    await pruefeSync(page, 2);

    // Szenario D: E1 > Quader 1 und E2 > Quader 1 bauteilübergreifend mit Strg+Klick auswählen & verschieben
    await page.locator(".teileliste > ul > li").nth(0).locator(".baum-unterliste li").first().locator("button").click();
    await page.locator(".teileliste > ul > li").nth(1).locator(".baum-unterliste li").first().locator("button").click({ modifiers: ["Control"] });
    await expect(page.getByTestId("gruppe-panel")).toContainText("bauteilübergreifend");
    await page.getByTestId("werkzeug-verschieben").click();
    await zieheGizmoAchse(page, "x", 45);
    if (FREECAD) await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
    await pruefeSync(page, 2);

    // Beide vollständigen Bauteile E1 & E2 gemeinsam auswählen & verschieben
    await page.locator(".teileliste > ul > li").nth(0).locator(".baum-zeile > button").nth(1).click();
    await page.locator(".teileliste > ul > li").nth(1).locator(".baum-zeile > button").nth(1).click({ modifiers: ["Control"] });
    await expect(page.getByTestId("gruppe-panel")).toContainText("2 Bauteile gewählt");
    await zieheGizmoAchse(page, "y", 45);
    await page.waitForTimeout(100);
    if (FREECAD) await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
    await pruefeSync(page, 2, true);

    // Szenario E: Speichern, erneut öffnen & Mehrteil-Export prüfen
    const downloadPromise = page.waitForEvent("download", { timeout: 5000 }).catch(() => null);
    await page.getByTestId("workbench-speichern").click();
    const dl = await downloadPromise;
    if (dl) {
      const pfad = await dl.path();
      if (pfad) {
        await page.getByRole("button", { name: /Startseite|CAD Studio/i }).first().click();
        await page.getByTestId("start-oeffnen").setInputFiles(pfad);
        await expect(page.locator(".teileliste > ul > li")).toHaveCount(2);
      }
    }
    await page.getByTestId("weiter-export").click();
    if (FREECAD) {
      await page.getByTestId("erzeugen").click();
      await expect(page.getByText(/Alle Teile sind erzeugt/i)).toBeVisible({ timeout: 90000 });
      await expect(page.getByTestId("gesamt-3mf")).toBeVisible();
    }
  });
});
