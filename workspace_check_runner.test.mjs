import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  MAX_OUTPUT_BYTES,
  createWorkspaceCheckServer,
  isAllowedScriptName,
  readProjectManifest,
  scriptMatchesCheck
} from './workspace_check_runner.mjs';

const npmCliPath = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');

test('runner script allowlist only accepts safe names in the requested check category', () => {
  assert.equal(isAllowedScriptName('test:unit'), true);
  assert.equal(isAllowedScriptName('test;whoami'), false);
  assert.equal(isAllowedScriptName('-test'), false);
  assert.equal(scriptMatchesCheck('typecheck:ci', 'typecheck'), true);
  assert.equal(scriptMatchesCheck('build', 'test'), false);
  assert.equal(scriptMatchesCheck('test:unit', 'unknown'), false);
});

test('manifest inspection rejects package.json symlinks and filters unsafe script names', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aurelia-check-manifest-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, 'package.json'), JSON.stringify({
    scripts: { test: 'node -e "process.exit(0)"', 'test;bad': 'echo bad', lint: 4 }
  }));
  const info = await readProjectManifest(root);
  assert.deepEqual(info.scriptNames, ['test']);
  assert.match(info.manifestHash, /^[a-f0-9]{64}$/);

  const bomRoot = await mkdtemp(path.join(os.tmpdir(), 'aurelia-check-bom-'));
  t.after(() => rm(bomRoot, { recursive: true, force: true }));
  await writeFile(path.join(bomRoot, 'package.json'), Buffer.concat([
    Buffer.from([0xef, 0xbb, 0xbf]),
    Buffer.from(JSON.stringify({ scripts: { build: 'node -e "process.exit(0)"' } }))
  ]));
  assert.deepEqual((await readProjectManifest(bomRoot)).scriptNames, ['build']);

  const linkedRoot = await mkdtemp(path.join(os.tmpdir(), 'aurelia-check-link-'));
  t.after(() => rm(linkedRoot, { recursive: true, force: true }));
  const outsideManifest = path.join(root, 'package.json');
  const linkPath = path.join(linkedRoot, 'package.json');
  try {
    await import('node:fs/promises').then(({ symlink }) => symlink(outsideManifest, linkPath));
  } catch (error) {
    if (['EPERM', 'EACCES', 'ENOTSUP'].includes(error.code)) return;
    throw error;
  }
  await assert.rejects(readProjectManifest(linkedRoot), /regular file, not a symlink/);
});

test('runner pairs by exact local origin and package fingerprint, then returns real npm result', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aurelia-check-run-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'nested'));
  await writeFile(path.join(root, 'package.json'), JSON.stringify({
    name: 'runner-fixture',
    scripts: {
      pretest: 'node -e "console.log(\'pretest should not run\')"',
      test: 'node -e "console.log(\'fixture test passed\')"',
      'test:output': 'node -e "process.stdout.write(\'x\'.repeat(50000))"'
    }
  }, null, 2));
  const runner = await createWorkspaceCheckServer({
    rootDir: root,
    origin: 'http://127.0.0.1:4173',
    token: 'test-token-'.padEnd(43, 'x'),
    port: 0,
    npmCliPath
  });
  t.after(() => runner.close());
  await new Promise((resolve) => runner.server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${runner.server.address().port}`;
  const headers = {
    Origin: runner.origin,
    Authorization: `Bearer ${runner.token}`
  };

  const infoResponse = await fetch(`${baseUrl}/api/info`, { headers });
  assert.equal(infoResponse.status, 200);
  const info = await infoResponse.json();
  assert.equal(info.rootName, path.basename(root));
  assert.deepEqual(info.scriptNames, ['pretest', 'test', 'test:output']);

  const wrongOrigin = await fetch(`${baseUrl}/api/info`, {
    headers: { ...headers, Origin: 'http://127.0.0.1:9999' }
  });
  assert.equal(wrongOrigin.status, 403);
  const wrongToken = await fetch(`${baseUrl}/api/info`, {
    headers: { Origin: runner.origin, Authorization: 'Bearer wrong' }
  });
  assert.equal(wrongToken.status, 401);

  const oversized = await fetch(`${baseUrl}/api/check`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ payload: 'x'.repeat(5000) })
  });
  assert.equal(oversized.status, 413);
  assert.deepEqual(await oversized.json(), { error: 'Request body is too large.' });

  const injection = await fetch(`${baseUrl}/api/check`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'test', scriptName: 'test;whoami', manifestHash: info.manifestHash })
  });
  assert.equal(injection.status, 400);

  const staleManifest = await fetch(`${baseUrl}/api/check`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'test', scriptName: 'test', manifestHash: '0'.repeat(64) })
  });
  assert.equal(staleManifest.status, 409);

  const runResponse = await fetch(`${baseUrl}/api/check`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'test', scriptName: 'test', manifestHash: info.manifestHash })
  });
  assert.equal(runResponse.status, 200);
  const result = await runResponse.json();
  assert.equal(result.ok, true);
  assert.equal(result.exitCode, 0);
  assert.match(result.output, /fixture test passed/);
  assert.doesNotMatch(result.output, /pretest should not run/);
  assert.ok(result.durationMs >= 0);

  const boundedResponse = await fetch(`${baseUrl}/api/check`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'test', scriptName: 'test:output', manifestHash: info.manifestHash })
  });
  const boundedResult = await boundedResponse.json();
  assert.equal(boundedResult.ok, true);
  assert.match(boundedResult.output, /\[output truncated\]$/);
  assert.ok(Buffer.byteLength(boundedResult.output) <= MAX_OUTPUT_BYTES + 32);
});

test('runner returns a nonzero exit code for a failing project check', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aurelia-check-fail-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, 'package.json'), JSON.stringify({
    scripts: { build: 'node -e "console.error(\'fixture build failed\'); process.exit(7)"' }
  }));
  const runner = await createWorkspaceCheckServer({
    rootDir: root,
    origin: 'http://127.0.0.1:4173',
    token: 'test-token-'.padEnd(43, 'x'),
    port: 0,
    npmCliPath
  });
  t.after(() => runner.close());
  await new Promise((resolve) => runner.server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${runner.server.address().port}`;
  const headers = {
    Origin: runner.origin,
    Authorization: `Bearer ${runner.token}`,
    'Content-Type': 'application/json'
  };
  const info = await (await fetch(`${baseUrl}/api/info`, { headers })).json();
  const response = await fetch(`${baseUrl}/api/check`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ kind: 'build', scriptName: 'build', manifestHash: info.manifestHash })
  });
  const result = await response.json();
  assert.equal(result.ok, false);
  assert.equal(result.exitCode, 7);
  assert.match(result.output, /fixture build failed/);
});
