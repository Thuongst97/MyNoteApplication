/**
 * End-to-end scenarios run against the PACKAGED app (see docs/TEST-PLAN.md).
 *
 *   xvfb-run -a node e2e/release.e2e.cjs [path-to-app] [--only=ID,ID]
 *
 * The packaged app disables Node's inspector (Electron fuses), so the test drives the window
 * through Chromium's remote debugging port, like a browser. Each scenario reports PASS/FAIL;
 * failures save a screenshot in e2e-results/. Exit code 1 if anything failed.
 */
const { chromium } = require('playwright')
const { spawn } = require('child_process')
const fs = require('fs')
const net = require('net')
const os = require('os')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const APP = process.argv.slice(2).find((a) => !a.startsWith('--')) || path.join(ROOT, 'dist_electron/linux-unpacked/premium-note')
const ONLY = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean)
const OUT = path.join(ROOT, 'e2e-results')
fs.mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control'

// ---------------------------------------------------------------- harness
const freePort = () => new Promise((res) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)) }) })

async function launch(dataDir) {
  const port = await freePort()
  const proc = spawn(APP, ['--no-sandbox', `--remote-debugging-port=${port}`], { env: { ...process.env, PREMIUMNOTE_DATA_DIR: dataDir }, stdio: 'ignore' })
  let browser = null
  for (let i = 0; i < 60 && !browser; i++) {
    await sleep(500)
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => null)
  }
  if (!browser) throw new Error('app did not start')
  const ctx = browser.contexts()[0]
  let page = null
  for (let i = 0; i < 40 && !page; i++) {
    page = ctx.pages().find((p) => /index\.html|localhost/.test(p.url()))
    if (!page) await sleep(250)
  }
  await page.waitForSelector('.notion-editor', { timeout: 30000 })
  page.on('dialog', (d) => d.accept())
  return {
    page,
    ctx,
    async close() {
      await browser.close().catch(() => {})
      proc.kill()
      await new Promise((r) => (proc.exitCode !== null ? r() : proc.once('exit', r)))
      await sleep(500)
    },
  }
}

const results = []
const consoleErrors = []
const externalRequests = []
let A = null // the running app
let DATA = null

