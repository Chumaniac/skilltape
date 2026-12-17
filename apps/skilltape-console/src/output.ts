// Keep comparisons linear even for files made up entirely of blank lines.
// Number corresponding lines in the shared prefix and suffix independently.
export function compareOutput(previous: string, current: string) {
  const a = previous.replace(/\r\n?/g, '\n').split('\n')
  const b = current.replace(/\r\n?/g, '\n').split('\n')
  let start = 0
  while (start < a.length && a[start] === b[start]) start++
  let endA = a.length, endB = b.length
  while (endA > start && endB > start && a[endA-1] === b[endB-1]) { endA--; endB-- }
  const lines = []
  for (let i = start; i < Math.max(endA, endB); i++) {
    const before = i < endA ? a[i] : undefined
    const after = i < endB ? b[i] : undefined
    if (before !== after) lines.push({ number: i + 1, before, after })
  }
  return lines
}
