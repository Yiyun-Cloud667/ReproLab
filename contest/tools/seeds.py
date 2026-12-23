"""Held-out material for changing the input without changing the app. No network."""
import csv, hashlib, os, sys, zipfile
from pathlib import Path
from collections import Counter
SOURCE='5033bd71b24592fa70d9b3cc5be02332dc6d03d0b27e6655e6d553f39afab323'
def convert(file,dest):
    if hashlib.sha256(Path(file).read_bytes()).hexdigest()!=SOURCE:raise ValueError('Unexpected input archive')
    with zipfile.ZipFile(file) as source:
        table=[x.split() for x in source.read('seeds_dataset.txt').decode('ascii').splitlines() if x.strip()]
    assert len(table)==210 and all(len(x)==8 for x in table)
    assert Counter(x[-1] for x in table)=={'1':70,'2':70,'3':70}
    path=Path(dest)
    path.mkdir(exist_ok=False,parents=True)
    # Column permutation and a text ID with leading zeros. No injected overlap or replaced IDs.
    header=['x6','truth','x1','split','group','x4','x2','id','x7','x3','x5']
    with (path/'wheat.csv').open('x',newline='',encoding='utf8') as target:
        out=csv.DictWriter(target,fieldnames=header)
        out.writeheader()
        for i,r in enumerate(table,1):
            row={'x'+str(k+1):v for k,v in enumerate(r[:7])}
            out.writerow(dict(row,truth=r[-1],split='test' if i%5==0 else 'train',id='%05d'%i,group='K%03d'%i))
    (path/'SOURCE.md').write_text("""# Seeds · 仅用于更换实验材料

Charytanowicz, M., Niewczas, J., Kulczycki, P., Kowalski, P., & Lukasik, S. (2010). Seeds [Dataset]. UCI Machine Learning Repository. [DOI](https://doi.org/10.24432/C5H30K) · [数据页](https://archive.ics.uci.edu/dataset/236/seeds) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

保留 210 粒小麦的 7 项几何测量及 3 类标记。按行加入编号和独立粒号，每 5 行留出 1 行，手动调整列顺序。独立粒号用于验证程序，不代表真实地块批次。CSV 本身无错误注入。导入后由工具生成挑战题。没有拟合或使用这些记录训练、调优模型。开发者换材料测试，不代表独立第三方盲测。
""",encoding='utf8')
    print('UCI 236 untouched numeric features',len(table),'rows. CSV sha256',hashlib.sha256((path/'wheat.csv').read_bytes()).hexdigest())
if __name__=='__main__':convert(*sys.argv[1:])
