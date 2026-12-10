import { chromium } from "playwright";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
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
    await app.plugins.disablePlugin("knowledge-cards");
    await app.plugins.enablePlugin("knowledge-cards");
    const p = app.plugins.plugins["knowledge-cards"];
    for (let i = 0; i < 100 && !p.service.ready; i++)
      await new Promise((r) => setTimeout(r, 30));
    const title = `异常验收-${Date.now()}`,
      path = await p.repository.create({ title, body: "原文", sources: [] });
    await p.service.refresh(path);
    await p.openView(false);
    return { title, path };
  });
  const root = page.locator('[data-type="knowledge-cards-browser"] .kc-view');
  await root.getByRole("button", { name: "新建卡片", exact: true }).click();
  await page.getByLabel("卡片标题", { exact: true }).fill(fixture.title);
  await page.getByLabel("卡片正文", { exact: true }).fill("重名草稿");
  await page.getByRole("button", { name: "保存卡片", exact: true }).click();
  await page
    .locator(".kc-editor .kc-error")
    .filter({ hasText: "同名卡片已存在" })
    .waitFor();
  assert.equal(
    await page.getByLabel("卡片正文", { exact: true }).inputValue(),
    "重名草稿",
  );
  await page.getByRole("button", { name: "取消", exact: true }).click();
  await page
    .locator(".kc-modal")
    .last()
    .getByRole("button", { name: "确认", exact: true })
    .click();
  await root
    .getByRole("button", { name: `查看卡片：${fixture.title}`, exact: true })
    .click();
  await page.getByRole("button", { name: "编辑", exact: true }).click();
  await page.getByLabel("卡片正文", { exact: true }).fill("必须保留的草稿");
  await page.evaluate(() => {
    const f = app.plugins.plugins["knowledge-cards"].files;
    globalThis.__originalProcess = f.process.bind(f);
    f.process = async () => {
      throw Error("测试写入失败");
    };
  });
  await page.getByRole("button", { name: "保存卡片", exact: true }).click();
  await page
    .locator(".kc-editor .kc-error")
    .filter({ hasText: "测试写入失败" })
    .waitFor();
  assert.equal(
    await page.getByLabel("卡片正文", { exact: true }).inputValue(),
    "必须保留的草稿",
  );
  await page.evaluate(() => {
    app.plugins.plugins["knowledge-cards"].files.process =
      globalThis.__originalProcess;
    delete globalThis.__originalProcess;
  });
  await page.getByRole("button", { name: "保存卡片", exact: true }).click();
  await page.locator(".kc-editor").waitFor({ state: "detached" });
  assert.equal(
    await page.evaluate(
      async (path) =>
        (await app.plugins.plugins["knowledge-cards"].repository.read(path))
          .body,
      fixture.path,
    ),
    "必须保留的草稿",
  );
  // External edits must win over a stale modal snapshot.
  await root
    .getByRole("button", { name: `查看卡片：${fixture.title}`, exact: true })
    .click();
  await page.getByRole("button", { name: "编辑", exact: true }).click();
  await page.getByLabel("卡片正文", { exact: true }).fill("旧表单草稿");
  await page.evaluate(async (path) => {
    const f = app.vault.getAbstractFileByPath(path);
    await app.vault.modify(
      f,
      (await app.vault.read(f)).replace("必须保留的草稿", "外部新正文"),
    );
  }, fixture.path);
  await page.getByRole("button", { name: "保存卡片", exact: true }).click();
  await page
    .locator(".kc-editor .kc-error")
    .filter({ hasText: "其他位置修改" })
    .waitFor();
  assert.equal(
    await page.getByLabel("卡片正文", { exact: true }).inputValue(),
    "旧表单草稿",
  );
  await page.getByRole("button", { name: "取消", exact: true }).click();
  await page
    .locator(".kc-modal")
    .last()
    .getByRole("button", { name: "确认", exact: true })
    .click();
  const bad = await page.evaluate(async () => {
    const path = `KnowledgeCards/损坏-${Date.now()}.md`;
    await app.vault.create(
      path,
      "---\ntype: knowledge-card\nsources: [\n---\n原内容",
    );
    return path;
  });
  await root.locator(".kc-issues").waitFor();
  await root.locator(".kc-issues summary").click();
  await root.locator(".kc-error").filter({ hasText: bad }).waitFor();
  await page.evaluate(async (path) => {
    await app.vault.trash(app.vault.getAbstractFileByPath(path), false);
  }, bad);
  await page.waitForFunction(
    () => app.plugins.plugins["knowledge-cards"].service.issues.size === 0,
  );
  await root.getByRole("button", { name: "新建卡片", exact: true }).click();
  await page.getByRole("button", { name: "添加来源", exact: true }).click();
  await page.locator(".prompt-input").waitFor();
  await page.evaluate(async () => {
    await app.plugins.disablePlugin("knowledge-cards");
  });
  await page.locator(".prompt-input").waitFor({ state: "detached" });
  await page.locator(".kc-modal").waitFor({ state: "detached" });
  await page.evaluate(async () => {
    await app.plugins.enablePlugin("knowledge-cards");
  });
  await page.waitForFunction(
    () => app.plugins.plugins["knowledge-cards"]?.service.ready,
  );
  const result = {
    version: await page.title(),
    duplicateDraftPreserved: true,
    writeFailureDraftPreserved: true,
    retrySaved: true,
    externalConflictProtected: true,
    badYamlReported: true,
    unloadClosesPickerAndEditor: true,
    errors,
  };
  await writeFile("artifacts/edge-host.json", JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
