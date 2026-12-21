// Exercise the extracted native console and the browser bundle shipped with it.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as wait } from 'node:timers/promises'
import { chromium, expect } from '@playwright/test'

const root = resolve('unpacked/console-test')
const evidence = resolve('desktop-evidence')
await mkdir(evidence, {recursive:true})
const workspace = await mkdtemp(join(tmpdir(), 'tape console '))
const exe = process.platform === 'win32' ? 'skilltape-console-api.exe' : 'skilltape-console-api'
const child = spawn(join(root,exe), ['--workspace',workspace,'--bind','127.0.0.1','--port','0','--static-root',join(root,'console')])
const exit = once(child,'exit')
let log = '', browser, page, url
function collect(chunk) { log = (log+chunk).slice(-4096) }
child.stdout.on('data',collect)
child.stderr.on('data',collect)
try {
  for (let i=0; i<150; i++) {
    assert.equal(child.exitCode,null,'Packaged console failed to start')
    url=log.match(/listening at (http:\/\/127\.0\.0\.1:\d+)\b/)?.[1]
    if (url) break
    await wait(100)
  }
  assert.ok(url, 'No local address from packaged console')
  browser=await chromium.launch({channel:'chrome',headless:false})
  page=await browser.newPage({viewport:{width:1440,height:960}})
  page.setDefaultTimeout(12000)
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  await page.goto(url+'/#compare')
  const desk=page.locator('.output-desk')
  await desk.locator('.desk-run').click()
  const lines=Array.from({length:3200},(_,i)=>'sample '+i)
  lines[0]='unchanged ERROR'
  const current=lines.slice()
  current[17]='error [110]'
  current[400]='private nonmatching change'
  current[3000]='ERROR [503]'
  // Bulk fill skips the app's paste handler and creates thousands of browser edits.
  const hosted = process.env.GITHUB_ACTIONS === 'true'
  if (hosted) await page.context().grantPermissions(['clipboard-read','clipboard-write'],{origin:url})
  async function paste(field, text) {
    await field.focus()
    await field.selectText()
    const started=Date.now()
    if (hosted) {
      await page.evaluate(value=>navigator.clipboard.writeText(value), text)
      await field.press('ControlOrMeta+v')
    } else {
      // Keep the developer's clipboard intact during a local check.
      await field.evaluate((el,value)=>{
        const data=new DataTransfer()
        data.setData('text/plain',value)
        el.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}))
      }, text)
    }
    await expect(field).toHaveValue(text,{timeout:12000})
    console.log('Pasted',text.length,'characters in',Date.now()-started,'ms')
  }
  const previous=desk.locator('textarea').first(), next=desk.locator('textarea').last()
  const original=await next.inputValue()
  const picker=desk.locator('.desk-pair input[type=file]').last()
  await picker.setInputFiles({name:'output.log',mimeType:'text/plain',buffer:Buffer.from('\ufeff记录\r\nOK')})
  await expect(next).toHaveValue('记录\nOK')
  await desk.getByRole('button',{name:'撤销导入到「本次输出」'}).click()
  await expect(next).toHaveValue(original)
  await next.press('ControlOrMeta+Shift+z')
  await expect(next).toHaveValue('记录\nOK')
  await next.press('ControlOrMeta+z')
  await expect(next).toHaveValue(original)
  await paste(previous,lines.join('\n'))
  await paste(next,current.join('\n'))
  await desk.getByRole('button',{name:'撤销粘贴到「本次输出」'}).click()
  assert.equal(await next.inputValue(),original)
  assert.equal(await previous.inputValue(),lines.join('\n'))
  await paste(next,current.join('\n'))
  await desk.locator('.desk-run').click()
  const search=desk.locator('.change-search input')
  const scope=desk.getByRole('combobox',{name:'搜索范围'})
  await search.fill('sample 400')
  await scope.selectOption('before')
  assert.match(await desk.locator('.change-search span').innerText(),/^1 /)
  await scope.selectOption('after')
  assert.ok(await desk.getByRole('button',{name:'导出匹配行'}).isDisabled())
  await search.fill('error')
  await scope.selectOption('before')
  assert.match(await desk.locator('.change-search span').innerText(),/没有匹配/)
  await scope.selectOption('after')
  assert.match(await desk.locator('.change-search span').innerText(),/^2 /)
  await search.press('Enter')
  await desk.locator('.diff-row[data-current=true]').getByText('ERROR [503]',{exact:true}).first().waitFor()
  assert.match(await desk.locator('.change-search span').innerText(),/第 2 处/)
  const downloading = page.waitForEvent('download')
  await desk.getByRole('button',{name:'导出匹配行'}).click()
  const file = await downloading
  assert.equal(file.suggestedFilename(), 'skilltape-changes.json')
  const report = JSON.parse(await readFile(await file.path(), 'utf8'))
  assert.deepEqual(report, [
    {before:{line:18,text:'sample 17'},after:{line:18,text:'error [110]'}},
    {before:{line:3001,text:'sample 3000'},after:{line:3001,text:'ERROR [503]'}},
  ])
  const numbers = desk.getByRole('button',{name:'只导出行号'})
  const pendingIndex = page.waitForEvent('download')
  await numbers.click()
  const indexFile = await pendingIndex
  assert.equal(indexFile.suggestedFilename(), 'skilltape-lines.json')
  assert.deepEqual(JSON.parse(await readFile(await indexFile.path(), 'utf8')), [{before:18,after:18},{before:3001,after:3001}])
  const jumpMenu = desk.getByText('按行号定位')
  assert.ok(await jumpMenu.evaluate(el=>el.getBoundingClientRect().height>=44))
  await jumpMenu.click()
  const lineInput = desk.getByLabel('原始行号')
  for (const [line, expected] of [['1',/没有改动/],['3201',/1 到 3200/]]) {
    await lineInput.fill(line)
    await lineInput.press('Enter')
    assert.match(await desk.locator('.line-tools span').innerText(), expected)
    if (line === '1') {
      await desk.getByRole('button',{name:'跳到后面的第一处改动'}).click()
      assert.match(await desk.locator('.diff-row[data-current=true]').innerText(), /sample 17/)
    }
  }
  await desk.getByLabel('按哪份输出定位').selectOption('left')
  await lineInput.fill('18')
  await lineInput.press('Enter')
  assert.match(await desk.locator('.diff-row[data-current=true]').innerText(),/sample 17/)
  await lineInput.fill('3001')
  await desk.getByRole('button',{name:'查看改动'}).click()
  assert.match(await desk.locator('.diff-row[data-current=true]').innerText(),/503/)
  await page.screenshot({path:join(evidence,'log-search.png'),fullPage:true})
  await search.press('Shift+Enter')
  assert.match(await desk.locator('.diff-row[data-current=true]').innerText(),/error \[110\]/)
  await search.fill('[.*]')
  assert.ok(await numbers.isDisabled())
  assert.ok(await desk.locator('.change-search button').first().isDisabled())
  assert.ok(await desk.getByRole('button',{name:'导出匹配行'}).isDisabled())
  await search.press('Escape')
  assert.equal(await search.inputValue(),'')
  assert.ok(await desk.locator('.diff-row').count()<=12)
  assert.deepEqual(errors,[])
  assert.equal(child.exitCode,null)
  console.log(process.platform,browser.version(),'3200 lines, literal search, wrap and reverse navigation passed')
} catch(error) {
  await page?.screenshot({path:join(evidence,'failure.png')}).catch(()=>{})
  throw error
} finally {
  try {await browser?.close()} finally {
    child.kill()
    const timer=setTimeout(()=>child.kill('SIGKILL'),8000)
    try {await exit} finally {clearTimeout(timer)}
    if (url) await assert.rejects(fetch(url,{signal:AbortSignal.timeout(2000)}))
    await rm(workspace,{recursive:true,force:true})
  }
}
