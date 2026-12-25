import openpyxl,json,glob,re,os,urllib.request,urllib.parse,concurrent.futures as cf,collections
rs=list(openpyxl.load_workbook('/tmp/data/eive.xlsx',read_only=True)['mainTable'].iter_rows(values_only=True))[1:]
norm=lambda s:re.sub(r'\s+',' ',s.replace('×',' ').replace(' x ',' ')).strip().lower()
eive={}
for r in rs:
    n=re.sub(r'\s+(aggr?\.|s\. ?l\.|s\. ?str\.)$','',r[0].strip())
    if r[2] in('Species','Species Aggregate','Species Aggregate s. l.'):
        if norm(n) not in eive or r[2]=='Species': eive[norm(n)]=(n,r)
nsr={}
gf={}
for f in glob.glob('/tmp/data/nsr*.json'):
    for x in json.load(open(f))['results']:
        c=x.get('canonicalName')
        if not c: continue
        if x.get('family'): gf[c.split()[0]]=x['family']
        v=[y['vernacularName'] for y in x['vernacularNames'] if y.get('language')=='nld']
        nsr[norm(c)]=(c,v,x.get('family') or '', '×' in (x.get('scientificName') or ''))
# familie per geslacht via GBIF
gen={re.sub('^×\\s*','',n).split()[0] for n,_ in eive.values()}-set(gf)
cache='/tmp/data/gen.json'
c=json.load(open(cache)) if os.path.exists(cache) else {}
def q(g):
    try:
        with urllib.request.urlopen('https://api.gbif.org/v1/species/match?'+urllib.parse.urlencode({'name':g,'rank':'GENUS','kingdom':'Plantae'}),timeout=20) as r: return g,json.load(r).get('family','')
    except Exception as e: return g,None
with cf.ThreadPoolExecutor(8) as ex:
    for g,f in ex.map(q,sorted(gen-set(c))):
        if f is not None: c[g]=f