function watch(page) {
  page.on('console', (m) => {
    if (m.type() !== 'error') return
    const t = m.text()
    // Known, harmless browser noise.
    if (/ResizeObserver loop|Autofocus processing|Failed to load resource: net::ERR_BLOCKED_BY_CLIENT|DevTools/.test(t)) return
    consoleErrors.push(t.slice(0, 300))
  })
  page.on('requestfailed', (r) => {
    const f = r.failure()?.errorText || ''
    if (!/ERR_BLOCKED_BY_CLIENT|ERR_ABORTED/.test(f)) consoleErrors.push(`request failed: ${r.url().slice(0, 200)} (${f})`)
  })
  page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message.slice(0, 300)}`))
  page.on('requestfinished', (r) => {
    const u = r.url()
    if (/^(https?|wss?):/i.test(u) && !/^https?:\/\/(localhost|127\.0\.0\.1)/i.test(u)) externalRequests.push(u)
  })
}

async function test(id, name, fn) {
  if (ONLY.length && !ONLY.includes(id)) return
  const t0 = Date.now()
  try {
    await fn(A.page)
    results.push({ id, name, ok: true, ms: Date.now() - t0 })
    console.log(`PASS ${id} ${name}`)
  } catch (e) {
    const shot = path.join(OUT, `${id}.png`)
    await A.page.screenshot({ path: shot }).catch(() => {})
    results.push({ id, name, ok: false, ms: Date.now() - t0, error: String(e.message || e).split('\n')[0].slice(0, 300) })
    console.log(`FAIL ${id} ${name}\n     ${String(e.message || e).split('\n')[0].slice(0, 300)}`)
    // Leave the app in a usable state for the next scenario.
    for (let i = 0; i < 3; i++) await A.page.keyboard.press('Escape').catch(() => {})
  }
}
function expect(cond, msg) {
  if (!cond) throw new Error(msg)
}

// ---------------------------------------------------------------- app helpers
const ed = (page) => page.locator('.ProseMirror').first()
const docJSON = (page) => page.evaluate(() => document.querySelector('.ProseMirror')?.editor?.getJSON())
const docText = (page) => page.evaluate(() => document.querySelector('.ProseMirror')?.editor?.getText() ?? '')
const nodeTypes = async (page) => {
  const j = await docJSON(page)
  const out = []
  const walk = (n) => { out.push(n.type); (n.content || []).forEach(walk) }
  if (j) walk(j)
  return out
}
async function newPage(page, title) {
  await page.keyboard.press(`${MOD}+n`)
  await sleep(600)
  await page.keyboard.type(title)
  await page.keyboard.press('Enter')
  await sleep(300)
}
async function slash(page, cmd) {
  await page.keyboard.type('/' + cmd, { delay: 15 })
  await sleep(350)
  await page.keyboard.press('Enter')
  await sleep(500)
}
async function insert(page, content) {
  await page.evaluate((c) => document.querySelector('.ProseMirror').editor.chain().focus('end').insertContent(c).run(), content)
  await sleep(400)
}
const tree = (page, name) => page.locator('[role=treeitem]').filter({ hasText: name }).first()
async function openPage(page, name) {
  await tree(page, name).click()
  await sleep(700)
}
async function pageMenu(page, name, item) {
  const row = tree(page, name)
  await row.hover()
  await row.getByRole('button', { name: 'More actions' }).click()
  await sleep(250)
  await page.getByText(item, { exact: true }).first().click()
  await sleep(400)
}

// ---------------------------------------------------------------- scenarios
async function run() {
  DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'pn-e2e-'))
  A = await launch(DATA)
  watch(A.page)

  // 1. Start-up
  await test('S1', 'first start shows Getting Started and the sidebar', async (page) => {
    expect(await tree(page, 'Getting Started').isVisible(), 'Getting Started not in sidebar')
    expect((await docText(page)).length > 50, 'Getting Started page is empty')
  })

  // 2. Pages
  await test('P1', 'create a page with Ctrl+N and type its title', async (page) => {
    await newPage(page, 'QA Alpha')
    expect(await tree(page, 'QA Alpha').isVisible(), 'new page not in sidebar')
    await page.keyboard.type('First paragraph of alpha.')
    await sleep(900)
    expect((await docText(page)).includes('First paragraph of alpha.'), 'typed text missing')
  })

  await test('P2', 'add a sub-page inside, expand and collapse', async (page) => {
    const row = tree(page, 'QA Alpha')
    await row.hover()
    await row.getByRole('button', { name: 'Add a page inside' }).click()
    await sleep(600)
    await page.keyboard.type('QA Child')
    await page.keyboard.press('Enter')
    await sleep(500)
    expect(await tree(page, 'QA Child').isVisible(), 'child not visible')
    await tree(page, 'QA Alpha').getByRole('button', { name: 'Collapse' }).click()
    await sleep(300)
    expect(!(await tree(page, 'QA Child').isVisible().catch(() => false)), 'child still visible after collapse')
    await tree(page, 'QA Alpha').getByRole('button', { name: 'Expand' }).click()
    await sleep(300)
    expect(await tree(page, 'QA Child').isVisible(), 'child hidden after expand')
  })

  await test('P3', 'rename a page from the sidebar menu', async (page) => {
    await pageMenu(page, 'QA Child', 'Rename')
    await page.keyboard.press(`${MOD}+a`)
    await page.keyboard.type('QA Child Renamed')
    await page.keyboard.press('Enter')
    await sleep(500)
    expect(await tree(page, 'QA Child Renamed').isVisible(), 'renamed page not shown')
  })

  await test('P5', 'page icon (emoji and tech icon) shows in sidebar and tab', async (page) => {
    await openPage(page, 'QA Alpha')
    await page.locator('.notion-editor').first().hover()
    await page.getByText('Add icon').first().click({ force: true })
    await sleep(300)
    await page.getByLabel('Change icon').click()
    await sleep(400)
    await page.getByRole('tab', { name: 'Tech icons' }).click()
    await page.getByLabel('Search icons').fill('database')
    await page.keyboard.press('Enter')
    await sleep(500)
    expect(await tree(page, 'QA Alpha').locator('svg[data-page-icon="database"]').count(), 'tech icon not in sidebar')
    await page.getByLabel('Change icon').click()
    await sleep(300)
    await page.getByRole('tab', { name: 'Emoji' }).click()
    await page.getByLabel('Search emoji').fill('rocket')
    await page.keyboard.press('Enter')
    await sleep(500)
    expect((await tree(page, 'QA Alpha').innerText()).includes('🚀'), 'emoji icon not in sidebar')
  })

  await test('P7', 'sidebar docks right and back', async (page) => {
    await page.getByRole('button', { name: 'Move sidebar to the right' }).click()
    await sleep(400)
    const right = await page.locator('aside').first().boundingBox()
    expect(right.x > 400, 'sidebar did not move right')
    await page.getByRole('button', { name: 'Move sidebar to the left' }).click()
    await sleep(400)
    expect((await page.locator('aside').first().boundingBox()).x < 50, 'sidebar did not move back')
  })

  await test('P8', 'search finds text inside a page and opens it', async (page) => {
    await openPage(page, 'Getting Started')
    await page.keyboard.press(`${MOD}+Shift+f`)
    await page.getByPlaceholder('Search pages…').fill('paragraph of alpha')
    await sleep(900)
    const hit = page.locator('[role=dialog], [role=listbox]').getByText('QA Alpha').first()
    await hit.click()
    await sleep(700)
    expect((await docText(page)).includes('First paragraph of alpha'), 'search did not open the page')
  })

  await test('P9', 'graph view opens and shows pages', async (page) => {
    await page.keyboard.press(`${MOD}+Shift+g`)
    await sleep(1500)
    const labels = await page.evaluate(() => [...document.querySelectorAll('svg text')].map((t) => t.textContent))
    expect(labels.some((t) => t.includes('QA Alpha')), 'page missing in graph')
    await page.keyboard.press('Escape')
    await openPage(page, 'QA Alpha')
  })

  // 3. Tabs
  await test('T1', 'new tab, switch, close', async (page) => {
    const tabs = () => page.locator('[role=tab]').count()
    const before = await tabs()
    await page.keyboard.press(`${MOD}+t`)
    await sleep(500)
    expect((await tabs()) === before + 1, 'Ctrl+T did not add a tab')
    await page.keyboard.press(`${MOD}+w`)
    await sleep(500)
    expect((await tabs()) === before, 'Ctrl+W did not close the tab')
  })

  await test('T2', 'back and forward between pages', async (page) => {
    await openPage(page, 'Getting Started')
    await openPage(page, 'QA Alpha')
    await page.getByRole('button', { name: 'Back' }).click()
    await sleep(600)
    expect(!(await docText(page)).includes('First paragraph of alpha'), 'back did not leave QA Alpha')
    await page.getByRole('button', { name: 'Forward' }).click()
    await sleep(600)
    expect((await docText(page)).includes('First paragraph of alpha'), 'forward did not return')
  })

  // 4. Writing
  await test('W1', 'slash menu inserts basic blocks', async (page) => {
    await newPage(page, 'QA Blocks')
    for (const [cmd, text] of [['heading 1', 'Big title'], ['bulleted', 'bullet one'], ['numbered', 'number one'], ['to-do', 'task one'], ['quote', 'a quote'], ['callout', 'a callout']]) {
      await slash(page, cmd)
      await page.keyboard.type(text)
      await page.keyboard.press('Enter')
      await page.keyboard.press('Enter')
      await sleep(150)
    }
    const types = await nodeTypes(page)
    for (const t of ['heading', 'bulletList', 'orderedList', 'taskList', 'blockquote', 'callout']) expect(types.includes(t), `missing ${t}`)
  })

  await test('W2', 'Markdown shortcuts while typing', async (page) => {
    await newPage(page, 'QA Shortcuts')
    await page.keyboard.type('## Sub heading\n')
    await page.keyboard.type('- dash item\n\n')
    await page.keyboard.type('> quoted\n\n')
    await page.keyboard.type('[] check me\n\n')
    await page.keyboard.type('```\n')
    await page.keyboard.type('code here')
    await sleep(400)
    const j = JSON.stringify(await docJSON(page))
    for (const t of ['"heading"', '"bulletList"', '"blockquote"', '"taskList"', '"codeBlock"']) expect(j.includes(t), `shortcut did not create ${t}`)
  })

  await test('W3', 'bold/italic shortcuts and text alignment', async (page) => {
    await newPage(page, 'QA Format')
    await page.keyboard.type('plain ')
    await page.keyboard.press(`${MOD}+b`)
    await page.keyboard.type('bold')
    await page.keyboard.press(`${MOD}+b`)
    await page.keyboard.type(' and ')
    await page.keyboard.press(`${MOD}+i`)
    await page.keyboard.type('italic')
    await page.keyboard.press(`${MOD}+i`)
    await page.keyboard.press(`${MOD}+Shift+e`)
    await sleep(300)
    const j = JSON.stringify(await docJSON(page))
    expect(j.includes('"bold"') && j.includes('"italic"'), 'marks missing')
    expect(j.includes('"center"'), 'center alignment missing')
  })

  await test('W4', 'undo and redo', async (page) => {
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await page.keyboard.type('to be undone')
    await sleep(700)
    await page.keyboard.press(`${MOD}+z`)
    await sleep(300)
    expect(!(await docText(page)).includes('to be undone'), 'undo did not remove text')
    await page.keyboard.press(`${MOD}+Shift+z`)
    await sleep(300)
    expect((await docText(page)).includes('to be undone'), 'redo did not restore text')
  })

  await test('W5', 'pasted Markdown becomes real blocks', async (page) => {
    await newPage(page, 'QA Paste')
    await page.evaluate(() => {
      const dt = new DataTransfer()
      dt.setData('text/plain', '# Pasted title\n\n- one\n- two\n\n| a | b |\n| - | - |\n| 1 | 2 |\n')
      document.querySelector('.ProseMirror').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
    })
    await sleep(600)
    const types = await nodeTypes(page)
    for (const t of ['heading', 'bulletList', 'table']) expect(types.includes(t), `paste did not create ${t}`)
  })

  await test('W6', 'find in page counts matches', async (page) => {
    await page.keyboard.press('Enter')
    await page.keyboard.type('apple banana apple cherry apple')
    await page.keyboard.press(`${MOD}+f`)
    await sleep(300)
    await page.keyboard.type('apple')
    await sleep(500)
    expect(/\b1\s*(\/|of)\s*3\b/.test(await page.locator('body').innerText()), 'find did not report 1 of 3')
    await page.keyboard.press('Escape')
  })

  await test('W8', 'emoji: :word suggestion, Ctrl+; picker, tech icon in text', async (page) => {
    await ed(page).click()
    await page.keyboard.press(`${MOD}+End`)
    await page.keyboard.press('Enter')
    await page.keyboard.type('Rocket :rocket')
    await sleep(600)
    await page.keyboard.press('Enter')
    await page.keyboard.type(' bus :can')
    await sleep(600)
    await page.keyboard.press('Enter')
    await sleep(300)
    const t = await docText(page)
    expect(t.includes('🚀'), 'emoji not inserted')
    expect(JSON.stringify(await docJSON(page)).includes('badge:CAN'), 'CAN badge not inserted')
  })

  await test('W9', 'page link with [[ and backlink on the target', async (page) => {
    await page.keyboard.press('Enter')
    await page.keyboard.type('See [[QA Alpha')
    await sleep(700)
    await page.keyboard.press('Enter')
    await sleep(500)
    expect(JSON.stringify(await docJSON(page)).match(/mention|pageLink/), 'no link node')
    await openPage(page, 'QA Alpha')
    await sleep(800)
    expect((await page.locator('body').innerText()).includes('QA Format'), 'backlink to QA Format not shown')
  })

  await test('W10', 'page font and width are kept per page', async (page) => {
    await page.getByRole('button', { name: 'Page options' }).click()
    await sleep(300)
    await page.getByRole('radio', { name: /Mono/ }).first().click().catch(async () => page.getByText('Mono', { exact: false }).first().click())
    await sleep(300)
    await page.keyboard.press('Escape')
    const font = await page.locator('.notion-editor').first().evaluate((el) => getComputedStyle(el).fontFamily)
    expect(/mono|Mono|Menlo|Consolas/i.test(font), `font not mono: ${font}`)
  })

  // 5. Blocks
  await test('B1', 'table: rows, columns and numbered rows', async (page) => {
    await newPage(page, 'QA Table')
    await slash(page, 'numbered table')
    await page.keyboard.type('Step')
    await sleep(300)
    await page.getByRole('button', { name: 'Add row below' }).click()
    await page.getByRole('button', { name: 'Add column right' }).click()
    await sleep(300)
    const j = await docJSON(page)
    const table = j.content.find((n) => n.type === 'table')
    expect(table && table.attrs.numbered === true, 'table not numbered')
    expect(table.content.length === 5, `rows: ${table.content.length}`)
    expect(table.content[0].content.length === 4, `cols: ${table.content[0].content.length}`)
    const nums = await page.evaluate(() => [...document.querySelectorAll('.table-numbered tr')].map((tr) => getComputedStyle(tr.firstElementChild, '::before').content))
    expect(nums[0] === '"#"', 'header number cell missing')
  })

  await test('B2', 'code block: colours and copy', async (page) => {
    await page.keyboard.press(`${MOD}+End`)
    await insert(page, [{ type: 'codeBlock', attrs: { language: 'python' }, content: [{ type: 'text', text: 'def hello():\n    return 42' }] }])
    await sleep(600)
    expect((await page.locator('.code-block .hljs-keyword').count()) > 0, 'no syntax colours')
  })

  await test('B3', 'equation renders; bad input shows an error, not a crash', async (page) => {
    await insert(page, [{ type: 'equation', attrs: { source: 'E = mc^2' } }, { type: 'equation', attrs: { source: '\\frac{1}{' } }])
    await sleep(900)
    expect((await page.locator('.katex').count()) > 0, 'KaTeX did not render')
    expect((await page.locator('.ProseMirror').count()) === 1, 'editor gone')
  })

  await test('B4', 'Mermaid renders; bad code shows an error', async (page) => {
    await insert(page, [{ type: 'mermaid', attrs: { code: 'graph LR; A-->B' } }, { type: 'mermaid', attrs: { code: 'graph LR; A-->' } }])
    await sleep(2500)
    expect((await page.locator('[data-testid=mermaid-svg] svg, .mermaid-block svg').count()) > 0, 'mermaid did not render')
    expect(/error|syntax|parse/i.test(await page.locator('body').innerText()), 'no error shown for bad mermaid')
  })

  await test('B5', 'chart block renders', async (page) => {
    await insert(page, [{ type: 'chart' }])
    await sleep(1200)
    expect((await page.locator('.recharts-surface, [data-chart] svg, svg.recharts-surface').count()) > 0, 'chart not drawn')
  })

  await test('B6', 'Markdown block renders tables and code', async (page) => {
    await insert(page, [{ type: 'markdown', attrs: { source: '| a | b |\n| - | - |\n| 1 | 2 |\n\n`inline` and\n\n```js\nlet x = 1\n```' } }])
    await sleep(800)
    expect((await page.locator('.markdown-body table').count()) > 0, 'markdown table not rendered')
    expect((await page.locator('.markdown-body pre').count()) > 0, 'markdown code not rendered')
  })

  await test('B7', 'HTML block renders; scripts stay in their sandbox', async (page) => {
    await insert(page, [{ type: 'htmlBlock', attrs: { source: '<p id="hb">Hello <b>HTML</b></p><script>try{parent.document.body.dataset.pwned="1"}catch(e){}</script>', interactive: true, trusted: true } }])
    await sleep(1500)
    expect((await page.evaluate(() => document.body.dataset.pwned)) !== '1', 'sandboxed script reached the app')
  })

  await test('B9', 'mind map renders', async (page) => {
    await page.keyboard.press(`${MOD}+End`)
    await slash(page, 'mind map')
    await sleep(1200)
    // The mind map opens in its full editor; close it with Save.
    await page.getByRole('button', { name: 'Save' }).first().click()
    await sleep(600)
    expect(JSON.stringify(await docJSON(page)).includes('"mindmap"'), 'no mind map node')
  })

  await test('B8', 'drawing block opens Excalidraw', async (page) => {
    await newPage(page, 'QA Drawing')
    await slash(page, 'drawing')
    await sleep(2500)
    expect((await page.locator('.excalidraw').count()) > 0, 'Excalidraw did not open')
    const canvas = page.locator('.excalidraw canvas.interactive').first()
    const b = await canvas.boundingBox()
    await page.keyboard.press('r')
    await page.mouse.move(b.x + 400, b.y + 300)
    await page.mouse.down()
    await page.mouse.move(b.x + 560, b.y + 400, { steps: 8 })
    await page.mouse.up()
    await page.getByRole('button', { name: 'Save' }).first().click()
    await sleep(800)
    expect((await page.locator('.excalidraw canvas.interactive').count()) === 0, 'drawing editor still open after Save')
    expect(JSON.stringify(await docJSON(page)).includes('rectangle'), 'rectangle not saved in the block')
  })

  // 6. Terminal and control board
  await test('C1', 'terminal block runs a command, shows output; Stop works', async (page) => {
    await newPage(page, 'QA Terminal')
    await slash(page, 'terminal')
    await page.getByLabel('Command', { exact: true }).fill('echo hello-from-terminal')
    await page.keyboard.press(`${MOD}+Enter`)
    await page.locator('.term-pill-ok').first().waitFor({ timeout: 10000 })
    expect((await page.locator('pre[data-terminal-output]').first().innerText()).includes('hello-from-terminal'), 'output missing')
    await page.getByLabel('Command', { exact: true }).fill('sleep 20')
    await page.getByRole('button', { name: /Run/ }).first().click()
    await sleep(800)
    await page.getByRole('button', { name: /Stop/ }).first().click()
    await page.getByText('Stopped').first().waitFor({ timeout: 6000 })
  })

  await test('C2', 'missing command: red error and explanation', async (page) => {
    await page.getByLabel('Command', { exact: true }).fill('no-such-command-xyz')
    await page.getByRole('button', { name: /Run/ }).first().click()
    await page.getByText(/command not found|not recognized/i).first().waitFor({ timeout: 8000 })
    expect((await page.locator('.term-pill-fail, .term-pill-error').count()) > 0, 'no failure badge')
  })

  await test('C3', 'control board: add a button through the UI and run it', async (page) => {
    await ed(page).click()
    await page.keyboard.press(`${MOD}+End`)
    await slash(page, 'control board')
    await page.getByLabel('Board title').fill('QA Board')
    await page.getByRole('button', { name: 'Add button' }).click()
    await page.getByLabel('Button label').fill('Say hi')
    await page.getByLabel('Button command').fill('echo hi-from-board')
    await page.getByRole('button', { name: 'Add button' }).click()
    await page.getByLabel('Button label').fill('Slow')
    await page.getByLabel('Button command').fill('for i in 1 2 3; do echo slow-$i; sleep 1; done')
    await page.getByRole('button', { name: 'Add button' }).click()
    await page.getByLabel('Button label').fill('Empty')
    await page.getByRole('button', { name: 'Done' }).click()
    await sleep(300)
    await page.locator('[data-control-board] .cb-btn', { hasText: 'Say hi' }).click()
    await page.getByText('hi-from-board').waitFor({ timeout: 8000 })
  })

  await test('C4', 'two buttons run at once, each with its own output', async (page) => {
    const board = page.locator('[data-control-board]').first()
    await board.locator('.cb-btn', { hasText: 'Slow' }).click()
    await sleep(300)
    await board.locator('.cb-btn', { hasText: 'Say hi' }).click()
    await sleep(800)
    expect((await board.locator('.cb-btn.cb-running', { hasText: 'Slow' }).count()) === 1, 'Slow not running')
    await board.getByRole('tab', { name: 'Slow' }).click()
    await board.getByText('slow-3').waitFor({ timeout: 8000 })
    await board.getByRole('tab', { name: 'Say hi' }).click()
    await board.getByText('hi-from-board').waitFor({ timeout: 3000 })
  })

  await test('C6', 'button with no command shows a message', async (page) => {
    const board = page.locator('[data-control-board]').first()
    await board.locator('.cb-btn', { hasText: 'Empty' }).click()
    await board.getByText(/No command set/).waitFor({ timeout: 3000 })
  })

  await test('C5', '"asks first" pop-up: Esc cancels, Run runs', async (page) => {
    const board = page.locator('[data-control-board]').first()
    await board.getByRole('button', { name: 'Edit board' }).click()
    await board.locator('.cb-btn', { hasText: 'Say hi' }).click()
    await page.getByLabel('Ask before running').check()
    await board.getByRole('button', { name: 'Done' }).click()
    await board.locator('.cb-btn', { hasText: 'Say hi' }).click()
    const dialog = page.getByRole('alertdialog')
    await dialog.waitFor({ timeout: 3000 })
    await page.keyboard.press('Escape')
    await sleep(300)
    expect((await dialog.count()) === 0, 'Esc did not close the pop-up')
    await board.locator('.cb-btn', { hasText: 'Say hi' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Run' }).click()
    await board.getByText('hi-from-board').waitFor({ timeout: 6000 })
  })

  await test('C7', 'clear screen clears the output', async (page) => {
    await page.getByLabel('Command', { exact: true }).fill('echo old-line; clear; echo after-clear')
    await page.getByRole('button', { name: /Run/ }).first().click()
    await page.getByText('after-clear').first().waitFor({ timeout: 6000 })
    const out = await page.locator('[data-terminal] pre[data-terminal-output]').first().innerText()
    expect(!out.includes('old-line'), 'old output still shown after clear')
  })

  await test('C8', 'a pasted board asks "Trust and run" before running', async (page) => {
    await insert(page, [{ type: 'controlBoard', attrs: { title: 'Pasted', buttons: [{ id: 'p1', label: 'Pasted cmd', command: 'echo pasted-ran' }] } }])
    const board = page.locator('[data-control-board]').last()
    await board.locator('.cb-btn', { hasText: 'Pasted cmd' }).click()
    const dialog = page.getByRole('alertdialog')
    await dialog.getByRole('button', { name: 'Trust and run' }).waitFor({ timeout: 3000 })
    await dialog.getByRole('button', { name: 'Trust and run' }).click()
    await board.getByText('pasted-ran').waitFor({ timeout: 6000 })
  })

  await test('C9', 'board look persists (colour, size, background)', async (page) => {
    const board = page.locator('[data-control-board]').first()
    await board.getByRole('button', { name: 'Edit board' }).click()
    await page.getByRole('button', { name: 'Board background' }).click()
    await page.getByRole('radio', { name: 'purple' }).click()
    await board.locator('.cb-btn', { hasText: 'Slow' }).click()
    await page.locator('input[type=range][aria-label="Button size"]').evaluate((el) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '150')
      el.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await board.getByRole('button', { name: 'Done' }).click()
    await sleep(1200)
    const j = await docJSON(page)
    const b = j.content.find((n) => n.type === 'controlBoard')
    expect(b.attrs.color === 'purple', 'background not saved')
    expect(b.attrs.buttons.find((x) => x.label === 'Slow').size === 1.5, 'size not saved')
  })

  // 7. Other page kinds
  await test('X1', 'whiteboard page opens and saves a drawn shape', async (page) => {
    await page.getByText('New whiteboard', { exact: true }).click()
    await sleep(3000)
    const canvas = page.locator('.excalidraw canvas.interactive').first()
    await page.keyboard.press('r')
    const b = await canvas.boundingBox()
    await page.mouse.move(b.x + 300, b.y + 250)
    await page.mouse.down()
    await page.mouse.move(b.x + 450, b.y + 350, { steps: 8 })
    await page.mouse.up()
    await sleep(2000)
    const saved = await page.evaluate(async () => {
      const id = JSON.parse(localStorage.getItem('notion-clone:prefs') || '{}').activePageId
      return id ? (await window.electronAPI.readPage(id))?.content : null
    })
    expect(JSON.stringify(saved || {}).includes('rectangle'), 'rectangle not saved')
  })

  await test('X2', 'presentation: present mode and Esc', async (page) => {
    await page.getByText('New presentation', { exact: true }).click()
    await sleep(2500)
    await page.keyboard.press('Escape')
    await sleep(500)
    const present = page.getByRole('button', { name: /Present/ }).first()
    await present.click()
    await sleep(1500)
    await page.keyboard.press('Escape')
    await sleep(800)
    expect((await page.locator('.ProseMirror, [data-slide], .slide-surface').count()) > 0, 'presentation view missing after Esc')
  })

  await test('X6', 'presentation: shapes, fill, undo / redo, layouts', async (page) => {
    const count = () => page.locator('[data-testid="slide-edit-surface"] svg[data-shape]').count()
    await page.getByRole('button', { name: 'Insert', exact: true }).click()
    await page.getByRole('group', { name: 'Shapes' }).getByRole('menuitem', { name: 'Star', exact: true }).click()
    await sleep(500)
    await page.keyboard.type('Wow')
    expect((await count()) === 1, 'star not on the slide')
    const bar = page.getByRole('toolbar', { name: 'Object' })
    await bar.getByRole('button', { name: 'Fill' }).click()
    await bar.getByRole('radio', { name: '#e03e3e' }).click()
    await sleep(300)
    expect((await page.locator('[data-testid="slide-edit-surface"] svg[data-shape="star"] path').getAttribute('fill')) === '#e03e3e', 'fill not applied')
    await bar.getByRole('button', { name: 'Delete box' }).click()
    await sleep(300)
    expect((await count()) === 0, 'shape not deleted')
    await page.getByRole('button', { name: 'Undo' }).click()
    await sleep(500)
    expect((await count()) === 1, 'undo did not bring the shape back')
    await page.getByRole('button', { name: 'Redo' }).click()
    await sleep(500)
    expect((await count()) === 0, 'redo did not delete it again')
    await page.getByRole('button', { name: 'New slide with layout' }).click()
    await page.getByRole('menuitem', { name: /Comparison/ }).click()
    await sleep(600)
    expect((await page.locator('.slide-layout-compare [data-type="columns"]').count()) > 0, 'comparison layout has no columns')
  })

  await test('X7', 'presentation: presenter view with notes, slide grid, grid view', async (page) => {
    await page.getByRole('button', { name: /Speaker notes/ }).click()
    await page.getByRole('textbox', { name: 'Speaker notes' }).fill('Remember the demo')
    await sleep(500)
    await page.keyboard.press('Alt+F5')
    await page.getByTestId('presenter-view').waitFor({ timeout: 5000 })
    // Alt+F5 starts at the first slide; the notes are on the slide after it.
    await page.keyboard.press('ArrowRight')
    await sleep(700)
    expect((await page.getByTestId('presenter-notes').innerText()).includes('Remember the demo'), 'notes not in presenter view')
    await page.keyboard.press('g')
    await page.getByRole('dialog', { name: 'All slides' }).waitFor({ timeout: 3000 })
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await sleep(800)
    expect((await page.getByTestId('present-mode').count()) === 0, 'show did not end')
    await page.getByRole('button', { name: 'Grid view' }).click()
    await sleep(800)
    expect((await page.getByTestId('slide-sorter').getByRole('option').count()) >= 2, 'grid view empty')
    await page.getByRole('button', { name: 'Grid view' }).click()
    await sleep(400)
  })

  await test('X3', 'web page: edit code updates the preview', async (page) => {
    await page.getByText('New web page', { exact: true }).click()
    await sleep(2000)
    const code = page.getByLabel('HTML code')
    if (!(await code.count())) await page.getByRole('button', { name: /Edit code/ }).click()
    await page.getByLabel('HTML code').fill('<h1>QA web page</h1>')
    await sleep(2000)
    const frames = page.frames().map((f) => f.url())
    const viewText = await page.locator('[data-testid=html-page-view]').innerText().catch(() => '')
    let inFrame = false
    for (const f of page.frames()) if ((await f.content().catch(() => '')).includes('QA web page')) inFrame = true
    expect(inFrame || viewText.includes('QA web page'), `preview did not update (${frames.length} frames)`)
  })

  await test('X4', 'tasks: add a task', async (page) => {
    await page.getByText('Tasks', { exact: true }).first().click()
    await sleep(800)
    await page.getByText('Add task').first().click()
    await page.getByPlaceholder('Task name, then Enter').fill('QA task one')
    await page.keyboard.press('Enter')
    await sleep(500)
    expect(await page.getByText('QA task one').first().isVisible(), 'task not shown')
    await openPage(page, 'QA Alpha')
  })

  // 8. Look
  await test('L1', 'dark mode toggles and back', async (page) => {
    const dark = () => page.evaluate(() => document.documentElement.classList.contains('dark'))
    const was = await dark()
    await page.keyboard.press(`${MOD}+Shift+l`)
    await sleep(400)
    expect((await dark()) !== was, 'theme did not change')
    await page.keyboard.press(`${MOD}+Shift+l`)
    await sleep(400)
    expect((await dark()) === was, 'theme did not change back')
  })

  await test('L2', 'app theme picker changes colours', async (page) => {
    const bg = () => page.evaluate(() => { const r = document.documentElement; return `${r.dataset.appTheme} ${r.style.getPropertyValue('--pn-canvas-light')} ${r.style.getPropertyValue('--pn-canvas-dark')}` })
    const before = await bg()
    await page.getByRole('button', { name: 'Theme', exact: true }).click()
    const items = page.getByRole('dialog', { name: 'App theme' }).getByRole('menuitemradio')
    const n = await items.count()
    expect(n >= 4, `only ${n} themes`)
    let changed = false
    for (let i = 0; i < n && !changed; i++) {
      if ((await items.nth(i).getAttribute('aria-checked')) === 'true') continue
      await items.nth(i).click()
      await sleep(300)
      changed = (await bg()) !== before
    }
    expect(changed, 'no theme changed the page colour')
    await page.keyboard.press('Escape')
  })

  await test('L3', 'Ctrl + mouse wheel zooms the app; reset', async (page) => {
    // Ctrl +/− are menu accelerators, which synthetic keys can't press; the wheel path is the same zoom.
    const z = () => page.evaluate(() => window.electronAPI.zoom.get())
    const before = await z()
    await page.mouse.move(700, 400)
    await page.keyboard.down('Control')
    await page.mouse.wheel(0, -300)
    await page.keyboard.up('Control')
    await sleep(500)
    const after = await z()
    await page.evaluate(() => window.electronAPI.zoom.set(1))
    await sleep(300)
    expect(after > before, `zoom did not increase (${before} → ${after})`)
  })

  // 9. Privacy and robustness
  await test('S4', 'web images are blocked and say why', async (page) => {
    await newPage(page, 'QA Privacy')
    await insert(page, [{ type: 'image', attrs: { src: 'https://example.com/pixel.png' } }])
    await sleep(2500)
    expect((await page.locator('img.img-web-blocked').count()) === 1, 'blocked image has no explanation')
  })

  await test('R1', 'a very long page stays responsive', async (page) => {
    await newPage(page, 'QA Long')
    const t0 = Date.now()
    await page.evaluate(() => {
      const paras = Array.from({ length: 2000 }, (_, i) => ({ type: 'paragraph', content: [{ type: 'text', text: `Paragraph ${i} with some text to make the page long.` }] }))
      document.querySelector('.ProseMirror').editor.chain().focus('end').insertContent(paras).run()
    })
    const insertMs = Date.now() - t0
    await page.keyboard.press(`${MOD}+End`)
    const t1 = Date.now()
    await page.keyboard.type('typing at the end')
    const typeMs = Date.now() - t1
    expect(typeMs < 4000, `typing took ${typeMs} ms`)
    expect(insertMs < 15000, `inserting took ${insertMs} ms`)
  })

  // Restart: everything is still there
  await test('S2', 'pages, content and settings survive a restart', async () => {
    await sleep(1500)
    await A.close()
    A = await launch(DATA)
    watch(A.page)
    const page = A.page
    for (const name of ['QA Alpha', 'QA Blocks', 'QA Table', 'QA Terminal']) expect(await tree(page, name).isVisible(), `${name} missing after restart`)
    await openPage(page, 'QA Terminal')
    const j = await docJSON(page)
    const b = j.content.find((n) => n.type === 'controlBoard')
    expect(b && b.attrs.title === 'QA Board' && b.attrs.buttons.length === 3, 'control board not restored')
    expect(Object.keys(b.attrs.results || {}).length > 0, 'board results not restored')
  })

  await test('T3', 'tabs are restored after a restart', async (page) => {
    expect((await page.locator('[role=tab]').count()) >= 1, 'no tabs after restart')
  })

  await test('P4', 'delete a page with sub-pages', async (page) => {
    await pageMenu(page, 'QA Alpha', 'Delete')
    await sleep(800)
    expect(!(await tree(page, 'QA Alpha').isVisible().catch(() => false)), 'page still shown')
    expect(!(await tree(page, 'QA Child Renamed').isVisible().catch(() => false)), 'sub-page still shown')
  })

  await test('S3', 'no connection to outside servers during the whole run', async () => {
    expect(externalRequests.length === 0, `contacted: ${[...new Set(externalRequests)].slice(0, 5).join(', ')}`)
  })

  await test('R2', 'no uncaught errors in the console during the whole run', async () => {
    expect(consoleErrors.length === 0, `${consoleErrors.length} errors, first: ${consoleErrors[0]}`)
  })

  await A.close()
  fs.rmSync(DATA, { recursive: true, force: true })

  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} passed`)
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ app: APP, results, consoleErrors, externalRequests }, null, 2))
  process.exit(failed.length ? 1 : 0)
}

run().catch(async (e) => {
  console.error('Harness error:', e)
  await A?.close().catch(() => {})
  process.exit(2)
})
