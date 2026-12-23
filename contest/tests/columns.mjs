import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import papa from 'papaparse'
import {parseOriginal,suggest,convert,partition,reproduce} from '../columns.js'
import {makeWorkspace,openOwner,openRunner} from '../workspace.js'
import {referenceCheck} from '../records.js'
import {identify} from '../../benchmark-core.js'

const data=readFileSync('contest/examples/winequality-red.csv')
const raw=await parseOriginal(data,papa)
const settings={...suggest(raw),truth:11,x:Array.from({length:11},(_,i)=>i),group:-1,split:-1}
const csv=`sample_id,partition,truth,source_id,测量 B,测量 A,pred,annotation
0001,train,A,r1,0.2,1,A,"comma,in cell"
0003,训练,B,r2,0.3,2,B,ignored raw notes
0002,test,B,r1,0.1,3,A,"unknown"
0005,评测,A,r4,0.5,1,A,
0004,训练集,A,r5,0.4,3,B,hidden`
const parse=x=>parseOriginal(Buffer.from(x),papa)
test('original unmodified UCI CSV, exact feature group holdout and deterministic browser score',async()=>{
 assert.equal(raw.sha256,'4a402cf041b025d4566d954c3b9ba8635a3a8a01e039005d97d6a710278cf05e')
 assert.equal(raw.delimiter,';')
 const {rows,spec,stats}=convert(raw,settings)
 assert.deepEqual(stats,{train:1282,test:317,dimensions:11,groups:1359,heldGroups:272,labels:6,unseen:0,unmeasured:0,removed:0,originalColumns:12,ignored:0})
 const w=await makeWorkspace(rows,'local',{name:'自主选择',license:'UCI 186',preparation:spec})
 assert.equal(w.runner.digest,'a8ca0cc80d6860a59669b45f02fca1081ad11a8948b51dcb97911cef6957b000')
 assert.deepEqual((await openOwner(w.owner)).runner,(await openRunner(w.runner)).runner)
 assert.deepEqual(rows,await reproduce(data,papa,spec))
 assert(!JSON.stringify(w.runner).includes('acidity'))
 assert(w.runner.source.change.includes('无法确认真实来源'))
 await assert.rejects(reproduce(Buffer.concat([data,Buffer.from('\n')]),papa,spec),/摘要/)
 const {report}=await referenceCheck(w)
 for(const g of report.grades){
   assert.equal(g.status,'pass')
   assert.equal(g.after.hits,152)
   assert.equal(g.after.known,317)
 }
 const changed=structuredClone(w.owner);changed.source.preparation.seed++
 delete changed.digest;changed.digest=await identify(changed)
 await assert.rejects(openOwner(changed),/种子/)
})
test('preserve ID strings and existing group overlap, drop excluded columns, keep original split',async()=>{
 const t=await parse(csv)
 const selected=suggest(t)
 assert.deepEqual(selected.x,[4,5])
 assert.equal(t.columns[6].blocked,true)
 const {rows,stats,spec}=convert(t,selected)
 assert.equal(rows[0].id,'0001')
 assert.equal(rows[0].x[1],1)
 assert.equal(stats.removed,1)
 assert.equal(stats.ignored,2)
 assert.equal(spec.seed,null)
 const w=await makeWorkspace(rows,'local',{name:'导入',license:'自测',preparation:spec})
 assert(!(JSON.stringify(w).includes('ignored raw notes')||JSON.stringify(w).includes('annotation')))
 assert.equal(w.exclusions,1)
 assert.deepEqual(rows,await reproduce(Buffer.from(csv),papa,spec))
})
test('column conflicts, missing numeric values, label copies, predicted columns, validation data and ambiguous input are refused',async()=>{
 const t=await parse(csv)
 for(const p of [{truth:0},{truth:-2},{x:[4,6]},{x:[4,4]},{group:-2},{split:-1,seed:4294967296},{x:[]},{x:[7]}])assert.throws(()=>convert(t,{...suggest(t),...p}))
 const missing=await parse(csv.replace('0.3,2','0.3,'))
 assert.throws(()=>convert(missing,{...suggest(t),x:[5]}),/第 2 条/)
 const check=await parse(csv.replace('0002,test','0002,val'))
 assert.throws(()=>convert(check,suggest(check)),/验证集/)
 const copy=await parse('truth,leak,other\n1,1.0,2\n1,1,2\n2,2,3\n2,2.0,5')
 assert.throws(()=>convert(copy,{...suggest(copy),group:-1,split:-1}),/等于真实类别/)
 await assert.rejects(parse('h,a,a\n0,0,0\n1,1,1\n2,2,2\n3,3,3'))
 await assert.rejects(parse('a,b;c\n1,0;1\n1,0;1\n1,0;1\n1,0;1'),/分隔符/)
})
test('seeded grouping holds entire groups and uses no labels',()=>{
 const ids=Array.from({length:101},(_,i)=>String(Math.floor(i/3)))
 const a=partition(ids,0),b=partition([...ids].reverse(),0),c=partition(ids,4294967295)
 assert.deepEqual(a,b)
 assert.notDeepEqual(a,c)
 assert.equal(a.size,7)
 assert.throws(()=>partition(['only','only'],2027))
 const {rows}=convert(raw,settings)
 const train=new Set(rows.filter(r=>r.split==='train').map(x=>x.group))
 assert(!rows.some(r=>r.split==='test'&&train.has(r.group)))
})
