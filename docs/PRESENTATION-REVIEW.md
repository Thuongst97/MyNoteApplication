# Presentations: product review and design (v1.2)

The goal is slides that do what people reach for PowerPoint for, but feel like a modern tool
(Keynote, Pitch): less chrome, actions next to what you're working on, and a calm,
keyboard-friendly flow.

## 1. Review of the current feature (1.1.30)

**What's already good:** 14 premium themes with sample decks, any page block on a slide (charts,
code, diagrams), movable boxes with snapping, slide master, footer and numbering,
transitions and click animations, pen/highlighter/laser while presenting, speaker notes,
hidden slides, and find in slides.

**Limitations and inconveniences, most important first:**

| # | Problem | Who it hurts | Severity |
|---|---|---|---|
| 1 | **No undo for slide actions.** Deleting a slide, moving a box, changing the layout or theme, or applying a background to all slides can't be undone. Ctrl+Z only works inside text. | Everyone | High |
| 2 | **No presenter view.** Notes are only visible in the editor, so when you present you can't see your notes, the next slide or a timer. | Anyone giving a talk | High |
| 3 | **No shapes.** You can't add rectangles, circles, arrows, callout bubbles or stars, which are the basic parts of most diagrams and visual slides. | Visual decks | High |
| 4 | **Only 3 layouts** (title, title & content, blank). No section header, two columns, comparison, quote or big number, so every structured slide is built by hand. | Everyone | Medium |
| 5 | **No way to share a deck outside the app.** There's no export to PDF. | Anyone sending slides | Medium |
| 6 | **No overview of the deck.** There's no grid (slide sorter) view to reorder a long deck, and no way to jump to a slide while presenting. | Long decks, Q&A | Medium |
| 7 | **The object tools move the toolbar.** Selecting a box adds 6 buttons to the top toolbar, so everything after them shifts. The tools are also far from the object they act on. | Everyone | Medium |
| 8 | **Toolbar icons have no labels** below 1420 px of width (the common laptop case). That's 12 unlabeled icons, which makes features hard to find. | New users | Low |
| 9 | **Empty slides look blank** in the slide list (no placeholder hints). | New users | Low |

## 2. Design

Principles: **actions where you look** (a floating toolbar on the selected object), **nothing
irreversible** (undo for everything), **the talk, not the tool** (presenter view, overview),
**sensible structure for free** (layouts).

### 2.1 Undo / redo for the whole deck
- Ctrl+Z, and Ctrl+Shift+Z or Ctrl+Y, undo and redo slide actions: add, delete, duplicate, move, layout, background, theme, footer, master, box move/resize/insert/delete, shapes, ink, and hidden slides.
- Inside a text box, Ctrl+Z keeps undoing typing (the editor's own history). Outside text, it undoes deck actions.
- Undo and Redo buttons at the start of the toolbar, with a hint naming the action ("Undo delete slide").
- History keeps 100 steps per open presentation. A drag counts as one step.

### 2.2 Shapes
- **Insert → Shapes:** rectangle, rounded rectangle, ellipse, triangle, diamond, right arrow, chevron, star, speech bubble, and line.
- A shape is a box with a fixed size. You can resize it in every direction (Shift keeps proportions) and type text in it, centred.
- **Fill** uses the theme accent by default, plus a 10-colour palette and "no fill". **Outline** is none, thin or thick, in any palette colour. Text turns white on dark fills.
- Shapes work everywhere boxes do: slide master, animations ("appear on click"), snapping, arrange, duplicate, and PDF.

### 2.3 Floating object toolbar
When a box or shape is selected, a small toolbar floats just above it:
`Fill ▾ · Outline ▾ (shapes) · Align ▾ · Bring forward · Send backward · Duplicate · Delete`.
The top toolbar no longer changes when something is selected.

### 2.4 Layouts
Added layouts: **Section header**, **Two columns**, **Comparison**, **Quote** and **Big number**.
Each one starts with placeholder text that says what to type, styled by the theme.
"New slide ▾" shows the layouts as small pictures.

### 2.5 Presenter view
- Start it with **Present ▾ → Presenter view** (Alt+F5), or press **S** during a show.
- Screen layout:
  - Left: the current slide, large.
  - Right: the next slide and your speaker notes in a large font (A− / A+).
  - Top: the time elapsed (pause and reset), the clock, and "Slide 3 of 12".
- Pen, laser, black screen and navigation all work as in the normal show.

### 2.6 Overview while presenting and grid view while editing
- **During a show:** **G** (or the grid button) shows every slide as a grid. Click a slide, or use the arrows and Enter, to jump to it. Esc returns to the show.
- **While editing:** the **Grid view** toolbar button shows the whole deck large, for reordering by drag, duplicating and deleting (Delete key). Double-click a slide to edit it.

### 2.7 Export to PDF
- **Present ▾ → Export PDF…** saves one 16:9 page per visible slide, with the theme, footer, master objects, shapes, charts and saved ink.
- It's made on this computer; nothing is sent anywhere.

### 2.8 Smaller polish
- Empty placeholders in thumbnails show faint "Title" and "Text" hints, so new slides aren't blank.

## 3. Out of scope for this version
Rotation, grouping and multi-select, image cropping, a second-monitor presenter window,
audio/video, and PPTX import/export. These are candidates for later versions.

## 4. Verification
- Unit tests for the model: undo history, shapes (normalize, clone, resize), layouts, and presenter helpers (timer, next slide).
- Component tests: the floating toolbar, Ctrl+Z after deleting a slide, the shapes menu, presenter view, and the overview.
- Real-app checks with screenshots: shapes, layouts, presenter view, overview, grid view, and the exported PDF opened and checked.
- The release-build E2E suite gets new scenarios for presentations.
