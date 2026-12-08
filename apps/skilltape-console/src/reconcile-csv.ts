import { rowLimit, validItem, type Request } from "./reconcile";

export const csvByteLimit = 256_000;
export const csvHeader = "物品,应有数量,实收数量";
// An item cannot contain a line break. Physical line numbers remain stable even with blank lines.
const field = '("(?:[^"]|"")*"|[^",]*)';
const record = new RegExp(`^${field},${field},${field}$`);

export function previewReconciliationCsv(text: string) {
  const request: Request = { expected: [], received: [] };
  const lines: number[] = [];
  const issues: string[] = [];
  const counts = new Map<string, number>();
  const rows = text.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/);
  if (rows.shift()?.trim() !== csvHeader) issues.push(`第 1 行须为 ${csvHeader}。`);

  let count = 0;
  for (const [index, raw] of rows.entries()) {
    if (!raw.trim()) continue;
    const line = index + 2;
    if (++count > 1000) {
      issues.push(`第 ${line} 行超出 1,000 行的导入上限。`);
      break;
    }
    const cells = raw.match(record)?.slice(1).map(value =>
      value.startsWith('"') ? value.slice(1, -1).replaceAll('""', '"') : value,
    );
    if (!cells) {
      issues.push(`第 ${line} 行须有三列。带逗号的名称请用双引号括起。`);
      continue;
    }
    const [item, expected, received] = cells;
    if (!validItem(item)) {
      issues.push(`第 ${line} 行的物品名称须为 1–128 字节且不能包含控制字符。`);
      continue;
    }
    if ([expected, received].some(value => !/^\d+$/.test(value.trim()) || Number(value) > rowLimit)) {
      issues.push(`第 ${line} 行的数量须为 0 至 1,000,000,000 的整数。`);
      continue;
    }
    request.expected.push({ item, quantity: Number(expected) });
    request.received.push({ item, quantity: Number(received) });
    lines.push(line);
    counts.set(item, (counts.get(item) ?? 0) + 1);
  }
  if (!lines.length && !issues.length) issues.push("清单至少需要一条物品记录。");
  const duplicates = [...counts].filter(([, count]) => count > 1).map(([name]) => name);
  return { request, lines, issues, duplicates };
}
