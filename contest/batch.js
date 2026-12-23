import {identify,inspect} from '../benchmark-core.js'
import {caps,faults,secretLike} from '../agent/config.js'
import {machine,recipe,strategies,compactVersion,constrainedVersion,focusedVersion,dualVersion,examplesVersion,matrixVersion,pairVersion} from './machine.js'
import {assert,identical,environment,sizes,bytes} from './workspace.js'
export const integer=(n,max=1e9)=>Number.isSafeInteger(n)&&n>=0&&n<=max
export function configFor(mode='reference',attempts=1,connection={}){
 const local=mode==='mlx'
 const agent=local||mode==='api'||mode==='fixture'
 assert(agent||['reference','calibration','manual'].includes(mode),'未知的运行模式。')
 assert(integer(attempts,3)&&attempts>0&&(agent||attempts===1),'每题模型可尝试 1 至 3 次。')
 const {protocol,model}=connection
 if(agent)assert((local?protocol==='mlx':['chat','responses','messages'].includes(protocol))&&typeof model==='string'&&/^[a-z0-9][a-z0-9_.:/-]{0,127}$/i.test(model)&&!secretLike(model),'请求接口或模型编号无效。')
 if(connection.renderer!==undefined)assert(local&&[compactVersion,constrainedVersion,focusedVersion,dualVersion,examplesVersion,matrixVersion,pairVersion].includes(connection.renderer),'不支持此模型输入版本。')
 return {mode,attempts,...(connection.renderer?{renderer:connection.renderer}:{}),model:agent?model:null,protocol:agent?protocol:null,
    budget:agent?{calls:caps.turns,corrections:caps.corrections,retries:caps.retries,maxOutput:local?256:caps.maxOutput,perCallMs:caps.perCallMs,runMs:caps.runMs}:{calls:0}}
}
export function schedule(work,cfg){
 if(cfg.mode==='calibration'){
   const task=work.keys?.find(k=>k.mode==='both')
   assert(task,'请用持有者文件开启评分校准。')
   return strategies.map((strategy,i)=>({taskId:task.taskId,trial:i+1,strategy}))
 }
 return work.runner.tasks.flatMap(({taskId})=>Array.from({length:cfg.attempts},(_,i)=>({
   taskId,trial:i+1,strategy:cfg.mode==='manual'?'manual':cfg.mode==='reference'?'reference':'agent'
 })))
}
export function estimate(work,cfg){
 let size=0
 for(const item of schedule(work,cfg)){
   const task=work.runner.tasks.find(t=>t.taskId===item.taskId).task
   const tt=task.pool.map(r=>r.id)
   const longest=task.train.reduce((n,r)=>Math.max(n,bytes(r.id)+bytes(r.truth)),0)
   size+=2*(3*(bytes(task.start.train)+bytes(tt))+2*bytes(inspect(task))+bytes(tt)+(longest+32)*tt.length)+32768
 }
 return size
}
export const options=(cfg,progress)=>cfg.model?{
 executor:cfg.mode==='mlx'?'mlx/langgraph':cfg.mode==='fixture'?'local-fixture/langgraph':'api/langgraph',
 runtime:'ReproLab '+environment.release+' · LangGraph.js 1.8.1 · '+cfg.protocol+' · '+cfg.model,progress
}:{executor:cfg.mode,runtime:'ReproLab '+environment.release+' · '+environment.adapter,progress}
const millis=()=>Math.round(performance.now())
async function scripted(task,item,cfg,push,progress){
 const m=machine(task),runId=crypto.randomUUID(),start=millis()
 const elapsed=()=>millis()-start
 push({type:'begin',runId,id:item.taskId,kind:'series',started:new Date().toISOString(),mode:cfg.mode,
    model:null,protocol:null,prompt:environment.prompt,revision:environment.release,limit:0,elapsedMs:elapsed()})
 let turn=0
 for(const action of recipe(task,item.strategy)){
   await progress()
   const t=millis()
   const {observation,final}=await m.perform(action,options(cfg,progress))
   push({type:'tool',turn:++turn,action,observation,ms:millis()-t,elapsedMs:elapsed()})
   if(final)return {type:'result',runId,calls:0,retries:0,corrections:0,...final,elapsedMs:elapsed()}
 }
 throw Error('参考策略未提交。')
}
export const failureNames={material:'材料缺失或不符',environment:'环境或服务故障',scoring:'验收故障',execution:'执行者错误',stopped:'手动停止',pending:'未执行'}
const errors={
 material:['invalid','tooLarge','goal'],execution:['budget','correction','refused','truncated','replySize'],
 stopped:['cancelled'],scoring:['scoring']
}
export const groupError=code=>Object.entries(errors).find(([,xs])=>xs.includes(code))?.[0]||'environment'
export async function runSeries(work,cfg,{signal,invoke,onProgress=()=>{},pause}={}){
 assert(identical(cfg,configFor(cfg.mode,cfg.attempts,cfg))&&(!cfg.model||invoke),'缺少模型连接或运行配置。')
 assert(cfg.mode!=='manual','手动复核必须由执行者逐步选择操作。')
 const jobs=schedule(work,cfg)
 assert(estimate(work,cfg)<=sizes.records-1024,'本批记录预计过大。请减少尝试次数，缩短样本编号或减少行数。')
 const progress=async()=>{
   if(signal?.aborted)throw signal.reason
   if(pause)await pause()
   if(signal?.aborted)throw signal.reason
 }
 const runs=[]
 for(const item of jobs){
   if(signal?.aborted)break
   const task=work.runner.tasks.find(x=>x.taskId===item.taskId).task
   const events=[]
   const push=e=>{events.push(e);onProgress({item,event:e,index:runs.length,total:jobs.length})}
   let result=null,error=null
   try{
     result=cfg.model?await invoke({kind:'series',task,goal:''},push,signal):await scripted(task,item,cfg,push,progress)
     assert(result?.type==='result')
   }catch(e){
     result=null
     error=signal?.aborted?'cancelled':Object.hasOwn(faults,e?.code)?e.code:'internal'
   }
   runs.push({...item,events,result,error})
   onProgress({item,error,index:runs.length,total:jobs.length})
   if(error&&(groupError(error)!=='execution'||signal?.aborted))break
 }
 const body={protocol:'RL-L1',environment,runnerId:work.runner.digest,config:cfg,planned:jobs.length,runs}
 assert(bytes(body)<sizes.records-128,'记录超过限额。')
 return {...body,digest:await identify(body)}
}
