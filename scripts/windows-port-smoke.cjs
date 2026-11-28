const assert = require("node:assert/strict");
const { chromium } = require("@playwright/test");

async function waitForWebView() {
  const endpoint = "http://127.0.0.1:47821";
  const deadline = Date.now() + 30000;
  for (; Date.now() < deadline; await new Promise((resolve) => setTimeout(resolve, 250))) {
    try {
      const response = await fetch(endpoint + "/json/list", { signal: AbortSignal.timeout(1000) });
      const targets = await response.json();
      if (targets.some((target) => target.type === "page" && target.url.includes("tauri.localhost"))) return endpoint;
    } catch {
      // Der WebView2-Debug-Port öffnet erst nach dem Erstellen der WebView.
    }
  }
  throw new Error("WebView2-Debug-Port oder Tauri-Hauptseite nicht bereit");
}

async function main() {
  const port = Number(process.argv[2]);
  assert.equal(port, 47322);
  const browser = await chromium.connectOverCDP(await waitForWebView(), { timeout: 15000 });
  const page = browser.contexts()[0].pages().find((candidate) => candidate.url().includes("tauri.localhost"));
  assert(page, "WebView2-Hauptfenster fehlt");
  const settings = page.waitForResponse((response) =>
    response.url() === `http://127.0.0.1:${port}/api` &&
    response.request().method() === "POST" &&
    response.request().postDataJSON().cmd === "settings_get",
  );
  await page.reload();
  assert.equal((await (await settings).json()).ok, true);
  console.log(`WebView und authentifizierter Sidecar verwenden Ausweichport ${port}`);
}

main().then(() => process.exit(0), (error) => {
  console.error(error);
  process.exit(1);
});
