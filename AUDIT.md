# Aurelia Code — PWA Upgrade & 1% Craft Audit

**Date:** 2026-12-09 · **Scope:** Phase 0 (discovery) → Phase 1 (installable desktop PWA + permissions + icons) → Phases 2–3 (two surgical 1% passes over every script module) → Phase 4 (1% visual polish over every visual aspect) → Phase 5 (verification).

**Constraint compliance:** No frameworks, no dependencies, no architecture changes. One `script.js` ES module (as before), one stylesheet, one HTML file, one service worker. The app grew only in capability: 3,376 → 3,904 lines of script (~15% of which is the new desktop-PWA lifecycle and documentation comments), and 21 icon files. Nothing was rewritten; every change is small, deliberate, and individually listed below.

---

## 1. Phase 0 — Architecture & File Map (as found)

| File | Role | Notes |
|---|---|---|
| `index.html` | App shell, single entry point | Menubar (7 menus + plugin slot), explorer pane, editor stage (tabs, breadcrumbs, find bar, empty state, textarea editor, live preview iframe, plugin overlay), bottom panel, right plugin pane, status bar, palette/modal overlays, hidden inputs |
| `style.css` | All styling | Dark (`#060608` family) + gold (`#d4af37`) token system; razor-thin chrome (26px menubar, 20px statusbar) |
| `script.js` | Entire application (single ES module) | 7 sections: Helpers → EventBus → StorageService → FileSystemManager → CommandRegistry → UIManager → PluginManager → AureliaEditor microkernel; boot at the bottom |
| `manifest.json` | Web app manifest | Minimal; one SVG data-URI icon with combined `any maskable` purpose |
| `sw.js` | Service worker | v4; network-first for everything, runtime-cached 200s |

**Load order & dependencies:** `index.html` → `style.css` + `./script.js` (module, deferred). `script.js` self-instantiates: `AureliaEditor` constructor wires `EventBus → StorageService → FileSystemManager → CommandRegistry → UIManager → PluginManager`, then `init()` registers commands/menus, restores native folder or session, restores plugins, registers the service worker, emits `app:ready`.

**State management:** `StorageService` (localStorage; settings/session/VFS/plugin registry) + `NativeHandleStore` (IndexedDB, native folder handle persistence) + in-memory `UIManager.tabs` (open-tab model with dirty flags).

**File handling:** dual-mode `FileSystemManager` — `virtual` (localStorage-backed VFS) and `native` (File System Access API, auto-save to disk); ZIP export (zero-dependency store-method builder); fallback `<input webkitdirectory>` import.

**PWA gaps found (Phase 0 conclusions):**
1. Icons: inline SVG favicon only — no PNG set, no `favicon.ico`, no apple-touch-icon, no true maskable art → desktop install quality/eligibility issues.
2. Manifest: no `id`, no `display_override`, no `file_handlers`, no `shortcuts`; `theme_color` (gold) mismatched the dark shell; combined `any maskable` purpose.
3. Service worker: runtime cache stored every 200 response including cache-busted query URLs (unbounded growth risk); update flow was passive; registration errors swallowed silently; icons not precached.
4. Permissions: no `launchQueue` consumer (OS file-open), clipboard writes with no fallback, no `navigator.storage.persist()`, no install UX, user-cancelled pickers surfaced as errors in one path.
5. Data-loss window: VFS persistence debounced 250 ms with no flush on unload.

---

## 2. Phase 1 — Installable Desktop PWA, Permissions & Icons

### 2.1 Icon assets (all generated & verified: correct size, non-blank, gold content present)

`icons/` — 21 files, design = the app's own `</>` identity mark (chevrons + slash) in `#d4af37` on `#060608`, with the hairline gold ring from the existing brand geometry:

| Asset | Purpose |
|---|---|
| `icon-16/32/48/72/96/128/144/152/192/384/512.png` | `purpose: "any"` raster ladder; per-size stroke tuning (26–38 units) for legibility at 16px |
| `maskable-192/384/512.png` | `purpose: "maskable"` — full-bleed background, mark at 78% scale inside the 80% circular safe zone |
| `apple-touch-icon.png` (180) | full-bleed for iOS home screen |
| `favicon.ico` (16+32+48 embedded) | legacy browser fallback |
| `favicon.svg` / `icon.svg` | vector favicon + master vector |
| `shortcut-new-file/open-folder/palette.png` (96) | app-shortcut glyphs in the same dark & gold language |

Wired via: `<link rel="icon" type="image/svg+xml">` + `<link rel="icon" sizes="48x48">` (ICO) + `<link rel="apple-touch-icon">` in `index.html`; full entries in the manifest.

