import {caps,faults} from '../agent/config.js'
import {machine,recipe,stepFingerprint,seriesRequest,dualVersion,encodeAction} from './machine.js'
import {assert,exact,identical,environment} from './workspace.js'
import {integer,options} from './batch.js'
const id=v=>typeof v==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v)
const date=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v
export const assertRun=(v,msg='运行记录的顺序、字段或版本有误。')=>assert(v,msg)
const correctionsText='Invalid action. Copy one complete object exactly from available_actions. No other text.'
const usage=x=>exact(x,['input','output','total'])&&Object.values(x).every(v=>v===null||integer(v,2e9))
const resolved=(x,m)=>x===null||x===m||typeof x==='string'&&x.startsWith(m+'-')&&/^-\d{4}-?\d{2}-?\d{2}$/.test(x.slice(m.length))
export async function replayTrial(task,run,cfg,progress){
 const {events,result,error}=run,api=!!cfg.model
 assertRun(Array.isArray(events)&&events.length<=1+4*caps.turns&&(result===null?Object.hasOwn(faults,error):error===null))
 if(!events.length){
    assertRun(error&&result===null)
    return {replayed:0,samples:[]}
 }
 const manual=cfg.mode==='manual'
 const begin=events[0]
 const fields=['type','runId','id','kind','started','mode','model','protocol','prompt','revision','limit','elapsedMs']
 if(api)fields.push('node')
 if(manual){fields.push('restored');assertRun(integer(begin?.restored,events.length-1))}
 assertRun(exact(begin,fields)&&begin.type==='begin'&&id(begin.runId)&&date(begin.started)&&
   begin.id===run.taskId&&begin.kind==='series'&&begin.mode===cfg.mode&&begin.model===cfg.model&&begin.protocol===cfg.protocol&&
   begin.prompt===(cfg.renderer||environment.prompt)&&begin.revision===environment.release&&begin.limit===cfg.budget.calls&&integer(begin.elapsedMs)&&
   (!api||typeof begin.node==='string'&&/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(begin.node)))
 if(manual)assertRun(!!result&&!error&&events.length<=32,'手动操作未完成，请先提交本题。')
 const m=machine(task),actions=api||manual?null:recipe(task,run.strategy)
 let last=begin.elapsedMs,turn=0,retries=0,corrections=0,completion=null,state=api?'call':'tool',next,feedback=null,input
 const samples=[]
 for(const e of events.slice(1)){
   assertRun(!completion&&integer(e?.elapsedMs)&&e.elapsedMs>=last)
   last=e.elapsedMs
   const test=(type,extra)=>assertRun(e.type===type&&e.turn===turn&&exact(e,['type','turn','elapsedMs',...extra]))
   if(state==='call'){
     assertRun(++turn<=caps.turns)
     test('call',['available','inputDigest'])
     input=m.message(turn,feedback)
     assertRun(identical(e.available,[...new Set(input.available_actions.map(a=>a.tool))])&&e.inputDigest===await stepFingerprint(input,cfg),'模型可用动作或请求摘要与回放不符。')
     state='reply'
   }else if(state==='reply'){
     if(e.type==='request_error'){
       test('request_error',['ms','code','retryMs'])
       assertRun(integer(e.ms)&&Object.hasOwn(faults,e.code))
       if(e.retryMs!==null){
         assertRun(['limit','provider'].includes(e.code)&&integer(e.retryMs,10000)&&++retries<=caps.retries&&turn<caps.turns)
         state='call'
       }else{assertRun(error===e.code||['broken','cancelled','deadline'].includes(error));state='end'}
     }else{
       test('reply',['ms','usage','action','resolved'])
       assertRun(integer(e.ms)&&usage(e.usage)&&resolved(e.resolved,cfg.model))
       if(cfg.mode==='mlx'){
         const {input,output,total}=e.usage
         assertRun(e.resolved===cfg.model&&input>0&&input<=24576&&output>0&&output<=cfg.budget.maxOutput&&total===input+output&&e.ms<=cfg.budget.perCallMs,'本机模型、用量或单次预算不匹配。')
       }
       next=e.action
       if(next===null)state='correction'
       else{assertRun(m.choices().some(c=>identical(c,next)));feedback=null;state='tool'}
     }
   }else if(state==='correction'){
     test('correction',['code'])
     assertRun(e.code==='bad_action')
     feedback=correctionsText
     state=++corrections>caps.corrections?'end':'call'
     if(state==='end')assertRun(['correction','broken','cancelled','deadline'].includes(error))
   }else{
     assertRun(state==='tool')
     if(!api){
       next=manual?e.action:actions[turn]
       input=m.message(++turn,null)
       if(manual)assertRun(m.choices().some(c=>identical(c,next)),'手动操作不符合当前步骤，请检查轨迹。')
     }
     test('tool',['ms','action','observation'])
     assertRun(integer(e.ms)&&identical(e.action,next),'执行动作与选定动作不一致。')
     const {observation,final}=await m.perform(e.action,options(cfg,progress))
     assertRun(identical(e.observation,observation),'工具返回值与本地重算不一致。')
     samples.push({turn,input:seriesRequest(input,cfg).input,action:cfg.renderer===dualVersion?encodeAction(e.action):e.action,observation})
     completion=final
     state=api?'call':'tool'
   }
 }
 if(result){
   if(cfg.mode==='mlx')assertRun(result.elapsedMs<=cfg.budget.runMs,'本机任务超时。')
   assertRun(completion&&integer(result.elapsedMs)&&result.elapsedMs>=last&&
    identical(result,{type:'result',runId:begin.runId,calls:api?turn:0,retries,corrections,...completion,elapsedMs:result.elapsedMs}),
    '提交的诊断、运行预算、原始或修正预测与回放不一致。')
 }else{
   assertRun(error&&(!completion||['broken','cancelled','deadline','internal'].includes(error)))
   if(error==='budget')assertRun(turn===caps.turns&&state==='call')
   if(error==='correction')assertRun(corrections>caps.corrections)
 }
 return {replayed:samples.length,samples}
}
