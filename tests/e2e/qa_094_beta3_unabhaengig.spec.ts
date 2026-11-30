import fs from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const evidence = process.env.CADSTUDIO_QA_OUTPUT;
test.use({ viewport: { width: 1600, height: 1000 } });
test.beforeEach(async ({ page }) => {
  page.on("dialog", (dialog) => dialog.accept());
  await page.goto("/");
  await page.getByTestId("neues-bauteil").click();
  await expect(page.getByTestId("zeichnen")).toBeVisible();
});

async function platte(page: Page, b: string, t: string, h: string) {
  for (const [id, value] of [["gk-b", b], ["gk-t", t], ["gk-h", h]]) {
    await page.getByTestId(id).fill(value);
  }
  await page.getByTestId("gk-hinzu").click();
}

async function save(page: Page) {
  const reply = page.waitForResponse((r) => r.request().method() === "POST" &&
    r.url().endsWith("/api") && r.request().postDataJSON().cmd === "save");
  await page.getByTestId("workbench-speichern").click();
  const { ok, pfad } = await (await reply).json();
  expect(ok).toBe(true);
  return { pfad, projekt: JSON.parse(await fs.readFile(pfad, "utf8")) };
}

async function capture(page: Page, name: string) {
  if (evidence) await page.screenshot({ path: path.join(evidence, "screenshots", name + ".png") });
}

test("B3-Audit: Sackloch übernimmt Durchmesser und Tiefe exakt", async ({ page }, info) => {
  await platte(page, "60", "40", "10");
  await page.getByTestId("werkzeug-bohrung").click();
  await page.getByTestId("bohrung-typ").selectOption("sackloch");
  await page.getByTestId("bohrung-d").fill("0,057");
  await page.getByTestId("bohrung-tiefe").fill("0,0567");
  await page.getByTestId("bohrung-setzen").click();
  await expect(page.locator(".formliste li")).toHaveCount(2);
  const { projekt } = await save(page);
  const loch = projekt.eigene[0].formen[1];
  await info.attach("Gespeichertes Sackloch", { body: JSON.stringify(loch), contentType: "application/json" });
  if (evidence) await fs.writeFile(path.join(evidence, "sackloch.json"), JSON.stringify(loch, null, 2));
  await capture(page, "B3-Sackloch");
  expect.soft(loch.r * 2).toBeCloseTo(0.057, 9);
  expect(10 - loch.z_mm).toBeCloseTo(0.0567, 9);
});

test("B3-Audit: freie Kreisskizze übernimmt Ø 0,057 mm", async ({ page }) => {
  await platte(page, "60", "40", "10");
  await page.getByTestId("werkzeug-skizze").click();
  await page.getByTestId("skizze-add-kreis").click();
  const d = page.getByTestId("skizze-kreis-d");
  if (!(await d.isVisible())) {
    await page.getByTestId("skizze-elemente-liste").locator("li button").first().click();
  }
  await d.fill("0,057");
  await d.press("Enter");
  await d.blur();
  await capture(page, "B3-Kreisskizze");
  await expect.soft(d).toHaveValue(/^(?:0[,.]057)$/, { timeout: 3000 });
  await page.getByTestId("skizze-anwenden").click();
  const { projekt } = await save(page);
  const kreis = projekt.eigene[0].formen.find((form: { typ: string }) => form.typ === "kreis");
  if (evidence && kreis) await fs.writeFile(path.join(evidence, "kreisskizze.json"), JSON.stringify(kreis, null, 2));
  expect(kreis?.r).toBeCloseTo(0.0285, 9);
});

