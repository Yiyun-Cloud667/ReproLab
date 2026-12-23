import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import papa from 'papaparse'
import {zipSync,strToU8} from 'fflate'
import {openBaseline} from '../field.js'
import {makeWorkspace,openOwner,sources,openRunner} from '../workspace.js'
import {parseOriginal,suggest,convert,reproduce} from '../columns.js'
import {examine,verifyField,byClass,fieldFiles} from '../field.js'
import {identify} from '../../benchmark-core.js'
const table=`1,4.3,1
2,2.8,2
3,4.1,1
4,3.0,2
5,3.6,1
6,2.7,2
7,2.7,2
8,4.3,1
9,4.4,1
10,4.9,2`
const csv=Buffer.from(table)
const parse=x=>parseOriginal(Buffer.from(x),papa)
const build=async t=>{
 const {rows,spec}=convert(t,{...suggest(t),group:-1,split:-1,id:0,truth:2,x:[1]})
 return makeWorkspace(rows,'local',{name:'对照',license:'测试',preparation:spec})
}
const builtin=k=>makeWorkspace(JSON.parse(readFileSync(sources[k].file)),k)
test('headerless import preserves row 1, handles BOM and replays original bytes; IDs never auto-selected as features',async()=>{
 await assert.rejects(parse(table),/首行/)
 const raw=Buffer.from('\ufeff'+table)
 const t=await parseOriginal(raw,papa,true)
 assert.equal(t.rows.length,10);assert.equal(t.rows[0][0],'1')
 assert.deepEqual(suggest(t).x,[1,2])
 const a=await build(t)
 const b=await build(await parse('Id_number,reading,truth\n'+table))
 assert.deepEqual(a.runner,b.runner)
 assert.equal(a.owner.source.preparation.protocol,'RL-C2')
 assert.deepEqual((await openOwner(a.owner)).runner,a.runner)
 assert.deepEqual(await reproduce(raw,papa,a.owner.source.preparation),a.owner.rows)
 await assert.rejects(reproduce(csv,papa,a.owner.source.preparation),/摘要/)
 for(const id of ['Id_number','序号','record_no','Serial Number','样品编号']){
   const x=await parse(id+',value,truth\n'+table)
   assert.equal(suggest(x).id,0)
   assert.deepEqual(suggest(x).x,[1])
 }
})
test('only classes present in evaluation are averaged, missing denominators stay undefined',()=>{
 const rows=[{truth:'A'},{truth:'B'},{truth:'C'}]
 const x=byClass(rows,[rows[0],rows[2]],[{truth:'A',pred:'A'},{truth:'A',pred:'A'},{truth:'B',pred:'A'}])
 assert.deepEqual([x.hits,x.total,x.balanced,x.evaluated],[2,3,.5,2])
 assert.equal(x.classes[2].recall,null)
 assert.equal(x.classes[1].precision,null)
 assert.equal(x.classes[1].train,0)
 assert.equal(x.classes[1].recall,0)
})
test('field report uses only declared test samples and removes every colliding training source',async()=>{
 const w=await builtin('hydraulic'),r=await examine(w)
 assert.deepEqual([r.counts.overlap,r.counts.train,r.counts.eligible,r.initial.hits,r.isolated.hits,r.counts.changed],[44,1808,1764,441,441,0])
 assert.equal(r.removed.length,44)
 assert(r.changes.every(p=>!p.id.includes('reserve-')&&!r.removed.some(x=>x.id===p.nearest)))
 assert.deepEqual(r.changes.map(x=>x.id),w.owner.rows.filter(x=>x.split==='test').map(x=>x.id))
 assert.deepEqual(await verifyField(w.owner,r),r)
 await assert.rejects(examine(await openRunner(w.runner)))
})
test('replay rejects another workspace and edited predictions, membership or class scores even with a fresh digest',async()=>{
 const w=await builtin('iris'),r=await examine(w)
 await assert.rejects(verifyField((await builtin('wine')).owner,r))
 for(const mutate of [o=>o.changes[0].nearest='other',o=>o.isolated.balanced=0,o=>o.changes.pop(),o=>o.counts.overlap=1]){
   const bad=structuredClone(r);delete bad.digest;mutate(bad);bad.digest=await identify(bad)
   await assert.rejects(verifyField(w.owner,bad),/不符/)
 }
})
test('duplicate feature evidence, protected exports and actual class coverage after removing groups',async()=>{
 const rows=[['trA','a','train','α',2],['trB','b','train','α',6],['trC','t','train','β',3],['=cell','t','test','β',3],['+expr','u','test','α',6]].map(([id,group,split,truth,a])=>({id,group,split,truth,x:[a]}))
 const w=await makeWorkspace(rows)
 const r=await examine(w)
 assert.deepEqual([r.initial.hits,r.isolated.hits,r.isolated.classes[1].train,r.counts.changed],[2,1,0,1])
 assert.deepEqual(r.duplicateTrain,['trB'])
 const files=fieldFiles(w,r)
 assert(files['predictions.csv'].includes("'=cell")&&files['split.csv'].includes("'+expr"))
 assert.equal(JSON.parse(files['analysis.json']).changes[0].id,'=cell')
})

test('one ZIP restores a recomputed workspace, rejects replaced CSV, extra files, missing entries and bytes',async()=>{
 const w=await builtin('iris'),a=await examine(w)
 const fs=fieldFiles(w,a)
 const pack=m=>zipSync(Object.fromEntries(Object.entries(m).map(([k,v])=>[k,strToU8(v)])),{level:3})
 const ok=pack(fs)
 const {work,report}=await openBaseline(ok)
 assert.deepEqual(work.owner,w.owner);assert.deepEqual(report,a)
 await assert.rejects(openBaseline(pack({...fs,'classes.csv':'unexpected'})),/classes.csv/)
 await assert.rejects(openBaseline(pack({...fs,'more.csv':'unexpected'})),/复算包/)
 await assert.rejects(openBaseline(ok.slice(0,-1)),/复算包/)
 delete fs['README.txt']
 await assert.rejects(openBaseline(pack(fs)),/复算包/)
})

