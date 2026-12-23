// Input guards shared by the browser and the CLI. Never reinterpret a score as a class.
const MAX_DEPTH=40
const integerLimit=Number.MAX_SAFE_INTEGER
function normalizeDecimal(token){
 const [mantissa,e='0']=token.replace(/^-/,'').toLowerCase().split('e')
 const [whole,fract='']=mantissa.split('.')
 const digits=(whole+fract).replace(/^0+/,'')
 if(!digits)return '0'
 const reduced=digits.replace(/0+$/,'')
 return reduced+'e'+(Number(e)-fract.length+digits.length-reduced.length)
}
export function exactNumber(token) {
 if(token.length>128)return false
 const n=Number(token)
 if(!Number.isFinite(n)||Math.abs(n)>integerLimit||Object.is(n,-0))return false
 return (!/[eE.]/.test(token))||normalizeDecimal(token)===normalizeDecimal(String(n))
}

// Native JSON.parse validates syntax but silently keeps the last repeated key.
// Scan the original text first so escaped spellings of a key are also compared.
export function strictJSON(text,kind='JSON'){
 const src=text.charCodeAt(0)===0xfeff?text.slice(1):text
 const stack=[]
 let commas=0
 try{
  for(let i=0;i<src.length;i++){
   const ch=src[i]
   if(ch==='{'||ch==='['){
    if(stack.length>=MAX_DEPTH)throw Error('JSON 嵌套过深，请使用平铺表格或原始导出文件。')
    stack.push(ch==='{'?new Set():null)
   }else if(ch==='}'||ch===']'){
    stack.pop()
   }else if(ch==='"'){
    const start=i++
    let escaped=false
    for(;i<src.length&&src[i]!=='"';i++)if(src[i]==='\\'){i++;escaped=true}
    let j=i+1
    while(j<src.length&&/\s/.test(src[j]))j++
    if(src[j]===':'){
     const object=stack[stack.length-1]
     if(!object)throw new SyntaxError()
     const name=escaped?JSON.parse(src.slice(start,i+1)):src.slice(start+1,i)
     if(object.has(name))throw Error(kind+' 存在重复字段名（字符 '+(start+1)+' 附近），请保留唯一字段。')
     object.add(name)
    }
   }else if(ch==='-'||(ch>='0'&&ch<='9')){
    const start=i
    while(i+1<src.length&&/[0-9eE+.-]/.test(src[i+1]))i++
    if(!exactNumber(src.slice(start,i+1)))throw Error(kind+' 内含超出精度的数字（字符 '+(start+1)+' 附近），请将长编号、精确小数写成字符串。')
   }else if(ch===','&&++commas>4500000){
    throw Error(kind+' 的字段数量超出本地复核上限，请先精简。')
   }
  }
  return JSON.parse(src)
 }catch(error){
  if(error instanceof SyntaxError)throw Error(kind+' 语法有误，请检查引号、逗号和文件是否完整。')
  throw error
 }
}

// Bound allocation even if a short file contains millions of separators.
export function csvGuard(src,delimiter=','){
 if(![',',';','\t'].includes(delimiter))throw Error('不支持的分隔符。')
 let quoted=false,closing=false,fieldStart=true,columns=1,cells=0,content=false
 let line=1,from=0,parts=[]
 function invalid(){throw Error('CSV 第 '+line+' 行附近引号位置有误。含英文引号的字段请整体加引号，内部引号应写两次。')}
 for(let i=0;i<src.length;i++){
  const ch=src[i]
  if(quoted){
   if(ch==='"'){
    if(src[i+1]==='"')i++
    else {quoted=false;closing=true}
   }
   if(ch==='\n')line++
   continue
  }
  if(ch==='\n'||ch==='\r'){
   if(ch==='\r'){
    parts.push(src.slice(from,i),'\n')
    if(src[i+1]==='\n')i++
    from=i+1
   }
   if(content)cells+=columns
   if(cells>500080)throw Error('表格过大，请精简至 50 万个单元格以内。')
   line++;columns=1;content=false;fieldStart=true;closing=false
   continue
  }
  content=true
  if(ch===delimiter){
   if(++columns>80)throw Error('表格超过 80 列，请检查分隔符和引号。')
   closing=false;fieldStart=true
  }else if(ch==='"'){
   if(!fieldStart||closing)invalid()
   quoted=true;fieldStart=false
  }else{
   if(closing&&ch!==' '&&ch!=='\t')invalid()
   fieldStart=false
  }
 }
 if(quoted)invalid()
 if(parts.length){parts.push(src.slice(from));return parts.join('')}
 return src
}

