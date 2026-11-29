# PremiumNote test plan

How PremiumNote is tested before a release. Scenarios marked **A** are automated in
`e2e/release.e2e.cjs` and run against the **packaged release app**; **M** are manual (they need
Windows, a Mac, a real remote computer, or a person's judgement). Unit and component behaviour is
covered separately by `npm test` (800+ tests).

Run the automated scenarios on a packaged build:

```bash
npm run build && npx electron-builder --linux dir --publish never
xvfb-run -a npm run test:e2e -- dist_electron/linux-unpacked/premium-note   # Linux; on Windows/Mac pass the installed app's path
```

Failures save a screenshot in `e2e-results/` (with `results.json`). Run a few scenarios with
`--only=C1,C3`. Besides each scenario's checks, the run fails on any console error or failed
request (R2) and on any connection to an outside server (S3).

The packaged app turns off Node's debugger, so the suite drives the window through Chromium's
remote-debugging port, which only listens on this computer.

## 1. Start-up, storage and privacy
| ID | Scenario | Type |
| --- | --- | --- |
| S1 | First start shows "Getting Started" and the sidebar; no errors | A |
| S2 | Pages, content, icons and settings survive a restart | A |
| S3 | No connection to outside servers while using the app (spell check, images) | A |
| S4 | A web image in a page is blocked and explains why; "Images from the web" shows it | A |
| S5 | Installing a new version over the old one keeps notes (Windows installer) | M |
| S6 | SmartScreen / Gatekeeper first-run message as documented | M |

## 2. Pages and sidebar
| ID | Scenario | Type |
| --- | --- | --- |
| P1 | Create a page with Ctrl+N; type a title; it appears in the sidebar | A |
| P2 | Sub-page via "Add a page inside"; expand/collapse | A |
| P3 | Rename from the sidebar menu | A |
| P4 | Delete a page with sub-pages (confirm); it and its children disappear | A |
| P5 | Page icon (emoji and tech icon) and cover; shown in sidebar and tab | A |
| P6 | Drag a page onto another to nest it; drag to reorder | M |
| P7 | Sidebar docked right and back | A |
| P8 | Search (Ctrl+Shift+F) finds text inside page content and opens the page | A |
| P9 | Graph view (Ctrl+Shift+G) opens and lists pages | A |

## 3. Tabs and navigation
| ID | Scenario | Type |
| --- | --- | --- |
| T1 | New tab (Ctrl+T), switch tabs, close tab (Ctrl+W) | A |
| T2 | Back / forward between visited pages | A |
| T3 | Tabs are restored after a restart | A |

## 4. Writing
| ID | Scenario | Type |
| --- | --- | --- |
| W1 | Slash menu inserts headings, lists, to-do, quote, divider, callout, toggle, columns | A |
| W2 | Markdown shortcuts: `# `, `- `, `1. `, `[] `, `> `, ``` ``` | A |
| W3 | Bold/italic/underline shortcuts; formatting toolbar colour and alignment | A |
| W4 | Undo/redo of typing and block deletion | A |
| W5 | Paste Markdown becomes real blocks | A |
| W6 | Find in page (Ctrl+F): count, next, replace not destructive | A |
| W7 | Copy page as Markdown / plain text (right-click menu; converter covered by `npm test`) | M |
| W8 | Emoji: picker, `:word` suggestion, Ctrl+; ; tech icons inline | A |
| W9 | Page link with `[[` and mention with `@`; backlink appears on the target | A |
| W10 | Page font and width options persist per page | A |
| W11 | Spell check underline and suggestions (right-click) | M |

## 5. Blocks
| ID | Scenario | Type |
| --- | --- | --- |
| B1 | Table: add/delete rows and columns, header row, numbered rows | A |
| B2 | Code block: language auto-detect, colours, line numbers, Copy | A |
| B3 | Equation renders (KaTeX), bad input shows an error not a crash | A |
| B4 | Mermaid: renders, bad code shows an error, expand view, export menu | A |
| B5 | Chart block renders | A |
| B6 | Markdown block renders tables and code | A |
| B7 | HTML block renders; interactive (JS) runs in its sandbox only | A |
| B8 | Drawing block opens Excalidraw, saves a shape | A |
| B9 | Mind map block renders and adds a node | A |
| B10 | Image from file / paste; resize; stored locally | M |
| B11 | PlantUML (needs a PlantUML server) | M |

## 6. Terminal blocks and control boards
| ID | Scenario | Type |
| --- | --- | --- |
| C1 | Terminal block runs a command; output, exit code, time; Stop | A |
| C2 | Failing / missing command: red error, "Command not found" explanation | A |
| C3 | Control board: add button through the UI, run it, output tab | A |
| C4 | Two buttons run at once; each keeps its own output | A |
| C5 | "Asks first" pop-up: Esc cancels, Run runs | A |
| C6 | Button with no command shows a message | A |
| C7 | Clear screen (`clear`) clears the output | A |
| C8 | Imported/pasted board asks "Trust and run" | A |
| C9 | Board look: colours, sizes, types, flat, background; persists | A |
| C10 | ssh to a real computer; PowerShell/cmd on Windows (`cls`, `Get-ChildItem`) | M |

## 7. Whiteboard, presentation, web page, tasks
| ID | Scenario | Type |
| --- | --- | --- |
| X1 | Whiteboard page opens; draw a shape; it's saved | A |
| X2 | Presentation: theme gallery, new slide, present mode, Esc | A |
| X3 | Web page: edit code, preview updates, full screen, Esc | A |
| X4 | Tasks: add a task, move it between quadrants, due date | A |
| X5 | Reminders show a desktop notification | M |
| X6 | Presentation: shapes and fill, delete + undo/redo, Comparison layout | A |
| X7 | Presentation: presenter view shows notes, G slide grid, grid view (slide sorter) | A |
| X8 | Presentation: Export PDF saves one page per visible slide (needs the save dialog) | M |

## 8. Look and settings
| ID | Scenario | Type |
| --- | --- | --- |
| L1 | Dark mode toggle (Ctrl+Shift+L) and back | A |
| L2 | App themes picker changes colours | A |
| L3 | Zoom in/out (Ctrl + / Ctrl -) | A |
| L4 | Window controls (minimise, maximise, close to tray) | M |

## 9. Robustness
| ID | Scenario | Type |
| --- | --- | --- |
| R1 | Very long page (2,000 paragraphs) stays responsive | A |
| R2 | No uncaught errors in the console during the whole run | A |
| R3 | Memory doesn't keep growing (`npm run check:memory`) | A |

## Latest run (Linux release build of 1.1.29)
51 automated scenarios, all passing after fixes. Bugs found on the release build:

| Bug | Found by | Fix |
| --- | --- | --- |
| Drawings and whiteboards tried to download fonts from the esm.sh CDN (blocked by the security policy, so nothing left the computer, but 220+ errors per drawing and slower opening) | R2, S3 | The build now points Excalidraw's fallback at the bundled fonts (`vite/offlineFonts.ts`, tested in `tests/build`) |

Test-script issues fixed along the way (not app bugs): the mind map and drawing editors close
with Save (Esc only deselects there); Ctrl +/− are menu shortcuts that synthetic key presses
can't trigger, so zoom is checked with Ctrl + mouse wheel.
