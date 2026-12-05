import fs from "node:fs";
import { expect, test, type Page, type Request } from "@playwright/test";

function projekt(name: string, breite: number) {
  return {
    format: "cadstudio.projekt", version: 2, name, schublade: {}, boxen: [], nur_eigene: true,
    eigene: [{ id: "E1", name: "Quader", hoehe_mm: 10, formen: [
      { typ: "rechteck", fid: "quader", x: 0, y: 0, b: breite, t: 30, h_mm: 10, loch: false },
    ] }],
  };
}

function apiBefehl(request: Request, cmd: string) {
  return request.method() === "POST" && request.url().endsWith("/api") && request.postDataJSON().cmd === cmd;
}

function signal() {
  let senden!: () => void;
  const empfangen = new Promise<void>((resolve) => { senden = resolve; });
  return { senden, empfangen };
}

async function oeffnen(page: Page, name: string, breite: number) {
  await page.getByTestId("start-oeffnen").setInputFiles({
    name: `${name}.cadstudio.json`, mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(projekt(name, breite))),
  });
  await expect(page.getByTestId("teil-mass")).toContainText(`Außenmaß ${breite} ×`);
}

async function breiteAendern(page: Page, breite: number) {
  await page.getByTestId("historie-form-0").click();
  const feld = page.getByLabel("Breite (mm)", { exact: true });
  await feld.fill(String(breite));
  await feld.press("Enter");
  await expect(page.getByTestId("teil-mass")).toContainText(`Außenmaß ${breite} ×`);
}

async function speichern(page: Page) {
  const antwort = page.waitForResponse((r) => apiBefehl(r.request(), "save"));
  await page.getByTestId("workbench-speichern").click();
  const r = await (await antwort).json();
  expect(r.ok).toBe(true);
  return r.pfad as string;
}

async function startseite(page: Page) {
  await page.getByRole("button", { name: "← Startseite", exact: true }).click();
}

test("41 und 43 mm werden trotz zurückgehaltener erster Anfrage und Antwort in UI-Reihenfolge gespeichert", async ({ page }) => {
  await page.goto("/");
  await oeffnen(page, "Speicherreihenfolge", 30);
  const datei = await speichern(page);
  const ersteAnfrage = signal();
  const ausfuehren = signal();
  const ersteGeschrieben = signal();
  const zustellen = signal();
  const gesehen: number[] = [];
  await page.route("**/api", async (route) => {
    if (!apiBefehl(route.request(), "save")) return route.continue();
    const breite = route.request().postDataJSON().projekt.eigene[0].formen[0].b as number;
    gesehen.push(breite);
    if (breite !== 41) return route.continue();
    ersteAnfrage.senden();
    await ausfuehren.empfangen;
    const antwort = await route.fetch();
    ersteGeschrieben.senden();
    await zustellen.empfangen;
    await route.fulfill({ response: antwort });
  });
  await breiteAendern(page, 41);
  await page.getByTestId("workbench-speichern").click();
  try {
    await ersteAnfrage.empfangen;
    await breiteAendern(page, 43);
    await page.getByTestId("workbench-speichern").click();
    ausfuehren.senden();
    await ersteGeschrieben.empfangen;
    expect(gesehen).toEqual([41]);
    const fertig = page.waitForResponse((r) => apiBefehl(r.request(), "save")
      && r.request().postDataJSON().projekt.eigene[0].formen[0].b === 43);
    zustellen.senden();
    expect((await (await fertig).json()).ok).toBe(true);
    expect(gesehen).toEqual([41, 43]);
    expect(JSON.parse(fs.readFileSync(datei, "utf8")).eigene[0].formen[0].b).toBe(43);
    await expect(page.getByText("Ungespeichert", { exact: true })).toHaveCount(0);
  } finally {
    ausfuehren.senden();
    zustellen.senden();
  }
});

test("verspätetes Laden von A ersetzt das geöffnete und bearbeitete B nicht", async ({ page }) => {
  await page.goto("/");
  await oeffnen(page, "Laden A", 30);
  const dateiA = await speichern(page);
  await startseite(page);
  await oeffnen(page, "Laden B", 50);
  await speichern(page);
  await startseite(page);
  const erreicht = signal();
  const freigabe = signal();
  const istLadenA = (r: Request) => apiBefehl(r, "load") && r.postDataJSON().path === dateiA;
  await page.route("**/api", async (route) => {
    if (!istLadenA(route.request())) return route.continue();
    const antwort = await route.fetch();
    erreicht.senden();
    await freigabe.empfangen;
    await route.fulfill({ response: antwort });
  });
  try {
    await page.getByRole("button", { name: /Laden A/ }).first().click();
    await erreicht.empfangen;
    await page.getByRole("button", { name: /Laden B/ }).first().click();
    await expect(page.getByTestId("teil-mass")).toContainText("Außenmaß 50 ×");
    await breiteAendern(page, 58);
    const alt = page.waitForResponse((r) => istLadenA(r.request()));
    freigabe.senden();
    await (await alt).finished();
    await expect.poll(async () => {
      const stand = await speichern(page);
      return JSON.parse(fs.readFileSync(stand, "utf8")).name;
    }).toBe("Laden B");
    await expect(page.getByTestId("teil-mass")).toContainText("Außenmaß 58 ×");
  } finally {
    freigabe.senden();
  }
});