### 2.2 Manifest (`manifest.json`)

- Added: `id: "./"`, `display_override: ["window-controls-overlay", "standalone"]` (WCO supported by new CSS, §4), `launch_handler: focus-existing` (single window), `file_handlers` (HTML/CSS/JS/MJS/JSON/MD/SVG/TXT/TS/TSX/JSX/PY/XML/YML/YAML/SH/LOG), `shortcuts` (New File / Open Local Folder / Command Palette — deep-linked via `?cmd=…`, handled by `#handleLaunchUrlCommand`).
- Fixed: `theme_color` `#d4af37` → `#0b0b0e` (matches the menubar — the installed window title bar now blends seamlessly with the app chrome; the `<meta name="theme-color">` and a new `<meta name="color-scheme">` were aligned to match).
- Icons: 11 `any` + 3 `maskable` entries with accurate `sizes`/`type`/`purpose` (the combined `any maskable` entry removed).

### 2.3 Service worker (`sw.js`, v5)

- **Pre-cache:** the complete app shell (26 entries incl. all icons + `plugins.json`) on `install` — activation only after the whole new shell is cached (atomic, never half-updated).
- **Controlled updates:** no auto-`skipWaiting`. A waiting update surfaces as a gold "Reload" toast (12 s); clicking posts `SKIP_WAITING`; `controllerchange` reloads the page exactly once and only when a controller existed before (first install never reloads). If the toast is ignored, the waiting worker still activates on the next app start — nobody is ever stuck on stale assets.
- **Fetch policy (same-origin GET only):** navigations cache-first with silent background refresh; static assets cache-first; **explicit `no-store`/`no-cache` requests (plugin discovery) and query-string URLs (cache-busted plugin imports) bypass the cache entirely** — closing the unbounded-cache-growth hole; non-GET and cross-origin untouched.
- Old caches pruned on `activate`; `clients.claim()`.

### 2.4 Desktop permissions & browser integration (in `script.js`)

| Capability | Implementation |
|---|---|
| **launchQueue** (OS file-open) | `#consumeLaunchQueue` — verifies read permission, 2 MB size guard, de-duplicates the target path, imports into the workspace and opens a tab |
| **File System Access** | `showDirectoryPicker({ id: 'aurelia-root', mode: 'readwrite' })` (remembers last folder per origin); `queryPermission`/`requestPermission` flow already present for restore/reconnect; user-cancelled pickers (`AbortError`) silently handled in both paths; native writes now close their `FileSystemWritableFileStream` in `finally` |
| **Clipboard** | New `copyToClipboard` helper — `navigator.clipboard.writeText` with `execCommand` fallback; used by Copy Path and Copy Guide with success/failure toasts |
| **Persistent storage** | `#requestPersistentStorage` — attempts at boot, retries once on first user gesture; grants logged to Output |
| **Install UX** | `#initInstallUX` — subtle "Install" pill in the menubar on `beforeinstallprompt`; native prompt on click; dismissal remembered for 7 days (no nagging); `appinstalled` → toast + hide |
| **Deep links** | `?cmd=file.new|file.openFolder|view.palette` from app shortcuts, executed after `app:ready`, URL cleaned with `history.replaceState` |

### 2.5 Phase 1 verification gate — PASSED

- `node --check` clean on `script.js` / `sw.js`; `manifest.json` parses; **all 25 asset references across HTML/manifest/SW exist on disk** (script-checked).
- Headless Chromium: SW registered & active; manifest fetches and parses (14 icons, standalone); zero console errors, zero page errors.
- **Offline reload works** — after `set_offline(true)` + reload, the app shell, tree, tabs and editor render from cache.
- Fixed during the gate: `plugins.json` 404 (shipped an empty `[]` discovery file) and an SW runtime-cache rule that would have frozen it (§2.3).
- Every precached URL returns 200 from a local server (verified via served headless run).

---

## 3. Phases 2 & 3 — Script & Module Inventory with Pass #1 / Pass #2 Change Log

Legend: **P1** = Pass #1 improvement, **P2** = Pass #2 improvement (distinct from P1). `[verified]` = individually inspected and confirmed correct — no code delta was needed; the specific verification is stated. "Undo-safe" = rebuilt on `execCommand('insertText'/'delete')`, the same primitive the app's own Edit-menu Undo/Redo uses — previously these all used `ta.value =` which **destroyed the native undo stack**.

### §0 Constants & Helpers

