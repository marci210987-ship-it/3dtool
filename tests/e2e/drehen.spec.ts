import { expect, type Page, test } from "@playwright/test";

const MIT_FREECAD = Boolean(process.env.FREECADCMD);

async function oeffnen(page: Page) {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto("/");
  await page.getByTestId("neues-bauteil").click();
  await expect(page.getByTestId("zeichnen")).toBeVisible();
}

/** Legt einen Quader über die Grundkörper-Leiste an; er ist danach ausgewählt. Position über die Formfelder. */
async function quader(page: Page, b: number, t: number, h: number, pos?: { x: number; y: number; z: number }) {
  await page.getByTestId("gk-b").fill(String(b));
  await page.getByTestId("gk-t").fill(String(t));
  await page.getByTestId("gk-h").fill(String(h));
  await page.getByTestId("gk-hinzu").click();
  if (pos) {
    await page.getByTestId("form-x").fill(String(pos.x));
    await page.getByTestId("form-y").fill(String(pos.y));
    await page.getByTestId("form-z").fill(String(pos.z));
  }
}

async function formWaehlen(page: Page, index: number) {
  await page.getByTestId("formliste").locator(":scope > li").nth(index).locator("button").first().click();
}

async function dreheWerkzeug(page: Page) {
  await page.getByTestId("werkzeug-drehen").click();
}

test.beforeEach(async ({ page }) => {
  page.on("dialog", (dialog) => dialog.accept());
});

test("Drehen: Winkel eingeben, Live-Vorschau, Abbrechen, Bestätigen, Rückgängig, Zurücksetzen (mit FreeCAD)", async ({ page }) => {
  test.skip(!MIT_FREECAD, "FREECADCMD nicht gesetzt");
  await oeffnen(page);
  await quader(page, 40, 20, 10);
  await expect(page.getByTestId("ansicht3d-info")).toContainText("40 × 20 × 10 mm", { timeout: 60000 });

  await dreheWerkzeug(page);
  await page.getByTestId("dreh-oeffnen").click();
  await page.getByTestId("dreh-achse-z").click();
  await page.getByTestId("dreh-z").fill("90");
  // Live-Vorschau: der Dienst baut das um 90° gedrehte Teil (20 × 40); das Teil selbst ist noch nicht verändert
  await expect(page.getByTestId("ansicht3d-info")).toContainText("20 × 40 × 10 mm", { timeout: 60000 });
  await expect(page.getByTestId("formliste").locator("li").first()).not.toContainText("↻");

  // Abbrechen: zurück zu 40 × 20
  await page.getByTestId("dreh-abbrechen").click();
  await expect(page.getByTestId("ansicht3d-info")).toContainText("40 × 20 × 10 mm", { timeout: 60000 });

  // Bestätigen: 20 × 40 bleibt
  await page.getByTestId("dreh-oeffnen").click();
  await page.getByTestId("dreh-z").fill("90");
  await page.getByTestId("dreh-anwenden").click();
  await expect(page.getByTestId("formliste").locator("li").first()).toContainText("↻");
  await expect(page.getByTestId("ansicht3d-info")).toContainText("20 × 40 × 10 mm", { timeout: 60000 });

  // Rückgängig und Wiederholen
  await page.getByTestId("rueckgaengig").click();
  await expect(page.getByTestId("ansicht3d-info")).toContainText("40 × 20 × 10 mm", { timeout: 60000 });
  await page.getByTestId("wiederholen").click();
  await expect(page.getByTestId("ansicht3d-info")).toContainText("20 × 40 × 10 mm", { timeout: 60000 });

  // Stehend: absolute Drehung um X um 90° (ersetzt die frühere): Höhe wird die frühere Tiefe 20
  await formWaehlen(page, 0);
  await page.getByTestId("dreh-oeffnen").click();
  await page.getByTestId("dreh-modus-absolut").click();
  await page.getByTestId("dreh-z").fill("0");
  await page.getByTestId("dreh-x").fill("90");
  await page.getByTestId("dreh-anwenden").click();
  await expect(page.getByTestId("ansicht3d-info")).toContainText("40 × 10 × 20 mm", { timeout: 60000 });

  // Zurücksetzen entfernt die Drehung ganz
  await formWaehlen(page, 0);
  await page.getByTestId("dreh-oeffnen").click();
  await page.getByTestId("dreh-zuruecksetzen").click();
  await expect(page.getByTestId("formliste").locator("li").first()).not.toContainText("↻");
  await expect(page.getByTestId("ansicht3d-info")).toContainText("40 × 20 × 10 mm", { timeout: 60000 });
});

