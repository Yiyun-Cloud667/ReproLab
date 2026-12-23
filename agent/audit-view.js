import {locateTargets,issueUnits} from '../metrics.js'
// Fixed numerical projection made in the browser. No class names, columns, IDs,
// filenames, table cells, model text, or other user-controlled strings.
export function projectAudit(report){
  const {summary:s,comparisons}=report
  const flags=issueUnits(report),runs=locateTargets(report)
  const count=k=>flags.get(k)?.n??0
  const run=k=>{
    const row=s[k]
    if(!row)return null
    const ref=comparisons.find(c=>c.left===k&&c.right==='R')
    const errors=row.confusion?.filter(([a,b])=>a!==b)
    return {
      rows:row.records,train:row.train,test:row.test,distinct:row.unique,
      repeated:row.repeated.length,fullGroups:row.isolationKnown,overlap:row.overlap.length,
      hits:row.hits,n:row.n,unknown:row.unknown.length,classes:row.classes.length,
      macroF1:row.macroF1??null,balanced:row.balancedAccuracy??null,
      topError:errors?errors.reduce((n,t)=>Math.max(n,t[2]),0):null,
      target:ref?{missing:ref.missing.length,extra:ref.extra.length,shared:ref.shared,labels:ref.label.length,
        sources:ref.source.length,inTrain:runs.find(r=>r.file===k)?.train.size??0,hits:ref.reference.hits,n:ref.reference.n}:null
    }
  }
  const diff=comparisons.find(c=>c.right==='B')
  const pair=x=>x?{n:x.n,both:x.both,onlyA:x.onlyA,onlyB:x.onlyB,neither:x.neither}:null
  return {
    A:run('A'),B:run('B'),
    R:s.R?{rows:s.R.records,distinct:s.R.unique,repeated:s.R.repeated.length,unknown:s.R.unknown.length}:null,
    paired:diff?{missing:diff.missing.length,extra:diff.extra.length,shared:diff.shared,
      common:pair(diff.paired?.common),onList:pair(diff.paired?.onList)}:null,
    flags:Object.fromEntries(['blank','duplicate','split','group','truth','pred','label','source'].map(k=>[k,count(k)]))
  }
}
const runs=a=>['A','B'].filter(k=>a[k]).map(k=>[k,a[k]])
export function auditChoices(a){
  const f=a.flags,xs=runs(a).map(z=>z[1]),list=[]
  if(f.blank||f.duplicate||f.split||f.label||f.source)list.push('identity')
  if(xs.some(x=>x.overlap))list.push('isolation')
  if(xs.some(x=>x.target&&(x.target.missing||x.target.extra||x.target.inTrain)))list.push('coverage')
  if(!a.R||a.R.unknown||xs.some(x=>!x.fullGroups||x.unknown)||f.group||f.pred||f.truth)list.push('supplement')
  if(a.paired&&(a.paired.missing||a.paired.extra))list.push('pairs')
  if(!list.length)list.push(xs.some(x=>x.n>x.hits)?'errors':'document')
  return list
}
export function auditTools(a){
  const series=fn=>Object.fromEntries(runs(a).map(([k,x])=>[k,fn(x)]))
  return {
    inspect_rows:()=>({flags:a.flags,...series(({rows,train,test,distinct,repeated,unknown})=>({rows,train,test,distinct,repeated,unknown})),R:a.R}),
    inspect_groups:()=>series(({fullGroups,overlap})=>({fullGroups,overlap})),
    compare_ids:()=>({R:a.R,...series(({target,train})=>target&&!train?{...target,inTrain:null}:target)}),
    metrics:()=>series(({hits,n,classes,macroF1,balanced,topError})=>({hits,n,classes,macroF1,balanced,topError})),
    ...(a.paired?{paired:()=>a.paired}:{})
  }
}
export const priorities={
  identity:['先核对编号和标签','先处理空编号、重复记录、未识别的划分和标签或来源冲突，再比较指标。'],
  isolation:['先隔离同源样本','先固定评测名单，移出与评测来源重叠的训练记录。在原实验中重新训练并导出新的预测。'],
  coverage:['先还原评测名单','逐个核对缺失、新增和进入训练的目标编号。需要补测时，先在原实验重新推断。'],
  supplement:['先补齐判断条件','查明缺少的训练行、来源、真值、预测或实验前名单。缺少证据的项目保持未判定。'],
  pairs:['先固定比较对象','两版的评测编号不完全相同。先比较对齐且真值一致的记录，再检查各自覆盖范围。'],
  errors:['查证模型错分','当前所查数据项未见异常。打开混淆矩阵，从最常见的错分回到原表。'],
  document:['保存评测依据','当前所查数据项未见异常。连同划分、原定名单和训练说明一起保存，便于他人复核。']
}

