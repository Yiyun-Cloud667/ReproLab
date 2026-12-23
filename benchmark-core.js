import {suspiciousValue,suspectID,traceShape} from './integrity.js'
// One deterministic protocol for browser, Node and the optional LangGraph.js executor.
// A task has no target labels. Only the owner should hold the matching answer file.
const objective='Audit initial split. Remove all train rows sharing a target group, keep the other training rows, restore exactly the target IDs. Predict by Euclidean 1-NN, ties by supplied training order.'
const modes=['clean','leak','swap','both']
const assert=(condition,message)=>{if(!condition)throw Error(message)}
const str=v=>typeof v==='string'&&v.length>0&&v===v.trim()&&v.length<=256&&!/[\u0000-\u001f\u007f\ud800-\udfff]/u.test(v)
const exact=(object,keys)=>object&&typeof object==='object'&&!Array.isArray(object)&&Object.keys(object).length===keys.length&&keys.every(k=>Object.hasOwn(object,k))
const same=(a,b)=>{
 if(a===b)return true
 if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false
 const keys=Object.keys(a)
 return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]))
}
const unique=a=>new Set(a).size===a.length
const equalSet=(a,b)=>{
 if(!Array.isArray(a)||a.length!==b.length||!unique(a))return false
 const set=new Set(a)
 return b.every(id=>set.has(id))
}
const index=a=>new Map(a.map(r=>[r.id,r]))
const ids=a=>a.map(r=>r.id)
const vector=(x,d)=>Array.isArray(x)&&x.length>0&&x.length<=128&&x.length===d&&x.every(v=>Number.isFinite(v)&&Math.abs(v)<=Number.MAX_SAFE_INTEGER)
const stringList=(a,n=5001)=>Array.isArray(a)&&a.length<=n&&a.every(str)
export async function identify(value){
 const api=globalThis.crypto?.subtle
 assert(api,'当前浏览器不提供任务摘要功能。请使用本机浏览器打开离线文件、localhost 或 HTTPS 页面。')
 const bytes=new TextEncoder().encode(JSON.stringify(value))
 return Array.from(new Uint8Array(await api.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('')
}
export function validateFeatures(data,{allowOverlap=false}={}){
 assert(Array.isArray(data)&&data.length>=4&&data.length<=5000,'请提供 4 到 5,000 条带特征的样本。')
 const dim=data[0]?.x?.length
 const seen=new Set(),train=new Set(),test=new Set()
 let count=0
 data.forEach((r,i)=>{
  const msg='第 '+(i+1)+' 条数据'
  assert(exact(r,['id','group','split','truth','x'])&&str(r.id)&&str(r.group)&&str(r.truth),msg+'只能含 id、group、split、truth、x，其中 id、group、truth 须为 1 到 256 字符的非空文本。')
  assert(!suspectID(r.id)&&!suspectID(r.group),msg+'的编号疑似空值标记或含不可见字符。请核对样本和来源。')
  assert(!suspiciousValue(r.truth),msg+'的真实类别疑似概率、缺失标记或多个标签。请使用明确的离散文本标签。')
  assert(!seen.has(r.id),msg+'的样本 ID 重复。请提供完整、唯一的编号。')
  seen.add(r.id)
  assert(['train','test'].includes(r.split),msg+'的 split 须为 train 或 test。')
  assert(vector(r.x,dim),msg+'需要 1 到 128 个有限数值，特征维度须一致。')
  if(r.split==='train'){count++;train.add(r.group)}else test.add(r.group)
 })
 assert(count>=2&&data.length-count>=2,'训练和评测至少各需两条记录。')
 assert(allowOverlap||![...train].some(g=>test.has(g)),'原表已有训练和评测共用的来源。请先按来源划分干净的输入，或在实验台检查已有记录。')
 return {train:count,test:data.length-count,dimensions:dim}
}
export function validateTask(t){
 assert(t?.version==='RL-B1'&&t.objective===objective&&exact(t,['version','objective','train','pool','expected','start']),'请选择 RL-B1 执行文件 task.json，不能使用报告、验收文件或其他版本。')
 const {train,pool,expected,start}=t
 assert(Array.isArray(train)&&Array.isArray(pool)&&train.length>=2&&pool.length>=2&&train.length+pool.length<=5001,'训练或候选样本数不合规。')
 const dim=train[0]?.x?.length
 const validRow=r=>r&&str(r.id)&&str(r.group)&&vector(r.x,dim)
 assert(train.every(r=>validRow(r)&&str(r.truth)&&exact(r,['id','group','truth','x'])),'训练样本字段或数值特征无效。')
 assert(pool.every(r=>validRow(r)&&exact(r,['id','group','x'])),'评测候选只可含 id、group、x，不得携带真值。')
 assert(unique([...ids(train),...ids(pool)]),'执行文件中的样本 ID 重复。')
 const candidates=new Set(ids(pool))
 const subset=a=>stringList(a)&&a.length>=2&&a.length<=candidates.size&&unique(a)&&a.every(id=>candidates.has(id))
 assert(subset(expected)&&train.length+expected.length<=5000&&pool.length-expected.length<=1,'原定名单无效。')
 assert(exact(start,['train','test'])&&equalSet(start.train,ids(train))&&subset(start.test)&&start.test.length===expected.length,'初始划分与样本不符。')
 assert(repair(t).train.length>0,'按来源隔离后没有可用的训练样本。')
 return t
}
export async function createKey(data,mode='clean'){
 return prepareData(data,mode,false)
}
// Preserve an existing split verbatim. The original test IDs are the declared target.
// Unlike generated challenges this entry point cannot inject an artificial group or ID.
export async function observedKey(data){
 return prepareData(data,'clean',true)
}
async function prepareData(data,mode,observed){
 assert(modes.includes(mode),'未知的任务类型。')
 validateFeatures(data,{allowOverlap:observed})
 const train=data.filter(r=>r.split==='train').map(({id,group,truth,x})=>({id,group,truth,x:[...x]}))
 const pool=data.filter(r=>r.split==='test').map(({id,group,x})=>({id,group,x:[...x]}))
 const expected=ids(pool)
 const start={train:ids(train),test:[...expected]}
 if(mode==='leak'||mode==='both')train[0].group=pool[0].group
 if(mode==='swap'||mode==='both'){
  const id='reserve-'+(await identify(expected)).slice(0,10)
  assert(!data.some(r=>r.id===id||r.group===id),'人工候选编号与原始数据冲突，请调整原编号。')
  pool.push({id,group:id,x:pool[1].x.map(v=>v+0.001)})
  start.test[1]=id
 }
 const task=validateTask({version:'RL-B1',objective,train,pool,expected,start})
 const truth=data.filter(r=>r.split==='test').map(({id,truth})=>({id,truth}))
 if(observed&&inspect(task).overlap.length)mode='leak'
 const taskId=await identify(task)
 const key={task,taskId,mode,truth}
 return {...key,keyVersion:'RL-K1',keyDigest:await identify(key)}
}
export async function validateKey(key){
 assert(key?.task&&key.taskId&&Array.isArray(key.truth)&&modes.includes(key.mode),'请选择持有者保存的 key.json 验收文件。')
 const {task,taskId,mode,truth}=key
 validateTask(task)
 assert((await identify(task))===taskId,'验收文件与执行任务的摘要不一致，请找回原文件。')
 assert(truth.length===task.expected.length&&truth.every(r=>exact(r,['id','truth'])&&str(r.id)&&str(r.truth))&&equalSet(ids(truth),task.expected),'验收文件的评测真值不齐全。')
 const signed=Object.hasOwn(key,'keyDigest')||Object.hasOwn(key,'keyVersion')
 if(signed)assert(key.keyVersion==='RL-K1'&&typeof key.keyDigest==='string','验收文件缺少完整的真值摘要。')
 assert(exact(key,['task','taskId','mode','truth',...(signed?['keyVersion','keyDigest']:[])]),'验收文件包含额外字段。')
 if(signed)assert(key.keyDigest===await identify({task,taskId,mode,truth}),'验收文件中的任务或真值已变化，请找回原文件。')
 return key
}
export function inspect(t){
 const tr=index(t.train),pool=index(t.pool)
 const groups=new Set(t.start.test.map(id=>pool.get(id).group))
 const targets=new Set(t.expected),seen=new Set(t.start.test)
 return {overlap:[...new Set(t.start.train.map(id=>tr.get(id).group).filter(g=>groups.has(g)))],
  missing:t.expected.filter(id=>!seen.has(id)),extra:t.start.test.filter(id=>!targets.has(id))}
}
export function repair(t){
 const pool=index(t.pool),groups=new Set(t.expected.map(id=>pool.get(id).group))
 return {train:ids(t.train.filter(r=>!groups.has(r.group))),test:[...t.expected]}
}
function predictor(t,split,legacyOrder=false){
 const tr=index(t.train),pool=index(t.pool)
 const {train,test}=split||{}
 assert(exact(split,['train','test']),'划分须包含 train 和 test 两个数组。')
 assert(stringList(train,t.train.length)&&train.length&&train.every(id=>tr.has(id))&&unique(train),'训练 ID 须唯一、有效且非空。')
 assert(stringList(test,t.pool.length)&&test.length&&test.every(id=>pool.has(id))&&unique(test),'评测 ID 须唯一、有效且非空。')
 const selected=new Set(train)
 const ordered=legacyOrder?train.map(id=>tr.get(id)):t.train.filter(r=>selected.has(r.id))
 return id=>{
  const r=pool.get(id)
  let best=Infinity,winner
  for(const b of ordered){
   let d=0
   // Squared distances can only increase. A tie keeps the earlier training row.
   for(let i=0;i<r.x.length;i++){
    d+=(r.x[i]-b.x[i])**2
    if(d>=best)break
   }
   if(d<best){best=d;winner=b}
   if(best===0)break
  }
  return {id,nearest:winner.id,pred:winner.truth}
 }
}
export function predict(t,split){
 const one=predictor(t,split)
 return split.test.map(one)
}
async function batch(t,split,progress,legacy=false){
 const one=predictor(t,split,legacy),out=[]
 const take=Math.max(1,Math.floor(1500000/(split.train.length*t.train[0].x.length)))
 for(const id of split.test){
  out.push(one(id))
  if(progress&&out.length%take===0&&out.length<split.test.length)await progress(out.length,split.test.length)
 }
 return out
}
export function validatePlan(t,plan){
 assert(exact(plan,['findings','split'])&&exact(plan.findings,['overlap','missing','extra'])&&Object.values(plan.findings).every(v=>stringList(v)&&unique(v)),'外部方案须提供唯一的 overlap、missing、extra 数组和 split。')
 predictor(t,plan.split)
 return plan
}
export async function execute(t,plan,options={}){
 validateTask(t)
 if(plan!=null)validatePlan(t,plan)
 const taskId=await identify(t)
 const findings=plan?plan.findings:inspect(t),split=plan?plan.split:repair(t)
 const output=await batch(t,split,options.progress)
 const steps=[
  {tool:'inspect',input:{taskId,start:t.start},output:findings},
  {tool:'select',input:{taskId,findings},output:split},
  {tool:'predict',input:{taskId,split},output}
 ]
 return {taskId,executor:options.executor||(plan?'external-plan':'deterministic-reference'),runtime:options.runtime||'ReproLab · Web · 1-NN',steps}
}
export async function verify(key,trace,progress){
 await validateKey(key)
 const {task:t,taskId}=key
 assert(trace?.taskId===taskId,'任务编号不匹配。请核对验收文件和轨迹是否来自同一任务。')
 assert(str(trace.executor)&&str(trace.runtime)&&Array.isArray(trace.steps)&&trace.steps.length===3&&trace.steps.every(x=>x&&typeof x==='object'),'需要含 inspect、select、predict 的三步执行轨迹。')
 const [i,s,p]=trace.steps
 const clean=repair(t),found=inspect(t),split=s.output
 const chain=traceShape(trace)&&same(trace.steps.map(x=>x.tool),['inspect','select','predict'])&&same(i.input,{taskId,start:t.start})&&same(s.input,{taskId,findings:i.output})&&same(p.input,{taskId,split})
 const checks={chain,diagnosis:exact(i.output,['overlap','missing','extra'])&&['overlap','missing','extra'].every(k=>equalSet(i.output[k],found[k])),
  train:equalSet(split?.train,clean.train),cohort:equalSet(split?.test,t.expected),predictions:false}
 let error
 try{checks.predictions=same(p.output,await batch(t,split,progress,!key.keyDigest))}
 catch(e){if(e.name==='AbortError')throw e;error=e.message}
 const pass=Object.values(checks).every(Boolean)
 const truth=index(key.truth)
 const hits=pass?p.output.filter(r=>truth.get(r.id).truth===r.pred).length:null
 return {protocol:'RL-B1',verifier:'RL-V1',taskId,traceDigest:await identify(trace),predictionDigest:Array.isArray(p?.output)?await identify(p.output):null,
  checks,pass,error,expectedFindings:found,score:pass?{hits,total:t.expected.length,accuracy:hits/t.expected.length}:null,
  keyIntegrity:key.keyDigest?'matched':'legacy-unchecked'}
}

