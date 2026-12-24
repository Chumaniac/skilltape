import { nativeWorkspace } from '../desktop'
import { download } from '../download'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { editorRows, example, inventoryChanges, changeCsv, itemCell, reconcile, validQuantity, validItem, type Request } from "../reconcile";
import { csvByteLimit, csvHeader, previewReconciliationCsv } from "../reconcile-csv";
type FormRow = { item: string; expected: string; received: string };
const exampleText = JSON.stringify(example, null, 2);
const formRowsFor = (request: Request): FormRow[] =>
  editorRows(request).map((r) => ({
    item: r.item,
    expected: String(r.expected),
    received: String(r.received),
  }));
type Result = ReturnType<typeof reconcile>;
type CsvSource = { request: Request; lines: number[] };
type Saved = { id: string; at: string; input: Request; result: Result; csvLines?: number[] };
const key = "skilltape.local-reconciliation.v1";
// Native saves survive application restarts; browser retention remains session-only.
const savedStorage = () => nativeWorkspace() ? localStorage : sessionStorage;
function read() {
  try {
    const raw = savedStorage().getItem(key);
    if (raw === null) return { items: [] as Saved[], error: "" };
    if (raw.length > 512000) throw Error();
    const data = JSON.parse(raw);
    if (
      data.version !== 1 ||
      !Array.isArray(data.items) ||
      data.items.length > 20
    )
      throw Error();
    const ids = new Set<string>();
    for (const item of data.items) {
      if (
        typeof item.id !== "string" ||
        !item.id || ids.has(item.id) || item.id.length > 64 ||
        !Number.isFinite(Date.parse(item.at)) ||
        JSON.stringify(reconcile(item.input)) !== JSON.stringify(item.result) ||
        (item.csvLines !== undefined && (!Array.isArray(item.csvLines) ||
          item.csvLines.length !== item.input.expected.length ||
          (item.csvLines as number[]).some((line, index, all) => !Number.isSafeInteger(line) ||
            line < 2 || line > csvByteLimit || (index > 0 && line <= all[index - 1]))))
      )
        throw Error();
      ids.add(item.id);
    }
    return { items: data.items as Saved[], error: "" };
  } catch {
    return {
      items: [] as Saved[],
      error:
        "无法读取本地历史。原始存储已保留，修改存储前请先导出当前结果。",
    };
  }
}
// crypto.randomUUID exists only on HTTPS and localhost; a copy served from another host still needs an id.
const newId = () =>
  crypto.randomUUID?.() ??
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
const QuantityRow = memo(function QuantityRow({ row, index, busy, removable, editRows }: {
  row: FormRow;
  index: number;
  busy: boolean;
  removable: boolean;
  editRows: (update: (rows: FormRow[]) => FormRow[]) => void;
}) {
  function change(field: keyof FormRow, value: string) {
    editRows(rows => {
      const next = rows.slice();
      next[index] = { ...rows[index], [field]: value };
      return next;
    });
  }
  return (
    <fieldset disabled={busy}>
      <legend>物品 {index + 1}</legend>
      <label>物品名称
        <input aria-label={"物品名称 " + (index + 1)} value={row.item} maxLength={128}
          onChange={e => change("item", e.target.value)} />
      </label>
      {(["expected", "received"] as const).map(side => {
        const label = side === "expected" ? "应有数量" : "实收数量";
        return <label key={side}>{label}
          <input aria-label={label + " " + (index + 1)} type="number" min="0" max="1000000000"
            step="1" value={row[side]} onChange={e => change(side, e.target.value)} />
        </label>;
      })}
      <button type="button" aria-label={"移除物品 " + (index + 1)} disabled={!removable}
        onClick={() => editRows(rows => rows.filter((_, i) => i !== index))}>
        移除
      </button>
    </fieldset>
  );
});

const editSize = 25;
const resultSize = 50;
const PagePicker = memo(function PagePicker({id, label, page, size, total, change, busy}: {
  id:string; label:string; page:number; size:number; total:number;
  change:(next:number)=>void; busy?:boolean;
}) {
  const pages = Math.ceil(total / size);
  if (pages < 2) return null;
  return <div className="task-pagination" role="group" aria-label={label}>
    <button type="button" disabled={busy || page === 0} onClick={()=>change(page-1)}>上一页</button>
    <select id={id} disabled={busy} aria-label={label+"页码"} value={page} onChange={e=>change(Number(e.target.value))}>
      {Array.from({length:pages},(_,i)=><option key={i} value={i}>
        {i*size+1}–{Math.min(total,(i+1)*size)} / {total}
      </option>)}
    </select>
    <button type="button" disabled={busy || page === pages-1} onClick={()=>change(page+1)}>下一页</button>
  </div>;
});

