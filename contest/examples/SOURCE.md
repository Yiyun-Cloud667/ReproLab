# Seeds · 仅用于更换实验材料

Charytanowicz, M., Niewczas, J., Kulczycki, P., Kowalski, P., & Lukasik, S. (2010). Seeds [Dataset]. UCI Machine Learning Repository. [DOI](https://doi.org/10.24432/C5H30K) · [数据页](https://archive.ics.uci.edu/dataset/236/seeds) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

保留 210 粒小麦的 7 项几何测量及 3 类标记。按行加入编号和独立粒号，每 5 行留出 1 行，手动调整列顺序。独立粒号用于验证程序，不代表真实地块批次。CSV 本身无错误注入。导入后由工具生成挑战题。没有拟合或使用这些记录训练、调优模型。开发者换材料测试，不代表独立第三方盲测。

# Wine Quality · 带原始表头和分号的换材料实验

Cortez, P., Cerdeira, A., Almeida, F., Matos, T., & Reis, J. (2009). Wine Quality [Dataset]. UCI Machine Learning Repository. [DOI](https://doi.org/10.24432/C56S3T) · [数据页](https://archive.ics.uci.edu/dataset/186/wine+quality) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

winequality-red.csv 是原包中未经改写的红葡萄酒数据。1,599 行、11 个理化特征、quality 为类别。原件字节摘要为 `4a402cf041b025d4566d954c3b9ba8635a3a8a01e039005d97d6a710278cf05e`。本项目按行生成人工编号，按理化特征完全相等生成代理组号，种子 2027 留出 272 组。所附结果里的等量替换和人工跨组仅用于研究复现检查，不能推断原数据存在泄漏。
