// Patience anchors keep large insertions from shifting every subsequent line.
// Index only the differing middle. The two inputs are capped at 65,536 characters each.
function anchors(a: string[], b: string[], start: number, endA: number, endB: number) {
  const matches: { left: number, right: number }[] = []
  if (endA === start || endB === start || Math.max(endA, endB) - start <= 12) return matches
  const unique = (lines: string[], end: number) => {
    const positions = new Map<string, number>()
    for (let i = start; i < end; i++) {
      const line = lines[i]
      positions.set(line, positions.has(line) ? -1 : i)
    }
    return positions
  }
  const left = unique(a, endA), right = unique(b, endB)
  // Keep a longest increasing sequence of unambiguous matches in original order.
  const tails: number[] = [], previous: number[] = []
  for (const [line, i] of left) {
    const j = right.get(line)
    if (i < 0 || j === undefined || j < 0) continue
    // Ordered traces append directly, leaving binary search for moved lines.
    let high = tails.length
    let low = high && matches[tails[high - 1]].right < j ? high : 0
    while (low < high) {
      const mid = (low + high) >>> 1
      if (matches[tails[mid]].right < j) low = mid + 1
      else high = mid
    }
    previous.push(low === 0 ? -1 : tails[low - 1])
    tails[low] = matches.length
    matches.push({left: i, right: j})
  }
  const ordered = []
  for (let i = tails.at(-1) ?? -1; i >= 0; i = previous[i]) ordered.push(matches[i])
  return ordered.reverse()
}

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
  const groups: number[] = []
  let left = start, right = start
  let added = 0, removed = 0
  function append(takeLeft: boolean, takeRight: boolean) {
    const before = takeLeft ? a[left] : undefined
    const after = takeRight ? b[right] : undefined
    rows.push({ left: takeLeft ? left++ : undefined, right: takeRight ? right++ : undefined })
    if (!takeLeft) added++
    if (!takeRight) removed++
    if (before !== after) {
      if (lines.at(-1)?.number !== rows.length - 1) groups.push(lines.length)
      lines.push({ number: rows.length, before, after })
    }
  }
  // Trim repeated matching tails inside each gap before trying a bounded local search.
  function gap(stopA: number, stopB: number) {
    const boundary = stopA
    while (left < stopA && right < stopB && a[left] === b[right]) append(true, true)
    while (left < stopA && right < stopB && a[stopA-1] === b[stopB-1]) { stopA--; stopB-- }
    while (left < stopA && right < stopB) {
      if (a[left] !== b[right]) {
        let skip = 0
        for (let n = 1; n <= 12; n++) {
          const insert = right + n < stopB && a[left] === b[right+n]
          const remove = left + n < stopA && a[left+n] === b[right]
          if (insert || remove) {
            // Ambiguous repeated lines: prefer a replacement.
            if (insert !== remove) skip = insert ? n : -n
            break
          }
          if (left+n < stopA && right+n < stopB && a[left+n] === b[right+n]) break
        }
        if (skip) {
          for (let n = 0; n < Math.abs(skip); n++) append(skip < 0, skip > 0)
          continue
        }
      }
      append(true, true)
    }
    while (left < stopA) append(true, false)
    while (right < stopB) append(false, true)
    while (left < boundary) append(true, true)
  }
  for (const anchor of anchors(a, b, start, endA, endB)) {
    gap(anchor.left, anchor.right)
    append(true, true)
  }
  gap(endA, endB)
  for (let i = 0; i < a.length - endA; i++) rows.push({ left: endA + i, right: endB + i })
  return { lines, groups, rows, a, b, added, removed }
}

export function compareOutput(previous: string, current: string) {
  return alignedOutput(previous, current).lines
}

// Search the actual changed text, never our placeholder for a missing line.
export type SearchScope = 'both' | 'before' | 'after'
export function searchChanges(lines: ReturnType<typeof alignedOutput>['lines'], query: string, scope: SearchScope = 'both') {
  const needle = query.toLowerCase()
  const hits: number[] = []
  if (needle) lines.forEach(({ before, after }, index) => {
    if ((scope !== 'after' && before?.toLowerCase().includes(needle)) ||
        (scope !== 'before' && after?.toLowerCase().includes(needle))) hits.push(index)
  })
  return hits
}

function lowerBound(hits: number[], current: number) {
  let lo = 0, hi = hits.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (hits[mid] < current) lo = mid + 1
    else hi = mid
  }
  return lo
}

export function hitPosition(hits: number[], current: number) {
  const i = lowerBound(hits, current)
  return hits[i] === current ? i + 1 : 0
}

export function nextHit(hits: number[], current: number, direction: -1 | 1) {
  if (!hits.length) return undefined
  const lo = lowerBound(hits, direction === 1 ? current + 1 : current)
  return direction === 1 ? hits[lo % hits.length] : hits[(lo || hits.length) - 1]
}

// Build a report only on request. An empty list never falls back to the full log.
export function changeReport({ lines, rows, a, b }: ReturnType<typeof alignedOutput>, hits?: number[]) {
  function entry(index: number) {
    const { left, right } = rows[lines[index].number - 1]
    return {
      before: left === undefined ? null : { line: left + 1, text: a[left] },
      after: right === undefined ? null : { line: right + 1, text: b[right] },
    }
  }
  return hits ? hits.map(entry) : lines.map((_, i) => entry(i))
}

// Coordinates refer to source files, even when an insertion shifts the two sides.
export function lineIndex({ lines, rows }: ReturnType<typeof alignedOutput>, hits?: number[]) {
  function entry(index: number) {
    const { left, right } = rows[lines[index].number - 1]
    return { before: left === undefined ? null : left + 1, after: right === undefined ? null : right + 1 }
  }
  return hits ? hits.map(entry) : lines.map((_, i) => entry(i))
}

type Comparison = ReturnType<typeof alignedOutput>
type Side = 'left' | 'right'
// Build only the requested side. Weak keys release both indices with the old comparison.
// Values are change indices plus one, leaving zero for an unchanged source line.
const jumps = new WeakMap<Comparison, Partial<Record<Side, Uint32Array>>>()

export function findChange(comparison: Comparison, side: Side, line: number, orNext = false) {
  const length = side === 'left' ? comparison.a.length : comparison.b.length
  if (!Number.isSafeInteger(line) || line < 1 || line > length) return -1
  let sides = jumps.get(comparison)
  if (!sides) {
    sides = {}
    jumps.set(comparison, sides)
  }
  let index = sides[side]
  if (!index) {
    index = new Uint32Array(length)
    for (let i = 0; i < comparison.lines.length; i++) {
      const source = comparison.rows[comparison.lines[i].number - 1][side]
      if (source !== undefined) index[source] = i + 1
    }
    sides[side] = index
  }
  let pos = line - 1
  if (orNext) while (pos < length && !index[pos]) pos++
  return (index[pos] ?? 0) - 1
}
