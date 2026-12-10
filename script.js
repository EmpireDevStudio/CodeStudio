/**
 * Aurelia Code — Personal Minimalist Editor & Trusted Plugin Microkernel
 * ============================================================================
 *  1. EventBus           -> Pub/Sub events & async middleware hooks
 *  2. StorageService     -> Settings, session & unrestricted localStorage API
 *  3. FileSystemManager  -> Unified Virtual FS + Native Local Folder API + ZIP Export
 *  4. CommandRegistry    -> Commands, keybindings & Command Palette
 *  5. UIManager          -> Top menus, thin folder tree, code viewer, Live Preview & slots
 *  6. PluginManager      -> ES module loader, auto full-permissions & guide
 *  7. AureliaEditor      -> Minimal microkernel wiring everything cleanly
 */

/* ============================================================================
   0. Constants & Helpers
   ============================================================================ */

export const STORAGE_KEYS = Object.freeze({
  VFS: 'aurelia.vfs.v1',
  SETTINGS: 'aurelia.settings.v1',
  SESSION: 'aurelia.session.v1',
  PLUGINS: 'aurelia.plugins.v1',
  INSTALL_DISMISSED: 'aurelia.install.dismissedAt', // install-prompt dismissal timestamp
  PLUGIN_PREFIX: 'aurelia.plugin.' // namespaced per-plugin localStorage keys
});

const DEFAULT_SETTINGS = Object.freeze({
  fontSize: 12.5,
  tabSize: 2,
  wordWrap: false,
  lineNumbers: true,
  autoSave: false,
  autoSaveDelay: 600,
  showStatusBar: true,
  sidebarVisible: true,
  sidebarWidth: 190
});

/* File extensions the Live Preview can render (HTML+CSS+JS bundle, Markdown, SVG) */
const PREVIEWABLE_EXTS = new Set(['html', 'htm', 'md', 'markdown', 'svg']);

/* Editor font-size bounds shared by zoom commands, settings UI and sanitization */
const EDITOR_FONT_MIN = 10;
const EDITOR_FONT_MAX = 22;

const WORKSPACE_CHECK_CATEGORIES = Object.freeze({
  test: ['test', 'test:unit'],
  lint: ['lint'],
  typecheck: ['typecheck', 'type-check'],
  build: ['build']
});
const WORKSPACE_CHECK_SCRIPT_NAME = /^[A-Za-z0-9][A-Za-z0-9:_-]{0,63}$/;

const normalizeWorkspaceCheckRunner = ({ runnerUrl, runnerToken } = {}) => {
  let url;
  try {
    url = new URL(String(runnerUrl || ''));
  } catch {
    throw new Error('Enter the local runner URL, such as http://127.0.0.1:49173.');
  }
  if (
    url.protocol !== 'http:' ||
    url.hostname !== '127.0.0.1' ||
    !url.port ||
    url.username ||
    url.password ||
    (url.pathname !== '/' && url.pathname !== '') ||
    url.search ||
    url.hash
  ) {
    throw new Error('The runner URL must be a plain http://127.0.0.1:<port> loopback address.');
  }
  const token = String(runnerToken || '').trim();
  if (token.length < 32 || token.length > 128) {
    throw new Error('Enter the pairing token printed by the local runner (32–128 characters).');
  }
  return { baseUrl: url.origin, token };
};

const hashWorkspaceManifest = async (sourceBytes) => {
  if (!globalThis.crypto?.subtle) throw new Error('Web Crypto is unavailable; open Aurelia Code on localhost or HTTPS.');
  const digest = await crypto.subtle.digest('SHA-256', sourceBytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
};

/* Escapes text for safe use in text nodes AND quoted attributes (& must be first) */
const escapeHtml = (str = '') =>
  String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

const normalizePath = (p = '') => {
  const parts = String(p ?? '')
    .replaceAll('\\', '/')
    .split('/')
    .filter((s) => s && s !== '.');
  if (parts.some((s) => s === '..' || s.includes('\0'))) throw new Error(`Invalid path: "${p}"`);
  return parts.join('/');
};

/* Resolves a workspace-relative URL against a file. Returns null for external
   schemes; traversal above the workspace root is clamped (can never escape). */
const resolveRelativePath = (fromFile = '', rel = '') => {
  const cleanRel = String(rel).split('?')[0].split('#')[0].trim();
  if (!cleanRel || /^(?:https?:|data:|blob:|file:|mailto:|#|\/\/)/i.test(cleanRel)) return null;
  const base = fromFile ? normalizePath(fromFile).split('/').slice(0, -1) : [];
  for (const seg of cleanRel.replaceAll('\\', '/').split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      if (base.length) base.pop();
    } else {
      base.push(seg);
    }
  }
  return base.join('/');
};

const basename = (p = '') => normalizePath(p).split('/').pop() || '';
const dirname = (p = '') => {
  const parts = normalizePath(p).split('/');
  parts.pop();
  return parts.join('/');
};
const extOf = (p = '') => {
  const n = basename(p);
  const idx = n.lastIndexOf('.');
  return idx > 0 ? n.slice(idx + 1).toLowerCase() : '';
};

const detectLanguage = (p = '') => {
  const map = {
    js: 'JavaScript',
    mjs: 'JavaScript',
    ts: 'TypeScript',
    jsx: 'JSX',
    tsx: 'TSX',
    json: 'JSON',
    html: 'HTML5',
    htm: 'HTML5',
    css: 'CSS3',
    md: 'Markdown',
    markdown: 'Markdown',
    svg: 'SVG',
    py: 'Python',
    sh: 'Shell',
    bash: 'Shell',
    yml: 'YAML',
    yaml: 'YAML',
    xml: 'XML',
    txt: 'Plain Text'
  };
  return map[extOf(p)] || 'Plain Text';
};

const debounce = (fn, ms = 250) => {
  let t;
  const debounced = (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
  debounced.flush = (...args) => {
    clearTimeout(t);
    fn(...args);
  };
  debounced.cancel = () => clearTimeout(t);
  return debounced;
};

const triggerDownload = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  try {
    a.click();
  } finally {
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000); // revoke even if click throws
  }
};

/* Clipboard write with graceful fallback (permission denied / insecure context) */
const copyToClipboard = async (text) => {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to legacy path */
  }
  try {
    const scratch = document.createElement('textarea');
    scratch.value = String(text);
    scratch.setAttribute('readonly', '');
    scratch.style.cssText = 'position:fixed;top:-9999px;opacity:0';
    document.body.appendChild(scratch);
    scratch.select();
    const ok = document.execCommand('copy');
    scratch.remove();
    return ok;
  } catch {
    return false;
  }
};

/* Minimal zero-dependency ZIP (Store / CRC32) builder */
const CRC32_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tbl[i] = c >>> 0;
  }
  return tbl;
})();

const createWorkspaceIdentity = () => {
  const randomId = globalThis.crypto?.randomUUID?.();
  return `ws_${randomId || `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`}`;
};

const crc32 = (bytes) => {
  let c = 0xffffffff;
  const n = bytes.length;
  for (let i = 0; i < n; i++) c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

const buildZipBlob = (entries) => {
  if (entries.length > 0xffff) throw new Error('Too many files for a single ZIP archive.');
  const enc = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { path, content } of entries) {
    const nameBytes = enc.encode(path);
    const dataBytes = enc.encode(content);
    const crc = crc32(dataBytes);

    const lh = new ArrayBuffer(30);
    const lv = new DataView(lh);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);

    localParts.push(new Uint8Array(lh), nameBytes, dataBytes);

    const ch = new ArrayBuffer(46);
    const cv = new DataView(ch);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);

    centralParts.push(new Uint8Array(ch), nameBytes);
    offset += 30 + nameBytes.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new ArrayBuffer(22);
  const ev = new DataView(eocd);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localParts, ...centralParts, new Uint8Array(eocd)], { type: 'application/zip' });
};

/* IndexedDB persistence for native FileSystemDirectoryHandle */
const NativeHandleStore = {
  DB: 'aurelia-handles-v1',
  STORE: 'handles',
  KEY: 'lastRootDir',
  open() {
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) return reject(new Error('No IndexedDB'));
      const req = indexedDB.open(this.DB, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(this.STORE)) req.result.createObjectStore(this.STORE);
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => db.close(); // another tab is upgrading — release gracefully
        resolve(db);
      };
      req.onerror = () => reject(req.error);
    });
  },
  async save(handle) {
    try {
      const db = await this.open();
      await new Promise((res, rej) => {
        const tx = db.transaction(this.STORE, 'readwrite');
        tx.objectStore(this.STORE).put(handle, this.KEY);
        tx.oncomplete = res;
        tx.onerror = () => rej(tx.error);
      });
      db.close();
    } catch {
      /* ignore */
    }
  },
  async load() {
    try {
      const db = await this.open();
      const handle = await new Promise((res, rej) => {
        const tx = db.transaction(this.STORE, 'readonly');
        const req = tx.objectStore(this.STORE).get(this.KEY);
        req.onsuccess = () => res(req.result || null);
        req.onerror = () => rej(req.error);
      });
      db.close();
      return handle;
    } catch {
      return null;
    }
  },
  async clear() {
    try {
      const db = await this.open();
      await new Promise((res) => {
        const tx = db.transaction(this.STORE, 'readwrite');
        tx.objectStore(this.STORE).delete(this.KEY);
        tx.oncomplete = res;
        tx.onerror = res;
      });
      db.close();
    } catch {
      /* ignore */
    }
  }
};

/* ============================================================================
   1. EventBus (Events + Async Middleware Hooks)
   ============================================================================ */

class EventBus {
  constructor() {
    this.listeners = new Map();
    this.hooks = new Map();
  }

  on(event, fn) {
    if (typeof fn !== 'function') throw new TypeError(`EventBus.on("${event}") requires a function`);
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(fn);
    return () => this.off(event, fn);
  }

  once(event, fn) {
    const off = this.on(event, (payload) => {
      off();
      fn(payload);
    });
    return off;
  }

  off(event, fn) {
    const set = this.listeners.get(event);
    if (set) {
      set.delete(fn);
      if (!set.size) this.listeners.delete(event); // prune empty sets
    }
  }

  emit(event, payload) {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of [...set]) {
      try {
        fn(payload);
      } catch (err) {
        console.error(`[EventBus] error in "${event}":`, err);
      }
    }
  }

  hook(name, fn) {
    if (typeof fn !== 'function') throw new TypeError(`EventBus.hook("${name}") requires a function`);
    if (!this.hooks.has(name)) this.hooks.set(name, new Set());
    this.hooks.get(name).add(fn);
    return () => this.hooks.get(name)?.delete(fn);
  }

  async applyHooks(name, value, meta = {}) {
    let curr = value;
    const set = this.hooks.get(name);
    if (!set) return curr;
    for (const fn of [...set]) {
      try {
        const res = await fn(curr, meta);
        if (res !== undefined) curr = res;
      } catch (err) {
        console.error(`[EventBus] hook error in "${name}":`, err);
      }
    }
    return curr;
  }
}

/* ============================================================================
   2. StorageService (Settings, Session & Unrestricted LocalStorage API)
   ============================================================================ */

class StorageService {
  constructor(events) {
    this.events = events;
    this.settings = this.#sanitizeSettings({ ...DEFAULT_SETTINGS, ...this.readJson(STORAGE_KEYS.SETTINGS, {}) });
  }

  /* Defends against hand-edited or corrupt persisted settings */
  #sanitizeSettings(s) {
    const num = (v, d, min, max) => {
      const x = Number(v);
      return Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : d;
    };
    return {
      fontSize: num(s.fontSize, DEFAULT_SETTINGS.fontSize, EDITOR_FONT_MIN, EDITOR_FONT_MAX),
      tabSize: num(s.tabSize, DEFAULT_SETTINGS.tabSize, 1, 8),
      wordWrap: Boolean(s.wordWrap),
      lineNumbers: Boolean(s.lineNumbers),
      autoSave: Boolean(s.autoSave),
      autoSaveDelay: num(s.autoSaveDelay, DEFAULT_SETTINGS.autoSaveDelay, 200, 5000),
      showStatusBar: Boolean(s.showStatusBar),
      sidebarVisible: Boolean(s.sidebarVisible),
      sidebarWidth: num(s.sidebarWidth, DEFAULT_SETTINGS.sidebarWidth, 130, 640)
    };
  }

  readJson(key, fallback = null) {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return fallback;
      return JSON.parse(raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw); // tolerate hand-pasted BOM
    } catch {
      return fallback;
    }
  }

  writeJson(key, value) {
    if (value === undefined) {
      console.warn(`[Storage] Refusing to write undefined for "${key}".`);
      return false;
    }
    try {
      localStorage.setItem(key, JSON.stringify(value));
      this.events.emit('storage:changed', { key, value });
      return true;
    } catch (err) {
      if (err?.name === 'QuotaExceededError') console.warn(`[Storage] Quota exceeded writing "${key}" — free up space or export your workspace.`);
      else console.warn(`[Storage] Failed writing "${key}":`, err);
      return false;
    }
  }

  updateSettings(patch) {
    this.settings = this.#sanitizeSettings({ ...this.settings, ...patch });
    this.writeJson(STORAGE_KEYS.SETTINGS, this.settings);
    this.events.emit('settings:changed', this.settings);
    return this.settings; // handy for chained callers
  }

  resetSettings() {
    this.settings = { ...DEFAULT_SETTINGS };
    this.writeJson(STORAGE_KEYS.SETTINGS, this.settings);
    this.events.emit('settings:changed', this.settings);
  }

  saveSession(session) {
    this.writeJson(STORAGE_KEYS.SESSION, session);
  }

  loadSession() {
    const s = this.readJson(STORAGE_KEYS.SESSION, {
      openTabs: [],
      activeFile: null,
      expandedFolders: ['src', 'plugins']
    });
    if (!s || typeof s !== 'object') return { openTabs: [], activeFile: null, expandedFolders: [] };
    return {
      openTabs: Array.isArray(s.openTabs) ? s.openTabs : [],
      activeFile: typeof s.activeFile === 'string' ? s.activeFile : null,
      expandedFolders: Array.isArray(s.expandedFolders) ? s.expandedFolders : []
    };
  }

  getRaw(key, fallback = null) {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  }

  setRaw(key, value) {
    try {
      const serialized = typeof value === 'string' ? value : JSON.stringify(value);
      localStorage.setItem(key, serialized);
      this.events.emit('storage:changed', { key, value });
      return true;
    } catch (err) {
      console.warn(`[Storage] Failed writing raw "${key}":`, err);
      return false;
    }
  }

  removeRaw(key) {
    localStorage.removeItem(key);
    this.events.emit('storage:changed', { key, removed: true });
  }

  keys(prefix = '') {
    const out = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) out.push(k);
    }
    return out.sort();
  }

  readAll(prefix = '') {
    const out = {};
    for (const k of this.keys(prefix)) out[k] = this.getRaw(k);
    return out;
  }
}

/* ============================================================================
   3. FileSystemManager (Virtual FS + Local Disk Folder API + Export)
   ============================================================================ */

const DEFAULT_WORKSPACE = {
  name: 'workspace',
  folders: ['src', 'plugins'],
  files: {
    'README.md': `# Aurelia Code

Ultra-thin dark & gold code editor engineered for effortless plugin compatibility.

## Features
- **Live Preview**: Open any \`.html\`, \`.md\`, or \`.svg\` file and click **Preview** in the editor bar.
- **Local Folder Auto-Save**: Open a local folder (\`Ctrl+O\`) and all edits & AI-created files auto-save directly to disk.
- **Easy Export**: Export any single file or the entire workspace as a \`.zip\` from the Explorer or File menu.
`,
    'src/app.js': `export function hello(target = 'Aurelia') {
  return \`Hello, \${target}!\`;
}

console.log(hello());
`,
    'plugins/example-wordcount.js': `/**
 * Example Aurelia Plugin (API v1)
 * Trusted Full-Permission Model:
 *   Load via Plugins -> Load Active File as Plugin
 */
export default {
  id: 'example-wordcount',
  name: 'Word Count & Storage Demo',
  version: '1.0.0',
  description: 'Shows live word count in status bar & persists last count to localStorage.',
  apiVersion: '1',
  permissions: ['*'],

  activate(ctx) {
    const item = ctx.ui.addStatusItem({
      id: 'wc',
      align: 'right',
      text: '0 words',
      title: 'Click to view stored metric',
      onClick: () => {
        const last = ctx.storage.get('lastCount', 0);
        ctx.ui.toast(\`Stored word count in localStorage: \${last}\`, 'gold');
      }
    });

    const update = () => {
      const val = ctx.editor.getValue().trim();
      const count = val ? val.split(/\\s+/).length : 0;
      item.update(\`\${count} words\`);
      ctx.storage.set('lastCount', count);
    };

    ctx.events.on('editor:open', update);
    ctx.events.on('editor:change', update);
    ctx.ui.addPluginMenuItem({
      id: 'report',
      label: 'Word Count: Show Current',
      onClick: () => ctx.ui.toast(\`Words: \${ctx.storage.get('lastCount', 0)}\`, 'gold')
    });

    update();
  }
};
`
  }
};

class FileSystemManager {
  constructor(events, storage) {
    this.events = events;
    this.storage = storage;
    this.mode = 'virtual';
    this.rootHandle = null;
    this.pendingHandle = null;
    this.nativeEntries = new Map();
    this.vfs = this.#loadVfs();
    if (!this.vfs.identity) {
      this.vfs.identity = createWorkspaceIdentity();
      this.#saveVfs();
    }
    this.workspaceName = this.vfs.name || 'workspace';
    this.persistDebounced = debounce(() => this.#saveVfs(), 250);
  }

  #loadVfs() {
    const saved = this.storage.readJson(STORAGE_KEYS.VFS);
    if (saved && saved.files && Array.isArray(saved.folders)) return saved;
    return structuredClone(DEFAULT_WORKSPACE);
  }

