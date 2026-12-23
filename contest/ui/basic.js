import {esc,num,icon} from '../../agent/ui/content.js'
import {sources,modes} from '../workspace.js'
import {inspect} from '../../benchmark-core.js'
import {short,mark,modesText} from '../export.js'
import {names} from '../machine.js'
export {esc,num,icon}
export const button=(id,text,ico='',cls='',other='')=>`<button type="button" data-r="${id}" class="${cls}" ${other}>${ico?icon(ico,18):''}${text}</button>`
export const sub=(id,text,ico='',extra='')=>button(id,text,ico,'srSub',extra)
export const pill=(text,cls='')=>`<span class="srPill ${cls}">${text}</span>`
export const row=(a,b,cls='')=>`<div class="srRow ${cls}">${a}${b}</div>`
export const paired=(a,b)=>`<div class="srPair"><span>${a}</span><strong>${b}</strong></div>`
export const pre=value=>`<pre tabindex="0">${esc(typeof value==='string'?value:JSON.stringify(value,null,2))}</pre>`
export const choices=(id,options,selected,label)=>`<div class="srSwitch" role="group" aria-label="${label}">${options.map(([k,v])=>button(id+':'+k,v,'','',`aria-pressed="${selected===k}"`)).join('')}</div>`
export const heading=(id,text,caption)=>`<div class="srHeadline"><h1 id="${id}" tabindex="-1">${text}</h1><p>${caption}</p></div>`
export const taskIndex=(w,id)=>w.runner.tasks.findIndex(t=>t.taskId===id)
export const taskFor=(w,id)=>w.runner.tasks.find(t=>t.taskId===id)?.task
export const current=s=>s.history[s.pick]
export const srcName=w=>esc((w.owner?.source??w.runner.source).name)
export const labelFor=(s,i)=>{
 const {report}=s.history[i]
 return modesText[report.config.mode]+(report.config.model?' · '+esc(report.config.model):'')+' · '+String(i+1).padStart(2,'0')
}
export function table(head,body,cls=''){
 return `<div class="srTable ${cls}"><table><thead><tr>${head.map(x=>'<th scope="col">'+x+'</th>').join('')}</tr></thead><tbody>${body.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`
}
export function channel(s){
 const {work:w,cycle}=s
 if(!w.owner)return `<div class="srOnly">${icon('lock',30)}<h3>仅持有执行材料</h3><p>轨迹可以在此生成与回放。完成后将 records.json 交还材料提供者，由对方复算分项成绩。</p></div>`
 const sample=w.owner.kind==='hydraulic'&&cycle
 const seq=sample?cycle.channels[s.channel]:w.owner.rows.map(r=>r.x[0]).slice(0,120)
 const min=Math.min(...seq),max=Math.max(...seq)
 const pos=i=>[15+i/(seq.length-1)*490,93-(seq[i]-min)/(max-min||1)*70]
 const path=(start,end)=>seq.slice(start,end+1).map((v,k)=>(k?'L':'M')+pos(start+k).map(a=>a.toFixed(2)).join(' ')).join(' ')
 const gradient=s.detail?'srProbeMist':'srMist'
 const parts=sample?[[0,29,'#6ad5ff'],[30,59,'#75f9cb']]:[[0,seq.length-1,'#84e4ff']]
 const splitLabel=sample?`<div class="srLegend"><span>前 30 秒 · 训练 A</span><span>后 30 秒 · 评测 B</span></div>`:
   `<div class="srLegend"><span>第 1 行</span><span>第 ${seq.length} 行</span></div>`
 return `<section class="srInstrument" aria-label="${sample?'真实温度序列':'第一维特征样本值'}">
  ${row(`<div><b>${sample?'周期 '+cycle.cycle:'首列特征扫描'}</b><small>${sample?'60 秒 · 1 Hz':'按原表顺序 · '+(w.owner.source.preparation?esc(w.owner.source.preparation.headers[w.owner.source.preparation.x[0]]):'x1')}</small></div>`,
     sample?choices(s.detail?'tsprobe':'ts',cycle.channels.map((_,i)=>[i,'TS'+(i+1)]),s.channel,'温度通道'):'<span>'+seq.length+' 行</span>')}
  <div class="srPlot"><svg viewBox="0 0 520 117" role="img" aria-label="${sample?'TS'+(s.channel+1)+' 温度':'前 '+seq.length+' 行数值'}，最小 ${min}，最大 ${max}">
  <defs><linearGradient id="${gradient}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#58e7f9" stop-opacity=".26"/><stop offset="1" stop-color="#58e7f9" stop-opacity="0"/></linearGradient></defs>
  ${Array.from({length:11},(_,i)=>`<path d="M${15+i*49} 8v102" stroke="#bce1ff" stroke-opacity=".11" stroke-dasharray="2 3"/>`).join('')}
  ${[8,33,58,83,108].map(y=>`<path d="M15 ${y}h490" stroke="#bce1ff" stroke-opacity=".15"/>`).join('')}
  ${sample?'<path d="M260 4v110" stroke="#e1f6ff" stroke-dasharray="4 4" stroke-width="1.5"/>':''}
  ${parts.map(([start,end,color])=>`<path d="${path(start,end)} V110 H${pos(start)[0]}Z" fill="url(#${gradient})"/>
   <path d="${path(start,end)}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />
   <circle cx="${pos(end)[0]}" cy="${pos(end)[1]}" r="4" fill="${color}"/>`).join('')}
  </svg></div>
  ${splitLabel}
  <div class="srRange">${sample?'温度范围':'数值范围'} <b>${min} – ${max}${sample?' °C':''}</b></div>
 </section>`
}
export function sourceNote(w){
 if(!w.owner)return '按对方给出的固定任务执行，任务来源须另行确认。'
 const p=w.owner.source.preparation
 if(p?.group===-1)return '当前按相同特征合组。'+(w.exclusions?'有 '+num(w.exclusions)+' 条训练记录和目标特征相同。':'当前未发现相同特征跨集。')+'缺少真实来源编号，无法判断实体是否独立。'
 if(w.owner.kind==='hydraulic')return '两段温度来自同一个采集周期。我们把 44 个评测周期的前半段加入训练集，用来检验同源泄漏。'
 if(w.exclusions)return `原表中有 ${num(w.exclusions)} 条训练记录与目标评测同源。对照组会移除这些记录，原文件保留不变。`
 return '原表的来源编号没有跨集重叠。挑战题会改一条训练记录的来源，另用人工候选替换一个评测编号。'
}
export const ownerText=w=>w.owner?'生成并验收':'仅执行'
export function scenarioRows(w){
 const items=w.keys?[...w.keys].sort((a,b)=>Object.keys(modes).indexOf(a.mode)-Object.keys(modes).indexOf(b.mode)):w.runner.tasks
 return items.map(({mode,task,taskId},i)=>{
  const f=inspect(task)
  const caption=w.keys?[
   {clean:'保留正确划分',leak:'检查来源隔离',swap:'条数相同，核对编号',both:'同时处理两项问题'}[mode],
   (f.overlap.length?'重叠 '+f.overlap.length+' 组':'')+(f.overlap.length&&f.missing.length?' · ':'')+(f.missing.length?'换入 '+f.extra.length+' 条':'')
  ]:null
  return `<div class="srScenario"><span class="srIndex">${String(i+1).padStart(2,'0')}</span><div><b>${modes[mode]||'任务 '+(i+1)}</b><span>${caption?caption[0]:short(taskId)}</span></div><small>${caption?(caption[1]||'无注入'):'评测 '+num(task.expected.length)+' 条'}</small></div>`
 }).join('')
}
export const summaryOf=({action:a,observation:o})=>({
 inspect_groups:'初始重叠 '+o.initialOverlap+' 组',compare_ids:'缺失 '+o.missing+'，新增 '+o.extra,
 target_sources:'与目标名单重叠 '+o.targetGroupOverlap+' 组',
 predict_initial:'输出 '+o.predictions+' 条预测',predict:'输出 '+o.predictions+' 条预测',
 preview:'移出 '+o.removed+' 条，仍有 '+o.targetGroupConflicts+' 条与目标同源',
 compare_outputs:'共有 '+o.shared+' 条，预测改变 '+o.changed+' 条',submit:'提交前后划分及预测',report_only:'未提交最终预测'
})[a.tool]||names[a.tool]
export const stepText=e=>e.type==='tool'?names[e.action.tool]+' · '+summaryOf(e):e.type==='begin'?'已从初始划分重置'+(e.restored?' · 从进度重新执行 '+e.restored+' 步':''):
 e.type==='call'?'等待第 '+e.turn+' 次响应':e.type==='request_error'?'请求未成功':e.type==='correction'?'纠正动作格式':'已收到动作'
export function checkList(g){
 return [
 ['操作回放',g.checks.process,g.replayed+' 步输入输出一致'],
 ['起始诊断',g.checks.diagnosis,`应为${modes[g.diagnosis]}，提交${modes[g.claim.diagnosis]}`],
 ['训练集合',g.checks.train,g.trainDiff?`缺 ${g.trainDiff.missing.length} 条，多 ${g.trainDiff.extra.length} 条`:'缺少最终划分'],
 ['评测名单',g.checks.cohort,g.testDiff?`缺 ${g.testDiff.missing.length} 条，多 ${g.testDiff.extra.length} 条`:'缺少最终名单'],
 ['逐条预测',g.checks.predictions,g.checks.predictions?'按提交划分复算，类别与最近邻均一致':'缺少逐条预测']
 ].map(([key,v,value])=>`<div class="srCheck"><b>${key}</b><span>${value}</span>${pill(mark(v),v===true?'good':'warn')}</div>`).join('')
}
