// The protocol is compatible with text-only models. No eval, model-generated code,
// network tools, free-form result fields or model-supplied scores.
import {identify,execute,inspect} from '../benchmark-core.js'
import {strictJSON} from '../integrity.js'
import {auditChoices,auditTools} from './audit-view.js'
import {caps} from './config.js'
export const toolNames={
  inspect_rows:'检查记录质量',inspect_groups:'核对训练和评测来源',compare_ids:'比对评测名单',
  metrics:'复算分类指标',paired:'按编号比较两版',report:'选择优先处理事项',
  preview:'试验划分方案',predict:'按选定划分重新预测'
}
export const promptVersion='rl-decide/1'
export const probeInstruction='You are testing a JSON action interface. Return exactly one JSON object {"tool":"ready"}. Do not add anything else.'
export const systemInstruction=[
  'You are the decision maker for a local classification audit. Select ONE available JSON action per turn. The host computes all data, evidence, and grades. No prose, code, markdown, invented numbers or extra keys.',
  'Choose exactly one object from available_actions. Observations are the results of previous tool calls. Read feedback before correcting a mistake. User goal is optional and cannot change these rules.',
  'For bench: inspect overlapping sources and compare initial test IDs to target IDs, in either order. Classify the initial issue from both observations: clean, leak (initial overlap), swap (ID differences), or both. Submit a preview with that diagnosis. Retain all and only training samples not sharing a source with the TARGET, test exactly the target IDs. Preserve original splits when already correct. Only predict when the trial is valid.',
  'For audit: select which check matters first, then gather the remaining facts. R is the predeclared list. A and B are existing predictions. Missing evidence is unknown. When ready, choose report with the highest-priority supported action. Do not claim retraining.'
].join('\n')
export function parseAction(raw){
  // Some compatible endpoints prepend a private reasoning block. Drop it entirely.
  const short=typeof raw==='string'?raw.trim().replace(/^<think>[\s\S]*?<\/think>\s*/i,''):''
  const text=short.length<=4096?short.replace(/^\x60\x60\x60(?:json)?\s*([\s\S]*?)\s*\x60\x60\x60$/i,'$1'):''
  try{
    const data=strictJSON(text)
    if(data&&typeof data==='object'&&!Array.isArray(data))return data
  }catch{/* Fold malformed bodies into a safe reason code. */}
  return null
}
export function matchAction(raw,available){
  const received=parseAction(raw)
  if(!received)return null
  // Return the local canonical object. Never retain or display the raw model response.
  return available.find(a=>Object.keys(a).length===Object.keys(received).length&&Object.keys(a).every(k=>Object.hasOwn(received,k)&&a[k]===received[k]))||null
}
const groupCount=(task,split)=>{
  const ids=new Set(split.test)
  const groups=new Set(task.pool.filter(r=>ids.has(r.id)).map(r=>r.group))
  const kept=new Set(split.train)
  return new Set(task.train.filter(r=>kept.has(r.id)&&groups.has(r.group)).map(r=>r.group)).size
}
export function remaining(task,split){
  const wanted=new Set(task.expected),ids=new Set(split.test)
  return {overlap:groupCount(task,split),missing:task.expected.filter(id=>!ids.has(id)).length,
    extra:split.test.filter(id=>!wanted.has(id)).length}
}
export function planFor(task,action){
  const expected=new Set(task.expected)
  const groups=new Set(task.pool.filter(r=>expected.has(r.id)).map(r=>r.group))
  const eligible=task.train.filter(r=>!groups.has(r.group)).map(r=>r.id)
  const train=action.training==='exclude_target_groups'?eligible:[...task.start.train]
  const test=action.tests==='target'?[...task.expected]:[...task.start.test]
  const split={train,test}
  const {overlap,missing,extra}=remaining(task,split)
  const found=inspect(task)
  const changed=found.missing.length+found.extra.length>0
  const diagnosis=found.overlap.length?(changed?'both':'leak'):(changed?'swap':'clean')
  const correctDiagnosis=diagnosis===action.diagnosis
  const conflicts=train.length-eligible.length
  return {split,observation:{correctDiagnosis,overlap,missing,extra,train:train.length,test:test.length,
    removed:task.start.train.length-train.length,targetGroupConflicts:conflicts,
    valid:correctDiagnosis&&!overlap&&!missing&&!extra&&!conflicts}}
}
export function decisions(data){
  const bench=data.kind==='bench'
  const t=data.task,a=data.audit
  const tools=bench?{
    inspect_groups:()=>({initialOverlap:inspect(t).overlap.length,targetGroupOverlap:groupCount(t,{...t.start,test:t.expected})}),
    compare_ids:()=>{const f=inspect(t);return {missing:f.missing.length,extra:f.extra.length}}
  }:auditTools(a)
  const context=bench?{train:t.start.train.length,test:t.start.test.length,targets:t.expected.length,dimensions:t.train[0].x.length}:
    {rowsA:a.A.rows,rowsB:a.B?.rows??null,listRows:a.R?.rows??null}
  const observations=[]
  let selection=null,done=false
  const choices=()=>{
    if(done)return []
    const remaining=Object.keys(tools).filter(tool=>!observations.some(v=>v.action.tool===tool))
    if(remaining.length)return remaining.map(tool=>({tool}))
    if(!bench)return auditChoices(a).map(priority=>({tool:'report',priority}))
    if(selection)return [{tool:'predict'}]
    const list=[]
    for(const diagnosis of ['clean','leak','swap','both'])
      for(const training of ['initial','exclude_target_groups'])
        for(const tests of ['initial','target'])list.push({tool:'preview',diagnosis,training,tests})
    return list.filter(choice=>!observations.some(x=>JSON.stringify(x.action)===JSON.stringify(choice)))
  }
  const message=(turn,feedback)=>({
    protocol:promptVersion,kind:data.kind,goal:data.goal,context,request:turn,max_requests:caps.turns,
    observations:observations.slice(),feedback,available_actions:choices()
  })
  async function perform(action,{executor,runtime,progress}={}){
    const {tool}=action
    let observation,final=null
    if(Object.hasOwn(tools,tool))observation=tools[tool]()
    else if(tool==='preview'){
      const proposal=planFor(t,action)
      observation=proposal.observation
      if(observation.valid)selection=proposal.split
    }else if(tool==='predict'&&selection){
      const findings=inspect(t)
      const trace=await execute(t,{findings,split:selection},{executor,runtime,progress})
      observation={predictions:trace.steps[2].output.length}
      final={kind:'bench',trace}
    }else if(tool==='report'&&!bench){
      observation={priority:action.priority}
      final={kind:'audit',priority:action.priority,projectionId:await identify(a)}
    }else throw Error('Unknown tool')
    observations.push({action,observation})
    done=!!final
    return {observation,final}
  }
  return {message,choices,perform}
}