  #saveVfs() {
    if (this.mode !== 'virtual') return;
    this.storage.writeJson(STORAGE_KEYS.VFS, this.vfs);
  }

  resetVirtualWorkspace() {
    this.persistDebounced.cancel();
    this.mode = 'virtual';
    this.rootHandle = null;
    this.pendingHandle = null;
    this.nativeEntries.clear();
    NativeHandleStore.clear();
    this.vfs = structuredClone(DEFAULT_WORKSPACE);
    this.vfs.identity = createWorkspaceIdentity();
    this.workspaceName = this.vfs.name;
    this.#saveVfs();
    this.events.emit('fs:ready', { mode: 'virtual', workspaceName: this.workspaceName });
  }

  getNativeRootHandle() {
    return this.rootHandle;
  }

  getWorkspaceIdentity() {
    return this.mode === 'virtual' ? this.vfs.identity : null;
  }

  async tryRestoreNativeDirectory() {
    if (!('showDirectoryPicker' in window)) return { status: 'unsupported' };
    const handle = await NativeHandleStore.load();
    if (!handle) return { status: 'none' };
    try {
      const perm = await handle.queryPermission({ mode: 'readwrite' });
      if (perm === 'granted') {
        await this.#activateNativeHandle(handle);
        return { status: 'connected', name: handle.name };
      }
      this.pendingHandle = handle;
      return { status: 'prompt', name: handle.name };
    } catch {
      return { status: 'none' };
    }
  }

  async reconnectPendingDirectory() {
    if (!this.pendingHandle) return false;
    const perm = await this.pendingHandle.requestPermission({ mode: 'readwrite' });
    if (perm !== 'granted') throw new Error('Folder read/write permission denied.');
    const h = this.pendingHandle;
    this.pendingHandle = null;
    await this.#activateNativeHandle(h);
    return true;
  }

  async #activateNativeHandle(handle) {
    this.mode = 'native';
    this.rootHandle = handle;
    this.pendingHandle = null;
    this.workspaceName = handle.name;
    await this.refreshNativeIndex();
    this.events.emit('fs:ready', { mode: 'native', workspaceName: this.workspaceName });
  }

  async openNativeDirectory() {
    if (!('showDirectoryPicker' in window)) return { fallbackNeeded: true };
    const handle = await window.showDirectoryPicker({ id: 'aurelia-root', mode: 'readwrite' });
    const perm = await handle.requestPermission({ mode: 'readwrite' });
    if (perm !== 'granted') throw new Error('Folder read/write permission denied.');

    await NativeHandleStore.save(handle);
    await this.#activateNativeHandle(handle);
    return { fallbackNeeded: false, name: handle.name };
  }

  async importFallbackFileList(fileList) {
    const files = {};
    const folders = new Set();
    let rootName = 'folder';
    let totalBytes = 0;
    const MAX_IMPORT_BYTES = 8 * 1024 * 1024; // localStorage-backed VFS cannot swallow a giant tree

    for (const file of fileList) {
      totalBytes += file.size;
      if (totalBytes > MAX_IMPORT_BYTES) throw new Error('Import exceeds 8 MB — use Open Local Folder instead.');
      const rel = file.webkitRelativePath || file.name;
      const parts = rel.split('/').filter(Boolean);
      if (parts.length > 1) {
        rootName = parts[0];
        parts.shift();
      }
      const p = normalizePath(parts.join('/'));
      if (!p || p.startsWith('.git/') || p.startsWith('node_modules/')) continue;
      if (basename(p) === '.DS_Store' || basename(p) === 'Thumbs.db') continue;

      let dir = dirname(p);
      while (dir) {
        folders.add(dir);
        dir = dirname(dir);
      }
      if (file.size <= 1024 * 1024) files[p] = await file.text();
    }

    this.mode = 'virtual';
    this.rootHandle = null;
    this.vfs = { name: rootName, folders: [...folders].sort(), files };
    this.workspaceName = rootName;
    this.#saveVfs();
    this.events.emit('fs:ready', { mode: 'virtual', workspaceName: rootName });
  }

  async refreshNativeIndex() {
    if (this.mode !== 'native' || !this.rootHandle) return;
    this.nativeEntries.clear();
    const walk = async (dirHandle, prefix = '') => {
      for await (const [name, entry] of dirHandle.entries()) {
        if (name === '.git' || name === 'node_modules') continue;
        const p = prefix ? `${prefix}/${name}` : name;
        try {
          if (entry.kind === 'directory') {
            this.nativeEntries.set(p, { type: 'folder', handle: entry });
            await walk(entry, p);
          } else {
            this.nativeEntries.set(p, { type: 'file', handle: entry });
          }
        } catch {
          /* unreadable entry — keep indexing the rest of the tree */
        }
      }
    };
    await walk(this.rootHandle);
  }

  async #ensureNativeWrite() {
    if (this.mode !== 'native' || !this.rootHandle) return;
    const perm = await this.rootHandle.queryPermission({ mode: 'readwrite' });
    if (perm !== 'granted') {
      const req = await this.rootHandle.requestPermission({ mode: 'readwrite' });
      if (req !== 'granted') throw new Error('Local folder write permission denied.');
    }
  }

  async #ensureNativeDir(dirPath) {
    const clean = normalizePath(dirPath);
    if (!clean) return this.rootHandle;
    let curr = this.rootHandle;
    let accum = '';
    for (const seg of clean.split('/')) {
      accum = accum ? `${accum}/${seg}` : seg;
      curr = await curr.getDirectoryHandle(seg, { create: true });
      if (!this.nativeEntries.has(accum)) this.nativeEntries.set(accum, { type: 'folder', handle: curr });
    }
    return curr;
  }

  listPaths() {
    if (this.mode === 'native') {
      return [...this.nativeEntries.entries()]
        .filter(([, v]) => v.type === 'file')
        .map(([k]) => k)
        .sort();
    }
    return Object.keys(this.vfs.files).sort();
  }

  listFolders() {
    if (this.mode === 'native') {
      return [...this.nativeEntries.entries()]
        .filter(([, v]) => v.type === 'folder')
        .map(([k]) => k)
        .sort();
    }
    return [...this.vfs.folders].sort();
  }

  listTree() {
    const root = { name: this.workspaceName, path: '', type: 'folder', children: [] };
    const map = new Map([['', root]]);
    const ensureFolder = (folderPath) => {
      const clean = normalizePath(folderPath);
      if (map.has(clean)) return map.get(clean);
      const parent = ensureFolder(dirname(clean));
      const node = { name: basename(clean), path: clean, type: 'folder', children: [] };
      parent.children.push(node);
      map.set(clean, node);
      return node;
    };

    for (const f of this.listFolders()) ensureFolder(f);
    for (const p of this.listPaths()) {
      ensureFolder(dirname(p)).children.push({ name: basename(p), path: p, type: 'file' });
    }

    const sortNode = (node) => {
      if (!node.children) return;
      node.children.sort((a, b) =>
        a.type !== b.type
          ? a.type === 'folder'
            ? -1
            : 1
          : a.name.localeCompare(b.name, undefined, { numeric: true }) // file2 sorts before file10
      );
      node.children.forEach(sortNode);
    };
    sortNode(root);
    return root;
  }

  async exists(path) {
    const clean = normalizePath(path);
    if (this.mode === 'native') return this.nativeEntries.has(clean);
    return clean in this.vfs.files || this.vfs.folders.includes(clean);
  }

  async readFile(path) {
    const clean = normalizePath(path);
    if (this.mode === 'native') {
      const entry = this.nativeEntries.get(clean);
      if (!entry || entry.type !== 'file') throw new Error(`File not found: ${clean}`);
      const file = await entry.handle.getFile();
      if (file.size > 16 * 1024 * 1024) throw new Error(`${clean} is too large to open (over 16 MB).`);
      return await file.text();
    }
    if (!(clean in this.vfs.files)) throw new Error(`File not found: ${clean}`);
    return this.vfs.files[clean];
  }

  async writeFile(path, content, source = 'user', emitEvent = true) {
    const clean = normalizePath(path);
    const finalContent = await this.events.applyHooks('file:beforeSave', content, { path: clean, source });

    if (this.mode === 'native') {
      await this.#ensureNativeWrite();
      const parentDir = await this.#ensureNativeDir(dirname(clean));
      const handle = await parentDir.getFileHandle(basename(clean), { create: true });
      const writable = await handle.createWritable();
      try {
        await writable.write(finalContent);
      } finally {
        await writable.close(); // never leave the file locked if a write throws
      }
      this.nativeEntries.set(clean, { type: 'file', handle });
    } else {
      let dir = dirname(clean);
      while (dir) {
        if (!this.vfs.folders.includes(dir)) this.vfs.folders.push(dir);
        dir = dirname(dir);
      }
      this.vfs.files[clean] = finalContent;
      this.persistDebounced();
    }
    if (emitEvent) this.events.emit('fs:changed', { type: 'write', path: clean, content: finalContent, source });
  }

  async createFile(path, content = '', source = 'user') {
    const clean = normalizePath(path);
    if (await this.exists(clean)) throw new Error(`Already exists: ${clean}`);
    await this.writeFile(clean, content, source, false);
    this.events.emit('fs:changed', { type: 'create', path: clean, content, source });
  }

  async createFolder(path, source = 'user') {
    const clean = normalizePath(path);
    if (!clean) return;
    if (await this.exists(clean)) throw new Error(`Already exists: ${clean}`);
    if (this.mode === 'native') {
      await this.#ensureNativeWrite();
      await this.#ensureNativeDir(clean);
    } else {
      let curr = clean;
      while (curr) {
        if (!this.vfs.folders.includes(curr)) this.vfs.folders.push(curr);
        curr = dirname(curr);
      }
      this.persistDebounced();
    }
    this.events.emit('fs:changed', { type: 'mkdir', path: clean, source });
  }

  async delete(path, source = 'user') {
    const clean = normalizePath(path);
    if (this.mode === 'native') {
      await this.#ensureNativeWrite();
      const parentDir = await this.#ensureNativeDir(dirname(clean));
      await parentDir.removeEntry(basename(clean), { recursive: true });
      await this.refreshNativeIndex();
    } else {
      delete this.vfs.files[clean];
      for (const f of Object.keys(this.vfs.files)) {
        if (f.startsWith(`${clean}/`)) delete this.vfs.files[f];
      }
      this.vfs.folders = this.vfs.folders.filter((f) => f !== clean && !f.startsWith(`${clean}/`));
      this.persistDebounced();
    }
    this.events.emit('fs:changed', { type: 'delete', path: clean, source });
  }

  async rename(oldPath, newPath, source = 'user') {
    const from = normalizePath(oldPath);
    const to = normalizePath(newPath);
    if (from === to) return;
    if (await this.exists(to)) throw new Error(`Already exists: ${to}`);

    if (this.mode === 'native') {
      await this.#ensureNativeWrite();
      const entry = this.nativeEntries.get(from);
      if (!entry) throw new Error(`Not found: ${from}`);
      if (entry.type === 'file') {
        const content = await this.readFile(from);
        await this.writeFile(to, content, source, false);
        await this.delete(from, source);
      } else {
        await this.createFolder(to, source);
        for (const cf of this.listPaths().filter((p) => p.startsWith(`${from}/`))) {
          await this.writeFile(`${to}/${cf.slice(from.length + 1)}`, await this.readFile(cf), source, false);
        }
        await this.delete(from, source);
      }
    } else {
      if (from in this.vfs.files) {
        const content = this.vfs.files[from];
        delete this.vfs.files[from];
        await this.writeFile(to, content, source, false);
      } else {
        if (!this.vfs.folders.includes(from)) throw new Error(`Not found: ${from}`);
        this.vfs.folders = this.vfs.folders.map((f) =>
          f === from ? to : f.startsWith(`${from}/`) ? `${to}/${f.slice(from.length + 1)}` : f
        );
        for (const f of Object.keys(this.vfs.files)) {
          if (f.startsWith(`${from}/`)) {
            this.vfs.files[`${to}/${f.slice(from.length + 1)}`] = this.vfs.files[f];
            delete this.vfs.files[f];
          }
        }
        this.persistDebounced();
      }
    }
    this.events.emit('fs:changed', { type: 'rename', path: to, oldPath: from, source });
  }

  async exportFile(path) {
    const clean = normalizePath(path);
    const content = await this.readFile(clean);
    triggerDownload(new Blob([content], { type: 'text/plain;charset=utf-8' }), basename(clean));
    return clean;
  }

  async exportWorkspaceZip() {
    const paths = this.listPaths();
    if (!paths.length) throw new Error('Workspace has no files to export.');
    const entries = [];
    for (const p of paths) {
      entries.push({ path: p, content: await this.readFile(p) });
    }
    const zipBlob = buildZipBlob(entries);
    const safeName = (this.workspaceName || 'workspace').replace(/[^a-zA-Z0-9_-]/g, '_');
    triggerDownload(zipBlob, `${safeName}.zip`);
    return entries.length;
  }

  async search(query, maxHits = 100) {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const hits = [];
    for (const path of this.listPaths()) {
      try {
        if (this.mode === 'native') {
          const entry = this.nativeEntries.get(path);
          const file = entry && (await entry.handle.getFile());
          if (file && file.size > 1024 * 1024) continue; // skip very large files while searching disk folders
        }
        const lines = (await this.readFile(path)).split('\n');
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].toLowerCase().includes(q)) {
            hits.push({ path, line: i + 1, text: lines[i].trim() });
            if (hits.length >= maxHits) return hits;
          }
        }
      } catch {
        /* skip */
      }
    }
    return hits;
  }
}

/* ============================================================================
   4. CommandRegistry
   ============================================================================ */

class CommandRegistry {
  constructor() {
    this.commands = new Map();
  }

  register(cmd) {
    if (!cmd?.id || typeof cmd.id !== 'string' || typeof cmd.run !== 'function') {
      throw new Error('Command requires { id: string, run: function }');
    }
    if (this.commands.has(cmd.id)) console.warn(`[Commands] Overwriting existing command "${cmd.id}"`);
    this.commands.set(cmd.id, cmd);
    return () => this.commands.delete(cmd.id);
  }

  async execute(id, ...args) {
    const cmd = this.commands.get(id);
    if (!cmd) throw new Error(`Unknown command: "${id}"`);
    try {
      return await cmd.run(...args);
    } catch (err) {
      console.error(`[Command] "${id}" failed:`, err);
      this.onError?.(id, err); // optional UI hook, wired by AureliaEditor.init
      throw err;
    }
  }

  list() {
    return [...this.commands.values()];
  }
}

/* ============================================================================
   5. UIManager (Top Menus, Folder Tree, Code Viewer, Live Preview & Slots)
   ============================================================================ */

class UIManager {
  constructor(app) {
    this.app = app;
    this.tabs = new Map();
    this.activeFile = null;
    this.previewingFiles = new Set();
    this.previewBlobUrls = [];
    this.previewErrors = [];
    this.lastPreviewHtml = '';
    this.lastLineCount = 0;
    this.expandedFolders = new Set(['src', 'plugins']);
    this.openMenuId = null;

    this.menus = new Map();
    this.pluginMenuItems = [];
    this.sidebarTabs = new Map();
    this.activeSidebarTab = 'explorer';
    this.bottomTabs = new Map();
    this.activeBottomTab = 'console';
    this.rightPluginTabs = new Map();
    this.rightTabHosts = new Map();
    this.activeRightPluginTab = null;

    this.consoleLogs = [];
    this.findMatches = [];
    this.findIndex = -1;
    this.findCaseSensitive = false;

    this.#cacheDom();
    this.#bindEvents();
    this.#initBottomBuiltins();
    this.#applySettings(this.app.storage.settings);
    this.saveSessionDebounced = debounce(() => this.#persistSession(), 200);
    this.autoSaveDebounced = debounce(() => {
      if (this.app.storage.settings.autoSave && this.activeFile && this.tabs.get(this.activeFile)?.dirty) {
        this.saveActiveFile(true);
      }
    }, this.app.storage.settings.autoSaveDelay || 600);
  }

  #cacheDom() {
    this.el = {
      menuNav: document.getElementById('menu-nav'),
      menuPluginSlot: document.getElementById('menu-plugin-slot'),
      menuDropdown: document.getElementById('menu-dropdown'),
      workspacePill: document.getElementById('workspace-pill'),
      btnReconnectFolder: document.getElementById('btn-reconnect-folder'),
      btnInstall: document.getElementById('btn-install'),

      paneLeft: document.getElementById('pane-left'),
      resizerLeft: document.getElementById('resizer-left'),
      sidebarPluginTabs: document.getElementById('sidebar-plugin-tabs'),
      explorerView: document.getElementById('explorer-view'),
      explorerTitle: document.getElementById('explorer-title'),
      sidebarPluginHost: document.getElementById('sidebar-plugin-host'),
      fileTree: document.getElementById('file-tree'),
      folderFallbackInput: document.getElementById('folder-fallback-input'),
      treeContextMenu: document.getElementById('tree-context-menu'),

      tabsBar: document.getElementById('tabs-bar'),
      editorToolbarSlot: document.getElementById('editor-toolbar-slot'),
      btnTogglePreview: document.getElementById('btn-toggle-preview'),
      breadcrumbs: document.getElementById('breadcrumbs'),
      editorEmpty: document.getElementById('editor-empty'),
      editorContainer: document.getElementById('editor-container'),
      lineNumbers: document.getElementById('line-numbers'),
      codeEditor: document.getElementById('code-editor'),
      editorPluginOverlay: document.getElementById('editor-plugin-overlay'),
      editorStage: document.getElementById('editor-stage'),

      previewContainer: document.getElementById('preview-container'),
      previewPath: document.getElementById('preview-path'),
      previewFrame: document.getElementById('preview-frame'),
      previewMarkdown: document.getElementById('preview-markdown'),

      findBar: document.getElementById('find-bar'),
      findInput: document.getElementById('find-input'),
      findCase: document.getElementById('find-case'),
      findCount: document.getElementById('find-count'),
      replaceInput: document.getElementById('replace-input'),

      resizerBottom: document.getElementById('resizer-bottom'),
      bottomPanel: document.getElementById('bottom-panel'),
      bottomTabs: document.getElementById('bottom-tabs'),
      bottomBody: document.getElementById('bottom-panel-body'),

      resizerRight: document.getElementById('resizer-right'),
      paneRightPlugin: document.getElementById('pane-right-plugin'),
      rightPluginTabs: document.getElementById('right-plugin-tabs'),
      rightPluginBody: document.getElementById('right-plugin-body'),

      statusBar: document.getElementById('statusbar'),
      statusFs: document.getElementById('status-fs'),
      statusPlugins: document.getElementById('status-plugins'),
      statusLeftSlot: document.getElementById('status-left-slot'),
      statusRightSlot: document.getElementById('status-right-slot'),
      statusCursor: document.getElementById('status-cursor'),
      statusIndent: document.getElementById('status-indent'),
      statusLang: document.getElementById('status-lang'),

      palette: document.getElementById('command-palette'),
      paletteInput: document.getElementById('palette-input'),
      paletteResults: document.getElementById('palette-results'),

      modalBackdrop: document.getElementById('modal-backdrop'),
      modalBox: document.getElementById('modal-box'),
      modalTitle: document.getElementById('modal-title'),
      modalBody: document.getElementById('modal-body'),
      modalFooter: document.getElementById('modal-footer'),
      toastContainer: document.getElementById('toast-container')
    };
  }

  #bindEvents() {
    this.el.menuNav.addEventListener('click', (e) => {
      const root = e.target.closest('.menu-root');
      if (!root) return;
      e.stopPropagation();
      const id = root.dataset.menu;
      if (this.openMenuId === id) this.closeMenus();
      else this.#openMenu(id, root);
    });

    this.el.menuNav.addEventListener('mouseover', (e) => {
      if (!this.openMenuId) return;
      const root = e.target.closest('.menu-root');
      if (root && root.dataset.menu !== this.openMenuId) this.#openMenu(root.dataset.menu, root);
    });

    window.addEventListener('click', (e) => {
      if (!e.target.closest('.menu-dropdown') && !e.target.closest('.menu-root')) this.closeMenus();
      if (!e.target.closest('.context-menu')) this.el.treeContextMenu.classList.add('hidden');
    });

    window.addEventListener('message', (e) => {
      if (e.source !== this.el.previewFrame.contentWindow) return; // only trust our own preview iframe
      if (e.data && e.data.source === 'aurelia-preview' && e.data.type === 'error') {
        const entry = {
          file: this.activeFile || '',
          message: String(e.data.message || 'Runtime error'),
          line: e.data.line || null,
          stack: String(e.data.stack || ''),
          ts: Date.now()
        };
        this.previewErrors.push(entry);
        if (this.previewErrors.length > 30) this.previewErrors.shift();
        this.app.events.emit('preview:error', entry);
      }
    });

    window.addEventListener('beforeunload', (e) => {
      // Flush debounced persistence so nothing written is lost on the way out.
      this.app.fs.persistDebounced.flush?.();
      this.saveSessionDebounced.flush?.();
      if ([...this.tabs.values()].some((t) => t.dirty)) {
        e.preventDefault();
        e.returnValue = '';
      }
    });

    this.#initResizer(this.el.resizerLeft, 'left');
    this.#initResizer(this.el.resizerRight, 'right');
    this.#initResizer(this.el.resizerBottom, 'bottom');

