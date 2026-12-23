// Personal saves retain all attempts. Assessment exports deliberately separate the
// executor and the owner, and distinguish pre-existing evidence from a later re-run.
import {identify} from '../benchmark-core.js'
import {openOwner,checkEnvelope,environment,assert,exact,bytes,sizes} from './workspace.js'
import {configFor,review,runSeries,referenceCheck} from './records.js'
import {asJSON,readyFiles,resultFiles} from './export.js'

export async function saveStudy(work,history,pick){
 assert(work.owner&&history.length>0&&history.length<=9&&history[pick],'需要已评分的工作区和至少一份运行记录。')
 const runs=history.map(x=>x.records)
 const size=bytes(work.owner)+runs.reduce((n,v)=>n+bytes(v),0)
 assert(size+1024<sizes.records,'批次合计超过 42 MiB。请单独保存工作区和各批记录。')
 const body={protocol:'RL-A1',workspace:work.owner,runs,pick}
 return {...body,digest:await identify(body)}
}
export async function openStudy(input,{progress,onProgress=()=>{}}={}){
 await checkEnvelope(input,'RL-A1')
 const {runs,pick}=input
 assert(exact(input,['protocol','workspace','runs','pick','digest'])&&Array.isArray(runs)&&runs.length>=1&&runs.length<=9&&
   Number.isInteger(pick)&&pick>=0&&pick<runs.length&&bytes(input)<=sizes.records,'存档格式、批次数或文件大小有误。')
 const work=await openOwner(input.workspace),history=[]
 const seen=new Set()
 for(const [i,records] of runs.entries()){
   assert(!seen.has(records.digest),'同一批记录重复，请使用原始存档。')
   seen.add(records.digest)
   onProgress({index:i,total:runs.length})
   const checked=await review(work,records,{progress})
   history.push({...checked,records,imported:true,size:bytes(records),saved:true})
 }
 return {work,history,pick}
}
export const pendingText={
 baseline:'没有真实模型基线。请使用本机版完成整批外部 API 运行。',
 unfinished:'接口批次有未执行的任务或中止。请保留本次故障证据，另行补测。',
 version:'未取得可识别的接口版本，或一批出现多个服务端模型版本。需核对服务商凭据。',
 identity:'模型和账号身份须通过独立的服务商记录核实。',
 rights:'公开前核对全部素材、接口响应的使用条件与代码授权。',
 human:'由另一位执行者在隔离环境按说明复现。',
 platforms:'取得公开授权后，核对魔搭与 GitHub 两处真实链接和版本。'
}
export function assessStatus(mode,info){
 const api=['api','mlx'].includes(mode)
 const pending=['rights','human','platforms']
 if(!api)pending.unshift('baseline')
 else{
   pending.unshift('identity')
   if(info.attempted!==info.planned||info.stopped||info.pending||info.calls===0)pending.unshift('unfinished')
   if(info.versions.length!==1)pending.unshift('version')
 }
 return pending
}
export function packIndex(work,parts,source){
 const selected=parts.submission||parts.calibration||parts.reference
 const mode=selected.report.config.mode,summary=selected.report.summary
 const pending=assessStatus(mode,summary)
 return {protocol:'RL-P1',environment,runnerId:work.runner.digest,ownerId:work.owner.digest,
   inputs:source,sections:Object.fromEntries(Object.entries(parts).map(([key,x])=>[key,{
     recordsId:x.records.digest,reportId:x.report.digest,mode:x.records.config.mode,summary:x.report.summary
   }])),pending,providerIdentity:'unverified',publication:'not-authorized'}
}
export function packText(index){
 const run=index.sections.submission
 const model=['api','mlx'].includes(run?.mode)
 return `# 本机验收包 · ReproLab ${environment.release}

本目录含答案和具体产物，仅供可信持有者保管。请勿整包交给执行者或直接上传。

- 给执行者的起始材料仅为 runner.json。请先核实转交权限。原始任务与来源说明见 README.md。
- private/workspace.json 是持有者的真值版本。
- reference 与 calibration 分别存放确定性示范和含故意错误的校准方案。每个目录提供 records.json、report.json、REPORT.md 和 results.csv。
- 参考记录${index.inputs.reference==='saved'?'沿用本页已有批次':'由打包时另行复跑，不能证明此前已经运行过参考流程'}。校准记录${index.inputs.calibration==='saved'?'沿用已有批次':'由打包时运行'}。
- ${run?(run.mode==='manual'?'submission 为手动复核轨迹，不能证明执行人身份，不计入模型基线。':run.mode==='mlx'?'submission 是本机 MLX 记录，核对权重和环境后使用。':model?'submission 是所选接口批次，来源和模型按文件声明，须独立核实。':'submission 仅为本机测试服务记录，不计作真实模型基线。'):'此包只含参考与校准，不提供真实模型基线。'}
- 参考通过 ${index.sections.reference.summary.firstPass} / 4 题。评分符合预期 ${index.sections.calibration.summary.calibrated} / 5 个方案。${model?'所选模型批次首轮通过 '+run.summary.firstPass+' / '+run.summary.tasks+' 题。':''}

## 复查方法

解压后在同版本本机包或源码根目录执行 ${'\x60'}node contest/validate.mjs 验收包目录${'\x60'}。该命令从原始材料重建起点、离线执行参考、重放本包所有尝试，逐文件核对分项结果。运行成功只表示包内证据自洽。另可用 ${'\x60'}node contest/cli.mjs replay 工作区路径 轨迹路径 全新目录${'\x60'} 检查单个批次。

## 待核实

${index.pending.map(key=>'- '+pendingText[key]).join('\n')}
`
}
function locate(items,mode,n){
 return [...items].reverse().find(x=>x.report.config.mode===mode&&(mode==='reference'?x.report.summary.firstPass===n:x.report.summary.calibrated===n))
}
export async function assessment(work,history,pick,callbacks={}){
 assert(work.owner&&history[pick],'请先取得持有者工作区和待验收的记录。')
 const selected=history[pick]
 const available=history.slice(0,pick+1)
 const ref=locate(available,'reference',4)
 const cal=locate(history,'calibration',5)
 const parts={}
 const progress=async()=>{
   callbacks.signal?.throwIfAborted()
   await callbacks.pause?.()
   callbacks.signal?.throwIfAborted()
 }
 const check=async records=>({records,...await review(work,records,{progress})})
 callbacks.phase?.('复核参考轨迹')
 parts.reference=ref?await check(ref.records):await referenceCheck(work,callbacks)
 callbacks.phase?.('检查 5 个校准方案')
 parts.calibration=await check(cal?.records||await runSeries(work,configFor('calibration'),callbacks))
 await progress()
 assert(parts.reference.report.summary.firstPass===4&&parts.calibration.report.summary.calibrated===5,'参考或评分校准未通过，打包已停止。')
 if(['api','fixture','manual','mlx'].includes(selected.report.config.mode)){
   callbacks.phase?.('复算所选执行记录')
   parts.submission=await check(selected.records)
 }
 const index=packIndex(work,parts,{reference:ref?'saved':'recalculated',calibration:cal?'saved':'recalculated',selection:sessionSource(selected)})
 const files={...readyFiles(work),'assessment.json':asJSON(index),'ASSESSMENT.md':packText(index)}
 for(const [name,item] of Object.entries(parts)){
   for(const [file,content] of Object.entries(resultFiles(work,item.records,item)))files[name+'/'+file]=content
 }
 return {index,files}
}
function sessionSource(selected){return selected.imported?'imported':'this-session'}
