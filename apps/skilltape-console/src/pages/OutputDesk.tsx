import { useEffect, useState } from 'react'
import { example, reconcile } from '../reconcile'
import { compareOutput } from '../output'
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
const limit = 65536
const display = (line?: string) => line === undefined ? '（没有这一行）' : line === '' ? '（空行）' : line

// Only inspect the selected change. Never build a matrix for pasted logs.
function changedText(value?: string, other?: string) {
  if (!value || other === undefined) return <mark>{display(value)}</mark>
  const left = Array.from(value), right = Array.from(other)
  let start = 0, tail = 0
  while (start < Math.min(left.length, right.length) && left[start] === right[start]) start++
  while (tail < Math.min(left.length, right.length) - start && left.at(-1-tail) === right.at(-1-tail)) tail++
  const end = left.length - tail
  return <>{left.slice(0,start).join('')}<mark>{left.slice(start,end).join('')}</mark>{left.slice(end).join('')}</>
}

export function OutputDesk() {
  const [before, setBefore] = useState(recording)
  const [after, setAfter] = useState(firstReplay)
  const [runs, setRuns] = useState(() => compareOutput(recording, firstReplay))
  const [index, setIndex] = useState(0)
  const [exampleMode, setExampleMode] = useState(true)
  const [dirty, setDirty] = useState(false)
  const [quantity, setQuantity] = useState(5)
  function compare(left: string, right: string) {
    setRuns(compareOutput(left, right))
    setIndex(0)
    setDirty(false)
  }
  function replay(n: number) {
    if (!exampleMode && !window.confirm('载入示例会替换两份输出。继续吗？')) return
    const next = runSample(n)
    setBefore(recording)
    setAfter(next)
    setQuantity(n)
    setExampleMode(true)
    compare(recording, next)
  }
  useEffect(() => {
    if (exampleMode) return
    function protect(event: BeforeUnloadEvent) { event.preventDefault() }
    window.addEventListener('beforeunload', protect)
    return () => window.removeEventListener('beforeunload', protect)
  }, [exampleMode])
  const change = runs[index]
  const title = dirty ? '输出已修改' : change ? '第 ' + change.number + ' 行不同' : '两份输出相同'
  return <section className="output-desk" aria-labelledby="desk-title" onKeyDown={e => {
    if (dirty || !change || e.key !== 'F7' || e.nativeEvent.isComposing || e.ctrlKey || e.metaKey || e.altKey) return
    e.preventDefault()
    setIndex(i => Math.min(runs.length - 1, Math.max(0, i + (e.shiftKey ? -1 : 1))))
  }}>
    <header>
      <div><h1 id="desk-title">对比运行结果</h1>
        <p>粘贴两份输出，逐行对照。内容只留在当前页面。</p>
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
    <div className="desk-editor">
    <div className="desk-pair">
      {([before, after] as const).map((value, i) => <label key={i}>
        <span><span className="desk-file"><i aria-hidden="true">{i ? "+" : "−"}</i><b>{i ? '本次输出' : '上次输出'}</b></span><small>{value.length.toLocaleString()} / 65,536</small></span>
        <textarea value={value} maxLength={limit} placeholder="在这里粘贴输出" spellCheck={false} wrap="off"
          onPaste={e=>{
            const el = e.currentTarget
            const size = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n').length
            if (size + value.length - (el.selectionEnd - el.selectionStart) > limit) {
              e.preventDefault()
              window.alert('每份最多 65,536 个字符。请分段对比，原文已保留。')
            }
          }}
          onChange={e=>{ (i ? setAfter : setBefore)(e.target.value); setDirty(true); setExampleMode(false) }}
          onKeyDown={e=>{ if (e.key==='Enter' && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) {
            e.preventDefault(); compare(before, after)
          } }} />
      </label>)}
    </div>
    <div className="desk-tools">
      <button className="desk-run" type="button" onClick={()=>compare(before, after)}>对比输出</button>
      <button type="button" onClick={()=>{ if (!exampleMode && !window.confirm('用本次输出替换上次的内容？')) return; setBefore(after); compare(after, after); setExampleMode(false) }}
        disabled={before===after}>将本次作为下次的参照</button>
      <small><kbd>Ctrl / ⌘</kbd> + <kbd>Enter</kbd> 对比</small>
    </div>
    </div>
    <section className="desk-review" aria-label="输出差异">
      <div><h2 aria-live="polite">{title}</h2>
        {!dirty && change && <><span>{index+1} / {runs.length}</span>
          <button type="button" aria-keyshortcuts="Shift+F7" title="Shift + F7" disabled={index===0} onClick={()=>setIndex(index-1)}>上一处</button>
          <button type="button" aria-keyshortcuts="F7" title="F7" disabled={index===runs.length-1} onClick={()=>setIndex(index+1)}>下一处</button></>}
      </div>
      {dirty ? <p>点击「对比输出」查看最新差异。</p> : change &&
        <div className="desk-lines" aria-live="polite">
          <p><b>上次</b><code>{changedText(change.before,change.after)}</code></p>
          <p><b>本次</b><code>{changedText(change.after,change.before)}</code></p>
        </div>}
    </section>
    <p className="desk-foot">{exampleMode && '示例按实收数量重新计算。'}按行号比较，忽略换行格式，保留空格与空行。</p>
  </section>
}
