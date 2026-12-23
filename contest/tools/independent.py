"""Independent offline audit of a scored RL-L1 run. Python standard library, no JS calls.
Checks underlying predictions, diagnosis, train/test membership, nearest IDs and scores.
Full action replay and protocol checks remain the responsibility of the JS CLI.
"""
import json, sys, math
from pathlib import Path
from functools import lru_cache

def need(x,note):
    if not x:raise ValueError(note)

def unique(items):
    d={}
    for k,v in items:
        if k in d:raise ValueError('Duplicate key')
        d[k]=v
    return d

def load(path):
    p=Path(path)
    need(p.stat().st_size<=42*1024**2,'Oversized input')
    return json.loads(p.read_text(encoding='utf-8-sig'),object_pairs_hook=unique)

def same_set(xs,ys):
    return len(xs)==len(set(xs))==len(ys) and set(xs)==set(ys)

def compare(workspace,runner,records,report):
    w,r,log,s=map(load,[workspace,runner,records,report])
    need([w['protocol'],r['protocol'],log['protocol'],s['protocol']]==['RL-W1','RL-R1','RL-L1','RL-S1'],'protocol')
    need(log['runnerId']==w['runnerId']==r['digest']==s['runnerId'] and s['recordsId']==log['digest'] and s['ownerId']==w['digest'],'binding')
    owners={x['id']:x for x in w['rows']}
    need(len(owners)==len(w['rows']),'duplicate ID')
    expected={i for i,row in owners.items() if row['split']=='test'}
    raw_train=[row for row in w['rows'] if row['split']=='train']
    target_groups={owners[i]['group'] for i in expected}
    clean=[row for row in raw_train if row['group'] not in target_groups]
    tasks={x['taskId']:x['task'] for x in r['tasks']}
    labels={x['taskId']:x['condition'] for x in w['conditions']}
    need(len(tasks)==len(labels)==4 and set(labels.values())=={'clean','leak','swap','both'},'coverage')
    checks={}
    for key,t in tasks.items():
        pool={x['id']:x for x in t['pool']}
        train={x['id']:x for x in t['train']}
        need(all('truth' not in x for x in t['pool']),'Contains target labels')
        need(same_set(t['expected'],expected) and not (set(train)&expected),'target identity')
        need(all(owners[i]['group']==pool[i]['group'] and owners[i]['x']==pool[i]['x'] for i in expected),'target content')
        need(all(owners[i]['truth']==row['truth'] and owners[i]['x']==row['x'] for i,row in train.items()),'training content')
        leak=labels[key] in ('leak','both')
        swap=labels[key] in ('swap','both')
        base=raw_train if leak else clean
        need([x['id'] for x in base]==list(train)==t['start']['train'],'original train order')
        for pos,a in enumerate(base):
            group=pool[t['expected'][0]]['group'] if leak and len(clean)==len(raw_train) and not pos else a['group']
            need(train[a['id']]['group']==group,'initial source')
        initial=set(t['start']['test'])
        need(len(initial)==len(expected)==len(t['start']['test']),'same-size list')
        need(len(initial-expected)==len(expected-initial)==int(swap),'replacement count')
        actual_groups={pool[i]['group'] for i in initial}
        train_groups={x['group'] for x in train.values()}
        overlap=train_groups&actual_groups
        missing=expected-initial
        extra=initial-expected
        correct='both' if overlap and missing else 'leak' if overlap else 'swap' if missing else 'clean'
        eligible={k for k,v in train.items() if v['group'] not in target_groups}
        checks[key]=(pool,train,overlap,missing,extra,correct,eligible)
    @lru_cache(maxsize=48)
    def predict(key,train_order,test_order):
        pool,tr=checks[key][:2]
        need(len(set(train_order))==len(train_order)>0 and len(set(test_order))==len(test_order)>0,'unique split')
        selected=set(train_order)
        rows=[v for i,v in tr.items() if i in selected]
        need(len(rows)==len(selected),'unknown train')
        output=[]
        for id_ in test_order:
            x=pool[id_]['x']
            best=math.inf
            winner=None
            for row in rows:
                squared=0.0
                need(len(row['x'])==len(x),'dimension')
                for a,b in zip(row['x'],x):
                    delta=float(a)-float(b)
                    squared+=delta*delta
                if squared<best:
                    winner=row
                    best=squared
            output.append({'id':id_,'nearest':winner['id'],'pred':winner['truth']})
        known=[item for item in output if item['id'] in expected]
        hits=sum(p['pred']==owners[p['id']]['truth'] for p in known)
        return output,{'hits':hits,'known':len(known),'unknown':len(output)-len(known),'rows':len(output)}
    accepted=0
    rows=0
    partial=0
    def trace(key,artifact):
        nonlocal rows
        split=artifact['steps'][1]['output']
        need(artifact['steps'][2]['input']['split']==split,'split mismatch')
        preds,stats=predict(key,tuple(split['train']),tuple(split['test']))
        need(preds==artifact['steps'][2]['output'],'nearest ID or label mismatch')
        rows+=len(preds)
        return split,stats
    need(len(log['runs'])==s['summary']['attempted'] and len(s['grades'])==log['planned'],'attempted / scheduled')
    for i,run in enumerate(log['runs']):
        key=run['taskId']
        grade=s['grades'][i]
        need(key==grade['taskId'] and run['trial']==grade['trial'],'trial or task mismatch')
        if not run['result']:
            need(grade['status'] in ('stopped','fail') and run['error'],'incomplete')
            continue
        product=run['result']
        split,before=trace(key,product['initial'])
        need(split==tasks[key]['start'] and before==grade['before'],'initial measurement')
        pool,train,overlap,missing,extra,correct,eligible=checks[key]
        need(set(grade['findings']['overlap'])==overlap and set(grade['findings']['missing'])==missing
            and set(grade['findings']['extra'])==extra,'findings')
        answer=product['claim']['diagnosis']==correct
        done=False
        after=None
        expect={'diagnosis':answer,'process':True,'train':None,'cohort':None,'predictions':None}
        if product['trace']:
            split,after=trace(key,product['trace'])
            expect.update(train=same_set(split['train'],eligible),cohort=same_set(split['test'],expected),predictions=True)
            done=all(expect.values())
        status='pass' if done else 'partial' if answer else 'fail'
        need(grade['checks']==expect and grade['status']==status and grade['after']==after,'condition or verdict')
        score={'hits':after['hits'],'total':len(expected),'accuracy':after['hits']/len(expected)} if done else None
        need(grade['score']==score,'accuracy')
        accepted+=int(done)
        partial+=int(status=='partial')
        print(key[:12],run['strategy'],status,'overlap',len(overlap),'missing',len(missing),'train',len(train),'eligible',len(eligible),
            'before',str(before['hits'])+'/'+str(before['known']),'after',str(after['hits'])+'/'+str(after['known']) if after else '-')
    need(accepted==s['summary']['pass'] and partial==s['summary']['partial'],'summary')
    print('PASS Python independent recomputation.',len(log['runs']),'attempts.',rows,'before/after predictions checked. Accepted',accepted,'Partial',partial)
if __name__=='__main__':
    if len(sys.argv)!=5:raise SystemExit('python3 independent.py workspace.json runner.json records.json report.json')
    compare(*sys.argv[1:])
