import fs from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const ablage = process.env.CADSTUDIO_QA_OUTPUT;

test.use({ actionTimeout: 25000, viewport: { width: 1600, height: 1000 } });
test.setTimeout(360000);
test.beforeEach(async ({ page }) => {
  page.on("dialog", (dialog) => dialog.accept());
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
  test.skip(!process.env.FREECADCMD, "Benötigt FreeCADCmd");
});

test("B4 J · geneigter Handyhalter mit Kabelnut", async ({ page }) => {
  await neu(page);
  await quader(page, 108, 72, 7);
  await quader(page, 94, 8, 67, 7, 56, 4);
  await drehung(page, -17, true);
  await quader(page, 88, 8, 12, 10, 9);
  await quader(page, 13, 9, 8, 47, 28);
  await page.getByTestId("form-operation").selectOption("abziehen");
  await fertig(page, "J-handyhalter");
});

test("B4 K · Gehäuse für einen Sensor mit Lüftung und Schraubdeckel", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Elektronikgehäuse/i }).click();
  for (const [id, wert] of Object.entries({ innen_b_mm: 87, innen_t_mm: 54, innen_h_mm: 29, wand_mm: 2, boden_mm: 2.8, deckel_mm: 2.8 })) {
    await page.getByTestId("feld-" + id).fill(String(wert));
  }
  await page.getByTestId("feld-deckel").selectOption("schraube");
  await page.getByTestId("feld-schraube").selectOption("m3");
  await page.getByTestId("feld-lueftung").selectOption("ja");
  await page.getByTestId("feld-platine").selectOption("keine");
  const weg = page.getByRole("button", { name: "Weg", exact: true });
  while (await weg.count()) await weg.first().click();
  await page.getByTestId("oeffnung-neu").click();
  const o = page.getByTestId("oeffnung-0");
  await o.getByLabel("Seite", { exact: true }).selectOption("hinten");
  for (const [label, wert] of [["Position", "43"], ["Höhe von unten", "10"], ["Breite", "13"], ["Höhe", "7"]]) {
    await o.getByLabel(label, { exact: true }).fill(wert);
  }
  await expect(page.getByTestId("gehaeuse-fehler")).toHaveCount(0);
  await speichern(page, "K-sensorgehaeuse", true);
  await exportieren(page, "K-sensorgehaeuse", true);
  await screenshot(page, "K-sensorgehaeuse");
});

test("B4 L · Montagewinkel mit zwei Durchgangsbohrungen und Sackloch", async ({ page }) => {
  await neu(page);
  await quader(page, 76, 46, 7);
  await quader(page, 76, 7, 48, 0, 0);
  await bohrung(page, 14, 14, 5.3);
  await bohrung(page, 62, 14, 5.3);
  await page.getByTestId("werkzeug-bohrung").click();
  await page.getByTestId("bohrung-typ").selectOption("sackloch");
  await page.getByTestId("bohrung-d").fill("3,317");
  await page.getByTestId("bohrung-tiefe").fill("2,6137");
  await page.getByTestId("bohrung-setzen").click();
  await page.getByTestId("werkzeug-wahl").click();
  await fertig(page, "L-montagewinkel");
});

test("B4 M · Organizer mit runder Aufnahme und zwei unterschiedlich großen Fächern", async ({ page }) => {
  await neu(page);
  await quader(page, 102, 62, 22);
  await bohrung(page, 18, 19, 17.4);
  for (const [b,t,x,y] of [[22.7,32.4,35,12],[23.9,17.1,69,21]]) {
    await quader(page, b, t, 19, x, y, 4);
    await page.getByTestId("form-operation").selectOption("abziehen");
  }
  await fertig(page, "M-organizer");
});

