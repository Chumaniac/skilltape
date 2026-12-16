import { expect, test } from '@playwright/test'

test('an unknown view has a recovery route and never loads an unrelated timeline', async ({ page }) => {
  const reads: string[] = []
  await page.route('**/api/v1/**', route => {
    reads.push(route.request().url())
    return route.fulfill({ status: 503, json: { error: { code: 'offline', message: 'API unavailable' } } })
  })
  await page.goto('/#not-a-console-view')
  await expect(page.getByRole('heading', { name: "页面不存在", exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: "打开采集时间线", exact: true })).toHaveAttribute('href', '#timeline')
  expect(reads).toEqual([])
})

test('keyboard users can skip navigation without changing the active hash route', async ({ page }) => {
  await page.goto('/#export')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: "跳转到内容", exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('#main-content')).toBeFocused()
  expect(new URL(page.url()).hash).toBe('#export')
})

test('an export without a chosen package asks for a real saved package', async ({ page }) => {
  const writes: string[] = []
  page.on('request', request => { if (request.method() !== 'GET') writes.push(request.method()) })
  await page.goto('/#export')
  await expect(page.getByRole('heading', { name: "选择要导出的技能包", exact: true })).toBeVisible()
  await expect(page.getByLabel("已保存技能包 ID")).toBeVisible()
  await expect(page.getByRole('region', {name:"导出命令"})).toHaveCount(0)
  expect(writes).toEqual([])
})

test('the reconciliation entry loads receipt review only on first navigation', async ({page}) => {
  const receipts: string[] = []
  page.on('request', request => {
    if (/\/ReceiptView(?:\.|-)/.test(new URL(request.url()).pathname)) receipts.push(request.url())
  })
  await page.goto('/#task')
  await expect(page.locator('.quantity-editor input').first()).toBeVisible()
  expect(receipts).toHaveLength(0)
  await page.locator('a.nav-link[href="#receipt"]').click()
  await expect(page.getByRole('button', { name:'应用凭据筛选' })).toBeVisible()
  expect(receipts).toHaveLength(1)
  await page.locator('a.nav-link[href="#task"]').click()
  await expect(page.locator('.quantity-editor input').first()).toBeVisible()
  await page.locator('a.nav-link[href="#receipt"]').click()
  await expect(page.getByRole('button', { name:'应用凭据筛选' })).toBeVisible()
  expect(receipts).toHaveLength(1)
})

test('phone navigation returns focus on Escape, preserves a cancelled edit and closes after selection', async ({ page }) => {
  await page.setViewportSize({width:390,height:844})
  await page.goto('/#task')
  const toggle = page.locator('.nav-toggle')
  const active = page.locator('#console-navigation [aria-current="page"]')
  const input = page.getByLabel('实收数量 1', {exact:true})
  await input.fill('17')
  await toggle.click()
  await expect(active).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(toggle).toHaveAttribute('aria-expanded','false')
  await expect(toggle).toBeFocused()
  await toggle.click()
  const destination = page.getByRole('link',{name:'导出指南',exact:true})
  page.once('dialog',dialog=>dialog.dismiss())
  await destination.click()
  await expect(toggle).toHaveAttribute('aria-expanded','true')
  await expect(input).toHaveValue('17')
  page.once('dialog',dialog=>dialog.accept())
  await destination.click()
  await expect(toggle).toHaveAttribute('aria-expanded','false')
  await expect(page.locator('#main-content')).toBeFocused()
  await expect(page.getByRole('heading',{name:'选择要导出的技能包',exact:true})).toBeVisible()
})

test('the open sidebar leaves room for item names in tablet windows', async ({page}) => {
  await page.setViewportSize({width:768,height:1024})
  await page.goto('/#task')
  const name = page.getByLabel('物品名称 1',{exact:true})
  await expect(name).toBeVisible()
  expect((await name.boundingBox())!.width).toBeGreaterThanOrEqual(100)
  await page.getByRole('button',{name:'计算差异',exact:true}).click()
  await expect(page.getByText('1 项差异',{exact:true})).toBeVisible()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(768)
})
