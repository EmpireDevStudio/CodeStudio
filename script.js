/**
 * Aurelia Code — Personal Minimalist Editor & Trusted Plugin Microkernel
 * ============================================================================
 *  1. EventBus           -> Pub/Sub events & async middleware hooks
 *  2. StorageService     -> Settings, session & unrestricted localStorage API
 *  3. FileSystemManager  -> Unified Virtual FS + Native Local Folder API + ZIP Export
 *  4. CommandRegistry    -> Commands, keybindings & Command Palette
 *  5. UIManager          -> Top menus, folder tree, code viewer, Live Preview & slots
 *  6. PluginManager      -> ES module loader, auto full-permissions & guide
 *  7. AureliaEditor      -> Microkernel wiring the generic Service Registry & Plugins
 */


export const STORAGE_KEYS = Object.freeze({
  VFS: 'aurelia.vfs.v1',
  SETTINGS: 'aurelia.settings.v1',
  SESSION: 'aurelia.session.v1',
  PENDING_NATIVE_SESSION: 'aurelia.session.pending-native.v1',
  PLUGINS: 'aurelia.plugins.v1',
  INSTALL_DISMISSED: 'aurelia.install.dismissedAt',
  PLUGIN_PREFIX: 'aurelia.plugin.'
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

const PREVIEWABLE_EXTS = new Set(['html', 'htm', 'md', 'markdown', 'svg']);
const EDITOR_FONT_MIN = 10;
const EDITOR_FONT_MAX = 22;

const escapeHtml = (str = '') =>
  String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

const markdownCodeBlock = (content, language = '') => {
  const source = String(content ?? '');
  const runs = source.match(/`+/g) || [];
  let fenceLength = 3;
  for (const run of runs) fenceLength = Math.max(fenceLength, run.length + 1);
  const fence = '`'.repeat(fenceLength);
  return `${fence}${language}\n${source}\n${fence}`;
};

const normalizePath = (p = '') => {
  const parts = String(p ?? '').replaceAll('\\', '/').split('/').filter((s) => s && s !== '.');
  if (parts.some((s) => s === '..' || s.includes('\0'))) throw new Error(`Invalid path: "${p}"`);
  return parts.join('/');
};

const resolveRelativePath = (fromFile = '', rel = '') => {
  const cleanRel = String(rel).split('?')[0].split('#')[0].trim();
  if (!cleanRel || /^(?:https?:|data:|blob:|file:|mailto:|#|\/\/)/i.test(cleanRel)) return null;
  const base = fromFile ? normalizePath(fromFile).split('/').slice(0, -1) : [];
  for (const seg of cleanRel.replaceAll('\\', '/').split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') { if (base.length) base.pop(); }
    else base.push(seg);
  }
  return base.join('/');
};

const basename = (p = '') => normalizePath(p).split('/').pop() || '';
const dirname = (p = '') => { const parts = normalizePath(p).split('/'); parts.pop(); return parts.join('/'); };
const extOf = (p = '') => { const n = basename(p); const idx = n.lastIndexOf('.'); return idx > 0 ? n.slice(idx + 1).toLowerCase() : ''; };

const detectLanguage = (p = '') => ({
  js: 'JavaScript', mjs: 'JavaScript', ts: 'TypeScript', jsx: 'JSX', tsx: 'TSX', json: 'JSON',
  html: 'HTML5', htm: 'HTML5', css: 'CSS3', md: 'Markdown', markdown: 'Markdown', svg: 'SVG',
  py: 'Python', sh: 'Shell', bash: 'Shell', yml: 'YAML', yaml: 'YAML', xml: 'XML', csv: 'CSV', txt: 'Plain Text'
}[extOf(p)] || 'Plain Text');

const debounce = (fn, ms = 250) => {
  let t;
  const debounced = (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  debounced.flush = (...args) => { clearTimeout(t); return fn(...args); };
  debounced.cancel = () => clearTimeout(t);
  return debounced;
};

const triggerDownload = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.rel = 'noopener';
  document.body.appendChild(a);
  try { a.click(); } finally { a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
};

const copyToClipboard = async (text) => {
  try {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* fallback */ }
  try {
    let scratch;
    try {
      scratch = document.createElement('textarea');
      scratch.value = String(text);
      scratch.setAttribute('readonly', '');
      scratch.style.cssText = 'position:fixed;top:-9999px;opacity:0';
      document.body.appendChild(scratch);
      scratch.select();
      return document.execCommand('copy');
    } finally {
      scratch?.remove();
    }
  } catch {
    return false;
  }
};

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
  for (let i = 0; i < bytes.length; i++) c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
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
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true);
    lv.setUint32(14, crc, true); lv.setUint32(18, dataBytes.length, true); lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    localParts.push(new Uint8Array(lh), nameBytes, dataBytes);

    const ch = new ArrayBuffer(46);
    const cv = new DataView(ch);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true);
    cv.setUint32(16, crc, true); cv.setUint32(20, dataBytes.length, true); cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true); cv.setUint32(42, offset, true);
    centralParts.push(new Uint8Array(ch), nameBytes);
    offset += 30 + nameBytes.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new ArrayBuffer(22);
  const ev = new DataView(eocd);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, entries.length, true); ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true); ev.setUint32(16, offset, true);
  return new Blob([...localParts, ...centralParts, new Uint8Array(eocd)], { type: 'application/zip' });
};

const NativeHandleStore = {
  DB: 'aurelia-handles-v1',
  STORE: 'handles',
  KEY: 'lastRootDir',
  open() {
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) return reject(new Error('No IndexedDB'));
      const req = indexedDB.open(this.DB, 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(this.STORE)) req.result.createObjectStore(this.STORE); };
      req.onsuccess = () => { const db = req.result; db.onversionchange = () => db.close(); resolve(db); };
      req.onerror = () => reject(req.error);
    });
  },
  async save(handle) {
    let db;
    try {
      db = await this.open();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(this.STORE, 'readwrite');
        tx.objectStore(this.STORE).put(handle, this.KEY);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error || new Error('IndexedDB handle save failed.'));
        tx.onabort = () => reject(tx.error || new Error('IndexedDB handle save was aborted.'));
      });
      return true;
    } catch (err) {
      console.warn('[Storage] Failed saving local folder handle:', err);
      return false;
    } finally {
      db?.close();
    }
  },
  async load() {
    let db;
    try {
      db = await this.open();
      const handle = await new Promise((res, rej) => { const tx = db.transaction(this.STORE, 'readonly'); const req = tx.objectStore(this.STORE).get(this.KEY); req.onsuccess = () => res(req.result || null); req.onerror = () => rej(req.error); });
      return handle;
    } catch (err) {
      console.warn('[Storage] Failed loading local folder handle:', err);
      return null;
    } finally {
      db?.close();
    }
  },
  async clear() {
    let db;
    try {
      db = await this.open();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(this.STORE, 'readwrite');
        tx.objectStore(this.STORE).delete(this.KEY);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error || new Error('IndexedDB handle removal failed.'));
        tx.onabort = () => reject(tx.error || new Error('IndexedDB handle removal was aborted.'));
      });
    } catch (err) {
      console.warn('[Storage] Failed removing local folder handle:', err);
    } finally {
      db?.close();
    }
  }
};

/* ============================================================================
   1. EventBus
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
    const off = this.on(event, (payload) => { off(); fn(payload); });
    return off;
  }
  off(event, fn) {
    const set = this.listeners.get(event);
    if (set) { set.delete(fn); if (!set.size) this.listeners.delete(event); }
  }
  emit(event, payload) {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of [...set]) {
      try { fn(payload); } catch (err) { console.error(`[EventBus] error in "${event}":`, err); }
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
      } catch (err) { console.error(`[EventBus] hook error in "${name}":`, err); }
    }
    return curr;
  }
}

class ServiceRegistry {
  constructor(events) {
    this.events = events;
    this.services = new Map();
  }
  register(name, api, meta = {}, owner = '') {
    if (!name) throw new TypeError('Service name is required.');
    const current = this.services.get(name);
    if (current && current.owner !== owner) throw new Error(`Service "${name}" is already registered by "${current.owner}".`);
    this.services.set(name, { api, owner, meta: { version: meta.version || '1', description: meta.description || '', ...meta } });
    this.events.emit('service:registered', { name, meta: this.services.get(name).meta, owner });
    return () => this.unregister(name, owner);
  }
  unregister(name, owner) {
    const current = this.services.get(name);
    if (!current || (owner && current.owner !== owner)) return false;
    this.services.delete(name);
    this.events.emit('service:unregistered', { name, owner });
    return true;
  }
  get(name) { return this.services.get(name)?.api || null; }
  has(name) { return this.services.has(name); }
  list() { return [...this.services].map(([name, v]) => ({ name, owner: v.owner, version: v.meta.version, description: v.meta.description })); }
  require(name) {
    const api = this.get(name);
    if (!api) throw new Error(`Service "${name}" is not available. Ensure its plugin is enabled.`);
    return api;
  }
  onChange(name, callback, options = {}) {
    if (typeof callback !== 'function') throw new TypeError('Service onChange callback must be a function.');
    if (options.immediate !== false) callback(this.get(name));
    const onRegistered = (payload) => { if (payload.name === name) callback(this.get(name)); };
    const onUnregistered = (payload) => { if (payload.name === name) callback(null); };
    const offA = this.events.on('service:registered', onRegistered);
    const offB = this.events.on('service:unregistered', onUnregistered);
    return () => { offA(); offB(); };
  }
}

/* ============================================================================
   2. StorageService
   ============================================================================ */

