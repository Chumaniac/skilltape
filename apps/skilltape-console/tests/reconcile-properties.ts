// Seeded property checks for the quantity reconciliation. Run with: node tests/reconcile-properties.ts
import assert from "node:assert/strict";
import { reconcile, type Quantity, type Request } from "../src/reconcile.ts";

// mulberry32: the same seed always produces the same cases.
function generator(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const random = generator(20261208);
const int = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
const pick = <T>(list: readonly T[]) => list[int(0, list.length - 1)]!;
function shuffled<T>(list: readonly T[]) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = int(0, i);
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

// Names that differ only by case, spacing or Unicode form stay different items, as do object keys
// with a special meaning in JavaScript.
const names = [
  "a", "A", "a ", " a", "b", "笔记本", "铅笔", "é", "e" + String.fromCharCode(0x301), "<script>", "=SUM(A1)", "__proto__",
  "constructor", "toString", "😀", "x".repeat(128), "十".repeat(42),
];
const quantity = () => pick([0, 0, 1, 2, int(0, 50), int(0, 1_000_000_000), 1_000_000_000]);
const rows = (count: number): Quantity[] =>
  Array.from({ length: count }, () => ({ item: pick(names), quantity: quantity() }));
const request = (): Request => ({ expected: rows(int(1, 12)), received: rows(int(0, 12)) });
const sum = (list: Quantity[]) => list.reduce((total, row) => total + row.quantity, 0);
function frozen<T>(value: T): T {
  if (value && typeof value === "object") {
    Object.values(value).forEach(frozen);
    Object.freeze(value);
  }
  return value;
}

let withinRowLimit = 0;
for (let round = 0; round < 3000; round++) {
  const input = frozen(request());
  const result = reconcile(input);
  const label = JSON.stringify(input);

  // Nothing is lost or invented: each side keeps its total, and every named item has one row.
  assert.equal(sum(input.expected), result.rows.reduce((t, r) => t + r.expected, 0), label);
  assert.equal(sum(input.received), result.rows.reduce((t, r) => t + r.received, 0), label);
  const items = new Set([...input.expected, ...input.received].map((row) => row.item));
  assert.deepEqual(new Set(result.rows.map((row) => row.item)), items, label);
  assert.equal(result.rows.length, items.size, label);

  // Rows are in one fixed order, and the summary agrees with the rows.
  for (let i = 1; i < result.rows.length; i++)
    assert.ok(result.rows[i - 1]!.item < result.rows[i]!.item, label);
  for (const row of result.rows) {
    assert.equal(row.difference, row.received - row.expected, label);
    assert.ok(Number.isSafeInteger(row.expected) && Number.isSafeInteger(row.received), label);
  }
  assert.equal(result.balanced, result.rows.every((row) => row.difference === 0), label);

  // The order of the input rows and how a quantity is split across rows do not matter.
  assert.deepEqual(
    reconcile({ expected: shuffled(input.expected), received: shuffled(input.received) }),
    result,
    label,
  );
  const split = input.expected.flatMap((row) => {
    const first = int(0, row.quantity);
    return [{ item: row.item, quantity: first }, { item: row.item, quantity: row.quantity - first }];
  });
  assert.deepEqual(reconcile({ expected: split, received: input.received }), result, label);

  // The page rebuilds its form from the result rows; doing so gives the same result again as long as
  // every item's total stays within the limit for one row. Repeated rows of one item can add up past
  // that limit; the rebuilt list is then refused, which is why this check is conditional.
  if (result.rows.every((row) => row.expected <= 1_000_000_000 && row.received <= 1_000_000_000)) {
    withinRowLimit += 1;
    assert.deepEqual(
      reconcile({
        expected: result.rows.map((row) => ({ item: row.item, quantity: row.expected })),
        received: result.rows.map((row) => ({ item: row.item, quantity: row.received })),
      }),
      result,
      label,
    );
  }

  // A saved record is accepted again only if recalculating its stored input gives the same text.
  assert.equal(JSON.stringify(reconcile(JSON.parse(JSON.stringify(input)))), JSON.stringify(result), label);
}
assert.ok(withinRowLimit > 1000, "too few cases reached the form check");

// Swapping the two sides negates every difference.
for (let round = 0; round < 500; round++) {
  const input = request();
  if (!input.received.length) continue;
  const forward = reconcile(input);
  const backward = reconcile({ expected: input.received, received: input.expected });
  assert.deepEqual(backward.rows.map((row) => row.difference), forward.rows.map((row) => -row.difference || 0));
  assert.equal(backward.balanced, forward.balanced);
}

// The stated limits are accepted exactly at the edge and refused one step past it.
const one = (item: string, amount: number) => ({ expected: [{ item, quantity: amount }], received: [] });
const many = (count: number) => Array.from({ length: count }, (_, i) => ({ item: "i" + i, quantity: 1 }));
reconcile(one("x".repeat(128), 1_000_000_000));
reconcile(one("十".repeat(42), 0)); // 126 bytes
reconcile({ expected: many(1000), received: many(1000) });
const refused: unknown[] = [
  null, undefined, 0, "text", [], {}, { expected: [] }, { expected: "a", received: [] },
  { expected: [{ item: "a", quantity: 1 }] },
  { expected: [{ item: "a", quantity: 1 }], received: "a" },
  { expected: many(1001), received: [] },
  { expected: many(1), received: many(1001) },
  { expected: [null], received: [] },
  { expected: [, { item: "a", quantity: 1 }], received: [] },
  one("x".repeat(129), 1), one("十".repeat(43), 1), one("", 1), one("   ", 1),
  one("a\nb", 1), one("a\u0000", 1), one("a\u007f", 1),
  one("a", -1), one("a", 1.5), one("a", 1_000_000_001), one("a", 2 ** 53), one("a", NaN),
  one("a", Infinity),
  { expected: [{ item: 1, quantity: 1 }], received: [] },
  { expected: [{ item: "a", quantity: "1" }], received: [] },
  { expected: [{ item: "a" }], received: [] },
  { expected: [{ item: "a", quantity: 1 }], received: [{ item: "b", quantity: -1 }] },
];
for (const value of refused) assert.throws(() => reconcile(value), Error, JSON.stringify(value));

// Hostile mixtures either give a complete result or are refused; they never give a partial one.
const odd = [null, undefined, 1, -1, 1.5, NaN, "1", "", " ", "a", {}, [], true, 2 ** 53, "a\tb"];
for (let round = 0; round < 3000; round++) {
  const row = () => (random() < 0.2 ? pick(odd) : { item: random() < 0.3 ? pick(odd) : pick(names), quantity: random() < 0.3 ? pick(odd) : quantity() });
  const value = { expected: Array.from({ length: int(0, 4) }, row), received: Array.from({ length: int(0, 4) }, row) };
  let result;
  try {
    result = reconcile(value);
  } catch (error) {
    assert.ok(error instanceof Error && error.message.length > 0);
    continue;
  }
  for (const entry of result.rows) {
    assert.equal(typeof entry.item, "string");
    assert.ok(Number.isSafeInteger(entry.expected) && Number.isSafeInteger(entry.received) && Number.isSafeInteger(entry.difference));
  }
}

console.log("PASS: totals kept, one ordered row per item, order and split independence, limits and refusals");
