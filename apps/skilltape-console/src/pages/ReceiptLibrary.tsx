import { evidenceLabel } from '../ui'
import {useEffect, useRef, useState} from 'react'
import {getReceiptComparison, getReceipts, isSavedEvidenceId, type ReceiptSummary} from '../api'
import type {ReceiptComparison, ReceiptDelta} from '../receipt-comparison'
import type {Receipt} from '../types'
import {SavedReceipts} from './SavedReceipts'
import {VerifyAttempts} from './VerifyAttempts'

const findingLabels:Record<string,string>={package_changed:"技能包发生变化",input_changed:"输入快照发生变化",executor_changed:"执行器发生变化",platform_changed:"运行平台发生变化",limits_changed:"资源上限发生变化",context_invalid:"运行条件绑定失败",conditions_unrecorded:"未记录运行条件"}
function recorded(rows:ReceiptDelta['before']) {return rows.length?rows.map(row=>evidenceLabel(row.status)+(row.exit_code===null?'':`（退出码 ${row.exit_code}）`)+` × ${row.count}`).join(' · '):"尚未观测"}

export function ReceiptLibrary({onRead}:{onRead:(id:string)=>void}) {
 const [ids,setIds]=useState({before:'',after:''}),[result,setResult]=useState<ReceiptComparison|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false)
 const controller=useRef<AbortController|null>(null)
 useEffect(()=>()=>{controller.current?.abort();controller.current=null},[])
 function change(side:'before'|'after',id:string) {controller.current?.abort();controller.current=null;setBusy(false);setError('');setResult(null);setIds(previous=>({...previous,[side]:id}))}
 async function compare() {
  const pair={before:ids.before.trim().replace(/\.json$/i,''),after:ids.after.trim().replace(/\.json$/i,'')}
  if(!isSavedEvidenceId(pair.before)||!isSavedEvidenceId(pair.after)||pair.before===pair.after){setError("请选择两个不同的已保存凭据文件名，不要填写路径。");setResult(null);return}
  controller.current?.abort();const pending=new AbortController();controller.current=pending;setIds(pair);setResult(null);setError('');setBusy(true)
  try {const value=await getReceiptComparison(pair.before,pair.after,pending.signal);if(!pending.signal.aborted)setResult(value)}
  catch(reason){if(!pending.signal.aborted)setError(reason instanceof Error?reason.message:"无法比较这两份已保存凭据。")}
  finally{if(controller.current===pending){controller.current=null;setBusy(false)}}
 }
 return <><SavedReceipts onRead={onRead} onCompare={change}/><VerifyAttempts/><section className="panel receipt-comparison" aria-label="比较已保存凭据">
  <h2>比较已保存结果</h2><p>请选择两个已有文件名，对比将读取记录中的步骤、检查项和策略结果。</p>
  <form className="receipt-comparison-fields" onSubmit={event=>{event.preventDefault();void compare()}}>
   <label>较早凭据 ID<input value={ids.before} maxLength={255} required autoComplete="off" spellCheck={false} onChange={event=>change('before',event.target.value)}/></label>
   <label>较新凭据 ID<input value={ids.after} maxLength={255} required autoComplete="off" spellCheck={false} onChange={event=>change('after',event.target.value)}/></label>
   <button className="button" type="submit" disabled={busy}>比较已保存结果</button>
   {busy?<button className="button" type="button" onClick={()=>{controller.current?.abort();controller.current=null;setBusy(false);setError("已取消对比，已保存凭据保持不变。")}}>取消对比</button>:null}
  </form>
  {error?<p role="alert">{error}</p>:busy?<p role="status">正在读取两份已保存凭据…</p>:null}
  {result?<ReceiptComparisonDetails result={result}/>:null}
 </section></>
}


function nonSuccess(rows:ReceiptDelta['before']) {
 return rows.reduce((count,row)=>count+(['succeeded','passed','allowed'].includes(row.status)?0:row.count),0)
}