class StorageService {
  constructor(events) {
    this.events = events;
    this.settings = this.#sanitizeSettings({ ...DEFAULT_SETTINGS, ...this.readJson(STORAGE_KEYS.SETTINGS, {}) });
  }
  #sanitizeSettings(s) {
    const num = (v, d, min, max) => { const x = Number(v); return Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : d; };
    return {
      fontSize: num(s.fontSize, DEFAULT_SETTINGS.fontSize, EDITOR_FONT_MIN, EDITOR_FONT_MAX),
      tabSize: num(s.tabSize, DEFAULT_SETTINGS.tabSize, 1, 8),
      wordWrap: Boolean(s.wordWrap),
      lineNumbers: Boolean(s.lineNumbers),
      autoSave: Boolean(s.autoSave),
      autoSaveDelay: num(s.autoSaveDelay, DEFAULT_SETTINGS.autoSaveDelay, 200, 5000),
      showStatusBar: Boolean(s.showStatusBar),
      sidebarVisible: Boolean(s.sidebarVisible),
      sidebarWidth: num(s.sidebarWidth, DEFAULT_SETTINGS.sidebarWidth, 96, 640)
    };
  }
  readJson(key, fallback = null) {
    let raw;
    try {
      raw = localStorage.getItem(key);
    } catch (err) {
      console.warn(`[Storage] Failed reading "${key}":`, err);
      return fallback;
    }
    if (raw === null) return fallback;
    try {
      return JSON.parse(raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw);
    } catch (err) {
      console.warn(`[Storage] Invalid JSON in "${key}":`, err);
      return fallback;
    }
  }
  writeJson(key, value) {
    if (value === undefined) return false;
    try {
      localStorage.setItem(key, JSON.stringify(value));
      this.events.emit('storage:changed', { key, value });
      return true;
    } catch (err) {
      console.warn(`[Storage] Failed writing "${key}":`, err);
      return false;
    }
  }
  updateSettings(patch) {
    this.settings = this.#sanitizeSettings({ ...this.settings, ...patch });
    this.writeJson(STORAGE_KEYS.SETTINGS, this.settings);
    this.events.emit('settings:changed', this.settings);
    return this.settings;
  }
  resetSettings() {
    this.settings = { ...DEFAULT_SETTINGS };
    this.writeJson(STORAGE_KEYS.SETTINGS, this.settings);
    this.events.emit('settings:changed', this.settings);
  }
  saveSession(session) { return this.writeJson(STORAGE_KEYS.SESSION, session); }
  loadSession(sessionOverride = undefined) {
    const s = sessionOverride === undefined
      ? this.readJson(STORAGE_KEYS.SESSION, { openTabs: [], activeFile: null, expandedFolders: ['src', 'plugins'] })
      : sessionOverride;
    if (!s || typeof s !== 'object') return { openTabs: [], activeFile: null, expandedFolders: [] };
    return {
      openTabs: Array.isArray(s.openTabs) ? s.openTabs : [],
      activeFile: typeof s.activeFile === 'string' ? s.activeFile : null,
      expandedFolders: Array.isArray(s.expandedFolders) ? s.expandedFolders : [],
      drafts: Array.isArray(s.drafts) ? s.drafts : [],
      tabState: Array.isArray(s.tabState) ? s.tabState : [],
      previewingFiles: Array.isArray(s.previewingFiles) ? s.previewingFiles : [],
      workspace: s.workspace && typeof s.workspace === 'object' && !Array.isArray(s.workspace) ? s.workspace : null,
      view: s.view && typeof s.view === 'object' && !Array.isArray(s.view) ? s.view : null
    };
  }
  getRaw(key, fallback = null) {
    let raw;
    try {
      raw = localStorage.getItem(key);
    } catch (err) {
      console.warn(`[Storage] Failed reading raw "${key}":`, err);
      return fallback;
    }
    if (raw === null) return fallback;
    try { return JSON.parse(raw); } catch { return raw; }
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
    try {
      localStorage.removeItem(key);
    } catch (err) {
      console.warn(`[Storage] Failed removing "${key}":`, err);
      return false;
    }
    this.events.emit('storage:changed', { key, removed: true });
    return true;
  }
  keys(prefix = '') {
    const out = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(prefix)) out.push(k);
      }
    } catch (err) {
      console.warn(`[Storage] Failed listing keys for "${prefix}":`, err);
      return [];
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
   3. FileSystemManager
   ============================================================================ */

const DEFAULT_WORKSPACE = {
  name: 'workspace',
  folders: ['src', 'plugins'],
  files: {
    'README.md': `# Aurelia Code

Ultra-thin dark & gold code editor with modular AI Hub Bus, Plugin Maker, and Live Preview.

## Built-In Tools
- **AI Hub**: Verify provider keys and discover/test chat models with a two-phase ping + exact math benchmark. The Learning tab charts 15 long-term metrics per model/key from real plugin requests and feedback; benchmark probes are excluded.
- **Plugin Maker**: Describe an idea, answer four AI-generated multiple-choice questions (or write your own answers), choose features with Yes/No, and generate a full plugin prompt.
- **Live Preview**: Open any \`.html\`, \`.md\`, or \`.svg\` file and click **Preview** in the editor bar.
- **Local Folder Auto-Save**: Open a local folder (\`Ctrl+O\`) to edit directly on disk.
`,
    'src/app.js': `export function hello(target = 'Aurelia') {\n  return \`Hello, \${target}!\`;\n}\n\nconsole.log(hello());\n`,
    'plugins/example-wordcount.js': `/**
 * Example Aurelia Plugin (API v1)
 * Load via Plugins -> Load Active File as Plugin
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
      onClick: () => ctx.ui.toast(\`Stored word count: \${ctx.storage.get('lastCount', 0)}\`, 'gold')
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

const cloneDefaultWorkspace = () => {
  const workspace = structuredClone(DEFAULT_WORKSPACE);
  workspace.files = Object.assign(Object.create(null), workspace.files);
  return workspace;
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
    if (!this.vfs.identity) { this.vfs.identity = createWorkspaceIdentity(); this.#saveVfs(); }
    this.workspaceName = this.vfs.name || 'workspace';
  }
  #loadVfs() {
    const saved = this.storage.readJson(STORAGE_KEYS.VFS);
    if (!saved || typeof saved !== 'object' || Array.isArray(saved) ||
      !saved.files || typeof saved.files !== 'object' || Array.isArray(saved.files) ||
      !Array.isArray(saved.folders)) return cloneDefaultWorkspace();

    const files = Object.create(null);
    const entries = Object.entries(saved.files)
      .filter(([, content]) => typeof content === 'string')
      .sort(([a], [b]) => a.length - b.length);
    for (const [path, content] of entries) {
      let clean;
      try { clean = normalizePath(path); } catch { continue; }
      if (!clean || clean !== path) continue;
      let parent = dirname(clean);
      let hasFileParent = false;
      while (parent) {
        if (Object.hasOwn(files, parent)) { hasFileParent = true; break; }
        parent = dirname(parent);
      }
      if (!hasFileParent) files[clean] = content;
    }

    const folders = new Set();
    for (const path of saved.folders) {
      if (typeof path !== 'string') continue;
      let clean;
      try { clean = normalizePath(path); } catch { continue; }
      if (!clean || clean !== path || Object.hasOwn(files, clean)) continue;
      let parent = dirname(clean);
      let hasFileParent = false;
      while (parent) {
        if (Object.hasOwn(files, parent)) { hasFileParent = true; break; }
        parent = dirname(parent);
      }
      if (!hasFileParent) folders.add(clean);
    }
    for (const path of Object.keys(files)) {
      let parent = dirname(path);
      while (parent) {
        if (!Object.hasOwn(files, parent)) folders.add(parent);
        parent = dirname(parent);
      }
    }

    return {
      name: typeof saved.name === 'string' && saved.name.trim() ? saved.name.trim().slice(0, 120) : 'workspace',
      identity: typeof saved.identity === 'string' ? saved.identity.slice(0, 120) : '',
      folders: [...folders].sort(),
      files
    };
  }
  #saveVfs() {
    if (this.mode !== 'virtual') return true;
    return this.storage.writeJson(STORAGE_KEYS.VFS, this.vfs);
  }
  #commitVfs() {
    if (!this.#saveVfs()) {
      throw new Error('Workspace could not be saved to browser storage. Free storage or export a backup, then retry.');
    }
  }
  #assertVirtualParentFolders(path) {
    let parent = dirname(path);
    while (parent) {
      if (Object.hasOwn(this.vfs.files, parent)) {
        throw new Error(`Cannot use "${parent}" as a folder because a file exists there.`);
      }
      parent = dirname(parent);
    }
  }
  #addVirtualParents(folders, path) {
    let parent = dirname(path);
    while (parent) {
      if (!folders.includes(parent)) folders.push(parent);
      parent = dirname(parent);
    }
  }
  resetVirtualWorkspace() {
    const nextWorkspace = cloneDefaultWorkspace();
    nextWorkspace.identity = createWorkspaceIdentity();
    if (!this.storage.writeJson(STORAGE_KEYS.VFS, nextWorkspace)) {
      throw new Error('Workspace could not be reset because browser storage is full or unavailable.');
    }
    this.mode = 'virtual';
    this.rootHandle = null;
    this.pendingHandle = null;
    this.nativeEntries.clear();
    void NativeHandleStore.clear();
    this.vfs = nextWorkspace;
    this.workspaceName = this.vfs.name;
    this.events.emit('fs:ready', { mode: 'virtual', workspaceName: this.workspaceName });
  }
  getNativeRootHandle() { return this.rootHandle; }
  getWorkspaceIdentity() { return this.mode === 'virtual' ? this.vfs.identity : null; }

  async tryRestoreNativeDirectory() {
    if (!('showDirectoryPicker' in window)) return { status: 'unsupported' };
    const handle = await NativeHandleStore.load();
    if (!handle) return { status: 'none' };
    try {
      const perm = await handle.queryPermission({ mode: 'readwrite' });
      if (perm === 'granted') { await this.#activateNativeHandle(handle); return { status: 'connected', name: handle.name }; }
      this.pendingHandle = handle;
      return { status: 'prompt', name: handle.name };
    } catch { return { status: 'none' }; }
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
    const handleSaved = await NativeHandleStore.save(handle);
    await this.#activateNativeHandle(handle);
    return { fallbackNeeded: false, name: handle.name, handleSaved };
  }

  async importFallbackFileList(fileList) {
    const files = Object.create(null);
    const folders = new Set();
    const skippedFiles = [];
    let rootName = 'folder';
    let totalBytes = 0;
    const MAX_IMPORT_BYTES = 8 * 1024 * 1024;
    const MAX_IMPORT_FILE_BYTES = 1024 * 1024;

    for (const file of fileList) {
      const rel = file.webkitRelativePath || file.name;
      const parts = rel.split('/').filter(Boolean);
      if (parts.length > 1) { rootName = parts[0]; parts.shift(); }
      const p = normalizePath(parts.join('/'));
      if (!p || p.startsWith('.git/') || p.startsWith('node_modules/')) continue;
      if (basename(p) === '.DS_Store' || basename(p) === 'Thumbs.db') continue;
      if (file.size > MAX_IMPORT_FILE_BYTES) { skippedFiles.push(p); continue; }
      totalBytes += file.size;
      if (totalBytes > MAX_IMPORT_BYTES) throw new Error('Import exceeds 8 MB — use Open Local Folder instead.');
      let dir = dirname(p);
      while (dir) { folders.add(dir); dir = dirname(dir); }
      files[p] = await file.text();
    }

    const importedWorkspace = { name: rootName, identity: createWorkspaceIdentity(), folders: [...folders].sort(), files };
    if (!this.storage.writeJson(STORAGE_KEYS.VFS, importedWorkspace)) {
      throw new Error('Imported folder could not be saved to browser storage. Import a smaller folder or export a backup.');
    }
    this.mode = 'virtual';
    this.rootHandle = null;
    this.pendingHandle = null;
    this.vfs = importedWorkspace;
    this.workspaceName = rootName;
    this.events.emit('fs:ready', { mode: 'virtual', workspaceName: rootName });
    return { skippedFiles };
  }

  async refreshNativeIndex() {
    if (this.mode !== 'native' || !this.rootHandle) return;
    this.nativeEntries.clear();
    const walk = async (dirHandle, prefix = '') => {
      for await (const [name, entry] of dirHandle.entries()) {
        if (name === '.git' || name === 'node_modules') continue;
        const p = prefix ? `${prefix}/${name}` : name;
        try {
          if (entry.kind === 'directory') { this.nativeEntries.set(p, { type: 'folder', handle: entry }); await walk(entry, p); }
          else this.nativeEntries.set(p, { type: 'file', handle: entry });
        } catch { /* skip unreadable */ }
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
    if (this.mode === 'native') return [...this.nativeEntries.entries()].filter(([, v]) => v.type === 'file').map(([k]) => k).sort();
    return Object.keys(this.vfs.files).sort();
  }
  listFolders() {
    if (this.mode === 'native') return [...this.nativeEntries.entries()].filter(([, v]) => v.type === 'folder').map(([k]) => k).sort();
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
    for (const p of this.listPaths()) ensureFolder(dirname(p)).children.push({ name: basename(p), path: p, type: 'file' });
    const sortNode = (node) => {
      if (!node.children) return;
      node.children.sort((a, b) => (a.type !== b.type ? (a.type === 'folder' ? -1 : 1) : a.name.localeCompare(b.name, undefined, { numeric: true })));
      node.children.forEach(sortNode);
    };
    sortNode(root);
    return root;
  }

  async exists(path) {
    const clean = normalizePath(path);
    if (!clean) return false;
    if (this.mode === 'native') return this.nativeEntries.has(clean);
    return Object.hasOwn(this.vfs.files, clean) || this.vfs.folders.includes(clean);
  }

  async readFile(path) {
    const clean = normalizePath(path);
    if (!clean) throw new Error('File path cannot be empty.');
    if (this.mode === 'native') {
      const entry = this.nativeEntries.get(clean);
      if (!entry || entry.type !== 'file') throw new Error(`File not found: ${clean}`);
      const file = await entry.handle.getFile();
      if (file.size > 16 * 1024 * 1024) throw new Error(`${clean} is too large to open (over 16 MB).`);
      return await file.text();
    }
    if (!Object.hasOwn(this.vfs.files, clean)) throw new Error(`File not found: ${clean}`);
    return this.vfs.files[clean];
  }

  async writeFile(path, content, source = 'user', emitEvent = true) {
    const clean = normalizePath(path);
    if (!clean) throw new Error('File path cannot be empty.');
    const finalContent = await this.events.applyHooks('file:beforeSave', String(content ?? ''), { path: clean, source });
    if (typeof finalContent !== 'string') throw new TypeError('A before-save hook must return string file content.');
    if (this.mode === 'native') {
      await this.#ensureNativeWrite();
      const parentDir = await this.#ensureNativeDir(dirname(clean));
      const handle = await parentDir.getFileHandle(basename(clean), { create: true });
      const writable = await handle.createWritable();
      try { await writable.write(finalContent); } finally { await writable.close(); }
      this.nativeEntries.set(clean, { type: 'file', handle });
    } else {
      this.#assertVirtualParentFolders(clean);
      if (this.vfs.folders.includes(clean)) throw new Error(`A folder already exists at "${clean}".`);
      const previousContent = this.vfs.files[clean];
      const hadFile = Object.hasOwn(this.vfs.files, clean);
      const previousFolders = this.vfs.folders;
      this.vfs.folders = [...previousFolders];
      this.#addVirtualParents(this.vfs.folders, clean);
      this.vfs.files[clean] = finalContent;
      try { this.#commitVfs(); }
      catch (err) {
        if (hadFile) this.vfs.files[clean] = previousContent;
        else delete this.vfs.files[clean];
        this.vfs.folders = previousFolders;
        throw err;
      }
    }
    if (emitEvent) this.events.emit('fs:changed', { type: 'write', path: clean, content: finalContent, source });
    return finalContent;
  }

  async createFile(path, content = '', source = 'user') {
    const clean = normalizePath(path);
    if (!clean) throw new Error('File path cannot be empty.');
    if (await this.exists(clean)) throw new Error(`Already exists: ${clean}`);
    const savedContent = await this.writeFile(clean, content, source, false);
    this.events.emit('fs:changed', { type: 'create', path: clean, content: savedContent, source });
  }

  async createFolder(path, source = 'user') {
    const clean = normalizePath(path);
    if (!clean) throw new Error('Folder path cannot be empty.');
    if (await this.exists(clean)) throw new Error(`Already exists: ${clean}`);
    if (this.mode === 'native') { await this.#ensureNativeWrite(); await this.#ensureNativeDir(clean); }
    else {
      this.#assertVirtualParentFolders(clean);
      const previousFolders = this.vfs.folders;
      this.vfs.folders = [...previousFolders, clean];
      this.#addVirtualParents(this.vfs.folders, clean);
      try { this.#commitVfs(); }
      catch (err) { this.vfs.folders = previousFolders; throw err; }
    }
    this.events.emit('fs:changed', { type: 'mkdir', path: clean, source });
  }

  async delete(path, source = 'user') {
    const clean = normalizePath(path);
    if (!clean) throw new Error('Path cannot be empty.');
    if (!(await this.exists(clean))) throw new Error(`Not found: ${clean}`);
    if (this.mode === 'native') {
      await this.#ensureNativeWrite();
      const parentDir = await this.#ensureNativeDir(dirname(clean));
      await parentDir.removeEntry(basename(clean), { recursive: true });
      await this.refreshNativeIndex();
    } else {
      const previousFiles = this.vfs.files;
      const previousFolders = this.vfs.folders;
      const nextFiles = Object.assign(Object.create(null), previousFiles);
      for (const f of Object.keys(nextFiles)) if (f === clean || f.startsWith(`${clean}/`)) delete nextFiles[f];
      this.vfs.files = nextFiles;
      this.vfs.folders = previousFolders.filter((f) => f !== clean && !f.startsWith(`${clean}/`));
      try { this.#commitVfs(); }
      catch (err) { this.vfs.files = previousFiles; this.vfs.folders = previousFolders; throw err; }
    }
    this.events.emit('fs:changed', { type: 'delete', path: clean, source });
  }

  async rename(oldPath, newPath, source = 'user') {
    const from = normalizePath(oldPath);
    const to = normalizePath(newPath);
    if (!from || !to) throw new Error('Path cannot be empty.');
    if (from === to) return;
    if (to.startsWith(`${from}/`)) throw new Error('Cannot move a folder into itself.');
    if (this.mode === 'virtual') this.#assertVirtualParentFolders(to);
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
    } else if (Object.hasOwn(this.vfs.files, from)) {
      const previousFiles = this.vfs.files;
      const previousFolders = this.vfs.folders;
      const nextFiles = Object.assign(Object.create(null), previousFiles);
      nextFiles[to] = nextFiles[from];
      delete nextFiles[from];
      this.vfs.files = nextFiles;
      this.vfs.folders = [...previousFolders];
      this.#addVirtualParents(this.vfs.folders, to);
      try { this.#commitVfs(); }
      catch (err) { this.vfs.files = previousFiles; this.vfs.folders = previousFolders; throw err; }
    } else {
      if (!this.vfs.folders.includes(from)) throw new Error(`Not found: ${from}`);
      const previousFiles = this.vfs.files;
      const previousFolders = this.vfs.folders;
      const nextFiles = Object.assign(Object.create(null), previousFiles);
      const nextFolders = previousFolders.map((f) => (f === from ? to : f.startsWith(`${from}/`) ? `${to}/${f.slice(from.length + 1)}` : f));
      for (const f of Object.keys(previousFiles)) {
        if (f.startsWith(`${from}/`)) {
          nextFiles[`${to}/${f.slice(from.length + 1)}`] = previousFiles[f];
          delete nextFiles[f];
        }
      }
      this.#addVirtualParents(nextFolders, to);
      this.vfs.files = nextFiles;
      this.vfs.folders = nextFolders;
      try { this.#commitVfs(); }
      catch (err) { this.vfs.files = previousFiles; this.vfs.folders = previousFolders; throw err; }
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
    for (const p of paths) entries.push({ path: p, content: await this.readFile(p) });
    const safeName = (this.workspaceName || 'workspace').replace(/[^a-zA-Z0-9_-]/g, '_');
    triggerDownload(buildZipBlob(entries), `${safeName}.zip`);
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
          if (file && file.size > 1024 * 1024) continue;
        }
        const lines = (await this.readFile(path)).split('\n');
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].toLowerCase().includes(q)) {
            hits.push({ path, line: i + 1, text: lines[i].trim() });
            if (hits.length >= maxHits) return hits;
          }
        }
      } catch { /* skip */ }
    }
    return hits;
  }
}

/* ============================================================================
   4. CommandRegistry
   ============================================================================ */

class CommandRegistry {
  constructor() { this.commands = new Map(); }
  register(cmd) {
    if (!cmd?.id || typeof cmd.id !== 'string' || typeof cmd.run !== 'function') throw new Error('Command requires { id: string, run: function }');
    this.commands.set(cmd.id, cmd);
    return () => this.commands.delete(cmd.id);
  }
  async execute(id, ...args) {
    const cmd = this.commands.get(id);
    if (!cmd) throw new Error(`Unknown command: "${id}"`);
    try { return await cmd.run(...args); }
    catch (err) { console.error(`[Command] "${id}" failed:`, err); this.onError?.(id, err); throw err; }
  }
  list() { return [...this.commands.values()]; }
}

/* ============================================================================
   5. UIManager
   ============================================================================ */

class UIManager {
  constructor(app) {
    this.app = app;
    this.resizerAriaRefresh = Object.create(null);
    this.tabs = new Map();
    this.activeFile = null;
    this.previewingFiles = new Set();
    this.previewBlobUrls = [];
    this.previewErrors = [];
    this.lastPreviewHtml = '';
    this.lastLineCount = 0;
    this.sessionSaveWarningShown = false;
    this.restoredViewState = null;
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
    this.menuTrigger = null;

    this.#cacheDom();
    this.#bindEvents();
    this.#initBottomBuiltins();
    this.#applySettings(this.app.storage.settings);
    this.saveSessionDebounced = debounce(() => this.#persistSession(), 300);
    this.autoSaveDebounced = debounce(() => {
      if (this.app.storage.settings.autoSave && this.activeFile && this.tabs.get(this.activeFile)?.dirty) this.saveActiveFile(true);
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
      statusWrap: document.getElementById('status-wrap'),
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
      if (this.openMenuId === id) this.closeMenus(true);
      else this.#openMenu(id, root, e.detail === 0);
    });

    this.el.menuNav.addEventListener('mouseover', (e) => {
      if (!this.openMenuId) return;
      const root = e.target.closest('.menu-root');
      if (root && root.dataset.menu !== this.openMenuId) this.#openMenu(root.dataset.menu, root);
    });

    this.el.menuDropdown.addEventListener('keydown', (e) => {
      const items = [...this.el.menuDropdown.querySelectorAll('[role="menuitem"]:not(:disabled)')];
      const index = items.indexOf(document.activeElement);
      if (e.key === 'Escape') {
        e.preventDefault();
        this.closeMenus(true);
      } else if (e.key === 'Tab') {
        this.closeMenus();
      } else if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        items[e.key === 'Home' ? 0 : items.length - 1]?.focus();
      } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && items.length) {
        e.preventDefault();
        const next = index < 0
          ? (e.key === 'ArrowDown' ? 0 : items.length - 1)
          : (index + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items[next].focus();
      }
    });

    window.addEventListener('click', (e) => {
      if (!e.target.closest('.menu-dropdown') && !e.target.closest('.menu-root')) this.closeMenus();
      if (!e.target.closest('.context-menu')) this.el.treeContextMenu.classList.add('hidden');
    });

    window.addEventListener('message', (e) => {
      if (e.source !== this.el.previewFrame.contentWindow) return;
      if (e.data && e.data.source === 'aurelia-preview' && e.data.type === 'error') {
        this.#recordPreviewError(String(e.data.message || 'Runtime error'), e.data.line || null, String(e.data.stack || ''));
      }
    });

    const flushSession = () => this.saveSessionDebounced?.flush?.();
    window.addEventListener('beforeunload', (e) => {
      flushSession();
      if (this.hasUnsavedChanges()) { e.preventDefault(); e.returnValue = ''; }
    });
    window.addEventListener('pagehide', flushSession);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushSession();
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
        if (this.hasUnsavedChanges()) {
          this.toast('Save or close unsaved tabs before reconnecting to another folder.', 'error');
          return;
        }
        this.app.isReconnectingNativeFolder = true;
        if (await this.app.fs.reconnectPendingDirectory()) {
          this.el.btnReconnectFolder.classList.add('hidden');
          this.toast(`Connected to local folder: ${this.app.fs.workspaceName}`, 'gold');
        }
      } catch (err) { if (err?.name !== 'AbortError') this.toast(err.message, 'error'); }
      finally { this.app.isReconnectingNativeFolder = false; }
    };

    this.el.btnTogglePreview.onclick = () => this.togglePreview();
    document.getElementById('btn-preview-code').onclick = () => this.togglePreview(false);
    document.getElementById('btn-preview-refresh').onclick = () => this.renderPreview();
    document.getElementById('btn-preview-popout').onclick = () => {
      if (!this.lastPreviewHtml) return;
      const popoutHtml = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Aurelia Preview</title><style>html,body{height:100%;margin:0}iframe{display:block;width:100%;height:100%;border:0}</style></head><body><iframe title="Live File Preview" sandbox="allow-scripts allow-modals allow-forms allow-popups" srcdoc="${escapeHtml(this.lastPreviewHtml)}"></iframe></body></html>`;
      const popoutUrl = URL.createObjectURL(new Blob([popoutHtml], { type: 'text/html' }));
      window.open(popoutUrl, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(popoutUrl), 10000);
    };

    const ta = this.el.codeEditor;
    ta.addEventListener('input', () => {
      if (!this.activeFile) return;
      const tab = this.tabs.get(this.activeFile);
      if (tab) { tab.content = ta.value; tab.dirty = tab.content !== tab.savedContent; this.renderTabs(); }
      this.#syncLineNumbers();
      this.#updateCursorStatus();
      this.autoSaveDebounced();
      this.saveSessionDebounced?.();
      this.app.events.emit('editor:change', { path: this.activeFile, value: ta.value });
    });
    ta.addEventListener('scroll', () => {
      this.el.lineNumbers.scrollTop = ta.scrollTop;
      this.saveSessionDebounced?.();
    }, { passive: true });
    ['click', 'keyup', 'select'].forEach((ev) => ta.addEventListener(ev, () => {
      this.#updateCursorStatus();
      this.saveSessionDebounced?.();
    }));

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
            document.execCommand('delete');
            ta.selectionStart = Math.max(lineStart, s - indentUnit.length);
            ta.selectionEnd = Math.max(lineStart, end - indentUnit.length);
            ta.dispatchEvent(new Event('input'));
          }
        } else {
          document.execCommand('insertText', false, indentUnit);
          ta.dispatchEvent(new Event('input'));
        }
      } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
        const s = ta.selectionStart;
        const lineStart = ta.value.lastIndexOf('\n', s - 1) + 1;
        const leading = ta.value.slice(lineStart, s).match(/^\s*/)?.[0] || '';
        if (leading) { e.preventDefault(); document.execCommand('insertText', false, `\n${leading}`); ta.dispatchEvent(new Event('input')); }
      }
    });

    this.el.findInput.addEventListener('input', () => this.#runFind());
    this.el.findInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); this.#stepFind(e.shiftKey ? -1 : 1); }
      else if (e.key === 'Escape') { e.stopPropagation(); this.closeFindBar(); }
    });
    this.el.findCase.onclick = () => {
      this.findCaseSensitive = !this.findCaseSensitive;
      this.el.findCase.classList.toggle('active', this.findCaseSensitive);
      this.el.findCase.setAttribute('aria-pressed', String(this.findCaseSensitive));
      this.#runFind();
    };
    document.getElementById('find-prev').onclick = () => this.#stepFind(-1);
    document.getElementById('find-next').onclick = () => this.#stepFind(1);
    document.getElementById('find-close').onclick = () => this.closeFindBar();
    document.getElementById('btn-replace-one').onclick = () => this.#replaceOne();
    document.getElementById('btn-replace-all').onclick = () => this.#replaceAll();

    document.getElementById('btn-palette').onclick = () => this.openPalette('>');
    this.el.palette.addEventListener('click', (e) => { if (e.target === this.el.palette) this.closePalette(); });
    this.el.paletteInput.addEventListener('input', () => this.#renderPalette());
    this.el.paletteInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); this.closePalette(); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const rows = [...this.el.paletteResults.querySelectorAll('.palette-row')];
        if (!rows.length) return;
        const cur = rows.findIndex((r) => r.classList.contains('selected'));
        this.#selectPaletteRow(rows, e.key === 'ArrowDown' ? (cur + 1) % rows.length : (cur - 1 + rows.length) % rows.length);
      } else if (e.key === 'Enter') {
        if (e.isComposing) return;
        e.preventDefault();
        (this.el.paletteResults.querySelector('.palette-row.selected') || this.el.paletteResults.querySelector('.palette-row'))?.click();
      }
    });

    document.getElementById('modal-close').onclick = () => this.closeModal(null);
    this.el.modalBackdrop.addEventListener('click', (e) => { if (e.target === this.el.modalBackdrop) this.closeModal(null); });
    this.app.events.on('settings:changed', (s) => this.#applySettings(s));
  }

  #applySettings(s) {
    const root = document.documentElement.style;
    root.setProperty('--editor-font-size', `${Math.max(8, Number(s.fontSize) || 12.5)}px`);
    root.setProperty('--editor-tab-size', String(Math.max(1, Math.min(8, Number(s.tabSize) || 2))));
    root.setProperty('--sidebar-width', `${s.sidebarWidth}px`);
    this.el.codeEditor.classList.toggle('wrap-on', Boolean(s.wordWrap));
    this.el.codeEditor.wrap = s.wordWrap ? 'soft' : 'off';
    this.el.lineNumbers.classList.toggle('hidden', !s.lineNumbers);
    this.el.statusBar.classList.toggle('hidden', !s.showStatusBar);
    this.el.statusIndent.textContent = `Spaces: ${s.tabSize}`;
    this.el.statusWrap.classList.toggle('hidden', !s.wordWrap);
    this.toggleSidebar(Boolean(s.sidebarVisible), false);
  }

  #initResizer(handle, target) {
    if (!handle) return;
    const root = document.documentElement.style;
    const pane = target === 'left' ? this.el.paneLeft : target === 'right' ? this.el.paneRightPlugin : this.el.bottomPanel;
    const getBounds = () => {
      if (target === 'left') {
        return window.innerWidth <= 640
          ? { min: 96, max: Math.max(96, Math.min(150, window.innerWidth * 0.32)) }
          : { min: 130, max: window.innerWidth * 0.4 };
      }
      if (target === 'right') {
        return window.innerWidth <= 640
          ? { min: Math.min(150, window.innerWidth * 0.45), max: Math.min(window.innerWidth * 0.82, 360) }
          : { min: 180, max: window.innerWidth * 0.45 };
      }
      const editorHeight = document.getElementById('pane-editor').getBoundingClientRect().height;
      const max = editorHeight * 0.55;
      return {
        min: 70,
        max: Math.max(70, window.innerWidth <= 640 ? Math.min(max, window.innerHeight * 0.45) : max)
      };
    };
    const getSize = () => {
      if (target === 'left') return this.el.paneLeft.getBoundingClientRect().width;
      if (target === 'right') return this.el.paneRightPlugin.getBoundingClientRect().width;
      return this.el.bottomPanel.getBoundingClientRect().height;
    };
    const updateAria = () => {
      if (handle.classList.contains('hidden') || pane.classList.contains('hidden')) {
        handle.setAttribute('aria-valuemin', '0');
        handle.setAttribute('aria-valuemax', '0');
        handle.setAttribute('aria-valuenow', '0');
        handle.setAttribute('aria-valuetext', 'Panel hidden');
        return;
      }
      const { min, max } = getBounds();
      const value = Math.round(getSize());
      handle.setAttribute('aria-valuemin', String(Math.round(min)));
      handle.setAttribute('aria-valuemax', String(Math.round(max)));
      handle.setAttribute('aria-valuenow', String(value));
      handle.setAttribute('aria-valuetext', `${value} pixels`);
    };
    this.resizerAriaRefresh[target] = updateAria;
    const setSize = (requested) => {
      const { min, max } = getBounds();
      const value = Math.round(Math.min(Math.max(requested, min), max));
      if (target === 'left') {
        root.setProperty('--sidebar-width', `${value}px`);
        this.app.storage.settings.sidebarWidth = value;
      } else if (target === 'right') {
        root.setProperty('--right-panel-width', `${value}px`);
      } else {
        root.setProperty('--bottom-panel-height', `${value}px`);
      }
      updateAria();
      return value;
    };
    const persistSidebarWidth = () => {
      if (target === 'left') this.app.storage.updateSettings({ sidebarWidth: this.app.storage.settings.sidebarWidth });
      this.saveSessionDebounced?.();
    };

    handle.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      handle.classList.add('active');
      document.body.classList.add(target === 'bottom' ? 'resizing-v' : 'resizing');
      const pointerId = e.pointerId;
      const onMove = (ev) => {
        if (ev.pointerId !== pointerId) return;
        if (target === 'left') setSize(ev.clientX);
        else if (target === 'right') setSize(window.innerWidth - ev.clientX);
        else setSize(document.getElementById('pane-editor').getBoundingClientRect().bottom - ev.clientY);
      };
      const onUp = (ev) => {
        if (ev.pointerId !== pointerId) return;
        handle.classList.remove('active');
        document.body.classList.remove('resizing', 'resizing-v');
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        persistSidebarWidth();
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    });
    handle.addEventListener('keydown', (e) => {
      const { min, max } = getBounds();
      const step = e.shiftKey ? 40 : 16;
      let next;
      if (e.key === 'Home') next = min;
      else if (e.key === 'End') next = max;
      else if (target === 'left' && e.key === 'ArrowLeft') next = getSize() - step;
      else if (target === 'left' && e.key === 'ArrowRight') next = getSize() + step;
      else if (target === 'right' && e.key === 'ArrowLeft') next = getSize() + step;
      else if (target === 'right' && e.key === 'ArrowRight') next = getSize() - step;
      else if (target === 'bottom' && e.key === 'ArrowUp') next = getSize() + step;
      else if (target === 'bottom' && e.key === 'ArrowDown') next = getSize() - step;
      if (next === undefined) return;
      e.preventDefault();
      setSize(next);
      persistSidebarWidth();
    });
    handle.addEventListener('focus', updateAria);
    window.addEventListener('resize', updateAria, { passive: true });
    updateAria();
    handle.addEventListener('dblclick', () => {
      setSize(target === 'left' ? DEFAULT_SETTINGS.sidebarWidth : target === 'bottom' ? 165 : 280);
      persistSidebarWidth();
    });
  }

  defineMenu(id, getItemsFn) { this.menus.set(id, getItemsFn); }

  #openMenu(id, triggerRoot, focusFirst = false) {
    const getItems = this.menus.get(id);
    if (!getItems) return;
    this.closeMenus();
    this.openMenuId = id;
    this.menuTrigger = triggerRoot.querySelector('.menu-trigger');
    triggerRoot.classList.add('open');
    this.menuTrigger?.setAttribute('aria-expanded', 'true');

    const rect = triggerRoot.getBoundingClientRect();
    const dd = this.el.menuDropdown;
    dd.innerHTML = '';
    dd.setAttribute('aria-label', `${this.menuTrigger?.textContent.trim() || 'Editor'} menu`);

    for (const item of getItems()) {
      if (item.type === 'separator') {
        const sep = document.createElement('div'); sep.className = 'menu-sep'; dd.appendChild(sep);
      } else if (item.type === 'section') {
        const lbl = document.createElement('div'); lbl.className = 'menu-section-title'; lbl.textContent = item.label; dd.appendChild(lbl);
      } else {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('role', 'menuitem');
        btn.disabled = Boolean(item.disabled);
        btn.className = `menu-item ${item.disabled ? 'disabled' : ''}`;
        btn.innerHTML = `<span>${escapeHtml(item.label)}</span>${item.shortcut ? `<span class="menu-shortcut">${escapeHtml(item.shortcut)}</span>` : ''}`;
        btn.onclick = () => {
          if (item.disabled) return;
          this.closeMenus(true);
          Promise.resolve(item.onClick ? item.onClick() : item.command ? this.app.commands.execute(item.command) : undefined)
            .catch((err) => { console.error('[Menu] action failed:', err); this.toast(err?.message || 'Action failed', 'error'); });
        };
        dd.appendChild(btn);
      }
    }
    dd.style.left = `${Math.max(4, Math.min(rect.left, window.innerWidth - 245))}px`;
    dd.style.top = `${Math.max(4, Math.min(rect.bottom + 1, window.innerHeight - 60))}px`;
    dd.classList.remove('hidden');
    if (focusFirst) dd.querySelector('[role="menuitem"]:not(:disabled)')?.focus();
  }

  closeMenus(returnFocus = false) {
    const trigger = this.menuTrigger;
    this.openMenuId = null;
    this.menuTrigger = null;
    this.el.menuDropdown.classList.add('hidden');
    this.el.menuNav.querySelectorAll('.menu-root.open').forEach((n) => {
      n.classList.remove('open');
      n.querySelector('.menu-trigger')?.setAttribute('aria-expanded', 'false');
    });
    if (returnFocus && trigger?.isConnected) trigger.focus();
  }

  toggleSidebar(force, persist = true) {
    const show = force !== undefined ? force : this.el.paneLeft.classList.contains('hidden');
    this.el.paneLeft.classList.toggle('hidden', !show);
    this.el.resizerLeft.classList.toggle('hidden', !show);
    this.resizerAriaRefresh.left?.();
    if (persist) this.app.storage.updateSettings({ sidebarVisible: show });
  }

  updateWorkspaceHeader() {
    const { workspaceName, mode } = this.app.fs;
    this.el.workspacePill.textContent = mode === 'native' ? `Local: ${workspaceName}` : workspaceName;
    this.el.explorerTitle.textContent = workspaceName.toUpperCase();
    this.el.statusFs.textContent = mode === 'native' ? `Local: ${workspaceName}` : `VFS: ${workspaceName}`;
  }

  #focusTreeItem(path) {
    const items = [...this.el.fileTree.querySelectorAll('[role="treeitem"]')];
    const target = items.find((item) => item.dataset.path === path);
    if (!target) return;
    items.forEach((item) => { item.tabIndex = item === target ? 0 : -1; });
    target.focus();
  }

  #handleTreeItemKeydown(e, node) {
    if (e.target !== e.currentTarget) return;
    const row = e.currentTarget;
    const items = [...this.el.fileTree.querySelectorAll('[role="treeitem"]')];
    const index = items.indexOf(row);
    const focusAt = (next) => this.#focusTreeItem(items[next]?.dataset.path);

    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      focusAt(Math.max(0, Math.min(items.length - 1, index + (e.key === 'ArrowDown' ? 1 : -1))));
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      focusAt(e.key === 'Home' ? 0 : items.length - 1);
    } else if (node.type === 'folder' && e.key === 'ArrowRight') {
      if (!this.expandedFolders.has(node.path)) {
        e.preventDefault();
        this.expandedFolders.add(node.path);
        this.renderTree();
        this.#focusTreeItem(node.path);
        this.saveSessionDebounced();
      } else {
        const child = items.find((item) => dirname(item.dataset.path) === node.path);
        if (child) { e.preventDefault(); this.#focusTreeItem(child.dataset.path); }
      }
    } else if (e.key === 'ArrowLeft') {
      if (node.type === 'folder' && this.expandedFolders.has(node.path)) {
        e.preventDefault();
        this.expandedFolders.delete(node.path);
        this.renderTree();
        this.#focusTreeItem(node.path);
        this.saveSessionDebounced();
      } else {
        const parentPath = dirname(node.path);
        if (parentPath) { e.preventDefault(); this.#focusTreeItem(parentPath); }
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (node.type === 'file') {
        this.openFile(node.path);
      } else {
        if (this.expandedFolders.has(node.path)) this.expandedFolders.delete(node.path);
        else this.expandedFolders.add(node.path);
        this.renderTree();
        this.#focusTreeItem(node.path);
        this.saveSessionDebounced();
      }
    }
  }

  renderTree() {
    const tree = this.app.fs.listTree();
    const container = this.el.fileTree;
    container.innerHTML = '';

    const renderNode = (node, depth = 0, level = 1, posInSet = 1, setSize = 1) => {
      if (node.path !== '') {
        const row = document.createElement('div');
        row.className = `tree-row ${node.path === this.activeFile ? 'active' : ''}`;
        row.setAttribute('role', 'treeitem');
        row.setAttribute('aria-selected', String(node.path === this.activeFile));
        row.setAttribute('aria-level', String(level));
        row.setAttribute('aria-posinset', String(posInSet));
        row.setAttribute('aria-setsize', String(setSize));
        row.dataset.path = node.path;
        row.style.paddingLeft = `${6 + depth * 10}px`;
        row.title = node.path;

        if (node.type === 'folder') {
          const isOpen = this.expandedFolders.has(node.path);
          row.setAttribute('aria-expanded', String(isOpen));
          row.innerHTML = `<span class="tree-chevron ${isOpen ? 'open' : ''}" aria-hidden="true">›</span><span class="tree-label">${escapeHtml(node.name)}</span><span class="tree-row-hover"><button class="micro-btn" data-act="new-file" title="New file" aria-label="New file in ${escapeHtml(node.name)}">+</button></span>`;
          row.onclick = (e) => {
            if (e.target.closest('[data-act]')?.dataset.act === 'new-file') { e.stopPropagation(); return this.#promptNewFileIn(node.path); }
            if (isOpen) this.expandedFolders.delete(node.path); else this.expandedFolders.add(node.path);
            this.renderTree();
            this.#focusTreeItem(node.path);
            this.saveSessionDebounced();
          };
          row.oncontextmenu = (e) => this.#openTreeContextMenu(e, node);
          row.onkeydown = (e) => this.#handleTreeItemKeydown(e, node);
          container.appendChild(row);
          if (isOpen) node.children.forEach((child, index) => renderNode(child, depth + 1, level + 1, index + 1, node.children.length));
        } else {
          row.innerHTML = `<span class="ext-dot ${escapeHtml(extOf(node.name))}"></span><span class="tree-label">${escapeHtml(node.name)}</span>`;
          row.onclick = () => this.openFile(node.path);
          row.oncontextmenu = (e) => this.#openTreeContextMenu(e, node);
          row.onkeydown = (e) => this.#handleTreeItemKeydown(e, node);
          container.appendChild(row);
        }
      } else {
        node.children.forEach((child, index) => renderNode(child, 0, 1, index + 1, node.children.length));
      }
    };
    renderNode(tree, 0);
    const items = [...container.querySelectorAll('[role="treeitem"]')];
    const active = items.find((item) => item.dataset.path === this.activeFile) || items[0];
    items.forEach((item) => { item.tabIndex = item === active ? 0 : -1; });
  }

  async #promptNewFileIn(folderPath) {
    const name = await this.prompt({ title: 'New File', label: `Inside ${folderPath}/`, placeholder: 'file.js' });
    if (!name) return;
    const target = `${folderPath}/${name}`;
    try { await this.app.fs.createFile(target, ''); this.expandedFolders.add(folderPath); await this.openFile(target); }
    catch (err) { this.toast(`Cannot create file: ${err.message}`, 'error'); }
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
            try { await this.app.fs.createFolder(`${node.path}/${name}`); this.expandedFolders.add(node.path); }
            catch (err) { this.toast(`Cannot create folder: ${err.message}`, 'error'); }
          }
        }
      });
    } else {
      if (PREVIEWABLE_EXTS.has(extOf(node.path))) {
        actions.push({ label: 'Open & Preview', fn: async () => { await this.openFile(node.path); this.togglePreview(true); } });
      }
      actions.push({ label: 'Export File…', fn: async () => { await this.app.fs.exportFile(node.path); this.toast(`Exported ${basename(node.path)}`, 'gold'); } });
    }
    actions.push({
      label: 'Rename',
      fn: async () => {
        const next = await this.prompt({ title: 'Rename', label: 'New path', value: node.path });
        if (next && next !== node.path) {
          try { await this.app.fs.rename(node.path, next); } catch (err) { this.toast(`Rename failed: ${err.message}`, 'error'); }
        }
      }
    });
    actions.push({ label: 'Copy Path', fn: async () => { const ok = await copyToClipboard(node.path); this.toast(ok ? 'Path copied' : 'Clipboard unavailable', ok ? 'info' : 'error'); } });
    actions.push({
      label: 'Delete',
      fn: async () => {
        if (await this.confirm({ title: 'Delete', message: `Delete "${node.path}"?`, confirmLabel: 'Delete' })) {
          try { await this.app.fs.delete(node.path); } catch (err) { this.toast(`Delete failed: ${err.message}`, 'error'); }
        }
      }
    });

    menu.innerHTML = '';
    menu.setAttribute('role', 'menu');
    for (const a of actions) {
      const btn = document.createElement('button');
      btn.className = 'menu-item'; btn.type = 'button'; btn.setAttribute('role', 'menuitem'); btn.textContent = a.label;
      btn.onclick = () => { menu.classList.add('hidden'); a.fn(); };
      menu.appendChild(btn);
    }
    menu.style.left = `${Math.max(4, Math.min(e.clientX, window.innerWidth - 240))}px`;
    menu.style.top = `${Math.max(4, Math.min(e.clientY, window.innerHeight - 200))}px`;
    menu.classList.remove('hidden');
  }

  /* ---------- Overlay Ownership & File Tabs ---------- */

  setOverlay(renderFnOrNull, owner = 'core') {
    const ov = this.el.editorPluginOverlay;
    if (!renderFnOrNull) {
      if (owner && ov.dataset.owner && ov.dataset.owner !== owner) return false;
      this.clearOverlay();
      return true;
    }
    this.clearOverlay();
    ov.dataset.owner = owner;
    ov.classList.remove('hidden');
    renderFnOrNull(ov);
    return true;
  }

  clearOverlay() {
    const ov = this.el.editorPluginOverlay;
    const prevOwner = ov.dataset.owner || '';
    if (ov.classList.contains('hidden') && !ov.innerHTML) return;
    ov.innerHTML = '';
    delete ov.dataset.owner;
    ov.classList.add('hidden');
    if (prevOwner) this.app.events.emit('overlay:closed', { owner: prevOwner });
  }

  async openFile(path, targetLine = null, opts = {}) {
    const clean = normalizePath(path);
    if (!opts?.keepOverlay) this.clearOverlay();
    if (this.activeFile === clean && this.tabs.has(clean) && !targetLine) return;

    const prevTab = this.activeFile ? this.tabs.get(this.activeFile) : null;
    if (prevTab) {
      prevTab.scrollTop = this.el.codeEditor.scrollTop;
      prevTab.scrollLeft = this.el.codeEditor.scrollLeft;
      prevTab.selectionStart = this.el.codeEditor.selectionStart;
      prevTab.selectionEnd = this.el.codeEditor.selectionEnd;
    }

    if (!this.tabs.has(clean)) {
      let content;
      try { content = await this.app.fs.readFile(clean); }
      catch (err) { this.toast(`Cannot open ${clean}: ${err.message}`, 'error'); return; }
      this.tabs.set(clean, { path: clean, content, savedContent: content, dirty: false });
    }
    this.activeFile = clean;

    let dir = dirname(clean);
    while (dir) { this.expandedFolders.add(dir); dir = dirname(dir); }

    await this.#renderActiveEditor();
    this.renderTabs();
    this.renderTree();
    this.saveSessionDebounced();
    this.app.events.emit('editor:open', { path: clean });
    if (targetLine && targetLine > 0) this.goToLine(targetLine);
  }

  goToLine(lineNum) {
    if (this.activeFile && this.previewingFiles.has(this.activeFile)) this.togglePreview(false);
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

  #recordPreviewError(message, line = null, stack = '') {
    const entry = { file: this.activeFile || '', message: String(message), line, stack: String(stack || ''), ts: Date.now() };
    this.previewErrors.push(entry);
    if (this.previewErrors.length > 30) this.previewErrors.shift();
    this.app.events.emit('preview:error', entry);
    this.logOutput(`[Preview] ${entry.message}`);
  }

  async #buildCssWithImports(cssPath, seen = new Set()) {
    if (seen.has(cssPath)) return '';
    seen.add(cssPath);
    let css = await this.#readLiveContent(cssPath);
    for (const m of css.matchAll(/@import\s+(?:url\(\s*)?['"]([^'"]+)['"]\s*\)?\s*;/g)) {
      const target = resolveRelativePath(cssPath, m[1]);
      if (target && (await this.app.fs.exists(target))) {
        const sub = await this.#buildCssWithImports(target, seen);
        css = css.replace(m[0], () => sub);
      }
    }
    return css;
  }

  async #buildJsModuleBlobUrl(jsPath, cache = new Map()) {
    if (cache.has(jsPath)) return cache.get(jsPath);
    let code = await this.#readLiveContent(jsPath);
    cache.set(jsPath, '__PENDING__');
    const replaceAsync = async (str, re) => {
      const parts = [];
      let last = 0;
      for (const m of str.matchAll(re)) {
        parts.push(str.slice(last, m.index));
        const target = resolveRelativePath(jsPath, m[2]);
        if (target && (await this.app.fs.exists(target))) parts.push(`${m[1]}${await this.#buildJsModuleBlobUrl(target, cache)}${m[3]}`);
        else parts.push(m[0]);
        last = m.index + m[0].length;
      }
      parts.push(str.slice(last));
      return parts.join('');
    };
    code = await replaceAsync(code, /(from\s+['"]|import\s+['"])([^'"]+)(['"])/g);
    code = await replaceAsync(code, /(import\(\s*['"])([^'"]+)(['"]\s*\))/g);
    const blobUrl = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    this.previewBlobUrls.push(blobUrl);
    cache.set(jsPath, blobUrl);
    return blobUrl;
  }

  async #bundleHtmlForPreview(htmlPath) {
    this.#revokePreviewBlobs();
    let html = await this.#readLiveContent(htmlPath);
    const modCache = new Map();

    for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
      const tag = m[0];
      if (!/rel\s*=\s*['"]?stylesheet['"]?/i.test(tag)) continue;
      const hrefM = tag.match(/href\s*=\s*['"]([^'"]+)['"]/i);
      if (!hrefM) continue;
      const target = resolveRelativePath(htmlPath, hrefM[1]);
      if (target && (await this.app.fs.exists(target))) {
        try {
          const css = await this.#buildCssWithImports(target);
          html = html.replace(tag, () => `<style data-aurelia-src="${escapeHtml(target)}">\n${css}\n</style>`);
        } catch (err) {
          this.#recordPreviewError(`Could not bundle stylesheet "${target}": ${err?.message || String(err)}`, null, err?.stack || '');
        }
      }
    }

    for (const m of html.matchAll(/<script\b([^>]*)>\s*<\/script>/gi)) {
      const fullTag = m[0];
      const attrs = m[1] || '';
      const srcM = attrs.match(/src\s*=\s*['"]([^'"]+)['"]/i);
      if (!srcM) continue;
      const target = resolveRelativePath(htmlPath, srcM[1]);
      if (!target || !(await this.app.fs.exists(target))) continue;
      try {
        if (/type\s*=\s*['"]?module['"]?/i.test(attrs)) {
          const blobUrl = await this.#buildJsModuleBlobUrl(target, modCache);
          html = html.replace(fullTag, () => fullTag.replace(srcM[1], blobUrl));
        } else {
          const js = (await this.#readLiveContent(target)).replace(/<\/script>/gi, '<\\/script>');
          html = html.replace(fullTag, () => `<script data-aurelia-src="${escapeHtml(target)}">\n${js}\n</script>`);
        }
      } catch (err) {
        this.#recordPreviewError(`Could not bundle script "${target}": ${err?.message || String(err)}`, null, err?.stack || '');
      }
    }

    for (const m of html.matchAll(/<img\b[^>]*src\s*=\s*['"]([^'"]+)['"][^>]*>/gi)) {
      const target = resolveRelativePath(htmlPath, m[1]);
      if (target && extOf(target) === 'svg' && (await this.app.fs.exists(target))) {
        const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(await this.#readLiveContent(target))}`;
        html = html.replace(m[0], () => m[0].replace(m[1], () => uri));
      }
    }

    const errHook = `<script>(function(){var s=function(m,l,st){try{window.parent.postMessage({source:'aurelia-preview',type:'error',message:String(m),line:l||null,stack:String(st||'')},'*')}catch(_){}};window.addEventListener('error',function(e){s(e.message,e.lineno,e.error&&e.error.stack)});window.addEventListener('unhandledrejection',function(e){s('UnhandledRejection: '+(e.reason&&e.reason.message||e.reason),null,e.reason&&e.reason.stack)});var oe=console.error;console.error=function(){s([].slice.call(arguments).join(' '));return oe.apply(console,arguments)};})();<\/script>`;
    return /<head\b[^>]*>/i.test(html) ? html.replace(/<head\b[^>]*>/i, (m) => m + errHook) : errHook + html;
  }

  #renderSimpleMarkdown(md = '') {
    const blocks = [];
    const token = `@@AURELIA_MD_${Date.now().toString(36)}`;
    const stripped = md.replace(/```([\w-]*)\r?\n([\s\S]*?)```/g, (_, _lang, code) => {
      const i = blocks.length;
      blocks.push(`<pre><code>${escapeHtml(code.replace(/\n$/, ''))}</code></pre>`);
      return `${token}_${i}@@`;
    });

    let html = escapeHtml(stripped)
      .replace(/^###\s+(.+)$/gm, '<h3>$1</h3>')
      .replace(/^##\s+(.+)$/gm, '<h2>$1</h2>')
      .replace(/^#\s+(.+)$/gm, '<h1>$1</h1>')
      .replace(/^&gt;\s+(.+)$/gm, '<blockquote>$1</blockquote>')
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*\n]+?)\*/g, '<em>$1</em>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
      .replace(/^\-\s+(.+)$/gm, '<li>$1</li>')
      .replace(/(?:<li>[\s\S]*?<\/li>\n?)+/g, (m) => `<ul>${m.replace(/\n/g, '')}</ul>`)
      .replace(/\n{2,}/g, '</p><p>')
      .replace(/\n/g, '<br>');

    return `<p>${html}</p>`.replace(new RegExp(`${token}_(\\d+)@@`, 'g'), (_, i) => blocks[Number(i)]);
  }

  async renderPreview() {
    if (!this.activeFile) return;
    this.previewErrors = [];
    const path = this.activeFile;
    const ext = extOf(path);
    this.el.previewPath.textContent = path;

    try {
      if (ext === 'md' || ext === 'markdown') {
        this.el.previewFrame.classList.add('hidden');
        this.el.previewMarkdown.classList.remove('hidden');
        this.el.previewMarkdown.innerHTML = this.#renderSimpleMarkdown(await this.#readLiveContent(path));
        this.lastPreviewHtml = `<!DOCTYPE html><html><body style="background:#060608;color:#e8e8ed;font-family:sans-serif;padding:24px;max-width:860px;margin:auto;">${this.el.previewMarkdown.innerHTML}</body></html>`;
      } else if (ext === 'svg') {
        this.el.previewMarkdown.classList.add('hidden');
        this.el.previewFrame.classList.remove('hidden');
        const doc = `<!DOCTYPE html><html><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background-color:#111116;background-image:linear-gradient(45deg,#181820 25%,transparent 25%),linear-gradient(-45deg,#181820 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#181820 75%),linear-gradient(-45deg,transparent 75%,#181820 75%);background-size:24px 24px;background-position:0 0,0 12px,12px -12px,-12px 0;">${await this.#readLiveContent(path)}</body></html>`;
        this.lastPreviewHtml = doc;
        this.el.previewFrame.srcdoc = doc;
      } else {
        this.el.previewMarkdown.classList.add('hidden');
        this.el.previewFrame.classList.remove('hidden');
        const bundled = await this.#bundleHtmlForPreview(path);
        this.lastPreviewHtml = bundled;
        this.el.previewFrame.srcdoc = bundled;
        if (this.previewErrors.length) this.toast('Preview may be incomplete; see Output for asset errors.', 'error');
      }
    } catch (err) {
      const message = err?.message || String(err);
      this.lastPreviewHtml = '';
      this.el.previewFrame.srcdoc = '';
      this.el.previewFrame.classList.add('hidden');
      this.el.previewMarkdown.classList.remove('hidden');
      this.el.previewMarkdown.textContent = `Preview unavailable: ${message}`;
      this.#recordPreviewError(`Preview failed for "${path}": ${message}`, null, err?.stack || '');
      this.toast(`Preview failed: ${message}`, 'error');
    }
  }

  async togglePreview(force) {
    if (!this.activeFile) return;
    if (!PREVIEWABLE_EXTS.has(extOf(this.activeFile))) return this.toast('Preview is available for HTML, Markdown, and SVG files.');
    const next = force !== undefined ? force : !this.previewingFiles.has(this.activeFile);
    if (next) this.previewingFiles.add(this.activeFile); else this.previewingFiles.delete(this.activeFile);
    await this.#renderActiveEditor();
    this.saveSessionDebounced?.();
  }

  async #renderActiveEditor() {
    const tab = this.activeFile ? this.tabs.get(this.activeFile) : null;
    if (!tab) {
      this.lastLineCount = 0;
      this.el.editorEmpty?.classList.remove('hidden');
      this.el.editorContainer.classList.add('hidden');
      this.el.previewContainer.classList.add('hidden');
      this.el.btnTogglePreview.classList.add('hidden');
      this.el.breadcrumbs.innerHTML = `<span class="crumb-muted">No file open</span>`;
      this.el.statusLang.textContent = 'Plain Text';
      this.el.statusCursor.textContent = 'Ln 1, Col 1';
      return;
    }

    this.el.editorEmpty?.classList.add('hidden');
    const isPreviewable = PREVIEWABLE_EXTS.has(extOf(tab.path));
    const isPreview = isPreviewable && this.previewingFiles.has(tab.path);
    this.el.btnTogglePreview.classList.toggle('hidden', !isPreviewable);
    this.el.btnTogglePreview.classList.toggle('active', isPreview);
    this.el.btnTogglePreview.textContent = isPreview ? 'Code' : 'Preview';

    this.el.codeEditor.value = tab.content;
    this.el.codeEditor.scrollTop = tab.scrollTop || 0;
    this.el.codeEditor.scrollLeft = tab.scrollLeft || 0;
    if (Number.isFinite(tab.selectionStart)) {
      const start = Math.max(0, Math.min(tab.selectionStart, tab.content.length));
      const end = Math.max(start, Math.min(Number(tab.selectionEnd) || start, tab.content.length));
      this.el.codeEditor.setSelectionRange(start, end);
    }
    this.#syncLineNumbers();
    this.#updateCursorStatus();
    this.el.statusLang.textContent = detectLanguage(tab.path);
    this.findMatches = [];
    this.findIndex = -1;
    this.el.findCount.textContent = '0/0';
    if (!this.el.findBar.classList.contains('hidden') && this.el.findInput.value) this.#runFind();

    const segs = tab.path.split('/');
    this.el.breadcrumbs.innerHTML = segs.map((s, i) => (i === segs.length - 1 ? `<span class="crumb-current">${escapeHtml(s)}</span>` : `<span>${escapeHtml(s)}</span><span>/</span>`)).join('');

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
    document.title = this.activeFile ? `${this.tabs.get(this.activeFile)?.dirty ? '● ' : ''}${basename(this.activeFile)} — Aurelia Code` : 'Aurelia Code';
    this.el.tabsBar.innerHTML = '';
    for (const tab of this.tabs.values()) {
      const el = document.createElement('div');
      el.className = `editor-tab ${tab.path === this.activeFile ? 'active' : ''}`;
      el.title = tab.path + (tab.dirty ? ' — unsaved changes' : '');
      el.setAttribute('role', 'tab');
      el.setAttribute('aria-selected', String(tab.path === this.activeFile));
      el.innerHTML = `<span class="ext-dot ${escapeHtml(extOf(tab.path))}"></span><span class="tab-name">${escapeHtml(basename(tab.path))}</span>${tab.dirty ? '<span class="tab-dirty" title="Unsaved"></span>' : ''}<button class="tab-close" title="Close" aria-label="Close tab">×</button>`;
      el.onmousedown = (e) => { if (e.button === 1) { e.preventDefault(); this.closeTab(tab.path); } };
      el.onclick = (e) => { if (e.target.closest('.tab-close')) { this.closeTab(tab.path); return; } this.openFile(tab.path); };
      this.el.tabsBar.appendChild(el);
    }
  }

  async closeTab(path, force = false) {
    if (!path || !this.tabs.has(path)) return false;
    const tab = this.tabs.get(path);
    if (tab.dirty && !force) {
      if (!(await this.confirm({ title: 'Unsaved Changes', message: `Discard unsaved changes in "${path}"?`, confirmLabel: 'Discard' }))) return false;
    }
    this.tabs.delete(path);
    this.previewingFiles.delete(path);
    if (this.activeFile === path) {
      const rest = [...this.tabs.keys()];
      this.activeFile = rest.length ? rest[rest.length - 1] : null;
      await this.#renderActiveEditor();
    }
    if (!this.tabs.size) this.el.findBar.classList.add('hidden');
    this.renderTabs();
    this.renderTree();
    this.saveSessionDebounced();
    this.app.events.emit('editor:close', { path });
    return true;
  }

  async closeOtherTabs(keepPath) {
    for (const p of [...this.tabs.keys()]) {
      if (p !== keepPath && !(await this.closeTab(p))) break;
    }
  }

  async closeAllTabs() {
    for (const p of [...this.tabs.keys()]) {
      if (!(await this.closeTab(p))) break;
    }
  }

  async #saveTabSnapshot(tab) {
    const snapshot = tab.content;
    const previousSave = tab.savePromise;
    const savePromise = Promise.resolve(previousSave)
      .catch(() => {})
      .then(() => this.app.fs.writeFile(tab.path, snapshot, 'user'));
    tab.savePromise = savePromise;
    try {
      const savedContent = await savePromise;
      if (tab.content === snapshot && savedContent !== snapshot) {
        tab.content = savedContent;
        if (this.activeFile === tab.path) {
          const start = this.el.codeEditor.selectionStart;
          const end = this.el.codeEditor.selectionEnd;
          const scrollTop = this.el.codeEditor.scrollTop;
          const scrollLeft = this.el.codeEditor.scrollLeft;
          this.el.codeEditor.value = savedContent;
          this.el.codeEditor.setSelectionRange(
            Math.min(start, savedContent.length),
            Math.min(end, savedContent.length)
          );
          this.el.codeEditor.scrollTop = scrollTop;
          this.el.codeEditor.scrollLeft = scrollLeft;
          this.#syncLineNumbers();
          this.#updateCursorStatus();
        }
      }
      tab.savedContent = savedContent;
      tab.dirty = tab.content !== savedContent;
      return tab.dirty;
    } finally {
      if (tab.savePromise === savePromise) delete tab.savePromise;
    }
  }

  async saveActiveFile(silent = false) {
    if (!this.activeFile) return;
    const tab = this.tabs.get(this.activeFile);
    if (!tab) return;
    let newerEditsRemain;
    try { newerEditsRemain = await this.#saveTabSnapshot(tab); }
    catch (err) { this.toast(`Save failed: ${err.message}`, 'error'); return; }
    this.renderTabs();
    this.saveSessionDebounced?.();
    this.app.events.emit('editor:save', { path: tab.path });
    if (!silent) this.toast(newerEditsRemain ? `Saved ${tab.path}; newer edits remain unsaved` : `Saved ${tab.path}`, 'gold');
  }

  hasUnsavedChanges() {
    return [...this.tabs.values()].some((tab) => tab.dirty);
  }

  async saveAllFiles() {
    let saved = 0; let changedDuringSave = 0; let failed = 0;
    for (const tab of this.tabs.values()) {
      if (tab.dirty) {
        try {
          if (await this.#saveTabSnapshot(tab)) changedDuringSave++;
          else saved++;
        }
        catch { failed++; }
      }
    }
    this.renderTabs();
    const status = [
      saved ? `Saved ${saved} file(s)` : '',
      changedDuringSave ? `${changedDuringSave} still have unsaved edits` : '',
      failed ? `${failed} failed` : ''
    ].filter(Boolean).join(', ');
    this.toast(status || 'All files already saved', failed ? 'error' : 'gold');
    this.saveSessionDebounced?.();
  }

  async handleFsChanged(evt) {
    const { type, path, oldPath, content, source } = evt;
    if ((type === 'create' || type === 'write') && path && source !== 'user') {
      let dir = dirname(path);
      while (dir) { this.expandedFolders.add(dir); dir = dirname(dir); }
    }
    if (type === 'write' && this.tabs.has(path) && source !== 'user') {
      const tab = this.tabs.get(path);
      tab.content = content; tab.savedContent = content; tab.dirty = false;
      if (this.activeFile === path) await this.#renderActiveEditor();
      this.renderTabs();
    } else if (type === 'delete') {
      for (const p of [...this.tabs.keys()]) {
        if (p === path || p.startsWith(`${path}/`)) await this.closeTab(p, true);
      }
    } else if (type === 'rename' && oldPath) {
      let touched = false;
      for (const p of [...this.tabs.keys()]) {
        if (p === oldPath || p.startsWith(`${oldPath}/`)) {
          const nextPath = p === oldPath ? path : `${path}${p.slice(oldPath.length)}`;
          const t = this.tabs.get(p);
          this.tabs.delete(p);
          t.path = nextPath;
          this.tabs.set(nextPath, t);
          if (this.previewingFiles.has(p)) { this.previewingFiles.delete(p); this.previewingFiles.add(nextPath); }
          if (this.activeFile === p) this.activeFile = nextPath;
          touched = true;
        }
      }
      if (touched) { await this.#renderActiveEditor(); this.renderTabs(); }
    }
    this.renderTree();
    this.saveSessionDebounced?.();
  }

  #syncLineNumbers() {
    const count = (this.el.codeEditor.value.match(/\n/g) || []).length + 1;
    if (count === this.lastLineCount) return;
    this.lastLineCount = count;
    const out = new Array(count);
    for (let i = 0; i < count; i++) out[i] = i + 1;
    this.el.lineNumbers.textContent = out.join('\n');
    this.el.lineNumbers.style.width = `${Math.max(44, 24 + String(count).length * 8)}px`;
  }

  #updateCursorStatus() {
    const ta = this.el.codeEditor;
    const sub = ta.value.slice(0, ta.selectionStart).split('\n');
    const line = sub.length;
    const column = sub[sub.length - 1].length + 1;
    const label = `Ln ${line}, Col ${column}`;
    if (label === this.el.statusCursor.textContent) return;
    this.el.statusCursor.textContent = label;
    this.app.events.emit('editor:cursor', { line, column, path: this.activeFile });
  }

  #persistSession() {
    const activeTab = this.activeFile ? this.tabs.get(this.activeFile) : null;
    if (activeTab) {
      activeTab.scrollTop = this.el.codeEditor.scrollTop;
      activeTab.scrollLeft = this.el.codeEditor.scrollLeft;
      activeTab.selectionStart = this.el.codeEditor.selectionStart;
      activeTab.selectionEnd = this.el.codeEditor.selectionEnd;
    }

    const styles = getComputedStyle(document.documentElement);
    const saved = this.app.storage.saveSession({
      openTabs: [...this.tabs.keys()],
      activeFile: this.activeFile,
      expandedFolders: [...this.expandedFolders],
      drafts: [...this.tabs.values()]
        .filter((tab) => tab.dirty)
        .map((tab) => ({ path: tab.path, content: tab.content })),
      tabState: [...this.tabs.values()].map((tab) => ({
        path: tab.path,
        scrollTop: Number(tab.scrollTop) || 0,
        scrollLeft: Number(tab.scrollLeft) || 0,
        selectionStart: Number.isFinite(tab.selectionStart) ? tab.selectionStart : null,
        selectionEnd: Number.isFinite(tab.selectionEnd) ? tab.selectionEnd : null
      })),
      previewingFiles: [...this.previewingFiles],
      workspace: {
        mode: this.app.fs.mode,
        name: this.app.fs.workspaceName,
        identity: this.app.fs.getWorkspaceIdentity()
      },
      view: {
        activeSidebarTab: this.activeSidebarTab,
        activeBottomTab: this.activeBottomTab,
        activeRightPluginTab: this.activeRightPluginTab,
        bottomPanelVisible: !this.el.bottomPanel.classList.contains('hidden'),
        rightPanelVisible: !this.el.paneRightPlugin.classList.contains('hidden'),
        rightPanelWidth: parseFloat(styles.getPropertyValue('--right-panel-width')) || 280,
        bottomPanelHeight: parseFloat(styles.getPropertyValue('--bottom-panel-height')) || 165
      }
    });
    if (!saved && !this.sessionSaveWarningShown) {
      this.sessionSaveWarningShown = true;
      this.toast('Session recovery could not be saved. Browser storage may be full or unavailable.', 'error');
    } else if (saved) {
      this.sessionSaveWarningShown = false;
    }
    return saved;
  }

  async restoreSession(sessionOverride = undefined) {
    const s = this.app.storage.loadSession(sessionOverride);
    const cleanStoredPath = (path) => {
      if (typeof path !== 'string' || !path) return null;
      try {
        const clean = normalizePath(path);
        return clean === path ? clean : null;
      } catch {
        return null;
      }
    };
    if (Array.isArray(s.expandedFolders)) {
      this.expandedFolders = new Set(s.expandedFolders.map(cleanStoredPath).filter(Boolean));
    }
    const drafts = new Map((Array.isArray(s.drafts) ? s.drafts : [])
      .filter((draft) => draft && cleanStoredPath(draft.path) && typeof draft.content === 'string')
      .map((draft) => [cleanStoredPath(draft.path), draft.content]));
    const tabState = new Map((Array.isArray(s.tabState) ? s.tabState : [])
      .filter((tab) => tab && cleanStoredPath(tab.path))
      .map((tab) => [cleanStoredPath(tab.path), tab]));
    this.previewingFiles = new Set((Array.isArray(s.previewingFiles) ? s.previewingFiles : [])
      .map(cleanStoredPath)
      .filter((path) => path && PREVIEWABLE_EXTS.has(extOf(path))));
    this.restoredViewState = s.view;
    let recoveredDrafts = 0;
    const openTabs = (Array.isArray(s.openTabs) ? s.openTabs : []).map(cleanStoredPath).filter(Boolean);
    for (const p of openTabs.slice(0, 20)) {
      if (await this.app.fs.exists(p)) {
        try {
          const savedContent = await this.app.fs.readFile(p);
          const draft = drafts.get(p);
          const content = typeof draft === 'string' ? draft : savedContent;
          const state = tabState.get(p) || {};
          if (content !== savedContent) recoveredDrafts++;
          this.tabs.set(p, {
            path: p,
            content,
            savedContent,
            dirty: content !== savedContent,
            scrollTop: Math.max(0, Number(state.scrollTop) || 0),
            scrollLeft: Math.max(0, Number(state.scrollLeft) || 0),
            selectionStart: Number.isFinite(state.selectionStart) ? state.selectionStart : null,
            selectionEnd: Number.isFinite(state.selectionEnd) ? state.selectionEnd : null
          });
        }
        catch { /* skip */ }
      }
    }
    if (s.activeFile && this.tabs.has(s.activeFile)) await this.openFile(s.activeFile);
    else if (this.tabs.size) await this.openFile([...this.tabs.keys()][0]);
    else if (await this.app.fs.exists('README.md')) await this.openFile('README.md');
    else if (this.app.fs.listPaths()[0]) await this.openFile(this.app.fs.listPaths()[0]);
    this.renderTree();
    if (recoveredDrafts) {
      this.toast(`Recovered unsaved changes in ${recoveredDrafts} file${recoveredDrafts === 1 ? '' : 's'}.`, 'gold');
    }
  }

  restoreViewState() {
    const view = this.restoredViewState;
    if (!view) return;
    const root = document.documentElement.style;
    const rightWidth = Number(view.rightPanelWidth);
    const bottomHeight = Number(view.bottomPanelHeight);
    if (Number.isFinite(rightWidth)) root.setProperty('--right-panel-width', `${Math.min(640, Math.max(180, rightWidth))}px`);
    if (Number.isFinite(bottomHeight)) root.setProperty('--bottom-panel-height', `${Math.min(800, Math.max(70, bottomHeight))}px`);

    if (typeof view.activeBottomTab === 'string' && this.bottomTabs.has(view.activeBottomTab)) {
      this.activeBottomTab = view.activeBottomTab;
    } else {
      this.activeBottomTab = 'console';
    }
    this.toggleBottomPanel(view.bottomPanelVisible === true);

    if (typeof view.activeSidebarTab === 'string' && this.sidebarTabs.has(view.activeSidebarTab)) {
      this.switchSidebarTab(view.activeSidebarTab);
    } else {
      this.switchSidebarTab('explorer');
    }

    if (typeof view.activeRightPluginTab === 'string' && this.rightPluginTabs.has(view.activeRightPluginTab)) {
      this.activeRightPluginTab = view.activeRightPluginTab;
    }
    this.toggleRightPluginPane(view.rightPanelVisible === true && this.rightPluginTabs.size > 0);
    this.saveSessionDebounced();
  }

  openFindBar() {
    if (!this.activeFile) return;
    if (this.previewingFiles.has(this.activeFile)) this.togglePreview(false);
    this.el.findBar.classList.remove('hidden');
    const ta = this.el.codeEditor;
    const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd);
    if (sel && !sel.includes('\n')) this.el.findInput.value = sel;
    else if (this._lastFindQuery) this.el.findInput.value = this._lastFindQuery;
    this.el.findInput.focus(); this.el.findInput.select();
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
    this.findMatches = []; this.findIndex = -1;
    if (!q) { this.el.findCount.textContent = '0/0'; return; }
    const rawText = this.el.codeEditor.value;
    const haystack = this.findCaseSensitive ? rawText : rawText.toLowerCase();
    const needle = this.findCaseSensitive ? q : q.toLowerCase();
    let idx = haystack.indexOf(needle);
    while (idx !== -1) {
      this.findMatches.push({ start: idx, end: idx + needle.length });
      if (this.findMatches.length >= 10000) break;
      idx = haystack.indexOf(needle, idx + Math.max(1, needle.length));
    }
    if (this.findMatches.length) {
      const nextIdx = preferredStart !== null ? this.findMatches.findIndex((m) => m.start >= preferredStart) : 0;
      this.#stepFind(1, nextIdx === -1 ? 0 : nextIdx);
    } else {
      this.el.findCount.textContent = '0/0';
    }
  }

  #stepFind(delta, forceIdx = null) {
    if (!this.findMatches.length) return;
    this.findIndex = forceIdx !== null ? forceIdx : (this.findIndex + delta + this.findMatches.length) % this.findMatches.length;
    const m = this.findMatches[this.findIndex];
    const ta = this.el.codeEditor;
    ta.focus(); ta.setSelectionRange(m.start, m.end);
    const lineIdx = ta.value.slice(0, m.start).split('\n').length - 1;
    ta.scrollTop = Math.max(0, lineIdx * (parseFloat(getComputedStyle(ta).lineHeight) || 19) - ta.clientHeight / 3);
    this.el.findCount.textContent = `${this.findIndex + 1}/${this.findMatches.length}`;
    this.el.findInput.focus();
  }

  #replaceOne() {
    if (this.findIndex < 0 || !this.findMatches[this.findIndex]) {
      this.#runFind();
      if (this.findIndex < 0 || !this.findMatches[this.findIndex]) return;
    }
    const m = this.findMatches[this.findIndex];
    const rep = this.el.replaceInput.value;
    const ta = this.el.codeEditor;
    const prevTop = ta.scrollTop; const prevLeft = ta.scrollLeft;
    ta.setRangeText(rep, m.start, m.end, 'end');
    ta.scrollTop = prevTop; ta.scrollLeft = prevLeft;
    ta.dispatchEvent(new Event('input'));
    this.#runFind(m.start + rep.length);
  }

  #replaceAll() {
    const q = this.el.findInput.value;
    if (!q) return;
    const rep = this.el.replaceInput.value;
    const ta = this.el.codeEditor;
    const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), this.findCaseSensitive ? 'g' : 'gi');
    const count = (ta.value.match(regex) || []).length;
    if (!count) return this.toast('No matches to replace');
    const prevTop = ta.scrollTop; const prevLeft = ta.scrollLeft;
    ta.setRangeText(ta.value.replace(regex, () => rep), 0, ta.value.length, 'end');
    ta.scrollTop = prevTop; ta.scrollLeft = prevLeft;
    ta.dispatchEvent(new Event('input'));
    this.#runFind();
    this.toast(`Replaced ${count} occurrence(s)`);
  }

  #initBottomBuiltins() {
    this.bottomTabs.set('console', {
      id: 'console',
      title: 'Output',
      render: (container) => {
        container.innerHTML = this.consoleLogs.length
          ? this.consoleLogs.map((l) => `<div class="console-line"><span class="console-time">${l.time}</span>${escapeHtml(l.msg)}</div>`).join('')
          : '<div class="empty-hint">Editor &amp; plugin output appears here.</div>';
      }
    });
    this.bottomTabs.set('search', {
      id: 'search',
      title: 'Workspace Search',
      render: (container) => {
        container.innerHTML = `<div style="display:flex;gap:6px;margin-bottom:8px;"><input type="text" class="thin-input" id="ws-search-input" placeholder="Search text across active workspace…" aria-label="Search across workspace" /></div><div id="ws-search-list"><div class="empty-hint">Enter a search query above.</div></div>`;
        const inp = document.getElementById('ws-search-input');
        const list = document.getElementById('ws-search-list');
        inp.focus();
        inp.oninput = debounce(async () => {
          const hits = await this.app.fs.search(inp.value);
          if (!hits.length) { list.innerHTML = '<div class="empty-hint">No matches.</div>'; return; }
          const rows = hits.map((h) => `<div class="search-hit" role="button" tabindex="0" data-path="${escapeHtml(h.path)}" data-line="${h.line}"><span class="search-hit-path">${escapeHtml(h.path)}:${h.line}</span> — ${escapeHtml(h.text)}</div>`).join('');
          list.innerHTML = `<div class="empty-hint" style="padding:2px 6px">${hits.length} match${hits.length === 1 ? '' : 'es'}${hits.length >= 100 ? ' (capped at 100)' : ''}</div>${rows}`;
        }, 180);
        inp.onkeydown = (e) => { if (e.key === 'Escape') this.toggleBottomPanel(false); };
        const openHit = (hit) => this.openFile(hit.dataset.path, Number(hit.dataset.line));
        list.onclick = (e) => { const hit = e.target.closest('.search-hit'); if (hit) openHit(hit); };
        list.onkeydown = (e) => {
          const hit = e.target.closest('.search-hit');
          if (!hit || (e.key !== 'Enter' && e.key !== ' ')) return;
          e.preventDefault();
          openHit(hit);
        };
      }
    });
  }

  toggleBottomPanel(force) {
    const show = force !== undefined ? force : this.el.bottomPanel.classList.contains('hidden');
    this.el.bottomPanel.classList.toggle('hidden', !show);
    this.el.resizerBottom.classList.toggle('hidden', !show);
    if (show) this.#renderBottomPanel(); else this.el.codeEditor.focus();
    this.resizerAriaRefresh.bottom?.();
    this.saveSessionDebounced?.();
  }
  openBottomTab(id) { this.activeBottomTab = id; this.toggleBottomPanel(true); }

  logOutput(msg) {
    const time = new Date().toLocaleTimeString([], { hour12: false });
    this.consoleLogs.push({ time, msg });
    if (this.consoleLogs.length > 250) this.consoleLogs.shift();
    if (!this.el.bottomPanel.classList.contains('hidden') && this.activeBottomTab === 'console') {
      const body = this.el.bottomBody;
      const atBottom = body.scrollHeight - body.scrollTop - body.clientHeight < 8;
      this.#renderBottomPanel();
      if (atBottom) body.scrollTop = body.scrollHeight;
    }
  }

  #renderBottomPanel() {
    this.el.bottomTabs.innerHTML = '';
    for (const tab of this.bottomTabs.values()) {
      const btn = document.createElement('button');
      btn.className = `bottom-tab ${tab.id === this.activeBottomTab ? 'active' : ''}`;
      btn.textContent = tab.title;
      btn.onclick = () => { this.activeBottomTab = tab.id; this.#renderBottomPanel(); this.saveSessionDebounced?.(); };
      this.el.bottomTabs.appendChild(btn);
    }
    const curr = this.bottomTabs.get(this.activeBottomTab) || this.bottomTabs.get('console');
    if (curr) { this.el.bottomBody.innerHTML = ''; curr.render(this.el.bottomBody); }
  }

  toggleRightPluginPane(force) {
    const show = force !== undefined ? force : this.el.paneRightPlugin.classList.contains('hidden');
    this.el.paneRightPlugin.classList.toggle('hidden', !show);
    this.el.resizerRight.classList.toggle('hidden', !show);
    if (show) this.renderRightPluginPane();
    this.resizerAriaRefresh.right?.();
    this.saveSessionDebounced?.();
  }

  renderRightPluginPane() {
    this.el.rightPluginTabs.innerHTML = '';
    if (!this.rightPluginTabs.size) {
      this.el.paneRightPlugin.classList.add('hidden');
      this.el.resizerRight.classList.add('hidden');
      this.el.rightPluginBody.innerHTML = '';
      this.rightTabHosts.clear();
      this.resizerAriaRefresh.right?.();
      return;
    }
    if (!this.activeRightPluginTab || !this.rightPluginTabs.has(this.activeRightPluginTab)) {
      this.activeRightPluginTab = [...this.rightPluginTabs.keys()][0];
    }
    for (const tab of this.rightPluginTabs.values()) {
      const btn = document.createElement('button');
      btn.className = `bottom-tab ${tab.id === this.activeRightPluginTab ? 'active' : ''}`;
      btn.textContent = tab.title;
      btn.onclick = () => { this.activeRightPluginTab = tab.id; this.renderRightPluginPane(); this.saveSessionDebounced?.(); };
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
    this.resizerAriaRefresh.right?.();
  }

  renderSidebarTabs() {
    const strip = this.el.sidebarPluginTabs;
    if (!this.sidebarTabs.size) {
      strip.classList.add('hidden'); strip.innerHTML = '';
      this.el.explorerView.classList.remove('hidden'); this.el.sidebarPluginHost.classList.add('hidden');
      return;
    }
    strip.classList.remove('hidden'); strip.innerHTML = '';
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
    if (id === 'explorer' || !this.sidebarTabs.has(id)) {
      this.activeSidebarTab = 'explorer';
      this.el.explorerView.classList.remove('hidden');
      this.el.sidebarPluginHost.classList.add('hidden');
    } else {
      const t = this.sidebarTabs.get(id);
      this.el.explorerView.classList.add('hidden');
      this.el.sidebarPluginHost.classList.remove('hidden');
      this.el.sidebarPluginHost.innerHTML = '';
      t.render(this.el.sidebarPluginHost);
    }
    this.renderSidebarTabs();
    this.saveSessionDebounced?.();
  }

  openPalette(prefix = '') { this.el.palette.classList.remove('hidden'); this.el.paletteInput.value = prefix; this.el.paletteInput.focus(); this.#renderPalette(); }
  closePalette() { if (!this.el.palette.classList.contains('hidden')) { this.el.palette.classList.add('hidden'); this.el.codeEditor.focus(); } }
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
      for (const cmd of this.app.commands.list().filter((c) => `${c.category || ''} ${c.title}`.toLowerCase().includes(q)).slice(0, 50)) {
        const row = document.createElement('div');
        row.className = 'palette-row';
        row.innerHTML = `<span>${cmd.category ? `<span class="palette-cat">${escapeHtml(cmd.category)}:</span>` : ''}${escapeHtml(cmd.title)}</span>${cmd.keybinding ? `<kbd>${escapeHtml(cmd.keybinding)}</kbd>` : ''}`;
        row.onclick = () => { this.closePalette(); this.app.commands.execute(cmd.id); };
        box.appendChild(row);
      }
    } else {
      for (const f of this.app.fs.listPaths().filter((p) => p.toLowerCase().includes(q)).slice(0, 50)) {
        const row = document.createElement('div');
        row.className = 'palette-row';
        row.innerHTML = `<span>${escapeHtml(f)}</span><span class="palette-cat">${escapeHtml(detectLanguage(f))}</span>`;
        row.onclick = () => { this.closePalette(); this.openFile(f); };
        box.appendChild(row);
      }
    }
    if (!box.children.length) box.innerHTML = '<div class="empty-hint">No matches.</div>';
    const rows = [...box.querySelectorAll('.palette-row')];
    rows.forEach((r, i) => { r.id = `palette-row-${i}`; r.setAttribute('role', 'option'); });
    if (rows.length) this.#selectPaletteRow(rows, 0);
  }

  showModal({ title, render, footerHtml = '', wide = false }) {
    if (this._modalTrap) { document.removeEventListener('keydown', this._modalTrap, true); this._modalTrap = null; }
    if (this._modalResolve) this.closeModal(null);
    this._modalReturnFocus = document.activeElement;
    this.el.modalBox.classList.toggle('wide', wide);
    this.el.modalTitle.textContent = title;
    this.el.modalBody.innerHTML = '';
    this.el.modalFooter.innerHTML = footerHtml;
    render(this.el.modalBody, this.el.modalFooter);
    this.el.modalBackdrop.classList.remove('hidden');
    if (!this.el.modalBox.contains(document.activeElement)) {
      const initialFocus = this.el.modalBox.querySelector('[autofocus]') ||
        this.el.modalBox.querySelector('input:not(:disabled), select:not(:disabled), textarea:not(:disabled)') ||
        this.el.modalBox.querySelector('button:not(:disabled), [tabindex]:not([tabindex="-1"])');
      (initialFocus || this.el.modalBox).focus();
    }
    this._modalTrap = (e) => {
      if (e.key !== 'Tab') return;
      const focusables = this.el.modalBox.querySelectorAll('button, input, select, textarea, [tabindex]:not([tabindex="-1"])');
      if (!focusables.length) return;
      const first = focusables[0]; const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', this._modalTrap, true);
  }

  closeModal(val = null) {
    if (this._modalTrap) { document.removeEventListener('keydown', this._modalTrap, true); this._modalTrap = null; }
    this.el.modalBackdrop.classList.add('hidden');
    this.el.modalBox.classList.remove('wide');
    if (this._modalResolve) { const r = this._modalResolve; this._modalResolve = null; r(val); }
    const returnFocus = this._modalReturnFocus;
    this._modalReturnFocus = null;
    if (returnFocus?.isConnected && typeof returnFocus.focus === 'function') returnFocus.focus();
  }

  prompt({ title = 'Input', label = '', value = '', placeholder = '' }) {
    return new Promise((resolve) => {
      this.showModal({
        title,
        render: (body, footer) => {
          this._modalResolve = resolve;
          body.innerHTML = `${label ? `<label class="field-label">${escapeHtml(label)}</label>` : ''}<input type="text" class="thin-input" id="modal-prompt-inp" value="${escapeHtml(value)}" placeholder="${escapeHtml(placeholder)}" spellcheck="false" autocomplete="off" enterkeyhint="done" autofocus />`;
          footer.innerHTML = `<button class="btn-ghost-sm" id="modal-cancel">Cancel</button><button class="btn-gold-sm" id="modal-ok">Confirm</button>`;
          const inp = document.getElementById('modal-prompt-inp');
          inp.focus(); inp.select();
          const ok = () => this.closeModal(inp.value.trim() || null);
          document.getElementById('modal-ok').onclick = ok;
          document.getElementById('modal-cancel').onclick = () => this.closeModal(null);
          inp.onkeydown = (e) => {
            if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); ok(); }
            if (e.key === 'Escape') { e.stopPropagation(); this.closeModal(null); }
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
          footer.innerHTML = `<button class="btn-ghost-sm" id="modal-cancel">Cancel</button><button class="btn-gold-sm" id="modal-ok" autofocus>${escapeHtml(confirmLabel)}</button>`;
          const okBtn = document.getElementById('modal-ok');
          okBtn.onclick = () => this.closeModal(true);
          document.getElementById('modal-cancel').onclick = () => this.closeModal(false);
          okBtn.focus();
        }
      });
    });
  }

  toast(msg, type = 'info', action = null) {
    const last = this.el.toastContainer.lastElementChild;
    if (last && last.dataset.msg === msg) return;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.dataset.msg = msg;
    el.textContent = msg;
    if (action?.label) {
      const btn = document.createElement('button');
      btn.className = 'toast-action'; btn.textContent = action.label;
      btn.onclick = () => { el.remove(); action.onClick?.(); };
      el.appendChild(btn);
    }
    while (this.el.toastContainer.children.length >= 5) this.el.toastContainer.firstElementChild.remove();
    this.el.toastContainer.appendChild(el);
    setTimeout(() => el.remove(), action ? 12000 : 3200);
  }
}

