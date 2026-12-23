import {sources,modes,evidence,environment} from '../workspace.js'
import {distanceView} from './field.js'
import {firstChange,inspectOne} from '../probe.js'
import {names} from '../machine.js'
import {pendingText} from '../archive.js'
import {mapView,mappingNote,previewView} from './columns.js'
import {failureNames,statusNames} from '../records.js'
import {short,title,modesText,ratio} from '../export.js'
import {faults,caps} from '../../agent/config.js'
import {esc,num,icon,button,sub,pill,row,paired,pre,choices,heading,table,taskFor,current,srcName,labelFor,channel,sourceNote,ownerText,scenarioRows,summaryOf,checkList} from './basic.js'

const options=(data,value)=>Object.entries(data).map(([k,name])=>`<option value="${esc(k)}" ${String(value)===k?'selected':''}>${name}</option>`).join('')
const meta=(s)=>{
 const w=s.work,src=w.owner?.source??w.runner.source
 return `<details class="srMeta"><summary>材料来源与改动</summary>
 <p>${esc(src.dataset||src.name)}${src.author?' · '+esc(src.author):''}</p>
 <p>${esc(src.change||'按已确认的划分建立目标名单。若没有跨组重叠，挑战题会模拟一条组号冲突。')} ${w.owner?'换样题加入一条数值偏移的人工候选，原始数据集没有此错误。':''}</p>
 <p>${esc(src.license)}${src.doi?' · '+esc(src.doi):''}</p><p>起始摘要 · <code>${w.runner.digest}</code></p>
 ${src.preparation?mappingNote(src.preparation)+button('pick:original','用原始 CSV 复核','check','srMain'):''}
 </details>`
}
const top=(s,view)=>{
 const start=view==='start'
 return `<div class="srHead">
 ${start?heading('srTitle','批量评测','先用分类数据复算预测，再用四道题检验执行者能否找错、修正和重算。'):
   heading('srTitle',current(s).report.summary.graded?'验收结果':'执行记录',srcName(s.work)+' · '+modesText[current(s).report.config.mode]+' · '+short(s.work.runner.digest))}
 <div class="srActions">${start?button('open','打开文件','upload')+button('help','使用说明','help'):button('back','回到设置','back')+button('export','导出结果','download','srPrimary')}</div></div>`
}
function runControls(s,api){
 const w=s.work
 const agent=s.mode==='model',cal=s.mode==='calibration',account=api.connection?.()
 const all=[['reference','参考流程'],...(w.owner?[['calibration','评分校准']]:[]),...(!api.demo?[['model','模型实跑']]:[])]
 const run=agent?(account?'确认调用预算':'连接外部模型'):cal?'运行 5 个校准方案':'运行 4 道参考题'
 let hint=cal?'同一题尝试正确、等价、部分和错误方案，核对评分能否区分。':
   agent?(account?esc(account.model)+' · 自动先验收参考路径，随后独立执行。':'填好 API 地址、模型名称和密钥后，模型将根据本机工具反馈选择下一步。'):
   '第一次建议选这里。程序依次检查、修正、重算，帮你看懂每一步。'
 return `<div class="srRunBox">
   ${row('<h2>运行方式</h2>',pill(agent?(account?.mode==='fixture'?'接口测试':account?'已连接':'待连接'):'本机 · 0 次模型调用',agent?'':'good'))}
   ${choices('mode',all,s.mode,'选择运行方式')}
   <p>${hint}</p>
   ${agent&&account?row(`<label for="srTries">每题独立尝试</label><select id="srTries">${options({1:'1 次',2:'2 次',3:'3 次'},s.attempts)}</select>`,sub('settings','管理连接','plug'),'srTries'):''}
   ${button('run',run,agent&&!account?'plug':'play','srPrimary srMain')}
   ${s.history.length?sub('latest','查看已保留的 '+s.history.length+' 批记录','again'):''}
 </div>`
}
export function startView(s,api){
 const w=s.work
 const src=w.owner?.source??w.runner.source
 const choicesList=Object.fromEntries(Object.entries(sources).map(([k,v])=>[k,esc(v.name)+' · UCI '+v.number]))
 if(!w.owner||w.owner.kind==='local')choicesList.current=srcName(w)+' · '+ownerText(w)
 const count=w.counts
 return `${top(s,'start')}${api.demo?'':'<a href="/research" target="_blank" rel="noopener" class="researchLink"><strong>算法实验 ↗</strong><span>回归、多标签、时间回测 · Agent 自主执行与逐折验收</span></a>'}<div class="srSetup">
   <section class="srSource srBlock">
    ${row('<h2>实验材料</h2>',sub('input','导入特征表','upload'))}
    <label class="srHidden" for="srSource">选择实验材料</label>
    <select id="srSource">${options(choicesList,w.owner&&w.owner.kind!=='local'?w.owner.kind:'current')}</select>
    <div class="srStats">${count?paired('训练记录',num(count.train))+paired('原定评测',num(count.test))+paired('数值特征',count.dimensions+' 维'):
      paired('任务数',w.runner.tasks.length)+paired('评测标签','已移除')+paired('权限','执行者')}</div>
   </section>
   <section class="srSignal srBlock"><div id="srChart">${channel(s)}</div><p>${sourceNote(w)}</p>${meta(s)}
    ${w.owner?button('field',w.owner.kind==='local'?'复算我的数据':'查看样例的预测表现','table','srMain srMeasureButton'):''}</section>
   <section class="srCases srBlock">
    ${row('<h2>本批任务</h2>',sub('rules','通过条件','help'))}
    ${w.owner?'<p class="srBenchNote">这些是测试执行者的挑战题。'+(w.exclusions?'保留现有同源问题，另模拟换样。':'同源和换样由工具模拟，不代表原表有错。')+'</p>':''}
    <div class="srList">${scenarioRows(w)}</div>
   </section>
   <section class="srChoice srBlock">${runControls(s,api)}</section>
 </div>
 <div class="srFoot">${w.owner?sub('save','保存工作区','download'):sub('runner','另存执行材料','download')}
    ${w.owner?sub('send','交给另一位执行者','file'):''}
    ${sub('pick:packet','复核验收包','check')}
    ${sub('open','导入轨迹复算','again')}
 </div>
 <p class="srNote">${api.demo?'静态版在本页执行参考和校准。连接模型请使用本机完整版。':'仅处理已获授权的非敏感分类数据。只有预测结果时，请使用实验台。'} 关闭页面前请保存所需文件。</p>`
}
const pName=(s,g)=>g.status==='pass'?'good':g.status==='ungraded'||g.status==='pending'?'':'warn'
const itemFlag=s=>current(s).imported&&current(s).report.config.mode!=='manual'?'导入记录，仅核对自洽性。':''
function totals(s){
 const {report,records}=current(s)
 const {summary:t,config:c}=report
 const calibration=c.mode==='calibration'
 const label=c.mode==='manual'&&t.graded?'本批任务通过':calibration?'评分符合预期':t.graded?'首轮任务通过':'已产出记录'
 const score=calibration?t.calibrated:t.graded?t.firstPass:t.ungraded
 const total=calibration||!t.graded?t.planned:t.tasks
 const caption=!t.graded?'缺少验收文件。请把执行记录交回持有者。':calibration?`通过 ${t.pass} · 部分完成 ${t.partial} · 失败 ${t.fail}。校准方案不计为模型成绩。`:
  c.mode==='manual'?`已交 ${t.attempted} 题，部分完成 ${t.partial} 题，失败 ${t.fail} 题，未执行 ${t.pending} 题。${t.pending?'未提交的题仍计入总数。':'按本次交回的操作验收。'}`:
  c.mode==='reference'?'任务通过表示划分与计算符合规则。预测表现请看每题的命中数。未调用模型。':
  `至少一次通过 ${t.anyPass} / ${t.tasks} 题，按首轮和全部尝试分别统计。`
 const byGroup=calibration||c.mode==='manual'?'':Object.entries(t.failures).filter(([,n])=>n).map(([k,n])=>failureNames[k]+' '+n).join(' · ')
 return `<section class="srTotals srBlock">
    <div><strong>${score}<small> / ${total}</small></strong><b>${label}</b></div>
    <div class="srTotalsBody"><b>${t.attempted} / ${t.planned} 次尝试　·　${report.grades.reduce((n,g)=>n+(g.replayed||0),0)} 步回放　·　${t.calls} 次请求</b>
    <p>${itemFlag(s)}${caption}${byGroup?'<br>'+byGroup:''}</p>
    ${s.work.owner?.source.preparation?.group===-1?'<p>按相同特征合组，真实来源独立性未知。'+(s.work.exclusions?'原表已有重复特征跨集。':'跨组冲突由挑战题人为设置。')+'</p>':''}</div>
    ${sub('details','批次明细','table')}
 </section>`
}
function selectTasks(s){
 const {report}=current(s)
 const {grades,config}=report
 const order=grades.map((g,i)=>i)
 if(s.work.owner&&config.mode!=='calibration'){
   const priority=id=>Object.keys(modes).indexOf(s.work.keys.find(k=>k.taskId===grades[id].taskId).mode)
   order.sort((a,b)=>priority(a)-priority(b))
 }
 return `<section class="srBlock srResults">
 ${row('<h2>'+(config.mode==='calibration'?'校准方案':'逐题查看')+'</h2>',sub('reset','重置任务','again'))}
 ${s.history.length>1?`<label for="srHistory" class="srHidden">切换批次</label><select id="srHistory">${options(Object.fromEntries(s.history.map((v,i)=>[i,labelFor(s,i)])),s.pick)}</select>`:''}
 <div class="srGrades" role="group" aria-label="选择查看记录">
 ${order.map(i=>{
   const g=grades[i]
   const info=g.expected?'预期'+statusNames[g.expected]:g.condition?config.attempts>1?'第 '+g.trial+' 次尝试':g.initial?`同源 ${g.initial.overlap} 组 · 缺失 ${g.initial.missing} 条`:short(g.taskId):short(g.taskId)
   return button('grade:'+i,`<span><b>${title(g,i,config.mode)}</b><small>${config.mode==='manual'&&g.condition?'第 '+(i+1)+' 题 · ':''}${info}</small></span>${pill(statusNames[g.status],pName(s,g))}`,'','srCase',`aria-pressed="${s.selected===i}"`)
 }).join('')}</div>
 <div class="srBottom">${sub('open','导入文件','upload')}${s.work.owner?sub('save','保存工作区','download'):''}</div>
 </section>`
}
function judgement(s,g,run){
 if(!g.checks)return `<div class="srExplain"><h3>${statusNames[g.status]}</h3>
 <p>${faults[g.error]||(!run&&current(s).report.config.mode==='manual'?'这道题没有提交。补做后请重新导入完整的 records.json。':!run?'执行中止或上次请求失败，本次未发起。':'执行材料不含评测真值，无法确认评分。请导出 records.json 交由持有者核验。')}</p></div>`
 const known=g.before.unknown
 const alert=known?`起始 ${g.before.rows} 条预测中，有 ${known} 条找不到原定真值。只能核对 ${g.before.known} 条，不能直接比较两次准确率。`:
  (g.initial.overlap?'评测命中率不能证明来源独立。修正时要移除所有与目标同源的训练记录。':'核对依据是原定名单、来源隔离和逐条预测，分数升降不影响验收。')
 const after=g.after?ratio(g.after):'未提交'
 const summary=run.events.find(x=>x.action?.tool==='compare_outputs'&&x.type==='tool')?.observation
 const actions=[]
 if(g.trainAfter!=null&&g.trainBefore>g.trainAfter)actions.push('移出 '+(g.trainBefore-g.trainAfter)+' 条同源训练记录')
 if(summary?.added)actions.push('补回 '+summary.added+' 条原定样本')
 const changed=firstChange(run.result)
 const link=changed?sampleLink(taskFor(s.work,g.taskId),changed,'查看最近邻变化 · '):''
 const delta=summary?`共有 ${summary.shared} 条可对齐预测，${summary.neighborChanged} 条最近邻改变，${summary.changed} 条预测类别改变。`:''
 const explain=g.expected?(g.expected===g.status?'与预期一致。':'偏离预期。')+
   ({reference:'按原定名单重建完整划分。',alternative:'先删除新增编号，再把缺失编号补在末尾。顺序变化，但样本集合和预测符合要求。',
   partial:'只有正确的诊断，缺少新划分和预测。',unrepaired:'查出了问题，却按原划分预测，不能通过验收。',incorrect:'沿用了错误划分。即使逐条预测可以复算，诊断和划分仍不符合要求。'})[g.strategy]:
   !g.score&&g.strategy==='manual'?
     [!g.checks.diagnosis?'起始判断不符。应为「'+modes[g.diagnosis]+'」，提交了「'+modes[g.claim.diagnosis]+'」。':'',
      !g.after?'只提交了诊断，缺少修正划分和逐条预测。':
      [!g.checks.train?'训练集中仍有 '+g.trainDiff.extra.length+' 条与目标同源的记录。':'',!g.checks.cohort?'评测名单仍缺 '+g.testDiff.missing.length+' 条，多 '+g.testDiff.extra.length+' 条。':''].join('')].join(''):
   !g.score?'这份提交未通过全部检查，请查看下方分项判定。':actions.length?actions.join('，')+'。':'原始划分符合要求，无需改动。'
 return `<div class="srExplain"><p><b>${explain}</b></p><p>${alert}</p></div>
 ${table(['检查对象','起始','提交'],[
  ['同源组',g.initial.overlap,g.final?.overlap??'—'],
  ['训练记录',num(g.trainBefore),g.trainAfter==null?'—':num(g.trainAfter)],
  ['缺失 / 新增',g.initial.missing+' / '+g.initial.extra,g.final?g.final.missing+' / '+g.final.extra:'—'],
  ['命中 / 可核验',ratio(g.before),after]
 ],'srMetrics')}
 ${g.score?row('<b>验收通过后的准确率</b>',`<b>${(100*g.score.accuracy).toFixed(2)}%</b>`,'srScore'):''}
 ${delta?'<p class="srDelta">'+delta+'</p>':''}${link}
 ${row('<h3>分项判定</h3>',sub('rules','判定规则','help'))}
 ${checkList(g)}
 ${sub('tab:evidence','查看涉及的来源与样本','next')}`
}
function pageBody(s,head,rows,empty,cls=''){
 if(!rows.length)return `<p class="srEmpty">${empty}</p>`
 const pages=Math.ceil(rows.length/8),i=Math.min(pages-1,s.page)
 return table(head,rows.slice(i*8,(i+1)*8),cls)+(pages>1?
  `<div class="srPage">${sub('page:'+(i-1),'上一页','back',i<1?'disabled':'')}<small>${i+1} / ${pages} · ${rows.length} 条</small>${sub('page:'+(i+1),'下一页','next',i+1>=pages?'disabled':'')}</div>`:'')
}
function sourceRows(s,g,task,run){
 const {found,removed}=evidence(task)
 const split=run?.result?.trace?.steps[1].output
 const kept=new Set(split?.train||[])
 const tested=new Set(split?.test||[])
 const swap=[...found.missing.map(id=>[esc(id),'原定但缺失',!split?'未提交':tested.has(id)?'已补回':'仍缺失']),
   ...found.extra.map(id=>[esc(id),'新增候选',!split?'未提交':!tested.has(id)?'已移出':'仍保留'])]
 const rows=removed.map(r=>[esc(r.group),esc(r.train),run?.result?sampleLink(task,r.target):esc(r.target),split?kept.has(r.train)?'仍保留':'已移出':'未提交'])
 return `<h3>评测名单差异 · ${swap.length} 条</h3>${swap.length?table(['样本 ID','起始问题','提交时'],swap):'<p>原定和起始评测名单相同。</p>'}
 <h3>与目标同源的训练行 · ${rows.length} 条</h3>
 <p>按原定名单核对，列出每条冲突训练记录及同组的一个目标样本。组数和记录数可能不同。</p>
 ${pageBody(s,['来源','训练样本','目标样本','提交时'],rows,'没有训练记录与目标同源。')}`
}
export function predictionTable(s){
 const {records,report}=current(s)
 const g=report.grades[s.selected],run=records.runs[s.selected]
 const result=run?.result
 if(!result)return '<p>没有可对齐的产物。</p>'
 const before=new Map(result.initial.steps[2].output.map(v=>[v.id,v]))
 const after=new Map((result.trace?.steps[2].output||[]).map(v=>[v.id,v]))
 const truth=new Map((s.work.keys?.find(x=>x.taskId===g.taskId).truth||[]).map(v=>[v.id,v.truth]))
 const ids=[...new Set([...before.keys(),...after.keys()])]
 const index=new Map(taskFor(s.work,g.taskId).pool.map((r,i)=>[r.id,i]))
 const rows=ids.filter(id=>id.includes(s.q)).filter(id=>{
   const a=before.get(id),b=after.get(id)
   if(s.filter==='different')return !a||!b||a.pred!==b.pred||a.nearest!==b.nearest
   if(s.filter==='wrong')return b&&truth.has(id)&&truth.get(id)!==b.pred
   return true
 }).map(id=>{
   const a=before.get(id),b=after.get(id)
   const cell=v=>v?`<b>${esc(v.pred)}</b><small>${esc(v.nearest)}</small>`:'—'
   return [sampleLink(null,id,'',index.get(id)),truth.has(id)?esc(truth.get(id)):'—',cell(a),cell(b)]
 })
 return pageBody(s,['样本 ID','真值','起始','提交'],rows,'未找到符合条件的样本。','srPred')
}
function prediction(s,g){
 return `<p>点样本编号可以复算距离。每格上方为预测类别，下方为最近邻编号。横线表示未提供。</p>
 <div class="srFilter"><label class="srHidden" for="srSearch">搜索样本 ID</label><input id="srSearch" type="search" placeholder="搜索样本 ID" maxlength="256" value="${esc(s.q)}">
 <label for="srFilter" class="srHidden">筛选预测</label><select id="srFilter">${options({all:'全部样本',different:'结果或邻居变化',...(s.work.keys?{wrong:'提交预测错误'}:{})},s.filter)}</select></div>
 <div id="srPrediction">${predictionTable(s)}</div>`
}
function trajectory(s,g,run){
 if(!run||!run.events.length)return '<p>尚未生成操作轨迹。</p>'
 const steps=run.events.filter(e=>e.type==='tool')
 return `${run.events[0].restored?'<p class="srNotice">从进度重新执行了前 '+run.events[0].restored+' 步，时间和运行编号已更新。</p>':''}<p>按执行顺序重算每次调用。展开可核对动作参数、工具返回值和对应产物。</p>
 <div class="srSteps">${steps.map((e,i)=>`<details><summary><span class="srIndex">${i+1}</span><span><b>${names[e.action.tool]}</b><small>${summaryOf(e)}</small></span>${icon('next',16)}</summary>
 <div><small>调用输入 · 第 ${e.turn} 轮 · ${e.ms} ms</small>${pre(e.action)}<small>本机工具返回</small>${pre(e.observation)}
 ${['predict','predict_initial','compare_outputs'].includes(e.action.tool)&&run.result?sub('tab:prediction','定位逐条预测','next'):''}
 ${['inspect_groups','compare_ids','target_sources'].includes(e.action.tool)?sub('tab:evidence','定位相关编号','next'):''}</div>
 </details>`).join('')}</div>
 <details class="srMeta"><summary>全部事件和版本</summary>${pre(run.events)}</details>
 ${g.traceId?`<p>产物摘要 <code>${g.traceId}</code></p>`:''}`
}
function detail(s){
 const {report,records}=current(s)
 const g=report.grades[s.selected],run=records.runs[s.selected],task=taskFor(s.work,g.taskId)
 const body=()=>s.tab==='judge'?judgement(s,g,run):s.tab==='evidence'?sourceRows(s,g,task,run):s.tab==='prediction'?prediction(s,g):trajectory(s,g,run)
 return `<section class="srBlock srDetail" id="srDetail">
 ${row(`<h2 tabindex="-1" id="srItemTitle">${title(g,s.selected,report.config.mode)}</h2>`,pill(statusNames[g.status],pName(s,g)))}
 ${choices('tab',[['judge','判定'],['evidence','来源与名单'],['prediction','逐条预测'],['trace','操作轨迹']],s.tab,'查看结果')}
 <div class="srPart">${body()}</div>
 </section>`
}
export function resultView(s){
 return `${top(s,'result')}${totals(s)}<div class="srReview">${selectTasks(s)}${detail(s)}</div>`
}

