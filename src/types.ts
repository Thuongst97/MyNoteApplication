import type { JSONContent } from '@tiptap/react'
import type { TerminalExit, TerminalRunRequest, TerminalStream } from './lib/terminal'

/** Lightweight page metadata used to build the sidebar tree. */
export type PageKind = 'doc' | 'whiteboard' | 'slides' | 'html'

export interface PageMeta {
  id: string
  /** 'doc' = block document, 'whiteboard' = infinite canvas, 'slides' = presentation. */
  kind: PageKind
  title: string
  /** An emoji used as the page icon, or null for the default icon. */
  icon: string | null
  /** A CSS background value (gradient/color) or an image URL, or null. */
  cover: string | null
  parentId: string | null
  /** Content width: px, 'full', or null/undefined for the default. */
  width?: number | 'full' | null
  /** Page font id (see src/lib/pageFont.ts), or null/undefined for the default. */
  font?: string | null
  /** Sort order among siblings (ascending). */
  order: number
  createdAt: number
  updatedAt: number
}

/** A full page, including its TipTap document. */
export interface Page extends PageMeta {
  content: JSONContent | null
}

/** Fields the renderer may send when saving. `id` is always required. */
export type PageUpdate = Partial<Omit<Page, 'id' | 'createdAt' | 'updatedAt'>> & { id: string }

/** A to-do item shown in the Eisenhower Matrix. */
export interface Task {
  id: string
  title: string
  notes: string
  important: boolean
  urgent: boolean
  /** Due date/time (ms since epoch), or null. */
  dueAt: number | null
  /** Reminder offsets in minutes before `dueAt` (0 = at the due time). */
  reminders: number[]
  completed: boolean
  completedAt: number | null
  order: number
  createdAt: number
  updatedAt: number
  /** Reminders already delivered, as `${dueAt}:${offset}` keys. */
  sentReminders: string[]
}

export type TaskUpdate = Partial<Omit<Task, 'id' | 'createdAt' | 'updatedAt' | 'sentReminders'>> & { id: string }

export interface TaskSettings {
  /** Reminder offsets (minutes before due) applied to new tasks. */
  defaultReminders: number[]
  /** Windows/Linux: keep running in the system tray after the window is closed, so reminders still arrive. */
  runInBackground: boolean
  /** Custom quadrant colors (#rrggbb) for the Eisenhower Matrix; missing = default. */
  quadrantColors?: Partial<Record<'do' | 'schedule' | 'delegate' | 'eliminate', string>>
  /** Quadrant backgrounds: 'white' or a Sticky Notes color; missing = the default tint. */
  quadrantBackgrounds?: Partial<Record<'do' | 'schedule' | 'delegate' | 'eliminate', 'white' | 'yellow' | 'green' | 'pink' | 'purple' | 'blue' | 'gray' | 'charcoal'>>
}

export interface PageLinkEdge {
  source: string
  target: string
}

export type { LibraryData, LibraryCategory, LibraryItem } from './lib/libraries'
import type { LibraryData } from './lib/libraries'

export interface LibraryInstallResult {
  data: LibraryData
  categoryId: string
}

export interface SearchResult {
  id: string
  /** Short excerpt of matching body text, if the match was in the content. */
  snippet: string | null
}

export type Platform = 'darwin' | 'win32' | 'linux' | string

