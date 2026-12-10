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
  const fixture = await page.evaluate(async () => {
    if (!app.vault.adapter.basePath.endsWith("/KnowledgeCards/.test-vault"))
      throw Error("Wrong vault");
    app.workspace.detachLeavesOfType("knowledge-cards-browser");
    app.workspace.detachLeavesOfType("knowledge-cards-article");
    await app.plugins.disablePlugin("knowledge-cards");
    await app.plugins.enablePlugin("knowledge-cards");
    const p = app.plugins.plugins["knowledge-cards"];
    for (let i = 0; i < 100 && !p.service.ready; i++)
      await new Promise((r) => setTimeout(r, 30));
    const run = Date.now(),
      topic = `完整验收-${run}`,
      source = await app.vault.create(
        `JWT学习笔记-${run}.md`,
        "# JWT 学习笔记\n\n访问令牌与刷新令牌分别承担不同职责。",
      );
    const titles = [
      "为什么需要 Refresh Token",
      "Access Token 的职责是什么",
      "刷新令牌为什么需要轮换",
      "令牌失效后如何恢复会话",
      "JWT 签名能保护什么",
      "单令牌方案的局限",
      "双令牌方案有哪些成本",
      "如何处理并发刷新",
      "如何安全退出登录",
      "服务端如何撤销会话",
      "有效期怎样影响体验",
      "令牌存储需要注意什么",
    ];
    const paths = [];
    for (const [i, title] of titles.entries())
      paths.push(
        await p.repository.create({
          title,
          topic,
          body: `答案 ${i + 1}：保持访问凭证与续期凭证的职责清晰。\n\n**重点**：根据具体场景选择。\n\nSearchProof${run}`,
          sources: [`[[${source.path}]]`],
        }),
      );
    await p.service.rebuild();
    await app.workspace.getLeaf("tab").openFile(source);
    await p.openView(true);
    await p.openView(false);
    return { run, topic, source: source.path, paths };
  });
  const root = page.locator('[data-type="knowledge-cards-browser"] .kc-view');
  await root
    .getByLabel("目录范围", { exact: true })
    .selectOption(`KnowledgeCards/${fixture.topic}`);
  assert.equal(await root.locator(".kc-tile").count(), 12);
  await root.getByRole("button", { name: "随机看几张", exact: true }).click();
  assert.equal(await root.locator(".kc-tile").count(), 5);
  assert.equal(
    new Set(
      await root
        .locator(".kc-tile")
        .evaluateAll((els) => els.map((e) => e.dataset.path)),
    ).size,
    5,
  );
  await root.getByRole("button", { name: "换一批", exact: true }).click();
  assert.equal(await root.locator(".kc-tile").count(), 5);
  await root.getByRole("button", { name: "回忆练习", exact: true }).click();
  for (let i = 0; i < 10; i++) {
    assert.equal(await root.locator(".kc-answer").count(), 0);
    await root.getByRole("button", { name: "显示答案", exact: true }).click();
    await root.locator(".kc-answer strong").waitFor();
    await root
      .getByRole("button", {
        name: i === 9 ? "完成本轮" : "下一张",
        exact: true,
      })
      .click();
  }
  await root.getByRole("heading", { name: "本轮完成", exact: true }).waitFor();
  await root.getByRole("button", { name: "开始新一轮", exact: true }).click();
  assert.equal(await root.locator(".kc-answer").count(), 0);
  await root.getByLabel("搜索卡片", { exact: true }).fill("不存在的关键词-000");
  await root
    .getByText("没有匹配的卡片。新建一张卡片，或调整筛选条件。", {
      exact: true,
    })
    .waitFor();
  await root.getByLabel("搜索卡片", { exact: true }).fill("");
  await root.getByRole("button", { name: "全部卡片", exact: true }).click();
  const gridSizes = await page.evaluate(() => {
    const results = [];
    for (const selector of [
      "knowledge-cards-browser",
      "knowledge-cards-article",
    ]) {
      const grid = document.querySelector(`[data-type="${selector}"] .kc-grid`);
      for (const width of [220, 300, 480]) {
        grid.style.width = `${width}px`;
        const columns =
          getComputedStyle(grid).gridTemplateColumns.split(" ").length;
        results.push({
          view: selector,
          width,
          columns,
          noOverflow: grid.scrollWidth <= grid.clientWidth,
        });
      }
      grid.style.removeProperty("width");
    }
    return results;
  });
  for (const result of gridSizes) {
    assert.equal(
      result.columns,
      result.width === 220 ? 1 : result.width === 300 ? 2 : 3,
    );
    assert.equal(result.noOverflow, true);
  }
  // Unsaved edits are retained until the user explicitly discards them.
  await root.getByRole("button", { name: "新建卡片", exact: true }).click();
  await page.getByLabel("卡片标题", { exact: true }).fill("未保存草稿");
  await page.getByRole("button", { name: "取消", exact: true }).click();
  await page.getByText("草稿尚未保存，放弃修改？", { exact: true }).waitFor();
  await page
    .locator(".kc-modal")
    .last()
    .getByRole("button", { name: "取消", exact: true })
    .click();
  assert.equal(
    await page.getByLabel("卡片标题", { exact: true }).inputValue(),
    "未保存草稿",
  );
  await page
    .locator(".kc-editor")
    .getByRole("button", { name: "取消", exact: true })
    .click();
  await page
    .locator(".kc-modal")
    .last()
    .getByRole("button", { name: "确认", exact: true })
    .click();
  const first = root.locator(".kc-card-open").first();
  await first.click();
  const title = await page.locator(".kc-modal .modal-title").innerText();
  const path = await page.evaluate(
    (title) =>
      [...app.plugins.plugins["knowledge-cards"].service.cards.values()].find(
        (c) => c.title === title,
      )?.path,
    title,
  );
  await page.getByRole("button", { name: "删除", exact: true }).click();
  await page
    .locator(".kc-modal")
    .last()
    .getByRole("button", { name: "确认", exact: true })
    .click();
  await page.waitForFunction(
    (path) => !app.vault.getAbstractFileByPath(path),
    path,
  );
  assert.equal(
    await page.evaluate(
      (source) => !!app.vault.getAbstractFileByPath(source),
      fixture.source,
    ),
    true,
  );
  // Open-file preference uses the same Markdown entity.
  await page.evaluate(() => {
    app.plugins.plugins["knowledge-cards"].preferences.clickAction = "file";
  });
  const filePath = await root
    .locator(".kc-tile")
    .first()
    .getAttribute("data-path");
  await root.locator(".kc-card-open").first().click();
  await page.waitForFunction(
    (path) => app.workspace.getActiveFile()?.path === path,
    filePath,
  );
  await page.evaluate(async () => {
    const p = app.plugins.plugins["knowledge-cards"];
    p.preferences.clickAction = "modal";
    await p.openView(false);
  });
  // Theme screenshots and computed colors prove the plugin follows host variables.
  await mkdir("artifacts", { recursive: true });
  const themes = [];
  for (const [theme, mode, name] of [
    ["", "moonstone", "default-light"],
    ["", "obsidian", "default-dark"],
    ["Minimal", "moonstone", "minimal-light"],
    ["Minimal", "obsidian", "minimal-dark"],
  ]) {
    await page.evaluate(
      async ({ theme, mode }) => {
        app.customCss.setTheme(theme);
        app.changeTheme(mode);
        await app.customCss.loadTheme();
      },
      { theme, mode },
    );
    await page.waitForFunction(
      (mode) =>
        document.body.classList.contains(
          mode === "obsidian" ? "theme-dark" : "theme-light",
        ),
      mode,
    );
    const colors = await root
      .locator(".kc-tile")
      .first()
      .evaluate((el) => {
        const s = getComputedStyle(el);
        const view = getComputedStyle(el.closest(".kc-view"));
        return {
          background: s.backgroundColor,
          text: view.color,
          themeBackground: s.getPropertyValue("--background-secondary").trim(),
        };
      });
    await page.screenshot({ path: `artifacts/${name}.png` });
    themes.push({ name, ...colors });
    await root.locator(".kc-card-open").first().click();
    await page.locator(".kc-modal .kc-detail-body strong").waitFor();
    await page.screenshot({ path: `artifacts/${name}-detail.png` });
    await page.keyboard.press("Escape");
  }
  assert.notEqual(themes[0].background, themes[1].background);
  assert.notEqual(themes[2].background, themes[3].background);
  // Native search still sees the card body after disabling the plugin.
  await page.evaluate(async ({ run }) => {
    await app.plugins.disablePlugin("knowledge-cards");
    app.internalPlugins.plugins["global-search"].instance.openGlobalSearch(
      `SearchProof${run}`,
    );
  }, fixture);
  await page.waitForFunction(
    () => document.querySelectorAll(".search-result-file-title").length >= 11,
  );
  const searchCount = await page.locator(".search-result-file-title").count();
  assert.ok(searchCount >= 11);
  const disabledRead = await page.evaluate(
    async (path) => await app.vault.read(app.vault.getAbstractFileByPath(path)),
    filePath,
  );
  assert.ok(disabledRead.includes("SearchProof"));
  await page.evaluate(async () => {
    await app.plugins.enablePlugin("knowledge-cards");
  });
  await page.waitForFunction(
    () => app.plugins.plugins["knowledge-cards"]?.service.ready,
  );
  await page.evaluate(async () => {
    const p = app.plugins.plugins["knowledge-cards"];
    await p.openView(false);
    await p.openView(true);
    app.customCss.setTheme("");
    app.changeTheme("moonstone");
  });
  const result = {
    version: await page.title(),
    fixture,
    random: true,
    practice: true,
    empty: true,
    gridSizes,
    unsavedDraft: true,
    deleteKeepsSource: true,
    filePreference: true,
    themes,
    nativeSearchAfterDisable: searchCount,
    disabledFileReadable: true,
    errors,
  };
  await writeFile(
    "artifacts/acceptance-host.json",
    JSON.stringify(result, null, 2),
  );
  console.log(JSON.stringify(result));
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
