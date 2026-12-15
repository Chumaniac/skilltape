import assert from "node:assert/strict";
import { editorRows, reconcile, example, rowLimit, validItem } from "../src/reconcile.ts";
assert.ok(validItem("米".repeat(42) + "ab"));
assert.ok(!validItem("米".repeat(43)));
assert.ok(validItem("📦".repeat(32)));
assert.ok(!validItem("📦".repeat(32) + "a"));
const result = reconcile(example);
assert.equal(result.balanced, false);
assert.equal(result.rows[0]?.difference, -1);
assert.equal(
  reconcile({
    expected: [
      { item: "a", quantity: 1 },
      { item: "a", quantity: 2 },
    ],
    received: [{ item: "a", quantity: 3 }],
  }).balanced,
  true,
);
assert.throws(() =>
  reconcile({ expected: [{ item: "a", quantity: -1 }], received: [] }),
);
assert.throws(() => reconcile({ expected: [], received: [] }));
assert.throws(() =>
  reconcile({ expected: [{ item: "a", quantity: Infinity }], received: [] }),
);
assert.throws(() =>
  reconcile({
    expected: [{ item: "a".repeat(129), quantity: 1 }],
    received: [],
  }),
);
assert.equal(
  reconcile({
    expected: [{ item: "a", quantity: 0 }],
    received: [{ item: "<script>", quantity: 3 }],
  }).rows.length,
  2,
);
const manyItems = Array.from({ length: 500 }, (_, index) => `item-${String(index).padStart(3, "0")}`);
const manyRows = {
  expected: manyItems.flatMap((item) => [{ item, quantity: rowLimit }, { item, quantity: 2 }]),
  received: [...manyItems].reverse().map((item) => ({ item, quantity: 3 })),
};
assert.deepEqual(editorRows(manyRows), manyItems.flatMap((item) => [
  { item, expected: rowLimit, received: 3 },
  { item, expected: 2, received: 0 },
]));
console.log(
  "PASS: reconciliation, duplicate totals, literal item names and invalid inputs",
);