| # | Item | P1 | P2 |
|---|---|---|---|
| 1 | `STORAGE_KEYS` | [verified] frozen; all 4 keys single-consumer | Added `INSTALL_DISMISSED` + `PLUGIN_PREFIX`; removed both magic strings from their call sites |
| 2 | `DEFAULT_SETTINGS` | Added `autoSaveDelay: 600`; wired into the auto-save debounce | Introduced `EDITOR_FONT_MIN/MAX` (10/22) — replaced duplicated literals in sanitize/zoom/settings |
| 3 | `PREVIEWABLE_EXTS` | [verified] all consumers consistent | Added `.markdown` alias + documented renderer per extension |
| 4 | `escapeHtml` | `null` → `''` (was the string "null") | Documented attribute-safety and ordering requirement |
| 5 | `normalizePath` | `null`/`undefined` input guard | Rejects NUL-byte segments |
| 6 | `resolveRelativePath` | `blob:`/`file:` schemes excluded from bundling | Documented traversal clamping (cannot escape the workspace) |
| 7 | `basename` | [verified] trailing-slash + dotfile behavior | [verified] used by every FS operation without throwing on valid names |
| 8 | `dirname` | [verified] `''` for root | [verified] folder-chain loops in 6 call sites |
| 9 | `extOf` | [verified] dotfile → `''` correct | Now feeds the expanded language map + ext-dot colors |
| 10 | `detectLanguage` | [verified] | Added Shell/YAML/XML mappings |
| 11 | `debounce` | Added `.flush()` | Added `.cancel()` |
| 12 | `triggerDownload` | `rel="noopener"` | `try/finally` — URL revoked and anchor removed even if `click()` throws |
| 13 | `crc32` + `CRC32_TABLE` | Hoisted loop bound (hot path) | [verified] standard polynomial, table built once |
| 14 | `buildZipBlob` | 65,535-entry ZIP format guard | [verified] field offsets vs ZIP spec |
| 15 | `copyToClipboard` *(new in Phase 1)* | Created with permission fallback | [verified] both call sites surface failure |
| 16 | `NativeHandleStore` | [verified] | `open()`: `onversionchange → close()` (multi-tab safe) |

### §1 EventBus

| # | Item | P1 | P2 |
|---|---|---|---|
| 1 | `on` | Function-type validation | [verified] returns working off-handle |
| 2 | `once` | Inherits on() validation | [verified] off-before-invoke ordering (a throwing listener cannot double-fire) |
| 3 | `off` | [verified] idempotent | Prunes empty listener sets (memory hygiene) |
| 4 | `emit` | [verified] snapshot iteration + per-listener error isolation | [verified] |
| 5 | `hook` | [verified] | Function-type validation |
| 6 | `applyHooks` | [verified] sequential with error isolation | [verified] |

### §2 StorageService

| # | Item | P1 | P2 |
|---|---|---|---|
| 1 | constructor | Added `#sanitizeSettings` gate (all corrupt/hand-edited settings clamped & typed on load) | [verified] merge order |
| 2 | `readJson` | [verified] malformed JSON → fallback | BOM-tolerant parse |
| 3 | `writeJson` | Distinct `QuotaExceededError` warning | `undefined`-value guard (was silently writing "undefined") |
| 4 | `updateSettings` | Sanitizes every patch merge | Returns the new settings |
| 5 | `resetSettings` | [verified] | [verified] |
| 6 | `saveSession` | [verified] | [verified] |
| 7 | `loadSession` | [verified] | Full shape validation (arrays/strings) with safe defaults |
| 8–12 | `getRaw`/`setRaw`/`removeRaw`/`keys`/`readAll` | [verified] each — null-key, JSON-or-raw tolerance, null-key skip in `keys()` | [verified] |

### §3 FileSystemManager (+ `DEFAULT_WORKSPACE`)

