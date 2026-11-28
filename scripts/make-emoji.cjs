/**
 * Builds src/lib/emojiData.json from unicode-emoji-json (names, groups) and emojilib (search keywords).
 * Run: node scripts/make-emoji.cjs   (both packages are dev dependencies; the app ships only the JSON).
 * Emoji newer than 15.0 are left out: Windows' emoji font can't draw them yet.
 */
const fs = require('fs')
const path = require('path')
const groups = require('unicode-emoji-json/data-by-group.json')
const keywords = require('emojilib')

const MAX_VERSION = 15.0
const out = groups.map((g) => ({
  name: g.name,
  emojis: g.emojis
    .filter((e) => parseFloat(e.emoji_version) <= MAX_VERSION)
    .map((e) => {
      const words = new Set((keywords[e.emoji] || []).map((k) => k.replace(/_/g, ' ').toLowerCase()))
      words.delete(e.name.toLowerCase())
      return [e.emoji, e.name, [...words].join(' ')]
    }),
}))
const file = path.join(__dirname, '..', 'src', 'lib', 'emojiData.json')
fs.writeFileSync(file, JSON.stringify(out))
console.log(`${out.reduce((n, g) => n + g.emojis.length, 0)} emoji, ${(fs.statSync(file).size / 1024).toFixed(0)} KB -> ${path.relative(process.cwd(), file)}`)