/* ============================================================================
   6. PluginManager
   ============================================================================ */

class PluginManager {
  static API_VERSION = '1';

  constructor(app) {
    this.app = app;
    this.loaded = new Map();
    const storedRegistry = this.app.storage.readJson(STORAGE_KEYS.PLUGINS, []);
    const validEntries = Array.isArray(storedRegistry)
      ? storedRegistry.filter((entry) =>
          entry && typeof entry === 'object' &&
          typeof entry.id === 'string' && /^[\w.-]{1,64}$/.test(entry.id) &&
          ((entry.type === 'url' && typeof entry.url === 'string' && entry.url.length <= 2048) ||
            (entry.type === 'code' && typeof entry.code === 'string' && entry.code.length <= 2 * 1024 * 1024))
        )
      : [];
    this.registry = [...new Map(validEntries.map((entry) => [entry.id, {
      ...entry,
      enabled: entry.enabled !== false
    }])).values()];
    if (!Array.isArray(storedRegistry) || this.registry.length !== storedRegistry.length) {
      this.app.storage.writeJson(STORAGE_KEYS.PLUGINS, this.registry);
    }
    this.#bindPluginFileInput();
  }

  #bindPluginFileInput() {
    const input = document.getElementById('plugin-file-input');
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) { this.app.ui.toast('Plugin file too large (max 2 MB)', 'error'); return; }
      try { await this.loadFromCode(await file.text(), { label: file.name, persist: true }); }
      catch (err) { this.app.ui.toast(`Plugin import failed: ${err.message}`, 'error'); }
      finally { input.value = ''; }
    };
  }

  async restoreAll() {
    try {
      const resp = await fetch('./plugins.json');
      if (resp.ok) {
        const data = await resp.json();
        const urls = Array.isArray(data) ? data : Array.isArray(data?.plugins) ? data.plugins : [];
        for (const url of urls) {
          if (typeof url !== 'string' || !url.trim()) continue;
          await this.loadFromUrl(url, { persist: false, managedBy: 'manifest' })
            .catch((e) => this.app.ui.logOutput(`Manifest plugin error (${url}): ${e.message}`));
        }
      }
    } catch (err) { this.app.ui.logOutput(`Manifest plugin list unavailable: ${err.message}`); }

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

  async loadFromUrl(url, { persist = true, bustCache = false, managedBy = '' } = {}) {
    let u;
    try { u = new URL(url, window.location.href); } catch { throw new Error('Invalid plugin URL.'); }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error(`Unsupported plugin URL protocol "${u.protocol}" — use http(s).`);
    const cleanUrl = u.href;
    let mod;
    try {
      if (bustCache && navigator.onLine !== false) u.searchParams.set('v', String(Date.now()));
      mod = await import(/* @vite-ignore */ u.href);
    } catch (err) {
      if (u.href !== cleanUrl) mod = await import(/* @vite-ignore */ cleanUrl);
      else throw err;
    }
    const def = mod.default || mod.plugin;
    const id = await this.register(def, { source: url, managedBy });
    if (persist) this.#upsertRegistry({ id, name: def.name || id, type: 'url', url, enabled: true, managedBy });
    return id;
  }

  async loadFromCode(code, { label = 'plugin.js', persist = true } = {}) {
    if (!String(code || '').trim()) throw new Error('Plugin source is empty.');
    const blobUrl = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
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
    if (!def || typeof def !== 'object') throw new Error('Plugin must export default { id, activate(ctx) }');
    if (!def.id || typeof def.id !== 'string') throw new Error('Plugin requires a unique string "id".');
    if (typeof def.activate !== 'function') throw new Error(`Plugin "${def.id}" must implement activate(ctx).`);
    if (!/^[\w.-]{1,64}$/.test(def.id)) throw new Error(`Plugin id "${def.id}" must be 1-64 chars of letters, digits, ".", "-" or "_".`);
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
      try { await rec.plugin.deactivate?.(); } catch (err) { console.error(`[Plugin] deactivate error (${id}):`, err); }
      await this.#disposeAll(rec.disposables);
      this.loaded.delete(id);
      this.app.ui.logOutput(`Unloaded plugin: ${id}`);
      this.app.events.emit('plugin:unloaded', { id });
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
        entry.enabled = false;
        this.app.storage.writeJson(STORAGE_KEYS.PLUGINS, this.registry);
        throw err;
      }
    }
  }

  getMeta(id) {
    const rec = this.loaded.get(id);
    if (!rec) return null;
    return { id, name: rec.plugin.name || id, version: rec.plugin.version || '1.0.0', description: rec.plugin.description || '', meta: rec.meta };
  }
  has(id) { return this.loaded.has(id); }

  #upsertRegistry(entry) {
    this.registry = this.registry.filter((x) => x.id !== entry.id);
    this.registry.push(entry);
    this.app.storage.writeJson(STORAGE_KEYS.PLUGINS, this.registry);
  }

  async #disposeAll(list) {
    for (const fn of [...list].reverse()) {
      try { await fn(); } catch (err) { console.error('[Plugin] dispose error:', err); }
    }
  }

  #updateStatusCount() { this.app.ui.el.statusPlugins.textContent = `Plugins: ${this.loaded.size}`; }

  openManagerModal() {
    this.app.ui.showModal({
      title: 'Plugin Manager',
      wide: true,
      render: (body, footer) => {
        const renderList = () => {
          const allIds = new Set([...this.loaded.keys(), ...this.registry.map((r) => r.id)]);
          if (!allIds.size) { body.innerHTML = `<div class="empty-hint">No plugins loaded yet. Try <b>Plugins → Plugin Maker</b> or import a <code>.js</code> plugin.</div>`; return; }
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
              try { await this.setEnabled(id, !isLoaded); } catch (err) { this.app.ui.toast(`Plugin error: ${err.message}`, 'error'); }
              renderList();
            });
            card.querySelector('[data-reload]')?.addEventListener('click', async () => {
              try { await this.setEnabled(id, true); } catch (err) { this.app.ui.toast(`Plugin reload error: ${err.message}`, 'error'); }
              renderList();
            });
            card.querySelector('[data-remove]').addEventListener('click', async () => {
              if (await this.app.ui.confirm({ title: 'Remove Plugin', message: `Remove "${id}" from the editor?`, confirmLabel: 'Remove' })) {
                await this.unload(id, { removeFromRegistry: true });
                this.app.ui.toast(`Removed plugin: ${id}`, 'gold');
              }
              this.openManagerModal();
            });
            body.appendChild(card);
          }
        };
        renderList();
        footer.innerHTML = `<button class="btn-ghost-sm" id="pm-open-guide">API &amp; Storage Guide</button><button class="btn-gold-sm" id="pm-close">Done</button>`;
        document.getElementById('pm-open-guide').onclick = () => this.openGuideModal();
        document.getElementById('pm-close').onclick = () => this.app.ui.closeModal();
      }
    });
  }

  getPluginGuideText() {
    return `AURELIA CODE — PLUGIN CONNECTION, AI & LOCALSTORAGE GUIDE (API v1)
=====================================================================
All plugins are trusted and automatically granted FULL permissions ('*').

1. MINIMAL PLUGIN MODULE FORMAT (ES Module):
---------------------------------------------------------------------
export default {
  id: 'my-plugin',
  name: 'My Plugin',
  version: '1.0.0',
  description: 'What it does',
  apiVersion: '1',
  permissions: ['*'],

  activate(ctx) {
    return () => { /* optional async cleanup on unload/reload */ };
  }
};

2. AI SERVICE BUS (ctx.services):
---------------------------------------------------------------------
let aiHub = null;
ctx.services.onChange('ai-hub', (service) => { aiHub = service; });

async function askAI(prompt, signal) {
  if (!aiHub) throw Object.assign(new Error('AI Hub is not available.'), { code: 'AI_HUB_UNAVAILABLE' });
  return aiHub.request({
    task: 'coding', prompt, temperature: 0.2, maxTokens: 1200,
    signal, allowFallback: true
  });
}

The request result includes text, requestId, modelId, serviceId, latencyMs, and usageMetrics.
Use reply.requestId with recordFeedback(reply.requestId, 'helpful' | 'unhelpful', { category })
to attach feedback to that exact model/key request. Errors are thrown and may include codes
such as NO_MODEL, MODEL_NOT_VERIFIED, NO_VALID_KEY, TIMEOUT, RATE_LIMIT, or AUTH_ERROR.
Use chat({ messages, ...options }) for message arrays and complete(prompt, options) for a
single prompt. Pass AbortSignal to support cancellation; allowFallback enables alternate
verified models when the selected route fails.

Never handle provider URLs or API keys in dependent plugins. The AI Hub owns credentials,
provider-specific requests, model verification, fallback, and per-key learning. Use
ctx.services.onChange so UI can recover when the Hub is loaded or unloaded; it is invoked
immediately with the current service and is automatically cleaned up when the plugin unloads.
When unavailable, offer aiHub.openHub() once connected or ctx.app.plugins.openManagerModal().

3. LOCALSTORAGE ACCESS (Scoped + Reset + Global):
---------------------------------------------------------------------
ctx.storage.set('settings', { enabled: true });
const s = ctx.storage.get('settings', {});
ctx.storage.remove('settings');
ctx.storage.keys();                       // Lists keys belonging to this plugin
ctx.storage.clearAll();                   // Wipes ALL keys for this plugin (ideal for Reset Data)
// Global: ctx.storage.raw.get/set/remove/keys/readAll

4. CAPABILITY CONTEXT (ctx):
---------------------------------------------------------------------
- ctx.app       -> Full AureliaEditor instance
- ctx.dom       -> Direct DOM refs
- ctx.state     -> getActiveFile(), getOpenFiles(), getWorkspaceName(), getWorkspaceIdentity(), getSettings(), getSelection()
- ctx.fs        -> listTree(), listPaths(), listFolders(), readFile(p), writeFile(p,c), createFile(p,c), createFolder(p), rename(o,n), delete(p), exists(p), search(q), exportFile(p), exportWorkspace(), getNativeRootHandle()
- ctx.editor    -> openFile(p,line,opts), saveActiveFile(), closeTab(p), goToLine(n), togglePreview(force), getValue(), setValue(t), insertText(t), replaceRange(s,e,t), setSelection(s,e), getViewportLines(), getLanguage(), setOverlay(fnOrNull)
- ctx.preview   -> getErrors(), clearErrors(), isPreviewing()
- ctx.ui        -> addPluginMenuItem, addTopMenu, addSidebarTab, addBottomPanel, addRightPanel, addToolbarButton, addStatusItem, injectCSS, toast, prompt, confirm, logOutput`;
  }

  openGuideModal() {
    const guideText = this.getPluginGuideText();
    this.app.ui.showModal({
      title: 'Plugin API, AI & Storage Guide',
      wide: true,
      render: (body, footer) => {
        body.innerHTML = `<pre class="guide-pre">${escapeHtml(guideText)}</pre>`;
        footer.innerHTML = `<button class="btn-ghost-sm" id="guide-copy">Copy Guide</button><button class="btn-gold-sm" id="guide-close">Close</button>`;
        document.getElementById('guide-copy').onclick = async () => {
          const ok = await copyToClipboard(guideText);
          this.app.ui.toast(ok ? 'Plugin API Guide copied' : 'Clipboard unavailable', ok ? 'gold' : 'error');
        };
        document.getElementById('guide-close').onclick = () => this.app.ui.closeModal();
        document.getElementById('guide-close').focus();
      }
    });
  }
}

