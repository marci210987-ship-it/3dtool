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

async function bohrung(page: Page, x: number, y: number, d = 4) {
  await page.getByTestId("gk-art").selectOption("bohrung");
  await page.getByTestId("gk-lage").selectOption("ursprung");
  await page.getByTestId("gk-d").fill(String(d));
  await page.getByTestId("gk-hinzu").click();
  await feld(page, "form-x", x);
  await feld(page, "form-y", y);
}

async function screenshot(page: Page, name: string) {
  if (ablage) await page.screenshot({ path: path.join(ablage, "screenshots", name + ".png") });
}

async function speichern(page: Page, name: string, gehaeuse = false) {
  const response = page.waitForResponse((r) => r.request().method() === "POST" &&
    r.url().endsWith("/api") && r.request().postDataJSON().cmd === "save");
  if (gehaeuse) await page.getByRole("button", { name: "Speichern", exact: true }).click();
  else await page.getByTestId("workbench-speichern").click();
  const result = await (await response).json() as { ok: boolean; pfad: string };
  expect(result.ok).toBe(true);
  const saved = JSON.parse(await fs.readFile(result.pfad, "utf8"));
  if (ablage) await fs.copyFile(result.pfad, path.join(ablage, "projekte", name + ".cadstudio.json"));
  return saved;
}

async function exportieren(page: Page, name: string, gehaeuse = false, step = true) {
  if (ablage && vorschauen.has(page)) {
    await fs.writeFile(path.join(ablage, "projekte", name + ".vorschau.json"), JSON.stringify(vorschauen.get(page)));
  }
  if (!gehaeuse) await page.getByTestId("weiter-export").click();
  await page.getByTestId(gehaeuse ? "gehaeuse-erzeugen" : "erzeugen").click();
  await expect(page.getByTestId("export-erfolg")).toBeVisible({ timeout: 120000 });
  for (const art of (step ? ["STL", "STEP", "3MF", "FCStd"] : ["STL", "3MF", "FCStd"])) {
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

async function drehung(page: Page, winkel: number, kante: boolean) {
  await page.getByTestId("werkzeug-drehen").click();
  await page.getByTestId("dreh-oeffnen").click();
  if (kante) {
    await page.getByTestId("dreh-achse-kante").click();
    await page.getByTestId("dreh-kante").selectOption({ label: "Unterkante vorne" });
    await feld(page, "dreh-w", winkel);
  } else {
    await feld(page, "dreh-z", winkel);
  }
  await page.getByTestId("dreh-anwenden").click();
  await page.getByTestId("werkzeug-wahl").click();
}

test.beforeEach(() => {
  test.skip(!process.env.FREECADCMD, "Benötigt FreeCADCmd 1.1.x");
});

test("Abschluss A: Montageadapter mit versetzter Bohrung und Wiederherstellung", async ({ page }) => {
  await neu(page);
  await quader(page, 64, 32, 5);
  await page.getByTestId("gk-b").fill("-7");
  await page.getByTestId("gk-hinzu").click();
  await expect(page.getByTestId("gk-b")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator(".formliste li")).toHaveCount(1);
  await bohrung(page, 70, 16, 5);
  await expect(page.getByTestId("ansicht3d-fehler")).toContainText("berührt den Körper nicht", { timeout: 90000 });
  await feld(page, "form-x", 12);
  await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 90000 });
  await page.getByTestId("werkzeug-duplizieren").click();
  await feld(page, "form-x", 52);
  await feld(page, "form-y", 16);
  await expect(page.locator(".formliste li")).toHaveCount(3);
  await page.getByTestId("rueckgaengig").click();
  await page.getByTestId("wiederholen").click();
  await expect(page.getByText("Wiederherstellungskopie gesichert.")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Wiederherstellen", exact: true }).click();
  await expect(page.locator(".formliste li")).toHaveCount(3);
  await speichern(page, "G-montageadapter");
  await page.reload();
  await page.locator(".recent li button").first().click();
  await expect(page.locator(".formliste li")).toHaveCount(3);
  await screenshot(page, "G-montageadapter");
  await exportieren(page, "G-montageadapter");
});

test("Abschluss B: Gewinkelte Sensoraufnahme mit direkt gezeichneter Tasche", async ({ page }) => {
  await neu(page);
  await quader(page, 58, 37, 15);
  await drehung(page, 20, true);
  const buehne = page.getByTestId("ansicht3d-buehne");
  await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 90000 });
  await page.getByTestId("werkzeug-flaeche_skizze").click();
  await page.getByTestId("ansichten-wuerfel").locator(".viewcube-top").click();
  const box = (await buehne.boundingBox())!;
  await buehne.click({ position: { x: box.width * 0.44, y: box.height * 0.49 } });
  await page.getByTestId("flaeche-direkt-zeichnen").click();
  await page.getByTestId("flaeche-direkt-werkzeug-rechteck").click();
  await feld(page, "flaeche-direkt-b", 17);
  await feld(page, "flaeche-direkt-h", 9);
  await feld(page, "flaeche-direkt-tiefe", 2);
  await page.getByTestId("flaeche-direkt-op-ausschneiden").click();
  await expect(page.getByTestId("flaeche-feature-liste")).toContainText("Tasche");
  await page.getByTestId("werkzeug-wahl").click();
  const fang = page.getByTestId("fang-an");
  const direktSichtbar = await fang.isVisible();
  if (!direktSichtbar) await page.getByTestId("toolbar-mehr-knopf").click();
  await fang.uncheck();
  await expect(fang).not.toBeChecked();
  await fang.check();
  await expect(fang).toBeChecked();
  if (!direktSichtbar) await page.getByTestId("toolbar-mehr-knopf").click();
  await page.getByTestId("teil-neu").click();
  await quader(page, 22, 18, 5);
  const teile = page.locator(".teileliste > ul > li > .baum-zeile button").filter({ hasText: /Eigenes Teil/ });
  await teile.nth(0).click();
  await teile.nth(1).click({ modifiers: ["Control"] });
  await page.getByTestId("ausrichten-aufsetzen-z").hover();
  await expect(page.getByTestId("ausrichten-vorschau")).toBeVisible();
  await page.getByTestId("ausrichten-aufsetzen-z").click();
  await teile.nth(0).click();
  const ausrichtung = page.getByTestId("ausrichtung").locator("summary");
  if (!(await page.getByTestId("messen-an").isVisible())) await ausrichtung.click();
  await page.getByTestId("messen-an").click();
  await page.getByTestId("messen-koerper").click({ modifiers: ["Shift"] });
  await expect(page.getByTestId("messen-wert-volumen")).toBeVisible();
  await screenshot(page, "H-sensoraufnahme");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 90000 });
  await speichern(page, "H-sensoraufnahme");
  await exportieren(page, "H-sensoraufnahme");
});

