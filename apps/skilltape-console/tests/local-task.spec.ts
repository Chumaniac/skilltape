import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
test.use({ locale: "en-US" });
const key = "skilltape.local-reconciliation.v1";
test("CSV import previews duplicate and invalid rows and preserves source lines", async ({ page }) => {
  await page.goto("/#task");
  await page.getByText("导入清单", { exact: true }).click();
  const picker = page.getByLabel("选择 CSV 文件", { exact: true });
  const upload = (body: string) => picker.setInputFiles({
    name: "inventory.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("\uFEFF物品,应有数量,实收数量\r\n" + body),
  });
  await upload('"纸,蓝",5,3\r\n\r\n"纸,蓝",1000000001,4\r\n');
  await expect(page.getByText(/第 4 行.*数量/)).toBeVisible();
  await expect(page.getByRole("button", { name: "使用清单" })).toBeDisabled();
  await expect(page.getByLabel("物品名称 1", { exact: true })).toHaveValue("笔记本");

  await upload('"纸,蓝",5,3\r\n\r\n"纸,蓝",1,2\r\n=cost,2,1\r\n');
  await expect(page.getByText(/合并同名物品/)).toBeVisible();
  await page.getByRole("button", { name: "使用清单" }).click();
  await page.getByRole("button", { name: "计算差异", exact: true }).click();
  await expect(page.getByRole("row", { name: /纸,蓝/ })).toContainText("2、4");

  await page.getByRole("button", { name: "保存记录", exact: true }).click();
  await page.reload();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "打开", exact: true }).click();
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "下载表格", exact: true }).click();
  const output = await readFile((await (await pending).path())!, "utf8");
  expect(output).toContain('物品,应有数量,实收数量,差异,CSV 原行');
  expect(output).toContain('"纸,蓝",6,5,-1,"2、4"');
  expect(output).toContain('"\'=cost",2,1,-1,"5"');
});

test("local reconciliation saves, restores and exports a calculation without a Receipt", async ({
  page,
}) => {
  await page.goto("/#task");
  await page
    .getByRole("button", { name: "计算差异", exact: true })
    .click();
  await expect(page.getByText("1 项差异", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "保存记录", exact: true })
    .click();
  await page.reload();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "打开", exact: true }).click();
  await expect(page.getByText("1 项差异", { exact: true })).toBeVisible();
  await page.getByText("更多下载选项", {exact:true}).click();
  const downloaded = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "导出结果 JSON", exact: true })
    .click();
  const file = await downloaded;
  const data = JSON.parse(await readFile((await file.path())!, "utf8"));
  expect(data.balanced).toBe(false);
  expect(data).not.toHaveProperty("receipt");
});
test("edited and invalid input cannot keep an earlier calculated result", async ({
  page,
}) => {
  await page.goto("/#task");
  await page
    .getByRole("button", { name: "计算差异", exact: true })
    .click();
  await expect(page.getByText("1 项差异", { exact: true })).toBeVisible();
  await page.getByText("导入清单", {exact:true}).click();
  await page.getByRole("button", { name: "编辑 JSON", exact: true }).click();
  await page.getByLabel("应有数量与实收数量（JSON）").fill("{bad");
  await expect(page.locator(".task-more")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "导出结果 JSON", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "计算差异", exact: true })
    .click();
  await expect(page.getByRole("status")).not.toContainText("计算完成");
  await expect(
    page.getByRole("button", { name: "保存记录", exact: true }),
  ).toHaveCount(0);
});
test("corrupt saved history is preserved while new results remain exportable", async ({
  page,
}) => {
  await page.addInitScript(
    (k) => sessionStorage.setItem(k, "corrupt-original"),
    key,
  );
  await page.goto("/#task");
  await expect(page.getByRole("status")).toContainText(
    "原始存储已保留",
  );
  await page
    .getByRole("button", { name: "计算差异", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "保存记录", exact: true }),
  ).toBeDisabled();
  expect(await page.evaluate((k) => sessionStorage.getItem(k), key)).toBe(
    "corrupt-original",
  );
  await page.getByText("更多下载选项", {exact:true}).click();
  await expect(
    page.getByRole("button", { name: "导出结果 JSON", exact: true }),
  ).toBeEnabled();
});
test("the task is usable on a 320px screen", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/#task");
  await page
    .getByRole("button", { name: "计算差异", exact: true })
    .click();
  await expect(page.getByText("1 项差异", { exact: true })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 2,
    ),
  ).toBe(true);
});