    document.getElementById('btn-close-bottom').onclick = () => this.toggleBottomPanel(false);
    document.getElementById('btn-close-right-plugin').onclick = () => this.toggleRightPluginPane(false);
    this.el.statusPlugins.onclick = () => this.app.commands.execute('plugins.manage');
    this.el.statusCursor.onclick = () => this.app.commands.execute('go.line');

    this.el.btnReconnectFolder.onclick = async () => {
      try {
        if (await this.app.fs.reconnectPendingDirectory()) {
          this.el.btnReconnectFolder.classList.add('hidden');
          this.toast(`Connected to local folder: ${this.app.fs.workspaceName}`, 'gold');
        }
      } catch (err) {
        if (err?.name !== 'AbortError') this.toast(err.message, 'error');
      }
    };

    // Preview controls
    this.el.btnTogglePreview.onclick = () => this.togglePreview();
    document.getElementById('btn-preview-code').onclick = () => this.togglePreview(false);
    document.getElementById('btn-preview-refresh').onclick = () => this.renderPreview();
    document.getElementById('btn-preview-popout').onclick = () => {
      if (!this.lastPreviewHtml) return;
      const url = URL.createObjectURL(new Blob([this.lastPreviewHtml], { type: 'text/html' }));
      window.open(url, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    };

    // Editor Input, Indentation & Scroll Sync
    const ta = this.el.codeEditor;
    ta.addEventListener('input', () => {
      if (!this.activeFile) return;
      const tab = this.tabs.get(this.activeFile);
      if (tab) {
        tab.content = ta.value;
        tab.dirty = tab.content !== tab.savedContent;
        this.renderTabs();
      }
      this.#syncLineNumbers();
      this.#updateCursorStatus();
      this.autoSaveDebounced();
      this.app.events.emit('editor:change', { path: this.activeFile, value: ta.value });
    });

    ta.addEventListener('scroll', () => {
      this.el.lineNumbers.scrollTop = ta.scrollTop;
    }, { passive: true });
    ['click', 'keyup'].forEach((ev) => ta.addEventListener(ev, () => this.#updateCursorStatus()));

    ta.addEventListener('keydown', (e) => {
      this.app.events.emit('editor:keydown', { event: e, path: this.activeFile });
      if (e.defaultPrevented) return;

      const indentUnit = ' '.repeat(this.app.storage.settings.tabSize || 2);
      if (e.key === 'Tab') {
        e.preventDefault();
        const s = ta.selectionStart;
        const end = ta.selectionEnd;
        if (e.shiftKey) {
          const lineStart = ta.value.lastIndexOf('\n', s - 1) + 1;
          if (ta.value.slice(lineStart, lineStart + indentUnit.length) === indentUnit) {
            ta.setSelectionRange(lineStart, lineStart + indentUnit.length);
            document.execCommand('delete'); // undoable dedent
            ta.selectionStart = Math.max(lineStart, s - indentUnit.length);
            ta.selectionEnd = Math.max(lineStart, end - indentUnit.length);
            ta.dispatchEvent(new Event('input'));
          }
        } else {
          document.execCommand('insertText', false, indentUnit); // undoable indent
          ta.dispatchEvent(new Event('input'));
        }
      } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
        const s = ta.selectionStart;
        const lineStart = ta.value.lastIndexOf('\n', s - 1) + 1;
        const currentLine = ta.value.slice(lineStart, s);
        const leading = currentLine.match(/^\s*/)?.[0] || '';
        if (leading) {
          e.preventDefault();
          document.execCommand('insertText', false, `\n${leading}`); // undoable auto-indent
          ta.dispatchEvent(new Event('input'));
        }
      }
    });

    // Find & Replace Bar
    this.el.findInput.addEventListener('input', () => this.#runFind());
    this.el.findInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.#stepFind(e.shiftKey ? -1 : 1);
      } else if (e.key === 'Escape') {
        e.stopPropagation();
        this.closeFindBar();
      }
    });
    this.el.findCase.onclick = () => {
      this.findCaseSensitive = !this.findCaseSensitive;
      this.el.findCase.classList.toggle('active', this.findCaseSensitive);
      this.#runFind();
    };
    document.getElementById('find-prev').onclick = () => this.#stepFind(-1);
    document.getElementById('find-next').onclick = () => this.#stepFind(1);
    document.getElementById('find-close').onclick = () => this.closeFindBar();
    document.getElementById('btn-replace-one').onclick = () => this.#replaceOne();
    document.getElementById('btn-replace-all').onclick = () => this.#replaceAll();