async function flaeche(page: Page, rx: number, ry: number) {
  await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 90000 });
  await page.getByTestId("werkzeug-wahl").click();
  await page.getByTestId("werkzeug-flaeche_skizze").click();
  await page.getByTestId("ansichten-wuerfel").locator(".viewcube-top").click();
  const buehne = page.getByTestId("ansicht3d-buehne");
  const box = (await buehne.boundingBox())!;
  await buehne.click({ position: { x: box.width * rx, y: box.height * ry } });
  await page.getByTestId("flaeche-direkt-zeichnen").click();
  await page.getByTestId("flaeche-direkt-werkzeug-rechteck").click();
}

test("B4 N · drei Flächenoperationen auf geneigter Prüflehre", async ({ page }) => {
  await neu(page);
  await quader(page, 71, 51, 24);
  await drehung(page, 17, true);
  for (const [op,b,h,t,x] of [["hinzufuegen",18,16,5.137,0.44],["ausschneiden",10,8,2.273,0.44],["ausschneiden",5,4,0.0731,0.35]] as const) {
    await flaeche(page, x, 0.49);
    for (const [id,value] of [["b",b],["h",h],["tiefe",t]] as const) await feld(page, "flaeche-direkt-" + id, value);
    await page.getByTestId("flaeche-direkt-op-" + op).click();
  }
  await fertig(page, "N-prueflehre");
});

async function fertig(page: Page, name: string) {
  await page.getByTestId("ansicht-modus-3d").click();
  await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 90000 });
  await screenshot(page, name);
  await speichern(page, name);
  await exportieren(page, name);
}

test("B4 Maßkette · eingeben, ändern, duplizieren, skalieren und wieder öffnen", async ({ page }) => {
  await neu(page);
  await page.getByTestId("gk-art").selectOption("zylinder");
  await page.getByTestId("gk-d").fill("0,213731");
  await page.getByTestId("gk-h").fill("9,73127");
  await page.getByTestId("gk-hinzu").click();
  await feld(page, "form-durchmesser", "0,637219");
  await feld(page, "form-durchmesser", "0,613217");
  await page.getByTestId("werkzeug-duplizieren").click();
  await page.getByTestId("werkzeug-wahl").click();
  await page.locator(".formliste li button").filter({hasText: /Kreis|Zylinder/}).last().click();
  await page.getByText("Erweiterte Einstellungen", {exact: true}).click();
  await page.getByTestId("skalieren-150").click();
  await page.getByTestId("skalieren-050").click();
  const daten = await speichern(page, "O-masskette");
  expect(daten.eigene[0].formen[0].r * 2).toBeCloseTo(0.613217, 8);
  expect(daten.eigene[0].formen[1].r * 2).toBeCloseTo(0.45991275, 8);
  await page.reload();
  await page.locator(".recent li button").first().click();
  const neuGeladen = await speichern(page, "O-masskette-neu");
  expect(neuGeladen.eigene[0].formen).toEqual(daten.eigene[0].formen);
});

test("B4 Bestandsmaß bleibt am Altobjekt und wird bei Kopie kenntlich gemacht", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("start-oeffnen").setInputFiles(path.resolve("docs/qa/beta3-fixtures/Kegelstumpf-Alt.cadstudio.json"));
  await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", {timeout: 90000});
  const alt = await speichern(page, "P-bestand");
  expect(alt.eigene[0].formen[0]).toMatchObject({bestand_mass: true, r2: 0.0125});
  await page.locator(".formliste li button").filter({hasText: "Kegel"}).first().click();
  await page.getByTestId("werkzeug-duplizieren").click();
  const neu = await speichern(page, "P-bestandskopie");
  await screenshot(page, "P-bestandskopie");
  expect(neu.eigene[0].formen).toHaveLength(2);
  expect(neu.eigene[0].formen[0].r2).toBe(0.0125);
  if (neu.eigene[0].formen[1].bestand_mass) {
    await expect(page.getByText(/Bestandsmaß|Altmaß/i).first(), "Bestandsausnahme muss bei der Kopie erkennbar sein").toBeVisible({ timeout: 5000 });
  }
});

