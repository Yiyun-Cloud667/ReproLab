import {createKey,observedKey,identify,validateTask,validateKey,execute,verify,inspect} from '../../benchmark-core.js'
import {featureTable,featureCSV} from '../../experiment.js'
import {unpack,diagnose,pack} from '../../audit.js'
import {strictJSON,checkTrace} from '../../integrity.js'
import {projectAudit} from '../audit-view.js'
import {receipt,replay} from '../proof.js'
import {caps,ensure} from '../config.js'
export {featureCSV}
export const modeNames={both:'两类问题同时出现',clean:'无异常对照',leak:'同源跨集',swap:'名单等量替换'}
export async function example(mode='both'){
  const key=await createKey(featureTable(featureCSV,'sample.csv',window.Papa),mode)
  return bench(key.task,key,'合成质检实验',mode)
}
export async function bench(task,key,name,mode=null){
  validateTask(task)
  const id=await identify(task)
  if(key){
    await validateKey(key)
    if(key.taskId!==id)throw Error('验收文件与执行材料不匹配。原材料已保留，请核对编号。')
  }
  return {kind:'bench',id,name,task,key,mode}
}
export async function audit(task,name,origin=null){
  const safe=pack(unpack(task))
  const report=diagnose(safe)
  return {kind:'audit',id:await identify(safe),name,report,audit:projectAudit(report),task:safe,origin}
}
async function raw(file,limit){
  if(!file||!file.size)throw Error('文件为空，请重新选择。')
  if(file.size>limit*1024*1024)throw Error('文件超过 '+limit+' MiB，请分批整理后再试。')
  try{return new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())}
  catch{throw Error('文件读取失败，请选择 UTF-8 编码的文件。')}
}
export async function readJSON(file,limit=48){
  if(!/\.json$/i.test(file.name))throw Error('这里需要 JSON 文件。')
  return strictJSON(await raw(file,limit))
}
export async function importData(file,kind){
  const name=file.name
  if(kind==='audit'){
    if(!/\.json$/i.test(name))throw Error('预测表 CSV 请先在实验台导入并检查，再从报告进入 Agent。')
    const input=await readJSON(file)
    if(!input?.tables?.A)throw Error('请选择实验台保存的 ReproLab-task.json，报告或仅含特征的任务不能放在这里。')
    return audit(input,name)
  }
  if(!/\.(json|csv)$/i.test(name))throw Error('请选择数值特征 CSV、JSON 或 task.json。')
  const csv=/\.csv$/i.test(name)
  const src=await raw(file,csv?4:24)
  if(!csv&&!src.trimStart().startsWith('[')){
    const o=strictJSON(src,'执行文件')
    if(o?.keyDigest||o?.truth||o?.task)throw Error('此处只接收执行文件。请先选择 task.json，再单独添加验收文件。')
    if(o?.tables)throw Error('这是已保存的实验表。请在「预测表」里打开。')
    return bench(o,null,name)
  }
  const data=featureTable(src,name,window.Papa,{allowOverlap:true})
  const key=await observedKey(data)
  return bench(key.task,key,name,'observed')
}
export function requestFor(m,goal){
  // Never serialise the key or table material into a request.
  return m.kind==='bench'?{kind:m.kind,task:m.task,goal}:{kind:m.kind,audit:m.audit,goal}
}
export async function compileRun(m,events,result){
  if(!events.length||result.runId!==events[0].runId)throw Error('接收的记录不完整，无法复核。')
  return receipt(events,result,m.id)
}
export async function checkRun(m,saved,progress){
  const body=requestFor(m,'')
  if(m.kind==='audit')body.audit=projectAudit(diagnose(m.task))
  const phase=label=>progress?(done,total)=>progress(done,total,label):undefined
  const rebuilt=await replay(saved,body,m.id,phase('重放划分和预测'))
  const out={...rebuilt,saved}
  if(m.kind==='audit')return out
  const t=m.task
  checkTrace(rebuilt.trace)
  if(m.key){
    out.grade=await verify(m.key,rebuilt.trace,phase('验收逐条预测'))
    if(!out.grade.pass)return out
    const original=await execute(t,{findings:inspect(t),split:t.start},{progress:phase('复算初始命中')})
    const truth=new Map(m.key.truth.map(r=>[r.id,r.truth]))
    const selected=original.steps[2].output.filter(x=>truth.has(x.id))
    const hits=selected.filter(x=>truth.get(x.id)===x.pred).length
    out.before={hits,n:selected.length,unknown:t.start.test.length-selected.length}
  }
  return out
}
export function makePayload(m,goal){
  const body=JSON.stringify(requestFor(m,goal))
  ensure(new Blob([body]).size<=caps.taskBytes,'tooLarge')
  return body
}

