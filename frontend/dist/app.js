'use strict'
const $ = s => document.querySelector(s)
const api = new Proxy({}, { get: (_, m) => async (...a) => {
  if (window.go) { try { return await window.go.main.App[m](...a) } catch (e) { throw e?.message || String(e) } }
  const r = await fetch('/call/' + m, { method: 'POST', body: JSON.stringify(a) })
  if (!r.ok) throw (await r.text()).trim()
  return r.json()
} })
// Bouwt een element; tekst wordt altijd als tekst geplaatst, nooit als HTML.
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v)
    else if (k in e && k !== 'list') e[k] = v
    else e.setAttribute(k, v)
  }
  e.append(...kids.flat().filter(k => k != null && k !== false))
  return e
}
const norm = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[×'’‘"().,/-]/g, ' ').replace(/\s+/g, ' ').trim()
const getal = s => { s = String(s).trim().replace(/[€\s]/g, ''); if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); const f = parseFloat(s); return isFinite(f) && f > 0 ? f : 0 }
const nl = (f, d) => f ? f.toLocaleString('nl-NL', d == null ? { maximumFractionDigits: 3, useGrouping: false } : { minimumFractionDigits: d, maximumFractionDigits: d }) : ''
const euro = f => f ? '€ ' + nl(f, 2) : ''
const cent = f => Math.round(f * 100) / 100

let B, L, pad = '', gewijzigd = false
let lib = [], opNaam = new Map(), gekozen = null, max = 100
const F = { type: new Set(), licht: new Set(), grond: new Set(), vocht: new Set(), zuur: new Set(), omg: new Set(), land: new Set(), klimaat: 0, tuin: false, eigen: false, onbekend: false }

let schaal = 1
function zetSchaal(z) { schaal = z || 1; document.body.style.zoom = schaal; document.body.classList.toggle('vergroot', schaal > 1) }

