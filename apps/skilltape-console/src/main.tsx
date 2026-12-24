import { nativeWorkspace, shortcut } from './desktop'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'

import { apiBaseLabel, isSavedEvidenceId } from './api'
import metadata from '../package.json'
import { BuildIdentity } from './BuildIdentity'
import './base.css'
import './console.css'
import './styles.css'
import mark from './assets/skilltape.svg'
import { RenderBoundary } from './RenderBoundary'
import { PageLoading } from './ui'

const CompileReviewPage = lazy(() => import('./pages/CompileReview').then(module => ({ default: module.CompileReviewPage })))
const ExportTargetsPage = lazy(() => import('./pages/ExportTargets').then(module => ({ default: module.ExportTargetsPage })))
const PermissionReviewPage = lazy(() => import('./pages/PermissionReview').then(module => ({ default: module.PermissionReviewPage })))
const ReceiptViewPage = lazy(() => import('./pages/ReceiptView').then(module => ({ default: module.ReceiptViewPage })))
const TimelinePage = lazy(() => import('./pages/Timeline').then(module => ({ default: module.TimelinePage })))
const DeliveriesPage = lazy(() => import('./pages/Deliveries').then(module => ({ default: module.DeliveriesPage })))
const BatchReviewPage = lazy(() => import('./pages/BatchReview').then(module => ({ default: module.BatchReviewPage })))
const LocalTaskPage = lazy(() => import('./pages/LocalTask').then(module => ({ default: module.LocalTaskPage })))

const OutputDesk = lazy(() => import('./pages/OutputDesk').then(module => ({ default: module.OutputDesk })))

type PageKey = 'compare' | 'task' | 'timeline' | 'compile' | 'permissions' | 'receipt' | 'export' | 'deliveries' | 'batch' | 'not-found'

interface RouteState {
  page: PageKey
  skillId?: string
  receiptId?: string
  tapeId?: string
  tapeOffset: number
  eventOffset: number
  deliveryId?: string
  deliveryOffset: number
}

function readOffset(value: string | null): number {
  const offset = Number(value)
  return Number.isSafeInteger(offset) && offset >= 0 ? offset : 0
}