    // Command Palette
    document.getElementById('btn-palette').onclick = () => this.openPalette('>');
    this.el.palette.addEventListener('click', (e) => {
      if (e.target === this.el.palette) this.closePalette();
    });
    this.el.paletteInput.addEventListener('input', () => this.#renderPalette());
    this.el.paletteInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        this.closePalette();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const rows = [...this.el.paletteResults.querySelectorAll('.palette-row')];
        if (!rows.length) return;
        const cur = rows.findIndex((r) => r.classList.contains('selected'));
        const next = e.key === 'ArrowDown' ? (cur + 1) % rows.length : (cur - 1 + rows.length) % rows.length;
        this.#selectPaletteRow(rows, next);
      } else if (e.key === 'Enter') {
        if (e.isComposing) return; // don't steal IME confirmation
        e.preventDefault();
        (
          this.el.paletteResults.querySelector('.palette-row.selected') ||
          this.el.paletteResults.querySelector('.palette-row')
        )?.click();
      }
    });

    // Modal Backdrop & Close
    document.getElementById('modal-close').onclick = () => this.closeModal(null);
    this.el.modalBackdrop.addEventListener('click', (e) => {
      if (e.target === this.el.modalBackdrop) this.closeModal(null);
    });

    this.app.events.on('settings:changed', (s) => this.#applySettings(s));
  }

  #applySettings(s) {
    const root = document.documentElement.style;
    root.setProperty('--editor-font-size', `${Math.max(8, Number(s.fontSize) || 12.5)}px`);
    root.setProperty('--editor-tab-size', String(Math.max(1, Math.min(8, Number(s.tabSize) || 2))));
    this.el.codeEditor.classList.toggle('wrap-on', Boolean(s.wordWrap));
    this.el.codeEditor.wrap = s.wordWrap ? 'soft' : 'off';
    this.el.lineNumbers.classList.toggle('hidden', !s.lineNumbers);
    this.el.statusBar.classList.toggle('hidden', !s.showStatusBar);
    this.el.statusIndent.textContent = `Spaces: ${s.tabSize}`;
    this.toggleSidebar(Boolean(s.sidebarVisible), false);
    if (s.sidebarWidth) this.el.paneLeft.style.width = `${s.sidebarWidth}px`;
  }

  #initResizer(handle, target) {
    if (!handle) return;
    handle.addEventListener('mousedown', (e) => {
      e.preventDefault();
      handle.classList.add('active');
      document.body.classList.add(target === 'bottom' ? 'resizing-v' : 'resizing');

      const onMove = (ev) => {
        if (target === 'left') {
          const w = Math.round(Math.min(Math.max(ev.clientX, 130), window.innerWidth * 0.4));
          this.el.paneLeft.style.width = `${w}px`;
          this.app.storage.settings.sidebarWidth = w;
        } else if (target === 'right') {
          const w = Math.round(Math.min(Math.max(window.innerWidth - ev.clientX, 180), window.innerWidth * 0.45));
          this.el.paneRightPlugin.style.width = `${w}px`;
        } else if (target === 'bottom') {
          const rect = document.getElementById('pane-editor').getBoundingClientRect();
          const h = Math.round(Math.min(Math.max(rect.bottom - ev.clientY, 70), rect.height * 0.55));
          this.el.bottomPanel.style.height = `${h}px`;
        }
      };

      const onUp = () => {
        handle.classList.remove('active');
        document.body.classList.remove('resizing', 'resizing-v');
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        if (target === 'left') this.app.storage.updateSettings({ sidebarWidth: this.app.storage.settings.sidebarWidth });
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });

    // Double-click a resizer to snap that pane back to its default size.
    handle.addEventListener('dblclick', () => {
      if (target === 'left') {
        this.el.paneLeft.style.width = `${DEFAULT_SETTINGS.sidebarWidth}px`;
        this.app.storage.updateSettings({ sidebarWidth: DEFAULT_SETTINGS.sidebarWidth });
      } else if (target === 'bottom') {
        this.el.bottomPanel.style.height = '165px';
      } else if (target === 'right') {
        this.el.paneRightPlugin.style.width = '280px';
      }
    });
  }

  /* ---------- Top Menu Bar Registry & Dropdown Rendering ---------- */

  defineMenu(id, getItemsFn) {
    this.menus.set(id, getItemsFn);
  }

  #openMenu(id, triggerRoot) {
    const getItems = this.menus.get(id);
    if (!getItems) return;

    this.closeMenus();
    this.openMenuId = id;
    triggerRoot.classList.add('open');
    triggerRoot.querySelector('.menu-trigger')?.setAttribute('aria-expanded', 'true');

    const rect = triggerRoot.getBoundingClientRect();
    const dd = this.el.menuDropdown;
    dd.innerHTML = '';

    for (const item of getItems()) {
      if (item.type === 'separator') {
        const sep = document.createElement('div');
        sep.className = 'menu-sep';
        dd.appendChild(sep);
      } else if (item.type === 'section') {
        const lbl = document.createElement('div');
        lbl.className = 'menu-section-title';
        lbl.textContent = item.label;
        dd.appendChild(lbl);
      } else {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.disabled = Boolean(item.disabled);
        btn.className = `menu-item ${item.disabled ? 'disabled' : ''}`;
        btn.innerHTML = `
          <span>${escapeHtml(item.label)}</span>
          ${item.shortcut ? `<span class="menu-shortcut">${escapeHtml(item.shortcut)}</span>` : ''}
        `;
        btn.onclick = () => {
          if (item.disabled) return;
          this.closeMenus();
          Promise.resolve(
            item.onClick ? item.onClick() : item.command ? this.app.commands.execute(item.command) : undefined
          ).catch((err) => {
            console.error('[Menu] action failed:', err);
            this.toast(err?.message || 'Action failed', 'error');
          });
        };
        dd.appendChild(btn);
      }
    }

    dd.style.left = `${Math.min(rect.left, window.innerWidth - 235)}px`;
    dd.style.top = `${rect.bottom + 1}px`;
    dd.classList.remove('hidden');
  }

  closeMenus() {
    this.openMenuId = null;
    this.el.menuDropdown.classList.add('hidden');
    this.el.menuNav.querySelectorAll('.menu-root.open').forEach((n) => {
      n.classList.remove('open');
      n.querySelector('.menu-trigger')?.setAttribute('aria-expanded', 'false');
    });
  }

  /* ---------- Folder Structure Tree (Ultra-Thin Left Pane) ---------- */

  toggleSidebar(force, persist = true) {
    const show = force !== undefined ? force : this.el.paneLeft.classList.contains('hidden');
    this.el.paneLeft.classList.toggle('hidden', !show);
    this.el.resizerLeft.classList.toggle('hidden', !show);
    if (persist) this.app.storage.updateSettings({ sidebarVisible: show });
  }

  updateWorkspaceHeader() {
    const { workspaceName, mode } = this.app.fs;
    this.el.workspacePill.textContent = mode === 'native' ? `Local: ${workspaceName}` : workspaceName;
    this.el.explorerTitle.textContent = workspaceName.toUpperCase();
    this.el.statusFs.textContent = mode === 'native' ? `Local: ${workspaceName}` : `VFS: ${workspaceName}`;
  }

  renderTree() {
    const tree = this.app.fs.listTree();
    const container = this.el.fileTree;
    container.innerHTML = '';

    const renderNode = (node, depth = 0) => {
      if (node.path !== '') {
        const row = document.createElement('div');
        row.className = `tree-row ${node.path === this.activeFile ? 'active' : ''}`;
        row.setAttribute('role', 'treeitem');
        row.setAttribute('aria-selected', String(node.path === this.activeFile));
        row.style.paddingLeft = `${6 + depth * 10}px`;
        row.title = node.path;

        if (node.type === 'folder') {
          const isOpen = this.expandedFolders.has(node.path);
          row.setAttribute('aria-expanded', String(isOpen));
          row.innerHTML = `
            <span class="tree-chevron ${isOpen ? 'open' : ''}">›</span>
            <span class="tree-label">${escapeHtml(node.name)}</span>
            <span class="tree-row-hover">
              <button class="micro-btn" data-act="new-file" title="New file">+</button>
            </span>
          `;
          row.onclick = (e) => {
            const act = e.target.closest('[data-act]')?.dataset.act;
            if (act === 'new-file') return this.#promptNewFileIn(node.path);
            if (isOpen) this.expandedFolders.delete(node.path);
            else this.expandedFolders.add(node.path);
            this.renderTree();
            this.saveSessionDebounced();
          };
          row.oncontextmenu = (e) => this.#openTreeContextMenu(e, node);
          container.appendChild(row);
          if (isOpen) node.children.forEach((child) => renderNode(child, depth + 1));
        } else {
          row.innerHTML = `
            <span class="ext-dot ${escapeHtml(extOf(node.name))}"></span>
            <span class="tree-label">${escapeHtml(node.name)}</span>
          `;
          row.onclick = () => this.openFile(node.path);
          row.oncontextmenu = (e) => this.#openTreeContextMenu(e, node);
          container.appendChild(row);
        }
      } else {
        node.children.forEach((child) => renderNode(child, 0));
      }
    };

    renderNode(tree, 0);
  }

  async #promptNewFileIn(folderPath) {
    const name = await this.prompt({ title: 'New File', label: `Inside ${folderPath}/`, placeholder: 'file.js' });
    if (!name) return;
    const target = `${folderPath}/${name}`;
    try {
      await this.app.fs.createFile(target, '');
      this.expandedFolders.add(folderPath);
      await this.openFile(target);
    } catch (err) {
      this.toast(`Cannot create file: ${err.message}`, 'error');
    }
  }

  #openTreeContextMenu(e, node) {
    e.preventDefault();
    const menu = this.el.treeContextMenu;
    const actions = [];
    if (node.type === 'folder') {
      actions.push({ label: 'New File Here', fn: () => this.#promptNewFileIn(node.path) });
      actions.push({
        label: 'New Subfolder',
        fn: async () => {
          const name = await this.prompt({ title: 'New Folder', label: `Inside ${node.path}/`, placeholder: 'sub' });
          if (name) {
            try {
              await this.app.fs.createFolder(`${node.path}/${name}`);
              this.expandedFolders.add(node.path);
            } catch (err) {
              this.toast(`Cannot create folder: ${err.message}`, 'error');
            }
          }
        }
      });
    } else {
      if (PREVIEWABLE_EXTS.has(extOf(node.path))) {
        actions.push({
          label: 'Open & Preview',
          fn: async () => {
            await this.openFile(node.path);
            this.togglePreview(true);
          }
        });
      }
      actions.push({
        label: 'Export File…',
        fn: async () => {
          await this.app.fs.exportFile(node.path);
          this.toast(`Exported ${basename(node.path)}`, 'gold');
        }
      });
    }
    actions.push({
      label: 'Rename',
      fn: async () => {
        const next = await this.prompt({ title: 'Rename', label: 'New path', value: node.path });
        if (next && next !== node.path) {
          try {
            await this.app.fs.rename(node.path, next);
          } catch (err) {
            this.toast(`Rename failed: ${err.message}`, 'error');
          }
        }
      }
    });
    actions.push({
      label: 'Copy Path',
      fn: async () => {
        const ok = await copyToClipboard(node.path);
        this.toast(ok ? 'Path copied' : 'Copy failed — clipboard unavailable', ok ? 'info' : 'error');
      }
    });
    actions.push({
      label: 'Delete',
      fn: async () => {
        const ok = await this.confirm({ title: 'Delete', message: `Delete "${node.path}"?`, confirmLabel: 'Delete' });
        if (ok) {
          try {
            await this.app.fs.delete(node.path);
          } catch (err) {
            this.toast(`Delete failed: ${err.message}`, 'error');
          }
        }
      }
    });

    menu.innerHTML = '';
    menu.setAttribute('role', 'menu');
    for (const a of actions) {
      const btn = document.createElement('button');
      btn.className = 'menu-item';
      btn.type = 'button';
      btn.setAttribute('role', 'menuitem');
      btn.textContent = a.label;
      btn.onclick = () => {
        menu.classList.add('hidden');
        a.fn();
      };
      menu.appendChild(btn);
    }
    menu.style.left = `${Math.min(e.clientX, window.innerWidth - 220)}px`;
    menu.style.top = `${Math.min(e.clientY, window.innerHeight - 190)}px`;
    menu.classList.remove('hidden');
  }

  /* ---------- Tabs, Code Viewer & Embedded Live Preview ---------- */

  async openFile(path, targetLine = null) {
    const clean = normalizePath(path);
    if (this.activeFile === clean && this.tabs.has(clean) && !targetLine) return; // already showing
    const prevTab = this.activeFile ? this.tabs.get(this.activeFile) : null;
    if (prevTab) {
      prevTab.scrollTop = this.el.codeEditor.scrollTop; // remember scroll per file
      prevTab.scrollLeft = this.el.codeEditor.scrollLeft;
    }
    if (!this.tabs.has(clean)) {
      let content;
      try {
        content = await this.app.fs.readFile(clean);
      } catch (err) {
        this.toast(`Cannot open ${clean}: ${err.message}`, 'error');
        return;
      }
      this.tabs.set(clean, { path: clean, content, savedContent: content, dirty: false });
    }
    this.activeFile = clean;

    let dir = dirname(clean);
    while (dir) {
      this.expandedFolders.add(dir);
      dir = dirname(dir);
    }

    await this.#renderActiveEditor();
    this.renderTabs();
    this.renderTree();
    this.saveSessionDebounced();
    this.app.events.emit('editor:open', { path: clean });

    if (targetLine && targetLine > 0) this.goToLine(targetLine);
  }

  goToLine(lineNum) {
    if (this.activeFile && this.previewingFiles.has(this.activeFile)) {
      this.togglePreview(false);
    }
    const ta = this.el.codeEditor;
    const lines = ta.value.split('\n');
    const idx = Math.max(0, Math.min(Math.trunc(lineNum) - 1, lines.length - 1));
    let pos = 0;
    for (let i = 0; i < idx; i++) pos += lines[i].length + 1;
    ta.focus();
    ta.setSelectionRange(pos, pos);
    const lh = parseFloat(getComputedStyle(ta).lineHeight) || 19;
    ta.scrollTop = Math.max(0, idx * lh - ta.clientHeight / 3);
    this.#updateCursorStatus();
  }

  async #readLiveContent(path) {
    const clean = normalizePath(path);
    if (this.tabs.has(clean)) return this.tabs.get(clean).content;
    return await this.app.fs.readFile(clean);
  }

  #revokePreviewBlobs() {
    for (const u of this.previewBlobUrls) URL.revokeObjectURL(u);
    this.previewBlobUrls = [];
  }

  async #buildCssWithImports(cssPath, seen = new Set()) {
    if (seen.has(cssPath)) return '';
    seen.add(cssPath);
    let css = await this.#readLiveContent(cssPath);
    const matches = [...css.matchAll(/@import\s+(?:url\(\s*)?['"]([^'"]+)['"]\s*\)?\s*;/g)];
    for (const m of matches) {
      const target = resolveRelativePath(cssPath, m[1]);
      if (target && (await this.app.fs.exists(target))) {
        const sub = await this.#buildCssWithImports(target, seen);
        css = css.replace(m[0], () => sub); // function replacer — no '$'-sequence interpolation
      }
    }
    return css;
  }

  async #buildJsModuleBlobUrl(jsPath, cache = new Map()) {
    if (cache.has(jsPath)) return cache.get(jsPath);
    let code = await this.#readLiveContent(jsPath);
    const placeholder = '__PENDING__';
    cache.set(jsPath, placeholder);

    const staticRe = /(from\s+['"]|import\s+['"])([^'"]+)(['"])/g;
    const dynRe = /(import\(\s*['"])([^'"]+)(['"]\s*\))/g;

    const replaceAsync = async (str, re) => {
      const parts = [];
      let last = 0;
      for (const m of str.matchAll(re)) {
        parts.push(str.slice(last, m.index));
        const target = resolveRelativePath(jsPath, m[2]);
        if (target && (await this.app.fs.exists(target))) {
          const blobUrl = await this.#buildJsModuleBlobUrl(target, cache);
          parts.push(`${m[1]}${blobUrl}${m[3]}`);
        } else {
          parts.push(m[0]);
        }
        last = m.index + m[0].length;
      }
      parts.push(str.slice(last));
      return parts.join('');
    };

    code = await replaceAsync(code, staticRe);
    code = await replaceAsync(code, dynRe);

    const blobUrl = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    this.previewBlobUrls.push(blobUrl);
    cache.set(jsPath, blobUrl);
    return blobUrl;
  }

  async #bundleHtmlForPreview(htmlPath) {
    this.#revokePreviewBlobs();
    let html = await this.#readLiveContent(htmlPath);
    const modCache = new Map();

    // 1. Inline relative <link rel="stylesheet" href="...">
    const linkMatches = [...html.matchAll(/<link\b[^>]*>/gi)];
    for (const m of linkMatches) {
      const tag = m[0];
      if (!/rel\s*=\s*['"]?stylesheet['"]?/i.test(tag)) continue;
      const hrefM = tag.match(/href\s*=\s*['"]([^'"]+)['"]/i);
      if (!hrefM) continue;
      const target = resolveRelativePath(htmlPath, hrefM[1]);
      if (target && (await this.app.fs.exists(target))) {
        try {
          const css = await this.#buildCssWithImports(target);
          html = html.replace(tag, () => `<style data-aurelia-src="${escapeHtml(target)}">\n${css}\n</style>`);
        } catch {
          /* leave original tag if unreadable */
        }
      }
    }

    // 2. Inline or Blob-bundle relative <script src="...">...</script>
    const scriptMatches = [...html.matchAll(/<script\b([^>]*)>\s*<\/script>/gi)];
    for (const m of scriptMatches) {
      const fullTag = m[0];
      const attrs = m[1] || '';
      const srcM = attrs.match(/src\s*=\s*['"]([^'"]+)['"]/i);
      if (!srcM) continue;
      const target = resolveRelativePath(htmlPath, srcM[1]);
      if (!target || !(await this.app.fs.exists(target))) continue;

      const isModule = /type\s*=\s*['"]?module['"]?/i.test(attrs);
      try {
        if (isModule) {
          const blobUrl = await this.#buildJsModuleBlobUrl(target, modCache);
          const nextTag = fullTag.replace(srcM[1], blobUrl);
          html = html.replace(fullTag, () => nextTag);
        } else {
          const js = (await this.#readLiveContent(target)).replace(/<\/script>/gi, '<\\/script>');
          html = html.replace(fullTag, () => `<script data-aurelia-src="${escapeHtml(target)}">\n${js}\n</script>`);
        }
      } catch {
        /* leave original */
      }
    }

    // 3. Rewrite relative <img src="..."> for SVG/text images in workspace
    const imgMatches = [...html.matchAll(/<img\b[^>]*src\s*=\s*['"]([^'"]+)['"][^>]*>/gi)];
    for (const m of imgMatches) {
      const target = resolveRelativePath(htmlPath, m[1]);
      if (target && extOf(target) === 'svg' && (await this.app.fs.exists(target))) {
        const svg = await this.#readLiveContent(target);
        const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
        html = html.replace(m[0], () => m[0].replace(m[1], () => uri));
      }
    }

    const errHook = `<script>(function(){var s=function(m,l,st){try{window.parent.postMessage({source:'aurelia-preview',type:'error',message:String(m),line:l||null,stack:String(st||'')},'*')}catch(_){}};window.addEventListener('error',function(e){s(e.message,e.lineno,e.error&&e.error.stack)});window.addEventListener('unhandledrejection',function(e){s('UnhandledRejection: '+(e.reason&&e.reason.message||e.reason),null,e.reason&&e.reason.stack)});var oe=console.error;console.error=function(){s([].slice.call(arguments).join(' '));return oe.apply(console,arguments)};})();<\/script>`;
    if (/<head\b[^>]*>/i.test(html)) html = html.replace(/<head\b[^>]*>/i, (m) => m + errHook);
    else html = errHook + html;
    return html;
  }

  #renderSimpleMarkdown(md = '') {
    const blocks = [];
    const token = `@@AURELIA_MD_${Date.now().toString(36)}`; // collision-proof placeholder prefix
    const stripped = md.replace(/```([\w-]*)\r?\n([\s\S]*?)```/g, (_, lang, code) => {
      const i = blocks.length;
      blocks.push(`<pre><code>${escapeHtml(code.replace(/\n$/, ''))}</code></pre>`);
      return `${token}_${i}@@`;
    });

    let html = escapeHtml(stripped)
      .replace(/^###\s+(.+)$/gm, '<h3>$1</h3>')
      .replace(/^##\s+(.+)$/gm, '<h2>$1</h2>')
      .replace(/^#\s+(.+)$/gm, '<h1>$1</h1>')
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/^\-\s+(.+)$/gm, '<li>$1</li>')
      .replace(/(<li>[\s\S]*?<\/li>)/g, '<ul>$1</ul>')
      .replace(/\n{2,}/g, '</p><p>')
      .replace(/\n/g, '<br>');

    html = `<p>${html}</p>`.replace(new RegExp(`${token}_(\\d+)@@`, 'g'), (_, i) => blocks[Number(i)]);
    return html;
  }

  async renderPreview() {
    if (!this.activeFile) return;
    this.previewErrors = [];
    const path = this.activeFile;
    const ext = extOf(path);
    this.el.previewPath.textContent = path;

    if (ext === 'md' || ext === 'markdown') {
      this.el.previewFrame.classList.add('hidden');
      this.el.previewMarkdown.classList.remove('hidden');
      const md = await this.#readLiveContent(path);
      this.el.previewMarkdown.innerHTML = this.#renderSimpleMarkdown(md);
      this.lastPreviewHtml = `<!DOCTYPE html><html><body style="background:#060608;color:#e8e8ed;font-family:sans-serif;padding:24px;max-width:860px;margin:auto;">${this.el.previewMarkdown.innerHTML}</body></html>`;
    } else if (ext === 'svg') {
      this.el.previewMarkdown.classList.add('hidden');
      this.el.previewFrame.classList.remove('hidden');
      const svg = await this.#readLiveContent(path);
      const doc = `<!DOCTYPE html><html><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#111116;">${svg}</body></html>`;
      this.lastPreviewHtml = doc;
      this.el.previewFrame.srcdoc = doc;
    } else {
      this.el.previewMarkdown.classList.add('hidden');
      this.el.previewFrame.classList.remove('hidden');
      try {
        const bundled = await this.#bundleHtmlForPreview(path);
        this.lastPreviewHtml = bundled;
        this.el.previewFrame.srcdoc = bundled;
      } catch (err) {
        this.toast(`Preview failed: ${err.message}`, 'error');
      }
    }
  }

  async togglePreview(force) {
    if (!this.activeFile) return;
    const ext = extOf(this.activeFile);
    if (!PREVIEWABLE_EXTS.has(ext)) {
      this.toast('Preview is available for HTML, Markdown, and SVG files.');
      return;
    }
    const isCurrently = this.previewingFiles.has(this.activeFile);
    const next = force !== undefined ? force : !isCurrently;
    if (next) this.previewingFiles.add(this.activeFile);
    else this.previewingFiles.delete(this.activeFile);
    await this.#renderActiveEditor();
  }

  async #renderActiveEditor() {
    const tab = this.activeFile ? this.tabs.get(this.activeFile) : null;
    if (!tab) {
      this.el.editorEmpty.classList.remove('hidden');
      this.el.editorContainer.classList.add('hidden');
      this.el.previewContainer.classList.add('hidden');
      this.el.btnTogglePreview.classList.add('hidden');
      this.el.breadcrumbs.innerHTML = `<span class="crumb-muted">No file open</span>`;
      this.el.statusLang.textContent = 'Plain Text';
      this.el.statusCursor.textContent = 'Ln 1, Col 1';
      return;
    }

    this.el.editorEmpty.classList.add('hidden');
    const isPreviewable = PREVIEWABLE_EXTS.has(extOf(tab.path));
    const isPreview = isPreviewable && this.previewingFiles.has(tab.path);

    this.el.btnTogglePreview.classList.toggle('hidden', !isPreviewable);
    this.el.btnTogglePreview.classList.toggle('active', isPreview);
    this.el.btnTogglePreview.textContent = isPreview ? 'Code' : 'Preview';

    this.el.codeEditor.value = tab.content;
    this.el.codeEditor.scrollTop = tab.scrollTop || 0; // restore per-file scroll
    this.el.codeEditor.scrollLeft = tab.scrollLeft || 0;
    this.#syncLineNumbers();
    this.#updateCursorStatus();
    this.el.statusLang.textContent = detectLanguage(tab.path);
    // Reset find state so stale matches never point into a different file.
    this.findMatches = [];
    this.findIndex = -1;
    this.el.findCount.textContent = '0/0';
    if (!this.el.findBar.classList.contains('hidden') && this.el.findInput.value) this.#runFind();

    const segs = tab.path.split('/');
    this.el.breadcrumbs.innerHTML = segs
      .map((s, i) =>
        i === segs.length - 1
          ? `<span class="crumb-current">${escapeHtml(s)}</span>`
          : `<span>${escapeHtml(s)}</span><span>/</span>`
      )
      .join('');

    if (isPreview) {
      this.el.editorContainer.classList.add('hidden');
      this.el.previewContainer.classList.remove('hidden');
      await this.renderPreview();
    } else {
      this.el.previewContainer.classList.add('hidden');
      this.el.editorContainer.classList.remove('hidden');
    }
  }

  renderTabs() {
    document.title = this.activeFile
      ? `${this.tabs.get(this.activeFile)?.dirty ? '● ' : ''}${basename(this.activeFile)} — Aurelia Code`
      : 'Aurelia Code';
    this.el.tabsBar.innerHTML = '';
    for (const tab of this.tabs.values()) {
      const el = document.createElement('div');
      el.className = `editor-tab ${tab.path === this.activeFile ? 'active' : ''}`;
      el.title = tab.path + (tab.dirty ? ' — unsaved changes' : '');
      el.setAttribute('role', 'tab');
      el.setAttribute('aria-selected', String(tab.path === this.activeFile));
      el.innerHTML = `
        <span class="ext-dot ${escapeHtml(extOf(tab.path))}"></span>
        <span class="tab-name">${escapeHtml(basename(tab.path))}</span>
        ${tab.dirty ? '<span class="tab-dirty" title="Unsaved"></span>' : ''}
        <button class="tab-close" title="Close" aria-label="Close tab">×</button>
      `;
      el.onmousedown = (e) => {
        if (e.button === 1) {
          e.preventDefault();
          this.closeTab(tab.path);
        }
      };
      el.onclick = (e) => {
        if (e.target.closest('.tab-close')) {
          this.closeTab(tab.path);
          return;
        }
        this.openFile(tab.path);
      };
      this.el.tabsBar.appendChild(el);
    }
  }

  async closeTab(path, force = false) {
    if (!path || !this.tabs.has(path)) return;
    const tab = this.tabs.get(path);
    if (tab.dirty && !force) {
      const discard = await this.confirm({
        title: 'Unsaved Changes',
        message: `Discard unsaved changes in "${path}"?`,
        confirmLabel: 'Discard'
      });
      if (!discard) return;
    }
    this.tabs.delete(path);
    this.previewingFiles.delete(path);
    if (this.activeFile === path) {
      const rest = [...this.tabs.keys()];
      this.activeFile = rest.length ? rest[rest.length - 1] : null;
      await this.#renderActiveEditor();
    }
    if (!this.tabs.size) this.el.findBar.classList.add('hidden'); // nothing left to search
    this.renderTabs();
    this.renderTree();
    this.saveSessionDebounced();
    this.app.events.emit('editor:close', { path });
  }

  async closeOtherTabs(keepPath) {
    for (const p of [...this.tabs.keys()]) {
      if (p !== keepPath) await this.closeTab(p);
    }
  }

  async closeAllTabs() {
    for (const p of [...this.tabs.keys()]) {
      await this.closeTab(p);
    }
  }

  async saveActiveFile(silent = false) {
    if (!this.activeFile) return;
    const tab = this.tabs.get(this.activeFile);
    if (!tab) return;
    try {
      await this.app.fs.writeFile(tab.path, tab.content, 'user');
    } catch (err) {
      this.toast(`Save failed: ${err.message}`, 'error');
      return;
    }
    tab.savedContent = tab.content; // trust the tab model, not the (possibly hidden) textarea
    tab.dirty = false;
    this.renderTabs();
    this.app.events.emit('editor:save', { path: tab.path });
    if (!silent) this.toast(`Saved ${tab.path}`, 'gold');
  }

  async saveAllFiles() {
    let saved = 0;
    let failed = 0;
    for (const tab of this.tabs.values()) {
      if (tab.dirty) {
        try {
          await this.app.fs.writeFile(tab.path, tab.content, 'user');
          tab.savedContent = tab.content;
          tab.dirty = false;
          saved++;
        } catch {
          failed++;
        }
      }
    }
    this.renderTabs();
    this.toast(
      saved ? `Saved ${saved} file(s)${failed ? `, ${failed} failed` : ''}` : 'All files already saved',
      failed ? 'error' : 'gold'
    );
  }

  handleFsChanged(evt) {
    const { type, path, oldPath, content, source } = evt;
    if ((type === 'create' || type === 'write') && path && source !== 'user') {
      let dir = dirname(path);
      while (dir) {
        this.expandedFolders.add(dir);
        dir = dirname(dir);
      }
    }
    if (type === 'write' && this.tabs.has(path) && source !== 'user') {
      const tab = this.tabs.get(path);
      tab.content = content;
      tab.savedContent = content;
      tab.dirty = false;
      if (this.activeFile === path) this.#renderActiveEditor();
      this.renderTabs();
    } else if (type === 'delete') {
      for (const p of [...this.tabs.keys()]) {
        if (p === path || p.startsWith(`${path}/`)) this.closeTab(p, true);
      }
    } else if (type === 'rename' && oldPath) {
      if (this.previewingFiles.has(oldPath)) {
        this.previewingFiles.delete(oldPath);
        this.previewingFiles.add(path);
      }
      if (this.tabs.has(oldPath)) {
        const t = this.tabs.get(oldPath);
        this.tabs.delete(oldPath);
        t.path = path;
        this.tabs.set(path, t);
        if (this.activeFile === oldPath) this.activeFile = path;
        this.#renderActiveEditor();
        this.renderTabs();
      }
    }
    this.renderTree();
  }

  #syncLineNumbers() {
    const count = (this.el.codeEditor.value.match(/\n/g) || []).length + 1;
    if (count === this.lastLineCount) return;
    this.lastLineCount = count;
    const out = new Array(count);
    for (let i = 0; i < count; i++) out[i] = i + 1;
    this.el.lineNumbers.textContent = out.join('\n');
    // Widen the gutter for 5+ digit line counts so numbers never clip.
    this.el.lineNumbers.style.width = `${Math.max(44, 24 + String(count).length * 8)}px`;
  }

  #updateCursorStatus() {
    const ta = this.el.codeEditor;
    const sub = ta.value.slice(0, ta.selectionStart).split('\n');
    const line = sub.length;
    const column = sub[sub.length - 1].length + 1;
    const label = `Ln ${line}, Col ${column}`;
    if (label === this.el.statusCursor.textContent) return; // no DOM/event churn
    this.el.statusCursor.textContent = label;
    this.app.events.emit('editor:cursor', { line, column, path: this.activeFile });
  }

  #persistSession() {
    this.app.storage.saveSession({
      openTabs: [...this.tabs.keys()],
      activeFile: this.activeFile,
      expandedFolders: [...this.expandedFolders]
    });
  }

  async restoreSession() {
    const s = this.app.storage.loadSession();
    if (Array.isArray(s.expandedFolders)) {
      this.expandedFolders = new Set(s.expandedFolders.filter((f) => typeof f === 'string' && f));
    }

    const openTabs = (Array.isArray(s.openTabs) ? s.openTabs : []).filter((p) => typeof p === 'string' && p);
    for (const p of openTabs.slice(0, 20)) {
      if (await this.app.fs.exists(p)) {
        try {
          const content = await this.app.fs.readFile(p);
          this.tabs.set(p, { path: p, content, savedContent: content, dirty: false });
        } catch {
          /* skip */
        }
      }
    }

    if (s.activeFile && this.tabs.has(s.activeFile)) {
      await this.openFile(s.activeFile);
    } else if (this.tabs.size) {
      await this.openFile([...this.tabs.keys()][0]);
    } else if (await this.app.fs.exists('README.md')) {
      await this.openFile('README.md');
    } else if (this.app.fs.listPaths()[0]) {
      await this.openFile(this.app.fs.listPaths()[0]);
    }
    this.renderTree();
  }

  /* ---------- Find & Replace Bar ---------- */

  openFindBar() {
    if (!this.activeFile) return;
    if (this.previewingFiles.has(this.activeFile)) this.togglePreview(false);
    this.el.findBar.classList.remove('hidden');
    const ta = this.el.codeEditor;
    const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd);
    if (sel && !sel.includes('\n')) this.el.findInput.value = sel;
    else if (this._lastFindQuery) this.el.findInput.value = this._lastFindQuery; // remember last query
    this.el.findInput.focus();
    this.el.findInput.select();
    this.#runFind();
  }

  closeFindBar() {
    if (this.el.findBar.classList.contains('hidden')) return;
    this.el.findBar.classList.add('hidden');
    this.el.codeEditor.focus();
  }

  #runFind(preferredStart = null) {
    const q = this.el.findInput.value;
    this._lastFindQuery = q;
    this.findMatches = [];
    this.findIndex = -1;
    if (!q) {
      this.el.findCount.textContent = '0/0';
      return;
    }
    const rawText = this.el.codeEditor.value;
    const haystack = this.findCaseSensitive ? rawText : rawText.toLowerCase();
    const needle = this.findCaseSensitive ? q : q.toLowerCase();
    let idx = haystack.indexOf(needle);
    while (idx !== -1) {
      this.findMatches.push({ start: idx, end: idx + needle.length });
      if (this.findMatches.length >= 10000) break; // pathological-input guard
      idx = haystack.indexOf(needle, idx + Math.max(1, needle.length));
    }
    if (this.findMatches.length) {
      let targetIdx = 0;
      if (preferredStart !== null) {
        const nextIdx = this.findMatches.findIndex((m) => m.start >= preferredStart);
        targetIdx = nextIdx === -1 ? 0 : nextIdx;
      }
      this.#stepFind(1, targetIdx);
    } else {
      this.el.findCount.textContent = '0/0';
    }
  }

  #stepFind(delta, forceIdx = null) {
    if (!this.findMatches.length) return;
    if (forceIdx !== null) this.findIndex = forceIdx;
    else this.findIndex = (this.findIndex + delta + this.findMatches.length) % this.findMatches.length;

    const m = this.findMatches[this.findIndex];
    const ta = this.el.codeEditor;
    ta.focus();
    ta.setSelectionRange(m.start, m.end);
    const lineIdx = ta.value.slice(0, m.start).split('\n').length - 1;
    const lh = parseFloat(getComputedStyle(ta).lineHeight) || 19;
    ta.scrollTop = Math.max(0, lineIdx * lh - ta.clientHeight / 3);
    this.el.findCount.textContent = `${this.findIndex + 1}/${this.findMatches.length}`;
    this.el.findInput.focus();
  }

  #replaceOne() {
    if (this.findIndex < 0 || !this.findMatches[this.findIndex]) {
      this.#runFind(); // query may have changed without stepping — refresh before giving up
      if (this.findIndex < 0 || !this.findMatches[this.findIndex]) return;
    }
    const m = this.findMatches[this.findIndex];
    const rep = this.el.replaceInput.value;
    const ta = this.el.codeEditor;
    const prevTop = ta.scrollTop;
    const prevLeft = ta.scrollLeft;
    ta.setRangeText(rep, m.start, m.end, 'end');
    ta.scrollTop = prevTop;
    ta.scrollLeft = prevLeft;
    ta.dispatchEvent(new Event('input'));
    this.#runFind(m.start + rep.length);
  }

  #replaceAll() {
    const q = this.el.findInput.value;
    if (!q) return;
    const rep = this.el.replaceInput.value;
    const ta = this.el.codeEditor;
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, this.findCaseSensitive ? 'g' : 'gi');
    const count = (ta.value.match(regex) || []).length;
    if (!count) return this.toast('No matches to replace');
    const prevTop = ta.scrollTop;
    const prevLeft = ta.scrollLeft;
    ta.setRangeText(ta.value.replace(regex, () => rep), 0, ta.value.length, 'end');
    ta.scrollTop = prevTop;
    ta.scrollLeft = prevLeft;
    ta.dispatchEvent(new Event('input'));
    this.#runFind();
    this.toast(`Replaced ${count} occurrence(s)`);
  }

  /* ---------- Bottom Panel ---------- */

  #initBottomBuiltins() {
    this.bottomTabs.set('console', {
      id: 'console',
      title: 'Output',
      render: (container) => {
        container.innerHTML = this.consoleLogs.length
          ? this.consoleLogs
              .map((l) => `<div class="console-line"><span class="console-time">${l.time}</span>${escapeHtml(l.msg)}</div>`)
              .join('')
          : '<div class="empty-hint">Editor & plugin output appears here.</div>';
      }
    });

    this.bottomTabs.set('search', {
      id: 'search',
      title: 'Workspace Search',
      render: (container) => {
        container.innerHTML = `
          <div style="display:flex;gap:6px;margin-bottom:8px;">
            <input type="text" class="thin-input" id="ws-search-input" placeholder="Search text across active workspace…" aria-label="Search across workspace" />
          </div>
          <div id="ws-search-list"><div class="empty-hint">Enter a search query above.</div></div>
        `;
        const inp = document.getElementById('ws-search-input');
        const list = document.getElementById('ws-search-list');
        inp.focus();
        inp.oninput = debounce(async () => {
          const hits = await this.app.fs.search(inp.value);
          if (!hits.length) {
            list.innerHTML = `<div class="empty-hint">No matches.</div>`;
            return;
          }
          const rows = hits
            .map(
              (h) => `<div class="search-hit" data-path="${escapeHtml(h.path)}" data-line="${h.line}">
              <span class="search-hit-path">${escapeHtml(h.path)}:${h.line}</span> — ${escapeHtml(h.text)}
            </div>`
            )
            .join('');
          const cap = hits.length >= 100 ? ' (capped at 100)' : '';
          list.innerHTML = `<div class="empty-hint" style="padding:2px 6px">${hits.length} match${hits.length === 1 ? '' : 'es'}${cap}</div>${rows}`;
        }, 180);
        inp.onkeydown = (e) => {
          if (e.key === 'Escape') this.toggleBottomPanel(false);
        };
        list.onclick = (e) => {
          const hit = e.target.closest('.search-hit');
          if (hit) this.openFile(hit.dataset.path, Number(hit.dataset.line));
        };
      }
    });
  }

  toggleBottomPanel(force) {
    const show = force !== undefined ? force : this.el.bottomPanel.classList.contains('hidden');
    this.el.bottomPanel.classList.toggle('hidden', !show);
    this.el.resizerBottom.classList.toggle('hidden', !show);
    if (show) this.#renderBottomPanel();
    else this.el.codeEditor.focus(); // return focus to the editing surface
  }

  openBottomTab(id) {
    this.activeBottomTab = id;
    this.toggleBottomPanel(true);
  }

  logOutput(msg) {
    const time = new Date().toLocaleTimeString([], { hour12: false });
    this.consoleLogs.push({ time, msg });
    if (this.consoleLogs.length > 250) this.consoleLogs.shift();
    if (!this.el.bottomPanel.classList.contains('hidden') && this.activeBottomTab === 'console') {
      const body = this.el.bottomBody;
      const atBottom = body.scrollHeight - body.scrollTop - body.clientHeight < 8;
      this.#renderBottomPanel();
      if (atBottom) body.scrollTop = body.scrollHeight; // follow new output
    }
  }

  #renderBottomPanel() {
    this.el.bottomTabs.innerHTML = '';
    for (const tab of this.bottomTabs.values()) {
      const btn = document.createElement('button');
      btn.className = `bottom-tab ${tab.id === this.activeBottomTab ? 'active' : ''}`;
      btn.textContent = tab.title;
      btn.onclick = () => {
        this.activeBottomTab = tab.id;
        this.#renderBottomPanel();
      };
      this.el.bottomTabs.appendChild(btn);
    }
    const curr = this.bottomTabs.get(this.activeBottomTab) || this.bottomTabs.get('console');
    if (curr) {
      this.el.bottomBody.innerHTML = '';
      curr.render(this.el.bottomBody);
    }
  }

  /* ---------- Right & Left Plugin Slots (Persistent Tab DOMs) ---------- */

  toggleRightPluginPane(force) {
    const show = force !== undefined ? force : this.el.paneRightPlugin.classList.contains('hidden');
    this.el.paneRightPlugin.classList.toggle('hidden', !show);
    this.el.resizerRight.classList.toggle('hidden', !show);
    if (show) this.renderRightPluginPane();
  }

  renderRightPluginPane() {
    this.el.rightPluginTabs.innerHTML = '';
    if (!this.rightPluginTabs.size) {
      this.el.paneRightPlugin.classList.add('hidden');
      this.el.resizerRight.classList.add('hidden');
      this.el.rightPluginBody.innerHTML = '';
      this.rightTabHosts.clear();
      return;
    }

    if (!this.activeRightPluginTab || !this.rightPluginTabs.has(this.activeRightPluginTab)) {
      this.activeRightPluginTab = [...this.rightPluginTabs.keys()][0];
    }

    for (const tab of this.rightPluginTabs.values()) {
      const btn = document.createElement('button');
      btn.className = `bottom-tab ${tab.id === this.activeRightPluginTab ? 'active' : ''}`;
      btn.textContent = tab.title;
      btn.onclick = () => {
        this.activeRightPluginTab = tab.id;
        this.renderRightPluginPane();
      };
      this.el.rightPluginTabs.appendChild(btn);

      let host = this.rightTabHosts.get(tab.id);
      if (!host) {
        host = document.createElement('div');
        host.className = 'right-tab-panel';
        this.rightTabHosts.set(tab.id, host);
        this.el.rightPluginBody.appendChild(host);
        tab.render(host);
      }
      host.classList.toggle('hidden', tab.id !== this.activeRightPluginTab);
    }
  }

  renderSidebarTabs() {
    const strip = this.el.sidebarPluginTabs;
    if (!this.sidebarTabs.size) {
      strip.classList.add('hidden');
      strip.innerHTML = '';
      this.el.explorerView.classList.remove('hidden');
      this.el.sidebarPluginHost.classList.add('hidden');
      return;
    }
    strip.classList.remove('hidden');
    strip.innerHTML = '';

    const addBtn = (id, title) => {
      const btn = document.createElement('button');
      btn.className = `bottom-tab ${this.activeSidebarTab === id ? 'active' : ''}`;
      btn.textContent = title;
      btn.onclick = () => this.switchSidebarTab(id);
      strip.appendChild(btn);
    };
    addBtn('explorer', 'Files');
    for (const t of this.sidebarTabs.values()) addBtn(t.id, t.title);
  }

  switchSidebarTab(id) {
    this.activeSidebarTab = id;
    if (id === 'explorer') {
      this.el.explorerView.classList.remove('hidden');
      this.el.sidebarPluginHost.classList.add('hidden');
    } else {
      const t = this.sidebarTabs.get(id);
      if (t) {
        this.el.explorerView.classList.add('hidden');
        this.el.sidebarPluginHost.classList.remove('hidden');
        this.el.sidebarPluginHost.innerHTML = '';
        t.render(this.el.sidebarPluginHost);
      } else {
        this.activeSidebarTab = 'explorer'; // unknown/corrupt tab id — fall back to files
        this.el.explorerView.classList.remove('hidden');
        this.el.sidebarPluginHost.classList.add('hidden');
      }
    }
    this.renderSidebarTabs();
  }

  /* ---------- Command Palette & Modals ---------- */

  openPalette(prefix = '') {
    this.el.palette.classList.remove('hidden');
    this.el.paletteInput.value = prefix;
    this.el.paletteInput.focus();
    this.#renderPalette();
  }

  closePalette() {
    if (this.el.palette.classList.contains('hidden')) return; // keep editor focus when already closed
    this.el.palette.classList.add('hidden');
    this.el.codeEditor.focus();
  }

  #selectPaletteRow(rows, index) {
    rows.forEach((r, i) => r.classList.toggle('selected', i === index));
    rows[index]?.scrollIntoView({ block: 'nearest' });
    this.el.paletteInput.setAttribute('aria-activedescendant', rows[index]?.id || '');
  }

  #renderPalette() {
    const raw = this.el.paletteInput.value.trim();
    const isCmd = raw.startsWith('>');
    const q = (isCmd ? raw.slice(1) : raw).trim().toLowerCase();
    const box = this.el.paletteResults;
    box.innerHTML = '';

    if (isCmd) {
      const list = this.app.commands.list().filter((c) => `${c.category || ''} ${c.title}`.toLowerCase().includes(q)).slice(0, 50);
      for (const cmd of list) {
        const row = document.createElement('div');
        row.className = 'palette-row';
        row.innerHTML = `<span>${cmd.category ? `<span class="palette-cat">${escapeHtml(cmd.category)}:</span>` : ''}${escapeHtml(cmd.title)}</span>${cmd.keybinding ? `<kbd>${escapeHtml(cmd.keybinding)}</kbd>` : ''}`;
        row.onclick = () => {
          this.closePalette();
          this.app.commands.execute(cmd.id);
        };
        box.appendChild(row);
      }
    } else {
      for (const f of this.app.fs.listPaths().filter((p) => p.toLowerCase().includes(q)).slice(0, 50)) {
        const row = document.createElement('div');
        row.className = 'palette-row';
        row.innerHTML = `<span>${escapeHtml(f)}</span><span class="palette-cat">${escapeHtml(detectLanguage(f))}</span>`;
        row.onclick = () => {
          this.closePalette();
          this.openFile(f);
        };
        box.appendChild(row);
      }
    }
    if (!box.children.length) box.innerHTML = '<div class="empty-hint">No matches.</div>';
    const rows = [...box.querySelectorAll('.palette-row')];
    rows.forEach((r, i) => {
      r.id = `palette-row-${i}`;
      r.setAttribute('role', 'option');
    });
    if (rows.length) this.#selectPaletteRow(rows, 0);
  }

  showModal({ title, render, footerHtml = '', wide = false }) {
    if (this._modalResolve) this.closeModal(null); // never leak a pending prompt/confirm
    this.el.modalBox.classList.toggle('wide', wide);
    this.el.modalTitle.textContent = title;
    this.el.modalBody.innerHTML = '';
    this.el.modalFooter.innerHTML = footerHtml;
    render(this.el.modalBody, this.el.modalFooter);
    this.el.modalBackdrop.classList.remove('hidden');
    // Minimal focus trap: keep Tab cycling inside the modal while it is open.
    this._modalTrap = (e) => {
      if (e.key !== 'Tab') return;
      const focusables = this.el.modalBox.querySelectorAll('button, input, select, textarea, [tabindex]:not([tabindex="-1"])');
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', this._modalTrap, true);
  }

  closeModal(val = null) {
    if (this._modalTrap) {
      document.removeEventListener('keydown', this._modalTrap, true);
      this._modalTrap = null;
    }
    this.el.modalBackdrop.classList.add('hidden');
    this.el.modalBox.classList.remove('wide');
    if (this._modalResolve) {
      const r = this._modalResolve;
      this._modalResolve = null;
      r(val);
    }
  }

  prompt({ title = 'Input', label = '', value = '', placeholder = '' }) {
    return new Promise((resolve) => {
      this.showModal({
        title,
        render: (body, footer) => {
          this._modalResolve = resolve;
          body.innerHTML = `
            ${label ? `<label class="field-label">${escapeHtml(label)}</label>` : ''}
            <input type="text" class="thin-input" id="modal-prompt-inp" value="${escapeHtml(value)}" placeholder="${escapeHtml(placeholder)}" spellcheck="false" autocomplete="off" enterkeyhint="done" />
          `;
          footer.innerHTML = `
            <button class="btn-ghost-sm" id="modal-cancel">Cancel</button>
            <button class="btn-gold-sm" id="modal-ok">Confirm</button>
          `;
          const inp = document.getElementById('modal-prompt-inp');
          inp.focus();
          inp.select();
          const ok = () => this.closeModal(inp.value.trim() || null);
          document.getElementById('modal-ok').onclick = ok;
          document.getElementById('modal-cancel').onclick = () => this.closeModal(null);
          inp.onkeydown = (e) => {
            if (e.key === 'Enter' && !e.isComposing) {
              e.preventDefault();
              ok();
            }
            if (e.key === 'Escape') {
              e.stopPropagation();
              this.closeModal(null);
            }
          };
        }
      });
    });
  }

  confirm({ title = 'Confirm', message = '', confirmLabel = 'Confirm' }) {
    return new Promise((resolve) => {
      this.showModal({
        title,
        render: (body, footer) => {
          this._modalResolve = resolve;
          body.innerHTML = `<p style="margin:0;color:var(--text-dim)">${escapeHtml(message)}</p>`;
          footer.innerHTML = `
            <button class="btn-ghost-sm" id="modal-cancel">Cancel</button>
            <button class="btn-gold-sm" id="modal-ok">${escapeHtml(confirmLabel)}</button>
          `;
          const okBtn = document.getElementById('modal-ok');
          okBtn.onclick = () => this.closeModal(true);
          document.getElementById('modal-cancel').onclick = () => this.closeModal(false);
          okBtn.focus(); // keyboard users land on the primary action
        }
      });
    });
  }

  toast(msg, type = 'info', action = null) {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    if (action && action.label) {
      const btn = document.createElement('button');
      btn.className = 'toast-action';
      btn.textContent = action.label;
      btn.onclick = () => {
        el.remove();
        action.onClick?.();
      };
      el.appendChild(btn);
    }
    const last = this.el.toastContainer.lastElementChild;
    if (last && last.dataset.msg === msg) return; // collapse duplicate consecutive toasts
    el.dataset.msg = msg;
    while (this.el.toastContainer.children.length >= 5) {
      this.el.toastContainer.firstElementChild.remove(); // cap the stack at 5
    }
    this.el.toastContainer.appendChild(el);
    setTimeout(() => el.remove(), action ? 12000 : 3000);
  }
}

