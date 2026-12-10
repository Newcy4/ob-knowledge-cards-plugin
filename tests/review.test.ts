import test from "node:test";
import assert from "node:assert/strict";
import { sample, PracticeSession } from "../src/review";

test("随机批次限定范围、最多五张、无重复且不修改原集合", () => {
  const items = Array.from({ length: 12 }, (_, i) => `card-${i}`);
  const batch = sample(items, 5, () => 0.4);
  assert.equal(batch.length, 5);
  assert.equal(new Set(batch).size, 5);
  assert.ok(batch.every((x) => items.includes(x)));
  assert.equal(items[0], "card-0");
  assert.deepEqual(sample([], 5), []);
  assert.equal(sample(items.slice(0, 2), 5).length, 2);
});
test("练习先隐藏答案，显示后才能下一张，最后完成与新轮重置", () => {
  const round = new PracticeSession(["a", "b"]);
  assert.equal(round.current, "a");
  assert.equal(round.revealed, false);
  round.next();
  assert.equal(round.current, "a");
  round.reveal();
  round.next();
  assert.equal(round.current, "b");
  assert.equal(round.revealed, false);
  round.reveal();
  round.next();
  assert.equal(round.done, true);
  round.next();
  assert.equal(round.index, 2);
  const next = new PracticeSession(["b", "a"]);
  assert.equal(next.index, 0);
  assert.equal(next.revealed, false);
});
test("空范围完成，已删除的练习卡片跳过且不泄露下一题答案", () => {
  assert.equal(new PracticeSession([]).done, true);
  const round = new PracticeSession(["a", "b"]);
  round.reveal();
  round.skipMissing(new Set(["b"]));
  assert.equal(round.current, "b");
  assert.equal(round.revealed, false);
  round.skipMissing(new Set());
  assert.equal(round.done, true);
});
