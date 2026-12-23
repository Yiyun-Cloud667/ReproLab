import {environment,instructions,modes,assert} from './workspace.js'
import {statusNames,gradeLabels,failureNames} from './records.js'
import {recipeTitle,names} from './machine.js'
import {faults} from '../agent/config.js'
export const asJSON=v=>JSON.stringify(v)+'\n'
export const asLines=items=>items.map(asJSON).join('')
export const modesText={mlx:'本机模型 MLX',manual:'手动复核',api:'外部接口记录',reference:'确定性参考',calibration:'评分校准',fixture:'本地接口测试'}
export const ratio=v=>v?`${v.hits} / ${v.known}${v.unknown?'（另 '+v.unknown+' 条无真值）':''}`:'—'
export const short=s=>s?.slice(0,10)??'—'
export const filename=(work)=>work.runner.kind+'-'+short(work.runner.digest)
export const mark=x=>x===true?'通过':x===false?'未通过':'未交付'
export function title(g,i,mode){
 if(mode==='calibration')return recipeTitle[g.strategy]
 return g.condition?modes[g.condition]:'任务 '+(i+1)
}
// This table intentionally excludes free-form row values, user-provided names and predictions.
// Protect all other text cells as well in case a future protocol extends the value space.
function csv(rows){
 const quote=value=>{
   const v=String(value??'')
   return '"'+(/^[\s\uFEFF]*[=+\-@＝＋－＠\t\r\n]/u.test(v)?"'":'')+v.replaceAll('"','""')+'"'
 }
 return '\ufeff'+rows.map(r=>r.map(quote).join(',')).join('\r\n')+'\r\n'
}
export function resultsCSV(report){
 const {config,grades}=report
 return csv([['任务ID','运行ID','来源','条件','轮次','请求模型','状态','失败类型','错误代码','请求次数','耗时毫秒',
    ...Object.values(gradeLabels),'起始训练条数','提交训练条数','初始重叠组','提交重叠组','初始缺失','初始新增','提交缺失','提交新增',
    '初始命中','初始可核验','初始无真值','提交命中','提交可核验','提交无真值','通过后准确率','最终产物摘要'],
   ...grades.map((g,i)=>[g.taskId,g.runId,modesText[config.mode],title(g,i,config.mode),g.trial,config.model,statusNames[g.status],
     failureNames[g.failure],g.error,g.calls,g.elapsedMs,...Object.keys(gradeLabels).map(k=>g.checks?mark(g.checks[k]):'未评分'),
     g.trainBefore,g.trainAfter,g.initial?.overlap,g.final?.overlap,g.initial?.missing,g.initial?.extra,g.final?.missing,g.final?.extra,
     g.before?.hits,g.before?.known,g.before?.unknown,g.after?.hits,g.after?.known,g.after?.unknown,g.score?.accuracy,g.traceId])])
}
const sourceText=src=>[src.dataset||src.name,src.author,src.doi,src.license,src.change].filter(Boolean).join('\n\n')
export function readyFiles(work,{privateFiles=true}={}){
 const {runner,owner}=work
 const files={'runner.json':asJSON(runner),'README.md':`# ReproLab · 执行文件

${sourceText(runner.source)}

## 运行与重置

环境 ${environment.release} · ${environment.adapter} · ${environment.trajectory} · ${environment.grader}。在本机版使用「批量评测 → 打开文件」选择 runner.json，先运行参考流程。也可用 Node.js 24.2+ 在产品根目录执行 ${'\x60'}node contest/cli.mjs run 路径/runner.json 新目录${'\x60'}。每次输出到新目录。${instructions.reset}

${instructions.goal}

${instructions.deliver}

${instructions.grading}

训练文件包含训练标签、评测特征、编号和组名。分发前核对授权。执行方无评测标签，需持有者复算。不得提供原始特征表、workspace.json、验收端目录或其他答案。参考执行零次模型请求，不能作为模型成绩。模型配置只在本机应用中输入。

## 起始摘要

- 执行文件内部摘要 ${runner.digest}
${runner.tasks.map((t,i)=>'- '+(i+1)+' · '+t.taskId).join('\n')}
`}
 if(privateFiles&&owner)files['private/workspace.json']=asJSON(owner)
 return files
}
export function readable(report){
 const {config:c,source,summary:s,grades}=report
 return `# ReproLab · ${modesText[c.mode]}

${sourceText(source)}

## 范围

- ${c.mode==='manual'?'手动复核。记录只能证明操作可回放，不能证明执行人身份。不纳入模型基线和训练样本。\n- ':''}工具版本 ${environment.release}。轨迹 ${environment.trajectory}，评分 ${environment.grader}。
- ${c.mode==='mlx'?'本机 MLX · '+c.model+'。每次至多输出 '+c.budget.maxOutput+' tokens。请核对模型权重与执行环境。':c.model?'所填模型 '+c.model+'（'+c.protocol+'）。接口回传的可识别版本 '+(s.versions.join(' / ')||'未提供')+'。身份与费用须另向服务商核对。':'本批未调用模型。'}
- ${s.graded?(c.mode==='calibration'?'评分符合预期 '+s.calibrated+' / '+s.planned+' 次。同题的校准方案不计为模型基线。':'首轮通过 '+s.firstPass+' / '+s.tasks+' 题。每题至多 '+c.attempts+' 次，至少一次通过 '+s.anyPass+' / '+s.tasks+' 题。'):'缺少验收端，所有完成的记录须交持有者复算。'}
- 已尝试 ${s.attempted} / ${s.planned} 次，通过 ${s.pass}，部分完成 ${s.partial}，失败 ${s.fail}，停止 ${s.stopped}，未执行 ${s.pending}，待验收 ${s.ungraded}。
- 最多 ${c.budget.calls} 次请求 / 尝试，观察到 ${s.calls} 次请求起点。包含重试，不含连接探测。${s.reported} / ${s.replies} 个响应报告了总用量，合计 ${s.tokens??'未知'}。
- ${Object.entries(s.failures).map(([k,v])=>failureNames[k]+' '+v).join('，')}。
- 执行材料 ${report.runnerId}
- 运行记录 ${report.recordsId}

## 逐项复核

命中数只除以已知真值行数。名单不全时不能直接比较准确率。按所交划分重新逐条预测通过也不能替代来源与名单检查。

${grades.map((g,i)=>`### ${i+1}. ${title(g,i,c.mode)} · ${statusNames[g.status]}${g.expected?' · 预期'+statusNames[g.expected]:''}

- 任务 ${g.taskId}
- 尝试 ${g.trial}，运行 ${g.runId||'无'}。${g.calls} 次请求，回放 ${g.replayed||0} 步。
${g.checks?`- ${Object.entries(g.checks).map(([k,v])=>gradeLabels[k]+' '+mark(v)).join('，')}。
- 同源组 ${g.initial.overlap} → ${g.final?.overlap??'—'}，缺失 ${g.initial.missing} → ${g.final?.missing??'—'}，新增 ${g.initial.extra} → ${g.final?.extra??'—'}。
- 训练行 ${g.trainBefore} → ${g.trainAfter??'—'}，命中 / 可核验 ${ratio(g.before)} → ${ratio(g.after)}。`:'- '+(faults[g.error]||statusNames[g.status])}`).join('\n\n')}

## 重算

在持有者端打开工作区 workspace.json，再导入 records.json。也可在工具目录执行 ${'\x60'}node contest/cli.mjs grade 工作区路径/workspace.json 记录路径/records.json 新目录${'\x60'}。保留报告和记录摘要，核对源文件可信渠道。复算不证明接口或模型身份。
`
}
export function resultFiles(work,records,reviewed){
 const {report,training}=reviewed
 assert(report.recordsId===records.digest&&work.runner.digest===records.runnerId)
 const files={'records.json':asJSON(records),'report.json':asJSON(report),'results.csv':resultsCSV(report),'REPORT.md':readable(report)}
 if(training.length){
   const kind=records.config.mode==='reference'?'reference':'agent'
   files[kind+'.jsonl']=asLines(training)
   files['DATA.md']=`# RL-D1

${sourceText(work.runner.source)}

${kind==='reference'?'确定性示范，未使用模型。':records.config.mode==='mlx'?'本机 MLX 工具决策。复用前核对来源与授权。':'API 决策记录，请复核模型来源、服务条款和版本后再决定是否用于训练。'} 每行是一条按当前持有者验收通过的轨迹。input 仅有任务统计、历史反馈与可选动作。action 是执行动作，observation 是本机工具返回值。用 taskId 和 runId 关联 records.json 中的产物。仅保留已执行动作，不含无效回复原文、思维链或密钥。请求失败、错误案例及校准轨迹不入库。

同一 sourceFamily 的所有条件、所有尝试进入同一分区。自备材料的实际来源须人工复核。不要把同一来源重排或改名后跨区使用。即使演示任务未用于训练，公开示例也不等于盲测。`
 }
 return files
}
