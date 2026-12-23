import {identify} from '../benchmark-core.js'
import {caps,revision} from './config.js'
import {decisions,matchAction,promptVersion} from './decisions.js'
const check=(x,t='决策记录与本次材料或执行顺序不符。')=>{if(!x)throw Error(t)}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k))
const int=(n,upper=1e9)=>Number.isSafeInteger(n)&&n>=0&&n<=upper
const ticks=()=>new Promise(resolve=>setTimeout(resolve,0))
export const projectionId=body=>identify(body.kind==='bench'?body.task:body.audit)
export async function receipt(events,final,localId){
  const {trace,...rest}=final
  const result=trace?{...rest,traceDigest:await identify(trace)}:rest
  const body={protocol:'RL-AG1',localId,events,result}
  return {...body,digest:await identify(body)}
}
// Reproduce all actions locally against the actual material. A receipt demonstrates
// consistency of the saved records. It does not cryptographically attest a provider.
export async function replay(saved,body,localId,progress=ticks){
  check(exact(saved,['protocol','localId','events','result','digest'])&&saved.protocol==='RL-AG1','请选择成功运行后导出的 decisions.json。')
  const {digest,...unsigned}=saved
  check(await identify(unsigned)===digest,'记录的摘要不一致，请找回原始文件。')
  check(saved.localId===localId,'材料已变化。请选择生成这份记录时使用的原任务。')
  const {events,result}=saved
  check(Array.isArray(events)&&events.length>1&&events.length<=1+4*caps.turns)
  const begin=events[0]
  check(exact(begin,['type','runId','id','kind','started','mode','model','protocol','prompt','revision','limit','elapsedMs']))
  check(begin.type==='begin'&&begin.id===await projectionId(body)&&begin.kind===body.kind&&['fixture','api'].includes(begin.mode))
  check(begin.prompt===promptVersion&&[revision,'1.1.0-rc.1'].includes(begin.revision)&&begin.limit===caps.turns&&int(begin.elapsedMs))
  check(['chat','responses','messages'].includes(begin.protocol)&&typeof begin.model==='string'&&/^[a-z0-9][a-z0-9_.:/-]{0,127}$/i.test(begin.model))
  check(typeof begin.started==='string'&&Number.isFinite(Date.parse(begin.started))&&typeof begin.runId==='string'&&/^[a-f0-9-]{36}$/.test(begin.runId))
  const m=decisions(body)
  let turn=0,i=1,retries=0,corrections=0,outcome,last=begin.elapsedMs
  const pull=(type,keys)=>{
    const x=events[i++]
    check(exact(x,['type','turn','elapsedMs',...keys])&&x.turn===turn&&x.type===type&&int(x.elapsedMs)&&x.elapsedMs>=last)
    last=x.elapsedMs
    return x
  }
  function corrected(code){
    check(pull('correction',['code']).code===code&&++corrections<=caps.corrections)
  }
  while(i<events.length){
    check(!outcome&&++turn<=caps.turns)
    const choices=m.choices()
    check(same(pull('call',['available']).available,[...new Set(choices.map(a=>a.tool))]))
    if(events[i]?.type==='request_error'){
      const r=pull('request_error',['code','ms','retryMs'])
      check(['limit','provider'].includes(r.code)&&int(r.ms)&&int(r.retryMs,10000)&&++retries<=caps.retries)
      continue
    }
    const reply=pull('reply',['usage','ms','action'])
    check(exact(reply.usage,['input','output','total'])&&Object.values(reply.usage).every(v=>v===null||int(v,2e9))&&int(reply.ms))
    if(reply.action===null){corrected('bad_action');continue}
    const action=matchAction(JSON.stringify(reply.action),choices)
    check(action&&same(action,reply.action),'记录中包含当前步骤不可用的模型动作。')
    const performed=pull('tool',['action','observation','ms'])
    check(same(performed.action,action)&&int(performed.ms))
    const {observation,final}=await m.perform(action,{
      executor:begin.mode==='fixture'?'local-fixture/langgraph':'api/langgraph',
      runtime:'ReproLab '+begin.revision+' · LangGraph.js 1.8.1 · '+begin.protocol+' · '+begin.model,progress
    })
    check(same(observation,performed.observation),'工具观测量与当前材料的本地复算不一致。')
    if(observation.valid===false)corrected('bad_plan')
    if(final)outcome=final
  }
  check(outcome&&result?.type==='result'&&result.calls===turn&&result.corrections===corrections&&result.retries===retries&&
    result.runId===begin.runId&&result.kind===outcome.kind&&int(result.elapsedMs)&&result.elapsedMs>=last)
  const keys=['type','calls','corrections','retries','runId','kind','elapsedMs']
  if(outcome.trace){
    check(exact(result,[...keys,'traceDigest'])&&await identify(outcome.trace)===result.traceDigest,'预测轨迹与记录不一致。')
  }else check(exact(result,[...keys,'priority','projectionId'])&&outcome.priority===result.priority&&outcome.projectionId===result.projectionId)
  return outcome
}

