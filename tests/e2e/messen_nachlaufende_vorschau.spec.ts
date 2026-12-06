import { expect, type Page, test } from "@playwright/test";

/**
 * beta.12: Nachlaufende Vorschau-Ergebnisse dürfen Messungen nicht unbemerkt löschen.
 * Der Anwender klickt immer genau einmal. „Gesamtmaß“ wartet, solange die Vorschau rechnet;
 * gleiche Geometrie aus einer Neuberechnung lässt vorhandene Messeinträge stehen.
 */
const MIT_FREECAD = Boolean(process.env.FREECADCMD);
const EINTRAG = "messen-wert-abmessung";

async function vorbereiten(page: Page) {
  page.on("dialog", (dialog) => dialog.accept());
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto("/");
  await page.getByTestId("neues-bauteil").click();
  await expect(page.getByTestId("zeichnen")).toBeVisible();
  await page.getByTestId("gk-b").fill("80");
  await page.getByTestId("gk-t").fill("40");
  await page.getByTestId("gk-h").fill("10");
  await page.getByTestId("gk-hinzu").click();
  await expect(page.getByTestId("ansicht3d-info")).toContainText("80 × 40 × 10 mm", { timeout: 60000 });
  await page.locator(".teileliste > ul > li > .baum-zeile button").filter({ hasText: /Eigenes Teil/ }).nth(0).click();
}

const eintraege = (page: Page) => page.getByTestId(EINTRAG);
const formHoehe = async (page: Page, h: string) => {
  await page.getByTestId("formliste").locator(":scope > li").nth(0).locator("button").first().click();
  await page.getByTestId("form-h").fill(h);
};
const signatur = (page: Page) => page.getByTestId("ansicht3d-buehne").evaluate((el) => el.dataset.netzSignatur ?? "");

/** Genau ein Klick, danach muss der Eintrag erscheinen und auch nach nachlaufenden Ergebnissen noch da sein. */
async function einmalMessenUndHalten(page: Page, anzahl = 1) {
  await page.getByTestId("messen-koerper").click({ modifiers: ["Shift"] });
  await expect(eintraege(page)).toHaveCount(anzahl);
  await page.waitForTimeout(2500);
  await expect(eintraege(page)).toHaveCount(anzahl);
}

