// Exercise the extracted native console and the browser bundle shipped with it.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as wait } from 'node:timers/promises'
import { chromium } from '@playwright/test'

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
  current[3000]='ERROR [503]'
  await desk.locator('textarea').first().fill(lines.join('\n'))
  await desk.locator('textarea').last().fill(current.join('\n'))
  await desk.locator('.desk-run').click()
  const search=desk.locator('.change-search input')
  await search.fill('error')
  assert.match(await desk.locator('.change-search span').innerText(),/^2 /)
  await search.press('Enter')
  await desk.locator('.diff-row[data-current=true]').getByText('ERROR [503]',{exact:true}).first().waitFor()
  await page.screenshot({path:join(evidence,'log-search.png'),fullPage:true})
  await search.press('Shift+Enter')
  assert.match(await desk.locator('.diff-row[data-current=true]').innerText(),/error \[110\]/)
  await search.fill('[.*]')
  assert.ok(await desk.locator('.change-search button').first().isDisabled())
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
