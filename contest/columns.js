// Reproducible conversion of an ordinary *labelled numeric* CSV to RL-W1 rows.
// File bytes and unused fields are never placed in an owner's workspace.
import {parseFile} from '../audit.js'
import {exactNumber,splitOf} from '../integrity.js'
import {validateFeatures} from '../benchmark-core.js'
import {secretLike} from '../agent/config.js'

const requireValue=(yes,why='列映射与当前版本不符。')=>{if(!yes)throw Error(why)}
const number=s=>/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(s)&&exactNumber(s)
const norm=h=>h.toLowerCase().replace(/[\s_.-]/g,'')
const resultColumn=h=>/^(?:pred(?:icted|iction)?(?:class|label|value)?|ypred|predictionprobability|yhat|proba|probability|logits?|scorepred|预测(?:值|标签|类别|概率|分类)?|模型预测)$/.test(norm(h))
const idName=h=>/^(?:(?:sample|specimen|row|record|object|subject|item|observation|instance|serial|unit|case)(?:id|number|no|index)|id|index|idnumber|unnamed\d+|序号|行号|编号|样本号|样品编号|样本编号|流水号|记录编号|样本id)$/.test(norm(h))
const sequence=(rows,i)=>rows.length>=5&&rows.every(r=>/^[+-]?\d+$/.test(r[i])&&Number.isSafeInteger(Number(r[i])))&&
 Math.abs(Number(rows[1][i])-Number(rows[0][i]))===1&&rows.every((r,j)=>Number(r[i])===Number(rows[0][i])+j*(Number(rows[1][i])-Number(rows[0][i])))
