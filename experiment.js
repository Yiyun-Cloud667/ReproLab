import {strictJSON,checkTrace,exactNumber} from './integrity.js'
import {parseFile,pack} from './audit.js'
import {validateFeatures,validateTask,validateKey,createKey,identify,execute,inspect,validatePlan,verify} from './benchmark-core.js'

const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const modeNames={clean:'正常对照',leak:'同源跨集',swap:'等量替换',both:'两类问题同时出现'}
const modeHelp={clean:'保持原划分，确认程序不会误报。',leak:'把一条训练样本的来源改成评测来源，样本编号保持不同。',swap:'临时换入一个人工候选。评测条数不变，编号发生变化。',both:'制造一组同源跨集，再用人工候选换掉一个评测 ID。'}
const verdictNames={chain:'三步输入输出相接',diagnosis:'重叠、缺失和新增判断正确',train:'保留且仅保留可用的训练样本',cohort:'评测名单完全恢复',predictions:'每条最近邻和预测均可复算'}
const recommendations={chain:'核对任务编号、步骤顺序和上一步的完整输出。',diagnosis:'重新检查初始划分的来源和评测编号。',train:'移出与原定评测名单同源的训练样本，保留其余训练样本。',cohort:'按原定 ID 补齐漏测，移除新增样本。',predictions:'核对划分、预测顺序、距离、平局选择和最近邻标签。'}
export const featureCSV='id,group,split,truth,x1,x2\r\nA101,CAM0,train,合格,0.1,0.2\r\nA102,CAM2,train,凹痕,1,0.8\r\nA103,CAM6,train,合格,0.2,0.1\r\nA104,CAM6,train,凹痕,0.9,0.6\r\nB201,CAM1,test,合格,0.11,0.1\r\nB203,CAM3,test,合格,0.25,0.2\r\nB202,CAM4,test,凹痕,1.1,0.7\r\nB204,CAM5,test,凹痕,0.27,0.25\r\n'
const numeric=/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i
export function featureTable(src,name,papa,options){
 let data
 if(/\.csv$/i.test(name)){
  const t=parseFile(src,name,'A',papa)
  const header=t.headers
  const needed=['id','group','split','truth']
  const ix=needed.map(h=>header.indexOf(h))
  if(ix.includes(-1))throw Error('特征 CSV 需要 id、group、split、truth 和 x1 等数值特征列。只有预测结果请回实验台检查。')
  const x=header.filter(h=>/^x[1-9]\d*$/.test(h))
  if(!x.length||header.length!==4+x.length)throw Error('特征列请从 x1 开始连续编号。请移除预测值等其他列。')
  const columns=x.map((_,i)=>header.indexOf('x'+(i+1)))
  if(columns.includes(-1))throw Error('特征列须连续编号，例如 x1、x2。')
  data=t.rows.map((row,i)=>{
   const [id,group,split,truth]=ix.map(c=>row[c])
   const x=columns.map(c=>{
    if(!numeric.test(row[c])||!exactNumber(row[c]))throw Error('第 '+(i+1)+' 条的 '+header[c]+' 列需要可准确读取的有限数值，不能留空。')
    return Number(row[c])
   })
   return {id,group,split,truth,x}
  })
 }else{
  data=strictJSON(src,'特征表')
  if(!Array.isArray(data)||!data.every(row=>row&&Object.keys(row).length===5&&['id','group','split','truth','x'].every(k=>Object.hasOwn(row,k))))throw Error('特征 JSON 应是对象数组，每项仅含 id、group、split、truth 和 x 数值数组。')
 }
 validateFeatures(data,options)
 return data
}
export const tabStrip=active=>`<div class="guideTopics taskTabs" role="group" aria-label="任务操作">${['生成任务','执行任务','验收结果','轨迹回放'].map((label,i)=>`<button data-bench-tab="${i}" aria-pressed="${i===active}">${label}</button>`).join('')}</div>`
const brief=id=>esc((id||'').slice(0,14))+'…'
const downloadPair=k=>`<article class="taskTransfer ${k}"><div><span>${k==='task'?'给执行者':'仅验收方保留'}</span>
 <b>${k}.json</b><p>${k==='task'?'训练样本和评测特征，已剔除评测真值。':'含评测真值。请单独保管，勿交给执行者。'}</p></div>
 <button id="bSave${k==='task'?'Task':'Key'}" aria-label="下载${k==='task'?'执行':'验收'}文件 ${k}.json">下载${k==='task'?'执行':'验收'}文件</button></article>`
