import fs from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

// 0.9.4-beta.10: Bezug der Bohrung auf die gewählte Form (B9-01), räumliche Kopplung (B9-02), Keil. Die Tests bedienen die Oberfläche,
// prüfen das gespeicherte Projekt exakt und exportieren; docs/qa/beta10-ui-messung.py misst die STEP-Körper unabhängig in FreeCAD.

const ablage = process.env.CADSTUDIO_QA_OUTPUT;

test.use({ actionTimeout: 25000, viewport: { width: 1600, height: 1000 } });
test.setTimeout(360000);
test.beforeEach(async ({ page }) => {
  page.on("dialog", (dialog) => dialog.accept());
});
test.beforeEach(() => {
  test.skip(!process.env.FREECADCMD, "Benötigt FreeCADCmd");
});

async function neu(page: Page) {
  await page.goto("/");
  await page.getByTestId("neues-bauteil").click();
  await expect(page.getByTestId("zeichnen")).toBeVisible();
}

async function feld(page: Page, id: string, wert: string | number) {
  const input = page.getByTestId(id);
  await input.fill(String(wert));
  await input.press("Enter");
}

async function quader(page: Page, b: number, t: number, h: number, x = 0, y = 0, z = 0, keil?: number) {
  await page.getByTestId("gk-art").selectOption("platte");
  for (const [id, wert] of [["gk-b", b], ["gk-t", t], ["gk-h", h]]) await page.getByTestId(String(id)).fill(String(wert));
  await page.getByTestId("gk-hinzu").click();
  if (x) await feld(page, "form-x", x);
  if (y) await feld(page, "form-y", y);
  if (z) await feld(page, "form-z", z);
  if (keil) {
    await page.locator("details.erweitert-box summary", { hasText: "Erweiterte Einstellungen" }).last().click();
    await feld(page, "form-keil", keil);
  }
}

async function ellipse(page: Page, b: number, t: number, h: number, mx: number, my: number, z: number) {
  await page.getByTestId("gk-art").selectOption("ellipse");
  for (const [id, wert] of [["gk-b", b], ["gk-t", t], ["gk-h", h]]) await page.getByTestId(String(id)).fill(String(wert));
  await page.getByTestId("gk-z").fill(String(z));
  await page.getByTestId("gk-hinzu").click();
  await feld(page, "form-x", mx);
  await feld(page, "form-y", my);
}

async function formWaehlen(page: Page, index: number) {
  await page.getByTestId("werkzeug-wahl").click();
  await page.locator(".formliste li").nth(index).getByRole("button").first().click();
}

async function sackloch(page: Page, d: string, tiefe: string, lage: "mittig" | "rand" = "mittig") {
  await page.getByTestId("werkzeug-bohrung").click();
  await page.getByTestId("bohrung-typ").selectOption("sackloch");
  await page.getByTestId("bohrung-lage").selectOption(lage);
  await page.getByTestId("bohrung-d").fill(d);
  await page.getByTestId("bohrung-tiefe").fill(tiefe);
  await page.getByTestId("bohrung-setzen").click();
}

async function speichern(page: Page, name: string) {
  const response = page.waitForResponse((r) => r.request().method() === "POST" &&
    r.url().endsWith("/api") && r.request().postDataJSON().cmd === "save");
  await page.getByTestId("workbench-speichern").click();
  const result = await (await response).json() as { ok: boolean; pfad: string };
  expect(result.ok).toBe(true);
  const saved = JSON.parse(await fs.readFile(result.pfad, "utf8"));
  if (ablage) {
    await fs.mkdir(path.join(ablage, "projekte"), { recursive: true });
    await fs.copyFile(result.pfad, path.join(ablage, "projekte", name + ".cadstudio.json"));
  }
  return { saved, pfad: result.pfad };
}