test("item editor updates real quantities without requiring JSON", async ({
  page,
}) => {
  await page.goto("/#task");
  await expect(
    page.getByLabel("应有数量与实收数量（JSON）"),
  ).toHaveCount(0);
  await page.getByLabel("实收数量 1", { exact: true }).fill("5");
  await page
    .getByRole("button", { name: "计算差异", exact: true })
    .click();
  await expect(page.getByText("数量一致", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "添加物品", exact: true }).click();
  await page.getByLabel("物品名称 3", { exact: true }).fill("paper");
  await page.getByLabel("应有数量 3", { exact: true }).fill("2");
  await page
    .getByRole("button", { name: "计算差异", exact: true })
    .click();
  await expect(page.getByText("1 项差异", { exact: true })).toBeVisible();
  await page.getByLabel("应有数量 3", { exact: true }).fill("");
  await page
    .getByRole("button", { name: "计算差异", exact: true })
    .click();
  await expect(page.locator(".task-more")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "导出结果 JSON", exact: true }),
  ).toHaveCount(0);
});

test("rows of one item that total past the row limit stay editable in the item editor", async ({ page }) => {
  await page.goto("/#task");
  await page.getByText("导入清单", {exact:true}).click();
  await page.getByRole("button", { name: "编辑 JSON", exact: true }).click();
  await page.getByLabel("应有数量与实收数量（JSON）").fill(JSON.stringify({
    expected: [{ item: "纸", quantity: 1000000000 }, { item: "纸", quantity: 1000000000 }],
    received: [{ item: "纸", quantity: 1000000000 }, { item: "纸", quantity: 999999999 }],
  }));
  await page.getByRole("button", { name: "编辑物品", exact: true }).click();
  await expect(page.getByLabel("应有数量 1", { exact: true })).toHaveValue("1000000000");
  await expect(page.getByLabel("应有数量 2", { exact: true })).toHaveValue("1000000000");
  await expect(page.getByLabel("实收数量 2", { exact: true })).toHaveValue("999999999");
  await page.getByLabel("实收数量 2", { exact: true }).fill("1000000000");
  await page.getByRole("button", { name: "计算差异", exact: true }).click();
  await expect(page.getByText("数量一致", { exact: true })).toBeVisible();
  await expect(page.locator(".task-table tbody tr")).toHaveCount(1);
  await expect(page.locator(".task-table tbody")).toContainText("2000000000");
});

test("difference-only viewing keeps the full result available for export", async ({ page }) => {
  await page.goto("/#task");
  await page.getByRole("button", { name: "计算差异", exact: true }).click();
  await expect(page.locator(".task-table tbody tr")).toHaveCount(2);
  await page.getByRole("checkbox", { name: "仅看差异", exact: true }).check();
  await expect(page.locator(".task-table tbody tr")).toHaveCount(1);
  await expect(page.locator(".task-table tbody")).toContainText("笔记本");
  await page.getByText("更多下载选项", {exact:true}).click();
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出结果 JSON", exact: true }).click();
  const exported = JSON.parse(await readFile((await (await pending).path())!, "utf8"));
  expect(exported.rows).toHaveLength(2);
  expect(exported.rows.some((row: { item: string; difference: number }) => row.item === "铅笔" && row.difference === 0)).toBe(true);
  await page.getByRole("checkbox", { name: "仅看差异", exact: true }).uncheck();
  await expect(page.locator(".task-table tbody tr")).toHaveCount(2);
});

