import test from "node:test";
import assert from "node:assert/strict";
import { CardService } from "../src/service";
import { CardRepository } from "../src/repository";
import { MemoryFiles, codec } from "./memory-files";

async function fixture() {
  const files = new MemoryFiles();
  files.data.set("a/A.md", "文章");
  files.data.set("b/A.md", "同名文章");
  const repo = new CardRepository(files, codec);
  const service = new CardService(repo);
  const path = await repo.create({
    title: "JWT",
    topic: "后端",
    body: "Refresh Token",
    sources: ["[[a/A.md]]", "[[b/A.md]]"],
  });
  await service.rebuild();
  return { files, repo, service, path };
}
test("重建、组合查询、原生增改删与目录边界", async () => {
  const { files, repo, service, path } = await fixture();
  assert.equal(
    service.query({ text: "refresh", directory: "KnowledgeCards" }).length,
    1,
  );
  assert.equal(service.query({ directory: "Knowledge" }).length, 0);
  const p = await repo.create({ title: "其他", body: "内容", sources: [] });
  await service.refresh(p);
  assert.equal(service.cards.size, 2);
  await files.trash(path);
  await service.deleted(path);
  assert.equal(service.cards.size, 1);
  await service.rebuild();
  assert.equal(service.cards.size, 1);
});
test("连续文章重命名、文件夹移动，只改正确来源", async () => {
  const { files, repo, service, path } = await fixture();
  await files.rename("a/A.md", "a/B.md");
  const first = service.renamed("a/A.md", "a/B.md");
  await files.rename("a/B.md", "c/B.md");
  const second = service.renamed("a", "c");
  await Promise.all([first, second]);
  const card = (await repo.read(path))!;
  assert.deepEqual(
    card.sources.map((s) => s.link),
    ["[[c/B.md]]", "[[b/A.md]]"],
  );
  assert.equal(service.query({ source: "c/B.md" }).length, 1);
  assert.equal(card.body, "Refresh Token");
});
test("原生先更新链接时跳过，用户换掉来源也不覆盖", async () => {
  const { files, repo, service, path } = await fixture();
  await files.rename("a/A.md", "a/B.md");
  await files.patchSources(path, (links) =>
    links.map((x) => (x === "[[a/A.md]]" ? "[[a/B.md]]" : x)),
  );
  files.failures.add(path);
  await service.renamed("a/A.md", "a/B.md");
  assert.equal(service.issues.size, 0); // no redundant write, despite write failure injection
  assert.equal((await repo.read(path))!.sources[0]!.target, "a/B.md");
});
test("批量部分失败可重试；成功项和无关内容保留", async () => {
  const { files, repo, service, path } = await fixture();
  const other = await repo.create({
    title: "第二张",
    body: "保留",
    sources: ["[[a/A.md]]"],
  });
  await service.refresh(other);
  files.failures.add(path);
  await files.rename("a/A.md", "a/B.md");
  await service.renamed("a/A.md", "a/B.md");
  assert.equal(service.issues.size, 1);
  assert.equal((await repo.read(other))!.sources[0]!.link, "[[a/B.md]]");
  files.failures.clear();
  await service.retry();
  assert.equal(service.issues.size, 0);
  assert.equal((await repo.read(path))!.sources[0]!.link, "[[a/B.md]]");
});
test("删除来源保留链接和卡片，重建可恢复失效状态", async () => {
  const { files, repo, service, path } = await fixture();
  await files.trash("a/A.md");
  await service.deleted("a/A.md");
  assert.equal(service.cards.get(path)!.sources[0]!.target, null);
  assert.equal((await repo.read(path))!.sources[0]!.link, "[[a/A.md]]");
  await service.rebuild();
  assert.equal(service.cards.size, 1);
});
test("修复失败后来源被删除，卡片仍显示来源失效", async () => {
  const { files, service, path } = await fixture();
  files.failures.add(path);
  await files.rename("a/A.md", "a/B.md");
  await service.renamed("a/A.md", "a/B.md");
  await files.trash("a/B.md");
  await service.deleted("a/B.md");
  assert.equal(service.cards.get(path)!.sources[0]!.target, null);
  assert.equal(service.cards.get(path)!.sources[0]!.link, "[[a/A.md]]");
});
