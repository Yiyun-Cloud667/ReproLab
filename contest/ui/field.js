import {esc,button,sub,pill,row,heading,num} from './basic.js'
import {checkedNeighbor} from '../probe.js'
const pct=n=>n==null?'—':(n*100).toFixed(2)+'%'
const count=r=>num(r.hits)+' / '+num(r.total)
export const emptyFilter=()=>({focus:-1,q:'',filter:'all',offset:0,classes:0})

export function fieldView(s){
 const r=s.measurement,{counts:c,isolated:b,initial:a}=r,first=r.partition==='generated'
 const group={cycle:'采集周期',supplied:'提供的组号','equal-features':'完全相同的特征',row:'逐行分组'}[r.grouping]
 const groupsKnown=['cycle','supplied'].includes(r.grouping)
 const missed=b.classes.filter(x=>x.support&&!x.train)
 const untested=b.classes.length-b.evaluated
 const concern=(r.warnings.length?['先检查输入特征。'+r.warnings.map(v=>esc(v.name)+'（'+v.flag+'）').join('、')+'。若编号或答案参与预测，请重新选列。']:[])
 if(!groupsKnown)concern.push('没有真实来源证明。'+(r.grouping==='row'?'每条记录单独编号':'只合并完全相同的特征')+'，无法判断不同记录是否来自同一实体。')
 if(r.duplicateTrain.length)concern.push('隔离后仍有 '+r.duplicateTrain.length+' 条训练记录与评测特征完全相同。请核对测量精度或重复采样。')
 if(missed.length)concern.push('评测中有 '+missed.length+' 个类别在隔离后的训练集中没有样本，最近邻无法预测这些类别。')
 if(untested)concern.push(untested+' 类没有评测样本，不能估计其召回率。')
 const explanation=c.overlap?'移出与评测同源的 '+num(c.train-c.eligible)+' 条训练记录，评测名单保持不变。':'所给组号没有跨集重叠，保留全部训练记录。'
 const dataset=s.work.owner.kind==='local'?(first?'根据导入数据生成划分':'沿用所给划分'):'内置样例的预设划分'
 return `<div class="srHead">
 ${heading('srTitle','数据复算',esc(r.source)+' · '+dataset)}
 <div class="srActions">${sub('back','返回设置','back')}${button('fieldZip','下载复算包','download','srPrimary')}</div></div>
 <section class="srBlock srMeasure">
 <div class="srLineage">
 <div>${row('<h2>训练与评测怎么分开</h2>',pill(c.overlap?'重叠 '+num(c.overlap)+' 组':'按组核对',c.overlap?'warn':''))}
 <p>按${group}检查。${first?'按组留出，固定种子 '+r.seed+'。':''}${explanation}</p></div>
 <div class="srFlow"><div><span>起始训练</span><b>${num(c.train)}</b></div><span class="srArrow" aria-label="移出 ${num(c.train-c.eligible)} 条训练记录">${c.train===c.eligible?'→':'− '+num(c.train-c.eligible)}</span><div><span>隔离后训练</span><b>${num(c.eligible)}</b></div><div><span>固定评测</span><b>${num(c.tests)}</b></div></div>
 <small>仅用当前表的评测行作为名单。没有外部基准，无法判断是否漏测。${s.work.owner.kind==='hydraulic'?'这里保留了教学材料预设的同源划分。':'这里没有加入四题中的模拟错误。'}</small>
 </div>
 <div class="srMeasured">
 <h2>隔离后的预测表现</h2>
 <div class="srMetricPair"><div><span>准确率</span><strong>${pct(b.accuracy)}</strong><small>命中 ${count(b)}</small></div>
 <div><span>平衡准确率</span><strong>${pct(b.balanced)}</strong><small>平均 ${num(b.evaluated)} 类的召回率</small></div></div>
 <p>${c.overlap?'起始命中 '+count(a)+'。'+num(c.neighbors)+' 条最近邻变化，'+num(c.changed)+' 条预测改判。':'没有移出训练记录，两次预测一致。'}</p>
 <small>本机欧氏 1 近邻，用输入特征直接计算。未调用模型接口。</small>
 </div></section>
 <p class="srKeep">复算包包含真值与测量值，请自行保管。下次在「打开文件」中选「打开数据复算包」即可重开。</p>
 ${concern.length?`<div class="srCaution" role="note">${concern.map(x=>'<p>'+x+'</p>').join('')}</div>`:''}
 <details class="srMethod srBlock"><summary>复算依据、所用特征和移出记录</summary>
 <p>每个评测样本使用欧氏距离最近的训练样本的类别。并列取训练表中先出现的记录。未另作标准化，不同量纲会影响距离。准确率按样本计算，平衡准确率对评测中有样本的每一类等权。两者都只描述当前划分。</p>
 <p>输入 ${s.work.counts.dimensions} 维　${r.features?.map(esc).join('、')||'材料中的全部数值特征'}。${r.originalSha256?'可回到设置，展开「材料来源与改动」重新核对原始 CSV。':''}</p>
 ${r.removed.length?'<p>移出的训练编号 / 组号（前 12 条）</p><p>'+r.removed.slice(0,12).map(x=>esc(x.id)+' / '+esc(x.group)).join('，')+'。全部记录见复算包 split.csv。</p>':''}
 <p>任务摘要 <code>${r.taskId}</code></p><p>报告摘要 <code>${r.digest}</code></p>
 </details>
 <div class="srSlices"><section class="srBlock"><h2>各类表现</h2><p>点选一类，查看对应的评测记录。</p><div id="srClassRows">${classRows(s)}</div>
 <small>召回率为本类命中数除以本类评测数。没有评测样本时显示横线。训练条数按隔离后计算。</small></section>
 <section class="srBlock" id="srFieldDetail">
 <h2 tabindex="-1" id="srRecordTitle">逐条核对</h2><p>点一条记录，查看预测依据和逐列距离。</p>
 <div class="srFilter"><label class="srHidden" for="srFieldSearch">搜索样本 ID 或组号</label><input id="srFieldSearch" placeholder="搜索样本 ID 或组号" type="search" maxlength="256" value="${esc(s.field.q)}">
 <label class="srHidden" for="srFieldChoice">筛选预测</label><select id="srFieldChoice">${Object.entries({all:'全部预测',wrong:'隔离后错分',changed:'预测改判',neighbor:'邻居变化'}).map(([v,label])=>'<option value="'+v+'" '+(s.field.filter===v?'selected':'')+'>'+label+'</option>').join('')}</select></div>
 <div id="srFieldRows">${predictionRows(s)}</div></section></div>
 <section class="srBlock srNext"><div><h2>接下来可以检验什么？</h2><p>四道挑战题检查执行者能否发现并修正划分错误。题目通过率与上方的分类准确率分开计算。</p></div>
 <div class="srActions">${sub('open','复算已存报告','again')}${button('back','查看四道挑战题','next','srPrimary')}</div></section>
 `
}
const pager=(action,start,n)=>n>8?`<div class="srPage">${sub(action+':'+(start-8),'上一页','back',start===0?'disabled':'')}<small>${start/8+1} / ${Math.ceil(n/8)}</small>${sub(action+':'+(start+8),'下一页','next',start+8>=n?'disabled':'')}</div>`:''
export function classRows(s){
 const b=s.measurement.isolated,{classes:start,focus}=s.field
 const list=b.classes.slice(start,start+8).map((r,j)=>{
   const selected=focus===j+start
   return button('focusClass:'+(j+start),`<span><b>${esc(r.label)}</b><small>训练 ${num(r.train)} 条</small></span><span><b>${num(r.correct)} / ${num(r.support)}</b>${r.support?'<progress max="'+r.support+'" value="'+r.correct+'" aria-label="本类召回率 '+pct(r.recall)+'"></progress>':'<small>无评测</small>'}</span><strong>${pct(r.recall)}</strong>`,'','srClass','aria-pressed="'+selected+'"')
 })
 return `<div class="srClass legend"><span>真实类别</span><span>命中 / 评测</span><span>召回率</span></div>${list.join('')}${pager('classPage',start,b.classes.length)}`
}
export function predictionRows(s){
 const {focus,q,filter,offset}=s.field,r=s.measurement
 const label=r.isolated.classes[focus]?.label
 const items=r.changes.filter(v=>(!label||label===v.truth)&&(!q||v.id.includes(q)||v.group.includes(q))&&
    (filter==='all'||(filter==='wrong'?v.pred!==v.truth:filter==='neighbor'?v.nearest!==v.prior:v.original!==v.pred)))
 const rows=items.slice(offset,offset+8).map(v=>{
   const delta=(x,y)=>esc(x)+(x===y?'':' → '+esc(y))
   return button('distance:'+r.changes.indexOf(v),`<span><b>${esc(v.id)} ›</b><small>组 ${esc(v.group)}</small></span><span>${esc(v.truth)}</span>
   <span class="${v.truth===v.pred?'':'srMiss'}"><b>${delta(v.original,v.pred)}${v.truth===v.pred?'':' · 错分'}</b><small>邻居 ${delta(v.prior,v.nearest)}</small></span>`,'','srRecord','aria-haspopup="dialog"')
 })
 return `${row('<p role="status">'+(label?'类别 '+esc(label)+' · ':'')+num(items.length)+' 条</p>',sub('clearField','清除筛选','again'))}
 ${items.length?'<div class="srRecord legend"><span>样本</span><span>真值</span><span>预测 / 最近邻</span></div>'+rows.join(''):'<p class="srEmpty">当前条件下没有评测记录。可清除筛选或选择其他类别。</p>'}
 ${pager('fieldPage',offset,items.length)}<small>有变化时用箭头标出起始与隔离后的值。橙色表示隔离后错分。</small>`
}

