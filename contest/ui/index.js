import {identify} from '../../benchmark-core.js'
import {featureTable,featureCSV} from '../../experiment.js'
import {strictJSON} from '../../integrity.js'
import {sources,makeWorkspace,openOwner,openRunner,sizes,assert,bytes} from '../workspace.js'
import {configFor,referenceCheck,runSeries,review,estimate} from '../records.js'
import {resultFiles,resultsCSV,readyFiles,asJSON,filename,modesText} from '../export.js'
import {saveStudy,openStudy,assessment} from '../archive.js'
import {examine,verifyField,fieldFiles,openBaseline} from '../field.js'
import {fieldView,emptyFilter,classRows,predictionRows} from './field.js'
import {exercise,feedback} from './handoff.js'
import {maxArchive,verifyPacket} from '../packet.js'
import {verifyMany,aggregateMarkdown} from '../summary.js'
import {parseOriginal,suggest,convert,reproduce} from '../columns.js'
import {available,columnList,selection} from './columns.js'
import {ticks} from '../machine.js'
import {esc,button,stepText,current,channel} from './basic.js'
import {startView,resultView,modalView,predictionTable} from './views.js'
import {zipSync,strToU8} from 'fflate'
async function get(path){
 const request=await fetch('/'+path,{credentials:'omit',mode:'same-origin',redirect:'error'})
 if(!request.ok)throw Error('内置材料不可用，请使用完整版本。')
 return request.json()
}
function download(file,body,type='application/json'){
 const a=document.createElement('a')
 a.download=file
 a.href=URL.createObjectURL(new Blob([body],{type}))
 document.body.appendChild(a);a.click();a.remove()
 setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
const zip=(name,files)=>download(name+'.zip',zipSync(Object.fromEntries(Object.entries(files).map(([path,body])=>[path,strToU8(body)])),{level:3}),'application/zip')
const hidden=(el,flag=true)=>{el.hidden=flag}
const oneBatch=()=>({tab:'judge',selected:0,page:0,filter:'all',q:''})
const defaults=()=>({view:'start',mode:'reference',measurement:null,field:emptyFilter(),history:[],attempts:1,pick:-1,unsaved:false,channel:0,...oneBatch()})
export async function mount(root,api={}){
 const fetchFile=api.get||get
 const load=async kind=>makeWorkspace(await fetchFile(sources[kind].file),kind)
 const [first,cycles]=await Promise.all([load('hydraulic'),fetchFile('contest/materials/cycle.json')])
 assert(await identify(cycles)==='84263805e6465d856abec46cec7c58691c1cc9dde87e2de0108ebb00dbab693f','实测温度文件未通过核对，请使用配套的原始材料。')
 const s={...defaults(),work:first,cycle:cycles.C0050,cycles}
 let controller,modelRun=false,loading=false,staged=null,modalName='',meta,openKind,working=false,recover
 root.innerHTML=`<div id="srAlert" role="alert" hidden tabindex="-1"></div>
 <div id="srMessage" role="status" tabindex="-1" hidden></div>
 <div id="srContent"></div><div id="srProcessing" hidden></div>
 <input hidden id="srFile" type="file" accept=".json,.csv">
 <dialog id="srDialog" aria-labelledby="srDialogTitle"><div class="srRow"><h2 id="srDialogTitle"></h2>${button('close','','close','srIcon','aria-label="关闭"')}</div>
 <div id="srDialogAlert" role="alert" hidden tabindex="-1"></div><div id="srBody"></div></dialog>`
 const el=id=>root.querySelector('#'+id),popup=el('srDialog'),content=el('srContent'),processing=el('srProcessing')
 const top=()=>{
   if(!root.hidden){window.scrollTo(0,0);el('srTitle')?.focus({preventScroll:true})}
 }
 const clear=()=>{hidden(el('srMessage'));hidden(el('srAlert'));hidden(el('srDialogAlert'))}
 const msg=(text)=>{
   el('srMessage').textContent=text;hidden(el('srMessage'),false)
 }
 const problem=e=>{
   const box=el(popup.open?'srDialogAlert':'srAlert')
   hidden(box,false)
   if(e.name==='NotReadableError'&&popup.open&&el('srPaste')){
    el('srPaste').open=true
    box.textContent='当前浏览器无法读取本机文件。可以在下方粘贴文本，或换用其他浏览器。'
    box.focus();return
   }
   box.textContent=e instanceof TypeError?'文件不可用或字段不完整，请核对格式后重试。':e.message||'本次操作没有完成。'
   box.focus()
   if(recover&&!popup.open)box.insertAdjacentHTML('beforeend',button('rescue','下载待复核原始记录','download'))
 }
 const draw=(scroll=false)=>{
   content.innerHTML=s.view==='start'?startView(s,api):s.view==='field'?fieldView(s):resultView(s)
   if(scroll)top()
 }
 const modal=kind=>{
   modalName=kind
   hidden(el('srDialogAlert'))
   const [title,body]=modalView(s,api,kind,staged)
   el('srDialogTitle').textContent=title
   el('srBody').innerHTML=body
   if(!popup.open)popup.showModal()
   popup.scrollTop=0
   popup.querySelector('[data-r=close]').focus({preventScroll:true})
 }
 const close=()=>{popup.close();modalName='';if(el('srRaw'))el('srRaw').value=''}
 const busy=()=>working||loading
 const dirty=()=>s.unsaved||s.history.some(x=>!x.saved&&!x.imported)||!!recover
 const stop=()=>{
   if(!controller||controller.signal.aborted)return
   controller.abort(new DOMException('已停止处理。','AbortError'))
   if(modelRun)api.cancel?.()
   if(el('srStatus'))el('srStatus').textContent='正在保留已完成的记录…'
 }
 const replace=(work,unsaved=false,measurement=null)=>{
   Object.assign(s,defaults(),{work,unsaved,measurement,view:measurement?'field':'start'})
   staged=null;recover=null;close();draw(true)
   if(measurement)msg('已从复算包重新计算。划分、每条预测、各类指标与导出表格一致。')
 }
 function restore(data){
   Object.assign(s,defaults(),data)
   staged=null;recover=null;close();inspect(data.pick)
   msg('已恢复 '+data.history.length+' 个批次，各项结果均由本机重新核验。')
 }
 async function readArchive(object){
   const confirm=dirty()||s.history.length>0
   spin('逐批核对存档材料')
   let data
   try{
     const {signal}=controller
     data=await openStudy(object,{onProgress:progress,progress:async()=>{signal.throwIfAborted();await ticks()}})
     signal.throwIfAborted()
   }finally{done()}
   if(confirm){staged={archive:data};modal('replace')}
   else restore(data)
 }
 async function saveArchive(){
   const body=await saveStudy(s.work,s.history,s.pick)
   download('study.json',asJSON(body))
   s.unsaved=false
   for(const item of s.history)item.saved=true
 }
 async function createPack(){
   spin('准备验收包')
   try{
     const {index,files}=await assessment(s.work,s.history,s.pick,{signal:controller.signal,pause:ticks,phase:resetProgress,onProgress:progress})
     controller.signal.throwIfAborted()
     zip('assessment-'+filename(s.work),files)
     msg('已生成含答案的验收包。可回到设置选择「复核验收包」。'+(index.pending.includes('baseline')?'本包没有真实模型基线。':'模型来源仍需独立核验。'))
   }finally{done()}
 }
 function change(work,unsaved=false,measurement=null){
   if(dirty()||s.history.length){staged={work,unsaved,measurement};modal('replace')}
   else replace(work,unsaved,measurement)
 }
 function inspect(i){
   const r=s.history[i].report
   const n=r.grades.findIndex(x=>['fail','stopped'].includes(x.status))
   const incomplete=r.config.mode==='manual'?r.grades.findIndex(g=>g.status==='partial'||g.status==='pending'):-1
   let pick=n>=0?n:incomplete>=0?incomplete:r.grades.findIndex(x=>x.condition==='both')
   Object.assign(s,oneBatch(),{pick:i,view:'result',selected:Math.max(0,pick)})
   draw(true)
 }
 function remember(x){
   const ix=s.history.findIndex(v=>v.records.digest===x.records.digest)
   if(ix>=0)return ix
   s.history.push(x)
   return s.history.length-1
 }
 function room(){
   if(s.history.length>=8||s.history.reduce((a,b)=>a+b.size,0)>60*1024**2){modal('capacity');return false}
   return true
 }
 function spin(text,canStop=true){
   close()
   working=true;controller=new AbortController()
   hidden(content);hidden(processing,false)
   processing.innerHTML=`<section class="srBlock srProgress">
    <div class="srProgressHead"><h2 tabindex="-1" id="srPhase">${esc(text)}</h2>
     ${canStop?button('stop','停止','stop','','aria-label="停止本批"'):''}</div>
    <p id="srStatus" role="status">准备起始材料…</p><progress id="srMeter" aria-label="批次进度" max="1" value="0"></progress>
    <div id="srActivity"></div></section>`
   window.scrollTo(0,0);el('srPhase').focus({preventScroll:true})
 }
 function done(){
   controller=null;working=false;modelRun=false
   hidden(content,false);hidden(processing)
   processing.innerHTML=''
 }
 const progress=({event,index,total})=>{
   const meter=el('srMeter')
   meter.max=Math.max(1,total)
   meter.value=index
   const text=(index<total?'第 '+(index+1)+' / '+total+' 次':'已执行 '+index+' 次')+(event?' · '+stepText(event):'')
   el('srStatus').textContent=text
   if(event?.type==='tool')el('srActivity').insertAdjacentHTML('afterbegin',`<p>${esc(text)}</p>`)
   while(el('srActivity').children.length>4)el('srActivity').lastChild.remove()
 }
 const resetProgress=t=>{el('srPhase').textContent=t;el('srActivity').textContent=''}
 async function measure(imported){
   assert(s.work.owner,'请先打开持有者的 workspace.json。')
   spin(imported?'核对原表与逐条预测':'按同一评测名单复算')
   const signal=controller.signal
   el('srMeter').removeAttribute('value')
   el('srStatus').textContent='检查来源，计算欧氏最近邻，逐条核验预测…'
   const pause=async()=>{await ticks();signal.throwIfAborted()}
   try{
      await pause()
      const result=imported?await verifyField(s.work.owner,imported,pause):await examine(s.work,pause)
      signal.throwIfAborted()
      Object.assign(s,{measurement:result,view:'field',field:emptyFilter()})
   }finally{done();draw(true)}
   if(imported)msg('工作区和报告匹配，已重新计算训练划分、逐条预测及各类表现。')
 }
 function updateField(scroll=false){
   el('srClassRows').innerHTML=classRows(s)
   el('srFieldRows').innerHTML=predictionRows(s)
   if(scroll){
     el('srRecordTitle').focus({preventScroll:true})
     el('srFieldDetail').scrollIntoView({block:'nearest'})
   }
 }
 async function perform(mode,imported=null){
   if(!room())return
   const info=api.connection?.()
   const cfg=imported?null:mode==='model'?configFor(info?.mode,s.attempts,info):configFor(mode)
   if(mode==='model')assert(info&&cfg.model,'模型连接已失效，请重新连接。')
   if(cfg)assert(estimate(s.work,cfg)<=sizes.records-1024,'当前批次预计超过记录大小限制。请缩短编号、减少行数或尝试次数。')
   spin(imported?'正在重放记录':mode==='model'?'先校验参考路径':'正在运行'+modesText[mode])
   const {signal}=controller
   const callbacks={signal,onProgress:progress,pause:ticks}
   let i=-1
   try{
     await ticks()
     if(mode==='model'){
       const ref=await referenceCheck(s.work,callbacks)
       signal.throwIfAborted()
       // Preserve the reference demonstration separately. It is never sent to the decision maker.
       if(!s.history.some(x=>x.records.config.mode==='reference'&&!x.imported&&x.report.summary.attempted===4&&x.report.grades.every(g=>['pass','ungraded'].includes(g.status)))){
         remember({...ref,size:bytes(ref.records),saved:false,imported:false})
       }
       modelRun=true;resetProgress('模型独立执行中')
     }
     const runner=imported||mode==='calibration'?s.work:await openRunner(s.work.runner)
     const records=imported||await runSeries(runner,cfg,{...callbacks,invoke:api.invoke})
     modelRun=false
     if(!imported)recover=records
     resetProgress('逐步复算输入、输出和预测')
     if(!imported)el('srProcessing').querySelector('button')?.remove()
     const out=await review(s.work,records,{onProgress:progress,progress:async()=>{if(imported)signal.throwIfAborted();await ticks()}})
     if(imported)signal.throwIfAborted()
     i=remember({...out,records,imported:!!imported,size:bytes(records),saved:!!imported})
     recover=null
   }finally{
     done()
     if(i>=0){
       inspect(i)
       if(imported)msg(imported.config.mode==='manual'?'手动选择已逐步复算。请点选各题核对证据，执行者身份需另行确认。':'记录已按当前材料逐步复算。文件中的模型身份仅为声明。')
     }else draw()
   }
 }
 const pick=kind=>{
   openKind=kind
   const file=el('srFile')
   file.multiple=kind==='packet'
   file.accept=['packet','baseline'].includes(kind)?'.zip':['original','raw'].includes(kind)?'.csv':kind==='features'?'.csv,.json':'.json'
   file.value=''
   if(kind==='features'||kind==='raw'){
     meta={name:el('srName').value.trim(),license:el('srLicense').value.trim()}
     assert(meta.name&&meta.license,'请先填写实验名称和材料来源。')
   }
   file.click()
 }
 async function checkZip(file,all){
   staged=null
   spin('正在读取验收包')
   const {signal}=controller
   try{
     await ticks()
     signal.throwIfAborted()
     if(!/\.zip$/i.test(file.name)||file.size<22||file.size>maxArchive){
       throw Object.assign(new Error('请选择本工具生成的验收包，最大 64 MiB。'),{group:'material',where:'ZIP'})
     }
     const opts={signal,phase:resetProgress,onProgress:progress,pause:ticks}
     if(all?.length>1)staged={receipt:await verifyMany(all,opts)}
     else staged=await verifyPacket(new Uint8Array(await file.arrayBuffer()),opts)
     signal.throwIfAborted()
   }catch(e){
     if(signal.aborted){staged=null;throw signal.reason}
     staged={receipt:{protocol:'RL-V1',checkedAt:new Date().toISOString(),checks:'failed',scope:'local-self-consistency',
        group:e.group??'environment',where:e.where??'ZIP',reason:e.group?e.message:'无法读取文件，请确认权限或换用新版浏览器。',outboundRequests:0}}
   }finally{done()}
   modal('verified')
 }
 async function receive(file,pasted,all){
   if(!file||busy())return
   loading=true;clear()
   try{
     if(openKind==='packet'){await checkZip(file,all);return}
     if(openKind==='baseline'){
       assert(file.size>0&&file.size<=maxArchive,'请选择本工具导出的数据复算包，最大 64 MiB。')
       spin('检查复算包中的工作区和结果表')
       const signal=controller.signal
       el('srMeter').removeAttribute('value')
       el('srStatus').textContent='正在按工作区重新计算，核对六份文件…'
       let checked
       try{
          checked=await openBaseline(new Uint8Array(await file.arrayBuffer()),signal,async()=>{await ticks();signal.throwIfAborted()})
          signal.throwIfAborted()
       }finally{done()}
       change(checked.work,false,checked.report)
       return
     }
     const cap=['study','records','analysis'].includes(openKind)?sizes.records:openKind==='runner'?sizes.runner+16:4*1024**2
     assert(file.size>0&&file.size<=cap,'文件为空或超过本次导入的大小限制。')
     if(['raw','original'].includes(openKind)){
       assert(/\.csv$/i.test(file.name),'请选择 UTF-8 编码的 CSV。')
       const data=new Uint8Array(await file.arrayBuffer())
       if(openKind==='raw'){
         const table=await parseOriginal(data,window.Papa,!!el('srNoHeader')?.checked)
         staged={table,picks:suggest(table),meta}
         modal('map')
       }else{
         const source=s.work.owner?.source
         assert(source?.preparation,'请先打开带列映射的工作区。')
         const rows=await reproduce(data,window.Papa,source.preparation)
         const fresh=await makeWorkspace(rows,'local',source)
         assert(fresh.owner.digest===s.work.owner.digest&&fresh.runner.digest===s.work.runner.digest,'从原始 CSV 无法生成相同实验，请核实工作区。')
         msg('已用原始 CSV 复算。文件摘要、列映射、划分和 4 道题的起点全部一致。')
         window.scrollTo(0,0);el('srMessage').focus?.()
       }
       return
     }
     const raw=pasted??new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())
     if(openKind==='features'){
       assert(/\.(json|csv)$/i.test(file.name),'请选择 CSV 或 JSON 文件。')
       const table=featureTable(raw,file.name,window.Papa,{allowOverlap:true})
       change(await makeWorkspace(table,'local',meta),true)
     }else{
       const object=strictJSON(raw)
       if(openKind==='open'){
         const types={'RL-F1':'analysis','RL-A1':'study','RL-W1':'owner','RL-R1':'runner','RL-L1':'records'}
         assert(Object.hasOwn(types,object?.protocol),'无法识别文件类型。请粘贴工作区、执行材料或运行记录的原始 JSON。')
         openKind=types[object.protocol]
       }
       if(openKind==='analysis')await measure(object)
       else if(openKind==='study'){await readArchive(object)}
       else if(openKind==='records'){
         assert(object?.protocol==='RL-L1','请选择导出的 records.json。')
         assert(object.runnerId===s.work.runner.digest,'轨迹与当前材料不匹配。请先选择对应的 workspace.json。')
         await perform('import',object)
       }else change(openKind==='owner'?await openOwner(object):await openRunner(object))
     }
   }catch(e){problem(e)}
   finally{loading=false;el('srFile').value=''}
 }
 function files(which){
   const w=s.work,x=current(s)
   if(which==='template')return download('features.csv','\ufeff'+featureCSV,'text/csv;charset=utf-8')
   if(which==='owner'||which==='runner'){
     const owner=which==='owner'
     download(owner?'workspace.json':'runner.json',asJSON(owner?w.owner:w.runner))
     if(owner)s.unsaved=false
   }else if(which==='taskzip'){
     zip('reprolab-task-'+filename(w),readyFiles(w))
     s.unsaved=false
   }else if(which==='rescue')download('unverified-records.json',asJSON(recover))
   else if(which==='csv')download('results.csv',resultsCSV(x.report),'text/csv;charset=utf-8')
   else{
     if(which==='records')download('records.json',asJSON(x.records))
     else zip('reprolab-'+x.report.config.mode+'-'+filename(w),resultFiles(w,x.records,x))
     x.saved=true
   }
 }
 function refocus(key,scroll){
   draw()
   const target=scroll?el('srItemTitle'):content.querySelector('[data-r="'+key+'"]')
   target?.focus({preventScroll:true})
   if(scroll)el('srDetail').scrollIntoView({block:'start'})
 }
 function updateColumns(focus=null){
   const list=el('srColumns')
   if(!list||!staged?.table)return
   list.innerHTML=columnList(staged)
   hidden(el('srSeedBox'),staged.picks.split!==-1)
   hidden(el('srGroupNote'),staged.picks.group!==-1)
   if(focus)list.querySelector('[data-r="'+focus+'"]')?.focus({preventScroll:true})
 }
 async function act(key){
   const [k,v]=key.split(':')
   if(k==='stop'){stop();return}
   if(busy())return
   clear()
   switch(k){
    case 'close':close();staged=null;break
    case 'lab':close();api.lab?.();break
    case 'settings':await api.settings?.();break
    case 'mode':s.mode=v;refocus(key);break
    case 'input':{
      const back=staged?.table?staged.meta:null
      staged=null;modal('input')
      if(back){el('srName').value=back.name;el('srLicense').value=back.license}
      break
    }
    case 'column':{
      const p=staged.picks,i=Number(v)
      if(!available(staged.table,p,i))break
      p.x=p.x.includes(i)?p.x.filter(j=>j!==i):[...p.x,i]
      updateColumns(key);break
    }
    case 'chooseNumeric':case 'clearNumeric':{
      const {table,picks}=staged
      picks.x=k==='clearNumeric'?[]:table.columns.flatMap((c,i)=>available(table,picks,i)&&!c.reserved&&c.levels>1?[i]:[])
      updateColumns(key);break
    }
    case 'previewTable':{
      const {table,picks,meta:source}=staged
      if(picks.split===-1){
        const raw=el('srMapSeed').value.trim()
        assert(/^\d{1,10}$/.test(raw),'种子须为 0 至 4294967295 的整数。')
        picks.seed=Number(raw)
      }
      loading=true
      try{
        const selected=selection(table,picks)
        const ids=selected.x.filter(j=>table.columns[j].identifier)
        assert(!ids.length,'「'+ids.map(j=>table.headers[j]).join('、')+'」是编号类字段。请指定为样本 ID 或移出特征，避免通过编号推测类别。')
        const {rows,spec,stats}=convert(table,selected)
        const work=await makeWorkspace(rows,'local',{...source,preparation:spec})
        staged={...staged,work,stats}
        modal('previewTable')
      }finally{loading=false}
      break
    }
    case 'useTable':if(staged?.work)change(staged.work,true);break
    case 'distance':s.field.sample=+v;modal('distance');break
    case 'neighbor':s.sampleIndex=+v;s.detailChannel=0;modal('neighbor');break
    case 'tsprobe':{
      s.detailChannel=+v
      const target=el('srProbePlot')
      target.innerHTML=channel({...s,detail:true,cycle:s.cycles[target.dataset.group],channel:s.detailChannel})
      target.querySelector('[aria-pressed=true]').focus({preventScroll:true})
      break
    }
    case 'ts':s.channel=+v;el('srChart').innerHTML=channel(s);el('srChart').querySelector('[aria-pressed=true]').focus({preventScroll:true});break
    case 'run':
      if(s.mode==='model'){
        if(!api.connection?.())return api.settings?.()
        modal('budget')
      }else await perform(s.mode)
      break
    case 'runApi':await perform('model');break
    case 'field':await measure();break
    case 'fieldZip':{
      zip('ReproLab-数据复算-'+s.measurement.digest.slice(0,10),fieldFiles(s.work,s.measurement))
      s.unsaved=false
      msg('请确认下载成功。解压后保留 workspace.json 和 analysis.json，文件含真值。')
      break
    }
    case 'focusClass':
      s.field={...emptyFilter(),classes:s.field.classes,focus:s.field.focus===+v?-1:+v}
      el('srFieldSearch').value='';el('srFieldChoice').value='all'
      updateField(matchMedia('(max-width:850px)').matches)
      if(!matchMedia('(max-width:850px)').matches)content.querySelector('[data-r="'+key+'"]')?.focus({preventScroll:true})
      break
    case 'classPage':s.field.classes=+v;updateField();el('srClassRows').querySelector('button')?.focus();break
    case 'fieldPage':s.field.offset=+v;updateField(true);break
    case 'clearField':s.field=emptyFilter();el('srFieldSearch').value='';el('srFieldChoice').value='all';updateField();el('srFieldSearch').focus();break
    case 'latest':inspect(s.history.length-1);break
    case 'back':s.view='start';draw(true);break
    case 'grade':Object.assign(s,oneBatch(),{selected:+v});refocus(key,matchMedia('(max-width: 800px)').matches);break
    case 'tab':Object.assign(s,{page:0,tab:v,q:'',filter:'all'});refocus(key);break
    case 'page':s.page=Math.max(0,+v);refocus('tab:'+s.tab);break
    case 'doReset':{
      const w=s.work
      loading=true
      try{
        s.work=w.owner?await openOwner(w.owner):await openRunner(w.runner)
        s.view='start';s.mode='reference';close();draw(true)
        msg('已复原 4 道题，所有起始摘要一致。历史批次保留在本页。')
      }finally{loading=false}
      break
    }
    case 'forget':s.history.shift();s.pick=Math.max(0,s.pick-1);s.view='start';close();draw(true);break
    case 'accept':if(staged?.archive)restore(staged.archive);else if(staged)replace(staged.work,staged.unsaved,staged.measurement);break
    case 'study':await saveArchive();break
    case 'feedback':{
      const {report}=current(s)
      download('ReproLab-复核单-'+report.recordsId.slice(0,10)+'.html',feedback(report),'text/html;charset=utf-8')
      break
    }
    case 'peer':{
      loading=true
      try{
        const runner=s.work.runner
        download('ReproLab-执行题-'+runner.digest.slice(0,10)+'.html',await exercise(runner),'text/html;charset=utf-8')
        el('srSent').hidden=false
      }finally{loading=false}
      break
    }
    case 'pack':await createPack();break
    case 'receipt':if(staged?.receipt)download(staged.receipt.protocol==='RL-V2'?'summary.json':'review.json',asJSON(staged.receipt));break
    case 'aggregate':if(staged?.receipt?.protocol==='RL-V2')download('SUMMARY.md',aggregateMarkdown(staged.receipt),'text/markdown;charset=utf-8');break
    case 'loadVerified':
      if(!staged?.archive)break
      if(dirty()||s.history.length)modal('replace')
      else restore(staged.archive)
      break
    case 'pick':pick(v);break
    case 'paste':{
       const raw=el('srRaw').value
       const size=new TextEncoder().encode(raw).byteLength
       assert(raw.trim()&&size<=4194304,'粘贴内容为空或超过 4 MiB。')
       openKind=v
       if(v==='features')meta={name:el('srName').value.trim(),license:el('srLicense').value.trim()}
       await receive({name:raw.trimStart().startsWith('[')?'table.json':'table.csv',size},raw)
       break
    }
    case 'zip':case 'records':case 'csv':case 'runner':case 'owner':case 'taskzip':case 'template':case 'rescue':files(k);break
    default:modal(k)
   }
 }
 root.addEventListener('click',event=>{
   const b=event.target.closest('button[data-r]')
   if(b&&!b.disabled)act(b.dataset.r).catch(problem)
 })
 popup.addEventListener('cancel',e=>{if(loading)e.preventDefault();else staged=null})
 root.addEventListener('change',async event=>{
   const a=event.target
   if(busy())return
   try{
    if(a.id==='srFile')return await receive(a.files[0],undefined,[...a.files])
    if(a.dataset.role&&modalName==='map'&&staged?.picks){
      const p=staged.picks,k=a.dataset.role
      if(['truth','id','group','split'].includes(k)){
        p[k]=Number(a.value)
        p.x=p.x.filter(i=>i!==p[k])
        clear();updateColumns()
      }
      return
    }
    if(a.id==='srFieldChoice'){s.field.offset=0;s.field.filter=a.value;updateField();return}
    if(a.id==='srSource'){
     const value=a.value
     a.value=s.work.owner&&s.work.owner.kind!=='local'?s.work.owner.kind:'current'
     if(value==='current')return
     loading=true
     try{change(await load(value))}finally{loading=false}
    }else if(a.id==='srTries')s.attempts=+a.value
    else if(a.id==='srHistory')inspect(+a.value)
    else if(a.id==='srFilter'){s.page=0;s.filter=a.value;el('srPrediction').innerHTML=predictionTable(s)}
   }catch(e){problem(e)}
 })
 root.addEventListener('input',e=>{
   if(e.target.id==='srFieldSearch'){s.field.offset=0;s.field.q=e.target.value.trim();updateField();return}
   if(e.target.id==='srMapSeed'){
     const value=e.target.value.trim()
     if(/^\d{1,10}$/.test(value)&&+value<4294967296&&el('srDialogAlert').textContent.includes('种子'))hidden(el('srDialogAlert'))
   }
   if(e.target.id==='srSearch'){s.page=0;s.q=e.target.value;el('srPrediction').innerHTML=predictionTable(s)}
 })
 return {busy,dirty,stop,runningAgent:()=>modelRun,show:()=>draw(true),importTable:()=>act('input')}
}
