import { expect, type Locator, type Page, test } from "@playwright/test";

const MIT_FREECAD = Boolean(process.env.FREECADCMD);

async function blattKoordinaten(blatt: Locator) {
  await blatt.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const box = await blatt.boundingBox();
  const vb = (await blatt.getAttribute("viewBox"))!.split(" ").map(Number);
  if (!box) throw new Error("Zeichenblatt nicht sichtbar");
  const scale = Math.min(box.width / vb[2], box.height / vb[3]);
  const ox = box.x + (box.width - vb[2] * scale) / 2 - vb[0] * scale;
  const oy = box.y + (box.height - vb[3] * scale) / 2 - vb[1] * scale;
  return (xMm: number, yMm: number) => ({ x: ox + xMm * scale, y: oy - yMm * scale });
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
  await page.getByTestId("neues-bauteil").click();
  await expect(page.getByTestId("zeichnen")).toBeVisible();
  await page.getByTestId("ansicht-modus-split").click();
}

async function platte(page: Page) {
  await page.getByTestId("werkzeug-rechteck").click();
  const blatt = page.getByTestId("zeichenblatt");
  const mm = await blattKoordinaten(blatt);
  await ziehen(page, mm(10, 10), mm(70, 50));
  await expect(page.locator(".formliste li")).toHaveCount(1);
}

// Projektwechsel und Neuladen bestätigen den Schutz ungespeicherter Änderungen.
test.beforeEach(async ({ page }) => { page.on("dialog", (dialog) => dialog.accept()); });

test("Langloch, Text und Senkung zeichnen", async ({ page }) => {
  await oeffnen(page);
  await platte(page);
  const blatt = page.getByTestId("zeichenblatt");

  // Langloch als Loch
  await page.getByTestId("loch-modus").check();
  await page.getByTestId("werkzeug-langloch").click();
  await page.getByTestId("langloch-breite").fill("6");
  let mm = await blattKoordinaten(blatt);
  await ziehen(page, mm(20, 30), mm(40, 30));
  await expect(page.locator(".formliste li button", { hasText: "Langloch" })).toBeVisible();

  // Rundes Loch mit Senkung
  await page.getByTestId("werkzeug-kreis").click();
  mm = await blattKoordinaten(blatt);
  await ziehen(page, mm(55, 30), mm(57, 30));
  await page.getByTestId("loch-modus").uncheck();
  await page.locator(".formliste li button", { hasText: "Kreis" }).first().click();
  await page.getByText("Erweiterte Einstellungen").click();
  await page.getByTestId("senk-art").selectOption("senkung");
  await expect(page.getByTestId("senk-ring")).toBeVisible();
  await expect(page.getByTestId("senk-tiefe-info")).toContainText("mm");
  await page.getByTestId("senk-art").selectOption("sechskant");
  await expect(page.getByTestId("senk-t")).toBeVisible();
  await expect(page.getByTestId("senk-ring")).toBeVisible();

  // Text erhaben
  await page.getByTestId("werkzeug-text").click();
  await page.getByTestId("text-neu").fill("M3");
  await page.getByTestId("text-neu-hoehe").fill("5");
  mm = await blattKoordinaten(blatt);
  await page.mouse.click(mm(12, 42).x, mm(12, 42).y);
  await expect(page.locator(".formliste li button", { hasText: "Text „M3“" })).toBeVisible();
  await expect(page.getByTestId("text-panel")).toBeVisible();
  await page.getByTestId("text-inhalt").fill("A1");
  await expect(page.locator(".formliste li button", { hasText: "Text „A1“" })).toBeVisible();

  // Ein zweiter erhabener Text sitzt auf der Platte, nicht auf dem ersten Text: die Gesamthöhe bleibt 10,6 mm
  await page.getByTestId("werkzeug-text").click();
  mm = await blattKoordinaten(blatt);
  await page.mouse.click(mm(40, 42).x, mm(40, 42).y);
  await expect(page.locator(".formliste li button", { hasText: "Text „M3“" })).toBeVisible();
  await expect(page.getByTestId("teil-mass")).toContainText("× 10.6 mm");
});

test("Gruppe wählen, gemeinsam verschieben, kopieren und spiegeln", async ({ page }) => {
  await oeffnen(page);
  await page.getByTestId("werkzeug-rechteck").click();
  const blatt = page.getByTestId("zeichenblatt");
  let mm = await blattKoordinaten(blatt);
  await ziehen(page, mm(10, 10), mm(30, 30));
  mm = await blattKoordinaten(blatt);
  await ziehen(page, mm(50, 10), mm(70, 30));
  await expect(page.locator(".formliste li")).toHaveCount(2);

  await page.getByTestId("werkzeug-wahl").click();
  await page.getByTestId("form-0").click({ position: { x: 10, y: 10 } });
  await page.getByTestId("form-1").click({ position: { x: 10, y: 10 }, modifiers: ["Shift"] });
  await expect(page.getByTestId("gruppe-panel")).toContainText("2 Formen");
  await expect(page.getByTestId("gruppe-markierung")).toBeVisible();

  const vorher = await page.getByTestId("teil-mass").textContent();
  await page.getByTestId("gruppe-kopieren").click();
  await expect(page.locator(".formliste li")).toHaveCount(4);
  await expect(page.getByTestId("teil-mass")).not.toHaveText(vorher ?? "");

  await page.getByTestId("gruppe-spiegel-x").click();
  await expect(page.locator(".formliste li")).toHaveCount(4);
  await page.getByTestId("gruppe-loeschen").click();
  await expect(page.locator(".formliste li")).toHaveCount(2);
});

