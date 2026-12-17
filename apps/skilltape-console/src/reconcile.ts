export interface Quantity {
  item: string;
  quantity: number;
}
export interface Request {
  expected: Quantity[];
  received: Quantity[];
}
// The largest quantity one row may hold.
export const rowLimit = 1_000_000_000;
const utf8 = new TextEncoder();
// A UTF-16 code unit needs at most three UTF-8 bytes, so 42 always fit.
export const validItem = (item: unknown): item is string =>
  typeof item === "string" && !!item.trim() &&
  (item.length <= 42 || (item.length <= 128 && utf8.encode(item).length <= 128)) && !/[\u0000-\u001f\u007f]/.test(item);
export const validQuantity = (value: number) =>
  Number.isSafeInteger(value) && value >= 0 && value <= rowLimit;
export function reconcile(value: unknown) {
  if (!value || typeof value !== "object")
    throw Error("请使用包含 expected 和 received 列表的对象。");
  const request = value as Request;
  if (
    !Array.isArray(request.expected) ||
    !request.expected.length ||
    request.expected.length > 1000 ||
    !Array.isArray(request.received) ||
    request.received.length > 1000
  )
    throw Error("应有列表须为1–1,000行，实收列表最多1,000行。");
  const totals = new Map<
    string,
    { item: string; expected: number; received: number }
  >();
  for (const side of ["expected", "received"] as const)
    for (const row of request[side]) {
      if (
        !row ||
        !validItem(row.item) ||
        !validQuantity(row.quantity)
      )
        throw Error(
          "每行须包含物品名称（1–128字节）及0至1,000,000,000之间的整数数量。",
        );
      const previous = totals.get(row.item) ?? {
        item: row.item,
        expected: 0,
        received: 0,
      };
      previous[side] += row.quantity;
      totals.set(row.item, previous);
    }
  const rows = [...totals.values()]
    .sort((a, b) => (a.item < b.item ? -1 : a.item > b.item ? 1 : 0))
    .map((r) => ({ ...r, difference: r.received - r.expected }));
  return {
    scenario: "reconcile" as const,
    balanced: rows.every((r) => r.difference === 0),
    rows,
  };
}
// Rows for the item editor: one per item, as in the result. Where an item's rows add up past the
// limit for one row, its rows stay as entered and are paired by position instead, so the editor
// never holds a quantity that the calculation would refuse.
export function editorRows(request: Request) {
  const { rows } = reconcile(request);
  let overflow: Map<string, { expected: number[]; received: number[] }> | undefined;
  return rows.flatMap(({ item, expected, received }) => {
    if (expected <= rowLimit && received <= rowLimit) return { item, expected, received };
    if (!overflow) {
      overflow = new Map();
      for (const row of rows) {
        if (row.expected > rowLimit || row.received > rowLimit) {
          overflow.set(row.item, { expected: [], received: [] });
        }
      }
      for (const side of ["expected", "received"] as const) {
        for (const { item, quantity } of request[side]) {
          overflow.get(item)?.[side].push(quantity);
        }
      }
    }
    const { expected: expectedRows, received: receivedRows } = overflow.get(item)!;
    return Array.from({ length: Math.max(expectedRows.length, receivedRows.length) }, (_, index) => ({
      item,
      expected: expectedRows[index] ?? 0,
      received: receivedRows[index] ?? 0,
    }));
  });
}
export const example: Request = {
  expected: [
    { item: "笔记本", quantity: 5 },
    { item: "铅笔", quantity: 10 },
  ],
  received: [
    { item: "笔记本", quantity: 4 },
    { item: "铅笔", quantity: 10 },
  ],
};

type Reconciled = ReturnType<typeof reconcile>;

// Compare reconciled totals, including rows where both quantities moved equally.
export function inventoryChanges(previous: Reconciled, current: Reconciled) {
  const before = new Map(previous.rows.map(row => [row.item, row]));
  const after = new Map(current.rows.map(row => [row.item, row]));
  const names = new Set([...before.keys(), ...after.keys()]);
  const changes = [];
  for (const item of [...names].sort()) {
    const from = before.get(item), to = after.get(item);
    if (from && to && from.expected === to.expected && from.received === to.received) continue;
    changes.push({item, before: from ?? null, after: to ?? null});
  }
  return changes;
}

// Quoting alone does not stop a spreadsheet from evaluating a formula.
export function itemCell(item: string) {
  const literal = /^\s*[=+@\-＝＋＠－]/u.test(item) ? "'" + item : item;
  return '"' + literal.replaceAll('"', '""') + '"';
}

export function changeCsv(changes: ReturnType<typeof inventoryChanges>) {
  const rows = changes.map(({item, before, after}) => [
    itemCell(item), !before ? "新增" : !after ? "移除" : "修改",
    before?.expected, after?.expected, before?.received, after?.received,
  ].join(","));
  return ["物品,变化,原应有,现应有,原实收,现实收", ...rows, ""].join("\r\n");
}
