import { expect, test } from "@playwright/test";

test.describe("Phase 4B: 3D-Ziehgriffe und Live-Größenänderung", () => {
  test("zeigt 3 Griffe am Quader, versteckt sie bei Spezialwerkzeugen und erlaubt Live-Ziehen ohne Kameradrehung", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto("/");
    await page.getByTestId("neues-bauteil").click();
    await expect(page.getByTestId("zeichnen")).toBeVisible();

    // Quader 40 x 25 x 10 mm anlegen
    await page.getByTestId("gk-b").fill("40");
    await page.getByTestId("gk-t").fill("25");
    await page.getByTestId("gk-h").fill("10");
    await page.getByTestId("gk-hinzu").click();

    const buehne = page.getByTestId("ansicht3d-buehne");
    await expect(buehne).toHaveAttribute("data-form-handles", "3");

    const mass = page.getByTestId("teil-mass");
    const redo = page.getByTestId("wiederholen");
    await page.getByTestId("dim3d-breite").click();
    const eingabe = page.getByTestId("dim3d-eingabe");
    await eingabe.fill("50");
    await eingabe.press("Enter");
    await page.getByTestId("rueckgaengig").click();
    await expect(mass).toContainText("40 × 25 × 10 mm");
    await expect(redo).toBeEnabled();

    const breiteGriffZiehen = async () => {
      if (process.env.FREECADCMD) {
        await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell");
      }
      await page.getByTestId("einpassen-auswahl").click();
      const griff = await buehne.locator("canvas").evaluate((canvas) => {
        if (!(canvas instanceof HTMLCanvasElement)) return null;
        const r = canvas.getBoundingClientRect();
        const istBreitengriff = (x: number, y: number) => {
          if (document.elementFromPoint(x, y) !== canvas) return false;
          canvas.title = "";
          canvas.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: x, clientY: y }));
          return canvas.title.startsWith("Breite ziehen");
        };
        const treffer: { x: number; y: number }[] = [];
        for (let y = Math.ceil(r.top) + 5; y < r.bottom - 5; y += 5) {
          for (let x = Math.ceil(r.left) + 5; x < r.right - 5; x += 5) {
            if (istBreitengriff(x, y)) treffer.push({ x, y });
          }
        }
        return treffer[Math.floor(treffer.length / 2)] ?? null;
      });
      if (!griff) throw new Error("Breitengriff nicht erreichbar");
      await page.mouse.move(griff.x, griff.y);
      await page.mouse.down();
      await page.mouse.move(griff.x + 55, griff.y + 10, { steps: 6 });
      await expect(mass).not.toContainText("40 × 25 × 10 mm");
      return griff;
    };

    await breiteGriffZiehen();
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect(mass).toContainText("40 × 25 × 10 mm");
    await expect(redo).toBeEnabled();

    const griff = await breiteGriffZiehen();
    await page.keyboard.press("g");
    await expect(page.getByTestId("werkzeug-verschieben")).toHaveClass(/aktiv/);
    await page.mouse.move(griff.x + 75, griff.y + 13, { steps: 3 });
    await page.mouse.up();
    await expect(mass).toContainText("40 × 25 × 10 mm");
    await redo.click();
    await expect(mass).toContainText("50 × 25 × 10 mm");
    await page.getByTestId("werkzeug-wahl").click();
    await page.getByTestId("rueckgaengig").click();
    await expect(mass).toContainText("40 × 25 × 10 mm");
    await breiteGriffZiehen();
    await page.mouse.up();
    await expect(redo).toBeDisabled();
    await page.getByTestId("rueckgaengig").click();
    await expect(mass).toContainText("40 × 25 × 10 mm");

    // Spezialwerkzeuge blenden Griffe aus
    await page.getByTestId("werkzeug-verschieben").click();
    await expect(buehne).toHaveAttribute("data-form-handles", "0");
    await page.getByTestId("werkzeug-bohrung").click();
    await expect(buehne).toHaveAttribute("data-form-handles", "0");
    await page.getByTestId("werkzeug-wahl").click();
    await expect(buehne).toHaveAttribute("data-form-handles", "3");

    // Zylinder zeigt 2 Griffe (Durchmesser + Höhe)
    await page.getByTestId("teil-neu").click();
    await page.getByTestId("gk-art").selectOption("zylinder");
    await page.getByTestId("gk-d").fill("30");
    await page.getByTestId("gk-h").fill("15");
    await page.getByTestId("gk-hinzu").click();
    await expect(buehne).toHaveAttribute("data-form-handles", "2");

    expect(errors).toEqual([]);
  });
});