/* ---------- databank en zoeken ---------- */
function bouwLib() {
  const m = new Map()
  for (const p of [...B.planten, ...B.eigen]) m.set(p.wet.toLowerCase(), p)
  opNaam = m
  lib = [...m.values()]
  for (const p of lib) { p._w = norm(p.wet); p._n = norm(p.ned); p._s = norm(p.syn); p._h = ' ' + p._n + ' ' + p._w + ' ' + p._s }
  const nm = p => (p.ned || p.wet).replace(/^[×'\s]+/, '')
  const cmp = new Intl.Collator('nl').compare
  // Tuinplanten eerst, dan wilde planten met een Nederlandse naam, dan de rest.
  const r = p => p.bron === 'wild' ? (p.ned ? 1 : 2) : 0
  lib.sort((a, b) => r(a) - r(b) || cmp(nm(a), nm(b)))
}
const rang = { eigen: 0, tuin: 1, wild: 2, online: 3 }
function zoek(q) {
  q = norm(q)
  if (!q) return lib
  const ts = q.split(' ')
  const uit = []
  for (const p of lib) {
    if (!ts.every(t => p._h.includes(t))) continue
    const s = p._n === q || p._w === q ? 0 : p._n.startsWith(q) || p._w.startsWith(q) ? 1 : ts.every(t => p._h.includes(' ' + t)) ? 2 : 3
    uit.push([s * 10 + rang[p.bron], p])
  }
  return uit.sort((a, b) => a[0] - b[0]).map(x => x[1])
}
function past(p) {
  for (const k of ['type', 'licht', 'grond', 'vocht', 'zuur', 'omg']) {
    if (!F[k].size) continue
    const v = k === 'type' ? (p.type ? [p.type] : []) : p[k] || []
    if (!v.length) { if (!F.onbekend) return false } else if (!v.some(x => F[k].has(x))) return false
  }
  if (F.klimaat) {
    // Wilde planten van koele streken doorstaan een Nederlandse winter, ook als hun precieze zone niet bekend is.
    const z = p.zone || ((p.inheems || p.belgie) && p.koel && F.klimaat === 7 ? 7 : 0)
    if (!z) { if (!F.onbekend) return false }
    else if (F.klimaat === 99 ? z < 8 : z > F.klimaat) return false
  }
  if (F.tuin && p.bron === 'wild') return false
  if (F.land.size && !(F.land.has('Nederland') && p.inheems) && !(F.land.has('België') && p.belgie)) return false
  if (F.eigen && p.bron !== 'eigen') return false
  return true
}
const actief = () => ['type', 'licht', 'grond', 'vocht', 'zuur', 'omg', 'land'].some(k => F[k].size) || F.klimaat || F.tuin || F.eigen

function tekenFilters() {
  const groep = (titel, k, opties) => el('fieldset', {}, el('legend', {}, titel), opties.map(o =>
    el('label', {}, el('input', { type: 'checkbox', checked: F[k].has(o), onchange: e => { e.target.checked ? F[k].add(o) : F[k].delete(o); toonHits() } }), o)))
  const los = (k, t) => el('label', {}, el('input', { type: 'checkbox', checked: F[k], onchange: e => { F[k] = e.target.checked; toonHits() } }), t)
  $('#filters').replaceChildren(
    groep('Soort', 'type', B.types),
    groep('Groeiplaats', 'licht', ['zon', 'halfschaduw', 'schaduw']),
    el('fieldset', {}, el('legend', {}, 'Klimaat'), [[0, 'Alles'], [5, 'Winterhard tot −23 °C'], [6, 'Winterhard tot −18 °C'], [7, 'Winterhard tot −12 °C'], [99, 'Vorstgevoelig']].map(([v, t]) =>
      el('label', {}, el('input', { type: 'radio', name: 'klimaat', checked: F.klimaat === v, onchange: () => { F.klimaat = v; toonHits() } }), t))),
    groep('Grondsoort', 'grond', ['zand', 'leem', 'klei', 'veen']),
    groep('Vochtigheid', 'vocht', ['droog', 'normaal', 'vochtig', 'nat']),
    groep('Zuurgraad', 'zuur', ['zuur', 'neutraal', 'kalkrijk']),
    groep('Omgeving', 'omg', ['tuin', 'stad en straat', 'pot en terras', 'kust', 'bos en bosrand', 'water en oever', 'berm en natuurgebied', 'rotstuin en dak']),
    groep('In het wild in', 'land', ['Nederland', 'België']),
    el('fieldset', {}, el('legend', {}, 'Overig'), los('tuin', 'Alleen gangbare tuinplanten'), los('eigen', 'Alleen eigen planten'), los('onbekend', 'Ook als gegevens ontbreken')))
}
let onlineTimer, onlineNr = 0, onlineHits = [], onlineStand = ''
const openWeb = u => window.runtime ? window.runtime.BrowserOpenURL(u) : window.open(u, '_blank', 'noopener')
const google = naam => openWeb('https://www.google.com/search?q=' + encodeURIComponent(naam + ' plant'))
function toonHits(houd) {
  if (!houd) { max = 100; onlineHits = []; onlineStand = '' }
  const q = $('#zoek').value.trim(), gevonden = zoek(q), r = gevonden.filter(past)
  $('#aantalgevonden').textContent = r.length.toLocaleString('nl-NL') + (r.length === 1 ? ' plant' : ' planten')
  $('#wisfilters').hidden = !actief()
  const rij = p => el('div', { className: 'hit' + (gekozen === p ? ' aan' : ''), tabIndex: 0, onclick: () => toonDetail(p), onkeydown: e => { if (e.key === 'Enter' && e.target === e.currentTarget) toonDetail(p) } },
    miniVak(p), el('div', {}, el('b', {}, p.ned || p.wet), p.ned ? [' ', el('i', {}, p.wet)] : null,
      el('small', {}, p.bron === 'online' ? el('span', { className: 'nieuw' }, 'Nog niet in de app') : null, [p.type, (p.licht || []).join(', '), p.hoogte && p.hoogte + ' cm', p.fam].filter(Boolean).join(' · ') || (p.bron === 'online' ? '' : 'Nog geen gegevens'))),
    p.bron === 'online' ? el('button', { onclick: e => { e.stopPropagation(); toonDetail(p) } }, 'Bekijken')
      : el('button', { title: 'Aan de lijst toevoegen', onclick: e => { e.stopPropagation(); voegToe(p) } }, 'Toevoegen'))
  // Alleen online zoeken als de naam zelf weinig oplevert, niet als een filter alles wegfiltert.
  const online = norm(q).length > 2 && gevonden.length < 15
  const h = $('#hits'), top = h.scrollTop
  h.replaceChildren(...r.slice(0, max).map(rij))
  if (r.length > max) h.append(el('div', { className: 'leeg' }, el('button', { onclick: () => { max += 200; toonHits(true) } }, 'Meer tonen')))
  if (!r.length && gevonden.length) h.append(el('div', { className: 'leeg' }, 'Geen planten met deze filters. Wis een filter, of zet "Ook als gegevens ontbreken" aan.'))
  else if (!r.length && q) h.append(el('div', { className: 'leeg' }, el('b', {}, `"${q}" zit nog niet in de app.`)))
  if (online) {
    h.append(el('div', { className: 'hits-kop' }, onlineHits.length ? 'Online gevonden' : onlineStand || 'Online zoeken…'), ...onlineHits.map(rij),
      el('div', { className: 'leeg knoppen' }, el('button', { onclick: () => google(q) }, 'Zoek op Google'), el('button', { onclick: () => bewerk(null) }, 'Zelf toevoegen')))
  }
  volgMinis()
  if (houd) h.scrollTop = top
  if (houd) return
  clearTimeout(onlineTimer)
  const nr = ++onlineNr
  if (online) onlineTimer = setTimeout(async () => {
    let stand = 'Online niets anders gevonden', o = []
    try { o = await vindOnline(q) } catch (e) { stand = 'Online zoeken lukte niet: ' + e }
    if (nr === onlineNr) { onlineHits = o; onlineStand = stand; toonHits(true) }
  }, 450)
}
const vindOnline = async q => {
  let r = [], fout
  try { r = await api.ZoekOnline(q) } catch (e) { fout = e }
  if (r.length < 3) try { for (const p of await zoekWikipedia(q)) if (!r.some(x => x.wet === p.wet)) r.push(p) } catch (e) { fout ||= e }
  if (!r.length && fout) throw fout
  return verrijk(r)
}
const verrijk = r => r.filter(p => !opNaam.has(p.wet.toLowerCase())).map(p => {
  // Soorten uit hetzelfde geslacht zijn meestal van hetzelfde type.
  const g = p.wet.split(' ')[0] + ' ', z = lib.find(x => x.wet.startsWith(g))
  return z ? { ...p, type: z.type, fam: p.fam || z.fam } : p
})
async function zoekOnline(q) { try { return await vindOnline(q) } catch { return [] } }

/* ---------- plantinformatie ---------- */
const link = (url, t) => el('a', { href: url, onclick: e => { if (window.runtime) { e.preventDefault(); window.runtime.BrowserOpenURL(url) } }, target: '_blank', rel: 'noopener' }, t)
async function toonDetail(p) {
  gekozen = p
  toonHits(true)
  const nieuw = p.bron === 'online' && !opNaam.has(p.wet.toLowerCase())
  const foto = el('figure', {}, el('div', { className: 'geenfoto' }, 'Foto laden…'))
  const tekst = el('div')
  const vak = el('input', { value: laatsteVak() }), maat = el('input', { value: p.maat || '', placeholder: 'bijv. P9 of C2' }), aantal = el('input', { inputMode: 'numeric' })
  const voeg = () => { voegToe(p, { vak: vak.value.trim(), maat: maat.value.trim(), aantal: Math.round(getal(aantal.value)) }); aantal.value = '' }
  const rijen = [['Soort', p.type], ['Familie', p.fam], ['Andere namen', p.syn], ['Hoogte', p.hoogte && p.hoogte + ' cm'], ['Bloeitijd', p.bloei], ['Bloeikleur', p.kleur],
    ['Groeiplaats', (p.licht || []).join(', ')], ['Klimaat', p.zone ? klimaat(p.zone) : ''], ['Grondsoort', (p.grond || []).join(', ')], ['Vochtigheid', (p.vocht || []).join(', ')],
    ['Zuurgraad', (p.zuur || []).join(', ')], ['Omgeving', (p.omg || []).join(', ')], ['In het wild', p.inheems || p.belgie ? 'in ' + [p.inheems && 'Nederland', p.belgie && 'België'].filter(Boolean).join(' en ') + ' (inheems of verwilderd)' : ''],
    ['Plantafstand', p.dichtheid ? `ongeveer ${afst(p.dichtheid)} cm (${nl(p.dichtheid)} per m²)` : ''], ['Notitie', p.info]].filter(r => r[1])
  $('#detail').replaceChildren(el('h2', {}, p.ned || p.wet), el('div', { className: 'wet' }, p.wet),
    nieuw ? el('div', { className: 'nietinapp' }, el('b', {}, 'Deze plant zit nog niet in de app.'), ' Voeg hem toe en vul zelf aan wat je weet.', el('div', { className: 'knoppen' }, el('button', { className: 'hoofd', onclick: () => bewerk(p) }, 'Toevoegen aan de app'), el('button', { onclick: () => google(p.wet) }, 'Zoek op Google'))) : '',
    el('div', { className: 'plantblad' }, foto, el('div', {},
    el('form', { className: 'toevoeg', onsubmit: e => { e.preventDefault(); voeg() } }, el('label', {}, 'Plantvak', vak), el('label', {}, 'Maat', maat), el('label', {}, 'Aantal', aantal), el('button', { className: nieuw ? '' : 'hoofd' }, nieuw ? 'Op de lijst' : 'Toevoegen')),
    rijen.length ? el('dl', {}, rijen.flatMap(([a, b]) => [el('dt', {}, a), el('dd', {}, b)])) : el('p', { className: 'uitleg' }, 'Van deze plant zijn nog geen kenmerken bekend. Je kunt ze zelf aanvullen.'),
    p.bron === 'wild' ? el('p', { className: 'uitleg' }, 'Groeiplaats, vochtigheid, zuurgraad en omgeving zijn afgeleid van de Europese indicatiewaarden (EIVE).') : '',
    tekst,
    el('div', { className: 'knoppen' }, nieuw ? '' : el('button', { onclick: () => bewerk(p) }, 'Gegevens aanvullen of verbeteren'), nieuw ? '' : el('button', { onclick: () => google(p.wet) }, 'Zoek op Google'),
      p.bron === 'eigen' && !nieuw && el('button', { onclick: () => wis(p) }, B.planten.some(x => x.wet.toLowerCase() === p.wet.toLowerCase()) ? 'Oorspronkelijke gegevens terugzetten' : 'Eigen plant verwijderen')))))
  $('#detail').scrollTop = 0
  const geen = t => foto.replaceChildren(el('div', { className: 'geenfoto' }, el('div', {}, 'Geen foto: ' + t, el('br'), el('button', { className: 'tekst', onclick: () => toonDetail(p) }, 'Opnieuw proberen'))))
  const nog = () => gekozen === p && foto.isConnected
  await slaap(250) // wie snel doorklikt, haalt niet voor elke plant iets op
  let f
  try { f = await haalFoto(p.wet, nog, s => foto.firstChild.textContent = `Foto komt zo, nog ongeveer ${s} seconden…`) } catch (e) { if (nog()) geen(e); return }
  if (!nog()) return
  miniUitFoto(p.wet, f)
  if (f.data) foto.replaceChildren(el('button', { type: 'button', className: 'fotovak', title: 'Foto groot bekijken', onclick: () => toonGroot(p, f) }, el('img', { src: f.data, alt: 'Foto van ' + (p.ned || p.wet) }), el('span', {}, 'Vergroten')), el('figcaption', {}, f.soort ? 'De foto toont de soort, niet deze cultivar. ' : '', `Foto: ${f.maker}, ${f.licentie}, `, link(f.pagina, 'Wikimedia Commons')))
  else if (f.fout) geen(f.fout)
  else foto.replaceChildren(el('div', { className: 'geenfoto' }, 'Geen vrij te gebruiken foto gevonden'))
  if (f.tekst) tekst.replaceChildren(el('p', {}, f.tekst.length > 900 ? f.tekst.slice(0, 900) + '…' : f.tekst), el('p', { className: 'uitleg' }, 'Bron: ', link(f.tekstUrl, f.taal === 'nl' ? 'Wikipedia' : 'Wikipedia (Engels)'), ', CC BY-SA'))
}
// De foto zo groot als het venster toelaat. Eerst de bewaarde foto, met internet daarna een scherpere.
async function toonGroot(p, f) {
  const d = $('#groot'), img = el('img', { src: f.data, alt: 'Foto van ' + (p.ned || p.wet) })
  const pas = () => {
    if (!img.naturalWidth) return
    const s = Math.min((innerWidth - 80) / img.naturalWidth, (innerHeight - 170) / img.naturalHeight) / schaal
    img.style.width = Math.floor(img.naturalWidth * s) + 'px'
    img.style.height = Math.floor(img.naturalHeight * s) + 'px'
  }
  let scherp = ''
  img.onload = pas
  addEventListener('resize', pas)
  d.onclose = () => { removeEventListener('resize', pas); d.replaceChildren(); if (scherp) URL.revokeObjectURL(scherp) }
  d.onclick = e => { if (e.target === d || e.target === img) d.close() }
  d.replaceChildren(
    el('div', { className: 'grootkop' }, el('div', {}, el('b', {}, p.ned || p.wet), p.ned ? el('i', {}, p.wet) : ''), el('button', { onclick: () => d.close() }, 'Sluiten')),
    img,
    el('p', { className: 'uitleg' }, f.soort ? 'De foto toont de soort, niet deze cultivar. ' : '', `Foto: ${f.maker}, ${f.licentie}, `, link(f.pagina, 'Wikimedia Commons')))
  d.showModal()
  pas()
  const url = await haalGroot(f.pagina, () => d.open && img.isConnected)
  if (!url) return
  if (!img.isConnected) return URL.revokeObjectURL(url)
  scherp = url
  img.src = url
}
const klimaat = z => z <= 5 ? 'zeer winterhard, tot ongeveer −23 °C of kouder' : z === 6 ? 'winterhard tot ongeveer −18 °C' : z === 7 ? 'winterhard tot ongeveer −12 °C' : z === 8 ? 'matig winterhard, tot ongeveer −7 °C' : 'niet winterhard'
const afst = d => Math.round(100 / Math.sqrt(d))
function laatsteVak() { const p = L.planten.at(-1); return p ? p.vak : '' }

function bewerk(p) {
  const nieuw = !p || p.bron === 'online'
  const n = { ...(p || { wet: $('#zoek').value.trim() }) }
  const t = (k, l, o = {}) => el('label', o, l, el('input', { value: n[k] || '', oninput: e => n[k] = e.target.value.trim() }))
  const g = (k, l) => el('label', {}, l, el('input', { value: nl(n[k]), inputMode: 'decimal', oninput: e => n[k] = getal(e.target.value) }))
  const kies = (k, l, os) => el('fieldset', {}, el('legend', {}, l), el('div', { className: 'keuze' }, os.map(o => el('label', {}, el('input', { type: 'checkbox', checked: (n[k] || []).includes(o), onchange: e => { const s = new Set(n[k]); e.target.checked ? s.add(o) : s.delete(o); n[k] = os.filter(x => s.has(x)) } }), o))))
  const naam = t('wet', 'Wetenschappelijke naam')
  if (!nieuw) naam.querySelector('input').readOnly = true
  dialoog(nieuw ? 'Plant toevoegen aan de app' : 'Gegevens aanvullen', [
    el('div', { className: 'form' }, naam, t('ned', 'Nederlandse naam'),
      el('label', {}, 'Soort', el('select', { onchange: e => n.type = e.target.value }, ['', ...B.types].map(o => el('option', { value: o, selected: o === (n.type || '') }, o)))),
      t('hoogte', 'Hoogte (cm)'), t('bloei', 'Bloeitijd'), t('kleur', 'Bloeikleur'), t('maat', 'Gebruikelijke maat'), g('dichtheid', 'Aantal per m²'), g('prijs', 'Prijs per stuk (€)'),
      el('label', {}, 'Klimaat', el('select', { onchange: e => n.zone = +e.target.value }, [[0, 'onbekend'], ...[5, 6, 7, 8, 9].map(z => [z, klimaat(z)])].map(([v, l]) => el('option', { value: v, selected: v === Math.min(9, n.zone && Math.max(5, n.zone) || 0) }, l)))),
      t('info', 'Notitie', { className: 'vol' })),
    kies('licht', 'Groeiplaats', ['zon', 'halfschaduw', 'schaduw']), kies('grond', 'Grondsoort', ['zand', 'leem', 'klei', 'veen']), kies('vocht', 'Vochtigheid', ['droog', 'normaal', 'vochtig', 'nat']),
    kies('zuur', 'Zuurgraad', ['zuur', 'neutraal', 'kalkrijk']), kies('omg', 'Omgeving', ['tuin', 'stad en straat', 'pot en terras', 'kust', 'bos en bosrand', 'water en oever', 'berm en natuurgebied', 'rotstuin en dak'])],
  'Bewaren', async () => { const s = schoon(n); if (nieuw && opNaam.has((s.wet || '').toLowerCase())) throw 'Deze plant staat al in de databank. Zoek hem op en kies "Gegevens aanvullen of verbeteren".'; B.eigen = await api.BewaarSoort(s); bouwLib(); toonHits(); if (nieuw) meld('De plant zit nu in de app'); toonDetail(opNaam.get((s.wet || s.ned).toLowerCase())) })
}
const schoon = p => Object.fromEntries(Object.entries(p).filter(([k]) => k[0] !== '_'))
async function wis(p) {
  try { B.eigen = await api.WisSoort(p.wet) } catch (e) { return meld(e) }
  bouwLib(); gekozen = null
  const q = opNaam.get(p.wet.toLowerCase())
  if (q) toonDetail(q); else { toonHits(); legeDetail() }
}
function legeDetail() { $('#detail').replaceChildren(el('div', { className: 'leeg' }, 'Kies een plant om de foto en alle gegevens te zien.')) }

/* ---------- automatisch aanvullen ---------- */
let acIn = null, acKies, acLijst = [], acIdx = 0, acNr = 0, acTimer
function aanvullen(inp, kies) {
  const sluit = () => { if (acIn === inp) { $('#aanvul').hidden = true; acIn = null; M.keuze.clear() } acNr++; clearTimeout(acTimer) }
  const toon = () => {
    const a = $('#aanvul'), r = inp.getBoundingClientRect()
    if (!acLijst.length) return sluit()
    acIn = inp; acKies = kies
    a.replaceChildren(...acLijst.map((p, i) => el('div', { role: 'option', 'aria-selected': i === acIdx, onmousedown: e => { e.preventDefault(); sluit(); kies(p) } },
      miniVak(p), el('span', {}, p.ned || p.wet, p.ned ? [' ', el('i', {}, p.wet)] : null, p.bron === 'online' ? el('span', { className: 'online' }, ' nog niet in de app') : null))))
    a.hidden = false
    M.keuze = new Set(acLijst.map(p => p.wet)); miniStraks()
    const Z = schaal, w = Math.max(Math.min(r.width, 560 * Z), 340 * Z), onder = innerHeight - r.bottom
    a.style.width = w / Z + 'px'
    a.style.left = Math.min(r.left, innerWidth - w - 8) / Z + 'px'
    a.style.maxHeight = Math.min(340, (Math.max(onder, r.top) - 14) / Z) + 'px'
    if (onder > 220 || onder > r.top) { a.style.top = (r.bottom + 3) / Z + 'px'; a.style.bottom = '' } else { a.style.bottom = (innerHeight - r.top + 3) / Z + 'px'; a.style.top = '' }
  }
  inp.addEventListener('input', () => {
    const q = inp.value, nr = ++acNr
    clearTimeout(acTimer)
    acIdx = inp.dataset.vrij ? -1 : 0
    acLijst = norm(q) ? zoek(q).slice(0, 12) : []
    toon()
    if (norm(q).length > 2 && acLijst.length < 8) acTimer = setTimeout(async () => {
      const o = await zoekOnline(q)
      if (nr === acNr && document.activeElement === inp && o.length) { acLijst = [...acLijst, ...o].slice(0, 16); toon() }
    }, 400)
  })
  inp.addEventListener('keydown', e => {
    if (acIn !== inp) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); e.stopImmediatePropagation()
      acIdx = (acIdx + (e.key === 'ArrowDown' ? 1 : -1) + acLijst.length) % acLijst.length
      ;[...$('#aanvul').children].forEach((d, i) => { d.setAttribute('aria-selected', i === acIdx); if (i === acIdx) d.scrollIntoView({ block: 'nearest' }) })
    } else if (e.key === 'Enter' && acIdx >= 0) { e.preventDefault(); e.stopImmediatePropagation(); const p = acLijst[acIdx]; sluit(); kies(p) }
    else if (e.key === 'Escape') { e.preventDefault(); sluit() }
  })
  inp.addEventListener('blur', sluit)
}

