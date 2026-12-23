import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {sources,identical,makeWorkspace,openOwner,openRunner} from '../workspace.js'
import {configFor,referenceCheck,review,runSeries} from '../records.js'
import {resultFiles,readyFiles} from '../export.js'
import {strictJSON} from '../../integrity.js'
import {identify,inspect} from '../../benchmark-core.js'
import {machine,issue,recipe} from '../machine.js'
const read=k=>strictJSON(readFileSync(new URL('../../'+sources[k].file,import.meta.url),'utf8'))
const build=k=>makeWorkspace(read(k),k)
const copy=obj=>strictJSON(JSON.stringify(obj))
const resign=async data=>{delete data.digest;data.digest=await identify(data);return data}
const sample=[
 {id:'tr0',group:'A',split:'train',truth:'甲',x:[0]},
 {id:'tr1',group:'B',split:'train',truth:'乙',x:[2]},
 {id:'tr2',group:'D',split:'train',truth:'甲',x:[5]},
 {id:'te1',group:'C',split:'test',truth:'乙',x:[1]},
 {id:'te2',group:'D',split:'test',truth:'乙',x:[5]},
 {id:'te3',group:'E',split:'test',truth:'甲',x:[0]}
]
for(const [k,score] of [['hydraulic',[441,441]],['iris',[35,37]],['wine',[35,35]]]){
 test(k+' · reset and relabel-free execution, independent owner replay, real score and calibrated variants',async()=>{
   const w=await build(k)
   const files=readyFiles(w)
   const reset=await openOwner(strictJSON(files['private/workspace.json']))
   const runner=await openRunner(strictJSON(files['runner.json']))
   assert.deepEqual(reset.runner,runner.runner)
   assert(!runner.owner&&!runner.keys)
   assert.equal(runner.runner.tasks.length,4)
   for(const {task} of runner.runner.tasks){
     assert(task.pool.every(r=>!Object.hasOwn(r,'truth')))
     assert.equal(task.start.test.length,task.expected.length)
   }
   const standalone=await referenceCheck(runner)
   assert.equal(standalone.report.summary.ungraded,4)
   assert.equal(standalone.training.length,0)
   assert(!JSON.stringify(standalone.records).includes('"truth":'))
   const verified=await review(reset,standalone.records)
   const {report,training}=verified
   assert.deepEqual(await review(w,copy(standalone.records)),verified)
   assert.equal(report.summary.calls,0)
   assert.equal(report.summary.firstPass,4)
   assert.equal(training.length,4)
   for(const row of training){
     assert.equal(row.steps.length,8)
     assert.equal(row.origin,'reference')
     assert.equal(row.model,null)
     assert(!/C0050-|Iris-setosa|reserve-|"truth":|"train":\[/.test(JSON.stringify(row.steps)))
   }
   const archive=resultFiles(w,standalone.records,verified)
   assert('reference.jsonl' in archive&& !('agent.jsonl' in archive))
   for(const g of report.grades){
     assert.equal(g.status,'pass')
     assert.deepEqual([g.score.hits,g.score.total],score)
     assert.equal(g.before.unknown,['swap','both'].includes(g.condition)?1:0)
     assert.equal(g.initial.overlap,['leak','both'].includes(g.condition)?(k==='hydraulic'?44:1):0)
     assert.deepEqual(g.final,{overlap:0,missing:0,extra:0})
   }
   const calibration=await runSeries(w,configFor('calibration'))
   const {report:r,training:d}=await review(w,calibration)
   assert.deepEqual(r.grades.map(x=>x.status),['pass','pass','partial','partial','fail'])
   assert.equal(r.summary.calibrated,5)
   assert.equal(d.length,0)
   const [a,b]=calibration.runs.map(r=>r.result.trace?.steps[1].output.test)
   assert(!identical(a,b))
   assert.deepEqual([...a].sort(),[...b].sort())
   assert.equal(r.grades[3].checks.predictions,true)
   assert.equal(r.grades[3].checks.cohort,false)
   assert.equal(r.grades[3].score,null)
   assert.equal(r.grades[2].checks.train,null)
   assert.equal(r.grades[4].checks.diagnosis,false)
 })
}
test('An equal-size replacement may mask a target conflict. Original-order tie and non-decreasing score are not mandatory.',async()=>{
 const w=await makeWorkspace(sample)
 const k=w.keys.find(k=>k.mode==='both')
 assert.equal(issue(inspect(k.task)),'swap')
 const m=machine(k.task)
 let source,out
 for(const a of recipe(k.task,'reference')){
   const r=await m.perform(a)
   if(a.tool==='target_sources')source=r.observation.targetGroupOverlap
   if(r.final)out=r.final
 }
 assert.equal(source,1)
 assert.equal(out.claim.training,'exclude_target_groups')
 assert.deepEqual(out.trace.steps[1].output.train,['tr0','tr1'])
 assert.equal(out.trace.steps[2].output[0].nearest,'tr0')
 const a=await referenceCheck(w)
 assert.equal(a.report.summary.pass,4)
 assert((await review(w,await runSeries(w,configFor('calibration')))).report.summary.calibrated===5)
})
test('test labels bind to runner identity without including them in the runner',async()=>{
 const a=await makeWorkspace(sample)
 const b=copy(sample);b[4].truth='PRIVATE-TEST-ONLY'
 const w=await makeWorkspace(b,'local',{name:'private-name',license:'owner-use'})
 assert.deepEqual(w.runner.tasks,a.runner.tasks)
 assert.notEqual(w.runner.verificationId,a.runner.verificationId)
 assert(!/PRIVATE-TEST-ONLY|private-name|owner-use/.test(JSON.stringify(w.runner)))
 await assert.rejects(review(w,await runSeries(a,configFor())),/材料|任务包/)
})
test('bad material, unsupported source, repeated keys, hidden truth and repeated ID rejected',async()=>{
 const a=await makeWorkspace(sample)
 await assert.rejects(makeWorkspace(sample,'iris'))
 await assert.rejects(makeWorkspace([...sample,sample[1]]),/重复/)
 await assert.rejects(makeWorkspace(sample.filter(r=>r.id!=='tr0')),/至少/)
 const r=copy(a.runner)
 r.tasks[0].task.pool[0].truth='forbidden'
 await assert.rejects(openRunner(await resign(r)),/真值/)
 const u=copy(a.owner);u.rows[0].truth='changed'
 await assert.rejects(openOwner(await resign(u)),/匹配/)
 assert.throws(()=>strictJSON('{"id":1,"\\u0069d":2}'),/重复/)
 const t=read('iris');t[0].x[0]+=1
 await assert.rejects(makeWorkspace(t,'iris'),/公开版本/)
})
test('new envelope does not make edited actions, order, grades, artifacts or event metadata acceptable',async()=>{
 const w=await makeWorkspace(sample)
 const raw=await runSeries(w,configFor())
 for(const change of [
   v=>v.runs.reverse(),
   v=>v.runs[0].trial++,
   v=>v.runs[0].events[0].revision='other',
   v=>v.runs[0].events[1].observation.initialOverlap=42,
   v=>v.runs[0].events[1].action.tool='unknown',
   v=>v.runs[0].events.splice(2,1),
   v=>v.runs[0].result.trace.steps[2].output[0].pred='incorrect',
   v=>v.runs[0].result.trace.steps[1].output.train=[],
   v=>v.runs[0].result.claim.diagnosis='invented',
   v=>v.runs[0].result.calls=8,
   v=>v.config.budget.calls=90,
   v=>v.runs[0].events[1].private='invented',
   v=>v.runs[0].result.initial.steps[2].output[0].nearest='new-id',
   v=>v.runs[0].result.trace.steps[2].input.hidden=3,
   v=>v.runs[0].result.trace.executor='api/langgraph',
   v=>v.runs[1].events[0].runId=v.runs[1].result.runId=v.runs[0].result.runId
 ]){
   const obj=copy(raw);change(obj)
   await assert.rejects(review(w,await resign(obj)))
 }
})
test('interruption keeps the valid prefix and all scheduled tasks in the denominator',async()=>{
 const w=await makeWorkspace(sample)
 const c=new AbortController()
 const records=await runSeries(w,configFor(),{signal:c.signal,onProgress:({index,event:e})=>{if(index===1&&e?.turn===2)c.abort()}})
 const {report:r,training}=await review(w,records)
 assert.equal(r.summary.planned,4)
 assert.equal(r.summary.attempted,2)
 assert.equal(r.summary.stopped,1)
 assert.equal(r.summary.pending,2)
 assert.equal(r.summary.pass,1)
 assert.equal(training.length,1)
 assert.equal(r.grades[1].replayed,2)
})
test('bad model configuration or attempt budget rejected before calling a provider',()=>{
 assert.throws(()=>configFor('api',1,{protocol:'chat',model:'wrong model'}))
 assert.throws(()=>configFor('fixture',4,{protocol:'chat',model:'example'}))
 assert.throws(()=>configFor('reference',2))
})
test('score can increase, fall, or stay the same after exclusion; the pass rule is invariant',async()=>{
 const changes=new Set()
 for(const label of ['乙','甲']){
   const data=copy(sample)
   data[4].truth=label
   const {report}=await referenceCheck(await makeWorkspace(data))
   const g=report.grades.find(x=>x.condition==='leak')
   assert.equal(g.status,'pass')
   changes.add(Math.sign(g.after.hits-g.before.hits))
 }
 const {report}=await referenceCheck(await build('iris'))
 const g=report.grades.find(x=>x.condition==='leak')
 changes.add(Math.sign(g.after.hits-g.before.hits))
 assert.deepEqual(changes,new Set([1,-1,0]))
})

import {saveStudy,openStudy,assessment} from '../archive.js'
test('owner study reopens all batches, rejects stale and forged data, independent packet has explicit pending checks',async()=>{
 const w=await build('iris')
 const a=await referenceCheck(w)
 const c=await runSeries(w,configFor('calibration'))
 const h=[a,{records:c,...await review(w,c)}]
 const study=await saveStudy(w,h,1)
 const read=await openStudy(copy(study))
 assert.deepEqual(read.work.owner,w.owner)
 assert.equal(read.pick,1)
 assert.deepEqual(read.history.map(x=>x.report),h.map(x=>x.report))
 const wrong=copy(study);wrong.runs[1].runs[0].result.trace.steps[2].output[0].pred='bad'
 await resign(wrong.runs[1]);await resign(wrong)
 await assert.rejects(openStudy(wrong))
 const packed=await assessment(w,read.history,1)
 assert(packed.index.pending.includes('baseline'))
 assert.equal(packed.index.providerIdentity,'unverified')
 assert.equal(packed.index.sections.calibration.summary.calibrated,5)
 assert(identical(strictJSON(packed.files['reference/report.json']),a.report))
 assert(!Object.keys(packed.files).some(x=>x.startsWith('submission/')))
})

import {firstChange,inspectOne} from '../probe.js'
test('all 44 measured cycles and the first nearest-neighbor change match real input windows',async()=>{
 const w=await build('hydraulic')
 const raw=JSON.parse(readFileSync(new URL('../materials/cycle.json',import.meta.url)))
 const index=new Map(w.owner.rows.map(r=>[r.id,r]))
 assert.equal(Object.keys(raw).length,44)
 for(const {channels,cycle} of Object.values(raw)){
   assert.equal(channels.length,4)
   channels.forEach((data,j)=>{
     assert.equal(data.length,60)
     for(const [key,from] of [['A',0],['B',30]]){
       const mean=data.slice(from,from+30).reduce((a,b)=>a+b,0)/30
       assert(Math.abs(index.get(cycle+'-'+key).x[j]-mean)<0.000000501)
     }
   })
 }
 const key=w.keys.find(k=>k.mode==='both')
 const {records}=await referenceCheck(w)
 const result=records.runs.find(r=>r.taskId===key.taskId).result
 const id=firstChange(result)
 assert.equal(id,'C0750-B')
 const proof=inspectOne(key.task,result,key.task.pool.findIndex(r=>r.id===id),key.truth)
 assert.deepEqual([proof.before.row.id,proof.after.row.id],['C0750-A','C0749-B'])
 assert(proof.before.sameGroup&&!proof.after.sameGroup&&proof.after.distance>proof.before.distance)
 assert.equal(proof.before.row.truth,proof.after.row.truth)
 console.log('C0750-B nearest change, distances',proof.before.distance,proof.after.distance)
})
