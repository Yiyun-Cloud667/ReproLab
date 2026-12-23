// RL-W1 is portable across the local browser and the offline CLI. Never attach answer
// rows, condition names, or the private metadata of a local study to a runner.
import {validateFeatures,validateTask,validateKey,createKey,observedKey,identify,inspect,repair} from '../benchmark-core.js'
import {revision,secretLike} from '../agent/config.js'
import {checkPreparation} from './columns.js'
export const assert=(value,message='材料不完整或格式不符。')=>{if(!value)throw Error(message)}
export const identical=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
export const exact=(obj,keys)=>!!obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k))
export const bytes=v=>new TextEncoder().encode(JSON.stringify(v)).length
export const sizes={rows:1400000,runner:6500000,records:42*1024**2,ops:40000000}
export const modes={clean:'对照组',leak:'同源跨组',swap:'等量换样',both:'两项并存'}
export const environment=Object.freeze({release:revision,adapter:'RL-W1',task:'RL-B1',trajectory:'RL-L1',grader:'RL-S1',prompt:'rl-work/1',
  numeric:'ECMAScript binary64; squared Euclidean 1-NN; ties follow original training order',
  engine:'offline ES modules / Node.js >=24.2.0, optional LangGraph.js 1.8.1'})
const cc='CC BY 4.0 · https://creativecommons.org/licenses/by/4.0/'
export const sources={
 hydraulic:{name:'液压系统冷却状态',dataset:'Condition Monitoring of Hydraulic Systems',number:447,
   author:'N. Helwig, E. Pignanelli & A. Schütze (2015), UCI Machine Learning Repository',license:cc,
   doi:'https://doi.org/10.24432/C5CW21',file:'contest/materials/hydraulic.json',rowsHash:'e586a35f755c2431e19da9731252f9bbc854ddecdc61a9a6f7fb94bb45302e00',
   change:'TS1–4 后 30 秒均值，每第 5 个周期评测。另将每第 50 个周期的前半段放入训练集，构造同源问题。标签为冷却器状态。'},
 iris:{name:'鸢尾花分类',dataset:'Iris',number:53,author:'R. Fisher (1936), UCI Machine Learning Repository',license:cc,
   doi:'https://doi.org/10.24432/C56C76',file:'data/iris-features.json',rowsHash:'5ac1b40c9c58b37d44a45ab64c86798b4d9646c6d076b321636f42bbb952a76f',
   change:'保留 4 维花萼、花瓣测量值。完全相同的特征共用去重组号，每第 4 组评测。组号不代表生物来源。'},
 wine:{name:'葡萄酒类别',dataset:'Wine',number:109,author:'S. Aeberhard & M. Forina (1992), UCI Machine Learning Repository',license:cc,
   doi:'https://doi.org/10.24432/C5PC7J',file:'data/transfer-features.json',rowsHash:'4c22b29393b96a00266a1a1d37b9be55c9b95a30939298f9ec10d32d6f216c05',
   change:'每第 5 行评测。用训练集均值和总体标准差标准化 13 维成分，每行分配独立来源号，供测试对齐。'}
}
export const instructions={
 goal:'检查起始训练和评测的同源组与名单差异。按原定评测名单隔离来源，保留其余训练行，以欧氏 1 近邻复算，输出每条的标签和最近邻。',
 deliver:'records.json，包括按序操作、观察、诊断、前后划分和逐条预测。不得访问验收端。',
 grading:'复算操作与产物、起始诊断、训练集合、评测集合、预测与最近邻。集合等价即可，预测按所交名单顺序逐项精确一致，全部通过才计为成功。准确率不参与通过判定。',
 reset:'重新打开未改动的 runner.json。每次试验从 task.start 开始，清空工具状态与上次回答。'
}
const commonChange='工具另生成对照、同源、等量换样与组合条件。换样时以数值偏移的人工候选代替第 2 个目标，仅用于审计。'
const safeNote=s=>typeof s==='string'&&s.trim()===s&&s.length>0&&s.length<=120&&!/[\p{C}\u2028\u2029]/u.test(s)&&!secretLike(s)
function provenance(kind,meta,rowsHash,rows){
 if(kind==='local'){
   const {name,license}=meta||{}
   assert(safeNote(name)&&safeNote(license),'请填写材料名称和使用范围，各 1 至 120 字，不要包含敏感信息。')
   return Object.hasOwn(meta,'preparation')?{name,license,rowsHash,preparation:checkPreparation(meta.preparation,rows)}:{name,license,rowsHash}
 }
 assert(Object.hasOwn(sources,kind)&&sources[kind].rowsHash===rowsHash,'数据与已登记的公开版本不符。若使用自己的材料，请选择导入特征表。')
 return sources[kind]
}
function publicSource(kind,surrogate=false){
 if(kind==='local')return {name:'自备特征表',license:'仅限提供者授权范围，默认仅本地，未授权转发。',change:(surrogate?'按相同数值特征合并组号，仅可检查重复特征，无法确认真实来源独立。':'')+commonChange}
 const {file,rowsHash,...source}=sources[kind]
 return {...source,change:source.change+commonChange}
}
const bound=(tr,te,dim)=>assert(tr*te*dim<=sizes.ops,'这组数据超出批量评测规模。请按完整来源缩小数据，使训练行 × 评测行 × 特征数不超过 4,000 万。')
const envelope=async body=>({...body,digest:await identify(body)})
export async function checkEnvelope(doc,protocol){
 assert(doc&&doc.protocol===protocol,'文件类型不符，需要 '+protocol+' 格式。')
 const {digest,...body}=doc
 assert(digest===await identify(body),'文件摘要不匹配，内容可能被改动。请使用原始导出文件。')
}
export async function makeWorkspace(data,kind='local',meta={name:'本地实验',license:'仅本地使用'}){
 const counts=validateFeatures(data,{allowOverlap:true})
 bound(counts.train,counts.test,counts.dimensions)
 const rows=data.map(({id,group,split,truth,x})=>({id,group,split,truth,x:[...x]}))
 assert(bytes(rows)<=sizes.rows,'标准化后超过 1.4 MB。请减少行数、特征或编号长度。')
 const source=provenance(kind,meta,await identify(rows),rows)
 const held=new Set(rows.filter(r=>r.split==='test').map(r=>r.group))
 const clean=rows.filter(r=>r.split==='test'||!held.has(r.group))
 const exclusions=rows.length-clean.length
 assert(counts.train-exclusions>=2,'按原定名单排除同源样本后需要至少 2 个训练样本。请检查来源编号或划分。')
 const control=await createKey(clean),swap=await createKey(clean,'swap')
 let leak,both
 if(exclusions){
   leak=await observedKey(rows)
   const task={...swap.task,train:leak.task.train,start:{train:leak.task.start.train,test:swap.task.start.test}}
   assert(!rows.some(r=>r.group===task.pool.at(-1).id),'候选编号与来源冲突。请调整输入的来源编号。')
   const body={task,taskId:await identify(task),mode:'both',truth:leak.truth}
   both={...body,keyVersion:'RL-K1',keyDigest:await identify(body)}
 }else{
   leak=await createKey(clean,'leak')
   both=await createKey(clean,'both')
 }
 const keys=[control,leak,swap,both].sort((a,b)=>a.taskId<b.taskId?-1:1)
 for(const key of keys)await validateKey(key)
 const tasks=keys.map(({task,taskId})=>({taskId,task}))
 // Bind the private answer version without placing labels or answer files on the execution side.
 const verificationId=await identify(keys.map(k=>k.keyDigest))
 const runner=await envelope({protocol:'RL-R1',environment,instructions,kind,source:publicSource(kind,source.preparation?.group===-1),verificationId,tasks})
 assert(bytes(runner)<=sizes.runner,'生成任务包超过 6.5 MB。请缩小材料后再运行。')
 const owner=await envelope({protocol:'RL-W1',environment,kind,source,rows,runnerId:runner.digest,
  conditions:keys.map(k=>({taskId:k.taskId,condition:k.mode,answerId:k.keyDigest})),exclusions})
 return {owner,keys,runner,counts,exclusions}
}
export async function openOwner(owner){
 await checkEnvelope(owner,'RL-W1')
 const built=await makeWorkspace(owner.rows,owner.kind,owner.source)
 assert(identical(built.owner,owner),'输入与版本、来源、重置后的任务或验收摘要不匹配。')
 return built
}
export async function openRunner(runner){
 await checkEnvelope(runner,'RL-R1')
 const {kind,tasks}=runner
 assert(exact(runner,['protocol','environment','instructions','kind','source','verificationId','tasks','digest'])&&
   typeof runner.verificationId==='string'&&/^[0-9a-f]{64}$/.test(runner.verificationId)&&
   identical(environment,runner.environment)&&identical(instructions,runner.instructions)&&
   (kind==='local'||Object.hasOwn(sources,kind))&&(identical(runner.source,publicSource(kind))||(kind==='local'&&identical(runner.source,publicSource(kind,true))))&&
   Array.isArray(tasks)&&tasks.length===4&&bytes(runner)<=sizes.runner,'任务环境、来源、数量或版本不匹配，请使用当前版本导出的执行文件。')
 let prev=''
 for(const item of tasks){
   const {task,taskId}=item
   validateTask(task)
   bound(task.train.length,task.expected.length,task.train[0].x.length)
   assert(exact(item,['task','taskId'])&&taskId>prev&&await identify(task)===taskId,'任务起始状态与编号不一致或存在重复。')
   prev=taskId
 }
 // The owner is required to attest the dataset and grade. A runner cannot prove its provenance alone.
 return {runner,owner:null,keys:null}
}
export function evidence(task){
 const found=inspect(task),allowed=new Set(repair(task).train)
 const removed=task.train.filter(r=>!allowed.has(r.id))
 const targets=new Set(task.expected),byGroup=new Map()
 for(const r of task.pool)if(targets.has(r.id)&&!byGroup.has(r.group))byGroup.set(r.group,r.id)
 return {found,removed:removed.map(r=>({group:r.group,train:r.id,target:byGroup.get(r.group)}))}
}
