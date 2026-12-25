const { chromium } = require('/opt/node-tools/node_modules/playwright'), fs = require('fs'), { spawn } = require('child_process')
const zoom = process.argv[2] || '1', P = zoom === '1' ? '8101' : '8102', uit = '/tmp/t/tour' + P; fs.rmSync(uit, { recursive: true, force: true }); fs.mkdirSync(uit)
const s = spawn('/tmp/dev', [uit], { cwd: process.env.HOME + '/app', env: { ...process.env, HOME: uit, POORT: P } })
const ok = (c, n) => { console.log((c ? 'ok   ' : 'FOUT ') + n) }
;(async () => {
  await new Promise(r => setTimeout(r, 600))
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), p = await b.newPage({ viewport: { width: 1366, height: 700 } })
  p.setDefaultTimeout(6000); p.on('pageerror', e => ok(false, 'pageerror ' + e))
  await p.goto('http://127.0.0.1:' + P + '/'); await p.waitForSelector('text=Welkom'); await p.screenshot({ path: uit + '/w.png' }); await p.click('text=Nu niet')
  if (zoom !== '1') { await p.click('#instel'); await p.getByLabel('Extra groot').check(); await p.click('#dlg button.hoofd') }
  await p.click('#tab-lijst'); await p.fill('[data-p=naam]', 'Echte lijst'); await p.fill('#snel', 'hosta'); await p.keyboard.press('Enter'); await p.waitForTimeout(500)
  const concept = () => fs.readFileSync(uit + '/data/concept.json', 'utf8'), voor = concept()
  const kop = () => p.textContent('#uitleghost h3'), wacht = k => p.waitForFunction(k => document.querySelector('#uitleghost h3')?.textContent === k, k)
  const foto = n => p.screenshot({ path: `${uit}/s${n}.png` }), volg = () => p.click('#uitleghost .hoofd')
  const binnen = async () => { await p.waitForTimeout(200); const r = await p.evaluate(() => { const k = document.querySelector('#uitleghost .kaart').getBoundingClientRect(), av = document.querySelector('#aanvul'), d = (av.hidden ? document.querySelector('#uitleghost .rand') : av).getBoundingClientRect(); return [k.left >= 0 && k.top >= 0 && k.right <= innerWidth && k.bottom <= innerHeight, d.width && k.left < d.right && k.right > d.left && k.top < d.bottom && k.bottom > d.top] }); if (!r[0] || r[1]) ok(false, 'kaart buiten beeld of over het doel: ' + await kop() + ' ' + r) }
  // ronde 1: alles zelf doen, met echte muis en toetsen
  await p.click('#uitleg'); await p.click('text=Alles, van begin tot eind')
  await wacht('Een plant zoeken'); await binnen(); await foto(1); await p.click('#zoek'); await p.keyboard.type('lavendel', { delay: 40 })
  await wacht('De plant kiezen'); await binnen(); await foto(2); ok(await p.isVisible('#aanvul'), 'lijstje blijft open'); await p.click('#aanvul div >> nth=0')
  await wacht('Alles over de plant'); await binnen(); await foto(3); await volg()
  await wacht('Het aantal invullen'); await binnen(); await p.click('#detail form label:nth-child(3) input'); await p.keyboard.type('10', { delay: 60 })
  await wacht('Op de lijst zetten'); await binnen(); await p.click('#detail form button')
  await wacht('Zoeken zonder naam'); await binnen(); await foto(4); await p.getByLabel('schaduw', { exact: true }).click()
  await wacht('De gevonden planten'); await binnen(); await volg(); await wacht('Weer alles zien'); await binnen(); await p.click('#wisfilters')
  await wacht('Staat een plant er niet bij?'); await binnen(); await volg(); await wacht('Naar je lijst'); await binnen(); await p.click('#tab-lijst'); await wacht('Een naam geven'); await binnen(); await p.click('[data-p=naam]', { clickCount: 3 }); await p.keyboard.type('Voortuin')
  await wacht('Snel een plant erbij'); await p.click('#snel'); await p.keyboard.type('beuk'); await p.waitForTimeout(200); await binnen(); await foto(5); await p.click('#aanvul div >> nth=0')
  await wacht('Aantal aanpassen'); await binnen(); await p.click('tbody tr:last-child [data-k=aantal]'); await p.keyboard.type('3')
  await wacht('Laat het programma rekenen'); await binnen(); await foto(6); await volg(); await wacht('Een plant weghalen'); await binnen(); await volg()
  await wacht('Een bestand maken'); await binnen(); await p.click('#export'); await wacht('Kies een soort bestand'); await binnen(); await foto(7)
  await p.keyboard.press('Escape'); await p.waitForTimeout(500); ok(await p.isVisible('#dlg[open]') && (await kop()) === 'Kies een soort bestand', 'venster komt terug na Escape')
  await volg(); await wacht('Kies hoe de lijst eruitziet'); await binnen(); await volg(); await wacht('Het bestand maken'); await binnen(); await foto(8); await p.click('#dlg form button.hoofd')
  await wacht('Zo maak je een bestand'); await foto(9); ok(fs.existsSync(uit + '/Voortuin.pdf'), 'oefenexport gemaakt'); await volg()
  ok(concept() === voor, 'eigen concept onaangeroerd tijdens de uitleg')
  for (const k of ['Je lijst bewaren', 'Later verdergaan', 'Opnieuw beginnen', 'Deze uitleg terugvinden']) { await wacht(k); await binnen(); await volg() }
  const terug = async n => { await p.waitForSelector('#uitleghost', { state: 'detached' }); await p.waitForTimeout(400); ok((await p.inputValue('[data-p=naam]')) === 'Echte lijst' && (await p.locator('tbody tr').count()) === 1 && JSON.parse(concept()).lijst.naam === 'Echte lijst', 'eigen lijst terug na ' + n) }
  await terug('zelf doen'); await foto(10)
  // ronde 2: alles laten voordoen
  await p.click('#uitleg'); await p.click('text=Alles, van begin tot eind'); await p.waitForSelector('#uitleghost .kaart'); let n = 0
  while (await p.locator('#uitleghost').count() && n++ < 40) { await binnen(); await p.click('#uitleghost .kaart .knoppen button >> nth=0'); await p.waitForTimeout(150) }
  ok(n === 24, 'voordoen: ' + n + ' stappen'); await terug('voordoen')
  // los hoofdstuk, vorige, stoppen
  for (const h of ['De lijst invullen', 'Printen of versturen (exporteren)']) { await p.click('#uitleg'); await p.click('text=' + h); await p.waitForSelector('#uitleghost .kaart'); await p.waitForTimeout(300); await binnen(); await p.click('#uitleghost .knoppen button >> nth=0'); await p.waitForTimeout(400); await p.click('text=Vorige'); await p.waitForTimeout(500); ok((await p.textContent('.voortgang')).startsWith('Stap 1'), h + ': vorige'); await p.click('text=Stoppen'); await terug(h) }
  await p.reload(); await p.waitForTimeout(700); ok(!(await p.isVisible('text=Welkom')), 'welkom maar één keer')
  await b.close(); s.kill()
})().catch(e => { console.log('FOUT', e.message.slice(0, 500)); s.kill(); process.exit(1) })