function ReceiptComparisonDetails({result,receipt}:{result:ReceiptComparison;receipt?:Receipt}) {
 const heading=useRef<HTMLHeadingElement>(null)
 useEffect(()=>{
  if(!receipt)return
  heading.current?.focus({preventScroll:true})
  heading.current?.scrollIntoView({block:'start'})
 },[result,receipt])
 const positions=new Map(receipt?.steps.map((step,index)=>[step.step_id,index]))
 const failures=receipt?result.changes.filter(row=>nonSuccess(row.after)>nonSuccess(row.before))
  .sort((a,b)=>(positions.get(a.category==='step'?a.target:'')??Infinity)-(positions.get(b.category==='step'?b.target:'')??Infinity)):[]
 return <section aria-label="已保存凭据对比结果" aria-live="polite">
   <h3 ref={heading} tabIndex={-1}>记录中的结果变化</h3><p><code>{result.before.id}</code> → <code>{result.after.id}</code> · {evidenceLabel(result.before.status)} → {evidenceLabel(result.after.status)}</p>
   <p>{result.comparability==='incomparable'?"运行条件存在差异，这些观测不能直接判定为回归。":result.comparability==='unknown'?"运行条件缺失或无效，仅可比较结构。":"已记录条件一致。输入未冻结，断言条件也可能不同。"}</p>
   {result.condition_findings.length?<ul>{result.condition_findings.map(code=><li key={code}>{findingLabels[code]}</li>)}</ul>:null}
   {failures.length?<div className="next-action">
     <h4>优先核对新增的非成功结果</h4>
     <ul>{failures.slice(0,5).map(row=><li key={row.key}><span>{evidenceLabel(row.category)} · </span><code>{row.target}</code> · {recorded(row.after)}</li>)}</ul>
     {failures.length>5||result.changes_truncated?<p>下方显示其余可用明细。报告可能还有未展示的变化。</p>:null}
   </div>:null}
   <dl className="comparison-counts"><div><dt>新增非成功结果</dt><dd>{result.counts.new_non_success}</dd></div><div><dt>不再出现</dt><dd>{result.counts.no_longer_observed_non_success}</dd></div><div><dt>持续出现的非成功结果</dt><dd>{result.counts.continuing_non_success}</dd></div><div><dt>结果分组发生变化</dt><dd>{result.counts.outcome_groups_changed}</dd></div></dl>
   <p>后一次记录未出现某项失败，并不能证明问题已修复。同类型、同目标的重复检查会合并计数。</p>
   {result.changes.length?<div className="table-wrap" role="region" aria-label="记录中的结果分组" tabIndex={0}><table><thead><tr><th>分组</th><th>{receipt?'成功参照':'较早记录'}</th><th>{receipt?'当前失败':'较新记录'}</th></tr></thead><tbody>{result.changes.map(row=><tr key={row.key}><th scope="row"><span>{evidenceLabel(row.category)} · {evidenceLabel(row.kind)}{row.phase?' · '+evidenceLabel(row.phase):''}</span><code>{row.target}</code>{row.label_truncated?<small>标签已缩短</small>:null}</th><td>{recorded(row.before)}</td><td>{recorded(row.after)}</td></tr>)}</tbody></table></div>:<p>没有可展示的结果变化。</p>}
   {result.changes_truncated?<p>显示 {result.changes.length} / {result.change_total} 个分组，计数包含全部有效记录。</p>:null}
   <p className="panel-note">本次对比不授予重放或导出许可，也未验证凭据作者和当前文件。</p>
 </section>

}

export function CompareFailedReceipt({id,receipt}:{id:string;receipt:Receipt}) {
 const [rows,setRows]=useState<ReceiptSummary[]|null>(null)
 const [result,setResult]=useState<ReceiptComparison|null>(null)
 const [error,setError]=useState('')
 const [busy,setBusy]=useState(false)
 const controller=useRef<AbortController|null>(null)
 useEffect(()=>()=>controller.current?.abort(),[])

 async function request(before?:ReceiptSummary) {
  if(controller.current)return
  const pending=new AbortController()
  controller.current=pending
  setBusy(true);setError('');setResult(null)
  try{
   if(!before){
    const available=await getReceipts(pending.signal,0,{status:'succeeded',skillHash:receipt.skill_hash})
    if(pending.signal.aborted)return
    const matches=available.items.filter(row=>row.id!==id&&row.status==='succeeded'&&row.skill_hash===receipt.skill_hash)
    setRows(matches)
    if(available.total===1&&matches.length===1&&available.next_offset===null)before=matches[0]
   }
   if(!before)return
   const report=await getReceiptComparison(before.id,id,pending.signal)
   if(report.before.status!=='succeeded'||report.before.run_id!==before.run_id||report.before.skill_hash!==receipt.skill_hash||
      report.after.run_id!==receipt.run_id||report.after.status!==receipt.status||
      report.after.skill_hash!==receipt.skill_hash)throw new Error('凭据已经变化，请重新打开当前记录再比较。')
   if(!pending.signal.aborted)setResult(report)
  }catch(reason){
   if(!pending.signal.aborted)setError(reason instanceof Error?reason.message:'读取失败，可重试。')
  }finally{
   if(controller.current===pending){controller.current=null;setBusy(false)}
  }
 }

 return <section className="panel receipt-comparison" aria-label="定位新增失败">
  <h2>和成功记录比较</h2>
  <p>仅找到一份同技能包的成功凭据时直接对照，找到多份时再选择。输入和运行条件差异会标在结果里。</p>
  <button className="button" type="button" disabled={busy} onClick={()=>void request()}>{rows?'刷新成功记录':'找成功记录'}</button>
  {busy?<p role="status">正在读取凭据…</p>:null}
  {error?<p role="alert">{error}</p>:null}
  {rows?.length?<ul className="saved-receipt-list">{rows.map(row=><li key={row.id}>
   <button className="button" type="button" disabled={busy} onClick={()=>void request(row)}>与 {row.id} 比较</button>
  </li>)}</ul>:rows?<p>当前页没有同技能包的成功记录。可以通过凭据库选择其他参照。</p>:null}
  {result?<ReceiptComparisonDetails result={result} receipt={receipt}/>:null}
 </section>
}
