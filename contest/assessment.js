// Both the CLI (a directory) and browser (an in-memory assessment) use this verifier.
// Filenames and the contents of every report are derived here, never from input paths.
import {strictJSON} from '../integrity.js'
import {exact,assert,identical,openOwner,openRunner,sizes,bytes,environment} from './workspace.js'
import {readyFiles,resultFiles,asJSON} from './export.js'
import {referenceCheck,review} from './records.js'
import {packIndex,packText} from './archive.js'
const sectionName={reference:'参考',calibration:'校准',submission:'提交'}
export function checkFailure(group,where,reason){
 return Object.assign(new Error(reason),{group,where})
}
const fail=(group,where)=>checkFailure(group,where,group==='material'?'缺少材料文件。':group==='environment'?'本机无法读取，请核对文件权限和可用空间。':'文件内容与逐步复算结果不一致。')
export async function inspectAssessment(read,{pause,signal,phase=()=>{},onProgress=()=>{},complete=()=>{}}={}){
 const used=new Set()
 let where='assessment.json'
 async function load(name,cap=sizes.records){
   where=name
   signal?.throwIfAborted()
   used.add(name)
   return read(name,cap)
 }
 const progress=async()=>{signal?.throwIfAborted();await pause?.()}
 try{
   phase('核对验收清单')
   const text=await load(where,65536)
   const index=strictJSON(text)
   const {inputs,sections}=index
   assert(exact(inputs,['reference','calibration','selection'])&&['reference','calibration'].every(x=>['saved','recalculated'].includes(inputs[x]))&&
      ['imported','this-session'].includes(inputs.selection))
   assert(index.protocol==='RL-P1'&&exact(sections,sections?.submission?['reference','calibration','submission']:['reference','calibration']))
   phase('从原始工作区重置四道题')
   const work=await openOwner(strictJSON(await load('private/workspace.json',2097152)))
   const peer=await openRunner(strictJSON(await load('runner.json',sizes.runner+16)))
   assert(identical(work.runner,peer.runner))
   for(const [name,content] of Object.entries(readyFiles(work)))assert(await load(name)===content)
   phase('单独运行无答案的参考流程')
   where='runner.json'
   const base=await referenceCheck(peer,{pause,signal,onProgress})
   const fresh=await review(work,base.records,{progress})
   const history=[],parts={},details={}
   for(const key of ['reference','calibration',...(sections.submission?['submission']:[])]){
     phase('回放'+sectionName[key]+'批次并重算产物')
     const records=strictJSON(await load(key+'/records.json'))
     const out=await review(work,records,{progress,onProgress})
     const mode=out.report.config.mode,summary=out.report.summary
     assert(key==='submission'?['fixture','api','manual','mlx'].includes(mode):key===mode)
     if(key==='reference'){
       assert(summary.firstPass===4)
       assert(identical(out.report.grades.map(g=>g.traceId),fresh.report.grades.map(g=>g.traceId)))
     }
     if(key==='calibration')assert(summary.calibrated===5)
     for(const [name,body] of Object.entries(resultFiles(work,records,out)))assert(await load(key+'/'+name)===body)
     parts[key]={records,...out}
     history.push({...parts[key],imported:true,saved:true,size:bytes(records)})
     const {firstPass,anyPass,tasks,planned,attempted,pass,partial,fail,stopped,pending,calibrated,calls,failures}=summary
     const events=records.runs.flatMap(r=>r.events)
     details[key]={mode,reportId:out.report.digest,recordsId:records.digest,firstPass,anyPass,tasks,planned,attempted,
        pass,partial,fail,stopped,pending,calibrated,calls,failures,
        tools:events.filter(e=>e.type==='tool').length,replies:summary.replies,versionedReplies:events.filter(e=>e.type==='reply'&&e.resolved).length,
        distinctVersions:summary.versions.length,attemptsPerTask:mode==='calibration'?null:records.config.attempts,callLimit:records.config.budget.calls}
   }
   phase('核对总表和文件清单')
   const generated=packIndex(work,parts,inputs)
   where='assessment.json'
   assert(text===asJSON(generated))
   assert(await load('ASSESSMENT.md')===packText(generated))
   where='assessment.json'
   await complete(used)
   signal?.throwIfAborted()
   const info={protocol:index.protocol,runnerId:index.runnerId,sections:Object.keys(parts),files:used.size,
     modelEvidence:parts.submission?.report.config.mode==='manual'?null:parts.submission?.report.config.mode??null,providerIdentity:'unverified',pending:generated.pending,checks:'passed'}
   // Deliberately omit file names supplied by the user, free text, API metadata, rows and labels from receipts.
   const receipt={protocol:'RL-V1',release:environment.release,grader:environment.grader,checkedAt:new Date().toISOString(),
     scope:'local-self-consistency',outboundRequests:0,checks:'passed',reset:'passed',files:info.files,runnerId:info.runnerId,
     inputs,sections:details,modelEvidence:info.modelEvidence,providerIdentity:info.providerIdentity,pending:info.pending,publication:'not-authorized'}
   return {archive:{work,history,pick:parts.submission?2:0},receipt,info}
 }catch(e){
   if(e.name==='AbortError'||e.group)throw e
   const group=e.code==='ENOENT'?'material':['EACCES','EIO','EMFILE','ENOMEM'].includes(e.code)?'environment':'scoring'
   throw fail(group,where)
 }
}
