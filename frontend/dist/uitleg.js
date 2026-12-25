'use strict'
/* Interactieve uitleg: wijst één ding tegelijk aan en gaat verder zodra het gedaan is.
   Er wordt geoefend op een eigen oefenlijst; de echte lijst komt daarna ongewijzigd terug. */
let oefenen = false, oefenExport = false
const zichtbaar = e => e && e.getClientRects().length > 0
const zetTekst = (s, v) => { const i = typeof s === 'string' ? $(s) : s; i.focus(); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })) }
const metLijstje = s => () => $('#aanvul').hidden ? [$(s)] : [$(s), $('#aanvul')]
const laatsteRij = k => () => [$('#tabel tbody').lastElementChild?.querySelector(`[data-k="${k}"]`)?.parentElement]
const naarZoek = () => { sluitVenster(); if ($('#p-zoek').hidden) tab('zoek') }
const naarLijst = () => { sluitVenster(); if ($('#p-lijst').hidden) tab('lijst') }
const sluitVenster = () => { if ($('#dlg').open) $('#dlg').close() }
const naarExport = () => { naarLijst(); exportDialoog() }
const lavendel = () => lib.find(p => p.ned === 'Lavendel')
const minstensEenPlant = () => { if (!L.planten.length) { voegToe(lavendel(), { aantal: 10 }) } }
let telVooraf = 0

