import { expect, test } from "@playwright/test";

// Projektwechsel und Neuladen bestätigen den Schutz ungespeicherter Änderungen.
test.beforeEach(async ({ page }) => { page.on("dialog", (dialog) => dialog.accept()); });

test("Elektronikgehäuse: Wand ablehnen und zurück zur Schublade", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("in Vorbereitung")).toHaveCount(0);
  await page.getByRole("button", { name: /Elektronikgehäuse/ }).click();
  await expect(page.locator(".app")).toHaveAttribute("data-modus", "gehaeuse");
  await expect(page.getByTestId("feld-innen_b_mm")).toBeVisible();
  await expect(page.getByTestId("gehaeuse-mass")).toContainText("mm");
  await expect(page.getByTestId("vorschau-art")).toContainText("Vereinfachte Vorschau");
  await expect(page.getByTestId("feld-innen_b_mm")).not.toHaveValue("");

  await page.getByTestId("feld-wand_mm").fill("0.4");
  await expect(page.getByTestId("gehaeuse-fehler")).toContainText("außerhalb");
  await expect(page.getByTestId("gehaeuse-erzeugen")).toBeDisabled();
  await page.getByTestId("feld-wand_mm").fill("1.6");
  await expect(page.getByTestId("gehaeuse-fehler")).toHaveCount(0);

  await page.locator("header .marke").click();
  await page.getByTestId("neue-schublade").click();
  await expect(page.locator(".app")).toHaveAttribute("data-modus", "schublade");
});

test("Elektronikgehäuse: eine verspätete Vorlagenantwort setzt Eingaben nicht zurück", async ({ page }) => {
  // Die zweite „gehaeuse_vorlagen“-Antwort (der Entwicklungsmodus ruft doppelt ab) kommt erst nach der Eingabe an
  let zaehler = 0;
  await page.route("**/api", async (route) => {
    const anfrage = route.request().postDataJSON() as { cmd?: string };
    if (anfrage?.cmd === "gehaeuse_vorlagen") {
      zaehler += 1;
      if (zaehler === 2) {
        // Verzögert abgeschickt: die Antwort trifft nach der Eingabe ein
        await new Promise((warten) => setTimeout(warten, 3000));
        await route.continue();
        return;
      }
    }
    await route.continue();
  });
  await page.goto("/");
  await page.getByRole("button", { name: /Elektronikgehäuse/ }).click();
  await expect(page.getByTestId("feld-wand_mm")).toBeVisible();
  // Erst die erste Vorlage abwarten. Sonst ersetzt sie die Eingabe, weil der Innenraum noch leer ist.
  await expect(page.getByTestId("feld-innen_b_mm")).not.toHaveValue("");
  await page.getByTestId("feld-wand_mm").fill("0.4");
  await expect(page.getByTestId("gehaeuse-fehler")).toContainText("außerhalb");
  await page.waitForTimeout(3500);
  await expect(page.getByTestId("feld-wand_mm")).toHaveValue("0.4");
  await expect(page.getByTestId("gehaeuse-fehler")).toContainText("außerhalb");
});
