import { expect, type Page, test } from "@playwright/test";

const MIT_FREECAD = Boolean(process.env.FREECADCMD);
test.beforeEach(async ({ page }) => { page.on("dialog", (d) => d.accept()); });
async function starten(page: Page, vorlage = "platte") {
  await page.goto("/");
  await page.getByRole("button", { name: /Eigene Teile zeichnen/ }).click();
  await page.getByTestId("vorlage").selectOption(vorlage);
  await expect(page.getByTestId("ansicht3d-info")).toContainText("Echte Geometrie", { timeout: 60000 });
  await page.getByTestId("rotation-panel").locator("summary").click();
}
async function neu(page: Page) {
  await page.getByTestId("rotation-start").click();
  await expect(page.getByTestId("rotation-x")).toBeEnabled({ timeout: 60000 });
}

test("3D-Rotation: Dezimalwinkel, Abbrechen, Bearbeiten und Undo/Redo", async ({ page }) => {
  test.skip(!MIT_FREECAD, "Echte FreeCAD-Geometrie erforderlich");
  await starten(page);
  const info = page.getByTestId("ansicht3d-info");
  const vorher = await info.innerText();
  await neu(page);
  await page.getByTestId("rotation-x").fill("-20,125");
  await page.getByTestId("rotation-y").fill("15.5");
  await page.getByTestId("rotation-z").fill("-7.25");
  await page.getByTestId("rotation-drehpunkt").selectOption("ursprung");
  await expect(page.getByTestId("rotation-x")).toHaveValue("-20,125");
  await expect(page.getByTestId("rotation-gizmo")).toBeVisible();
  await page.getByTestId("rotation-abbrechen").click();
  await expect(info).toHaveText(vorher);
  await neu(page);
  await page.getByTestId("rotation-x").fill("-20,125");
  await page.getByTestId("rotation-y").fill("15.5");
  await page.getByTestId("rotation-z").fill("-7.25");
  await page.getByTestId("rotation-bestaetigen").click();
  await expect(page.getByTestId("rotation-panel")).toContainText("-20.125 / 15.5 / -7.25");
  await expect(info).not.toHaveText(vorher);
  await page.getByTestId("koerper-rotation-undo").click();
  await expect(info).toHaveText(vorher);
  await page.getByTestId("koerper-rotation-redo").click();
  await expect(page.getByTestId("rotation-bearbeiten-0")).toBeVisible();
  await page.getByTestId("rotation-bearbeiten-0").click();
  await expect(page.getByTestId("rotation-x")).toBeEnabled();
  await expect(page.getByTestId("rotation-x")).toHaveValue("-20.125");
  await page.getByTestId("rotation-null").click();
  await expect(page.getByTestId("rotation-x")).toHaveValue("0");
  await page.getByTestId("rotation-bestaetigen").click();
  await expect(info).toHaveText(vorher);
});

test("Handyhalter: Rückenlehne um ihre untere Kante neigen, vereinigen und exportieren", async ({ page }) => {
  test.skip(!MIT_FREECAD, "Echter FreeCAD-Export erforderlich");
  await starten(page, "handyhalter20");
  await expect(page.getByTestId("ansicht3d-info")).toContainText("70 × 60 × 90.6 mm");
  await page.getByTestId("rotation-ziel").selectOption("formen");
  await page.getByTestId("rotation-form-0").uncheck();
  await page.getByTestId("rotation-form-1").check();
  await page.getByTestId("rotation-bearbeiten-0").click();
  await expect(page.getByTestId("rotation-x")).toBeEnabled();
  await expect(page.getByTestId("rotation-x")).toHaveValue("20");
  await page.getByTestId("rotation-drehpunkt").selectOption("kante");
  const auswahl = await page.getByTestId("rotation-kante").locator("option").evaluateAll((es) => es.map((e) => ({ wert: (e as HTMLOptionElement).value, text: e.textContent || "" })));
  const untereKante = auswahl.find((e) => /Kante \d+: (?:0 \/ 45 \/ 4 → 70 \/ 45 \/ 4|70 \/ 45 \/ 4 → 0 \/ 45 \/ 4)$/.test(e.text));
  expect(untereKante).toBeTruthy();
  await page.getByTestId("rotation-kante").selectOption(untereKante!.wert);
  await expect(page.getByTestId("rotation-punkt")).toHaveText("Drehpunkt: 35 / 45 / 4 mm");
  await page.getByTestId("rotation-bestaetigen").click();
  await expect(page.getByTestId("ansicht3d-info")).toContainText("70 × 60 × 90.6 mm");
  await page.getByRole("button", { name: "5. Drucken", exact: true }).click();
  await page.getByTestId("erzeugen").click();
  await expect(page.getByTestId("export-erfolg")).toBeVisible({ timeout: 120000 });
  await expect(page.getByTestId("export-erfolg")).toContainText("Netze sind geschlossen");
});

