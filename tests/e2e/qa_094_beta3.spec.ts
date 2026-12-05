import fs from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

test.use({ actionTimeout: 25000, viewport: { width: 1600, height: 1000 } });
test.setTimeout(360000);
test.beforeEach(() => {
  test.skip(!process.env.FREECADCMD, "Benötigt FreeCADCmd 1.1.x");
});

async function neu(page: Page) {
  await page.goto("/");
  await page.getByTestId("neues-bauteil").click();
  await expect(page.getByTestId("zeichnen")).toBeVisible();
}

async function speichern(page: Page) {
  const response = page.waitForResponse((r) => r.request().method() === "POST" &&
    r.url().endsWith("/api") && r.request().postDataJSON().cmd === "save");
  await page.getByTestId("workbench-speichern").click();
  const result = await (await response).json() as { ok: boolean; pfad: string };
  expect(result.ok).toBe(true);
  return JSON.parse(await fs.readFile(result.pfad, "utf8"));
}

async function exportieren(page: Page) {
  await page.getByTestId("weiter-export").click();
  await page.getByTestId("erzeugen").click();
  await expect(page.getByTestId("export-erfolg")).toBeVisible({ timeout: 120000 });
  await expect(page.getByTestId("export-fehler")).toHaveCount(0);
}

const KOERPER: Array<{ art: string; felder: (d: string) => Array<[string, string]>; pruefe: (form: Record<string, number>, d: number) => void }> = [
  { art: "platte", felder: (d) => [["gk-b", d], ["gk-t", d], ["gk-h", d]], pruefe: (f, d) => { expect(f.b).toBe(d); expect(f.t).toBe(d); expect(f.h_mm).toBe(d); } },
  { art: "zylinder", felder: (d) => [["gk-d", d], ["gk-h", d]], pruefe: (f, d) => expect(f.r).toBeCloseTo(d / 2, 9) },
  { art: "kugel", felder: (d) => [["gk-d", d]], pruefe: (f, d) => expect(f.r).toBeCloseTo(d / 2, 9) },
  { art: "kegel", felder: (d) => [["gk-d", d], ["gk-d-innen", "0"], ["gk-h", d]], pruefe: (f, d) => { expect(f.r).toBeCloseTo(d / 2, 9); expect(f.r2).toBe(0); } },
  { art: "ellipse", felder: (d) => [["gk-b", d], ["gk-t", d], ["gk-h", d]], pruefe: (f, d) => { expect(f.rx).toBeCloseTo(d / 2, 9); expect(f.ry).toBeCloseTo(d / 2, 9); } },
];

for (const d of ["0,05", "0,051"]) {
  for (const k of KOERPER) {
    test(`Beta 3: ${k.art} mit ${d} mm wird gespeichert und exportiert (B2-02)`, async ({ page }) => {
      await neu(page);
      await page.getByTestId("gk-art").selectOption(k.art);
      for (const [id, wert] of k.felder(d)) await page.getByTestId(id).fill(wert);
      await page.getByTestId("gk-hinzu").click();
      await expect(page.getByTestId("gk-fehler")).toHaveCount(0);
      await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 90000 });
      const gespeichert = await speichern(page);
      k.pruefe(gespeichert.eigene[0].formen[0], Number(d.replace(",", ".")));
      await exportieren(page);
    });
  }
}

test("Beta 3: 3D-Info zeigt 0,05 und 0,051 mm unterscheidbar (B2-04)", async ({ page }) => {
  await neu(page);
  for (const [d, erwartet] of [["0,05", "0.05 × 0.05 × 0.05 mm"], ["0,051", "0.051 × 0.051 × 0.051 mm"]] as const) {
    await page.getByTestId("gk-art").selectOption("platte");
    for (const id of ["gk-b", "gk-t", "gk-h"]) await page.getByTestId(id).fill(d);
    await page.getByTestId("gk-hinzu").click();
    await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 90000 });
    await expect(page.getByTestId("ansicht3d-info")).toContainText(erwartet);
    await expect(page.getByTestId("ansicht3d-info")).toContainText("mm³");
    await expect(page.getByTestId("teil-mass")).toContainText(erwartet.replace(" mm", "").split(" × ")[0]);
    await page.getByTestId("rueckgaengig").click();
  }
});

test("Beta 3: Schraubdom meldet die Mindestwand, ändert nichts still (B2-03)", async ({ page }) => {
  await neu(page);
  await page.getByTestId("gk-b").fill("60");
  await page.getByTestId("gk-t").fill("40");
  await page.getByTestId("gk-h").fill("10");
  await page.getByTestId("gk-hinzu").click();
  await page.getByRole("button", { name: /E1 · Eigenes Teil/i }).click();
  await page.getByText("Erweiterte Bauteil-Einstellungen").click();
  await page.getByTestId("dom-panel").locator("summary").click();
  await page.getByTestId("dom-zweck").selectOption("kern");
  await page.getByTestId("dom-wand").fill("0,7");
  await page.getByTestId("dom-wand").press("Enter");
  await expect(page.getByTestId("dom-meldung")).toContainText("mindestens 0,8 mm");
  await expect(page.getByTestId("dom-hinzu")).toBeDisabled();
  // bestätigte Korrektur
  await page.getByTestId("dom-wand-korrigieren").click();
  await expect(page.getByTestId("dom-meldung")).toHaveCount(0);
  await page.getByTestId("dom-hinzu").click();
  const formen = (await speichern(page)).eigene[0].formen.slice(1);
  expect(formen[0].r - formen[1].r).toBeCloseTo(0.8, 9);
});