function CompareInventory({history, result, currentId}: {history: Saved[]; result: Result; currentId?: string}) {
  const [baseline, setBaseline] = useState("");
  const [page, setPage] = useState(0);
  const candidates = history.filter(item => item.id !== currentId);
  const selected = candidates.find(item => item.id === baseline);
  const changes = useMemo(() => selected ? inventoryChanges(selected.result, result) : [], [selected, result]);
  if (!candidates.length) return null;
  return <details className="task-more inventory-compare">
    <summary>与历史记录对比</summary>
    <label>选择之前的清单
      <select value={selected?.id ?? ""} onChange={event => { setBaseline(event.target.value); setPage(0); }}>
        <option value="">选择记录…</option>
        {candidates.map((entry, index) => <option key={entry.id} value={entry.id}>
          {index + 1} · {new Date(entry.at).toLocaleString('zh-CN', {hour12: false})} · {entry.result.rows.length} 种物品
        </option>)}
      </select>
    </label>
    {selected && <>
      <p role="status">{changes.length ? '有 '+changes.length+' 种物品发生变化。左边为历史数量，右边为本次。' : '两次清单的物品和数量一致。'}</p>
      {changes.length > 0 && <>
        <PagePicker id="inventory-change-page" label="历史对比" page={page} size={resultSize} total={changes.length} change={setPage} />
        <div className="task-table"><table aria-label="两次清单的数量变化">
          <thead><tr><th>物品</th><th>应有</th><th>实收</th></tr></thead>
          <tbody>{changes.slice(page * resultSize, (page + 1) * resultSize).map(({item, before, after}) =>
            <tr key={item}>
              <th scope="row">{item}{!before ? '（新增）' : !after ? '（移除）' : ''}</th>
              <td>{before?.expected ?? '—'} → {after?.expected ?? '—'}</td>
              <td>{before?.received ?? '—'} → {after?.received ?? '—'}</td>
            </tr>)}</tbody>
        </table></div>
        <div className="task-actions">
          <button className="button button-primary" type="button" onClick={() =>
            download(new Blob(["\uFEFF", changeCsv(changes)], {type:"text/csv;charset=utf-8"}), "inventory-changes.csv")}>下载变化表格</button>
          <button type="button" onClick={() => download({baseline: selected.at, changes}, "inventory-changes.json")}>下载全部变化（JSON）</button>
        </div>
      </>}
    </>}
  </details>;
}

function firstInvalid(row:FormRow) {
  if (!validItem(row.item)) return 0;
  for (const [index,value] of [row.expected,row.received].entries()) {
    if (!value.trim() || !validQuantity(Number(value))) return index+1;
  }
  return -1;
}

// Recount totals independently of the search filter. Never mutate the source inventory.
function Recount({rows}: {rows: Result['rows']}) {
  const sheet = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [index, setIndex] = useState(0);
  const [counts, setCounts] = useState<Map<string,number>>(() => new Map());
  useEffect(() => {
    const leave = () => sheet.current?.close();
    window.addEventListener("hashchange", leave);
    return () => window.removeEventListener("hashchange", leave);
  }, []);
  const row = rows[index];
  const count = counts.get(row.item);
  function visit(i: number) {
    setIndex(i);
    requestAnimationFrame(() => { field.current?.focus(); field.current?.select(); });
  }
  function exportRecount() {
    const output = ["物品,应有,原实收,复点,复点差异"];
    for (const r of rows) {
      const n = counts.get(r.item);
      output.push([itemCell(r.item),r.expected,r.received,n,n === undefined ? "" : n-r.expected].join(","));
    }
    download(new Blob(["\uFEFF",output.join("\r\n"),"\r\n"], {type:"text/csv;charset=utf-8"}), "skilltape-recount.csv");
  }
  return <>
    <button type="button" className="recount-start" aria-haspopup="dialog"
      onClick={()=>{sheet.current?.showModal(); visit(index);}}>
      {counts.size ? "继续复点" : "遮住数量，重新点数"} · {counts.size} / {rows.length}
    </button>
    <dialog className="recount" aria-labelledby="recount-title" ref={sheet} onKeyDown={e=>e.stopPropagation()}>
      <header><strong id="recount-title">差异复点 · {index+1} / {rows.length}</strong>
        <button type="button" onClick={()=>sheet.current?.close()}>返回结果</button></header>
      <progress max={rows.length} value={counts.size} aria-label="复点进度" />
      <p>逐项核实全部差异。复点记录仅留在本次结果中，重新计算前请下载。</p>
      <h3>{row.item}</h3>
      <form onSubmit={e=>{
        e.preventDefault();
        const n=field.current!.valueAsNumber;
        if (!Number.isSafeInteger(n) || n < 0 || n > 1e12) return;
        setCounts(previous=>new Map(previous).set(row.item, n));
      }}>
        <input key={row.item} ref={field} aria-label="复点数量" type="number" inputMode="numeric" min="0" max="1000000000000" step="1" required placeholder="实际数到了多少？" defaultValue={count ?? ""}/>
        <button className="button-primary" type="submit">核对</button>
      </form>
      <output aria-live="polite">{count === undefined ? "核对后显示原始数量" :
        "上次核对 · 应有 "+row.expected+" · 原实收 "+row.received+" · 复点 "+count+" · "+
        (count===row.expected?"数量一致":(count<row.expected?"仍少 ":"仍多 ")+Math.abs(count-row.expected))}</output>
      <footer><button type="button" disabled={!index} onClick={()=>visit(index-1)}>上一项</button>
        <button type="button" disabled={index+1===rows.length} onClick={()=>visit(index+1)}>下一项</button>
        <button type="button" disabled={!counts.size} onClick={exportRecount}>下载复点表</button></footer>
    </dialog>
  </>;
}