test("Seitenloch und Drehteil bedienen", async ({ page }) => {
  await oeffnen(page);
  await platte(page);
  await page.getByRole("button", { name: /E1 · Eigenes Teil/i }).click();
  await page.getByText("Erweiterte Bauteil-Einstellungen").click();
  await page.getByTestId("seitenloch-neu").click();
  await expect(page.getByTestId("seitenloch-0")).toBeVisible();
  await page.getByTestId("sl-art-0").selectOption("schlitz");
  await expect(page.getByTestId("sl-b-0")).toBeVisible();
  await page.getByTestId("sl-loeschen-0").click();
  await expect(page.getByTestId("seitenloch-0")).toHaveCount(0);

  await page.getByTestId("profil-knopf").click();
  await expect(page.getByTestId("profil-umriss")).toBeVisible();
  await expect(page.getByTestId("profil-r-0")).toBeVisible();
  await page.getByTestId("profil-entfernen").click();
  await expect(page.getByTestId("profil-umriss")).toHaveCount(0);
});

test("Export: Drehteil mit Text, Senkung und Seitenloch", async ({ page }) => {
  test.skip(!MIT_FREECAD, "FREECADCMD nicht gesetzt");
  await oeffnen(page);
  await page.getByText("Erweiterte Bauteil-Einstellungen").click();
  await page.getByTestId("profil-knopf").click();
  await page.getByTestId("seitenloch-neu").click();
  await page.getByTestId("sl-z-0").fill("5");
  await page.getByTestId("weiter-export").click();
  await page.getByTestId("erzeugen").click();
  await expect(page.getByTestId("export-erfolg")).toBeVisible({ timeout: 120000 });
});

test("3D-Ansicht zeigt die echte Geometrie beim Zeichnen", async ({ page }) => {
  test.skip(!MIT_FREECAD, "FREECADCMD nicht gesetzt");
  await oeffnen(page);
  await platte(page);
  const info = page.getByTestId("ansicht3d-info");
  await expect(info).toContainText("60 × 40 × 10 mm", { timeout: 60000 });
  // Eine Änderung rechnet neu: Teilhöhe 25
  await page.getByRole("button", { name: /E1 · Eigenes Teil/i }).click();
  await page.getByTestId("teil-hoehe").fill("25");
  await page.getByTestId("teil-hoehe").press("Tab");
  await expect(info).toContainText("× 25 mm", { timeout: 60000 });
  await expect(page.getByTestId("ansicht3d-buehne").locator("canvas")).toBeVisible();
  // Druckausrichtung: eine einfache Platte liegt wie gezeichnet am besten
  await page.getByTestId("ausrichtung").locator("summary").click();
  await expect(page.getByTestId("ausrichtung-kurz")).toContainText("gut");
  await expect(page.getByTestId("ausrichtung-0")).toContainText("wie gezeichnet");
  // Schnittebene: waagerecht in halber Höhe, die Position steht in Millimetern
  await page.getByTestId("schnitt-achse").selectOption("z");
  await expect(page.getByTestId("schnitt-mm")).toContainText("12.5 mm", { timeout: 15000 });
  await page.getByTestId("schnitt-umkehren").click();
  await page.getByTestId("schnitt-achse").selectOption("aus");
  await expect(page.getByTestId("schnitt-pos")).toHaveCount(0);
  // Die Messwerkzeuge liegen unterhalb der Bühne. Nach dem Aktivieren kann die
  // Bühne aus dem Fenster gescrollt sein: Locator-Klicks scrollen sie wieder ins Bild.
  await page.getByTestId("messen-an").click();
  const canvas = page.getByTestId("ansicht3d-buehne").locator("canvas");
  await canvas.scrollIntoViewIfNeeded();
  const buehne = (await canvas.boundingBox())!;
  const mx = buehne.width / 2;
  const my = buehne.height / 2;
  await canvas.click({ position: { x: mx - 15, y: my } });
  await expect(page.getByTestId("messen-info")).toContainText(/Punkt 1|Kantenlänge|Durchmesser/);
  await canvas.click({ position: { x: mx + 15, y: my } });
  await expect(page.getByTestId("messen-info")).toContainText(/Abstand|Winkel|Kantenlänge|Durchmesser|Flächenabstand/);
  await page.getByTestId("messen-loeschen").click();
  await page.getByTestId("messen-an").click();
  // Ungültige Eingabe (QA-001): das Feld wird markiert und erklärt den Fehler, die Geometrie
  // bleibt im letzten gültigen Zustand. Früher erreichte die 0 das Backend und die 3D-Ansicht meldete den Fehler.
  await page.getByTestId("teil-hoehe").fill("0");
  await page.getByTestId("teil-hoehe").press("Tab");
  await expect(page.getByTestId("teil-hoehe")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("muss größer als 0 sein")).toBeVisible();
  await expect(page.getByTestId("ansicht3d-fehler")).toHaveCount(0);
  await expect(info).toContainText("× 25 mm");
});

