// Keep comparisons linear even for files made up entirely of blank lines.
// Number corresponding lines in the shared prefix and suffix independently.
export function alignedOutput(previous: string, current: string) {
  const a = previous.replace(/\r\n?/g, '\n').split('\n')
  const b = current.replace(/\r\n?/g, '\n').split('\n')
  let start = 0
  while (start < a.length && a[start] === b[start]) start++
  let endA = a.length, endB = b.length
  while (endA > start && endB > start && a[endA-1] === b[endB-1]) { endA--; endB-- }
  const lines: { number: number, before: string | undefined, after: string | undefined }[] = []
  const rows: {left: number | undefined, right: number | undefined}[] = []
  for (let i = 0; i < start; i++) rows.push({ left: i, right: i })
  // Find a nearby matching line after an insertion or deletion. Look ahead at
  // most 12 rows on either side so large unrelated logs stay linear in size.
  let left = start, right = start
  let added = 0, removed = 0
  function append(takeLeft: boolean, takeRight: boolean) {
    const before = takeLeft ? a[left] : undefined
    const after = takeRight ? b[right] : undefined
    rows.push({ left: takeLeft ? left++ : undefined, right: takeRight ? right++ : undefined })
    if (!takeLeft) added++
    if (!takeRight) removed++
    if (before !== after) lines.push({ number: rows.length, before, after })
  }
  while (left < endA && right < endB) {
    if (a[left] !== b[right]) {
      let skip = 0
      for (let n = 1; n <= 12; n++) {
        const insert = right + n < endB && a[left] === b[right+n]
        const remove = left + n < endA && a[left+n] === b[right]
        if (insert || remove) {
          // Ambiguous repeated lines: prefer a replacement.
          if (insert !== remove) skip = insert ? n : -n
          break
        }
        if (left+n < endA && right+n < endB && a[left+n] === b[right+n]) break
      }
      if (skip) {
        for (let n = 0; n < Math.abs(skip); n++) append(skip < 0, skip > 0)
        continue
      }
    }
    append(true, true)
  }
  while (left < endA) append(true, false)
  while (right < endB) append(false, true)
  for (let i = 0; i < a.length - endA; i++) rows.push({ left: endA + i, right: endB + i })
  return { lines, rows, a, b, added, removed }
}

export function compareOutput(previous: string, current: string) {
  return alignedOutput(previous, current).lines
}