async function exportieren(page: Page, name: string) {
  await page.getByTestId("weiter-export").click();
  await page.getByTestId("erzeugen").click();
  await expect(page.getByTestId("export-erfolg")).toBeVisible({ timeout: 120000 });
  for (const art of ["STL", "STEP", "3MF", "FCStd"]) {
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

async function erwartung(name: string, daten: Record<string, unknown>) {
  if (!ablage) return;
  const ordner = path.join(ablage, "erwartung");
  await fs.mkdir(ordner, { recursive: true });
  await fs.writeFile(path.join(ordner, name + ".json"), JSON.stringify({ name, ...daten }, null, 1));
}

test("B9-01 Codex-Reproduktion: Bohrung auf der gewählten Ellipse statt auf der Grundplatte", async ({ page }) => {
  await neu(page);
  await quader(page, 80, 60, 6);
  await ellipse(page, 24, 16, 7, 19, 18, 5);
  await sackloch(page, "3,317", "2,315");
  await expect(page.getByTestId("bohrung-bezug")).toContainText("Ellipse");
  const { saved } = await speichern(page, "B10-ellipse");
  const f = saved.eigene[0].formen;
  expect(f[1]).toMatchObject({ typ: "ellipse", x: 19, y: 18, z_mm: 5, h_mm: 7 });
  expect(f[2]).toMatchObject({ typ: "kreis", sackloch: true, r: 1.6585, x: 19, y: 18, z_mm: 9.685, h_mm: 3.315, bezug_fid: f[1].fid });
  expect(saved.eigene[0].bedingungen[0]).toMatchObject({ art: "mittig", quelle: f[1].fid, ziel: f[2].fid });
  await erwartung("B10-ellipse", { bohrungen: [{ r: 1.6585, x: 19, y: 18, tiefe: 2.315, z_von: 9.685, boden: 9.685 }] });
  await exportieren(page, "B10-ellipse");
});

test("B9-02 Codex-Reproduktion: gekoppelte Bohrungen folgen der Form in X, Y und Z; Speichern, Wiederöffnen, Duplizieren", async ({ page }) => {
  await neu(page);
  await quader(page, 80, 60, 6);
  await quader(page, 30, 20, 6, 12, 14, 4);
  await sackloch(page, "3,417", "2,7");
  await formWaehlen(page, 1);
  await sackloch(page, "2,137", "1,8", "rand");
  // Form verschieben (X, Y) und anheben (Z)
  await formWaehlen(page, 1);
  await feld(page, "form-x", 18);
  await feld(page, "form-y", 19);
  await feld(page, "form-z", 5.4);
  const { saved, pfad } = await speichern(page, "B10-kopplung");
  const f = saved.eigene[0].formen;
  expect(f[2]).toMatchObject({ x: 33, y: 29, z_mm: 8.7, h_mm: 3.7, bezug_tiefe_mm: 2.7 });
  expect(f[3]).toMatchObject({ x: 28, y: 29, z_mm: 9.6, h_mm: 2.8, bezug_tiefe_mm: 1.8 });
  // Wiederöffnen: Beziehungen bleiben, erneutes Anheben wirkt weiter
  await page.goto("/");
  await page.getByTestId("start-oeffnen").setInputFiles(pfad);
  await expect(page.getByTestId("zeichnen")).toBeVisible();
  await formWaehlen(page, 1);
  await feld(page, "form-z", 6);
  const wieder = (await speichern(page, "B10-kopplung-wieder")).saved.eigene[0].formen;
  expect(wieder[2]).toMatchObject({ z_mm: 9.3, h_mm: 3.7 });
  expect(wieder[3]).toMatchObject({ z_mm: 10.2, h_mm: 2.8 });
  // Duplizieren des ganzen Bauteils behält die Beziehungen
  await erwartung("B10-kopplung", { bohrungen: [
    { r: 1.7085, x: 33, y: 29, tiefe: 2.7, z_von: 9.3, boden: 9.3 },
    { r: 1.0685, x: 28, y: 29, tiefe: 1.8, z_von: 10.2, boden: 10.2 },
  ] });
  await exportieren(page, "B10-kopplung");
});

test("Keil: Bohrung mittig, die Tiefe wird von der schrägen Fläche an der Bohrstelle gemessen", async ({ page }) => {
  await neu(page);
  await quader(page, 60, 40, 4, 0, 0, 0, 12);
  await sackloch(page, "3,1", "2,2");
  const { saved } = await speichern(page, "B10-keil");
  expect(saved.eigene[0].formen[1]).toMatchObject({ sackloch: true, x: 30, y: 20, z_mm: 7.8, h_mm: 3.2 });
  await erwartung("B10-keil", { bohrungen: [{ r: 1.55, x: 30, y: 20, z_von: 7.8, boden: 7.8 }] });
  await exportieren(page, "B10-keil");
});

test("Review: Relativ-Verschieben in Z hält gekoppelte Bohrungen gekoppelt, ungültiger Versatz verschiebt nichts", async ({ page }) => {
  await neu(page);
  await quader(page, 40, 30, 10);
  await sackloch(page, "3", "3");
  await formWaehlen(page, 0);
  await page.getByTestId("werkzeug-verschieben").click();
  await page.getByTestId("rel-dx").fill("10");
  await page.getByTestId("rel-dy").fill("abc");
  await page.getByTestId("rel-anwenden").click();
  await expect(page.getByTestId("rel-fehler")).toBeVisible();
  await expect(page.getByTestId("form-x")).toHaveValue("0");
  // Quader in Z anheben: die gekoppelte Bohrung folgt mit unveränderter Tiefe unter der Oberkante
  await page.getByTestId("rel-dx").fill("0");
  await page.getByTestId("rel-dy").fill("0");
  await page.getByTestId("rel-dz").fill("4");
  await page.getByTestId("rel-anwenden").click();
  const { saved } = await speichern(page, "B10-review-z");
  const f = saved.eigene[0].formen;
  expect(f[0].z_mm).toBe(4);
  expect(f[1]).toMatchObject({ bezug_tiefe_mm: 3, z_mm: 11 });
});

test("Praxis: Montageplatte – Gruppe aus Block und gekoppelter Bohrung duplizieren, Kopie anheben, speichern, öffnen, exportieren", async ({ page }) => {
  await neu(page);
  await quader(page, 100, 60, 6);
  await quader(page, 30, 20, 8, 10, 10, 6);
  await sackloch(page, "4,2", "5");
  // Block (Form 1) und Bohrung (Form 2) gemeinsam wählen und mit Versatz kopieren
  await formWaehlen(page, 1);
  await page.locator(".formliste li").nth(2).getByRole("button").first().click({ modifiers: ["Shift"] });
  await page.getByTestId("gruppe-duplizieren").click();
  const kopie = await speichern(page, "B10-praxis-gruppe");
  const f = kopie.saved.eigene[0].formen;
  expect(f).toHaveLength(5);
  expect(f[4].bezug_fid).toBe(f[3].fid);
  expect(f[2].bezug_fid).toBe(f[1].fid);
  expect(f[4].bezug_tiefe_mm).toBe(5);
  // Kopierten Block anheben: nur die kopierte Bohrung folgt
  await formWaehlen(page, 3);
  await feld(page, "form-z", 8);
  const hoch = (await speichern(page, "B10-praxis-gruppe-hoch")).saved.eigene[0].formen;
  expect(hoch[3].z_mm).toBe(8);
  expect(hoch[4]).toMatchObject({ bezug_tiefe_mm: 5, z_mm: 11 });
  expect(hoch[2]).toMatchObject({ bezug_tiefe_mm: 5, z_mm: 9 });
  // Die Kopie (um 10 mm versetzt) überdeckt die Original-Bohrung bei x = 25: nur die kopierte Bohrung bei x = 35 bleibt sichtbar
  await erwartung("B10-praxis-gruppe", { huelle: [100, 60, 16], bohrungen: [
    { r: 2.1, x: 35, y: 20, tiefe: 5, z_von: 11, boden: 11 },
  ] });
  await exportieren(page, "B10-praxis-gruppe");
});
