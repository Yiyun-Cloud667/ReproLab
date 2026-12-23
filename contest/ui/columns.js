import {esc,num,row,pill,button,sub,paired} from './basic.js'
const roles={truth:'真实类别',id:'样本 ID',group:'来源分组',split:'数据划分'}
const missing={id:'按行生成编号',group:'相同特征合并',split:'按组留出约 20%'}
const customGroup='相同特征合并仅防止完全重复的特征跨集。没有真实来源编号，无法判断样本是否来自同一实体。'
const subset=p=>Object.keys(roles).map(k=>p[k])
export const available=(t,p,i)=>!subset(p).includes(i)&&!t.columns[i].identifier&&!t.columns[i].blocked&&t.columns[i].invalid===-1
export const selection=(t,p)=>({...p,x:p.x.filter(i=>available(t,p,i)).sort((a,b)=>a-b)})
function selector(t,p,k){
 const value=p[k]
 const option=(j,h)=>`<option value="${j}"${j===value?' selected':''}>${esc(h)}</option>`
 return `<div><label for="srCol-${k}">${roles[k]}</label><select id="srCol-${k}" data-role="${k}">
 ${k!=='id'?option(-2,'请选择…'):''}${missing[k]?option(-1,missing[k]):''}
 ${t.headers.map((h,i)=>t.columns[i].blocked?'':option(i,h+'　·　'+t.columns[i].example)).join('')}</select></div>`
}
export function columnList(stage){
 const {table:t,picks:p}=stage
 const list=selection(t,p).x
 const items=t.headers.map((name,i)=>{
   if(subset(p).includes(i))return ''
   const c=t.columns[i],pressed=list.includes(i)
   const note=c.blocked?'预测列已排除':c.identifier?'疑似编号 · 不宜参与预测':c.serial?'连续序号 · 确认为测量值再选':c.invalid>=0?'第 '+(c.invalid+1)+' 条非数值或缺失':c.levels===1?'所有值相同':num(c.levels)+' 种取值'
   const attr=!available(t,p,i)?'disabled':'aria-pressed="'+pressed+'"'
   return button('column:'+i,`<span><b>${esc(name)}</b><small>${note} · 例 ${esc(c.example)}</small></span>`,pressed?'check':'','srColumn',attr)
 }).join('')
 return `<summary>数值特征 · 已选 ${list.length} 列</summary>
 <div class="srRow">${sub('chooseNumeric','恢复推荐特征','check')}${sub('clearNumeric','清空')}</div>
 <div class="srColumnList">${items||'<p>请先指定各列用途。</p>'}</div>`
}
export function mapView(stage){
 const {table:t,picks:p}=stage
 return ['选择各列用途',`<div class="srMap">
 ${row(pill(num(t.rows.length)+' 行 · '+t.headers.length+' 列'),'<small>'+(t.delimiter===';'?'分号':'逗号')+'分隔 · UTF-8</small>')}
 <p>${t.headerless?'首行已作为数据。请根据原始说明核对列号。':'下拉菜单中，列名后显示首行样例。'} 同一设备或同一批次的多次测量请用相同来源组。</p>
 ${t.columns.some(c=>c.serial||c.identifier)?'<div class="srNotice">疑似编号或连续序号已从默认特征排除。编号可能泄露类别，请在下方核对。</div>':''}
 <div class="srFields">${Object.keys(roles).map(k=>selector(t,p,k)).join('')}</div>
 <div id="srGroupNote" class="srNotice" ${p.group===-1?'':'hidden'}>${customGroup}</div>
 <div id="srSeedBox" ${p.split===-1?'':'hidden'}><label for="srMapSeed">固定种子</label>
 <div class="srSeedLine"><input id="srMapSeed" maxlength="10" inputmode="numeric" autocomplete="off" value="${p.seed}"><small>按组随机留出，不按行抽样。每次使用同一文件和种子可重建划分。</small></div></div>
 <details class="srMeta" id="srColumns">${columnList(stage)}</details>
 <small>展开可调整特征。请排除编号、任何预测结果和能透露答案的列。计算使用原量纲。</small>
 <div class="srActions">${sub('input','重选文件','back')}${button('previewTable','预览划分','next','srPrimary')}</div></div>`]
}
export function mappingNote(spec){
 const label=k=>spec[k]===-1?missing[k]:esc(spec.headers[spec[k]])
 return `<div class="srColumnNote">
 <p>${spec.protocol==='RL-C2'?'无表头，首行已计入<br>':''}真实类别 · ${label('truth')}<br>样本 ID · ${label('id')}<br>来源组 · ${label('group')}<br>划分 · ${label('split')}${spec.seed===null?'':' · 种子 '+spec.seed}</p>
 <p>${spec.x.length} 个特征按原表列序排列</p>
 <div class="srNames">${spec.x.map(i=>'<span>'+esc(spec.headers[i])+'</span>').join('')}</div>
 <p>原始 CSV 的 SHA-256</p><code>${spec.sha256}</code></div>`
}
export function previewView(stage){
 const {stats:c,work}=stage
 const s=work.owner.source.preparation
 return ['核对实验划分',`<div class="srMap">
 ${row(pill(c.labels+' 个类别'),'<small>'+num(c.train+c.test)+' 条 · '+c.dimensions+' 维</small>')}
 <div class="srStats">${paired('训练记录',num(c.train))+paired('评测记录',num(c.test))+paired('评测组',num(c.heldGroups))}</div>
 <div class="srStack"><progress aria-label="训练 ${c.train} 条，评测 ${c.test} 条" max="${c.train+c.test}" value="${c.train}"></progress></div>
 <p>${s.split===-1?'已按固定种子 '+s.seed+' 划分，':'沿用原始划分，'}共 ${num(c.groups)} 组，${num(c.heldGroups)} 组进入评测。${c.removed?'发现 '+num(c.removed)+' 条训练记录与评测组重叠。':'当前组号无跨集重叠。'}</p>
 ${s.group===-1?'<div class="srNotice">'+customGroup+'</div>':''}
 ${c.unseen||c.unmeasured?`<p class="srNotice">隔离后，评测有 ${c.unseen} 类未在训练出现，全部类别中有 ${c.unmeasured} 类不在评测中。</p>`:''}
 <details class="srMeta"><summary>查看选列与原表摘要</summary>${mappingNote(s)}</details>
 <small>工作区仅保留选中列、派生编号、映射与原表摘要。${c.ignored?'忽略 '+c.ignored+' 列。':''}请自行保管原文件以便复核。</small>
 <div class="srActions">${button('map','修改选列','back')}${button('useTable','使用这份划分','check','srPrimary')}</div>
 </div>`]
}
