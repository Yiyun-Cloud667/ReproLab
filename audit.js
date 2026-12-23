import {strictJSON,csvGuard,splitOf,questionFor,guardMessage} from './integrity.js'
import {classMetrics,pairedResults} from './metrics.js'
export {splitOf}
// Shared by local browser and Node. User-provided values are never interpreted as HTML.
export const fields={id:'样本 ID',group:'来源 ID',split:'数据划分',truth:'真实类别',pred:'预测类别'}
export const names={A:'当前实验',R:'参考评测名单',B:'另一版实验'}
export const version='RL2.1'
export const previous='RL2.0'
export const columns=k=>k==='R'?['id','group','truth']:Object.keys(fields)
const aliases={
 id:['id','样本','样本编号','sampleid','recordid','uid','编号','样本id','记录id'],
 group:['group','groupid','source','sourceid','device','deviceid','分组','来源','来源id','分组id','设备id'],
 split:['split','partition','set','subset','划分','数据集','数据划分'],
 truth:['truth','true','label','actual','groundtruth','ytrue','target','类别','真值','标签','真实类别','真实标签'],
 pred:['pred','prediction','predicted','ypred','预测','预测值','预测类别','预测标签']
}
const normalize=x=>x.toLowerCase().replace(/[-_\s]/g,'')
function requireThat(test,msg){if(!test)throw Error(msg)}
const text=x=>{
 if(x==null)return ''
 requireThat(['string','number','boolean'].includes(typeof x)&&!(typeof x==='number'&&(!Number.isFinite(x)||Math.abs(x)>Number.MAX_SAFE_INTEGER)),'单元格须为文本、布尔值或安全范围的数字。长 ID 请用字符串。')
 const s=String(x).trim()
 requireThat(s.length<=2048&&!/[\uD800-\uDFFF]/u.test(s)&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s),'单元格过长或含不可见控制字符')
 return s
}
function table(headers,rows){
 requireThat(Array.isArray(headers)&&headers.length>0&&headers.length<=80&&headers.every(x=>typeof x==='string'&&x&&x===text(x)&&x.length<=120),'表头须非空，最多 80 列，每列名称最多 120 字')
 requireThat(new Set(headers).size===headers.length,'列名重复，请先区分同名列')
 requireThat(Array.isArray(rows)&&rows.length>0&&rows.length<=20000,'需要 1 至 20,000 条记录，首行为列名')
 requireThat(headers.length*rows.length<=500000,'表格过大，请精简至 50 万个单元格以内')
 return {headers,rows:rows.map((r,i)=>{
  requireThat(Array.isArray(r)&&r.length===headers.length,'第 '+(i+1)+' 条记录与表头列数不同，请检查逗号和引号')
  return r.map(text)
 })}
}
export function parseFile(src,name,key,papa,delimiter=',',headerless=false){
 src=src.replace(/^\uFEFF/,'').trim()
 requireThat(src.length>0,'文件为空，请重新选择')
 requireThat(new TextEncoder().encode(src).byteLength<=4*1024*1024,'单表超过 4 MiB')
 let t
 if(/\.json$/i.test(name)){
  let a=strictJSON(src,'表格 JSON')
  requireThat(Array.isArray(a)&&a.length&&a.length<=20000,'JSON 应为 1 至 20,000 条对象组成的数组。保存的任务请用「打开任务」。')
  if(key==='R'&&a.every(x=>typeof x==='string'||typeof x==='number'))a=a.map(id=>({id}))
  const headers=new Set()
  for(const r of a){
   requireThat(r&&typeof r==='object'&&!Array.isArray(r),'JSON 每条记录应为一个对象')
   for(const h of Object.keys(r))headers.add(h)
   requireThat(headers.size<=80,'最多支持 80 列')
  }
  const h=[...headers]
  requireThat(h.length*a.length<=500000,'表格过大，请精简至 50 万个单元格以内')
  t=table(h,a.map(r=>h.map(k=>Object.hasOwn(r,k)?r[k]:'')))
 }else{
  requireThat(/\.csv$/i.test(name),'请使用 .csv 或 .json 文件')
  src=csvGuard(src,delimiter)
  const a=papa.parse(src,{delimiter,newline:'\n',skipEmptyLines:true,preview:20002})
  requireThat(!a.errors.length,'CSV 引号异常，请检查第 '+((a.errors[0]?.row??0)+1)+' 行附近')
  const h=headerless?a.data[0]?.map((_,i)=>'列 '+(i+1)):a.data.shift()?.map(text)
  requireThat(h?.length*a.data.length<=500000,'表格过大，请精简至 50 万个单元格以内')
  t=table(h,a.data)
 }
 const map={},ambiguous=[]
 const possible=f=>t.headers.flatMap((h,i)=>aliases[f].includes(normalize(h))?[i]:[])
 for(const f of columns(key)){
  const candidates=possible(f)
  if(candidates.length>1)ambiguous.push(f)
  map[f]=candidates.length===1?candidates[0]:-1
 }
 if(key==='R'){
  for(const split of possible('split')){
   const bad=t.rows.findIndex(r=>splitOf(r[split])!=='test')
   requireThat(bad<0,'参考名单 R 的第 '+(bad+1)+' 条未标为评测。请只保留原定 test 行，或改用不含划分列的原始名单。')
  }
  t.hasPredictions=possible('pred').some(i=>t.rows.some(r=>!!r[i]))
 }else if(map.split<0)map.split=-2
 return {...t,map,ambiguous}
}
function project(t,key,old){
 if(!old){
  const doubt=questionFor(t,key)
  if(doubt)throw Error(guardMessage(doubt,key))
 }
 const cols=columns(key),used=new Set(),headers=[],map={}
 for(const f of cols){
  const i=t.map[f]
  requireThat(Number.isInteger(i)&&i>=-2&&i<t.headers.length,'无效的映射列')
  if(i<0){
   requireThat(f!=='id',names[key]+'需要指定样本 ID 列')
   requireThat(i===(f==='split'?-2:-1),'无效的缺省列')
   map[f]=i;continue
  }
  requireThat(!used.has(i),names[key]+'中同一列不能映射两次')
  used.add(i);map[f]=headers.length;headers.push(t.headers[i])
 }
 const selected=[...used]
 const saved={headers,map,rows:t.rows.map(r=>selected.map(i=>r[i]))}
 if(!old)for(const k of ['confirmLabels','confirmIdentifiers','confirmReference','confirmAllTest'])if(t[k]===true)saved[k]=true
 return saved
}
export function pack(files,format=version){
 requireThat([version,previous].includes(format),'未知任务版本')
 requireThat(files?.A,'请先载入当前实验')
 const tables={}
 for(const k of Object.keys(names))if(files[k])tables[k]=project(files[k],k,format===previous)
 return {version:format,tables}
}
export function unpack(obj){
 requireThat([version,previous].includes(obj?.version)&&obj.tables?.A,'无法识别任务版本，请选择 ReproLab 保存的 .json 任务')
 requireThat(Object.keys(obj.tables).every(k=>Object.hasOwn(names,k)),'任务含未知表格，请检查文件版本')
 const files={}
 for(const k of Object.keys(names))if(Object.hasOwn(obj.tables,k)){
  const t=obj.tables[k]
  requireThat(t?.map&&typeof t.map==='object'&&!Array.isArray(t.map),'任务缺少列映射')
  const cols=columns(k)
  requireThat(Object.keys(t.map).every(f=>cols.includes(f))&&cols.every(f=>Object.hasOwn(t.map,f)),'任务列映射不完整')
  requireThat(Array.isArray(t.headers)&&t.headers.length<=cols.length,'保存的任务含多余表头')
  const verified=table(t.headers,t.rows)
  files[k]={...verified,map:t.map}
  for(const name of ['confirmLabels','confirmIdentifiers','confirmReference','confirmAllTest'])if(Object.hasOwn(t,name)){
   requireThat((name!=='confirmReference'||k==='R')&&(name!=='confirmAllTest'||(k!=='R'&&t.map.split===-2))&&obj.version===version&&t[name]===true,'任务的类别或名单确认标记无效')
   files[k][name]=true
  }
  requireThat(Object.values(t.map).filter(i=>i>=0).length===t.headers.length,'任务中有未映射的额外列')
 }
 return pack(files,obj.version).tables
}
export const reasons={
 blank:['缺少 ID','补全样本 ID，再核对划分。'],
 duplicate:['重复 ID','按 ID 核查并清除重复，跨集时保留唯一归属。'],
 split:['未知划分','标明 train、test 或 val。'],
 group:['来源为空','补全真实来源，不能由样本号臆造。'],
 leak:['同源跨集','冻结评测名单，移出同源训练记录并重新训练。'],
 truth:['真值为空','从原始标注补全真值。'],
 pred:['预测为空','补跑缺失的预测并按 ID 合并。'],
 missing:['缺失 ID','核对过滤条件，补齐评测样本并重新推断。'],
 extra:['新增 ID','核实名单版本，单独报告新增样本。'],
 label:['真值冲突','回查标签版本及 ID 对齐，确认后重新计分。'],
 source:['来源冲突','核对来源映射，修正后重新检查划分。']
}
const buckets=(rows,key)=>{
 const map=new Map()
 for(const r of rows){
  const x=r[key]
  if(!x)continue
  if(!map.has(x))map.set(x,[])
  map.get(x).push(r)
 }
 return map
}
const fraction=(hits,n)=>({hits,n,accuracy:n?hits/n:null})
function classCounts(scored){
 const classes=new Map()
 const stats=label=>{
  if(!classes.has(label))classes.set(label,{label,actual:0,predicted:0,hits:0})
  return classes.get(label)
 }
 for(const r of scored){
  stats(r.truth).actual++;stats(r.pred).predicted++
  if(r.truth===r.pred)stats(r.truth).hits++
 }
 return [...classes.values()]
}
export function diagnose(task){
 const files=unpack(task),old=task.version===previous,duplicates={}
 const rows=[],issues=[],summary={},comparisons=[],idx={}
 const issue=(type,r,pair='')=>{
  r.flags.push(type)
  issues.push({type,pair,file:r.file,row:r.row,id:r.id,group:r.group,action:reasons[type][1]})
 }
 for(const [key,t] of Object.entries(files)){
  const ref=key==='R'
  const all=t.rows.map((cells,i)=>{
   const val=f=>cells[t.map[f]]??''
   const split=ref?'test':t.map.split===-2?'test':splitOf(val('split'))
   return {file:key,row:i+1,id:val('id'),group:val('group'),split,rawSplit:val('split'),truth:val('truth'),pred:val('pred'),flags:[]}
  })
  rows.push(...all)
  const train=all.filter(r=>r.split==='train'),test=all.filter(r=>r.split==='test')
  const active=all.filter(r=>r.split!=='val')
  const grouped=buckets(all,'id'),groups=buckets(train,'group'),evalGroups=buckets(test,'group')
  const overlap=[...groups.keys()].filter(g=>evalGroups.has(g))
  const repeated=[...grouped].filter(([,a])=>a.length>1).map(([id])=>id)
  const repeats=new Set(repeated),leaks=new Set(overlap)
  duplicates[key]=repeats
  for(const r of all){
   if(!r.id)issue('blank',r)
   if(repeats.has(r.id))issue('duplicate',r)
   if(r.split==='?')issue('split',r)
   if(r.split==='val')continue
   if(t.map.group>=0&&!r.group)issue('group',r)
   if(leaks.has(r.group)&&['train','test'].includes(r.split))issue('leak',r)
   if(r.split==='test'){
    if(t.map.truth>=0&&!r.truth)issue('truth',r)
    if(!ref&&t.map.pred>=0&&!r.pred)issue('pred',r)
   }
  }
  const scored=test.filter(r=>r.truth&&r.pred)
  const unknown=[]
  if(!test.length)unknown.push('没有评测记录')
  if(all.some(r=>r.split==='?'))unknown.push('划分未全部识别')
  if(ref){
   if(t.map.truth<0)unknown.push('名单无真值，不能对照类别')
   if(t.map.group<0)unknown.push('名单无来源，不能对照来源')
  }else{
   if(t.map.truth<0)unknown.push('未提供真实类别')
   if(t.map.pred<0)unknown.push('未提供预测类别')
   if(!train.length)unknown.push('无训练行，不能判断跨集泄漏')
   if(t.map.group<0||active.some(r=>!r.group))unknown.push('来源不全，不能排除泄漏')
   if(!files.R)unknown.push('无参考名单，无法确认目标集合')
   if(!test.length||!scored.length)unknown.push('无法计算准确率')
   else if(scored.length!==test.length)unknown.push('仅部分评测行可计分')
  }
  const classes=classCounts(scored)
  const s={classes,isolationKnown:!!(train.length&&test.length&&active.every(r=>r.group&&r.split!=='?')),records:all.length,train:train.length,test:test.length,val:all.length-active.length,unique:buckets(test,'id').size,
   overlap,repeated,unknown,...fraction(scored.filter(r=>r.truth===r.pred).length,scored.length)}
  if(!old&&!ref)Object.assign(s,classMetrics(scored,s.classes))
  if(!old)s.confirmations=['confirmLabels','confirmIdentifiers','confirmReference','confirmAllTest'].filter(name=>t[name]===true)
  summary[key]=s
  idx[key]=buckets(test,'id')
 }
 function compare(left,right){
  const a=idx[left],b=idx[right],pair=left+' / '+right
  const missing=[],extra=[],label=[],source=[]
  const byReference=[],rowPairs=[]
  let shared=0,aligned=0,groupsChecked=0,labelsChecked=0,hitsA=0,hitsB=0,refN=0,refHits=0
  for(const [id,rs] of b)if(!a.has(id)){missing.push(id);for(const r of rs)issue('missing',r,pair)}
  for(const [id,rs] of a){
   if(!b.has(id)){extra.push(id);for(const r of rs)issue('extra',r,pair);continue}
   shared++
   if(rs.length!==1||b.get(id).length!==1)continue
   if(!old&&(duplicates[left].has(id)||duplicates[right].has(id)))continue
   const x=rs[0],y=b.get(id)[0]
   let conflict=false
   for(const [key,type,list] of [['truth','label',label],['group','source',source]]){
    if(!x[key]||!y[key])continue
    if(key==='truth')labelsChecked++;else groupsChecked++
    if(x[key]!==y[key]){
     list.push(id);issue(type,x,pair);issue(type,y,pair);conflict=true
    }
   }
   // A separate measure for prediction-only files. Never silently replace the run's labels.
   if(right==='R'&&x.pred&&y.truth&&(!x.group||!y.group||x.group===y.group)){
    refN++;refHits+=Number(x.pred===y.truth)
    if(!old){
     byReference.push({truth:y.truth,pred:x.pred})
     rowPairs.push([x.row,y.row])
    }
   }
   if(!conflict&&x.truth&&y.truth&&x.pred&&y.pred){
    aligned++;hitsA+=Number(x.truth===x.pred);hitsB+=Number(y.truth===y.pred)
   }
  }
  const reference=right==='R'?fraction(refHits,refN):null
  if(reference&&!old){
   reference.classes=classCounts(byReference)
   reference.rowPairs=rowPairs
   Object.assign(reference,classMetrics(byReference,reference.classes))
  }
  comparisons.push({pair,left,right,missing,extra,shared,label,source,labelsChecked,groupsChecked,
   ...(!old&&right==='B'?{paired:pairedResults(idx,duplicates)}:{}),
   reference,
   common:right==='B'?{A:fraction(hitsA,aligned),B:fraction(hitsB,aligned)}:null})
 }
 if(idx.R){compare('A','R');if(idx.B)compare('B','R')}
 if(idx.B)compare('A','B')
 const unknown=Object.values(summary).some(s=>s.unknown.length)
 return {version:task.version,status:issues.length?'issues':unknown?'partial':'checked',summary,comparisons,issues,rows}
}
const protectCell=s=>/^[\s\uFEFF\u200b-\u200f\u202a-\u202e\u2060-\u206f]*[=+@\-＝＋＠－]/u.test(s)?"'"+s:s
export function scopes(report,basis){
 const data={}
 if(basis==='reference'){
  for(const c of report.comparisons)if(c.reference?.n)data[c.left+'R']=c.reference
 }else{
  for(const k of ['A','B'])if(report.summary[k]?.n)data[k]=report.summary[k]
 }
 return data
}
export function classCSV(papa,report){
 const rows=[['表','计分依据','类别','真实数','预测数','命中数','精确率','召回率','F1']]
 for(const basis of ['rows','reference']){
  for(const [k,s] of Object.entries(scopes(report,basis))){
   for(const c of s.classes)rows.push([k[0],basis==='rows'?'表内真值':'名单 R 真值',protectCell(c.label),c.actual,c.predicted,c.hits,c.precision??'',c.recall??'',c.f1])
  }
 }
 return '\uFEFF'+papa.unparse(rows,{quotes:true})
}
export function confusionCSV(papa,report){
 const rows=[['表','计分依据','真实类别','预测类别','条数','判断']]
 for(const basis of ['rows','reference']){
  for(const [key,summary] of Object.entries(scopes(report,basis))){
   const name=i=>protectCell(summary.classes[i].label)
   for(const [i,j,n] of summary.confusion)rows.push([key[0],basis==='rows'?'表内真值':'名单 R 真值',name(i),name(j),n,i===j?'命中':'误判'])
  }
 }
 return '\uFEFF'+papa.unparse(rows,{quotes:true})
}
export function exportCSV(papa,report){
 const lines=report.issues.map(x=>[x.file,x.row,x.pair,x.id,x.group,reasons[x.type][0],x.action].map(v=>protectCell(String(v))))
 return '\uFEFF'+papa.unparse([['文件','数据序号','左对右','样本 ID','来源','问题','建议'],...lines],{quotes:true})
}

// One row per distinct reference ID and experiment, even when the input contains duplicate IDs.
export function targetCSV(papa,runs){
 const rows=[['实验','原定样本 ID','R 数据序号','训练行数','评测行数','验证行数','未知划分行数','出现在训练','按 R 计分','首条训练序号','首条评测序号']]
 for(const run of runs){
  for(const [id,loc] of run.ids){
   rows.push([run.file,protectCell(id),loc.target[0],loc.train.length,loc.test.length,loc.val.length,loc.unknown.length,
    loc.train.length?'是':'未发现',loc.target.some(n=>run.used.has(n))?'是':'否',loc.train[0]??'',loc.test[0]??''])
  }
 }
 return '\uFEFF'+papa.unparse(rows,{quotes:true})
}

