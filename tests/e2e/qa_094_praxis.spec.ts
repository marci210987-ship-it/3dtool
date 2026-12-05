import fs from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const ablage = process.env.CADSTUDIO_QA_OUTPUT;

test.use({ actionTimeout: 25000, viewport: { width: 1600, height: 1000 } });
test.setTimeout(360000);
test.beforeEach(async ({ page }) => {
  page.on("dialog", (dialog) => dialog.accept());
});

async function neu(page: Page) {
  await page.goto("/");
  await page.getByTestId("neues-bauteil").click();
  await expect(page.getByTestId("zeichnen")).toBeVisible();
  expect(await page.title()).toBe("CAD Studio");
}

async function feld(page: Page, id: string, wert: string | number) {
  const input = page.getByTestId(id);
  await input.fill(String(wert));
  await input.press("Enter");
}

async function quader(page: Page, b: number, t: number, h: number, x = 0, y = 0, z = 0) {
  await page.getByTestId("gk-art").selectOption("platte");
  for (const [id, wert] of [["gk-b", b], ["gk-t", t], ["gk-h", h]]) await page.getByTestId(String(id)).fill(String(wert));
  await page.getByTestId("gk-hinzu").click();
  if (x) await feld(page, "form-x", x);
  if (y) await feld(page, "form-y", y);
  if (z) await feld(page, "form-z", z);
}

async function bohrung(page: Page, x: number, y: number, d = 4) {
  await page.getByTestId("gk-art").selectOption("bohrung");
  await page.getByTestId("gk-lage").selectOption("ursprung");
  await page.getByTestId("gk-d").fill(String(d));
  await page.getByTestId("gk-hinzu").click();
  await feld(page, "form-x", x);
  await feld(page, "form-y", y);
}

async function punkt(page: Page, x: number, y: number) {
  const blatt = page.getByTestId("zeichenblatt");
  await blatt.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const box = (await blatt.boundingBox())!;
  const vb = (await blatt.getAttribute("viewBox"))!.split(/\s+/).map(Number);
  const s = Math.min(box.width / vb[2], box.height / vb[3]);
  return {
    x: box.x + (box.width - vb[2] * s) / 2 + (x - vb[0]) * s,
    y: box.y + (box.height - vb[3] * s) / 2 + (-y - vb[1]) * s,
  };
}

async function gitter(page: Page, zeilen: number, abstandY: number) {
  const details = page.locator(".muster");
  if (!(await details.isVisible())) await page.getByText("Erweiterte Einstellungen").click();
  if ((await details.getAttribute("open")) === null) await details.locator("summary").click();
  for (const [id, wert] of Object.entries({ spalten: 6, zeilen, "abstand-x": 18, "abstand-y": abstandY })) {
    await page.getByTestId("muster-" + id).fill(String(wert));
  }
  await page.getByTestId("muster-gitter").click();
}

async function beschriftung(page: Page, text: string, x: number, y: number) {
  await page.getByTestId("ansicht-modus-split").click();
  await page.getByTestId("werkzeug-text").click();
  await page.getByTestId("text-neu").fill(text);
  await page.getByTestId("text-neu-hoehe").fill("5");
  await page.getByTestId("text-neu-art").selectOption("vertieft");
  const p = await punkt(page, x, y);
  await page.mouse.click(p.x, p.y);
  await expect(page.locator(".formliste li").filter({ hasText: text }).first()).toBeVisible();
}

async function screenshot(page: Page, name: string) {
  if (ablage) await page.screenshot({ path: path.join(ablage, "screenshots", name + ".png") });
}

async function speichern(page: Page, name: string, gehaeuse = false) {
  const response = page.waitForResponse((r) => r.request().method() === "POST" &&
    r.url().endsWith("/api") && r.request().postDataJSON().cmd === "save");
  if (gehaeuse) await page.getByRole("button", { name: "Speichern", exact: true }).click();
  else await page.getByTestId("workbench-speichern").click();
  const result = await (await response).json() as { ok: boolean; pfad: string };
  expect(result.ok).toBe(true);
  const saved = JSON.parse(await fs.readFile(result.pfad, "utf8"));
  if (ablage) await fs.copyFile(result.pfad, path.join(ablage, "projekte", name + ".cadstudio.json"));
  return saved;
}

