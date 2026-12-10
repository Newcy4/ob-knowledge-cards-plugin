import { chromium } from "playwright";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
const browser = await chromium.connectOverCDP("http://127.0.0.1:9227");
try {
  const page = browser
    .contexts()[0]
    .pages()
    .find((p) => p.url().endsWith("/index.html"));
  const result = await page.evaluate(async () => {
    if (!app.vault.adapter.basePath.endsWith("/KnowledgeCards/.test-vault"))
      throw Error("Wrong vault");
    let p = app.plugins.plugins["knowledge-cards"];
    const until = async (fn) => {
      for (let i = 0; i < 150; i++) {
        if (await fn()) return;
        await new Promise((r) => setTimeout(r, 30));
      }
      throw Error("Timed out");
    };
    const check = (ok, text) => {
      if (!ok) throw Error(text);
    };
    const run = Date.now(),
      article = await app.vault.create(`恢复来源-${run}.md`, "# 原文");
    const path = await p.repository.create({
      title: `恢复卡片-${run}`,
      body: "正文可用",
      sources: [`[[${article.path}]]`],
    });
    await until(() => p.service.cards.has(path));
    await app.workspace.getLeaf("tab").openFile(article);
    await until(() => p.currentArticle === article.path);
    const canvas = await app.vault.create(
      `非文章-${run}.canvas`,
      '{"nodes":[],"edges":[]}',
    );
    await app.workspace.getLeaf("tab").openFile(canvas);
    check(p.currentArticle === article.path, "Non-Markdown view lost context");
    const file = app.vault.getAbstractFileByPath(path);
    await app.fileManager.renameFile(file, `KnowledgeCards/卡片改名-${run}.md`);
    await until(
      () => p.service.cards.has(file.path) && !p.service.cards.has(path),
    );
    await app.vault.createFolder(`KnowledgeCards/移动卡片-${run}`);
    await app.fileManager.renameFile(
      file,
      `KnowledgeCards/移动卡片-${run}/问题.md`,
    );
    await until(() => p.service.cards.has(file.path));
    check(
      p.service
        .query({ source: article.path })
        .some((c) => c.path === file.path),
      "Moved card missing",
    );
    p.preferences.sidebarOpened = false;
    await p.savePreferences();
    app.workspace.detachLeavesOfType("knowledge-cards-article");
    const oldArticle = article.path;
    await app.plugins.disablePlugin("knowledge-cards");
    await app.vault.rename(article, `停用期间移动-${run}.md`);
    await app.plugins.enablePlugin("knowledge-cards");
    p = app.plugins.plugins["knowledge-cards"];
    await until(() => p.service.ready);
    await until(
      () =>
        app.workspace.getLeavesOfType("knowledge-cards-article").length === 1,
    );
    check(
      p.service.cards.get(file.path).sources[0].target === null,
      "Unresolved source was guessed",
    );
    check(
      p.service.cards.get(file.path).sources[0].link === `[[${oldArticle}]]`,
      "Unresolved link was erased",
    );
    return {
      version: document.title,
      nonMarkdownContext: true,
      nativeCardRename: true,
      nativeCardMove: true,
      offlineMoveMarkedMissing: true,
      initialSidebarOpened: true,
    };
  });
  await writeFile(
    "artifacts/recovery-host.json",
    JSON.stringify(result, null, 2),
  );
  console.log(JSON.stringify(result));
  assert.equal(result.offlineMoveMarkedMissing, true);
} finally {
  await browser.close();
}