/* ---------- lijst ---------- */
const leegPlant = () => ({ vak: '', code: '', wet: '', ned: '', type: '', maat: '', opp: 0, afstand: 0, dichtheid: 0, aantal: 0, hoogte: '', bloei: '', kleur: '', standplaats: '', prijs: 0, opmerking: '' })
function vul(r, p) {
  Object.assign(r, { wet: p.wet, ned: p.ned || '', type: p.type || '', hoogte: p.hoogte || '', bloei: p.bloei || '', kleur: p.kleur || '', standplaats: (p.licht || []).join(', ') })
  if (p.dichtheid) { r.dichtheid = p.dichtheid; r.afstand = afst(p.dichtheid) } else { r.dichtheid = 0; r.afstand = 0 }
  if (p.maat && !r.maat) r.maat = p.maat
  if (p.prijs && !r.prijs) r.prijs = p.prijs
  reken(r)
  return r
}
// Afrondingsruis (10 × 0,7 = 7,000000001) mag geen extra plant opleveren.
function reken(r) { if (r.opp && r.dichtheid) r.aantal = Math.ceil(r.opp * r.dichtheid - 1e-6) }
function voegToe(p, extra = {}) {
  const r = { ...leegPlant(), vak: laatsteVak(), ...extra }
  vul(r, p)
  L.planten.push(r)
  veranderd(); tekenTabel()
  if (!$('#p-lijst').hidden) focusCel(L.planten.length - 1, 'maat')
  else meld((p.ned || p.wet) + ' toegevoegd aan de lijst', 'Ongedaan maken', () => { L.planten.splice(L.planten.indexOf(r), 1); veranderd(); tekenTabel() })
}
const kols = () => B.kolommen.filter(k => L.kolommen.includes(k.id))
const breedte = { vak: 78, code: 75, wet: 235, ned: 150, type: 130, maat: 92, afstand: 108, dichtheid: 82, opp: 72, aantal: 70, prijs: 82, totaal: 98, hoogte: 100, bloei: 100, kleur: 115, standplaats: 150, opmerking: 120 }
let sorteer = {}
function tekenTabel() {
  const ks = kols()
  $('#tabel thead').replaceChildren(el('tr', {}, ks.map(k => el('th', { className: k.soort === 'tekst' ? '' : 'r', style: `min-width:${breedte[k.id]}px` }, el('button', { title: 'Sorteren', onclick: () => sort(k) }, k.titel))), el('th', {})))
  $('#tabel tbody').replaceChildren(...L.planten.map((r, i) => maakRij(r, i, ks)))
  $('#tabel').hidden = !L.planten.length
  $('#leeg').replaceChildren(L.planten.length ? '' : el('div', { className: 'leeg' }, 'De lijst is nog leeg. Typ hierboven een plantnaam, of zoek met filters bij ', el('button', { className: 'tekst', onclick: () => tab('zoek') }, 'Planten zoeken'), '.'))
  totalen()
}
function maakRij(r, i, ks) {
  const tr = el('tr')
  const cel = {}
  const ververs = beh => { for (const k in cel) if (k !== beh) cel[k]() }
  for (const k of ks) {
    if (k.id === 'totaal') { const o = el('output'); cel.totaal = () => o.textContent = euro(cent(r.aantal * r.prijs)); cel.totaal(); tr.append(el('td', { className: 'r' }, o)); continue }
    if (k.id === 'type') { const s = el('select', { 'aria-label': k.titel, onchange: e => { r.type = e.target.value; veranderd() } }); cel.type = () => s.replaceChildren(...[...new Set(['', ...B.types, r.type])].map(o => el('option', { value: o, selected: o === r.type }, o))); cel.type(); s.dataset.k = 'type'; tr.append(el('td', {}, s)); continue }
    const num = k.soort !== 'tekst'
    const inp = el('input', { 'aria-label': k.titel, inputMode: num ? 'decimal' : 'text', spellcheck: false })
    inp.dataset.k = k.id
    cel[k.id] = () => inp.value = num ? (k.soort === 'geld' ? nl(r[k.id], 2) : nl(r[k.id])) : r[k.id]
    cel[k.id]()
    if (k.id === 'wet' || k.id === 'ned') { inp.dataset.vrij = 1; aanvullen(inp, p => { vul(r, p); veranderd(); ververs(); totalen() }) }
    inp.addEventListener('input', () => {
      let v = num ? getal(inp.value) : inp.value
      if (k.id === 'aantal') v = Math.round(v)
      r[k.id] = v
      if (k.id === 'afstand') r.dichtheid = v ? Math.round(1e6 / (v * v)) / 100 : 0
      if (k.id === 'dichtheid') r.afstand = v ? afst(v) : 0
      if (['afstand', 'dichtheid', 'opp'].includes(k.id)) reken(r)
      if (num) ververs(k.id)
      veranderd(); totalen()
    })
    if (num) inp.addEventListener('change', cel[k.id])
    inp.addEventListener('focus', () => inp.select())
    inp.addEventListener('keydown', e => {
      const nu = L.planten.indexOf(r)
      if (e.key === 'Enter') { e.preventDefault(); if (nu === L.planten.length - 1) nieuweRij(k.id); else focusCel(nu + 1, k.id) }
      else if (e.key === 'ArrowDown') { e.preventDefault(); focusCel(nu + 1, k.id) }
      else if (e.key === 'ArrowUp') { e.preventDefault(); focusCel(nu - 1, k.id) }
    })
    tr.append(el('td', { className: (num ? 'r ' : '') + k.id }, inp))
  }
  tr.append(el('td', { className: 'rij' },
    el('button', { title: 'Foto en gegevens tonen', onclick: () => { const p = opNaam.get(r.wet.trim().toLowerCase()) || { wet: r.wet || r.ned, ned: r.ned, bron: 'online' }; if (!p.wet) return meld('Vul eerst een naam in'); tab('zoek'); toonDetail(p) } }, 'Info'),
    el('button', { title: 'Regel kopiëren', onclick: () => { L.planten.splice(L.planten.indexOf(r) + 1, 0, { ...r }); veranderd(); tekenTabel() } }, 'Kopie'),
    el('button', { title: 'Regel verwijderen', onclick: () => { const j = L.planten.indexOf(r); L.planten.splice(j, 1); veranderd(); tekenTabel(); meld('Regel verwijderd', 'Ongedaan maken', () => { L.planten.splice(j, 0, r); veranderd(); tekenTabel() }) } }, 'Wis')))
  return tr
}
function focusCel(i, k) { const c = $('#tabel tbody').children[i]?.querySelector(`[data-k="${k}"]`) || $('#tabel tbody').children[i]?.querySelector('input'); c?.focus(); c?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }
function nieuweRij(k = 'wet') { L.planten.push({ ...leegPlant(), vak: laatsteVak() }); veranderd(); tekenTabel(); focusCel(L.planten.length - 1, k) }
function totalen() {
  const som = f => cent(L.planten.reduce((s, r) => s + (f(r) || 0), 0))
  const w = { opp: nl(som(r => r.opp)), aantal: som(r => r.aantal).toLocaleString('nl-NL'), totaal: euro(som(r => cent(r.aantal * r.prijs))) }
  let label = false
  $('#tabel tfoot').replaceChildren(el('tr', {}, kols().map(k => { const t = k.id in w ? w[k.id] : label ? '' : (label = true, 'Totaal'); return el('td', { className: k.soort === 'tekst' ? '' : 'r' }, t) }), el('td', {})))
  $('#teller').textContent = L.planten.length || ''
}
function sort(k) {
  sorteer = { id: k.id, om: sorteer.id === k.id && !sorteer.om }
  const v = r => k.id === 'totaal' ? r.aantal * r.prijs : r[k.id]
  L.planten.sort((a, b) => { const x = v(a), y = v(b); if (!x !== !y) return x ? -1 : 1; const c = typeof x === 'number' ? x - y : x.localeCompare(y, 'nl', { numeric: true }); return sorteer.om ? -c : c })
  veranderd(); tekenTabel()
}