// Stap: doel = wat oplicht, bij = scherm klaarzetten, klaar = is het gedaan, doe = doe het voor mij, typ = wacht tot het typen stopt.
const HOOFDSTUKKEN = [
  ['zoek', 'Een plant zoeken en toevoegen', [
    { bij: naarZoek, doel: '#zoek', kop: 'Een plant zoeken', tekst: 'Klik in het witte vak en typ het woord: lavendel', typ: true, klaar: () => norm($('#zoek').value).startsWith('lavend'), doe: () => zetTekst('#zoek', 'lavendel') },
    { bij: naarZoek, doel: () => $('#aanvul').hidden ? [$('#hits .hit')] : [$('#zoek'), $('#aanvul')], kop: 'De plant kiezen', tekst: 'Het programma laat zien welke planten erop lijken. Klik op de plant die je zoekt.', begin: () => { gekozen = null }, klaar: () => !!gekozen, doe: () => { $('#aanvul').hidden = true; toonDetail(lavendel()) } },
    { bij: () => { naarZoek(); if (!gekozen) toonDetail(lavendel()) }, doel: '#detail', kop: 'Alles over de plant', tekst: 'Hier staan de foto en alle gegevens. Voor de foto is internet nodig. Klik op de foto om die groot te bekijken.' },
    { bij: () => { naarZoek(); if (!gekozen) toonDetail(lavendel()) }, doel: '#detail form label:nth-child(3)', kop: 'Het aantal invullen', tekst: 'Hoeveel wil je er hebben? Klik in het vak onder Aantal en typ: 10', typ: true, klaar: () => getal($('#detail form label:nth-child(3) input').value) > 0, doe: () => zetTekst('#detail form label:nth-child(3) input', '10') },
    { bij: () => { naarZoek(); if (!gekozen) toonDetail(lavendel()) }, doel: '#detail form button', kop: 'Op de lijst zetten', tekst: 'Klik op de groene knop Toevoegen.', begin: () => { telVooraf = L.planten.length }, klaar: () => L.planten.length > telVooraf, doe: () => $('#detail form button').click() },
    { bij: naarZoek, doel: () => [$('#filters').children[1]], kop: 'Zoeken zonder naam', tekst: 'Weet je geen naam? Kies dan links waar de plant moet groeien. Klik op: schaduw', begin: () => { $('#zoek').value = ''; $('#wisfilters').onclick() }, klaar: () => F.licht.size > 0, doe: () => $('#filters').children[1].querySelectorAll('input')[2].click() },
    { bij: naarZoek, doel: '#hits', kop: 'De gevonden planten', tekst: 'Nu zie je alleen planten die in de schaduw kunnen staan. Klik later op een plant om hem te bekijken.' },
    { bij: naarZoek, doel: '#wisfilters', kop: 'Weer alles zien', tekst: 'Klik op Filters wissen. Dan zie je weer alle planten.', klaar: () => !actief(), doe: () => $('#wisfilters').onclick() },
    { bij: naarZoek, doel: '#eigenplant', kop: 'Staat een plant er niet bij?', tekst: 'Dan zoekt het programma vanzelf verder op internet. Je kunt die plant daarna toevoegen aan de app, of hier zelf een plant invullen.' },
  ]],
  ['lijst', 'De lijst invullen', [
    { bij: sluitVenster, doel: '#tab-lijst', kop: 'Naar je lijst', tekst: 'Klik bovenaan op Mijn lijst.', begin: () => { minstensEenPlant(); tab('zoek') }, klaar: () => !$('#p-lijst').hidden, doe: () => tab('lijst') },
    { bij: naarLijst, doel: '#project .breed', kop: 'Een naam geven', tekst: 'Geef je lijst een naam, zodat je hem later terugvindt. Typ bijvoorbeeld: Voortuin', typ: true, klaar: () => L.naam.trim().length > 2 && L.naam !== 'Oefenlijst', doe: () => zetTekst('[data-p=naam]', 'Voortuin') },
    { bij: naarLijst, doel: metLijstje('#snel'), kop: 'Snel een plant erbij', tekst: 'Ook hier kun je planten toevoegen. Typ: beuk, en klik daarna op een plant in het lijstje.', begin: () => { telVooraf = L.planten.length }, klaar: () => L.planten.length > telVooraf, doe: () => { $('#aanvul').hidden = true; $('#snel').value = ''; voegToe(lib.find(p => p.wet === 'Fagus sylvatica')) } },
    { bij: () => { naarLijst(); minstensEenPlant() }, doel: laatsteRij('aantal'), kop: 'Aantal aanpassen', tekst: 'Alles in de lijst kun je zelf veranderen. Klik in het vak Aantal en typ: 3', begin: () => { L.planten.at(-1).aantal = 0; tekenTabel() }, typ: true, klaar: () => L.planten.at(-1)?.aantal > 0, doe: () => zetTekst(laatsteRij('aantal')()[0].querySelector('input'), '3') },
    { bij: () => { naarLijst(); minstensEenPlant() }, doel: laatsteRij('opp'), kop: 'Laat het programma rekenen', tekst: 'Weet je alleen hoe groot het stuk grond is? Vul dan hier de vierkante meters in. Staat er ook een plantafstand, dan rekent het programma het aantal uit.' },
    { bij: () => { naarLijst(); minstensEenPlant() }, doel: () => [$('#tabel tbody').lastElementChild?.querySelector('[title="Regel verwijderen"]')], kop: 'Een plant weghalen', tekst: 'Met Wis haal je een plant van de lijst. Per ongeluk gedaan? Klik dan onderin op Ongedaan maken.' },
  ]],
  ['export', 'Printen of versturen (exporteren)', [
    { bij: () => { sluitVenster(); if ($('#p-lijst').hidden) tab('lijst') }, begin: minstensEenPlant, eigenVenster: true, doel: '#export', kop: 'Een bestand maken', tekst: 'Wil je de lijst printen of mailen? Klik dan op Exporteren.', klaar: () => $('#dlg').open, doe: () => exportDialoog() },
    { bij: naarExport, venster: true, doel: () => [$('#dlg fieldset')], kop: 'Kies een soort bestand', tekst: 'PDF is het beste om te printen of te mailen. Kies Excel of Word als je er zelf nog in wilt werken.' },
    { bij: naarExport, venster: true, doel: () => [$('#dlg').querySelectorAll('fieldset')[1]], kop: 'Kies hoe de lijst eruitziet', tekst: 'Een bestellijst telt gelijke planten bij elkaar op. Dat is handig voor de kweker. Twijfel je? Laat het dan zo staan.' },
    { bij: naarExport, venster: true, doel: '#dlg button.hoofd', kop: 'Het bestand maken', tekst: 'Klik op de groene knop Exporteren. Windows vraagt waar het bestand moet komen. Kies bijvoorbeeld Bureaublad en klik op Opslaan. Dit is een oefenbestand, dat mag je later weggooien.', begin: () => { oefenExport = false }, klaar: () => oefenExport, doe: sluitVenster, doeTekst: 'Overslaan' },
    { bij: naarLijst, doel: null, kop: 'Zo maak je een bestand', tekst: 'Na het exporteren verschijnt onderin even de knop Openen. Daarmee bekijk je het bestand meteen. In het bestand kun je op de gewone manier printen.' },
  ]],
  ['bewaar', 'Bewaren en later verdergaan', [
    { bij: naarLijst, doel: '#bewaar', kop: 'Je lijst bewaren', tekst: 'Klik op Opslaan als je klaar bent. De eerste keer kies je zelf waar de lijst komt te staan.' },
    { bij: naarLijst, doel: '#open', kop: 'Later verdergaan', tekst: 'Met Openen haal je een bewaarde lijst weer terug.' },
    { bij: naarLijst, doel: '#nieuw', kop: 'Opnieuw beginnen', tekst: 'Met Nieuw begin je een lege lijst. Het programma vraagt eerst of je de oude wilt bewaren.' },
    { bij: naarLijst, doel: '#uitleg', kop: 'Deze uitleg terugvinden', tekst: 'Weet je iets niet meer? Klik hier op Uitleg en kies een onderwerp.' },
  ]],
]

