# 公开材料与使用范围

以下 UCI Machine Learning Repository 数据按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 使用。转发原始数据、派生特征或相关示范时保留作者、来源、链接、变换与相同的归属说明。原作者、平台及主办方均未为本项目的实现和结果背书。自备数据、外部服务输出和项目代码的授权独立判断。

| 材料 | 作者与来源 | 本项目所做的处理 |
| --- | --- | --- |
| [Condition Monitoring of Hydraulic Systems](https://archive.ics.uci.edu/dataset/447/condition+monitoring+of+hydraulic+systems) | Helwig, N., Pignanelli, E. & Schütze, A. (2015). [DOI](https://doi.org/10.24432/C5CW21) | 取 TS1–4，每秒一次。每个周期后 30 秒均值作为 B 行，profile 首列为冷却器状态，每第 5 周期作为评测。额外取每第 50 周期的前 30 秒均值作为 A 训练行，故意引入 44 对同源记录。保留 44 个挑战周期的 4 路原始温度作图 |
| [Iris](https://archive.ics.uci.edu/dataset/53/iris) | Fisher, R. (1936). [DOI](https://doi.org/10.24432/C56C76) | 选 bezdekIris.data 的 150 行，保留 4 维，完全相同特征共用去重编号，每第 4 组评测，余下 113 条训练 |
| [Wine](https://archive.ics.uci.edu/dataset/109/wine) | Aeberhard, S. & Forina, M. (1992). [DOI](https://doi.org/10.24432/C5PC7J) | 178 行，每第 5 行评测，以训练集统计量标准化 13 维，分配独立行编号 |
| [Seeds](https://archive.ics.uci.edu/dataset/236/seeds) | Charytanowicz, M., Niewczas, J., Kulczycki, P., Kowalski, P. & Lukasik, S. (2010). [DOI](https://doi.org/10.24432/C5H30K) | 额外换材料测试。保留 210 行、7 维和 3 类，按行补充五位文本编号和独立组号，每第 5 行评测。故意打乱 CSV 列顺序。没有编入应用材料选择器 |
| [Wine Quality](https://archive.ics.uci.edu/dataset/186/wine+quality) | Cortez, P., Cerdeira, A., Almeida, F., Matos, T., & Reis, J. (2009). [DOI](https://doi.org/10.24432/C56S3T) | 额外原表测试。保留 winequality-red.csv 原始字节。以 quality 作为离散类别，11 项理化指标直接输入，按 11 项数值相等生成去重组，种子 2027 留出约 20% 组。未提供物理批号。与 UCI 109 的 Wine 为不同数据。 |
| [Glass Identification](https://archive.ics.uci.edu/dataset/42/glass%2Bidentification) | German, B. (1987). [DOI](https://doi.org/10.24432/C5WW2P) | 新表回归测试和本机教程。原 glass.data 只改扩展名。编号仅用于定位。9 个特征按相同数值合组，按种子留出。基线保留原始真值，挑战错误另行构造。 |

同源组仅定义在相应材料及协议范围内。液压数据的分组是采集周期，使用同一装置的相邻周期可能仍然相关。其余五份材料不包含经本程序确认的实体独立性。没有进行跨设备、跨时段泛化评估。人工同源组号、等量替换的 reserve- 候选和测试错例属于本项目构造，不是原数据质量结论。

## 原包校验

| 文件 | SHA-256 |
| --- | --- |
| [UCI 447](https://archive.ics.uci.edu/static/public/447/condition+monitoring+of+hydraulic+systems.zip) | `24128aad2ee45eea7e6b63ebbd9992cdf25d0483a2cebefbfc13bc69079af1f2` |
| [Iris](https://archive.ics.uci.edu/static/public/53/iris.zip) | `d11fe30213d36434a0879aab7cb00ce3c812eb7ba2495874438abff7b7b762e9` |
| [Wine](https://archive.ics.uci.edu/static/public/109/wine.zip) | `2bae62c4481220623579d4c4fb36b55652b6b75e06e49fa1981b8198362dfdab` |
| [Seeds](https://archive.ics.uci.edu/static/public/236/seeds.zip) | `5033bd71b24592fa70d9b3cc5be02332dc6d03d0b27e6655e6d553f39afab323` |

[UCI 186 原包](https://archive.ics.uci.edu/static/public/186/wine+quality.zip) 的 SHA-256 为 `3ed56667f4b828242bd732d7d1dd7f2861e54432239d7fa63877014cbb0304d4`。其中 winequality-red.csv 为 84,199 字节，SHA-256 为 `4a402cf041b025d4566d954c3b9ba8635a3a8a01e039005d97d6a710278cf05e`。使用原始字节，不要用电子表格重新保存。

首次运行无需联网下载。源码内包含派生特征和处理程序。如需重做，先取得指定 UCI 原包，使用新的本地输出目录执行 `python3 -B contest/materials/hydraulic.py uci447.zip regenerated` 或 `python3 -B contest/tools/seeds.py seeds.zip wheat-material`。Iris 与 Wine 将 data/iris.py、data/transfer.py 复制到新的空目录并与各自原包 iris.zip、wine.zip 同放，执行脚本。按规范化行内容校验三个内置数据版本。液压均值使用十进制计算，保留 6 位小数，恰好居中时取偶。

## 三种许可边界

数据署名按上表保留。项目依赖按各自许可证分发，包内 THIRD-PARTY.txt 记录适用文本。项目新增自有代码采用 Apache-2.0。此项不覆盖第三方材料、个人实验和服务商模型输出，公开转发前需核对权限。
