const { chromium } = require('/opt/node-tools/node_modules/playwright'), fs = require('fs'), { spawn } = require('child_process')
const uit = '/tmp/t/min'; fs.rmSync(uit, { recursive: true, force: true }); fs.mkdirSync(uit)
const s = spawn('/tmp/dev', [uit], { cwd: process.env.HOME + '/app', env: { ...process.env, HOME: uit, POORT: '8109' } }), ok = (c, n) => console.log((c ? 'ok   ' : 'FOUT ') + n)
;(async () => { await new Promise(r => setTimeout(r, 600)); const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), p = await b.newPage({ viewport: { width: 1366, height: 800 } }); p.setDefaultTimeout(9000); p.on('pageerror', e => ok(false, 'pageerror ' + e))
  let stand = 'ok', api = 0, img = 0, maxTitels = 0; const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
  await p.route(/wiki(pedia|media)\.org|gbif/, r => { const u = new URL(r.request().url()), q = u.searchParams
    if (u.hostname.includes('gbif')) return r.abort()
    if (stand === 'druk') { api++; return r.fulfill({ status: 429, headers: { ...cors, 'retry-after': '20' }, body: '' }) }
    if (u.hostname.startsWith('thumb')) { img++; return r.fulfill({ path: '/tmp/t/' + (u.pathname.length % 2 ? 'staand' : 'liggend') + '.jpg', headers: cors }) }
    api++; const t = (q.get('titles') || '').split('|'); maxTitels = Math.max(maxTitels, t.length)
    if (u.hostname.startsWith('commons')) return r.fulfill({ headers: cors, json: { query: { pages: t.map(x => ({ title: x, imageinfo: [{ thumburl: 'https://thumb.wikimedia.org/' + encodeURIComponent(x), descriptionurl: 'https://commons.wikimedia.org/wiki/x', mime: 'image/jpeg', extmetadata: { Artist: { value: 'Jan' }, LicenseShortName: { value: 'CC0' } } }] })) } } })
    const nl = u.hostname.startsWith('nl') // Mentha spicata: doorverwijzing; Abelia alleen op de Engelse Wikipedia
    r.fulfill({ headers: cors, json: { query: { redirects: t.includes('Mentha spicata') ? [{ from: 'Mentha spicata', to: 'Aarmunt' }] : [], pages: t.map(x => x === 'Mentha spicata' ? 'Aarmunt' : x).map(x => nl && x.startsWith('Abelia') ? { title: x } : x.startsWith('Achillea') ? { title: x, missing: true } : { title: x, extract: 'Tekst.', fullurl: 'https://nl.wikipedia.org/x', pageimage: x.replace(/ /g, '_') + '.jpg' }) } } }) })
  const stil = async () => { let v = -1; for (let i = 0; i < 40 && v !== img + api; i++) { v = img + api; await p.waitForTimeout(700) } }
  const gevuld = sel => p.evaluate(sel => { const a = [...document.querySelectorAll(sel)].filter(v => { const r = v.getBoundingClientRect(); return r.height && r.top < innerHeight && r.bottom > 0 }); return [a.filter(v => v.querySelector('img')).length, a.length] }, sel)
  await p.goto('http://127.0.0.1:8109/'); await p.click('text=Nu niet'); await stil()
  let g = await gevuld('#hits .mini'); ok(g[0] > 5 && g[1] - g[0] <= 3, `zichtbare rijen gevuld ${g}`); ok(api <= 6 && img <= 30, `zuinig: ${api} opvragingen, ${img} foto's, ${maxTitels} namen per keer`)
  const m = w => p.evaluate(w => { const v = [...document.querySelectorAll('#hits .mini')].find(v => v.dataset.wet.startsWith(w)); return v && [!!v.querySelector('img'), v.title] }, w)
  ok((await m('Mentha spicata'))[0], 'doorverwijzing gevolgd'); ok((await m('Abelia'))[0], 'terugval op Engels'); ok((await m('Mentha'))[1] === 'Foto: Jan, CC0, Wikimedia Commons', 'maker bij aanwijzen'); await p.screenshot({ path: uit + '/1.png' })
  await p.fill('#zoek', 'hortensia'); await p.dispatchEvent('#zoek', 'input'); await p.waitForSelector('#aanvul .online').catch(() => {}); await stil(); g = await gevuld('#aanvul .mini'); ok(g[0] > 5, `aanvullijst ${g}`); await p.screenshot({ path: uit + '/2.png' })
  await p.keyboard.press('Escape'); await p.fill('#zoek', ''); await p.dispatchEvent('#zoek', 'input'); await stil()
  const voor = [api, img]; await p.reload(); await p.waitForSelector('#hits .mini img'); await p.waitForTimeout(500); ok(img === voor[1], 'na herstart uit de bewaarde foto\'s'); await stil()
  stand = 'druk'; const a0 = api; await p.evaluate(() => { document.querySelector('#hits').scrollTop = 3000 }); await p.waitForTimeout(2500); ok(api - a0 === 1, `drukke bron: ${api - a0} poging en dan rust`); ok(await p.evaluate(() => rust.tot < Date.now()), 'geopende plant hoeft niet te wachten')
  stand = 'ok'; await p.evaluate(() => { M.pauze = 0; miniStraks(0) }); await stil(); g = await gevuld('#hits .mini'); ok(g[0] > 5, `daarna alsnog gevuld ${g}`)
  await p.click('#instel'); await p.getByLabel('Kleine foto voor de plantnaam').uncheck(); await p.screenshot({ path: uit + '/3.png' }); await p.click('#dlg button.hoofd'); await p.waitForTimeout(300); ok(await p.locator('.mini').count() === 0, 'uit te zetten'); const u0 = api + img; await p.reload(); await p.waitForSelector('.hit'); await p.waitForTimeout(900); ok(await p.locator('.mini').count() === 0 && api + img === u0, 'blijft uit, niets opgevraagd')
  await p.click('#instel'); await p.getByLabel('Kleine foto voor de plantnaam').check(); await p.getByLabel('Extra groot').check(); await p.screenshot({ path: uit + '/4.png' }); await p.click('#dlg button.hoofd'); await stil(); ok(await p.locator('#hits .mini img').count() > 3, 'weer aan te zetten'); await p.screenshot({ path: uit + '/5.png' })
  await b.close(); s.kill() })().catch(e => { ok(false, e.message.slice(0, 400)); s.kill() })