const special=/^(?:null|nan|na|n\/a|<na>|#n\/a|#value!|undefined|[-+]?inf(?:inity)?|none|missing)$/i
const decimal=/^[+-]?(?:\d+\.\d*|\.\d+|\d+)(?:[Ee][-+]?\d+)?$/
const vector=/^(?:\[.*\]|\{.*\}|.*[|;；].*)$/
const hidden=/[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/u
const numericList=/^[+\-.0-9][+\-.0-9eE]*(?:[,，、\s]+[+\-.0-9][+\-.0-9eE]*)+$/u
export function suspiciousValue(value){
 if(!value)return ''
 if(special.test(value))return '疑似空值标记'
 if(hidden.test(value))return '含不可见字符'
 if(/[%％]$/.test(value)&&decimal.test(value.slice(0,-1).trim()))return '疑似概率百分数'
 if(decimal.test(value)&&(/[eE.]/.test(value)))return '含小数或科学计数值'
 if(vector.test(value)||numericList.test(value))return '疑似多标签或向量'
 return ''
}
export function labelQuestion(t,k){
 if(!t?.map)return null
 let count=0,first
 for(const field of k==='R'?['truth']:['truth','pred']){
  const index=t.map[field]
  if(!(index>=0))continue
  for(let row=0;row<t.rows.length;row++){
   if(k!=='R'&&t.map.split>=0&&!isTest(t.rows[row][t.map.split]))continue
   const reason=suspiciousValue(t.rows[row][index])
   if(!reason)continue
   first??={reason,row:row+1,field,value:t.rows[row][index].slice(0,44)}
   count++
  }
 }
 return first?{...first,count}:null
}

export const splitOf=s=>{
 const x=String(s??'').trim().toLowerCase()
 if(['train','training','训练','训练集'].includes(x))return 'train'
 if(['test','testing','eval','evaluation','评测','测试','测试集','评测集'].includes(x))return 'test'
 if(['val','valid','validation','dev','验证','验证集'].includes(x))return 'val'
 return '?'
}
const isTest=s=>splitOf(s)==='test'
export function missingSplit(t,k){
 if(k!=='R'&&t.map.split!==-2)return null
 const selected=new Set(Object.values(t.map))
 for(let i=0;i<t.headers.length;i++){
  if(selected.has(i))continue
  for(const row of t.rows){
   if(!row[i])continue
   const role=splitOf(row[i])
   if(role==='train'||role==='val')return {index:i,header:t.headers[i]}
  }
 }
 return null
}
export function suspectID(value){
 return !!value&&(special.test(value)||hidden.test(value))
}
function identifierQuestion(t){
 if(t.confirmIdentifiers)return null
 let count=0,first
 for(const field of ['id','group']){
  const col=t.map[field]
  if(!(col>=0))continue
  for(let i=0;i<t.rows.length;i++){
   const value=t.rows[i][col]
   if(suspectID(value)){
    first??={type:'identifiers',row:i+1,field,value:value.slice(0,30)}
    count++
   }
  }
 }
 return first?{...first,count}:null
}
export function questionFor(t,k){
 const maybeID=identifierQuestion(t)
 if(maybeID)return maybeID
 const label=t.confirmLabels?null:labelQuestion(t,k)
 if(label&&!t.confirmLabels)return {type:'labels',...label}
 if(k==='R'&&!t.confirmReference){
  const split=missingSplit(t,k)
  if(split)return {type:'referenceSplit',...split}
  if(t.hasPredictions)return {type:'reference'}
 }
 if(k!=='R'&&!t.confirmAllTest){
  const split=missingSplit(t,k)
  if(split)return {type:'split',...split}
 }
 return null
}
export function guardMessage(q,k){
 if(q.type==='identifiers')return `${k} 表第 ${q.row} 条的${q.field==='id'?'样本 ID':'来源 ID'}疑似空值标记或含不可见字符，共 ${q.count} 项。`
 if(q.type==='referenceSplit')return '参考名单 R 疑似含有训练或验证记录。'
 if(q.type==='reference')return '名单 R 含有预测结果。请确认名单确实来自实验前的计划，或改用原定名单。'
 if(q.type==='split')return k+' 表可能含训练或验证行，请先核对划分列。'
 const field=q.field==='truth'?'真实类别':'预测类别'
 return `${k} 表第 ${q.row} 条的${field}${q.reason}，共 ${q.count} 个值需确认。请使用离散类别。`
}


// Limit replayed material to the public trace schema, excluding labels or attachments.
export function traceShape(t){
 const has=(a,...fields)=>a&&typeof a==='object'&&!Array.isArray(a)&&Object.keys(a).length===fields.length&&fields.every(k=>Object.hasOwn(a,k))
 const split=x=>has(x,'train','test')
 const findings=x=>has(x,'overlap','missing','extra')
 if(!has(t,'taskId','executor','runtime','steps')||!Array.isArray(t.steps)||t.steps.length!==3||!t.steps.every(z=>has(z,'tool','input','output')))return false
 const [i,s,p]=t.steps
 return has(i.input,'taskId','start')&&split(i.input.start)&&findings(i.output)&&
   has(s.input,'taskId','findings')&&findings(s.input.findings)&&split(s.output)&&
   has(p.input,'taskId','split')&&split(p.input.split)&&Array.isArray(p.output)&&p.output.every(r=>has(r,'id','nearest','pred'))
}
// A self-contained consistency check only. Label-dependent grading requires the private key.
export function checkTrace(t){
 const str=x=>typeof x==='string'&&x.length>0&&x.length<=256&&x===x.trim()&&!/[\u0000-\u001f\u007f\ud800-\udfff]/u.test(x)
 const arr=(list,min=0)=>Array.isArray(list)&&list.length>=min&&list.length<=5001&&list.every(str)&&new Set(list).size===list.length
 const requirePart=(ok,msg)=>{if(!ok)throw Error(msg)}
 const split=s=>arr(s?.train,1)&&arr(s?.test,1)&&new Set([...s.train,...s.test]).size===s.train.length+s.test.length
 const identical=(a,b)=>a&&b&&typeof a==='object'&&typeof b==='object'&&
  Object.keys(a).length===Object.keys(b).length&&Object.entries(a).every(([k,v])=>Array.isArray(v)&&Array.isArray(b[k])&&v.length===b[k].length&&v.every((x,i)=>x===b[k][i]))
 const s=t?.steps
 requirePart(str(t?.taskId)&&/^[a-f0-9]{64}$/.test(t.taskId)&&str(t.runtime)&&str(t.executor)&&Array.isArray(s)&&s.length===3&&
  ['inspect','select','predict'].every((tool,i)=>s[i]?.tool===tool&&s[i]?.input?.taskId===t.taskId),'请选择同一任务的 RL-B1 三步执行轨迹 JSON。')
 requirePart(traceShape(t),'轨迹须符合 RL-B1 字段定义，不能附加真值或其他字段。')
 const [inspection,selection,prediction]=s
 const found=inspection.output,chosen=selection.output
 requirePart(split(inspection.input.start)&&['overlap','extra','missing'].every(k=>arr(found?.[k])),'检查步骤缺少有效的初始划分或诊断。')
 requirePart(identical(found,selection.input.findings),'选择步骤接收的诊断与上一步输出不一致。')
 requirePart(split(chosen)&&identical(chosen,prediction.input.split),'预测步骤接收的划分无效，或与上一步输出不一致。')
 const predicted=prediction.output,train=new Set(chosen.train)
 requirePart(Array.isArray(predicted)&&predicted.length===chosen.test.length&&predicted.every((r,i)=>r?.id===chosen.test[i]&&str(r.pred)&&train.has(r.nearest)),'预测条数、ID 顺序或最近邻与选定的划分不符。')
 return t
}