const fileButton=(what,label,selected,extra='')=>`<button id="bPick${what}" data-bfile="${what}" class="pickBench ${extra}">${selected?'替换'+label:'选择'+label}</button>`
function createPage(s){
 if(s.key&&!s.preparing){
  const key=s.key
  return `<section class="taskCard"><div class="bOverline">RL-B1　·　${modeNames[key.mode]}</div><h3>已生成两份用途不同的文件</h3>
   <p>任务 ${brief(key.taskId)}　原定评测 ${key.task.expected.length} 条。先分别下载两份文件，再让执行者独立运行。</p>
   <div class="taskSplit">${downloadPair('task')}${downloadPair('key')}</div>
   <p class="benchFine">重置可从验收文件恢复同一份初始任务。正式评测请使用隔离环境，本页适合本机试跑和复核。</p>
   <div class="bActions"><button id="bAnother">新建任务</button><button data-breset>重置任务</button><button id="bToRun" class="primary">去执行任务</button></div></section>`
 }
 const rows=s.rows
 const details=rows?validateFeatures(rows):null
 return `<section class="taskCard">
  <h3>用数值特征生成可重置的分类任务</h3>
  <p>从已划分的训练集和评测集出发，检查执行者能否找出问题、恢复原定名单，再按规则做预测。只有预测结果时，请回到实验台。</p>
  <div class="bSource">
   ${rows?`<div class="bOverline">${esc(s.filename)}</div><b>训练 ${details.train} 条　评测 ${details.test} 条　${details.dimensions} 维特征</b>`:'<b>选择一份干净的特征表</b><p>需要真实类别、来源和数值特征。不读取原图或健康记录。</p>'}
   <div class="bActions">${fileButton('Features','特征表',rows,rows?'':'primary')}<button id="bDemo">用合成样例</button><button class="link" id="bTemplate">下载 CSV 模板</button></div>
  </div>
  <details class="benchFormat"><summary>支持哪些字段和文件？</summary>
   <p>CSV 使用 UTF-8 编码和英文逗号，表头必须有 id、group、split、truth，特征列从 x1 开始连续编号。JSON 使用对象数组，特征写在 x 数组。两个例子对应同一条训练记录。</p>
   <pre>id,group,split,truth,x1,x2
A101,CAM0,train,合格,0.1,0.2

[{"id":"A101","group":"CAM0","split":"train",
  "truth":"合格","x":[0.1,0.2]}]</pre>
   <p>4 至 5,000 行，train 和 test 各至少两行且来源互不重叠。文本编号唯一，单个真实类别，有限数值特征。CSV 最多 76 维和 4 MiB，JSON 最多 128 维和 24 MiB。请使用获准处理的非敏感材料。</p>
   <p>预测采用原始特征上的欧氏一近邻。若需标准化，只在训练行拟合变换，再应用于全部样本。不要把答案编码进特征。</p>
  </details>
  <label class="bSelect">任务条件<select id="bMode">${Object.entries(modeNames).map(([key,label])=>`<option value="${key}" ${s.mode===key?'selected':''}>${label}</option>`).join('')}</select></label>
  <p id="bModeHelp">${modeHelp[s.mode]} 原始文件保持不变。</p>
  <div class="bActions">${s.key?'<button id="bPrevious">返回已有任务</button>':''}<button id="bBuild" class="primary" ${rows?'':'disabled'}>生成任务</button></div>
 </section>`
}
function runPage(s){
 const t=s.task,trace=s.trace&&s.trace.taskId===s.id?s.trace:null
 const external=s.strategy==='plan'
 const ok=t&&(!external||s.plan)
 const how={reference:'先诊断，移出同源训练记录，恢复原定评测 ID，再逐条预测。',initial:'只检查，不调整原始划分。可用来验证错误会不会被验收器拦下。',plan:'接收外部程序或人工拟定的诊断与划分。以传入的划分进行预测，不执行外部代码。'}
 return `<section class="taskCard"><h3>只用执行文件跑一次</h3>
   <p>此处只向算法传入 task.json。运行使用确定性欧氏一近邻，不调用 AI 模型。不要上传验收方的答案。</p>
   <div class="bSource"><b>${t?'任务 '+brief(s.id):'收到 task.json？'}</b>
    ${t?`<p>初始训练 ${t.start.train.length} 条　评测 ${t.start.test.length} 条　${t.train[0].x.length} 维特征</p>`:''}
    <div class="bActions">${fileButton('Task','执行文件',t,t?'':'primary')}${!t?'<button data-bench-tab="0">自行生成</button>':''}</div>
   </div>
   ${t?`<label class="bSelect">执行方式<select id="bStrategy"><option value="reference">诊断并修复</option><option value="initial" ${s.strategy==='initial'?'selected':''}>保留原划分</option><option value="plan" ${external?'selected':''}>读取外部方案</option></select></label>
   <p>${how[s.strategy]}</p>
   ${external?`<div class="bActions">${fileButton('Plan','方案',s.plan)}<button class="link" id="bPlanTemplate">下载原划分方案</button></div>
    <p>${s.plan?'已载入 '+esc(s.planName):'需要 JSON 的 findings 和 split 字段，示例保留原始划分。'}</p>`:''}
   <div class="bActions"><button id="bExecute" class="primary" ${ok?'':'disabled'}>运行并记录轨迹</button></div>`:''}
  ${trace?`<div class="bReceipt"><div class="bOverline">已记录 3 步 · ${esc(trace.executor)}</div><h3>已输出 ${trace.steps[2].output.length} 条预测</h3>
    <p>运行结束后仍需验收。可以先回放每步操作，再将 trace.json 交回验收方。</p>
    <div class="bActions"><button id="bSaveTrace">下载轨迹</button><button id="bShowTrace">回放</button><button class="primary" id="bToGrade">去验收</button></div></div>`:''}
 </section>`
}
const expectedText=f=>`重叠来源 ${f.overlap.length} 组，缺失 ${f.missing.length} 个 ID，新增 ${f.extra.length} 个 ID。`
// Materialize the exact scored rows only after all five independent checks pass.
export function acceptedTask(key,trace,grade){
 if(!grade?.pass||!grade.score||grade.taskId!==key.taskId||trace.taskId!==grade.taskId)throw Error('请先验收这份轨迹，通过后可查证逐条预测。')
 const train=new Map(key.task.train.map(r=>[r.id,r]))
 const pool=new Map(key.task.pool.map(r=>[r.id,r]))
 const truth=new Map(key.truth.map(r=>[r.id,r.truth]))
 const training=trace.steps[1].output.train.map(id=>[id,train.get(id).group,'train',train.get(id).truth,''])
 const test=trace.steps[2].output.map(({id,pred})=>[id,pool.get(id).group,'test',truth.get(id),pred])
 const planned=key.task.expected.map(id=>[id,pool.get(id).group,truth.get(id)])
 const A={headers:['id','group','split','truth','pred'],map:{id:0,group:1,split:2,truth:3,pred:4},rows:[...training,...test]}
 const R={headers:['id','group','truth'],map:{id:0,group:1,truth:2},rows:planned}
 return pack({A,R})
}
function resultCard(r){
 const score=r.score
 return `<div class="bReceipt ${r.pass?'passed':'refused'}" id="bResult" role="status" tabindex="-1">
  <div class="bOverline">五项检查通过 ${Object.values(r.checks).filter(Boolean).length} / 5</div>
  <h3>${score?'验收通过 · 命中 '+score.hits+' / '+score.total+'（'+(score.accuracy*100).toFixed(2)+'%）':'未通过 · 不计入准确率'}</h3>
  <p>从原始材料计算出的初始问题为${expectedText(r.expectedFindings)}</p>
  <ul class="bChecks">${Object.entries(r.checks).map(([key,yes])=>`<li data-check="${key}"><span class="${yes?'yes':'no'}">${yes?'通过':'失败'}</span><div>${verdictNames[key]}${yes?'':`<p>${recommendations[key]}</p>`}</div></li>`).join('')}</ul>
  <p>${r.keyIntegrity==='legacy-unchecked'?'此为旧版验收文件，未附真值摘要。':''}验收只核对轨迹与材料能否对应，不证明作者身份或模型调用。</p>
  <details class="benchDigest"><summary>核对任务和轨迹摘要</summary><p>任务编号和文件内容摘要用于配对，不是身份签名。按 JSON 解析后以原键顺序紧凑序列化，再计算 SHA-256。</p>
   <dl><dt>任务</dt><dd><code>${r.taskId}</code></dd><dt>轨迹</dt><dd><code>${r.traceDigest}</code></dd><dt>预测</dt><dd><code>${r.predictionDigest||'无有效输出'}</code></dd></dl></details>
  <div class="bActions">${score?'<button id="bInspect" class="primary">查证逐条预测</button>':''}<button id="bSaveResult">下载验收结果</button><button data-breset>重置并再试</button></div>
 </div>`
}
function gradePage(s){
 if(s.result)return `<section class="taskCard resultOnly">
  <div class="bOverline">任务 ${brief(s.key.taskId)}　·　${esc(s.candidate.executor)}</div>
  ${resultCard(s.result)}
  <button class="link" id="bGradeAgain">改用另一份轨迹或验收文件</button>
 </section>`
 const match=s.key&&s.candidate&&s.key.taskId===s.candidate.taskId
 const ready=!!(s.key&&s.candidate)
 return `<section class="taskCard"><h3>用保留的真值验收执行轨迹</h3>
   <p>选择同一任务的 key.json 和 trace.json。五项全部通过后，才核对预测和真值。不会因分数升高或降低判失败。</p>
   <div class="taskSplit">${[['Key','验收文件',s.key],['Trace','轨迹',s.candidate]].map(([k,label,file])=>`<article class="taskTransfer"><div>
   <span>${k==='Key'?'仅验收方持有':'执行者交回'}</span><b>${k.toLowerCase()}.json</b><p>${file?'任务 '+brief(file.taskId):'等待选择'}</p></div>${fileButton(k,label,file)}</article>`).join('')}</div>
   ${ready&&!match?'<p class="bReject">两份文件的任务编号不一致，请换成同一任务的材料。</p>':''}
   <div class="bActions">${s.key?'<button data-breset>从验收文件重置</button>':''}<button class="primary" id="bVerify" ${match?'':'disabled'}>运行验收</button></div>

 </section>`
}


