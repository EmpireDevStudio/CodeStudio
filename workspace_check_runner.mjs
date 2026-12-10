import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { realpath, readFile, lstat, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const RUNNER_VERSION = 1;
export const MAX_OUTPUT_BYTES = 32 * 1024;
export const MAX_MANIFEST_BYTES = 1024 * 1024;
export const MAX_TIMEOUT_MS = 120_000;

const CHECK_ALIASES = Object.freeze({
  test: ['test', 'test:unit'],
  lint: ['lint'],
  typecheck: ['typecheck', 'type-check'],
  build: ['build']
});
const SCRIPT_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9:_-]{0,63}$/;
const MAX_REQUEST_BYTES = 4096;

export const isAllowedScriptName = (name) =>
  typeof name === 'string' && SCRIPT_NAME_PATTERN.test(name);

export const scriptMatchesCheck = (scriptName, kind) =>
  isAllowedScriptName(scriptName) &&
  Object.hasOwn(CHECK_ALIASES, kind) &&
  CHECK_ALIASES[kind].some((alias) => scriptName === alias || scriptName.startsWith(`${alias}:`));

export const readProjectManifest = async (rootDir) => {
  const manifestPath = path.join(rootDir, 'package.json');
  const manifestStat = await lstat(manifestPath);
  if (!manifestStat.isFile()) throw new Error('Project package.json must be a regular file, not a symlink.');
  if (manifestStat.size > MAX_MANIFEST_BYTES) throw new Error('Project package.json exceeds the 1 MB limit.');
  const sourceBytes = await readFile(manifestPath);
  const source = sourceBytes.toString('utf8');
  const jsonSource = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source;
  const manifest = JSON.parse(jsonSource);
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error('Project package.json must contain a JSON object.');
  }
  const scripts = manifest.scripts && typeof manifest.scripts === 'object' && !Array.isArray(manifest.scripts)
    ? manifest.scripts
    : {};
  const scriptNames = Object.keys(scripts).filter((name) =>
    isAllowedScriptName(name) && typeof scripts[name] === 'string'
  );
  return {
    manifest,
    manifestHash: createHash('sha256').update(sourceBytes).digest('hex'),
    scriptNames
  };
};

const sendJson = (res, status, body) => {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(payload);
};

const safeEqual = (left, right) => {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  return a.length === b.length && timingSafeEqual(a, b);
};

const readJsonBody = (req) => new Promise((resolve, reject) => {
  let bytes = 0;
  let settled = false;
  const chunks = [];
  const rejectOnce = (error) => {
    if (settled) return;
    settled = true;
    reject(error);
  };
  req.on('data', (chunk) => {
    if (settled) return;
    bytes += chunk.length;
    if (bytes > MAX_REQUEST_BYTES) {
      rejectOnce(Object.assign(new Error('Request body is too large.'), { status: 413 }));
      return;
    }
    chunks.push(chunk);
  });
  req.on('end', () => {
    if (settled) return;
    try {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      settled = true;
      resolve(body);
    } catch {
      rejectOnce(Object.assign(new Error('Request body must be valid JSON.'), { status: 400 }));
    }
  });
  req.on('error', rejectOnce);
});

const killProcessTree = (child) => {
  if (!child.pid || child.killed) return;
  if (process.platform === 'win32') {
    const killer = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], {
      windowsHide: true,
      stdio: 'ignore'
    });
    killer.on('error', () => child.kill('SIGKILL'));
    return;
  }
  try {
    process.kill(-child.pid, 'SIGTERM');
    setTimeout(() => {
      try { process.kill(-child.pid, 'SIGKILL'); } catch { /* process already exited */ }
    }, 1500).unref();
  } catch {
    child.kill('SIGKILL');
  }
};