| # | Item | P1 | P2 |
|---|---|---|---|
| 1 | `DEFAULT_WORKSPACE` | [verified] starter content intact | [verified] |
| 2 | constructor | [verified] | [verified] |
| 3 | `#loadVfs` / `#saveVfs` | [verified] | [verified] |
| 4 | `resetVirtualWorkspace` | [verified] emits `fs:ready` for re-render | [verified] |
| 5 | `getNativeRootHandle` | [verified] | [verified] |
| 6 | `tryRestoreNativeDirectory` | [verified] granted/prompt/denied states handled | [verified] |
| 7 | `reconnectPendingDirectory` | AbortError surfaced silently at its UI call site | [verified] gesture-gated `requestPermission` |
| 8 | `#activateNativeHandle` | [verified] | [verified] |
| 9 | `openNativeDirectory` | Picker `id: 'aurelia-root'` — remembers the last folder per origin | [verified] |
| 10 | `importFallbackFileList` | Skips `.DS_Store` / `Thumbs.db` | 8 MB total-size cap with actionable error |
| 11 | `refreshNativeIndex` | [verified] `.git`/`node_modules` exclusion | Per-entry try/catch — one unreadable entry no longer aborts indexing |
| 12 | `#ensureNativeWrite` / `#ensureNativeDir` | [verified] permission + path materialization | [verified] |
| 13 | `listPaths` / `listFolders` | [verified] | [verified] |
| 14 | `listTree` | [verified] | Numeric-aware sort (`file2` before `file10`) |
| 15 | `exists` | [verified] | [verified] |
| 16 | `readFile` | [verified] | 16 MB native-file guard (was freezing on huge files) |
| 17 | `writeFile` | `writable.close()` in `finally` — no locked files when a write throws | [verified] |
| 18 | `createFile` | [verified] | [verified] |
| 19 | `createFolder` | [verified] | Target-exists guard (no silent folder/file collisions) |
| 20 | `delete` | [verified] recursive both modes | [verified] |
| 21 | `rename` | [verified] | Target-exists guard |
| 22 | `exportFile` / `exportWorkspaceZip` | [verified] | [verified] |
| 23 | `search` | Skips >1 MB files in native workspaces | [verified] early exit at `maxHits` |
| 24 | ZIP builder usage | 65k entry guard (item §0.14) | [verified] |

### §4 CommandRegistry

| # | Item | P1 | P2 |
|---|---|---|---|
| 1 | `register` | Warns when overwriting an existing command id | `id` must be a string |
| 2 | `execute` | [verified] | try/catch + `onError` hook (wired to a toast in `init`) — palette/keyboard/status-bar command failures now surface |
| 3 | `list` / constructor | [verified] registration order preserved for palette | [verified] |

### §5 UIManager (all methods, incl. every listener)

