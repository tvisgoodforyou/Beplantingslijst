const { chromium } = require('/opt/node-tools/node_modules/playwright')
const fs = require('fs'), { spawn } = require('child_process')
const uit = '/tmp/t/uit'; fs.rmSync(uit, { recursive: true, force: true }); fs.mkdirSync(uit)
const srv = spawn('/tmp/dev', [uit], { cwd: '/root/app'.replace('/root', process.env.HOME), env: { ...process.env, HOME: uit } })
const ok = (c, n) => { console.log((c ? 'ok   ' : 'FOUT ') + n); if (!c) process.exitCode = 1 }
;(async () => {
  await new Promise(r => setTimeout(r, 600))
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' })
  const p = await b.newPage({ viewport: { width: 1360, height: 780 } })
  p.on('pageerror', e => ok(false, 'pageerror ' + e)); p.on('console', m => m.type() === 'error' && console.log('console', m.text()))
  p.setDefaultTimeout(5000)
  await p.goto('http://127.0.0.1:8099/')
  await p.click('text=Nu niet'); await p.fill('#zoek', 'pluimh')
  ok((await p.textContent('#aanvul')).includes('Limelight'), 'autoaanvullen NL')
  await p.fill('#zoek', 'limelight'); ok((await p.textContent('#aanvul')).includes('Pluimhortensia'), 'autoaanvullen cultivar')
  await p.keyboard.press('Enter'); ok((await p.textContent('#detail h2')) === 'Pluimhortensia', 'detail na enter')
  await p.waitForTimeout(3000); console.log('foto:', await p.textContent('#detail figure'))
  await p.fill('#detail form label:nth-child(1) input', 'A'); await p.fill('#detail form label:nth-child(2) input', 'C5'); await p.fill('#detail form label:nth-child(3) input', '5')
  await p.click('#detail form button'); 
  await p.screenshot({ path: '/tmp/t/1.png' })
  await p.fill('#zoek', ''); await p.keyboard.press('Escape')
  await p.getByLabel('schaduw', { exact: true }).check(); await p.getByLabel('Bodembedekker').check(); await p.getByLabel('veen').check()
  const n = await p.textContent('#aantalgevonden'); console.log('filter', n); ok(parseInt(n) > 0 && parseInt(n) < 60, 'filteren')
  await p.click('.hit >> nth=0'); await p.waitForTimeout(300); await p.screenshot({ path: '/tmp/t/2.png' })
  await p.click('#wisfilters'); ok((await p.locator('#filters input:checked').count()) === 1, 'filters gewist')
  // eigen plant
  await p.click('#eigenplant'); await p.locator('#dlg').getByLabel('Wetenschappelijke naam').fill("Testia <b>plant</b>"); await p.locator('#dlg').getByLabel('Nederlandse naam').fill('Testplant & co'); await p.screenshot({ path: '/tmp/t/3.png' })
  await p.click('#dlg button.hoofd'); await p.waitForTimeout(300); ok((await p.textContent('#detail h2')) === 'Testplant & co', 'eigen plant bewaard')
  // lijst
  await p.click('#tab-lijst')
  await p.fill('#snel', 'lavand'); await p.keyboard.press('Enter')
  const rij = p.locator('tbody tr').last(); await rij.locator('[data-k=opp]').fill('12,5'); await rij.locator('[data-k=prijs]').fill('2,45'); await rij.locator('[data-k=maat]').fill('P9')
  ok((await rij.locator('[data-k=aantal]').inputValue()) === '88', 'aantal = 12,5 x 7 naar boven')
  ok((await rij.locator('output').textContent()) === '€ 215,60', 'totaalprijs'); 
  await rij.locator('[data-k=afstand]').fill('50'); ok((await rij.locator('[data-k=dichtheid]').inputValue()) === '4' && (await rij.locator('[data-k=aantal]').inputValue()) === '50', 'plantafstand rekent door')
  for (const [q, vak, opp, pr] of [['Testplant', 'B', '3', '1'], ['lavand', 'B', '4', '2,45'], ['vrouwenm', '10', '6', '1,9'], ['Karl Foe', '2', '20', '3,25'], ['zomereik', '2', '', '125']]) {
    await p.fill('#snel', q); await p.keyboard.press('Enter'); const r = p.locator('tbody tr').last()
    await r.locator('[data-k=vak]').fill(vak); if (opp) await r.locator('[data-k=opp]').fill(opp); else await r.locator('[data-k=aantal]').fill('2'); await r.locator('[data-k=prijs]').fill(pr); await r.locator('[data-k=maat]').fill('P9') }
  await p.fill('[data-p=naam]', 'Tuin De Linde / fase 1'); await p.fill('[data-p=opdrachtgever]', 'Fam. Jansen'); await p.fill('[data-p=locatie]', 'Utrecht')
  // wissen en terug
  const v = await p.locator('tbody tr').count(); await p.click('tbody tr:last-child [title="Regel verwijderen"]'); await p.click('#melding button'); ok((await p.locator('tbody tr').count()) === v, 'ongedaan maken')
  // instellingen + logo
  await p.click('#instel'); await p.getByLabel('Bedrijfsnaam').fill('Groenbureau Test'); await p.getByLabel('Contactgegevens').fill('Dorpsstraat 1, Utrecht')
  await p.setInputFiles('#dlg input[type=file]', '/tmp/t/logo.svg'); await p.waitForSelector('#logobeeld:visible'); await p.screenshot({ path: '/tmp/t/4.png' }); await p.click('#dlg button.hoofd'); await p.waitForTimeout(300)
  await p.waitForTimeout(400); await p.screenshot({ path: '/tmp/t/5.png' })
  for (const [f, i] of [['PDF', 'Volledige lijst'], ['PDF', 'Per plantvak'], ['Excel', 'Volledige lijst'], ['Excel', 'Per plantvak'], ['Word', 'Per soort'], ['CSV', 'Bestellijst (gelijke planten opgeteld)'], ['PDF', 'Bestellijst (gelijke planten opgeteld)'], ['DXF (tekenprogramma)', 'Volledige lijst']]) {
    await p.click('#export'); await p.getByLabel(f, { exact: true }).check(); await p.getByLabel(i, { exact: true }).check()
    if (f === 'Excel') await p.screenshot({ path: '/tmp/t/6.png' })
    await p.click('#dlg button.hoofd'); await p.waitForSelector('#dlg[open]', { state: 'detached' }) }
  await p.keyboard.press('Control+s'); await p.waitForTimeout(300); ok(fs.existsSync(uit + '/test.beplanting'), 'opgeslagen')
  await p.fill('[data-p=locatie]', 'Zeist'); await p.waitForTimeout(500); await p.reload(); await p.waitForTimeout(400); await p.click('#tab-lijst')
  ok((await p.inputValue('[data-p=locatie]')) === 'Zeist' && (await p.locator('tbody tr').count()) === v, 'concept hersteld na herstart')
  await p.click('#nieuw'); await p.click('text=Niet opslaan'); ok((await p.locator('tbody tr').count()) === 0, 'nieuw'); await p.click('#open'); await p.waitForTimeout(300); ok((await p.inputValue('[data-p=locatie]')) === 'Utrecht', 'openen')
  await b.close(); srv.kill()
  const k = uit + '/Documents/Beplantingslijst reservekopieën'; ok(fs.readdirSync(k).some(x => /^test 2.*beplanting$/.test(x)), 'reservekopie')
  console.log(fs.readdirSync(uit))
})().catch(e => { console.log('FOUT', e.message.slice(0, 600)); srv.kill(); process.exit(1) })
