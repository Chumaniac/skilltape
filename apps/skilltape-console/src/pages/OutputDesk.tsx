import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { example, reconcile } from '../reconcile'
import { alignedOutput, searchChanges, nextHit, changeReport, lineIndex, findChange, hitPosition, type SearchScope } from '../output'
import { download } from '../download'
import { ReviewTransfer } from './ReviewTransfer'
import '../output.css'

function runSample(received: number) {
  const result = reconcile({
    ...example, received: example.received.map((row, i) => i ? row : { ...row, quantity: received }),
  })
  const rows = result.rows.map(row => [row.item, '应有 ' + row.expected, '实收 ' + row.received].join('   '))
  return ['核对库存  /  ' + rows.length + ' 项', ...rows, result.balanced ? '全部相符' : '请核对实收数量'].join('\n')
}
const recording = runSample(4)
const firstReplay = runSample(5)
type Snapshot = { text: string; action: '导入' | '粘贴'; redo: boolean }
const limit = 65536
const display = (line?: string) => line === undefined ? '（没有这一行）' : line === '' ? '（空行）' : line

// Keep the original diff mark intact even when the search spans its boundary.
function changedText(value: string | undefined, other: string | undefined, keyword: string) {
  if (!value) return <mark>{display(value)}</mark>
  const matches: [number, number][] = []
  if (keyword) {
    const text = value.toLowerCase(), needle = keyword.toLowerCase()
    // A pasted line can contain 65,536 identical characters. Bound the DOM per cell.
    const offsets: number[] = []
    if (text.length !== value.length) {
      let i = 0
      for (const letter of value) {
        for (let j = 0; j < letter.toLowerCase().length; j++) offsets.push(i)
        i += letter.length
      }
      offsets.push(i)
    }
    for (let pos = text.indexOf(needle); pos >= 0 && matches.length < 64; pos = text.indexOf(needle, pos + needle.length)) {
      let end = pos + needle.length
      while (end < offsets.length && offsets[end] === offsets[end - 1]) end++
      matches.push([offsets[pos] ?? pos, offsets[end] ?? end])
    }
  }
  function part(from: number, to: number) {
    const nodes = []
    let cursor = from
    for (const [a,b] of matches) {
      if (a >= to) break
      if (b <= cursor) continue
      const at = Math.max(a, cursor)
      nodes.push(value!.slice(cursor, at), <span className="find-ink" key={at}>{value!.slice(at, Math.min(b, to))}</span>)
      cursor = Math.min(b, to)
    }
    return <>{nodes}{value!.slice(cursor, to)}</>
  }
  if (other === undefined) return <mark>{part(0, value.length)}</mark>
  const left = Array.from(value), right = Array.from(other)
  let start = 0, tail = 0
  while (start < Math.min(left.length, right.length) && left[start] === right[start]) start++
  while (tail < Math.min(left.length, right.length) - start && left.at(-1-tail) === right.at(-1-tail)) tail++
  const begin = left.slice(0, start).join('').length
  const end = value.length - left.slice(left.length - tail).join('').length
  return <>{part(0, begin)}<mark>{part(begin, end)}</mark>{part(end, value.length)}</>
}

