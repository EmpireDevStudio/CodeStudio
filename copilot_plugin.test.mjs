import assert from 'node:assert/strict';
import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises';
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
  canCopilotTaskTransition,
  clampCopilotInteger,
  classifyCopilotProviderFailure,
  copilotLiveModuleSpecifier,
  COPILOT_MAX_PROJECT_TASKS,
  COPILOT_MAX_TASK_DEPENDENCIES,
  createCopilotWritePathGuard,
  ensureCopilotBlueprintTaskCoverage,
  encodeCopilotProjectGraph,
  encodeCopilotLiveModuleDataUrl,
  extractCopilotSseData,
  extractBlueprintFileSpecs,
  getFailedTaskDependencies,
  getRecoverableTaskIndexes,
  getReadyTaskIndexes,
  getUnassignedBlueprintFiles,
  getUnblockedTaskIndexes,
  hasCopilotTaskVerificationEvidence,
  hasCopilotBlockingWiringIssues,
  getCopilotFailedValidationChecks,
  getCopilotProjectPlanIssues,
  getCopilotTaskIdentityKey,
  getCopilotUnrunValidationChecks,
  hashCopilotFileContent,
  inspectTaskGraph,
  isWholeProjectRequest,
  normalizeCopilotMicroPlan,
  normalizeCopilotTask,
  normalizeCopilotPath,
  normalizeCopilotCheckpointEntry,
  normalizeCopilotCheckpointPaths,
  normalizeCopilotValidationResult,
  prepareCopilotResumeTasks,
  encodeCopilotTaskGraph,
  reopenCopilotTaskDependents,
  getCopilotActiveTaskDependents,
  resolveCopilotVfsPath,
  summarizeCopilotProjectProfile,
  splitMultiFileTasks,
  TASK_MAX_ATTEMPTS,
  validateCopilotTaskMutation
} = await import(pathToFileURL(modulePath).href);

test('normalizes workspace paths and rejects traversal and sensitive files', () => {
  assert.equal(normalizeCopilotPath('.\\src\\main.js'), 'src/main.js');
  assert.throws(() => normalizeCopilotPath('../outside.js'), /Parent-directory/);
  assert.throws(() => normalizeCopilotPath('C:\\outside.js'), /workspace-relative/);
  assert.throws(() => normalizeCopilotPath('config/.env.local'), /Sensitive file/);
});

test('checkpoint rollback entries normalize every file path before filesystem access', () => {
  assert.deepEqual(normalizeCopilotCheckpointEntry({ path: '.\\src\\main.js', prev: null }), {
    path: 'src/main.js',
    prev: null
  });
  assert.throws(() => normalizeCopilotCheckpointEntry({ path: '../outside.js', prev: null }), /Parent-directory/);
  assert.throws(() => normalizeCopilotCheckpointEntry({
    type: 'rename',
    oldPath: 'src/main.js',
    newPath: '.env.local'
  }), /Sensitive file/);
});

test('checkpoint fingerprint paths discard unsafe keys and deduplicate normalized paths', () => {
  assert.deepEqual(normalizeCopilotCheckpointPaths([
    './src/main.js',
    'src/main.js',
    '../outside.js',
    'config/.env.local'
  ]), {
    normalized: ['src/main.js'],
    invalidCount: 2
  });
});