test("Wunschliste: Seite links und rechts", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("neue-schublade").click();
  await page.getByTestId("breite").fill("480");
  await page.getByTestId("tiefe").fill("420");
  await page.getByTestId("raster-berechnen").click();
  await page.getByRole("button", { name: "Boxen platzieren" }).click();
  await page.locator('[data-testid="wunschliste"] summary').click();
  await page.getByTestId("wunsch-besteckfach").fill("1");
  await page.getByTestId("wunsch-kabel").fill("1");
  await page.getByTestId("wunsch-seite-besteckfach").selectOption("rechts");
  await page.getByTestId("wunsch-seite-kabel").selectOption("links");
  await page.getByTestId("wunsch-rest").uncheck();
  await page.getByTestId("wuensche-platzieren").click();
  await expect(page.getByTestId("meldung")).toContainText("2 Boxen ergänzt");
  const boxen = page.locator(".box");
  await expect(boxen).toHaveCount(2);
  const lagen = await boxen.evaluateAll((els) => els.map((e) => ({ text: e.textContent ?? "", x: e.getBoundingClientRect().x })));
  const kabel = lagen.find((l) => l.text.includes("Kabel"))!;
  const fach = lagen.find((l) => l.text.includes("Besteck"))!;
  expect(kabel.x).toBeLessThan(fach.x);
});

test("Eine verspätete Planantwort überschreibt den neuen Stand nicht", async ({ page }) => {
  // Die erste „plane“-Antwort (leeres Teil, Fehler) kommt erst nach der zweiten an: der Knopf muss trotzdem frei werden
  let erste = true;
  await page.route("**/api", async (route) => {
    const anfrage = route.request().postDataJSON() as { cmd?: string };
    if (anfrage?.cmd === "plane" && erste) {
      erste = false;
      // Die Anfrage wird verzögert abgeschickt, ihre Antwort trifft also nach der zweiten ein
      await new Promise((warten) => setTimeout(warten, 2500));
      await route.continue();
      return;
    }
    await route.continue();
  });
  await oeffnen(page);
  await page.getByTestId("vorlage").selectOption("senkung");
  await page.getByTestId("weiter-export").click();
  await expect(page.getByTestId("erzeugen")).toBeEnabled({ timeout: 15000 });
  await page.waitForTimeout(3500); // die verspätete Antwort ist inzwischen da
  await expect(page.getByTestId("erzeugen")).toBeEnabled();
});

test("Schraubenloch voreinstellen und Schraubdom hinzufügen", async ({ page }) => {
  await oeffnen(page);
  await platte(page); // Platte 60 × 40 × 10 mm
  const blatt = page.getByTestId("zeichenblatt");

  // Dom: M3-Kernloch auf der Platte
  await page.getByRole("button", { name: /E1 · Eigenes Teil/i }).click();
  await page.getByText("Erweiterte Bauteil-Einstellungen").click();
  await page.getByTestId("dom-panel").locator("summary").click();
  await page.getByTestId("dom-zweck").selectOption("kern");
  await expect(page.getByTestId("dom-masse")).toContainText("Fußhöhe 10 mm");
  await expect(page.getByTestId("dom-masse")).toContainText("Außendurchmesser 5.8 mm");
  await page.getByTestId("dom-hinzu").click();
  await expect(page.locator(".formliste li")).toHaveCount(3);
  await expect(page.getByTestId("teil-mass")).toContainText("× 18 mm"); // 10 + 8

  // Das Loch des Doms ist gewählt: Schraube M4 mit Senkkopf voreinstellen
  await page.getByText("Erweiterte Einstellungen").click();
  await page.getByTestId("schrauben-panel").locator("summary").click();
  await page.getByTestId("schr-groesse").selectOption("M4");
  await expect(page.getByTestId("schr-info")).toContainText("4.6 mm"); // 4,5 + 0,1
  await page.getByTestId("schr-kopf").selectOption("senk");
  await page.getByTestId("schr-anwenden").click();
  await expect(page.getByTestId("senk-art")).toHaveValue("senkung");
  await expect(page.getByTestId("senk-d")).toHaveValue("9.3"); // 9 + 0,3
  // Wechsel auf Kernloch entfernt die Senkung wieder (sonst bliebe die Kopfsenkung im Teil)
  await page.getByTestId("schr-zweck").selectOption("kern");
  await page.getByTestId("schr-anwenden").click();
  await expect(page.getByTestId("senk-art")).toHaveValue("keine");
  await expect(blatt).toBeVisible();
});