export function OutputDesk() {
  const [before, setBefore] = useState(recording)
  const [after, setAfter] = useState(firstReplay)
  const [comparison, setComparison] = useState(() => alignedOutput(recording, firstReplay))
  const { lines: runs, rows, a, b } = comparison
  const [editing, setEditing] = useState(false)
  const [changedOnly, setChangedOnly] = useState(false)
  const [inline, setInline] = useState(false)
  const [offset, setOffset] = useState(0)
  const [index, setIndex] = useState(0)
  // One byte per change. A fresh comparison invalidates line identities.
  const [review, setReview] = useState(() => ({ flags: new Uint8Array(runs.length), count: 0 }))
  // Review pins are scoped to this pair of logs, never written to storage.
  const [pins, setPins] = useState<number[]>([])
  const [beforeBatch, setBeforeBatch] = useState<number[] | null>(null)
  function insertionPoint(target: number) {
    let low = 0, high = pins.length
    while (low < high) {
      const mid = (low + high) >>> 1
      if (pins[mid] < target) low = mid + 1
      else high = mid
    }
    return low
  }
  const pinPosition = insertionPoint(index)
  const pinned = pins[pinPosition] === index
  function togglePin() {
    const next = pins.slice()
    if (pinned) next.splice(pinPosition, 1)
    else next.splice(pinPosition, 0, index)
    setBeforeBatch(null)
    setPins(next)
  }
  function markCurrent() {
    const flags = review.flags.slice()
    flags[index] ^= 1
    setReview({ flags, count: review.count + (flags[index] ? 1 : -1) })
  }
  function nextPending() {
    const next = review.flags.indexOf(0, index + 1)
    go(next < 0 ? review.flags.indexOf(0) : next)
  }
  const [jumpError, setJumpError] = useState('')
  const [nearby, setNearby] = useState(-1)
  function resetJump() {
    setJumpError('')
    setNearby(-1)
  }
  const [keyword, setKeyword] = useState('')
  const [mode, setMode] = useState<'change' | 'group' | 'match'>('change')
  const searchAnchor = useRef<number | null>(null)
  function updateSearch(text: string, filtered = changedOnly) {
    if (text && !keyword) searchAnchor.current = index
    if (!text) {
      go(searchAnchor.current ?? index, filtered)
      searchAnchor.current = null
    }
    setKeyword(text)
    setMode(text ? 'match' : 'change')
  }
  const [scope, setScope] = useState<SearchScope>('both')
  const hits = useMemo(() => searchChanges(runs, keyword, scope), [runs, keyword, scope])
  const canPinMatches = useMemo(() => {
    let cursor = 0
    for (const hit of hits) {
      while (pins[cursor] < hit) cursor++
      if (pins[cursor] !== hit) return true
    }
    return false
  }, [hits, pins])
  function pinMatches() {
    // Both lists are sorted by source position. Keep just one undo snapshot.
    const merged: number[] = []
    let cursor = 0
    for (const hit of hits) {
      while (pins[cursor] < hit) merged.push(pins[cursor++])
      if (pins[cursor] === hit) cursor++
      merged.push(hit)
    }
    while (cursor < pins.length) merged.push(pins[cursor++])
    setBeforeBatch(pins)
    setPins(merged)
  }
  const position = hitPosition(hits, index)
  function find(direction: 1 | -1) {
    const target = nextHit(hits, index, direction)
    if (target !== undefined) go(target)
  }
  const [exampleMode, setExampleMode] = useState(true)
  const [dirty, setDirty] = useState(false)
  // A direct large paste avoids the browser constructing thousands of editing operations.
  // Swap one snapshot per side on undo/redo. An ordinary edit ends that history.
  const [history, setHistory] = useState<(Snapshot | undefined)[]>([])
  const reads = useRef([0, 0])
  const lastSide = useRef(0)
  const wasEditing = useRef(false)
  useLayoutEffect(() => {
    if (editing) document.getElementById('desk-text-' + lastSide.current)?.focus()
    else if (wasEditing.current) document.getElementById('desk-result')?.focus()
    wasEditing.current = editing
  }, [editing])
  function edit(side: number, value: string, item?: Snapshot) {
    reads.current[side]++
    setLogNames(current => current[side] ? current.map((name, i) => i === side ? '' : name) : current)
    if (side) setAfter(value)
    else setBefore(value)
    setHistory(current => side ? [current[0], item] : [item, current[1]])
    setDirty(true)
    setExampleMode(false)
  }
  function restore(side: number, item: Snapshot) {
    edit(side, item.text, { text: side ? after : before, action: item.action, redo: !item.redo })
    document.getElementById('desk-text-' + side)?.focus()
  }
  const [logNames, setLogNames] = useState(['', ''])
  const [dragSide, setDragSide] = useState<number | null>(null)
  async function openLog(side: number, file: File, previous: string) {
    const request = ++reads.current[side]
    const tooLong = '每份最多 65,536 个字符。请分段对比，原文已保留。'
    if (file.size > limit * 3 + 3) return window.alert(tooLong)
    try {
      const bytes = await file.arrayBuffer()
      if (request !== reads.current[side]) return
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/\r\n?/g, '\n')
      if (text.includes('\0')) throw new Error('binary')
      if (text.length > limit) return window.alert(tooLong)
      if (text !== previous) edit(side, text, { text: previous, action: '导入', redo: false })
      setLogNames(current => current.map((name, i) => i === side ? file.name : name))
      lastSide.current = side
      setEditing(true)
    } catch {
      if (request !== reads.current[side]) return
      window.alert('无法读取日志。请选择 UTF-8 文本文件，原文已保留。')
    }
  }
  function swapOutputs() {
    reads.current[0]++
    reads.current[1]++
    setBefore(after)
    setAfter(before)
    setLogNames([logNames[1], logNames[0]])
    setHistory([history[1], history[0]])
    setDirty(true)
    setExampleMode(false)
  }
  function openSide(side: number) {
    document.getElementById('desk-log-' + side)?.click()
  }
  const [returnHint, setReturnHint] = useState('')
  const [quantity, setQuantity] = useState(5)
  function compare(left: string, right: string) {
    reads.current[0]++
    reads.current[1]++
    if (left === a.join('\n') && right === b.join('\n')) {
      setDirty(false)
      setEditing(false)
      go(index)
      setReturnHint('两份原文未变，已保留阅读进度和标记')
      return
    }
    setBeforeBatch(null)
    setPins([])
    const next = alignedOutput(left, right)
    // A row number is not an identity. Only restore an unambiguous pair.
    const anchor = runs[index]
    const same = (row: typeof anchor) => row.before === anchor.before && row.after === anchor.after
    const match = anchor ? next.lines.findIndex(same) : -1
    const restored = match >= 0 && !next.lines.some((row,i) => i !== match && same(row)) &&
      !runs.some((row,i) => i !== index && same(row))
    const firstHit = !restored && keyword ? searchChanges(next.lines, keyword, scope)[0] : undefined
    const target = restored ? match : firstHit ?? 0
    setReturnHint(!anchor || !next.lines.length ? '' : restored ? '已定位到上次查看的差异' :
      '原差异已变动或重复，已显示' + (firstHit !== undefined ? '首个匹配' : '第一处差异'))
    resetJump()
    setComparison(next)
    setReview({ flags: new Uint8Array(next.lines.length), count: 0 })
    setEditing(false)
    setOffset(Math.max(0, (changedOnly ? target : (next.lines[target]?.number ?? 1) - 1) - 3))
    searchAnchor.current = keyword ? target : null
    if (mode === 'group' && next.groups.length < 2) setMode(keyword ? 'match' : 'change')
    setIndex(target)
    setDirty(false)
  }
  function replay(n: number) {
    if (!exampleMode && !window.confirm('载入示例会替换两份输出。继续吗？')) return
    const next = runSample(n)
    setLogNames(['', ''])
    setHistory([])
    setBefore(recording)
    setAfter(next)
    setQuantity(n)
    setExampleMode(true)
    compare(recording, next)
  }
  useEffect(() => {
    if (exampleMode && !pins.length) return
    function protect(event: BeforeUnloadEvent) { event.preventDefault() }
    window.addEventListener('beforeunload', protect)
    return () => window.removeEventListener('beforeunload', protect)
  }, [exampleMode, pins.length > 0])
  const change = runs[index]
  // Pre-index categories once, so moving the cursor never scans the entire diff.
  const categories = useMemo(() => {
    const entries = [
      { name: '新增', kind: 'added', positions: [] as number[] },
      { name: '移除', kind: 'removed', positions: [] as number[] },
      { name: '修改', kind: 'modified', positions: [] as number[] },
    ]
    runs.forEach((item, i) => {
      entries[item.before === undefined ? 0 : item.after === undefined ? 1 : 2].positions.push(i)
    })
    return entries
  }, [runs])
  // Three fixed-size tracks summarise the full log even when only 12 rows render.
  const tracks = useMemo(() => categories.map(({kind, positions}, lane) => {
    const bins = new Uint32Array(160)
    for (const i of positions) bins[Math.round((runs[i].number - 1) * (bins.length-1) / Math.max(1,rows.length-1))]++
    let path = ''
    bins.forEach((n, x) => {
      if (n) path += 'M' + x + ' ' + (lane * 10 + 9) + 'v-' + Math.min(8, 5 + Math.floor(Math.log2(n)))
    })
    return <path key={kind} data-kind={kind} d={path}/>
  }), [categories, runs, rows])
  function seekLine(line: number, keepPage = false) {
    let lo = 0, hi = runs.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (runs[mid].number < line) lo = mid + 1
      else hi = mid
    }
    if (lo && line - runs[lo - 1].number < runs[lo].number - line) lo--
    if (keepPage) {
      resetJump()
      setReturnHint('')
      setIndex(lo)
    } else if (index !== lo) go(lo)
  }
  function jumpByKind(positions: number[]) {
    let low = 0, high = positions.length
    while (low < high) {
      const mid = (low + high) >>> 1
      if (positions[mid] <= index) low = mid + 1
      else high = mid
    }
    if (positions.length) go(positions[low] ?? positions[0])
  }
  const { groups } = comparison
  // Find the selected block without scanning thousands of separate changes on slider input.
  let group = 0, end = groups.length
  while (group + 1 < end) {
    const mid = (group + end) >>> 1
    if (groups[mid] <= index) group = mid
    else end = mid
  }
  const byMatch = mode === 'match' && Boolean(keyword)
  const byGroup = mode === 'group' && groups.length > 1
  const current = byGroup ? group : index
  const total = byGroup ? groups.length : runs.length
  const unit = byMatch ? '一个匹配' : byGroup ? '一段' : '一处'
  function navigate(direction: 1 | -1) {
    if (byMatch) find(direction)
    else if (byGroup) moveGroup(direction)
    else go(index + direction)
  }
  function moveGroup(delta: number) {
    const target = groups[group + delta]
    if (target !== undefined) go(target)
  }
  // Keep DOM size independent of input length, including 65,536 blank lines.
  const count = changedOnly ? runs.length : rows.length
  const from = Math.min(offset, Math.max(0, count - 12))
  const visible = changedOnly
    ? runs.slice(from, from + 12).map(item => item.number - 1)
    : rows.slice(from, from + 12).map((_, i) => from + i)
  function go(i: number, filtered = changedOnly) {
    const next = Math.max(0, Math.min(i, runs.length - 1))
    resetJump()
    setReturnHint('')
    setIndex(next)
    setOffset(Math.max(0, (filtered ? next : (runs[next]?.number ?? 1) - 1) - 3))
  }
  const selected = change && rows[change.number - 1]
  const title = dirty ? '输出已修改' : !selected ? '两份输出相同'
    : selected.left === undefined ? '本次第 ' + (selected.right! + 1) + ' 行新增'
    : selected.right === undefined ? '上次第 ' + (selected.left + 1) + ' 行移除'
    : selected.left === selected.right ? '第 ' + (selected.left + 1) + ' 行不同'
    : '上次第 ' + (selected.left + 1) + ' 行 · 本次第 ' + (selected.right + 1) + ' 行'
  const searchBox = useRef<HTMLInputElement>(null)
  const result = useRef<HTMLHeadingElement>(null)
  const shortcut = useEffectEvent((e: KeyboardEvent) => {
    if (editing || dirty || !change || e.defaultPrevented || (e.key !== 'F7' && e.key !== 'F8' && e.key !== '/') ||
        e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.target instanceof Element && e.target.closest('textarea,select,[contenteditable],dialog,input:not([type=range])')) return
    if (document.querySelector('dialog[open]') || !result.current?.getClientRects().length) return
    if (e.key === '/') {
      e.preventDefault()
      searchBox.current?.focus()
      searchBox.current?.select()
      return
    }
    e.preventDefault()
    const direction = e.shiftKey ? -1 : 1
    if (e.key === 'F8') moveGroup(direction)
    else go(index + direction)
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => shortcut(e)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return <section className="output-desk" aria-labelledby="desk-title">
    <header>
      <div><h1 id="desk-title">对比运行结果</h1>
        <p>{exampleMode ? '正在查看库存示例。' : ''}日志只在本页对比。按 F7 跳到下一处差异。</p>
      </div>

      <div className="source-actions">
        {!editing && [0, 1].map(side => <button type="button" key={side} onClick={() => openSide(side)}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d="M3 19V5h7l2 3h9v3M3 19l3-8h16l-3 8H3Z"/></svg>
          {side ? '打开本次日志' : '打开上次日志'}
        </button>)}
        {editing && <button type="button" onClick={swapOutputs} disabled={before === after}>⇄ 交换两侧</button>}
      <button type="button" className="desk-run" onClick={() => editing ? compare(before, after) : setEditing(true)}>
        {editing ? '对比输出' : '编辑原文'}
      </button>
      </div>
    </header>
    <div className="desk-sample">
      <strong>库存示例</strong>
      <span>上次收到 4 本笔记本，这次收到</span>
      <select value={quantity} aria-label="这次收到的笔记本数量" onChange={e=>setQuantity(Number(e.target.value))}>
        {[4,5,6].map(n=><option key={n} value={n}>{n} 本</option>)}
      </select>
      <button type="button" onClick={()=>replay(quantity)}>重放示例</button>
    </div>
    <div className="desk-editor" hidden={!editing}>
    <div className="desk-pair">
      {([before, after] as const).map((value, i) => <div className="desk-source" key={i} data-dragging={dragSide === i}
        onDragOver={event => {
          if (!event.dataTransfer.types.includes('Files')) return
          event.preventDefault()
          setDragSide(i)
        }}
        onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragSide(null) }}
        onDrop={event => {
          if (!event.dataTransfer.types.includes('Files')) return
          event.preventDefault()
          setDragSide(null)
          const files = event.dataTransfer.files
          if (files.length !== 1) return window.alert('每侧请拖入一份日志，当前内容已保留。')
          void openLog(i, files[0], value)
        }}>
        <span><label htmlFor={'desk-text-' + i} className="desk-file"><i aria-hidden="true">{i ? "+" : "−"}</i><b>{i ? '本次输出' : '上次输出'}</b></label>
          <button type="button" aria-label={i ? '打开本次日志' : '打开上次日志'}
            onClick={() => openSide(i)}>打开日志</button>
          <span className="source-origin">{logNames[i] || '可拖入日志'}</span>
          <input type="file" id={'desk-log-' + i} hidden accept=".log,.txt,text/plain" onChange={e => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void openLog(i, file, value)
          }} />
          <small>{value.length.toLocaleString()} / 65,536</small></span>
        <textarea id={'desk-text-' + i} value={value} maxLength={limit} placeholder="在这里粘贴输出" spellCheck={false} wrap="off"
          onFocus={() => { lastSide.current = i }}
          onPaste={e=>{
            const el = e.currentTarget
            const text = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n')
            if (text.length + value.length - (el.selectionEnd - el.selectionStart) > limit) {
              e.preventDefault()
              window.alert('每份最多 65,536 个字符。请分段对比，原文已保留。')
            } else if (text.length >= 2048) {
              e.preventDefault()
              const cursor = el.selectionStart + text.length
              const next = value.slice(0, el.selectionStart) + text + value.slice(el.selectionEnd)
              if (value === next) return
              el.value = next
              el.setSelectionRange(cursor, cursor)
              edit(i, next, { text: value, action: '粘贴', redo: false })
            }
          }}
          onChange={e=>edit(i, e.target.value)}
          onKeyDown={e=>{
            if (e.nativeEvent.isComposing || e.altKey || !(e.metaKey || e.ctrlKey)) return
            const item = history[i]
            const key = e.key.toLowerCase()
            const redo = (key === 'z' && e.shiftKey) || (key === 'y' && e.ctrlKey && !e.shiftKey)
            if (item && (redo || key === 'z') && item.redo === redo) {
              e.preventDefault()
              if (!e.repeat) restore(i, item)
            } else if (e.key === 'Enter') {
              e.preventDefault()
              compare(before, after)
            }
          }} />
      </div>)}
    </div>
    <div className="desk-tools">
      <span role="status">{dirty ? "已编辑，点击上方「对比输出」查看变化" : "每份最多 65,536 个字符"}</span>
      {history.map((item, i) => item !== undefined && <button key={i} type="button"
        onClick={() => restore(i, item)}>{item.redo ? '重做' : '撤销'}{item.action}到「{i ? '本次' : '上次'}输出」</button>)}
      <button type="button" onClick={()=>{ if (!exampleMode && !window.confirm('用本次输出替换上次的内容？')) return; setHistory([]); setLogNames([logNames[1], logNames[1]]); setBefore(after); compare(after, after); setExampleMode(false) }}
        disabled={before===after}>将本次作为下次的参照</button>
      <small><kbd>Ctrl / ⌘</kbd> + <kbd>Enter</kbd> 对比</small>
    </div>
    </div>
    <section hidden={editing} className="desk-review" aria-label="输出差异">
      <div><h2 ref={result} id="desk-result" tabIndex={-1} aria-live="polite">{title}</h2>
        {!dirty && change && <>
          <div className="change-navigation">
            <select aria-label="定位方式" value={byMatch ? 'match' : byGroup ? 'group' : 'change'}
              onChange={event => setMode(event.currentTarget.value as typeof mode)}>
              <option value="change">差异</option>
              {groups.length > 1 && <option value="group">改动段</option>}
              {keyword && <option value="match">匹配</option>}
            </select>
            {!byMatch && <span aria-live="polite">{current + 1} / {total}</span>}
            {([-1, 1] as const).map(direction =>
              <button key={direction} type="button"
                aria-keyshortcuts={(direction < 0 ? 'Shift+' : '') + (byMatch ? 'Enter' : byGroup ? 'F8' : 'F7')}
                title={(direction < 0 ? 'Shift + ' : '') + (byMatch ? 'Enter' : byGroup ? 'F8' : 'F7')}
                disabled={byMatch ? !hits.length : direction < 0 ? current === 0 : current === total - 1}
                onClick={() => navigate(direction)}>{direction < 0 ? '上' : '下'}{unit}</button>)}
          </div></>}
      </div>
      {change && <div className="change-search" role="search" aria-label="在差异中查找">
        <select aria-label="搜索范围" value={scope} onChange={event => setScope(event.currentTarget.value as SearchScope)}>
          <option value="both">查找两侧</option>
          <option value="before">只查上次</option>
          <option value="after">只查本次</option>
        </select>
        <input ref={searchBox} type="search" aria-label="查找差异" aria-keyshortcuts="/" placeholder="查找差异  /" maxLength={256} value={keyword}
          onChange={event => updateSearch(event.currentTarget.value)}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return
            if (event.key === 'Enter') { event.preventDefault(); setMode('match'); find(event.shiftKey ? -1 : 1) }
            if (event.key === 'Escape') {
              event.preventDefault()
              if (keyword) updateSearch('')
              else result.current?.focus()
            }
          }} />
        <span role="status">{!keyword ? '只查有改动的行' : hits.length ? hits.length + ' 处匹配' + (position ? ' · 第 ' + position + ' 处' : '') : '没有匹配的改动'}</span>
        <button type="button" disabled={Boolean(keyword) && !hits.length}
          title="JSON 包含匹配行两侧的完整原文和行号，分享前请检查内容"
          onClick={() => download(changeReport(comparison, keyword ? hits : undefined), 'skilltape-changes.json')}>
          {keyword ? '导出匹配行' : '导出全部差异'}
        </button>
      </div>}
      {(returnHint || keyword || changedOnly) && <div className="return-context">
        {returnHint && <span role="status">{returnHint}</span>}
        {(keyword || changedOnly) && <button type="button" onClick={()=>{
          updateSearch('', false); setScope('both'); setChangedOnly(false); searchBox.current?.focus()
        }}>清除筛选</button>}
      </div>}
      <div className="diff-modes">
        <button className="desktop-mode" aria-pressed={inline} onClick={() => setInline(!inline)}>{inline ? '改为并排' : '逐行查看'}</button>
        <button aria-pressed={changedOnly} disabled={!change} onClick={() => { setChangedOnly(!changedOnly); go(index, !changedOnly) }}>只看差异</button>
        {count > 12 && <>
          <button disabled={!from} onClick={() => setOffset(Math.max(0, from-12))}>往前</button>
          <span>{from+1}–{Math.min(count, from+12)} / {count}</span>
          <button disabled={from+12>=count} onClick={() => setOffset(from+12)}>往后</button>
        </>}
      </div>
      {change && <div className="change-rail">
        <div className="change-counts">
          {categories.map(({kind, name, positions}) =>
            <button type="button" key={kind} data-kind={kind} disabled={!positions.length}
              title={'跳到下一处' + name} aria-label={name + ' ' + positions.length + '，跳到下一处' + name}
              onClick={() => jumpByKind(positions)}>
              {name} <b>{positions.length}</b>
            </button>)}
        </div>
        {runs.length > 1 && rows.length <= 12 && <div className="short-map" role="group" aria-label="按原文行号跳到差异">
          {runs.map((entry,i) => {
            const row = rows[entry.number-1]
            const label = row.right === undefined ? '上次 ' + (row.left!+1) : '本次 ' + (row.right+1)
            return <button type="button" key={i} aria-pressed={i === index} onClick={() => go(i)}
              title={'定位到' + label + ' 行'}>{pins.includes(i) ? '★ ' : ''}{review.flags[i] ? '✓ ' : ''}{label} 行</button>
          })}
        </div>}
        {rows.length > 12 && runs.length > 1 && <div className="change-map">
          <svg aria-hidden="true" viewBox="-1 0 162 30" preserveAspectRatio="none">
            <path className="map-base" d="M0 6H160 M0 16H160 M0 26H160"/>
            {tracks}
            <path className="map-cursor" d={'M' + (change.number - 1) * 159 / (rows.length - 1) + ' 0V30'}/>
          </svg>
          <input type="range" min={1} max={rows.length} value={change.number}
            aria-label="定位差异" aria-valuetext={'第 ' + (index+1) + ' 处，共 ' + runs.length + ' 处'}
            onKeyDown={e=>{
              if (e.altKey || e.metaKey || e.ctrlKey) return
              const step = ['ArrowRight','ArrowUp'].includes(e.key) ? 1 : ['ArrowLeft','ArrowDown'].includes(e.key) ? -1 : 0
              if (step) { e.preventDefault(); go(index+step) }
            }}
            onChange={event=>seekLine(event.currentTarget.valueAsNumber)} />
        </div>}
      </div>}
      {change && !dirty && <div className="review-progress">
        <span aria-live="polite">{review.count === runs.length ? '全部已读' : '已读 ' + review.count + ' / ' + runs.length}</span>
        <progress aria-label="本次差异阅读进度" value={review.count} max={runs.length}/>
        {visible.includes(change.number - 1)
          ? <button type="button" aria-pressed={!!review.flags[index]} onClick={markCurrent}>
              {review.flags[index] ? '✓ 已读 · 撤销' : '标为已读'}
            </button>
          : <button type="button" onClick={() => go(index)}>回到选中行</button>}
        <button type="button" disabled={review.count === runs.length} onClick={nextPending}
          title="在所有差异中循环定位，不限搜索结果">下一处未读 →</button>
        {visible.includes(change.number - 1) && <button type="button" className="review-pin" aria-pressed={pinned}
          onClick={togglePin} title="单独标出需要和同事确认的行，重新对比不同内容时清空">{pinned ? '★ 移出待核对' : '☆ 待核对'}</button>}
        {keyword && <button type="button" disabled={!canPinMatches}
          title="将所有页的匹配项加入待核对，保留原有标记" onClick={pinMatches}>标记全部匹配</button>}
        <ReviewTransfer pair={comparison} flags={review.flags} pins={pins} apply={(next, count) => {
          setReview({ flags: next.flags, count })
          setPins(next.pins)
          setBeforeBatch(null)
        }} />
        {pins.length > 0 && <div className="pin-strip" role="group" aria-label="已标记的差异">
          <strong role="status">待核对 {pins.length} 处</strong>
          <div className="pin-jumps">
            <button type="button" disabled={pinned && pins.length === 1} onClick={() => go(pins[(pinPosition + pins.length - 1) % pins.length])}>← 上一标记</button>
            <button type="button" disabled={pinned && pins.length === 1} onClick={() => go(pins[(pinPosition + Number(pinned)) % pins.length])}>下一标记 →</button>
          </div>
          <button type="button" title="仅包含两侧行号，不含日志正文和文件名"
            onClick={() => download(lineIndex(comparison, pins), 'skilltape-review-lines.json')}>导出标记行号 ↓</button>
          {beforeBatch && <button type="button" onClick={() => {
            setPins(beforeBatch)
            setBeforeBatch(null)
          }}>撤销批量标记</button>}
          <small>不含原文 · 更换日志后清空</small>
        </div>}
      </div>}
      <div className={'diff-table' + (inline ? ' inline' : '')}>
        <div className="diff-labels"><strong>−　上次输出</strong><strong>+　本次输出</strong></div>
        {visible.map(i => {
          const row = rows[i]
          const old = row.left === undefined ? undefined : a[row.left]
          const current = row.right === undefined ? undefined : b[row.right]
          const same = old === current
          const rowIndex = same ? -1 : row.left !== undefined
            ? findChange(comparison, 'left', row.left + 1)
            : findChange(comparison, 'right', row.right! + 1)
          const gutter = (number: number | undefined, side: string) => {
            const label = number === undefined ? '·' : number + 1
            if (same || number === undefined) return <small>{label}</small>
            return <button className="line-cursor" type="button" aria-label={'选中' + side + '第 ' + label + ' 行差异'}
              aria-pressed={change?.number === i + 1} onClick={() => seekLine(i + 1, true)}>{label} {side === '上次' ? '−' : '+'}</button>
          }
          return <div key={i} className={same ? 'diff-row same' : 'diff-row changed'} data-current={change?.number === i + 1} data-read={!!review.flags[rowIndex]} data-pinned={pins[insertionPoint(rowIndex)] === rowIndex}>
            <div>{gutter(row.left,'上次')}<code>{same ? display(old) : changedText(old,current,scope === 'after' ? '' : keyword)}</code></div>
            <div>{gutter(row.right,'本次')}<code>{same ? display(current) : changedText(current,old,scope === 'before' ? '' : keyword)}</code></div>
          </div>
        })}
      </div>
      <div className="desk-utilities" hidden={!change}>
      {change && <div className="line-tools">
        <details>
          <summary>按行号定位</summary>
          <form onChange={resetJump} onSubmit={event => {
            event.preventDefault()
            const data = new FormData(event.currentTarget)
            const side = data.get('side') === 'left' ? 'left' : 'right'
            const n = Number(data.get('line'))
            const limit = side === 'left' ? a.length : b.length
            if (!Number.isSafeInteger(n) || n < 1 || n > limit) return setJumpError('请输入 1 到 ' + limit + ' 之间的行号')
            const target = findChange(comparison, side, n)
            if (target < 0) {
              setNearby(findChange(comparison, side, n, true))
              return setJumpError('这一行没有改动')
            }
            go(target)
          }}>
            <select name="side" aria-label="按哪份输出定位"><option value="right">本次</option><option value="left">上次</option></select>
            <input name="line" aria-label="原始行号" inputMode="numeric" required pattern="[0-9]+" maxLength={6} placeholder="行号" />
            <button type="submit">查看改动</button>
            <span role="status">{jumpError}</span>
            {nearby >= 0 && <button type="button" onClick={() => go(nearby)}>跳到后面的第一处改动</button>}
          </form>
        </details>
        <div>
          <small>{keyword ? '匹配的改动' : '全部改动'} · 不含原文</small>
          <button type="button" disabled={Boolean(keyword) && !hits.length}
            onClick={() => download(lineIndex(comparison, keyword ? hits : undefined), 'skilltape-lines.json')}>只导出行号</button>
        </div>
      </div>}
      </div>
    </section>
    <p className="desk-foot">{exampleMode && '示例按实收数量重新计算。'}F8 跳到下一段改动，按住 Shift 可往回跳。保留空格与空行，重复内容请对照原文。</p>
  </section>
}
