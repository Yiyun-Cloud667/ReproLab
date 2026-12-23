# ReproLab · 复现实验室

[在魔搭创空间运行](https://modelscope.cn/studios/yiyun12138/ReproLab)　·　[GitHub 源码](https://github.com/Yiyun-Cloud667/ReproLab)　·　[数据来源与处理](DATA.md)

**如果修复后 441 条预测全部命中，执行者就一定找全了原实验的问题吗？**

在液压系统样例中，训练集里混入了 44 个评测周期的同源记录，评测名单还被等量替换了 1 条。只检查行数会漏掉后一个问题。ReproLab 将这两类错误拆成可重置、可回放的分类任务，逐项核对执行者的诊断与修复结果。

## 第一次使用

1. 保留默认的液压系统材料，点 **运行 4 道参考题**。四道题分别是干净对照、同源跨组、等量换样和两项并存。
2. 选择 **两项并存**，打开 **来源与名单**。核对移出的 44 条训练记录和补回的 1 条评测记录。两个集合的总数相等，样本 ID 有差异。
3. 点 **逐条预测** 查看最近邻变化，再从 **操作轨迹** 回看每一步。起始阶段只有 440 条可核验，修复后有 441 条。分母不同，不能直接比较准确率。
4. 回到设置，切换到 **评分校准**。用标准解、等价解、部分完成和错误操作测试评分器。还可以上传获得授权的非敏感特征表，导出执行者文件并导入轨迹复算。

静态展示版在浏览器内完成计算，无需 API 密钥。示例的 4/4 表示确定性参考流程通过四道任务，模型调用数为零。任务验收检查操作回放、起始诊断、训练集、评测名单与逐条预测。算法采用欧氏距离一近邻，距离相同时沿用训练行顺序。挑战中的扰动由工具生成。

## 本地复现

直接打开下载的 index.html，或在近期桌面浏览器访问魔搭创空间。如果脚本受限，可用本地静态服务器。静态版不含在线模型、用户历史或私人验收记录。

JSON 任务只需 Node.js 24.2 或更新版本。请在项目根目录运行，输出目录须不存在。

```sh
node contest/cli.mjs init hydraulic trial
node contest/cli.mjs reset trial/private/workspace.json fresh
node contest/cli.mjs run fresh/runner.json attempt
node contest/cli.mjs replay trial/private/workspace.json attempt/records.json judged
node contest/cli.mjs calibrate trial/private/workspace.json calibration
```

只把 runner.json 或导出的执行者 HTML 交给执行端。持有者保留 private/workspace.json，核对 judged/report.json 和 judged/results.csv。内置公开样例用于教学和回归。正式盲测请另备未公开材料，不向执行者提供答案或持有端代码。

如需从源码构建网页、处理 CSV 或运行测试，安装 Node.js 和 npm，再执行以下命令。上面的复现完成后，还可用 Python 3 标准库独立核对。

```sh
npm ci
npm test
npm run build
python3 -B contest/tools/independent.py trial/private/workspace.json fresh/runner.json attempt/records.json judged/report.json
```

## 范围与许可

这是面向魔搭 AI 公开赛 2027 课题 8.1 的赛前原型，公开范围为分类任务工具及浏览器执行器。仅在获准范围内处理数据，导出内容可能包含原始特征和标签。请勿将个人信息、医疗或保密数据用于此展示。

自有代码采用 [Apache-2.0](LICENSE)。第三方软件保留[各自许可证](THIRD-PARTY.txt)，UCI 数据及派生材料遵守 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)，详见 [DATA.md](DATA.md) 与 [NOTICE](NOTICE)。