for (const x of [0.44, 0.53]) {
  test("B4 F · Flächenwahl mit relativer X-Koordinate " + x, async ({ page }) => {
    await neu(page);
    await quader(page, 64, 46, 22);
    await drehung(page, 20, true);
    for (const [op,b,h,t,xpos] of [["hinzufuegen",14,10,4,0.44],["ausschneiden",8,6,2,x]] as const) {
      await flaeche(page, xpos, 0.49);
      for (const [id,value] of [["b",b],["h",h],["tiefe",t]] as const) await feld(page, "flaeche-direkt-" + id, value);
      await page.getByTestId("flaeche-direkt-op-" + op).click();
      await screenshot(page, "F-" + x + "-" + op);
    }
    await fertig(page, "Q-flaeche-" + x);
  });
}

test("B4 Sackloch-Export · Originalmaß und zusätzlicher eigener Wert", async ({ page }) => {
  for (const [d,t] of [[0.057,0.0567],[0.064313,0.061723]]) {
    await neu(page);
    await quader(page, 60, 40, 10);
    await page.getByTestId("werkzeug-bohrung").click();
    await page.getByTestId("bohrung-typ").selectOption("sackloch");
    await page.getByTestId("bohrung-d").fill(String(d));
    await page.getByTestId("bohrung-tiefe").fill(String(t));
    await page.getByTestId("bohrung-setzen").click();
    await page.getByTestId("werkzeug-wahl").click();
    await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", {timeout: 90000});
    const daten = await speichern(page, "R-sackloch-" + d);
    const loch = daten.eigene[0].formen[1];
    expect(loch.r * 2).toBeCloseTo(d, 9);
    expect(10 - loch.z_mm).toBeCloseTo(t, 9);
    await exportieren(page, "R-sackloch-" + d);
  }
});

// Anforderungsänderung 0.9.4-beta.8: Die Sackloch-Durchbruchprüfung ist abgeschaltet. Der Anwender entscheidet selbst, ob eine
// Bohrung durchgeht (frühere Erwartung: Form wird nicht angelegt). Geprüft werden jetzt Maßtreue und gültige Exportgeometrie.
test("B4 Sackloch tiefer als Wand wird übernommen, Maße bleiben exakt und der Export ist gültig", async ({ page }) => {
  await neu(page);
  await quader(page, 61, 43, 4);
  await page.getByTestId("werkzeug-bohrung").click();
  await page.getByTestId("bohrung-typ").selectOption("sackloch");
  await page.getByTestId("bohrung-d").fill("3,317");
  await page.getByTestId("bohrung-tiefe").fill("4,7317");
  await page.getByTestId("bohrung-setzen").click();
  const daten = await speichern(page, "S-sackloch-durchbruch");
  expect(daten.eigene[0].formen).toHaveLength(2);
  expect(daten.eigene[0].formen[1]).toMatchObject({ sackloch: true, r: 1.6585, z_mm: 0, h_mm: 5.7317 });
  await page.getByTestId("werkzeug-wahl").click();
  await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", {timeout: 90000});
  await screenshot(page, "S-sackloch-durchbruch");
  await exportieren(page, "S-sackloch-durchbruch");
});

test("B4 Breitenkopplung lehnt ein Ergebnis unter dem Mindestmaß ab", async ({ page }) => {
  await neu(page);
  await quader(page, 8.12731, 12, 4);
  await quader(page, 3.27, 8, 2);
  await page.getByRole("button", { name: "E1 · Eigenes Teil 1", exact: true }).click();
  await page.getByText("Erweiterte Bauteil-Einstellungen").click();
  const panel = page.getByTestId("bedingungen");
  await panel.getByTestId("bed-quelle").selectOption("0");
  await panel.getByTestId("bed-ziel").selectOption("1");
  await panel.getByTestId("bed-art").selectOption("breite_gleich");
  await panel.getByTestId("bed-dx").fill("-8.07831");
  await panel.getByRole("button", { name: "Bedingung hinzufügen" }).click();
  await screenshot(page, "T-breitenkopplung");
  const projekt = await speichern(page, "T-breitenkopplung");
  expect(projekt.eigene[0].formen[1].b).toBe(3.27);
});