test("the interface stays Chinese in an English browser and JSON keeps stable keys", async ({ page }) => {
  await page.goto('/#task');
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
  await expect(page.getByRole('heading', { name: '核对数量', exact: true })).toBeVisible();
  await expect(page.getByLabel('物品名称 1', { exact: true })).toHaveValue('笔记本');
  await page.getByText("导入清单", {exact:true}).click();
  await page.getByRole('button', { name: '编辑 JSON', exact: true }).click();
  const input = page.getByLabel('应有数量与实收数量（JSON）');
  const request = JSON.parse(await input.inputValue());
  expect(Object.keys(request).sort()).toEqual(['expected', 'received']);
  await input.fill('{bad');
  await page.getByRole('button', { name: '计算差异', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('JSON 格式有误，请检查括号、逗号和引号。');
  await expect(page.locator(".task-more")).toHaveCount(0);
  await expect(page.getByRole('button', { name: '导出结果 JSON', exact: true })).toHaveCount(0);
});

test("replacing a draft with the example respects a cancelled confirmation", async ({ page }) => {
  await page.goto("/#task");
  const item = page.getByLabel("物品名称 1", { exact: true });
  await item.fill("保留这份输入");
  page.once("dialog", dialog => dialog.dismiss());
  await page.getByRole("button", {name: "填入示例"}).click();
  await expect(item).toHaveValue("保留这份输入");
});

test("a history that becomes unreadable after opening is never overwritten", async ({ page }) => {
  await page.goto("/#task");
  await page.getByRole("button", {name: "计算差异"}).click();
  for (const raw of ["damaged", ""]) {
    await page.evaluate(([key, raw]) => sessionStorage.setItem(key, raw), [key, raw]);
    await page.getByRole("button", {name:"保存记录"}).click();
    expect(await page.evaluate(key => sessionStorage.getItem(key), key)).toBe(raw);
    await expect(page.getByRole("status")).toContainText("原始存储已保留");
  }
});

test("CSV carries the filtered rows and treats a formula-like item as text", async ({ page }) => {
  await page.goto("/#task");
  const name = '=SUM(1,2)"纸"';
  await page.getByText("导入清单", {exact:true}).click();
  await page.getByRole("button",{name:"编辑 JSON",exact:true}).click();
  await page.getByLabel("应有数量与实收数量（JSON）").fill(JSON.stringify({
    expected:[{item:name,quantity:4},{item:"相符",quantity:1}], received:[{item:"相符",quantity:1}]
  }));
  await page.getByRole("button",{name:"计算差异",exact:true}).click();
  await page.getByLabel("仅看差异").check();
  const [download] = await Promise.all([
    page.waitForEvent("download"), page.getByRole("button",{name:"下载表格"}).click()
  ]);
  expect(download.suggestedFilename()).toBe("reconciliation-differences.csv");
  expect(await readFile((await download.path())!, "utf8")).toBe("\uFEFF物品,应有数量,实收数量,差异\r\n\"'=SUM(1,2)\"\"纸\"\"\",4,0,-4\r\n");
});

test('invalid input is reported and the retained draft is restored on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#task');
  await page.getByText("导入清单", {exact:true}).click();
  await page.getByRole('button', { name: '编辑 JSON', exact: true }).click();
  const draft = page.getByLabel('应有数量与实收数量（JSON）');
  await draft.fill('{not-json');
  await page.getByRole('button', { name: '计算差异', exact: true }).click();
  await expect(page.locator('#task-result-panel')).toBeVisible();
  await expect(page.getByRole('status')).toContainText('JSON 格式有误');
  await page.getByRole('button', { name: '返回编辑清单', exact: true }).click();
  await expect(draft).toHaveValue('{not-json');
});

test("a full saved history retains every record and keeps the new result exportable", async ({ page }) => {
  await page.goto("/#task");
  await page.getByRole("button", { name: "计算差异", exact: true }).click();
  const save = page.locator("[data-desktop-save]");
  await save.click();
  await expect(save).toBeDisabled();
  const before = await page.evaluate(key => {
    const history = JSON.parse(sessionStorage.getItem(key)!);
    history.items = Array.from({length: 20}, (_, i) => ({ ...history.items[0], id: "retained-" + i }));
    const raw = JSON.stringify(history);
    sessionStorage.setItem(key, raw);
    return raw;
  }, key);
  await page.reload();
  await page.getByRole("button", { name: "计算差异", exact: true }).click();
  await save.click();
  await expect(page.getByText(/记录已满/)).toBeVisible();
  expect(await page.evaluate(key => sessionStorage.getItem(key), key)).toBe(before);
  await page.getByText("更多下载选项", {exact:true}).click();
  await expect(page.getByRole("button",{name:"导出结果 JSON",exact:true})).toBeEnabled();
});


