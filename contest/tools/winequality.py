"""Independent UCI 186 reproduction. Python 3.9+ standard library.
Run on the untouched red CSV and a decompressed local owner assessment.
Rebuild the input features, group split and all control predictions without any JS code.
"""
import sys,csv,json,hashlib,io
from pathlib import Path
from collections import Counter
from independent import load,need

def verify(csvfile,owner,runner,records,report):
    raw=Path(csvfile).read_bytes()
    digest=hashlib.sha256(raw).hexdigest()
    need(digest=='4a402cf041b025d4566d954c3b9ba8635a3a8a01e039005d97d6a710278cf05e','Expected untouched UCI winequality-red.csv')
    table=list(csv.reader(io.StringIO(raw.decode('utf-8')),delimiter=';',strict=True))
    headers=table.pop(0)
    need(len(headers)==12 and headers[-1]=='quality' and len(table)==1599,'Wrong original table')
    w,r,log,s=map(load,[owner,runner,records,report])
    m=w['source']['preparation']
    need(m==dict(protocol='RL-C1',sha256=digest,delimiter=';',headers=headers,id=-1,group=-1,split=-1,truth=11,x=list(range(11)),seed=2027),'Mapping')
    vector=[tuple(map(float,row[:11])) for row in table]
    ids=dict.fromkeys(vector)
    groups={v:'equal-x-%05d'%(i+1) for i,v in enumerate(ids)}
    unique=list(groups.values())
    need(len(unique)==1359,'Unexpected number of feature groups')
    state=m['seed']
    for pos in reversed(range(1,len(unique))):
        state=(1664525*state+1013904223)%(2**32)
        j=(state*(pos+1))//(2**32)
        unique[j],unique[pos]=unique[pos],unique[j]
    held=set(unique[:(len(unique)+4)//5])
    rows=[dict(id='row-%05d'%(i+1),truth=row[11],group=groups[x],x=list(x),
               split='test' if groups[x] in held else 'train') for i,(row,x) in enumerate(zip(table,vector))]
    need(rows==w['rows'],'Raw CSV and workspace differ')
    train=[x for x in rows if x['split']=='train']
    test=[x for x in rows if x['split']=='test']
    need([len(train),len(test),len(held)]==[1282,317,272],'Counts')
    need(not (set(tuple(x['x']) for x in train)&set(tuple(x['x']) for x in test)),'Feature duplicates across split')
    lookup={t['id']:t for t in test}
    out=[]
    for x in test:
        best=None;best_squared=float('inf')
        for candidate in train:
            squared=0.0
            for a,b in zip(candidate['x'],x['x']):
                squared+=(a-b)*(a-b)
            if squared<best_squared:best=candidate;best_squared=squared
        out.append(dict(id=x['id'],nearest=best['id'],pred=best['truth']))
    hits=sum(x['pred']==lookup[x['id']]['truth'] for x in out)
    need(hits==152,'Independent score')
    control=next(e['taskId'] for e in w['conditions'] if e['condition']=='clean')
    need(r['digest']==w['runnerId']==log['runnerId']==s['runnerId'] and log['config']['mode']=='reference','Unexpected evidence')
    run=next(e for e in log['runs'] if e['taskId']==control)
    result=next(e for e in s['grades'] if e['taskId']==control)
    need(run['result']['trace']['steps'][2]['output']==out,'Prediction or nearest neighbour mismatch')
    need(result['after']==dict(hits=hits,known=len(test),rows=len(test),unknown=0),'Report')
    print('PASS raw CSV',digest)
    print('PASS all 1599 rows and IDs, 1359 distinct profiles, 272 groups held out, 1282/317 train/test')
    print('Class counts in test',sorted(Counter(x['truth'] for x in test).items()))
    print('PASS independent row-by-row 1-NN, %d/%d = %.4f%%. No physical-batch information.'%(hits,len(test),100*hits/len(test)))
if __name__=='__main__':
    if len(sys.argv)==3:
        p=Path(sys.argv[2])
        verify(sys.argv[1],p/'private/workspace.json',p/'runner.json',p/'reference/records.json',p/'reference/report.json')
    elif len(sys.argv)==6:verify(*sys.argv[1:])
    else:raise SystemExit('python3 -B contest/tools/winequality.py winequality-red.csv unpacked-assessment')