test('project-run state is initialized before persisting its review ledger', async () => {
  const source = await readFile(new URL('./copilot_plugin.js', import.meta.url), 'utf8');
  const runTurnStart = source.indexOf('const runTurn = async');
  const runInitialization = source.indexOf('activeProjectRun = {', runTurnStart);
  const initialMemorySync = source.indexOf(
    'await updateProjectMemory({ goal, blueprint, tasks, review: activeProjectRun.review',
    runTurnStart
  );
  assert.ok(runTurnStart >= 0);
  assert.ok(runInitialization > runTurnStart);
  assert.ok(initialMemorySync > runInitialization);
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

test('sandbox module URLs preserve UTF-8 source and encode virtual import specifiers', () => {
  const source = 'export const label = "Aurelia — café";';
  const dataUrl = encodeCopilotLiveModuleDataUrl(source);
  assert.match(dataUrl, /^data:text\/javascript;base64,/);
  assert.equal(Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64').toString('utf8'), source);
  assert.equal(copilotLiveModuleSpecifier('src/util file.js'), 'aurelia-vfs:src%2Futil%20file.js');
});

test('sandbox module URLs reject source that exceeds the browser data-URL limit', () => {
  assert.throws(() => encodeCopilotLiveModuleDataUrl('x'.repeat(1_400_000)), /safe data-URL limit/);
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

test('task graph rejects dependency lists that cannot be persisted without truncation', () => {
  const dependencies = Array.from({ length: COPILOT_MAX_TASK_DEPENDENCIES + 1 }, (_, index) => `d${index}`);
  const tasks = [
    ...dependencies.map((id) => ({ id, status: 'pending', dependsOn: [] })),
    { id: 'target', status: 'pending', dependsOn: dependencies }
  ];
  assert.ok(inspectTaskGraph(tasks).some((issue) =>
    issue.taskId === 'target' && /persisted task limit/.test(issue.reason)
  ));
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

test('ready task scheduling checks repeated dependencies against completed task IDs', () => {
  const tasks = [
    { id: 1, status: 'done' },
    { id: 2, status: 'pending', dependsOn: [1, '1'] },
    { id: 'waiting', status: 'pending', dependsOn: ['unfinished'] }
  ];
  assert.deepEqual(getReadyTaskIndexes(tasks), [1]);
});

test('ready tasks are scheduled by explicit priority without destabilizing ties', () => {
  const tasks = [
    { id: 'later', status: 'pending', dependsOn: [], priority: 40 },
    { id: 'urgent', status: 'pending', dependsOn: [], priority: 90 },
    { id: 'same-priority', status: 'pending', dependsOn: [], priority: 90 }
  ];
  assert.deepEqual(getReadyTaskIndexes(tasks), [1, 2, 0]);
});

test('dynamic task mutations reject invalid graph edges and unsafe paths', () => {
  const current = [{ id: 'base', status: 'pending', files: ['src/base.js'], dependsOn: [] }];
  assert.ok(validateCopilotTaskMutation(current, {
    id: 'unknown-dep', files: ['src/new.js'], dependsOn: ['missing']
  }).some((issue) => /Unknown dependency/.test(issue)));
  assert.ok(validateCopilotTaskMutation(current, {
    id: 'unsafe', files: ['../outside.js'], dependsOn: []
  }).some((issue) => /Invalid target file path/.test(issue)));
  const cyclic = [...current, { id: 'child', status: 'pending', dependsOn: ['base'] }];
  assert.ok(validateCopilotTaskMutation(cyclic, {
    id: 'base', files: ['src/base.js'], dependsOn: ['child']
  }, 'base').some((issue) => /Dependency cycle/.test(issue)));
});

test('dynamic task mutations reject duplicate intent with equivalent file scope', () => {
  const existing = [{
    id: 'implementation',
    phase: 'Implementation',
    title: 'Build the entry point',
    files: ['.\\src\\main.js'],
    dependsOn: []
  }];
  const duplicate = {
    id: 'implementation-copy',
    phase: 'implementation',
    title: '  Build   the entry point ',
    files: ['src/main.js'],
    dependsOn: []
  };
  assert.equal(getCopilotTaskIdentityKey(existing[0]), getCopilotTaskIdentityKey(duplicate));
  assert.ok(validateCopilotTaskMutation(existing, duplicate).some((issue) => /Duplicate task intent/.test(issue)));
  assert.deepEqual(validateCopilotTaskMutation(existing, {
    ...duplicate,
    title: 'Add a focused entry-point test'
  }), []);
});

test('changing a task reopens all completed descendants and clears their verification evidence', () => {
  const tasks = [
    { id: 'a', status: 'pending', dependsOn: [] },
    { id: 'b', status: 'done', dependsOn: ['a'], verification: { status: 'pass' }, fileDigests: { 'b.js': 'old' } },
    { id: 'c', status: 'done', dependsOn: ['b'], verification: { status: 'pass' }, verifiedAt: 123 },
    { id: 'unrelated', status: 'done', dependsOn: [], verification: { status: 'pass' } }
  ];
  const updated = reopenCopilotTaskDependents(tasks, 'a');
  assert.deepEqual(updated.map((task) => task.status), ['pending', 'pending', 'pending', 'done']);
  assert.equal(updated[1].verification, undefined);
  assert.equal(updated[1].fileDigests, undefined);
  assert.equal(updated[2].verifiedAt, undefined);
  assert.equal(tasks[1].status, 'done');
});

test('active transitive dependents are identified before a prerequisite can be changed', () => {
  const tasks = [
    { id: 'base', status: 'done', dependsOn: [] },
    { id: 'child', status: 'running', dependsOn: ['base'] },
    { id: 'grandchild', status: 'verifying', dependsOn: ['child'] },
    { id: 'unrelated', status: 'running', dependsOn: [] }
  ];
  assert.deepEqual(getCopilotActiveTaskDependents(tasks, 'base'), ['child', 'grandchild']);
  assert.deepEqual(getCopilotActiveTaskDependents(tasks, 'missing'), []);
});

test('reopening dependents ignores missing or unknown changed task IDs', () => {
  const tasks = [
    { id: 'known', status: 'pending', dependsOn: [] },
    { id: 'orphan', status: 'done', dependsOn: ['missing'], verification: { status: 'pass' } }
  ];
  assert.deepEqual(reopenCopilotTaskDependents(tasks, null), tasks);
  assert.deepEqual(reopenCopilotTaskDependents(tasks, 'missing'), tasks);
});

test('normalized tasks carry adaptive stage, acceptance criteria, and review metadata', () => {
  const task = normalizeCopilotTask({ id: 'review', title: 'Review API contracts', phase: 'review', files: ['src/api.js'] });
  assert.equal(task.stage, 'review');
  assert.match(task.acceptanceCriteria, /src\/api.js/);
  assert.equal(task.reviewGate, true);
  assert.equal(task.priority, 50);
  assert.equal(normalizeCopilotTask({ id: 'file', files: ['src/file.js'], reviewGate: false }).reviewGate, true);
  assert.match(normalizeCopilotTask({ id: 'research', phase: 'research', files: ['src/file.js'] }).acceptanceCriteria, /without changing files/);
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

test('resumed exhausted tasks can terminate instead of remaining runnable forever', () => {
  const [resumed] = prepareCopilotResumeTasks([
    { id: 'interrupted', status: 'running', attempts: TASK_MAX_ATTEMPTS, dependsOn: [] }
  ]);
  assert.equal(resumed.status, 'pending');
  assert.equal(canCopilotTaskTransition('pending', 'failed'), true);
  assert.equal(canCopilotTaskTransition('done', 'failed'), false);
  assert.equal(canCopilotTaskTransition('failed', 'pending'), true);
  assert.equal(canCopilotTaskTransition('toString', 'pending'), false);
});

test('blocked tasks reopen only after every unique dependency is done', () => {
  const tasks = [
    { id: 'finished', status: 'done' },
    { id: 'still-running', status: 'running' },
    { id: 'ready-again', status: 'blocked', dependsOn: ['finished'] },
    { id: 'still-blocked', status: 'blocked', dependsOn: ['finished', 'still-running'] },
    { id: 'unknown-dependency', status: 'blocked', dependsOn: ['missing'] },
    { id: 'no-dependencies', status: 'blocked', dependsOn: [] },
    { id: 'cancelled', status: 'blocked', cancelled: true, dependsOn: ['finished'] },
    { id: 'duplicate', status: 'done' },
    { id: 'duplicate', status: 'done' },
    { id: 'ambiguous-dependency', status: 'blocked', dependsOn: ['duplicate'] }
  ];
  assert.deepEqual(getUnblockedTaskIndexes(tasks), [2]);
});

test('whole-project planning detects explicit multi-file build requests', () => {
  assert.equal(isWholeProjectRequest('Build the entire project from scratch'), true);
  assert.equal(isWholeProjectRequest('Create a complete web application'), true);
  assert.equal(isWholeProjectRequest('Create a new project for tracking inventory'), true);
  assert.equal(isWholeProjectRequest('Fix one typo in app.js'), false);
  assert.equal(isWholeProjectRequest('Run end-to-end tests for the existing app'), false);
});

test('micro-plans stay bounded and require an implementation step for build tasks', () => {
  assert.deepEqual(normalizeCopilotMicroPlan([{ phase: 'research', action: 'Inspect imports' }]), []);
  const plan = normalizeCopilotMicroPlan([
    { phase: 'research', action: 'Inspect imports' },
    { phase: 'develop', action: 'Implement the assigned file' },
    { phase: 'verify', action: 'Check syntax' },
    { phase: 'review', action: 'Review edge cases' },
    { phase: 'develop', action: 'Unexpected fifth step' }
  ]);
  assert.equal(plan.length, 4);
  assert.ok(plan.some((step) => ['develop', 'work'].includes(step.phase)));
  assert.deepEqual(
    normalizeCopilotMicroPlan([{ phase: 'research', action: 'Inspect' }, { phase: 'verify', action: 'Check' }], 4, false)
      .map((step) => step.phase),
    ['research', 'verify']
  );
});

test('preview virtual files resolve nested relative, rooted, and unique suffix paths', () => {
  const assets = {
    'src/pages/data/settings.json': '{"theme":"dark"}',
    'public/data.json': '{"ok":true}',
    'src/icons/unique.svg': '<svg></svg>',
    'one/shared.json': '{}',
    'two/shared.json': '{}'
  };
  const makeGeneratedResolver = new Function(
    'assets',
    'entry',
    `return (${resolveCopilotVfsPath.toString()}).bind(null, assets, entry);`
  );
  assert.deepEqual(makeGeneratedResolver(assets, 'src/pages/index.html')('./data/settings.json'), {
    path: 'src/pages/data/settings.json'
  });
  assert.deepEqual(resolveCopilotVfsPath(assets, 'src/pages/index.html', './data/settings.json?cache=1'), {
    path: 'src/pages/data/settings.json'
  });
  assert.deepEqual(resolveCopilotVfsPath(assets, 'src/pages/index.html', '/public/data.json'), {
    path: 'public/data.json'
  });
  assert.deepEqual(resolveCopilotVfsPath(assets, 'index.html', 'unique.svg'), { path: 'src/icons/unique.svg' });
  assert.deepEqual(resolveCopilotVfsPath(assets, 'index.html', 'shared.json'), { error: 'ambiguous' });
  assert.deepEqual(resolveCopilotVfsPath(assets, 'index.html', 'missing.json'), { error: 'missing' });
});

test('heuristic wiring advisories do not masquerade as confirmed completion blockers', () => {
  assert.equal(hasCopilotBlockingWiringIssues({ circularImports: ['a.js -> b.js'], orphanedFiles: ['unused.css'] }), false);
  assert.equal(hasCopilotBlockingWiringIssues({ missingFiles: [{ from: 'main.js', target: 'missing.js' }] }), true);
});

test('project profile discovers language, scripts, package managers, and test tools without commands', () => {
  const packageJson = JSON.stringify({
    scripts: { test: 'vitest run', 'typecheck': 'tsc --noEmit', build: 'vite build' },
    dependencies: { react: '^19.0.0', vite: '^6.0.0' },
    devDependencies: { vitest: '^3.0.0' }
  });
  const profile = summarizeCopilotProjectProfile({
    'package.json': packageJson,
    'pnpm-lock.yaml': '',
    'src/App.tsx': '',
    'src/App.test.tsx': '',
    'src/main.css': ''
  });
  assert.ok(profile.languages.some((language) => language.extension === 'tsx'));
  assert.ok(profile.frameworks.includes('react'));
  assert.deepEqual(profile.scripts, ['test', 'typecheck', 'build']);
  assert.deepEqual(profile.packageManagers, ['pnpm']);
  assert.ok(profile.testTools.includes('vitest'));
  assert.equal(profile.testFileCount, 1);
  assert.ok(profile.unvalidatedLanguages.includes('tsx'));

  const entryProfile = summarizeCopilotProjectProfile([
    ['package.json', packageJson],
    ['src/App.tsx', ''],
    ['src/App.test.tsx', '']
  ]);
  assert.ok(entryProfile.languages.some((language) => language.extension === 'tsx'));
  assert.deepEqual(entryProfile.scripts, ['test', 'typecheck', 'build']);
  assert.equal(entryProfile.testFileCount, 1);
});

test('resume reopens changed tasks and their dependents while retaining retry budgets', () => {
  const tasks = [
    { id: 'a', status: 'done', files: ['src/a.js'], dependsOn: [], fileDigests: { 'src/a.js': hashCopilotFileContent('new') }, attempts: 1 },
    { id: 'b', status: 'done', files: ['src/b.js'], dependsOn: ['a'], fileDigests: { 'src/b.js': hashCopilotFileContent('b') }, attempts: 2 },
    { id: 'c', status: 'failed', files: ['src/c.js'], dependsOn: [], attempts: 2, failureHistory: ['first failure'] },
    { id: 'd', status: 'failed', files: ['src/d.js'], dependsOn: [], attempts: 4 },
    { id: 'e', status: 'done', files: ['src/e.js'], dependsOn: [], fileDigests: { 'src/e.js': null }, attempts: 1 }
  ];
  const resumed = prepareCopilotResumeTasks(tasks, {
    'src/a.js': hashCopilotFileContent('old'),
    'src/b.js': hashCopilotFileContent('b'),
    'src/e.js': null
  });
  assert.deepEqual(resumed.map((task) => task.status), ['pending', 'pending', 'pending', 'failed', 'pending']);
  assert.equal(resumed[2].attempts, 2);
  assert.equal(resumed[2].failureHistory[0], 'first failure');
});

test('resume refuses completed tasks without verification evidence', () => {
  const tasks = [
    { id: 'verified', status: 'done', files: ['src/verified.js'], dependsOn: [], fileDigests: { 'src/verified.js': hashCopilotFileContent('same') }, verification: { status: 'pass', checks: ['reviewer-approval'] } },
    { id: 'unverified', status: 'done', files: ['src/unverified.js'], dependsOn: [], fileDigests: { 'src/unverified.js': hashCopilotFileContent('same') } }
  ];
  const resumed = prepareCopilotResumeTasks(tasks, {
    'src/verified.js': hashCopilotFileContent('same'),
    'src/unverified.js': hashCopilotFileContent('same')
  });
  assert.deepEqual(resumed.map((task) => task.status), ['done', 'pending']);
});

test('review-gated tasks require recorded reviewer evidence to stay complete', () => {
  assert.equal(hasCopilotTaskVerificationEvidence({
    reviewGate: true,
    verification: { status: 'pass', checks: ['syntax', 'reviewer-approval'] }
  }), true);
  assert.equal(hasCopilotTaskVerificationEvidence({
    reviewGate: true,
    verification: { status: 'pass', checks: ['syntax'] }
  }), false);
  assert.equal(hasCopilotTaskVerificationEvidence({
    reviewGate: true,
    verification: { status: 'pass', checks: ['review-not-needed'] }
  }), true);
});

test('SSE extraction preserves complete events and flushes an unterminated final data line', () => {
  const partial = extractCopilotSseData('data: {"choices":[{"delta":{"content":"hi"}}]}');
  assert.deepEqual(partial.data, []);
  assert.equal(partial.remainder, 'data: {"choices":[{"delta":{"content":"hi"}}]}');

  const final = extractCopilotSseData(partial.remainder, true);
  assert.deepEqual(final, {
    data: ['{"choices":[{"delta":{"content":"hi"}}]}'],
    remainder: ''
  });
  assert.deepEqual(extractCopilotSseData('data: [DONE]\n'), { data: [], remainder: '' });
});

test('provider failures keep network, quota, timeout, auth, and config errors distinct', () => {
  assert.equal(classifyCopilotProviderFailure({ status: 429 }).category, 'rate_limit');
  assert.equal(classifyCopilotProviderFailure({ message: 'Failed to fetch', retryable: true }).category, 'network');
  assert.equal(classifyCopilotProviderFailure({ message: 'Timeout', retryable: true }).category, 'timeout');
  assert.equal(classifyCopilotProviderFailure({ status: 401 }).category, 'authentication');
  assert.deepEqual(classifyCopilotProviderFailure({ status: 500 }), {
    category: 'provider_unavailable',
    retryable: true,
    cooldown: true
  });
  assert.deepEqual(classifyCopilotProviderFailure({ status: 503, retryable: false }).retryable, true);
  assert.equal(classifyCopilotProviderFailure({ status: 400 }).retryable, false);
  assert.deepEqual(getCopilotFailedValidationChecks([
    { taskId: 't1', check: 'test', status: 'fail' },
    { taskId: 't1', check: 'test', status: 'pass' },
    { taskId: 't2', check: 'build', status: 'fail' },
    { taskId: 't3', check: 'lint', status: 'unavailable' }
  ]).map((run) => run.taskId), ['t2']);
  assert.deepEqual(getCopilotUnrunValidationChecks(['test', 'lint', 'build'], [
    { check: 'test', status: 'pass' },
    { check: 'lint', status: 'unavailable' }
  ]), ['lint', 'build']);
});

test('workspace check results preserve pass/fail status and bound returned details', () => {
  const pass = normalizeCopilotValidationResult(
    { ok: true, exitCode: 0, durationMs: 125, output: 'passed' },
    { check: 'test', scriptName: 'test' }
  );
  assert.equal(pass.status, 'pass');
  assert.equal(pass.exitCode, 0);
  assert.equal(pass.output, 'passed');
  assert.equal(normalizeCopilotValidationResult({ ok: true }).exitCode, null);

  const fail = normalizeCopilotValidationResult(
    { ok: false, exitCode: 1, durationMs: 999999, output: 'x'.repeat(2000) },
    { check: 'build', scriptName: 'build' }
  );
  assert.equal(fail.status, 'fail');
  assert.equal(fail.durationMs, 120000);
  assert.equal(fail.output.length, 1800);
  assert.throws(() => normalizeCopilotValidationResult({ ok: 'true' }), /must return/);
});

test('blueprint file coverage extracts safe file specs and finds unassigned paths', () => {
  const blueprint = [
    '## File List',
    '- `index.html` — application shell',
    '- `src/main.js` — app entry',
    '- `src/state.js` — state module',
    '## Interfaces',
    '- `should-not-include.js`'
  ].join('\n');
  const specs = extractBlueprintFileSpecs(blueprint);
  assert.deepEqual(specs.map((spec) => spec.path), ['index.html', 'src/main.js', 'src/state.js']);
  assert.deepEqual(getUnassignedBlueprintFiles(specs, [{ id: 'shell', files: ['index.html'] }]).map((spec) => spec.path), [
    'src/main.js',
    'src/state.js'
  ]);
});

test('blueprint coverage creates one scoped task per unassigned planned file', () => {
  const blueprint = ['## File List', '- `index.html` — shell', '- `src/main.js` — entry', '- `src/state.js` — state'].join('\n');
  const result = ensureCopilotBlueprintTaskCoverage(blueprint, [
    { id: 'shell', phase: 'skeleton', title: 'Build shell', files: ['index.html'], dependsOn: [], status: 'pending' }
  ]);
  assert.equal(result.added, 2);
  assert.deepEqual(result.tasks.slice(1).map((task) => [task.files, task.dependsOn]), [
    [['src/main.js'], ['shell']],
    [['src/state.js'], ['shell']]
  ]);
  assert.ok(result.tasks.every((task) => task.files.length <= 1));
});

test('whole-project plan quality requires inventory coverage, unique owners, scopes, and a valid graph', () => {
  const blueprint = ['## File List', '- `index.html` — shell', '- `src/main.js` — entry'].join('\n');
  assert.deepEqual(getCopilotProjectPlanIssues(blueprint, [
    { id: 'shell', files: ['index.html'], dependsOn: [] },
    { id: 'entry', files: ['src/main.js'], dependsOn: ['shell'] }
  ]), []);
  assert.deepEqual(getCopilotProjectPlanIssues(blueprint, [
    { id: 'all', files: ['index.html', 'src/main.js'], dependsOn: [] }
  ]), []);

  const issues = getCopilotProjectPlanIssues(blueprint, [
    { id: 'shell', files: ['index.html'], dependsOn: ['missing'] },
    { id: 'duplicate', files: ['index.html'], dependsOn: [] },
    { id: 'broad', files: [], dependsOn: [] }
  ]);
  assert.ok(issues.some((issue) => /exactly one file/.test(issue)));
  assert.ok(issues.some((issue) => /multiple task owners/.test(issue)));
  assert.ok(issues.some((issue) => /Task graph is invalid/.test(issue)));
  assert.ok(getCopilotProjectPlanIssues('', []).some((issue) => /no parseable project file inventory/.test(issue)));
  const oversized = Array.from({ length: COPILOT_MAX_PROJECT_TASKS + 1 }, (_, index) => ({
    id: `task-${index}`,
    files: [],
    dependsOn: []
  }));
  assert.ok(getCopilotProjectPlanIssues('', oversized).some((issue) => /checkpoint limit/.test(issue)));
});

test('multi-file tasks become serial single-file tasks with dependencies remapped', () => {
  const tasks = splitMultiFileTasks([
    { id: 'base', title: 'Build base', files: ['src/a.js', 'src/b.js'], dependsOn: [] },
    { id: 'ui', title: 'Build UI', files: ['src/ui.js'], dependsOn: ['base'] }
  ]);
  assert.deepEqual(tasks.map((task) => [task.id, task.files, task.dependsOn]), [
    ['base__file_1', ['src/a.js'], []],
    ['base__file_2', ['src/b.js'], ['base__file_1']],
    ['ui', ['src/ui.js'], ['base__file_2']]
  ]);
  const collision = splitMultiFileTasks([
    { id: 'base', files: ['src/a.js', 'src/b.js'], dependsOn: [] },
    { id: 'base__file_1', files: ['src/other.js'], dependsOn: [] }
  ]);
  assert.equal(new Set(collision.map((task) => task.id)).size, collision.length);
});

test('private project graph encodes bounded, sensitive-path-free indexed edges', () => {
  const graph = encodeCopilotProjectGraph(
    ['src/main.js', 'src/view.js', 'src/main.js', '../outside.js', '.env'],
    [['src/main.js', 'src/view.js'], ['src/main.js', 'src/view.js'], ['src/view.js', 'unknown.js']],
    10,
    10
  );
  assert.deepEqual(graph, {
    format: 'aurelia-graph-v1',
    nodes: ['src/main.js', 'src/view.js'],
    edges: [[0, 1]],
    truncated: false
  });
});

test('private task graph records stage, state, priority, and directed dependencies within bounds', () => {
  const graph = encodeCopilotTaskGraph([
    { id: 'plan', phase: 'research', status: 'done', priority: 80, dependsOn: [] },
    { id: 'build', phase: 'module', status: 'pending', priority: 60, dependsOn: ['plan'] },
    { id: 'review', phase: 'review', status: 'pending', dependsOn: ['build'] }
  ], 2, 1);
  assert.deepEqual(graph, {
    format: 'aurelia-task-graph-v1',
    nodes: [
      { id: 'plan', stage: 'discovery', status: 'done', priority: 80, reviewGate: false, reviewStatus: 'not_required' },
      { id: 'build', stage: 'implementation', status: 'pending', priority: 60, reviewGate: false, reviewStatus: 'not_required' }
    ],
    edges: [[0, 1]],
    truncated: true
  });
});