test.describe("Messen und nachlaufende Vorschau (mit FreeCAD)", () => {
  test.skip(!MIT_FREECAD, "FREECADCMD nicht gesetzt");

  test("unmittelbar nach einer Drehung genügt ein Klick", async ({ page }) => {
    await vorbereiten(page);
    await page.getByTestId("werkzeug-drehen").click();
    await page.getByTestId("dreh-oeffnen-teil").click();
    await page.getByTestId("dreh-x").fill("30");
    await page.getByTestId("dreh-anwenden").click();
    await page.getByTestId("werkzeug-wahl").click();
    await page.getByTestId("messen-an").click();
    await einmalMessenUndHalten(page);
  });

  test("nach Verschieben und Maßänderung genügt ein Klick, auch bei bereits angelegten Messungen", async ({ page }) => {
    await vorbereiten(page);
    await page.getByTestId("messen-an").click();
    await einmalMessenUndHalten(page);
    const vorher = await signatur(page);

    await page.getByTestId("teil-x").fill("25");
    await einmalMessenUndHalten(page); // echte Geometrieänderung: alte Messung entfällt, neue entsteht mit einem Klick
    expect(await signatur(page)).not.toBe(vorher);

    await formHoehe(page, "14");
    await expect(page.getByTestId("ansicht3d-info")).toContainText("80 × 40 × 14 mm", { timeout: 60000 });
    await einmalMessenUndHalten(page);
  });

  test("ein Gesamtmaß-Klick zwischen verzögerten Vorschauen misst den finalen Körper", async ({ page }) => {
    await vorbereiten(page);
    await page.getByTestId("messen-an").click();
    let fortsetzen = () => {};
    const warten = new Promise<void>((freigeben) => { fortsetzen = freigeben; });
    await page.route("**/api", async (route) => {
      if ((route.request().postData() ?? "").includes('"cmd":"vorschau"')) await warten;
      await route.continue();
    });
    try {
      await formHoehe(page, "12");
      await expect(page.getByTestId("ansicht3d-status")).toContainText("rechnet");
      await page.getByTestId("messen-koerper").click({ modifiers: ["Shift"] });
      await page.getByTestId("form-h").fill("14");
      await expect(eintraege(page)).toHaveCount(0);
    } finally {
      fortsetzen();
    }
    await expect(eintraege(page)).toHaveCount(1, { timeout: 60000 });
    await expect(eintraege(page)).toContainText("80 × 40 × 14 mm");
  });

  test("mehrere schnell aufeinanderfolgende Geometrieänderungen: ein Klick, Endzustand gemessen", async ({ page }) => {
    await vorbereiten(page);
    await page.getByTestId("messen-an").click();
    for (const x of ["10", "20", "30", "40", "50"]) await page.getByTestId("teil-x").fill(x);
    await expect(page.getByTestId("teil-x")).toHaveValue("50");
    await formHoehe(page, "12");
    await einmalMessenUndHalten(page);
    await expect(page.getByTestId("ansicht3d-info")).toContainText("80 × 40 × 12 mm");
  });

  test("ausstehendes Gesamtmaß gehört zum beim Klick gewählten Teil und Werkzeugwechsel beendet Messen", async ({ page }) => {
    await vorbereiten(page);
    await page.getByTestId("teil-neu").click();
    await page.getByTestId("gk-b").fill("40");
    await page.getByTestId("gk-t").fill("20");
    await page.getByTestId("gk-h").fill("5");
    await page.getByTestId("gk-hinzu").click();
    const status = page.getByTestId("ansicht3d-status");
    await expect(status).toHaveText("aktuell", { timeout: 60000 });
    const bauteile = page.locator(".teileliste > ul > li > .baum-zeile button").filter({ hasText: /Eigenes Teil/ });
    await bauteile.nth(1).click();
    await page.getByTestId("messen-an").click();

    let fortsetzen = () => {};
    const warten = new Promise<void>((freigeben) => { fortsetzen = freigeben; });
    await page.route("**/api", async (route) => {
      if (route.request().postDataJSON().cmd === "vorschau") await warten;
      await route.continue();
    });
    try {
      await page.getByTestId("teil-x").fill("120");
      await expect(status).toHaveText("rechnet …");
      await page.getByTestId("messen-koerper").click({ modifiers: ["Shift"] });
      await bauteile.nth(0).click();
      await expect(eintraege(page)).toHaveCount(0);
    } finally {
      fortsetzen();
    }
    await expect(eintraege(page)).toHaveCount(1, { timeout: 60000 });
    await expect(eintraege(page)).toContainText("40 × 20 × 5 mm");
    await page.getByTestId("werkzeug-drehen").click();
    await expect(page.getByTestId("messen-an")).toHaveAttribute("aria-pressed", "false");
    await page.getByTestId("werkzeug-wahl").click();
    await page.getByTestId("messen-an").click();
    await expect(eintraege(page)).toHaveCount(0);
  });

  test("angelegte Messeinträge bleiben erhalten, wenn die Neuberechnung dieselbe Geometrie liefert", async ({ page }) => {
    await vorbereiten(page);
    await page.getByTestId("messen-an").click();
    await einmalMessenUndHalten(page);
    const vorher = await signatur(page);

    // Umbenennen löst eine Neuberechnung aus, ändert aber keine Geometrie
    await page.route("**/api", async (route) => {
      if ((route.request().postData() ?? "").includes('"cmd":"vorschau"')) await new Promise((r) => setTimeout(r, 1500));
      await route.continue();
    });
    await page.getByTestId("teil-name").fill("Umbenanntes Teil");
    await expect(page.getByTestId("ansicht3d-status")).toContainText("rechnet");
    await expect(page.getByTestId("ansicht3d-status")).toContainText("aktuell", { timeout: 60000 });
    await page.waitForTimeout(500);
    expect(await signatur(page)).toBe(vorher);
    await expect(eintraege(page)).toHaveCount(1);
  });
});
