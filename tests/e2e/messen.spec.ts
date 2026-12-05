import { expect, test } from "@playwright/test";
import { BoxGeometry } from "three";

function messplatte() {
  const geo = new BoxGeometry(60, 40, 25);
  geo.translate(40, 30, 12.5);
  const netz = {
    teil: "E1", name: "Messplatte", punkte: Array.from(geo.attributes.position.array),
    dreiecke: Array.from(geo.index!.array), bbox_mm: [10, 10, 0, 70, 50, 25], volumen_mm3: 60000,
  };
  geo.dispose();
  return netz;
}

// Definiertes Dreiecksnetz: prüft WebGL, Trefferermittlung und Scrollen auch ohne
// lokale FreeCAD-Installation. Der bestehende FreeCAD-Test prüft zusätzlich den Exportpfad.
test("3D-Messpunkte treffen nach dem Scrollen zu den Werkzeugen das Modell", async ({ page }) => {
  const fehler: string[] = [];
  page.on("pageerror", (e) => fehler.push(e.message));
  const netz = messplatte();
  await page.route("**/api", async (route) => {
    if (route.request().postDataJSON().cmd !== "vorschau") return route.continue();
    await route.fulfill({ json: { ok: true, result: { ok: true, netze: [netz], hinweise: [], teile_gesamt: 1, teile_gezeigt: 1 } } });
  });
  await page.goto("/");
  await expect(page).toHaveTitle("CAD Studio");
  await page.getByTestId("neues-bauteil").click();
  await page.getByTestId("vorlage").selectOption("platte");
  await expect(page.getByTestId("ansicht3d-info")).toContainText("60 × 40 × 25 mm");
  await page.getByTestId("ausrichtung").locator("summary").click();
  await page.getByTestId("schnitt-achse").selectOption("z");
  await expect(page.getByTestId("schnitt-mm")).toContainText("12.5 mm");
  await page.getByTestId("schnitt-umkehren").click();
  await page.getByTestId("schnitt-achse").selectOption("aus");
  await page.getByTestId("messen-an").click();

  const canvas = page.getByTestId("ansicht3d-buehne").locator("canvas");
  await page.getByTestId("messen-info").evaluate((el) => el.scrollIntoView({ block: "start" }));
  const vorher = (await canvas.boundingBox())!;
  expect(vorher.height).toBeGreaterThan(200);
  await canvas.click({ position: { x: vorher.width / 2 - 15, y: vorher.height / 2 } });
  await expect(page.getByTestId("messen-info")).toContainText(/Punkt 1|Kantenlänge|Durchmesser/);
  await canvas.click({ position: { x: vorher.width / 2 + 15, y: vorher.height / 2 } });
  await expect(page.getByTestId("messen-info")).toContainText(/Abstand|Winkel|Kantenlänge|Durchmesser|Flächenabstand/);
  await expect(page.getByTestId("messen-info")).not.toContainText("NaN");
  await page.getByTestId("messen-loeschen").click();
  await expect(page.getByTestId("messen-info")).toContainText("Zwei Punkte");
  await expect(page.locator("vite-error-overlay")).toHaveCount(0);
  expect(fehler).toEqual([]);
});

test("Ein Canvas-Klick während der Vorschau wird nachgeholt, ein Vorschaufehler lässt keine Altmessung zu", async ({ page }) => {
  const netz = messplatte();
  let antwort: "sofort" | "verzögert" | "fehler" = "sofort";
  let fortsetzen = () => {};
  const warten = new Promise<void>((freigeben) => { fortsetzen = freigeben; });
  await page.route("**/api", async (route) => {
    if (route.request().postDataJSON().cmd !== "vorschau") return route.continue();
    if (antwort === "verzögert") await warten;
    if (antwort === "fehler") return route.fulfill({ json: { ok: false, fehler: "Test: Vorschau fehlgeschlagen" } });
    await route.fulfill({ json: { ok: true, result: { ok: true, netze: [netz], hinweise: [], teile_gesamt: 1, teile_gezeigt: 1 } } });
  });

  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto("/");
  await page.getByTestId("neues-bauteil").click();
  await page.getByTestId("vorlage").selectOption("platte");
  await expect(page.getByTestId("ansicht3d-info")).toContainText("60 × 40 × 25 mm");
  await page.getByTestId("ausrichtung").locator("summary").click();
  await page.getByTestId("messen-an").click();

  const canvas = page.getByTestId("ansicht3d-buehne").locator("canvas");
  const messInfo = page.getByTestId("messen-info");
  const status = page.getByTestId("ansicht3d-status");
  await page.locator(".teileliste > ul > li > .baum-zeile button").first().click();
  await expect(status).toContainText("aktuell");
  antwort = "verzögert";
  try {
    await page.getByTestId("teil-name").fill("Dieselbe Messplatte");
    await expect(status).toContainText("rechnet");
    await page.getByTestId("schnitt-achse").selectOption("z");
    await page.getByTestId("schnitt-pos").fill("0");
    await page.getByTestId("schnitt-umkehren").click();
    await expect(page.getByTestId("schnitt-mm")).toHaveText("0 mm");
    await messInfo.evaluate((el) => el.scrollIntoView({ block: "start" }));
    const groesse = (await canvas.boundingBox())!;
    await canvas.click({ position: { x: groesse.width / 2 - 15, y: groesse.height / 2 } });
    await expect(messInfo).toContainText("Zwei Punkte");
  } finally {
    fortsetzen();
  }
  await expect(status).toContainText("aktuell");
  await expect(messInfo).toContainText(/Punkt 1|Kantenlänge|Durchmesser/);

  antwort = "fehler";
  await page.getByTestId("teil-x").fill("25");
  await expect(page.getByTestId("ansicht3d-fehler")).toContainText("Test: Vorschau fehlgeschlagen");
  await expect(page.getByTestId("messen-koerper")).toBeDisabled();
  await expect(messInfo).toContainText("Zwei Punkte");
  await messInfo.evaluate((el) => el.scrollIntoView({ block: "start" }));
  const groesse = (await canvas.boundingBox())!;
  await canvas.click({ position: { x: groesse.width / 2 - 15, y: groesse.height / 2 } });
  await expect(messInfo).toContainText("Zwei Punkte");
  await expect(page.getByTestId("messen-wert-abmessung")).toHaveCount(0);
});