async function exportieren(page: Page, name: string, gehaeuse = false, step = true) {
  if (!gehaeuse) await page.getByTestId("weiter-export").click();
  await page.getByTestId(gehaeuse ? "gehaeuse-erzeugen" : "erzeugen").click();
  await expect(page.getByTestId("export-erfolg")).toBeVisible({ timeout: 120000 });
  for (const art of (step ? ["STL", "STEP", "3MF", "FCStd"] : ["STL", "3MF", "FCStd"])) {
    const links = page.getByRole("link", { name: art, exact: true });
    await expect(links.first()).toBeVisible();
    if (!ablage) continue;
    for (const [i, link] of (await links.all()).entries()) {
      const von = new URL((await link.getAttribute("href"))!, page.url()).searchParams.get("pfad");
      expect(von).toBeTruthy();
      const nach = path.join(ablage, "exporte", `${name}-${i + 1}.${art.toLowerCase()}`);
      await fs.mkdir(path.dirname(nach), { recursive: true });
      await fs.copyFile(von!, nach);
    }
  }
}

async function drehung(page: Page, winkel: number, kante: boolean) {
  await page.getByTestId("werkzeug-drehen").click();
  await page.getByTestId("dreh-oeffnen").click();
  if (kante) {
    await page.getByTestId("dreh-achse-kante").click();
    await page.getByTestId("dreh-kante").selectOption({ label: "Unterkante vorne" });
    await feld(page, "dreh-w", winkel);
  } else {
    await feld(page, "dreh-z", winkel);
  }
  await page.getByTestId("dreh-anwenden").click();
  await page.getByTestId("werkzeug-wahl").click();
}

test("QA A · Dock mit Lehne, Kabelöffnung, Löchern und Gravur", async ({ page }) => {
  test.skip(!process.env.FREECADCMD, "Benötigt FreeCADCmd 1.1.x");
  await neu(page);
  await quader(page, 150, 85, 8);
  await page.getByText("Erweiterte Einstellungen", { exact: true }).click();
  await feld(page, "form-radius", 3);
  await quader(page, 130, 7, 85, 10, 76, 5);
  await drehung(page, -20, true);
  await quader(page, 125, 6, 16, 12, 5);
  await quader(page, 16, 12, 9, 67, 33);
  await page.getByTestId("form-operation").selectOption("abziehen");
  await bohrung(page, 15, 65);
  await bohrung(page, 135, 65);
  await beschriftung(page, "FrohnLabs", 38, 24);
  await page.getByTestId("ansicht-modus-3d").click();
  await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 90000 });
  await screenshot(page, "A-handyhalter");
  const saved = await speichern(page, "A-handyhalter");
  expect(saved.eigene[0].formen).toHaveLength(7);
  await exportieren(page, "A-handyhalter");
});

test("QA B · 30 Ausschnitte in zwei Formen und Bearbeitung nach Neustart", async ({ page }) => {
  test.skip(!process.env.FREECADCMD, "Benötigt FreeCADCmd 1.1.x");
  await neu(page);
  await quader(page, 120, 70, 20);
  await page.getByTestId("ansicht-modus-split").click();
  await bohrung(page, 12, 10, 6);
  await gitter(page, 3, 10);
  await quader(page, 7, 5, 20, 8, 40);
  await page.getByTestId("form-operation").selectOption("abziehen");
  await gitter(page, 2, 11);
  await beschriftung(page, "USB", 18, 61);
  await beschriftung(page, "A B C", 29, 65);
  const vorher = await speichern(page, "B-usb-organizer");
  expect(vorher.eigene[0].formen.filter((f: { loch: boolean; typ: string }) => f.loch && f.typ !== "text")).toHaveLength(30);
  await page.reload();
  await page.locator(".recent li button").first().click();
  await expect(page.getByTestId("teil-mass")).toContainText("120 × 70 × 20 mm");
  await page.locator(".formliste li button", { hasText: "Text „USB“" }).first().click();
  await page.getByTestId("text-inhalt").fill("USB A");
  const nachher = await speichern(page, "B-usb-organizer");
  expect(nachher.eigene[0].formen.find((f: { text?: string }) => f.text === "USB A")).toBeTruthy();
  await page.getByTestId("ansicht-modus-3d").click();
  await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 90000 });
  await screenshot(page, "B-usb-organizer");
  await exportieren(page, "B-usb-organizer");
});