const U = { stappen: [], i: 0, timer: null, typTijd: 0, klaarSinds: 0, bezig: false, terug: null, host: null }

function uitlegKeuze(welkom) {
  const start = ids => { sluitVenster(); startUitleg(ids) }
  const knop = (t, ids, hoofd) => el('button', { type: 'button', className: 'groot' + (hoofd ? ' hoofd' : ''), onclick: () => start(ids) }, t)
  const klaar = () => { if (!B.instel.gezien) { B.instel.gezien = true; api.BewaarInstellingen(B.instel).catch(() => {}) } }
  const d = $('#dlg')
  d.replaceChildren(el('div', { className: 'uitlegkeuze' }, el('h3', {}, welkom ? 'Welkom' : 'Uitleg'),
    el('p', {}, welkom ? 'Zal het programma stap voor stap laten zien hoe het werkt? Je mag alles gewoon proberen: we oefenen met een voorbeeldlijst.' : 'Waar wil je uitleg over? We oefenen met een voorbeeldlijst. Je eigen lijst blijft zoals hij is.'),
    knop('Alles, van begin tot eind', HOOFDSTUKKEN.map(h => h[0]), true),
    welkom ? null : HOOFDSTUKKEN.map(h => knop(h[1], [h[0]])),
    el('button', { type: 'button', className: 'groot', onclick: () => d.close() }, welkom ? 'Nu niet' : 'Sluiten')))
  klaar()
  if (!d.open) d.showModal()
}

