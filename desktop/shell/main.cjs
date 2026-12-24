const { app, BrowserWindow, Menu, dialog, session, shell, protocol, screen } = require('electron')
const { join, basename } = require('node:path')
const { mkdirSync, readFileSync, renameSync, writeFileSync } = require('node:fs')
const { startBackend, serve } = require('./backend.cjs')

app.setName('SkillTape')
if (process.platform === 'win32') app.setAppUserModelId('com.chumaniac.skilltape')
app.enableSandbox()
protocol.registerSchemesAsPrivileged([{ scheme: 'skilltape', privileges: {
  standard: true, secure: true, supportFetchAPI: true, stream: true
} }])

const profile = app.getPath('userData')
const preferences = join(profile, 'window.json')
const home = join(profile, 'workspace')
const timeline = 'skilltape://desktop/#timeline'
let win, backend, changing = false, recovering = false
let settings = {}
try { settings = JSON.parse(readFileSync(preferences, 'utf8')) || {} } catch {}
const clamp = (value, min, max, fallback) => Number.isInteger(value) ? Math.min(max, Math.max(min, value)) : Math.min(fallback, max)
let zoom = clamp(settings.zoom, 80, 160, 100)
function remember() {
  if (!win || win.isDestroyed()) return
  const {width, height} = win.getNormalBounds()
  const data = {width, height, zoom, workspace: settings.workspace}
  try {
    writeFileSync(preferences + '.tmp', JSON.stringify(data), {mode: 0o600})
    renameSync(preferences + '.tmp', preferences)
  } catch {
    dialog.showErrorBox('偏好设置未保存', '请检查应用数据目录的写入权限和可用空间。')
  }
}
function setZoom(delta) {
  zoom = delta ? clamp(zoom + delta, 80, 160, 100) : 100
  win.webContents.setZoomFactor(zoom / 100)
}
function allowDiscard() {
  return dialog.showMessageBoxSync(win, {
    type: 'warning', message: '还有未保存或未完成的工作',
    detail: '继续可能丢失编辑或中断当前操作。已保存的内容仍会保留。',
    buttons: ['继续编辑', '放弃并继续'], defaultId: 0, cancelId: 0, noLink: true
  }) === 1
}
async function changeWorkspace(pick) {
  if (changing) return
  changing = true
  let next
  try {
    let workspace = settings.workspace || home
    if (pick) {
      const choice = await dialog.showOpenDialog(win, {title: '打开工作目录', properties: ['openDirectory']})
      if (choice.canceled || !choice.filePaths.length) return
      workspace = choice.filePaths[0]
    }
    if (workspace === home) mkdirSync(home, {recursive: true, mode: 0o700})
    next = await startBackend(workspace, stopped => {
      if (backend === stopped && !win.isDestroyed()) {
        backend = undefined
        recover()
      }
    })
    if (win.isDestroyed()) return
    // Keep the previous server and document live until the selection is ready and accepted.
    if (win.webContents.getURL() && await win.webContents.executeJavaScript(
      "!window.dispatchEvent(new Event('beforeunload', {cancelable: true}))"
    ) && !allowDiscard()) return
    const previous = backend
    backend = next
    settings.workspace = workspace
    previous?.stop()
    win.setTitle('SkillTape · ' + basename(workspace))
    remember()
    // An explicit approval above covers this navigation only.
    switching = true
    try {
      // A distinct query forces a fresh document even when already on the timeline.
      await win.loadURL(timeline.replace('#', '?view=' + Date.now() + '#'))
    } finally { switching = false }
  } catch {
    if (!win.isDestroyed()) {
      if (!backend) recover()
      else dialog.showErrorBox('未能打开工作目录', '请检查目录是否存在、是否有读取权限。当前工作区已保留。')
    }
  } finally {
    if (next && next !== backend) next.stop()
    changing = false
  }
}
function recover() {
  if (recovering) return
  recovering = true
  setImmediate(async () => {
    const choice = await dialog.showMessageBox(win, {
      type: 'error', message: '本机工作区暂时无法连接',
      detail: '检查工作目录是否可读，或打开另一个目录。当前页面的草稿仍可保留。',
      buttons: ['重试', '打开其他目录…', '取消'], cancelId: 2, noLink: true
    })
    recovering = false
    if (choice.response !== 2) changeWorkspace(choice.response === 1)
    else if (!win.webContents.getURL()) win.close()
  })
}
function installMenu() {
  const item = (label, accelerator, click) => ({label, accelerator, click})
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {label: '文件', submenu: [
      item('打开工作目录…', 'CmdOrCtrl+O', () => changeWorkspace(true)),
      item('保存记录', 'CmdOrCtrl+S', () => win.webContents.executeJavaScript(
        "document.querySelector('[data-desktop-save]:not(:disabled)')?.click()")),
      {type: 'separator'}, {role: 'close', label: '关闭窗口'}
    ]},
    {label: '编辑', submenu: [
      {role: 'undo', label: '撤销'}, {role: 'redo', label: '重做'}, {type: 'separator'},
      {role: 'cut', label: '剪切'}, {role: 'copy', label: '复制'}, {role: 'paste', label: '粘贴'},
      {role: 'selectAll', label: '全选'}
    ]},
    {label: '显示', submenu: [
      item('重新载入', 'CmdOrCtrl+R', () => win.reload()),
      item('放大', 'CmdOrCtrl+=', () => setZoom(10)),
      item('缩小', 'CmdOrCtrl+-', () => setZoom(-10)),
      item('实际大小', 'CmdOrCtrl+0', () => setZoom(0)),
      {role: 'togglefullscreen', label: '切换全屏'}
    ]},
    {label: '帮助', submenu: [
      item('使用指南', 'F1', () => shell.openExternal('https://github.com/Chumaniac/skilltape#快速开始')),
      {label: '关于 SkillTape', click: () => dialog.showMessageBox(win, {
        message: 'SkillTape ' + app.getVersion(), detail: '在本机对比日志、核对数量和查看采集记录。\n重放和验证需要 macOS 或 Linux。'
      })}
    ]}
  ]))
}
let switching = false
function openWindow() {
  const {width, height} = screen.getPrimaryDisplay().workAreaSize
  win = new BrowserWindow({
    title: 'SkillTape', icon: join(__dirname, 'icon.png'), backgroundColor: '#faf7ee',
    width: clamp(settings.width, 600, width, Math.min(1440, Math.round(width * .9))),
    height: clamp(settings.height, 480, height, Math.min(960, Math.max(520, height - 86))),
    minWidth: 420, minHeight: 400,
    webPreferences: { preload: join(__dirname, 'preload.cjs'), nodeIntegration: false,
      contextIsolation: true, sandbox: true, webviewTag: false, navigateOnDragDrop: false }
  })
  const web = win.webContents
  session.defaultSession.protocol.handle('skilltape', request => serve(request, backend))
  // The copy buttons need plain-text writes. Never grant clipboard reads or device access.
  const allowCopy = (source, permission) => source === web && permission === 'clipboard-sanitized-write' &&
    web.getURL().startsWith('skilltape://desktop/')
  session.defaultSession.setPermissionRequestHandler((source, permission, callback) => callback(allowCopy(source, permission)))
  session.defaultSession.setPermissionCheckHandler(allowCopy)
  session.defaultSession.on('will-download', (event, item, source) => {
    if (source !== web || !item.getURL().startsWith('blob:skilltape://desktop/')) return event.preventDefault()
    item.setSaveDialogOptions({title: '保存文件', defaultPath: join(app.getPath('downloads'), basename(item.getFilename()))})
  })
  web.setWindowOpenHandler(({url}) => {
    if (/^https:\/\/github\.com\/Chumaniac\/skilltape(?:[#/?]|$)/.test(url)) shell.openExternal(url)
    return {action: 'deny'}
  })
  web.on('will-navigate', (event, url) => {
    event.preventDefault()
    if (url === 'skilltape://desktop/open-workspace') changeWorkspace(true)
  })
  web.on('page-title-updated', event => event.preventDefault())
  web.on('will-prevent-unload', event => {
    if (switching || allowDiscard()) event.preventDefault()
    switching = false
  })
  web.on('did-finish-load', () => { switching = false; web.setZoomFactor(zoom / 100); web.focus() })
  win.on('close', remember)
  win.on('closed', () => { backend?.stop(); app.quit() })
  installMenu()
  changeWorkspace(false)
}
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    if (!win || win.isDestroyed()) return
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
  })
  app.whenReady().then(openWindow)
  app.on('will-quit', () => backend?.stop())
}
