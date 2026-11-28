import type { Plugin } from 'vite'

/**
 * Excalidraw looks for each font in EXCALIDRAW_ASSET_PATH (our bundled copy) and then in its CDN
 * (esm.sh). PremiumNote works offline and never contacts outside servers, so the CDN address is
 * replaced with the local asset path: fonts that aren't bundled (the 13 MB Chinese/Japanese
 * handwriting font) fall back to the system's fonts instead of a download.
 */
const CDN = /`https:\/\/esm\.sh\/\$\{.{0,200}?\}\/dist\/prod\/`|["']https:\/\/esm\.sh\/@excalidraw\/excalidraw[^"']*["']/g
const LOCAL = '(typeof window.EXCALIDRAW_ASSET_PATH=="string"?window.EXCALIDRAW_ASSET_PATH:"./")'

export function withoutFontCdn(code: string): string {
  return code.replace(CDN, LOCAL)
}

export function offlineExcalidrawFonts(): Plugin {
  return {
    name: 'offline-excalidraw-fonts',
    enforce: 'pre',
    transform(code, id) {
      if (!id.includes('@excalidraw') || !code.includes('esm.sh')) return null
      return { code: withoutFontCdn(code), map: null }
    },
  }
}
