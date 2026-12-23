// Standalone execution document. No network adapter, stored answers or access to owner files.
import {session} from './session.js'
import {strictJSON} from '../../integrity.js'
import {inspect} from '../../benchmark-core.js'
import {ticks,names} from '../machine.js'
import {identical,assert} from '../workspace.js'

const el=id=>document.getElementById(id)
const body=el('body'),alert=el('alert'),note=el('note')
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const num=n=>n.toLocaleString('en-US')
const short=s=>esc(s.slice(0,10))
const btn=(action,label,cls='')=>`<button data-action="${action}" class="${cls}" type="button">${label}</button>`
const probes=['inspect_groups','compare_ids','target_sources','predict_initial']
const labels={diagnosis:{clean:'两项都正常',leak:'仅同源跨组',swap:'仅名单变化',both:'两项并存'},training:{initial:'保留原训练集',exclude_target_groups:'移出与原定目标同源的训练记录'},tests:{initial:'保留当前名单',target:'按原定名单重建',reconcile_ids:'去掉新增，再补回缺失'}}
const say=(text,isBad=false)=>{
 note.hidden=alert.hidden=true
 if(!text)return
 const dest=isBad?alert:note
 dest.textContent=text;dest.hidden=false
 if(isBad)dest.focus()
}
let state,runner,working=false,dirty=false,beginning=true,changing=false
const errText=e=>e instanceof TypeError?'格式不对，请使用本批页面保存的进度。':e.message
const actName=t=>names[t]||t
function download(name,obj){
 const el=document.createElement('a')
 el.href=URL.createObjectURL(new Blob([JSON.stringify(obj)+'\n'],{type:'application/json'}))
 el.download=name
 document.body.append(el);el.click();el.remove()
 setTimeout(()=>URL.revokeObjectURL(el.href),30000)
}
function actionDescription(action,obs){
 switch(action.tool){
 case 'inspect_groups':return obs.initialOverlap+' 个来源重叠'
 case 'compare_ids':return '缺 '+obs.missing+' 条，新增 '+obs.extra+' 条'
 case 'target_sources':return obs.targetGroupOverlap+' 个来源与原定目标重叠'
 case 'predict_initial':case 'predict':return num(obs.predictions)+' 条预测，'+num(obs.distinctNeighbors)+' 个邻居'
 case 'preview':return '移出 '+obs.removed+' 条，缺 '+obs.missing+' 条，新增 '+obs.extra+' 条，仍与目标同源 '+obs.targetGroupConflicts+' 条'
 case 'compare_outputs':return '对齐 '+obs.shared+' 条，改判 '+obs.changed+' 条，最近邻改变 '+obs.neighborChanged+' 条'
 default:return '已记录'
 }
}
const idList=(label,arr)=>arr.length?`<p>${label}　<code>${arr.slice(0,6).map(esc).join('、')}${arr.length>6?' …':''}</code></p>`:''
function fact(t,ev){
 const found=inspect(t)
 const observed=tool=>ev.find(e=>e.action.tool===tool)?.observation
 const train=observed('inspect_groups'),ids=observed('compare_ids'),targets=observed('target_sources'),pred=observed('predict_initial')
 const cell=(name,value)=>`<div><span>${name}</span><strong>${value??'待查'}</strong></div>`
 let detail=''
 if(train&&found.overlap.length){
   const group=found.overlap[0],start=new Set(t.start.test)
   detail=`<p>训练 <code>${esc(t.train.find(x=>x.group===group).id)}</code> 与评测 <code>${esc(t.pool.find(x=>start.has(x.id)&&x.group===group).id)}</code> 的来源同为 <code>${esc(group)}</code>。</p>`
 }
 if(ids)detail+=idList('缺少',found.missing)+idList('新增',found.extra)
 return `<section class="evidence"><h2>起始证据</h2><div class="grid">${cell('同源组',train?.initialOverlap)}${cell('缺少 / 新增',ids?ids.missing+' / '+ids.extra:null)}${cell('与原定目标同源',targets?.targetGroupOverlap)}${cell('初始预测',pred?.predictions)}</div>${detail}
 <details><summary>查看原始编号和分组</summary><p>训练 ${num(t.train.length)} 条　评测 ${num(t.start.test.length)} 条　原定 ${num(t.expected.length)} 条</p>
 <label for="find">按样本或组号检索，最多列出 20 行</label><input id="find" maxlength="256" type="search" placeholder="输入编号" autocomplete="off"><div id="rows"></div></details></section>`
}
function filter(value=''){
 const t=state.current.task,actual=new Set(t.start.test),expected=new Set(t.expected)
 const q=value.trim().toLowerCase()
 const rows=[...t.pool,...t.train].filter(x=>x.id.toLowerCase().includes(q)||x.group.toLowerCase().includes(q))
 el('rows').innerHTML=`<p>匹配 ${rows.length} 条</p><table><thead><tr><th>样本</th><th>组号</th><th>起始</th><th>目标</th></tr></thead><tbody>${rows.slice(0,20).map(x=>`<tr><td>${esc(x.id)}</td><td>${esc(x.group)}</td><td>${actual.has(x.id)?'评测':Object.hasOwn(x,'truth')?'训练':'候选'}</td><td>${expected.has(x.id)?'是':'否'}</td></tr>`).join('')}</tbody></table>`
}
function log(ev){
 if(!ev.length)return ''
 return `<details class="log"><summary>工具记录 · ${ev.length} 步</summary>${ev.map((e,i)=>`<details><summary>${i+1}　${actName(e.action.tool)}</summary><pre>${esc(JSON.stringify({input:e.action,output:e.observation},null,2))}</pre></details>`).join('')}</details>`
}
const row=(k,v)=>`<div class="line"><span>${k}</span><b>${v}</b></div>`
const choices=(key,title,pick)=>`<fieldset><legend>${title}</legend><div class="options">${Object.entries(labels[key]).map(([v,s])=>`<label><input type="radio" name="${key}" value="${v}" ${pick===v?'checked':''}><span>${s}</span></label>`).join('')}</div></fieldset>`
function plan(available,ev){
 const find=key=>ev.findLast(e=>e.action.tool===key)
 const prior=find('preview'),submitted=find('compare_outputs')
 const allowed=k=>available.some(c=>c.tool===k)
 if(allowed('submit'))return `<h2>检查预测变化</h2><p>${actionDescription(submitted.action,submitted.observation)}。未收到评测真值，无法判断命中率。</p>
 ${row('我的判断',labels.diagnosis[prior.action.diagnosis])+row('训练集',labels.training[prior.action.training])+row('评测名单',labels.tests[prior.action.tests])}
 <p>提交后进入下一题，不能单独更改这道题。</p>${btn('submit',state.completed<3?'提交并继续':'提交最后一题','primary wide')}`
 if(allowed('compare_outputs'))return `<h2>已按试排方案重算</h2><p>${actionDescription(find('predict').action,find('predict').observation)}。下一步按编号对齐两次结果，检查共有记录里的变化。</p>${btn('compare_outputs','对齐两次预测','primary wide')}`
 if(!prior||changing){
   const p=prior?.action
   return `<h2>判断起始问题</h2><p>判断看起始名单，修正看原定名单。训练与评测即使编号不同，来自同一组也会泄漏。</p><form id="decision">
   ${choices('diagnosis','起始评测发生了什么？',p?.diagnosis)}
   ${choices('training','如何处理训练记录？',p?.training)}
   ${choices('tests','使用哪份评测名单？',p?.tests)}
   <button class="primary wide" type="submit">试排划分</button>${p?btn('back','返回上次试排','plain wide'):''}</form>`
 }
 const a=prior.action,o=prior.observation,warn=o.overlap||o.missing||o.extra||o.targetGroupConflicts
 return `<h2>试排后的划分</h2><p>初判为「${labels.diagnosis[a.diagnosis]}」。本次移出 ${o.removed} 条训练记录。</p>
 ${row('训练 / 评测',num(o.train)+' / '+num(o.test))+row('同源组',o.overlap)+row('缺少 / 新增',o.missing+' / '+o.extra)+row('与目标同源的训练记录',o.targetGroupConflicts+' 条')}
 <p class="${warn?'warn':'ok'}">${warn?'计划中仍有冲突。可以修改方案，也能按当前划分继续。':'划分检查未发现冲突。起始诊断和预测由持有者另行验收。'}</p>
 ${btn('predict','按这份划分重新预测','primary wide')}${allowed('preview')?btn('adjust','修改方案','wide'):''}${btn('report_only','只交诊断，不重算','plain wide')}`
}
function display(focus=false){
 const n=state.completed,cur=state.current,events=cur?.events.slice(1)||[]
 const title=beginning?'独立复核一份实验':cur?'第 '+(n+1)+' 题':'已完成 4 道题'
 const progress=state.steps
 const bar=`<div class="heading"><h1 id="title" tabindex="-1">${title}</h1><span>${n} / 4 已提交</span></div><div class="track">${[0,1,2,3].map(i=>`<span class="${i<n?'done':i===n?'now':''}"></span>`).join('')}</div>`
 const resume=btn('resume','载入进度','plain')
 const save=btn('save','保存进度','plain')
 if(beginning){
  body.innerHTML=bar+`<section class="intro"><h2>${esc(runner.source.name)}</h2>
  <p>检查四份划分，找出训练与评测中同源的样本，核对评测编号。每题独立，检查顺序和修正方式由你决定。</p>
  <div class="guide">${[['取证','检查分组和编号，运行初始预测。'],['试排','选择诊断和保留范围，查看划分还剩哪些冲突。'],['交回','重算并逐题提交，最后把 records.json 交回出题人。']].map(([a,b],i)=>`<div><b>${i+1}</b><p><strong>${a}</strong>${b}</p></div>`).join('')}</div>
  <p>评测真值不在这份文件中。中途离开可保存进度。所有计算都在此页完成。</p>
  ${runner.kind==='local'||runner.kind==='iris'||runner.kind==='wine'?'<p class="scope">同源检查以提供的组号为准。仅按行号或相同特征分组时，无法证明真实来源相互独立。</p>':''}
  <div class="actions">${btn('start','开始第一题','primary')}${resume}</div></section>`
 }else if(!cur){
  body.innerHTML=bar+`<section class="intro"><h2>交给出题人复算</h2><p>四道题共 ${state.count} 个工具步骤。此页已完成执行，未进行评分。提交记录包括本批操作、划分、编号、逐条预测和耗时。</p>${progress.map((s,i)=>row('第 '+(i+1)+' 题　'+short(runner.tasks[i].taskId),s+' 步')).join('')}<p>下载后将 records.json 单独交给持有者，在原工作区选择「导入轨迹复算」。页面不会自动发送文件。</p>
  <div class="actions">${btn('export','下载 records.json','primary')}${save}</div></section>`
 }else{
  const actions=cur.m.choices(),left=actions.filter(a=>probes.includes(a.tool))
  const tasks=left.length?`<h2>先查哪一项？</h2><p>四个工具都需要运行，顺序自选。预测使用欧氏距离最近的训练样本。完成后根据结果试排。</p><div class="probes">${probes.map(tool=>{
    const hit=events.find(e=>e.action.tool===tool)
    return hit?`<div><b>${names[tool]}</b><span>${actionDescription(hit.action,hit.observation)}</span></div>`:btn(tool,names[tool]+'<span aria-hidden="true">＋</span>')
  }).join('')}</div>${left.length>1?btn('sequence',events.length?'依次完成剩余检查':'按上面顺序执行四项','primary wide'):''}`:plan(actions,events)
  body.innerHTML=bar+`<div class="desk"><div>${fact(cur.task,events)}${log(events)}</div><section id="task">${tasks}</section></div>
   <div class="foot">${save+resume+btn('restart','重做本题','plain')}${n?btn('partial','交回已提交的 '+n+' 题','plain'):''}</div>`
  filter()
 }
 if(focus)el('title').focus()
}
async function run(fn){
 if(working)return
 working=true;say('')
 const timer=setTimeout(()=>{el('busy').hidden=false;body.inert=true},220)
 try{await fn()}catch(e){say(errText(e),true)}finally{clearTimeout(timer);el('busy').hidden=true;body.inert=false;working=false}
}
async function advance(action){
 const before=state.completed
 await state.step(action)
 changing=false;dirty=true;display(before!==state.completed)
 if(before!==state.completed){scrollTo(0,0);say('已提交第 '+state.completed+' 题。')}
 else if(!state.current.m.choices().some(a=>probes.includes(a.tool))){
    const t=el('task')
    t.tabIndex=-1;t.focus({preventScroll:true})
    if(matchMedia('(max-width:760px)').matches)(probes.includes(action.tool)?document.querySelector('.evidence'):t).scrollIntoView({block:'start'})
 }
}
async function click(k){
 if(!state)return
 if(k==='start'){beginning=false;display(true);return}
 if(k==='resume'){el('file').value='';el('file').click();return}
 if(k==='save'){
   download('progress-'+runner.digest.slice(0,10)+'.json',await state.checkpointFile())
   dirty=false;say('进度保存了已执行的操作。请确认下载成功，尚未试排的选项不会保留。');return
 }
 if(k==='export'||k==='partial'){
   if(k==='partial'&&!confirm('只导出已提交的题。当前题及剩余题将记为未执行，仍计入 4 题。继续吗？'))return
   download('records.json',await state.records())
   if(!state.current)dirty=false
   say('请确认 records.json 下载成功。文件仅保存在本机。');return
 }
 if(k==='restart'){
   if(!confirm('清除本题未提交的操作并从相同起点重做？其他已交题目保留。'))return
   state.restart();changing=false;display(true);dirty=true;say('已恢复本题起始划分。');return
 }
 if(k==='adjust'||k==='back'){
   changing=k==='adjust';display();el('task').scrollIntoView({block:'nearest'});return
 }
 if(k==='sequence'){
   const remaining=state.current.m.choices().filter(a=>probes.includes(a.tool))
   for(const action of remaining){await ticks();await advance(action)}
   return
 }
 if(k==='report_only'&&!confirm('只交诊断将缺少划分和预测，最多只能部分完成。仍要提交吗？'))return
 await advance({tool:k})
}
body.addEventListener('click',e=>{
 const b=e.target.closest('[data-action]')
 if(b)run(()=>click(b.dataset.action))
})
body.addEventListener('input',e=>{if(e.target.id==='find')filter(e.target.value);else dirty=true})
body.addEventListener('submit',e=>{
 e.preventDefault()
 run(async()=>{
 const f=new FormData(e.target)
 const action={tool:'preview',diagnosis:f.get('diagnosis'),training:f.get('training'),tests:f.get('tests')}
 assert(action.diagnosis&&action.training&&action.tests,'请选好起始问题、训练记录和评测名单三项。')
 assert(state.current.m.choices().some(a=>identical(a,action)),'已经试过这个组合。请换一个方案或返回上次试排。')
 await advance(action)
 })
})
el('file').addEventListener('change',e=>run(async()=>{
 const file=e.target.files[0]
 if(!file)return
 assert(file.size>0&&file.size<128*1024,'不是本页保存的进度。原操作已保留。')
 const candidate=await session(runner,strictJSON(await file.text()),ticks)
 if(dirty&&!confirm('已核对进度。载入将替换本页操作，是否继续？'))return
 state=candidate;dirty=false;changing=beginning=false;display(true)
 say('进度已逐步重放，生成了新的运行编号和时间，原始选择保持不变。')
}))
window.addEventListener('beforeunload',e=>{if(dirty||working){e.preventDefault();e.returnValue=true}})
run(async()=>{
 runner=strictJSON(el('taskData').textContent)
 state=await session(runner,null,ticks)
 el('batch').textContent='任务 '+short(runner.digest)
 el('meta').textContent=[runner.source.author,runner.source.doi,runner.source.license,runner.source.change].filter(Boolean).join('\n')
 display()
})
