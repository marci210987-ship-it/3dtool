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

      await page.getByTestId("messen-an").click();
      const messInfo = page.getByTestId("messen-info");
      await messInfo.evaluate((el) => el.scrollIntoView({ block: "start" }));
      const canvas = buehne.locator("canvas");
      const groesse = (await canvas.boundingBox())!;
      await canvas.click({ position: { x: groesse.width / 2 - 15, y: groesse.height / 2 } });
      await expect(messInfo).toContainText(/Punkt 1|Kantenlänge|Durchmesser/);
      await page.getByTestId("messen-fertig").click();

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

  test("STL-Bereich bearbeiten: Schenkel gezielt um +6 mm verbreitern, Undo und Export", async ({ page }) => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cad-stl-bereich-"));
    const uPfad = path.join(tmpDir, "u_halter.stl");
    const quad = (a: number[], b: number[], c: number[], d: number[]) => [
      [a, b, c],
      [a, c, d],
    ];
    // Sauberes, geschlossenes Einzel-Mesh in U-Form (ohne innenliegende Trennflächen)
    const H = 20;
    const boden = (x0: number, y0: number, x1: number, y1: number) =>
      quad([x0, y0, 0], [x0, y1, 0], [x1, y1, 0], [x1, y0, 0]);
    const deckel = (x0: number, y0: number, x1: number, y1: number) =>
      quad([x0, y0, H], [x1, y0, H], [x1, y1, H], [x0, y1, H]);
    const wand = (p0: number[], p1: number[]) =>
      quad([p0[0], p0[1], 0], [p1[0], p1[1], 0], [p1[0], p1[1], H], [p0[0], p0[1], H]);
    const kontur = [
      [0, 0], [10, 0], [30, 0], [40, 0], [40, 10], [40, 50], [30, 50], [30, 10], [10, 10], [10, 50], [0, 50], [0, 10],
    ];
    const tris = [
      ...boden(0, 0, 10, 10),
      ...boden(10, 0, 30, 10),
      ...boden(30, 0, 40, 10),
      ...boden(0, 10, 10, 50),
      ...boden(30, 10, 40, 50),
      ...deckel(0, 0, 10, 10),
      ...deckel(10, 0, 30, 10),
      ...deckel(30, 0, 40, 10),
      ...deckel(0, 10, 10, 50),
      ...deckel(30, 10, 40, 50),
      ...kontur.flatMap((p, i) => wand(p, kontur[(i + 1) % kontur.length])),
    ];
    const buf = Buffer.alloc(84 + tris.length * 50);
    buf.write("U-Halter", 0, "ascii");
    buf.writeUInt32LE(tris.length, 80);
    let off = 84;
    for (const [v0, v1, v2] of tris) {
      buf.writeFloatLE(v0[0], off + 12); buf.writeFloatLE(v0[1], off + 16); buf.writeFloatLE(v0[2], off + 20);
      buf.writeFloatLE(v1[0], off + 24); buf.writeFloatLE(v1[1], off + 28); buf.writeFloatLE(v1[2], off + 32);
      buf.writeFloatLE(v2[0], off + 36); buf.writeFloatLE(v2[1], off + 40); buf.writeFloatLE(v2[2], off + 44);
      off += 50;
    }
    fs.writeFileSync(uPfad, buf);

    try {
      await page.setViewportSize({ width: 1600, height: 960 });
      await page.goto("/");
      await page.getByTestId("neues-bauteil").click();

      await page.locator("details summary", { hasText: /Import/i }).click();
      await page.getByTestId("import-stl-datei").setInputFiles(uPfad);
      await expect(page.getByTestId("teil-mass")).toContainText("40 × 50 × 20 mm");

      await page.getByTestId("stl-bereich-toggle").click();
      await expect(page.getByTestId("ansicht3d-stl-bereich-modus")).toBeVisible();
      await expect(page.getByTestId("stl-bereich-panel")).toBeVisible();
      await expect(page.getByTestId("stl-bereich-vorschau")).toBeVisible();

      // Verlassen über Beenden, Abbrechen, Esc und Werkzeugwechsel ohne Modelländerung
      await page.getByTestId("stl-bereich-beenden").click();
      await expect(page.getByTestId("stl-bereich-panel")).toBeHidden();
      await expect(page.getByTestId("teil-mass")).toContainText("40 × 50 × 20 mm");

      await page.getByTestId("werkzeug-stl_bereich").click();
      await page.getByTestId("stl-bereich-abbrechen").click();
      await expect(page.getByTestId("stl-bereich-panel")).toBeHidden();

      await page.getByTestId("werkzeug-stl_bereich").click();
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("stl-bereich-panel")).toBeHidden();

      await page.getByTestId("werkzeug-stl_bereich").click();
      await page.getByTestId("werkzeug-verschieben").click();
      await expect(page.getByTestId("stl-bereich-panel")).toBeHidden();
      await expect(page.getByTestId("teil-mass")).toContainText("40 × 50 × 20 mm");

      // Bereich bearbeiten: Erweiterte Einstellungen öffnen, Vorschau prüfen, Übernehmen & Beenden
      await page.getByTestId("werkzeug-stl_bereich").click();
      await page.locator('[data-testid="stl-bereich-erweitert"] > summary').click();
      await page.getByTestId("stl-bereich-x0").fill("30");
      await page.getByTestId("stl-bereich-x1").fill("40");
      await page.getByTestId("stl-bereich-y0").fill("10");
      await page.getByTestId("stl-bereich-y1").fill("50");
      await page.getByTestId("stl-bereich-delta").fill("6");
      await expect(page.getByTestId("stl-bereich-vorschau")).toContainText("46 × 50 × 20 mm");
      await page.getByTestId("stl-bereich-anwenden").click();
      await page.getByTestId("stl-bereich-beenden").click();

      await expect(page.getByTestId("teil-mass")).toContainText("46 × 50 × 20 mm");

      // Undo stellt ursprüngliche Abmessung wieder her
      await page.getByTestId("rueckgaengig").click();
      await expect(page.getByTestId("teil-mass")).toContainText("40 × 50 × 20 mm");
      await page.getByTestId("wiederholen").click();
      await expect(page.getByTestId("teil-mass")).toContainText("46 × 50 × 20 mm");

      if (FREECAD) {
        await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
        await page.getByTestId("weiter-export").click();
        await expect(page.getByTestId("erzeugen")).toBeEnabled({ timeout: 15000 });
        await page.getByTestId("erzeugen").click();
        await expect(page.getByText(/Alle Teile sind erzeugt/i)).toBeVisible({ timeout: 90000 });

        // Exportierte STL-Datei erneut laden und geänderte Abmessungen (46 × 50 × 20 mm) prüfen
        const stlHref = await page.getByRole("link", { name: "STL" }).first().getAttribute("href");
        expect(stlHref).toBeTruthy();
        const stlResp = await page.request.get(stlHref!);
        expect(stlResp.ok()).toBeTruthy();
        const stlBytes = await stlResp.body();
        expect(stlBytes.byteLength).toBeGreaterThan(84);
        const triCount = stlBytes.readUInt32LE(80);
        expect(triCount).toBeGreaterThan(12);
        let minX = Infinity, minY = Infinity, minZ = Infinity;
        let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
        for (let i = 0; i < triCount; i++) {
          const base = 84 + i * 50;
          for (let v = 0; v < 3; v++) {
            const x = stlBytes.readFloatLE(base + 12 + v * 12);
            const y = stlBytes.readFloatLE(base + 16 + v * 12);
            const z = stlBytes.readFloatLE(base + 20 + v * 12);
            if (x < minX) minX = x; if (x > maxX) maxX = x;
            if (y < minY) minY = y; if (y > maxY) maxY = y;
            if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
          }
        }
        expect(maxX - minX).toBeCloseTo(46, 1);
        expect(maxY - minY).toBeCloseTo(50, 1);
        expect(maxZ - minZ).toBeCloseTo(20, 1);
        await expect(page.getByRole("link", { name: "3MF" }).first()).toBeVisible();
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test("STL-Bereichsauswahl auf gegenüberliegenden Seiten einer U-Halterung (Klick auf linke vs. rechte Wand)", async ({ page }) => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cad-stl-seiten-"));
    const uPfad = path.join(tmpDir, "u_halter_seiten.stl");
    const quad = (a: number[], b: number[], c: number[], d: number[]) => [
      [a, b, c],
      [a, c, d],
    ];
    const H = 20;
    const boden = (x0: number, y0: number, x1: number, y1: number) =>
      quad([x0, y0, 0], [x0, y1, 0], [x1, y1, 0], [x1, y0, 0]);
    const deckel = (x0: number, y0: number, x1: number, y1: number) =>
      quad([x0, y0, H], [x1, y0, H], [x1, y1, H], [x0, y1, H]);
    const wand = (p0: number[], p1: number[]) =>
      quad([p0[0], p0[1], 0], [p1[0], p1[1], 0], [p1[0], p1[1], H], [p0[0], p0[1], H]);
    const kontur = [
      [0, 0], [10, 0], [30, 0], [40, 0], [40, 10], [40, 50], [30, 50], [30, 10], [10, 10], [10, 50], [0, 50], [0, 10],
    ];
    const tris = [
      ...boden(0, 0, 10, 10),
      ...boden(10, 0, 30, 10),
      ...boden(30, 0, 40, 10),
      ...boden(0, 10, 10, 50),
      ...boden(30, 10, 40, 50),
      ...deckel(0, 0, 10, 10),
      ...deckel(10, 0, 30, 10),
      ...deckel(30, 0, 40, 10),
      ...deckel(0, 10, 10, 50),
      ...deckel(30, 10, 40, 50),
      ...kontur.flatMap((p, i) => wand(p, kontur[(i + 1) % kontur.length])),
    ];
    const buf = Buffer.alloc(84 + tris.length * 50);
    buf.write("U-Halter-Seiten", 0, "ascii");
    buf.writeUInt32LE(tris.length, 80);
    let off = 84;
    for (const [v0, v1, v2] of tris) {
      buf.writeFloatLE(v0[0], off + 12); buf.writeFloatLE(v0[1], off + 16); buf.writeFloatLE(v0[2], off + 20);
      buf.writeFloatLE(v1[0], off + 24); buf.writeFloatLE(v1[1], off + 28); buf.writeFloatLE(v1[2], off + 32);
      buf.writeFloatLE(v2[0], off + 36); buf.writeFloatLE(v2[1], off + 40); buf.writeFloatLE(v2[2], off + 44);
      off += 50;
    }
    fs.writeFileSync(uPfad, buf);

    try {
      await page.setViewportSize({ width: 1600, height: 960 });
      await page.goto("/");
      await page.getByTestId("neues-bauteil").click();
      await page.locator("details summary", { hasText: /Import/i }).click();
      await page.getByTestId("import-stl-datei").setInputFiles(uPfad);
      await expect(page.getByTestId("teil-mass")).toContainText("40 × 50 × 20 mm");

      await page.getByTestId("werkzeug-stl_bereich").click();
      const buehne = page.getByTestId("ansicht3d-buehne");
      const box = await buehne.boundingBox();
      expect(box).toBeTruthy();

      // 1. Linke Außenwand aus linker Perspektive anklicken -> -X-Richtung & Box bleibt auf linkem Schenkel
      await page.getByTitle("Ansicht von links").click();
      await page.mouse.click(box!.x + box!.width * 0.5, box!.y + box!.height * 0.5);
      await expect(page.getByTestId("stl-bereich-richtung")).toHaveValue("-x");
      const linksBox = JSON.parse((await buehne.getAttribute("data-stl-bereich-box")) || "{}");
      expect(linksBox.min[0]).toBeLessThanOrEqual(1);
      expect(linksBox.max[0]).toBeLessThanOrEqual(11);

      // 2. Rechte Außenwand aus rechter Perspektive anklicken -> +X-Richtung & Box bleibt auf rechtem Schenkel
      await page.locator('[data-testid="ansichten-wuerfel"] .viewcube-right').click();
      await page.mouse.click(box!.x + box!.width * 0.5, box!.y + box!.height * 0.5);
      await expect(page.getByTestId("stl-bereich-richtung")).toHaveValue("+x");
      const rechtsBox = JSON.parse((await buehne.getAttribute("data-stl-bereich-box")) || "{}");
      expect(rechtsBox.min[0]).toBeGreaterThanOrEqual(29);
      expect(rechtsBox.max[0]).toBeGreaterThanOrEqual(39);

      // 3. Linken Schenkel erneut anklicken und um 4 mm in -X verbreitern
      await page.getByTitle("Ansicht von links").click();
      await page.mouse.click(box!.x + box!.width * 0.5, box!.y + box!.height * 0.5);
      await expect(page.getByTestId("stl-bereich-richtung")).toHaveValue("-x");
      await page.getByTestId("stl-bereich-delta").fill("4");
      await page.getByTestId("stl-bereich-anwenden").click();
      await page.getByTestId("stl-bereich-beenden").click();
      await expect(page.getByTestId("teil-mass")).toContainText("44 × 50 × 20 mm");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test("Schmaler senkrechter Steg an U-Halterung: Präzise Auswahl (2 Punkte) und gezielte Verbreiterung", async ({ page }) => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cad-stl-steg-"));
    const stegPfad = path.join(tmpDir, "u_mit_steg.stl");
    const boxTris = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => [
      [[x0, y0, z0], [x1, y1, z0], [x1, y0, z0]], [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0]],
      [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1]], [[x0, y0, z1], [x1, y1, z1], [x0, y1, z1]],
      [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1]], [[x0, y0, z0], [x1, y0, z1], [x0, y0, z1]],
      [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [[x1, y0, z0], [x1, y1, z1], [x1, y0, z1]],
      [[x1, y1, z0], [x0, y1, z0], [x0, y1, z1]], [[x1, y1, z0], [x0, y1, z1], [x1, y1, z1]],
      [[x0, y1, z0], [x0, y0, z0], [x0, y0, z1]], [[x0, y1, z0], [x0, y0, z1], [x0, y1, z1]],
    ];
    const tris = [
      ...boxTris(0, 0, 0, 40, 10, 20),
      ...boxTris(0, 10, 0, 10, 50, 20),
      ...boxTris(30, 10, 0, 40, 50, 20),
      // Schmaler senkrechter Steg (3 mm dick, 4 mm breit, 14 mm hoch)
      ...boxTris(40, 24, 6, 43, 28, 20),
    ];
    const buf = Buffer.alloc(84 + tris.length * 50);
    buf.write("U-Steg", 0, "ascii");
    buf.writeUInt32LE(tris.length, 80);
    let off = 84;
    for (const [v0, v1, v2] of tris) {
      buf.writeFloatLE(v0[0], off + 12); buf.writeFloatLE(v0[1], off + 16); buf.writeFloatLE(v0[2], off + 20);
      buf.writeFloatLE(v1[0], off + 24); buf.writeFloatLE(v1[1], off + 28); buf.writeFloatLE(v1[2], off + 32);
      buf.writeFloatLE(v2[0], off + 36); buf.writeFloatLE(v2[1], off + 40); buf.writeFloatLE(v2[2], off + 44);
      off += 50;
    }
    fs.writeFileSync(stegPfad, buf);

    try {
      await page.setViewportSize({ width: 1600, height: 960 });
      await page.goto("/");
      await page.getByTestId("neues-bauteil").click();
      await page.locator("details summary", { hasText: /Import/i }).click();
      await page.getByTestId("import-stl-datei").setInputFiles(stegPfad);
      await expect(page.getByTestId("teil-mass")).toContainText("43 × 50 × 20 mm");

      await page.getByTestId("werkzeug-stl_bereich").click();
      await expect(page.getByTestId("stl-modus-auswaehlen")).toBeVisible();
      await expect(page.getByTestId("stl-modus-strecken")).toBeVisible();

      const buehne = page.getByTestId("ansicht3d-buehne");
      const box = await buehne.boundingBox();
      expect(box).toBeTruthy();

      // 1-Klick auf den schmalen Steg wählt dessen Dreiecke direkt aus
      await page.locator('[data-testid="ansichten-wuerfel"] .viewcube-right').click();
      await page.mouse.click(box!.x + box!.width * 0.5, box!.y + box!.height * 0.46);
      const triAnzahl = Number(await buehne.getAttribute("data-stl-auswahl-dreiecke"));
      expect(triAnzahl).toBeGreaterThan(0);

      // Manuelles Hinzufügen / Entfernen einzelner Flächen prüfen
      await page.getByTestId("stl-auswahl-multi").click();
      await page.mouse.click(box!.x + box!.width * 0.5, box!.y + box!.height * 0.46);
      await expect(buehne).toHaveAttribute("data-stl-auswahl-dreiecke", "0");
      await page.mouse.click(box!.x + box!.width * 0.5, box!.y + box!.height * 0.46);
      expect(Number(await buehne.getAttribute("data-stl-auswahl-dreiecke"))).toBeGreaterThan(0);
      await page.getByTestId("stl-auswahl-multi").click();

      // Optional: Präzise Auswahl (2 Punkte) aus Erweiterten Einstellungen
      await page.locator('[data-testid="stl-bereich-erweitert"] > summary').click();
      await page.getByTestId("stl-bereich-praezise").click();
      await expect(page.getByTestId("stl-bereich-punkt1-info")).toContainText("ersten Eckpunkt");

      await page.mouse.click(box!.x + box!.width * 0.5, box!.y + box!.height * 0.45);
      await expect(page.getByTestId("stl-bereich-punkt1-info")).toContainText("zweiten Eckpunkt");
      await page.mouse.click(box!.x + box!.width * 0.52, box!.y + box!.height * 0.53);
      await expect(page.getByTestId("stl-bereich-punkt1-info")).toBeHidden();

      // In Strecken-Modus: Steg um +4 mm in +X verbreitern -> 47 × 50 × 20 mm
      await page.getByTestId("stl-modus-strecken").click();
      await page.getByTestId("stl-bereich-delta").fill("4");
      await expect(page.getByTestId("stl-bereich-vorschau")).toContainText("47 × 50 × 20 mm");
      await page.getByTestId("stl-bereich-anwenden").click();
      await page.getByTestId("stl-bereich-beenden").click();
      await expect(page.getByTestId("teil-mass")).toContainText("47 × 50 × 20 mm");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test("Phase 2.2 Teilschritt 1: Aufgesetzten Steg manuell verschieben, Undo/Redo und Export prüfen", async ({ page }) => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cad-stl-move-"));
    const movePfad = path.join(tmpDir, "halter_mit_steg.stl");
    const quad = (a: number[], b: number[], c: number[], d: number[]) => [
      [a, b, c],
      [a, c, d],
    ];
    // Geschlossenes Einzel-Mesh ohne T-Junctions: Basisplatte [0..40, 0..10, 0..4] mit Steg [30..34, 2..6, 4..18]
    const xs = [0, 30, 34, 40];
    const ys = [0, 2, 6, 10];
    const tris: number[][][] = [];
    for (let ix = 0; ix < xs.length - 1; ix++) {
      const x0 = xs[ix], x1 = xs[ix + 1];
      tris.push(...quad([x0, 0, 0], [x1, 0, 0], [x1, 0, 4], [x0, 0, 4]));
      tris.push(...quad([x1, 10, 0], [x0, 10, 0], [x0, 10, 4], [x1, 10, 4]));
      for (let iy = 0; iy < ys.length - 1; iy++) {
        const y0 = ys[iy], y1 = ys[iy + 1];
        tris.push(...quad([x0, y0, 0], [x0, y1, 0], [x1, y1, 0], [x1, y0, 0]));
        if (!(ix === 1 && iy === 1)) {
          tris.push(...quad([x0, y0, 4], [x1, y0, 4], [x1, y1, 4], [x0, y1, 4]));
        }
      }
    }
    for (let iy = 0; iy < ys.length - 1; iy++) {
      const y0 = ys[iy], y1 = ys[iy + 1];
      tris.push(...quad([40, y0, 0], [40, y1, 0], [40, y1, 4], [40, y0, 4]));
      tris.push(...quad([0, y1, 0], [0, y0, 0], [0, y0, 4], [0, y1, 4]));
    }
    tris.push(
      ...quad([30, 2, 4], [34, 2, 4], [34, 2, 18], [30, 2, 18]),
      ...quad([34, 2, 4], [34, 6, 4], [34, 6, 18], [34, 2, 18]),
      ...quad([34, 6, 4], [30, 6, 4], [30, 6, 18], [34, 6, 18]),
      ...quad([30, 6, 4], [30, 2, 4], [30, 2, 18], [30, 6, 18]),
      ...quad([30, 2, 18], [34, 2, 18], [34, 6, 18], [30, 6, 18]),
    );
    const buf = Buffer.alloc(84 + tris.length * 50);
    buf.write("Halter-Steg", 0, "ascii");
    buf.writeUInt32LE(tris.length, 80);
    let off = 84;
    for (const [v0, v1, v2] of tris) {
      buf.writeFloatLE(v0[0], off + 12); buf.writeFloatLE(v0[1], off + 16); buf.writeFloatLE(v0[2], off + 20);
      buf.writeFloatLE(v1[0], off + 24); buf.writeFloatLE(v1[1], off + 28); buf.writeFloatLE(v1[2], off + 32);
      buf.writeFloatLE(v2[0], off + 36); buf.writeFloatLE(v2[1], off + 40); buf.writeFloatLE(v2[2], off + 44);
      off += 50;
    }
    fs.writeFileSync(movePfad, buf);

    try {
      await page.setViewportSize({ width: 1600, height: 960 });
      await page.goto("/");
      await page.getByTestId("neues-bauteil").click();
      await page.locator("details summary", { hasText: /Import/i }).click();
      await page.getByTestId("import-stl-datei").setInputFiles(movePfad);
      await expect(page.getByTestId("teil-mass")).toContainText("40 × 10 × 18 mm");

      await page.getByTestId("werkzeug-stl_bereich").click();
      await expect(page.getByTestId("stl-modus-verschieben")).toBeVisible();
      const buehne = page.getByTestId("ansicht3d-buehne");
      const bBox = await buehne.boundingBox();
      expect(bBox).toBeTruthy();

      // Steg-Box [30..34, 2..6, 4..18] über Erweiterte Einstellungen präzise festlegen
      await page.locator('[data-testid="stl-bereich-erweitert"] > summary').click();
      await page.getByTestId("stl-bereich-x0").fill("30");
      await page.getByTestId("stl-bereich-x1").fill("34");
      await page.getByTestId("stl-bereich-y0").fill("2");
      await page.getByTestId("stl-bereich-y1").fill("6");
      await page.getByTestId("stl-bereich-z0").fill("4");
      await page.getByTestId("stl-bereich-z1").fill("18");

      // In Modus "3. Verschieben" wechseln und +6 mm nach Rechts (+X) verschieben (bündig an X=40)
      await page.getByTestId("stl-modus-verschieben").click();
      await page.getByTestId("stl-verschieben-richtung").selectOption("+x");
      await page.getByTestId("stl-verschieben-delta").fill("6");
      await expect(page.getByTestId("stl-bereich-vorschau")).toContainText("6 mm");
      await expect(page.getByTestId("stl-bereich-vorschau")).toContainText("nach Rechts");
      await expect(page.getByTestId("stl-bereich-vorschau")).toContainText("Abmessungen bleiben unverändert");

      await page.getByTestId("stl-bereich-anwenden").click();
      await expect(page.getByTestId("stl-bereich-fehler")).toBeHidden();
      expect(JSON.parse((await buehne.getAttribute("data-stl-bereich-box")) || "{}").min[0]).toBeCloseTo(36, 1);

      // Anschließend nach Links (-X) mit positivem Abstand 2 mm verschieben -> X=[34..38]
      await page.getByTestId("stl-verschieben-richtung").selectOption("-x");
      await page.getByTestId("stl-verschieben-delta").fill("2");
      await page.getByTestId("stl-bereich-anwenden").click();
      await expect(page.getByTestId("stl-bereich-fehler")).toBeHidden();
      expect(JSON.parse((await buehne.getAttribute("data-stl-bereich-box")) || "{}").min[0]).toBeCloseTo(34, 1);

      // Danach in Modus "4. Ausrichten" wechseln und über rechte Seitenwand bündig (0 mm) an X=40 ausrichten
      await page.getByTestId("stl-modus-ausrichten").click();
      await expect(page.getByTestId("stl-ausrichten-buendig")).toBeChecked();
      await page.locator('[data-testid="ansichten-wuerfel"] .viewcube-right').click();
      await page.mouse.click(bBox!.x + bBox!.width * 0.5, bBox!.y + bBox!.height * 0.74);
      await expect(page.getByTestId("stl-ausrichten-ziel-info")).toContainText("Rechte Außenkante");
      await page.getByTestId("stl-bereich-anwenden").click();
      await expect(page.getByTestId("stl-bereich-fehler")).toBeHidden();
      expect(JSON.parse((await buehne.getAttribute("data-stl-bereich-box")) || "{}").min[0]).toBeCloseTo(36, 1);

      // Mit Esc Modus sauber beenden
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("stl-bereich-panel")).toBeHidden();
      await expect(page.getByTestId("teil-mass")).toContainText("40 × 10 × 18 mm");

      // Undo & Redo prüfen
      await page.getByTestId("rueckgaengig").click();
      await page.getByTestId("wiederholen").click();

      if (FREECAD) {
        await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
        await page.getByTestId("weiter-export").click();
        await expect(page.getByTestId("erzeugen")).toBeEnabled({ timeout: 15000 });
        await page.getByTestId("erzeugen").click();
        await expect(page.getByText(/Alle Teile sind erzeugt/i)).toBeVisible({ timeout: 90000 });

        const stlHref = await page.getByRole("link", { name: "STL" }).first().getAttribute("href");
        expect(stlHref).toBeTruthy();
        const stlResp = await page.request.get(stlHref!);
        expect(stlResp.ok()).toBeTruthy();
        const stlBytes = await stlResp.body();
        const triCount = stlBytes.readUInt32LE(80);
        let stegMinX = Infinity;
        let stegMaxX = -Infinity;
        for (let i = 0; i < triCount; i++) {
          const base = 84 + i * 50;
          const zAvg =
            (stlBytes.readFloatLE(base + 20) + stlBytes.readFloatLE(base + 32) + stlBytes.readFloatLE(base + 44)) / 3;
          if (zAvg > 5) {
            for (let v = 0; v < 3; v++) {
              const x = stlBytes.readFloatLE(base + 12 + v * 12);
              if (x < stegMinX) stegMinX = x;
              if (x > stegMaxX) stegMaxX = x;
            }
          }
        }
        expect(stegMinX).toBeCloseTo(36, 1);
        expect(stegMaxX).toBeCloseTo(40, 1);
        await expect(page.getByRole("link", { name: "3MF" }).first()).toBeVisible();
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test("Phase 2.2: Nach Verbreiterung der Halterung Steg per 1-Klick wählen und mit 2 mm Abstand an Außenkante ausrichten", async ({ page }) => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cad-stl-align-"));
    const pfad = path.join(tmpDir, "u_halter_steg_align.stl");
    const quad = (a: number[], b: number[], c: number[], d: number[]) => [
      [a, b, c],
      [a, c, d],
    ];
    // Geschlossene Basisplatte [0..40, 0..12, 0..4] mit schmalem Steg [24..28, 4..8, 4..18]
    const xs = [0, 24, 28, 40];
    const ys = [0, 4, 8, 12];
    const tris: number[][][] = [];
    for (let ix = 0; ix < xs.length - 1; ix++) {
      const x0 = xs[ix], x1 = xs[ix + 1];
      tris.push(...quad([x0, 0, 0], [x1, 0, 0], [x1, 0, 4], [x0, 0, 4]));
      tris.push(...quad([x1, 12, 0], [x0, 12, 0], [x0, 12, 4], [x1, 12, 4]));
      for (let iy = 0; iy < ys.length - 1; iy++) {
        const y0 = ys[iy], y1 = ys[iy + 1];
        tris.push(...quad([x0, y0, 0], [x0, y1, 0], [x1, y1, 0], [x1, y0, 0]));
        if (!(ix === 1 && iy === 1)) {
          tris.push(...quad([x0, y0, 4], [x1, y0, 4], [x1, y1, 4], [x0, y1, 4]));
        }
      }
    }
    for (let iy = 0; iy < ys.length - 1; iy++) {
      const y0 = ys[iy], y1 = ys[iy + 1];
      tris.push(...quad([40, y0, 0], [40, y1, 0], [40, y1, 4], [40, y0, 4]));
      tris.push(...quad([0, y1, 0], [0, y0, 0], [0, y0, 4], [0, y1, 4]));
    }
    tris.push(
      ...quad([24, 4, 4], [28, 4, 4], [28, 4, 18], [24, 4, 18]),
      ...quad([28, 4, 4], [28, 8, 4], [28, 8, 18], [28, 4, 18]),
      ...quad([28, 8, 4], [24, 8, 4], [24, 8, 18], [28, 8, 18]),
      ...quad([24, 8, 4], [24, 4, 4], [24, 4, 18], [24, 8, 18]),
      ...quad([24, 4, 18], [28, 4, 18], [28, 8, 18], [24, 8, 18]),
    );
    const buf = Buffer.alloc(84 + tris.length * 50);
    buf.write("Halter-Align", 0, "ascii");
    buf.writeUInt32LE(tris.length, 80);
    let off = 84;
    for (const [v0, v1, v2] of tris) {
      buf.writeFloatLE(v0[0], off + 12); buf.writeFloatLE(v0[1], off + 16); buf.writeFloatLE(v0[2], off + 20);
      buf.writeFloatLE(v1[0], off + 24); buf.writeFloatLE(v1[1], off + 28); buf.writeFloatLE(v1[2], off + 32);
      buf.writeFloatLE(v2[0], off + 36); buf.writeFloatLE(v2[1], off + 40); buf.writeFloatLE(v2[2], off + 44);
      off += 50;
    }
    fs.writeFileSync(pfad, buf);

    try {
      await page.setViewportSize({ width: 1600, height: 960 });
      await page.goto("/");
      await page.getByTestId("neues-bauteil").click();
      await page.locator("details summary", { hasText: /Import/i }).click();
      await page.getByTestId("import-stl-datei").setInputFiles(pfad);
      await expect(page.getByTestId("teil-mass")).toContainText("40 × 12 × 18 mm");

      // 1. Rechten Bereich der Basisplatte [32..40] nach rechts (+X) um +6 mm verbreitern -> 46 × 12 × 18 mm
      await page.getByTestId("werkzeug-stl_bereich").click();
      await page.locator('[data-testid="stl-bereich-erweitert"] > summary').click();
      await page.getByTestId("stl-bereich-x0").fill("32");
      await page.getByTestId("stl-bereich-x1").fill("40");
      await page.getByTestId("stl-bereich-y0").fill("0");
      await page.getByTestId("stl-bereich-y1").fill("12");
      await page.getByTestId("stl-bereich-z0").fill("0");
      await page.getByTestId("stl-bereich-z1").fill("4");
      await page.getByTestId("stl-modus-strecken").click();
      await page.getByTestId("stl-bereich-richtung").selectOption("+x");
      await page.getByTestId("stl-bereich-delta").fill("6");
      await expect(page.getByTestId("stl-bereich-vorschau")).toContainText("46 × 12 × 18 mm");
      await page.getByTestId("stl-bereich-anwenden").click();

      // 2. Steg per 1-Klick von rechts auswählen (automatische Steg-Erkennung)
      await page.getByTestId("stl-modus-auswaehlen").click();
      const buehne = page.getByTestId("ansicht3d-buehne");
      const bBox = await buehne.boundingBox();
      expect(bBox).toBeTruthy();
      await page.locator('[data-testid="ansichten-wuerfel"] .viewcube-right').click();
      await page.mouse.click(bBox!.x + bBox!.width * 0.5, bBox!.y + bBox!.height * 0.35);
      expect(Number(await buehne.getAttribute("data-stl-auswahl-dreiecke"))).toBeGreaterThan(0);

      // 3. In "4. Ausrichten" wechseln, Abstand 2 mm einstellen und rechte Außenkante (X=46) anklicken
      await page.getByTestId("stl-modus-ausrichten").click();
      await page.getByTestId("stl-ausrichten-abstand").fill("2");
      await expect(page.getByTestId("stl-ausrichten-buendig")).not.toBeChecked();
      await page.mouse.click(bBox!.x + bBox!.width * 0.5, bBox!.y + bBox!.height * 0.72);
      await expect(page.getByTestId("stl-ausrichten-ziel-info")).toContainText("Rechte Außenkante");
      await page.getByTestId("stl-bereich-anwenden").click();
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("teil-mass")).toContainText("46 × 12 × 18 mm");

      if (FREECAD) {
        await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
        await page.getByTestId("weiter-export").click();
        await expect(page.getByTestId("erzeugen")).toBeEnabled({ timeout: 15000 });
        await page.getByTestId("erzeugen").click();
        await expect(page.getByText(/Alle Teile sind erzeugt/i)).toBeVisible({ timeout: 90000 });
        const stlHref = await page.getByRole("link", { name: "STL" }).first().getAttribute("href");
        const stlResp = await page.request.get(stlHref!);
        const stlBytes = await stlResp.body();
        const triCount = stlBytes.readUInt32LE(80);
        let stegMinX = Infinity, stegMaxX = -Infinity;
        for (let i = 0; i < triCount; i++) {
          const base = 84 + i * 50;
          const zAvg = (stlBytes.readFloatLE(base + 20) + stlBytes.readFloatLE(base + 32) + stlBytes.readFloatLE(base + 44)) / 3;
          if (zAvg > 5) {
            for (let v = 0; v < 3; v++) {
              const x = stlBytes.readFloatLE(base + 12 + v * 12);
              if (x < stegMinX) stegMinX = x;
              if (x > stegMaxX) stegMaxX = x;
            }
          }
        }
        // Steg (4 mm breit) mit 2 mm Abstand zur Außenkante X=46 -> X=[40..44]
        expect(stegMinX).toBeCloseTo(40, 1);
        expect(stegMaxX).toBeCloseTo(44, 1);
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test("Regression: Verbreitern nach links (-X) -> Steg per 1-Klick wählen -> an linker Außenkante (X=0) bündig ausrichten -> Export & Re-Import", async ({ page }) => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cad-stl-reg-"));
    const pfad = path.join(tmpDir, "halter_reg_links.stl");
    const exportPfad = path.join(tmpDir, "exportiert_reimport.stl");
    const quad = (a: number[], b: number[], c: number[], d: number[]) => [
      [a, b, c],
      [a, c, d],
    ];
    // U-förmige Halterung mit kleinem Steg bei X=[12..16, 4..8, 4..18]
    const xs = [0, 12, 16, 40];
    const ys = [0, 4, 8, 12];
    const tris: number[][][] = [];
    for (let ix = 0; ix < xs.length - 1; ix++) {
      const x0 = xs[ix], x1 = xs[ix + 1];
      tris.push(...quad([x0, 0, 0], [x1, 0, 0], [x1, 0, 4], [x0, 0, 4]));
      tris.push(...quad([x1, 12, 0], [x0, 12, 0], [x0, 12, 4], [x1, 12, 4]));
      for (let iy = 0; iy < ys.length - 1; iy++) {
        const y0 = ys[iy], y1 = ys[iy + 1];
        tris.push(...quad([x0, y0, 0], [x0, y1, 0], [x1, y1, 0], [x1, y0, 0]));
        if (!(ix === 1 && iy === 1)) {
          tris.push(...quad([x0, y0, 4], [x1, y0, 4], [x1, y1, 4], [x0, y1, 4]));
        }
      }
    }
    for (let iy = 0; iy < ys.length - 1; iy++) {
      const y0 = ys[iy], y1 = ys[iy + 1];
      tris.push(...quad([40, y0, 0], [40, y1, 0], [40, y1, 4], [40, y0, 4]));
      tris.push(...quad([0, y1, 0], [0, y0, 0], [0, y0, 4], [0, y1, 4]));
    }
    tris.push(
      ...quad([12, 4, 4], [16, 4, 4], [16, 4, 18], [12, 4, 18]),
      ...quad([16, 4, 4], [16, 8, 4], [16, 8, 18], [16, 4, 18]),
      ...quad([16, 8, 4], [12, 8, 4], [12, 8, 18], [16, 8, 18]),
      ...quad([12, 8, 4], [12, 4, 4], [12, 4, 18], [12, 8, 18]),
      ...quad([12, 4, 18], [16, 4, 18], [16, 8, 18], [12, 8, 18]),
    );
    const buf = Buffer.alloc(84 + tris.length * 50);
    buf.write("Halter-Reg", 0, "ascii");
    buf.writeUInt32LE(tris.length, 80);
    let off = 84;
    for (const [v0, v1, v2] of tris) {
      buf.writeFloatLE(v0[0], off + 12); buf.writeFloatLE(v0[1], off + 16); buf.writeFloatLE(v0[2], off + 20);
      buf.writeFloatLE(v1[0], off + 24); buf.writeFloatLE(v1[1], off + 28); buf.writeFloatLE(v1[2], off + 32);
      buf.writeFloatLE(v2[0], off + 36); buf.writeFloatLE(v2[1], off + 40); buf.writeFloatLE(v2[2], off + 44);
      off += 50;
    }
    fs.writeFileSync(pfad, buf);

    try {
      await page.setViewportSize({ width: 1600, height: 960 });
      await page.goto("/");
      await page.getByTestId("neues-bauteil").click();
      await page.locator("details summary", { hasText: /Import/i }).click();
      await page.getByTestId("import-stl-datei").setInputFiles(pfad);
      await expect(page.getByTestId("teil-mass")).toContainText("40 × 12 × 18 mm");

      // 1. Linken Bereich [0..8, 0..12, 0..4] um +5 mm nach Links (-X) verbreitern -> 45 × 12 × 18 mm
      await page.getByTestId("werkzeug-stl_bereich").click();
      await page.locator('[data-testid="stl-bereich-erweitert"] > summary').click();
      await page.getByTestId("stl-bereich-x0").fill("0");
      await page.getByTestId("stl-bereich-x1").fill("8");
      await page.getByTestId("stl-bereich-y0").fill("0");
      await page.getByTestId("stl-bereich-y1").fill("12");
      await page.getByTestId("stl-bereich-z0").fill("0");
      await page.getByTestId("stl-bereich-z1").fill("4");
      await page.getByTestId("stl-modus-strecken").click();
      await page.getByTestId("stl-bereich-richtung").selectOption("-x");
      await page.getByTestId("stl-bereich-delta").fill("5");
      await expect(page.getByTestId("stl-bereich-vorschau")).toContainText("45 × 12 × 18 mm");
      await page.getByTestId("stl-bereich-anwenden").click();
      await expect(page.getByTestId("stl-bereich-fehler")).toBeHidden();
      if (FREECAD) {
        await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
      }

      // 2. Steg automatisch per 1-Klick auswählen (Steg liegt nun bei Welt-X=[12..16], lokal [17..21])
      await page.getByTestId("stl-modus-auswaehlen").click();
      const buehne = page.getByTestId("ansicht3d-buehne");
      const bBox = await buehne.boundingBox();
      expect(bBox).toBeTruthy();
      await page.getByRole("button", { name: "Alle einpassen" }).click();
      await page.locator('[data-testid="ansichten-wuerfel"] .viewcube-top').click();
      await page.mouse.click(bBox!.x + bBox!.width * 0.45, bBox!.y + bBox!.height * 0.5);
      expect(Number(await buehne.getAttribute("data-stl-auswahl-dreiecke"))).toBeGreaterThan(0);
      const selBox = JSON.parse((await buehne.getAttribute("data-stl-bereich-box")) || "{}");
      expect(selBox.max[0] - selBox.min[0]).toBeCloseTo(4, 1);
      expect(selBox.min[2]).toBeCloseTo(4, 1);

      // 3. Werkzeug "4. Ausrichten" öffnen und linke Außenkante (X = 0 mm) anklicken -> bündig verschieben
      await page.getByTestId("stl-modus-ausrichten").click();
      await page.getByTitle("Ansicht von links").click();
      await page.mouse.click(bBox!.x + bBox!.width * 0.5, bBox!.y + bBox!.height * 0.72);
      await expect(page.getByTestId("stl-ausrichten-ziel-info")).toContainText("Linke Außenkante");
      await page.getByTestId("stl-bereich-anwenden").click();
      await expect(page.getByTestId("stl-bereich-fehler")).toBeHidden();

      // 4. Esc & Undo/Redo prüfen
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("teil-mass")).toContainText("45 × 12 × 18 mm");
      await page.getByTestId("rueckgaengig").click();
      await page.getByTestId("wiederholen").click();

      if (FREECAD) {
        await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
        await page.getByTestId("weiter-export").click();
        await expect(page.getByTestId("erzeugen")).toBeEnabled({ timeout: 15000 });
        await page.getByTestId("erzeugen").click();
        await expect(page.getByText(/Alle Teile sind erzeugt/i)).toBeVisible({ timeout: 90000 });
        await expect(page.getByRole("link", { name: "3MF" }).first()).toBeVisible();

        const stlHref = await page.getByRole("link", { name: "STL" }).first().getAttribute("href");
        const stlResp = await page.request.get(stlHref!);
        const stlBytes = await stlResp.body();
        fs.writeFileSync(exportPfad, stlBytes);

        const triCount = stlBytes.readUInt32LE(80);
        let stegMinX = Infinity, stegMaxX = -Infinity;
        let gesamtMinX = Infinity, gesamtMaxX = -Infinity;
        for (let i = 0; i < triCount; i++) {
          const base = 84 + i * 50;
          const zAvg = (stlBytes.readFloatLE(base + 20) + stlBytes.readFloatLE(base + 32) + stlBytes.readFloatLE(base + 44)) / 3;
          for (let v = 0; v < 3; v++) {
            const x = stlBytes.readFloatLE(base + 12 + v * 12);
            if (x < gesamtMinX) gesamtMinX = x;
            if (x > gesamtMaxX) gesamtMaxX = x;
            if (zAvg > 5) {
              if (x < stegMinX) stegMinX = x;
              if (x > stegMaxX) stegMaxX = x;
            }
          }
        }
        // Durch -X-Verbreiterung um 5 mm liegt die linke Außenkante bei Welt-X = -5; der Steg (4 mm) schließt bündig ab (-5..-1)
        expect(gesamtMaxX - gesamtMinX).toBeCloseTo(45, 1);
        expect(stegMinX).toBeCloseTo(gesamtMinX, 1);
        expect(stegMaxX - stegMinX).toBeCloseTo(4, 1);

        // 5. Exportierte STL erneut importieren und Abmessungen prüfen
        await page.getByRole("button", { name: /Zurück zur Workbench/i }).click();
        await page.getByTestId("teil-neu").click();
        await page.locator("details summary", { hasText: /Import/i }).click();
        await page.getByTestId("import-stl-datei").setInputFiles(exportPfad);
        await expect(page.getByTestId("teil-mass")).toContainText("45 × 12 × 18 mm");
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test("Reale Batterie_Halterung_3mf.stl: Obere Platte verbreitern, senkrechten Steg vollständig auswählen, nach links verschieben & Export", async ({ page }) => {
    const fixturePfad = path.resolve(process.cwd(), "tests/fixtures/Batterie_Halterung_3mf.stl");
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cad-stl-real-"));
    const exportPfad = path.join(tmpDir, "batterie_bearbeitet.stl");

    try {
      await page.setViewportSize({ width: 1600, height: 960 });
      await page.goto("/");
      await page.getByTestId("neues-bauteil").click();
      await page.locator("details summary", { hasText: /Import/i }).click();
      await page.getByTestId("import-stl-datei").setInputFiles(fixturePfad);
      await expect(page.getByTestId("teil-mass")).toContainText("41.3 × 80 × 57 mm");

      // 1. Obere Platte (X=0..18, Y=0..80, Z=55..57) um 5 mm nach links (-X) verbreitern
      await page.getByTestId("werkzeug-stl_bereich").click();
      await page.locator("details summary", { hasText: /Erweiterte Einstellungen/i }).click();
      await page.getByTestId("stl-bereich-x0").fill("0");
      await page.getByTestId("stl-bereich-x1").fill("18");
      await page.getByTestId("stl-bereich-y0").fill("0");
      await page.getByTestId("stl-bereich-y1").fill("80");
      await page.getByTestId("stl-bereich-z0").fill("55");
      await page.getByTestId("stl-bereich-z1").fill("57");
      await page.getByTestId("stl-modus-strecken").click();
      await page.getByTestId("stl-bereich-richtung").selectOption("-x");
      await page.getByTestId("stl-bereich-delta").fill("5");
      await page.getByTestId("stl-bereich-anwenden").click();
      await expect(page.getByTestId("stl-bereich-fehler")).toBeHidden();
      await expect(page.getByText("46.3 × 80 × 57 mm").first()).toBeVisible();
      if (FREECAD) {
        await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
      }

      // 2. Senkrechten Steg per 1-Klick auswählen -> mehr als nur 3 Dreiecke markiert
      await page.getByTestId("stl-modus-auswaehlen").click();
      const buehne = page.getByTestId("ansicht3d-buehne");
      const bBox = await buehne.boundingBox();
      expect(bBox).toBeTruthy();
      await page.getByRole("button", { name: "Alle einpassen" }).click();
      await page.getByTitle("Ansicht von links").click();
      await page.mouse.click(bBox!.x + bBox!.width * 0.5, bBox!.y + bBox!.height * 0.34);
      expect(Number(await buehne.getAttribute("data-stl-auswahl-dreiecke"))).toBeGreaterThan(3);

      // 3. Steg (X=5..6.6, Y=0..80, Z=44.3..55) um 5 mm nach links (-X) verschieben
      await page.getByTestId("stl-bereich-x0").fill("5");
      await page.getByTestId("stl-bereich-x1").fill("6.6");
      await page.getByTestId("stl-bereich-y0").fill("0");
      await page.getByTestId("stl-bereich-y1").fill("80");
      await page.getByTestId("stl-bereich-z0").fill("44.3");
      await page.getByTestId("stl-bereich-z1").fill("55");
      await page.getByTestId("stl-modus-verschieben").click();
      await page.getByLabel("Richtung").selectOption("-x");
      await page.getByLabel("Abstand (mm)").fill("5");
      await page.getByTestId("stl-bereich-anwenden").click();
      await expect(page.getByTestId("stl-bereich-fehler")).toBeHidden();
      await expect(page.getByText("46.3 × 80 × 57 mm").first()).toBeVisible();

      // 4. Undo/Redo prüfen
      await page.keyboard.press("Escape");
      await page.getByTestId("rueckgaengig").click();
      await page.getByTestId("wiederholen").click();

      if (FREECAD) {
        await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
        await page.getByTestId("weiter-export").click();
        await expect(page.getByTestId("erzeugen")).toBeEnabled({ timeout: 15000 });
        await page.getByTestId("erzeugen").click();
        await expect(page.getByText(/Alle Teile sind erzeugt/i)).toBeVisible({ timeout: 90000 });
        await expect(page.getByRole("link", { name: "3MF" }).first()).toBeVisible();

        const stlHref = await page.getByRole("link", { name: "STL" }).first().getAttribute("href");
        const stlResp = await page.request.get(stlHref!);
        const stlBytes = await stlResp.body();
        fs.writeFileSync(exportPfad, stlBytes);

        const triCount = stlBytes.readUInt32LE(80);
        let stegMinX = Infinity, stegMaxX = -Infinity;
        let gesamtMinX = Infinity, gesamtMaxX = -Infinity;
        for (let i = 0; i < triCount; i++) {
          const base = 84 + i * 50;
          const zAvg = (stlBytes.readFloatLE(base + 20) + stlBytes.readFloatLE(base + 32) + stlBytes.readFloatLE(base + 44)) / 3;
          const xAvg = (stlBytes.readFloatLE(base + 12) + stlBytes.readFloatLE(base + 24) + stlBytes.readFloatLE(base + 36)) / 3;
          for (let v = 0; v < 3; v++) {
            const x = stlBytes.readFloatLE(base + 12 + v * 12);
            if (x < gesamtMinX) gesamtMinX = x;
            if (x > gesamtMaxX) gesamtMaxX = x;
            if (zAvg >= 44.3 && zAvg < 53.5 && xAvg < 0) {
              if (x < stegMinX) stegMinX = x;
              if (x > stegMaxX) stegMaxX = x;
            }
          }
        }
        expect(gesamtMaxX - gesamtMinX).toBeCloseTo(46.3, 1);
        expect(stegMinX).toBeCloseTo(gesamtMinX, 1);
        expect(stegMaxX - stegMinX).toBeCloseTo(1.6, 1);

        // 5. Exportierte STL erneut importieren und Abmessungen prüfen
        await page.getByRole("button", { name: /Zurück zur Workbench/i }).click();
        await page.getByTestId("teil-neu").click();
        await page.locator("details summary", { hasText: /Import/i }).click();
        await page.getByTestId("import-stl-datei").setInputFiles(exportPfad);
        await expect(page.getByTestId("teil-mass")).toContainText("46.3 × 80 × 57 mm");
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