test("QA C · Gehäuse mit Deckel, M3, Kabel und Lüftung", async ({ page }) => {
  test.skip(!process.env.FREECADCMD, "Benötigt FreeCADCmd 1.1.x");
  await page.goto("/");
  await page.getByRole("button", { name: /Elektronikgehäuse/i }).click();
  await expect(page.getByTestId("gehaeuse-mass")).toBeVisible();
  for (const [id, wert] of Object.entries({ innen_b_mm: 76, innen_t_mm: 48, innen_h_mm: 26, wand_mm: 2.4, boden_mm: 3.2, deckel_mm: 3.2 })) {
    await page.getByTestId("feld-" + id).fill(String(wert));
  }
  await page.getByTestId("feld-deckel").selectOption("schraube");
  await page.getByTestId("feld-schraube").selectOption("m3");
  await page.getByTestId("feld-lueftung").selectOption("ja");
  await page.getByTestId("feld-platine").selectOption("keine");
  const entfernen = page.getByRole("button", { name: "Weg", exact: true });
  while (await entfernen.count()) await entfernen.first().click();
  await page.getByTestId("oeffnung-neu").click();
  const oeffnung = page.getByTestId("oeffnung-0");
  await oeffnung.getByLabel("Seite", { exact: true }).selectOption("hinten");
  await oeffnung.getByLabel("Position", { exact: true }).fill("35");
  await oeffnung.getByLabel("Höhe von unten", { exact: true }).fill("11");
  await oeffnung.getByLabel("Breite", { exact: true }).fill("12");
  await oeffnung.getByLabel("Höhe", { exact: true }).fill("7");
  await expect(page.getByTestId("gehaeuse-fehler")).toHaveCount(0);
  const saved = await speichern(page, "C-elektronikgehaeuse", true);
  expect(Number(saved.gehaeuse.wand_mm)).toBe(2.4);
  await exportieren(page, "C-elektronikgehaeuse", true);
  await screenshot(page, "C-elektronikgehaeuse");
});

test("QA D · Montagewinkel mit Verstärkung, Bohrungen und Raumlage", async ({ page }) => {
  test.skip(!process.env.FREECADCMD, "Benötigt FreeCADCmd 1.1.x");
  await neu(page);
  await quader(page, 60, 42, 5);
  await quader(page, 60, 5, 44, 0, 37);
  await quader(page, 5, 24, 7, 5, 16);
  await page.getByText("Erweiterte Einstellungen", { exact: true }).click();
  await feld(page, "form-keil", 21);
  await bohrung(page, 18, 10);
  await bohrung(page, 42, 10);
  await page.getByTestId("werkzeug-wahl").click();
  await page.locator(".teileliste > ul > li > .baum-zeile button").filter({ hasText: "Eigenes Teil" }).first().click();
  await feld(page, "teil-x", -9);
  await feld(page, "teil-y", 12);
  await feld(page, "teil-z", 6);
  await feld(page, "teil-drehung", 30);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.getByTestId("ansicht-modus-3d").click();
  await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 90000 });
  await screenshot(page, "D-montagewinkel");
  const saved = await speichern(page, "D-montagewinkel");
  expect(saved.eigene[0]).toMatchObject({ x_mm: -9, y_mm: 12, z_mm: 6, drehung: 30 });
  await exportieren(page, "D-montagewinkel");
});

