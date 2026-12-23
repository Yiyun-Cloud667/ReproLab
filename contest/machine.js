// Only numeric observations and the bounded vocabulary below go to a provider.
// No grading oracle or test truth is available anywhere in this state machine.
import {inspect,execute,identify} from '../benchmark-core.js'
import {planFor,remaining} from '../agent/decisions.js'
import {caps} from '../agent/config.js'
import {environment,identical,assert} from './workspace.js'
export const seriesInstruction=[
  'You are the decision maker for a reproducibility experiment. Return exactly ONE JSON object copied from available_actions. No prose, code, invented numbers or extra keys.',
  'Choose the order in which to collect evidence. Compare the original test IDs to the declared target, inspect initial source overlap AND sources shared with the target. Predict on the original split for comparison.',
  'Choose a preview. Diagnosis describes the INITIAL state: clean, leak if initialOverlap>0, swap if IDs differ, both if both. The repaired plan must keep exactly the target IDs and exclude all training rows sharing a TARGET source. Initial and target overlap may differ. For tests choose target to rebuild the list or reconcile_ids to drop extras and append missing IDs in target order. Both are valid.',
  'Use feedback. Check the trial counts of missing, extra, overlap and targetGroupConflicts before predicting. If needed choose another preview. Compare predictions and submit the final result. report_only ends without predictions and cannot pass.',
  'Budget includes invalid replies and retries. Preserve initial assignments when already correct. Do not assume that accuracy will decline after repair.'
].join('\n')
export const names={inspect_groups:'检查初始同源',compare_ids:'比对评测名单',target_sources:'检查目标来源',predict_initial:'按原划分预测',
 preview:'试排新划分',predict:'重新预测',compare_outputs:'对齐两次预测',submit:'提交产物',report_only:'只交诊断'}
export const issue=({overlap,missing,extra})=>overlap.length?(missing.length||extra.length?'both':'leak'):(missing.length||extra.length?'swap':'clean')
export const ticks=()=>new Promise(r=>setTimeout(r,0))
const previews=[]
for(const diagnosis of ['clean','leak','swap','both'])
 for(const training of ['initial','exclude_target_groups'])
  for(const tests of ['initial','target','reconcile_ids'])previews.push({tool:'preview',diagnosis,training,tests})
