// Aggregate only reverified, non-overlapping task sets under the same configuration.
// Local metadata and raw data are deliberately omitted. Score evidence never attests identity.
import {verifyPacket,maxArchive} from './packet.js'
import {checkFailure} from './assessment.js'
import {environment,identical} from './workspace.js'
import {modesText} from './export.js'
import {failureNames} from './records.js'
const keys=['tasks','planned','attempted','pass','partial','fail','stopped','pending','calls','replies','versionedReplies','firstPass','anyPass','tools']
const blank=fields=>Object.fromEntries(fields.map(k=>[k,0]))
const add=(a,b)=>{for(const k of Object.keys(a))a[k]+=b[k]}
const reject=reason=>{throw checkFailure('material','验收包汇总',reason)}
export async function verifyMany(files,callbacks={}){
 if(files.length<2||files.length>8||files.some(f=>f.size<22||f.size>maxArchive)||files.reduce((a,b)=>a+b.size,0)>maxArchive)reject('请选择 2 至 8 个验收包，合计不超过 64 MiB。')
 const totals=blank(keys),failures=blank(Object.keys(failureNames)),packs=[]
 const ids=new Set(),tasks=new Set(),runs=new Set(),datasets=new Set(),versions=new Set(),pending=new Set()
 let config,calibrated=0,reference=0
 for(const [i,file] of files.entries()){
   callbacks.signal?.throwIfAborted()
   const phase=stage=>callbacks.phase?.('第 '+(i+1)+' / '+files.length+' 包 · '+stage)
   let checked
   try{
     phase('读取验收包')
     checked=await verifyPacket(new Uint8Array(await file.arrayBuffer()),{...callbacks,phase})
   }catch(e){
     if(e.group)e.where='第 '+(i+1)+' 包 · '+e.where
     throw e
   }
   const {receipt:r,archive:{work,history,pick}}=checked
   const {report,records}=history[pick]
   const row=r.sections.submission||r.sections.reference
   if(!config)config=report.config
   if(!identical(config,report.config))reject('混入不同运行方式、模型、协议、预算或尝试次数的批次。请按相同配置分别汇总。')
   if(ids.has(r.runnerId)||datasets.has(work.owner.source.rowsHash))reject('第 '+(i+1)+' 包包含已计入的任务或原表。同一份实验请只选一次。')
   datasets.add(work.owner.source.rowsHash)
   ids.add(r.runnerId)
   for(const t of work.runner.tasks){
     if(tasks.has(t.taskId))reject('两份验收包包含相同的题目，请勿重复计入。')
     tasks.add(t.taskId)
   }
   for(const run of records.runs){
     const uid=run.events[0]?.runId
     if(!uid)continue
     if(runs.has(uid))reject('不同批次包含相同的运行编号，请核对原件。')
     runs.add(uid)
   }
   for(const v of report.summary.versions)versions.add(v)
   for(const item of r.pending)pending.add(item)
   add(totals,row);add(failures,row.failures)
   reference+=r.sections.reference.pass
   calibrated+=r.sections.calibration.calibrated
   packs.push({source:work.runner.kind==='local'?'local':'UCI '+work.runner.source.number,
     runnerId:r.runnerId,sourceEvidence:work.owner.source.preparation?'user-mapping':work.runner.kind==='local'?'provided':'builtin',
     referenceId:r.sections.reference.reportId,calibrationId:r.sections.calibration.reportId,selected:row,files:r.files,inputs:r.inputs})
 }
 if(['api','mlx'].includes(config.mode)&&(versions.size!==1||totals.versionedReplies<totals.replies))pending.add('version')
 return {protocol:'RL-V2',scope:'local-self-consistency',checkedAt:new Date().toISOString(),checks:'passed',
   environment,config,versions:[...versions],providerIdentity:'unverified',publication:'not-authorized',outboundRequests:0,
   cases:packs.length,reference,calibrated,totals,failures,pending:[...pending],packs}
}
export function aggregateMarkdown(s){
 const {config:c,totals:t}=s
 const quality=c.mode==='manual'?'仅含手动操作，不能证明执行人身份，不计为真实模型基线。':c.mode==='mlx'?'本机 MLX 轨迹，需另查权重与环境。':c.mode==='api'?'按文件声明的接口结果，尚需服务商记录核对身份和版本。':'仅含确定性参考或回环测试，不计为真实模型基线。'
 return `# ReproLab · 多份验收结果

${s.environment.release} · ${modesText[c.mode]} · ${s.checkedAt}
 
${quality} 共 ${s.cases} 份材料，${t.tasks} 个不重复任务。每包均从原始工作区重新验收。汇总时未调用外部模型。

- 参考通过 ${s.reference} / ${t.tasks} 题，校准符合预期 ${s.calibrated} / ${5*s.cases} 种，校准包括故意出错的方案。
- 首轮通过 ${t.firstPass} / ${t.tasks} 题，至少一次通过 ${t.anyPass} / ${t.tasks} 题。
- 尝试 ${t.attempted} / ${t.planned} 次，通过 ${t.pass}，部分完成 ${t.partial}，失败 ${t.fail}，停止 ${t.stopped}，未执行 ${t.pending}。
- ${c.model?'请求模型 '+c.model+'，协议 '+c.protocol+'。可识别的回传版本 '+(s.versions.join('、')||'未提供')+'。':'没有使用模型。'}每题 ${c.attempts} 次，每次限 ${c.budget.calls} 个请求。原记录含 ${t.calls} 个请求起点，连接探测另计。
- 失败及中止分类按尝试计。${Object.entries(s.failures).map(([k,n])=>failureNames[k]+' '+n).join('，')}。

| 原始来源 | 任务摘要前 12 位 | 首轮通过 | 至少一次 | 记录请求 | 工具动作 |
| --- | --- | --- | --- | --- | --- |
${s.packs.map(({source,runnerId,selected:g})=>'| '+(source==='local'?'自备材料':source)+' | '+runnerId.slice(0,12)+' | '+g.firstPass+' / '+g.tasks+' | '+g.anyPass+' / '+g.tasks+' | '+g.calls+' | '+g.tools+' |').join('\n')}

去重检查覆盖相同原表摘要、重复题目及同一运行编号，不能证明不同自备表来自独立采集或没有选择性汇报。请保留全部尝试，在研究记录中说明自备表来源与授权。复算一致不证明服务商、作者或模型身份。公开发布及第三方独立验收未核实。
`
}