test("QA E · vorhandenen STL-Halter vermessen, skalieren und erneut exportieren", async ({ page }) => {
  test.skip(!process.env.FREECADCMD, "Benötigt FreeCADCmd 1.1.x");
  await neu(page);
  await page.locator("details summary", { hasText: /Import/i }).click();
  await page.getByTestId("import-stl-datei").setInputFiles(path.resolve("docs/qa/fixtures/handyhalter-093.stl"));
  await expect(page.getByTestId("teil-mass")).toContainText("160");
  await feld(page, "stl-skala-x", 0.8);
  await feld(page, "teil-x", 13);
  await feld(page, "teil-y", -7);
  await feld(page, "teil-z", 3);
  await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 90000 });
  const details = page.getByTestId("ausrichtung").locator("summary");
  if (!(await page.getByTestId("messen-an").isVisible())) await details.click();
  await page.getByTestId("messen-an").click();
  await page.getByTestId("messen-koerper").click();
  await expect(page.getByTestId("messen-wert-abmessung")).toContainText("≈ 128");
  await screenshot(page, "E-stl-messung");
  await page.keyboard.press("Escape");
  const saved = await speichern(page, "E-stl-ersatzteil");
  expect(saved.eigene.some((t: { mesh_stl?: unknown; y_mm?: number }) => t.mesh_stl && t.y_mm === -7)).toBe(true);
  await exportieren(page, "E-stl-ersatzteil", false, false);
});

test("QA F · geneigte Fläche aufbauen und ausschneiden", async ({ page }) => {
  test.skip(!process.env.FREECADCMD, "Benötigt FreeCADCmd 1.1.x");
  await neu(page);
  await quader(page, 64, 46, 22);
  await drehung(page, 20, true);
  const buehne = page.getByTestId("ansicht3d-buehne");
  async function flaeche() {
    await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 90000 });
    await page.getByTestId("werkzeug-wahl").click();
    await page.getByTestId("werkzeug-flaeche_skizze").click();
    await page.getByTestId("ansichten-wuerfel").locator(".viewcube-top").click();
    const box = (await buehne.boundingBox())!;
    await buehne.click({ position: { x: box.width * 0.44, y: box.height * 0.49 } });
    await page.getByTestId("flaeche-direkt-zeichnen").click();
    await page.getByTestId("flaeche-direkt-werkzeug-rechteck").click();
  }
  await flaeche();
  await feld(page, "flaeche-direkt-b", 14);
  await feld(page, "flaeche-direkt-h", 10);
  await feld(page, "flaeche-direkt-tiefe", 4);
  await screenshot(page, "F-geneigte-flaeche-entwurf");
  await page.getByTestId("flaeche-direkt-op-hinzufuegen").click();
  await expect(page.getByTestId("flaeche-feature-liste")).toContainText("Aufbau auf Fläche");
  await flaeche();
  await feld(page, "flaeche-direkt-b", 8);
  await feld(page, "flaeche-direkt-h", 6);
  await feld(page, "flaeche-direkt-tiefe", 2);
  await page.getByTestId("flaeche-direkt-op-ausschneiden").click();
  await expect(page.getByTestId("flaeche-feature-liste")).toContainText("Tasche");
  await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 90000 });
  const saved = await speichern(page, "F-geneigte-flaeche");
  const features = saved.eigene[0].flaechen_features;
  expect(features.map((f: { operation: string }) => f.operation)).toEqual(["hinzufuegen", "ausschneiden"]);
  for (const f of features) {
    expect(Math.abs(f.ebene.normal[2])).toBeCloseTo(Math.cos(20 * Math.PI / 180), 2);
  }
  await expect(page.getByTestId("flaeche-fester-bezug")).toContainText("Lage und Öffnung prüfen");
  await screenshot(page, "F-geneigte-flaeche-fertig");
  await exportieren(page, "F-geneigte-flaeche");
  await expect(page.getByTestId("export-erfolg").getByText(/Flächenbearbeitungen bleiben fest im Bauteil/)).toBeVisible();
});

