/**
 * Memory check: uses the real app over and over (switch between page kinds, run control board
 * commands, create and delete pages with blocks, open and close tabs, delete and restore a page's
 * content) and measures after each round, with garbage collection forced. Anything that keeps
 * growing round after round is a leak.
 *
 *   npm run build && node scripts/memory-check.cjs [rounds]      (Linux: prefix with xvfb-run -a)
 *
 * Needs Playwright (npx playwright install chromium not required: it drives Electron).
 * Exits with code 1 if editors, page elements or event listeners grow, or the page heap grows
 * more than 0.5 MB per round after the first rounds.
 */
const { _electron: electron } = require('playwright')
const fs = require('fs'); const os = require('os'); const path = require('path')
const ROOT = path.join(__dirname, '..')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const ROUNDS = Number(process.argv[2] || 6)
;(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pn-memory-'))
  const app = await electron.launch({ executablePath: require('electron'), args: [ROOT, '--no-sandbox', '--js-flags=--expose-gc'], env: { ...process.env, PREMIUMNOTE_DATA_DIR: dir } })
  const win = await app.firstWindow(); await win.waitForSelector('.notion-editor')
  win.on('pageerror', (e) => console.log('PAGEERROR', e.message))
  win.on('dialog', (d) => d.accept())
  const cdp = await win.context().newCDPSession(win)
  await cdp.send('Performance.enable')
  const measure = async (label) => {
    for (let i = 0; i < 3; i++) { await win.evaluate(() => window.gc && window.gc()); await sleep(300) }
    await cdp.send('HeapProfiler.collectGarbage').catch(() => {})
    const { metrics } = await cdp.send('Performance.getMetrics')
    const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]))
    const main = await app.evaluate(() => ({ rss: process.memoryUsage().rss, heap: process.memoryUsage().heapUsed }))
    // Count live objects by prototype (CDP queryObjects) — destroyed editors/views must not stay.
    const count = async (expr) => {
      const proto = await cdp.send('Runtime.evaluate', { expression: expr, objectGroup: 'mem' })
      if (!proto.result.objectId) return -1
      const q = await cdp.send('Runtime.queryObjects', { prototypeObjectId: proto.result.objectId, objectGroup: 'mem' })
      const len = await cdp.send('Runtime.callFunctionOn', { objectId: q.objects.objectId, functionDeclaration: 'function () { return this.length }', returnByValue: true })
      // Release what the query holds (it would keep every object it found alive).
      await cdp.send('Runtime.releaseObjectGroup', { objectGroup: 'mem' })
      return len.result.value
    }
    const editors = await count("Object.getPrototypeOf(document.querySelector('.ProseMirror').editor)")
    const views = await count("Object.getPrototypeOf(document.querySelector('.ProseMirror').editor.view)")
    const divs = await count('HTMLDivElement.prototype')
    const liveDivs = await win.evaluate(() => document.querySelectorAll('div').length + [...document.querySelectorAll('iframe')].length * 0)
    const canvases = await count('HTMLCanvasElement.prototype')
    const liveCanvases = await win.evaluate(() => document.querySelectorAll('canvas').length)
    for (let i = 0; i < 2; i++) { await win.evaluate(() => window.gc && window.gc()); await sleep(200) }
    const { metrics: m2 } = await cdp.send('Performance.getMetrics')
    Object.assign(m, Object.fromEntries(m2.map((x) => [x.name, x.value])))
    const row = { label, editors, views, detachedDivs: divs - liveDivs, detachedCanvases: canvases - liveCanvases, heapMB: +(m.JSHeapUsedSize / 1048576).toFixed(1), nodes: m.Nodes, listeners: m.JSEventListeners, docs: m.Documents, frames: m.Frames, mainHeapMB: +(main.heap / 1048576).toFixed(1) }
    console.log(JSON.stringify(row))
    return row
  }
  const newPage = async (title) => { await win.getByText('New page', { exact: true }).first().click(); await sleep(500); await win.keyboard.type(title); await win.keyboard.press('Enter'); await sleep(200) }
  // A heavy page: every kind of block
  await newPage('Heavy page')
  await win.evaluate(() => {
    const ed = document.querySelector('.ProseMirror').editor
    ed.chain().focus('end').insertContent([
      { type: 'mermaid', attrs: { code: 'graph TD; A-->B; B-->C; C-->A' } },
      { type: 'codeBlock', attrs: { language: 'typescript' }, content: [{ type: 'text', text: 'const a: number = 1\nfunction f() { return a }' }] },
      { type: 'markdown', attrs: { source: '# Title\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n```js\nlet x = 1\n```' } },
      { type: 'equation', attrs: { source: 'E=mc^2' } },
      { type: 'controlBoard', attrs: { title: 'Board', trusted: true, buttons: [{ id: 'a', label: 'Echo', command: 'for i in 1 2 3 4 5; do echo line $i; done' }, { id: 'b', label: 'Hi', command: 'echo hi' }] } },
      { type: 'terminalBlock', attrs: { command: 'echo terminal', trusted: true } },
      { type: 'paragraph', content: [{ type: 'text', text: 'end' }] },
    ]).run()
  })
  await sleep(1500)
  await win.keyboard.press('Control+End'); await win.keyboard.type('/drawing'); await sleep(300); await win.keyboard.press('Enter'); await sleep(2500); await win.keyboard.press('Escape')
  await win.getByText('New whiteboard', { exact: true }).click(); await sleep(3000)
  await win.getByText('New presentation', { exact: true }).click(); await sleep(2500); await win.keyboard.press('Escape'); await sleep(500)
  await win.getByText('New web page', { exact: true }).click(); await sleep(2000)
  const open = async (name) => { await win.locator('[role=treeitem]').filter({ hasText: name }).first().click(); await sleep(1500) }
  const rows = []
  rows.push(await measure('baseline'))
  for (let r = 1; r <= ROUNDS; r++) {
    // 1) switch between all page kinds
    for (const name of ['Heavy page', 'Untitled', 'Getting Started', 'Heavy page']) await open(name).catch(() => {})
    // 2) run board buttons + terminal
    await open('Heavy page')
    await win.locator('[data-board-button="a"]').click().catch(() => {}); await win.locator('[data-board-button="b"]').click().catch(() => {}); await sleep(800)
    // 3) create a page with blocks, then delete it
    await newPage(`Temp ${r}`)
    await win.evaluate(() => { const ed = document.querySelector('.ProseMirror').editor; ed.chain().focus('end').insertContent([{ type: 'mermaid', attrs: { code: 'graph LR; X-->Y' } }, { type: 'chart' }, { type: 'paragraph', content: [{ type: 'text', text: 'temp '.repeat(200) }] }]).run() })
    await sleep(1200)
    await win.evaluate(async () => { const s = window.__store?.getState?.() })
    const tmp = win.locator('[role=treeitem]').filter({ hasText: `Temp ${r}` }).first()
    await tmp.hover(); await tmp.getByRole('button', { name: 'More actions' }).click(); await sleep(300)
    await win.getByText('Delete', { exact: true }).first().click(); await sleep(800)
    // 4) open 3 tabs then close them
    for (let t = 0; t < 3; t++) { await win.keyboard.press('Control+t').catch(() => {}); await sleep(200) }
    for (let t = 0; t < 3; t++) { await win.keyboard.press('Control+w').catch(() => {}); await sleep(200) }
    // 5) delete blocks on the heavy page and undo
    await open('Heavy page')
    await win.keyboard.press('Control+a'); await win.keyboard.press('Delete'); await sleep(400); await win.keyboard.press('Control+z'); await sleep(1200)
    await open('Getting Started')
    rows.push(await measure(`round ${r}`))
  }
  const first = rows[1], last = rows[rows.length - 1]
  console.log('editors/views first→last:', first.editors, first.views, '→', last.editors, last.views, ' detached divs', first.detachedDivs, '→', last.detachedDivs, ' detached canvases', first.detachedCanvases, '→', last.detachedCanvases)
  console.log('growth per round (after round 1):', JSON.stringify({ heapMB: +((last.heapMB - first.heapMB) / (rows.length - 2)).toFixed(2), nodes: Math.round((last.nodes - first.nodes) / (rows.length - 2)), listeners: Math.round((last.listeners - first.listeners) / (rows.length - 2)), docs: (last.docs - first.docs) / (rows.length - 2), frames: (last.frames - first.frames) / (rows.length - 2), mainHeapMB: +((last.mainHeapMB - first.mainHeapMB) / (rows.length - 2)).toFixed(2) }))
  await app.close()
  fs.rmSync(dir, { recursive: true, force: true })
  // Judge from round 3 on (the first rounds fill caches and load code once).
  const from = rows[Math.min(3, rows.length - 1)]
  const n = rows.length - 1 - rows.indexOf(from)
  const leaks = []
  if (last.editors > from.editors || last.views > from.views) leaks.push('editors are not freed')
  if (last.nodes > from.nodes + 50) leaks.push('page elements keep growing')
  if (last.listeners > from.listeners + 20) leaks.push('event listeners keep growing')
  if (n > 0 && (last.heapMB - from.heapMB) / n > 0.5) leaks.push('page memory keeps growing')
  if (n > 0 && (last.mainHeapMB - from.mainHeapMB) / n > 0.5) leaks.push('main process memory keeps growing')
  console.log(leaks.length ? `LEAK? ${leaks.join('; ')}` : 'No memory leak found.')
  process.exit(leaks.length ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