test("Abschluss C: Kalibrierplättchen mit 0,05 mm Prüfrippe", async ({ page }) => {
  await neu(page);
  await quader(page, 28, 18, 3);
  await quader(page, 0.049, 8, 5);
  await expect(page.getByTestId("gk-fehler")).toContainText("0,05");
  await expect(page.locator(".formliste li")).toHaveCount(1);
  await quader(page, 0.05, 8, 5, 6, 5, 3);
  await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 90000 });
  await expect(page.locator(".formliste li")).toHaveCount(2);
  await expect(page.getByTestId("ansicht3d-hinweis").filter({ hasText: "liegt unter dem Düsendurchmesser" })).toBeVisible();
  await speichern(page, "I-kalibrierplaettchen");
  await exportieren(page, "I-kalibrierplaettchen");
  await expect(page.getByTestId("export-erfolg")).toContainText("liegt unter dem Düsendurchmesser");
  await screenshot(page, "I-kalibrierplaettchen");
});

test("QA-FINAL-001: Durchmesser 0,05 mm beim Nacheditieren", async ({ page }) => {
  await neu(page);
  await page.getByTestId("gk-art").selectOption("zylinder");
  await page.getByTestId("gk-d").fill("6");
  await page.getByTestId("gk-hinzu").click();
  await feld(page, "form-durchmesser", "0,05");
  await page.getByTestId("form-durchmesser").blur();
  const saved = await speichern(page, "QA-FINAL-001");
  const radius = saved.eigene[0].formen[0].r;
  if (radius === 0.2) {
    await screenshot(page, "QA-FINAL-001");
  }
  test.fail(radius === 0.2, "QA-FINAL-001: 0,05 mm wird durch 0,4 mm ersetzt");
  expect(radius).toBeCloseTo(0.025, 6);
});

for (const filename of ["A-handyhalter", "B-usb-organizer", "C-elektronikgehaeuse", "D-montagewinkel", "E-stl-ersatzteil", "F-geneigte-flaeche"]) {
  test("Dateibestand: " + filename, async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("start-oeffnen").setInputFiles(path.resolve("docs/qa/projekte", filename + ".cadstudio.json"));
    const gehaeuse = filename.startsWith("C-");
    if (!gehaeuse) {
      await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 90000 });
    }
    await exportieren(page, filename, gehaeuse, !filename.startsWith("E-"));
  });
}

test("QA-FINAL-004: Abzug eines gültigen 0,05-mm-Würfels", async ({ page }) => {
  await neu(page);
  await quader(page, 100, 100, 10);
  await quader(page, 0.05, 0.05, 0.05, 20, 20, 9.95);
  const antwort = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/api") &&
    r.request().postDataJSON().cmd === "vorschau" &&
    r.request().postDataJSON().projekt?.eigene?.[0]?.formen?.[1]?.operation === "abziehen", { timeout: 90000 });
  await page.getByTestId("form-operation").selectOption("abziehen");
  const vorschau = await (await antwort).json();
  const fehler = page.getByTestId("ansicht3d-fehler");
  const aktuell = page.getByTestId("ansicht3d-status").filter({ hasText: /^aktuell$/ });
  await expect(fehler.or(aktuell)).toBeVisible({ timeout: 90000 });
  const ignoriert = !vorschau.ok;
  if (ignoriert) {
    await expect(fehler).toContainText("berührt den Körper nicht");
    await screenshot(page, "QA-FINAL-004");
    await page.getByTestId("weiter-export").click();
    await page.getByTestId("erzeugen").click();
    await expect(page.getByTestId("export-fehler").locator("p").first()).toContainText("berührt den Körper nicht", { timeout: 90000 });
  }
  test.fail(ignoriert, "QA-FINAL-004: gültiger Abtrag innerhalb des Körpers wird als kontaktlos gemeldet");
  expect(ignoriert).toBe(false);
});
