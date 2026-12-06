import { chromium, expect } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const port = Number(process.env.CADSTUDIO_WEBVIEW_TEST_PORT);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("Ungültiger WebView-Testport");
const endpoint = `http://127.0.0.1:${port}`;
const profile = process.env.CADSTUDIO_HOME;
if (!profile) throw new Error("Isoliertes CADSTUDIO_HOME fehlt");

const deadline = Date.now() + 60_000;
let browser;
while (!browser) {
  try {
    browser = await chromium.connectOverCDP(endpoint, { timeout: 1_500 });
  } catch (error) {
    if (Date.now() >= deadline) throw error;
    await delay(500);
  }
}

try {
  const context = browser.contexts()[0];
  const page = context.pages().find((tab) => tab.url().startsWith("http://tauri.localhost"))
    ?? await context.waitForEvent("page", { timeout: 30_000 });
  await page.waitForURL(/^http:\/\/tauri\.localhost(?:\/|$)/, { timeout: 30_000 });
  page.setDefaultTimeout(25_000);
  const verify = expect.configure({ timeout: 25_000 });
  page.on("pageerror", (error) => console.error(`WebView: ${error.message}`));
  page.on("dialog", async (dialog) => {
    if (dialog.type() === "confirm" && dialog.message().includes("Ungespeicherte")) {
      await dialog.accept();
    } else {
      await dialog.dismiss();
    }
  });
  const element = (id) => page.getByTestId(id);
  const button = (name) => page.getByRole("button", { name, exact: true });

  async function home() {
    await button("← Startseite").click();
  }

  async function reopen(file) {
    await home();
    await element("start-oeffnen").setInputFiles(path.resolve(file));
    await verify(element("zeichnen")).toBeVisible();
  }

  async function block() {
    await element("neues-bauteil").click();
    await verify(element("zeichnen")).toBeVisible();
    for (const [id, value] of [["gk-b", "61"], ["gk-t", "43"], ["gk-h", "4"]]) {
      await element(id).fill(value);
    }
    await element("gk-hinzu").click();
    await verify(element("formliste").locator("li")).toHaveCount(1);
  }

  async function field(id, value) {
    const input = element(id);
    await input.fill(value);
    await input.press("Tab");
  }

  async function blindHole(depth) {
    await element("werkzeug-bohrung").click();
    await element("bohrung-typ").selectOption("sackloch");
    await element("bohrung-lage").selectOption("mittig");
    await element("bohrung-d").fill("3,317");
    await element("bohrung-tiefe").fill(depth);
    await element("bohrung-setzen").click();
  }

  async function save() {
    const response = page.waitForResponse((r) => r.request().method() === "POST" &&
      r.url().endsWith("/api") && r.request().postDataJSON().cmd === "save");
    await element("workbench-speichern").click();
    const result = await (await response).json();
    verify(result.ok, result.fehler).toBe(true);
    return { file: result.pfad, project: JSON.parse(await fs.readFile(result.pfad, "utf8")) };
  }

  async function exportBody(name) {
    await element("weiter-export").click();
    await element("erzeugen").click();
    await verify(element("export-erfolg")).toBeVisible({ timeout: 120_000 });
    for (const kind of ["STL", "STEP", "3MF", "FCStd"]) {
      const link = page.getByRole("link", { name: kind, exact: true }).first();
      await verify(link).toBeVisible();
      const filename = new URL(await link.getAttribute("href"), page.url()).searchParams.get("pfad");
      verify(filename).toBeTruthy();
      await fs.access(filename);
      if (name) {
        const folder = path.join(profile, "qa-exports", name);
        await fs.mkdir(folder, { recursive: true });
        await fs.copyFile(filename, path.join(folder, `E1.${kind.toLowerCase()}`));
      }
    }
    await button("← Zurück zur Workbench").click();
  }

  await block();
  await blindHole("3,713");
  await element("bohrung-tiefe").fill("4,7317");
  await element("bohrung-setzen").click();
  await element("werkzeug-wahl").click();
  const blind = await save();
  verify(blind.project.eigene[0].formen[1]).toMatchObject({ sackloch: true, z_mm: 0.287 });
  verify(blind.project.eigene[0].formen[2]).toMatchObject({ sackloch: true, z_mm: 0 });
  verify(blind.project.eigene[0].formen[2].h_mm).toBeCloseTo(5.7317, 9);
  await reopen(blind.file);
  await exportBody();

  await reopen("docs/qa/beta3-fixtures/Kegelstumpf-Alt.cadstudio.json");
  await button("E1 · Kegelstumpf").click();
  await element("werkzeug-duplizieren").click();
  await verify(page.getByText("Bestandsmaß", { exact: false }).first()).toBeVisible();
  verify((await save()).project.eigene.map((teil) => teil.formen[0].r2)).toEqual([0.0125, 0.0125]);

  await reopen("docs/qa/beta4-nachweise/T-breitenkopplung.cadstudio.json");
  await verify(page.getByText("Die Kopplung ergibt für die Breite 0,049 mm", { exact: false }).first()).toBeVisible();
  await button("E1 · Eigenes Teil 1").click();
  await page.getByText("Erweiterte Bauteil-Einstellungen", { exact: true }).click();
  await button("Bearbeiten").click();
  await element("bed-dx").fill("-5");
  await button("Bedingung übernehmen").click();
  verify((await save()).project.eigene[0].formen[1].b).toBe(3.12731);
  await exportBody();

  await reopen("docs/qa/beta7-unabhaengig/sackloch-boden-durchbruch.cadstudio.json");
  await exportBody();
  await home();
  await block();
  await field("form-z", "2");
  await blindHole("3,2");
  await element("werkzeug-wahl").click();
  const b8 = await save();
  verify(b8.project.eigene[0].formen[0]).toMatchObject({ z_mm: 2, h_mm: 4 });
  verify(b8.project.eigene[0].formen[1]).toMatchObject({ sackloch: true, r: 1.6585, z_mm: 2.8, h_mm: 4.2 });
  await exportBody("b8");

  const fixture = "docs/qa/beta12-abschluss-nachweise/installer-beta13.cadstudio.json";
  const initial = JSON.parse(await fs.readFile(fixture, "utf8"));
  await reopen(fixture);
  await button("Prüfquader").click();
  await verify(element("ansicht3d-info")).toContainText("60 × 40 × 20 mm");
  await element("messen-an").click();
  await field("form-x", "10");
  await field("form-z", "2");
  await field("form-h", "24");
  await element("messen-koerper").click();
  await verify(element("messen-wert-abmessung")).toHaveCount(1);
  await verify(element("messen-wert-abmessung")).toContainText("Abmessung (Lokal) 60 × 40 × 24 mm");
  console.log("BETA13_UI_MESSEN: 60 × 40 × 24 mm nach einem Klick");
  await element("messen-fertig").click();
  const pocket = await save();
  verify(pocket.project.notiz).toBe(initial.notiz);
  verify(pocket.project.boxen[0].notiz).toBe(initial.boxen[0].notiz);
  const part = pocket.project.eigene[0];
  verify(part.formen[0]).toMatchObject({ x: 10, z_mm: 2, h_mm: 24 });
  verify(part.flaechen_features[0]).toMatchObject({
    formbezug: { fid: part.formen[0].fid }, ebene: { ursprung: [40, 20, 26] }, tiefe_mm: 4,
    kontur: initial.eigene[0].flaechen_features[0].kontur,
  });
  console.log("BETA13_UI_SPEICHERN: Notizen erhalten, Taschenebene mitgeführt");
  await reopen(pocket.file);
  await element("werkzeug-flaeche_skizze").click();
  await verify(element("flaeche-feature-liste")).toContainText("Tasche auf Fläche 1");
  await exportBody("pocket");
  console.log("BETA13_UI_EXPORT: Projekt wieder geöffnet und vier Formate exportiert");
} finally {
  await browser.close();
}
