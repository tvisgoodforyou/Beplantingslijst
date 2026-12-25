'use strict'
/* Kleine foto's voor de plantnaam, in de zoeklijst en bij het automatisch aanvullen.
   Alleen voor planten die in beeld zijn: de gegevens per veertig tegelijk, de foto's in een rustig tempo.
   Is de fotobron druk, dan wachten deze foto's; een geopende plant gaat altijd voor. */
const M = { foto: new Map(), zicht: new Map(), keuze: new Set(), tijden: [], bezig: false, timer: 0, pauze: 0 }
const MINI_PER_MINUUT = 120
const soortnaam = wet => wet.trim().replace(/\s*'.*$/, '')
const miniKijker = new IntersectionObserver(rijen => {
  for (const r of rijen) r.isIntersecting ? M.zicht.set(r.target, r.target.dataset.wet) : M.zicht.delete(r.target)
  miniStraks()
})
function miniVak(p) {
  if (B.instel.geenMini) return null
  const v = el('span', { className: 'mini' })
  v.dataset.wet = p.wet
  vulMini(v)
  return v
}
function vulMini(v) {
  const m = M.foto.get(v.dataset.wet)
  if (m?.data) { v.replaceChildren(el('img', { src: m.data, alt: '' })); v.title = m.bron }
}
function zetMini(wet, m) {
  M.foto.set(wet, m)
  for (const v of document.querySelectorAll('.mini')) if (v.dataset.wet === wet) vulMini(v)
}
// De zoeklijst is opnieuw getekend: volg de nieuwe rijen.
function volgMinis() {
  miniKijker.disconnect(); M.zicht.clear()
  document.querySelectorAll('#hits .mini').forEach(v => miniKijker.observe(v))
}
function miniStraks(ms = 300) { clearTimeout(M.timer); M.timer = setTimeout(werkMinis, ms) }
const miniNodig = () => [...new Set([...M.keuze, ...M.zicht.values()])].filter(w => w && !M.foto.has(w))

async function werkMinis() {
  if (M.bezig || B.instel.geenMini) return
  M.bezig = true
  try {
    for (let namen; (namen = miniNodig().slice(0, 40)).length;) {
      const bewaard = await api.LeesMinis(namen) || {}
      for (const w in bewaard) zetMini(w, bewaard[w])
      const rest = namen.filter(w => !bewaard[w])
      if (!rest.length) continue
      if (!navigator.onLine) return miniStraks(60000)
      await haalMinis(rest)
    }
    M.pauze = 0
  } catch {
    M.pauze = Math.min(300000, M.pauze * 2 || 30000)
    miniStraks(M.pauze)
  } finally { M.bezig = false }
  if (!M.pauze && navigator.onLine && miniNodig().length) miniStraks()
}
async function haalMinis(namen) {
  const soorten = Map.groupBy(namen, soortnaam), bestand = new Map()
  for (const taal of ['nl', 'en']) {
    const open = [...soorten.keys()].filter(s => !bestand.has(s))
    if (!open.length) break
    const q = await wikiRuw(taal + '.wikipedia.org', { titles: open.join('|'), redirects: '1', prop: 'pageimages', piprop: 'name', pilimit: '50' }, NU)
    const naar = new Map([...(q.normalized || []), ...(q.redirects || [])].map(x => [x.from, x.to])), beeld = new Map((q.pages || []).map(p => [p.title, p.pageimage]))
    for (const s of open) {
      let t = s
      for (let i = 0; i < 4 && naar.has(t); i++) t = naar.get(t)
      if (beeld.get(t)) bestand.set(s, beeld.get(t).replace(/_/g, ' '))
    }
  }
  const info = new Map()
  if (bestand.size) for (const p of await wiki('commons.wikimedia.org', { ...BEELD, iiurlwidth: '120', iiextmetadatafilter: 'Artist|LicenseShortName', titles: [...new Set(bestand.values())].map(b => 'File:' + b).join('|') }, NU)) info.set(p.title, kiesBeeld([p], () => true))
  const rij = [...soorten]
  await Promise.all([1, 2, 3].map(async () => {
    for (let x; (x = rij.shift());) {
      const [soort, wets] = x, b = info.get('File:' + bestand.get(soort))
      if (!b) { wets.forEach(w => zetMini(w, {})); continue } // geen foto: deze keer niet opnieuw vragen
      if (!wets.some(w => M.keuze.has(w) || [...M.zicht.values()].includes(w))) continue // al voorbij gescrold
      await miniBeurt()
      const m = { data: await miniJPEG(await (await haal(b.url, {}, NU)).blob()), bron: `Foto: ${b.maker}, ${b.licentie}, Wikimedia Commons` }
      await api.BewaarMini(soort, m)
      wets.forEach(w => zetMini(w, m))
    }
  }))
}
async function miniBeurt() {
  for (;;) {
    const nu = Date.now()
    M.tijden = M.tijden.filter(t => nu - t < 60000)
    if (M.tijden.length < MINI_PER_MINUUT) return M.tijden.push(nu)
    await slaap(1000)
  }
}
// Vierkante uitsnede uit het midden.
async function miniJPEG(blob) {
  const b = await createImageBitmap(blob), z = Math.min(b.width, b.height), c = el('canvas', { width: 96, height: 96 }), x = c.getContext('2d')
  x.fillStyle = '#fff'; x.fillRect(0, 0, 96, 96); x.imageSmoothingQuality = 'high'
  x.drawImage(b, (b.width - z) / 2, (b.height - z) / 2, z, z, 0, 0, 96, 96)
  return c.toDataURL('image/jpeg', 0.8)
}
// Een geopende plant heeft soms een betere foto (de cultivar zelf); die komt dan ook in de lijst.
async function miniUitFoto(wet, f) {
  if (B.instel.geenMini || !f.data || (M.foto.get(wet)?.data && (f.soort || !wet.includes("'")))) return
  try {
    const m = { data: await miniJPEG(await (await fetch(f.data)).blob()), bron: `Foto: ${f.maker}, ${f.licentie}, Wikimedia Commons` }
    await api.BewaarMini(wet, m)
    zetMini(wet, m)
  } catch {}
}
