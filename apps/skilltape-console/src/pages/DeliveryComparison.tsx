import { useEffect, useMemo, useState } from 'react'
import { formatNumber, getDelivery } from '../api'
import { changePageSize, deliveryIndex, deliveryPage, type ChangeScope } from '../delivery-comparison'
import type { DeliveryReview, DeliverySummary } from '../types'
import { PageError, PageLoading, StatusBadge, evidenceLabel } from '../ui'

export function DeliveryComparison({ items }: { items: DeliverySummary[] }) {
  const [before, setBefore] = useState('')
  const [after, setAfter] = useState('')
  const [request, setRequest] = useState<{ before: string; after: string } | null>(null)
  const [snapshots, setSnapshots] = useState<[DeliveryReview, DeliveryReview] | null>(null)
  const [page, setPage] = useState(0)
  const [scope, setScope] = useState<ChangeScope>('all')
  const [query, setQuery] = useState('')
  const index = useMemo(() => snapshots && deliveryIndex(...snapshots), [snapshots])
  const result = useMemo(() => deliveryPage(index, page, scope, query), [index, page, scope, query])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [inspected, setInspected] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    setSnapshots(null); setPage(0); setError(''); setInspected(false); setLoading(Boolean(request))
    if (request) {
      Promise.all([getDelivery(request.before, controller.signal), getDelivery(request.after, controller.signal)])
        .then(([a, b]) => { if (!controller.signal.aborted) { setSnapshots([a, b]); setInspected(true) } })
        .catch(reason => {
          if (!controller.signal.aborted) {
            setError(reason instanceof Error ? reason.message : "无法比较这两个交付包。")
            setLoading(false); controller.abort()
          }
        })
        .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    }
    return () => controller.abort()
  }, [request])

  const choose = (value: string, baseline: boolean) => {
    setScope('all'); setQuery(''); setRequest(null); setSnapshots(null); setPage(0); setInspected(false); setError('')
    if (baseline) setBefore(value); else setAfter(value)
  }
  return <article className="panel delivery-comparison" aria-live="polite">
    <div className="panel-heading"><div><h2>比较已保存交付包</h2></div></div>
    <p>选好两个版本后，将重新检查文件并列出变化。</p>
    <div className="delivery-comparison-controls">
      <label>基准交付包<select value={before} onChange={event => choose(event.target.value, true)}>
        <option value="">选择基准版本…</option>{items.map(item => <option key={item.id} value={item.id}>{item.id}</option>)}
      </select></label>
      <label>替换交付包<select value={after} onChange={event => choose(event.target.value, false)}>
        <option value="">选择替换版本…</option>{items.map(item => <option key={item.id} value={item.id}>{item.id}</option>)}
      </select></label>
      <button className="button" type="button" disabled={loading || !before || !after || before === after}
        onClick={() => setRequest({ before, after })}>比较文件变化</button>
    </div>
    {loading ? <PageLoading label="正在重新检查两个交付包…" /> : error ? <PageError message={error} onRetry={() => setRequest({ before, after })} /> : inspected ? result ? <>
      <StatusBadge tone="neutral">文件对比完成</StatusBadge>
      <p>{result.counts.added} 新增 · {result.counts.removed} 移除 · {result.counts.changed} 变化 · {result.counts.unchanged} 未变化</p>
      {!!index?.changes.length && <div className="file-filters">
        <input type="search" aria-label="搜索所有变化的文件" placeholder="搜索文件名或目录" value={query}
          onChange={event => { setPage(0); setQuery(event.target.value) }} />
        <div role="group" aria-label="变化类型">
          {([['all','全部'], ['added','新增'], ['removed','移除'], ['changed','已修改']] as const).map(([key, label]) =>
            <button type="button" key={key} aria-pressed={scope === key}
              onClick={() => { setScope(key); setPage(0) }}>{label}</button>)}
        </div>
        <span>{result.total} 个文件</span>
      </div>}
      {result.total > changePageSize && <nav className="delivery-pagination" aria-label="文件变化翻页">
        <span>显示第 {page * changePageSize + 1}–{page * changePageSize + result.changes.length} 条，共 {result.total} 条变化</span>
        <div>
          <button className="button" type="button" disabled={page === 0} onClick={() => setPage(0)}>上一页</button>
          <button className="button" type="button" disabled={!result.truncated} onClick={() => setPage(1)}>下一页</button>
        </div>
      </nav>}
      <div className="delivery-table-wrap" tabIndex={0} aria-label="已保存交付包的文件变化"><table className="delivery-table">
        <thead><tr><th>文件</th><th>变化</th><th>基准字节数</th><th>替换版本字节数</th><th>基准 SHA-256</th><th>替换版本 SHA-256</th></tr></thead>
        <tbody>{result.changes.map(row => <tr key={row.path}><td><code>{row.path}</code></td><td>{evidenceLabel(row.kind)}</td>
          <td>{row.before ? formatNumber(row.before.bytes) : "缺失"}</td><td>{row.after ? formatNumber(row.after.bytes) : "缺失"}</td>
          <td><code>{row.before?.sha256 ?? "缺失"}</code></td><td><code>{row.after?.sha256 ?? "缺失"}</code></td></tr>)}
          {!result.changes.length ? <tr><td colSpan={6}>{index?.changes.length ?
            <button className="button" type="button" onClick={() => { setQuery(''); setScope('all'); setPage(0) }}>没有匹配项，清除筛选</button>
            : '未发现文件内容或大小变化。'}</td></tr> : null}</tbody>
      </table></div>
    </> : <><StatusBadge tone="warn">暂时无法对比</StatusBadge><p>实际文件证据不完整或检查失败，请重新检查原交付包后再对比。</p></> : null}
    <details className="panel-note"><summary>对比范围</summary><p>两个交付包均须完成一致性检查，每包最多100个文件。本机快照对比不会执行内容或认证作者身份；业务要求需要单独复核。</p></details>
  </article>
}