test("Drehen: Gizmo-Ring ziehen ändert den Winkel", async ({ page }) => {
  test.skip(!MIT_FREECAD, "FREECADCMD nicht gesetzt");
  await oeffnen(page);
  await quader(page, 40, 20, 10);
  await expect(page.getByTestId("ansicht3d-info")).toContainText("40 × 20 × 10 mm", { timeout: 60000 });
  await dreheWerkzeug(page);
  await page.getByTestId("dreh-oeffnen").click();
  const buehne = page.getByTestId("ansicht3d-buehne");
  await buehne.scrollIntoViewIfNeeded();
  // Die Bühne meldet die Position eines Punkts auf jedem Ring relativ zur Zeichenfläche (data-gizmo-z = x,y)
  await expect(buehne).toHaveAttribute("data-gizmo-z", /\d+,\d+/);
  const flaeche = (await buehne.locator("canvas").boundingBox())!;
  const [rx, ry] = ((await buehne.getAttribute("data-gizmo-z")) ?? "0,0").split(",").map(Number);
  const px = flaeche.x + rx;
  const py = flaeche.y + ry;
  await page.mouse.move(px, py);
  await page.mouse.down();
  await page.mouse.move(px + 30, py + 12, { steps: 8 });
  await page.mouse.move(px + 60, py + 10, { steps: 8 });
  await page.mouse.up();
  // An dieser Stelle kann sich ein anderer Ring überlagern: der getroffene Ring wird aktiv und ändert seinen Winkel
  const werte = await Promise.all((["x", "y", "z"] as const).map(async (a) => Number(await page.getByTestId(`dreh-${a}`).inputValue())));
  const geaendert = werte.filter((w) => Math.abs(w) > 0);
  expect(geaendert).toHaveLength(1);
  expect(Math.abs(geaendert[0])).toBeGreaterThanOrEqual(1);
  expect(Number.isInteger(geaendert[0])).toBe(true); // 1°-Raster
  const achse = (["x", "y", "z"] as const)[werte.findIndex((w) => Math.abs(w) > 0)];
  await expect(page.getByTestId(`dreh-achse-${achse}`)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
  // Ringfarben: X rot, Y grün, Z blau (im Panel kenntlich)
  await expect(page.getByTestId("dreh-achse-x")).toHaveCSS("color", "rgb(217, 54, 54)");
  await expect(page.getByTestId("dreh-achse-y")).toHaveCSS("color", "rgb(42, 157, 74)");
  await expect(page.getByTestId("dreh-achse-z")).toHaveCSS("color", "rgb(47, 111, 224)");
});

test("Fold-Handyhalter: Rückenlehne um die untere Kante, Vereinigung, Export (STL, 3MF, STEP, FCStd)", async ({ page }) => {
  test.skip(!MIT_FREECAD, "FREECADCMD nicht gesetzt");
  await oeffnen(page);
  await quader(page, 160, 90, 6); // Grundplatte
  await quader(page, 150, 6, 100, { x: 5, y: 84, z: 3 }); // Rückenlehne, 3 mm Überlappung in die Platte
  await quader(page, 160, 6, 16); // vordere Abrutschsicherung
  await formWaehlen(page, 1);
  await dreheWerkzeug(page);
  await page.getByTestId("dreh-oeffnen").click();
  await page.getByTestId("dreh-achse-kante").click();
  await page.getByTestId("dreh-kante").selectOption({ label: "Unterkante vorne" });
  await page.getByTestId("dreh-w").fill("-20");
  await page.getByTestId("dreh-anwenden").click();
  await expect(page.getByTestId("formliste").locator("li").nth(1)).toContainText("↻");
  // Außenmaß: x 160, y 84 + 6·cos20 + 100·sin20 ≈ 123.8, z 3 + 100·cos20 ≈ 97.0
  await expect(page.getByTestId("ansicht3d-info")).toContainText("160 × 123.8 × 97 mm", { timeout: 90000 });

  await page.getByTestId("weiter-export").click();
  await page.getByTestId("erzeugen").click();
  await expect(page.getByTestId("export-erfolg")).toBeVisible({ timeout: 180000 });
  for (const art of ["STL", "3MF", "STEP", "FCStd"]) {
    await expect(page.locator(".dateien a", { hasText: art }).first()).toBeVisible();
  }
});

test("Geneigtes Bauteil aufsetzen, messen und in X/Y/Z positionieren", async ({ page }) => {
  test.skip(!MIT_FREECAD, "FREECADCMD nicht gesetzt");
  await oeffnen(page);
  await quader(page, 160, 90, 6);
  await page.getByTestId("teil-neu").click();
  await quader(page, 150, 6, 100);
  const bauteile = page.locator(".teileliste > ul > li > .baum-zeile button").filter({ hasText: /Eigenes Teil/ });
  await bauteile.nth(1).click();
  await page.getByTestId("teil-x").fill("5");
  await page.getByTestId("teil-y").fill("60");
  await page.getByTestId("teil-z").fill("12");
  await dreheWerkzeug(page);
  await page.getByTestId("dreh-oeffnen-teil").click();
  await page.getByTestId("dreh-x").fill("-20");
  await page.getByTestId("dreh-anwenden").click();
  await page.getByTestId("werkzeug-wahl").click();

  await bauteile.nth(0).click();
  await bauteile.nth(1).click({ modifiers: ["Control"] });
  await page.getByTestId("ausrichten-aufsetzen-z").hover();
  await expect(page.getByTestId("ausrichten-vorschau")).toContainText("Z 6 mm");
  await page.getByTestId("ausrichten-aufsetzen-z").click();
  await bauteile.nth(1).click();
  await expect(page.getByTestId("teil-z")).toHaveValue("6");
  await page.getByTestId("rueckgaengig").click();
  await expect(page.getByTestId("teil-z")).toHaveValue("12");
  await page.getByTestId("wiederholen").click();
  await expect(page.getByTestId("teil-z")).toHaveValue("6");

  await page.getByTestId("ausrichtung").locator("summary").click();
  await page.getByTestId("messen-an").click();
  // Stabilisiert: Der Klick wirkt nur, wenn die 3D-Netze des gedrehten Teils schon geladen sind.
  // Bis dahin Klick wiederholen, statt einmal zu klicken und nur auf das Ergebnis zu warten.
  await expect(async () => {
    await page.getByTestId("messen-koerper").click({ modifiers: ["Shift"] });
    await expect(page.getByTestId("messen-wert-abmessung")).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 30000 });
  await expect(page.getByTestId("messen-wert-abmessung")).toContainText("Abmessung (Welt) 150 ×");
  await expect(page.getByTestId("messen-wert-volumen")).toContainText(/90.?000/);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("messen-an")).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("teil-x")).toHaveValue("5");
  await expect(page.getByTestId("teil-y")).toHaveValue("60");
  await expect(page.getByTestId("teil-z")).toHaveValue("6");
});