/* ============================================================================
   6. PluginManager (Full-Permission ES Module Loader, Persistence & Guide)
   ============================================================================ */

class PluginManager {
  static API_VERSION = '1';

  constructor(app) {
    this.app = app;
    this.loaded = new Map();
    this.registry = this.app.storage.readJson(STORAGE_KEYS.PLUGINS, []);
    this.#bindPluginFileInput();
  }

  #bindPluginFileInput() {
    const input = document.getElementById('plugin-file-input');
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) {
        this.app.ui.toast('Plugin file too large (max 2 MB)', 'error');
        return;
      }
      try {
        const code = await file.text();
        await this.loadFromCode(code, { label: file.name, persist: true });
      } catch (err) {
        this.app.ui.toast(`Plugin import failed: ${err.message}`, 'error');
      } finally {
        input.value = '';
      }
    };
  }

  async restoreAll() {
    try {
      if (navigator.onLine === false) throw new Error('offline'); // skip discovery when clearly offline
      const resp = await fetch('./plugins.json', { cache: 'no-store' });
      if (resp.ok) {
        const data = await resp.json();
        const urls = Array.isArray(data) ? data : data.plugins || [];
        for (const url of urls) {
          await this.loadFromUrl(url, { persist: false }).catch((e) =>
            this.app.ui.logOutput(`Manifest plugin error (${url}): ${e.message}`)
          );
        }
      }
    } catch {
      /* plugins.json is optional */
    }

    for (const entry of this.registry) {
      if (entry.enabled === false) continue;
      try {
        if (entry.type === 'url') await this.loadFromUrl(entry.url, { persist: false });
        else if (entry.type === 'code') await this.loadFromCode(entry.code, { label: entry.label, persist: false });
      } catch (err) {
        this.app.ui.logOutput(`Failed restoring plugin "${entry.id}": ${err.message}`);
      }
    }
    this.#updateStatusCount();
  }

  async loadFromUrl(url, { persist = true } = {}) {
    let u;
    try {
      u = new URL(url, window.location.href);
    } catch {
      throw new Error('Invalid plugin URL.');
    }
    if (!/^(https?|blob):/.test(u.protocol)) {
      throw new Error(`Unsupported plugin URL protocol "${u.protocol}" — use http(s).`);
    }
    const resolved = u.href;
    const mod = await import(/* @vite-ignore */ `${resolved}${resolved.includes('?') ? '&' : '?'}v=${Date.now()}`);
    const def = mod.default || mod.plugin;
    const id = await this.register(def, { source: url });
    if (persist) this.#upsertRegistry({ id, name: def.name || id, type: 'url', url, enabled: true });
    return id;
  }

  async loadFromCode(code, { label = 'plugin.js', persist = true } = {}) {
    if (!String(code || '').trim()) throw new Error('Plugin source is empty.');
    const blob = new Blob([code], { type: 'text/javascript' });
    const blobUrl = URL.createObjectURL(blob);
    try {
      const mod = await import(blobUrl);
      const def = mod.default || mod.plugin;
      const id = await this.register(def, { source: label });
      if (persist) this.#upsertRegistry({ id, name: def.name || id, type: 'code', label, code, enabled: true });
      return id;
    } finally {
      URL.revokeObjectURL(blobUrl);
    }
  }

  async register(def, meta = {}) {
    if (!def || typeof def !== 'object') {
      throw new Error('Plugin must export default { id, activate(ctx) }');
    }
    if (!def.id || typeof def.id !== 'string') {
      throw new Error('Plugin requires a unique string "id".');
    }
    if (typeof def.activate !== 'function') {
      throw new Error(`Plugin "${def.id}" must implement activate(ctx).`);
    }
    if (!/^[\w.-]{1,64}$/.test(def.id)) {
      throw new Error(`Plugin id "${def.id}" must be 1-64 chars of letters, digits, ".", "-" or "_".`);
    }
    if (def.apiVersion && String(def.apiVersion) !== PluginManager.API_VERSION) {
      throw new Error(`Plugin "${def.id}" requires apiVersion "${def.apiVersion}" (editor supports "${PluginManager.API_VERSION}").`);
    }

    if (this.loaded.has(def.id)) await this.unload(def.id, { removeFromRegistry: false });

    const disposables = [];
    def.grantedPermissions = ['*'];
    const ctx = this.app.createPluginContext(def.id, disposables);

    try {
      const cleanup = await def.activate(ctx);
      if (typeof cleanup === 'function') disposables.push(cleanup);
    } catch (err) {
      await this.#disposeAll(disposables);
      throw err;
    }

    this.loaded.set(def.id, { plugin: def, meta, disposables });
    this.#updateStatusCount();
    this.app.events.emit('plugin:loaded', { id: def.id, plugin: def });
    this.app.ui.logOutput(`Loaded plugin: ${def.name || def.id} v${def.version || '1.0.0'} [all permissions granted]`);
    this.app.ui.toast(`Plugin loaded: ${def.name || def.id}`, 'gold');
    return def.id;
  }

  async unload(id, { removeFromRegistry = true } = {}) {
    const rec = this.loaded.get(id);
    if (rec) {
      try {
        await rec.plugin.deactivate?.();
      } catch (err) {
        console.error(`[Plugin] deactivate error (${id}):`, err);
      }
      await this.#disposeAll(rec.disposables);
      this.loaded.delete(id);
      this.app.ui.logOutput(`Unloaded plugin: ${id}`);
      this.app.events.emit('plugin:unloaded', { id }); // emit after state is consistent
    }
    if (removeFromRegistry) {
      this.registry = this.registry.filter((p) => p.id !== id);
      this.app.storage.writeJson(STORAGE_KEYS.PLUGINS, this.registry);
    }
    this.#updateStatusCount();
  }

  async setEnabled(id, enabled) {
    const entry = this.registry.find((p) => p.id === id);
    if (!entry) return;
    entry.enabled = enabled;
    this.app.storage.writeJson(STORAGE_KEYS.PLUGINS, this.registry);

    if (!enabled) {
      await this.unload(id, { removeFromRegistry: false });
    } else {
      try {
        if (entry.type === 'url') await this.loadFromUrl(entry.url, { persist: false });
        else if (entry.type === 'code') await this.loadFromCode(entry.code, { label: entry.label, persist: false });
      } catch (err) {
        entry.enabled = false; // keep persisted state honest when (re)activation failed
        this.app.storage.writeJson(STORAGE_KEYS.PLUGINS, this.registry);
        throw err;
      }
    }
  }

  #upsertRegistry(entry) {
    this.registry = this.registry.filter((x) => x.id !== entry.id);
    this.registry.push(entry);
    if (!this.app.storage.writeJson(STORAGE_KEYS.PLUGINS, this.registry)) {
      console.warn('[Plugins] registry not persisted — storage write failed (quota?).');
    }
  }

  async #disposeAll(list) {
    for (const fn of [...list].reverse()) {
      try {
        await fn();
      } catch (err) {
        console.error('[Plugin] dispose error:', err);
      }
    }
  }

  #updateStatusCount() {
    this.app.ui.el.statusPlugins.textContent = `Plugins: ${this.loaded.size}`;
  }

  openManagerModal() {
    this.app.ui.showModal({
      title: 'Plugin Manager',
      wide: true,
      render: (body, footer) => {
        const renderList = () => {
          const allIds = new Set([...this.loaded.keys(), ...this.registry.map((r) => r.id)]);
          if (!allIds.size) {
            body.innerHTML = `<div class="empty-hint">No plugins loaded yet. Use the <b>Plugins</b> menu to import one or create a starter template.</div>`;
            return;
          }
          body.innerHTML = '';
          for (const id of allIds) {
            const activeRec = this.loaded.get(id);
            const savedRec = this.registry.find((r) => r.id === id);
            const p = activeRec?.plugin;
            const isLoaded = Boolean(activeRec);

            const card = document.createElement('div');
            card.className = `plugin-card ${isLoaded ? 'active' : ''}`;
            card.innerHTML = `
              <div class="plugin-card-head">
                <span class="plugin-card-title">${escapeHtml(p?.name || savedRec?.name || id)}</span>
                <span class="plugin-card-meta">${isLoaded ? 'ACTIVE • ALL PERMISSIONS' : 'DISABLED'}</span>
              </div>
              <div class="plugin-card-meta">${escapeHtml(id)} • v${escapeHtml(p?.version || '1.0.0')} • ${escapeHtml(activeRec?.meta?.source || savedRec?.url || savedRec?.label || 'memory')}</div>
              ${p?.description ? `<div style="color:var(--text-dim);font-size:11px;">${escapeHtml(p.description)}</div>` : ''}
              <div class="plugin-card-actions">
                ${savedRec ? `<button class="btn-ghost-xs" data-toggle="${escapeHtml(id)}">${isLoaded ? 'Disable' : 'Enable'}</button>` : ''}
                ${savedRec && isLoaded ? `<button class="btn-ghost-xs" data-reload="${escapeHtml(id)}">Reload</button>` : ''}
                <button class="btn-danger-outline" data-remove="${escapeHtml(id)}">Remove</button>
              </div>
            `;

            card.querySelector('[data-toggle]')?.addEventListener('click', async () => {
              try {
                await this.setEnabled(id, !isLoaded);
              } catch (err) {
                this.app.ui.toast(`Plugin error: ${err.message}`, 'error');
              }
              renderList();
            });
            card.querySelector('[data-reload]')?.addEventListener('click', async () => {
              try {
                await this.setEnabled(id, true);
              } catch (err) {
                this.app.ui.toast(`Plugin reload error: ${err.message}`, 'error');
              }
              renderList();
            });
            card.querySelector('[data-remove]').addEventListener('click', async () => {
              const sure = await this.app.ui.confirm({
                title: 'Remove Plugin',
                message: `Remove "${id}" from the editor?`,
                confirmLabel: 'Remove'
              });
              if (sure) {
                await this.unload(id, { removeFromRegistry: true });
                this.app.ui.toast(`Removed plugin: ${id}`, 'gold');
              }
              this.openManagerModal();
            });
            body.appendChild(card);
          }
        };
        renderList();
        footer.innerHTML = `
          <button class="btn-ghost-sm" id="pm-open-guide">API &amp; Storage Guide</button>
          <button class="btn-gold-sm" id="pm-close">Done</button>
        `;
        document.getElementById('pm-open-guide').onclick = () => this.openGuideModal();
        document.getElementById('pm-close').onclick = () => this.app.ui.closeModal();
      }
    });
  }

  getPluginGuideText() {
    return `AURELIA CODE — PLUGIN CONNECTION & LOCALSTORAGE GUIDE (API v1)
=================================================================
All plugins are trusted and automatically granted FULL permissions ('*').

1. MINIMAL PLUGIN MODULE FORMAT (ES Module):
-----------------------------------------------------------------
export default {
  id: 'my-plugin',
  name: 'My Plugin',
  version: '1.0.0',
  description: 'What it does',
  apiVersion: '1',
  permissions: ['*'], // Auto-granted

  activate(ctx) {
    // Runs immediately with unrestricted editor, FS, DOM & localStorage access.
    return () => {
      // Optional cleanup on unload/reload; cleanup may be async and is awaited.
    };
  }
};

2. LOCALSTORAGE ACCESS (Add, Read, Modify Anything):
-----------------------------------------------------------------
// A) Plugin-scoped JSON storage (key: "aurelia.plugin.<id>.<key>"):
ctx.storage.set('theme', { gold: '#d4af37' });
const val = ctx.storage.get('theme', null);
ctx.storage.remove('theme');

// B) Global unrestricted localStorage:
ctx.storage.raw.set('my_custom_key', { enabled: true });
const rawData = ctx.storage.raw.get('my_custom_key');
const allKeys = ctx.storage.raw.keys();
const allData = ctx.storage.raw.readAll();

3. CAPABILITY CONTEXT (ctx):
-----------------------------------------------------------------
- ctx.app       -> Full unrestricted AureliaEditor instance
- ctx.dom       -> Direct DOM refs
- ctx.state     -> getActiveFile(), getOpenFiles(), getWorkspaceName(),
                   getSettings(), getSelection()
- ctx.fs        -> listTree(), listPaths(), listFolders(), readFile(p),
                   writeFile(p, c), createFile(p, c), createFolder(p),
                   rename(oldP, newP), delete(p), exists(p), search(q),
                   exportFile(p), exportWorkspace(), getNativeRootHandle()
- ctx.editor    -> openFile(p, line), saveActiveFile(), closeTab(p), goToLine(n),
                   getValue(), setValue(t), insertText(t), replaceRange(s,e,t),
                   setSelection(s,e), getViewportLines(), getLanguage(),
                   setOverlay(renderFnOrNull)
- ctx.ui        -> addPluginMenuItem, addTopMenu, addSidebarTab, addBottomPanel,
                   addRightPanel, addToolbarButton, addStatusItem, injectCSS,
                   toast, prompt, confirm`;
  }

  openGuideModal() {
    const guideText = this.getPluginGuideText();
    this.app.ui.showModal({
      title: 'Plugin API & LocalStorage Guide',
      wide: true,
      render: (body, footer) => {
        body.innerHTML = `<pre class="guide-pre">${escapeHtml(guideText)}</pre>`;
        footer.innerHTML = `
          <button class="btn-ghost-sm" id="guide-copy">Copy Guide</button>
          <button class="btn-gold-sm" id="guide-close">Close</button>
        `;
        document.getElementById('guide-copy').onclick = async () => {
          const ok = await copyToClipboard(guideText);
          this.app.ui.toast(ok ? 'Plugin API Guide copied' : 'Copy failed — clipboard unavailable', ok ? 'gold' : 'error');
        };
        document.getElementById('guide-close').onclick = () => this.app.ui.closeModal();
        document.getElementById('guide-close').focus();
      }
    });
  }
}