| # | Item | P1 | P2 |
|---|---|---|---|
| 1 | constructor state | [verified] | [verified] |
| 2 | `#cacheDom` | Added `btnInstall` | Added `editorStage` (was re-queried per plugin context) |
| 3 | `#bindEvents` — menubar click/hover | [verified] open-on-hover-only-when-open | `aria-expanded` synced on open/close |
| 4 | `#bindEvents` — window click-outside | [verified] closes menus + context menu | [verified] |
| 5 | `#bindEvents` — window `message` | **Security:** only trusts messages from our own preview iframe (`e.source` check) | [verified] |
| 6 | `#bindEvents` — `beforeunload` | **Data-loss fix:** flushes debounced VFS + session persistence on unload | [verified] dirty-tab guard |
| 7 | `#initResizer` | Double-click a resizer to reset that pane to its default size | [verified] listeners removed on mouseup |
| 8 | editor `input` handler | [verified] tab model + autosave chain | [verified] |
| 9 | editor `scroll` sync | `{ passive: true }` | [verified] |
| 10 | editor `keydown` — Tab / Shift+Tab | [verified] selection math | **Undo-safe** indent/dedent via `execCommand` |
| 11 | editor `keydown` — Enter auto-indent | [verified] | **Undo-safe** auto-indent via `execCommand` |
| 12 | editor click/keyup cursor update | [verified] | [verified] |
| 13 | find-bar input/keydown handlers | Remembers the last query between opens | [verified] |
| 14 | palette input handlers | **ArrowUp/Down navigation**, selection state, IME-safe Enter | [verified] |
| 15 | modal backdrop/close | Stale `_modalResolve` resolved before a new modal opens (fixed permanently-hung prompt promises) | Tab **focus trap** while a modal is open |
| 16 | `settings:changed` listener | [verified] | [verified] |
| 17 | `#applySettings` | Clamps `--editor-font-size` / `--editor-tab-size` against corrupt values | [verified] |
| 18 | `defineMenu` | [verified] | [verified] |
| 19 | `#openMenu` | Menu action errors caught + toasted (async-safe) | `aria-expanded` on the trigger |
| 20 | `closeMenus` | [verified] | Resets `aria-expanded` on all triggers |
| 21 | `toggleSidebar` | [verified] | [verified] |
| 22 | `updateWorkspaceHeader` | [verified] | [verified] |
| 23 | `renderTree` | `role=treeitem`, `aria-selected`, `aria-expanded` on rows | [verified] |
| 24 | `#promptNewFileIn` | [verified] | try/catch → user-facing error toast |
| 25 | `#openTreeContextMenu` | `role=menu`/`menuitem`, `type=button` | Context menu also closed by global Escape |
| 26 | `openFile` | `readFile` failure → toast (was an unhandled rejection) | Early-return for already-active file; per-file scroll save/restore |
| 27 | `goToLine` | `Math.trunc` input guard | [verified] clamp + scroll math |
| 28 | `#readLiveContent` | [verified] dirty-tab aware | [verified] |
| 29 | `#revokePreviewBlobs` | [verified] | [verified] |
| 30 | `#buildCssWithImports` | Function replacer (`$`-sequence injection-safe) | [verified] cycle guard |
| 31 | `#buildJsModuleBlobUrl` | [verified] cycle placeholder | [verified] |
| 32 | `#bundleHtmlForPreview` | All four string `replace` calls converted to function replacers | [verified] |
| 33 | `#renderSimpleMarkdown` | Collision-proof placeholder token | [verified] |
| 34 | `renderPreview` | try/catch → toast on bundling failure | [verified] |
| 35 | `togglePreview` | [verified] | [verified] |
| 36 | `#renderActiveEditor` | Resets find state on file switch (stale matches pointed into other files) | Per-file scroll restore |
| 37 | `renderTabs` | `role=tab`, `aria-selected`, dirty state in tooltip, labeled close button | Window title shows `● file — Aurelia Code` when dirty |
| 38 | `closeTab` | [verified] confirm-on-dirty | Find bar hidden when the last tab closes |
| 39 | `closeOtherTabs` / `closeAllTabs` | [verified] iterate over a copy | [verified] |
| 40 | `saveActiveFile` | `savedContent` from the tab model (not the possibly-hidden textarea) | try/catch → "Save failed" toast |
| 41 | `saveAllFiles` | Per-file error tolerance; failure count in the toast | [verified] |
| 42 | `handleFsChanged` | Rename now remaps `previewingFiles` (ghost-preview state) | [verified] |
| 43 | `#syncLineNumbers` | Array+join build (no string concat churn) | Gutter widens for 5+ digit line counts (never clips) |
| 44 | `#updateCursorStatus` | Skips no-op DOM writes + event spam | [verified] |
| 45 | `#persistSession` | [verified] | [verified] |
| 46 | `restoreSession` | Sanitizes `expandedFolders`; caps restored tabs at 20 | [verified] fallback chain |
| 47 | `openFindBar` | Prefills last query when no selection | [verified] |
| 48 | `closeFindBar` | [verified] focus return | [verified] |
| 49 | `#runFind` | Remembers last query; 10,000-match pathological guard | [verified] |
| 50 | `#stepFind` | [verified] wrap-around + scroll-into-view | [verified] |
| 51 | `#replaceOne` | [verified] | Refreshes find when the query changed without stepping |
| 52 | `#replaceAll` | Preserves scroll position | [verified] regex escaping |
| 53 | `#initBottomBuiltins` (console + search tabs) | Workspace search shows a match count (with cap note) | Escape closes the panel from the search input; labeled input |
| 54 | `toggleBottomPanel` | Focus returns to the editor on close | [verified] |
| 55 | `openBottomTab` | [verified] | [verified] |
| 56 | `logOutput` | Auto-scrolls output only when already at bottom | [verified] 250-line cap |
| 57 | `#renderBottomPanel` | [verified] | [verified] |
| 58 | `toggleRightPluginPane` | [verified] | [verified] |
| 59 | `renderRightPluginPane` | **Bug fix:** right resizer now hidden when the last right-panel plugin unloads (orphaned drag handle) | [verified] host persistence |
| 60 | `renderSidebarTabs` | [verified] | [verified] |
| 61 | `switchSidebarTab` | Unknown/corrupt tab id falls back to explorer | [verified] |
| 62 | `openPalette` | Full keyboard navigation (arrows, `aria-activedescendant`, first row preselected) | [verified] |
| 63 | `closePalette` | No-op when already closed; focus returns to the editor | [verified] |
| 64 | `#selectPaletteRow` *(new)* | Created (selection + scroll + ARIA sync) | [verified] |
| 65 | `#renderPalette` | Stable row ids, `role=option`, auto-select first row | Results capped at 50 rows |
| 66 | `showModal` | Resolves any pending modal before opening a new one | Focus trap (Tab cycles inside) |
| 67 | `closeModal` | [verified] resolve-once semantics | Removes the focus-trap listener (no leak) |
| 68 | `prompt` | IME-safe Enter (`isComposing`) | `spellcheck=false`, `autocomplete=off`, `enterkeyhint=done` |
| 69 | `confirm` | OK button focused on open (keyboard path) | [verified] |
| 70 | `toast` | Consecutive-duplicate collapse (+ Phase 1: optional action button) | Stack capped at 5 |

### §6 PluginManager

