import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
const browser = await chromium.connectOverCDP("http://127.0.0.1:9227");
try {
  const page = browser
    .contexts()[0]
    .pages()
    .find((p) => p.url().endsWith("/index.html"));
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const state = await page.evaluate(async () => {
    const app = globalThis.app;
    if (!app.vault.adapter.basePath.endsWith("/KnowledgeCards/.test-vault"))
      throw Error("Wrong vault");
    app.workspace.detachLeavesOfType("knowledge-cards-browser");
    app.workspace.detachLeavesOfType("knowledge-cards-article");
    await app.plugins.disablePlugin("knowledge-cards");
    await app.plugins.enablePlugin("knowledge-cards");
    const plugin = app.plugins.plugins["knowledge-cards"];
    for (let i = 0; i < 100 && !plugin.service.ready; i++)
      await new Promise((r) => setTimeout(r, 30));
    const id = Date.now();
    const a = await app.vault.create(`UI来源A-${id}.md`, "# 来源 A");
    const b = await app.vault.create(`UI来源B-${id}.md`, "# 来源 B");
    await app.workspace.getLeaf("tab").openFile(a);
    await plugin.openView(true);
    return { a: a.path, b: b.path, title: `界面卡片-${id}` };
  });
  const sidebar = page.locator(
    '[data-type="knowledge-cards-article"] .kc-view',
  );
  await sidebar
    .getByRole("heading", { name: state.a.replace(/\.md$/, "") })
    .waitFor();
  await sidebar.getByRole("button", { name: "新建卡片", exact: true }).click();
  await page.getByLabel("卡片标题", { exact: true }).fill(state.title);
  await page
    .getByLabel("卡片正文", { exact: true })
    .fill("## 问题的答案\n\n**Markdown 正文** 与搜索标记 NeedleCase");
  await page.getByLabel("主题子目录", { exact: true }).fill("UI验收");
  await page.getByRole("button", { name: "添加来源", exact: true }).click();
  await page.locator(".prompt-input").fill(state.b);
  await page
    .locator(".suggestion-item")
    .filter({ hasText: state.b })
    .first()
    .click();
  await page.getByRole("button", { name: "保存卡片", exact: true }).click();
  await sidebar
    .getByRole("button", { name: `查看卡片：${state.title}`, exact: true })
    .waitFor();
  const path = `KnowledgeCards/UI验收/${state.title}.md`;
  await sidebar
    .getByRole("button", { name: `查看卡片：${state.title}`, exact: true })
    .click();
  await page
    .locator(".kc-modal .markdown-rendered strong")
    .filter({ hasText: "Markdown 正文" })
    .waitFor();
  assert.equal(await page.locator(".kc-modal .kc-sources button").count(), 2);
  assert.equal(
    await page.evaluate(
      () => app.plugins.plugins["knowledge-cards"].currentArticle,
    ),
    state.a,
  );
  await page.keyboard.press("Escape");
  await page.evaluate(async ({ b }) => {
    await app.workspace
      .getLeaf("tab")
      .openFile(app.vault.getAbstractFileByPath(b));
  }, state);
  await sidebar
    .getByRole("heading", { name: state.b.replace(/\.md$/, "") })
    .waitFor();
  await sidebar
    .getByRole("button", { name: `查看卡片：${state.title}`, exact: true })
    .waitFor();
  await page.locator('[aria-label="KnowledgeCards"]').click();
  const global = page.locator('[data-type="knowledge-cards-browser"] .kc-view');
  await global.getByLabel("搜索卡片", { exact: true }).fill("needlecase");
  await global
    .getByLabel("目录范围", { exact: true })
    .selectOption("KnowledgeCards/UI验收");
  assert.equal(await global.locator(".kc-tile").count(), 1);
  await global
    .getByRole("button", { name: `查看卡片：${state.title}`, exact: true })
    .click();
  await page.getByRole("button", { name: "编辑", exact: true }).click();
  await page.getByLabel("卡片正文", { exact: true }).fill("修改后的答案");
  await page.getByRole("button", { name: "保存卡片", exact: true }).click();
  await page.locator(".kc-editor").waitFor({ state: "detached" });
  await global.getByRole("button", { name: "清空筛选", exact: true }).click();
  await global
    .getByRole("button", { name: `查看卡片：${state.title}`, exact: true })
    .waitFor();
  await global
    .locator(".kc-tile")
    .filter({ hasText: state.title })
    .getByRole("button", { name: "打开 Markdown", exact: true })
    .click();
  await page.waitForFunction(
    (p) => app.workspace.getActiveFile()?.path === p,
    path,
  );
  assert.equal(
    await page.evaluate(
      () => app.plugins.plugins["knowledge-cards"].currentArticle,
    ),
    state.b,
  );
  await page.evaluate(() =>
    app.plugins.plugins["knowledge-cards"].openView(false),
  );
  await mkdir("artifacts", { recursive: true });
  await page.screenshot({ path: "artifacts/cards-light.png" });
  const result = {
    version: await page.title(),
    state,
    path,
    create: true,
    multipleSources: true,
    detail: true,
    nativeOpen: true,
    contextPreserved: true,
    search: true,
    edit: true,
    errors,
  };
  await writeFile("artifacts/ui-host.json", JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