/* ============================================================================
   7. AureliaEditor Microkernel (Wires Core + Menus + Full-Trust Context)
   ============================================================================ */

class AureliaEditor {
  constructor() {
    this.events = new EventBus();
    this.storage = new StorageService(this.events);
    this.fs = new FileSystemManager(this.events, this.storage);
    this.commands = new CommandRegistry();
    this.ui = new UIManager(this);
    this.plugins = new PluginManager(this);
  }

  async getWorkspaceCheckRunnerInfo(config) {
    if (this.fs.mode !== 'native' || !this.fs.getNativeRootHandle()) {
      throw new Error('Open the project as a local folder before connecting a check runner.');
    }
    if (this.ui.tabs.get('package.json')?.dirty) {
      throw new Error('Save package.json before connecting or running a project check.');
    }
    const { baseUrl, token } = normalizeWorkspaceCheckRunner(config);
    const manifestHandle = await this.fs.getNativeRootHandle().getFileHandle('package.json');
    const manifestFile = await manifestHandle.getFile();
    if (manifestFile.size > 1024 * 1024) throw new Error('Root package.json exceeds the 1 MB runner limit.');
    const manifestBytes = await manifestFile.arrayBuffer();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    let response;
    try {
      response = await fetch(`${baseUrl}/api/info`, {
        headers: { Authorization: `Bearer ${token}` },
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal: controller.signal
      });
    } catch (error) {
      if (controller.signal.aborted) {
        throw new Error('The local check runner did not respond within five seconds.');
      }
      throw new Error(`Could not reach the local check runner: ${error.message}`);
    } finally {
      clearTimeout(timeout);
    }
    const info = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(info.error || `Runner returned HTTP ${response.status}.`);
    const manifestHash = await hashWorkspaceManifest(manifestBytes);
    if (info.version !== 1 || typeof info.rootName !== 'string' || typeof info.manifestHash !== 'string') {
      throw new Error('The local check runner returned an unsupported response.');
    }
    if (info.rootName.toLowerCase() !== this.fs.workspaceName.toLowerCase()) {
      throw new Error(`Runner project "${info.rootName}" does not match the open folder "${this.fs.workspaceName}".`);
    }
    if (info.manifestHash !== manifestHash) {
      throw new Error('Runner package.json does not match the open local folder. Recheck the runner --root path.');
    }
    return {
      rootName: info.rootName,
      scriptNames: Array.isArray(info.scriptNames) ? info.scriptNames.filter((name) => typeof name === 'string') : [],
      manifestHash,
      baseUrl
    };
  }