test("B3-Audit: Quader 0,057 × 0,063 × 0,079 mm bleibt nach Wiederöffnen mess- und exportierbar", async ({ page }) => {
  test.skip(!process.env.FREECADCMD, "Benötigt FreeCADCmd");
  await platte(page, "0,057", "0,063", "0,079");
  const before = await save(page);
  await page.goto("/");
  await page.getByTestId("start-oeffnen").setInputFiles(before.pfad);
  await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 90000 });
  const after = await save(page);
  expect(after.projekt.eigene[0].formen).toEqual(before.projekt.eigene[0].formen);
  expect(after.projekt.eigene[0].formen[0]).toMatchObject({ b: 0.057, t: 0.063, h_mm: 0.079 });
  await expect(page.getByTestId("ansicht3d-info")).toContainText("0.057 × 0.063 × 0.079 mm");
  const messen = page.getByTestId("messen-an");
  if (!(await messen.isVisible())) await page.getByTestId("ausrichtung").locator("summary").click();
  await messen.click();
  await page.getByTestId("messen-koerper").click({ modifiers: ["Shift"] });
  await expect(page.getByTestId("messen-wert-abmessung")).toContainText(/0[.,]057 × 0[.,]063 × 0[.,]079/);
  await capture(page, "B3-Messung");
  await page.keyboard.press("Escape");
  await page.getByTestId("weiter-export").click();
  await page.getByTestId("erzeugen").click();
  const erfolg = page.getByTestId("export-erfolg");
  await expect(erfolg).toBeVisible({ timeout: 90000 });
  for (const art of ["STL", "STEP", "3MF", "FCStd"]) {
    const link = erfolg.getByRole("link", { name: art, exact: true }).first();
    await expect(link).toBeVisible();
    if (evidence) {
      const pfad = new URL((await link.getAttribute("href"))!, page.url()).searchParams.get("pfad");
      expect(pfad).toBeTruthy();
      await fs.copyFile(pfad!, path.join(evidence, "exporte", "M-Messquader." + art.toLowerCase()));
    }
  }
});

test("B3-Audit: Würfel exakt an der Grenze bleibt nach Wiederöffnen exportierbar", async ({ page }) => {
  test.skip(!process.env.FREECADCMD, "Benötigt FreeCADCmd");
  await platte(page, "0,05", "0,05", "0,05");
  const before = await save(page);
  await page.goto("/");
  await page.getByTestId("start-oeffnen").setInputFiles(before.pfad);
  await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 90000 });
  expect((await save(page)).projekt.eigene[0].formen).toEqual(before.projekt.eigene[0].formen);
  await expect(page.getByTestId("ansicht3d-info")).toContainText("0.05 × 0.05 × 0.05 mm");
  await page.getByTestId("weiter-export").click();
  await page.getByTestId("erzeugen").click();
  const erfolg = page.getByTestId("export-erfolg");
  await expect(erfolg).toBeVisible({ timeout: 90000 });
  for (const art of ["STL", "STEP", "3MF", "FCStd"]) {
    await expect(erfolg.getByRole("link", { name: art, exact: true }).first()).toBeVisible();
  }
});

test("B3-Audit: ein in Beta 2 exportierbarer Kegelstumpf bleibt exportierbar", async ({ page }) => {
  test.skip(!process.env.FREECADCMD, "Benötigt FreeCADCmd");
  await page.goto("/");
  await page.getByTestId("start-oeffnen").setInputFiles(path.resolve("docs/qa/beta3-fixtures/Kegelstumpf-Alt.cadstudio.json"));
  await expect(page.getByTestId("zeichnen")).toBeVisible();
  await page.getByTestId("weiter-export").click();
  const erzeugen = page.getByTestId("erzeugen");
  const gesperrt = page.getByTestId("export-gesperrt");
  await expect(gesperrt.or(page.locator('[data-testid="erzeugen"]:enabled'))).toBeVisible();
  await capture(page, "B3-Altprojekt");
  expect((await gesperrt.allTextContents()).join(" "), "Beta-2-Projekt muss für den Export freigegeben werden")
    .not.toMatch(/Durchmesser oben/);
  await erzeugen.click();
  const erfolg = page.getByTestId("export-erfolg");
  const fehler = page.getByTestId("export-fehler");
  await expect(erfolg.or(fehler)).toBeVisible({ timeout: 90000 });
  await capture(page, "B3-Altprojekt");
  expect((await fehler.allTextContents()).join(" "), "Beta-2-Projekt muss seine Geometrie behalten und exportierbar bleiben")
    .not.toMatch(/Durchmesser oben/);
  await expect(erfolg).toBeVisible();
});
