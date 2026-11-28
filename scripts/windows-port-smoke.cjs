const assert = require("node:assert/strict");
const { chromium } = require("@playwright/test");

async function main() {
  const port = Number(process.argv[2]);
  assert(port >= 47322 && port <= 47325);
  const browser = await chromium.connectOverCDP("http://127.0.0.1:47821", { timeout: 15000 });
  const page = browser.contexts()[0].pages()[0];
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
