import { expect, type Locator, type Page, test } from "@playwright/test";

const MIT_FREECAD = Boolean(process.env.FREECADCMD);

async function blattKoordinaten(blatt: Locator) {
  await blatt.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const box = await blatt.boundingBox();
  const viewBox = (await blatt.getAttribute("viewBox"))!.split(" ").map(Number);
  if (!box) throw new Error("Zeichenblatt nicht sichtbar");
  const seite = Math.min(box.width, box.height);
  const links = box.x + (box.width - seite) / 2;
  const oben = box.y + (box.height - seite) / 2;
  const mass = seite / viewBox[2];
  return (xMm: number, yMm: number) => ({ x: links + xMm * mass, y: oben + seite - yMm * mass });
}

async function ziehen(page: Page, von: { x: number; y: number }, nach: { x: number; y: number }) {
  await page.mouse.move(von.x, von.y);
  await page.mouse.down();
  await page.mouse.move((von.x + nach.x) / 2, (von.y + nach.y) / 2, { steps: 3 });
  await page.mouse.move(nach.x, nach.y, { steps: 3 });
  await page.mouse.up();
}

async function oeffnen(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: /Eigene Teile zeichnen/ }).click();
  await expect(page.getByTestId("zeichnen")).toBeVisible();
}

/** Zeichnet ein Rechteck und stellt es per Zahlfeld genau ein (Links x, Unten y, Breite, Tiefe, Starthöhe, Höhe). */
async function rechteck(page: Page, x: number, y: number, b: number, t: number, z: number, h: number) {
  const blatt = page.getByTestId("zeichenblatt");
  const mm = await blattKoordinaten(blatt);
  const anzahl = await page.locator(".formliste li").count();
  await ziehen(page, mm(10 + anzahl * 3, 10 + anzahl * 3), mm(40 + anzahl * 3, 30 + anzahl * 3));
  await expect(page.locator(".formliste li")).toHaveCount(anzahl + 1);
  const feld = async (label: string, wert: number) => {
    const f = page.getByLabel(label, { exact: true }).first();
    await f.fill(String(wert));
  };
  await feld("Links x", x);
  await feld("Unten y", y);
  await feld("Breite", b);
  await feld("Tiefe", t);
  await page.getByTestId("form-z").fill(String(z));
  await page.getByTestId("form-h").fill(String(h));
}

async function formWaehlen(page: Page, index: number) {
  await page.locator(".formliste li").nth(index).locator("button").first().click();
}

async function meldungen(page: Page): Promise<string> {
  return (await page.getByTestId("ansicht3d-info").textContent()) ?? "";
}

test.beforeEach(async ({ page }) => { page.on("dialog", (dialog) => dialog.accept()); });

test("Drehen: Winkel eingeben, Vorschau, Abbrechen, Bestätigen, Rückgängig, Zurücksetzen (mit FreeCAD-Vorschau)", async ({ page }) => {
  test.skip(!MIT_FREECAD, "FREECADCMD nicht gesetzt");
  await oeffnen(page);
  await rechteck(page, 0, 0, 40, 20, 0, 10);
  await expect(page.getByTestId("ansicht3d-info")).toContainText("40 × 20 × 10 mm", { timeout: 60000 });

  await formWaehlen(page, 0);
  await page.getByTestId("dreh-oeffnen").click();
  await page.getByTestId("dreh-achse-z").click();
  await page.getByTestId("dreh-z").fill("90");
  // Live-Vorschau: der Dienst baut das um 90° gedrehte Teil (20 × 40), das Teil selbst ist noch nicht verändert
  await expect(page.getByTestId("ansicht3d-info")).toContainText("20 × 40 × 10 mm", { timeout: 60000 });
  await expect(page.locator(".formliste li").first()).not.toContainText("↻");

  // Abbrechen: zurück zu 40 × 20
  await page.getByTestId("dreh-abbrechen").click();
  await expect(page.getByTestId("ansicht3d-info")).toContainText("40 × 20 × 10 mm", { timeout: 60000 });

  // Bestätigen: 20 × 40 bleibt
  await page.getByTestId("dreh-oeffnen").click();
  await page.getByTestId("dreh-z").fill("90");
  await page.getByTestId("dreh-anwenden").click();
  await expect(page.locator(".formliste li").first()).toContainText("↻");
  await expect(page.getByTestId("ansicht3d-info")).toContainText("20 × 40 × 10 mm", { timeout: 60000 });

  // Rückgängig und Wiederholen
  await page.getByTestId("rueckgaengig").click();
  await expect(page.getByTestId("ansicht3d-info")).toContainText("40 × 20 × 10 mm", { timeout: 60000 });
  await page.getByTestId("wiederholen").click();
  await expect(page.getByTestId("ansicht3d-info")).toContainText("20 × 40 × 10 mm", { timeout: 60000 });

  // Stehend: Drehung um X um 90° (Absolut ersetzt die frühere): Höhe wird die frühere Tiefe 20
  await formWaehlen(page, 0);
  await page.getByTestId("dreh-oeffnen").click();
  await page.getByTestId("dreh-modus-absolut").click();
  await page.getByTestId("dreh-z").fill("0");
  await page.getByTestId("dreh-x").fill("90");
  await page.getByTestId("dreh-anwenden").click();
  await expect(page.getByTestId("ansicht3d-info")).toContainText("40 × 10 × 20 mm", { timeout: 60000 });

  // Zurücksetzen entfernt die Drehung ganz
  await formWaehlen(page, 0);
  await page.getByTestId("dreh-oeffnen").click();
  await page.getByTestId("dreh-zuruecksetzen").click();
  await expect(page.locator(".formliste li").first()).not.toContainText("↻");
  await expect(page.getByTestId("ansicht3d-info")).toContainText("40 × 20 × 10 mm", { timeout: 60000 });
});

