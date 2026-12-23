// Execution side. This module is deliberately not given the workspace or grading keys.
import {identify} from '../../benchmark-core.js'
import {openRunner,environment,exact,identical,assert,sizes,bytes,checkEnvelope} from '../workspace.js'
import {machine} from '../machine.js'
import {configFor,options,schedule,estimate} from '../batch.js'

const seal=async value=>({...value,digest:await identify(value)})
const now=()=>Math.floor(performance.now())
export async function session(input,checkpoint=null,pause){
 const work=await openRunner(input)
 const runner=work.runner
 const cfg=configFor('manual')
 assert(estimate(work,cfg)<=sizes.records-1024,'材料过大。请出题人缩小范围后重做。')
 const jobs=schedule(work,cfg)
 let active=null,busy=false
 const done=[],scripts=[]
 function begin(restored=0){
   if(done.length===jobs.length)return
   const index=done.length,job=jobs[index],task=runner.tasks[index].task
   const runId=crypto.randomUUID()
   const event={type:'begin',runId,id:job.taskId,kind:'series',started:new Date().toISOString(),mode:cfg.mode,
     model:null,protocol:null,prompt:environment.prompt,revision:environment.release,limit:0,elapsedMs:0,restored}
   active={task,job,m:machine(task),start:now(),events:[event],runId}
   scripts[index]=[]
 }
 async function step(candidate){
   assert(!busy&&active,'正在处理，或本批已完成。')
   const {m,events,start,job,runId}=active
   const action=m.choices().find(a=>identical(a,candidate))
   assert(action,'当前步骤不能执行这项操作，或同一方案已经试过。')
   busy=true
   try{
     const mark=now()
     const {observation,final}=await m.perform(action,options(cfg,pause))
     events.push({type:'tool',turn:events.length,action,observation,ms:now()-mark,elapsedMs:now()-start})
     scripts[done.length].push(action)
     if(final){
       const result={type:'result',runId,calls:0,retries:0,corrections:0,...final,elapsedMs:now()-start}
       done.push({...job,events,result,error:null})
       active=null
       begin()
     }
     return observation
   }finally{busy=false}
 }
 const checkpointFile=()=>seal({protocol:'RL-H1',runnerId:runner.digest,steps:scripts.map(row=>row.slice())})
 async function records(){
   assert(!busy&&done.length,'请先提交一道题。')
   const content={protocol:'RL-L1',environment,runnerId:runner.digest,config:cfg,planned:jobs.length,runs:done.slice()}
   assert(bytes(content)<sizes.records-128,'当前记录超过上限，需减少样本数。')
   return seal(content)
 }
 if(checkpoint){
   const bad='进度损坏或与当前任务不符。请选择同一批导出的进度。'
   assert(exact(checkpoint,['protocol','runnerId','steps','digest'])&&checkpoint.runnerId===runner.digest&&bytes(checkpoint)<128*1024,bad)
   await checkEnvelope(checkpoint,'RL-H1')
   const steps=checkpoint.steps
   assert(Array.isArray(steps)&&steps.length>0&&steps.length<=4&&steps.every(x=>Array.isArray(x)&&x.length<=31),bad)
   for(const [i,actions] of steps.entries()){
     assert(done.length===i,bad)
     begin(actions.length)
     for(const action of actions){
       assert(active&&done.length===i,bad)
       await step(action)
     }
   }
   assert(identical(scripts,steps),bad)
 }else begin()
 return {get current(){return active},get completed(){return done.length},get count(){return scripts.flat().length},
   get steps(){return scripts.map(s=>s.length)},step,checkpointFile,records,
   restart(){
     assert(!busy&&active,'本批已完成。')
     begin()
   }
 }
}
