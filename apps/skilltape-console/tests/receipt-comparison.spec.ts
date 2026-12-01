import {test, expect} from '@playwright/test'
const digest='a'.repeat(64)
const identity=(id:string,status:string)=>({id,receipt_sha256:digest,run_id:digest,skill_hash:digest,status,context_state:'unrecorded'})
const comparison=()=>({schema:'skilltape.dev/receipt-comparison/v1',before:identity('before','succeeded'),after:identity('after','assertion_failed'),comparability:'unknown',condition_findings:['conditions_unrecorded'],counts:{new_non_success:1,no_longer_observed_non_success:0,continuing_non_success:0,total_groups:1,outcome_groups_changed:1},changes:[{key:digest,category:'assertion',kind:'file_hash',target:'output.txt',phase:null,label_truncated:false,before:[{status:'passed',exit_code:null,count:1}],after:[{status:'failed',exit_code:null,count:1}]}],change_total:1,changes_truncated:false,execution:'not-run',provenance:'not-authenticated',export_approval:'not-granted'})

test('saved IDs select an outcome comparison without replay or export approval',async({page})=>{
 let comparisons=0,writes=0
 page.on('request',request=>{if(request.method()!=='GET'&&request.url().includes('/api/'))writes++})
 await page.route('**/api/v1/receipts?*',route=>route.fulfill({json:{schema:'skilltape.dev/console/v1',items:['before','after'].map(id=>({id,metadata_state:'available',status:'succeeded',skill_hash:digest,run_id:digest,bytes:100,modified_at_ms:null})),offset:0,limit:50,total:2,next_offset:null}}))
 await page.route('**/api/v1/receipt-comparisons?*',route=>{comparisons++;return route.fulfill({json:comparison()})})
 await page.goto('/#receipt')
 await page.getByRole('button',{name:"浏览已保存凭据",exact:true}).click()
 await page.getByRole('button',{name:"使用 before 设为较早凭据",exact:true}).click()
 await page.getByRole('button',{name:"使用 after 设为较新凭据",exact:true}).click()
 await expect(page.getByLabel("较早凭据 ID",{exact:true})).toHaveValue('before')
 await expect(page.getByLabel("较新凭据 ID",{exact:true})).toHaveValue('after')
 await page.getByRole('button',{name:"比较已保存结果",exact:true}).click()
 const result=page.getByRole('region',{name:"已保存凭据对比结果"})
 await expect(result).toContainText('运行条件缺失或无效')
 await expect(result).toContainText('output.txt')
 await expect(result).toContainText('并不能证明问题已修复')
 await expect(result).toContainText('本次对比不授予重放或导出许可')
 await page.getByLabel("较早凭据 ID",{exact:true}).fill('../outside')
 await page.getByRole('button',{name:"比较已保存结果",exact:true}).click()
 await expect(page.getByText("请选择两个不同的已保存凭据文件名，不要填写路径。",{exact:true})).toBeVisible()
 await expect(result).toHaveCount(0);expect(comparisons).toBe(1);expect(writes).toBe(0)
})

test('changing IDs aborts pending evidence and mismatched replies stay unavailable',async({page})=>{
 let release!:()=>void
 await page.route('**/api/v1/receipt-comparisons?*',async route=>{await new Promise<void>(resolve=>{release=resolve});await route.fulfill({json:comparison()}).catch(()=>{})})
 await page.goto('/#receipt')
 await page.getByLabel("较早凭据 ID",{exact:true}).fill('before');await page.getByLabel("较新凭据 ID",{exact:true}).fill('after')
 await page.getByRole('button',{name:"比较已保存结果",exact:true}).click()
 await expect(page.getByRole('button',{name:"取消对比",exact:true})).toBeVisible()
 await page.getByRole('button',{name:"取消对比",exact:true}).click()
 await expect(page.getByText("已取消对比，已保存凭据保持不变。",{exact:true})).toBeVisible()
 await page.getByLabel("较新凭据 ID",{exact:true}).fill('third');release()
 await expect(page.getByRole('region',{name:"已保存凭据对比结果"})).toHaveCount(0)
 await page.unroute('**/api/v1/receipt-comparisons?*')
 await page.route('**/api/v1/receipt-comparisons?*',route=>route.fulfill({json:comparison()}))
 await page.getByRole('button',{name:"比较已保存结果",exact:true}).click()
 await expect(page.getByText("已保存凭据的对比结果无效或不完整。",{exact:true})).toBeVisible()
 await expect(page.getByRole('region',{name:"已保存凭据对比结果"})).toHaveCount(0)
})

