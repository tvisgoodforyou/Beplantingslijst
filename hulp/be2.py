import json,re
norm=lambda s:re.sub(r'\s+',' ',s.replace('×',' ').replace(' x ',' ')).strip().lower()
be=json.load(open('/tmp/data/be.json')); p='/root/app/assets/wild.txt'; uit=[]; g=set(); extra=0
for l in open(p):
    v=l.rstrip('\n').split('|')[:10]; n=norm(v[0]); b=n in be
    if b:
        g.add(n)
        if not v[1] and be[n]: v[1]=be[n][0][:1].upper()+be[n][0][1:]; extra+=1
    uit.append('|'.join(v+['1' if b else '0']))
open(p,'w').write('\n'.join(uit)+'\n')
print(len(g),'gemarkeerd; NL-namen erbij',extra,'; alleen in tuinlijst:',set(be)-g)