  async runWorkspaceCheck({ kind, scriptName, runnerUrl, runnerToken, signal } = {}) {
    if (!Object.hasOwn(WORKSPACE_CHECK_CATEGORIES, kind) ||
        typeof scriptName !== 'string' ||
        !WORKSPACE_CHECK_SCRIPT_NAME.test(scriptName) ||
        !WORKSPACE_CHECK_CATEGORIES[kind].some((alias) =>
          scriptName === alias || scriptName.startsWith(`${alias}:`)
        )) {
      throw new Error('Only a discovered test, lint, typecheck, or build script may run.');
    }
    const info = await this.getWorkspaceCheckRunnerInfo({ runnerUrl, runnerToken });
    if (!info.scriptNames.includes(scriptName)) {
      throw new Error(`Script "${scriptName}" is not present in the paired project's package.json.`);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(new Error('Workspace check request timed out.')), 125_000);
    const onAbort = () => controller.abort(signal.reason);
    signal?.addEventListener('abort', onAbort, { once: true });
    if (signal?.aborted) onAbort();
    try {
      const response = await fetch(`${info.baseUrl}/api/check`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${String(runnerToken).trim()}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ kind, scriptName, manifestHash: info.manifestHash }),
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal: controller.signal
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `Runner returned HTTP ${response.status}.`);
      if (typeof result.ok !== 'boolean') throw new Error('The local runner returned an invalid check result.');
      return result;
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', onAbort);
    }
  }

  describePluginAPI() {
    return {
      apiVersion: PluginManager.API_VERSION,
      permissions: 'ALL_GRANTED',
      storageKeys: STORAGE_KEYS,
      pwa: {
        installable: 'beforeinstallprompt' in window,
        fileHandlers: 'launchQueue' in window,
        offlineReady: 'serviceWorker' in navigator
      },
      events: [
        'app:ready', 'fs:ready', 'fs:changed', 'editor:open', 'editor:change',
        'editor:save', 'editor:close', 'editor:cursor', 'editor:keydown',
        'settings:changed', 'storage:changed', 'plugin:loaded', 'plugin:unloaded', 'preview:error'
      ],
      hooks: ['file:beforeSave']
    };
  }

  createPluginContext(pluginId, disposables = []) {
    const track = (fn) => {
      if (typeof fn === 'function') disposables.push(fn);
      return fn;
    };
    let overlayDisposableAdded = false;

    return {
      apiVersion: PluginManager.API_VERSION,
      pluginId,
      permissions: ['*'],
      app: this,
      registerDisposable: track,
      guide: () => this.plugins.getPluginGuideText(),

      dom: {
        menuNav: this.ui.el.menuNav,
        paneLeft: this.ui.el.paneLeft,
        explorerView: this.ui.el.explorerView,
        tabsBar: this.ui.el.tabsBar,
        editorContainer: this.ui.el.editorContainer,
        lineNumbers: this.ui.el.lineNumbers,
        codeEditor: this.ui.el.codeEditor,
        editorStage: this.ui.el.editorStage,
        bottomPanel: this.ui.el.bottomPanel,
        rightPluginPane: this.ui.el.paneRightPlugin,
        statusBar: this.ui.el.statusBar
      },

      state: {
        getActiveFile: () => this.ui.activeFile,
        getOpenFiles: () => [...this.ui.tabs.keys()],
        getWorkspaceName: () => this.fs.workspaceName,
        getWorkspaceIdentity: () => this.fs.getWorkspaceIdentity(),
        getSettings: () => ({ ...this.storage.settings }),
        getSelection: () => {
          const ta = this.ui.el.codeEditor;
          return {
            start: ta.selectionStart,
            end: ta.selectionEnd,
            direction: ta.selectionDirection,
            text: ta.value.slice(ta.selectionStart, ta.selectionEnd)
          };
        }
      },

      events: {
        on: (ev, fn) => track(this.events.on(ev, fn)),
        once: (ev, fn) => track(this.events.once(ev, fn)),
        emit: (ev, data) => this.events.emit(ev, data),
        hook: (name, fn) => track(this.events.hook(name, fn))
      },

      fs: {
        listTree: () => this.fs.listTree(),
        listPaths: () => this.fs.listPaths(),
        listFolders: () => this.fs.listFolders(),
        readFile: (p) => this.fs.readFile(p),
        writeFile: (p, c) => this.fs.writeFile(p, c, `plugin:${pluginId}`),
        createFile: (p, c) => this.fs.createFile(p, c, `plugin:${pluginId}`),
        createFolder: (p) => this.fs.createFolder(p, `plugin:${pluginId}`),
        rename: (o, n) => this.fs.rename(o, n, `plugin:${pluginId}`),
        delete: (p) => this.fs.delete(p, `plugin:${pluginId}`),
        exists: (p) => this.fs.exists(p),
        search: (q) => this.fs.search(q),
        exportFile: (p) => this.fs.exportFile(p),
        exportWorkspace: () => this.fs.exportWorkspaceZip(),
        getNativeRootHandle: () => this.fs.getNativeRootHandle()
      },

      editor: {
        openFile: (p, line) => this.ui.openFile(p, line),
        saveActiveFile: () => this.ui.saveActiveFile(),
        closeTab: (p) => this.ui.closeTab(p),
        goToLine: (n) => this.ui.goToLine(n),
        togglePreview: (force) => this.ui.togglePreview(force),
        getLanguage: () => (this.ui.activeFile ? detectLanguage(this.ui.activeFile) : 'Plain Text'),
        getValue: () => this.ui.el.codeEditor.value,
        setValue: (text) => {
          const ta = this.ui.el.codeEditor;
          ta.setRangeText(String(text ?? ''), 0, ta.value.length, 'end'); // does not clear the native undo stack
          ta.dispatchEvent(new Event('input'));
        },
        insertText: (text) => {
          const ta = this.ui.el.codeEditor;
          const s = ta.selectionStart;
          const e = ta.selectionEnd;
          ta.setRangeText(text, s, e, 'end');
          ta.dispatchEvent(new Event('input'));
        },
        replaceRange: (start, end, text) => {
          const ta = this.ui.el.codeEditor;
          const prevTop = ta.scrollTop;
          const prevLeft = ta.scrollLeft;
          const s0 = Math.max(0, Math.min(start, ta.value.length));
          const e0 = Math.max(s0, Math.min(end, ta.value.length));
          ta.setRangeText(String(text ?? ''), s0, e0, 'end'); // does not clear the native undo stack
          ta.scrollTop = prevTop;
          ta.scrollLeft = prevLeft;
          ta.dispatchEvent(new Event('input'));
        },
        setSelection: (start, end) => {
          const ta = this.ui.el.codeEditor;
          const len = ta.value.length;
          const s0 = Math.max(0, Math.min(start, len));
          ta.focus();
          ta.setSelectionRange(s0, Math.max(s0, Math.min(end ?? start, len)));
        },
        getViewportLines: () => {
          const ta = this.ui.el.codeEditor;
          const lh = parseFloat(getComputedStyle(ta).lineHeight) || 19;
          const startLine = Math.max(1, Math.floor(ta.scrollTop / lh) + 1);
          const visibleCount = Math.max(10, Math.ceil(ta.clientHeight / lh));
          const before = ta.value.slice(0, ta.selectionStart).split('\n');
          return {
            startLine,
            endLine: startLine + visibleCount,
            cursorLine: before.length,
            cursorCol: before[before.length - 1].length + 1
          };
        },
        setOverlay: (renderFnOrNull) => {
          const ov = this.ui.el.editorPluginOverlay;
          ov.innerHTML = '';
          if (!renderFnOrNull) {
            ov.classList.add('hidden');
            return;
          }
          ov.classList.remove('hidden');
          renderFnOrNull(ov);
          if (!overlayDisposableAdded) {
            overlayDisposableAdded = true;
            track(() => {
              ov.innerHTML = '';
              ov.classList.add('hidden');
            });
          }
        }
      },

      preview: {
        getErrors: () => [...this.ui.previewErrors],
        clearErrors: () => {
          this.ui.previewErrors = [];
        },
        isPreviewing: () => Boolean(this.ui.activeFile && this.ui.previewingFiles.has(this.ui.activeFile))
      },

      commands: {
        register: (cmd) => track(this.commands.register(cmd)),
        execute: (id, ...args) => this.commands.execute(id, ...args),
        list: () => this.commands.list()
      },

      storage: {
        appKeys: STORAGE_KEYS,
        get: (key, fallback = null) => this.storage.readJson(`${STORAGE_KEYS.PLUGIN_PREFIX}${pluginId}.${key}`, fallback),
        set: (key, val) => this.storage.writeJson(`${STORAGE_KEYS.PLUGIN_PREFIX}${pluginId}.${key}`, val),
        remove: (key) => this.storage.removeRaw(`${STORAGE_KEYS.PLUGIN_PREFIX}${pluginId}.${key}`),
        raw: {
          get: (fullKey, fallback = null) => this.storage.getRaw(fullKey, fallback),
          set: (fullKey, val) => this.storage.setRaw(fullKey, val),
          remove: (fullKey) => this.storage.removeRaw(fullKey),
          keys: (prefix = '') => this.storage.keys(prefix),
          readAll: (prefix = '') => this.storage.readAll(prefix)
        }
      },

      ui: {
        toast: (msg, type) => this.ui.toast(msg, type),
        prompt: (opts) => this.ui.prompt(opts),
        confirm: (opts) => this.ui.confirm(opts),
        logOutput: (msg) => this.ui.logOutput(`[${pluginId}] ${msg}`),

        injectCSS: (cssText) => {
          const style = document.createElement('style');
          style.dataset.pluginStyle = pluginId;
          style.textContent = cssText;
          document.head.appendChild(style);
          return track(() => style.remove());
        },

        addPluginMenuItem: ({ id, label, shortcut, command, onClick }) => {
          const entry = { id: `${pluginId}:${id}`, label, shortcut, command, onClick };
          this.ui.pluginMenuItems = this.ui.pluginMenuItems.filter((i) => i.id !== entry.id); // dedupe
          this.ui.pluginMenuItems.push(entry);
          return track(() => {
            this.ui.pluginMenuItems = this.ui.pluginMenuItems.filter((i) => i !== entry);
          });
        },

        addTopMenu: ({ id, label, getItems }) => {
          const menuId = `plugin-${pluginId}-${id}`;
          const root = document.createElement('div');
          root.className = 'menu-root';
          root.dataset.menu = menuId;
          root.innerHTML = `<button class="menu-trigger">${escapeHtml(label)}</button>`;
          this.ui.el.menuPluginSlot.appendChild(root);
          this.ui.defineMenu(menuId, getItems);
          return track(() => {
            root.remove();
            this.ui.menus.delete(menuId);
          });
        },

        addSidebarTab: ({ id, title, render }) => {
          const key = `${pluginId}:${id}`;
          this.ui.sidebarTabs.set(key, { id: key, title, render });
          this.ui.renderSidebarTabs();
          return track(() => {
            this.ui.sidebarTabs.delete(key);
            if (this.ui.activeSidebarTab === key) this.ui.switchSidebarTab('explorer');
            this.ui.renderSidebarTabs();
          });
        },

        addBottomPanel: ({ id, title, render }) => {
          const key = `${pluginId}:${id}`;
          this.ui.bottomTabs.set(key, { id: key, title, render });
          const remove = track(() => {
            this.ui.bottomTabs.delete(key);
            if (this.ui.activeBottomTab === key) this.ui.activeBottomTab = 'console';
          });
          return {
            open: () => this.ui.openBottomTab(key),
            close: () => this.ui.toggleBottomPanel(false),
            remove
          };
        },

        addRightPanel: ({ id, title, render }) => {
          const key = `${pluginId}:${id}`;
          this.ui.rightPluginTabs.set(key, { id: key, title, render });
          const remove = track(() => {
            this.ui.rightPluginTabs.delete(key);
            const host = this.ui.rightTabHosts.get(key);
            if (host) {
              host.remove();
              this.ui.rightTabHosts.delete(key);
            }
            this.ui.renderRightPluginPane();
          });
          return {
            open: () => {
              this.ui.activeRightPluginTab = key;
              this.ui.toggleRightPluginPane(true);
            },
            close: () => this.ui.toggleRightPluginPane(false),
            remove
          };
        },

        addToolbarButton: ({ id, title = '', label = '', onClick }) => {
          document.getElementById(`toolbar-${pluginId}-${id}`)?.remove(); // dedupe re-registration
          const btn = document.createElement('button');
          btn.className = 'micro-btn';
          btn.id = `toolbar-${pluginId}-${id}`;
          btn.title = title;
          btn.textContent = label || title;
          btn.onclick = onClick;
          this.ui.el.editorToolbarSlot.appendChild(btn);
          return track(() => btn.remove());
        },

        addStatusItem: ({ id, align = 'right', text = '', title = '', onClick }) => {
          const slot = align === 'left' ? this.ui.el.statusLeftSlot : this.ui.el.statusRightSlot;
          const el = document.createElement('span');
          el.className = `status-item ${onClick ? 'clickable' : ''}`;
          el.dataset.statusId = `${pluginId}:${id}`;
          el.textContent = text;
          if (title) el.title = title;
          if (onClick) el.onclick = onClick;
          slot.appendChild(el);
          const remove = track(() => el.remove());
          return { update: (t) => { if (el.isConnected) el.textContent = String(t); }, remove };
        }
      }
    };
  }

  #registerCoreCommandsAndMenus() {
    const openFolderFlow = async () => {
      try {
        const res = await this.fs.openNativeDirectory();
        if (res.fallbackNeeded) this.ui.el.folderFallbackInput.click();
      } catch (err) {
        if (err.name !== 'AbortError') this.ui.toast(err.message, 'error');
      }
    };

    const refreshFolderFlow = async () => {
      if (this.fs.mode === 'native') await this.fs.refreshNativeIndex();
      this.ui.renderTree();
      this.ui.toast('Folder refreshed');
    };

    const exportWorkspaceFlow = async () => {
      try {
        const n = await this.fs.exportWorkspaceZip();
        this.ui.toast(`Exported ${n} file(s) as .zip`, 'gold');
      } catch (err) {
        this.ui.toast(err.message, 'error');
      }
    };

    const newFileFlow = async () => {
      const p = await this.ui.prompt({ title: 'New File', label: 'Path', placeholder: 'src/index.js' });
      if (!p) return;
      try {
        await this.fs.createFile(p, '');
        await this.ui.openFile(p);
      } catch (err) {
        this.ui.toast(`Cannot create file: ${err.message}`, 'error');
      }
    };

    const newFolderFlow = async () => {
      const p = await this.ui.prompt({ title: 'New Folder', label: 'Path', placeholder: 'src/utils' });
      if (!p) return;
      try {
        await this.fs.createFolder(p);
      } catch (err) {
        this.ui.toast(`Cannot create folder: ${err.message}`, 'error');
      }
    };

    const focusEditorExec = (cmd) => {
      this.ui.el.codeEditor.focus();
      document.execCommand(cmd);
    };

    // File & Folder Commands
    this.commands.register({ id: 'file.new', category: 'File', title: 'New File', keybinding: 'Ctrl+N', run: newFileFlow });
    this.commands.register({ id: 'file.newFolder', category: 'File', title: 'New Folder', run: newFolderFlow });
    this.commands.register({ id: 'file.openFolder', category: 'File', title: 'Open Local Folder', keybinding: 'Ctrl+O', run: openFolderFlow });
    this.commands.register({ id: 'file.refreshFolder', category: 'File', title: 'Refresh Folder Tree', run: refreshFolderFlow });
    this.commands.register({ id: 'file.save', category: 'File', title: 'Save File', keybinding: 'Ctrl+S', run: () => this.ui.saveActiveFile() });
    this.commands.register({ id: 'file.saveAll', category: 'File', title: 'Save All Files', keybinding: 'Ctrl+Shift+S', run: () => this.ui.saveAllFiles() });
    this.commands.register({
      id: 'file.exportActive',
      category: 'File',
      title: 'Export Active File…',
      run: async () => {
        if (!this.ui.activeFile) return;
        await this.fs.exportFile(this.ui.activeFile);
        this.ui.toast(`Exported ${basename(this.ui.activeFile)}`, 'gold');
      }
    });
    this.commands.register({ id: 'file.exportZip', category: 'File', title: 'Export Workspace (.zip)…', run: exportWorkspaceFlow });
    this.commands.register({ id: 'file.closeTab', category: 'File', title: 'Close Active Tab', keybinding: 'Ctrl+W', run: () => this.ui.closeTab(this.ui.activeFile) });
    this.commands.register({ id: 'file.closeOthers', category: 'File', title: 'Close Other Tabs', run: () => this.ui.closeOtherTabs(this.ui.activeFile) });
    this.commands.register({ id: 'file.closeAll', category: 'File', title: 'Close All Tabs', run: () => this.ui.closeAllTabs() });

    // Edit Commands
    this.commands.register({ id: 'edit.find', category: 'Edit', title: 'Find & Replace in File', keybinding: 'Ctrl+F', run: () => this.ui.openFindBar() });
    this.commands.register({ id: 'edit.findWorkspace', category: 'Edit', title: 'Search Across Folder', keybinding: 'Ctrl+Shift+F', run: () => this.ui.openBottomTab('search') });
    this.commands.register({
      id: 'edit.toggleComment',
      category: 'Edit',
      title: 'Toggle Line Comment',
      keybinding: 'Ctrl+/',
      run: () => {
        if (!this.ui.activeFile) return;
        const ta = this.ui.el.codeEditor;
        const COMMENT_PREFIX = { py: '# ', sh: '# ', bash: '# ', yml: '# ', yaml: '# ', rb: '# ', sql: '-- ' };
        const prefix = COMMENT_PREFIX[extOf(this.ui.activeFile)] || '// ';
        const s = ta.selectionStart;
        const selEnd = ta.selectionEnd;
        const blockStart = ta.value.lastIndexOf('\n', s - 1) + 1;
        const rawEnd = ta.value.indexOf('\n', selEnd);
        const blockEnd = rawEnd === -1 ? ta.value.length : rawEnd;
        const lines = ta.value.slice(blockStart, blockEnd).split('\n');
        const allCommented = lines.every((l) => !l.trim() || l.startsWith(prefix));
        const nextBlock = lines
          .map((l) => (allCommented ? (l.startsWith(prefix) ? l.slice(prefix.length) : l) : l && prefix + l))
          .join('\n');
        ta.setSelectionRange(blockStart, blockEnd);
        document.execCommand('insertText', false, nextBlock); // undoable comment toggle
        ta.setSelectionRange(blockStart, blockStart + nextBlock.length);
        ta.dispatchEvent(new Event('input'));
      }
    });
    this.commands.register({
      id: 'edit.trimSpaces',
      category: 'Edit',
      title: 'Trim Trailing Whitespace',
      run: () => {
        if (!this.ui.activeFile) return;
        const ta = this.ui.el.codeEditor;
        const before = ta.value;
        const after = before.replace(/[ \t]+$/gm, '');
        if (after === before) return this.ui.toast('No trailing whitespace found');
        const prevTop = ta.scrollTop;
        const prevLeft = ta.scrollLeft;
        ta.setSelectionRange(0, before.length);
        document.execCommand('insertText', false, after); // undoable trim
        ta.scrollTop = prevTop;
        ta.scrollLeft = prevLeft;
        ta.dispatchEvent(new Event('input'));
        this.ui.toast('Trimmed trailing spaces');
      }
    });
    this.commands.register({
      id: 'edit.duplicateLine',
      category: 'Edit',
      title: 'Duplicate Current Line',
      keybinding: 'Ctrl+D',
      run: () => {
        if (!this.ui.activeFile) return;
        const ta = this.ui.el.codeEditor;
        const s = ta.selectionStart;
        const lineStart = ta.value.lastIndexOf('\n', s - 1) + 1;
        const lineEndRaw = ta.value.indexOf('\n', s);
        const lineEnd = lineEndRaw === -1 ? ta.value.length : lineEndRaw;
        const line = ta.value.slice(lineStart, lineEnd);
        ta.setSelectionRange(lineEnd, lineEnd);
        document.execCommand('insertText', false, `\n${line}`); // undoable duplicate
        ta.dispatchEvent(new Event('input'));
      }
    });

    // View & Go Commands
    this.commands.register({ id: 'view.togglePreview', category: 'View', title: 'Toggle Live Preview', keybinding: 'Ctrl+Shift+V', run: () => this.ui.togglePreview() });
    this.commands.register({ id: 'view.toggleSidebar', category: 'View', title: 'Toggle Folder Sidebar', keybinding: 'Ctrl+B', run: () => this.ui.toggleSidebar() });
    this.commands.register({ id: 'view.toggleBottom', category: 'View', title: 'Toggle Bottom Panel', keybinding: 'Ctrl+J', run: () => this.ui.toggleBottomPanel() });
    this.commands.register({ id: 'view.toggleWrap', category: 'View', title: 'Toggle Word Wrap', run: () => this.storage.updateSettings({ wordWrap: !this.storage.settings.wordWrap }) });
    this.commands.register({ id: 'view.toggleLines', category: 'View', title: 'Toggle Line Numbers', run: () => this.storage.updateSettings({ lineNumbers: !this.storage.settings.lineNumbers }) });
    this.commands.register({ id: 'view.zoomIn', category: 'View', title: 'Increase Font Size', keybinding: 'Ctrl+=', run: () => this.storage.updateSettings({ fontSize: Math.min(EDITOR_FONT_MAX, this.storage.settings.fontSize + 1) }) });
    this.commands.register({ id: 'view.zoomOut', category: 'View', title: 'Decrease Font Size', keybinding: 'Ctrl+-', run: () => this.storage.updateSettings({ fontSize: Math.max(EDITOR_FONT_MIN, this.storage.settings.fontSize - 1) }) });
    this.commands.register({ id: 'view.palette', category: 'View', title: 'Command Palette', keybinding: 'Ctrl+Shift+P', run: () => this.ui.openPalette('>') });

    this.commands.register({ id: 'go.file', category: 'Go', title: 'Quick Open File', keybinding: 'Ctrl+P', run: () => this.ui.openPalette('') });
    this.commands.register({
      id: 'go.line',
      category: 'Go',
      title: 'Go to Line…',
      keybinding: 'Ctrl+G',
      run: async () => {
        if (!this.ui.activeFile) return;
        const val = await this.ui.prompt({ title: 'Go to Line', label: 'Line number', placeholder: '1' });
        if (val && !Number.isNaN(Number(val))) this.ui.goToLine(Number(val));
      }
    });

    // Settings Commands
    this.commands.register({ id: 'settings.open', category: 'Settings', title: 'Editor Preferences…', run: () => this.#openSettingsModal() });
    this.commands.register({ id: 'settings.storage', category: 'Settings', title: 'Inspect LocalStorage', run: () => this.#openStorageInspector() });

    // Dedicated Plugins Commands
    this.commands.register({
      id: 'plugins.importUrl',
      category: 'Plugins',
      title: 'Import Plugin from URL / Path…',
      run: async () => {
        const url = await this.ui.prompt({ title: 'Import Plugin (ES Module)', label: 'Module URL or relative path', placeholder: './plugins/my-plugin.js' });
        if (!url) return;
        try {
          await this.plugins.loadFromUrl(url, { persist: true });
        } catch (err) {
          this.ui.toast(`Plugin error: ${err.message}`, 'error');
        }
      }
    });
    this.commands.register({
      id: 'plugins.importFile',
      category: 'Plugins',
      title: 'Import Plugin (.js File)…',
      run: () => document.getElementById('plugin-file-input').click()
    });
    this.commands.register({
      id: 'plugins.loadActive',
      category: 'Plugins',
      title: 'Load Active File as Plugin',
      run: async () => {
        const active = this.ui.activeFile;
        if (!active || !/\.(js|mjs)$/.test(active)) return this.ui.toast('Open a .js or .mjs plugin file first.', 'error');
        try {
          await this.plugins.loadFromCode(this.ui.el.codeEditor.value, { label: active, persist: true });
        } catch (err) {
          this.ui.toast(`Plugin error: ${err.message}`, 'error');
        }
      }
    });
    this.commands.register({ id: 'plugins.manage', category: 'Plugins', title: 'Manage Loaded Plugins…', run: () => this.plugins.openManagerModal() });
    this.commands.register({ id: 'plugins.guide', category: 'Plugins', title: 'Plugin API & LocalStorage Guide', run: () => this.plugins.openGuideModal() });
    this.commands.register({
      id: 'plugins.createTemplate',
      category: 'Plugins',
      title: 'Create Starter Plugin Template',
      run: async () => {
        const id = `custom-${Date.now().toString().slice(-4)}`;
        const path = `plugins/${id}.js`;
        const code = `/**\n * Aurelia Plugin Template (All Permissions Granted)\n */\nexport default {\n  id: '${id}',\n  name: 'Custom Plugin (${id})',\n  version: '1.0.0',\n  description: 'Template with LocalStorage + Plugins Menu integration.',\n  apiVersion: '1',\n  permissions: ['*'],\n\n  activate(ctx) {\n    const runs = ctx.storage.get('runs', 0) + 1;\n    ctx.storage.set('runs', runs);\n\n    ctx.ui.addPluginMenuItem({\n      id: 'ping',\n      label: '${id}: Ping (Runs: ' + runs + ')',\n      onClick: () => ctx.ui.toast('Hello from ${id}!', 'gold')\n    });\n  }\n};\n`;
        await this.fs.createFile(path, code);
        await this.ui.openFile(path);
        this.ui.toast(`Created ${path}`, 'gold');
      }
    });

    // Top Menu Definitions
    this.ui.defineMenu('file', () => [
      { label: 'New File', shortcut: 'Ctrl+N', command: 'file.new' },
      { label: 'New Folder', command: 'file.newFolder' },
      { type: 'separator' },
      { label: 'Open Local Folder…', shortcut: 'Ctrl+O', command: 'file.openFolder' },
      { label: 'Refresh Folder Tree', command: 'file.refreshFolder' },
      { type: 'separator' },
      { label: 'Save', shortcut: 'Ctrl+S', command: 'file.save', disabled: !this.ui.activeFile },
      { label: 'Save All', shortcut: 'Ctrl+Shift+S', command: 'file.saveAll' },
      { label: 'Export Active File…', command: 'file.exportActive', disabled: !this.ui.activeFile },
      { label: 'Export Workspace (.zip)…', command: 'file.exportZip' },
      { type: 'separator' },
      { label: 'Close Tab', shortcut: 'Ctrl+W', command: 'file.closeTab', disabled: !this.ui.activeFile },
      { label: 'Close Other Tabs', command: 'file.closeOthers', disabled: this.ui.tabs.size < 2 },
      { label: 'Close All Tabs', command: 'file.closeAll', disabled: !this.ui.tabs.size },
      { type: 'separator' },
      {
        label: 'Reset Virtual Workspace',
        onClick: async () => {
          const ok = await this.ui.confirm({ title: 'Reset Workspace', message: 'Restore starter virtual workspace?', confirmLabel: 'Reset' });
          if (ok) {
            this.ui.autoSaveDebounced.cancel();
            this.ui.tabs.clear();
            this.ui.activeFile = null;
            this.ui.expandedFolders = new Set(['src', 'plugins']);
            this.ui.el.btnReconnectFolder.classList.add('hidden');
            this.fs.resetVirtualWorkspace();
            this.ui.toast('Workspace reset to starter files', 'gold');
          }
        }
      }
    ]);

    this.ui.defineMenu('edit', () => [
      { label: 'Undo', shortcut: 'Ctrl+Z', onClick: () => focusEditorExec('undo'), disabled: !this.ui.activeFile },
      { label: 'Redo', shortcut: 'Ctrl+Y', onClick: () => focusEditorExec('redo'), disabled: !this.ui.activeFile },
      { type: 'separator' },
      { label: 'Select All', shortcut: 'Ctrl+A', onClick: () => focusEditorExec('selectAll'), disabled: !this.ui.activeFile },
      { type: 'separator' },
      { label: 'Find & Replace in File', shortcut: 'Ctrl+F', command: 'edit.find', disabled: !this.ui.activeFile },
      { label: 'Search Across Folder', shortcut: 'Ctrl+Shift+F', command: 'edit.findWorkspace' },
      { type: 'separator' },
      { label: 'Toggle Line Comment', shortcut: 'Ctrl+/', command: 'edit.toggleComment', disabled: !this.ui.activeFile },
      { label: 'Duplicate Line', shortcut: 'Ctrl+D', command: 'edit.duplicateLine', disabled: !this.ui.activeFile },
      { label: 'Trim Trailing Whitespace', command: 'edit.trimSpaces', disabled: !this.ui.activeFile }
    ]);

    this.ui.defineMenu('view', () => [
      { label: 'Toggle Live Preview', shortcut: 'Ctrl+Shift+V', command: 'view.togglePreview', disabled: !this.ui.activeFile || !PREVIEWABLE_EXTS.has(extOf(this.ui.activeFile)) },
      { label: 'Toggle Folder Sidebar', shortcut: 'Ctrl+B', command: 'view.toggleSidebar' },
      { label: 'Toggle Bottom Panel', shortcut: 'Ctrl+J', command: 'view.toggleBottom' },
      { label: 'Command Palette', shortcut: 'Ctrl+Shift+P', command: 'view.palette' },
      { type: 'separator' },
      { label: `${this.storage.settings.wordWrap ? '✓ ' : ''}Word Wrap`, command: 'view.toggleWrap' },
      { label: `${this.storage.settings.lineNumbers ? '✓ ' : ''}Line Numbers`, command: 'view.toggleLines' },
      { label: `${this.storage.settings.showStatusBar ? '✓ ' : ''}Status Bar`, onClick: () => this.storage.updateSettings({ showStatusBar: !this.storage.settings.showStatusBar }) },
      { type: 'separator' },
      { label: 'Zoom In', shortcut: 'Ctrl+=', command: 'view.zoomIn' },
      { label: 'Zoom Out', shortcut: 'Ctrl+-', command: 'view.zoomOut' }
    ]);

    this.ui.defineMenu('go', () => [
      { label: 'Quick Open File…', shortcut: 'Ctrl+P', command: 'go.file' },
      { label: 'Go to Line…', shortcut: 'Ctrl+G', command: 'go.line', disabled: !this.ui.activeFile },
      { type: 'separator' },
      {
        label: 'Next Open Tab',
        onClick: () => {
          const keys = [...this.ui.tabs.keys()];
          if (keys.length > 1) this.ui.openFile(keys[(keys.indexOf(this.ui.activeFile) + 1) % keys.length]);
        }
      },
      {
        label: 'Previous Open Tab',
        onClick: () => {
          const keys = [...this.ui.tabs.keys()];
          if (keys.length > 1) this.ui.openFile(keys[(keys.indexOf(this.ui.activeFile) - 1 + keys.length) % keys.length]);
        }
      }
    ]);

    this.ui.defineMenu('settings', () => [
      { label: 'Editor Preferences…', command: 'settings.open' },
      { label: 'Inspect LocalStorage…', command: 'settings.storage' },
      { type: 'separator' },
      {
        label: 'Reset All Settings',
        onClick: () => {
          this.storage.resetSettings();
          this.ui.toast('Settings reset to defaults', 'gold');
        }
      }
    ]);

    this.ui.defineMenu('plugins', () => {
      const items = [
        { label: 'Import Plugin from URL / Path…', command: 'plugins.importUrl' },
        { label: 'Import Plugin (.js File)…', command: 'plugins.importFile' },
        { label: 'Load Active File as Plugin', command: 'plugins.loadActive', disabled: !/\.(js|mjs)$/.test(this.ui.activeFile || '') },
        { type: 'separator' },
        { label: `Manage Plugins (${this.plugins.loaded.size})…`, command: 'plugins.manage' },
        { label: 'Create Starter Plugin Template', command: 'plugins.createTemplate' },
        { label: 'Plugin API & LocalStorage Guide', command: 'plugins.guide' }
      ];
      if (this.ui.pluginMenuItems.length) {
        items.push({ type: 'separator' }, { type: 'section', label: 'Plugin Actions' });
        for (const pItem of this.ui.pluginMenuItems) items.push(pItem);
      }
      return items;
    });

    this.ui.defineMenu('help', () => [
      { label: 'Keyboard Shortcuts', onClick: () => this.#openShortcutsModal() },
      {
        label: 'About Aurelia Code',
        onClick: () =>
          this.ui.showModal({
            title: 'Aurelia Code',
            render: (b, f) => {
              b.innerHTML = `<p style="margin:0;color:var(--text-dim)">Minimalist personal dark &amp; gold code editor.<br>Plugin API v1 • All Permissions Granted • Live Preview • Local Folder Auto-Save.</p>`;
              f.innerHTML = `<button class="btn-gold-sm" id="about-ok">Close</button>`;
              document.getElementById('about-ok').onclick = () => this.ui.closeModal();
            }
          })
      }
    ]);

    // Explorer & Welcome buttons
    document.getElementById('btn-new-file').onclick = newFileFlow;
    document.getElementById('empty-new-file').onclick = newFileFlow;
    document.getElementById('btn-new-folder').onclick = newFolderFlow;
    document.getElementById('btn-open-folder').onclick = openFolderFlow;
    document.getElementById('empty-open-folder').onclick = openFolderFlow;
    document.getElementById('btn-export-ws').onclick = exportWorkspaceFlow;
    document.getElementById('btn-refresh-folder').onclick = refreshFolderFlow;
    document.getElementById('btn-collapse-all').onclick = () => {
      this.ui.expandedFolders.clear();
      this.ui.renderTree();
    };
    this.ui.el.folderFallbackInput.onchange = async (e) => {
      if (e.target.files?.length) {
        try {
          await this.fs.importFallbackFileList(e.target.files);
        } catch (err) {
          this.ui.toast(`Folder import failed: ${err.message}`, 'error');
        }
      }
      e.target.value = '';
    };

    // Global Keyboard Shortcuts
    window.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return; // never hijack IME composition
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (e.key === 'Escape') {
        if (this.ui.openMenuId) {
          this.ui.closeMenus();
        } else if (!this.ui.el.treeContextMenu.classList.contains('hidden')) {
          this.ui.el.treeContextMenu.classList.add('hidden');
        } else if (!this.ui.el.palette.classList.contains('hidden')) {
          this.ui.closePalette();
        } else if (!this.ui.el.modalBackdrop.classList.contains('hidden')) {
          this.ui.closeModal(null);
        } else if (!this.ui.el.findBar.classList.contains('hidden')) {
          this.ui.closeFindBar();
        }
      } else if (mod && k === 's' && e.shiftKey) {
        e.preventDefault();
        this.commands.execute('file.saveAll');
      } else if (mod && k === 's') {
        e.preventDefault();
        this.commands.execute('file.save');
      } else if (mod && k === 'o') {
        e.preventDefault();
        this.commands.execute('file.openFolder');
      } else if (mod && k === 'n') {
        e.preventDefault();
        this.commands.execute('file.new');
      } else if (mod && k === 'w') {
        e.preventDefault();
        this.commands.execute('file.closeTab');
      } else if (mod && k === 'v' && e.shiftKey) {
        e.preventDefault();
        this.commands.execute('view.togglePreview');
      } else if (mod && k === 'f' && e.shiftKey) {
        e.preventDefault();
        this.commands.execute('edit.findWorkspace');
      } else if (mod && k === 'f') {
        e.preventDefault();
        this.commands.execute('edit.find');
      } else if (mod && k === '/') {
        e.preventDefault();
        this.commands.execute('edit.toggleComment');
      } else if (mod && k === 'd') {
        e.preventDefault();
        this.commands.execute('edit.duplicateLine');
      } else if (mod && k === 'g') {
        e.preventDefault();
        this.commands.execute('go.line');
      } else if (mod && k === 'p' && e.shiftKey) {
        e.preventDefault();
        this.commands.execute('view.palette');
      } else if (mod && k === 'p') {
        e.preventDefault();
        this.commands.execute('go.file');
      } else if (mod && k === 'b') {
        e.preventDefault();
        this.commands.execute('view.toggleSidebar');
      } else if (mod && k === 'j') {
        e.preventDefault();
        this.commands.execute('view.toggleBottom');
      } else if (mod && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        this.commands.execute('view.zoomIn');
      } else if (mod && e.key === '-') {
        e.preventDefault();
        this.commands.execute('view.zoomOut');
      }
    });
  }

  #openSettingsModal() {
    const s = this.storage.settings;
    this.ui.showModal({
      title: 'Editor Preferences',
      render: (body, footer) => {
        body.innerHTML = `
          <div class="setting-row">
            <span>Font Size (px)</span>
            <input type="number" min="10" max="22" step="0.5" class="thin-input" style="width:80px" id="set-font" value="${s.fontSize}" />
          </div>
          <div class="setting-row">
            <span>Tab Size</span>
            <select class="thin-input" style="width:80px" id="set-tab">
              <option value="2" ${s.tabSize === 2 ? 'selected' : ''}>2</option>
              <option value="4" ${s.tabSize === 4 ? 'selected' : ''}>4</option>
            </select>
          </div>
          <label class="setting-row"><span>Word Wrap</span><input type="checkbox" id="set-wrap" ${s.wordWrap ? 'checked' : ''} /></label>
          <label class="setting-row"><span>Line Numbers</span><input type="checkbox" id="set-lines" ${s.lineNumbers ? 'checked' : ''} /></label>
          <label class="setting-row"><span>Auto-Save on Edit</span><input type="checkbox" id="set-autosave" ${s.autoSave ? 'checked' : ''} /></label>
          <label class="setting-row"><span>Show Status Bar</span><input type="checkbox" id="set-status" ${s.showStatusBar ? 'checked' : ''} /></label>
        `;
        footer.innerHTML = `
          <button class="btn-ghost-sm" id="set-cancel">Cancel</button>
          <button class="btn-gold-sm" id="set-save">Save Preferences</button>
        `;
        document.getElementById('set-font')?.focus();
        document.getElementById('set-font')?.select();
        document.getElementById('set-cancel').onclick = () => this.ui.closeModal();
        document.getElementById('set-save').onclick = () => {
          this.storage.updateSettings({
            fontSize: Math.min(EDITOR_FONT_MAX, Math.max(EDITOR_FONT_MIN, Number(document.getElementById('set-font').value) || 12.5)),
            tabSize: Number(document.getElementById('set-tab').value) || 2,
            wordWrap: document.getElementById('set-wrap').checked,
            lineNumbers: document.getElementById('set-lines').checked,
            autoSave: document.getElementById('set-autosave').checked,
            showStatusBar: document.getElementById('set-status').checked
          });
          this.ui.closeModal();
          this.ui.toast('Preferences saved', 'gold');
        };
        body.tabIndex = -1;
        body.onkeydown = (ev) => {
          if (ev.key === 'Enter' && !ev.isComposing) {
            ev.preventDefault();
            document.getElementById('set-save').click();
          }
        };
      }
    });
  }

  #openStorageInspector() {
    this.ui.showModal({
      title: 'LocalStorage Inspector',
      wide: true,
      render: (body, footer) => {
        const keys = this.storage.keys();
        const header = `<div class="plugin-card-meta" style="margin-bottom:6px">${keys.length} key(s) stored in localStorage</div>`;
        body.innerHTML = keys.length
          ? header + keys
              .map((k) => {
                const raw = localStorage.getItem(k) || '';
                return `<div class="plugin-card"><div class="plugin-card-head"><span class="plugin-card-title">${escapeHtml(k)}</span><span class="plugin-card-meta">${raw.length} chars</span></div><pre class="guide-pre" style="max-height:100px">${escapeHtml(raw.slice(0, 600))}</pre></div>`;
              })
              .join('')
          : '<div class="empty-hint">LocalStorage is empty.</div>';
        footer.innerHTML = `<button class="btn-gold-sm" id="ls-close">Close</button>`;
        document.getElementById('ls-close').onclick = () => this.ui.closeModal();
      }
    });
  }

  #openShortcutsModal() {
    const list = this.commands
      .list()
      .filter((c) => c.keybinding)
      .sort((a, b) => `${a.category || ''}${a.title}`.localeCompare(`${b.category || ''}${b.title}`));
    this.ui.showModal({
      title: 'Keyboard Shortcuts',
      render: (body, footer) => {
        body.innerHTML = list
          .map((c) => `<div class="setting-row"><span>${escapeHtml(c.title)}</span><kbd>${escapeHtml(c.keybinding)}</kbd></div>`)
          .join('');
        footer.innerHTML = `<button class="btn-gold-sm" id="sc-close">Close</button>`;
        document.getElementById('sc-close').onclick = () => this.ui.closeModal();
      }
    });
  }

  /* ---------- Desktop PWA lifecycle (install, updates, launch, storage) ---------- */

  #registerServiceWorker() {
    if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloadOnce = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      // Reload only on real updates (a controller existed before), never on first install.
      if (!hadController || reloadOnce) return;
      reloadOnce = true;
      window.location.reload();
    });
    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => {
        reg.addEventListener('updatefound', () => {
          const worker = reg.installing;
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller && !this._updateToastShown) {
              this._updateToastShown = true;
              this.ui.toast('A new version of Aurelia Code is ready', 'gold', {
                label: 'Reload',
                onClick: () => reg.waiting?.postMessage({ type: 'SKIP_WAITING' })
              });
            }
          });
        });
      })
      .catch((err) => console.warn('[SW] registration failed:', err));
  }

  #consumeLaunchQueue() {
    if (!('launchQueue' in window) || typeof window.launchQueue?.setConsumer !== 'function') return;
    window.launchQueue.setConsumer(async (params) => {
      const handles = params?.files || [];
      if (!handles.length) return;
      for (const handle of handles) {
        try {
          if ((await handle.queryPermission({ mode: 'read' })) !== 'granted') continue;
          const file = await handle.getFile();
          if (file.size > 2 * 1024 * 1024) {
            this.ui.toast(`Skipped ${handle.name} — larger than 2 MB`, 'error');
            continue;
          }
          let target = normalizePath(handle.name);
          if (await this.fs.exists(target)) {
            const dot = target.lastIndexOf('.');
            target = dot > 0 ? `${target.slice(0, dot)} (1)${target.slice(dot)}` : `${target} (1)`;
          }
          await this.fs.writeFile(target, await file.text(), 'os-launch');
          await this.ui.openFile(target);
          this.ui.toast(`Opened from OS: ${target}`, 'gold');
        } catch (err) {
          if (err?.name !== 'AbortError') this.ui.toast(`Could not open ${handle.name}: ${err.message}`, 'error');
        }
      }
    });
  }

  #handleLaunchUrlCommand() {
    const cmd = new URLSearchParams(window.location.search).get('cmd');
    if (!cmd) return;
    window.history.replaceState({}, '', window.location.pathname); // avoid re-firing on reload
    if (this.commands.commands.has(cmd)) {
      this.commands.execute(cmd).catch((err) => console.warn(`[Launch] command "${cmd}" failed:`, err));
    }
  }

  #initInstallUX() {
    const btn = this.ui.el.btnInstall;
    if (!btn) return;
    const DISMISS_KEY = STORAGE_KEYS.INSTALL_DISMISSED;
    let deferredPrompt = null;
    const dismissedRecently = () =>
      Date.now() - (Number(this.storage.getRaw(DISMISS_KEY)) || 0) < 7 * 24 * 60 * 60 * 1000;

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredPrompt = e;
      if (!dismissedRecently()) btn.classList.remove('hidden');
    });

    btn.onclick = async () => {
      btn.classList.add('hidden');
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice.catch(() => ({ outcome: 'dismissed' }));
      deferredPrompt = null;
      if (outcome === 'accepted') this.ui.toast('Installing Aurelia Code…', 'gold');
      else this.storage.setRaw(DISMISS_KEY, Date.now()); // respect the dismissal for 7 days
    };

    window.addEventListener('appinstalled', () => {
      deferredPrompt = null;
      btn.classList.add('hidden');
      this.ui.toast('Aurelia Code installed', 'success');
    });
  }

  #requestPersistentStorage() {
    const storage = navigator.storage;
    if (typeof storage?.persist !== 'function') return;
    let granted = false;
    const attempt = () =>
      storage
        .persist()
        .then((ok) => {
          if (ok && !granted) {
            granted = true;
            this.ui.logOutput('Persistent storage granted — local data protected from eviction.');
          }
        })
        .catch(() => {});
    attempt();
    // Some browsers only grant persistence after a user gesture — retry exactly once.
    document.addEventListener('pointerdown', () => { if (!granted) attempt(); }, { once: true });
  }

  async init() {
    if (this._inited) return; // double-boot guard
    this._inited = true;
    this.#registerCoreCommandsAndMenus();
    this.commands.onError = (id, err) => this.ui.toast(err?.message || `Command "${id}" failed`, 'error');

    this.events.on('fs:changed', (evt) => this.ui.handleFsChanged(evt));
    this.events.on('fs:ready', () => {
      this.ui.autoSaveDebounced.cancel();
      this.ui.tabs.clear();
      this.ui.previewingFiles.clear();
      this.ui.activeFile = null;
      this.ui.updateWorkspaceHeader();
      this.ui.renderTree();
      this.ui.renderTabs();
      const first = this.fs.listPaths()[0];
      if (first) this.ui.openFile(first);
    });

    const restored = await this.fs.tryRestoreNativeDirectory();
    if (restored.status === 'prompt') {
      this.ui.el.btnReconnectFolder.textContent = `Reconnect: ${restored.name}`;
      this.ui.el.btnReconnectFolder.classList.remove('hidden');
    }

    this.ui.updateWorkspaceHeader();
    if (restored.status !== 'connected') {
      await this.ui.restoreSession();
    }
    await this.plugins.restoreAll();

    this.#registerServiceWorker();
    this.#consumeLaunchQueue();
    this.#initInstallUX();
    this.#requestPersistentStorage();

    this.events.emit('app:ready', this);
    this.#handleLaunchUrlCommand();
  }
}

const app = new AureliaEditor();
window.Aurelia = app;
app.init().catch((err) => console.error('[Aurelia] boot failed:', err));