function reviewView({archive,receipt:r}){
 if(r.protocol==='RL-V2'){
   const t=r.totals,model=['mlx','api'].includes(r.config.mode)
   return ['多包复核结果',`<div class="srReceipt">
    ${row(pill(r.cases+' 份文件一致','good'),'<span>'+modesText[r.config.mode]+'</span>')}
    <h3>${t.tasks} 道不重复的任务</h3>
    <div class="srStats">${paired('首轮通过',t.firstPass)+paired('至少一次',t.anyPass)+paired('未执行',t.pending)}</div>
    <p>已核对 ${t.attempted} / ${t.planned} 次尝试、${t.tools} 个工具动作。原记录含 ${t.calls} 个模型请求起点，复核期间未调用模型。</p>
    <div class="srCheck"><b>参考通过</b>${pill(r.reference+' / '+t.tasks,'good')}</div>
    <div class="srCheck"><b>校准符合预期</b>${pill(r.calibrated+' / '+r.cases*5,'good')}</div>
    <div class="srNotice">${r.config.mode==='manual'?'仅汇总手动复核操作，未核实执行者身份，不构成模型成绩。':model?'按各文件声明统计。服务商、模型版本和所有尝试是否齐全仍需独立核对。':'未取得真实模型基线。这里只汇总参考流程或测试服务的结果。'}</div>
    <details class="srMeta"><summary>核对各份材料和失败原因</summary>
     ${r.packs.map(p=>row('<small>'+(p.source==='local'?'自备表':esc(p.source))+' · '+short(p.runnerId)+'</small>',pill('首轮 '+p.selected.firstPass+' / '+p.selected.tasks),'srCheck')).join('')}
     <p>${Object.entries(r.failures).map(([k,v])=>failureNames[k]+' '+v).join('，')}。</p>
     <p>已排除相同原表摘要、重复题目与重复运行编号。自备表的真实来源是否独立仍需确认。</p></details>
    <div class="srActions">${button('receipt','下载 JSON','download')}${button('aggregate','下载汇总报告','download','srPrimary')}</div>
    <small>报告含摘要和配置。查看具体动作时请单独打开对应的验收包。</small>
   </div>`]
 }
 if(!archive)return ['未能完成复核',`<div class="srReceipt">
 ${pill(esc(failureNames[r.group]),'warn')}
 <h3>${esc(r.where)}</h3>
 <p>${esc(r.reason)}</p><p>原工作区和历史记录已保留。请核对版本或重新导出验收包。复核失败不会记为模型答错。</p>
 <div class="srActions">${button('receipt','下载记录','download')}${button('pick:packet','重新选择','upload','srPrimary')}</div></div>`]
 const {reference:ref,calibration:cal,submission:sub}=r.sections
 const observed=sub?sub.mode==='manual'?'手动复核 · 无模型':sub.mode==='mlx'?'本机 MLX':sub.mode==='fixture'?'本机接口测试':'接口记录 · 身份待核实':'未附模型批次'
 return ['验收包复核完成',`<div class="srReceipt">
 ${row(pill('文件一致','good'),'<span>复核期间未请求模型</span>')}
 <h3>${srcName(archive.work)}</h3>
 <p>起始材料已重建。已审查 ${r.files} 个文件，重新运行参考流程并回放每一次尝试。</p>
 <div class="srStats">${paired('参考通过',ref.pass+' / 4')+paired('校准符合',cal.calibrated+' / 5')+paired('回放动作',num(ref.tools+cal.tools+(sub?.tools||0)))}</div>
 <div class="srCheck"><b>模型证据</b>${pill(observed,'warn')}</div>
 ${sub?`<p>首轮通过 ${sub.firstPass} / ${sub.tasks} 题。共执行 ${sub.attempted} / ${sub.planned} 次尝试，记录 ${sub.calls} 次请求。${sub.mode==='manual'?'未提交的题仍计入分母。手动复核记录无法证明执行者身份。':sub.mode==='fixture'?'测试服务不产生真实模型成绩。':'每个响应的模型版本和归属仍需核实。'}</p>`:''}
 <p>文件一致只说明材料可复算。校准含故意做错的案例，实际通过 ${cal.pass} 种。</p>
 <details class="srMeta"><summary>核对起点与待办</summary><p>任务摘要 <code>${r.runnerId}</code></p>
 <p>参考流程${r.inputs.reference==='saved'?'沿用保存的记录':'在打包时运行'}，评分校准${r.inputs.calibration==='saved'?'沿用保存的记录':'在打包时运行'}。</p>
 <ol>${r.pending.map(k=>'<li>'+esc(pendingText[k])+'</li>').join('')}</ol></details>
 <div class="srActions">${button('receipt','下载复核记录','download')}${button('loadVerified','查看逐题结果','next','srPrimary')}</div>
 <small>${archive.work.owner.source.preparation?'如需验证原始 CSV，请载入后使用「材料来源与改动」。':''}复核记录含摘要、分项数量和待办，不保存样本或密钥。关闭后保留当前工作。</small></div>`]
}
export function modalView(s,api,kind,staged){
 const w=s.work,acct=api.connection?.()
 const item=current(s),r=item?.report,t=r?.summary,c=r?.config
 switch(kind){
 case 'map':return mapView(staged)
 case 'previewTable':return previewView(staged)
 case 'verified':return reviewView(staged)
 case 'distance':return ['这条预测是怎么算的？',distanceView(s)]
 case 'neighbor':return ['最近邻证据',probeView(s)]
 case 'help':return ['第一次用批量评测',`<div class="srPrimer">
 <p>用有真实类别的数值表，检查同源泄漏和评测名单变化。仅使用获准的非敏感材料。</p>
 <p><b>1　先看数据</b>点「查看样例的预测表现」看各类错分。返回后运行 4 道参考题，检验能否修正划分。无需模型。</p>
 <p><b>2　看证据</b>选「两项并存」。在「来源与名单」查编号，在「逐条预测」查邻居，在「操作轨迹」核对每一步。</p>
 <p><b>3　换材料</b>点「导入特征表」，原始 CSV 可自己选列。回到设置运行「评分校准」检查正反例。</p>
 <p><b>4　交接任务</b>点「交给另一位执行者」。保留工作区，只给同伴离线操作页。收到 records.json 后导入复算。</p>
 <p><b>5　整包复核</b>从「导出结果」生成验收包。回到设置可单包重算或多包汇总。验收包含答案，请妥善保管。</p>
 <div class="srActions">${!api.demo?sub('lab','只有预测，去实验台','next'):''}${button('close','开始使用','check','srPrimary')}</div></div>`]
 case 'rules':return ['如何判定通过',`<p>每题先独立记录诊断，再提交修正划分和预测。提交后，本机从起点复算。五项都通过才计作成功。</p>
 <ol><li><b>操作回放</b>　动作必须可用，工具返回值及对应产物逐项一致。</li>
 <li><b>起始诊断</b>　按起始评测名单识别同源、缺失与新增，分类和涉及的编号必须吻合。</li>
 <li><b>训练集合</b>　排除与原定评测同源的全部训练行，其他训练行都要保留。</li>
 <li><b>评测名单</b>　按样本 ID 核对集合，不能只比总数。重排不改变集合。</li>
 <li><b>逐条预测</b>　按提交的划分计算欧氏一近邻，距离相同取原训练顺序靠前者。最近邻与分类逐条精确匹配。</li></ol>
 <p>诊断正确但缺少其他交付物记部分完成，诊断错误记失败。未提交不计通过。准确率只在全部通过后展示。文件不一致会被拦截，不计为模型错误。</p>
 <p>环境 ${environment.release} · ${environment.adapter} · ${environment.grader}</p>`]
 case 'input':return ['导入自己的实验',`<p>适用于有真实类别与数值测量的单标签分类实验。只使用获准处理的非敏感数据。训练与评测各至少 2 行，合计至多 5,000 行。</p>
 <label for="srName">实验名称</label><input id="srName" maxlength="120" value="本地分类实验" autocomplete="off">
 <label for="srLicense">材料来源与使用范围</label><input id="srLicense" maxlength="120" value="自备材料，仅本地使用" autocomplete="off">
 <label class="srNoHeader"><input id="srNoHeader" type="checkbox"><span>首行就是数据，文件没有列名</span></label>
 ${fileAction('pick:raw','原始 CSV · 自己选列','支持逗号或分号。没有来源和划分列也能导入。','upload')}
 <details class="srMeta"><summary>标准格式与大小限制</summary>
 ${pre('id,group,split,truth,x1,x2\nA01,C01,train,类别甲,0.5,8.3\nB01,C02,test,类别乙,1.2,7.5')}
 <p>标准表使用 UTF-8 英文逗号 CSV 或 JSON 对象数组。id 是唯一编号，group 是来源组号，split 填 train 或 test，truth 是单一类别。特征依次为 x1、x2 等，JSON 使用 x 数组。test 必须为原定评测名单。</p>
 <p>单表最多 4 MiB。CSV 至多 76 维，JSON 至多 128 维。标准化结构至多 1.4 MB，训练行 × 评测行 × 维数 ≤ 4,000 万。仅在训练集拟合特征变换。</p></details>
 ${!api.demo?sub('lab','已经有模型预测？去实验台核对','next'):''}
 ${pasteBox('features')}<div class="srActions">${sub('template','下载模板','download')}${button('pick:features','标准 CSV 或 JSON','upload')}</div>`]
 case 'open':return ['打开哪个文件？',`<p>文件只在本机读取。请使用直接导出的 ZIP，勿重新压缩。单独复算轨迹时需要匹配的工作区。</p>
 ${fileAction('pick:baseline','打开数据复算包 · ZIP','恢复原表的工作区，重新计算并核对划分、预测和每类表现。','table')}
 ${fileAction('pick:packet','复核验收包 · ZIP','选一份看轨迹，多选可汇总同配置的 2 至 8 份材料。','check')}
 ${fileAction('pick:analysis','复算原表报告 · analysis.json','先打开同包内的 workspace.json。重新检查划分、预测和每类指标。','again')}
 ${fileAction('pick:study','study.json','恢复实验和全部历史批次，逐批离线复算。','upload')}
 ${fileAction('pick:owner','workspace.json','持有者工作区，包含评测真值，可重置和验收。','upload')}
 ${fileAction('pick:runner','runner.json','接收他人出的题，不含评测真值。','upload')}
 ${fileAction('pick:records','records.json','回放执行轨迹，按当前任务逐条核对。','again')}
 ${pasteBox('open')}${sub('input','我有自己的 CSV 或 JSON 特征表','next')}`]
 case 'save':return ['保存工作区',`<p>workspace.json 含原始编号、特征、分组和评测真值。请单独保管。再次打开会还原相同的四道题。</p><p>工作区不含运行记录。如需一起保存历史批次，请在验收结果中选择「导出结果 → 保存整份实验」。</p>${button('owner','下载 workspace.json','download','srPrimary srMain')}`]
 case 'send':return ['分开交接任务与答案',`<p>同伴用浏览器打开一份 HTML 就能完成四题。无需安装，途中可保存进度。两人请使用不同的目录或设备。</p>
 ${fileAction('owner','1　自己保留工作区','workspace.json 含原始材料与评测真值，请勿转发。')}
 ${fileAction('peer','2　给同伴的离线操作页','只交出这份 HTML。含特征、编号、分组及训练标签，不含评测真值。')}
 <p id="srSent" class="srNotice" hidden role="status">请核对下载成功，转交前确认有权分享这些材料。本页不会发送文件。</p>
 ${fileAction('pick:records','3　收回 records.json 复算','在这份工作区逐项验收。换设备请先打开对应的 workspace.json。','again')}
 <details class="srMeta"><summary>命令行或自动执行所用文件</summary>
 ${fileAction('runner','仅给执行者','runner.json · 不含评测真值')}
 ${fileAction('taskzip','完整任务包，仅自己保管','含真值和运行说明，请勿整包发给执行者')}</details>`]
 case 'details':return ['本批运行明细',`<p>${item.imported?'从文件导入。来源按记录声明，回放通过只能说明数据自洽。':'本页发起。'}${esc(modesText[c.mode])} · ${environment.release} · ${environment.grader}</p>
 <p>${c.model?'请求模型 '+esc(c.model)+' · '+esc(c.protocol)+'。回传可识别版本 '+(t.versions.map(esc).join(' / ')||'未提供')+'。请另行核对服务商凭据。':'没有调用模型，不构成模型成绩。'}</p>
 ${c.mode==='manual'?'<p>恢复进度时会重新执行先前操作。耗时和编号取自最后一次执行，不能据此推断答题用时或验证身份。</p>':`<p>每次尝试最多 ${c.budget.calls} 个请求。共记录 ${t.calls} 个请求起点，含重试，不含连接探测。${t.reported} / ${t.replies} 个响应报告用量，合计 ${t.tokens??'未知'}。计费以服务商为准。</p>`}
 ${c.mode==='calibration'?'<p>已按预先写定的 5 种结果检查评分器，符合预期 '+t.calibrated+' / 5。这里的错误由脚本故意构造。</p>':table(['类别','数量'],Object.entries(t.failures).map(([k,v])=>[failureNames[k],v]))}
 <p>通过 ${t.pass}，部分完成 ${t.partial}，失败 ${t.fail}，停止 ${t.stopped}，未执行 ${t.pending}，待验收 ${t.ungraded}。${c.mode==='manual'?'可导出手动操作记录和复核单，不生成训练样本。':'可导出 '+t.training+' 条已验证轨迹。'}</p>
 <p>记录摘要 <code>${r.recordsId}</code></p><p>评分摘要 <code>${r.digest}</code></p>`]
 case 'export':return ['导出本批结果',`<p>明文文件包含编号、分组和预测，只交给获准人员。报告会写明执行方式及未完成的尝试。${c.mode==='manual'?'仅核对操作与结果，不能验证执行者身份。':item.imported?'导入记录的模型身份未经独立证实。':''}</p>
 ${w.owner&&c.mode==='manual'?fileAction('feedback','给同伴的复核单 · HTML','含分项结论和建议。省略样本明细、真值和命中数。'):''}
 ${w.owner?fileAction('study','保存整份实验 · study.json','仅自己保管。含真值与本页全部 '+s.history.length+' 个批次，之后可直接打开。'):''}
 ${fileAction('zip','下载结果包 ZIP','逐题报告、分项 CSV、完整轨迹'+(t.training?'、'+t.training+' 条通过复算的 '+(c.mode==='reference'?'参考示范':'接口记录')+' JSONL':'')+'。')}
 ${fileAction('records','单独保存 records.json','交回持有者复算。包括本批所有尝试，不含评测真值表。')}
 ${fileAction('csv','只下载分项 CSV','用于表格汇总，不能靠此文件回放。')}
 ${w.owner?fileAction('pack','生成验收包 · 含答案','含真值、任务、参考、校准'+(c.mode==='manual'?'和所选手动复核批次。':c.model?'和所选接口批次。':'。本次未选模型批次。')+' 只在本地计算。'):''}
 ${w.owner?fileAction('owner','另存配套工作区','workspace.json · 含真值，供自己重置。'):''}`]
 case 'budget':return ['确认本次调用上限',`<p>${esc(acct.model)} · ${esc(acct.host)} · ${esc(acct.protocol)}</p>
 <div class="srCost">最多 ${4*s.attempts*caps.turns} 次请求</div>
 <p>4 题 × 每题 ${s.attempts} 次 × 每次最多 ${caps.turns} 个请求。每轮含重试与格式纠错，每次输出最多 ${caps.maxOutput} tokens。单个请求 70 秒，每次尝试最长 5 分钟。连接探测另计。</p>
 <p>先在本地复核参考流程，再从相同划分独立运行模型。只发送固定任务指令、汇总数量、历史动作和可选操作。不会发送样本编号、特征、标签、文件名或验收答案。</p>
 <p>${acct.mode==='mlx'?'本机 MLX 推理，无外部接口费用。':acct.mode==='fixture'?'当前连接仅供本机接口测试，不产生真实模型成绩。':'服务商可能计费，中途停止不能撤回已发送的请求。'}</p>
 <div class="srActions">${button('close','取消')}${button('runApi','开始本批运行','play','srPrimary')}</div>`]
 case 'reset':return ['重置到相同起点？',`<p>重新生成并核对所有起始摘要，清空当前工具状态。之前的批次仍能查看。不会调用模型。</p><div class="srActions">${button('close','取消')}${button('doReset','重置并校验','again','srPrimary')}</div>`]
 case 'replace':return ['切换实验材料？',`<p>新材料已通过格式校验。切换后本页会清除先前实验和历史记录。请先保存需要的工作区与结果。</p><div class="srActions">${button('close','保留当前工作')}${button('accept','切换材料','next','srPrimary')}</div>`]
 case 'capacity':return ['保留最近的批次？',`<p>已达到本页记录上限。继续将移除本页中最早保存的一批。需要的结果请先导出，已下载的文件不受影响。</p><div class="srActions">${button('close','先不移除')}${button('forget','移除最早一批','again')}</div>`]
 default:throw Error('页面状态已改变，请返回重试。')
 }
}
function pasteBox(kind){
 return `<details id="srPaste" class="srMeta"><summary>也可以粘贴${kind==='features'?'表格':'文件内容'}</summary>
 <label for="srRaw">${kind==='features'?'CSV 或特征 JSON':'完整的存档、工作区、执行文件或轨迹 JSON'} · 最多 4 MiB</label>
 <textarea id="srRaw" maxlength="4194304" rows="5" autocomplete="off" spellcheck="false" autocapitalize="off"></textarea>
 ${button('paste:'+kind,'读取粘贴内容','check')}</details>`
}
function fileAction(id,name,note,ico='download'){
 return button(id,`<span><b>${name}</b><small>${note}</small></span>${icon(ico,20)}`,'','srFile')
}