export interface ElectronAPI {
  platform: Platform
  getPageTree: () => Promise<PageMeta[]>
  readPage: (id: string) => Promise<Page | null>
  /** Resolves to null if the page was deleted in the meantime. */
  savePage: (update: PageUpdate) => Promise<PageMeta | null>
  deletePage: (id: string) => Promise<string[]>
  /** Every page-to-page link (mentions, page blocks, whiteboard links). */
  getLinks: () => Promise<PageLinkEdge[]>
  /** Full-text search over titles and page content. */
  searchPages: (query: string) => Promise<SearchResult[]>
  /** Stores an image and returns the URL to put in the document. */
  saveAsset: (data: Uint8Array, mime: string) => Promise<string>
  /** SVG of a PlantUML diagram from a PlantUML server (or an error message). */
  renderPlantUml: (server: string, source: string) => Promise<{ svg: string } | { error: string }>
  /** Export a page (with sub-pages) to a .ncpage file, or import a .ncpage / Markdown file. */
  pageFiles: {
    export: (id: string, includeChildren: boolean) => Promise<{ ok: false } | { ok: true; path: string; pages: number; images: number }>
    import: (parentId: string | null) => Promise<PageImportResult | null>
  }
  /** Spell check (red underlines). Off: the dictionary isn't loaded either. */
  clipboard: {
    /** Puts HTML and text on the clipboard; stored images are embedded (a single one also as a picture). */
    writeRich: (html: string, text: string) => Promise<void>
    /** Embeds the stored images of what was just copied (so it pastes into other apps). */
    inlineImages: () => Promise<void>
  }
  /** Terminal blocks: runs a saved command on this computer (only when the user presses Run). */
  terminal: {
    run: (req: TerminalRunRequest) => Promise<{ ok: true } | { error: string }>
    kill: (runId: string) => Promise<boolean>
    onData: (cb: (runId: string, stream: TerminalStream, text: string) => void) => () => void
    onExit: (cb: (exit: TerminalExit) => void) => () => void
  }
  diagrams: {
    /** Copies a diagram picture (PNG bytes). */
    copyImage: (png: Uint8Array) => Promise<void>
    /** Asks where to save the diagram, as PNG (these bytes) or SVG (this markup). */
    save: (svg: string, png: Uint8Array, name: string) => Promise<{ ok: boolean; path?: string }>
  }
  presentation: {
    /** Asks where to save, then prints the slides rendered for print (one 16:9 page each) to PDF. */
    exportPdf: (name: string) => Promise<{ ok: boolean; path?: string }>
  }
  pageMenu: {
    /** Tells the right-click menu whether it opens on a page (it then offers "Copy page"). */
    setOnPage: (onPage: boolean) => void
    onCopyPage: (cb: (format: 'rich' | 'markdown' | 'text') => void) => () => void
  }
  /** Privacy: pages load images from web addresses only when this is on. */
  privacy: {
    setWebImages: (on: boolean) => void
  }
  spellcheck: {
    set: (on: boolean) => void
    /** "Turn off spell check" was chosen in the right-click menu. */
    onTurnedOff: (cb: () => void) => () => void
  }
  /** Page zoom (1 = 100%). */
  zoom: {
    get: () => number
    set: (factor: number) => void
  }
  libraries: {
    get: () => Promise<LibraryData>
    save: (data: LibraryData) => Promise<LibraryData>
    installUrl: (url: string) => Promise<LibraryInstallResult>
    /** Opens a file picker; null when cancelled. */
    importFile: () => Promise<LibraryInstallResult | null>
    /** Opens the libraries website; "Add to Excalidraw" there installs into the app. */
    browse: () => Promise<void>
    /** Fired when a library was installed from the browse window. */
    onInstalled: (cb: (r: LibraryInstallResult & { name: string }) => void) => () => void
  }
  tasks: {
    list: () => Promise<Task[]>
    save: (update: TaskUpdate) => Promise<Task>
    remove: (id: string) => Promise<void>
    getSettings: () => Promise<TaskSettings>
    setSettings: (patch: Partial<TaskSettings>) => Promise<TaskSettings>
    testNotification: () => Promise<boolean>
    /** Fired when the user clicks a reminder notification. */
    onOpenTask: (cb: (id: string) => void) => () => void
    /** Fired when tasks change outside the renderer (e.g. reminders marked as sent). */
    onChanged: (cb: () => void) => () => void
  }
  window: {
    minimize: () => void
    toggleMaximize: () => void
    close: () => void
    isMaximized: () => Promise<boolean>
    onMaximizedChange: (cb: (maximized: boolean) => void) => () => void
  }
  /** Called by main before the window closes so pending saves can be flushed. */
  onFlushRequest: (cb: () => Promise<void>) => () => void
}

/** Result of choosing a file to import: a page file is imported by the main process; Markdown is converted by the app. */
export type PageImportResult =
  | { kind: 'pages'; rootId: string; count: number; skippedImages: number }
  | { kind: 'markdown'; name: string; text: string }