test("Drehen: Gizmo-Ring ziehen ändert den Winkel", async ({ page }) => {
  test.skip(!MIT_FREECAD, "FREECADCMD nicht gesetzt");
  await oeffnen(page);
  await rechteck(page, 0, 0, 40, 20, 0, 10);
  await expect(page.getByTestId("ansicht3d-info")).toContainText("40 × 20 × 10 mm", { timeout: 60000 });
  await formWaehlen(page, 0);
  await page.getByTestId("dreh-oeffnen").click();
  const buehne = page.getByTestId("ansicht3d-buehne");
  await buehne.scrollIntoViewIfNeeded();
  // Die Bühne meldet die Bildschirmposition eines Punkts auf jedem Ring (data-gizmo-z = x,y im Fenster)
  await expect(buehne).toHaveAttribute("data-gizmo-z", /\d+,\d+/);
  // Marken sind relativ zur Zeichenfläche angegeben; das Fenster liefert deren aktuelle Lage
  const flaeche = (await buehne.locator("canvas").boundingBox())!;
  const lies = async (achse: string) => {
    const [x, y] = ((await buehne.getAttribute(`data-gizmo-${achse}`)) ?? "0,0").split(",").map(Number);
    return [flaeche.x + x, flaeche.y + y];
  };
  const [px, py] = await lies("z");
  // Am Ring entlang ziehen. An dieser Stelle kann sich ein anderer Ring überlagern: der getroffene Ring wird aktiv und ändert
  // seinen Winkel, die anderen bleiben 0.
  await page.mouse.move(px, py);
  await page.mouse.down();
  await page.mouse.move(px + 30, py + 12, { steps: 8 });
  await page.mouse.move(px + 60, py + 10, { steps: 8 });
  await page.mouse.up();
  const werte = await Promise.all((["x", "y", "z"] as const).map(async (a) => Number(await page.getByTestId(`dreh-${a}`).inputValue())));
  const geaendert = werte.filter((w) => Math.abs(w) > 0);
  expect(geaendert).toHaveLength(1);
  expect(Math.abs(geaendert[0])).toBeGreaterThanOrEqual(1);
  expect(Number.isInteger(geaendert[0])).toBe(true); // 1°-Raster
  const achse = (["x", "y", "z"] as const)[werte.findIndex((w) => Math.abs(w) > 0)];
  await expect(page.getByTestId(`dreh-achse-${achse}`)).toHaveAttribute("aria-pressed", "true");
  // Die Live-Vorschau übernimmt den gezogenen Winkel (der Dienst baut das gedrehte Teil)
  await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
  // Ringfarben: X rot, Y grün, Z blau (im Panel kenntlich)
  await expect(page.getByTestId("dreh-achse-x")).toHaveCSS("color", "rgb(217, 54, 54)");
  await expect(page.getByTestId("dreh-achse-y")).toHaveCSS("color", "rgb(42, 157, 74)");
  await expect(page.getByTestId("dreh-achse-z")).toHaveCSS("color", "rgb(47, 111, 224)");
});

test("Fold-Handyhalter: Rückenlehne um die untere Kante, Vereinigung, STL-Export", async ({ page }) => {
  test.skip(!MIT_FREECAD, "FREECADCMD nicht gesetzt");
  await oeffnen(page);
  await page.getByTestId("teil-hoehe").fill("6");
  await rechteck(page, 0, 0, 160, 90, 0, 6); // Grundplatte
  await rechteck(page, 5, 84, 150, 6, 3, 100); // Rückenlehne, 3 mm Überlappung in die Platte
  await rechteck(page, 0, 0, 160, 6, 0, 16); // vordere Abrutschsicherung
  await formWaehlen(page, 1);
  await page.getByTestId("dreh-oeffnen").click();
  await page.getByTestId("dreh-achse-kante").click();
  await page.getByTestId("dreh-kante").selectOption({ label: "Unterkante vorne" });
  await page.getByTestId("dreh-w").fill("-20");
  await page.getByTestId("dreh-anwenden").click();
  await expect(page.locator(".formliste li").nth(1)).toContainText("↻");
  // Außenmaß: x 160, y 84 + 6·cos20 + 100·sin20 ≈ 123.8, z 3 + 100·cos20 ≈ 97.0
  await expect(page.getByTestId("ansicht3d-info")).toContainText("160 × 123.8 × 97 mm", { timeout: 90000 });

  await page.getByRole("button", { name: "5. Drucken" }).click();
  await page.getByTestId("erzeugen").click();
  await expect(page.getByTestId("export-erfolg")).toBeVisible({ timeout: 180000 });
  const stl = page.getByTestId("export-erfolg").getByRole("link", { name: "STL" });
  await expect(stl).toHaveAttribute("href", /\.stl/i);
});