test("Mehrfachauswahl, Duplizieren, Speichern und erneutes Laden erhalten Drehungen", async ({ page }) => {
  test.skip(!MIT_FREECAD, "Echte FreeCAD-Geometrie erforderlich");
  await starten(page);
  await page.getByRole("button", { name: "Duplizieren", exact: true }).click();
  const panel = page.getByTestId("rotation-panel");
  await panel.locator("summary").click();
  const checks = panel.getByRole("group", { name: "Auswahl", exact: true }).getByRole("checkbox");
  await expect(checks).toHaveCount(2);
  await checks.nth(0).check(); await checks.nth(1).check();
  await neu(page);
  await page.getByTestId("rotation-z").fill("32.5");
  await page.getByTestId("rotation-bestaetigen").click();
  await expect(panel).toContainText("0 / 0 / 32.5");
  await page.getByRole("button", { name: "5. Drucken", exact: true }).click();
  const pfad = "rotation-e2e-" + Date.now() + ".cadstudio.json";
  await page.getByTestId("speicherpfad").fill(pfad);
  await page.getByTestId("speichern").click();
  await expect(page.getByTestId("meldung")).toContainText("Gespeichert");
  await page.reload();
  await page.getByRole("button", { name: /Eigene Teile/ }).last().click();
  await page.getByTestId("rotation-panel").locator("summary").click();
  await expect(page.getByTestId("rotation-panel")).toContainText("32.5");
  await page.getByRole("button", { name: "Duplizieren", exact: true }).click();
  await page.getByTestId("rotation-panel").locator("summary").click();
  await expect(page.getByTestId("rotation-panel")).toContainText("32.5");
});

test("Generator-Körper: Rotation, Rückgängig, Wiederholen und Bearbeiten", async ({ page }) => {
  test.skip(!MIT_FREECAD, "Echte FreeCAD-Geometrie erforderlich");
  await page.goto("/");
  await page.getByRole("button", { name: /Ersatzteile/ }).click();
  await expect(page.getByTestId("ansicht3d-info")).toBeVisible({ timeout: 60000 });
  const original = await page.getByTestId("ansicht3d-info").innerText();
  await page.getByTestId("rotation-panel").locator("summary").click();
  await neu(page);
  await page.getByTestId("rotation-x").fill("90");
  await page.getByTestId("rotation-bestaetigen").click();
  await expect(page.getByTestId("ansicht3d-info")).not.toHaveText(original);
  await page.getByTestId("koerper-rotation-undo").click();
  await expect(page.getByTestId("ansicht3d-info")).toHaveText(original);
  await page.getByTestId("koerper-rotation-redo").click();
  await page.getByTestId("rotation-bearbeiten-0").click();
  await expect(page.getByTestId("rotation-x")).toBeEnabled();
  await expect(page.getByTestId("rotation-x")).toHaveValue("90");
});

test("Gizmo: Ziehen aktualisiert die Live-Vorschau und bleibt nach Bestätigung bearbeitbar", async ({ page }) => {
  test.skip(!MIT_FREECAD, "Echte FreeCAD-Geometrie erforderlich");
  const fehler: string[] = [];
  page.on("pageerror", (e) => fehler.push(e.message));
  await starten(page);
  const vorher = await page.getByTestId("ansicht3d-info").innerText();
  await neu(page);
  const canvas = page.getByTestId("ansicht3d-buehne").locator("canvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  // Oberer roter X-Ring der festen Ausgangskamera; relative Canvas-Koordinaten.
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 154 / 380);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 328 / 590, box.y + box.height * 185 / 380, { steps: 15 });
  await page.mouse.up();
  const x = Number(await page.getByTestId("rotation-x").inputValue());
  expect(Math.abs(x)).toBeGreaterThan(5);
  expect(Math.abs(x)).toBeLessThan(180);
  await page.getByTestId("rotation-bestaetigen").click();
  await expect(page.getByTestId("ansicht3d-info")).not.toHaveText(vorher);
  await page.getByTestId("rotation-bearbeiten-0").click();
  await expect(page.getByTestId("rotation-x")).toBeEnabled();
  await expect(page.getByTestId("rotation-x")).toHaveValue(String(x));
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("rotation-start")).toBeVisible();
  expect(fehler).toEqual([]);
});

test("Gesamtansicht: eigene Teile behalten Drehungen beim Wechsel ins Zeichenblatt und Duplizieren", async ({ page }) => {
  test.skip(!MIT_FREECAD, "Echte FreeCAD-Geometrie erforderlich");
  await page.goto("/");
  await page.getByTestId("neue-schublade").click();
  await page.getByTestId("raster-berechnen").click();
  await page.getByRole("button", { name: "4. Eigene Teile", exact: true }).click();
  await page.getByTestId("vorlage").selectOption("platte");
  await page.getByRole("button", { name: "5. Drucken", exact: true }).click();
  await expect(page.getByTestId("ansicht3d-info")).toContainText("Echte Geometrie", { timeout: 60000 });
  const panel = page.getByTestId("rotation-panel");
  await panel.locator("summary").click();
  const checks = panel.getByRole("group", { name: "Auswahl", exact: true }).getByRole("checkbox");
  for (let i = 0; i < await checks.count(); i++) await checks.nth(i).uncheck();
  await panel.getByRole("checkbox", { name: "Platte mit Bohrungen", exact: true }).check();
  await neu(page);
  await page.getByTestId("rotation-x").fill("17.5");
  await page.getByTestId("rotation-bestaetigen").click();
  await expect(panel).toContainText("17.5 / 0 / 0");
  await page.getByRole("button", { name: "4. Eigene Teile", exact: true }).click();
  await panel.locator("summary").click();
  await expect(panel).toContainText("17.5 / 0 / 0");
  await page.getByRole("button", { name: "Duplizieren", exact: true }).click();
  await panel.locator("summary").click();
  await expect(panel).toContainText("17.5 / 0 / 0");
});
