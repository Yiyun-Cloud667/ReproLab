import {head,tail} from './executor.js'
import {openRunner,assert,sizes} from '../workspace.js'
import {estimate,configFor} from '../batch.js'
export async function exercise(input){
 const {runner}=await openRunner(input)
 assert(estimate({runner},configFor('manual'))<=sizes.records-1024,'操作轨迹可能过大，请先按组减少材料。')
 // No untrusted text is interpolated into executable code or HTML.
 return head+JSON.stringify(runner).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026')+tail
}

// Use an explicit list of numeric counts and fixed strings. A peer should be able to
// review a mistake without receiving any row, ground truth, score or owner metadata.
export function feedback(report){
 const {summary:s,config,grades,runnerId,recordsId}=report
 assert(config.mode==='manual'&&s.graded&&grades.length===4,'请在对应工作区完成手动记录复算后再下载。')
 const hash=x=>{assert(/^[a-f0-9]{64}$/.test(x));return x.slice(0,10)}
 const n=x=>{assert(Number.isSafeInteger(x)&&x>=0);return String(x)}
 const card=(g,i)=>{
   const status={pass:'通过',partial:'部分完成',fail:'失败',pending:'未执行'}[g.status]
   assert(typeof status==='string')
   const title=`<div><h2>第 ${i+1} 题</h2><strong>${status}</strong></div>`
   if(g.status==='pending')return `<section>${title}<p>没有收到本题。请从进度继续，最后交回完整记录。</p></section>`
   const {checks:c,initial:a,final:b}=g
   const diagnosis=c.diagnosis?'起始判断正确。':'请按起始评测名单重新判断。样本数相同也要逐条核对编号。'
   const issues=[
     !c.train&&'移出与原定评测同源的所有训练记录，保留其他来源。',
     !c.cohort&&'恢复原定评测编号，检查缺失和多出的记录。',
     !c.predictions&&'按重建的划分重新预测并提交。'
   ].filter(Boolean)
   const advice=!b?'只交了诊断，缺少修正划分和预测。请重新预测、对齐并提交。':
     issues.join('')||'划分与逐条预测均可复算。'
   const label=c.process&&c.diagnosis&&c.train&&c.cohort&&c.predictions?'ok':'warn'
   const line=(text,x,y)=>`<li><span>${text}</span><b>${n(x)} → ${b?n(y):'未交'}</b></li>`
   return `<section class="${label}">${title}<p>${diagnosis}${advice}</p>
   <ul>${line('同源组',a.overlap,b?.overlap)}${line('缺少的编号',a.missing,b?.missing)}${line('多出的编号',a.extra,b?.extra)}</ul>
   <small>复算 ${n(g.replayed)} 步 · ${c.predictions?'逐条预测与所交划分一致':'未核验最终预测'}</small></section>`
 }
 return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
 <meta name="viewport" content="width=device-width,initial-scale=1"><title>同伴复核单 · ReproLab</title>
 <style>
 *{box-sizing:border-box}body{margin:0;color:#132744;background:linear-gradient(150deg,#d8eaff,#f2f6fc 48%,#e5e4ff);font:16px/1.6 system-ui,'PingFang SC',sans-serif;font-variant-numeric:tabular-nums;min-height:100vh}main{max-width:900px;margin:auto;padding:32px 5%}h1{font-size:26px;margin:.35em 0}h2{font-size:19px;margin:0}p,small{color:#465d76}small{display:block;font-size:14px}p{margin:10px 0}article{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin:22px 0}section{padding:20px;background:white;border-radius:22px;break-inside:avoid}div,li{display:flex;justify-content:space-between;gap:1em;align-items:center}ul{list-style:none;padding:0}li{border-bottom:1px solid #dbe6f4;padding:7px 0}strong{color:#455675}.ok strong{color:#00624b}.warn strong{color:#964100}header b{color:#005ab7}
 @media(max-width:700px){article{grid-template-columns:1fr}main{padding:20px 4%}}
 @media print{body{background:white;font-size:13px}main{padding:0}article{grid-template-columns:1fr 1fr}section{border:1px solid #abb9c8}}
 </style></head><body><main><header><b>ReproLab　/　同伴复核单</b>
 <h1>本批通过 ${n(s.pass)} / ${n(s.tasks)} 题</h1>
 <p>部分完成 ${n(s.partial)} 题　失败 ${n(s.fail)} 题　未执行 ${n(s.pending)} 题</p>
 <small>按执行页题序排列，箭头表示从起始划分到所交划分的变化。</small></header>
 <article>${grades.map(card).join('')}</article>
 <footer><b>任务 ${hash(runnerId)}　记录 ${hash(recordsId)}</b>
 <p>复算检查诊断、操作、训练集合、评测名单和逐条预测。预测可复算只说明计算一致，不能证明划分正确。未提交的题也计入总数。</p>
 <small>仅用于复核反馈。未附样本明细、真值、命中数或模型成绩。执行者身份和首次尝试未经验证。请保留原记录供再次核对。</small></footer></main></body></html>`
}
