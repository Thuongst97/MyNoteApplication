/**
 * Emoji for page icons, callouts and text: the full Unicode set (names and search words),
 * plus hand-picked groups for tech/engineering and IELTS study topics.
 * The data (~150 KB) is loaded on first use, not at startup.
 */

export interface Emoji {
  e: string
  name: string
  /** Extra search words (lower case, space separated). */
  words: string
  /** Words from the hand-picked groups: rank like the name. */
  tags?: string[]
}
export interface EmojiGroup {
  id: string
  name: string
  /** Shown on the category tab. */
  icon: string
  emojis: Emoji[]
}

type RawGroup = { name: string; emojis: [string, string, string][] }

/** Hand-picked groups: [emoji, extra search words]. */
const TECH: [string, string][] = [
  ['🚗', 'car vehicle automotive'], ['🚙', 'suv car vehicle'], ['🏎️', 'racing car sport'], ['🚘', 'car front vehicle'],
  ['🚕', 'taxi car'], ['🚐', 'van minibus'], ['🛻', 'pickup truck'], ['🚚', 'truck delivery logistics'],
  ['🚛', 'lorry truck logistics'], ['🚌', 'bus'], ['🏍️', 'motorbike motorcycle'], ['🛵', 'scooter'],
  ['🚲', 'bicycle bike'], ['🛴', 'kick scooter'], ['🚆', 'train rail'], ['✈️', 'airplane flight'],
  ['🔋', 'battery ev charge energy'], ['🪫', 'low battery'], ['🔌', 'plug charging ev power'], ['⚡', 'electric power voltage'],
  ['⛽', 'fuel gas station petrol'], ['🛞', 'wheel tire tyre'], ['⚙️', 'gear settings engine'], ['🔧', 'wrench repair service'],
  ['🔩', 'bolt nut hardware'], ['🛠️', 'tools build'], ['🧰', 'toolbox'], ['🪛', 'screwdriver'],
  ['🚦', 'traffic light'], ['🚥', 'traffic light'], ['🛑', 'stop sign'], ['🚧', 'construction work in progress'],
  ['🅿️', 'parking'], ['🛣️', 'road highway motorway'], ['🏁', 'finish flag race'], ['🧭', 'compass navigation'],
  ['🗺️', 'map navigation'], ['📍', 'location pin gps'], ['📡', 'antenna signal radio connectivity'], ['🛰️', 'satellite gps'],
  ['📶', 'signal bars network'], ['🛜', 'wifi wireless network'], ['🌐', 'web internet network'], ['☁️', 'cloud server'],
  ['💻', 'laptop computer'], ['🖥️', 'desktop computer monitor screen'], ['⌨️', 'keyboard'], ['🖱️', 'mouse'],
  ['💾', 'save disk storage'], ['💿', 'disc'], ['🗄️', 'database server cabinet'], ['📱', 'phone mobile app'],
  ['📲', 'phone app download'], ['🤖', 'robot ai automation'], ['🧠', 'brain ai machine learning'], ['💡', 'idea bulb'],
  ['🔬', 'microscope research'], ['🧪', 'test lab experiment'], ['🐛', 'bug defect issue'], ['🔍', 'search inspect debug'],
  ['🔐', 'secure lock key security'], ['🔒', 'lock security'], ['🔑', 'key access'], ['🛡️', 'shield security safety'],
  ['🎛️', 'control knobs dashboard'], ['🎚️', 'slider level'], ['🕹️', 'joystick control'], ['📟', 'pager device'],
  ['📷', 'camera sensor'], ['🎥', 'video camera'], ['🔊', 'speaker audio sound'], ['🎙️', 'microphone voice'],
  ['🌡️', 'temperature thermometer sensor'], ['⏱️', 'stopwatch timer performance'], ['🔄', 'update sync refresh'], ['🔁', 'repeat loop'],
  ['📊', 'chart bar data'], ['📈', 'chart up growth'], ['📉', 'chart down'], ['🧮', 'calculate abacus'],
  ['🧾', 'log receipt'], ['📦', 'package release'], ['🚀', 'launch deploy rocket'], ['🔗', 'link chain'],
]
const IELTS: [string, string][] = [
  ['🎧', 'ielts listening listen audio headphones'], ['📖', 'ielts reading read book'], ['✍️', 'ielts writing write essay'], ['🗣️', 'ielts speaking speak talk'],
  ['🎓', 'ielts exam graduation education university'], ['📝', 'ielts test practice note'], ['📚', 'books study vocabulary'], ['🔤', 'vocabulary words abc'],
  ['🔠', 'grammar letters'], ['📒', 'notebook vocabulary'], ['✏️', 'pencil'], ['🖊️', 'pen'],
  ['⏳', 'time limit timer'], ['⏰', 'alarm deadline'], ['🗓️', 'schedule calendar plan'], ['🎯', 'band score target goal'],
  ['💯', 'score full marks'], ['🏅', 'medal result'], ['🧑‍🏫', 'teacher lesson'], ['🏫', 'school education'],
  ['💬', 'conversation dialogue'], ['🤝', 'agree opinion discussion'], ['🌍', 'environment world globalisation'], ['🌳', 'nature environment'],
  ['♻️', 'recycling environment'], ['🌦️', 'weather climate'], ['🏥', 'health hospital'], ['💊', 'medicine health'],
  ['🍎', 'food diet nutrition'], ['🍽️', 'food meal'], ['🏃', 'sport exercise fitness'], ['⚽', 'sport football'],
  ['🎨', 'art painting'], ['🎭', 'culture theatre'], ['🎬', 'film cinema movie'], ['🎵', 'music'],
  ['🏛️', 'history museum culture'], ['🏙️', 'city urban town'], ['🏠', 'home housing accommodation'], ['👨‍👩‍👧', 'family'],
  ['👶', 'children childhood'], ['👴', 'old age ageing'], ['💼', 'work job career'], ['💰', 'money economy finance'],
  ['🛒', 'shopping consumer'], ['🧳', 'travel tourism'], ['✈️', 'travel transport'], ['🚌', 'transport public'],
  ['📺', 'media television'], ['📰', 'news newspaper'], ['📱', 'technology phone'], ['💻', 'technology computer internet'],
  ['🔬', 'science research'], ['🚀', 'space exploration'], ['🐾', 'animals wildlife'], ['⚖️', 'law crime justice'],
  ['🗳️', 'government politics'], ['🌐', 'globalisation language'], ['🎉', 'celebration festival'], ['❤️', 'relationships'],
]