test("pagination preserves absolute edits, hidden invalid rows and cross-page exports", async ({page}) => {
  await page.goto("/#task");
  const button = (name:string) => page.getByRole("button",{name,exact:true});
  await page.getByText("导入清单",{exact:true}).click();
  const rows = Array.from({length:101}, (_,i) => "carton-"+String(i+1).padStart(3,"0")+",9,8");
  await page.getByLabel("选择 CSV 文件",{exact:true}).setInputFiles({
    name:"items.csv",mimeType:"text/csv",
    buffer:Buffer.from(["物品,应有数量,实收数量",...rows].join("\n")),
  });
  await button("使用清单").click();
  await expect(page.locator(".quantity-editor fieldset")).toHaveCount(25);
  await page.locator("#edit-page").selectOption("4");
  const last = page.getByLabel("实收数量 101",{exact:true});
  await last.fill("");
  await page.locator("#edit-page").selectOption("0");
  await button("计算差异").click();
  await expect(last).toBeFocused();
  await last.fill("9");
  await button("计算差异").click();
  await expect(page.locator("#task-result-panel tbody tr")).toHaveCount(50);
  await page.locator("#result-page").selectOption("2");
  await expect(page.getByRole("row",{name:/carton-101/})).toContainText("0");
  await page.getByLabel("仅看差异").check();
  await expect(page.locator("#result-page")).toHaveValue("0");
  const search = page.locator("#task-search");
  await search.fill("carton-0");
  const [download] = await Promise.all([page.waitForEvent("download"),button("下载表格").click()]);
  const data = await readFile(await download.path(),"utf8");
  expect(data.trim().split("\n")).toHaveLength(100);
  expect(data).toContain("carton-099");
  expect(data).not.toContain("carton-100");
  await search.fill("no such item");
  await expect(button("下载表格")).toBeDisabled();
  await search.press("Escape");
  await expect(page.locator("#result-page")).toBeVisible();
});

test("continuous entry follows the same column across pages without intercepting IME or Tab", async ({page}) => {
  await page.goto("/#task");
  await page.getByText("导入清单", {exact:true}).click();
  const rows = Array.from({length:26}, (_,i)=> "box-" + String(i+1).padStart(2,"0") + ",3,2");
  await page.getByLabel("选择 CSV 文件", {exact:true}).setInputFiles({
    name:"items.csv", mimeType:"text/csv", buffer:Buffer.from(["物品,应有数量,实收数量",...rows].join("\n")),
  });
  await page.getByRole("button", {name:"使用清单"}).click();
  const cell = (idx:number) => page.getByLabel("物品名称 "+idx,{exact:true});
  await cell(25).fill("茶叶");
  await cell(25).dispatchEvent("keydown", {key:"Enter",isComposing:true,bubbles:true});
  await expect(cell(25)).toBeFocused();
  await cell(25).press("Enter");
  await expect(cell(26)).toBeFocused({timeout:2500});
  await cell(26).press("Shift+Enter");
  await expect(cell(25)).toBeFocused();
  await expect(cell(25)).toHaveValue("茶叶");
  await cell(25).press("Tab");
  await expect(page.getByLabel("应有数量 25",{exact:true})).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("应有数量 26",{exact:true})).toBeFocused();
  await page.keyboard.press("Control+Enter");
  await expect(page.getByText("26 种物品",{exact:true})).toBeVisible();
  const search=page.locator("#task-search");
  await search.fill("茶");
  await search.dispatchEvent("keydown",{key:"Escape",isComposing:true,bubbles:true});
  await expect(search).toHaveValue("茶");
  await search.press("Escape");
  await expect(search).toHaveValue("");
});

test("a first-time user can import the template and read shortages and surpluses", async ({ page }) => {
  await page.goto("/#task");
  await page.getByText("导入清单", { exact: true }).click();
  const [file] = await Promise.all([
    page.waitForEvent("download"), page.getByRole("button", {name: "下载示例表格"}).click(),
  ]);
  const buffer = await readFile(await file.path());
  expect(buffer.toString().trim().split(/\r?\n/)[0]).toBe("物品,应有数量,实收数量");
  await page.getByLabel("选择 CSV 文件", { exact: true }).setInputFiles({
    name: file.suggestedFilename(), mimeType: "text/csv", buffer,
  });
  await page.getByRole("button", {name: "使用清单"}).click();
  await page.getByRole("button", {name: "计算差异", exact: true}).click();
  await expect(page.getByRole("row", {name: /笔记本/})).toContainText("少收 1");
  await expect(page.getByRole("row", {name: /铅笔/})).toContainText("多收 2");
  await expect(page.getByText("导出结果 JSON", {exact: true})).toBeHidden();
  await page.getByRole("searchbox", {name: "搜索核对结果"}).fill("铅笔");
  await expect(page.locator(".export-scope")).toContainText("只下载筛选出的 1 项");
});

