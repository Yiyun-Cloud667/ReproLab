// One file for offline use or static hosting. The only executable script is hash-pinned.
// No remote model adapter, configuration fields, origin assumptions or absolute asset URLs.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {build} from 'esbuild'
import {fileURLToPath} from 'node:url'
import './peer/build.mjs'
import {sources,environment} from './workspace.js'
process.chdir(fileURLToPath(new URL('..',import.meta.url)))
const text=file=>readFileSync(file,'utf8')
const hash=v=>createHash('sha256').update(v).digest('base64')
const escape=v=>v.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const files=[...Object.values(sources).map(s=>s.file),'contest/materials/cycle.json']
const main=`import Papa from 'papaparse'
import {mount} from './contest/ui/index.js'
const sources=${JSON.stringify(Object.fromEntries(files.map(file=>[file,JSON.parse(text(file))])))}
window.Papa=Papa
const app=document.querySelector('#series')
mount(app,{demo:true,get:async file=>sources[file]}).then(work=>{
  work.show()
  window.addEventListener('beforeunload',e=>{if(work.dirty()||work.busy()){e.preventDefault();e.returnValue=true}})
  window.addEventListener('pagehide',()=>work.stop())
}).catch(e=>{app.textContent='未能打开工作区。请使用支持 Web Crypto 的桌面浏览器，或通过本机服务打开。'+e.message})`
const built=await build({stdin:{contents:main,sourcefile:'offline.js',resolveDir:process.cwd()},
 bundle:true,write:false,platform:'browser',format:'iife',target:'es2022',minify:true,charset:'utf8',metafile:true,legalComments:'inline'})
for(const src of Object.keys(built.metafile.inputs)){
 if(/(^|\/)(agent\/(server|ui\/(studio|net))|harness|evidence|archive(?=\/)|fixtures|\.npm)\b/.test(src))throw Error('Unexpected dependency '+src)
}
const js=built.outputFiles[0].text.replace(/<\/script/gi,'<\\/script')
const css=text('lab.css')+'\n'+text('contest/ui/series.css')+'\n'+`
#srBrand{padding:23px 0 14px;display:flex;gap:12px;align-items:center;justify-content:space-between}
#srBrand .logo{display:flex;align-items:center}
#srBrand span{font-size:13px;font-weight:550;color:var(--muted)}
#srLegal{margin:0 auto 30px;font-size:13px;color:var(--muted);text-align:center}
#srLegal summary{cursor:pointer;min-height:44px}
#srLegal pre{font-size:12px;white-space:pre-wrap;text-align:left;max-width:100%;overflow-wrap:anywhere}
`
const licenses=['node_modules/papaparse','node_modules/fflate'].map(f=>JSON.parse(text(f+'/package.json')).name+'\n'+text(f+'/LICENSE')).join('\n')
const note=Object.values(sources).map(s=>[s.dataset,s.author,s.doi,s.license,s.change].join('\n')).join('\n\n')
const logo=text('logo.html').trim()
const html=`<!doctype html>
<html lang="zh-CN">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'none'; img-src data:; object-src 'none'; script-src 'sha256-${hash(js)}'; style-src 'sha256-${hash(css)}'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer"><meta name="robots" content="noindex">
<link rel="icon" href="data:,"><title>ReproLab 复现实验室 · 可重置的科研任务</title><style>${css}</style></head>
<body><header id="srBrand" class="frame">${logo}<span>科研实验复现 · 8.1</span></header>
<main id="series" class="frame"><h1>正在加载批量评测</h1><p>需要启用 JavaScript 并支持 Web Crypto。若载入停滞，请核对文件完整性。</p></main>
<footer class="frame" id="srLegal"><details><summary>数据与许可 · ${environment.release}</summary><pre>${escape(note+'\n\n'+text('NOTICE')+'\n'+text('LICENSE')+'\n'+licenses)}</pre></details></footer>
<script>${js}</script></body></html>`

writeFileSync('index.html',html)
console.log('Single file written',Buffer.byteLength(html),'bytes. Inputs',Object.keys(built.metafile.inputs).length)
