// Reader for exactly ReproLab's single-disk ZIP layout. No filesystem paths are opened.
// Only fixed ASCII names and raw Deflate entries with known lengths are accepted.
// Bound sizes before decoding and independently limit actual streaming output.
import {sizes} from './workspace.js'
import {inspectAssessment,checkFailure} from './assessment.js'
const MiB=1024*1024
export const maxArchive=64*MiB
const root=['runner.json','README.md','private/workspace.json','assessment.json','ASSESSMENT.md']
const base=['records.json','report.json','results.csv','REPORT.md']
const allowed=new Set([...root,...['reference','calibration','submission'].flatMap(p=>[
  ...base,...(p==='calibration'?[]:['DATA.md',p==='reference'?'reference.jsonl':'agent.jsonl'])
].map(f=>p+'/'+f))])
const guard=(ok,detail='格式不符合本版本的验收包要求。请用「导出结果 → 生成验收包」的原始 ZIP。')=>{
 if(!ok)throw checkFailure('material','ZIP',detail)
}
const tooLarge='压缩包或解压后的文件超出网页复核限制。请在可信环境中按文档使用命令行。'
const table=Uint32Array.from({length:256},(_,x)=>{
 for(let n=0;n<8;n++)x=x&1?0xedb88320^(x>>>1):x>>>1
 return x
})
function directory(data,names=allowed){
 const n=data.byteLength
 guard(n>22&&n<=maxArchive)
 const v=new DataView(data.buffer,data.byteOffset,n)
 const u16=k=>v.getUint16(k,true),u32=k=>v.getUint32(k,true)
 const end=n-22
 guard(u32(end)===0x06054b50&&u32(end+4)===0&&u16(end+20)===0)
 const count=u16(end+10),start=u32(end+16)
 guard(count>0&&count<=names.size&&count===u16(end+8)&&start+u32(end+12)===end)
 const files=new Map()
 let pos=start,offset=0,total=0
 for(let i=0;i<count;i++){
   guard(pos+46<=end&&u32(pos)===0x02014b50&&u16(pos+8)===0&&u16(pos+10)===8&&u16(pos+30)===0&&
      u16(pos+32)===0&&u16(pos+34)===0&&u32(pos+38)===0&&u32(pos+42)===offset)
   const length=u16(pos+28),size=u32(pos+24),compressed=u32(pos+20),crc=u32(pos+16)
   guard(length>0&&length<64&&pos+46+length<=end&&compressed>0)
   const name=String.fromCharCode(...data.subarray(pos+46,pos+46+length))
   guard(names.has(name)&&!files.has(name))
   total+=size
   guard(size>0&&size<=sizes.records&&total<=128*MiB,tooLarge)
   const head=offset+30+length
   guard(head+compressed<=start&&u32(offset)===0x04034b50&&u16(offset+28)===0)
   for(let j=0;j<24;j++)guard(data[pos+6+j]===data[offset+4+j])
   guard(name===String.fromCharCode(...data.subarray(offset+30,head)))
   files.set(name,{compressed:data.subarray(head,head+compressed),size,crc})
   pos+=46+length
   offset=head+compressed
 }
 guard(pos===end&&offset===start)
 return files
}
async function inflate({compressed,size,crc},signal){
 let stream
 try{stream=new DecompressionStream('deflate-raw')}
 catch{throw checkFailure('environment','ZIP','浏览器不支持解压。请使用新版浏览器或按文档运行本机复核命令。')}
 let cursor=0,read=0,sum=0xffffffff
 const source=new ReadableStream({pull(c){
   if(cursor>=compressed.length)return c.close()
   c.enqueue(compressed.subarray(cursor,cursor+2048));cursor+=2048
 }})
 const reader=source.pipeThrough(stream).getReader()
 const decode=new TextDecoder('utf8',{fatal:true,ignoreBOM:true})
 const parts=[]
 try{
   while(true){
     signal?.throwIfAborted()
     const {value,done}=await reader.read()
     if(done)break
     read+=value.byteLength
     guard(read<=size,tooLarge)
     for(let k=0;k<value.length;k++)sum=table[(sum^value[k])&255]^(sum>>>8)
     parts.push(decode.decode(value,{stream:true}))
   }
   guard(read===size&&((sum^0xffffffff)>>>0)===crc,'文件长度或校验值不符。请使用未损坏的原始验收包。')
   parts.push(decode.decode())
   return parts.join('')
 }catch(e){
   await reader.cancel().catch(()=>{})
   if(e.group||e.name==='AbortError')throw e
   throw checkFailure('material','ZIP','验收包读取失败。请核对文件是否完整。')
 }
}
export async function verifyPacket(data,options={}){
 guard(data instanceof Uint8Array)
 const files=directory(data)
 async function read(name,cap){
   const f=files.get(name)
   if(!f)throw checkFailure('material',name,'验收包缺少必需的文件。')
   guard(f.size<=cap,tooLarge)
   return inflate(f,options.signal)
 }
 return inspectAssessment(read,{...options,complete:used=>guard(used.size===files.size,'包内有额外文件，请使用原始验收包。')})
}

// Separate allowlist. Never extract files to the filesystem or trust archive paths.
export async function readBaseline(data,signal){
 const members=new Set(['workspace.json','analysis.json','predictions.csv','split.csv','classes.csv','README.txt'])
 try{
   guard(data instanceof Uint8Array)
   const files=directory(data,members)
   guard(files.size===members.size)
   const output={}
   for(const name of members){
     signal?.throwIfAborted()
     const f=files.get(name)
     if(name==='workspace.json')guard(f.size<=4*MiB)
     output[name]=await inflate(f,signal)
   }
   return output
 }catch(e){
   if(e.name==='AbortError'||e.group==='environment')throw e
   throw Error('未能读取数据复算包。请选择「下载复算包」导出的完整 ZIP。四题验收包请用「复核验收包」。')
 }
}

// The research ZIP contains a private experiment and deterministic companion
// files. Read only as inert text, with the same byte bounds and CRC checks.
export async function readExperiment(data){
 const allowed=new Set(['experiment.json','task.json','report.html','metrics.csv','steps.json','predictions.csv','classes.csv','split.csv','windows.csv','agent.json','trace.jsonl','folds.csv'])
 try{
   guard(data instanceof Uint8Array)
   const files=directory(data,allowed)
   guard(files.has('experiment.json')!==files.has('agent.json'))
   guard((files.get('experiment.json')||files.get('agent.json')).size<=24*MiB)
   const out={}
   for(const [name,file] of files)out[name]=await inflate(file)
   return out
 }catch(e){
   if(e.group==='environment')throw e
   throw Error('无法读取算法实验报告 ZIP。请选择完整的原始报告，或解压后打开 experiment.json 或 agent.json。')
 }
}