function initial(){
 return {step:3,mode:'clean',rows:null,key:null,task:null,strategy:'reference',trace:null,candidate:null,result:null,plan:null,preparing:false}
}
async function readFile(f,kind){
 const input=kind==='Features'
 const limit=input?(/\.csv$/i.test(f.name)?4:24):48
 if(!f||f.size>limit*1024*1024)throw Error('此处文件上限为 '+limit+' MiB。')
 if(input?!/\.(csv|json)$/i.test(f.name):!/\.json$/i.test(f.name))throw Error(input?'请选择 .csv 或 .json 特征文件。':'请选择 .json 文件。')
 let raw
 try{raw=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer())}
 catch{throw Error('文件无法读取。请使用 UTF-8 编码。')}
 return input?featureTable(raw,f.name,window.Papa):strictJSON(raw,'任务材料')
}
export function createExperiments({drawer,pop,download,playback,setViewer,openResult}){
 const panel=drawer.querySelector('#drawerBody')
 let s=initial(),revision=0,busy=false
 const control=id=>panel.querySelector('#'+id)
 const output=(name,data)=>download(name,JSON.stringify(data,null,2)+'\n')
 const replace=(unsaved,thing)=>!unsaved||window.confirm('当前'+thing+'尚未下载，替换后只能重新生成。确认替换吗？')
 const busyText=text=>{if(control('bLive'))control('bLive').textContent=text}
 function paint(focusId=''){
  if(s.step===3){playback();return}
  const info=['生成','执行','验收'][s.step]
  const body=[createPage,runPage,gradePage][s.step](s)
  const clearable=s.rows||s.key||s.task||s.candidate
  pop('任务与回放',tabStrip(s.step)+`<div class="taskView" role="region" aria-label="${info}任务">
   <p id="bLive" role="status" aria-live="polite"></p><div id="bAlert" role="alert" hidden></div>
   ${body}
   <div class="bFooter"><span>仅当前页内存保留，关闭面板后可继续。离开页面前请下载文件。</span>${clearable?'<button id="bDiscard" class="link">清空任务</button>':''}</div>
   <input id="bInput" type="file" hidden>
  </div>`)
  if(focusId){
   const el=control(focusId)
   el?.focus({preventScroll:true})
   if(focusId!=='bResult')el?.scrollIntoView({block:'nearest'})
  }
 }
 const open=(step=s.step)=>{
  if(busy)return
  s.step=step
  paint()
  panel.querySelector('[data-bench-tab="'+step+'"]')?.focus({preventScroll:true})
 }
 function setTask(task,id){
  setViewer(null)
  Object.assign(s,{task,id,strategy:'reference',plan:null,planName:null,trace:null,candidate:null,result:null,unsavedTrace:false})
 }
 function ready(data,name,mode){
  Object.assign(s,{rows:data,filename:name,mode,step:0,preparing:true})
  paint('bMode')
 }
 function showError(err){
  const target=control('bAlert')
  if(!target)return
  target.hidden=false
  target.textContent=err.message
  target.scrollIntoView({block:'nearest'})
 }
 async function work(message,fn){
  if(busy)return
  const rev=++revision
  busy=true
  const still=()=>{
   if(rev!==revision||!drawer.open||!control('bLive'))throw new DOMException('已取消','AbortError')
  }
  const progress=async(i,n)=>{
   still()
   busyText('正在计算 '+i+' / '+n+'，关闭面板可取消。')
   await new Promise(resolve=>setTimeout(resolve,0))
   still()
  }
  try{
   const error=control('bAlert')
   if(error)error.hidden=true
   panel.setAttribute('aria-busy','true')
   busyText(message)
   await new Promise(resolve=>setTimeout(resolve,0))
   still()
   await fn(still,progress)
  }catch(err){if(err.name!=='AbortError'&&rev===revision)showError(err)}
  finally{
   if(rev===revision){
    busy=false
    panel.removeAttribute('aria-busy')
    busyText('')
   }
  }
 }
 const showStep=step=>{s.step=step;paint();panel.querySelector('[data-bench-tab="'+step+'"]')?.focus({preventScroll:true})}
 panel.addEventListener('change',event=>{
  const el=event.target
  if(busy)return
  if(el.id==='bMode'){
   s.mode=el.value
   control('bModeHelp').textContent=modeHelp[s.mode]+' 原始文件保持不变。'
  }
  if(el.id==='bStrategy'){
   s.strategy=el.value
   paint('bStrategy')
  }
  if(el.id!=='bInput'||!el.files?.length)return
  const f=el.files[0],kind=el.dataset.kind
  el.value=''
  work('正在本机读取文件…',async still=>{
   const v=await readFile(f,kind)
   still()
   if(kind==='Features')ready(v,f.name,'clean')
   if(kind==='Task'){
    validateTask(v)
    const id=await identify(v)
    still()
    if(!replace(s.unsavedTrace,'轨迹'))return
    setTask(v,id)
    paint('bStrategy')
   }
   if(kind==='Key'){
    await validateKey(v);still()
    if(!replace(s.unsavedKey,'验收文件'))return
    Object.assign(s,{key:v,rows:null,filename:'',unsavedKey:false,result:null,preparing:false})
    paint('bPickTrace')
   }
   if(kind==='Plan'){
    validatePlan(s.task,v)
    s.plan=v;s.planName=f.name;paint('bExecute')
   }
   if(kind==='Trace'){
    if(!/^[a-f0-9]{64}$/.test(v?.taskId)||!Array.isArray(v?.steps)||v.steps.length!==3||typeof v.executor!=='string'||typeof v.runtime!=='string')throw Error('请选择 RL-B1 的三步执行轨迹 trace.json。')
    try{setViewer(checkTrace(v))}catch{ /* The verifier can diagnose broken step continuity. */ }
    s.candidate=v;s.result=null;paint(s.key?'bVerify':'bPickKey')
   }
  })
 })
 panel.addEventListener('click',event=>{
  const b=event.target.closest('button')
  if(!b||busy)return
  if(b.dataset.benchTab!==undefined){
   const value=Number(b.dataset.benchTab)
   if(b.matches('[aria-pressed=true]'))return
   showStep(value);return
  }
  if(b.dataset.bfile){
   const el=control('bInput')
   el.dataset.kind=b.dataset.bfile
   el.accept=el.dataset.kind==='Features'?'.json,.csv':'.json'
   el.click()
   return
  }
  if(b.hasAttribute('data-breset')){
   work('复核验收文件并重置…',async still=>{
    const key=await validateKey(s.key);still()
    if(!replace(s.unsavedTrace,'执行轨迹'))return
    setTask(key.task,key.taskId)
    output('task.json',key.task)
    showStep(1)
    busyText('任务已重置')
    const note=document.createElement('p')
    note.className='bSuccess'
    note.textContent='已恢复同一任务的初始划分并下载 task.json，可以重新执行。'
    control('bLive').after(note)
   })
   return
  }
  try{
   switch(b.id){
    case 'bTemplate':download('ReproLab-特征模板.csv','\uFEFF'+featureCSV,'text/csv;charset=utf-8');break
    case 'bDemo':ready(featureTable(featureCSV,'sample.csv',window.Papa),'合成质检 · 示例数据','both');break
    case 'bPrevious':s.preparing=false;paint();break
    case 'bAnother':s.preparing=true;paint();break
    case 'bBuild':
     work('正在分离执行材料和评测真值…',async still=>{
      const key=await createKey(s.rows,s.mode)
      still()
      if(!replace(s.unsavedKey||s.unsavedTrace,'任务材料'))return
      Object.assign(s,{key,preparing:false,unsavedKey:true})
      setTask(key.task,key.taskId)
      paint('bSaveTask')
     })
     break
    case 'bSaveTask':output('task.json',s.key.task);break
    case 'bSaveKey':output('key.json',s.key);s.unsavedKey=false;break
    case 'bToRun':
     if(s.id!==s.key.taskId){
      if(!replace(s.unsavedTrace,'轨迹'))break
      setTask(s.key.task,s.key.taskId)
     }
     showStep(1)
     break
    case 'bSaveTrace':output('trace.json',s.trace);s.unsavedTrace=false;break
    case 'bInspect':openResult(acceptedTask(s.key,s.candidate,s.result),s.result);break
    case 'bSaveResult':output('grade.json',s.result);break
    case 'bShowTrace':s.step=3;playback(checkTrace(s.trace));break
    case 'bToGrade':s.candidate=s.trace;s.result=null;showStep(2);break
    case 'bPlanTemplate':output('plan.json',{findings:inspect(s.task),split:s.task.start});break
    case 'bExecute':
     if(!replace(s.unsavedTrace,'轨迹'))break
     work('正在本机执行三步参考流程…',async(still,progress)=>{
      const plan=s.strategy==='initial'?{findings:inspect(s.task),split:s.task.start}:s.strategy==='plan'?s.plan:null
      const executor='web/'+({initial:'unchanged',plan:'external-plan',reference:'reference'})[s.strategy]
      const result=await execute(s.task,plan,{executor,progress});still()
      setViewer(result)
      Object.assign(s,{trace:result,unsavedTrace:true,candidate:result,result:null})
      paint('bToGrade')
     })
     break
    case 'bGradeAgain':s.result=null;paint('bPickTrace');break
    case 'bVerify':
     work('正在独立复算…',async(still,progress)=>{
      const result=await verify(s.key,s.candidate,progress)
      still()
      s.result=result
      paint('bResult')
     })
     break
    case 'bDiscard':
     if(window.confirm('清空任务面板中的材料、轨迹和验收结果？已下载的文件与实验台表格会保留。')){
      setViewer(null);s=initial();showStep(0)
     }
     break
   }
  }catch(err){showError(err)}
 })
 drawer.addEventListener('close',()=>{
  if(drawer.open)return
  revision++;busy=false
  panel.removeAttribute('aria-busy')
 })
 window.addEventListener('beforeunload',e=>{if(s.unsavedKey||s.unsavedTrace){e.preventDefault();e.returnValue=true}})
 return {open,
  forAgent:()=>!busy&&s.task?{task:s.task,key:s.key?.taskId===s.id?s.key:null}:null,
  saved(t){if(s.trace===t)s.unsavedTrace=false},resume:()=>open(s.step),receive(t){s.candidate=t;s.result=null;open(2)}}
}

