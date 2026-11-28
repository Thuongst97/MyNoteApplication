import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'

/**
 * Offline by design: the app's pages never reach the internet on their own.
 *
 * Allowed only because the user asked for it: a PlantUML server (diagrams), the Excalidraw
 * libraries website, web pages whose Internet switch is on (their sandboxed frames), commands the
 * user runs (ssh…), links opened in the browser, and web images once "Load images from the web" is on.
 */

const isLocal = (url: string) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\//i.test(url)

export interface RequestInfo {
  url: string
  resourceType: string
  /** Set for requests made by a page (unset for the app's own main-process requests). */
  webContentsId?: number
  /** URL of the frame that made the request. */
  frameUrl?: string
}

/**
 * Should a request from a page be stopped? Pages may load the app's own files and local
 * resources; web addresses only for images when the user allows web images. Sandboxed web pages
 * (pn-sandbox frames) are governed by their own rules (their Internet switch).
 */
export function blockRequest(r: RequestInfo, allowWebImages: boolean): boolean {
  if (!/^(https?|wss?):/i.test(r.url) || isLocal(r.url)) return false
  if (r.webContentsId === undefined) return false
  if (r.frameUrl?.startsWith('pn-sandbox:')) return false
  return !(allowWebImages && r.resourceType === 'image')
}

/** Hunspell dictionaries shipped with the app (spell check without downloading from Google). */
export const DICTIONARY_FILES = /\.bdic$/i

/**
 * Copies the shipped spell-check dictionaries into the folder Chromium reads them from
 * (userData/Dictionaries), so it never downloads them. Must run before the app is ready.
 * Returns the dictionaries now in place.
 */
export function installDictionaries(fromDir: string, userDataDir: string): string[] {
  if (!existsSync(fromDir)) return []
  const target = path.join(userDataDir, 'Dictionaries')
  mkdirSync(target, { recursive: true })
  const installed: string[] = []
  for (const name of readdirSync(fromDir)) {
    if (!DICTIONARY_FILES.test(name)) continue
    const src = path.join(fromDir, name)
    const dst = path.join(target, name)
    try {
      if (!existsSync(dst) || statSync(dst).size !== statSync(src).size) copyFileSync(src, dst)
      installed.push(name)
    } catch {
      /* a missing dictionary only means no spell check for that language */
    }
  }
  return installed
}

/** Where Chromium would download missing dictionaries from: nowhere (a closed local port). */
export const NO_DICTIONARY_DOWNLOADS = 'http://127.0.0.1:9/'
