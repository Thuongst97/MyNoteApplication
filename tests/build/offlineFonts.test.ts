import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { withoutFontCdn } from '../../vite/offlineFonts'

const dist = path.join(__dirname, '../../node_modules/@excalidraw/excalidraw/dist/prod')

describe('Excalidraw fonts stay offline', () => {
  it('removes the esm.sh font CDN from the Excalidraw bundle we ship', () => {
    const files = readdirSync(dist).filter((f) => f.endsWith('.js'))
    const withCdn = files.filter((f) => readFileSync(path.join(dist, f), 'utf8').includes('esm.sh'))
    expect(withCdn.length).toBeGreaterThan(0) // still the case in this Excalidraw version
    for (const f of withCdn) expect(withoutFontCdn(readFileSync(path.join(dist, f), 'utf8'))).not.toContain('esm.sh')
  })

  it('uses the local asset path instead', () => {
    const out = withoutFontCdn('P(jn,"ASSETS_FALLBACK_URL",`https://esm.sh/${M.PKG_NAME?`${M.PKG_NAME}@${M.PKG_VERSION}`:"@excalidraw/excalidraw"}/dist/prod/`);')
    expect(out).toContain('window.EXCALIDRAW_ASSET_PATH')
    ;(window as unknown as { EXCALIDRAW_ASSET_PATH: string }).EXCALIDRAW_ASSET_PATH = 'app-font://bundle/'
    const jn: Record<string, string> = {}
    new Function('P', 'jn', 'M', out)((o: Record<string, string>, k: string, v: string) => (o[k] = v), jn, {})
    expect(jn.ASSETS_FALLBACK_URL).toBe('app-font://bundle/')
  })
})