const precise=x=>String(+x.toPrecision(6))
export function distanceView(s){
 const r=s.measurement,v=r.changes[s.field.sample]
 const {rows}=s.work.owner
 const target=rows.find(a=>a.id===v.id)
 const held=new Set(rows.filter(a=>a.split==='test').map(a=>a.group))
 const training=rows.filter(a=>a.split==='train')
 const saved=checkedNeighbor(target,training,{pred:v.original,nearest:v.prior})
 const {row,distance,squared,ties,training:n}=checkedNeighbor(target,training.filter(a=>!held.has(a.group)),v)
 const parts=target.x.map((a,i)=>{
   const b=row.x[i],d=a-b
   return {name:r.features?.[i]||'x'+(i+1),a,b,term:d*d}
 }).sort((a,b)=>b.term-a.term)
 const verdict=v.pred===v.truth?'命中':'错分'
 return `<p>样本 ${esc(v.id)} 的真值为 <b>${esc(v.truth)}</b>。隔离后最近邻 ${esc(row.id)} 的类别为 <b>${esc(v.pred)}</b>，本次${verdict}。</p>
 <div class="srNeighborSum"><b>欧氏距离　${precise(distance)}</b><small>从 ${num(n)} 条训练记录重新查找。${ties===1?'最近邻唯一。':ties+' 条并列，按训练集原顺序取第一条。'}</small></div>
 ${r.removed.length?`<p>隔离前最近邻 ${esc(v.prior)}，预测 ${esc(v.original)}，距离 ${precise(saved.distance)}。${saved.sameGroup?'这条训练记录与评测样本同源，已移出。':''}</p>`:''}
 <h3>隔离后逐列对照</h3>
 <p>每列取差的平方，相加得 ${precise(squared)}，开方得到上面的距离。按平方差从大到小排列。</p>
 <div class="srVecHead"><span>特征</span><span>样本</span><span>邻居</span><span>平方差</span></div>
 ${parts.map(({name,a,b,term})=>`<div class="srVector"><b>${esc(name)}</b><span>${a}</span><span>${b}</span><span>${precise(term)}${squared?`<progress max="1" value="${term/squared}" aria-label="占总平方差 ${pct(term/squared)}"></progress>`:''}</span></div>`).join('')}
 <p>距离与平方差最多显示 6 位有效数字。未做标准化，条形只表示这两个样本间的平方差占比，不能据此判断特征重要性。</p>`
}
