// Recompute one prediction from the selected split and count exact distance ties.
// This inspector never participates in model input or grade generation.
import {assert} from './workspace.js'
export function firstChange(result){
 if(!result?.trace)return null
 const initial=new Map(result.initial.steps[2].output.map(p=>[p.id,p]))
 const changed=result.trace.steps[2].output.filter(p=>initial.has(p.id)&&initial.get(p.id).nearest!==p.nearest)
 return (changed.find(p=>initial.get(p.id).pred!==p.pred)||changed[0])?.id??null
}
export function explainNeighbor(task,trace,id){
 if(!trace)return null
 const {test,train}=trace.steps[1].output
 if(!test.includes(id))return null
 const target=task.pool.find(r=>r.id===id),kept=new Set(train)
 const saved=trace.steps[2].output.find(p=>p.id===id)
 return checkedNeighbor(target,task.train.filter(r=>kept.has(r.id)),saved)
}
export function checkedNeighbor(target,train,saved){
 const distances=(r)=>r.x.reduce((sum,x,i)=>{const d=x-target.x[i];return sum+d*d},0)
 let row,best=Infinity,ties=0
 for(const candidate of train){
   const d=distances(candidate)
   if(d<best){row=candidate;best=d;ties=1}
   else if(d===best)ties++
 }
 assert(row&&row.id===saved?.nearest&&row.truth===saved.pred,'最近邻与已提交的产物不一致，请重新核对。')
 return {row,distance:Math.sqrt(best),squared:best,ties,sameGroup:row.group===target.group,training:train.length}
}
export function inspectOne(task,result,index,answers){
 const target=task.pool[index]
 assert(target&&result?.initial,'本次记录缺少预测或该样本。')
 const actual=answers?.find(row=>row.id===target.id)?.truth??null
 const before=explainNeighbor(task,result.initial,target.id)
 const after=explainNeighbor(task,result.trace,target.id)
 return {target,actual,before,after}
}
