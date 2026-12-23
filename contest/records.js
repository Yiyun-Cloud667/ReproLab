
import {identify,inspect,repair,verify} from '../benchmark-core.js'
import {remaining} from '../agent/decisions.js'
import {issue,seriesInstruction,expectedStatus,compactInstruction,constrainedVersion,constrainedInstruction,focusedVersion,dualVersion,examplesVersion,matrixVersion,pairVersion} from './machine.js'
import {assert,exact,identical,environment,sizes,bytes,checkEnvelope} from './workspace.js'
import {runSeries,configFor,schedule,groupError,failureNames} from './batch.js'
import {assertRun,replayTrial} from './playback.js'
export {runSeries,configFor,schedule,groupError,failureNames,estimate} from './batch.js'
export const gradeLabels={process:'操作回放',diagnosis:'起始诊断',train:'训练集合',cohort:'评测名单',predictions:'逐条预测'}
const quantities=(answers,trace)=>{
 const truth=new Map(answers.map(r=>[r.id,r.truth])),pred=trace.steps[2].output
 let known=0,hits=0
 for(const r of pred)if(truth.has(r.id)){known++;if(truth.get(r.id)===r.pred)hits++}
 return {hits,known,rows:pred.length,unknown:pred.length-known}
}
const difference=(actual,target)=>{
 const a=new Set(actual),b=new Set(target)
 return {missing:target.filter(i=>!a.has(i)),extra:actual.filter(i=>!b.has(i))}
}
async function grade(key,result,progress){
 const {task}=key,{initial,trace,claim}=result
 const found=inspect(task),solution=repair(task)
 const proof=trace?await verify(key,trace,progress):null
 const diagnosis=issue(found)
 const checks={process:!proof||proof.checks.chain,diagnosis:claim.diagnosis===diagnosis&&(!proof||proof.checks.diagnosis),
   train:proof?.checks.train??null,cohort:proof?.checks.cohort??null,predictions:proof?.checks.predictions??null}
 const pass=Object.values(checks).every(x=>x===true)
 const actual=trace?.steps[1].output
 const status=pass?'pass':checks.diagnosis?'partial':'fail'
 const before=quantities(key.truth,initial)
 const after=trace?quantities(key.truth,trace):null
 return {status,checks,diagnosis,claim,findings:found,initial:remaining(task,task.start),before,after,
   final:actual?remaining(task,actual):null,trainBefore:task.start.train.length,trainAfter:actual?.train.length??null,
   expectedTrain:solution.train.length,expectedTest:task.expected.length,
   trainDiff:actual?difference(actual.train,solution.train):null,testDiff:actual?difference(actual.test,solution.test):null,
   initialId:await identify(initial),traceId:proof?.traceDigest??null,predictionId:proof?.predictionDigest??null,score:pass?proof.score:null}
}
export const statusNames={pass:'通过',partial:'部分完成',fail:'失败',pending:'未执行',ungraded:'待验收',stopped:'已停止'}
export async function review(work,records,{progress,onProgress=()=>{}}={}){
 await checkEnvelope(records,'RL-L1')
 const {config:cfg,runs}=records
 assert(exact(records,['protocol','environment','runnerId','config','planned','runs','digest'])&&
   records.runnerId===work.runner.digest&&identical(environment,records.environment),'记录与当前任务包或环境版本不同。请先打开配套的 workspace.json。')
 assert(cfg&&identical(cfg,configFor(cfg.mode,cfg.attempts,cfg)),'模型配置、次数或预算不匹配。')
 if(cfg.mode==='manual')assert(Array.isArray(runs)&&runs.length>0&&runs.every(r=>r?.events?.length&&r.result&&r.error===null),'手动复核至少需要一份已交的记录。')
 const jobs=schedule(work,cfg)
 assert(Array.isArray(runs)&&runs.length<=jobs.length&&records.planned===jobs.length&&bytes(records)<=sizes.records,'运行次数或文件大小超出范围。')
 const grades=[],training=[],ids=new Set(),versions=new Set(),groups=Object.fromEntries(Object.keys(failureNames).map(k=>[k,0]))
 let replies=0,reported=0,tokens=0
 for(const [i,job] of jobs.entries()){
   if(progress)await progress()
   const run=runs[i]
   if(i>=runs.length){grades.push({...job,condition:work.keys?.find(k=>k.taskId===job.taskId)?.mode??null,status:'pending',failure:'pending',calls:0});groups.pending++;continue}
   assertRun(exact(run,['taskId','trial','strategy','events','result','error'])&&Object.entries(job).every(([k,v])=>run[k]===v),'任务、顺序、尝试编号或策略不一致。')
   assertRun(i===0||!runs[i-1].error||groupError(runs[i-1].error)==='execution','记录在停止后仍包含调用。')
   const {task}=work.runner.tasks.find(t=>t.taskId===job.taskId)
   const key=work.keys?.find(k=>k.taskId===job.taskId)
   onProgress({index:i,total:runs.length,item:job})
   const {replayed,samples}=await replayTrial(task,run,cfg,progress)
   const begin=run.events[0],runId=begin?.runId??null
   if(runId){assertRun(!ids.has(runId),'同一轮运行被重复计入。');ids.add(runId)}
   for(const e of run.events)if(e.type==='reply'){
     if(e.resolved)versions.add(e.resolved)
     replies++
     if(e.usage.total!==null){tokens+=e.usage.total;reported++}
   }
   const entry={...job,runId,condition:key?.mode??null,replayed,calls:run.events.filter(e=>e.type==='call').length,
     elapsedMs:run.result?.elapsedMs??run.events.at(-1)?.elapsedMs??null,error:run.error}
   let detail
   if(run.error)detail={status:run.error==='cancelled'?'stopped':'fail',failure:groupError(run.error)}
   else if(key){
     detail=await grade(key,run.result,progress)
     if(detail.status!=='pass')detail.failure='execution'
   }else detail={status:'ungraded'}
   if(detail.failure)groups[detail.failure]++
   if(cfg.mode==='calibration')detail.expected=expectedStatus[job.strategy]
   grades.push({...entry,...detail})
   if(detail.status==='pass'&&['reference','api','mlx'].includes(cfg.mode)){
     training.push({protocol:'RL-D1',origin:cfg.mode,source:work.runner.kind,sourceFamily:work.runner.kind==='local'?'local-unassigned':'uci-'+work.runner.source.number,
       provenance:work.runner.source,environment,runnerId:records.runnerId,taskId:run.taskId,runId,model:cfg.model,
       instruction:[constrainedVersion,focusedVersion,dualVersion,examplesVersion,matrixVersion,pairVersion].includes(cfg.renderer)?constrainedInstruction:cfg.renderer?compactInstruction:seriesInstruction,steps:samples,artifactDigest:detail.traceId,verification:detail.checks})
   }
 }
 const count=status=>grades.filter(g=>g.status===status).length
 const passed=grades.filter(g=>g.status==='pass')
 const summary={mode:cfg.mode,graded:!!work.keys,calibrated:cfg.mode==='calibration'?grades.filter(g=>g.expected&&g.status===g.expected).length:null,tasks:new Set(jobs.map(j=>j.taskId)).size,
   firstPass:cfg.mode==='calibration'?null:passed.filter(j=>j.trial===1).length,anyPass:new Set(passed.map(j=>j.taskId)).size,
   planned:jobs.length,attempted:runs.length,pass:passed.length,partial:count('partial'),fail:count('fail'),
   pending:count('pending'),stopped:count('stopped'),ungraded:count('ungraded'),
   calls:grades.reduce((n,g)=>n+g.calls,0),replies,reported,tokens:reported?tokens:null,versions:[...versions],
   failures:groups,training:training.length}
 const body={protocol:'RL-S1',runnerId:records.runnerId,recordsId:records.digest,ownerId:work.owner?.digest??null,
   source:work.runner.source,environment,config:cfg,summary,grades}
 return {report:{...body,digest:await identify(body)},training}
}
export async function referenceCheck(work,callbacks={}){
 const records=await runSeries(work,configFor(),callbacks)
 if(callbacks.signal?.aborted)throw callbacks.signal.reason
 const out=await review(work,records,{progress:callbacks.pause})
 // A runner can check feasibility without a label file. Do not call this an accepted score.
 assert(out.report.grades.every(g=>g.status===(work.keys?'pass':'ungraded')),'参考流程未完成，已拦截后续执行。')
 return {records,...out}
}