const usuallyRole=h=>/^(?:index|row|id|uid|sampleid|recordid|name|date|time|timestamp|target|category|class|label|truth|y|ytrue|groundtruth|group|groupid|deviceid|batchid|split|set|subset|编号|序号|样本|标签|真值|分组|来源|设备|批次|时间|日期|划分|类别|真实类别|真实标签|样本id|来源id|数据划分)$/.test(norm(h))
const sha=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),n=>n.toString(16).padStart(2,'0')).join('')
const idFor=i=>'row-'+String(i+1).padStart(5,'0')
const equalSource=()=>{
 const groups=new Map()
 return x=>{
   const key=JSON.stringify(x)
   if(!groups.has(key))groups.set(key,'equal-x-'+String(groups.size+1).padStart(5,'0'))
   return groups.get(key)
 }
}
// Group order is fixed before shuffling. Neither the class nor any model output participates.
export function partition(groups,seed){
 const sizes=new Map()
 for(const id of groups)sizes.set(id,(sizes.get(id)||0)+1)
 const ids=[...sizes.keys()].sort()
 requireValue(ids.length>=2,'独立组不足 2 个，请提供真实的分组和划分列。')
 let state=seed>>>0
 for(let i=ids.length-1;i>0;i--){
   state=(Math.imul(1664525,state)+1013904223)>>>0
   const j=Math.floor((i+1)*state/4294967296)
   ;[ids[i],ids[j]]=[ids[j],ids[i]]
 }
 const target=Math.ceil(ids.length/5)
 let count=0,best=0
 for(let i=1;i<ids.length;i++){
   count+=sizes.get(ids[i-1])
   if(count>=2&&groups.length-count>=2&&(!best||Math.abs(i-target)<Math.abs(best-target)))best=i
 }
 requireValue(best>0,'当前分组顺序无法同时保留至少 2 条训练和 2 条评测。请另选划分或种子。')
 return new Set(ids.slice(0,best))
}
export async function parseOriginal(data,papa,headerless=false){
 requireValue(data instanceof Uint8Array&&data.length>0&&data.length<=4194304,'请选择 4 MiB 以内的 UTF-8 CSV。')
 const raw=new TextDecoder('utf-8',{fatal:true}).decode(data)
 if(!headerless){
   const first=raw.trim().split(/[\r\n]/,1)[0].split(/[;,]/).map(x=>x.trim().replace(/^"(.*)"$/,'$1'))
   requireValue(first.length<2||!first.every(number),'首行全是数字，可能没有表头。请勾选「首行就是数据」再选择文件，或补充文字列名。')
 }
 const matches=[],fail=[]
 for(const delimiter of [',',';']){
   try{
     const t=parseFile(raw,'table.csv','A',papa,delimiter,headerless)
     if(t.headers.length>1)matches.push({...t,delimiter})
   }catch(e){fail.push(e.message)}
 }
 requireValue(matches.length===1,matches.length?'分隔符不明确，请另存为英文逗号分隔的 CSV。':fail[0]||'至少需要类别和数值特征两列。支持英文逗号或分号分隔。')
 const t=matches[0],{headers,rows,map}=t
 requireValue(rows.length>=4&&rows.length<=5000,'请提供 4 至 5,000 条样本，请核对首行的用途。')
 requireValue(headers.every(h=>!secretLike(h)&&!/[\p{C}\u2028\u2029]/u.test(h)),'表头含有疑似敏感内容或控制字符。请改用普通列名。')
 const named=headers.flatMap((h,i)=>idName(h)?[i]:[])
 if(map.id===-1&&named.length===1&&new Set(rows.map(r=>r[named[0]])).size===rows.length)map.id=named[0]
 const columns=headers.map((h,i)=>{
   const invalid=rows.findIndex(r=>!number(r[i]))
   const blocked=resultColumn(h)||i===map.pred
   const identifier=idName(h),serial=sequence(rows,i)
   const reserved=identifier||serial||usuallyRole(h)||Object.values(map).includes(i)
   return {invalid,blocked,reserved,identifier,serial,example:rows[0][i].slice(0,24),levels:new Set(rows.map(r=>r[i])).size}
 })
 return {...t,columns,headerless,sha256:await sha(data)}
}
export function suggest(t){
 const {map:m}=t
 const choose=k=>m[k]>=0?m[k]:-2
 return {id:m.id,group:choose('group'),truth:choose('truth'),split:choose('split'),seed:2027,
    x:t.columns.flatMap((c,i)=>!c.reserved&&!c.blocked&&c.invalid<0&&c.levels>1?[i]:[])}
}
function validate(spec,d){
 const keys=['protocol','sha256','delimiter','headers','id','group','split','truth','x','seed']
 requireValue(spec&&typeof spec==='object'&&!Array.isArray(spec)&&Object.keys(spec).length===keys.length&&keys.every(k=>Object.hasOwn(spec,k)))
 const {protocol,sha256,delimiter,headers,id,group,split,truth,x,seed}=spec
 requireValue(['RL-C1','RL-C2'].includes(protocol)&&typeof sha256==='string'&&/^[a-f0-9]{64}$/.test(sha256)&&[',',';'].includes(delimiter))
 requireValue(Array.isArray(headers)&&headers.length>1&&headers.length<=80)
 const col=i=>Number.isInteger(i)&&i>=0&&i<headers.length
 requireValue(col(truth),'先选择真实类别列。')
 requireValue(id===-1||col(id),'请选择编号列，或按行生成编号。')
 requireValue(group===-1||col(group),'请选择来源列。没有来源可选「相同特征合并」。')
 requireValue(split===-1||col(split),'请选择划分列，或选择按组留出。')
 requireValue(split===-1?Number.isInteger(seed)&&seed>=0&&seed<4294967296:seed===null,'种子须为 0 到 4294967295 之间的整数。')
 requireValue(Array.isArray(x)&&x.every(col)&&x.length>=1&&x.length<=76&&x.length===d,'请选择 1 至 76 个数值特征。')
 const used=[id,group,split,truth,...x].filter(col)
 requireValue(new Set(used).size===used.length,'同一列不能同时用于编号、来源、类别、划分或特征。')
 const names=new Set()
 for(let i=0;i<headers.length;i++){
   const h=headers[i]
   if(!used.includes(i)){requireValue(h===null);continue}
   requireValue(typeof h==='string'&&h.length&&h.length<=120&&h===h.trim()&&!names.has(h)&&!secretLike(h)&&!/[\p{C}\u2028\u2029]/u.test(h))
   if(protocol==='RL-C2')requireValue(h==='列 '+(i+1),'无表头列序与映射不一致。')
   names.add(h)
   requireValue(!resultColumn(h),'不能使用已有预测列。请改用原始测量特征和真实类别。')
 }
}
export function checkPreparation(spec,rows){
 validate(spec,rows[0].x.length)
 const same=equalSource()
 const held=spec.split===-1?partition(rows.map(r=>r.group),spec.seed):null
 for(const [i,r] of rows.entries()){
   requireValue(spec.id!==-1||r.id===idFor(i),'生成编号不匹配。')
   requireValue(spec.group!==-1||r.group===same(r.x),'相同特征的组号与原映射不符。')
   requireValue(!held||r.split===(held.has(r.group)?'test':'train'),'按组留出的结果与种子不符。')
 }
 return spec
}
export function convert(t,p){
 const {id,group,split,truth,x}=p
 const used=new Set([id,group,split,truth,...x])
 const headers=t.headers.map((h,i)=>used.has(i)?h:null)
 const spec={protocol:t.headerless?'RL-C2':'RL-C1',sha256:t.sha256,delimiter:t.delimiter,headers,id,group,split,truth,x:[...x],seed:split===-1?p.seed:null}
 validate(spec,x.length)
 const value=(row,c,i)=>{
   const v=row[c]
   requireValue(v&&!secretLike(v),'第 '+(i+1)+' 条的「'+headers[c]+'」为空或疑似敏感信息。')
   return v
 }
 for(const j of x){
   const c=t.columns[j]
   requireValue(!c.blocked,'请移除已有预测列。')
   requireValue(c.invalid<0,'第 '+(c.invalid+1)+' 条的「'+headers[j]+'」缺失或无法作为精确数值读取。')
   requireValue(!t.rows.every(r=>r[j]===r[truth]||number(r[truth])&&Number(r[j])===Number(r[truth])),'「'+headers[j]+'」逐行等于真实类别。请排除泄漏答案的特征。')
 }
 const same=equalSource()
 const rows=t.rows.map((r,i)=>{
   const a=x.map(j=>Number(r[j]))
   const which=split===-1?'train':splitOf(r[split])
   requireValue(which==='train'||which==='test','第 '+(i+1)+' 条划分不明，请只保留 train 和 test，不能将验证集并入评测。')
   return {id:id===-1?idFor(i):value(r,id,i),group:group===-1?same(a):value(r,group,i),split:which,truth:value(r,truth,i),x:a}
 })
 if(split===-1){
    const held=partition(rows.map(r=>r.group),p.seed)
    for(const r of rows)if(held.has(r.group))r.split='test'
 }
 const counts=validateFeatures(rows,{allowOverlap:true})
 const labels=new Set(rows.map(r=>r.truth)),groups=new Set(rows.map(r=>r.group))
 requireValue(labels.size>=2&&labels.size<rows.length,'真实类别需要至少两类。请核对是否误选了连续数值或唯一编号。')
 const tests=new Set(rows.filter(r=>r.split==='test').map(r=>r.group))
 const train=rows.filter(r=>r.split==='train'&&!tests.has(r.group))
 const seen=new Set(train.map(r=>r.truth)),inTest=new Set(rows.filter(r=>r.split==='test').map(r=>r.truth))
 const stats={...counts,groups:groups.size,heldGroups:tests.size,labels:labels.size,
  unseen:[...inTest].filter(v=>!seen.has(v)).length,unmeasured:[...labels].filter(v=>!inTest.has(v)).length,
  removed:counts.train-train.length,originalColumns:headers.length,ignored:headers.length-used.size+Number(used.has(-1))}
 return {rows,spec,stats}
}
export async function reproduce(data,papa,spec){
 const t=await parseOriginal(data,papa,spec.protocol==='RL-C2')
 requireValue(t.sha256===spec.sha256,'原始 CSV 的字节摘要不一致，请选择生成工作区时的同一文件。')
 const result=convert(t,spec)
 requireValue(JSON.stringify(spec)===JSON.stringify(result.spec),'原 CSV 与已存的字段规则不匹配。')
 return result.rows
}

// Preserve legacy workspaces but surface potentially unsafe older feature selections.
export function columnWarnings(rows,spec){
 const warnings=[]
 for(let i=0;i<rows[0].x.length;i++){
   const name=spec?spec.headers[spec.x[i]]:'x'+(i+1)
   const first=rows[0].x[i],d=rows[1].x[i]-first
   const flag=spec&&idName(name)?'编号列':rows.every(r=>number(r.truth)&&Number(r.truth)===r.x[i])?'与真值相同':
     rows.length>=5&&Math.abs(d)===1&&Number.isSafeInteger(first)&&rows.every((r,j)=>r.x[i]===first+d*j)?'连续序号':null
   if(flag)warnings.push({name,flag})
 }
 return warnings
}
