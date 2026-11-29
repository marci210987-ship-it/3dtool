import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";

const FREECAD = process.env.FREECADCMD;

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

test.describe("Geometrie-Persistenz nach Hinzufügen eines Quaders", () => {
  test("Übernimmt einen hinzugefügten Quader auf einem bestehenden STL-Teil dauerhaft in 3D-Ansicht, Speichern/Laden und Export", async ({ page }) => {
    test.skip(!FREECAD, "FreeCADCmd nicht gesetzt");
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cadstudio-geom-"));
    const stlPfad = path.join(tmpDir, "basis.stl");
    const projektPfad = path.join(tmpDir, "stl_quader.cadstudio.json");
    schreibeBinaerStl(stlPfad, 40, 30, 12);

    try {
      await page.setViewportSize({ width: 1600, height: 960 });
      await page.goto("/");
      await page.getByTestId("neues-bauteil").click();

      await page.locator("details summary", { hasText: /Import/i }).click();
      await page.getByTestId("import-stl-datei").setInputFiles(stlPfad);
      await expect(page.getByTestId("import-stl-info")).toContainText("40 × 30 × 12 mm");

      const buehne = page.getByTestId("ansicht3d-buehne");
      await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
      // Die Höhe der 3D-Netzbox wird abgewartet (der Status „aktuell“ kann kurz noch vom vorherigen Stand stammen)
      await expect.poll(async () => JSON.parse((await buehne.getAttribute("data-netz-box")) || "{}").max?.[2] ?? Number.NaN, { timeout: 60000 }).toBeCloseTo(12, 1);

      // Neuen Quader über Schnell einfügen (GrundkoerperLeiste) bei Start-Z = 12, H = 10 hinzufügen
      await page.getByTestId("gk-art").selectOption("platte");
      await page.getByTestId("gk-b").fill("15");
      await page.getByTestId("gk-t").fill("15");
      await page.getByTestId("gk-h").fill("10");
      await page.getByTestId("gk-z").fill("12");
      await page.getByTestId("gk-hinzu").click();

      await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
      // Die Höhe der 3D-Netzbox wird abgewartet (der Status „aktuell“ kann kurz noch vom vorherigen Stand stammen)
      await expect.poll(async () => JSON.parse((await buehne.getAttribute("data-netz-box")) || "{}").max?.[2] ?? Number.NaN, { timeout: 60000 }).toBeCloseTo(22, 1);

      // Auswahl aufheben: der Quader bleibt dauerhaft im 3D-Netz erhalten
      await page.keyboard.press("Escape");
      // Die Höhe der 3D-Netzbox wird abgewartet (der Status „aktuell“ kann kurz noch vom vorherigen Stand stammen)
      await expect.poll(async () => JSON.parse((await buehne.getAttribute("data-netz-box")) || "{}").max?.[2] ?? Number.NaN, { timeout: 60000 }).toBeCloseTo(22, 1);

      // Export-Ansicht prüfen: 3D-Exportvorschau enthält den hinzugefügten Quader ebenfalls
      await page.getByTestId("weiter-export").click();
      await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
      // Die Höhe der 3D-Netzbox wird abgewartet (der Status „aktuell“ kann kurz noch vom vorherigen Stand stammen)
      await expect.poll(async () => JSON.parse((await page.getByTestId("ansicht3d-buehne").getAttribute("data-netz-box")) || "{}").max?.[2] ?? Number.NaN, { timeout: 60000 }).toBeCloseTo(22, 1);

      // Zurück zur Bearbeitung: Undo/Redo-Verlauf muss nach dem Schrittwechsel erhalten sein
      await page.getByRole("button", { name: "← Zurück zur Workbench", exact: true }).click();
      await expect(page.getByTestId("rueckgaengig")).toBeEnabled();
      await page.getByTestId("rueckgaengig").click();
      await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
      // Die Höhe der 3D-Netzbox wird abgewartet (der Status „aktuell“ kann kurz noch vom vorherigen Stand stammen)
      await expect.poll(async () => JSON.parse((await page.getByTestId("ansicht3d-buehne").getAttribute("data-netz-box")) || "{}").max?.[2] ?? Number.NaN, { timeout: 60000 }).toBeCloseTo(12, 1);
      await page.getByTestId("wiederholen").click();
      await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
      // Die Höhe der 3D-Netzbox wird abgewartet (der Status „aktuell“ kann kurz noch vom vorherigen Stand stammen)
      await expect.poll(async () => JSON.parse((await page.getByTestId("ansicht3d-buehne").getAttribute("data-netz-box")) || "{}").max?.[2] ?? Number.NaN, { timeout: 60000 }).toBeCloseTo(22, 1);
      // Die Workbench schreibt über den Sidecar. Die tatsächliche Datei muss sich erneut öffnen lassen.
      const speicherantwort = page.waitForResponse((r) => r.request().method() === "POST"
        && r.url().endsWith("/api") && r.request().postDataJSON().cmd === "save");
      await page.getByTestId("workbench-speichern").click();
      const gespeichert = await (await speicherantwort).json();
      expect(gespeichert.ok).toBe(true);
      fs.copyFileSync(gespeichert.pfad, projektPfad);
      const projekt = JSON.parse(fs.readFileSync(projektPfad, "utf8"));
      expect(projekt.eigene[0].formen).toHaveLength(1);
      expect(projekt.eigene[0].mesh_stl).toBeTruthy();
      await page.getByRole("button", { name: "← Startseite", exact: true }).click();
      await page.getByTestId("start-oeffnen").setInputFiles(projektPfad);
      await expect(page.getByTestId("ansicht3d-status")).toHaveText("aktuell", { timeout: 60000 });
      // Die Höhe der 3D-Netzbox wird abgewartet (der Status „aktuell“ kann kurz noch vom vorherigen Stand stammen)
      await expect.poll(async () => JSON.parse((await buehne.getAttribute("data-netz-box")) || "{}").max?.[2] ?? Number.NaN, { timeout: 60000 }).toBeCloseTo(22, 1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
