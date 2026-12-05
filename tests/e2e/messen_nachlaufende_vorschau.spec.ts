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

  test("bei verzögertem Vorschauaufbau ist Gesamtmaß gesperrt und danach ein Klick ausreichend", async ({ page }) => {
    await vorbereiten(page);
    await page.getByTestId("messen-an").click();
    await page.route("**/api", async (route) => {
      if ((route.request().postData() ?? "").includes('"cmd":"vorschau"')) await new Promise((r) => setTimeout(r, 3000));
      await route.continue();
    });
    await page.getByTestId("teil-x").fill("40");
    await expect(page.getByTestId("messen-koerper")).toBeDisabled();
    // Ein Klick auf die gesperrte Schaltfläche bewirkt nichts und darf auch nichts löschen
    await page.getByTestId("messen-koerper").click({ force: true, modifiers: ["Shift"] });
    await expect(eintraege(page)).toHaveCount(0);
    await expect(page.getByTestId("messen-koerper")).toBeEnabled({ timeout: 60000 });
    await einmalMessenUndHalten(page);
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
    await expect(page.getByTestId("messen-koerper")).toBeDisabled();
    await expect(page.getByTestId("messen-koerper")).toBeEnabled({ timeout: 60000 });
    await page.waitForTimeout(500);
    expect(await signatur(page)).toBe(vorher);
    await expect(eintraege(page)).toHaveCount(1);
  });
});
