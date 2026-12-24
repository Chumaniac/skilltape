// Launch the extracted application itself. Only the OS file picker and confirmation responses
// are automated; the window, native menu, renderer, saved state and Rust service are real.
import { _electron as electron } from 'playwright'
import { expect } from '@playwright/test'
import { mkdtemp, mkdir, realpath, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

const [binary, devApp] = process.argv.slice(2)
const root = await mkdtemp(join(tmpdir(), 'SkillTape desktop '))
const profile = join(root, 'profile')
const directory = join(root, '工作记录 01')
const evidence = resolve('desktop-evidence')
await mkdir(evidence, {recursive: true})
await mkdir(directory)
let instance, page
const errors = []
async function open() {
  instance = await electron.launch({
    executablePath: resolve(binary), chromiumSandbox: true, timeout: 35000,
    args: ['--user-data-dir=' + profile, ...(devApp ? [resolve(devApp)] : [])],
  })
  instance.process().stderr?.on('data', bytes => {
    if (/JavaScript error|Uncaught|Error loading|Unable to load preload/i.test(String(bytes))) console.error(String(bytes).slice(-600))
  })
  page = await instance.firstWindow({timeout: 20000})
  page.setDefaultTimeout(12000)
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', msg => { if (msg.type() === 'error') console.error(msg.text().slice(0,300)) })
  assert.equal(await realpath(await instance.evaluate(({app}) => app.getPath('userData'))), await realpath(profile))
  await page.locator('.timeline-empty').waitFor({timeout: 25000})
  assert.equal(await page.evaluate(() => window.__NATIVE_WORKSPACE__ === true && typeof window.require === 'undefined'), true)
  assert.equal(await page.evaluate(async () => (await fetch('/api/v1/build-info')).ok), true)
  assert.equal(await page.evaluate(async () => (await fetch('/private')).status), 403)
  assert.equal(await instance.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences().sandbox), true)
}
async function menu(label) {
  await instance.evaluate(({Menu, BrowserWindow}, label) => {
    const item = Menu.getApplicationMenu().items.flatMap(i => i.submenu.items).find(i => i.label === label)
    if (!item) throw Error('Missing menu item ' + label)
    item.click(undefined, BrowserWindow.getAllWindows()[0])
  }, label)
}
async function close() {
  await instance.close()
  instance = null
}
try {
  await open()
  await page.evaluate(() => document.fonts.ready.then(() => true))
  await page.screenshot({path:join(evidence,'timeline.png'), animations: 'disabled'})
  await instance.evaluate(({dialog}, path) => {
    dialog.showOpenDialog = async () => ({canceled: false, filePaths: [path]})
  }, directory)
  const nav = page.waitForEvent('framenavigated', {predicate:f=>f === page.mainFrame() && f.url().endsWith('#timeline')})
  await page.locator('a[href="/open-workspace"]').click({noWaitAfter:true})
  await nav
  await page.locator('.timeline-empty').waitFor()
  assert.equal(JSON.parse(await readFile(join(profile, 'window.json'))).workspace, directory)
  await page.keyboard.press('Control+k')
  await expect(page.locator('.page-filter')).toBeFocused()
  await page.locator('.page-filter').fill('对比输出')
  await page.keyboard.press('Enter')
  await page.locator('.desk-run').click()
  await page.locator('.output-desk textarea').first().fill('before\nerror 1')
  await page.locator('.output-desk textarea').last().fill('before\nerror 2')
  await page.locator('.desk-run').click()
  await page.locator('.change-search input').waitFor()
  await page.screenshot({path:join(evidence,'compare.png'), animations: 'disabled'})
  await instance.evaluate(({dialog}) => {
    dialog.showMessageBoxSync = () => { globalThis.rejectedSwitch = true; return 0 }
  })
  await menu('打开工作目录…')
  await expect.poll(() => instance.evaluate(() => globalThis.rejectedSwitch)).toBe(true)
  await expect(page.locator('.change-search input')).toBeVisible()
  await instance.evaluate(({dialog}) => { dialog.showMessageBoxSync = () => 1 })
  await page.locator('.page-filter').fill('')
  // Switching tools keeps the comparison. An unexpected discard dialog
  // must not be accepted here or leak into the later window close.
  const pin = page.locator('.review-pin')
  await pin.click()
  await page.locator('nav a[href="#task"]').click()
  await expect(page.locator('.output-desk')).toBeHidden()
  await page.locator('nav a[href="#compare"]').click()
  await expect(pin).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.change-search input')).toBeVisible()
  await page.locator('nav a[href="#task"]').click()
  await page.getByRole('button',{name:'计算差异', exact:true}).click()
  await page.locator('[data-desktop-save]').waitFor()
  await menu('保存记录')
  await expect(page.locator('[data-desktop-save]')).toBeDisabled()
  const saveAs = join(root, 'export.csv')
  await instance.evaluate(({session}, file) => {
    session.defaultSession.once('will-download', (event, item) => {
      if (!event.defaultPrevented) item.setSavePath(file)
    })
  }, saveAs)
  await page.getByRole('button',{name:'下载表格',exact:true}).click()
  await expect.poll(async () => (await readFile(saveAs, 'utf8').catch(()=>''))).toContain('差异')
  await menu('放大')
  await close()
  await open()
  await expect.poll(() => instance.evaluate(({BrowserWindow}) => Math.round(BrowserWindow.getAllWindows()[0].webContents.getZoomFactor()*100))).toBe(110)
  await page.locator('nav a[href="#task"]').click()
  await expect(page.getByRole('button',{name:'打开',exact:true})).toHaveCount(1)
  await close()
  assert.deepEqual(errors,[])
  await writeFile(join(evidence, 'desktop.json'), JSON.stringify({platform:process.platform,
    arch:process.arch, workspace:true, csv:true, nativeMenu:true, restart:true, sandbox:true, errors}))
  console.log('Desktop application passed: workspace, comparison, save, zoom, restart')
} catch (error) {
  if (page && !page.isClosed()) {
    console.error(page.url(), (await page.locator('body').innerText({timeout:2000}).catch(()=>'' )).slice(0,250))
    await page.screenshot({path:join(evidence,'failure.png'),timeout:2500}).catch(()=>{})
  }
  throw error
} finally {
  if (instance) {
    await instance.evaluate(({app}) => app.exit(1)).catch(()=>{})
    await instance.close().catch(()=>{})
  }
  await rm(root,{recursive:true,force:true,maxRetries:5})
}
