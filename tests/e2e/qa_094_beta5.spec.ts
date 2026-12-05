import fs from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 1600, height: 1000 } });

// Anforderungsänderung 0.9.4-beta.8: Die Sackloch-Durchbruchprüfung ist abgeschaltet. Das Sackloch neben der Achse über der
// vorhandenen Tasche ist eine zulässige Überschneidung und wird exportiert (frühere Erwartung: Fehlermeldung).
test("B5 Sackloch über einer vorhandenen Tasche wird übernommen und exportiert", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("start-oeffnen").setInputFiles(path.resolve(
    "docs/qa/beta5-nachweise/platte-mit-unterseitiger-tasche.cadstudio.json",
  ));
  await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 90000 });
  await page.getByTestId("werkzeug-bohrung").click();
  await page.getByTestId("bohrung-typ").selectOption("sackloch");
  await page.getByTestId("bohrung-d").fill("3,317");
  await page.getByTestId("bohrung-tiefe").fill("2");
  await page.getByTestId("bohrung-setzen").click();
  await expect(page.locator(".formliste li").nth(2)).toBeVisible();
  await page.getByTestId("werkzeug-wahl").click();
  await page.getByTestId("weiter-export").click();
  await page.getByTestId("erzeugen").click();
  await expect(page.getByTestId("export-erfolg")).toBeVisible({ timeout: 90000 });
  await expect(page.getByRole("link", { name: "STEP", exact: true })).toBeVisible();
});

test("B5 gespeicherter Breitenkonflikt bleibt editierbar, blockiert aber den Export", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("start-oeffnen").setInputFiles(path.resolve(
    "docs/qa/beta4-nachweise/T-breitenkopplung.cadstudio.json",
  ));
  await expect(page.getByText(/Die Kopplung ergibt für die Breite 0,049 mm/).first()).toBeVisible();
  const response = page.waitForResponse(r => r.request().method() === "POST" &&
    r.url().endsWith("/api") && r.request().postDataJSON().cmd === "save");
  await page.getByTestId("workbench-speichern").click();
  const saved = await (await response).json();
  expect(saved.ok).toBe(true);
  const reopened = JSON.parse(await fs.readFile(saved.pfad, "utf8"));
  expect(reopened.eigene[0].formen[1].b).toBe(0.05);
  expect(reopened.eigene[0].bedingungen[0].dx).toBe(-8.07831);
  await page.getByTestId("weiter-export").click();
  await expect(page.getByTestId("erzeugen")).toBeDisabled();
  await expect(page.getByText(/Die Kopplung ergibt für die Breite 0,049 mm/).first()).toBeVisible();
  await page.getByRole("button", { name: /Zurück zur Workbench/i }).click();

  await page.getByRole("button", { name: /E1 · / }).first().click();
  await page.getByText("Erweiterte Bauteil-Einstellungen").click();
  const panel = page.getByTestId("bedingungen");
  await panel.getByRole("button", { name: "Bearbeiten", exact: true }).first().click();
  await panel.getByTestId("bed-dx").fill("-5");
  await panel.getByRole("button", { name: "Bedingung übernehmen" }).click();
  await expect(panel).toContainText(/Versatz -5 mm/);
  await page.getByTestId("weiter-export").click();
  await page.getByTestId("erzeugen").click();
  await expect(page.getByTestId("export-erfolg")).toBeVisible({ timeout: 120000 });
});

test("B5 Löschen optionaler Maße darf markiertes Sackloch nicht durchgehend machen", async ({ page }) => {
  await page.goto("/");
  const id = (name: string) => page.getByTestId(name);
  await id("neues-bauteil").click();
  await id("gk-art").selectOption("platte");
  for (const [field, value] of [["b", "61"], ["t", "43"], ["h", "4"]]) await id("gk-" + field).fill(value);
  await id("gk-hinzu").click();
  await id("werkzeug-bohrung").click();
  await id("bohrung-typ").selectOption("sackloch");
  await id("bohrung-d").fill("3,317");
  await id("bohrung-tiefe").fill("3");
  await id("bohrung-setzen").click();
  await id("werkzeug-wahl").click();
  await page.locator(".formliste li").nth(1).getByRole("button").first().click();
  for (const field of ["form-h", "form-z"]) {
    await id(field).fill("");
    await id(field).press("Tab");
  }
  await id("weiter-export").click();
  await id("erzeugen").click();
  await expect(id("export-fehler")).toContainText(/Sackloch|Lochtiefe/, { timeout: 35000 });
});
