import fs from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const fixtures = path.resolve("docs/qa/beta6-nachweise");

async function open(page: Page, name: string) {
  await page.goto("/");
  await page.getByTestId("start-oeffnen").setInputFiles(path.join(fixtures, name + ".cadstudio.json"));
  await expect(page.getByTestId("zeichnen")).toBeVisible();
}

async function exportProject(page: Page) {
  await page.getByTestId("weiter-export").click();
  await page.getByTestId("erzeugen").click();
}

for (const name of ["senkung-nachher", "senkung-vorher", "planschnitt-nachher", "planschnitt-vorher"]) {
  test("B6 intakter Lochboden exportiert bei " + name, async ({ page }) => {
    await open(page, name);
    await exportProject(page);
    const success = page.getByTestId("export-erfolg");
    const error = page.getByTestId("export-fehler");
    await expect(success.or(error)).toBeVisible({ timeout: 90000 });
    expect(await error.count() ? await error.innerText() : "").toBe("");
    await expect(page.getByRole("link", { name: "STEP", exact: true })).toBeVisible();
  });
}

for (const field of ["tiefe", "z"]) {
  test("B6 unvollständiges Projekt bleibt unvollständig und blockiert Export: " + field, async ({ page }) => {
    await open(page, "sackloch-ohne-" + field);
    const saved = page.waitForResponse(response => response.request().method() === "POST" &&
      response.url().endsWith("/api") && response.request().postDataJSON().cmd === "save");
    await page.getByTestId("workbench-speichern").click();
    const result = await (await saved).json();
    expect(result.ok).toBe(true);
    const project = JSON.parse(await fs.readFile(result.pfad, "utf8"));
    const form = project.eigene[0].formen[1];
    expect(form.sackloch).toBe(true);
    expect(form[field === "tiefe" ? "h_mm" : "z_mm"]).toBeUndefined();
    await page.goto("/");
    await page.getByTestId("start-oeffnen").setInputFiles(result.pfad);
    await expect(page.getByTestId("zeichnen")).toBeVisible();
    await exportProject(page);
    await expect(page.getByTestId("export-fehler")).toContainText(/Sackloch.*unvollständig/);
  });
}

test("B6 Sackloch mit einzigem Eintritt an einem steilen Keil ist exportierbar", async ({ page }) => {
  await open(page, "steiler-keil-sackloch");
  await exportProject(page);
  const success = page.getByTestId("export-erfolg");
  const error = page.getByTestId("export-fehler");
  await expect(success.or(error)).toBeVisible({ timeout: 90000 });
  expect(await error.count() ? await error.innerText() : "").toBe("");
  await expect(page.getByRole("link", { name: "STEP", exact: true })).toBeVisible();
});

test("B6 leere Pflichtfelder, Vorschau und wiederhergestellte Geometrie", async ({ page }) => {
  await open(page, "senkung-vorher");
  const status = page.getByTestId("ansicht3d-status");
  await expect(status).toHaveText("aktuell");
  await page.locator(".formliste li").nth(2).getByRole("button").first().click();
  const depth = page.getByTestId("form-h");
  const z = page.getByTestId("form-z");
  await expect(depth).toHaveValue("5");
  await expect(z).toHaveValue("2");
  await depth.fill("");
  await expect(status).toHaveText("aktuell");
  await depth.press("Tab");
  await expect(page.getByText(/Das Sackloch braucht eine Lochtiefe/)).toBeVisible();
  await expect(status).toHaveText("nicht möglich");
  // Tab leaves focus on the next numeric field. Direct editing remains possible.
  if (!(await depth.isVisible())) await page.locator(".formliste li").nth(2).getByRole("button").first().click();
  await depth.fill("5");
  await depth.press("Tab");
  await expect(status).toHaveText("aktuell");
  await z.fill("");
  await z.press("Tab");
  await expect(page.getByText(/Das Sackloch braucht eine Z-Position/)).toBeVisible();
  await expect(status).toHaveText("nicht möglich");
  await z.fill("2");
  await z.press("Tab");
  await expect(status).toHaveText("aktuell");
  await exportProject(page);
  await expect(page.getByTestId("export-erfolg")).toBeVisible({ timeout: 90000 });
});

test("B6 Rückgängig nach Tab aus leerer Sacklochtiefe stellt die Vorschau wieder her", async ({ page }) => {
  await open(page, "senkung-vorher");
  const status = page.getByTestId("ansicht3d-status");
  await expect(status).toHaveText("aktuell");
  await page.locator(".formliste li").nth(2).getByRole("button").first().click();
  const depth = page.getByTestId("form-h");
  await depth.fill("");
  await depth.press("Tab");
  await expect(status).toHaveText("nicht möglich");
  await page.getByTestId("rueckgaengig").click();
  await expect(status).toHaveText("aktuell");
});

// Anforderungsänderung 0.9.4-beta.8: Die Sackloch-Durchbruchprüfung ist abgeschaltet. Die Gegensenkung von unten ist eine zulässige
// konstruktive Bearbeitung; der Export gelingt (frühere Erwartung: Meldung „Sackloch ... durchbrechen“).
test("B6 integrierte Gegensenkung von unten durch den Lochboden ist exportierbar", async ({ page }) => {
  await open(page, "untere-gegenbohrung-durchbruch");
  await exportProject(page);
  const success = page.getByTestId("export-erfolg");
  const error = page.getByTestId("export-fehler");
  await expect(success.or(error)).toBeVisible({ timeout: 90000 });
  expect(await error.count() ? await error.innerText() : "").toBe("");
  await expect(page.getByRole("link", { name: "STEP", exact: true })).toBeVisible();
});

test("B6 Rückgängig und Wiederholen nach Maus-Fokuswechsel", async ({ page }) => {
  await open(page, "senkung-vorher");
  const status = page.getByTestId("ansicht3d-status");
  await expect(status).toHaveText("aktuell");
  await page.locator(".formliste li").nth(2).getByRole("button").first().click();
  await page.getByTestId("form-h").fill("");
  await page.getByRole("heading", { name: "Objektstruktur" }).click();
  await expect(status).toHaveText("nicht möglich");
  const output = process.env.CADSTUDIO_QA_OUTPUT;
  if (output) await page.screenshot({path: path.join(output, "screenshots", "B6-pflichtfeld-vorschau.png")});
  await page.getByTestId("rueckgaengig").click();
  await expect(status).toHaveText("aktuell");
  await page.getByRole("button", { name: "Wiederholen", exact: true }).click();
  await expect(status).toHaveText("nicht möglich");
});
