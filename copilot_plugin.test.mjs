import assert from 'node:assert/strict';
import { copyFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { after, test } from 'node:test';

const tempDir = await mkdtemp(join(tmpdir(), 'aurelia-copilot-tests-'));
after(async () => rm(tempDir, { recursive: true, force: true }));

const modulePath = join(tempDir, 'copilot_plugin.mjs');
await copyFile(new URL('./copilot_plugin.js', import.meta.url), modulePath);
const {
  canCopilotWrite,
  clampCopilotInteger,
  createCopilotWritePathGuard,
  getFailedTaskDependencies,
  getRecoverableTaskIndexes,
  getReadyTaskIndexes,
  getUnblockedTaskIndexes,
  inspectTaskGraph,
  normalizeCopilotPath
} = await import(pathToFileURL(modulePath).href);

test('normalizes workspace paths and rejects traversal and sensitive files', () => {
  assert.equal(normalizeCopilotPath('.\\src\\main.js'), 'src/main.js');
  assert.throws(() => normalizeCopilotPath('../outside.js'), /Parent-directory/);
  assert.throws(() => normalizeCopilotPath('C:\\outside.js'), /workspace-relative/);
  assert.throws(() => normalizeCopilotPath('config/.env.local'), /Sensitive file/);
});

test('write guard confines planned tasks to their normalized target files', () => {
  const guard = createCopilotWritePathGuard(['src\\main.js'], true);
  assert.equal(guard('./src/main.js'), 'src/main.js');
  assert.throws(() => guard('src/other.js'), /outside this task's assigned files/);
  assert.throws(() => createCopilotWritePathGuard([], true)('new.js'), /outside this task's assigned files/);
});

test('write tools are denied in Ask and read-only worker steps', () => {
  assert.equal(canCopilotWrite('create_file', 'ask', true), false);
  assert.equal(canCopilotWrite('patch_file', 'agent', false), false);
  assert.equal(canCopilotWrite('read_lines', 'agent', false), true);
  assert.equal(canCopilotWrite('create_file', 'agent', true), true);
});

test('numeric settings clamp to supported ranges and use explicit fallbacks', () => {
  assert.equal(clampCopilotInteger('12.9', 3, 200, 12), 12);
  assert.equal(clampCopilotInteger('-40', 3, 200, 12), 3);
  assert.equal(clampCopilotInteger('900', 3, 200, 12), 200);
  assert.equal(clampCopilotInteger('not a number', 3, 200, 12), 12);
});

test('task graph rejects unknown dependencies, duplicate IDs, and cycles', () => {
  const tasks = [
    { id: 'a', status: 'pending', dependsOn: ['missing'], files: ['../outside.js'] },
    { id: 'dup', status: 'pending', dependsOn: [] },
    { id: 'dup', status: 'pending', dependsOn: [] },
    { id: 'cycle-a', status: 'pending', dependsOn: ['cycle-b'] },
    { id: 'cycle-b', status: 'pending', dependsOn: ['cycle-a'] }
  ];
  const issues = inspectTaskGraph(tasks);
  assert.ok(issues.some((issue) => issue.taskId === 'a' && /Unknown dependency/.test(issue.reason)));
  assert.ok(issues.some((issue) => issue.taskId === 'a' && /Invalid target file path/.test(issue.reason)));
  assert.ok(issues.some((issue) => issue.taskId === 'dup' && /Duplicate task id/.test(issue.reason)));
  assert.ok(issues.some((issue) => issue.taskId === 'cycle-a' && /Dependency cycle/.test(issue.reason)));
  assert.ok(issues.some((issue) => issue.taskId === 'cycle-b' && /Dependency cycle/.test(issue.reason)));
});

test('ready tasks require successful prerequisites and failed prerequisites stay explicit', () => {
  const tasks = [
    { id: 'done', status: 'done', dependsOn: [] },
    { id: 'failed', status: 'failed', dependsOn: [] },
    { id: 'blocked', status: 'blocked', dependsOn: [] },
    { id: 'ready', status: 'pending', dependsOn: ['done'] },
    { id: 'waiting', status: 'pending', dependsOn: ['failed', 'blocked'] }
  ];
  assert.deepEqual(getReadyTaskIndexes(tasks), [3]);
  assert.deepEqual(getFailedTaskDependencies(tasks[4], tasks), ['failed', 'blocked']);
});

test('failed tasks are recoverable only while retry budget remains and they were not cancelled', () => {
  const tasks = [
    { id: 'retry', status: 'failed', attempts: 2 },
    { id: 'exhausted', status: 'failed', attempts: 4 },
    { id: 'cancelled', status: 'failed', attempts: 1, cancelled: true },
    { id: 'blocked', status: 'blocked', attempts: 1 },
    { id: 'done', status: 'done', attempts: 1 }
  ];
  assert.deepEqual(getRecoverableTaskIndexes(tasks), [0]);
  assert.deepEqual(getRecoverableTaskIndexes(tasks, 2), []);
});

test('blocked tasks reopen only after every unique dependency is done', () => {
  const tasks = [
    { id: 'finished', status: 'done' },
    { id: 'still-running', status: 'running' },
    { id: 'ready-again', status: 'blocked', dependsOn: ['finished'] },
    { id: 'still-blocked', status: 'blocked', dependsOn: ['finished', 'still-running'] },
    { id: 'unknown-dependency', status: 'blocked', dependsOn: ['missing'] },
    { id: 'no-dependencies', status: 'blocked', dependsOn: [] },
    { id: 'cancelled', status: 'blocked', cancelled: true, dependsOn: ['finished'] }
  ];
  assert.deepEqual(getUnblockedTaskIndexes(tasks), [2]);
});