test("QA-001 · negative Schnellmaße werden sichtbar abgelehnt und nie ersetzt", async ({ page }) => {
  await neu(page);
  for (const schlecht of ["-5", "0", "", "abc"]) {
    await page.getByTestId("gk-b").fill(schlecht);
    await page.getByTestId("gk-t").fill("25");
    await page.getByTestId("gk-h").fill("8");
    await page.getByTestId("gk-hinzu").click();
    await expect(page.getByTestId("gk-fehler")).toContainText("Breite");
    await expect(page.getByTestId("gk-b")).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByTestId("gk-b")).toHaveValue(schlecht);
    expect(await page.locator(".formliste li").count(), `Breite „${schlecht}“ darf keinen Körper erzeugen`).toBe(0);
  }
  await screenshot(page, "QA-001-negatives-schnellmass");
  // Nach der Korrektur entsteht genau der Körper mit den eingegebenen Maßen (deutsches Komma)
  await page.getByTestId("gk-b").fill("42,5");
  await expect(page.getByTestId("gk-fehler")).toHaveCount(0);
  await page.getByTestId("gk-hinzu").click();
  await expect(page.locator(".formliste li")).toHaveCount(1);
  await expect(page.getByTestId("teil-mass")).toContainText("42.5 × 25 × 8 mm");
});

test("QA-002 · gewöhnlicher Ausschnitt ohne Kontakt wird gemeldet und blockiert den Export", async ({ page }) => {
  test.skip(!process.env.FREECADCMD, "Benötigt FreeCADCmd 1.1.x");
  await neu(page);
  await quader(page, 40, 30, 12);
  await quader(page, 6, 6, 12, 58, 48);
  await page.getByTestId("form-operation").selectOption("abziehen");
  // Die Vorschau meldet die betroffene Operation und markiert sie in der Formliste
  await expect(page.getByTestId("ansicht3d-fehler")).toContainText("berührt den Körper nicht", { timeout: 90000 });
  await expect(page.getByTestId("form-fehler-1")).toBeVisible();
  await expect(page.locator('.formliste li[data-fehlerhaft="true"]')).toHaveCount(1);
  await screenshot(page, "QA-002-ausschnitt-ohne-kontakt");
  await page.getByTestId("weiter-export").click();
  await page.getByTestId("erzeugen").click();
  await expect(page.getByTestId("export-fehler")).toContainText("berührt den Körper nicht", { timeout: 90000 });
  // Sichtbare Kurzmeldung (nicht nur in den technischen Details)
  await expect(page.getByTestId("export-fehler").locator("p").first()).toContainText("berührt den Körper nicht");
  await expect(page.getByTestId("export-erfolg")).toHaveCount(0);
});

test("QA-002 · die fehlerhafte Operation lässt sich ausschalten und der Export gelingt danach", async ({ page }) => {
  test.skip(!process.env.FREECADCMD, "Benötigt FreeCADCmd 1.1.x");
  await neu(page);
  await quader(page, 40, 30, 12);
  await quader(page, 6, 6, 12, 58, 48);
  await page.getByTestId("form-operation").selectOption("abziehen");
  await expect(page.getByTestId("form-fehler-1")).toBeVisible({ timeout: 90000 });
  await page.getByTestId("form-ausschalten-1").click();
  await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 90000 });
  await expect(page.getByTestId("form-fehler-1")).toHaveCount(0);
  await page.getByTestId("weiter-export").click();
  await page.getByTestId("erzeugen").click();
  await expect(page.getByTestId("export-erfolg")).toBeVisible({ timeout: 90000 });
});

test("Kleine Details unter 0,4 mm sind konstruierbar und blockieren den Export nicht (nur Druckhinweis)", async ({ page }) => {
  test.skip(!process.env.FREECADCMD, "Benötigt FreeCADCmd 1.1.x");
  await neu(page);
  await quader(page, 40, 30, 12);
  await quader(page, 0.1, 5, 0.1, 5, 5, 12);
  await expect(page.locator(".formliste li")).toHaveCount(2);
  await expect(page.getByTestId("gk-fehler")).toHaveCount(0);
  await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 90000 });
  await page.getByTestId("weiter-export").click();
  await page.getByTestId("erzeugen").click();
  await expect(page.getByTestId("export-erfolg")).toBeVisible({ timeout: 90000 });
  await expect(page.getByTestId("export-fehler")).toHaveCount(0);
});

