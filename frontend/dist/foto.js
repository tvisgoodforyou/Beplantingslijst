'use strict'
/* Foto's en teksten van Wikipedia en Wikimedia Commons.
   De app is een webpagina in een venster en vraagt ze daarom rechtstreeks op, zoals Wikimedia voor webapps voorschrijft.
   Wat eenmaal is opgehaald, bewaart de app, zodat het ook zonder internet werkt. */
const rust = { tot: 0 }
const slaap = ms => new Promise(r => setTimeout(r, ms))
class Gestopt extends Error {}
const NU = () => true // voor zoeken tijdens het typen: niet wachten en niet herhalen
// Haalt een adres op; vraagt de bron om even te wachten, dan gebeurt dat vanzelf.
async function haal(url, opties, nog = () => true, bijWachten) {
  const direct = nog === NU
  if (direct && rust.tot > Date.now()) throw 'de fotobron is even druk'
  for (let poging = 0; ; poging++) {
    while (rust.tot > Date.now()) { bijWachten?.(Math.ceil((rust.tot - Date.now()) / 1000)); await slaap(500); if (!nog()) throw new Gestopt() }
    if (!nog()) throw new Gestopt()
    let r
    try { r = await fetch(url, opties) } catch {
      // Een browser meldt een geweigerd verzoek soms als verbroken verbinding; met internet dus nog eens proberen.
      if (direct || !navigator.onLine || poging >= 2) throw 'geen verbinding met de fotobron'
      rust.tot = Date.now() + 5000 * (poging + 1)
      continue
    }
    if (r.ok) return r
    if (r.status !== 429 && r.status !== 503) throw 'de fotobron gaf een fout (' + r.status + ')'
    if (direct || poging >= 3) throw 'de fotobron is druk, probeer het later nog eens'
    rust.tot = Date.now() + Math.min(60, Math.max(3, +r.headers.get('retry-after') || 10 * (poging + 1))) * 1000
  }
}
async function wikiRuw(site, params, nog, bijWachten) {
  const q = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', origin: '*', maxage: '86400', smaxage: '86400', ...params })
  const r = await haal(`https://${site}/w/api.php?${q}`, { headers: { 'Api-User-Agent': 'Beplantingslijst/' + B.versie } }, nog, bijWachten)
  return (await r.json()).query || {}
}
const wiki = async (...a) => ((await wikiRuw(...a)).pages || []).sort((a, b) => (a.index || 0) - (b.index || 0))
const platte = h => new DOMParser().parseFromString(h || '', 'text/html').body.textContent.replace(/\s+/g, ' ').trim()
const BEELD = { prop: 'imageinfo', iiprop: 'url|mime|extmetadata', iiurlwidth: '640' }
// Het eerste beeld met een bekende licentie; zonder licentie tonen we niets.
function kiesBeeld(paginas, goed) {
  for (const p of paginas) {
    const i = p.imageinfo?.[0], veld = n => platte(String(i.extmetadata?.[n]?.value || ''))
    if (!i || !goed(p.title.toLowerCase().replace(/_/g, ' ')) || !i.thumburl || !/^image\//.test(i.mime) || !veld('LicenseShortName')) continue
    const maker = veld('Artist') || 'onbekende maker'
    return { url: i.thumburl, maker: maker.length > 90 ? maker.slice(0, 90) + '…' : maker, licentie: veld('LicenseShortName'), pagina: i.descriptionurl }
  }
}
async function alsJPEG(blob) {
  const b = await createImageBitmap(blob), s = Math.min(1, 960 / Math.max(b.width, b.height))
  const c = el('canvas', { width: Math.round(b.width * s), height: Math.round(b.height * s) }), x = c.getContext('2d')
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.85)
}
async function haalFoto(wet, nog, bijWachten) {
  wet = wet.trim()
  const oud = await api.LeesFoto(wet)
  if (oud) return oud
  const m = wet.match(/^(.*?)\s*'(.+)'\s*$/), soort = m ? m[1] : wet, cultivar = m ? m[2] : '', geslacht = soort.replace(/^× /, '').split(' ')[0]
  const f = { data: '', maker: '', licentie: '', pagina: '', soort: false, tekst: '', tekstUrl: '', taal: '' }
  const W = (site, p) => wiki(site, p, nog, bijWachten)
  const zoekBeeld = async (term, woorden) => kiesBeeld(await W('commons.wikimedia.org', { ...BEELD, generator: 'search', gsrnamespace: '6', gsrlimit: '10', gsrsearch: term + ' filetype:bitmap' }), t => woorden.every(w => t.includes(w.toLowerCase())))
  let bestand = ''
  for (const taal of ['nl', 'en']) {
    const p = (await W(taal + '.wikipedia.org', { titles: soort, redirects: '1', prop: 'extracts|pageimages|info', exintro: '1', explaintext: '1', piprop: 'name', inprop: 'url' }))[0]
    if (!p || p.missing) continue
    if (!f.tekst && p.extract) Object.assign(f, { tekst: p.extract.trim(), tekstUrl: p.fullurl, taal })
    bestand ||= p.pageimage || ''
    if (f.tekst && bestand) break
  }
  let b = cultivar && await zoekBeeld(`"${geslacht}" "${cultivar}"`, [geslacht, cultivar])
  if (!b && bestand) { b = kiesBeeld(await W('commons.wikimedia.org', { ...BEELD, titles: 'File:' + bestand }), () => true); f.soort = !!b && !!cultivar }
  if (!b && soort.includes(' ')) { b = await zoekBeeld(`"${soort}"`, [soort]); f.soort = !!b && !!cultivar }
  if (b) {
    try { f.data = await alsJPEG(await (await haal(b.url, {}, nog, bijWachten)).blob()) } catch (e) {
      if (e instanceof Gestopt || !f.tekst) throw e
      return { ...f, fout: String(e) }
    }
    Object.assign(f, { maker: b.maker, licentie: b.licentie, pagina: b.pagina })
  }
  if (f.data || f.tekst) await api.BewaarFoto(wet, f)
  return f
}
// Een scherpere versie voor het grote venster. Lukt dat niet, dan blijft de bewaarde foto staan.
async function haalGroot(pagina, nog) {
  const titel = pagina.match(/\/wiki\/(File:[^?#]+)/)?.[1]
  if (!titel || !navigator.onLine) return ''
  try {
    const i = (await wiki('commons.wikimedia.org', { ...BEELD, iiurlwidth: '1920', titles: decodeURIComponent(titel) }, nog))[0]?.imageinfo?.[0]
    return i?.thumburl ? URL.createObjectURL(await (await haal(i.thumburl, {}, nog)).blob()) : ''
  } catch { return '' }
}
// Nederlandse namen die GBIF niet kent, staan vaak wel op Wikipedia: "De zilverbes (Elaeagnus commutata) is een heester…"
const LATIJN = /\((?:[^()]*?[ ,:])?([A-Z][a-z]+ (?:× ?)?[a-z][a-z-]+)[^()]*\)/
const PLANTWOORD = /(plant|boom|struik|heester|kruid|gras|varen|conifeer|bolgewas|cactus|familie)\b/i
async function zoekWikipedia(q) {
  const ps = await wiki('nl.wikipedia.org', { generator: 'search', gsrsearch: q + ' plant', gsrlimit: '8', prop: 'extracts', exintro: '1', explaintext: '1', exsentences: '2', exlimit: '8' }, NU)
  return ps.map(p => {
    const wet = (p.extract || '').match(LATIJN)?.[1] || (/^[A-Z][a-z]+ [a-z][a-z-]+$/.test(p.title) ? p.title : ''), ned = p.title.split(' (')[0]
    return wet && PLANTWOORD.test(p.extract || '') ? { wet, ned: ned === wet ? '' : ned, bron: 'online' } : null
  }).filter(Boolean)
}