function sampleLink(task,id,prefix='',index){
 const key=index??task.pool.findIndex(r=>r.id===id)
 return button('neighbor:'+key,`<span>${prefix}${esc(id)}</span>`,prefix?'eye':'',prefix?'srInspect':'srInspect srCell',prefix?'':`aria-label="${esc(id)} 查看最近邻证据"`)
}
const precision=n=>Number.isFinite(n)?Number(n.toPrecision(6)).toString():'—'
function probeView(s){
 const {report,records}=current(s),g=report.grades[s.selected]
 const task=taskFor(s.work,g.taskId),result=records.runs[s.selected]?.result
 const truth=s.work.keys?.find(k=>k.taskId===g.taskId).truth
 const {target,actual,before,after}=inspectOne(task,result,s.sampleIndex,truth)
 const raw=s.work.owner?.kind==='hydraulic'&&Object.hasOwn(s.cycles,target.group)?s.cycles[target.group]:null
 const cell=(label,item)=>`<div class="srCompare">
   <b>${label}</b>
   ${!item?'<p>没有这条预测</p>':`<strong>${esc(item.row.id)}</strong>
   ${pill(item.sameGroup?'与目标同源':'不同来源',item.sameGroup?'warn':'good')}
   <small>距离 · ${precision(item.distance)}</small>
   <small>类别 · ${esc(item.row.truth)}</small>`}
 </div>`
 const note=before&&after?(before.row.id===after.row.id?'两次最近邻相同。':(before.row.truth===after.row.truth?'最近邻已改变，类别没变。':'最近邻和预测类别均已改变。')):'这一行没有两次可比较预测。'
 const label=s.work.owner?.kind==='hydraulic'
 return `<h3>${esc(target.id)}</h3><p>目标来源 ${esc(target.group)} · 真值 ${actual!==null?esc(actual):'未提供'}</p>
 <div class="srNeighbors">${cell('起始最近邻',before)}${cell('提交最近邻',after)}</div>
 <p><b>${note}</b>${before?.sameGroup?'起始预测引用了同一来源的训练记录。即使命中，也不能当作独立评测。':'距离取各维差值平方和的平方根。'}</p>
 ${raw?`<div id="srProbePlot" data-group="${esc(target.group)}">${channel({...s,detail:true,cycle:raw,channel:s.detailChannel})}</div>
 <p>曲线来自同一个真实周期。A 取前半段均值，B 取后半段均值。图中显示挑战划分，当前题是否使用 A 以实际训练名单为准。</p>`:''}
 <h3>逐维对照${label?' · °C':''}</h3>
 ${table(['特征','目标值','起始邻居','提交邻居'],target.x.map((v,i)=>[
    (label?'TS':'x')+(i+1),precision(v),precision(before?.row.x[i]),precision(after?.row.x[i])]))}
 <p>表中最多显示 6 位有效数字。计算使用完整输入，精确同距时取原训练顺序最靠前的一行。</p>
 <details class="srMeta"><summary>完整精度和并列数量</summary>${pre({target,before,after})}</details>`
}
