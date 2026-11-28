import { expect, test } from "@playwright/test";

test.describe("Phase 10.1: Codex-Nachbesserungen und realer Organizer-Praxistest", () => {
  test("Werkzeugwechsel bereinigt Auswahl, 2 vs 2,0 Radiusvalidierung, Organizer 180->170 über UI-Bedingungsdialog & Export", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto("/");
    await page.getByTestId("neues-bauteil").click();
    await expect(page.getByTestId("zeichnen")).toBeVisible();

    // 1. Organizer-Grundformen über UI anlegen (144 x 180 x 50 mm, 2 mm Wandstärke, 5 Trennwände)
    // Form 0: Bodenplatte 144 x 180, z=0, h=2
    await page.getByTestId("gk-b").fill("144");
    await page.getByTestId("gk-t").fill("180");
    await page.getByTestId("gk-h").fill("2");
    await page.getByTestId("gk-hinzu").click();

    // Form 1: Vorderwand 144 x 2, z=2, h=48
    await page.getByTestId("gk-b").fill("144");
    await page.getByTestId("gk-t").fill("2");
    await page.getByTestId("gk-h").fill("48");
    await page.getByTestId("gk-hinzu").click();
    await page.getByTestId("form-z").fill("2");
    await page.getByTestId("form-z").press("Enter");

    // Form 2: Rückwand 144 x 2, z=2, h=48
    await page.getByTestId("gk-hinzu").click();
    await page.getByTestId("form-z").fill("2");
    await page.getByTestId("form-z").press("Enter");

    // Form 3: Linke Wand 2 x 180, z=2, h=48
    await page.getByTestId("gk-b").fill("2");
    await page.getByTestId("gk-t").fill("180");
    await page.getByTestId("gk-h").fill("48");
    await page.getByTestId("gk-hinzu").click();
    await page.getByTestId("form-z").fill("2");
    await page.getByTestId("form-z").press("Enter");

    // Form 4: Rechte Wand 2 x 180, z=2, h=48
    await page.getByTestId("gk-hinzu").click();
    await page.getByTestId("form-z").fill("2");
    await page.getByTestId("form-z").press("Enter");

    // Formen 5..9: 5 Trennwände 140 x 2, z=2, h=48
    await page.getByTestId("gk-b").fill("140");
    await page.getByTestId("gk-t").fill("2");
    await page.getByTestId("gk-h").fill("48");
    for (let i = 0; i < 5; i++) {
      await page.getByTestId("gk-hinzu").click();
      await page.getByTestId("form-z").fill("2");
      await page.getByTestId("form-z").press("Enter");
    }
    await expect(page.locator(".formliste li")).toHaveCount(10);

    // 2. Sämtliche Abhängigkeiten vollständig über den UI-Bedingungsdialog einrichten (Auswahl aufheben -> Bauteil-Einstellungen)
    await page.keyboard.press("Escape");
    await page.locator("summary", { hasText: "Erweiterte Bauteil-Einstellungen" }).click();
    await page.getByTestId("bed-quelle").selectOption("0");

    // Rückwand (2): Breite koppeln + Randabstand hinten (oben 0 mm)
    await page.getByTestId("bed-ziel").selectOption("2");
    await page.getByTestId("bed-art").selectOption("breite_gleich");
    await page.getByTestId("bed-dx").fill("0");
    await page.getByTestId("bed-hinzu").click();
    await page.getByTestId("bed-art").selectOption("randabstand");
    await page.getByTestId("bed-seite-x").selectOption("links");
    await page.getByTestId("bed-ax").fill("0");
    await page.getByTestId("bed-seite-y").selectOption("oben");
    await page.getByTestId("bed-ay").fill("0");
    await page.getByTestId("bed-hinzu").click();

    // Linke/Rechte Wand (3, 4): Tiefe koppeln + Rechte Wand rechts bündig
    for (const wIdx of ["3", "4"]) {
      await page.getByTestId("bed-ziel").selectOption(wIdx);
      await page.getByTestId("bed-art").selectOption("tiefe_gleich");
      await page.getByTestId("bed-dy").fill("0");
      await page.getByTestId("bed-hinzu").click();
    }
    await page.getByTestId("bed-ziel").selectOption("4");
    await page.getByTestId("bed-art").selectOption("randabstand");
    await page.getByTestId("bed-seite-x").selectOption("rechts");
    await page.getByTestId("bed-ax").fill("0");
    await page.getByTestId("bed-seite-y").selectOption("unten");
    await page.getByTestId("bed-ay").fill("0");
    await page.getByTestId("bed-hinzu").click();

    // 5 Trennwände (5..9): Breite koppeln (-4 mm) + Gleichmäßig verteilen Y (index 1..5, anzahl 5, rand 2 mm)
    for (let i = 1; i <= 5; i++) {
      const fIdx = String(4 + i);
      await page.getByTestId("bed-ziel").selectOption(fIdx);
      await page.getByTestId("bed-art").selectOption("breite_gleich");
      await page.getByTestId("bed-dx").fill("-4");
      await page.getByTestId("bed-hinzu").click();
      await page.getByTestId("bed-art").selectOption("verteilt_y");
      await page.getByTestId("bed-index").fill(String(i));
      await page.getByTestId("bed-anzahl").fill("5");
      await page.getByTestId("bed-rand").fill("2");
      await page.getByTestId("bed-hinzu").click();
    }

    // 3. Bodenplatte (Form 0) von 180 mm auf 170 mm verkürzen -> Rückwand bei Y=168, Trennwände bei 28, 56, 84, 112, 140
    await page.getByTestId("historie-form-0").click();
    await page.getByLabel("Tiefe (mm)").fill("170");
    await page.getByLabel("Tiefe (mm)").press("Enter");
    await expect(page.getByTestId("teil-mass")).toContainText("144 × 170 × 50 mm");

    await page.getByTestId("historie-form-2").click();
    await expect(page.getByTestId("form-y")).toHaveValue("168");
    await page.getByTestId("historie-form-5").click();
    await expect(page.getByTestId("form-y")).toHaveValue("28");
    await page.getByTestId("historie-form-9").click();
    await expect(page.getByTestId("form-y")).toHaveValue("140");

    // 4. Werkzeugwechsel Verschieben -> Kanten: alte blaue Auswahlmarkierung muss verschwinden!
    await page.getByTestId("werkzeug-verschieben").click();
    await page.getByTestId("werkzeug-kante_bearbeiten").click();
    const buehne = page.locator(".buehne").first();
    await expect(buehne).not.toHaveAttribute("data-auswahl-box", /.+/);

    // 5. Kante wählen und 2 vs 2,0 Validierung prüfen + Export
    await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 30000 });
    await page.getByTestId("ansichten-wuerfel").locator(".viewcube-front").click();
    const canvas = page.getByTestId("ansicht3d-buehne").locator("canvas");
    const anzahl = page.getByTestId("kanten-auswahl-anzahl");
    await expect(anzahl).toHaveText("0 Kanten gewählt");
    const box = await canvas.boundingBox();
    if (!box) throw new Error("3D-Canvas ist nicht sichtbar");
    // In der Vorderansicht entlang der Vorderwand von oben nach innen klicken.
    // Der Modellmittelpunkt kann zwischen Kanten liegen oder von Maßlabels verdeckt sein.
    for (const anteil of [0.32, 0.34, 0.36, 0.38, 0.40, 0.42, 0.58, 0.60, 0.62, 0.64, 0.66, 0.68]) {
      await page.mouse.click(box.x + box.width * 0.44, box.y + box.height * anteil);
      if ((await anzahl.textContent()) !== "0 Kanten gewählt") break;
    }
    await expect(anzahl).toHaveText("1 Kante gewählt");

    if (process.env.FREECADCMD) {
      await page.getByTestId("kanten-wert").fill("0.8");
      await expect(page.getByTestId("kanten-bestaetigen")).toBeEnabled({ timeout: 30000 });
      await page.getByTestId("kanten-wert").fill("0,80");
      await expect(page.getByTestId("kanten-bestaetigen")).toBeEnabled();
      await page.getByTestId("kanten-bestaetigen").click();
      await expect(page.getByTestId("historie-kante-0")).toContainText("Verrundung 1 (0.8 mm");

      await page.getByTestId("weiter-export").click();
      await page.getByTestId("erzeugen").click();
      await expect(page.getByTestId("export-erfolg")).toBeVisible({ timeout: 90000 });
      await expect(page.locator(".dateien a", { hasText: "STL" }).first()).toBeVisible();
      await expect(page.locator(".dateien a", { hasText: "3MF" }).first()).toBeVisible();
      await expect(page.locator(".dateien a", { hasText: "STEP" }).first()).toBeVisible();
    }

    expect(errors).toEqual([]);
  });
});
