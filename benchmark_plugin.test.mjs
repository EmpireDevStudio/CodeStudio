import assert from 'node:assert/strict';
import { copyFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { after, test } from 'node:test';

const tempDir = await mkdtemp(join(tmpdir(), 'aurelia-benchmark-tests-'));
after(async () => rm(tempDir, { recursive: true, force: true }));

const modulePath = join(tempDir, 'benchmark_plugin.mjs');
await copyFile(new URL('./benchmark_plugin.js', import.meta.url), modulePath);
const { default: plugin } = await import(pathToFileURL(modulePath).href);

const createContext = (initialStorage = {}) => {
  const persisted = new Map(Object.entries(initialStorage));
  const raw = new Map();
  const registrations = { commands: [], menuItems: [], toolbarButtons: [], events: [], notices: [] };
  let injectedCss = '';

  const ctx = {
    storage: {
      get: (key, fallback = null) => (persisted.has(key) ? persisted.get(key) : fallback),
      set: (key, value) => persisted.set(key, value),
      raw: { set: (key, value) => raw.set(key, value) }
    },
    events: { emit: (...args) => registrations.events.push(args) },
    commands: {
      register: (command) => {
        registrations.commands.push(command);
        return () => {};
      }
    },
    ui: {
      injectCSS: (css) => {
        injectedCss = css;
        return () => {};
      },
      addStatusItem: () => ({ update: () => {}, remove: () => {} }),
      addPluginMenuItem: (item) => registrations.menuItems.push(item),
      addToolbarButton: (button) => registrations.toolbarButtons.push(button),
      toast: (message, type) => registrations.notices.push({ message, type }),
      logOutput: (message) => registrations.notices.push({ message, type: 'log' })
    },
    editor: { setOverlay: () => {}, openFile: async () => {} },
    fs: { writeFile: async () => {} }
  };

  return { ctx, persisted, raw, registrations, get injectedCss() { return injectedCss; } };
};

test('activates with bounded settings, safe CSV defaults, and registered entry points', () => {
  const harness = createContext({
    config: { concurrency: 45, delayMs: -20, timeoutMs: 'invalid' }
  });
  const cleanup = plugin.activate(harness.ctx);

  assert.equal(plugin.version, '1.5.1');
  assert.deepEqual(
    {
      concurrency: harness.persisted.get('config').concurrency,
      delayMs: harness.persisted.get('config').delayMs,
      timeoutMs: harness.persisted.get('config').timeoutMs,
      includeRawKeyInCsv: harness.persisted.get('config').includeRawKeyInCsv
    },
    { concurrency: 8, delayMs: 0, timeoutMs: 45000, includeRawKeyInCsv: false }
  );
  assert.deepEqual(harness.registrations.commands.map(({ id }) => id), ['ai-benchmark.toggle']);
  assert.equal(harness.registrations.menuItems.length, 4);
  assert.deepEqual(harness.registrations.toolbarButtons.map(({ id }) => id), ['bench-btn']);
  assert.match(harness.injectedCss, /:focus-visible/);
  assert.match(harness.injectedCss, /prefers-reduced-motion/);
  assert.ok(harness.raw.has('aurelia.verified_ai_models.v1'));

  cleanup();
});

test('preserves an explicit raw-key CSV opt-in', () => {
  const harness = createContext({
    config: { includeRawKeyInCsv: true }
  });
  const cleanup = plugin.activate(harness.ctx);

  assert.equal(harness.persisted.get('config').includeRawKeyInCsv, true);
  cleanup();
});