const executeNpmScript = ({ rootDir, npmCliPath, scriptName, timeoutMs, onStart }) =>
  new Promise((resolve) => {
    const startedAt = Date.now();
    let outputBytes = 0;
    let output = '';
    let truncated = false;
    let timedOut = false;
    let settled = false;
    let timer = null;
    const appendOutput = (chunk) => {
      const bytes = Buffer.from(chunk);
      const remaining = MAX_OUTPUT_BYTES - outputBytes;
      if (remaining > 0) output += bytes.subarray(0, remaining).toString('utf8');
      if (bytes.length > remaining) truncated = true;
      outputBytes += Math.min(bytes.length, Math.max(remaining, 0));
    };
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const suffix = truncated ? '\n[output truncated]' : '';
      resolve({
        ...result,
        output: `${output}${suffix}`,
        durationMs: Date.now() - startedAt
      });
    };

    let child;
    try {
      child = spawn(process.execPath, [npmCliPath, '--ignore-scripts', 'run', scriptName], {
        cwd: rootDir,
        env: process.env,
        shell: false,
        windowsHide: true,
        detached: process.platform !== 'win32',
        stdio: ['ignore', 'pipe', 'pipe']
      });
      onStart?.(child);
      child.stdout.on('data', appendOutput);
      child.stderr.on('data', appendOutput);
      child.on('error', (error) => finish({
        ok: false,
        exitCode: null,
        output: `Could not start npm: ${error.message}`
      }));
      child.on('close', (code, signal) => finish({
        ok: !timedOut && code === 0,
        exitCode: Number.isInteger(code) ? code : null,
        signal,
        timedOut
      }));
    } catch (error) {
      finish({ ok: false, exitCode: null, output: `Could not start npm: ${error.message}` });
      return;
    }

    timer = setTimeout(() => {
      timedOut = true;
      appendOutput(Buffer.from(`\nCheck exceeded the ${timeoutMs} ms time limit; stopping the process tree.`));
      killProcessTree(child);
    }, timeoutMs);
  });