test("fertiger Export von A blockiert den echten Export von B nicht", async ({ page }) => {
  test.skip(!process.env.FREECADCMD, "FreeCADCmd nicht gesetzt");
  page.on("dialog", (dialog) => dialog.accept());
  await page.goto("/");
  await oeffnen(page, "Export A", 30);
  await page.getByTestId("weiter-export").click();
  const erreicht = signal();
  const freigabe = signal();
  let abfangen = true;
  await page.route("**/api/job?*", async (route) => {
    const antwort = await route.fetch();
    if (abfangen && (await antwort.json()).status === "fertig") {
      abfangen = false;
      erreicht.senden();
      await freigabe.empfangen;
    }
    await route.fulfill({ response: antwort });
  });
  try {
    await page.getByTestId("erzeugen").click();
    await erreicht.empfangen;
    await startseite(page);
    await oeffnen(page, "Export B", 50);
    await page.getByTestId("weiter-export").click();
    freigabe.senden();
    await expect(page.getByRole("button", { name: "Export abbrechen" })).toHaveCount(0);
    await expect(page.getByTestId("export-erfolg")).toHaveCount(0);
    await expect(page.getByTestId("erzeugen")).toBeEnabled();
    const start = page.waitForRequest((r) => apiBefehl(r, "generate"));
    await page.getByTestId("erzeugen").click();
    expect((await start).postDataJSON().projekt.eigene[0].formen[0].b).toBe(50);
    await expect(page.getByTestId("export-erfolg")).toBeVisible({ timeout: 60000 });
  } finally {
    freigabe.senden();
  }
});

test("Desktop-CSP erlaubt den Ausweichport, begrenzt den Zugriff aber auf die vorgesehenen Loopback-Ports", async ({ page }) => {
  const config = JSON.parse(fs.readFileSync("src-tauri/tauri.conf.json", "utf8"));
  await page.route("http://127.0.0.1:47822/", (route) => route.fulfill({
    body: "<!doctype html><title>Desktop-CSP</title>",
    contentType: "text/html",
    headers: { "Content-Security-Policy": config.app.security.csp },
  }));
  for (const port of [47321, 47322, 47325, 47326]) {
    await page.route(`http://127.0.0.1:${port}/health`, (route) => route.fulfill({
      body: "ok", headers: { "Access-Control-Allow-Origin": "http://127.0.0.1:47822" },
    }));
  }
  await page.goto("http://127.0.0.1:47822/");
  const erreichbar = await page.evaluate(async () => Promise.all(
    [47321, 47322, 47325, 47326].map(async (port) => {
      try { return (await fetch(`http://127.0.0.1:${port}/health`)).ok; }
      catch { return false; }
    }),
  ));
  expect(erreichbar).toEqual([true, true, true, false]);
});


test("Projekt- und Boxnotizen bleiben nach Öffnen, Bearbeiten und Speichern erhalten", async ({ page }) => {
  const stand = {
    ...projekt("Projekt mit Notizen", 30),
    notiz: "Projektmaß prüfen\nVor dem Drucken",
    boxen: [{ id: "B1", name: "Box", x: 0, y: 0, ex: 1, ey: 1, ez: 3, notiz: "Ø 3 mm – Ersatz" }],
  };
  await page.goto("/");
  await page.getByTestId("start-oeffnen").setInputFiles({
    name: "projekt-mit-notizen.cadstudio.json", mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(stand)),
  });
  await expect(page.getByTestId("teil-mass")).toContainText("Außenmaß 30 ×");
  await breiteAendern(page, 41);
  const datei = await speichern(page);
  const gespeichert = JSON.parse(fs.readFileSync(datei, "utf8"));
  expect(gespeichert.eigene[0].formen[0].b).toBe(41);
  expect(gespeichert.notiz).toBe(stand.notiz);
  expect(gespeichert.boxen[0].notiz).toBe(stand.boxen[0].notiz);
});
