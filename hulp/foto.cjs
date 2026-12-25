const { chromium } = require('/opt/node-tools/node_modules/playwright'), fs = require('fs'), { spawn } = require('child_process')
const uit = '/tmp/t/fot'; fs.rmSync(uit, { recursive: true, force: true }); fs.mkdirSync(uit)
const s = spawn('/tmp/dev', [uit], { cwd: process.env.HOME + '/app', env: { ...process.env, HOME: uit, POORT: '8106' } }), ok = (c, n) => console.log((c ? 'ok   ' : 'FOUT ') + n)
;(async () => { await new Promise(r => setTimeout(r, 600)); const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), p = await b.newPage({ viewport: { width: 1366, height: 900 } }); p.setDefaultTimeout(15000); p.on('pageerror', e => ok(false, 'pageerror ' + e))
  let stand = 'ok', n = 0; const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': 'retry-after' }
  await p.route(/wiki(pedia|media)\.org/, r => { const u = new URL(r.request().url()), q = u.searchParams; n++
    if (stand === 'druk') { stand = 'ok'; return r.fulfill({ status: 429, headers: { ...cors, 'retry-after': '3' }, body: '' }) }
    if (stand === 'weg') return r.abort()
    if (u.hostname.startsWith('thumb')) return r.fulfill({ path: '/tmp/t/plant.jpg', headers: cors })
    const info = t => ({ title: 'File:' + t, index: 1, imageinfo: [{ thumburl: 'https://thumb.wikimedia.org/x.jpg', descriptionurl: 'https://commons.wikimedia.org/wiki/x', mime: 'image/jpeg', extmetadata: { Artist: { value: '<a href="#">Jan &amp; Co</a>' }, LicenseShortName: { value: 'CC BY-SA 4.0' } } }] })
    const pages = u.hostname.startsWith('commons') ? (q.get('gsrsearch') ? (q.get('gsrsearch').includes('Limelight') ? [info('Hydrangea paniculata Limelight 01.jpg')] : []) : [info('soort.jpg')]) : [{ title: q.get('titles') || 'x', extract: 'De plant is mooi.', fullurl: 'https://nl.wikipedia.org/wiki/x', pageimage: 'soort.jpg' }]
    r.fulfill({ json: { query: { pages } }, headers: cors }) })
  const klaar = t => p.waitForFunction(t => document.querySelector('#detail figure')?.textContent.includes(t), t), kies = async q => { await p.fill('#zoek', q); await p.keyboard.press('Enter') }
  await p.goto('http://127.0.0.1:8106/'); await p.waitForSelector('.hit'); await p.evaluate(() => { B.instel.geenMini = true; toonHits() }); await p.waitForTimeout(500); await p.click('text=Nu niet')
  await kies('Myosotis scorpioides'); await klaar('Jan & Co, CC BY-SA 4.0'); ok(!(await p.textContent('figcaption')).includes('niet deze cultivar'), 'foto van een soort')
  await kies('limelight'); await klaar('Jan & Co'); ok(!(await p.textContent('figcaption')).includes('niet deze cultivar'), 'foto van de cultivar zelf')
  await kies('rozanne'); await klaar('De foto toont de soort, niet deze cultivar'); ok(true, 'cultivar valt terug op de soort')
  stand = 'druk'; await kies('taxus baccata'); await klaar('nog ongeveer'); await klaar('Jan & Co'); ok(true, 'bron druk: wacht en gaat vanzelf verder')
  n = 0; stand = 'weg'; await kies('Myosotis scorpioides'); await klaar('Jan & Co'); ok(n === 0, 'eerder bekeken foto werkt zonder internet')
  await p.context().setOffline(true); await p.evaluate(() => { Object.defineProperty(navigator, 'onLine', { get: () => false }) }); await p.context().setOffline(false); await kies('hedera helix'); await klaar('Geen foto: geen verbinding'); ok(true, 'nette melding zonder internet: ' + await p.textContent('#detail figure'))
  stand = 'ok'; await p.click('text=Opnieuw proberen'); await klaar('Jan & Co'); ok(true, 'opnieuw proberen')
  await p.click('#tab-lijst'); for (const q of ['limelight', 'zomereik', 'beuk']) { await p.fill('#snel', q); await p.keyboard.press('Enter') }
  await p.click('#export'); await p.getByLabel(/Fotobladen/).check(); await p.click('#dlg button.hoofd'); await p.waitForSelector('#dlg[open]', { state: 'detached' }); ok(fs.existsSync(uit + '/Beplantingslijst.pdf'), 'pdf met fotobladen')
  await b.close(); s.kill() })().catch(e => { ok(false, e.message.slice(0, 400)); s.kill() })