export const createWorkspaceCheckServer = async ({
  rootDir,
  origin,
  token = randomBytes(32).toString('base64url'),
  port = 49173,
  npmCliPath = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js')
}) => {
  if (typeof origin !== 'string' || !/^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/.test(origin)) {
    throw new Error('Provide the exact local app origin, for example http://127.0.0.1:4173.');
  }
  if (typeof token !== 'string' || token.length < 32 || token.length > 128) {
    throw new Error('Runner token must be between 32 and 128 characters.');
  }

  const resolvedRoot = await realpath(rootDir);
  const rootStat = await lstat(resolvedRoot);
  if (!rootStat.isDirectory()) throw new Error('Workspace root must be a directory.');
  const resolvedNpmCliPath = path.resolve(npmCliPath);
  await access(resolvedNpmCliPath);
  await readProjectManifest(resolvedRoot);
  const activeRuns = new Set();
  let stopping = false;

  const server = createServer(async (req, res) => {
    const requestOrigin = req.headers.origin;
    const address = req.socket.remoteAddress || '';
    const localPeer = address === '127.0.0.1' || address === '::ffff:127.0.0.1';
    const expectedHost = `127.0.0.1:${server.address()?.port}`;
    if (!localPeer || req.headers.host !== expectedHost) {
      sendJson(res, 403, { error: 'Local requests only.' });
      return;
    }
    if (requestOrigin !== origin) {
      sendJson(res, 403, { error: 'This app origin is not paired with the runner.' });
      return;
    }

    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }
    if (!safeEqual(req.headers.authorization || '', `Bearer ${token}`)) {
      sendJson(res, 401, { error: 'Runner pairing token is missing or invalid.' });
      return;
    }

    const route = new URL(req.url || '/', `http://${expectedHost}`).pathname;
    if (req.method === 'GET' && route === '/api/info') {
      try {
        const info = await readProjectManifest(resolvedRoot);
        sendJson(res, 200, {
          version: RUNNER_VERSION,
          rootName: path.basename(resolvedRoot),
          manifestHash: info.manifestHash,
          scriptNames: info.scriptNames
        });
      } catch (error) {
        sendJson(res, 400, { error: `Cannot inspect root package.json (${error.code || 'invalid manifest'}).` });
      }
      return;
    }
    if (req.method !== 'POST' || route !== '/api/check') {
      sendJson(res, 404, { error: 'Unknown runner endpoint.' });
      return;
    }

    let body;
    try {
      body = await readJsonBody(req);
    } catch (error) {
      if (!res.destroyed) sendJson(res, error.status || 400, { error: error.message });
      return;
    }
    if (!body || typeof body !== 'object' || Array.isArray(body) ||
        !scriptMatchesCheck(body.scriptName, body.kind)) {
      sendJson(res, 400, { error: 'Only discovered test, lint, typecheck, and build scripts may run.' });
      return;
    }
    if (typeof body.manifestHash !== 'string') {
      sendJson(res, 400, { error: 'A package.json fingerprint is required.' });
      return;
    }
    if (activeRuns.size) {
      sendJson(res, 409, { error: 'A workspace check is already running.' });
      return;
    }

    let manifestInfo;
    try {
      manifestInfo = await readProjectManifest(resolvedRoot);
    } catch (error) {
      sendJson(res, 400, { error: `Cannot inspect root package.json (${error.code || 'invalid manifest'}).` });
      return;
    }
    if (!safeEqual(body.manifestHash, manifestInfo.manifestHash)) {
      sendJson(res, 409, { error: 'package.json changed after the workspace was paired. Reconnect and review the current script.' });
      return;
    }
    if (!manifestInfo.scriptNames.includes(body.scriptName)) {
      sendJson(res, 400, { error: `Script "${body.scriptName}" is not present in the current package.json.` });
      return;
    }

    const controller = { child: null };
    activeRuns.add(controller);
    const cancelOnDisconnect = () => {
      if (!res.writableEnded && controller.child) killProcessTree(controller.child);
    };
    res.on('close', cancelOnDisconnect);
    const result = await executeNpmScript({
      rootDir: resolvedRoot,
      npmCliPath: resolvedNpmCliPath,
      scriptName: body.scriptName,
      timeoutMs: MAX_TIMEOUT_MS,
      onStart: (child) => { controller.child = child; }
    });
    activeRuns.delete(controller);
    res.off('close', cancelOnDisconnect);
    if (!res.destroyed) sendJson(res, 200, result);
  });

  server.on('close', () => {
    stopping = true;
    for (const run of activeRuns) if (run.child) killProcessTree(run.child);
  });

  return {
    server,
    rootDir: resolvedRoot,
    origin,
    token,
    port,
    close: () => new Promise((resolve, reject) => {
      if (stopping || !server.listening) return resolve();
      for (const run of activeRuns) if (run.child) killProcessTree(run.child);
      server.close((error) => error ? reject(error) : resolve());
    })
  };
};

const parseArgs = (args) => {
  const options = {};
  for (let index = 0; index < args.length; index++) {
    const key = args[index];
    if (!['--root', '--origin', '--port', '--npm-cli'].includes(key) || !args[index + 1]) {
      throw new Error(`Unknown or incomplete option: ${key}`);
    }
    options[key.slice(2)] = args[++index];
  }
  if (!options.root || !options.origin) {
    throw new Error('Usage: node workspace_check_runner.mjs --root <project-folder> --origin <editor-origin> [--port 49173]');
  }
  const port = options.port === undefined ? 49173 : Number(options.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('--port must be an integer from 1 to 65535.');
  return { ...options, port };
};

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  try {
    const options = parseArgs(process.argv.slice(2));
    const runner = await createWorkspaceCheckServer({
      rootDir: options.root,
      origin: options.origin,
      port: options.port,
      npmCliPath: options['npm-cli'] || undefined
    });
    runner.server.listen(runner.port, '127.0.0.1', () => {
      console.log(`Workspace check runner v${RUNNER_VERSION} listening on http://127.0.0.1:${runner.server.address().port}`);
      console.log(`Workspace: ${path.basename(runner.rootDir)}`);
      console.log(`Allowed app origin: ${runner.origin}`);
      console.log(`Pairing token: ${runner.token}`);
      console.log('Project scripts can execute code and access this user account. Keep this terminal local; press Ctrl+C to stop.');
    });
    const shutdown = () => runner.close().finally(() => process.exit(0));
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  } catch (error) {
    console.error(`Workspace check runner failed: ${error.message}`);
    process.exitCode = 1;
  }
}
