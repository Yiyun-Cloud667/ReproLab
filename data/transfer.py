"""Independent second material, not read or named by the workbench."""
from pathlib import Path
import zipfile,csv,json,hashlib,statistics,math
base=Path(__file__).resolve().parent
assert hashlib.sha256((base/'wine.zip').read_bytes()).hexdigest()=='2bae62c4481220623579d4c4fb36b55652b6b75e06e49fa1981b8198362dfdab'
raw=[r for r in csv.reader(zipfile.ZipFile(base/'wine.zip').read('wine.data').decode().splitlines()) if r]
assert len(raw)==178 and all(len(r)==14 for r in raw)
features=[list(map(float,r[1:])) for r in raw]
labels=[r[0] for r in raw]
train=[i for i in range(len(raw)) if (i+1)%5!=0]
params=[(statistics.mean(c),statistics.pstdev(c)) for c in zip(*(features[i] for i in train))]
z=[[ (v-m)/s for v,(m,s) in zip(row,params)] for row in features]
centers={y:[statistics.mean(c) for c in zip(*(z[i] for i in train if labels[i]==y))] for y in sorted(set(labels))}
rows=[];reference=[];materials=[]
for i,r in enumerate(z):
 pred='' if i in train else min(centers,key=lambda y:math.dist(centers[y],r))
 sample=f'{i+1:05d}'
 group=f'w{i+1:03d}'
 row={'推断结果':pred,'ref.no':sample,'批次键':group,'原始标注':labels[i],'用途':'训练集' if i in train else '测试集'}
 rows.append(row)
 materials.append(dict(id=sample,group=group,truth=labels[i],split='train' if i in train else 'test',x=r))
 if i not in train:reference.append({'group':group,'truth':labels[i],'id':sample})
def write(file,rows):
 with (base/file).open('w',encoding='utf-8-sig',newline='') as f:
  writer=csv.DictWriter(f,fieldnames=list(rows[0]))
  writer.writeheader();writer.writerows(rows)
write('transfer.csv',rows)
(base/'transfer-list.json').write_text(json.dumps(reference[::-1],indent=2))
(base/'transfer-features.json').write_text(json.dumps(materials))
print('public transfer',len(rows),len(train),len(reference),sum(r['推断结果']==r['原始标注'] for r in rows))
rows[0]['批次键']=rows[4]['批次键']
rows[9]['ref.no']='00000'
write('transfer-INJECTED.csv',rows)