json.dump(c,open(cache,'w')); gf={**c,**gf}
print('geslachten',len(gen),'zonder familie',sum(1 for g in gen if not gf.get(g)))
W=lambda s:set(s.split())
CON=W('Pinaceae Cupressaceae Taxaceae Araucariaceae Podocarpaceae Sciadopityaceae')
VAR=W('Aspleniaceae Dryopteridaceae Athyriaceae Polypodiaceae Osmundaceae Blechnaceae Thelypteridaceae Dennstaedtiaceae Onocleaceae Cystopteridaceae Pteridaceae Hymenophyllaceae Woodsiaceae Ophioglossaceae Marsileaceae Salviniaceae Davalliaceae Equisetaceae Culcitaceae Dicksoniaceae')
GRAS=W('Poaceae Cyperaceae Juncaceae')
WAT=W('Nymphaeaceae Potamogetonaceae Hydrocharitaceae Araceae_w Typhaceae Alismataceae Butomaceae Ceratophyllaceae Haloragaceae Menyanthaceae Zosteraceae Ruppiaceae Pontederiaceae Aponogetonaceae Cabombaceae Nelumbonaceae Acoraceae Posidoniaceae')
BOL=W('Allium Galanthus Leucojum Acis Narcissus Sternbergia Pancratium Tulipa Fritillaria Lilium Gagea Erythronium Crocus Gladiolus Romulea Colchicum Merendera Bulbocodium Muscari Scilla Prospero Hyacinthoides Hyacinthella Bellevalia Ornithogalum Loncomelos Drimia Urginea Eranthis Corydalis Cyclamen Leopoldia Othocallis Chionodoxa Puschkinia Camassia Nectaroscordum Ipheion Tristagma Hyacinthus Pseudomuscari Honorius')
BOOM=W('Acer Aesculus Ailanthus Alnus Betula Carpinus Carya Castanea Catalpa Celtis Cercis Corymbia Eucalyptus Fagus Fraxinus Ginkgo Gleditsia Juglans Laburnum Laurus Liquidambar Liriodendron Malus Melia Morus Olea Ostrya Parrotia Paulownia Phoenix Pistacia Platanus Populus Prunus Pterocarya Pyrus Quercus Robinia Sorbus Aria Torminalis Karpatiosorbus Hedlundia Styphnolobium Tilia Ulmus Zelkova Ceratonia')
HEE=W('Amelanchier Aronia Arbutus Arctostaphylos Andromeda Berberis Mahonia Buddleja Buxus Calluna Erica Daboecia Kalmia Callicotome Caragana Ceanothus Chamaecytisus Cistus Colutea Cornus Coronilla Hippocrepis_ Corylus Cotinus Cotoneaster Crataegus Cytisus Daphne Deutzia Elaeagnus Empetrum Ephedra Euonymus Ficus Forsythia Frangula Fumana Genista Gaultheria Halimium Helianthemum Hippophae Hydrangea Ilex Jasminum Kerria Kolkwitzia Lavandula Lavatera_ Leycesteria Ligustrum Lycium Myrica Morella Myricaria Myrtus Nerium Philadelphus Phillyrea Physocarpus Pyracantha Retama Rhamnus Rhododendron Rhus Ribes Rubus Ruscus Salix Sambucus Santolina Shepherdia Skimmia Sorbaria Spartium Spiraea Staphylea Symphoricarpos Syringa Tamarix Thymelaea Ulex Vaccinium Viburnum Weigela Adenocarpus Ledum Loiseleuria Phyllodoce Cassiope Punica Chaenomeles Cydonia Mespilus Pittosporum Escallonia Fuchsia Oxycoccus Dryas Cneorum Osyris Anagyris Vitex Aucuba Atraphaxis Halimodendron')
KLIM=W('Clematis Hedera Humulus Lonicera_ Parthenocissus Vitis Wisteria Fallopia_ Smilax Campsis Dioscorea Bryonia Periploca Trachelospermum')
sp={'Prunus spinosa':'Heester','Prunus laurocerasus':'Heester','Prunus lusitanica':'Heester','Prunus fruticosa':'Heester','Prunus tenella':'Heester','Prunus serotina':'Boom','Salix alba':'Boom','Salix fragilis':'Boom','Salix pentandra':'Boom','Salix babylonica':'Boom','Salix caprea':'Boom','Cornus suecica':'Wilde plant','Cornus canadensis':'Wilde plant','Sambucus ebulus':'Wilde plant','Quercus coccifera':'Heester','Pistacia lentiscus':'Heester','Betula nana':'Heester','Betula humilis':'Heester','Rubus chamaemorus':'Wilde plant','Rubus saxatilis':'Wilde plant','Rubus arcticus':'Wilde plant','Alnus alnobetula':'Heester','Lonicera periclymenum':'Klimplant','Lonicera caprifolium':'Klimplant','Lonicera japonica':'Klimplant','Lonicera implexa':'Klimplant','Lonicera etrusca':'Klimplant','Lonicera henryi':'Klimplant','Clematis recta':'Wilde plant','Clematis integrifolia':'Wilde plant','Fallopia convolvulus':'Klimplant','Fallopia dumetorum':'Klimplant','Fallopia baldschuanica':'Klimplant'}
uitz=[]; micro=W('Taraxacum Hieracium Pilosella Rubus Alchemilla Sorbus Limonium Oenothera')
for k in sorted(set(eive)|set(nsr)):
    e=eive.get(k); s=nsr.get(k)
    naam=(e[0] if e else s[0]); naam=re.sub(r'^×(?=\S)','× ',naam); naam=re.sub(r' x ',' × ',naam)
    if len(re.sub('× ','',naam).split())!=2: continue
    ned=s[1] if s else []
    g=re.sub('^× ','',naam).split()[0]
    if g in micro and not ned: continue
    fam=(s[2] if s and s[2] else gf.get(g) or '')
    M=e and e[1][4]; R=e and e[1][10]; L=e and e[1][13]; Lw=(e and e[1][14]) or 4
    t=sp.get(naam)
    if not t:
        t=('Conifeer' if fam in CON else 'Varen' if fam in VAR else 'Waterplant' if fam in WAT or (M and M>=8.3) else 'Gras' if fam in GRAS else 'Roos' if g=='Rosa' else 'Bolgewas' if g in BOL else 'Boom' if g in BOOM else 'Heester' if g in HEE or g=='Lonicera' else 'Klimplant' if g in KLIM else 'Wilde plant')
    licht=vocht=zuur=''
    if L is not None and e:
        licht=('z' if L>=5.8 else '')+('h' if 3<=L<=6.9 else '')+('s' if L<4.6 else '')
    if M is not None and e:
        vocht=('d' if M<3.9 else '')+('n' if 3<=M<5.3 else '')+('v' if 4.8<=M<7.3 else '')+('t' if M>=6.6 else '')
    if R is not None and e:
        zuur=('z' if R<4.2 else '')+('n' if 3.8<=R<6.8 else '')+('k' if R>=6.2 else '')
    omg=('b' if L is not None and e and L<4.6 else '')+('w' if M is not None and e and M>=7 else '')+('m' if not(e and L is not None and L<4.6) else '')
    uitz.append('|'.join([naam,(ned[0][:1].upper()+ned[0][1:]) if ned else '',', '.join(ned[1:3]),fam,t,licht,vocht,zuur,omg,('2' if e and e[1][16] is not None and e[1][16]<=5 else '1') if s else '0']))
open(os.path.expanduser('~/app/assets/wild.txt'),'w').write('\n'.join(uitz)+'\n')
print(len(uitz),collections.Counter(u.split('|')[4] for u in uitz)); print(sum(1 for u in uitz if u.split('|')[1]),'met NL naam', sum(not u.endswith('|0') for u in uitz),'NL')
for n in 'Fagus sylvatica|Calluna|Phragmites|Urtica dioica|Galium odor|Salix cin|Papaver rh|Rubus fru'.split('|'):
    print(next((u for u in uitz if u.startswith(n)),None))
