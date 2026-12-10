import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.connectOverCDP("http://127.0.0.1:9227");
try {
  const page = browser
    .contexts()[0]
    .pages()
    .find((p) => p.url().endsWith("/index.html"));
  page.on("console", (m) => console.log(m.type(), m.text()));
  const result = await page.evaluate(async () => {
    const app = globalThis.app;
    if (!app.vault.adapter.basePath.endsWith("/KnowledgeCards/.test-vault"))
      throw new Error("Not the isolated test vault");
    await app.plugins.loadManifests();
    await app.plugins.setEnable(true);
    await app.plugins.enablePluginAndSave("knowledge-cards");
    const count = () =>
      document.querySelectorAll('[aria-label="KnowledgeCards"]').length;
    const loaded = count();
    await app.plugins.disablePlugin("knowledge-cards");
    const unloaded = count();
    await app.plugins.enablePlugin("knowledge-cards");
    return {
      loaded,
      unloaded,
      reloaded: count(),
      version: document.title,
      plugins: Object.keys(app.plugins.plugins),
    };
  });
  assert.equal(result.loaded, 1);
  assert.equal(result.unloaded, 0);
  assert.equal(result.reloaded, 1);
  console.log(JSON.stringify(result));
} finally {
  await browser.close();
}