| # | Item | P1 | P2 |
|---|---|---|---|
| 1 | constructor | [verified] | [verified] |
| 2 | `#bindPluginFileInput` | 2 MB size guard | [verified] input reset in `finally` |
| 3 | `restoreAll` | Skips network discovery when `navigator.onLine === false` (also removes the offline console error) | [verified] per-entry error isolation |
| 4 | `loadFromUrl` | [verified] cache-buster import | URL validation + `http(s)`/`blob:` protocol allowlist |
| 5 | `loadFromCode` | Empty-source guard | [verified] blob URL revoked in `finally` |
| 6 | `register` | Plugin id charset/length validation (`^[\w.-]{1,64}$`) | [verified] duplicate-id unload flow |
| 7 | `unload` | `plugin:unloaded` emitted after state is consistent | [verified] dispose-order (reverse) |
| 8 | `setEnabled` | Reverts persisted state when re-activation fails | [verified] |
| 9 | `#upsertRegistry` | [verified] | Warns when the registry fails to persist |
| 10 | `#disposeAll` | [verified] | [verified] |
| 11 | `#updateStatusCount` | [verified] | [verified] |
| 12 | `openManagerModal` | Remove now requires a confirmation | [verified] escaped rendering |
| 13 | `getPluginGuideText` | Documents the complete editor API (`replaceRange`, `setSelection`, `getViewportLines`) | [verified] |
| 14 | `openGuideModal` | Close button focused | [verified] |

### §7 AureliaEditor

