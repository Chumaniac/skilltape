import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { OutputDesk } from '../src/pages/OutputDesk'
import { LocalTaskPage } from '../src/pages/LocalTask'
import { RenderBoundary } from '../src/RenderBoundary'
import cassette from './cassette.webp'
import mark from '../src/assets/skilltape.svg'
import '../src/base.css'
import '../src/styles.css'
import './try.css'

type Theme = 'light' | 'dark'
// Only the chosen appearance is kept, under this key. Without a choice the page follows the system.
const themeKey = 'skilltape.try.theme'
const systemDark = window.matchMedia('(prefers-color-scheme: dark)')
function storedTheme(): Theme | null {
  try {
    const value = localStorage.getItem(themeKey)
    return value === 'dark' || value === 'light' ? value : null
  } catch { return null }
}
const chosen = storedTheme()
if (chosen) document.documentElement.dataset.theme = chosen

function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(chosen ?? (systemDark.matches ? 'dark' : 'light'))
  useEffect(() => {
    const follow = () => { if (!storedTheme()) setTheme(systemDark.matches ? 'dark' : 'light') }
    systemDark.addEventListener('change', follow)
    return () => systemDark.removeEventListener('change', follow)
  }, [])
  const next: Theme = theme === 'dark' ? 'light' : 'dark'
  return <button type="button" className="theme-toggle" data-shows={next}
    aria-label={next === 'dark' ? '切换到深色外观' : '切换到浅色外观'}
    onClick={() => {
      document.documentElement.dataset.theme = next
      try { localStorage.setItem(themeKey, next) } catch { /* The choice then lasts until the page is closed. */ }
      setTheme(next)
    }}>
    <svg className="icon-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" /></svg>
    <svg className="icon-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" /></svg>
  </button>
}

createRoot(document.getElementById('root')!).render(<RenderBoundary>
  <header className="trial-nav"><img src={mark} width="32" height="32" alt="" /><strong>SkillTape</strong>
    <a href="https://github.com/Chumaniac/skilltape/releases/latest" target="_blank" rel="noopener noreferrer">下载本机版 ↗</a><ThemeToggle /></header>
  <Workspace />
</RenderBoundary>)

function Workspace() {
  const [sheet, setSheet] = useState(location.hash === '#inventory')
  useEffect(() => {
    const followLocation = () => setSheet(location.hash === '#inventory')
    window.addEventListener('hashchange', followLocation)
    return () => window.removeEventListener('hashchange', followLocation)
  }, [])
  return <main id="main-content" className="trial-content">
    <nav className="desk-tabs" aria-label="工作区">
      <a href="#compare" aria-current={!sheet ? 'location' : undefined}>
        <strong>对比输出</strong><span>找出两次运行的差异</span>
      </a>
      <a href="#inventory" aria-current={sheet ? 'location' : undefined}>
        <strong>核对数量</strong><span>按清单检查实收数量</span>
      </a>
    </nav>
    <div hidden={sheet}><OutputDesk /></div>
    <div hidden={!sheet}>
    <LocalTaskPage emptyArt={cassette} showExampleResult={new URLSearchParams(location.search).get('case') === 'recount'} />
    <section className="trial-guide" aria-label="SkillTape 使用说明">
      <p><strong>在电脑上重复核对</strong>Windows、Apple 芯片 Mac 和 Ubuntu 24.04 均可下载桌面应用，保存核对记录后，下次打开还能继续查看。重放命令需要 macOS 或 Linux。</p>
      <details>
        <summary>在电脑上复用清单</summary>
        <ol>
          <li>在清单里改一项实收数量，点“计算差异”。</li>
          <li>展开“更多下载选项”，点“导出输入 JSON”，保存清单文件。</li>
          <li>按<a href="https://github.com/Chumaniac/skilltape#快速开始" target="_blank" rel="noopener noreferrer">本机运行步骤</a>重新核对这份清单。</li>
        </ol>
      </details>
    </section>
    </div>
  </main>
}