test("Unter der geometrischen Grenze von 0,05 mm wird abgelehnt", async ({ page }) => {
  await neu(page);
  await page.getByTestId("gk-b").fill("0,04");
  await page.getByTestId("gk-t").fill("10");
  await page.getByTestId("gk-h").fill("5");
  await page.getByTestId("gk-hinzu").click();
  await expect(page.getByTestId("gk-fehler")).toContainText("zu klein");
  await expect(page.locator(".formliste li")).toHaveCount(0);
  await page.getByTestId("gk-b").fill("0,05");
  await page.getByTestId("gk-hinzu").click();
  await expect(page.locator(".formliste li")).toHaveCount(1);
});

test("Randfälle: klein und groß, schnelle Maßänderung, Undo-Redo und offener Entwurf", async ({ page }) => {
  await neu(page);
  await quader(page, 0.1, 0.2, 0.3);
  await quader(page, 250, 240, 200);
  await expect(page.locator(".formliste li")).toHaveCount(2);
  await expect(page.getByTestId("teil-mass")).toContainText("250 × 240 × 200 mm");
  await page.getByTestId("workbench-speichern").scrollIntoViewIfNeeded();
  for (let i = 0; i < 2; i++) {
    await page.getByTestId("rueckgaengig").click();
    await expect(page.locator(".formliste li")).toHaveCount(1);
    await expect(page.getByTestId("teil-mass")).toContainText("0.1 × 0.2 × 0.3 mm");
    await page.getByTestId("wiederholen").click();
    await expect(page.locator(".formliste li")).toHaveCount(2);
  }
  await page.getByTestId("ansicht-modus-split").click();
  await page.getByTestId("werkzeug-rechteck").click();
  const start = await punkt(page, 55, 100);
  const ende = await punkt(page, 83, 120);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(ende.x, ende.y);
  const antwort = page.waitForResponse((r) => r.request().method() === "POST" &&
    r.url().endsWith("/api") && r.request().postDataJSON().cmd === "save");
  await page.keyboard.press("Control+s");
  const ergebnis = await (await antwort).json() as { ok: boolean; pfad: string };
  expect(ergebnis.ok).toBe(true);
  const gesichert = JSON.parse(await fs.readFile(ergebnis.pfad, "utf8"));
  expect(gesichert.eigene[0].formen).toHaveLength(2);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(page.locator(".formliste li")).toHaveCount(2);
});

test("Randfall: Abziehen desselben Volumens über 3D-Boolean", async ({ page }) => {
  test.skip(!process.env.FREECADCMD, "Benötigt FreeCADCmd 1.1.x");
  await neu(page);
  await quader(page, 20, 20, 10);
  await page.getByTestId("teil-neu").click();
  await quader(page, 20, 20, 10);
  const teilliste = page.locator(".teileliste > ul > li > .baum-zeile button").filter({ hasText: /Eigenes Teil/ });
  await teilliste.nth(0).click();
  await teilliste.nth(1).click({ modifiers: ["Control"] });
  await page.getByTestId("bool-vorschau-abziehen").click();
  const status = page.getByTestId("bool-vorschau-status");
  await expect(status).toContainText(/leer|entfernt|kein|fehl|ungült|volumen/i, { timeout: 90000 });
  await expect(page.getByTestId("bool-bestaetigen")).toBeDisabled();
  await screenshot(page, "G-leeres-boolean");
  await page.getByTestId("bool-abbrechen").click();
  await expect(teilliste).toHaveCount(2);
});

