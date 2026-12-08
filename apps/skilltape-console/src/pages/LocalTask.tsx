import { useEffect, useMemo, useRef, useState } from "react";
import { editorRows, example, reconcile, type Request } from "../reconcile";
import { csvByteLimit, csvHeader, previewReconciliationCsv } from "../reconcile-csv";
type FormRow = { item: string; expected: string; received: string };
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
const nativeWorkspace = () => typeof window !== "undefined" && (window as Window & { __NATIVE_WORKSPACE__?: boolean }).__NATIVE_WORKSPACE__ === true;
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
function download(value: unknown, name: string) {
  const blob = value instanceof Blob ? value : new Blob([JSON.stringify(value, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function LocalTaskPage() {
  const [initial] = useState(read),
    [history, setHistory] = useState(initial.items),
    [input, setInput] = useState(JSON.stringify(example, null, 2)),
    [formRows, setFormRows] = useState<FormRow[]>(() => formRowsFor(example)),
    [jsonMode, setJsonMode] = useState(false),
    [onlyDifferences, setOnlyDifferences] = useState(false),
    [result, setResult] = useState<Result | null>(null),
    [savedCalculation, setSavedCalculation] = useState<Saved | null>(null),
    [message, setMessage] = useState(initial.error),
    [csv, setCsv] = useState<ReturnType<typeof previewReconciliationCsv> | null>(null),
    [csvError, setCsvError] = useState(""),
    [csvSource, setCsvSource] = useState<CsvSource | null>(null),
    [busy, setBusy] = useState(false),
    [failed, setFailed] = useState(false),
    [unsaved, setUnsaved] = useState(false),
    [view, setView] = useState<'input' | 'result' | 'history'>('input'),
    generation = useRef(0),
    csvGeneration = useRef(0);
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
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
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
      setCsv(previewReconciliationCsv(content));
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
    if (unsaved && !window.confirm("用 CSV 清单替换未保存的输入和结果？")) return;
    setInput(serialized);
    setFormRows(formRowsFor(csv.request));
    setCsvSource({ request: csv.request, lines: csv.lines });
    setCsv(null);
    setUnsaved(true);
    setResult(null);
    setFailed(false);
    setJsonMode(false);
    setMessage("CSV 已填入，尚未计算。修改输入后将清除 CSV 原行。");
  }
  function editRows(next: FormRow[]) {
    setCsvSource(null);
    setUnsaved(true);
    setFormRows(next);
    const number = (v: string) => (v.trim() === "" ? null : Number(v));
    setInput(
      JSON.stringify(
        {
          expected: next.map((r) => ({
            item: r.item,
            quantity: number(r.expected),
          })),
          received: next.map((r) => ({
            item: r.item,
            quantity: number(r.received),
          })),
        },
        null,
        2,
      ),
    );
    setResult(null);
    setFailed(false);
    setMessage("输入已改变，请重新计算以更新结果。");
  }
  function loadExample() {
    if (unsaved && !window.confirm("用示例替换未保存的输入和结果？")) return;
    setUnsaved(false);
    setCsvSource(null);
    setInput(JSON.stringify(example, null, 2));
    setFormRows(formRowsFor(example));
    setJsonMode(false);
    setResult(null);
    setFailed(false);
    setMessage("示例已填入，尚未计算。");
    openView('input');
  }
  function showForm() {
    try {
      setFormRows(formRowsFor(JSON.parse(input)));
      setJsonMode(false);
    } catch {
      setFailed(true);
      openView('result');
      setMessage("请先修正 JSON 输入，再打开物品编辑器。");
    }
  }
  function run() {
    setUnsaved(true);
    setResult(null);
    setBusy(true);
    setFailed(false);
    setMessage("正在核对数量…");
    const id = ++generation.current;
    setTimeout(() => {
      if (id !== generation.current) return;
      try {
        if (new TextEncoder().encode(input).length > 256000) throw Error("输入上限为256 KB。");
        setResult(reconcile(JSON.parse(input)));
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
  function exportRequest() {
    const request: Request = JSON.parse(input);
    const quantities = (rows: Request["expected"]) => rows.map(({item, quantity}) => ({item, quantity}));
    const value = {expected: quantities(request.expected), received: quantities(request.received)};
    if ([...value.expected, ...value.received].some(row => /[\u0080-\u009f\ud800-\udfff]/u.test(row.item))) {
      setMessage("物品名称含本机任务不支持的字符。请修正输入后重算。");
      return;
    }
    download(value, "request.json");
  }
  function save() {
    try {
      if (!result) return;
      if (initial.error) throw Error(initial.error);
      const stored = latestHistory();
      if (savedCalculation?.result === result && stored.some(row => row.id === savedCalculation.id)) return;
      if (stored.length >= 20) {
        setHistory(stored);
        throw Error("已保存 20 条，记录已满。请先导出本次结果，或到保存记录中移除一条后再保存。");
      }
      const record = {
        id: newId(),
        at: new Date().toISOString(),
        input: JSON.parse(input) as Request,
        result,
        ...(csvSource ? { csvLines: csvSource.lines } : {}),
      };
      const next = [record, ...stored],
        raw = JSON.stringify({ version: 1, items: next });
      if (raw.length > 512000)
        throw Error(
          "本地历史已满，请先导出当前结果，再移除旧记录。",
        );
      savedStorage().setItem(key, raw);
      setHistory(next);
      setSavedCalculation(record);
      setUnsaved(false);
      setMessage(nativeWorkspace() ? "已保存到本应用。" : "已保存到本标签页，关闭前请导出。");
    } catch (e) {
      setMessage(
        e instanceof Error
          ? e.message
          : "存储暂不可用，请导出结果。",
      );
    }
  }
  const differenceCount = result?.rows.filter(row => row.difference !== 0).length ?? 0;
  const alreadySaved = savedCalculation?.result === result && history.some(row => row.id === savedCalculation?.id);
  const visibleRows = result?.rows.filter(row => !onlyDifferences || row.difference !== 0) ?? [];
  return (
    <section className="page-section local-task-workspace" data-view={view} onKeyDown={(event) => {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !busy) { event.preventDefault(); run(); }
    }}>
      <header className="page-heading task-hero">
        <h1>核对数量</h1>
      </header>
      <nav className="task-stage-nav" aria-label="数量核对工作区">
        <button type="button" aria-pressed={view === 'input'} aria-controls="task-input-panel" onClick={() => openView('input')}><span>01</span> 编辑清单</button>
        <button type="button" aria-pressed={view === 'result'} aria-controls="task-result-panel" onClick={() => openView('result')}><span>02</span> 复核差异</button>
        <button type="button" aria-pressed={view === 'history'} aria-controls="task-history-panel" onClick={() => openView('history')}><span>03</span> 保存记录</button>
      </nav>
      <div className="local-task-grid">
        <section id="task-input-panel" className="task-panel task-input-panel">
          <div className="task-section-heading"><h2 id="task-input-heading" tabIndex={-1}>1. 输入</h2>
          <button
            disabled={busy}
            onClick={loadExample}
          >
            填入示例
          </button></div>
          <details>
            <summary>导入 CSV</summary>
            <p>选择 UTF-8 文件。表头为「{csvHeader}」，最多 1,000 行。</p>
            <label htmlFor="reconciliation-csv">选择清单 CSV</label>
            <input id="reconciliation-csv" type="file" accept=".csv,text/csv" disabled={busy}
              onChange={event => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                void loadCsv(file);
              }} />
            {csvError && <p role="alert">{csvError}</p>}
            {csv && <div>
              <p>{csv.lines.length} 条可用记录，{csv.duplicates.length} 种物品出现多次。</p>
              {csv.duplicates.length > 0 && <p>核对时将汇总同名物品：{csv.duplicates.slice(0, 8).join("、")}{csv.duplicates.length > 8 ? "…" : ""}。</p>}
              {csv.issues.length > 0 && <p role="alert">发现 {csv.issues.length} 处问题。请修正文件后重新选择。</p>}
              {csv.issues.length > 0 && <ul>{csv.issues.slice(0, 10).map(issue => <li key={issue}>{issue}</li>)}</ul>}
              <button type="button" disabled={busy || csv.issues.length > 0} onClick={adoptCsv}>采用清单</button>
            </div>}
          </details>
          <div className="task-actions task-view-switch" role="group" aria-label="输入格式">
            <button
              type="button"
              disabled={busy || !jsonMode}
              aria-pressed={!jsonMode}
              onClick={showForm}
            >
              编辑物品
            </button>
            <button
              type="button"
              disabled={busy || jsonMode}
              aria-pressed={jsonMode}
              onClick={() => setJsonMode(true)}
            >
              编辑 JSON
            </button>
          </div>
          {!jsonMode ? (
            <>
              <div className="quantity-editor">
                {formRows.map((row, index) => (
                  <fieldset key={index} disabled={busy}>
                    <legend>物品 {index + 1}</legend>
                    <label>
                      物品名称
                      <input
                        aria-label={"物品名称 " + (index + 1)}
                        value={row.item}
                        maxLength={128}
                        onChange={(e) =>
                          editRows(
                            formRows.map((r, i) =>
                              i === index ? { ...r, item: e.target.value } : r,
                            ),
                          )
                        }
                      />
                    </label>
                    <label>
                      应有数量
                      <input
                        aria-label={"应有数量 " + (index + 1)}
                        type="number"
                        min="0"
                        max="1000000000"
                        step="1"
                        value={row.expected}
                        onChange={(e) =>
                          editRows(
                            formRows.map((r, i) =>
                              i === index
                                ? { ...r, expected: e.target.value }
                                : r,
                            ),
                          )
                        }
                      />
                    </label>
                    <label>
                      实收数量
                      <input
                        aria-label={"实收数量 " + (index + 1)}
                        type="number"
                        min="0"
                        max="1000000000"
                        step="1"
                        value={row.received}
                        onChange={(e) =>
                          editRows(
                            formRows.map((r, i) =>
                              i === index
                                ? { ...r, received: e.target.value }
                                : r,
                            ),
                          )
                        }
                      />
                    </label>
                    <button
                      type="button"
                      aria-label={"移除物品 " + (index + 1)}
                      disabled={formRows.length <= 1}
                      onClick={() =>
                        editRows(formRows.filter((_, i) => i !== index))
                      }
                    >
                      移除
                    </button>
                  </fieldset>
                ))}
              </div>
              <button
                type="button"
                disabled={busy || formRows.length >= 1000}
                onClick={() =>
                  editRows([
                    ...formRows,
                    { item: "", expected: "0", received: "0" },
                  ])
                }
              >
                添加物品
              </button>
            </>
          ) : null}
          {jsonMode ? (
            <>
              <label htmlFor="task-input">
                应有数量与实收数量（JSON）
              </label>
              <textarea
                id="task-input"
                rows={15}
                maxLength={256000}
                value={input}
                disabled={busy}
                onChange={(e) => {
                  setUnsaved(true);
                  setCsvSource(null);
                  setInput(e.target.value);
                  setResult(null);
                  setFailed(false);
                  setMessage(
                    "输入已改变，请重新计算以更新结果。",
                  );
                }}
              />
            </>
          ) : null}
          <button className="button button-primary" disabled={busy} onClick={run} aria-keyshortcuts="Control+Enter Meta+Enter" title="快捷键 Ctrl/⌘ + Enter">
            {busy ? "正在计算…" : "计算差异"}
          </button>
        </section>
        <section id="task-result-panel" className="task-panel task-result-panel">
          <h2 id="task-result-heading" tabIndex={-1}>2. 结果</h2>
          <p role="status">
            {message}
          </p>
          {result ? (
            <>
              <div className="task-totals" data-balanced={result.balanced}>
                <span className="task-result-symbol" aria-hidden="true">{result.balanced ? '=' : 'Δ'}</span>
                <strong>{result.rows.length} 种物品</strong>
                <span>
                  {result.rows.filter((r) => r.difference !== 0).length}{" "}
                  项差异
                </span>
                {result.balanced && <span>数量一致</span>}
              </div>
              <div className="task-table-toolbar"><label className="task-difference-toggle"><input type="checkbox" checked={onlyDifferences} onChange={event => setOnlyDifferences(event.target.checked)} />仅看差异</label></div>
              <div className="task-table">
                <table>
                  <thead>
                    <tr>
                      <th>物品</th>
                      <th>应有数量</th>
                      <th>实收数量</th>
                      <th>差异</th>
                      {originalLines && <th>CSV 原行</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map((r) => (
                      <tr key={r.item} data-difference={r.difference !== 0}>
                        <td>{r.item}</td>
                        <td>{r.expected}</td>
                        <td>{r.received}</td>
                        <td>
                          {r.difference > 0 ? "+" : ""}
                          {r.difference}
                        </td>
                        {originalLines && <td>{originalLines.get(r.item)?.join("、")}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {onlyDifferences && visibleRows.length === 0 && <p className="task-filter-empty">本次结果没有差异，仍可导出完整结果。</p>}
              <div className="task-actions">
                <button disabled={!visibleRows.length} onClick={() => {
                  const lines = visibleRows.map(({ item, expected, received, difference }) => {
                    // Spreadsheet apps may evaluate names starting with a formula prefix.
                    const literal = /^\s*[=+@-]/u.test(item) ? "'" + item : item;
                    const cells = ['"' + literal.replaceAll('"', '""') + '"', expected, received, difference];
                    if (originalLines) cells.push('"' + (originalLines.get(item)?.join("、") ?? "") + '"');
                    return cells.join(',');
                  });
                  const csv = [csvHeader + ',差异' + (originalLines ? ',CSV 原行' : ''), ...lines].join('\r\n') + '\r\n';
                  download(new Blob(['\uFEFF', csv], {type:'text/csv;charset=utf-8'}), onlyDifferences ? 'reconciliation-differences.csv' : 'reconciliation.csv');
                }}>导出 CSV</button>
                <button onClick={save} disabled={!!initial.error || alreadySaved} data-desktop-save="calculation">
                  {alreadySaved ? "已保存本次结果" : "保存记录"}
                </button>
                <button
                  onClick={() => download(result, "reconciliation-result.json")}
                >
                  导出结果 JSON
                </button>
                <button
                  onClick={exportRequest}
                >
                  导出任务输入
                </button>
              </div>
              <details>
                <summary>接入本机采集流程</summary>
                <p>
                  使用导出的 request.json 创建对账任务，核对输入后再执行采集与验证。页面中的数量计算不会生成验证凭据。
                </p>
                <code>
                  skilltape starter new reconcile --request request.json --output NEW_TASK_DIRECTORY
                </code>
              </details>
            </>
          ) : <div className="task-result-empty"><svg viewBox="0 0 120 100" width="120" height="100" aria-hidden="true"><rect x="17" y="10" width="86" height="78" rx="10"/><path d="M17 32h86M46 32v56M74 32v56M17 52h86M17 70h86"/></svg>{failed && <strong>当前输入尚不能读取</strong>}<p>{failed ? "输入仍然保留。返回编辑清单，按上方提示修正后再核对。" : "计算后在这里显示差异。"}</p>{failed && <button type="button" className="button" onClick={() => openView('input')}>返回编辑清单</button>}</div>}
        </section>
      </div>
      <section id="task-history-panel" className="task-panel task-history-panel">
        <h2 id="task-history-heading" tabIndex={-1}>{nativeWorkspace() ? "3. 本应用保存的记录" : "3. 本标签页保存的记录"}</h2>
        {!nativeWorkspace() && <p>关闭标签页后记录会清空，需要保留请先导出。</p>}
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
                    setFormRows(formRowsFor(item.input));
                    setJsonMode(false);
                    setResult(item.result);
                    setSavedCalculation(item);
                    setFailed(false);
                    setUnsaved(false);
                    setMessage("已打开保存的本机计算。");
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
                      savedStorage().setItem(
                        key,
                        JSON.stringify({ version: 1, items: next }),
                      );
                      setHistory(next);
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