export function LocalTaskPage({ emptyArt, showExampleResult = false }: { emptyArt?: string; showExampleResult?: boolean }) {
  const [recountSession, setRecountSession] = useState(0);
  const [editPage, setEditPage] = useState(0);
  const [resultPage, setResultPage] = useState(0);
  const [query, setQuery] = useState("");
  const [invalid, setInvalid] = useState("");
  function resetPages() {
    setEditPage(0);
    setInvalid("");
    setScope("all");
    setResultPage(0);
    setQuery("");
  }
  const [{ items:history, error:storageError }, setHistory] = useState(read),
    [input, setInput] = useState<string | null>(exampleText),
    [formRows, setFormRows] = useState<FormRow[]>(() => formRowsFor(example)),
    [jsonMode, setJsonMode] = useState(false),
    [scope, setScope] = useState<"all" | "differences" | "short" | "over" | "equal">("all"),
    [calculation, setCalculation] = useState<{input:Request; result:Result; id?:string} | null>(()=>showExampleResult ? {input:example, result:reconcile(example)} : null),
    [message, setMessage] = useState(storageError),
    [csv, setCsv] = useState<(ReturnType<typeof previewReconciliationCsv> & { name: string }) | null>(null),
    [csvError, setCsvError] = useState(""),
    [csvSource, setCsvSource] = useState<CsvSource | null>(null),
    [busy, setBusy] = useState(false),
    [failed, setFailed] = useState(false),
    [unsaved, setUnsaved] = useState(false),
    [view, setView] = useState<'input' | 'result' | 'history'>(showExampleResult ? 'result' : 'input'),
    generation = useRef(0),
    csvGeneration = useRef(0);
  const result = calculation?.result;
  const originalLines = useMemo(() => {
    if (!csvSource) return null;
    const byItem = new Map<string, number[]>();
    csvSource.request.expected.forEach(({item}, index) => {
      const line = csvSource.lines[index];
      const existing = byItem.get(item);
      if (existing) existing.push(line);
      else byItem.set(item, [line]);
    });
    return byItem;
  }, [csvSource]);
  function openView(next: 'input' | 'result' | 'history') {
    setView(next);
    requestAnimationFrame(() => document.getElementById('task-' + next + '-heading')?.focus());
  }
  useEffect(() => {
    const protect = (event: BeforeUnloadEvent) => { if (unsaved) { event.preventDefault(); event.returnValue = ""; } };
    const leaveTask = (event: Event) => { if (unsaved) event.preventDefault(); };
    window.addEventListener("beforeunload", protect);
    window.addEventListener("skilltape:leave-task", leaveTask);
    return () => {
      window.removeEventListener("beforeunload", protect);
      window.removeEventListener("skilltape:leave-task", leaveTask);
    };
  }, [unsaved]);
  useEffect(() => () => { generation.current += 1; csvGeneration.current += 1; }, []);
  async function loadCsv(file?: File) {
    const id = ++csvGeneration.current;
    setCsv(null);
    setCsvError("");
    if (!file) return;
    try {
      if (file.size > csvByteLimit) throw Error("CSV 文件不得超过 256 KB。");
      const bytes = await file.arrayBuffer();
      if (id !== csvGeneration.current) return;
      let content: string;
      try {
        content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      } catch {
        throw Error("请选择 UTF-8 编码的 CSV 文件。");
      }
      setCsv({ ...previewReconciliationCsv(content), name: file.name });
    } catch (error) {
      if (id === csvGeneration.current) setCsvError(error instanceof Error ? error.message : "无法读取 CSV。");
    }
  }
  function adoptCsv() {
    if (!csv || csv.issues.length || busy) return;
    const serialized = JSON.stringify(csv.request);
    if (new TextEncoder().encode(serialized).length > csvByteLimit) {
      setCsvError("清单转换后超过 256 KB，请拆成较小的清单。");
      return;
    }
    if (unsaved && !window.confirm("替换当前未保存的清单和结果？")) return;
    setInput(serialized);
    resetPages();
    setFormRows(formRowsFor(csv.request));
    setCsvSource({ request: csv.request, lines: csv.lines });
    setCsv(null);
    setUnsaved(true);
    setCalculation(null);
    setFailed(false);
    setJsonMode(false);
    setMessage("");
  }
  // Keep untouched JSON/CSV verbatim. Only materialize edited rows on demand.
  function requestText() {
    if (input !== null) return input;
    const quantities = (side: "expected" | "received") => formRows.map(row => ({
      item: row.item,
      quantity: row[side].trim() === "" ? null : Number(row[side]),
    }));
    return JSON.stringify({ expected: quantities("expected"), received: quantities("received") }, null, 2);
  }
  const changeInput = useCallback((text: string | null) => {
    setCsvSource(null);
    setUnsaved(true);
    setInvalid("");
    setInput(text);
    setCalculation(null);
    setFailed(false);
    setMessage("清单已修改，请重新计算差异。");
  }, []);
  const editRows = useCallback((update: (rows: FormRow[]) => FormRow[]) => {
    changeInput(null);
    setFormRows(update);
  }, [changeInput]);
  function clearExample() {
    resetPages();
    setInput(null);
    setFormRows([{ item: "", expected: "", received: "" }]);
    setCalculation(null);
    setUnsaved(false);
    setMessage("");
    setScope("all");
    reveal(0, 0);
  }
  function loadExample() {
    if (unsaved && !window.confirm("用示例替换未保存的输入和结果？")) return;
    setUnsaved(false);
    setCsvSource(null);
    setInput(exampleText);
    resetPages();
    setFormRows(formRowsFor(example));
    setJsonMode(false);
    setCalculation(null);
    setFailed(false);
    setMessage("示例已填入，尚未计算。");
    openView('input');
  }
  function showForm() {
    try {
      setFormRows(formRowsFor(JSON.parse(requestText())));
      resetPages();
      setJsonMode(false);
    } catch {
      setFailed(true);
      openView('result');
      setMessage("请先修正 JSON 输入，再打开物品编辑器。");
    }
  }
  const currentPage = Math.min(editPage, Math.max(0, Math.ceil(formRows.length / editSize)-1));
  const offset = currentPage * editSize;
  function reveal(index:number, field:number) {
    setEditPage(Math.floor(index/editSize));
    setView("input");
    requestAnimationFrame(()=>document.querySelectorAll<HTMLFieldSetElement>(".quantity-editor fieldset")[index%editSize]
      ?.querySelectorAll("input")[field]?.focus());
  }
  function run() {
    if (busy) return;
    if (!jsonMode && input === null) {
      for (const [index, row] of formRows.entries()) {
        const field = firstInvalid(row);
        if (field < 0) continue;
        const reason = field === 0
          ? (row.item.trim() ? "请缩短物品名称，去掉换行或制表符。" : "请填写物品名称。")
          : (field === 1 ? "应有数量" : "实收数量") + "请填 0 到 10 亿之间的整数。";
        setInvalid("第 " + (index + 1) + " 行，" + reason);
        reveal(index, field);
        return;
      }
    }
    setUnsaved(true);
    setCalculation(null);
    setBusy(true);
    setFailed(false);
    setMessage("正在核对数量…");
    const id = ++generation.current;
    setTimeout(() => {
      if (id !== generation.current) return;
      try {
        const text = requestText();
        if (new TextEncoder().encode(text).length > 256000) throw Error("输入上限为256 KB。");
        const request: Request = JSON.parse(text);
        setCalculation({input:request, result:reconcile(request)});
        openView('result');
        setMessage("");
      } catch (e) {
        setFailed(true);
        openView('result');
        setMessage(e instanceof SyntaxError ? "JSON 格式有误，请检查括号、逗号和引号。" : e instanceof Error ? e.message : "无法读取输入。");
      } finally {
        setBusy(false);
      }
    }, 0);
  }
  function latestHistory() {
    const latest = read();
    if (latest.error) throw Error(latest.error);
    return latest.items;
  }
  function writeHistory(items: Saved[]) {
    const raw = JSON.stringify({version:1, items});
    if (raw.length > 512000) throw Error("本地历史已满，请先导出本次结果，再移除旧记录。");
    savedStorage().setItem(key,raw);
    setHistory({items,error:""});
  }
  function exportRequest() {
    if (!calculation) return;
    const request = calculation.input;
    const quantities = (rows: Request["expected"]) => rows.map(({item, quantity}) => ({item, quantity}));
    const value = {expected: quantities(request.expected), received: quantities(request.received)};
    if ([value.expected, value.received].some(rows => rows.some(row => /[\u0080-\u009f\ud800-\udfff]/u.test(row.item)))) {
      setMessage("物品名称含本机任务不支持的字符。请修正输入后重算。");
      return;
    }
    download(value, "request.json");
  }
  function save() {
    try {
      if (!calculation) return;
      if (storageError) throw Error(storageError);
      const stored = latestHistory();
      if (stored.some(row => row.id === calculation.id)) return;
      if (stored.length >= 20) {
        setHistory({items:stored,error:""});
        throw Error("已保存 20 条，记录已满。请先导出本次结果，或到保存记录中移除一条后再保存。");
      }
      const record = {
        id: newId(),
        at: new Date().toISOString(),
        input: calculation.input,
        result: calculation.result,
        ...(csvSource ? { csvLines: csvSource.lines } : {}),
      };
      writeHistory([record, ...stored]);
      setCalculation(record);
      setUnsaved(false);
      setMessage(nativeWorkspace() ? "" : "关闭标签页前请导出要保留的记录。");
    } catch (e) {
      setMessage(
        e instanceof Error
          ? e.message
          : "存储暂不可用，请导出结果。",
      );
    }
  }
  // Index once per calculation. Search and CSV share the same rows, in source order.
  const groups = useMemo(() => {
    const all = result?.rows ?? [];
    const differences: Result["rows"] = [], short: Result["rows"] = [];
    const over: Result["rows"] = [], equal: Result["rows"] = [];
    for (const row of all) {
      if (row.difference === 0) equal.push(row);
      else {
        differences.push(row);
        (row.difference < 0 ? short : over).push(row);
      }
    }
    return {all, differences, short, over, equal};
  }, [result]);
  const differenceCount = groups.differences.length;
  const onlyDifferences = scope !== "all" && scope !== "equal";
  const visibleRows = useMemo(() => {
    const rows = groups[scope];
    const term = query.trim().toLowerCase();
    return term ? rows.filter(row=>row.item.toLowerCase().includes(term)) : rows;
  }, [query, scope, groups]);
  const safePage = Math.min(resultPage, Math.max(0, Math.ceil(visibleRows.length / resultSize) - 1));
  const alreadySaved = !!calculation?.id && history.some(row => row.id === calculation.id);
  return (
    <section className="page-section local-task-workspace" data-view={view} onKeyDown={(event) => {
      if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 || event.repeat) return;
      if (result && event.key.toLowerCase() === "k" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        setView("result");
        requestAnimationFrame(()=>document.getElementById("task-search")?.focus());
      }
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !busy) { event.preventDefault(); run(); }
    }}>
      <header className="page-heading task-hero">
        <div><h1>核对数量</h1>
          <p className="task-intro">输入应有和实收数量，找出多收或少收的物品。</p></div>
        {!jsonMode && <div className="sheet-size">
          <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
            <path d="M3 9 16 3l13 6v14l-13 6-13-6zM3 9l13 6 13-6M16 15v14M10 6l13 6v6"/>
          </svg>
          <span>当前清单</span><strong>{formRows.length} 行</strong>
        </div>}
      </header>
      <nav className="task-stage-nav" aria-label="数量核对工作区">
        <button type="button" aria-pressed={view === 'input'} aria-controls="task-input-panel" onClick={() => openView('input')}>编辑清单</button>
        <button type="button" aria-pressed={view === 'result'} aria-controls="task-result-panel" onClick={() => openView('result')}>复核差异</button>
        <button type="button" aria-pressed={view === 'history'} aria-controls="task-history-panel" onClick={() => openView('history')}>历史记录</button>
      </nav>
      <div className="local-task-grid">
        <section id="task-input-panel" className="task-panel task-input-panel">
          <div className="task-section-heading"><h2 id="task-input-heading" tabIndex={-1}>物品清单</h2>
            {input === exampleText && !jsonMode && !calculation?.id
              ? <button type="button" disabled={busy} onClick={clearExample}>清空示例</button>
              : <button type="button" disabled={busy} onClick={loadExample}>填入示例</button>}
          </div>
          <details>
            <summary>导入清单</summary>
            <p id="reconciliation-csv-format">下载示例表格，填入自己的数据，保留第一行「{csvHeader}」。最多 1,000 行，同名物品会合并计算。</p>
            <input id="reconciliation-csv" className="task-csv-file" aria-describedby="reconciliation-csv-format" type="file" accept=".csv,text/csv" disabled={busy}
              onChange={event => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                void loadCsv(file);
              }} />
            <label htmlFor="reconciliation-csv" className="button task-csv-picker">选择 CSV 文件</label>
            <button type="button" disabled={busy} onClick={() => download(
              new Blob(['\uFEFF', csvHeader, '\r\n笔记本,5,4\r\n铅笔,10,12\r\n'], {type:'text/csv;charset=utf-8'}),
              "inventory-template.csv"
            )}>下载示例表格</button>
            {csvError && <p role="alert">{csvError}</p>}
            <div aria-live="polite">{csv && <>
              <p className="task-csv-preview">{csv.name} · {csv.lines.length} 行可导入</p>
              {csv.duplicates.length > 0 && <p>合并同名物品：{csv.duplicates.slice(0, 8).join("、")}{csv.duplicates.length > 8 ? "…" : ""}。</p>}
              {csv.issues.length > 0 && <p>有 {csv.issues.length} 处问题，请修正后重选文件。</p>}
              {csv.issues.length > 0 && <ul>{csv.issues.slice(0, 10).map(issue => <li key={issue}>{issue}</li>)}</ul>}
              <button type="button" disabled={busy || csv.issues.length > 0} onClick={adoptCsv}>使用清单</button>
            </>}</div>
            {!jsonMode && <button type="button" disabled={busy} onClick={() => {
              setInput(requestText());
              setJsonMode(true);
              requestAnimationFrame(() => document.getElementById("task-input")?.focus());
            }}>编辑 JSON</button>}
          </details>
          {!jsonMode ? (
            <>
              {formRows.length > 1 && <p className="entry-hint">按 Enter 移到同列下一行，Shift + Enter 返回上一行。</p>}
              <PagePicker id="edit-page" label="清单" page={currentPage} size={editSize} total={formRows.length} change={setEditPage} busy={busy} />
              {invalid && <p role="alert" className="row-problem">{invalid}</p>}
              <div className="quantity-editor" key={currentPage} onKeyDown={event => {
                if (event.key !== "Enter" || event.repeat || event.ctrlKey || event.metaKey || event.altKey ||
                    event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 ||
                    !(event.target instanceof HTMLInputElement)) return;
                const row = event.target.closest("fieldset");
                if (!row) return;
                const field = Array.from(row.querySelectorAll("input")).indexOf(event.target);
                const next = offset + Array.from(event.currentTarget.children).indexOf(row) + (event.shiftKey ? -1 : 1);
                if (field < 0 || next < 0 || next >= formRows.length) return;
                event.preventDefault();
                reveal(next, field);
              }}>
                {formRows.slice(offset, offset+editSize).map((row, index) => (
                  <QuantityRow key={offset+index} row={row} index={offset+index} busy={busy}
                    removable={formRows.length > 1} editRows={editRows} />
                ))}
              </div>
            </>
          ) : null}
          {jsonMode ? (
            <>
              <button type="button" disabled={busy} onClick={showForm}>编辑物品</button>
              <label htmlFor="task-input">
                应有数量与实收数量（JSON）
              </label>
              <textarea
                id="task-input"
                rows={15}
                maxLength={256000}
                value={input ?? ""}
                disabled={busy}
                onChange={e => changeInput(e.target.value)}
              />
            </>
          ) : null}
          <div className="task-edit-actions">
            {!jsonMode && <button
              type="button"
              disabled={busy || formRows.length >= 1000}
              onClick={() => {
                editRows(rows => [...rows, {item:"",expected:"0",received:"0"}]);
                reveal(formRows.length,0);
              }}
            >
              添加物品
            </button>}
            <button className="button button-primary" disabled={busy} onClick={run} aria-keyshortcuts="Control+Enter Meta+Enter" title="快捷键 Ctrl/⌘ + Enter">
              {busy ? "正在计算…" : "计算差异"}
            </button>
          </div>
        </section>
        <section id="task-result-panel" className="task-panel task-result-panel">
          <h2 id="task-result-heading" tabIndex={-1}>结果</h2>
          <p role="status">
            {message}
          </p>
          {result ? (
            <>
              <div className="task-totals" data-balanced={result.balanced}>
                <div>
                  <strong>{result.rows.length} 种物品</strong>
                  <span>{result.balanced ? "数量一致" : `${differenceCount} 项差异`}</span>
                </div>
                {result.rows.length > 0 && (
                  <svg className="balance-chart" aria-hidden="true" viewBox={`0 0 ${result.rows.length} 1`} preserveAspectRatio="none">
                    <rect width={groups.short.length} height="1" />
                    <rect x={groups.short.length} width={groups.over.length} height="1" />
                    <rect x={differenceCount} width={groups.equal.length} height="1" />
                  </svg>
                )}
                <ul aria-label="全部物品统计">
                  {([["short","少收"],["over","多收"],["equal","一致"]] as const).map(([key,label])=>(
                    <li key={key}><button type="button" aria-pressed={scope===key}
                      onClick={()=>{setScope(scope===key?"all":key);setResultPage(0);}}>
                      {label} <b>{groups[key].length}</b> 种
                    </button></li>
                  ))}
                </ul>
              </div>
              {!!differenceCount && <Recount key={recountSession} rows={groups.differences} />}
              <div className="task-table-toolbar">
                <input id="task-search" type="search" placeholder="搜索物品" maxLength={128}
                  aria-label="搜索核对结果" aria-keyshortcuts="Control+k Meta+k" title="Ctrl/⌘ + K"
                  value={query} onChange={e=>{setQuery(e.target.value);setResultPage(0);}}
                  onKeyDown={e=>{if(e.key === "Escape" && !e.nativeEvent.isComposing && e.nativeEvent.keyCode !== 229){setQuery("");setResultPage(0);}}} />
                <label className="task-difference-toggle"><input type="checkbox" checked={onlyDifferences}
                  onChange={event => {setScope(event.target.checked ? "differences" : "all");setResultPage(0);}} />仅看差异</label>
              </div>
              {(query || scope !== "all") && <button className="button" onClick={() => {
                setQuery(""); setScope("all"); setResultPage(0);
              }}>清除筛选 · 查看全部</button>}
              <p className="export-scope" aria-live="polite">{visibleRows.length === 0 ? "没有可下载的物品。" :
                scope !== "all" || query.trim() ? <>只下载筛选出的 {visibleRows.length} 项，包含所有页。</> :
                <>表格包含全部 {result.rows.length} 项。</>}</p>
              <PagePicker id="result-page" label="结果" page={safePage} size={resultSize} total={visibleRows.length} change={setResultPage} />
              <div className="task-table" key={safePage}>
                <table>
                  <thead>
                    <tr>
                      <th>物品</th>
                      <th>应有数量</th>
                      <th>实收数量</th>
                      <th>差异</th>
                      {originalLines && <th>原始行号</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.slice(safePage*resultSize,(safePage+1)*resultSize).map((r) => (
                      <tr key={r.item} data-difference={r.difference !== 0}>
                        <td>{!jsonMode && r.difference !== 0 ? (
                          <button type="button" className="task-jump" aria-label={r.item + "，修改实收数量"}
                            onClick={() => {
                              const first = formRows.findIndex(row => row.item === r.item);
                              if (first >= 0) reveal(first, 2);
                            }}>{r.item}</button>
                        ) : r.item}</td>
                        <td>{r.expected}</td>
                        <td>{r.received}</td>
                        <td>
                          {r.difference === 0 ? "一致" : (r.difference > 0 ? "多收 " : "少收 ") + Math.abs(r.difference)}
                        </td>
                        {originalLines && <td>{originalLines.get(r.item)?.join("、")}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {visibleRows.length === 0 && <p className="task-filter-empty">{query.trim() || scope !== "differences" ? "没有匹配的物品。清空搜索，或再次点选当前分类查看全部。" : "数量全部一致。取消“仅看差异”就能下载完整表格。"}</p>}
              <div className="task-actions">
                <button className="button button-primary" disabled={!visibleRows.length} onClick={() => {
                  const lines = visibleRows.map(({ item, expected, received, difference }) => {
                    const cells = [itemCell(item), expected, received, difference];
                    if (originalLines) cells.push('"' + (originalLines.get(item)?.join("、") ?? "") + '"');
                    return cells.join(',');
                  });
                  const csv = [csvHeader + ',差异' + (originalLines ? ',CSV 原行' : ''), ...lines].join('\r\n') + '\r\n';
                  download(new Blob(['\uFEFF', csv], {type:'text/csv;charset=utf-8'}), onlyDifferences ? 'reconciliation-differences.csv' : 'reconciliation.csv');
                }}>下载表格</button>
                <button onClick={save} disabled={!!storageError || alreadySaved} data-desktop-save="calculation">
                  {alreadySaved ? "已保存本次结果" : "保存记录"}
                </button>
              </div>
              {!nativeWorkspace() && <p className="save-scope">记录只保留到关闭标签页。需要长期保留，请下载表格。</p>}
              <CompareInventory key={calculation?.id ?? 'current'} history={history} result={result} currentId={calculation?.id} />
              <details className="task-more">
                <summary>更多下载选项</summary>
                <p>下载完整结果或原始清单，用于本机工具。不受上方筛选影响。</p>
                <div className="task-actions">
                  <button onClick={() => download(result, "reconciliation-result.json")}>导出结果 JSON</button>
                  <button onClick={exportRequest}>导出输入 JSON</button>
                </div>
              </details>
            </>
          ) : <div className="task-result-empty">
            {emptyArt ? <img src={emptyArt} width="192" height="154" alt="" /> : <svg viewBox="0 0 196 92" width="196" height="92" aria-hidden="true">
              <g transform="rotate(-9 70 42)"><rect x="24" y="14" width="78" height="64" rx="8" />
                <path d="M38 29h49M38 40h33M38 51h41M38 62h20" /></g>
              <g transform="rotate(7 125 49)"><rect x="91" y="10" width="74" height="69" rx="8"/>
                <path d="M104 27h47M104 40h47M104 53h47M104 66h47M132 27v39"/></g>
              <circle cx="146" cy="53" r="19" /><path d="m160 67 18 16" strokeWidth="5" strokeLinecap="round"/>
            </svg>}
            <strong>{failed ? "当前输入尚不能读取" : busy ? "正在核对" : "等待核对"}</strong>
            <p>{failed ? "输入仍然保留。返回编辑清单，按上方提示修正后再核对。"
              : "计算后可按少收、多收或一致筛选物品，再下载需要的清单。"}</p>
            {failed ? <button type="button" className="button" onClick={() => openView('input')}>返回编辑清单</button>
              : !busy && !jsonMode && formRows.length > 0 &&
                <button type="button" className="button" onClick={() => reveal(0, 2)}>从第一项开始核对</button>}
          </div>}
        </section>
      </div>
      <section id="task-history-panel" className="task-panel task-history-panel">
        <h2 id="task-history-heading" tabIndex={-1}>保存的记录</h2>
        {!nativeWorkspace() && <p>关闭标签页后记录会清空，需要保留请先下载。</p>}
        {history.length ? (
          history.map((item) => (
            <div className="saved-task" key={item.id}>
              <span>
                {new Date(item.at).toLocaleString('zh-CN', { hour12: false })} · {item.result.rows.length}{" "}
                种物品 · {item.result.balanced ? "数量一致" : "存在差异"}
              </span>
              <button
                onClick={() => {
                  if (
                    window.confirm(
                      "使用这条保存记录替换当前输入？",
                    )
                  ) {
                    setInput(item.csvLines ? JSON.stringify(item.input) : JSON.stringify(item.input, null, 2));
                    setCsvSource(item.csvLines ? { request: item.input, lines: item.csvLines } : null);
                    resetPages();
                    setFormRows(formRowsFor(item.input));
                    setJsonMode(false);
                    setRecountSession(previous=>previous+1);
                    setCalculation(item);
                    setFailed(false);
                    setUnsaved(false);
                    setMessage("已打开保存的记录。");
                    openView('result');
                  }
                }}
              >
                打开
              </button>
              <button
                onClick={() => download(item, "saved-reconciliation.json")}
              >
                导出
              </button>
              <button
                onClick={() => {
                  if (window.confirm("移除这条本地保存记录？")) {
                    try {
                      const next = latestHistory().filter((n) => n.id !== item.id);
                      writeHistory(next);
                    } catch (error) {
                      setMessage(error instanceof Error ? error.message : "无法更新本地历史。");
                    }
                  }
                }}
              >
                移除
              </button>
            </div>
          ))
        ) : (
          <p>暂无保存记录。</p>
        )}
      </section>
    </section>
  );
}