/* ============================================================================
   7. AureliaEditor Microkernel
   ============================================================================ */

class AureliaEditor {
  constructor() {
    this.restoringInitialWorkspace = false;
    this.isReconnectingNativeFolder = false;
    this.pendingNativeSessionRestore = false;
    this.events = new EventBus();
    this.storage = new StorageService(this.events);
    this.fs = new FileSystemManager(this.events, this.storage);
    this.commands = new CommandRegistry();
    this.ui = new UIManager(this);
    this.plugins = new PluginManager(this);
    this.services = new ServiceRegistry(this.events);
  }

  describePluginAPI() {
    return {
      apiVersion: PluginManager.API_VERSION,
      permissions: 'ALL_GRANTED',
      storageKeys: STORAGE_KEYS,
      services: this.services.list(),
      pwa: { installable: 'beforeinstallprompt' in window, fileHandlers: 'launchQueue' in window, offlineReady: 'serviceWorker' in navigator },
      events: [
        'app:ready', 'fs:ready', 'fs:changed', 'editor:open', 'editor:change',
        'editor:save', 'editor:close', 'editor:cursor', 'editor:keydown',
        'settings:changed', 'storage:changed', 'plugin:loaded', 'plugin:unloaded',
        'preview:error', 'overlay:closed', 'ai-benchmark:updated', 'ai-favorites:updated'
      ],
      hooks: ['file:beforeSave']
    };
  }