test("QA beta.12 · ebene Tasche folgt ihrem Quader bei X- und Z-Versatz", async ({ page }) => {
  await neu(page);
  await quader(page, 60, 40, 20);
  await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 90000 });
  await page.getByTestId("werkzeug-flaeche_skizze").click();
  await page.getByTestId("ansichten-wuerfel").locator(".viewcube-top").click();
  const buehne = page.getByTestId("ansicht3d-buehne");
  const box = (await buehne.boundingBox())!;
  await buehne.click({ position: { x: box.width * 0.44, y: box.height * 0.49 } });
  await page.getByTestId("flaeche-direkt-zeichnen").click();
  await page.getByTestId("flaeche-direkt-werkzeug-rechteck").click();
  await feld(page, "flaeche-direkt-b", 8);
  await feld(page, "flaeche-direkt-h", 6);
  await feld(page, "flaeche-direkt-tiefe", 4);
  await page.getByTestId("flaeche-direkt-op-ausschneiden").click();
  await expect(page.getByTestId("flaeche-feature-liste")).toContainText("Tasche");
  const vorher = (await speichern(page, "F2-flaechenbezug-vorher")).eigene[0];
  const tasche = vorher.flaechen_features[0];
  expect(tasche.formbezug).toEqual({ fid: vorher.formen[0].fid, achse: 2, vorzeichen: 1 });
  await page.getByTestId("werkzeug-wahl").click();
  await feld(page, "form-x", 10);
  await feld(page, "form-z", 2);
  await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 90000 });
  const nachher = (await speichern(page, "F2-flaechenbezug-nachher")).eigene[0].flaechen_features[0];
  expect(nachher.ebene.ursprung[0]).toBeCloseTo(tasche.ebene.ursprung[0] + 10, 5);
  expect(nachher.ebene.ursprung[1]).toBeCloseTo(tasche.ebene.ursprung[1], 5);
  expect(nachher.ebene.ursprung[2]).toBeCloseTo(tasche.ebene.ursprung[2] + 2, 5);
  expect(nachher.kontur).toEqual(tasche.kontur);
  expect(nachher.tiefe_mm).toBe(4);
  await exportieren(page, "F2-flaechenbezug-nachher");
});

test("QA beta.12 · ebene Tasche folgt ihrem Aufsatz im zusammengesetzten Körper", async ({ page }) => {
  await neu(page);
  await quader(page, 60, 40, 8);
  await quader(page, 20, 20, 10, 20, 10, 5);
  await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 90000 });
  await page.getByTestId("werkzeug-flaeche_skizze").click();
  await page.getByTestId("ansichten-wuerfel").locator(".viewcube-top").click();
  const buehne = page.getByTestId("ansicht3d-buehne");
  const box = (await buehne.boundingBox())!;
  await buehne.click({ position: { x: box.width * 0.5, y: box.height * 0.5 } });
  await page.getByTestId("flaeche-direkt-zeichnen").click();
  await page.getByTestId("flaeche-direkt-werkzeug-rechteck").click();
  await feld(page, "flaeche-direkt-b", 8);
  await feld(page, "flaeche-direkt-h", 6);
  await feld(page, "flaeche-direkt-tiefe", 4);
  await page.getByTestId("flaeche-direkt-op-ausschneiden").click();
  const vorher = (await speichern(page, "F3-flaechenbezug-stufe-vorher")).eigene[0];
  const tasche = vorher.flaechen_features[0];
  expect(tasche.formbezug).toEqual({ fid: vorher.formen[1].fid, achse: 2, vorzeichen: 1 });
  await page.getByTestId("werkzeug-wahl").click();
  await feld(page, "form-x", 30);
  await feld(page, "form-z", 7);
  await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 90000 });
  const nachher = (await speichern(page, "F3-flaechenbezug-stufe-nachher")).eigene[0].flaechen_features[0];
  expect(nachher.ebene.ursprung[0]).toBeCloseTo(tasche.ebene.ursprung[0] + 10, 5);
  expect(nachher.ebene.ursprung[1]).toBeCloseTo(tasche.ebene.ursprung[1], 5);
  expect(nachher.ebene.ursprung[2]).toBeCloseTo(tasche.ebene.ursprung[2] + 2, 5);
  expect(nachher.kontur).toEqual(tasche.kontur);
  expect(nachher.tiefe_mm).toBe(4);
  await exportieren(page, "F3-flaechenbezug-stufe-nachher");
});
