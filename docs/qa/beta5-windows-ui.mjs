import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium, expect } from "@playwright/test";

const out = "beta5-windows-evidence";
await fs.mkdir(out, { recursive: true });
const pause = (ms) => new Promise(resolve => setTimeout(resolve, ms));
let browser;
for (let i = 0; i < 60 && !browser; i++) {
  try {
    browser = await chromium.connectOverCDP("http://127.0.0.1:9222", { timeout: 2000 });
  } catch {
    await pause(500);
  }
}
assert(browser, "Installed WebView2 did not expose a CDP endpoint");
const context = browser.contexts()[0];
let page;
for (let i = 0; i < 60 && !page; i++) {
  page = context.pages().find(candidate => /tauri\.localhost|tauri:\/\//.test(candidate.url()));
  if (!page) await pause(500);
}
assert(page, "Installed CAD Studio WebView not found");
page.setDefaultTimeout(25000);
page.on("dialog", dialog => dialog.accept());
const id = (name) => page.getByTestId(name);
const screenshot = (name) => page.screenshot({path: path.join(out, name + ".png")});

async function home() {
  const button = id("zur-startseite");
  if (await button.isVisible()) await button.click();
}
async function load(file) {
  await home();
  await id("start-oeffnen").setInputFiles(path.resolve(file));
  await expect(id("zeichnen")).toBeVisible({timeout: 30000});
}
async function save(name) {
  const response = page.waitForResponse(r => r.request().method() === "POST" &&
    r.url().endsWith("/api") && r.request().postDataJSON().cmd === "save");
  await id("workbench-speichern").click();
  const result = await (await response).json();
  assert.equal(result.ok, true);
  const target = path.resolve(out, name + ".cadstudio.json");
  await fs.copyFile(result.pfad, target);
  return { target, project: JSON.parse(await fs.readFile(target, "utf8")) };
}
async function exportFiles() {
  await id("weiter-export").click();
  await id("erzeugen").click();
  await expect(id("export-erfolg")).toBeVisible({timeout: 120000});
  for (const format of ["STL", "STEP", "3MF", "FCStd"]) {
    await expect(page.getByRole("link", {name: format, exact: true}).first()).toBeVisible();
  }
}
async function main() {
  await expect(page).toHaveTitle(/CAD Studio/, {timeout: 30000});
  await id("neues-bauteil").click();
  await id("gk-art").selectOption("platte");
  for (const [field, value] of [["b", "61"], ["t", "43"], ["h", "4"]]) await id("gk-" + field).fill(value);
  await id("gk-hinzu").click();
  await id("werkzeug-bohrung").click();
  await id("bohrung-typ").selectOption("sackloch");
  await id("bohrung-d").fill("3,317");
  await id("bohrung-tiefe").fill("4,7317");
  await expect(page.getByText(/Das Sackloch würde das Bauteil durchbrechen/).first()).toBeVisible();
  await expect(id("bohrung-setzen")).toBeDisabled();
  await screenshot("ungueltiges-Sackloch");
  await id("bohrung-tiefe").fill("3,713");
  await id("bohrung-setzen").click();
  await id("werkzeug-wahl").click();
  const saved = await save("gueltiges-Sackloch");
  assert.equal(saved.project.eigene[0].formen[1].sackloch, true);
  assert.equal(saved.project.eigene[0].formen[1].z_mm, 0.287);
  await load(saved.target);
  await exportFiles();
  await screenshot("Sackloch-Export");

  await load("docs/qa/beta3-fixtures/Kegelstumpf-Alt.cadstudio.json");
  await page.locator(".formliste li button").filter({hasText: "Kegel"}).first().click();
  await id("werkzeug-duplizieren").click();
  await expect(page.getByText(/Bestandsmaß|Altmaß/i).first()).toBeVisible();
  const legacy = await save("Bestandskopie");
  assert.deepEqual(legacy.project.eigene[0].formen.map(form => form.r2), [0.0125, 0.0125]);
  await screenshot("Bestandshinweis");

  await load("docs/qa/beta4-nachweise/T-breitenkopplung.cadstudio.json");
  await expect(page.getByText(/Maßkonflikt in einer gespeicherten Bedingung/).first()).toBeVisible();
  await screenshot("Masskonflikt");
  await page.getByRole("button", {name: /E1 · /}).first().click();
  await page.getByText("Erweiterte Bauteil-Einstellungen").click();
  const panel = id("bedingungen");
  await panel.getByRole("button", {name: /Bearbeiten/i}).first().click();
  await panel.getByTestId("bed-dx").fill("-5");
  await panel.getByRole("button", {name: "Bedingung übernehmen"}).click();
  const corrected = await save("Korrigierte-Kopplung");
  assert.equal(corrected.project.eigene[0].formen[1].b, 3.12731);
  await load(corrected.target);
  await exportFiles();
  await screenshot("Korrigierte-Kopplung-Export");
}

try {
  await main();
  console.log("Installed WebView2: sackhole, legacy copy, constraint conflict and repair, save, reopen and export passed");
} catch (error) {
  await screenshot("Fehler").catch(() => undefined);
  await fs.writeFile(path.join(out, "sichtbare-oberflaeche.txt"), await page.locator("body").innerText());
  throw error;
} finally {
  await browser.close();
}
