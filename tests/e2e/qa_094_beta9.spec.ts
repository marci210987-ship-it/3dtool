import fs from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

// 0.9.4-beta.9, Befund B8-01: Ein Sackloch beginnt an der Oberkante der gewählten Form (z_mm + Höhe), nicht an der Standardhöhe des
// Bauteils. Die Tests bedienen die Oberfläche wie die QA, prüfen die gespeicherten Werte exakt und exportieren; die unabhängige
// Messung der exportierten STEP-Körper in FreeCAD erledigt docs/qa/beta9-ui-messung.py (Erwartungen unter CADSTUDIO_QA_OUTPUT/erwartung).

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

async function quader(page: Page, b: number, t: number, h: number, x = 0, y = 0, z = 0) {
  await page.getByTestId("gk-art").selectOption("platte");
  for (const [id, wert] of [["gk-b", b], ["gk-t", t], ["gk-h", h]]) await page.getByTestId(String(id)).fill(String(wert));
  await page.getByTestId("gk-hinzu").click();
  if (x) await feld(page, "form-x", x);
  if (y) await feld(page, "form-y", y);
  if (z) await feld(page, "form-z", z);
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

/** Erwartung für die unabhängige FreeCAD-Messung: Radius, Tiefe, Restboden (null = durchgehend) je Bohrung, entlang +Z des Teils. */
async function erwartung(name: string, bohrungen: Array<{ r: number; tiefe: number; boden: number | null }>) {
  if (!ablage) return;
  const ordner = path.join(ablage, "erwartung");
  await fs.mkdir(ordner, { recursive: true });
  await fs.writeFile(path.join(ordner, name + ".json"), JSON.stringify({ name, bohrungen }, null, 1));
}

test("B8-01 Codex-Reproduktion: Platte 4 mm lokal um 2 mm angehoben, Sackloch Ø 3,317 mm, 3,2 mm tief", async ({ page }) => {
  await neu(page);
  await quader(page, 61, 43, 4, 0, 0, 2);
  await sackloch(page, "3,317", "3,2");
  const { saved } = await speichern(page, "B9-angehoben");
  expect(saved.eigene[0].formen[0]).toMatchObject({ z_mm: 2, h_mm: 4 });
  expect(saved.eigene[0].formen[1]).toMatchObject({ sackloch: true, r: 1.6585, z_mm: 2.8, h_mm: 4.2 });
  await erwartung("B9-angehoben", [{ r: 1.6585, tiefe: 3.2, boden: 0.8 }]);
  await exportieren(page, "B9-angehoben");
});

test("B8-01 unverschobene Platte: Verhalten unverändert (z_mm 0,8)", async ({ page }) => {
  await neu(page);
  await quader(page, 61, 43, 4);
  await sackloch(page, "3,317", "3,2");
  const { saved } = await speichern(page, "B9-unverschoben");
  expect(saved.eigene[0].formen[1]).toMatchObject({ sackloch: true, r: 1.6585, z_mm: 0.8, h_mm: 4.2 });
  await erwartung("B9-unverschoben", [{ r: 1.6585, tiefe: 3.2, boden: 0.8 }]);
  await exportieren(page, "B9-unverschoben");
});

test("B8-01 gestapelte Körper: gewählt ist der obere, die Bohrung beginnt an seiner Oberkante und bleibt auf seiner Mitte", async ({ page }) => {
  await neu(page);
  await quader(page, 61, 43, 4);
  await quader(page, 30, 20, 10, 10, 10, 4);
  await formWaehlen(page, 1);
  await sackloch(page, "3", "6");
  const { saved } = await speichern(page, "B9-gestapelt");
  const loch = saved.eigene[0].formen[2];
  expect(loch).toMatchObject({ sackloch: true, r: 1.5, z_mm: 8, h_mm: 7, x: 25, y: 20 }); // Oberkante 14 minus 6; Mitte des oberen Körpers
  await erwartung("B9-gestapelt", [{ r: 1.5, tiefe: 6, boden: 8 }]);
  await exportieren(page, "B9-gestapelt");
});

test("B8-01 mehrere Bohrungen am selben angehobenen Körper, Speichern, Wiederöffnen und Duplizieren", async ({ page }) => {
  await neu(page);
  await quader(page, 61, 43, 4, 0, 0, 2);
  await sackloch(page, "3,317", "3,2");
  await formWaehlen(page, 0);
  await sackloch(page, "2", "1,5", "rand");
  const { saved, pfad } = await speichern(page, "B9-mehrere");
  const formen = saved.eigene[0].formen;
  expect(formen[1]).toMatchObject({ z_mm: 2.8, h_mm: 4.2 });
  expect(formen[2]).toMatchObject({ r: 1, z_mm: 4.5, h_mm: 2.5 });
  // Wiederöffnen
  await page.goto("/");
  await page.getByTestId("start-oeffnen").setInputFiles(pfad);
  await expect(page.getByTestId("zeichnen")).toBeVisible();
  const wieder = (await speichern(page, "B9-mehrere-wieder")).saved.eigene[0].formen;
  expect(wieder[1]).toMatchObject({ z_mm: 2.8, h_mm: 4.2 });
  expect(wieder[2]).toMatchObject({ z_mm: 4.5, h_mm: 2.5 });
  // Duplizieren des zweiten Lochs behält den Höhenbezug (Kopie wird verschoben, sonst entfernte sie kein Material)
  await formWaehlen(page, 2);
  await page.getByTestId("werkzeug-duplizieren").click();
  await feld(page, "form-x", 45);
  await feld(page, "form-y", 12);
  const dup = (await speichern(page, "B9-duplikat")).saved.eigene[0].formen;
  expect(dup).toHaveLength(4);
  expect(dup[3]).toMatchObject({ sackloch: true, r: 1, z_mm: 4.5, h_mm: 2.5, x: 45, y: 12 });
  await erwartung("B9-duplikat", [
    { r: 1.6585, tiefe: 3.2, boden: 0.8 },
    { r: 1, tiefe: 1.5, boden: 2.5 }, // zweimal: Original und Kopie (gleicher Radius)
  ]);
  await exportieren(page, "B9-duplikat");
});

test("B8-01 absichtlich durchgehendes Sackloch (Tiefe über der Oberkante) bleibt zulässig", async ({ page }) => {
  await neu(page);
  await quader(page, 61, 43, 4, 0, 0, 2);
  await sackloch(page, "3,317", "7");
  const { saved } = await speichern(page, "B9-durchgang");
  expect(saved.eigene[0].formen[1]).toMatchObject({ sackloch: true, z_mm: 0, h_mm: 8 });
  await erwartung("B9-durchgang", [{ r: 1.6585, tiefe: 4, boden: null }]);
  await exportieren(page, "B9-durchgang");
});