const TAB_ICONS: Record<string, string> = {
  'Smileys & Emotion': '😀',
  'People & Body': '👋',
  'Animals & Nature': '🐻',
  'Food & Drink': '🍔',
  'Travel & Places': '✈️',
  Activities: '⚽',
  Objects: '💡',
  Symbols: '❤️',
  Flags: '🏳️',
}

let groups: EmojiGroup[] | null = null
let loading: Promise<EmojiGroup[]> | null = null

/** The loaded groups, or null before {@link loadEmoji} finished. */
export const emojiGroups = () => groups

export function loadEmoji(): Promise<EmojiGroup[]> {
  if (groups) return Promise.resolve(groups)
  loading ??= import('./emojiData.json').then((m) => {
    const raw = (m.default ?? m) as unknown as RawGroup[]
    const byChar = new Map<string, Emoji>()
    const unicode = raw.map((g) => ({
      id: g.name,
      name: g.name,
      icon: TAB_ICONS[g.name] ?? g.emojis[0]?.[0] ?? '•',
      emojis: g.emojis.map(([e, name, words]) => {
        const item = { e, name, words }
        byChar.set(e, item)
        return item
      }),
    }))
    const pick = (list: [string, string][]) =>
      list.map(([e, extra]) => {
        const base = byChar.get(e)
        const item = { e, name: base?.name ?? extra.split(' ')[0], words: `${extra} ${base?.words ?? ''}`.trim() }
        // Unicode emoji also find the extra words (e.g. "ielts", "automotive").
        if (base) {
          base.words = `${base.words} ${extra}`.trim()
          base.tags = [...(base.tags ?? []), ...extra.split(' ')]
        }
        return item
      })
    groups = [
      { id: 'tech', name: 'Tech & Automotive', icon: '🚗', emojis: pick(TECH) },
      { id: 'ielts', name: 'IELTS & Study', icon: '🎓', emojis: pick(IELTS) },
      ...unicode,
    ]
    return groups
  })
  return loading
}

/** Emoji from the hand-picked groups win ties, in their hand-picked order ("car" → 🚗 first). */
let picked = new Map<string, number>()

/**
 * Emoji whose name or search words match every word of the query, best first:
 * a whole-word match in the name, then in the search words, then words that start with the query
 * ("car" finds 🚗 before 🥕 carrot), then any other match.
 */
export function searchEmoji(query: string, limit = 200): Emoji[] {
  const q = query.trim().toLowerCase().replace(/_/g, ' ')
  if (!q || !groups) return []
  if (!picked.size) [...groups[0].emojis, ...groups[1].emojis].forEach((x, i) => !picked.has(x.e) && picked.set(x.e, i))
  const terms = q.split(/\s+/)
  const first = terms[0]
  const seen = new Set<string>()
  const scored: { item: Emoji; score: number; order: number }[] = []
  for (const g of groups.slice(2)) {
    for (const item of g.emojis) {
      if (seen.has(item.e)) continue
      const name = item.name.toLowerCase()
      if (!terms.every((t) => name.includes(t) || item.words.includes(t))) continue
      seen.add(item.e)
      const nameWords = name.split(/[\s:,-]+/)
      const words = item.words.split(' ')
      const score =
        name === q ? 0
        : nameWords.includes(first) || item.tags?.includes(first) ? 1
        : words.includes(first) ? 2
        : name.startsWith(q) ? 3
        : nameWords.some((w) => w.startsWith(first)) ? 4
        : words.some((w) => w.startsWith(first)) ? 5
        : 6
      const order = picked.get(item.e)
      scored.push({ item, score: score - (order !== undefined ? 0.5 : 0), order: order ?? Infinity })
    }
  }
  return scored
    .sort((a, b) => a.score - b.score || (a.order === b.order ? 0 : a.order < b.order ? -1 : 1))
    .slice(0, limit)
    .map((s) => s.item)
}

const RECENT_KEY = 'premiumnote:recent-emoji'
const RECENT_MAX = 30

export function recentEmoji(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, RECENT_MAX) : []
  } catch {
    return []
  }
}

export function rememberEmoji(e: string) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([e, ...recentEmoji().filter((x) => x !== e)].slice(0, RECENT_MAX)))
  } catch {
    /* storage full or blocked: recents are a convenience */
  }
}
