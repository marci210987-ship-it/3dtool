import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";

const FREECAD = process.env.FREECADCMD;

function schreibeAsciiStl(pfad: string) {
  const f = (a: number[], b: number[], c: number[]) =>
    `facet normal 0 0 0\nouter loop\nvertex ${a[0]} ${a[1]} ${a[2]}\nvertex ${b[0]} ${b[1]} ${b[2]}\nvertex ${c[0]} ${c[1]} ${c[2]}\nendloop\nendfacet\n`;
  const [x0, y0, z0, x1, y1, z1] = [0, 0, 0, 50, 30, 12];
  const text =
    "solid test\n" +
    f([x0, y0, z0], [x1, y1, z0], [x1, y0, z0]) + f([x0, y0, z0], [x0, y1, z0], [x1, y1, z0]) +
    f([x0, y0, z1], [x1, y0, z1], [x1, y1, z1]) + f([x0, y0, z1], [x1, y1, z1], [x0, y1, z1]) +
    f([x0, y0, z0], [x1, y0, z0], [x1, y0, z1]) + f([x0, y0, z0], [x1, y0, z1], [x0, y0, z1]) +
    f([x1, y0, z0], [x1, y1, z0], [x1, y1, z1]) + f([x1, y0, z0], [x1, y1, z1], [x1, y0, z1]) +
    f([x1, y1, z0], [x0, y1, z0], [x0, y1, z1]) + f([x1, y1, z0], [x0, y1, z1], [x1, y1, z1]) +
    f([x0, y1, z0], [x0, y0, z0], [x0, y0, z1]) + f([x0, y1, z0], [x0, y0, z1], [x0, y1, z1]) +
    "endsolid test\n";
  fs.writeFileSync(pfad, text, "utf-8");
}

function schreibeBinaerStl(pfad: string, b: number, t: number, h: number) {
  const tris = [
    [[0, 0, 0], [b, t, 0], [b, 0, 0]], [[0, 0, 0], [0, t, 0], [b, t, 0]],
    [[0, 0, h], [b, 0, h], [b, t, h]], [[0, 0, h], [b, t, h], [0, t, h]],
    [[0, 0, 0], [b, 0, 0], [b, 0, h]], [[0, 0, 0], [b, 0, h], [0, 0, h]],
    [[b, 0, 0], [b, t, 0], [b, t, h]], [[b, 0, 0], [b, t, h], [b, 0, h]],
    [[b, t, 0], [0, t, 0], [0, t, h]], [[b, t, 0], [0, t, h], [b, t, h]],
    [[0, t, 0], [0, 0, 0], [0, 0, h]], [[0, t, 0], [0, 0, h], [0, t, h]],
  ];
  const buf = Buffer.alloc(84 + tris.length * 50);
  buf.write("BinaerTestSTL", 0, "ascii");
  buf.writeUInt32LE(tris.length, 80);
  let off = 84;
  for (const [v0, v1, v2] of tris) {
    buf.writeFloatLE(v0[0], off + 12); buf.writeFloatLE(v0[1], off + 16); buf.writeFloatLE(v0[2], off + 20);
    buf.writeFloatLE(v1[0], off + 24); buf.writeFloatLE(v1[1], off + 28); buf.writeFloatLE(v1[2], off + 32);
    buf.writeFloatLE(v2[0], off + 36); buf.writeFloatLE(v2[1], off + 40); buf.writeFloatLE(v2[2], off + 44);
    off += 50;
  }
  fs.writeFileSync(pfad, buf);
}