function readRoute(): RouteState {
  const hash = window.location.hash.replace(/^#/, '') || (nativeWorkspace() ? 'task' : 'timeline')
  const [pageValue, query] = hash.split('?')
  const page: PageKey =
    pageValue === 'compare' || pageValue === 'task' || pageValue === 'timeline' || pageValue === 'compile' || pageValue === 'permissions' || pageValue === 'receipt' || pageValue === 'export' || pageValue === 'deliveries' || pageValue === 'batch'
      ? pageValue
      : 'not-found'
  const params = new URLSearchParams(query)
  return {
    page,
    skillId: params.get('skill') ?? undefined,
    receiptId: params.get('run') ?? undefined,
    tapeId: params.get('tape') ?? undefined,
    tapeOffset: readOffset(params.get('tapesOffset')),
    eventOffset: readOffset(params.get('eventsOffset')),
    deliveryId: params.get('delivery') ?? undefined,
    deliveryOffset: readOffset(params.get('deliveryOffset')),
  }
}

const compactNavigation = window.matchMedia('(max-width: 720px)')

function App() {
  const [route, setRoute] = useState<RouteState>(readRoute)
  // Keep one bounded in-memory comparison when switching tools, as in the browser edition.
  const [hasComparison, setHasComparison] = useState(route.page === 'compare')
  useEffect(() => { if (route.page === 'compare') setHasComparison(true) }, [route.page])
  const [navigationOpen, setNavigationOpen] = useState(() => !compactNavigation.matches)
  const navigation = useRef<HTMLElement>(null)
  const [filter, setFilter] = useState('')
  const pageSearch = useRef<HTMLInputElement>(null)
  const returnFocus = useRef<HTMLElement | null>(null)
  useEffect(() => {
    function findPage(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.repeat || event.shiftKey || event.altKey ||
          !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k' ||
          document.querySelector('dialog[open], [aria-modal="true"]')) return
      event.preventDefault()
      if (!navigation.current?.contains(document.activeElement)) {
        returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      }
      focusNavigation.current = false
      setNavigationOpen(true)
      requestAnimationFrame(() => { pageSearch.current?.focus(); pageSearch.current?.select() })
    }
    window.addEventListener('keydown', findPage)
    return () => window.removeEventListener('keydown', findPage)
  }, [])
  function browsePages(event: React.KeyboardEvent<HTMLElement>) {
    if (event.nativeEvent.isComposing || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return
    const field = pageSearch.current
    if (event.key === 'Escape') {
      event.preventDefault()
      if (filter) { setFilter(''); field?.focus(); return }
      setNavigationOpen(false)
      const previous = returnFocus.current
      returnFocus.current = null
      if (previous?.isConnected) previous.focus()
      else menuButton.current?.focus()
      return
    }
    if (event.target !== field && !(event.target as HTMLElement).matches('.nav-link')) return
    const links = Array.from(event.currentTarget.querySelectorAll<HTMLAnchorElement>('nav a'))
    const index = links.indexOf(event.target as HTMLAnchorElement)
    if (event.key === 'Enter' && event.target === field && query && links.length) {
      event.preventDefault()
      if (links.length === 1) links[0]?.click()
      else links[0]?.focus()
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const next = index + (event.key === 'ArrowDown' ? 1 : -1)
      const destination = index < 0 && next < 0 ? links.at(-1) : links[next]
      ;(destination ?? field)?.focus()
    }
  }
  const query = filter.trim().toLowerCase()
  const menuButton = useRef<HTMLButtonElement>(null)
  const focusNavigation = useRef(false)
  useEffect(() => {
    if (navigationOpen && focusNavigation.current) {
      focusNavigation.current = false
      const nav = navigation.current
      const selected = nav?.querySelector<HTMLElement>('a[aria-current="page"]') ?? nav?.querySelector<HTMLElement>('nav a')
      selected?.focus()
    }
  }, [navigationOpen])
  function toggleNavigation() {
    focusNavigation.current = !navigationOpen
    setNavigationOpen(!navigationOpen)
  }
  function handleNavigation(event: React.MouseEvent<HTMLElement>) {
    // A cancelled draft prompt or a modified click leaves this workspace untouched.
    if (!compactNavigation.matches || event.defaultPrevented || event.metaKey || event.ctrlKey ||
        event.altKey || event.shiftKey || !(event.target as Element).closest('a[href^="#"]')) return
    setNavigationOpen(false)
    document.getElementById('main-content')?.focus()
  }
  const skillQuery = route.skillId && isSavedEvidenceId(route.skillId) ? '?skill=' + encodeURIComponent(route.skillId) : ''

  useEffect(() => {
    const handleHashChange = () => {
      setRoute(readRoute())
      if (navigation.current?.contains(document.activeElement)) {
        setFilter('')
        document.getElementById('main-content')?.focus()
      }
      returnFocus.current = null
    }
    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  return (
    <><a className="skip-link" href="#main-content" onClick={event => {
      event.preventDefault()
      document.getElementById('main-content')?.focus()
    }}>跳转到内容</a><div className="app-shell" data-navigation={navigationOpen ? "open" : "collapsed"}>
      <aside ref={navigation} className="sidebar" id="console-navigation" hidden={!navigationOpen}
        onClick={handleNavigation}
        onKeyDown={browsePages}>
        <a className="brand" href="#timeline" translate="no" onClick={protectDraftNavigation}>
          <img src={mark} width="32" height="32" alt="" />
          <span>
            <strong>SkillTape</strong>
            <small>本机工作台</small>
          </span>
        </a>
        <div className="page-lookup">
          <input className="page-filter" ref={pageSearch} type="search" aria-label="查找页面" aria-keyshortcuts="Meta+k Control+k" placeholder="查找页面" value={filter} onChange={e=>setFilter(e.target.value)} />
          {!filter && <kbd aria-hidden="true">{shortcut('K')}</kbd>}
        </div>
        <nav aria-label="控制台导航">
          <p className="nav-label">本机工具</p>
          <NavLink query={query} href="#compare" active={route.page === 'compare'} label="对比输出" />
          <NavLink query={query} href="#task" active={route.page === 'task'} label="核对数量" />
          <p className="nav-label">录制与检查</p>
          <NavLink query={query} href="#timeline" active={route.page === 'timeline'} label="采集时间线" />
          <NavLink query={query} href={'#compile' + skillQuery} active={route.page === 'compile'} label="编译复核" />
          <NavLink query={query} href={'#permissions' + skillQuery} active={route.page === 'permissions'} label="权限" />
          <NavLink query={query} href="#batch" active={route.page === 'batch'} label="验证批次" />
          <NavLink query={query} href="#receipt" active={route.page === 'receipt'} label="查看验证凭据" />
          <p className="nav-label">交付与导出</p>
          <NavLink query={query} href="#deliveries" active={route.page === 'deliveries'} label="交付工作台" />
          <NavLink query={query} href={'#export' + skillQuery} active={route.page === 'export'} label="导出指南" />
        </nav>
        {query && <p className="lookup-help" role="status">没有匹配的页面，按 Esc 清除搜索。</p>}
        <div className="sidebar-bottom">
          <div className="local-card">
            <div>
              <strong>本机运行记录</strong>
              <span>只读检查</span>
            </div>
          </div>
        </div>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          <div className="topbar-context">
            <button ref={menuButton} className="nav-toggle" type="button" aria-controls="console-navigation" aria-expanded={navigationOpen}
              aria-label={navigationOpen ? '收起导航' : '展开导航'} onClick={toggleNavigation}>
              {navigationOpen ? '收起导航' : '展开导航'}
            </button>
            <span className="topbar-kicker">工作台</span>
            <span className="topbar-separator">/</span>
            <span>{pageLabel(route.page)}</span>
          </div>
          <details className="api-status connection-details" aria-label="本机 API 地址">
            <summary>本地工作区</summary><code>{apiBaseLabel()}</code>
          </details>
        </header>

        <main id="main-content" className="main-content" tabIndex={-1}>
          {route.page !== 'task' && route.page !== 'compare' && <details className="console-start-guide">
            <summary>如何录制、检查和重放任务？</summary>
            <ol>
              <li>先按<a href="https://github.com/Chumaniac/skilltape#快速开始" target="_blank" rel="noopener noreferrer">本机使用说明</a>，在命令行录制一次任务。</li>
              <li>打开<a href="#timeline" onClick={protectDraftNavigation}>采集时间线</a>，查看输入和生成的文件，再检查所需权限。</li>
              <li>在 macOS 或 Linux 上重放并核对结果。Windows 支持录制、编译、检查和导出。</li>
            </ol>
            <p>浏览记录不会执行命令。数量核对只计算清单里的差异。</p>
          </details>}

          {(route.page === 'compare' || hasComparison) && <div hidden={route.page !== 'compare'}>
            <RenderBoundary>
              <Suspense fallback={<PageLoading label="正在打开对比…" />}><OutputDesk /></Suspense>
            </RenderBoundary>
          </div>}
          <RenderBoundary key={route.page}>
            <Suspense fallback={<PageLoading label="正在打开工作台…" />}>
              {route.page === 'not-found' ? <section className="page-section"><header className="page-heading"><div><h1>页面不存在</h1><p className="page-description">此链接没有对应的控制台页面，请从导航选择功能或返回采集记录。</p></div></header><p><a className="button" href="#timeline">打开采集时间线</a></p></section> : null}
              {route.page === 'task' ? <LocalTaskPage /> : null}
              {route.page === 'batch' ? <BatchReviewPage /> : null}
              {route.page === 'deliveries' ? <DeliveriesPage deliveryId={route.deliveryId} offset={route.deliveryOffset} /> : null}
              {route.page === 'timeline' ? <TimelinePage tapeId={route.tapeId} tapeOffset={route.tapeOffset} eventOffset={route.eventOffset} /> : null}
              {route.page === 'compile' ? <CompileReviewPage key={route.skillId ?? ''} skillId={route.skillId} /> : null}
              {route.page === 'permissions' ? <PermissionReviewPage key={route.skillId ?? ''} skillId={route.skillId} /> : null}
              {route.page === 'receipt' ? <ReceiptViewPage key={route.receiptId ?? ''} receiptId={route.receiptId} skillId={route.skillId} /> : null}
              {route.page === 'export' ? <ExportTargetsPage key={route.skillId ?? ''} skillId={route.skillId} receiptId={route.receiptId} /> : null}
            </Suspense>
          </RenderBoundary>
        </main>

        <BuildIdentity />
        <footer className="app-footer">
          <span>SkillTape 控制台 <span translate="no">v{metadata.version}</span></span>
          <span>本机计算 · 已保存证据保持只读</span>
        </footer>
      </div>
    </div></>
  )
}

function protectDraftNavigation(event: React.MouseEvent<HTMLAnchorElement>) {
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
  if (event.currentTarget.hash === window.location.hash || (readRoute().page === 'task' && event.currentTarget.hash === '#task')) return
  // The comparison stays mounted. Only the task editor is discarded on a route change.
  const leaving = new Event('skilltape:leave-task', { cancelable: true })
  if (!window.dispatchEvent(leaving) && !window.confirm("放弃未保存的本地计算并打开其他页面？")) event.preventDefault()
}

function NavLink({
  query,
  href,
  active,
  label,
}: {
  query: string
  href: string
  active: boolean
  label: string
}) {
  if (query && !label.toLowerCase().includes(query)) return null
  return (
    <a className={'nav-link' + (active ? ' nav-link-active' : '')} href={href} aria-current={active ? 'page' : undefined} onClick={protectDraftNavigation}>
      <span>{label}</span>
    </a>
  )
}

function pageLabel(page: PageKey): string {
  if (page === 'compare') return "对比输出"
  if (page === 'task') return "核对数量"
  if (page === 'not-found') return "页面不存在"
  if (page === 'batch') return "验证批次"
  if (page === 'deliveries') return "交付工作台"
  if (page === 'compile') return "编译复核"
  if (page === 'permissions') return "权限复核"
  if (page === 'receipt') return "查看验证凭据"
  if (page === 'export') return "导出指南"
  return "采集时间线"
}

createRoot(document.getElementById('root')!).render(
  <RenderBoundary><App /></RenderBoundary>,
)
