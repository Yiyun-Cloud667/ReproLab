// Used by both the preview and the local HTTPS client. Never put provider secrets in a URL.
export const revision='1.2.0-rc.1'
export const caps=Object.freeze({
  turns:10, corrections:2, retries:2, maxOutput:2048, perCallMs:70000, runMs:300000,
  idleMs:30*60*1000, goalLength:400, replyBytes:512*1024, taskBytes:32*1024*1024, sessions:8
})
export const protocols={chat:'Chat Completions',responses:'Responses',messages:'Messages'}
export const faults=Object.freeze({
  mlx:'本机推理中断。请核对 MLX 环境与模型文件，再次连接。',
  question:'请勿在问题或对话历史中放入密钥。每条问题最多 1,500 字，请精简后再试。',
  proposal:'模型回复无法安全解析，或方案超出当前数据允许的范围。未执行任何实验。请明确方法和指标，或在本机编辑方案。',
  address:'请输入完整的公网 HTTPS 地址。地址里不能有账号、密钥、查询参数或片段。',
  local:'只连接公网 HTTPS 地址。请检查域名及解析结果，不能使用本机、保留地址或内网。',
  model:'请填写服务商的模型 ID，支持字母、数字、点、横线、下划线、冒号和斜杠。',
  secret:'密钥应使用服务商提供的原始值，请去掉 Bearer 前缀、空格或换行。',
  credentials:'地址或模型名里可能粘贴了密钥。请核对三项内容，密钥仅填在密码框内。',
  auth:'模型服务拒绝了认证。请核对密钥、账号所在地域和模型权限。',
  balance:'模型服务提示额度不足，请在服务商处核对账户。',
  path:'模型服务未找到地址或模型。请核对请求路径和模型 ID。',
  request:'模型服务不接受当前参数。请核对模型 ID、地址末尾和非流式文本接口支持情况。',
  limit:'模型服务暂时限流或配额不足。请稍后再试，或检查该模型的可用额度。',
  provider:'模型服务暂时不可用，请稍后再试。',
  redirect:'模型地址发生跳转，已停止转发。请直接填写服务商给出的最终 HTTPS 地址。',
  network:'无法连接模型服务，请检查网络和 API 地址。未确认的请求可能已计费。',
  dns:'无法解析域名，请核对 API 地址和本机网络。',
  tls:'无法验证服务端的 HTTPS 连接。请核对域名、证书和本机时间。',
  timeout:'本次请求超时，已停止等待。服务商可能仍计费，请检查后再试。',
  deadline:'本次运行已达到 5 分钟上限，后续调用已停止。',
  cancelled:'已停止继续调用。已发出的请求可能计费，当前结果没有通过验收。',
  envelope:'返回内容与选定的接口格式不符。请核对完整地址、文本回复和流式输出要求。',
  truncated:'模型输出达到上限或没有完整结束。请改用能简短返回 JSON 的模型。',
  refused:'模型没有返回可用回答。请检查模型权限或更换模型。',
  replySize:'响应超过 512 KiB，已停止读取。请选择能简短回答的模型。',
  probe:'已收到回复，但模型未按要求选择工具。请使用能遵循简短 JSON 指令的对话模型。',
  correction:'模型多次返回无效动作，运行已停止。请查看记录，调整指令或更换模型。',
  budget:'达到本次请求次数上限，尚未完成。请查看执行记录后重新运行。',
  expired:'连接已失效。请重新连接模型，当前材料仍在。',
  busy:'已有任务正在运行。请等它结束，或先停止当前任务。',
  capacity:'本机连接较多，请断开不再使用的连接后重试。',
  forbidden:'本机服务拒绝了请求。请使用启动器显示的地址打开，刷新后重试。',
  invalid:'请求材料或选项无效。请检查文件和输入，重新选择后再试。',
  tooLarge:'执行材料过大，请精简样本或特征。当前文件未发送到模型。',
  goal:'请精简研究问题，删除网址、密钥或其他敏感内容后重试。',
  broken:'本机服务连接中断。请检查启动窗口和网络，确认上一次调用状态后再试。',
  internal:'本机执行未完成，请检查输入和工具版本。未用参考结果替代。'
})
export class Fault extends Error{
  constructor(code,wait=0){super(faults[code]||faults.internal);this.code=Object.hasOwn(faults,code)?code:'internal';this.wait=wait}
}
export function ensure(ok,code='invalid'){if(!ok)throw new Fault(code)}
export function safeCode(e){return e instanceof Fault&&Object.hasOwn(faults,e.code)?e.code:'internal'}
export const secretLike=v=>/(?:\b(?:ms-|hf_)[a-z0-9_-]{20,}|\b(?:sk|rk|pk|key|token|akia)[_-][a-z0-9_-]{9,}|bearer\s+|api[_ -]?key\s*[:=]|【?密钥\s*[:：=]|eyJ[a-z0-9_-]{9,}\.)/i.test(v)
const bailian=host=>/^(?:dashscope(?:-intl|-us)?|[a-z0-9-]+\.[a-z0-9-]+\.maas)\.aliyuncs\.com$/.test(host)
// Keep optional vendor-specific fields off unrelated OpenAI-compatible endpoints.
export function preferences({host,protocol,model}){
  const ali=protocol==='chat'&&bailian(host)
  const compact=ali&&/^qwen(?:3\.[5-8]|4)-(?:max|plus|flash|\d+b)(?:-|$)/i.test(model)&&!/(?:thinking|instruct|vl|omni|vision)/i.test(model)
  const streaming=ali&&/^qwen(?:3(?:\.[5-8])?|4)-\d+b(?:-|$)/i.test(model)
  const brief=host==='api.deepseek.com'&&protocol!=='responses'&&/^deepseek-(?:flash|v4-(?:pro|flash)|chat)$/i.test(model)
  return {compact,streaming,brief}
}
export function endpoint(input){
  const val=typeof input==='string'?input.trim():''
  ensure(val.length>0&&val.length<=384&&/^https:\/\/[a-z0-9.-]+(?::[0-9]{1,5})?(?:\/[a-z0-9_.~/-]*)?$/i.test(val)&&!/(?:^|\/)\.{1,2}(?:\/|$)/.test(val),'address')
  ensure(!secretLike(val),'credentials')
  let url
  try{url=new URL(val)}catch{throw new Fault('address')}
  const host=url.hostname
  ensure(host.includes('.')&&host.length<254&&host.split('.').every(p=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(p))&&url.port!=='0','address')
  ensure(!/(?:^|\.)(?:localhost|local|internal|localdomain|lan|home|onion|arpa|invalid)$/.test(host),'local')
  // Deliberately keep explicit API prefixes. Bare hosts use v1 except providers whose root is the API base.
  let path=url.pathname.replace(/\/+$/,'')
  ensure(!path.includes('//'),'address')
  if(!path)path=host==='api.deepseek.com'?'':bailian(host)?'/compatible-mode/v1':'/v1'
  if(host==='api.deepseek.com'&&/^\/anthropic(?:\/v1)?$/.test(path))path='/anthropic/v1/messages'
  let protocol='chat'
  if(path.endsWith('/responses'))protocol='responses'
  else if(path.endsWith('/messages')||host==='api.anthropic.com'&&path==='/v1'){
    protocol='messages'
    if(!path.endsWith('/messages'))path+='/messages'
  }else if(!path.endsWith('/chat/completions'))path+='/chat/completions'
  url.pathname=path
  return {url:url.href,host,protocol}
}
export function config(input){
  const {address,model,key}=input||{}
  ensure(typeof key==='string'&&/^[\x21-\x7e]{1,1024}$/.test(key)&&!/^Bearer /i.test(key),'secret')
  ensure(typeof model==='string'&&/^[a-z0-9][a-z0-9_.:/-]{0,127}$/i.test(model),'model')
  const dest=endpoint(address)
  ensure(!secretLike(model)&&key!==model&&!(key.length>=6&&(dest.url.includes(key)||model.includes(key))),'credentials')
  return {...dest,model,key}
}
export function checkGoal(goal,key=''){
  ensure(typeof goal==='string'&&goal.length<=caps.goalLength&&!/[\x00-\x08\x0b-\x1f\x7f]|https?:\/\/|www\./i.test(goal)&&!secretLike(goal)&&!(key.length>=5&&goal.includes(key)),'goal')
  return goal.trim()
}

