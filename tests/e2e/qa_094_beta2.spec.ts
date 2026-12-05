import fs from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const ablage = process.env.CADSTUDIO_QA_OUTPUT;
const vorschauen = new WeakMap<Page, unknown[]>();

test.use({ actionTimeout: 25000, viewport: { width: 1600, height: 1000 } });
test.setTimeout(360000);
test.beforeEach(async ({ page }) => {
  page.on("dialog", (dialog) => dialog.accept());
  if (ablage) page.on("response", async (antwort) => {
    if (!antwort.url().endsWith("/api") || antwort.request().method() !== "POST" ||
        antwort.request().postDataJSON().cmd !== "vorschau") return;
    const daten = await antwort.json().catch(() => null);
    if (daten?.result?.ok && daten.result.netze?.length) {
      vorschauen.set(page, daten.result.netze.map(({ name, bbox_mm, volumen_mm3 }: {
        name: string; bbox_mm: number[]; volumen_mm3: number;
      }) => ({ name, bbox_mm, volumen_mm3 })));
    }
  });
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

async function screenshot(page: Page, name: string) {
  if (ablage) await page.screenshot({ path: path.join(ablage, "screenshots", name + ".png") });
}

async function speichern(page: Page, name: string) {
  const response = page.waitForResponse((r) => r.request().method() === "POST" &&
    r.url().endsWith("/api") && r.request().postDataJSON().cmd === "save");
  await page.getByTestId("workbench-speichern").click();
  const result = await (await response).json() as { ok: boolean; pfad: string };
  expect(result.ok).toBe(true);
  const saved = JSON.parse(await fs.readFile(result.pfad, "utf8"));
  if (ablage) await fs.copyFile(result.pfad, path.join(ablage, "projekte", name + ".cadstudio.json"));
  return saved;
}

async function exportieren(page: Page, name: string) {
  if (ablage && vorschauen.has(page)) {
    await fs.writeFile(path.join(ablage, "projekte", name + ".vorschau.json"), JSON.stringify(vorschauen.get(page)));
  }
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

for (const name of ["G-montageadapter", "H-sensoraufnahme", "I-kalibrierplaettchen"]) {
  test("Beta 2 öffnet den unveränderten Beta-1-Bestand " + name, async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("start-oeffnen").setInputFiles(path.resolve("docs/qa/beta2-fixtures", name + ".cadstudio.json"));
    await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 90000 });
    await exportieren(page, name);
  });
}

test("Beta-2-Audit: obere Kegel-Ø und Schraubdom im gespeicherten Projekt", async ({ page }, info) => {
  await neu(page);
  await page.getByTestId("gk-art").selectOption("kegel");
  await page.getByTestId("gk-d").fill("6");
  await page.getByTestId("gk-d-innen").fill("2");
  await page.getByTestId("gk-hinzu").click();
  const oben = page.getByTestId("form-durchmesser-oben");
  const daten = [];
  for (const eingabe of ["0", "0,05", "0,051", "0,049"]) {
    await feld(page, "form-durchmesser-oben", eingabe);
    await oben.blur();
    const saved = await speichern(page, "Kegel-" + eingabe);
    daten.push({ eingabe, ungueltig: await oben.getAttribute("aria-invalid"), gespeichert: saved.eigene[0].formen[0].r2 * 2 });
  }
  await screenshot(page, "Kegel-oben");
  await page.goto("/");
  await page.getByTestId("neues-bauteil").click();
  await quader(page, 60, 40, 10);
  await page.getByRole("button", { name: /E1 · Eigenes Teil/i }).click();
  await page.getByText("Erweiterte Bauteil-Einstellungen").click();
  await page.getByTestId("dom-panel").locator("summary").click();
  await page.getByTestId("dom-zweck").selectOption("kern");
  await feld(page, "dom-wand", "0,7");
  // B2-03 (beta.3): Die Mindestwand 0,8 mm wird vor dem Anlegen erklärt; die Korrektur geschieht nur nach ausdrücklicher Bestätigung.
  await expect(page.getByTestId("dom-meldung")).toContainText("mindestens 0,8 mm");
  await expect(page.getByTestId("dom-hinzu")).toBeDisabled();
  await page.getByTestId("dom-wand-korrigieren").click();
  await page.getByTestId("dom-hinzu").click();
  const dom = (await speichern(page, "Schraubdom")).eigene[0].formen.slice(1);
  const ergebnis = { kegel: daten, domWand: dom[0].r - dom[1].r };
  await info.attach("Massbeobachtung", { body: JSON.stringify(ergebnis), contentType: "application/json" });
  if (ablage) await fs.writeFile(path.join(ablage, "massbeobachtung.json"), JSON.stringify(ergebnis, null, 2));
  expect(daten[0].gespeichert).toBe(0);
  expect(daten[1].gespeichert).toBe(0.05);
  expect.soft(daten[2].gespeichert, "gültiges Sollmaß Ø 0,051 mm").toBeCloseTo(0.051, 8);
  expect(daten[3].ungueltig, "positiver Ø 0,049 mm liegt unter der Mindestgrenze").toBe("true");
});

test("Beta-2-Audit: halbierter Zylinder an der Maßgrenze", async ({ page }) => {
  await neu(page);
  await page.getByTestId("gk-art").selectOption("zylinder");
  await page.getByTestId("gk-d").fill("6");
  await page.getByTestId("gk-hinzu").click();
  await page.getByText("Erweiterte Einstellungen", { exact: true }).click();
  for (const [vorher, erwartet] of [["0,098", 0.098], ["0,1", 0.05], ["0,102", 0.051]] as const) {
    await feld(page, "form-durchmesser", vorher);
    await page.getByTestId("skalieren-050").click();
    const warnung = page.getByTestId("skalieren-meldung");
    if (vorher === "0,098") await expect(warnung).toContainText("0,049");
    else await expect(warnung).toHaveCount(0);
    const result = await speichern(page, "Skalierung-" + vorher);
    expect(result.eigene[0].formen[0].r * 2).toBeCloseTo(erwartet, 9);
  }
});

test("Beta-2-Audit: eigenständiger 0,05-mm-Würfel erfüllt die Exportgrenze", async ({ page }) => {
  await neu(page);
  await quader(page, 0.05, 0.05, 0.05);
  await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 90000 });
  await expect(page.getByTestId("ansicht3d-hinweis").filter({ hasText: "unter dem Düsendurchmesser" })).toBeVisible();
  await page.getByTestId("weiter-export").click();
  await page.getByTestId("erzeugen").click();
  const erfolg = page.getByTestId("export-erfolg");
  const fehler = page.getByTestId("export-fehler");
  await expect(erfolg.or(fehler)).toBeVisible({ timeout: 90000 });
  await screenshot(page, "Kleinstkoerper-Export");
  expect((await fehler.allTextContents()).join(" "), "gültiger 0,05-mm-Würfel muss exportierbar sein").not.toMatch(/nicht plausibel/);
  await expect(erfolg).toBeVisible();
});