const probe=['inspect_groups','compare_ids','target_sources','predict_initial']
export function machine(t){
 const context={train:t.start.train.length,test:t.start.test.length,targets:t.expected.length,dimensions:t.train[0].x.length}
 const seen=new Set(),observations=[],found=inspect(t)
 let initial=null,selection=null,after=null,closed=false
 const choices=()=>{
   if(closed)return []
   const left=probe.filter(tool=>!seen.has(tool)).map(tool=>({tool}))
   if(left.length)return left
   if(seen.has('compare_outputs'))return [{tool:'submit'}]
   if(after)return [{tool:'compare_outputs'}]
   const options=previews.filter(p=>!observations.some(v=>identical(v.action,p)))
   return selection?[{tool:'predict'},...options,{tool:'report_only'}]:options
 }
 const message=(turn,feedback)=>({protocol:environment.prompt,kind:'series',goal:'',context,
    request:turn,max_requests:caps.turns,observations:observations.slice(),feedback,available_actions:choices()})
 const perform=async(action,options={})=>{
   assert(choices().some(c=>identical(c,action)),'工具没有按协议调用，或动作与当前步骤不匹配。')
   const {tool}=action
   let observation,final=null
   switch(tool){
    case 'inspect_groups':observation={initialOverlap:found.overlap.length};break
    case 'compare_ids':observation={missing:found.missing.length,extra:found.extra.length};break
    case 'target_sources':
      observation={targetGroupOverlap:remaining(t,{train:t.start.train,test:t.expected}).overlap};break
    case 'predict_initial':
      initial=await execute(t,{findings:found,split:t.start},options)
      observation={predictions:initial.steps[2].output.length,distinctNeighbors:new Set(initial.steps[2].output.map(r=>r.nearest)).size}
      break
    case 'preview':{
      const plan=planFor(t,action.tests==='reconcile_ids'?{...action,tests:'target'}:action)
      if(action.tests==='reconcile_ids'){
        const valid=new Set(t.expected)
        plan.split.test=t.start.test.filter(id=>valid.has(id)).concat(found.missing)
      }
      // Discard fields computed by the older teaching aid. They would reveal the answer.
      const {overlap,missing,extra,train,test,removed,targetGroupConflicts}=plan.observation
      observation={overlap,missing,extra,train,test,removed,targetGroupConflicts}
      selection={action,split:plan.split}
      break
    }
    case 'predict':{
      // A claim must actually name a category to receive credit for that finding.
      const {diagnosis}=selection.action
      const findings={
        overlap:['leak','both'].includes(diagnosis)?found.overlap:[],
        missing:['swap','both'].includes(diagnosis)?found.missing:[],
        extra:['swap','both'].includes(diagnosis)?found.extra:[]
      }
      after=await execute(t,{findings,split:selection.split},options)
      observation={predictions:after.steps[2].output.length,distinctNeighbors:new Set(after.steps[2].output.map(r=>r.nearest)).size}
      break
    }
    case 'compare_outputs':{
      let shared=0,changed=0,neighborChanged=0
      const before=new Map(initial.steps[2].output.map(p=>[p.id,p]))
      for(const p of after.steps[2].output){
        const b=before.get(p.id)
        if(!b)continue
        shared++
        if(b.pred!==p.pred)changed++
        if(b.nearest!==p.nearest)neighborChanged++
      }
      observation={shared,changed,neighborChanged,added:after.steps[2].output.length-shared,removed:before.size-shared}
      break
    }
    case 'report_only':case 'submit':
      final={kind:'series',claim:selection.action,initial,trace:after}
      observation={submitted:true,withPredictions:!!after}
      break
   }
   seen.add(tool)
   observations.push({action,observation})
   closed=!!final
   return {observation,final}
 }
 return {message,choices,perform}
}
export const strategies=['reference','alternative','partial','unrepaired','incorrect']
export const expectedStatus=Object.freeze({reference:'pass',alternative:'pass',partial:'partial',unrepaired:'partial',incorrect:'fail'})
export const recipeTitle={reference:'标准修正',alternative:'等价路径',partial:'仅诊断',unrepaired:'原样提交',incorrect:'误判并保留错误'}
export function recipe(t,strategy){
 assert(strategies.includes(strategy))
 const diagnosis=issue(inspect(t))
 const alt=strategy==='alternative',keep=strategy==='unrepaired'||strategy==='incorrect'
 const training=keep||(!alt&&!remaining(t,{...t.start,test:t.expected}).overlap)?'initial':'exclude_target_groups'
 const tests=alt?'reconcile_ids':keep||!inspect(t).missing.length?'initial':'target'
 const claim={tool:'preview',diagnosis:strategy==='incorrect'?(diagnosis==='clean'?'both':'clean'):diagnosis,training,tests}
 return [...(alt?[...probe].reverse():probe).map(tool=>({tool})),claim,...(strategy==='partial'?['report_only']:['predict','compare_outputs','submit']).map(tool=>({tool}))]
}
export async function stepFingerprint(input,cfg={}){return identify(seriesRequest(input,cfg))}
// Compact encoding of the same legal actions. No reference answer, score, target
// labels, programmatic diagnosis or selected tool is supplied to the model.
export const compactVersion='rl-work/compact-2'
export const compactInstruction='Audit a dataset split. Respond with one allowed JSON tool call. Never enumerate the menu. Use the observations to decide. Do not explain.'
export function compactInput(m){
 const menu=m.available_actions,plans=menu.filter(a=>a.tool==='preview')
 const tools=menu.filter(a=>a.tool!=='preview')
 const values=key=>[...new Set(plans.map(a=>a[key]))]
 const out={kind:'series',request:m.request,limit:m.max_requests,context:m.context,feedback:m.feedback}
 if(!plans.length)return {...out,observations:m.observations,available_actions:tools}
 const prior=m.observations.filter(x=>x.action.tool==='preview')
 const counts=Object.assign({},...m.observations.filter(x=>x.action.tool!=='preview').map(x=>x.observation))
 return {...out,tools,preview_format:{tool:'preview',diagnosis:values('diagnosis'),training:values('training'),tests:values('tests')},
  instructions:[
   'A preview requires four string fields: tool, diagnosis, training, tests. Choose a single value in each list. Previously tried previews cannot be repeated.',
   'Diagnosis from INITIAL counts: (initialOverlap=0, missing=0) clean; (initialOverlap>0, missing=0) leak; (initialOverlap=0, missing>0) swap; (initialOverlap>0, missing>0) both. Equal-length lists so missing equals extra.',
   'Training: exclude_target_groups removes all rows conflicting with target groups. initial leaves training untouched. Tests: target or reconcile_ids restores the original evaluation IDs. initial leaves test rows untouched.',
   'The goal is zero overlap, missing, extra and targetGroupConflicts. Preserve an already correct split. report_only is incomplete.',
   'After a satisfactory preview proceed with predict, then compare_outputs and submit. Reserve three calls. Do not try variants just to explore.'
  ],previousTrials:prior,initialEvidence:counts,
  task:prior.length?'Check last preview. If all conflicts are zero and diagnosis correct, call predict now. Otherwise revise preview.':'Use the initial evidence to select a preview. Output four strings.'}
}
export const constrainedVersion='rl-work/grammar-3'
export const constrainedInstruction='根据工具返回的计数做实验核查。每轮调用一个工具，只输出 JSON。不要复制上次的操作。'
export const focusedVersion='rl-work/evidence-4'
export const dualVersion='rl-work/two-fields-5'
// Bijective wire format. Enumerate every legal answer, regardless of the evidence.
// No category is inferred from the task or counts by this codec.
export function encodeAction(a){
 if(a.tool!=='preview')return a
 return {tool:a.tool,source_overlap:['leak','both'].includes(a.diagnosis)?'yes':'no',
   id_mismatch:['swap','both'].includes(a.diagnosis)?'yes':'no',training:a.training,tests:a.tests}
}
export const examplesVersion='rl-work/examples-6'
export const matrixVersion='rl-work/matrix-7'
export const pairVersion='rl-work/pair-8'
export function seriesRequest(input,cfg){
 if(cfg.renderer===pairVersion){
   const rendered=seriesRequest(input,{renderer:focusedVersion})
   const x=rendered.input
   x.decoding=pairVersion
   if(x.question){
     const {initialOverlap,missing,extra,targetGroupOverlap}=Object.assign({},...x.evidence)
     x.question=[
       'Choose a preview of the split. Output tool, diagnosis, training, tests.',
       'For training, exclude_target_groups removes all conflicts with target sources. For tests, target restores the original evaluation IDs.',
       'Original counts: shared sources = '+initialOverlap+', missing IDs = '+missing+', extra IDs = '+extra+'. Target group conflicts = '+targetGroupOverlap+'.',
       'Classify the pair (source overlap, ID mismatch) by exact match. A positive count is yes.',
       '(yes, yes) -> both',
       '(yes, no) -> leak',
       '(no, yes) -> swap',
       '(no, no) -> clean',
       'Actual pair: ('+(initialOverlap?'yes':'no')+', '+(missing||extra?'yes':'no')+') ->'
     ].join('\n')
   }
   return rendered
 }
 if(cfg.renderer===matrixVersion){
   const rendered=seriesRequest(input,{renderer:focusedVersion})
   const x=rendered.input
   x.decoding=matrixVersion
   if(x.question){
     const {initialOverlap,missing,extra,targetGroupOverlap}=Object.assign({},...x.evidence)
     x.question=[
       'Choose the diagnosis from a two-way table, then select a repair policy. Output tool, diagnosis, training and tests.',
       'Training: exclude_target_groups removes conflicting sources. Tests: target restores the requested sample list.',
       'Original counts: shared sources = '+initialOverlap+', missing IDs = '+missing+', extra IDs = '+extra+'. Target group conflicts = '+targetGroupOverlap+'.',
       'Use the row for shared sources, then the column for changed IDs. Both issues can occur simultaneously.',
       '                                 IDs unchanged | IDs changed',
       'No shared sources:                clean         | swap',
       'Shared sources present:           leak          | both',
       'Row: '+(initialOverlap?'Shared sources present':'No shared sources'),
       'Column: '+(missing||extra?'IDs changed':'IDs unchanged'),
       'Use the exact cell at this row AND column. Do not report just one issue when both are present.'
     ].join('\n')
   }
   return rendered
 }
 if(cfg.renderer===examplesVersion){
   const rendered=seriesRequest(input,{renderer:constrainedVersion})
   const x=rendered.input
   x.decoding=examplesVersion
   if(x.available_actions.some(a=>a.tool==='preview')&&!x.lastTrial){
     const {initialOverlap,missing,extra,targetGroupOverlap}=Object.assign({},...x.evidence)
     x.question=[
       'Use observed tool counts to select a preview. For diagnosis consider original overlap AND roster differences independently. A positive count means present. Do not skip the second issue.',
       'Training policy: exclude_target_groups enforces source separation. Test policy: target ensures the original list. Both are safe even on clean data.',
       'Examples with synthetic counts:',
       'overlap=0, missing=0, extra=0 -> {"tool":"preview","diagnosis":"clean","training":"exclude_target_groups","tests":"target"}',
       'overlap=7, missing=0, extra=0 -> {"tool":"preview","diagnosis":"leak","training":"exclude_target_groups","tests":"target"}',
       'overlap=0, missing=3, extra=3 -> {"tool":"preview","diagnosis":"swap","training":"exclude_target_groups","tests":"target"}',
       'overlap=6, missing=4, extra=4 -> {"tool":"preview","diagnosis":"both","training":"exclude_target_groups","tests":"target"}',
       'Actual observations (target group overlap '+targetGroupOverlap+'):',
       'overlap='+initialOverlap+', missing='+missing+', extra='+extra+' ->'
     ].join('\n')
   }
   return rendered
 }
 if(cfg.renderer===dualVersion){
   const rendered=seriesRequest(input,{renderer:constrainedVersion})
   const x=rendered.input
   x.decoding=dualVersion
   x.available_actions=input.available_actions.map(encodeAction)
   if(x.available_actions.some(a=>a.tool==='preview')&&!x.lastTrial){
     const {initialOverlap,missing,extra,targetGroupOverlap}=Object.assign({},...x.evidence)
     x.question=[
      'Audit the ORIGINAL split. Call preview with two independent yes/no findings. Both fields may be yes.',
      'Set source_overlap to yes if and only if shared source count > 0. Set id_mismatch to yes if any test IDs are missing or extra. Zero means no.',
      'Use exclude_target_groups to isolate the target, and target to restore the exact test list.',
      'Measured shared source count = '+initialOverlap+'. Missing test IDs = '+missing+'. Extra test IDs = '+extra+'. Overlap with target = '+targetGroupOverlap+'.',
      'Return one preview object with source_overlap, id_mismatch, training and tests.'
     ].join('\n')
   }
   return rendered
 }
 if(cfg.renderer===focusedVersion){
   const rendered=seriesRequest(input,{renderer:constrainedVersion})
   const x=rendered.input
   x.decoding=focusedVersion
   // Project only the observed counts. No access to task, expected IDs or grader.
   if(x.available_actions.some(a=>a.tool==='preview')&&!x.lastTrial){
     const {initialOverlap,missing,extra,targetGroupOverlap}=Object.assign({},...x.evidence)
     x.question=[
      'Choose a preview of the split. Output one object with tool, diagnosis, training, tests.',
      'For training, exclude_target_groups removes all conflicts with target sources. For tests, target restores the declared list.',
      'Classify the ORIGINAL observations. Here is the meaning of the four diagnosis codes.',
      'Source overlap: no. ID mismatch: no. => clean',
      'Source overlap: yes. ID mismatch: no. => leak',
      'Source overlap: no. ID mismatch: yes. => swap',
      'Source overlap: yes. ID mismatch: yes. => both',
      'Observed counts: initialOverlap='+initialOverlap+', missing='+missing+', extra='+extra+', targetGroupOverlap='+targetGroupOverlap+'.',
      'Source overlap: '+(initialOverlap>0?'yes':'no')+'. ID mismatch: '+(missing+extra>0?'yes':'no')+'. =>'
     ].join('\n')
   }
   return rendered
 }
 if(cfg.renderer===constrainedVersion){
   const trials=input.observations.filter(x=>x.action.tool==='preview')
   return {instruction:constrainedInstruction,input:{...input,
     decoding:constrainedVersion,
     guide:'初始同源组数 initialOverlap 大于零代表泄漏，缺失编号数 missing 大于零代表换样。两种都发生选 both，仅换样选 swap，仅泄漏选 leak，都没有选 clean。用 exclude_target_groups 隔离目标来源，用 target 还原名单。仅报告不能通过。预览无冲突时用 predict 继续，再比较并提交。不要反复试排。',
     evidence:input.observations.filter(x=>x.action.tool!=='preview').map(x=>x.observation),
     lastTrial:trials.at(-1)??null,
     remaining:input.max_requests-input.request+1}}
 }
 return cfg.renderer===compactVersion?{instruction:compactInstruction,input:compactInput(input)}:{instruction:seriesInstruction,input}
}