| # | Item | P1 | P2 |
|---|---|---|---|
| 1 | constructor | [verified] wiring order | [verified] |
| 2 | `describePluginAPI` | [verified] | Exposes `pwa` capabilities block for plugins |
| 3 | `createPluginContext.dom` | `editorStage` from the cached map | [verified] |
| 4 | `…state.getSelection` | Exposes `direction` | [verified] |
| 5 | `…events` / `…fs` / `…commands` / `…preview` | [verified] tracked disposables / passthroughs | [verified] |
| 6 | `…editor.setValue` | Undo-stack-safe `setRangeText` (was `value=`, which cleared undo) | [verified] |
| 7 | `…editor.insertText` | [verified] | [verified] |
| 8 | `…editor.replaceRange` | Range clamping + null-safe text | [verified] |
| 9 | `…editor.setSelection` | Clamped to `[0, len]` | [verified] |
| 10 | `…editor.getViewportLines` / `setOverlay` / passthroughs | [verified] | [verified] |
| 11 | `…storage` | [verified] | Keys built from `STORAGE_KEYS.PLUGIN_PREFIX` |
| 12 | `…ui.addStatusItem` | [verified] | `update()` guards detached elements |
| 13 | `…ui.addPluginMenuItem` | [verified] | De-duplicates by entry id |
| 14 | `…ui.addToolbarButton` | [verified] | De-duplicates by DOM id |
| 15 | `…ui.injectCSS` / `addTopMenu` / `addSidebarTab` / `addBottomPanel` / `addRightPanel` | [verified] tracked removal | [verified] |
| 16 | `openFolderFlow` | [verified] AbortError filtered | [verified] fallback-input path |
| 17 | `refreshFolderFlow` / `exportWorkspaceFlow` | [verified] | [verified] |
| 18 | `newFileFlow` | try/catch → "Cannot create file" toast (invalid paths like `../x` were unhandled rejections) | [verified] |
| 19 | `newFolderFlow` | try/catch → toast | [verified] |
| 20 | `focusEditorExec` | [verified] (app already uses `execCommand`) | [verified] |
| 21 | `edit.toggleComment` | Comment-token map (py/sh/yaml/rb/sql `#`/`--`) | Multiline block toggle (all-or-none), undo-safe |
| 22 | `edit.trimSpaces` | [verified] | Undo-safe via `insertText`; no-op when clean; scroll preserved |
| 23 | `edit.duplicateLine` | [verified] | Undo-safe via `insertText` |
| 24 | `view.zoomIn` / `view.zoomOut` | [verified] clamped | Use `EDITOR_FONT_MIN/MAX` constants |
| 25 | `go.line` / `edit.find*` / `file.*` / `view.*` / `plugins.*` commands | `plugins.loadActive` accepts `.mjs` (matching the file input's accept attr) | [verified] |
| 26 | `plugins.createTemplate` | [verified] generated id safe | [verified] |
| 27 | Menu definitions (file/edit/view/go/settings/plugins/help) | [verified] disabled-state bindings | Reset Workspace now gives a success toast |
| 28 | Explorer button bindings | Folder-fallback import errors toasted | [verified] |
| 29 | Global keydown handler | Escape now also closes the context menu and any open modal | IME composition guard (`isComposing`/229) |
| 30 | `#openSettingsModal` | [verified] | Focus first field; Enter saves; font bounds from constants |
| 31 | `#openStorageInspector` | [verified] | Key-count header |
| 32 | `#openShortcutsModal` | [verified] | Sorted by category/title |
| 33 | `#registerServiceWorker` *(new)* | Controlled update flow (toast + guarded reload) | [verified] |
| 34 | `#consumeLaunchQueue` *(new)* | OS file-handler consumer | [verified] |
| 35 | `#handleLaunchUrlCommand` *(new)* | Shortcut deep-linking | [verified] |
| 36 | `#initInstallUX` *(new)* | Unobtrusive install flow | [verified] |
| 37 | `#requestPersistentStorage` *(new)* | Boot + gesture retry | [verified] |
| 38 | `init` | [verified] ordering (native restore → session → plugins → PWA → ready) | Double-boot guard; `commands.onError` wiring |
| 39 | Boot (`app.init()`) | Unhandled boot rejection logged | [verified] |

**Pass #2 regression check:** `node --check` clean; full headless suite re-run with **zero console errors, zero page errors**; palette, find, settings, wrap toggle, tab close, session restore, offline reload all re-verified. Editor undo suite: Tab / Shift+Tab / Enter / Ctrl+/ / Ctrl+D all confirmed individually undoable (previously every one of them destroyed the undo stack).

---

## 4. Phase 4 — Visual Aspect Inventory & 1% Polish Change Log

| # | Aspect (as found) | +1% applied |
|---|---|---|
| 1 | Color tokens & contrast | `--text-muted` `#585866` → `#6b6b7a` — **2.89:1 → 3.87:1** on bg-0 (gutter, timestamps, kbd, chevrons). All other pairs measured: body 16.6:1, dim 6.5–7:1, gold 9.4:1 |
| 2 | Native control rendering | `color-scheme: dark` (token + `<meta>`) — native dropdowns, inputs and scrollbars now match the theme |
| 3 | Typography — editor stack | `SF Mono` added to the mono stack (macOS fidelity) |
| 4 | Typography — numerals | `font-variant-numeric: tabular-nums` on the line-number gutter, find-count and every status-bar item (no jitter) |
| 5 | Typography — tracking | Breadcrumbs `0.01em`; explorer title retuned (see #11) |
| 6 | Scrollbars (cross-browser) | Firefox `scrollbar-width: thin` + `scrollbar-color`; editor `scrollbar-gutter: stable` (no layout jump when a scrollbar appears) |
| 7 | Focus-visible states (was absent app-wide) | Global keyboard-only gold focus ring (`--focus-ring`) on buttons, inputs, tree rows, tabs, menu items, palette rows |
| 8 | Standalone / WCO chrome | `env(titlebar-area-*)` menubar insets, `-webkit-app-region: drag` on the menubar with `no-drag` on every control, `safe-area-inset-top` under standalone/WCO — the menubar doubles as the window title bar |
| 9 | Dropdown/context menus | 90 ms entrance animation (fade + rise), `transform-origin: top left` |
| 10 | Disabled menu items | Opacity 0.4 → 0.45 + `cursor: default` |
| 11 | Explorer header (title was clipped to "WOR…") | **Fixed:** title now fits `WORKSPACE` at the default 190 px — retuned size (9px), tracking (0.04em), action paddings (1px 2px) and zero-gap icon row (measured fit: 62/62 px) |
| 12 | Tree rows | Active-row tint strengthened (gold 0.12) — unmistakable current file; chevron easing 0.12 s |
| 13 | Ext-dots (language colors) | Added ts/tsx/jsx, py, sh/bash, yml/yaml, xml, markdown |
| 14 | Resizers | Eased transitions; calmer hover (0.55), stronger active (0.8) |
| 15 | Tabs | Active tab gets 2 px top radii; dirty dot gently pulses (reduced-motion safe); close button hover pill |
| 16 | Breadcrumbs | Letter-spacing; separators visually quieter |
| 17 | Find & Replace | Tabular match count |
| 18 | Empty state | Monogram gold halo (`drop-shadow`); kbd rendered as key-caps (2 px bottom edge, 3 px radius) |
| 19 | Line-number gutter | Tabular digits + dynamic width (with JS §5.43) for 5+ digit files |
| 20 | Editor selection & caret | Selection tokenized (`--selection`); same gold, now consistent app-wide via global `::selection` |
| 21 | Live preview | Hairline seam (`outline`) between the white iframe and the dark chrome |
| 22 | Bottom panel tabs | Color/border transitions on hover |
| 23 | Status bar | Tabular numerals; clickable items get a soft gold hover pill (negative-margin trick — no layout shift) |
| 24 | Buttons | Tactile `:active` press (`translateY(1px)`) on gold buttons; focus rings (#7) |
| 25 | Inputs | Hover border, calm gold focus halo (2 px shadow), explicit placeholder color |
| 26 | Command palette | Persistent `.selected` row state (matches hover); 110 ms entrance; `aria-activedescendant` from JS §5 |
| 27 | Modals | Entrance animation; focus trap (JS §5.66); `role=dialog` + `aria-modal` + `aria-labelledby` |
| 28 | Toasts | Slide-in (150 ms), max-width, flex layout, gold `.toast-action` chip (for the update-reload CTA) |
| 29 | Plugin cards | Hover border + active halo ring |
| 30 | Motion sensitivity | `@media (prefers-reduced-motion: reduce)` — all animations/transitions effectively disabled |
| 31 | Installed-window behavior | Safe-area padding under `display-mode: standalone/window-controls-overlay`; body `overscroll-behavior: none` (no rubber-banding in the desktop window) |
| 32 | A11y semantics (HTML) | `menubar`/`tablist`/`tree`/`dialog`/`listbox`/`status` roles with labels; toast container `aria-live=polite`; palette/modal dialogs labelled |
| 33 | Tooltips | **Intentionally kept native `title`** — zero-weight, consistent with the app's minimalism (custom tooltip layer rejected as bloat) |
| 34 | Syntax highlighting / active-line highlight | **Intentionally absent** — the textarea core cannot support it without an overlay engine (architecture change, violates the lightweight constraint). Documented, not attempted |

**Visual QA:** all states re-screenshotted (editor, File menu, palette, modal, find bar, toast) and reviewed — layout intact, gold accents consistent, no clipping/overlap; the one genuine defect found (clipped explorer title, #11) was fixed and re-measured.

---

## 5. Phase 5 — PWA & Permissions Checklist (verified)

- [x] `manifest.json` valid JSON; `name`, `short_name`, `description`, `id`, `start_url`, `scope`, `display`, `display_override`, `launch_handler`, `background_color`, `theme_color`, `categories`, 14 icon entries, `file_handlers`, 3 `shortcuts` all present and consistent
- [x] 21 icon files generated, verified (dimensions, non-blank, brand gold present), referenced from HTML + manifest + SW precache with zero broken paths
- [x] Service worker: precaches the full shell; lifecycle clean (install → activate prunes old caches → claim); fetch policy safe (same-origin GET; `no-store` and query-string URLs bypass); `SKIP_WAITING` message channel; controlled update toast; guarded reload
- [x] Registration with error logging + scope alignment (`./sw.js` at root); offline reload verified in headless Chromium
- [x] `launchQueue` consumer with permission query + size guard + collision-safe import; `?cmd=` deep-linking
- [x] Clipboard: permission-denied / insecure-context fallback + user feedback
- [x] `navigator.storage.persist()` at boot + one gesture retry; grant logged to Output
- [x] Install UX: `beforeinstallprompt` → pill, `appinstalled` → toast + hide, 7-day dismissal memory, zero nagging
- [x] Zero console errors / page errors on load (online); offline log noise eliminated (plugin discovery skipped when offline)

## 6. Remaining Risks & Manual Browser Checks

1. **Install from Chrome/Edge desktop** (behind `https://` or localhost) — verify the Install pill appears after a few interactions, the install dialog uses the maskable icon, and the app opens in a standalone window with a draggable title-bar region.
2. **OS file-handler launch** (Chrome/Edge on desktop): after installing, double-click an associated file type (e.g., `.js`, `.md`) in the OS and confirm it opens in the app via the launch queue (Chrome may take a moment to register handlers).
3. **App shortcuts** (right-click the taskbar/dock icon): New File, Open Local Folder, Command Palette.
4. **Update flow**: deploy a `sw.js`/asset change; confirm the gold "Update ready — Reload" toast appears in a running instance and that clicking Reload swaps versions cleanly.
5. **Lighthouse PWA audit** on the deployed HTTPS origin (expected: installable; the single audit known to remain is "redirects HTTP traffic to HTTPS", which is a deployment concern, not an app one).
6. **WCO title bar**: in `window-controls-overlay` display mode, confirm the window controls never overlap the File menu (env-insets handle this) — a quick visual check on Windows.
7. `document.execCommand` (used for undo-safe editor edits, consistent with the app's existing Edit menu) is deprecated in spec but works in all current Chromium/Firefox/Safari builds — if a future browser removes it, Tab/Enter/comment/duplicate edits would still apply (just without undo history); revisit then.
8. **File Handling persistence**: some browsers require the user to re-confirm file-handler permission in site settings after a browser update.

---

*Every change in this audit is individually reversible; no public plugin API surface (`ctx.*`) was altered — only extended additively (`getSelection().direction`, `describePluginAPI().pwa`).*
