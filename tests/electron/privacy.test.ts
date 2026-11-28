import { afterEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { NO_DICTIONARY_DOWNLOADS, blockRequest, installDictionaries } from '../../electron/privacy'

const page = { webContentsId: 1, frameUrl: 'file:///app/index.html' }

describe('offline: pages never reach the internet on their own', () => {
  it('stops requests from pages to web addresses (images only when allowed)', () => {
    expect(blockRequest({ url: 'https://example.com/pixel.png', resourceType: 'image', ...page }, false)).toBe(true)
    expect(blockRequest({ url: 'https://example.com/pixel.png', resourceType: 'image', ...page }, true)).toBe(false)
    // Allowing images never allows anything else.
    for (const resourceType of ['xhr', 'script', 'stylesheet', 'font', 'media', 'ping', 'webSocket', 'subFrame', 'other'])
      expect(blockRequest({ url: 'https://tracker.example/x', resourceType, ...page }, true)).toBe(true)
    expect(blockRequest({ url: 'wss://example.com/socket', resourceType: 'webSocket', ...page }, true)).toBe(true)
    expect(blockRequest({ url: 'http://example.com/a.png', resourceType: 'image', ...page }, false)).toBe(true)
  })

  it("leaves the app's own files and local addresses alone", () => {
    for (const url of ['file:///app/index.html', 'notion-asset://img/a.png', 'app-font://fonts/x.woff2', 'http://localhost:5173/src/main.tsx', 'http://127.0.0.1:9/en-us-10-2.bdic'])
      expect(blockRequest({ url, resourceType: 'script', ...page }, false)).toBe(false)
  })

  it("the app's own requests the user asked for (PlantUML, libraries) aren't pages' requests", () => {
    expect(blockRequest({ url: 'https://www.plantuml.com/plantuml/svg/xyz', resourceType: 'other' }, false)).toBe(false)
  })

  it('web pages with their Internet switch are governed by their own sandbox rules', () => {
    expect(blockRequest({ url: 'https://cdn.example.com/lib.js', resourceType: 'script', webContentsId: 1, frameUrl: 'pn-sandbox://frame/online' }, false)).toBe(false)
  })
})

describe('offline spell check', () => {
  let dirs: string[] = []
  const tmp = () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pn-dict-'))
    dirs.push(d)
    return d
  }
  afterEach(() => {
    dirs.forEach((d) => fs.rmSync(d, { recursive: true, force: true }))
    dirs = []
  })

  it('copies the shipped dictionaries where Chromium looks, and refreshes changed ones', () => {
    const from = tmp()
    const user = tmp()
    fs.writeFileSync(path.join(from, 'en-US-10-2.bdic'), 'dict-v1')
    fs.writeFileSync(path.join(from, 'README.txt'), 'not a dictionary')
    expect(installDictionaries(from, user)).toEqual(['en-US-10-2.bdic'])
    expect(fs.readFileSync(path.join(user, 'Dictionaries', 'en-US-10-2.bdic'), 'utf8')).toBe('dict-v1')
    expect(fs.existsSync(path.join(user, 'Dictionaries', 'README.txt'))).toBe(false)
    fs.writeFileSync(path.join(from, 'en-US-10-2.bdic'), 'dict-v2 longer')
    installDictionaries(from, user)
    expect(fs.readFileSync(path.join(user, 'Dictionaries', 'en-US-10-2.bdic'), 'utf8')).toBe('dict-v2 longer')
    expect(installDictionaries(path.join(from, 'missing'), user)).toEqual([])
  })

  it('missing languages are never downloaded from the internet', () => {
    expect(NO_DICTIONARY_DOWNLOADS).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/)
  })

  it('the app ships English (US, UK) and Vietnamese dictionaries, with their licences', () => {
    const dir = path.join(__dirname, '../../resources/dictionaries')
    const files = fs.readdirSync(dir)
    expect(files).toEqual(expect.arrayContaining(['en-US-10-2.bdic', 'en-GB-10-2.bdic', 'vi-VN-3-0.bdic', 'LICENSE.txt']))
    const builder = JSON.parse(fs.readFileSync(path.join(__dirname, '../../electron-builder.json'), 'utf8'))
    expect(builder.extraResources).toEqual(expect.arrayContaining([{ from: 'resources/dictionaries', to: 'dictionaries' }]))
  })
})

describe('no updates, telemetry or crash reports', () => {
  const root = path.join(__dirname, '../..')
  it('no updater, analytics or crash-report packages', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
    const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })
    expect(deps.filter((d) => /updater|update-electron|sentry|analytics|telemetry|posthog|mixpanel|segment|amplitude|bugsnag|datadog|newrelic|crash/i.test(d))).toEqual([])
  })

  it('the main process never starts an updater or crash reporter', () => {
    const src = fs.readdirSync(path.join(root, 'electron')).filter((f) => f.endsWith('.ts')).map((f) => fs.readFileSync(path.join(root, 'electron', f), 'utf8')).join('\n')
    expect(src).not.toMatch(/autoUpdater|crashReporter\.start|setFeedURL|checkForUpdates/)
  })

  it('the only web addresses the main process contacts by itself are the ones the user chose', () => {
    const main = fs.readFileSync(path.join(root, 'electron/main.ts'), 'utf8')
    const hosts = [...new Set([...main.matchAll(/https:\/\/([a-z0-9.-]+)/g)].map((m) => m[1]))].sort()
    // Excalidraw's libraries website: only opened when the user clicks "Browse libraries".
    expect(hosts).toEqual(['excalidraw.com', 'libraries.excalidraw.com'])
  })
})