/* ---------- bestand ---------- */
let bewaarTimer
const bewaarConcept = async () => { clearTimeout(bewaarTimer); bewaarTimer = null; if (oefenen) return; return api.Bewaar({ lijst: L, pad, gewijzigd }).catch(() => {}) }
function veranderd() { gewijzigd = true; titel(); clearTimeout(bewaarTimer); bewaarTimer = setTimeout(bewaarConcept, 250) }
function titel() { $('#bestand').textContent = (pad ? pad.split(/[\\/]/).pop() : 'Nog niet opgeslagen') + (gewijzigd && pad ? ' (gewijzigd)' : '') }
function nieuweLijst() {
  const i = B.instel
  return { versie: 1, naam: '', opdrachtgever: '', locatie: '', opsteller: i.opsteller, datum: B.vandaag, notities: '', bedrijf: i.bedrijf, contact: i.contact, logo: i.logo, kolommen: B.kolommen.filter(k => !k.uit).map(k => k.id), planten: [] }
}
function laad(l, p, g) {
  L = { ...nieuweLijst(), ...l }
  L.kolommen ||= B.kolommen.filter(k => !k.uit).map(k => k.id)
  L.planten = (L.planten || []).map(r => ({ ...leegPlant(), ...r }))
  pad = p; gewijzigd = g
  document.querySelectorAll('[data-p]').forEach(i => i.value = L[i.dataset.p] || '')
  titel(); tekenTabel(); bewaarConcept()
}
async function opslaan(als) {
  try {
    const p = await api.Opslaan(L, als ? '' : pad)
    if (!p) return false
    pad = p; gewijzigd = false; titel(); bewaarConcept(); meld('Opgeslagen')
    return true
  } catch (e) { meld('Opslaan mislukt: ' + e); return false }
}
function eerstBewaren(verder) {
  if (!gewijzigd || (!L.planten.length && !L.naam)) return verder()
  dialoog('Wijzigingen opslaan?', [el('p', {}, 'De huidige lijst heeft wijzigingen die nog niet zijn opgeslagen.')], 'Opslaan', async () => { if (!await opslaan()) throw ''; await verder() },
    el('button', { type: 'button', onclick: () => { $('#dlg').close(); verder() } }, 'Niet opslaan'))
}
async function openen() { try { const b = await api.Openen(); if (b.lijst) { laad(b.lijst, b.pad, false); tab('lijst') } } catch (e) { meld(String(e)) } }

