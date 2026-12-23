"""Make an explicitly challenged split from UCI 447. No downloads, no learned parameters."""
import csv, hashlib, json, sys, zipfile
from decimal import Decimal, ROUND_HALF_EVEN
from pathlib import Path
from collections import Counter
EXPECTED='24128aad2ee45eea7e6b63ebbd9992cdf25d0483a2cebefbfc13bc69079af1f2'
def extract(src):
    if hashlib.sha256(Path(src).read_bytes()).hexdigest()!=EXPECTED:
        raise ValueError('Source archive differs from documented UCI 447 revision')
    with zipfile.ZipFile(src) as z:
        def table(name):
            return list(csv.reader(z.read(name+'.txt').decode('ascii').splitlines(), delimiter='\t'))
        y=table('profile')
        ts=[table('TS'+str(i)) for i in range(1,5)]
    assert len(y)==2205 and all(len(signal)==2205 and all(len(values)==60 for values in signal) for signal in ts)
    assert {r[0] for r in y}=={'3','20','100'}
    rows=[]
    def include(i,lo,hi,suffix,split):
        group='C%04d'%i
        x=[float((sum(map(Decimal,channel[i-1][lo:hi]))/30).quantize(Decimal('.000001'),rounding=ROUND_HALF_EVEN)) for channel in ts]
        rows.append(dict(id=group+'-'+suffix,group=group,split=split,truth=y[i-1][0],x=x))
    for i in range(1,len(y)+1):
        # B is the primary measurement. A is a disjoint time window in the same physical cycle.
        include(i,30,60,'B','test' if i%5==0 else 'train')
        if i%50==0:include(i,0,30,'A','train')
    cycles={}
    for i in range(50,2206,50):
        group='C%04d'%i
        cycles[group]={'cycle':group,'seconds':60,'unit':'°C',
                       'channels':[[float(v) for v in ch[i-1]] for ch in ts]}
    assert len(rows)==2249 and len(cycles)==44
    return rows,cycles
if __name__=='__main__':
    if len(sys.argv)!=3:raise SystemExit('python3 hydraulic.py uci447.zip new-directory')
    dest=Path(sys.argv[2])
    dest.mkdir(parents=True,exist_ok=False)
    data,samples=extract(sys.argv[1])
    for fname,obj in [('hydraulic.json',data),('cycle.json',samples)]:
        p=dest/fname
        p.write_text(json.dumps(obj,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf8')
        print(fname,hashlib.sha256(p.read_bytes()).hexdigest())
    print('Cycles 2205. Rows',len(data),'by class and split',dict(Counter((r['split'],r['truth']) for r in data)))
    print('Added first-half training windows for',sum(r['id'].endswith('-A') for r in data),'evaluation cycles')