test('different package conditions are explicit on a narrow screen',async({page})=>{
 await page.setViewportSize({width:390,height:844})
 const value=comparison();value.comparability='incomparable';value.after.skill_hash='b'.repeat(64);value.condition_findings=['package_changed','conditions_unrecorded'];value.changes[0].target='x'.repeat(241);value.changes[0].label_truncated=true
 await page.route('**/api/v1/receipt-comparisons?*',route=>route.fulfill({json:value}))
 await page.goto('/#receipt');await page.getByLabel("较早凭据 ID",{exact:true}).fill('before');await page.getByLabel("较新凭据 ID",{exact:true}).fill('after')
 await page.getByRole('button',{name:"比较已保存结果",exact:true}).click()
 const result=page.getByRole('region',{name:"已保存凭据对比结果"})
 await expect(result).toContainText('运行条件存在差异')
 await expect(result).toContainText("技能包发生变化")
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
})

test('a failed receipt finds a reference and shows changed evidence after a retry',async({page})=>{
 let reads=0
 await page.route('**/api/v1/receipts/after',route=>route.fulfill({json:{
  schema:'skilltape.dev/receipt/v1',id:'after',
  document:{schema:'skilltape.dev/receipt/v1',run_id:digest,skill_hash:digest,status:'assertion_failed',steps:[],assertions:[],policy_decisions:[]},
 }}))
 await page.route('**/api/v1/receipts?*',route=>{
  const query=new URL(route.request().url()).searchParams
  expect(query.get('status')).toBe('succeeded')
  expect(query.get('skill_hash')).toBe(digest)
  return route.fulfill({json:{schema:'skilltape.dev/console/v1',items:[
   {id:'before',metadata_state:'available',status:'succeeded',skill_hash:digest,run_id:digest,bytes:100,modified_at_ms:null},
  ],offset:0,limit:50,total:1,next_offset:null}})
 })
 await page.route('**/api/v1/receipt-comparisons?*',route=>{
  reads++
  return reads===1?route.fulfill({status:503,json:{error:{code:'busy'}}}):route.fulfill({json:comparison()})
 })
 await page.goto('/#receipt?run=after')
 const quick=page.getByRole('region',{name:'定位新增失败'})
 await quick.getByRole('button',{name:'找成功记录'}).click()
 await expect(quick.getByRole('alert')).toBeVisible()
 await quick.getByRole('button',{name:'与 before 比较'}).click()
 await expect(quick.getByRole('heading',{name:'记录中的结果变化'})).toBeFocused()
 await expect(quick.getByRole('heading',{name:'优先核对新增的非成功结果'})).toBeVisible()
 await expect(quick.getByText('output.txt',{exact:true}).first()).toBeVisible()
 expect(reads).toBe(2)
})

test('several successful records require an explicit reference choice', async({page})=>{
 let comparisons=0
 await page.route('**/api/v1/receipts/after',route=>route.fulfill({json:{
  schema:'skilltape.dev/receipt/v1',id:'after',
  document:{schema:'skilltape.dev/receipt/v1',run_id:digest,skill_hash:digest,status:'assertion_failed',steps:[],assertions:[],policy_decisions:[]},
 }}))
 await page.route('**/api/v1/receipts?*',route=>route.fulfill({json:{
  schema:'skilltape.dev/console/v1',items:['older','before'].map(id=>({id,metadata_state:'available',status:'succeeded',skill_hash:digest,run_id:digest,bytes:100,modified_at_ms:null})),
  offset:0,limit:50,total:2,next_offset:null,
 }}))
 await page.route('**/api/v1/receipt-comparisons?*',route=>{comparisons++;return route.fulfill({json:comparison()})})
 await page.goto('/#receipt?run=after')
 const quick=page.getByRole('region',{name:'定位新增失败'})
 await quick.getByRole('button',{name:'找成功记录'}).click()
 await expect(quick.getByRole('button',{name:'与 older 比较'})).toBeVisible()
 expect(comparisons).toBe(0)
 await quick.getByRole('button',{name:'与 before 比较'}).click()
 await expect(quick.getByRole('heading',{name:'记录中的结果变化'})).toBeFocused()
 expect(comparisons).toBe(1)
})