test.describe("CAD Studio – STL-Import (ASCII & Binär)", () => {
  test("Importiert ASCII- und binäre STL-Dateien, skaliert, verschiebt und exportiert als druckbare STL", async ({ page }) => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cadstudio-stl-"));
    const asciiPfad = path.join(tmpDir, "halter_ascii.stl");
    const binPfad = path.join(tmpDir, "deckel_bin.stl");
    const kaputtPfad = path.join(tmpDir, "kaputt.stl");
    schreibeAsciiStl(asciiPfad);
    schreibeBinaerStl(binPfad, 30, 20, 8);
    fs.writeFileSync(kaputtPfad, "ungueltig", "utf-8");

    try {
      await page.setViewportSize({ width: 1600, height: 960 });
      await page.goto("/");
      await page.getByTestId("neues-bauteil").click();

      // Import-Bereich öffnen
      await page.locator("details summary", { hasText: /Import/i }).click();

      // Fehlerhafte STL ablehnen
      await page.getByTestId("import-stl-datei").setInputFiles(kaputtPfad);
      await expect(page.getByTestId("import-stl-fehler")).toBeVisible();

      // ASCII-STL importieren
      await page.getByTestId("import-stl-datei").setInputFiles(asciiPfad);
      await expect(page.getByTestId("import-stl-info")).toContainText("50 × 30 × 12 mm");
      await expect(page.getByTestId("teil-mass")).toContainText("50 × 30 × 12 mm");
      await expect(page.getByTestId("stl-skalierung")).toBeVisible();
      await expect(page.getByTestId("stl-baum-eintrag")).toBeVisible();
      await expect(page.getByTestId("stl-hinweis")).toBeVisible();
      await expect(page.getByTestId("werkzeug-rechteck")).toBeDisabled();
      await expect(page.getByTestId("werkzeug-verschieben")).toBeEnabled();

      // Skalieren, verschieben, drehen & duplizieren
      await page.getByTestId("stl-skala-x").fill("1.5");
      await page.getByTestId("teil-x").fill("10");
      await page.getByTestId("teil-drehung").fill("90");
      await page.getByTestId("teil-drehung").press("Enter");
      await expect(page.getByTestId("teil-mass")).toContainText("75 × 30 × 12 mm");

      await page.getByTestId("werkzeug-duplizieren").click();
      await expect(page.locator(".teileliste > ul > li")).toHaveCount(2);
      await page.getByTestId("rueckgaengig").click();
      await expect(page.locator(".teileliste > ul > li")).toHaveCount(1);

      // Binäre STL als zweites Modell importieren
      await page.getByTestId("import-stl-datei").setInputFiles(binPfad);
      await expect(page.getByTestId("import-stl-info")).toContainText("30 × 20 × 8 mm");
      await expect(page.locator(".teileliste > ul > li")).toHaveCount(2);

      if (FREECAD) {
        await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
        const buehne = page.getByTestId("ansicht3d-buehne");
        await expect(buehne).toHaveAttribute("data-netz-anzahl", "2");
        await expect(buehne).toHaveAttribute("data-sichtbare-mesh-teile", "2");
        const netzTeileRaw = await buehne.getAttribute("data-netz-teile");
        const netzTeile = JSON.parse(netzTeileRaw || "[]") as Array<{ min: number[]; max: number[] }>;
        expect(netzTeile).toHaveLength(2);
        for (const box of netzTeile) {
          expect(box.max[0] - box.min[0]).toBeGreaterThan(5);
          expect(box.max[1] - box.min[1]).toBeGreaterThan(5);
          expect(box.max[2] - box.min[2]).toBeGreaterThan(5);
        }
        await page.getByTestId("weiter-export").click();
        await page.getByTestId("erzeugen").click();
        await expect(page.getByText(/Alle Teile sind erzeugt/i)).toBeVisible({ timeout: 90000 });
        await expect(page.getByRole("link", { name: "STL" }).first()).toBeVisible();
        await expect(page.getByTestId("gesamt-3mf")).toBeVisible();
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test("importiertes STL-Mesh wird auch bei fehlgeschlagener Backend-Vorschau sichtbar gerendert", async ({ page }) => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cad-stl-fallback-"));
    const binPfad = path.join(tmpDir, "halterung.stl");
    schreibeBinaerStl(binPfad, 41.3, 80, 57);

    try {
      await page.route("**/api", async (route) => {
        const post = route.request().postData() || "";
        if (post.includes('"vorschau"')) {
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ ok: false, fehler: ["Simulierter Vorschau-Fehler"] }),
          });
          return;
        }
        await route.continue();
      });

      await page.setViewportSize({ width: 1600, height: 960 });
      await page.goto("/");
      await page.getByTestId("neues-bauteil").click();

      await page.locator("details summary", { hasText: /Import/i }).click();
      await page.getByTestId("import-stl-datei").setInputFiles(binPfad);
      await expect(page.getByTestId("import-stl-info")).toContainText(/41[.,]3 × 80 × 57 mm/);

      await expect(page.getByTestId("ansicht3d-status")).toHaveText("STL-Vorschau", { timeout: 15000 });
      const buehne = page.getByTestId("ansicht3d-buehne");
      await expect(buehne).toHaveAttribute("data-stl-vorschau-anzahl", "1");
      await expect(buehne).toHaveAttribute("data-sichtbare-mesh-teile", "1");

      // Verschieben, Drehen, Skalieren und Duplizieren auch im Three.js-Fallback prüfen
      await page.getByTestId("teil-x").fill("15");
      await page.getByTestId("teil-drehung").fill("45");
      await page.getByTestId("stl-skala-x").fill("1.2");
      await page.getByTestId("werkzeug-duplizieren").click();
      await expect(page.locator(".teileliste > ul > li")).toHaveCount(2);
      await expect(buehne).toHaveAttribute("data-stl-vorschau-anzahl", "2");
      await expect(buehne).toHaveAttribute("data-sichtbare-mesh-teile", "2");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
