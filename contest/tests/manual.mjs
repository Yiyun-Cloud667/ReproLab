// Offline hand-off tests. The driver is scripted and does not establish human identity.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {strToU8,zipSync} from 'fflate'
import {sources,makeWorkspace,openRunner} from '../workspace.js'
import {identify} from '../../benchmark-core.js'
import {configFor,review,runSeries} from '../records.js'
import {saveStudy,openStudy,assessment} from '../archive.js'
import {verifyPacket} from '../packet.js'
import {verifyMany,aggregateMarkdown} from '../summary.js'
import {session} from '../peer/session.js'
import {exercise,feedback} from '../ui/handoff.js'
import {recipe} from '../machine.js'
const build=k=>makeWorkspace(JSON.parse(readFileSync(sources[k].file,'utf8')),k)
const w=await build('iris'),wine=await build('wine')
const sign=async(x,mutate)=>{const y=structuredClone(x);delete y.digest;mutate(y);y.digest=await identify(y);return y}
const execute=async(s,actions)=>{for(const a of actions)await s.step(a)}
const complete=async work=>{
 const s=await session(work.runner)
 while(s.current)await execute(s,recipe(s.current.task,'alternative'))
 return s
}
const z=async(w,r)=>{
 const {files}=await assessment(w,[{records:r,...await review(w,r)}],0)
 return zipSync(Object.fromEntries(Object.entries(files).map(([k,v])=>[k,strToU8(v)])))
}
test('standalone contains exactly runner data and rejects owner materials',async()=>{
 const html=await exercise(w.runner)
 const payload=JSON.parse(html.match(/id="taskData">([^<]+)<\/script>/)[1])
 assert.deepEqual(payload,w.runner)
 assert(!html.includes(w.owner.digest))
 assert(!/script src=|fetch\(|localStorage|sessionStorage|XMLHttpRequest/.test(html))
 assert.match(html,/connect-src 'none'/)
 assert(payload.tasks.every(({task})=>task.pool.every(r=>!Object.hasOwn(r,'truth'))))
 await assert.rejects(exercise(w.owner))
 await assert.rejects(session({...w.runner,answers:w.owner}))
 await assert.rejects(runSeries(w,configFor('manual')))
})
test('saved choices restore a prefix, never silently count unfinished tasks or imply a model',async()=>{
 const s=await session(w.runner)
 await assert.rejects(s.records())
 const path=recipe(s.current.task,'alternative')
 await assert.rejects(s.step({tool:'submit'}))
 await s.step(path[0]);s.restart();assert.equal(s.count,0)
 await execute(s,path)
 await s.step({tool:'compare_ids'})
 const cp=await s.checkpointFile()
 const resume=await session(w.runner,cp)
 assert.deepEqual(await resume.checkpointFile(),cp)
 const before=await s.records(),r=await resume.records()
 assert.notEqual(r.runs[0].result.runId,before.runs[0].result.runId)
 assert.equal(r.runs[0].events[0].restored,8)
 assert.equal(resume.current.events[0].restored,1)
 const {report:{summary:t},training}=await review(w,r)
 assert.deepEqual([t.attempted,t.planned,t.tasks,t.firstPass,t.pending,t.calls,training.length],[1,4,4,1,3,0,0])
 const {report:{summary:ungraded}}=await review(await openRunner(w.runner),r)
 assert.deepEqual([ungraded.graded,ungraded.ungraded,ungraded.firstPass],[false,1,0])
 await assert.rejects(session(wine.runner,cp))
 for(const change of [x=>x.extra=1,x=>x.steps.pop(),x=>x.steps[1].push({tool:'submit'}),x=>x.steps[0][0].tool='invalid']){
    const bad=await sign(cp,change)
    await assert.rejects(session(w.runner,bad))
 }
 assert.deepEqual(await s.checkpointFile(),cp)
})
test('correct, diagnostic-only, unrepaired and incorrect answers receive distinct grades',async()=>{
 for(const [strategy,expected] of [['reference','pass'],['alternative','pass'],['partial','partial'],['unrepaired','partial'],['incorrect','fail']]){
   const s=await session(w.runner)
   while(s.current){
     const both=w.keys.find(k=>k.taskId===s.current.job.taskId).mode==='both'
     await execute(s,recipe(s.current.task,both?strategy:'reference'))
   }
   const cp=await s.checkpointFile(),resumed=await session(w.runner,cp)
   assert.equal(resumed.completed,4)
   const {report}=await review(w,await resumed.records())
   assert.equal(report.grades.find(g=>g.condition==='both').status,expected)
 }
})
test('all 24 distinct plans can be previewed, repeated actions are rejected, finished path replays',async()=>{
 const s=await session(w.runner)
 const path=recipe(s.current.task,'reference')
 await execute(s,path.slice(0,4))
 const choices=s.current.m.choices()
 assert.equal(choices.length,24)
 await execute(s,choices)
 await assert.rejects(s.step(choices[0]))
 await execute(s,path.slice(-3))
 const restored=await session(w.runner,await s.checkpointFile())
 assert.equal((await review(w,await restored.records())).report.grades[0].replayed,31)
})
test('resealing cannot replace observations, action order, attempt counts or predictions',async()=>{
 const r=await (await complete(w)).records()
 for(const change of [x=>x.runs=[],x=>x.planned=3,x=>x.runs.reverse(),x=>x.runs[0].events[1].observation={},
   x=>x.runs[0].events[0].restored=11,x=>x.runs[0].events[1].action={tool:'predict'},
   x=>x.runs[0].result.calls=1,x=>x.runs[0].result.claim=null,x=>x.config.mode='reference']){
   await assert.rejects(review(w,await sign(r,change)))
 }
})
test('study, ZIP and multi-pack receipts preserve manual origin and do not create model training data',async()=>{
 const r=await (await complete(w)).records()
 const restored=await openStudy(await saveStudy(w,[{records:r}],0))
 assert.deepEqual(restored.history[0].training,[])
 assert.deepEqual(restored.history[0].records,r)
 const buf=await z(w,r)
 const {receipt:t}=await verifyPacket(buf)
 assert.equal(t.modelEvidence,null)
 assert(t.pending.includes('baseline')&&t.pending.includes('human'))
 assert.equal(t.sections.submission.mode,'manual')
 assert.equal(t.sections.submission.firstPass,4)
 const more=await z(wine,await (await complete(wine)).records())
 const summary=await verifyMany([new Blob([buf]),new Blob([more])])
 assert.equal(summary.totals.firstPass,8)
 assert.match(aggregateMarkdown(summary),/手动操作/)
})
test('local sheet: replaced ID masks a shared group, feedback omits owner data and sample values',async()=>{
 const rows=[
   {id:'review-A',group:'unit-A',split:'train',truth:'train-one',x:[1]},
   {id:'review-B',group:'unit-B',split:'train',truth:'train-two',x:[4]},
   {id:'review-C',group:'unit-C',split:'train',truth:'train-two',x:[6]},
   {id:'review-D',group:'unit-D',split:'test',truth:'private-class',x:[5]},
   {id:'review-E',group:'unit-C',split:'test',truth:'private-class',x:[3]},
   {id:'review-F',group:'unit-F',split:'test',truth:'private-class',x:[1]}
 ]
 const a=await makeWorkspace(rows,'local',{name:'internal-specimen',license:'private-license'})
 const page=await exercise(a.runner)
 for(const field of ['internal-specimen','private-class','private-license',a.owner.digest])assert(!page.includes(field))
 const s=await complete(a)
 const records=await s.records()
 const {report}=await review(a,records)
 const hidden=report.grades.find(g=>g.condition==='both')
 assert.deepEqual([hidden.initial.overlap,hidden.diagnosis,hidden.trainBefore-hidden.trainAfter,hidden.status],[0,'swap',1,'pass'])
 const html=feedback(report)
 assert(html.includes('本批通过 4 / 4 题'))
 assert(!/review-[A-F]|unit-[A-F]|train-one|train-two|private-class|internal-specimen|private-license|<script|<img/.test(html))
 const ungraded=await review(await openRunner(a.runner),records)
 assert.throws(()=>feedback(ungraded.report))
 const partial=await session(a.runner)
 await execute(partial,recipe(partial.current.task,'partial'))
 const res=await review(a,await partial.records())
 const doc=feedback(res.report)
 assert.equal(doc.match(/没有收到本题/g).length,3)
 assert(doc.includes('只交了诊断'))
 assert(!doc.includes('private-class'))
 assert.throws(()=>feedback({...report,runnerId:'<tag>'}))
})