test("start with an empty list and recover the example without overwriting edits", async ({ page }) => {
  await page.goto("/#task");
  await page.getByRole("button", {name: "清空示例"}).click();
  const first = page.getByLabel("物品名称 1", {exact: true});
  await expect(first).toBeFocused();
  await expect(first).toHaveValue("");
  await expect(page.locator(".quantity-editor fieldset")).toHaveCount(1);
  await page.getByRole("button", {name: "计算差异", exact: true}).click();
  await expect(page.locator(".row-problem")).toContainText("请填写物品名称");
  await first.fill("我的清单");
  await expect(page.getByRole("button", {name: "清空示例"})).toHaveCount(0);
  page.once("dialog", d => d.accept());
  await page.getByRole("button", {name: "填入示例"}).click();
  await expect(first).toHaveValue("笔记本");
  await expect(page.locator(".quantity-editor fieldset")).toHaveCount(2);
});

test("inventory counts cover the entire list and a discrepancy opens its received quantity", async ({ page }) => {
  await page.goto("/#task");
  await page.getByLabel("实收数量 2", {exact:true}).fill("12");
  await page.getByRole("button", {name:"计算差异", exact:true}).click();
  await page.locator("#task-search").fill("铅笔");
  const summary = page.locator(".task-totals");
  for (const count of ["少收 1 种", "多收 1 种", "一致 0 种"]) {
    await expect(summary.getByText(count, {exact:true})).toBeVisible();
  }
  await page.getByRole("button", {name:"铅笔，修改实收数量"}).click();
  const field = page.getByLabel("实收数量 2", {exact:true});
  await expect(field).toBeFocused();
  await field.fill("10");
  await expect(summary).toHaveCount(0);
});

test("status counts filter rows and downloads together", async ({page})=>{
  await page.goto("/#task");
  await page.getByRole("button",{name:"计算差异",exact:true}).click();
  const short=page.getByRole("button",{name:/少收 1 种/});
  await short.click();
  await expect(short).toHaveAttribute("aria-pressed","true");
  await expect(page.locator(".task-table tbody tr")).toHaveCount(1);
  await expect(page.locator(".task-table tbody")).toContainText("笔记本");
  const [file]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"下载表格"}).click()]);
  const rows=(await readFile(await file.path(),"utf8")).trim().split(/\r?\n/);
  expect(rows).toHaveLength(2);
  expect(rows[1]).toContain("笔记本");
  await short.click();
  await expect(page.locator(".task-table tbody tr")).toHaveCount(2);
});

test("the empty result takes a phone user back to the first received count", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#task");
  await page.getByRole("button", { name: "复核差异", exact: true }).click();
  await page.getByRole("button", { name: "从第一项开始核对" }).click();
  await expect(page.getByLabel("实收数量 1", { exact: true })).toBeFocused();
  await expect(page.getByLabel("物品名称 1", { exact: true })).toHaveValue("笔记本");
});

test("rechecking keeps filters, including when the last matching difference is fixed", async ({ page }) => {
  await page.goto("/#task");
  const run = page.getByRole("button", { name: "计算差异", exact: true });
  await run.click();
  const query = page.getByRole("searchbox", { name: "搜索核对结果" });
  await query.fill("笔记本");
  await page.getByLabel("仅看差异").check();
  await page.getByRole("button", { name: "笔记本，修改实收数量" }).click();
  await page.getByLabel("实收数量 1", { exact: true }).fill("5");
  await run.click();
  await expect(query).toHaveValue("笔记本");
  await expect(page.getByLabel("仅看差异")).toBeChecked();
  await expect(page.locator(".task-filter-empty")).toBeVisible();
  await page.getByRole("button", { name: "清除筛选 · 查看全部" }).click();
  await expect(page.locator(".task-table tbody tr")).toHaveCount(2);
});