async function startUitleg(ids) {
  if (oefenen) return
  await bewaarConcept()
  U.terug = { L, pad, gewijzigd, zoek: $('#zoek').value, lijst: !$('#p-lijst').hidden, gekozen }
  oefenen = true
  laad({ ...nieuweLijst(), naam: 'Oefenlijst' }, '', false)
  $('#wisfilters').onclick()
  U.stappen = HOOFDSTUKKEN.filter(h => ids.includes(h[0])).flatMap(h => h[2])
  U.host = el('div', { id: 'uitleghost' })
  U.host.addEventListener('mousedown', e => e.preventDefault()) // het zoekvak houdt de cursor
  addEventListener('input', typt, true)
  U.i = -1
  ga(0)
  U.timer = setInterval(tik, 120)
}
const typt = () => { U.typTijd = Date.now() }
function ga(i) {
  if (i >= U.stappen.length) return eindUitleg(true)
  U.i = i; U.klaarSinds = 0; U.bezig = false
  const s = U.stappen[i]
  // Eerst het scherm klaarzetten, dan pas de beginstand van deze stap.
  if (!s.venster || !$('#dlg').open) s.bij()
  s.begin?.()
  if (s.doel) $('#melding').className = '' // geen melding over het aangewezen deel
  tekenStap(s)
  tik()
}
function tekenStap(s) {
  const volgende = s.klaar
    ? el('button', { className: 'groot', onclick: () => { s.doe(); ga(U.i + 1) } }, s.doeTekst || 'Doe het voor mij')
    : el('button', { className: 'groot hoofd', onclick: () => ga(U.i + 1) }, U.i === U.stappen.length - 1 ? 'Klaar' : 'Volgende')
  U.kaart = el('div', { className: 'kaart', role: 'dialog', 'aria-label': 'Uitleg' },
    el('div', { className: 'voortgang' }, `Stap ${U.i + 1} van ${U.stappen.length}`), el('h3', {}, s.kop), el('p', { 'aria-live': 'polite' }, s.tekst),
    el('div', { className: 'knoppen' }, volgende, U.i ? el('button', { className: 'groot', onclick: () => ga(U.i - 1) }, 'Vorige') : null, el('button', { className: 'groot stop', onclick: () => eindUitleg(false) }, 'Stoppen')))
  U.schermen = [0, 1, 2, 3].map(() => el('div', { className: 'scherm' }))
  U.dicht = el('div', { className: 'dicht' })
  U.rand = el('div', { className: 'rand' })
  U.host.replaceChildren(...U.schermen, U.dicht, U.rand, U.kaart)
}
function doelen(s) {
  if (!s.doel) return []
  return (typeof s.doel === 'function' ? s.doel() : [$(s.doel)]).filter(zichtbaar)
}
function tik() {
  if (!oefenen) return
  const s = U.stappen[U.i]
  // Een open venster ligt boven alles; de aanwijzing moet er dus in staan.
  const ouder = $('#dlg').open ? $('#dlg') : document.body
  if (U.host.parentElement !== ouder) ouder.append(U.host)
  if (s.klaar?.()) {
    U.klaarSinds ||= Date.now()
    if (Date.now() - Math.max(U.klaarSinds, s.typ ? U.typTijd : 0) > (s.typ ? 1300 : 350)) return ga(U.i + 1)
  } else U.klaarSinds = 0
  if (s.venster && !$('#dlg').open && !s.klaar?.()) { if (!U.bezig) { U.bezig = true; s.bij(); U.bezig = false } return }
  let d = doelen(s)
  if (s.doel && !d.length) { s.bij(); d = doelen(s) }
  plaats(d, !!s.klaar)
}
let laatsteDoel = null
function plaats(d, vrij) {
  const Z = schaal, W = innerWidth, H = innerHeight
  if (d[0] && d[0] !== laatsteDoel) { laatsteDoel = d[0]; d[0].scrollIntoView({ block: 'nearest', inline: 'nearest' }) }
  const zet = (e, x, y, w, h) => Object.assign(e.style, { left: x / Z + 'px', top: y / Z + 'px', width: Math.max(0, w) / Z + 'px', height: Math.max(0, h) / Z + 'px' })
  const k = U.kaart, kr = k.getBoundingClientRect()
  U.rand.hidden = !d.length; U.dicht.hidden = !d.length || vrij
  if (!d.length) {
    zet(U.schermen[0], 0, 0, W, H); for (const i of [1, 2, 3]) zet(U.schermen[i], 0, 0, 0, 0)
    k.style.left = (W - kr.width) / 2 / Z + 'px'; k.style.top = (H - kr.height) / 2 / Z + 'px'
    return
  }
  const rs = d.map(e => e.getBoundingClientRect()), m = 6
  const l = Math.max(0, Math.min(...rs.map(r => r.left)) - m), t = Math.max(0, Math.min(...rs.map(r => r.top)) - m)
  const r = Math.min(W, Math.max(...rs.map(r => r.right)) + m), b = Math.min(H, Math.max(...rs.map(r => r.bottom)) + m)
  const [sb, sl, sr, so] = U.schermen
  zet(sb, 0, 0, W, t); zet(sl, 0, t, l, b - t); zet(sr, r, t, W - r, b - t); zet(so, 0, b, W, H - b)
  zet(U.rand, l, t, r - l, b - t); zet(U.dicht, l, t, r - l, b - t)
  // De kaart staat naast, onder of boven het aangewezen deel, waar ruimte is.
  const g = 14, klem = (v, max) => Math.max(8, Math.min(v, max - 8))
  let x, y
  if (H - b > kr.height + g) { x = l; y = b + g } else if (W - r > kr.width + g) { x = r + g; y = t } else if (l > kr.width + g) { x = l - kr.width - g; y = t } else if (t > kr.height + g) { x = l; y = t - kr.height - g } else if (rs.length > 1 && W - rs.at(-1).right > kr.width + g) { x = rs.at(-1).right + g; y = rs.at(-1).top } else { x = W; y = H }
  k.style.left = klem(x, W - kr.width) / Z + 'px'; k.style.top = klem(y, H - kr.height) / Z + 'px'
}
function eindUitleg(af) {
  clearInterval(U.timer); removeEventListener('input', typt, true)
  sluitVenster(); U.host.remove(); $('#aanvul').hidden = true
  const t = U.terug
  oefenen = false; laatsteDoel = null
  $('#snel').value = ''; $('#zoek').value = t.zoek
  laad(t.L, t.pad, t.gewijzigd)
  $('#wisfilters').onclick()
  if (t.gekozen) toonDetail(t.gekozen); else { gekozen = null; legeDetail(); toonHits() }
  tab(t.lijst ? 'lijst' : 'zoek')
  meld(af ? 'Goed gedaan! Je weet nu hoe het werkt.' : 'Uitleg gestopt. Je eigen lijst staat er weer.')
}
