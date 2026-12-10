import { chromium } from "playwright";
import { writeFile, mkdir } from "node:fs/promises";
const browser = await chromium.connectOverCDP("http://127.0.0.1:9227");
let promptTimer;
try {
  const page = browser
    .contexts()[0]
    .pages()
    .find((p) => p.url().endsWith("/index.html"));
  promptTimer = setInterval(() => {
    void page
      .evaluate(() => {
        if (
          !globalThis.app?.vault?.adapter?.basePath?.endsWith(
            "/KnowledgeCards/.test-vault",
          )
        )
          return;
        for (const button of document.querySelectorAll(".modal button"))
          if (button.textContent === "Do not update") button.click();
      })
      .catch(() => {});
  }, 200);
  const result = await page.evaluate(async () => {
    const app = globalThis.app;
    if (!app.vault.adapter.basePath.endsWith("/KnowledgeCards/.test-vault"))
      throw Error("Wrong vault");
    await app.plugins.disablePlugin("knowledge-cards");
    await app.plugins.enablePlugin("knowledge-cards");
    let plugin = app.plugins.plugins["knowledge-cards"];
    const until = async (fn) => {
      for (let i = 0; i < 150; i++) {
        if (await fn()) return;
        await new Promise((r) => setTimeout(r, 40));
      }
      throw Error("Condition timed out");
    };
    const check = (value, message) => {
      if (!value) throw Error(message);
    };
    await until(() => plugin.service.ready);
    const results = [];
    const run = Date.now();
    for (const native of [false, true]) {
      app.vault.setConfig("alwaysUpdateLinks", native);
      const dir = `验收-${run}-${native}`;
      await app.vault.createFolder(dir);
      await app.vault.createFolder(`${dir}/a`);
      await app.vault.createFolder(`${dir}/b`);
      const article = await app.vault.create(`${dir}/a/同名.md`, "# 来源 A");
      const other = await app.vault.create(`${dir}/b/同名.md`, "# 来源 B");
      const path = await plugin.repository.create({
        title: `验收-${run}-${native}`,
        body: "正文保持\n",
        sources: [`[[${article.path}]]`, `[[${other.path}]]`],
      });
      await until(() => plugin.service.cards.has(path));
      await app.fileManager.processFrontMatter(
        app.vault.getAbstractFileByPath(path),
        (fm) => {
          fm.custom = { nested: 7 };
        },
      );
      const verify = async () => {
        await until(() =>
          plugin.service
            .query({ source: article.path })
            .some((c) => c.path === path),
        );
        await until(async () => {
          const c = await plugin.repository.read(path);
          return c.sources[0]?.target === article.path;
        });
        const c = await plugin.repository.read(path);
        check(c.sources[1].target === other.path, "Other source changed");
        check(c.body === "正文保持\n", "Body changed");
        check(
          app.metadataCache.getFileCache(app.vault.getAbstractFileByPath(path))
            ?.frontmatter?.custom?.nested === 7,
          "Custom property changed",
        );
      };
      await app.fileManager.renameFile(article, `${dir}/a/改名.md`);
      await verify();
      await app.fileManager.renameFile(article, `${dir}/b/改名.md`);
      await verify();
      await app.fileManager.renameFile(
        app.vault.getAbstractFileByPath(`${dir}/b`),
        `${dir}/移动目录`,
      );
      await verify();
      await app.vault.createFolder(`${dir}/归档`);
      await app.fileManager.renameFile(
        app.vault.getAbstractFileByPath(`${dir}/移动目录`),
        `${dir}/归档/文章`,
      );
      await verify();
      const card = await plugin.repository.read(path);
      await plugin.repository.update(card, {
        title: card.title,
        body: "更新正文",
        sources: card.sources.map((s) => s.link),
      });
      await until(() => plugin.service.cards.get(path)?.body === "更新正文");
      await app.vault.modify(
        app.vault.getAbstractFileByPath(path),
        (await app.vault.read(app.vault.getAbstractFileByPath(path))).replace(
          "更新正文",
          "原生编辑正文",
        ),
      );
      await until(
        () => plugin.service.cards.get(path)?.body === "原生编辑正文",
      );
      const before = (await plugin.repository.read(path)).sources[0].link;
      await app.fileManager.trashFile(article);
      await until(
        () => plugin.service.cards.get(path)?.sources[0]?.target === null,
      );
      check(
        (await plugin.repository.read(path)).sources[0].link === before,
        "Deleted source was removed",
      );
      results.push({
        nativeLinks: native,
        rename: true,
        move: true,
        folderRename: true,
        folderMove: true,
        multipleSources: true,
        bodyAndProperties: true,
        nativeEdit: true,
        deletePreserved: true,
      });
    }
    plugin.preferences.clickAction = "file";
    await plugin.savePreferences();
    const size = plugin.service.cards.size;
    await app.plugins.disablePlugin("knowledge-cards");
    await app.plugins.enablePlugin("knowledge-cards");
    plugin = app.plugins.plugins["knowledge-cards"];
    await until(() => plugin.service.ready);
    check(
      plugin.preferences.clickAction === "file",
      "Preference not persisted",
    );
    check(plugin.service.cards.size === size, "Rebuild changed card count");
    plugin.preferences.clickAction = "modal";
    await plugin.savePreferences();
    return {
      version: document.title,
      results,
      persistence: true,
      rebuild: true,
      issues: [...plugin.service.issues],
    };
  });
  await mkdir("artifacts", { recursive: true });
  await writeFile("artifacts/data-host.json", JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
} finally {
  clearInterval(promptTimer);
  await browser.close();
}
