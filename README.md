# AmazingDesigner — Local `DESIGN.md` Picker

A zero-dependency, offline-friendly local web app for browsing, previewing, comparing, and copying `DESIGN.md` design systems from [`VoltAgent/awesome-design-md`](https://github.com/VoltAgent/awesome-design-md) (plus your own custom folders).

## Quick Start

```bash
git clone https://github.com/ebench-code/AmazingDesigner.git
cd AmazingDesigner
npm run setup   # clones VoltAgent/awesome-design-md (134 brands)
npm start       # or: node server.mjs
```

Open **http://127.0.0.1:4173** in your browser. (Set `PORT=5000 node server.mjs` to use another port.)

## Features

- **134 Brands Ready Out of the Box**: Automatically scans `awesome-design-md/design-md/` and `design-md/` (custom brands) with categories, color swatches, and instant search.
- **Full-Height Preview + Light/Dark Toggle**:
  - If a brand folder includes `preview.html` (and optionally `preview-dark.html`), loads the static HTML directly in the iframe.
  - Because `VoltAgent/awesome-design-md` moved pre-rendered HTML previews to `getdesign.md` and ships `DESIGN.md` files with structured tokens, brands without `preview.html` get a **live visual specimen** rendered directly from their `DESIGN.md` colors, typography, radii, and component tokens — with working **Light / Dark** toggle and click-to-copy hex swatches.
- **4 View Modes**:
  - **Preview** (full-height iframe + Desktop / 768px / 390px responsive width switcher)
  - **Split** (live preview + draggable divider + raw `DESIGN.md` viewer with inline hex swatches)
  - **DESIGN.md** (full-width raw markdown reader + Download)
  - **Compare** (side-by-side comparison of any two brands with independent Light/Dark toggles)
- **Copy Anywhere**:
  - **Copy DESIGN.md** (`C`): copies raw markdown straight to clipboard.
  - **To Folder…**: writes `DESIGN.md` directly into any local project folder (with overwrite protection).

## Adding Custom Brands

Drop a subfolder into `design-md/`:

```text
design-md/
└── my-brand/
    ├── DESIGN.md
    ├── preview.html       # optional
    └── preview-dark.html  # optional
```

Click the **Rescan** button in the top-left of the sidebar to pick it up immediately.

## Updating `awesome-design-md`

```bash
git -C awesome-design-md pull
```
