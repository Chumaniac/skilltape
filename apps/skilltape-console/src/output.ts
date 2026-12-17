// Keep comparisons linear even for files made up entirely of blank lines.
// Number corresponding lines in the shared prefix and suffix independently.
export function alignedOutput(previous: string, current: string) {
  const a = previous.replace(/\r\n?/g, '\n').split('\n')
  const b = current.replace(/\r\n?/g, '\n').split('\n')
  let start = 0
  while (start < a.length && a[start] === b[start]) start++
  let endA = a.length, endB = b.length
  while (endA > start && endB > start && a[endA-1] === b[endB-1]) { endA--; endB-- }
  const lines = []
  const rows = []
  for (let i = 0; i < start; i++) rows.push({ left: i, right: i })
  for (let i = start; i < Math.max(endA, endB); i++) {
    const before = i < endA ? a[i] : undefined
    const after = i < endB ? b[i] : undefined
    rows.push({ left: i < endA ? i : undefined, right: i < endB ? i : undefined })
    if (before !== after) lines.push({ number: i + 1, before, after })
  }
  for (let i = 0; i < a.length - endA; i++) rows.push({ left: endA + i, right: endB + i })
  return { lines, rows, a, b }
}

export function compareOutput(previous: string, current: string) {
  return alignedOutput(previous, current).lines
}
