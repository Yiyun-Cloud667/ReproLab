#!/usr/bin/env node
// Independent, offline CLI. Node built-ins only for JSON, no server and no implicit key lookup.
import {readFile,stat,mkdir,writeFile} from 'node:fs/promises'
import {resolve,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {strictJSON} from '../integrity.js'
import {makeWorkspace,openOwner,openRunner,sources,sizes,assert} from './workspace.js'
import {runSeries,review,referenceCheck,configFor} from './records.js'
import {readyFiles,resultFiles,asJSON} from './export.js'
const root=fileURLToPath(new URL('..',import.meta.url))
const help=`ReproLab · 仅本机。每次写入一个不存在的新目录。
node contest/cli.mjs init hydraulic|iris|wine|表.json|表.csv 新目录
node contest/cli.mjs reset private/workspace.json 新目录
node contest/cli.mjs rebuild private/workspace.json 原始.csv 新目录
node contest/cli.mjs run runner.json 新目录
node contest/cli.mjs reference private/workspace.json 新目录
node contest/cli.mjs calibrate private/workspace.json 新目录
node contest/cli.mjs field workspace.json 新目录
node contest/cli.mjs check-field workspace.json analysis.json
node contest/cli.mjs grade private/workspace.json records.json 新目录
node contest/cli.mjs replay private/workspace.json records.json 新目录
node contest/cli.mjs summarize 新目录 验收包1.zip 验收包2.zip [更多验收包]
执行者只接收 runner.json。grade 和 replay 都会重新执行所有记录，只给持有者评分。`
async function text(path,limit=sizes.records){
 const info=await stat(path)
 assert(info.isFile()&&info.size>0&&info.size<=limit,'文件类型或大小不支持。')
 const buf=await readFile(path)
 assert(buf.length<=limit,'文件过大。')
 return new TextDecoder('utf-8',{fatal:true}).decode(buf)
}
const json=async(file,limit)=>strictJSON(await text(file,limit))
async function save(folder,files){
 await mkdir(folder,{mode:0o700})
 for(const [name,value] of Object.entries(files)){
   const target=resolve(folder,name)
   await mkdir(dirname(target),{recursive:true,mode:0o700})
   await writeFile(target,value,{flag:'wx',mode:0o600})
 }
}
async function prepare(which){
 if(Object.hasOwn(sources,which))return makeWorkspace(await json(resolve(root,sources[which].file)),which)
 if(/\.csv$/i.test(which)){
   const {featureTable}=await import('../experiment.js')
   const {default:papa}=await import('papaparse')
   return makeWorkspace(featureTable(await text(which,4194304),'table.csv',papa,{allowOverlap:true}))
 }
 return makeWorkspace(await json(which,4194304))
}
export async function command(args){
 const [cmd,input,second,third]=args
 if(!cmd||cmd==='--help'){console.log(help);return}
 if(cmd==='field'||cmd==='check-field'){
   assert(args.length===3,help)
   const {examine,verifyField,fieldFiles}=await import('./field.js')
   const work=await openOwner(await json(input,2*1024**2))
   const report=cmd==='field'?await examine(work):await verifyField(work.owner,await json(second))
   if(cmd==='field')await save(second,fieldFiles(work,report))
   console.log(asJSON({status:'verified',mode:cmd,digest:report.digest,counts:report.counts,hits:report.isolated.hits,total:report.isolated.total,balanced:report.isolated.balanced}).trim())
   return
 }
 if(cmd==='summarize'){
   assert(args.length>=4&&args.length<=10,help)
   const {verifyMany,aggregateMarkdown}=await import('./summary.js')
   const files=[]
   for(const path of args.slice(2)){
     const info=await stat(path)
     assert(info.isFile()&&/\.zip$/i.test(path),'请选择原始验收 ZIP。')
     files.push({size:info.size,arrayBuffer:async()=>(await readFile(path))})
   }
   const summary=await verifyMany(files)
   await save(input,{'summary.json':asJSON(summary),'SUMMARY.md':aggregateMarkdown(summary)})
   console.log(asJSON({mode:summary.config.mode,materials:files.length,pendingChecks:summary.pending,...summary.totals}).trim())
   return
 }
 const replay=['grade','replay'].includes(cmd)
 const rebuild=cmd==='rebuild'
 assert(['init','reset','run','reference','calibrate','grade','replay','rebuild'].includes(cmd)&&args.length===(replay||rebuild?4:3),help)
 const work=cmd==='init'?await prepare(input):cmd==='run'?await openRunner(await json(input,sizes.runner+5)):await openOwner(await json(input,2*1024**2))
 let files,info
 if(rebuild){
   const spec=work.owner.source.preparation
   assert(spec,'需要从「原始 CSV」选列生成的配套工作区。')
   const {reproduce}=await import('./columns.js')
   const {default:papa}=await import('papaparse')
   const inputFile=await stat(second)
   assert(inputFile.isFile()&&inputFile.size<=4194304,'请选择 4 MiB 内的原始 CSV。')
   const rows=await reproduce(await readFile(second),papa,spec)
   const fresh=await makeWorkspace(rows,'local',work.owner.source)
   assert(fresh.owner.digest===work.owner.digest&&fresh.runner.digest===work.runner.digest,'从所选 CSV 生成的工作区发生变化。')
   files=readyFiles(fresh)
   info={original:'matched',runnerId:fresh.runner.digest,ownerId:fresh.owner.digest,tasks:fresh.runner.tasks.length}
 }else if(['init','reset'].includes(cmd)){
   files=readyFiles(work)
   info={runnerId:work.runner.digest,ownerId:work.owner.digest,tasks:work.runner.tasks.length}
 }else{
   const records=replay?await json(second,sizes.records):cmd==='calibrate'?await runSeries(work,configFor('calibration')):(await referenceCheck(work)).records
   const out=await review(work,records)
   files=resultFiles(work,records,out)
   if(cmd==='replay'){
     files['steps.json']=asJSON(records.runs.map((run,i)=>({
       taskId:run.taskId,trial:run.trial,runId:run.events[0]?.runId??null,
       tools:run.events.filter(e=>e.type==='tool').map(e=>({turn:e.turn,input:e.action,output:e.observation})),
       grade:out.report.grades[i],artifact:run.result?.trace??null
     })))
   }
   info={reportId:out.report.digest,...out.report.summary}
 }
 await save(replay||rebuild?third:second,files)
 console.log(asJSON(info).trim())
}
if(import.meta.main)command(process.argv.slice(2)).catch(e=>{
 console.error(e.code==='EEXIST'?'输出目录已存在。请使用新的目录名，已有文件保持不变。':e.message)
 process.exitCode=1
})
