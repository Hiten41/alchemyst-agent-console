import test from "node:test";
import assert from "node:assert/strict";
import { OrderedBuffer, diffKind } from "./app/ordering.ts";
test("reverse sequence and duplicates", () => {
  const buffer = new OrderedBuffer();
  assert.equal(buffer.received, 0);
  for (const seq of [4, 3, 4, 2]) assert.deepEqual(buffer.accept({ seq }), []);
  assert.deepEqual(
    buffer.accept({ seq: 1 }).map((x) => x.seq),
    [1, 2, 3, 4],
  );
  assert.deepEqual(buffer.accept({ seq: 3 }), []);
  assert.deepEqual(buffer.accept({ seq: 5 }), [{ seq: 5 }]);
});
test("JSON leaf changes distinguish null from absence", () => {
  assert.equal(diffKind(null, undefined), "added");
  assert.equal(diffKind(undefined, null), "removed");
  assert.equal(diffKind(false, true), "changed");
  assert.equal(diffKind("same", "same"), "");
});

test("recorded turns acknowledge distinct calls without timeouts", async () => {
  const { readFile } = await import("node:fs/promises");
  const events = JSON.parse(await readFile(new URL("./media/chaos-log.json", import.meta.url), "utf8"));
  const acknowledged = new Set();
  let turns = 0;
  let lastTurn = 0;
  let covered = 0;
  for (const event of events) {
    assert.notEqual(event.type, "TOOL_ACK_TIMEOUT", JSON.stringify(event));
    if (event.type === "USER_MESSAGE") turns++;
    if (event.type === "TOOL_ACK" && event.verdict === "ok") {
      acknowledged.add(event.data.call_id);
      if (turns > lastTurn) covered++;
      lastTurn = turns;
    }
  }
  assert.ok(covered >= 2 && acknowledged.size >= 2);
});
