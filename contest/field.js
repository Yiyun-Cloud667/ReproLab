// Deterministic analysis of the supplied rows. No challenge mutation is used here.
import {inspect,repair,execute,verify,observedKey,identify} from '../benchmark-core.js'
import {assert,environment,openOwner,identical,checkEnvelope,sizes,bytes} from './workspace.js'
import {columnWarnings} from './columns.js'
import {readBaseline} from './packet.js'
import {strictJSON} from '../integrity.js'
const counts=xs=>{
 const m=new Map()
 for(const x of xs)m.set(x,(m.get(x)||0)+1)
 return m
}
export function byClass(rows,training,predictions){
 const tr=counts(training.map(r=>r.truth))
 const hits=counts(predictions.filter(p=>p.pred===p.truth).map(p=>p.truth))
 const test=counts(predictions.map(p=>p.truth))
 const selected=counts(predictions.map(p=>p.pred))
 const classes=[...new Set(rows.map(r=>r.truth))].map(label=>{
   const support=test.get(label)||0,correct=hits.get(label)||0,assigned=selected.get(label)||0
   return {label,train:tr.get(label)||0,support,correct,assigned,
      recall:support?correct/support:null,precision:assigned?correct/assigned:null}
 })
 const evaluated=classes.filter(r=>r.support>0)
 const total=predictions.length,correct=predictions.filter(p=>p.pred===p.truth).length
 return {hits:correct,total,accuracy:correct/total,evaluated:evaluated.length,
    balanced:evaluated.reduce((n,r)=>n+r.recall,0)/evaluated.length,classes}
}
export async function examine(work,progress){
 assert(work.owner&&work.keys,'需要带真值的工作区。执行材料不能核对预测表现。')
 const {owner}=work,{rows,source}=owner
 const key=await observedKey(rows),t=key.task
 const actual=work.keys.find(k=>k.taskId===key.taskId)
 assert(actual&&identical(actual.truth,key.truth),'基准任务与本批原始材料不匹配。')
 const findings=inspect(t),fixed=repair(t)
 const a=await execute(t,{findings,split:t.start},{progress,executor:'original-split'})
 const b=await execute(t,null,{progress})
 const proof=await verify(key,b,progress)
 assert(Object.values(proof.checks).every(Boolean),'原始划分的隔离基线复算不一致。')
 const test=rows.filter(r=>r.split==='test'),held=new Set(test.map(r=>r.group))
 const removed=t.train.filter(r=>held.has(r.group)).map(r=>({id:r.id,group:r.group}))
 const tagged=(trace)=>trace.steps[2].output.map((p,i)=>{
   assert(p.id===test[i].id,'重算后名单已改变。')
   return {...p,truth:test[i].truth,group:test[i].group}
 })
 const start=tagged(a),after=tagged(b)
 const safe=t.train.filter(r=>!held.has(r.group))
 const initial=byClass(rows,t.train,start),isolated=byClass(rows,safe,after)
 assert(isolated.hits===proof.score.hits&&isolated.total===proof.score.total,'逐条预测与基准记分不一致。')
 const changes=after.map((v,i)=>({...v,original:start[i].pred,prior:start[i].nearest}))
 const spec=source.preparation
 const duplicates=new Set(test.map(r=>JSON.stringify(r.x)))
 const duplicateTrain=safe.filter(r=>duplicates.has(JSON.stringify(r.x))).map(r=>r.id)
 const evidence={
   protocol:'RL-F1',environment,ownerId:owner.digest,runnerId:work.runner.digest,taskId:key.taskId,
   source:source.name,scope:'supplied-rows-only',algorithm:environment.numeric,
   partition:spec?.split===-1?'generated':owner.kind==='local'?'supplied':'example',
   grouping:spec?.group===-1||owner.kind==='iris'?'equal-features':owner.kind==='wine'?'row':owner.kind==='hydraulic'?'cycle':'supplied',
   seed:spec?.seed??null,originalSha256:spec?.sha256??null,features:spec?spec.x.map(i=>spec.headers[i]):null,
   warnings:columnWarnings(rows,spec),counts:{train:t.train.length,eligible:fixed.train.length,tests:test.length,groups:held.size,
      overlap:findings.overlap.length,neighbors:changes.filter(v=>v.prior!==v.nearest).length,changed:changes.filter(v=>v.pred!==v.original).length},
   removed,duplicateTrain,initial,isolated,changes,verifiedTrace:proof.traceDigest
 }
 assert(bytes(evidence)<sizes.records-256,'原表报告太大，请按完整分组缩小数据。')
 return {...evidence,digest:await identify(evidence)}
}
export async function verifyField(owner,report,progress){
 await checkEnvelope(report,'RL-F1')
 assert(owner?.digest===report.ownerId,'这份报告属于另一个工作区。请先打开配套的 workspace.json。')
 const work=await openOwner(owner)
 const computed=await examine(work,progress)
 assert(identical(report,computed),'原表报告中的划分、逐条预测或汇总与复算不符。已保留当前工作区。')
 return computed
}
// Quotes prevent column/line shifts. Also neutralize spreadsheet formula prefixes.
function csv(rows){
 const cell=x=>{
    const s=String(x??'')
    return '"'+(/^[\s\uFEFF]*[=+\-@＝＋－＠\t\r\n]/u.test(s)?"'":'')+s.replaceAll('"','""')+'"'
 }
 return '\ufeff'+rows.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n'
}
export function fieldFiles(work,r){
 assert(r.ownerId===work.owner?.digest,'报告与工作区不匹配。')
 const {isolated:b,initial:a,counts:c}=r
 const excluded=new Set(r.removed.map(x=>x.id))
 const pct=x=>x==null?'未定义':(100*x).toFixed(2)+'%'
 return {
   'workspace.json':JSON.stringify(work.owner)+'\n','analysis.json':JSON.stringify(r)+'\n',
   'predictions.csv':csv([['id','group','truth','initial_prediction','isolated_prediction','initial_neighbor','isolated_neighbor','changed'],
      ...r.changes.map(v=>[v.id,v.group,v.truth,v.original,v.pred,v.prior,v.nearest,Number(v.original!==v.pred)])]),
   'split.csv':csv([['id','group','initial','isolated'],...work.owner.rows.map(v=>[v.id,v.group,v.split,excluded.has(v.id)?'exclude':v.split])]),
   'classes.csv':csv([['label','training','support','correct','predicted','recall','precision'],...b.classes.map(v=>[v.label,v.train,v.support,v.correct,v.assigned,v.recall,v.precision])]),
   'README.txt':`复现实验室 · 分类基线复算

本包含真值和测量值，请自己保管。计算未调用外部模型，未添加挑战故障。
固定欧氏 1 近邻使用输入数值，不另做标准化。并列取训练表中先出现的记录。
训练 ${c.train} 条，隔离 ${c.overlap} 个重叠来源后保留 ${c.eligible} 条。两次使用同一份 ${c.tests} 条评测记录。
命中 ${a.hits}/${a.total} → ${b.hits}/${b.total}。隔离后准确率 ${pct(b.accuracy)}。按评测中出现的 ${b.evaluated} 类平均召回 ${pct(b.balanced)}，原表共 ${b.classes.length} 类。
${r.partition==='generated'?'按组留出，种子 '+r.seed+'。':'使用材料中的划分。'}仅以该表的评测行作为名单，无法证明外部名单完整。
${['row','equal-features'].includes(r.grouping)?'来源号由行号或相同特征推定，无法验证真实采集来源独立。':'仅按所给组号检查。'}隔离后仍有 ${r.duplicateTrain.length} 条训练记录与评测特征完全相同。
${r.warnings.length?'请复核可能包含编号或答案的输入特征。':''}
split.csv 的 exclude 表示移出训练集，不进入评测。classes.csv 的空值表示分母为零。
CSV 可能含电子表格安全前缀。以 JSON 为准。工作区 ${r.ownerId}
批量评测 → 打开文件 → 打开数据复算包。选择原 ZIP，无需解压。也可先打开 workspace.json 再复算 analysis.json。
命令行可在配套版本执行 node contest/cli.mjs check-field workspace.json analysis.json。
工作区不包含原始 CSV 字节，原文件由持有者另存。复算不能证明来源或身份。`
 }
}


export async function openBaseline(data,signal,progress){
 const files=await readBaseline(data,signal)
 const owner=strictJSON(files['workspace.json'])
 const analysis=strictJSON(files['analysis.json'])
 const report=await verifyField(owner,analysis,progress)
 signal?.throwIfAborted()
 const work=await openOwner(owner)
 for(const [name,body] of Object.entries(fieldFiles(work,report))){
   assert(files[name]===body,name+' 与逐条复算生成的文件不一致。已保留当前工作区。')
 }
 return {work,report}
}
