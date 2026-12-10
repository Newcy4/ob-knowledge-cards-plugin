import test from "node:test";
import assert from "node:assert/strict";
import { load, dump } from "js-yaml";
import {
  readCard,
  createDocument,
  editDocument,
  splitDocument,
  cardPath,
  parseLink,
  movedPath,
} from "../src/model";

export const codec = { parse: load, stringify: dump };
const resolve = (path: string) => (path === "A.md" ? path : null);

test("普通笔记不会被目录名识别为卡片，目录外标记卡片可识别", () => {
  assert.equal(
    readCard("KnowledgeCards/普通.md", "# 文章", codec, resolve),
    null,
  );
  const card = readCard(
    "其他/问题.md",
    createDocument("答案", [], codec),
    codec,
    resolve,
  )!;
  assert.equal(card.title, "问题");
  assert.equal(card.body, "答案");
  assert.deepEqual(card.sources, []);
});
test("多来源保留失效链接并解析有效链接和锚点别名", () => {
  const card = readCard(
    "Q.md",
    createDocument("正文", ["[[A.md#标题|来源]]", "[[失效.md]]"], codec),
    codec,
    resolve,
  )!;
  assert.deepEqual(
    card.sources.map((x) => x.target),
    ["A.md", null],
  );
  assert.deepEqual(parseLink("[[A.md#标题|来源]]"), {
    path: "A.md",
    suffix: "#标题|来源",
  });
});
test("损坏 YAML、缺失分隔线和非法 sources 拒绝读取，不写文件", () => {
  for (const text of [
    "---\ntype: [\n---\n原文",
    "---\ntype: knowledge-card",
    "---\ntype: knowledge-card\nsources: text\n---\n原文",
  ]) {
    assert.throws(() => readCard("坏.md", text, codec, resolve));
  }
});
test("BOM 和 CRLF 可读取，编辑保留未知嵌套属性", () => {
  const text =
    "\uFEFF---\r\ntype: knowledge-card\r\nsources: []\r\ncustom:\r\n  count: 7\r\n---\r\n正文\r\n";
  assert.equal(readCard("A.md", text, codec, resolve)!.body, "正文\r\n");
  const updated = editDocument(text, "新正文", ["[[A.md]]"], codec);
  const meta = load(splitDocument(updated).yaml!) as Record<string, unknown>;
  assert.deepEqual(meta.custom, { count: 7 });
  assert.equal(readCard("A.md", updated, codec, resolve)!.body, "新正文");
});
test("名称与主题目录防止逃逸、覆盖语义和链接特殊字符", () => {
  assert.equal(cardPath("问题", "后端/JWT"), "KnowledgeCards/后端/JWT/问题.md");
  for (const name of ["", "../A", "Q#A", "A|B", "CON", "a."])
    assert.throws(() => cardPath(name));
  assert.throws(() => cardPath("问题", "../秘密"));
});
test("目录移动按边界处理，不误改相似目录", () => {
  assert.equal(movedPath("a/x.md", "a", "b"), "b/x.md");
  assert.equal(movedPath("abc/x.md", "a", "b"), "abc/x.md");
});
