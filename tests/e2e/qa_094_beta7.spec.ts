import fs from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

async function open(page: Page, file: string) {
  await page.goto("/");
  await page.getByTestId("start-oeffnen").setInputFiles(path.resolve(file));
  await expect(page.getByTestId("zeichnen")).toBeVisible();
}

// Anforderungsänderung 0.9.4-beta.8: Die Sackloch-Durchbruchprüfung ist abgeschaltet (frühere Erwartung: Export gesperrt mit
// „Sackloch ... durchbrechen“). Die kleine Öffnung von unten im Sacklochboden ist eine zulässige Bearbeitung; der Export gelingt.
test("B7 ein Sacklochboden mit kleiner Öffnung von unten wird exportiert", async ({ page }) => {
  await open(page, "docs/qa/beta7-unabhaengig/sackloch-boden-durchbruch.cadstudio.json");
  await page.getByTestId("weiter-export").click();
  await page.getByTestId("erzeugen").click();
  const success = page.getByTestId("export-erfolg");
  const error = page.getByTestId("export-fehler");
  await expect(success.or(error)).toBeVisible({ timeout: 90000 });
  expect(await error.count() ? await error.innerText() : "").toBe("");
  await expect(page.getByRole("link", { name: "STEP", exact: true })).toBeVisible();
});

for (const pause of [50, 1100]) {
  test("B7 Sackloch-Pflichtfeld und Verlauf bei " + pause + " ms Eingabepause", async ({ page }) => {
    await open(page, "docs/qa/beta6-nachweise/senkung-vorher.cadstudio.json");
    const status = page.getByTestId("ansicht3d-status");
    await expect(status).toHaveText("aktuell");
    const hole = page.locator(".formliste li").nth(2).getByRole("button").first();
    await hole.click();
    const depth = page.getByTestId("form-h");
    await depth.fill("");
    await page.waitForTimeout(pause);
    await expect(status).toHaveText("aktuell");
    await depth.press("Tab");
    await expect(page.getByText(/Das Sackloch braucht eine Lochtiefe/)).toBeVisible();
    await expect(status).toHaveText("nicht möglich");
    await page.getByTestId("rueckgaengig").click();
    await expect(status).toHaveText("aktuell");
    await page.getByRole("button", { name: "Wiederholen", exact: true }).click();
    await expect(status).toHaveText("nicht möglich");
    await hole.click();
    await depth.fill("5");
    await depth.press("Tab");
    await expect(status).toHaveText("aktuell");
    const response = page.waitForResponse(r => r.url().endsWith("/api") &&
      r.request().method() === "POST" && r.request().postDataJSON().cmd === "save");
    await page.getByTestId("workbench-speichern").click();
    const saved = await (await response).json();
    expect(saved.ok).toBe(true);
    const data = JSON.parse(await fs.readFile(saved.pfad, "utf8"));
    expect(data.eigene[0].formen[2]).toMatchObject({sackloch: true, h_mm: 5, z_mm: 2});
    await open(page, saved.pfad);
    await expect(status).toHaveText("aktuell");
  });
}

test("B7 Maßänderung und Duplikat erhalten den Sacklochmarker", async ({ page }) => {
  await open(page, "docs/qa/beta6-nachweise/senkung-vorher.cadstudio.json");
  await page.locator(".formliste li").nth(2).getByRole("button").first().click();
  const diameter = page.getByTestId("form-durchmesser");
  await diameter.fill("3.513");
  await diameter.press("Tab");
  await page.getByTestId("werkzeug-duplizieren").click();
  const x = page.getByTestId("form-x");
  await x.fill("24");
  await x.press("Tab");
  await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell");
  const response = page.waitForResponse(r => r.url().endsWith("/api") &&
    r.request().method() === "POST" && r.request().postDataJSON().cmd === "save");
  await page.getByTestId("workbench-speichern").click();
  const saved = await (await response).json();
  expect(saved.ok).toBe(true);
  const data = JSON.parse(await fs.readFile(saved.pfad, "utf8"));
  const [original, copy] = data.eigene[0].formen.slice(2);
  expect(original).toMatchObject({sackloch: true, r: 1.7565, x: 15, z_mm: 2});
  expect(copy).toMatchObject({sackloch: true, r: 1.7565, x: 24, z_mm: 2});
  await open(page, saved.pfad);
  await page.getByTestId("weiter-export").click();
  await page.getByTestId("erzeugen").click();
  await expect(page.getByTestId("export-erfolg")).toBeVisible({ timeout: 90000 });
});
