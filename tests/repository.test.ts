import test from "node:test";
import assert from "node:assert/strict";
import { CardRepository, preferences } from "../src/repository";
import { MemoryFiles, codec } from "./memory-files";

test("创建主题卡片、多来源往返及重名拒绝", async () => {
  const files = new MemoryFiles();
  const repo = new CardRepository(files, codec);
  files.data.set("A.md", "文章 A");
  files.data.set("B.md", "文章 B");
  const input = {
    title: "问题",
    topic: "后端/JWT",
    body: "正文",
    sources: ["[[A.md]]", "[[B.md]]"],
  };
  const path = await repo.create(input);
  const card = (await repo.read(path))!;
  assert.equal(path, "KnowledgeCards/后端/JWT/问题.md");
  assert.deepEqual(
    card.sources.map((x) => x.target),
    ["A.md", "B.md"],
  );
  await assert.rejects(repo.create(input), /同名/);
  const next = await repo.update(card, {
    ...input,
    title: "新问题",
    body: "新内容",
  });
  assert.equal((await repo.read(next))!.body, "新内容");
  await repo.remove(next);
  assert.equal(files.data.get("A.md"), "文章 A");
});
test("写入失败不修改文件；并发编辑不会被旧表单覆盖", async () => {
  const files = new MemoryFiles();
  const repo = new CardRepository(files, codec);
  const input = { title: "问题", body: "原文", sources: [] };
  const path = await repo.create(input);
  const card = (await repo.read(path))!;
  const before = await files.read(path);
  files.failures.add(path);
  await assert.rejects(
    repo.update(card, { ...input, body: "新内容" }),
    /disk full/,
  );
  assert.equal(await files.read(path), before);
  files.failures.clear();
  await repo.update(card, { ...input, body: "外部内容" });
  await assert.rejects(
    repo.update(card, { ...input, body: "旧草稿" }),
    /其他位置修改/,
  );
  assert.equal((await repo.read(path))!.body, "外部内容");
});
test("来源修复仅更新匹配项，用户新改来源不被覆盖", async () => {
  const files = new MemoryFiles();
  const repo = new CardRepository(files, codec);
  const path = await repo.create({
    title: "问题",
    body: "答案",
    sources: ["[[A.md#标题|别名]]", "[[B.md]]"],
  });
  await repo.repairSources(path, new Map([["[[A.md#标题|别名]]", "C.md"]]));
  const card = (await repo.read(path))!;
  assert.deepEqual(
    card.sources.map((x) => x.link),
    ["[[C.md#标题|别名]]", "[[B.md]]"],
  );
  assert.equal(card.body, "答案");
});
test("偏好校验只接受支持值，默认弹窗", () => {
  assert.deepEqual(preferences(null), {
    clickAction: "modal",
    sidebarOpened: false,
  });
  assert.equal(preferences({ clickAction: "unknown" }).clickAction, "modal");
  assert.equal(preferences({ clickAction: "file" }).clickAction, "file");
});
