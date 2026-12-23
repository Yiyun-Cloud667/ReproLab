import {caps,protocols} from '../config.js'
import {modeNames} from './material.js'
export const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
export const num=n=>n.toLocaleString('en-US')
const paths={
 agent:'M12 2v3m0 14v3M2 12h3m14 0h3M5 12a7 7 0 1 0 14 0 7 7 0 1 0-14 0M9 12l3-3 3 3-3 3Z',
 lock:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3m-4 4v3',
 help:'M3 12a9 9 0 1 1 18 0 9 9 0 1 1-18 0M9 9a3 3 0 1 1 5 2.25Q12 12.2 12 14m0 2.9v.1',
 upload:'M5 14v5h14v-5M8 8l4-5 4 5M12 3v12',
 download:'M5 14v5h14v-5M8 10l4 5 4-5M12 15V3',
 back:'M20 12H4M10 6l-6 6 6 6',play:'M6 4v16l13-8Z',stop:'M6 6h12v12H6z',
 close:'M5 5l14 14M5 19 19 5',check:'M4 12l5 5 11-11',eye:'M2 12Q12-3 22 12Q12 27 2 12 M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
 plug:'M14 5l5 5m-3-3 4-4m-7 4-3 3 4 4 3-3M7 14l3 3M4 20l5-5',
 again:'M4 5v5h5M5 9a8 8 0 1 1-.6 5',
 table:'M3 4h18v16H3zM3 9h18M3 14h18M9 9v11',
 next:'M4 12h16m-6-6 6 6-6 6',file:'M6 3h8l4 4v14H6ZM9 12h6m-6 4h6'
}
export const icon=(name,size=17)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`
export const button=(action,label,glyph='',cls='agLink',more='')=>`<button type="button" data-act="${action}" class="${cls}" ${more}>${glyph?icon(glyph):''}${label}</button>`
export const downloadBtn=(type,label,title='')=>button('file-'+type,label,'download','agLink',title?'title="'+esc(title)+'"':'')
export const instructions={
  bench:'核对同源样本和原定名单，发现问题就调整划分，用一近邻重跑并验收。',
  audit:'检查两版结果是否可比，核对评测覆盖、分组和准确率。说明应优先处理的问题。'
}
export const setupCard=()=>`
 <div class="agRow agHead"><h2>连接外部模型</h2><span class="agPill">${icon('lock',14)} 仅本次会话</span></div>
 ${button('tokenIsle','填入 TokenIsle · DeepSeek','plug','agLink','id="agPreset"')}
 <div class="agFields">
  <label for="agEndpoint">API 地址</label>
  <input type="url" id="agEndpoint" placeholder="https://…/v1" maxlength="384" autocomplete="off" spellcheck="false" autocorrect="off" autocapitalize="none" aria-describedby="agDest">
  <p id="agDest">填写服务商的 HTTPS 基础地址或完整接口地址。</p>
  <label for="agModel">模型名称</label>
  <input id="agModel" maxlength="128" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="服务商提供的模型 ID">
  <label for="agSecret">API 密钥</label>
  <div class="agPassword"><input id="agSecret" type="password" maxlength="1024" autocomplete="off" spellcheck="false" autocapitalize="none" placeholder="粘贴密钥，无需加 Bearer" data-1p-ignore data-lpignore="true">
  <button data-act="eye" id="agEye" aria-label="显示密钥" aria-pressed="false" type="button">${icon('eye',20)}</button></div>
 </div>
 <div id="agConnectAlert" class="agProblem" hidden role="alert"></div>
 <div class="agAction">${button('connect','测试并连接','plug','primary','id="agConnect"')}${button('cancel','停止','stop','agQuiet','hidden id="agStopTest"')}</div>
 <p class="agFine">测试会发送 1 次请求，可能计费。不会发送实验数据。密钥仅留在本机服务内存中用于认证，刷新后需重新输入。</p>
 ${button('help','地址该怎么填？','help')}`
export function connectionLine(info){
 return `<div class="agRow agAccount"><div><span class="agState"><i></i>${info.mode==='fixture'?'测试服务已连接':'已连接'} · ${protocols[info.protocol]}</span><strong>${esc(info.model)}</strong><small>${esc(info.host)} · 测试 ${num(info.probe.ms)} ms${info.probe.usage.total===null?'':' · '+num(info.probe.usage.total)+' tokens'}</small></div>${button('disconnect','断开','', 'agQuiet')}</div>`
}
// A compact plot of actual rows in the selected file. Each strip covers at most 44 bins.
function plot(m){
 const values=m.kind==='bench'?[['初始训练',m.task.start.train.length],['初始评测',m.task.start.test.length],['目标名单',m.task.expected.length]]:
  [['实验 A',m.audit.A.rows],...(m.audit.B?[['实验 B',m.audit.B.rows]]:[]),...(m.audit.R?[['目标名单',m.audit.R.rows]]:[])]
 const max=Math.max(1,...values.map(v=>v[1]))
 const bins=Math.min(44,max)
 const graph=(v,i)=>{
   const w=220/bins,filled=v/max*bins
   let bars=''
   for(let j=0;j<bins;j++){
     const r=j*w
     bars+=`<rect x="${r}" width="${w-Math.min(w*.28,6)}" height="14" y="3" rx="${Math.min(3,w*.2)}" fill="#8495c1" opacity=".22"/>`
     if(j<filled)bars+=`<rect x="${r}" width="${Math.max(.35,(w-Math.min(w*.28,6))*Math.min(1,filled-j))}" height="14" y="3" rx="${Math.min(3,w*.2)}" fill="${['#92c9ff','#7ce3d7','#d6c4ff'][i]}"/>`
   }
   return `<svg viewBox="0 0 220 20" preserveAspectRatio="none" aria-hidden="true">${bars}</svg>`
 }
 return `<div class="agPlot">${values.map(([title,n],i)=>`<div><span>${title}</span>${graph(n,i)}<b>${num(n)}</b></div>`).join('')}</div>`
}
export function materialView(s,lab){
 const m=s.mat,tab=s.tab
 const top=`<div class="agRow agHead"><h2>实验材料</h2>${button('formats','格式说明','help')}</div>
  <div role="group" aria-label="选择输入材料" class="agTabs">${[['demo','示例任务'],['bench','特征与任务'],['audit','预测表']].map(([k,n])=>button('tab-'+k,n,'','',`aria-pressed="${k===tab}"`)).join('')}</div>`
 const source=tab==='demo'?`<label class="agMode"><span>实验条件</span><select id="agMode">${Object.entries(modeNames).map(([k,n])=>`<option value="${k}" ${m?.mode===k?'selected':''}>${n}</option>`).join('')}</select></label>`:
   tab==='bench'?`<div class="agWrap">${button('pick-bench',m?'替换文件':'选择特征表或 task.json','upload','agQuiet')}${lab.bench?button('use-bench','使用面板中的任务','file'):''}${downloadBtn('template','模板')}</div>`:
   `<div class="agWrap">${lab.report?button('use-audit','使用当前报告','table','agQuiet'):button('go-lab','实验台导入 CSV','table','agQuiet')}${button('pick-audit','打开已保存的任务','upload')}</div>`
 const waiting=tab==='bench'?'导入带 id、group、split、truth 和 x1 等列的特征表，或选择执行方收到的 task.json。':'已有预测表先在实验台完成列映射并点「开始检查」。也可直接打开之前保存的 ReproLab-task.json。'
 const fine=tab==='demo'?'合成质检样本。用模型选择工具、调整划分并重新评测。':
   tab==='bench'?m?.mode==='observed'?'保留上传的原划分，以原表 test 为目标。没有额外注入异常。':
    m?.key?'材料已与本地验收文件配对，执行时不会提供评测答案。':'可先生成轨迹。有对应 key.json 时才能验收并计算分数。':
    '仅复核已记录的预测和指标。缺少特征时不重训，不推算修复后的分数。'
 return top+source+(m?`<div class="agSample">
   <div class="agRow"><b>${esc(m.name)}</b><span>${m.kind==='bench'?m.task.train[0].x.length+' 维 · 1-NN':'逐条预测'}</span></div>${plot(m)}
   </div><div class="agUnder"><p>${fine}</p>${tab!=='demo'?'<small class="agMaterialId">材料编号　'+esc(m.id.slice(0,14))+'…</small>':''}${m.kind==='bench'&&tab!=='demo'?button('pick-key',m.key?'替换验收文件':'添加验收文件') :''}</div>`:
   `<div class="agEmpty">${icon('file',25)}<p>${waiting}</p></div>`)
}
export const guideContent=`<p>从服务商的 API 设置页复制三项信息。请输入自己的模型 ID，别把网页聊天地址当成接口地址。</p>
 <dl class="agDefs"><dt>Chat Completions</dt><dd>填写服务商的基础地址或完整路径，本机会补齐 <code>/chat/completions</code>。例如 <code>https://api.openai.com/v1</code>。</dd>
 <dt>魔搭 API 推理</dt><dd>可填 <code>https://api-inference.modelscope.cn/v1</code>，模型名称要包含完整的组织名和模型 ID，确认该模型开放 API 推理。</dd>
 <dt>百炼与 DeepSeek</dt><dd>百炼请复制对应地域与业务空间的完整兼容地址，保留 <code>/compatible-mode/v1</code>。DeepSeek 可填 <code>https://api.deepseek.com</code>。</dd>
 <dt>Responses</dt><dd>填写以 <code>/responses</code> 结尾的完整地址，例如 <code>https://api.openai.com/v1/responses</code>。</dd>
 <dt>Messages</dt><dd>填写以 <code>/messages</code> 结尾的完整地址，例如 <code>https://api.anthropic.com/v1/messages</code>。使用 x-api-key 认证。</dd></dl>
 <p>模型要能按要求输出简短 JSON。通常使用非流式文本，百炼部分千问模型使用流式回复。切换地址后请核对域名和密钥。服务商的余额、地域和模型授权也会影响连接。</p>
 <p>测试只要求返回一个指定动作。通过后，在材料区点击「开始运行」。每轮最多 ${caps.turns} 次请求，含限流重试与错误纠正。空闲 30 分钟或刷新后重新连接。换模型请先断开。</p>
 <p>模型选择允许的工具和划分方案，计算由本机完成。不会执行模型生成的代码，也不会让模型直接给分。</p>`
export const formatsContent=`<h3>想让模型尝试重新评测</h3>
 <p>使用原始数值特征。表内 id 唯一，group 表示来源，split 为 train 或 test，truth 为类别。特征从 x1 开始连续编号，CSV 文件使用 UTF-8。</p>
 <pre>id,group,split,truth,x1,x2
A101,CAM0,train,合格,0.1,0.2
A102,CAM2,train,凹痕,1,0.8
B201,CAM0,test,合格,0.1,0.1
B202,CAM4,test,凹痕,1.1,0.7</pre>
 <p>每个划分至少两行，共 4 至 5,000 行。CSV 不超过 4 MiB 和 76 维，JSON 可用 x 数组、最多 24 MiB 和 128 维。原始数值使用欧氏一近邻，需标准化时仅在训练集拟合。自动排除同源训练样本后至少需要一条训练记录。</p>
 <p>直接上传的特征表以 test 行为目标。需要不同于当前评测集的名单时，请从「任务与回放」生成文件。task.json 可以单独交给执行者。验收文件 key.json 包含答案，与 API 密钥无关。</p>
 ${downloadBtn('template','下载 CSV 模板')}
 <h3>只有真值和预测</h3><p>在实验台导入 CSV 或 JSON，检查映射列，点击「开始检查」。回到「科研 Agent → 预测表」使用当前报告，或打开保存的 ReproLab-task.json。可附原定名单 R 和另一版 B。</p>
 <p>仅使用有权处理的非敏感材料。请勿导入临床、个人隐私或未获授权的实验记录。</p>`

