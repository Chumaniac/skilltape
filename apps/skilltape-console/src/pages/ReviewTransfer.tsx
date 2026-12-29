import { useEffect, useMemo, useRef, useState } from 'react'
import { download } from '../download'
import type { alignedOutput } from '../output'

type Pair = ReturnType<typeof alignedOutput>
type Progress = { flags: Uint8Array<ArrayBuffer>, pins: number[] }
const schema = 'skilltape.review/v1'

async function fingerprint(pair: Pair) {
  // Bind to the ordered logs and the alignment, without storing their contents.
  const bytes = new TextEncoder().encode(JSON.stringify([pair.a, pair.b, pair.lines.map(row => row.number)]))
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('')
}

// Two bits per difference: read (1), pinned (2). Each input is capped at 65,536 characters.
function encode({ flags, pins }: Progress) {
  const marks = flags.slice()
  for (const i of pins) marks[i] |= 2
  return marks.join('')
}

export function ReviewTransfer({ pair, flags, pins, apply }: Progress & {
  pair: Pair, apply: (next: Progress, count: number) => void
}) {
  const file = useRef<HTMLInputElement>(null)
  const request = useRef(0)
  const [notice, setNotice] = useState('')
  const [incoming, setIncoming] = useState('')
  useEffect(() => {
    setNotice('')
    setIncoming('')
    return () => { request.current++ }
  }, [pair])

  async function transfer(source?: File) {
    const id = ++request.current
    setNotice('')
    setIncoming('')
    try {
      if (source && source.size > 160 * 1024) throw Error()
      const digest = await fingerprint(pair)
      if (id !== request.current) return
      if (!source) {
        download({ schema, digest, marks: encode({ flags, pins }) }, 'skilltape-review.json')
        setNotice('已导出阅读进度、标记和内容摘要，不含日志正文或文件名。')
        return
      }
      const value = JSON.parse(await source.text())
      if (id !== request.current) return
      if (value?.schema !== schema || typeof value.marks !== 'string' ||
          !/^[0-3]+$/.test(value.marks) || !/^[a-f0-9]{64}$/.test(value.digest)) throw Error()
      if (value.digest !== digest) {
        setNotice('日志内容或顺序不符，请先打开同一对日志。原进度已保留。')
        return
      }
      if (value.marks.length !== flags.length) throw Error()
      setIncoming(value.marks)
    } catch {
      if (id === request.current) setNotice(source ? '进度文件格式不正确或无法读取，原进度已保留。' : '无法保存，请在本机或 HTTPS 页面重试。')
    }
  }

  // Recompute against current marks if the reviewer continues working during preview.
  const preview = useMemo(() => {
    if (!incoming) return null
    const next = flags.slice(), merged: number[] = []
    let count = 0, added = 0, cursor = 0
    for (let i = 0; i < next.length; i++) {
      const bits = Number(incoming[i])
      if ((bits & 1) && !next[i]) { next[i] = 1; added++ }
      count += next[i]
      const pinned = pins[cursor] === i
      if (pinned) cursor++
      if (pinned || (bits & 2)) merged.push(i)
    }
    return { flags: next, pins: merged, count, added, extra: merged.length - pins.length }
  }, [incoming, flags, pins])

  return <>
    <button type="button" onClick={() => void transfer()} title="只保存内容摘要、已读和待核对标记">保存审阅进度</button>
    <button type="button" onClick={() => file.current?.click()}>载入进度</button>
    <input type="file" hidden ref={file} id="open-review" accept=".json,application/json" onChange={event => {
      const selected = event.target.files?.[0]
      event.target.value = ''
      if (selected) void transfer(selected)
    }} />
    {notice && <div className="pin-strip" role="status">{notice}</div>}
    {preview && <div className="pin-strip">
      <span role="status">{preview.added + preview.extra
        ? '新增已读 ' + preview.added + ' 处、待核对 ' + preview.extra + ' 处，保留本机标记。'
        : '没有新的审阅进度。'}</span>
      {(preview.added + preview.extra > 0) && <button type="button" onClick={() => {
        apply(preview, preview.count)
        setIncoming('')
        setNotice('审阅进度已合并。')
      }}>合并审阅进度</button>}
      <button type="button" onClick={() => setIncoming('')}>取消合并</button>
    </div>}
  </>
}