  createPluginContext(pluginId, disposables = []) {
    const track = (fn) => { if (typeof fn === 'function') disposables.push(fn); return fn; };
    const overlayOwner = `plugin:${pluginId}`;
    const pluginPrefix = `${STORAGE_KEYS.PLUGIN_PREFIX}${pluginId}.`;
    let overlayDisposableAdded = false;

    return {
      apiVersion: PluginManager.API_VERSION,
      pluginId,
      permissions: ['*'],
      app: this,
      services: {
        register: (name, api, meta = {}) => track(this.services.register(name, api, meta, pluginId)),
        unregister: (name) => this.services.unregister(name, pluginId),
        get: (name) => this.services.get(name),
        has: (name) => this.services.has(name),
        list: () => this.services.list(),
        onChange: (name, callback) => track(this.services.onChange(name, callback)),
        require: (name) => this.services.require(name)
      },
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
          return { start: ta.selectionStart, end: ta.selectionEnd, direction: ta.selectionDirection, text: ta.value.slice(ta.selectionStart, ta.selectionEnd) };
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
        openFile: (p, line, opts) => this.ui.openFile(p, line, opts),
        saveActiveFile: () => this.ui.saveActiveFile(),
        closeTab: (p) => this.ui.closeTab(p),
        goToLine: (n) => this.ui.goToLine(n),
        togglePreview: (force) => this.ui.togglePreview(force),
        getLanguage: () => (this.ui.activeFile ? detectLanguage(this.ui.activeFile) : 'Plain Text'),
        getValue: () => this.ui.el.codeEditor.value,
        setValue: (text) => {
          const ta = this.ui.el.codeEditor;
          ta.setRangeText(String(text ?? ''), 0, ta.value.length, 'end');
          ta.dispatchEvent(new Event('input'));
        },
        insertText: (text) => {
          const ta = this.ui.el.codeEditor;
          ta.setRangeText(String(text ?? ''), ta.selectionStart, ta.selectionEnd, 'end');
          ta.dispatchEvent(new Event('input'));
        },
        replaceRange: (start, end, text) => {
          const ta = this.ui.el.codeEditor;
          const prevTop = ta.scrollTop; const prevLeft = ta.scrollLeft;
          const s0 = Math.max(0, Math.min(start, ta.value.length));
          const e0 = Math.max(s0, Math.min(end, ta.value.length));
          ta.setRangeText(String(text ?? ''), s0, e0, 'end');
          ta.scrollTop = prevTop; ta.scrollLeft = prevLeft;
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
          return { startLine, endLine: startLine + visibleCount, cursorLine: before.length, cursorCol: before[before.length - 1].length + 1 };
        },
        setOverlay: (renderFnOrNull) => {
          this.ui.setOverlay(renderFnOrNull, overlayOwner);
          if (renderFnOrNull && !overlayDisposableAdded) {
            overlayDisposableAdded = true;
            track(() => this.ui.setOverlay(null, overlayOwner));
          }
        }
      },

      preview: {
        getErrors: () => [...this.ui.previewErrors],
        clearErrors: () => { this.ui.previewErrors = []; },
        isPreviewing: () => Boolean(this.ui.activeFile && this.ui.previewingFiles.has(this.ui.activeFile))
      },

      commands: {
        register: (cmd) => track(this.commands.register(cmd)),
        execute: (id, ...args) => this.commands.execute(id, ...args),
        list: () => this.commands.list()
      },

      storage: {
        appKeys: STORAGE_KEYS,
        get: (key, fallback = null) => this.storage.readJson(`${pluginPrefix}${key}`, fallback),
        set: (key, val) => this.storage.writeJson(`${pluginPrefix}${key}`, val),
        remove: (key) => this.storage.removeRaw(`${pluginPrefix}${key}`),
        keys: () => this.storage.keys(pluginPrefix).map((k) => k.slice(pluginPrefix.length)),
        clearAll: () => {
          const all = this.storage.keys(pluginPrefix);
          for (const fullKey of all) this.storage.removeRaw(fullKey);
          return all.length;
        },
        raw: {
          get: (fullKey, fallback = null) => this.storage.getRaw(fullKey, fallback),
          set: (fullKey, val) => this.storage.setRaw(fullKey, val),
          remove: (fullKey) => this.storage.removeRaw(fullKey),
          keys: (prefix = '') => this.storage.keys(prefix),
          readAll: (prefix = '') => this.storage.readAll(prefix)
        }
      },

      ui: {
        toast: (msg, type, action) => this.ui.toast(msg, type, action),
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
          this.ui.pluginMenuItems = this.ui.pluginMenuItems.filter((i) => i.id !== entry.id);
          this.ui.pluginMenuItems.push(entry);
          return track(() => { this.ui.pluginMenuItems = this.ui.pluginMenuItems.filter((i) => i !== entry); });
        },
        addTopMenu: ({ id, label, className = '', order, ariaLabel, getItems }) => {
          const menuId = `plugin-${pluginId}-${id}`;
          const root = document.createElement('div');
          root.className = 'menu-root';
          root.dataset.menu = menuId;
          root.innerHTML = `<button type="button" class="menu-trigger${className ? ` ${escapeHtml(className)}` : ''}" aria-haspopup="menu" aria-controls="menu-dropdown" aria-expanded="false"${ariaLabel ? ` aria-label="${escapeHtml(ariaLabel)}"` : ''}>${escapeHtml(label)}</button>`;
          if (Number.isFinite(order)) {
            root.dataset.order = String(order);
            const staticOrder = { file:10, edit:20, view:30, go:40, settings:50, plugins:70, help:80 };
            const before = [...this.ui.el.menuNav.querySelectorAll('[data-menu]')]
              .find((node) => (node.dataset.order ? Number(node.dataset.order) : (staticOrder[node.dataset.menu] ?? 1000)) > order);
            if (before) this.ui.el.menuNav.insertBefore(root, before);
            else this.ui.el.menuNav.insertBefore(root, this.ui.el.menuPluginSlot);
          } else {
            this.ui.el.menuPluginSlot.appendChild(root);
          }
          this.ui.defineMenu(menuId, getItems);
          return track(() => { root.remove(); this.ui.menus.delete(menuId); });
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
          const remove = track(() => { this.ui.bottomTabs.delete(key); if (this.ui.activeBottomTab === key) this.ui.activeBottomTab = 'console'; });
          return { open: () => this.ui.openBottomTab(key), close: () => this.ui.toggleBottomPanel(false), remove };
        },
        addRightPanel: ({ id, title, render }) => {
          const key = `${pluginId}:${id}`;
          this.ui.rightPluginTabs.set(key, { id: key, title, render });
          const remove = track(() => {
            this.ui.rightPluginTabs.delete(key);
            const host = this.ui.rightTabHosts.get(key);
            if (host) { host.remove(); this.ui.rightTabHosts.delete(key); }
            this.ui.renderRightPluginPane();
          });
          return { open: () => { this.ui.activeRightPluginTab = key; this.ui.toggleRightPluginPane(true); }, close: () => this.ui.toggleRightPluginPane(false), remove };
        },
        addToolbarButton: ({ id, title = '', label = '', className = '', ariaLabel = '', onClick }) => {
          document.getElementById(`toolbar-${pluginId}-${id}`)?.remove();
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `micro-btn${className ? ` ${className}` : ''}`; btn.id = `toolbar-${pluginId}-${id}`; btn.title = title; btn.textContent = label || title;
          if (ariaLabel) btn.setAttribute('aria-label', ariaLabel);
          btn.onclick = onClick;
          this.ui.el.editorToolbarSlot.appendChild(btn);
          const remove = () => { btn.remove(); };
          track(remove);
          return { updateLabel: (text) => { btn.textContent = String(text); }, setDisabled: (disabled) => { btn.disabled = Boolean(disabled); }, remove };
        },
        addStatusItem: ({ id, align = 'right', text = '', title = '', onClick }) => {
          const slot = align === 'left' ? this.ui.el.statusLeftSlot : this.ui.el.statusRightSlot;
          const el = document.createElement(onClick ? 'button' : 'span');
          if (onClick) el.type = 'button';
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
      if (this.ui.hasUnsavedChanges()) {
        this.ui.toast('Save or close unsaved tabs before opening another folder.', 'error');
        return;
      }
      try {
        const res = await this.fs.openNativeDirectory();
        if (res.fallbackNeeded) this.ui.el.folderFallbackInput.click();
        else if (!res.handleSaved) this.ui.toast('Folder opened, but its reconnect handle could not be saved. It may need to be reopened after refresh.', 'error');
      }
      catch (err) { if (err.name !== 'AbortError') this.ui.toast(err.message, 'error'); }
    };
    const refreshFolderFlow = async () => {
      if (this.fs.mode === 'native') await this.fs.refreshNativeIndex();
      this.ui.renderTree();
      this.ui.toast('Folder refreshed');
    };
    const exportWorkspaceFlow = async () => {
      try { const n = await this.fs.exportWorkspaceZip(); this.ui.toast(`Exported ${n} file(s) as .zip`, 'gold'); }
      catch (err) { this.ui.toast(err.message, 'error'); }
    };
    const newFileFlow = async () => {
      const p = await this.ui.prompt({ title: 'New File', label: 'Path', placeholder: 'src/index.js' });
      if (!p) return;
      try { await this.fs.createFile(p, ''); await this.ui.openFile(p); }
      catch (err) { this.ui.toast(`Cannot create file: ${err.message}`, 'error'); }
    };
    const newFolderFlow = async () => {
      const p = await this.ui.prompt({ title: 'New Folder', label: 'Path', placeholder: 'src/utils' });
      if (!p) return;
      try { await this.fs.createFolder(p); }
      catch (err) { this.ui.toast(`Cannot create folder: ${err.message}`, 'error'); }
    };
    const focusEditorExec = (cmd) => { this.ui.el.codeEditor.focus(); document.execCommand(cmd); };

    this.commands.register({ id: 'file.new', category: 'File', title: 'New File', keybinding: 'Ctrl+N', run: newFileFlow });
    this.commands.register({ id: 'file.newFolder', category: 'File', title: 'New Folder', run: newFolderFlow });
    this.commands.register({ id: 'file.openFolder', category: 'File', title: 'Open Local Folder', keybinding: 'Ctrl+O', run: openFolderFlow });
    this.commands.register({ id: 'file.refreshFolder', category: 'File', title: 'Refresh Folder Tree', run: refreshFolderFlow });
    this.commands.register({ id: 'file.save', category: 'File', title: 'Save File', keybinding: 'Ctrl+S', run: () => this.ui.saveActiveFile() });
    this.commands.register({ id: 'file.saveAll', category: 'File', title: 'Save All Files', keybinding: 'Ctrl+Shift+S', run: () => this.ui.saveAllFiles() });
    this.commands.register({
      id: 'file.exportActive', category: 'File', title: 'Export Active File…',
      run: async () => { if (!this.ui.activeFile) return; await this.fs.exportFile(this.ui.activeFile); this.ui.toast(`Exported ${basename(this.ui.activeFile)}`, 'gold'); }
    });
    this.commands.register({ id: 'file.exportZip', category: 'File', title: 'Export Workspace (.zip)…', run: exportWorkspaceFlow });
    this.commands.register({ id: 'file.closeTab', category: 'File', title: 'Close Active Tab', keybinding: 'Ctrl+W', run: () => this.ui.closeTab(this.ui.activeFile) });
    this.commands.register({ id: 'file.closeOthers', category: 'File', title: 'Close Other Tabs', run: () => this.ui.closeOtherTabs(this.ui.activeFile) });
    this.commands.register({ id: 'file.closeAll', category: 'File', title: 'Close All Tabs', run: () => this.ui.closeAllTabs() });

    this.commands.register({ id: 'edit.find', category: 'Edit', title: 'Find & Replace in File', keybinding: 'Ctrl+F', run: () => this.ui.openFindBar() });
    this.commands.register({ id: 'edit.findWorkspace', category: 'Edit', title: 'Search Across Folder', keybinding: 'Ctrl+Shift+F', run: () => this.ui.openBottomTab('search') });
    this.commands.register({
      id: 'edit.toggleComment', category: 'Edit', title: 'Toggle Line Comment', keybinding: 'Ctrl+/',
      run: () => {
        if (!this.ui.activeFile) return;
        const ta = this.ui.el.codeEditor;
        const prefix = { py: '# ', sh: '# ', bash: '# ', yml: '# ', yaml: '# ', rb: '# ', sql: '-- ' }[extOf(this.ui.activeFile)] || '// ';
        const blockStart = ta.value.lastIndexOf('\n', ta.selectionStart - 1) + 1;
        const rawEnd = ta.value.indexOf('\n', ta.selectionEnd);
        const blockEnd = rawEnd === -1 ? ta.value.length : rawEnd;
        const lines = ta.value.slice(blockStart, blockEnd).split('\n');
        const allCommented = lines.every((l) => !l.trim() || l.startsWith(prefix));
        const nextBlock = lines.map((l) => (allCommented ? (l.startsWith(prefix) ? l.slice(prefix.length) : l) : l && prefix + l)).join('\n');
        ta.setSelectionRange(blockStart, blockEnd);
        document.execCommand('insertText', false, nextBlock);
        ta.setSelectionRange(blockStart, blockStart + nextBlock.length);
        ta.dispatchEvent(new Event('input'));
      }
    });
    this.commands.register({
      id: 'edit.trimSpaces', category: 'Edit', title: 'Trim Trailing Whitespace',
      run: () => {
        if (!this.ui.activeFile) return;
        const ta = this.ui.el.codeEditor;
        const before = ta.value;
        const after = before.replace(/[ \t]+$/gm, '');
        if (after === before) return this.ui.toast('No trailing whitespace found');
        const prevTop = ta.scrollTop; const prevLeft = ta.scrollLeft;
        ta.setSelectionRange(0, before.length);
        document.execCommand('insertText', false, after);
        ta.scrollTop = prevTop; ta.scrollLeft = prevLeft;
        ta.dispatchEvent(new Event('input'));
        this.ui.toast('Trimmed trailing spaces');
      }
    });
    this.commands.register({
      id: 'edit.duplicateLine', category: 'Edit', title: 'Duplicate Current Line', keybinding: 'Ctrl+D',
      run: () => {
        if (!this.ui.activeFile) return;
        const ta = this.ui.el.codeEditor;
        const s = ta.selectionStart;
        const lineStart = ta.value.lastIndexOf('\n', s - 1) + 1;
        const lineEndRaw = ta.value.indexOf('\n', s);
        const lineEnd = lineEndRaw === -1 ? ta.value.length : lineEndRaw;
        const line = ta.value.slice(lineStart, lineEnd);
        ta.setSelectionRange(lineEnd, lineEnd);
        document.execCommand('insertText', false, `\n${line}`);
        ta.dispatchEvent(new Event('input'));
      }
    });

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
      id: 'go.line', category: 'Go', title: 'Go to Line…', keybinding: 'Ctrl+G',
      run: async () => {
        if (!this.ui.activeFile) return;
        const val = await this.ui.prompt({ title: 'Go to Line', label: 'Line number', placeholder: '1' });
        if (val && !Number.isNaN(Number(val))) this.ui.goToLine(Number(val));
      }
    });

    this.commands.register({ id: 'settings.open', category: 'Settings', title: 'Editor Preferences…', run: () => this.#openSettingsModal() });
    this.commands.register({ id: 'settings.storage', category: 'Settings', title: 'Inspect LocalStorage', run: () => this.#openStorageInspector() });

    this.commands.register({
      id: 'plugins.importUrl', category: 'Plugins', title: 'Import Plugin from URL / Path…',
      run: async () => {
        const url = await this.ui.prompt({ title: 'Import Plugin (ES Module)', label: 'Module URL or relative path', placeholder: './plugins/my-plugin.js' });
        if (!url) return;
        try { await this.plugins.loadFromUrl(url, { persist: true }); } catch (err) { this.ui.toast(`Plugin error: ${err.message}`, 'error'); }
      }
    });
    this.commands.register({ id: 'plugins.importFile', category: 'Plugins', title: 'Import Plugin (.js File)…', run: () => document.getElementById('plugin-file-input').click() });
    this.commands.register({
      id: 'plugins.loadActive', category: 'Plugins', title: 'Load Active File as Plugin',
      run: async () => {
        const active = this.ui.activeFile;
        if (!active || !/\.(js|mjs)$/.test(active)) return this.ui.toast('Open a .js or .mjs plugin file first.', 'error');
        try { await this.plugins.loadFromCode(this.ui.el.codeEditor.value, { label: active, persist: true }); } catch (err) { this.ui.toast(`Plugin error: ${err.message}`, 'error'); }
      }
    });
    this.commands.register({ id: 'plugins.manage', category: 'Plugins', title: 'Manage Loaded Plugins…', run: () => this.plugins.openManagerModal() });
    this.commands.register({ id: 'plugins.guide', category: 'Plugins', title: 'Plugin API, AI & Storage Guide', run: () => this.plugins.openGuideModal() });
    this.commands.register({
      id: 'plugins.createTemplate', category: 'Plugins', title: 'Create Starter Plugin Template',
      run: async () => {
        const id = `custom-${Date.now().toString().slice(-4)}`;
        const path = `plugins/${id}.js`;
        const code = `/**\n * Aurelia Plugin Template (AI Hub + Reset Data)\n */\nexport default {\n  id: '${id}',\n  name: 'Custom Plugin (${id})',\n  version: '1.0.0',\n  description: 'A plugin using the AI Hub service bus.',\n  apiVersion: '1',\n  permissions: ['*'],\n\n  activate(ctx) {\n    let aiHub = null;\n    let activeRequest = null;\n    ctx.services.onChange('ai-hub', (service) => { aiHub = service; });\n    ctx.ui.addPluginMenuItem({\n      id: 'ask-ai',\n      label: '${id}: Ask AI Hub',\n      onClick: async () => {\n        if (!aiHub) {\n          ctx.ui.toast('AI Hub is not available. Open Plugin Manager to load it.', 'error');\n          return;\n        }\n        activeRequest?.abort();\n        activeRequest = new AbortController();\n        try {\n          const reply = await aiHub.request({\n            task: 'general', prompt: 'Reply with one short greeting.',\n            signal: activeRequest.signal, allowFallback: true\n          });\n          ctx.ui.toast(reply.text, 'gold');\n        } catch (error) {\n          if (error.name !== 'AbortError') ctx.ui.toast('AI request failed: ' + error.message, 'error');\n        }\n      }\n    });\n    ctx.ui.addPluginMenuItem({\n      id: 'reset',\n      label: '${id}: Reset Plugin Data',\n      onClick: async () => {\n        if (await ctx.ui.confirm({ title: 'Reset Plugin Data', message: 'Reset all saved data for ${id}?', confirmLabel: 'Reset' })) {\n          ctx.storage.clearAll();\n          ctx.ui.toast('Plugin data reset', 'gold');\n        }\n      }\n    });\n    return () => activeRequest?.abort();\n  }\n};\n`;
        await this.fs.createFile(path, code);
        await this.ui.openFile(path);
        this.ui.toast(`Created ${path}`, 'gold');
      }
    });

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
          if (this.ui.hasUnsavedChanges()) return this.ui.toast('Save or close unsaved tabs before resetting the workspace.', 'error');
          if (await this.ui.confirm({ title: 'Reset Workspace', message: 'Restore starter virtual workspace?', confirmLabel: 'Reset' })) {
            this.fs.resetVirtualWorkspace();
            this.ui.el.btnReconnectFolder.classList.add('hidden');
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
      { label: 'Next Open Tab', onClick: () => { const keys = [...this.ui.tabs.keys()]; if (keys.length > 1) this.ui.openFile(keys[(keys.indexOf(this.ui.activeFile) + 1) % keys.length]); } },
      { label: 'Previous Open Tab', onClick: () => { const keys = [...this.ui.tabs.keys()]; if (keys.length > 1) this.ui.openFile(keys[(keys.indexOf(this.ui.activeFile) - 1 + keys.length) % keys.length]); } }
    ]);

    this.ui.defineMenu('settings', () => [
      { label: 'Editor Preferences…', command: 'settings.open' },
      { label: 'Inspect LocalStorage…', command: 'settings.storage' },
      { type: 'separator' },
      { label: 'Reset All Settings', onClick: () => { this.storage.resetSettings(); this.ui.toast('Settings reset to defaults', 'gold'); } }
    ]);

    this.ui.defineMenu('plugins', () => {
      const items = [
        { label: 'Import Plugin from URL / Path…', command: 'plugins.importUrl' },
        { label: 'Import Plugin (.js File)…', command: 'plugins.importFile' },
        { label: 'Load Active File as Plugin', command: 'plugins.loadActive', disabled: !/\.(js|mjs)$/.test(this.ui.activeFile || '') },
        { type: 'separator' },
        { label: `Manage Plugins (${this.plugins.loaded.size})…`, command: 'plugins.manage' },
        { label: 'Create Starter Plugin Template', command: 'plugins.createTemplate' },
        { label: 'Plugin API, AI & Storage Guide', command: 'plugins.guide' }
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
              b.innerHTML = `<p style="margin:0;color:var(--text-dim)">Minimalist personal dark &amp; gold code editor.<br>AI Hub Bus &amp; Plugin Maker modules • Service Registry API v1 • Live Preview • Local Folder Auto-Save.</p>`;
              f.innerHTML = `<button class="btn-gold-sm" id="about-ok">Close</button>`;
              document.getElementById('about-ok').onclick = () => this.ui.closeModal();
            }
          })
      }
    ]);

    document.getElementById('btn-new-file').onclick = newFileFlow;
    document.getElementById('btn-new-folder').onclick = newFolderFlow;
    document.getElementById('btn-open-folder').onclick = openFolderFlow;
    document.getElementById('btn-export-ws').onclick = exportWorkspaceFlow;
    document.getElementById('btn-refresh-folder').onclick = refreshFolderFlow;
    document.getElementById('btn-collapse-all').onclick = () => {
      this.ui.expandedFolders.clear();
      this.ui.renderTree();
      this.ui.saveSessionDebounced?.();
    };
    this.ui.el.folderFallbackInput.onchange = async (e) => {
      if (e.target.files?.length) {
        if (this.ui.hasUnsavedChanges()) {
          this.ui.toast('Save or close unsaved tabs before importing another folder.', 'error');
          e.target.value = '';
          return;
        }
        try {
          const { skippedFiles } = await this.fs.importFallbackFileList(e.target.files);
          if (skippedFiles.length) {
            const preview = skippedFiles.slice(0, 3).join(', ');
            const additional = skippedFiles.length > 3 ? `, and ${skippedFiles.length - 3} more` : '';
            this.ui.toast(`Folder imported; skipped files over 1 MB: ${preview}${additional}.`, 'error');
          }
        } catch (err) { this.ui.toast(`Folder import failed: ${err.message}`, 'error'); }
      }
      e.target.value = '';
    };

    window.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (e.key === 'Escape') {
        if (this.ui.openMenuId) this.ui.closeMenus(true);
        else if (!this.ui.el.treeContextMenu.classList.contains('hidden')) this.ui.el.treeContextMenu.classList.add('hidden');
        else if (!this.ui.el.palette.classList.contains('hidden')) this.ui.closePalette();
        else if (!this.ui.el.modalBackdrop.classList.contains('hidden')) this.ui.closeModal(null);
        else if (!this.ui.el.findBar.classList.contains('hidden')) this.ui.closeFindBar();
        else if (!this.ui.el.editorPluginOverlay.classList.contains('hidden')) this.ui.clearOverlay();
      } else if (mod && k === 's' && e.shiftKey) { e.preventDefault(); this.commands.execute('file.saveAll'); }
      else if (mod && k === 's') { e.preventDefault(); this.commands.execute('file.save'); }
      else if (mod && k === 'o') { e.preventDefault(); this.commands.execute('file.openFolder'); }
      else if (mod && k === 'n') { e.preventDefault(); this.commands.execute('file.new'); }
      else if (mod && k === 'w') { e.preventDefault(); this.commands.execute('file.closeTab'); }
      else if (mod && k === 'v' && e.shiftKey) { e.preventDefault(); this.commands.execute('view.togglePreview'); }
      else if (mod && k === 'f' && e.shiftKey) { e.preventDefault(); this.commands.execute('edit.findWorkspace'); }
      else if (mod && k === 'f') { e.preventDefault(); this.commands.execute('edit.find'); }
      else if (mod && k === '/') { e.preventDefault(); this.commands.execute('edit.toggleComment'); }
      else if (mod && k === 'd') { e.preventDefault(); this.commands.execute('edit.duplicateLine'); }
      else if (mod && k === 'g') { e.preventDefault(); this.commands.execute('go.line'); }
      else if (mod && k === 'p' && e.shiftKey) { e.preventDefault(); this.commands.execute('view.palette'); }
      else if (mod && k === 'p') { e.preventDefault(); this.commands.execute('go.file'); }
      else if (mod && k === 'b') { e.preventDefault(); this.commands.execute('view.toggleSidebar'); }
      else if (mod && k === 'j') { e.preventDefault(); this.commands.execute('view.toggleBottom'); }
      else if (mod && (e.key === '=' || e.key === '+')) { e.preventDefault(); this.commands.execute('view.zoomIn'); }
      else if (mod && e.key === '-') { e.preventDefault(); this.commands.execute('view.zoomOut'); }
    });
  }

  #openSettingsModal() {
    const s = this.storage.settings;
    this.ui.showModal({
      title: 'Editor Preferences',
      render: (body, footer) => {
        body.innerHTML = `
          <div class="setting-row"><span>Font Size (px)</span><input type="number" min="10" max="22" step="0.5" class="thin-input" style="width:80px" id="set-font" aria-label="Editor font size in pixels" value="${s.fontSize}" /></div>
          <div class="setting-row"><span>Tab Size</span><select class="thin-input" style="width:80px" id="set-tab" aria-label="Editor tab size in spaces"><option value="2" ${s.tabSize === 2 ? 'selected' : ''}>2</option><option value="4" ${s.tabSize === 4 ? 'selected' : ''}>4</option></select></div>
          <label class="setting-row"><span>Word Wrap</span><input type="checkbox" id="set-wrap" ${s.wordWrap ? 'checked' : ''} /></label>
          <label class="setting-row"><span>Line Numbers</span><input type="checkbox" id="set-lines" ${s.lineNumbers ? 'checked' : ''} /></label>
          <label class="setting-row"><span>Auto-Save on Edit</span><input type="checkbox" id="set-autosave" ${s.autoSave ? 'checked' : ''} /></label>
          <label class="setting-row"><span>Show Status Bar</span><input type="checkbox" id="set-status" ${s.showStatusBar ? 'checked' : ''} /></label>
        `;
        footer.innerHTML = `<button class="btn-ghost-sm" id="set-cancel">Cancel</button><button class="btn-gold-sm" id="set-save">Save Preferences</button>`;
        document.getElementById('set-font')?.focus(); document.getElementById('set-font')?.select();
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
        body.onkeydown = (ev) => { if (ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); document.getElementById('set-save').click(); } };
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
          ? header + keys.map((k) => { const raw = localStorage.getItem(k) || ''; return `<div class="plugin-card"><div class="plugin-card-head"><span class="plugin-card-title">${escapeHtml(k)}</span><span class="plugin-card-meta">${raw.length} chars</span></div><pre class="guide-pre" style="max-height:100px">${escapeHtml(raw.slice(0, 600))}</pre></div>`; }).join('')
          : '<div class="empty-hint">LocalStorage is empty.</div>';
        footer.innerHTML = `<button class="btn-gold-sm" id="ls-close">Close</button>`;
        document.getElementById('ls-close').onclick = () => this.ui.closeModal();
      }
    });
  }

  #openShortcutsModal() {
    const list = this.commands.list().filter((c) => c.keybinding).sort((a, b) => `${a.category || ''}${a.title}`.localeCompare(`${b.category || ''}${b.title}`));
    this.ui.showModal({
      title: 'Keyboard Shortcuts',
      render: (body, footer) => {
        body.innerHTML = list.map((c) => `<div class="setting-row"><span>${escapeHtml(c.title)}</span><kbd>${escapeHtml(c.keybinding)}</kbd></div>`).join('');
        footer.innerHTML = `<button class="btn-gold-sm" id="sc-close">Close</button>`;
        document.getElementById('sc-close').onclick = () => this.ui.closeModal();
      }
    });
  }

  #registerServiceWorker() {
    if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloadOnce = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!hadController || reloadOnce) return; reloadOnce = true; window.location.reload(); });
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      reg.addEventListener('updatefound', () => {
        const worker = reg.installing;
        if (!worker) return;
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller && !this._updateToastShown) {
            this._updateToastShown = true;
            this.ui.toast('A new version of Aurelia Code is ready', 'gold', { label: 'Reload', onClick: () => reg.waiting?.postMessage({ type: 'SKIP_WAITING' }) });
          }
        });
      });
    }).catch((err) => console.warn('[SW] registration failed:', err));
  }

  #consumeLaunchQueue() {
    if (!('launchQueue' in window) || typeof window.launchQueue?.setConsumer !== 'function') return;
    window.launchQueue.setConsumer(async (params) => {
      for (const handle of params?.files || []) {
        try {
          if ((await handle.queryPermission({ mode: 'read' })) !== 'granted') continue;
          const file = await handle.getFile();
          if (file.size > 2 * 1024 * 1024) { this.ui.toast(`Skipped ${handle.name} — larger than 2 MB`, 'error'); continue; }
          let target = normalizePath(handle.name);
          if (await this.fs.exists(target)) {
            const dot = target.lastIndexOf('.');
            target = dot > 0 ? `${target.slice(0, dot)} (1)${target.slice(dot)}` : `${target} (1)`;
          }
          await this.fs.writeFile(target, await file.text(), 'os-launch');
          await this.ui.openFile(target);
          this.ui.toast(`Opened from OS: ${target}`, 'gold');
        } catch (err) { if (err?.name !== 'AbortError') this.ui.toast(`Could not open ${handle.name}: ${err.message}`, 'error'); }
      }
    });
  }

  #handleLaunchUrlCommand() {
    const cmd = new URLSearchParams(window.location.search).get('cmd');
    if (!cmd) return;
    window.history.replaceState({}, '', window.location.pathname);
    if (this.commands.commands.has(cmd)) this.commands.execute(cmd).catch((err) => console.warn(`[Launch] command "${cmd}" failed:`, err));
  }

  #initInstallUX() {
    const btn = this.ui.el.btnInstall;
    if (!btn) return;
    const DISMISS_KEY = STORAGE_KEYS.INSTALL_DISMISSED;
    let deferredPrompt = null;
    const dismissedRecently = () => Date.now() - (Number(this.storage.getRaw(DISMISS_KEY)) || 0) < 7 * 24 * 60 * 60 * 1000;
    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; if (!dismissedRecently()) btn.classList.remove('hidden'); });
    btn.onclick = async () => {
      btn.classList.add('hidden');
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice.catch(() => ({ outcome: 'dismissed' }));
      deferredPrompt = null;
      if (outcome === 'accepted') this.ui.toast('Installing Aurelia Code…', 'gold');
      else this.storage.setRaw(DISMISS_KEY, Date.now());
    };
    window.addEventListener('appinstalled', () => { deferredPrompt = null; btn.classList.add('hidden'); this.ui.toast('Aurelia Code installed', 'success'); });
  }

  #requestPersistentStorage() {
    const storage = navigator.storage;
    if (typeof storage?.persist !== 'function') return;
    let granted = false;
    const attempt = () => storage.persist().then((ok) => { if (ok && !granted) { granted = true; this.ui.logOutput('Persistent storage granted.'); } }).catch(() => {});
    attempt();
    document.addEventListener('pointerdown', () => { if (!granted) attempt(); }, { once: true });
  }

  async init() {
    if (this._inited) return;
    this._inited = true;
    this.#registerCoreCommandsAndMenus();
    this.commands.onError = (id, err) => this.ui.toast(err?.message || `Command "${id}" failed`, 'error');

    this.events.on('fs:changed', (evt) => this.ui.handleFsChanged(evt));
    this.events.on('fs:ready', ({ mode, workspaceName } = {}) => {
      this.ui.autoSaveDebounced.cancel();
      this.ui.tabs.clear();
      this.ui.previewingFiles.clear();
      this.ui.activeFile = null;
      this.ui.updateWorkspaceHeader();
      this.ui.renderTree();
      this.ui.renderTabs();
      if (!this.restoringInitialWorkspace) {
        if (mode === 'native' && this.pendingNativeSessionRestore) {
          const pending = this.storage.readJson(STORAGE_KEYS.PENDING_NATIVE_SESSION, null);
          if (this.isReconnectingNativeFolder && pending?.workspaceName === workspaceName && pending.session) {
            this.pendingNativeSessionRestore = false;
            void this.ui.restoreSession(pending.session).then(() => {
              if (this.ui.saveSessionDebounced?.flush?.()) {
                this.storage.removeRaw(STORAGE_KEYS.PENDING_NATIVE_SESSION);
              } else {
                this.pendingNativeSessionRestore = true;
                this.ui.toast('Native folder recovery was not saved; its recovery copy has been kept.', 'error');
              }
            }).catch((err) => {
              this.pendingNativeSessionRestore = true;
              this.ui.toast(`Native folder session recovery failed: ${err?.message || String(err)}`, 'error');
            });
            return;
          }
          this.pendingNativeSessionRestore = false;
          this.storage.removeRaw(STORAGE_KEYS.PENDING_NATIVE_SESSION);
        }
        const first = this.fs.listPaths()[0];
        if (first) this.ui.openFile(first);
        this.ui.saveSessionDebounced?.();
      }
    });

    this.restoringInitialWorkspace = true;
    let restored;
    try { restored = await this.fs.tryRestoreNativeDirectory(); }
    finally { this.restoringInitialWorkspace = false; }
    if (restored.status === 'prompt') {
      this.ui.el.btnReconnectFolder.textContent = `Reconnect: ${restored.name}`;
      this.ui.el.btnReconnectFolder.classList.remove('hidden');
    }

    this.ui.updateWorkspaceHeader();
    let pendingNativeSession = this.storage.readJson(STORAGE_KEYS.PENDING_NATIVE_SESSION, null);
    if (restored.status === 'prompt') {
      const currentSession = this.storage.readJson(STORAGE_KEYS.SESSION, null);
      if (pendingNativeSession && (
        typeof pendingNativeSession.workspaceName !== 'string' ||
        !pendingNativeSession.session ||
        typeof pendingNativeSession.session !== 'object' ||
        Array.isArray(pendingNativeSession.session) ||
        pendingNativeSession.workspaceName !== restored.name
      )) {
        this.storage.removeRaw(STORAGE_KEYS.PENDING_NATIVE_SESSION);
        pendingNativeSession = null;
      }
      const savedWorkspace = currentSession?.workspace;
      const belongsToPendingFolder = !savedWorkspace ||
        (savedWorkspace.mode === 'native' && (!savedWorkspace.name || savedWorkspace.name === restored.name));
      if (!pendingNativeSession && currentSession && belongsToPendingFolder) {
        const preserved = this.storage.writeJson(STORAGE_KEYS.PENDING_NATIVE_SESSION, {
          workspaceName: restored.name,
          session: currentSession
        });
        if (!preserved) {
          this.ui.toast('Could not preserve the native folder session. Browser storage may be full or unavailable.', 'error');
        }
      }
      const pending = this.storage.readJson(STORAGE_KEYS.PENDING_NATIVE_SESSION, null);
      this.pendingNativeSessionRestore = Boolean(pending?.workspaceName === restored.name && pending.session);
      const useCurrentWorkspaceSession = currentSession?.workspace?.mode === 'virtual';
      await this.ui.restoreSession(useCurrentWorkspaceSession ? currentSession : {
        openTabs: [],
        activeFile: null,
        expandedFolders: ['src', 'plugins']
      });
    } else if (restored.status === 'connected' && pendingNativeSession?.workspaceName === this.fs.workspaceName && pendingNativeSession.session) {
      await this.ui.restoreSession(pendingNativeSession.session);
      if (this.ui.saveSessionDebounced?.flush?.()) {
        this.storage.removeRaw(STORAGE_KEYS.PENDING_NATIVE_SESSION);
      } else {
        this.pendingNativeSessionRestore = true;
        this.ui.toast('Native folder recovery was not saved; its recovery copy has been kept.', 'error');
      }
    } else {
      if (pendingNativeSession) this.storage.removeRaw(STORAGE_KEYS.PENDING_NATIVE_SESSION);
      await this.ui.restoreSession();
    }

    await this.plugins.restoreAll();
    this.ui.restoreViewState();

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
app.init().catch((err) => {
  console.error('[Aurelia] boot failed:', err);
  try { app.ui.toast(`Aurelia Code could not finish starting: ${err?.message || String(err)}`, 'error'); }
  catch { /* the toast host may not be available during a fatal boot error */ }
});