// Sparse representation. The matrix size is bounded by scored rows, not labels squared.
export function classMetrics(scored,classes) {
 const positions=new Map(classes.map(({label},i)=>[label,i]))
 const pairs=new Map()
 for(const row of scored){
  const actual=positions.get(row.truth),predicted=positions.get(row.pred)
  const key=actual*classes.length+predicted
  pairs.set(key,(pairs.get(key)||0)+1)
 }
 let f1=0,recall=0,represented=0
 for(const c of classes){
  c.precision=c.predicted?c.hits/c.predicted:null
  c.recall=c.actual?c.hits/c.actual:null
  c.f1=2*c.hits/(c.actual+c.predicted)
  if(c.actual){recall+=c.recall;represented++}
  f1+=c.f1
 }
 return {
  macroF1:classes.length?f1/classes.length:null,
  balancedAccuracy:represented?recall/represented:null,
  confusion:[...pairs].map(([index,n])=>[Math.floor(index/classes.length),index%classes.length,n])
 }
}
const blank=()=>({n:0,both:0,onlyA:0,onlyB:0,neither:0,delta:null})
function add(group,a,b){
 group.n++
 const outcome=a?(b?'both':'onlyA'):(b?'onlyB':'neither')
 group[outcome]++
 group.delta=(group.onlyA-group.onlyB)/group.n
 return outcome
}

// The common set requires compatible labels on A and B. The reference set
// additionally requires a unique ID in R and uses R's labels for both runs.
export function pairedResults(idx,repeats,visitor){
 const common=blank(),onList=idx.R?blank():null
 for(const [id,ls] of idx.A){
  const rs=idx.B.get(id)
  if(ls.length!==1||rs?.length!==1||repeats.A.has(id)||repeats.B.has(id))continue
  const a=ls[0],b=rs[0]
  if(!a.pred||!b.pred||(a.group&&b.group&&a.group!==b.group))continue
  if(a.truth&&a.truth===b.truth){
   const outcome=add(common,a.pred===a.truth,b.pred===b.truth)
   visitor?.(id,'common',outcome)
  }
  if(!onList)continue
  const list=idx.R.get(id)
  if(list?.length!==1||repeats.R.has(id))continue
  const r=list[0]
  if(!r.truth)continue
  if([a,b].some(v=>(v.group&&r.group&&v.group!==r.group)||(v.truth&&v.truth!==r.truth)))continue
  const outcome=add(onList,a.pred===r.truth,b.pred===r.truth)
  visitor?.(id,'onList',outcome)
 }
 return {common,onList}
}

export function pairedIds(report,scope,kind){
 const idx={},repeats={},found=new Set()
 for(const [k,s] of Object.entries(report.summary)){
  idx[k]=new Map()
  repeats[k]=new Set(s.repeated)
 }
 for(const r of report.rows){
  if(r.split!=='test'||!r.id)continue
  const m=idx[r.file]
  if(!m.has(r.id))m.set(r.id,[])
  m.get(r.id).push(r)
 }
 if(!idx.B)return found
 pairedResults(idx,repeats,(id,set,which)=>{
  if(scope===set&&(which===kind||kind==='all'||(kind==='changed'&&(which==='onlyA'||which==='onlyB'))))found.add(id)
 })
 return found
}

// Explanatory views over the original RL2.1 evidence. Never change the report or replace its denominators.
export function issueUnits(report) {
 const units=new Map()
 for(const x of report.issues){
  const mode=x.type==='leak'?'组来源':['duplicate','missing','extra','source','label'].includes(x.type)?'个 ID':'行'
  if(!units.has(x.type))units.set(x.type,{unit:mode,flags:0,keys:new Set()})
  const bucket=units.get(x.type)
  bucket.keys.add(mode==='组来源'?x.group:mode==='个 ID'?x.id:x.file+'/'+x.row)
  bucket.flags++
 }
 return new Map([...units].map(([type,item])=>[type,{n:item.keys.size,unit:item.unit,flags:item.flags}]))
}

// Track target membership separately for every run. A missing evaluation ID can still be present in training.
export function locateTargets(report) {
 if(!report.summary.R?.unique)return []
 const base=new Map()
 for(const r of report.rows)if(r.file==='R'&&r.id){
  if(!base.has(r.id))base.set(r.id,[])
  base.get(r.id).push(r.row)
 }
 const runs=[]
 for(const c of report.comparisons){
  if(c.right!=='R')continue
  const k=c.left,ids=new Map(),train=new Set(),untestedTrain=new Set(),used=new Set()
  for(const [id,target] of base)ids.set(id,{target,train:[],test:[],val:[],unknown:[]})
  for(const r of report.rows){
   if(r.file!==k||!ids.has(r.id))continue
   ids.get(r.id)[r.split==='?'?'unknown':r.split].push(r.row)
   if(r.split==='train')train.add(r.id)
  }
  for(const id of train)if(!ids.get(id).test.length)untestedTrain.add(id)
  for(const pair of c.reference?.rowPairs||[])used.add(pair[1])
  runs.push({file:k,ids,train,untestedTrain,used,comparison:c})
 }
 return runs
}

