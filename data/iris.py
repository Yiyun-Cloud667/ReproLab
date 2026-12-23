"""Public UCI data -> real hold-out predictions and separately marked perturbations."""
from pathlib import Path
import zipfile,csv,json,math,collections,hashlib
base=Path(__file__).resolve().parent
assert hashlib.sha256((base/'iris.zip').read_bytes()).hexdigest()=='d11fe30213d36434a0879aab7cb00ce3c812eb7ba2495874438abff7b7b762e9'
lines=zipfile.ZipFile(base/'iris.zip').read('bezdekIris.data').decode().splitlines()
data=[]
groups={}
for row in csv.reader(lines):
 if not row:continue
 x=list(map(float,row[:-1]))
 g=groups.setdefault(tuple(x),len(groups)+1)
 data.append(dict(id='F%03d'%(len(data)+1),group='G%03d'%g,split='test' if g%4==0 else 'train',truth=row[-1],x=x))
assert len(data)==150
train=[r for r in data if r['split']=='train']
classes=sorted(set(r['truth'] for r in train))
means={c:[sum(v)/len(v) for v in zip(*(r['x'] for r in train if r['truth']==c))] for c in classes}
def predict(r,method):
 if r['split']=='train':return ''
 if method=='nearest':return min(train,key=lambda t:math.dist(t['x'],r['x']))['truth']
 return min(classes,key=lambda c:math.dist(means[c],r['x']))
def dump(name,rows):
 (base/name).write_text(json.dumps(rows,ensure_ascii=False,indent=2)+'\n')
def write(name,rows):
 with (base/name).open('w',newline='') as f:
  w=csv.DictWriter(f,fieldnames=list(rows[0]))
  w.writeheader()
  w.writerows(rows)
def output(name):
 rows=[dict(id=r['id'],group=r['group'],split=r['split'],truth=r['truth'],pred=predict(r,name)) for r in data]
 test=[r for r in rows if r['split']=='test']
 print(name,len(train),len(test),sum(r['truth']==r['pred'] for r in test))
 return rows
a=output('nearest')
write('iris-A.csv',a)
dump('iris-B.json',output('centroid'))
test=[r for r in a if r['split']=='test']
write('iris-reference.csv',[dict(id=r['id'],group=r['group'],truth=r['truth']) for r in test])
mut=[dict(r) for r in a]
mut[0]['group']=test[0]['group']
mut[mut.index(test[1])]['id']='F999'
mut[mut.index(test[2])]['truth']='wrong-label'
mut[mut.index(test[3])]['group']='changed'
mut.append(dict(mut[1]))
write('iris-INJECTED.csv',mut)
dump('iris-features.json',data)
print('groups',len(groups),'injections',a[0]['id'],[r['id'] for r in test[:4]],a[1]['id'])
