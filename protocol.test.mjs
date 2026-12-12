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
