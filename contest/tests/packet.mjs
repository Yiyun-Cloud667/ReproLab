import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {strToU8,zipSync} from 'fflate'
import {makeWorkspace,sources} from '../workspace.js'
import {referenceCheck} from '../records.js'
import {assessment} from '../archive.js'
import {verifyPacket} from '../packet.js'
const a=await makeWorkspace(JSON.parse(readFileSync(sources.iris.file,'utf8')),'iris')
const first=await referenceCheck(a)
const {files}=await assessment(a,[first],0)
const pack=map=>zipSync(Object.fromEntries(Object.entries(map).map(([k,v])=>[k,strToU8(v)])),{level:3})
const z=pack(files)
test('portable pack rebuilds private answers, replays actions and offers only aggregate receipts',async()=>{
 const {receipt:r,archive}=await verifyPacket(z)
 assert.deepEqual(archive.work.owner,a.owner)
 assert.deepEqual(archive.history[0].report,first.report)
 assert.equal(r.sections.reference.firstPass,4)
 assert.equal(r.sections.calibration.tools,38)
 assert.equal(r.sections.calibration.calibrated,5)
 assert.equal(r.modelEvidence,null)
 assert.equal(r.providerIdentity,'unverified')
 assert.equal(r.outboundRequests,0)
 assert(r.pending.includes('baseline'))
 assert(!JSON.stringify(r).includes('truth'))
 const stop=new AbortController()
 await assert.rejects(verifyPacket(z,{signal:stop.signal,onProgress:()=>stop.abort()}),e=>e.name==='AbortError')
})
test('damaged and excessive inputs cannot become reviewed results',async()=>{
 for(const input of [z.subarray(10),z.subarray(0,z.length-1),new Uint8Array([...z,0]),pack({...files,'extra':'.'}),pack({...files,'../other':'x'})]){
   await assert.rejects(verifyPacket(input),e=>e.group==='material')
 }
 for(const offset of [30,50,16,z.length-8]){
   const copy=z.slice()
   copy[offset]^=2
   await assert.rejects(verifyPacket(copy),e=>e.group==='material')
 }
 const size=z.slice()
 const view=new DataView(size.buffer)
 // Central header and local header agree on the wrong length.
 const start=view.getUint32(size.length-6,true)
 view.setUint32(22,4,true);view.setUint32(start+24,4,true)
 await assert.rejects(verifyPacket(size),e=>e.group==='material')
})
test('missing versus revised files are attributed separately',async()=>{
 const {'runner.json':runner,...missing}=files
 assert(runner)
 await assert.rejects(verifyPacket(pack(missing)),e=>e.group==='material'&&e.where==='runner.json')
 for(const where of ['reference/report.json','calibration/records.json','ASSESSMENT.md','assessment.json']){
   await assert.rejects(verifyPacket(pack({...files,[where]:'{}'})),e=>e.group==='scoring'&&e.where===where)
 }
})

import {verifyMany,aggregateMarkdown} from '../summary.js'
test('do not pool the same tasks under different names, keep model claims absent from reference summaries',async()=>{
 const i=new Blob([z])
 const w=await makeWorkspace(JSON.parse(readFileSync(sources.wine.file,'utf8')),'wine')
 const y=await assessment(w,[await referenceCheck(w)],0)
 const wine=new Blob([pack(y.files)])
 const result=await verifyMany([i,wine])
 assert.deepEqual([result.reference,result.calibrated,result.totals.calls,result.totals.tools],[8,10,0,64])
 assert.deepEqual(result.pending,['baseline','rights','human','platforms'])
 assert(aggregateMarkdown(result).includes('不计为真实模型基线'))
 await assert.rejects(verifyMany([i,i]),/只选一次/)
 await assert.rejects(verifyMany([wine]),/2 至 8/)
 await assert.rejects(verifyMany([i,{size:650000000}]),/64 MiB/)
})