/* ---------- vensters ---------- */
function dialoog(kop, inhoud, ok, doe, extra) {
  const d = $('#dlg'), fout = el('p', { className: 'fout', role: 'alert' })
  const knop = el('button', { className: 'hoofd' }, ok)
  d.replaceChildren(el('form', { onsubmit: async e => {
    e.preventDefault(); fout.textContent = ''; knop.disabled = true
    try { if (await doe() !== false) d.close() } catch (x) { fout.textContent = String(x) } finally { knop.disabled = false }
  } }, el('h3', {}, kop), inhoud, fout, el('div', { className: 'knoppen' }, knop, extra, el('button', { type: 'button', onclick: () => d.close() }, 'Annuleren'))))
  if (!d.open) d.showModal()
}
function kolomKeuze(kies) { return el('div', { className: 'keuze' }, B.kolommen.map(k => el('label', {}, el('input', { type: 'checkbox', checked: kies.has(k.id), onchange: e => e.target.checked ? kies.add(k.id) : kies.delete(k.id) }), k.titel))) }
function kolomDialoog() {
  const s = new Set(L.kolommen)
  dialoog('Kolommen in de lijst', [kolomKeuze(s), el('p', { className: 'uitleg' }, 'Een verborgen kolom houdt zijn gegevens.')], 'Toepassen', () => { if (!s.size) throw 'Kies minstens één kolom.'; L.kolommen = B.kolommen.map(k => k.id).filter(k => s.has(k)); veranderd(); tekenTabel() })
}
const O = { formaat: 'pdf', indeling: 'lijst', fotos: false }
function exportDialoog() {
  if (!L.planten.some(r => r.wet || r.ned)) return meld('Voeg eerst planten toe aan de lijst')
  const s = new Set(L.kolommen)
  const foto = el('label', { className: 'regel' }, el('input', { type: 'checkbox', checked: O.fotos, onchange: e => O.fotos = e.target.checked }), 'Fotobladen toevoegen (internet nodig voor nieuwe foto\'s)')
  const voortgang = el('p', { className: 'uitleg', role: 'status' })
  const kolvak = el('fieldset', {}, el('legend', {}, 'Kolommen'), kolomKeuze(s))
  const werk = () => { foto.hidden = O.formaat !== 'pdf'; kolvak.hidden = O.indeling === 'bestel' }
  const radio = (k, os) => el('div', { className: 'keuze' }, os.map(([v, t]) => el('label', {}, el('input', { type: 'radio', name: k, checked: O[k] === v, onchange: () => { O[k] = v; werk() } }), t)))
  dialoog('Exporteren', [
    el('fieldset', {}, el('legend', {}, 'Formaat'), radio('formaat', [['pdf', 'PDF'], ['xlsx', 'Excel'], ['docx', 'Word'], ['csv', 'CSV'], ['dxf', 'DXF (tekenprogramma)']])),
    el('fieldset', {}, el('legend', {}, 'Indeling'), radio('indeling', [['lijst', 'Volledige lijst'], ['vak', 'Per plantvak'], ['type', 'Per soort'], ['bestel', 'Bestellijst (gelijke planten opgeteld)']])),
    kolvak, foto, voortgang], 'Exporteren', async () => {
    if (O.fotos && O.formaat === 'pdf') {
      const namen = [...new Set(L.planten.map(r => r.wet.trim()).filter(Boolean))], open = () => $('#dlg').open
      let i = 0, mis = 0
      for (const n of namen) {
        const stand = `Foto's ophalen: ${++i} van ${namen.length}`
        voortgang.textContent = stand
        try { await haalFoto(n, open, s => voortgang.textContent = `${stand}, nog ongeveer ${s} seconden wachten`) } catch (e) { if (!open()) return false; mis++ }
      }
      voortgang.textContent = mis ? `${mis} foto's konden niet worden opgehaald en blijven weg.` : ''
    }
    const p = await api.Exporteren(L, { ...O, kolommen: [...s] })
    if (!p) return false
    oefenExport = true
    meld('Opgeslagen als ' + p.split(/[\\/]/).pop(), 'Openen', () => api.OpenExport().catch(e => meld(String(e))))
  })
  werk()
}
function instelDialoog() {
  const i = { ...B.instel, bedrijf: L.bedrijf || B.instel.bedrijf, contact: L.contact || B.instel.contact, logo: L.logo || B.instel.logo }
  const beeld = el('img', { id: 'logobeeld', alt: 'Logo', src: i.logo || '', hidden: !i.logo })
  const weg = el('button', { type: 'button', hidden: !i.logo, onclick: () => { i.logo = ''; beeld.hidden = weg.hidden = true } }, 'Logo weghalen')
  const best = el('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async e => { try { i.logo = await leesLogo(e.target.files[0]); beeld.src = i.logo; beeld.hidden = weg.hidden = false } catch { meld('Deze afbeelding kan niet worden gelezen') } } })
  const map = el('span', {}, i.kopieMap)
  const t = (k, l) => el('label', {}, l, el('input', { value: i[k] || '', oninput: e => i[k] = e.target.value }))
  dialoog('Instellingen', [
    el('div', { className: 'form' }, t('bedrijf', 'Bedrijfsnaam'), t('opsteller', 'Opgesteld door'), el('div', { className: 'vol' }, t('contact', 'Contactgegevens'))),
    el('fieldset', {}, el('legend', {}, 'Tekstgrootte'), el('div', { className: 'keuze' }, [[1, 'Gewoon'], [1.15, 'Groot'], [1.3, 'Extra groot']].map(([v, l]) => el('label', {}, el('input', { type: 'radio', name: 'schaal', checked: (i.schaal || 1) === v, onchange: () => i.schaal = v }), l)))),
    el('fieldset', {}, el('legend', {}, 'Zoeklijst'), el('div', { className: 'keuze' }, el('label', {}, el('input', { type: 'checkbox', checked: !i.geenMini, onchange: e => i.geenMini = !e.target.checked }), 'Kleine foto voor de plantnaam'))),
    el('fieldset', {}, el('legend', {}, 'Logo'), beeld, el('div', { className: 'knoppen', style: 'margin-top:4px' }, el('button', { type: 'button', onclick: () => best.click() }, 'Logo kiezen'), weg, best)),
    el('p', { className: 'uitleg' }, 'Naam, contactgegevens en logo komen boven aan elke PDF, Word- en Excel-lijst. Laat ze leeg voor eigen gebruik.'),
    el('fieldset', {}, el('legend', {}, 'Reservekopieën'), el('div', { className: 'uitleg' }, 'Bij elke keer opslaan komt er een kopie in: ', map), el('div', { className: 'knoppen', style: 'margin-top:4px' },
      el('button', { type: 'button', onclick: async () => { try { const n = await api.KiesKopieMap(); i.kopieMap = B.instel.kopieMap = map.textContent = n.kopieMap } catch (e) { meld(String(e)) } } }, 'Andere map kiezen'),
      el('button', { type: 'button', onclick: () => api.OpenKopieMap().catch(e => meld(String(e))) }, 'Map openen'))),
    el('p', { className: 'uitleg' }, 'Plantgegevens: EIVE 1.0 (Dengler e.a. 2023), Nederlands Soortenregister (Naturalis) en GBIF, alle CC BY 4.0, en Belgian Species List (Belgian Biodiversity Platform, 2011), plus eigen richtwaarden voor tuinplanten. Foto\'s: Wikimedia Commons, licentie per foto vermeld.')],
  'Bewaren', async () => { await api.BewaarInstellingen(i); B.instel = i; zetSchaal(i.schaal); toonHits(true); Object.assign(L, { bedrijf: i.bedrijf, contact: i.contact, logo: i.logo }); if (!L.opsteller) { L.opsteller = i.opsteller; $('[data-p=opsteller]').value = i.opsteller } veranderd() })
}
function overDialoog() {
  const d = $('#dlg')
  d.replaceChildren(el('div', { className: 'over' }, el('h3', {}, 'Beplantingslijst'), el('p', {}, 'Versie ' + B.versie),
    el('p', {}, 'Gemaakt door'), el('img', { src: 'logo.svg', className: 'makerlogo', alt: B.maker }), el('p', {}, 'Dit programma is gratis en vrij te gebruiken.'),
    B.koffie ? [el('p', {}, 'Vind je het handig? Dan kun je de maker trakteren op een kop koffie.'), el('button', { type: 'button', className: 'koffie', onclick: () => openWeb(B.koffie) }, '☕ Buy me a coffee')] : null,
    el('div', { className: 'knoppen' }, el('button', { type: 'button', onclick: () => d.close() }, 'Sluiten'))))
  if (!d.open) d.showModal()
}
// Verkleint het logo en maakt er een PNG van, zodat elk exportformaat het aankan.
async function leesLogo(f) {
  const u = URL.createObjectURL(f), im = new Image()
  im.src = u
  await im.decode()
  const w = im.naturalWidth || 600, h = im.naturalHeight || 300, s = Math.min(1, 900 / Math.max(w, h))
  const c = el('canvas', { width: Math.round(w * s), height: Math.round(h * s) })
  c.getContext('2d').drawImage(im, 0, 0, c.width, c.height)
  URL.revokeObjectURL(u)
  return c.toDataURL('image/png')
}
let meldTimer
function meld(t, knop, doe) {
  const m = $('#melding')
  m.replaceChildren(el('span', {}, t), knop ? el('button', { onclick: () => { m.className = ''; doe() } }, knop) : '')
  m.className = 'aan'
  clearTimeout(meldTimer); meldTimer = setTimeout(() => m.className = '', knop ? 8000 : 4000)
}
function tab(n) {
  for (const t of ['zoek', 'lijst']) { $('#p-' + t).hidden = t !== n; $('#tab-' + t).setAttribute('aria-selected', t === n) }
  $(n === 'zoek' ? '#zoek' : '#snel').focus()
}

/* ---------- start ---------- */
async function start() {
  B = await api.Start()
  zetSchaal(B.instel.schaal)
  bouwLib()
  const c = B.concept
  laad(c ? c.lijst : nieuweLijst(), c ? c.pad : '', c ? c.gewijzigd : false)
  tekenFilters(); toonHits(); legeDetail()
  $('#tab-zoek').onclick = () => tab('zoek'); $('#tab-lijst').onclick = () => tab('lijst')
  $('#zoek').addEventListener('input', () => toonHits())
  aanvullen($('#zoek'), p => { $('#zoek').value = p.ned || p.wet; toonHits(); toonDetail(p) })
  aanvullen($('#snel'), p => { $('#snel').value = ''; voegToe(p) })
  $('#wisfilters').onclick = () => { for (const k in F) F[k] instanceof Set ? F[k].clear() : F[k] = k === 'klimaat' ? 0 : false; tekenFilters(); toonHits() }
  $('#eigenplant').onclick = () => bewerk(null)
  $('#legerij').onclick = () => nieuweRij()
  $('#kolommen').onclick = kolomDialoog
  $('#nieuw').onclick = () => eerstBewaren(() => { laad(nieuweLijst(), '', false); tab('lijst') })
  $('#open').onclick = () => eerstBewaren(openen)
  $('#bewaar').onclick = () => opslaan(); $('#bewaarals').onclick = () => opslaan(true)
  $('#export').onclick = exportDialoog; $('#instel').onclick = instelDialoog; $('#over').onclick = overDialoog; $('#uitleg').onclick = () => uitlegKeuze(false)
  document.querySelectorAll('[data-p]').forEach(i => i.addEventListener('input', () => { L[i.dataset.p] = i.value; veranderd() }))
  addEventListener('keydown', e => { if (oefenen && (e.ctrlKey || e.metaKey) && 'so'.includes(e.key.toLowerCase())) return e.preventDefault(); if ((e.ctrlKey || e.metaKey) && !$('#dlg').open) { const k = e.key.toLowerCase(); if (k === 's') { e.preventDefault(); opslaan() } else if (k === 'o') { e.preventDefault(); eerstBewaren(openen) } else if (k === 'f') { e.preventDefault(); $('#p-zoek').hidden ? $('#snel').focus() : $('#zoek').focus() } } })
  addEventListener('beforeunload', () => { if (bewaarTimer) bewaarConcept() })
  $('#zoek').disabled = false
  $('#zoek').placeholder = 'Typ een plantnaam, Nederlands of Latijn'
  tab('zoek')
  if (!B.instel.gezien) uitlegKeuze(true)
}
start().catch(e => meld('Starten mislukt: ' + e))
