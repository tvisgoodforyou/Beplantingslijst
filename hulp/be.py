import json,glob,re,urllib.request,concurrent.futures as cf,collections
norm=lambda s:re.sub(r'\s+',' ',s.replace('×',' ').replace(' x ',' ')).strip().lower()
b=[];cnt=0
for f in glob.glob('/tmp/data/bsl*.json'):
    d=json.load(open(f)); b+=d['results']; cnt=d['count']
print(cnt,len(b),collections.Counter(x['taxonomicStatus'] for x in b))
ours={norm(l.split('|')[0]) for f in('wild','planten') for l in open(f'/root/app/assets/{f}.txt') if l.strip()}
nub={}
for f in glob.glob('/tmp/data/nsr*.json'):
    for x in json.load(open(f))['results']:
        if x.get('nubKey') and x.get('canonicalName'): nub[x['nubKey']]=norm(x['canonicalName'])
be={}; rest=[]
for x in b:
    n=norm(x.get('canonicalName') or ''); ned=[v['vernacularName'] for v in x['vernacularNames'] if v.get('language')=='nld']
    if n in ours: be.setdefault(n,ned)
    elif nub.get(x.get('nubKey')) in ours: be.setdefault(nub[x['nubKey']],ned)
    else: rest.append((n,x.get('nubKey'),ned))
print('direct',len(be),'rest',len(rest))
def acc(r):
    if not r[1]: return r,None
    try:
        with urllib.request.urlopen(f'https://api.gbif.org/v1/species/{r[1]}',timeout=20) as h: d=json.load(h)
        if d.get('acceptedKey'):
            return r,norm(re.match(r'(×?\s*\S+ (?:× ?)?[^\s(]+)',d['accepted']).group(1))
        return r,norm(d.get('canonicalName') or '')
    except Exception as e: return r,'!'
over=[]
with cf.ThreadPoolExecutor(8) as ex:
    for r,a in ex.map(acc,rest):
        if a in ours: be.setdefault(a,r[2])
        else: over.append((r[0],a,r[2][:1]))
print('totaal',len(be),'niet te koppelen',len(over),over[:25])
json.dump(be,open('/tmp/data/be.json','w'))
