/**
 * Aurelia Code — Unified Copilot Agent & Live Debugger (v11.1.0)
 * ---------------------------------------------------------------------------
 * GitHub-Copilot-class architecture on a deterministic-first engineering core:
 *   1. Live Repo Map & Dependency Graph (Imports, Exports, Symbols, DOM IDs, CSS Tokens)
 *   2. Formal Architectural Blueprint & Interface Contract before code generation
 *   3. Capability-Routed AI Pool (fast / coder / reasoning / vision / long-context tiers)
 *   4. True Multi-Turn Conversations + Native Tool-Calling Loop (OpenAI tool_calls,
 *      Gemini functionCall/functionResponse) with staged native edits and tag fallback
 *   5. Persistent Notice Board (DECISION/CONTRACT/WARNING/DISCOVERY/BUG_FIX session memory)
 *   6. Task List State Machine (pending→running→verifying→done|failed|blocked) + Working Set
 *   7. Delta Context Packing (full context on Turn 1, deltas afterwards — token & 429 resilient)
 *   8. Whole-File & Surgical Snippet Engine (3-tier patch + stitcher) + Read-Before-Edit
 *   9. Live-Tab Testing & Self-Healing Debugger with per-error circuit breakers
 *  10. Multi-Session Chat (Agent, Plan, Edit, Ask) + Prompt Queue + Ghost/NES + Ctrl+K
 *  11. Stacked Keep/Undo Dock + Auto Keep + Full-Telemetry Debugger (tier/tool/token-savings)
 *
 * V9.1 upgrades retained: #2 validation adapters, #3 project profile,
 * #4 resumable work, #5 stable workspace identity, #6 provider health.
 * V10 reliability refinements: classifier-driven retries/cooldowns, verified
 * validation results, stale-checkpoint revalidation, and honest per-check status.
 * V11 project-scale refinements: validate whole-project plans, index staged
 * edits, and prioritize task dependencies, matching tests, and project config.
 * API Version: 1 | Full Permissions Granted Automatically
 */

export const isSensitiveCopilotPath = (path = '') =>
  /(?:^|\/)(?:\.env(?:\.[^/]+)?|[^/]*secret[^/]*|[^/]*\.pem|[^/]*\.key)$/i.test(String(path).replace(/\\/g, '/'));

export const normalizeCopilotPath = (input) => {
  const raw = String(input ?? '').trim().replace(/\\/g, '/');
  if (!raw || raw.startsWith('/') || /^[a-z]:/i.test(raw) || raw.includes('\0')) {
    throw new Error('Use a non-empty workspace-relative path.');
  }
  const parts = [];
  for (const part of raw.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') throw new Error('Parent-directory paths are not allowed.');
    parts.push(part);
  }
  const path = parts.join('/');
  if (!path) throw new Error('Use a non-empty workspace-relative path.');
  if (isSensitiveCopilotPath(path)) throw new Error(`Sensitive file access is blocked: ${path}`);
  return path;
};

export const normalizeCopilotCheckpointEntry = (entry = {}) =>
  entry?.type === 'rename'
    ? { ...entry, oldPath: normalizeCopilotPath(entry.oldPath), newPath: normalizeCopilotPath(entry.newPath) }
    : { ...entry, path: normalizeCopilotPath(entry.path) };

export const normalizeCopilotCheckpointPaths = (paths = []) => {
  const normalized = [];
  const seen = new Set();
  let invalidCount = 0;
  for (const candidate of Array.isArray(paths) ? paths : []) {
    try {
      const path = normalizeCopilotPath(candidate);
      if (!seen.has(path)) {
        seen.add(path);
        normalized.push(path);
      }
    } catch {
      invalidCount++;
    }
  }
  return { normalized, invalidCount };
};

export const createCopilotWritePathGuard = (targetFiles = [], strict = false) => {
  const targets = new Set((Array.isArray(targetFiles) ? targetFiles : []).filter(Boolean).map(normalizeCopilotPath));
  return (input) => {
    const path = normalizeCopilotPath(input);
    if (strict && !targets.has(path)) {
      throw new Error(`Write blocked: ${path} is outside this task's assigned files.`);
    }
    return path;
  };
};

const COPILOT_WRITE_TOOLS = new Set(['create_file', 'patch_file', 'rename_path', 'delete_path']);
export const canCopilotWrite = (tool, mode, allowWrites = true) =>
  !COPILOT_WRITE_TOOLS.has(tool) || (mode !== 'ask' && allowWrites);

export const clampCopilotInteger = (value, min, max, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, Math.trunc(parsed))) : fallback;
};

export const copilotLiveModuleSpecifier = (path) => `aurelia-vfs:${encodeURIComponent(String(path))}`;

export const encodeCopilotLiveModuleDataUrl = (source) => {
  const bytes = new TextEncoder().encode(String(source ?? ''));
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  const url = `data:text/javascript;base64,${btoa(binary)}`;
  if (url.length > 1800000) throw new Error('Live preview module exceeds the safe data-URL limit.');
  return url;
};

export const inspectTaskGraph = (tasks = []) => {
  const list = Array.isArray(tasks) ? tasks : [];
  const indicesById = new Map();
  for (let index = 0; index < list.length; index++) {
    const id = String(list[index]?.id ?? '').trim();
    if (!id) continue;
    if (!indicesById.has(id)) indicesById.set(id, []);
    indicesById.get(id).push(index);
  }

  const issues = [];
  const issueKeys = new Set();
  const addIssue = (index, reason) => {
    const key = `${index}:${reason}`;
    if (issueKeys.has(key)) return;
    issueKeys.add(key);
    issues.push({ index, taskId: String(list[index]?.id ?? ''), reason });
  };

  for (let index = 0; index < list.length; index++) {
    const task = list[index];
    const id = String(task?.id ?? '').trim();
    if (!id) addIssue(index, 'Task id is missing.');
    else if (indicesById.get(id).length > 1) addIssue(index, `Duplicate task id "${id}".`);
    const dependencies = Array.isArray(task?.dependsOn) ? task.dependsOn.map(String) : [];
    if (dependencies.length > COPILOT_MAX_TASK_DEPENDENCIES) {
      addIssue(index, `Task has ${dependencies.length} dependencies; the persisted task limit is ${COPILOT_MAX_TASK_DEPENDENCIES}.`);
    }
    const seenDependencies = new Set();
    for (const dependency of dependencies) {
      if (seenDependencies.has(dependency)) addIssue(index, `Dependency "${dependency}" is listed more than once.`);
      seenDependencies.add(dependency);
      if (dependency === id) addIssue(index, `Task "${id}" cannot depend on itself.`);
      const matches = indicesById.get(dependency);
      if (!matches) addIssue(index, `Unknown dependency "${dependency}".`);
      else if (matches.length > 1) addIssue(index, `Dependency "${dependency}" is ambiguous because its id is duplicated.`);
    }
    for (const file of Array.isArray(task?.files) ? task.files : []) {
      try {
        normalizeCopilotPath(file);
      } catch (err) {
        addIssue(index, `Invalid target file path "${file}": ${err.message}`);
      }
    }
  }

  const state = new Map();
  const stack = [];
  const visit = (id) => {
    if (state.get(id) === 2) return;
    if (state.get(id) === 1) {
      const cycleStart = stack.indexOf(id);
      const cycle = stack.slice(cycleStart);
      const reason = `Dependency cycle: ${cycle.concat(id).join(' -> ')}.`;
      for (const cycleId of cycle) {
        const index = indicesById.get(cycleId)?.[0];
        if (index !== undefined) addIssue(index, reason);
      }
      return;
    }
    state.set(id, 1);
    stack.push(id);
    const index = indicesById.get(id)?.[0];
    const task = index === undefined ? null : list[index];
    for (const dependency of Array.isArray(task?.dependsOn) ? task.dependsOn.map(String) : []) {
      if (indicesById.get(dependency)?.length === 1) visit(dependency);
    }
    stack.pop();
    state.set(id, 2);
  };
  for (const [id, indices] of indicesById) {
    if (indices.length === 1) visit(id);
  }
  return issues.sort((a, b) => a.index - b.index);
};

const COPILOT_TASK_STAGE_BY_PHASE = Object.freeze({
  discovery: 'discovery',
  research: 'discovery',
  design: 'design',
  foundation: 'foundation',
  skeleton: 'foundation',
  setup: 'foundation',
  scaffold: 'foundation',
  implementation: 'implementation',
  module: 'implementation',
  detail: 'implementation',
  integration: 'integration',
  verification: 'verification',
  verify: 'verification',
  review: 'review',
  delivery: 'delivery',
  polish: 'delivery'
});

export const normalizeCopilotTask = (task = {}, index = 0) => {
  const phase = String(task.phase || 'module').trim().toLowerCase();
  const title = String(task.title || '').trim().slice(0, 160) || `Task ${index + 1}`;
  const files = Array.isArray(task.files) ? [...new Set(task.files.map(String).map((file) => file.trim()).filter(Boolean))] : [];
  const defaultStage = COPILOT_TASK_STAGE_BY_PHASE[phase] || 'implementation';
  const requestedStage = String(task.stage || defaultStage).trim().toLowerCase();
  const stage = Object.values(COPILOT_TASK_STAGE_BY_PHASE).includes(requestedStage) ? requestedStage : defaultStage;
  const fileLabel = files.join(', ');
  const fallbackCriteria = phase === 'research'
    ? `Inspect ${fileLabel || 'the relevant project context'} and record evidence-based findings without changing files.`
    : stage === 'review'
      ? `Review ${fileLabel || 'the relevant project scope'} against the project contract; report actionable findings and do not claim unresolved work is complete.`
      : files.length
        ? `Complete ${fileLabel} in accordance with the project contract; target files exist, pass syntax checks, and satisfy the task instructions.`
        : `Complete the task against the project contract; verify the result and record any remaining limitation or follow-up.`;
  const acceptanceCriteria = String(task.acceptanceCriteria || '').trim().slice(0, 500) ||
    fallbackCriteria;
  return {
    ...task,
    id: String(task.id || `T${index + 1}`).trim().slice(0, 80),
    phase,
    stage,
    title,
    files,
    dependsOn: Array.isArray(task.dependsOn) ? [...new Set(task.dependsOn.map(String).map((id) => id.trim()).filter(Boolean))] : [],
    instructions: String(task.instructions || title).trim().slice(0, 1400),
    acceptanceCriteria,
    priority: clampCopilotInteger(task.priority, 0, 100, 50),
    reviewGate: files.length > 0 || (
      task.reviewGate === undefined
        ? ['integration', 'verification', 'review', 'delivery'].includes(stage)
        : Boolean(task.reviewGate)
    )
  };
};

export const hasCopilotTaskVerificationEvidence = (task) => {
  if (task?.verification?.status !== 'pass') return false;
  if (!task.reviewGate) return true;
  return Array.isArray(task.verification.checks) &&
    (task.verification.checks.includes('reviewer-approval') || task.verification.checks.includes('review-not-needed'));
};

export const getCopilotTaskIdentityKey = (task = {}) => {
  const phase = String(task?.phase || '').trim().toLowerCase();
  const title = String(task?.title || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const files = [...new Set((Array.isArray(task?.files) ? task.files : [])
    .map((file) => {
      const rawPath = String(file).trim();
      try {
        return normalizeCopilotPath(rawPath);
      } catch {
        return rawPath.replace(/\\/g, '/');
      }
    })
    .filter(Boolean))].sort();
  if (!phase && !title && !files.length) return '';
  return `${phase}\0${title}\0${files.join('\0')}`;
};

export const encodeCopilotTaskGraph = (tasks = [], maxNodes = 500, maxEdges = 2000) => {
  const nodeLimit = clampCopilotInteger(maxNodes, 1, 2000, 500);
  const edgeLimit = clampCopilotInteger(maxEdges, 1, 10000, 2000);
  const list = Array.isArray(tasks) ? tasks : [];
  const kept = list.slice(0, nodeLimit);
  const indexes = new Map(kept.map((task, index) => [String(task?.id || ''), index]).filter(([id]) => id));
  const edges = [];
  let truncated = list.length > nodeLimit;
  for (let index = 0; index < kept.length; index++) {
    for (const dependencyId of Array.isArray(kept[index]?.dependsOn) ? kept[index].dependsOn : []) {
      const dependencyIndex = indexes.get(String(dependencyId));
      if (dependencyIndex === undefined) continue;
      if (edges.length >= edgeLimit) {
        truncated = true;
        break;
      }
      edges.push([dependencyIndex, index]);
    }
    if (truncated && edges.length >= edgeLimit) break;
  }
  return {
    format: 'aurelia-task-graph-v1',
    nodes: kept.map((task, index) => ({
      id: String(task?.id || `task-${index + 1}`).slice(0, 80),
      stage: String(task?.stage || COPILOT_TASK_STAGE_BY_PHASE[String(task?.phase || '').toLowerCase()] || 'implementation').slice(0, 32),
      status: String(task?.status || 'pending').slice(0, 20),
      priority: clampCopilotInteger(task?.priority, 0, 100, 50),
      reviewGate: Boolean(task?.reviewGate),
      reviewStatus: task?.reviewGate
        ? (hasCopilotTaskVerificationEvidence(task) ? 'passed' : 'pending')
        : 'not_required'
    })),
    edges,
    truncated
  };
};

export const validateCopilotTaskMutation = (tasks = [], candidate, replaceId = '') => {
  let removed = false;
  const existing = (Array.isArray(tasks) ? tasks : []).filter((task) => {
    if (!removed && replaceId && String(task?.id || '') === String(replaceId)) {
      removed = true;
      return false;
    }
    return true;
  });
  const list = existing.concat(candidate ? [candidate] : []);
  const issues = inspectTaskGraph(list).map((issue) => issue.reason);
  const candidateKey = getCopilotTaskIdentityKey(candidate);
  if (candidateKey && existing.some((task) => getCopilotTaskIdentityKey(task) === candidateKey)) {
    issues.push(`Duplicate task intent and file scope for "${String(candidate?.title || candidate?.id || 'task').slice(0, 100)}".`);
  }
  return issues;
};

export const reopenCopilotTaskDependents = (tasks = [], changedTaskId) => {
  const list = (Array.isArray(tasks) ? tasks : []).map((task) => ({ ...task }));
  const changedId = String(changedTaskId ?? '').trim();
  if (!changedId || !list.some((task) => String(task?.id ?? '') === changedId)) return list;
  const affected = new Set([changedId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const task of list) {
      if (task.status !== 'done' || !Array.isArray(task.dependsOn)) continue;
      if (!task.dependsOn.some((id) => affected.has(String(id)))) continue;
      task.status = 'pending';
      task.note = 'Reopened because a prerequisite changed and must be revalidated.';
      delete task.fileDigests;
      delete task.verification;
      delete task.verifiedAt;
      affected.add(String(task.id));
      changed = true;
    }
  }
  return list;
};

export const getCopilotActiveTaskDependents = (tasks = [], changedTaskId) => {
  const list = Array.isArray(tasks) ? tasks : [];
  const changedId = String(changedTaskId ?? '').trim();
  if (!changedId || !list.some((task) => String(task?.id ?? '') === changedId)) return [];
  const affected = new Set([changedId]);
  let expanded = true;
  while (expanded) {
    expanded = false;
    for (const task of list) {
      const id = String(task?.id ?? '');
      if (!id || affected.has(id)) continue;
      if (!Array.isArray(task?.dependsOn) || !task.dependsOn.some((dependency) => affected.has(String(dependency)))) continue;
      affected.add(id);
      expanded = true;
    }
  }
  return list
    .filter((task) => affected.has(String(task?.id ?? '')) &&
      String(task?.id ?? '') !== changedId &&
      ['running', 'verifying'].includes(task?.status))
    .map((task) => String(task.id));
};

export const getReadyTaskIndexes = (tasks = []) => {
  const list = Array.isArray(tasks) ? tasks : [];
  const completedIds = new Set(
    list.filter((task) => task?.status === 'done').map((task) => String(task?.id ?? ''))
  );
  return list
    .map((task, index) => {
      if (task?.status !== 'pending') return -1;
      const dependencies = Array.isArray(task.dependsOn) ? task.dependsOn : [];
      return dependencies.every((id) => completedIds.has(String(id))) ? index : -1;
    })
    .filter((index) => index >= 0)
    .sort((left, right) =>
      clampCopilotInteger(list[right]?.priority, 0, 100, 50) - clampCopilotInteger(list[left]?.priority, 0, 100, 50) ||
      left - right
    );
};

export const getFailedTaskDependencies = (task, tasks = []) => {
  const list = Array.isArray(tasks) ? tasks : [];
  const failedIds = new Set(
    list.filter((dependency) => ['failed', 'blocked'].includes(dependency?.status))
      .map((dependency) => String(dependency?.id ?? ''))
  );
  return (Array.isArray(task?.dependsOn) ? task.dependsOn : [])
    .filter((id) => failedIds.has(String(id)));
};

export const TASK_MAX_ATTEMPTS = 4;
export const COPILOT_MAX_PROJECT_TASKS = 500;
export const COPILOT_MAX_TASK_DEPENDENCIES = 40;
const COPILOT_TASK_TRANSITIONS = Object.freeze({
  pending: Object.freeze(['running', 'blocked', 'failed']),
  running: Object.freeze(['verifying', 'failed', 'blocked']),
  verifying: Object.freeze(['done', 'failed', 'running', 'blocked']),
  done: Object.freeze([]),
  failed: Object.freeze(['pending']),
  blocked: Object.freeze(['pending'])
});

export const canCopilotTaskTransition = (currentStatus, nextStatus) => {
  const transitions = Object.prototype.hasOwnProperty.call(COPILOT_TASK_TRANSITIONS, currentStatus)
    ? COPILOT_TASK_TRANSITIONS[currentStatus]
    : [];
  return transitions.includes(nextStatus);
};

export const getRecoverableTaskIndexes = (tasks = [], maxAttempts = TASK_MAX_ATTEMPTS) => {
  const list = Array.isArray(tasks) ? tasks : [];
  const limit = clampCopilotInteger(maxAttempts, 1, 20, TASK_MAX_ATTEMPTS);
  return list
    .map((task, index) => {
      const attempts = clampCopilotInteger(task?.attempts, 0, 1000000, 0);
      return task?.status === 'failed' && !task.cancelled && attempts < limit ? index : -1;
    })
    .filter((index) => index >= 0);
};

export const getUnblockedTaskIndexes = (tasks = []) => {
  const list = Array.isArray(tasks) ? tasks : [];
  const dependenciesById = new Map();
  for (const candidate of list) {
    const id = String(candidate?.id ?? '');
    const dependency = dependenciesById.get(id);
    dependenciesById.set(id, {
      count: (dependency?.count || 0) + 1,
      status: candidate?.status
    });
  }
  return list
    .map((task, index) => {
      const dependencies = Array.isArray(task?.dependsOn) ? task.dependsOn.map(String) : [];
      if (task?.status !== 'blocked' || task.cancelled || !dependencies.length) return -1;
      return dependencies.every((id) => {
        const dependency = dependenciesById.get(id);
        return dependency?.count === 1 && dependency.status === 'done';
      }) ? index : -1;
    })
    .filter((index) => index >= 0);
};

const BLUEPRINT_TEXT_FILE = /\.(?:c|cc|cpp|cs|css|dart|go|graphql|gql|h|hpp|html?|java|js|jsx|json|kt|less|md|mjs|php|py|rb|rs|sass|scss|sh|sql|svelte|swift|toml|ts|tsx|txt|vue|xml|ya?ml|astro)$/i;

export const extractBlueprintFileSpecs = (blueprint = '') => {
  const text = String(blueprint || '');
  const header = text.match(/^\s*#{1,6}\s*(?:\d+[.)]\s*)?(?:(?:exact|project)\s+)?(?:file\s+list|file\s+layout|directory\s*(?:&|and)\s*file\s+structure)\b[^\r\n]*\r?\n/im);
  if (!header || header.index === undefined) return [];

  const start = header.index + header[0].length;
  const remainder = text.slice(start);
  const nextSection = remainder.search(/^\s*#{1,6}\s+\S/im);
  const section = nextSection < 0 ? remainder : remainder.slice(0, nextSection);
  const specs = [];
  const seen = new Set();

  for (const line of section.split(/\r?\n/)) {
    const candidates = [...line.matchAll(/`([^`]+)`/g)].map((match) => match[1].trim());
    if (!candidates.length) {
      const bare = line.match(/(?:^|[│├└─\s])((?:[A-Za-z0-9_.@-]+[\\/])*[A-Za-z0-9_.@-]+\.[A-Za-z0-9]{1,12})(?=$|[\s:`),;])/);
      if (bare) candidates.push(bare[1]);
    }

    for (const candidate of candidates) {
      if (!BLUEPRINT_TEXT_FILE.test(candidate)) continue;
      try {
        const path = normalizeCopilotPath(candidate);
        if (seen.has(path)) continue;
        seen.add(path);
        const description = line
          .replace(/^[\s│├└─*+-]+/, '')
          .replaceAll(`\`${candidate}\``, '')
          .replace(candidate, '')
          .replace(/^\s*[:—–-]\s*/, '')
          .trim();
        specs.push({ path, description: description.slice(0, 240) });
      } catch {
        /* Ignore unsafe or invalid paths from generated blueprints. */
      }
    }
  }
  return specs;
};

export const getUnassignedBlueprintFiles = (fileSpecs = [], tasks = []) => {
  const assigned = new Set(
    (Array.isArray(tasks) ? tasks : []).flatMap((task) =>
      (Array.isArray(task?.files) ? task.files : []).flatMap((file) => {
        try {
          return [normalizeCopilotPath(file)];
        } catch {
          return [];
        }
      })
    )
  );
  return (Array.isArray(fileSpecs) ? fileSpecs : []).filter((spec) => spec?.path && !assigned.has(spec.path));
};

export const splitMultiFileTasks = (tasks = []) => {
  const list = Array.isArray(tasks) ? tasks : [];
  const ids = list.map((task) => String(task?.id ?? '').trim());
  if (ids.some((id) => !id) || new Set(ids).size !== ids.length) return list;

  const splitIds = new Map();
  const usedIds = new Set(ids);
  for (const task of list) {
    const files = [...new Set((Array.isArray(task.files) ? task.files : []).map((file) => String(file).trim()).filter(Boolean))];
    if (files.length > 1) {
      const childIds = files.map((_, index) => {
        const base = `${task.id}__file_${index + 1}`;
        let id = base;
        let suffix = 1;
        while (usedIds.has(id)) id = `${base}_${suffix++}`;
        usedIds.add(id);
        return id;
      });
      splitIds.set(String(task.id), childIds);
    }
  }

  const terminalId = (id) => {
    const children = splitIds.get(String(id));
    return children?.[children.length - 1] || String(id);
  };
  const result = [];
  for (const task of list) {
    const files = [...new Set((Array.isArray(task.files) ? task.files : []).map((file) => String(file).trim()).filter(Boolean))];
    const dependencies = (Array.isArray(task.dependsOn) ? task.dependsOn : []).map(terminalId);
    if (files.length <= 1) {
      result.push({ ...task, files, dependsOn: dependencies });
      continue;
    }

    const childIds = splitIds.get(String(task.id));
    files.forEach((file, index) => {
      result.push({
        ...task,
        id: childIds[index],
        title: `${task.title || task.id} (${file})`,
        files: [file],
        dependsOn: index ? [childIds[index - 1]] : dependencies
      });
    });
  }
  return result;
};

export const ensureCopilotBlueprintTaskCoverage = (blueprint, sourceTasks = []) => {
  const tasks = splitMultiFileTasks(sourceTasks);
  const missing = getUnassignedBlueprintFiles(extractBlueprintFileSpecs(blueprint), tasks);
  const rootDependencies = tasks
    .filter((task) => /^(?:skeleton|setup|scaffold)$/i.test(String(task.phase || '')))
    .map((task) => task.id);
  const usedIds = new Set(tasks.map((task) => String(task.id)));
  for (let index = 0; index < missing.length; index++) {
    let id = `T_COVERAGE_${index + 1}`;
    let suffix = 1;
    while (usedIds.has(id)) id = `T_COVERAGE_${index + 1}_${suffix++}`;
    usedIds.add(id);
    const spec = missing[index];
    tasks.push({
      id,
      phase: 'module',
      title: `Implement planned file ${spec.path}`,
      files: [spec.path],
      dependsOn: rootDependencies,
      instructions: `Create or complete ${spec.path} as part of the full project. ${spec.description || 'Match the architectural blueprint and current project interfaces.'}`,
      acceptanceCriteria: `${spec.path} exists, is complete, and matches the blueprint contracts.`,
      status: 'pending'
    });
  }
  return { tasks, added: missing.length };
};

export const getCopilotProjectPlanIssues = (blueprint, tasks = []) => {
  const list = splitMultiFileTasks(Array.isArray(tasks) ? tasks : []);
  const specs = extractBlueprintFileSpecs(blueprint);
  const issues = [];
  if (list.length > COPILOT_MAX_PROJECT_TASKS) {
    issues.push(`The task plan exceeds the ${COPILOT_MAX_PROJECT_TASKS}-task checkpoint limit.`);
  }
  if (!specs.length) issues.push('The blueprint has no parseable project file inventory.');

  const unscoped = list.filter((task) => !Array.isArray(task?.files) || task.files.length !== 1);
  if (unscoped.length) {
    issues.push(`Tasks must each own exactly one file: ${unscoped.map((task) => String(task?.id || '(missing id)')).join(', ')}.`);
  }

  const assignedFiles = new Map();
  for (const task of list) {
    for (const rawPath of Array.isArray(task?.files) ? task.files : []) {
      try {
        const path = normalizeCopilotPath(rawPath);
        const owners = assignedFiles.get(path) || [];
        owners.push(String(task?.id || '(missing id)'));
        assignedFiles.set(path, owners);
      } catch (error) {
        issues.push(`Invalid task file path "${rawPath}": ${error.message}`);
      }
    }
  }
  const duplicateOwners = [...assignedFiles.entries()].filter(([, owners]) => owners.length > 1);
  if (duplicateOwners.length) {
    issues.push(`Files have multiple task owners: ${duplicateOwners.map(([path]) => path).join(', ')}.`);
  }

  const unassigned = getUnassignedBlueprintFiles(specs, list);
  if (unassigned.length) {
    issues.push(`Blueprint files are unassigned: ${unassigned.map((spec) => spec.path).join(', ')}.`);
  }
  const graphIssues = inspectTaskGraph(list);
  if (graphIssues.length) issues.push(`Task graph is invalid: ${graphIssues.slice(0, 5).map((issue) => issue.reason).join(' ')}`);
  return issues;
};

export const encodeCopilotProjectGraph = (nodes = [], edges = [], maxNodes = 400, maxEdges = 1600) => {
  const limitNodes = clampCopilotInteger(maxNodes, 1, 2000, 400);
  const limitEdges = clampCopilotInteger(maxEdges, 1, 10000, 1600);
  const paths = [];
  const seen = new Set();
  for (const node of Array.isArray(nodes) ? nodes : []) {
    try {
      const path = normalizeCopilotPath(node);
      if (!seen.has(path)) {
        seen.add(path);
        paths.push(path);
      }
    } catch {
      /* Ignore unsafe or invalid paths from generated workspace data. */
    }
  }
  const keptPaths = paths.slice(0, limitNodes);
  const indexes = new Map(keptPaths.map((path, index) => [path, index]));
  const pairs = [];
  const edgeKeys = new Set();
  let edgesTruncated = false;
  for (const edge of Array.isArray(edges) ? edges : []) {
    if (!Array.isArray(edge) || edge.length < 2) continue;
    let fromPath;
    let toPath;
    try {
      fromPath = normalizeCopilotPath(edge[0]);
      toPath = normalizeCopilotPath(edge[1]);
    } catch {
      continue;
    }
    const from = indexes.get(fromPath);
    const to = indexes.get(toPath);
    if (from === undefined || to === undefined) continue;
    const key = `${from}:${to}`;
    if (edgeKeys.has(key)) continue;
    if (pairs.length >= limitEdges) {
      edgesTruncated = true;
      break;
    }
    edgeKeys.add(key);
    pairs.push([from, to]);
  }
  return {
    format: 'aurelia-graph-v1',
    nodes: keptPaths,
    edges: pairs,
    truncated: paths.length > keptPaths.length || edgesTruncated
  };
};

export const isWholeProjectRequest = (goal = '') => {
  const text = String(goal || '');
  return /\b(?:entire|whole|full|complete)\s+(?:code\s+)?(?:project|repo(?:sitory)?|codebase|workspace|application|app|website|game|platform|system)\b|\bnew\s+(?:code\s+)?(?:project|repo(?:sitory)?|codebase|workspace)\b|\bproject[-\s]wide\b|\bfrom\s+scratch\b|\bend[-\s]?to[-\s]?end\s+(?:project|application|app|website|system)\b|\b(?:scaffold|bootstrap)\b|\b(?:create|build|develop|generate|implement)\s+(?:(?:a|the|my|this)\s+)?(?:(?:full|complete|entire|whole)\s+)?(?:web\s+)?(?:application|app|website|game|platform|product)\b|\b(?:multi[-\s]?file|multiple\s+files|all\s+modules)\b/i.test(text);
};

export const normalizeCopilotMicroPlan = (steps = [], maxSteps = 4, requireImplementation = true) => {
  const phases = new Set(['research', 'develop', 'work', 'verify', 'review']);
  const boundedLimit = clampCopilotInteger(maxSteps, 1, 4, 4);
  const bounded = (Array.isArray(steps) ? steps : [])
    .map((step) => ({
      phase: String(step?.phase || 'develop').toLowerCase(),
      reasoning: String(step?.reasoning || ''),
      action: String(step?.action || '').trim()
    }))
    .filter((step) => phases.has(step.phase) && step.action)
    .slice(0, boundedLimit);
  if (requireImplementation && !bounded.some((step) => step.phase === 'develop' || step.phase === 'work')) return [];
  return bounded;
};

export const resolveCopilotVfsPath = (assets, entryPath, url) => {
  let request = String(url || '').split('?')[0].split('#')[0].trim();
  while (request.startsWith('./')) request = request.slice(2);
  if (!request) return { error: 'missing' };
  const rooted = request.startsWith('/');
  while (request.startsWith('/')) request = request.slice(1);
  const entry = String(entryPath || '');
  const entryDir = entry.includes('/') ? entry.slice(0, entry.lastIndexOf('/') + 1) : '';
  const candidates = rooted ? [request] : [entryDir + request, request];
  for (const candidate of candidates) {
    if (Object.prototype.hasOwnProperty.call(assets || {}, candidate)) return { path: candidate };
  }
  const matches = Object.keys(assets || {}).filter((path) => path === request || path.endsWith('/' + request));
  if (matches.length === 1) return { path: matches[0] };
  return { error: matches.length > 1 ? 'ambiguous' : 'missing' };
};

export const hasCopilotBlockingWiringIssues = (wiring) =>
  [
    'syntaxErrors',
    'missingFiles',
    'brokenNamedImports',
    'missingDefaultExports',
    'scriptModuleMismatches',
    'duplicateDomIds',
    'missingDomIds'
  ].some((key) => Array.isArray(wiring?.[key]) && wiring[key].length > 0);

export const summarizeCopilotProjectProfile = (fileEntries = []) => {
  const entries = fileEntries instanceof Map
    ? [...fileEntries.entries()]
    : Array.isArray(fileEntries)
      ? fileEntries.filter((entry) => Array.isArray(entry) && entry.length >= 2)
      : Object.entries(fileEntries || {});
  const counts = new Map();
  const manifests = [];
  const scripts = new Set();
  const dependencies = new Set();
  const packageManagers = new Set();
  let testFileCount = 0;
  const manifestNames = new Set([
    'package.json', 'tsconfig.json', 'jsconfig.json', 'pyproject.toml', 'requirements.txt',
    'cargo.toml', 'go.mod', 'pom.xml', 'build.gradle', 'composer.json', 'gemfile',
    'makefile', 'dockerfile', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lockb', 'bun.lock'
  ]);
  for (const [rawPath, content] of entries) {
    const path = String(rawPath || '').replace(/\\/g, '/');
    if (!path || isSensitiveCopilotPath(path)) continue;
    const base = path.split('/').pop().toLowerCase();
    const ext = base.includes('.') ? base.slice(base.lastIndexOf('.') + 1) : base;
    counts.set(ext, (counts.get(ext) || 0) + 1);
    if (/(?:^|\/)(?:__tests__|tests?)(?:\/|$)|(?:\.|_)(?:test|spec)\./i.test(path)) testFileCount++;
    if (base === 'package-lock.json') packageManagers.add('npm');
    if (base === 'pnpm-lock.yaml') packageManagers.add('pnpm');
    if (base === 'yarn.lock') packageManagers.add('yarn');
    if (base === 'bun.lock' || base === 'bun.lockb') packageManagers.add('bun');
    if (manifestNames.has(base)) manifests.push(path);
    if (base === 'package.json') {
      try {
        const parsed = JSON.parse(String(content || '').slice(0, 50000));
        Object.keys(parsed.scripts || {}).forEach((name) => scripts.add(name));
        for (const name of [...Object.keys(parsed.dependencies || {}), ...Object.keys(parsed.devDependencies || {})]) {
          dependencies.add(name.toLowerCase());
        }
      } catch {
        manifests.push(`${path} (invalid JSON)`);
      }
    }
  }
  const frameworkNames = [
    'react', 'react-dom', 'vue', 'svelte', 'astro', 'next', 'nuxt', 'vite',
    'typescript', 'express', 'fastify', 'angular', '@angular/core', 'tailwindcss'
  ];
  const frameworks = frameworkNames.filter((name) => dependencies.has(name));
  const testTools = ['vitest', 'jest', 'mocha', 'playwright', '@playwright/test', 'cypress', 'pytest'].filter((name) => dependencies.has(name));
  const validationScripts = ['test', 'test:unit', 'lint', 'typecheck', 'type-check', 'build'];
  return {
    languages: [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([extension, files]) => ({ extension, files })),
    manifests: [...new Set(manifests)].slice(0, 12),
    frameworks,
    testTools,
    packageManagers: [...packageManagers],
    scripts: validationScripts.filter((name) => scripts.has(name) || [...scripts].some((script) => script.startsWith(`${name}:`))),
    scriptNames: [...scripts].slice(0, 16),
    testFileCount,
    validationCoverage: ['json', 'js/mjs', 'css', 'html'],
    unvalidatedLanguages: [...counts.keys()].filter((extension) => !['json', 'js', 'mjs', 'css', 'html', 'md', 'txt', 'yml', 'yaml', 'toml'].includes(extension)).slice(0, 10)
  };
};

export const classifyCopilotProviderFailure = (error = {}) => {
  const status = Number(error.status) || 0;
  const text = `${error.name || ''} ${error.message || ''} ${error.rawResponse || ''}`.toLowerCase();
  if (error.name === 'AbortError' || /aborted/.test(text)) return { category: 'cancelled', retryable: false, cooldown: false };
  if (status === 401 || status === 403) return { category: 'authentication', retryable: false, cooldown: true };
  if (status === 429 || status === 529 || /rate.?limit|quota|resource_exhausted/.test(text)) return { category: 'rate_limit', retryable: true, cooldown: true };
  if (/timeout|timed out/.test(text)) return { category: 'timeout', retryable: true, cooldown: true };
  if ([502, 503, 504].includes(status) || status >= 500) return { category: 'provider_unavailable', retryable: true, cooldown: true };
  if (/failed to fetch|network|cors|load failed/.test(text)) return { category: 'network', retryable: true, cooldown: true };
  if (status === 400 || status === 404 || status === 422) return { category: 'request_or_model_config', retryable: false, cooldown: false };
  return { category: status ? 'provider_error' : 'unknown', retryable: Boolean(error.retryable), cooldown: Boolean(error.retryable) };
};

export const extractCopilotSseData = (buffer = '', flush = false) => {
  const lines = String(buffer).split(/\r?\n/);
  const remainder = flush ? '' : lines.pop() || '';
  const data = lines
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trim())
    .filter((payload) => payload && payload !== '[DONE]');
  return { data, remainder };
};

export const hashCopilotFileContent = (content = '') => {
  let hash = 2166136261;
  const text = String(content);
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `${text.length}:${(hash >>> 0).toString(36)}`;
};

export const prepareCopilotResumeTasks = (tasks = [], currentFileDigests = {}) => {
  const resumed = (Array.isArray(tasks) ? tasks : []).map((task) => {
    const copy = normalizeCopilotTask(task);
    const fingerprints = task.fileDigests && typeof task.fileDigests === 'object' ? task.fileDigests : {};
    const sourceChanged = copy.status === 'done' && Object.entries(fingerprints).some(([path, digest]) =>
      digest === null || currentFileDigests[path] !== digest
    );
    if (sourceChanged) {
      copy.status = 'pending';
      copy.note = 'Reopened on resume because a target file changed since its checkpoint.';
      delete copy.verification;
      delete copy.verifiedAt;
    } else if (copy.status === 'done' && !hasCopilotTaskVerificationEvidence(copy)) {
      copy.status = 'pending';
      copy.note = 'Reopened because its checkpoint has no successful verification evidence.';
    } else if (['running', 'verifying', 'blocked'].includes(copy.status) || (copy.status === 'failed' && Number(copy.attempts || 0) < TASK_MAX_ATTEMPTS)) {
      copy.status = 'pending';
    }
    copy.cancelled = false;
    return copy;
  });
  let changed = true;
  while (changed) {
    changed = false;
    const reopenedIds = new Set(resumed.filter((task) => task.status === 'pending').map((task) => String(task.id)));
    for (const task of resumed) {
      if (task.status === 'done' && task.dependsOn.some((id) => reopenedIds.has(String(id)))) {
        task.status = 'pending';
        task.note = 'Reopened because a prerequisite needs to be revalidated.';
        delete task.fileDigests;
        delete task.verification;
        delete task.verifiedAt;
        changed = true;
      }
    }
  }
  return resumed;
};

export const getCopilotFailedValidationChecks = (runs = []) => {
  const latest = new Map();
  for (const run of Array.isArray(runs) ? runs : []) {
    if (!['pass', 'fail'].includes(run?.status)) continue;
    latest.set(`${run.taskId || 'turn'}:${run.check}`, run);
  }
  return [...latest.values()].filter((run) => run.status === 'fail');
};

export const getCopilotUnrunValidationChecks = (checks = [], runs = []) => {
  const completed = new Set(
    (Array.isArray(runs) ? runs : []).filter((run) => ['pass', 'fail'].includes(run?.status)).map((run) => run.check)
  );
  return (Array.isArray(checks) ? checks : []).filter((check) => !completed.has(check));
};

export const normalizeCopilotValidationResult = (result, metadata = {}) => {
  if (!result || typeof result.ok !== 'boolean') {
    throw new Error('Workspace check adapter must return { ok: boolean, output?, exitCode?, durationMs? }.');
  }
  const numericExitCode = result.exitCode === null || result.exitCode === undefined || result.exitCode === ''
    ? NaN
    : Number(result.exitCode);
  return {
    ...metadata,
    status: result.ok ? 'pass' : 'fail',
    exitCode: Number.isFinite(numericExitCode) ? numericExitCode : null,
    durationMs: clampCopilotInteger(result.durationMs, 0, 120000, 0),
    output: String(result.output ?? '').slice(0, 1800)
  };
};

export default {
  id: 'aurelia-copilot',
  name: 'Aurelia Copilot & Debugger',
  version: '11.1.0',
  description:
    'Multi-provider coding agent with routed model roles, staged native edits, dependency-aware planning, workspace verification, review and undo.',
  apiVersion: '1',
  permissions: ['*'],

  activate(ctx) {
    const BENCH_MODELS_KEY = 'aurelia.verified_ai_models.v1';
    const BENCH_KEYS_KEY = 'aurelia.plugin.ai-key-benchmark.keys';
    const IDB_NAME = 'aurelia-copilot-v6';
    const IDB_STORE = 'kv';
    const MAX_DBG_LOGS = 600;

    /* ======================================================================
       1. IndexedDB + Storage Hybrid Persistence
       ====================================================================== */
    const idb = {
      dbPromise: null,
      open() {
        if (this.dbPromise) return this.dbPromise;
        this.dbPromise = new Promise((resolve, reject) => {
          if (!('indexedDB' in window)) return reject(new Error('No IndexedDB'));
          const req = indexedDB.open(IDB_NAME, 1);
          req.onupgradeneeded = () => {
            if (!req.result.objectStoreNames.contains(IDB_STORE)) {
              req.result.createObjectStore(IDB_STORE);
            }
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
        return this.dbPromise;
      },
      async get(key, fallback = null) {
        try {
          const db = await this.open();
          return await new Promise((res, rej) => {
            const tx = db.transaction(IDB_STORE, 'readonly');
            const req = tx.objectStore(IDB_STORE).get(key);
            req.onsuccess = () => res(req.result !== undefined ? req.result : fallback);
            req.onerror = () => rej(req.error || tx.error || new Error('IndexedDB read failed.'));
            tx.onerror = () => rej(tx.error || new Error('IndexedDB read transaction failed.'));
            tx.onabort = () => rej(tx.error || new Error('IndexedDB read transaction aborted.'));
          });
        } catch {
          return ctx.storage.get(key, fallback);
        }
      },
      async set(key, val) {
        try {
          const db = await this.open();
          await new Promise((res, rej) => {
            const tx = db.transaction(IDB_STORE, 'readwrite');
            tx.objectStore(IDB_STORE).put(val, key);
            tx.oncomplete = res;
            tx.onerror = () => rej(tx.error);
            tx.onabort = () => rej(tx.error || new Error('IndexedDB write transaction aborted.'));
          });
          return true;
        } catch (err) {
          if (err?.name === 'QuotaExceededError' && Array.isArray(val) && val.length > 20) {
            try {
              const trimmed = val.slice(0, Math.floor(val.length / 2));
              const db = await this.open();
              await new Promise((res, rej) => {
                const tx = db.transaction(IDB_STORE, 'readwrite');
                tx.objectStore(IDB_STORE).put(trimmed, key);
                tx.oncomplete = res;
                tx.onerror = () => rej(tx.error);
                tx.onabort = () => rej(tx.error || new Error('IndexedDB quota-retry transaction aborted.'));
              });
              return true;
            } catch { /* fall through */ }
          }
          try {
            ctx.storage.set(key, val);
            return true;
          } catch {
            return false;
          }
        }
      }
    };

    const workspaceMemoryName = () => String(ctx.state.getWorkspaceName?.() || 'workspace').trim() || 'workspace';
    const workspaceMemoryScope = () => {
      const identity = String(ctx.state.getWorkspaceIdentity?.() || '').trim();
      return identity ? `virtual:${identity}` : `name:${workspaceMemoryName()}`;
    };
    const resolveWorkspaceMemoryScope = async () => {
      const virtualScope = workspaceMemoryScope();
      if (!virtualScope.startsWith('name:')) return virtualScope;
      const rootHandle = ctx.fs.getNativeRootHandle?.();
      if (!rootHandle || typeof rootHandle.isSameEntry !== 'function') return virtualScope;
      try {
        const key = 'project-memory-root-registry-v1';
        const registry = await idb.get(key, []);
        for (const entry of Array.isArray(registry) ? registry : []) {
          if (entry?.handle && typeof entry.handle.isSameEntry === 'function' && await rootHandle.isSameEntry(entry.handle)) {
            return `native:${entry.id}`;
          }
        }
        const id = globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
        const next = [...(Array.isArray(registry) ? registry : []), { id, name: workspaceMemoryName(), handle: rootHandle }].slice(-32);
        if (await idb.set(key, next)) {
          const saved = await idb.get(key, []);
          const match = (Array.isArray(saved) ? saved : []).find((entry) => entry?.id === id && entry.handle);
          if (match && await rootHandle.isSameEntry(match.handle)) return `native:${id}`;
        }
      } catch {
        /* A storage backend that cannot persist directory handles falls back to the workspace name. */
      }
      return virtualScope;
    };
    const hashWorkspaceScope = (scope) => {
      let hash = 2166136261;
      for (let index = 0; index < scope.length; index++) {
        hash ^= scope.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
      }
      return (hash >>> 0).toString(36);
    };
    const emptyProjectMemory = (workspace, scope) => ({
      version: 2,
      workspace,
      scope,
      updatedAt: 0,
      goal: '',
      blueprint: '',
      files: [],
      tasks: [],
      notes: [],
      graph: { format: 'aurelia-graph-v1', nodes: [], edges: [], truncated: false },
      taskGraph: { format: 'aurelia-task-graph-v1', nodes: [], edges: [], truncated: false },
      review: { version: 1, updatedAt: 0, gates: {}, history: [] }
    });
    const loadProjectMemory = async (workspace, scope) => {
      const saved = await idb.get(`project-memory-v2:${hashWorkspaceScope(scope)}`, null);
      if (!saved || saved.version !== 2 || saved.scope !== scope) return emptyProjectMemory(workspace, scope);
      return {
        ...emptyProjectMemory(workspace, scope),
        ...saved,
        goal: typeof saved.goal === 'string' ? saved.goal.slice(0, 1200) : '',
        blueprint: typeof saved.blueprint === 'string' ? saved.blueprint.slice(0, 6000) : '',
        files: Array.isArray(saved.files) ? saved.files.slice(-300) : [],
        tasks: Array.isArray(saved.tasks) ? saved.tasks.slice(-100) : [],
        notes: Array.isArray(saved.notes) ? saved.notes.slice(-60) : [],
        graph: saved.graph && Array.isArray(saved.graph.nodes) && Array.isArray(saved.graph.edges)
          ? saved.graph
          : emptyProjectMemory(workspace, scope).graph,
        taskGraph: saved.taskGraph && Array.isArray(saved.taskGraph.nodes) && Array.isArray(saved.taskGraph.edges)
          ? saved.taskGraph
          : emptyProjectMemory(workspace, scope).taskGraph,
        review: saved.review && typeof saved.review === 'object'
          ? {
              version: 1,
              updatedAt: Number(saved.review.updatedAt) || 0,
              gates: saved.review.gates && typeof saved.review.gates === 'object' ? saved.review.gates : {},
              history: Array.isArray(saved.review.history) ? saved.review.history.slice(-40) : []
            }
          : emptyProjectMemory(workspace, scope).review
      };
    };
    let activeMemoryWorkspace = workspaceMemoryScope();
    let projectMemory = emptyProjectMemory(workspaceMemoryName(), activeMemoryWorkspace);
    let projectMemoryReady = loadProjectMemory(workspaceMemoryName(), activeMemoryWorkspace).then((memory) => (projectMemory = memory));
    let projectMemoryWriteQueue = Promise.resolve();
    let activeProjectRun = null;
    let projectCheckpointTimer = null;
    const updateProjectReviewGate = (gate, status, summary = '') => {
      if (!activeProjectRun) return;
      if (!activeProjectRun.review || typeof activeProjectRun.review !== 'object') {
        activeProjectRun.review = { version: 1, gates: {}, history: [] };
      }
      if (!activeProjectRun.review.gates || typeof activeProjectRun.review.gates !== 'object') {
        activeProjectRun.review.gates = {};
      }
      const checkedAt = Date.now();
      activeProjectRun.review.gates[gate] = {
        status: String(status).slice(0, 24),
        checkedAt,
        summary: redactPersistedText(summary).slice(0, 360)
      };
      activeProjectRun.review.history = [
        ...(Array.isArray(activeProjectRun.review.history) ? activeProjectRun.review.history : []),
        { gate: String(gate).slice(0, 32), status: String(status).slice(0, 24), checkedAt }
      ].slice(-40);
      activeProjectRun.review.updatedAt = checkedAt;
      scheduleProjectRunCheckpoint();
    };
    const ensureProjectMemory = async () => {
      const scope = await resolveWorkspaceMemoryScope();
      const workspace = workspaceMemoryName();
      if (scope !== activeMemoryWorkspace || workspace !== projectMemory.workspace) {
        activeMemoryWorkspace = scope;
        projectMemory = emptyProjectMemory(workspace, scope);
        projectMemoryReady = loadProjectMemory(workspace, scope).then((memory) => (projectMemory = memory));
      }
      await projectMemoryReady;
      return projectMemory;
    };
    const projectMemoryDigest = () => {
      if (!projectMemory.updatedAt) return '';
      return JSON.stringify({
        updatedAt: projectMemory.updatedAt,
        goal: projectMemory.goal,
        blueprint: projectMemory.blueprint.slice(0, 2200),
        files: projectMemory.files.slice(-40),
        tasks: projectMemory.tasks.slice(-20),
        notes: projectMemory.notes.slice(-12),
        graph: {
          format: projectMemory.graph.format,
          nodes: projectMemory.graph.nodes.slice(0, 60),
          edges: projectMemory.graph.edges.slice(0, 120),
          truncated: projectMemory.graph.truncated
        },
        taskGraph: {
          format: projectMemory.taskGraph.format,
          nodes: projectMemory.taskGraph.nodes.slice(0, 80),
          edges: projectMemory.taskGraph.edges.slice(0, 160),
          truncated: projectMemory.taskGraph.truncated
        },
        review: projectMemory.review
      }).slice(0, 4200);
    };
    const saveProjectRunCheckpoint = async (run) => {
      if (!run?.workspaceScope) return false;
      if (Array.isArray(run.tasks) && run.tasks.length > COPILOT_MAX_PROJECT_TASKS) {
        throw new Error(`Project checkpoint exceeds the ${COPILOT_MAX_PROJECT_TASKS}-task safety limit.`);
      }
      if ((Array.isArray(run.tasks) ? run.tasks : []).some((task) =>
        (Array.isArray(task?.dependsOn) ? task.dependsOn.length : 0) > COPILOT_MAX_TASK_DEPENDENCIES
      )) {
        throw new Error(`Project checkpoint contains a task with more than ${COPILOT_MAX_TASK_DEPENDENCIES} dependencies.`);
      }
      const checkpoint = {
        version: 1,
        scope: run.workspaceScope,
        workspace: workspaceMemoryName(),
        runId: String(run.runId || '').slice(0, 80),
        status: String(run.status || 'running'),
        goal: redactPersistedText(run.goal || '').slice(0, 1200),
        blueprint: redactPersistedText(run.blueprint || '').slice(0, 6000),
        updatedAt: Date.now(),
        tasks: (Array.isArray(run.tasks) ? run.tasks : []).slice(0, COPILOT_MAX_PROJECT_TASKS).map((task) => ({
          id: String(task.id || '').slice(0, 40),
          phase: String(task.phase || '').slice(0, 32),
          title: redactPersistedText(task.title || '').slice(0, 160),
          files: (Array.isArray(task.files) ? task.files : []).map(String).filter((path) => !isSensitiveCopilotPath(path)).slice(0, 12),
          dependsOn: (Array.isArray(task.dependsOn) ? task.dependsOn : []).map(String).slice(0, COPILOT_MAX_TASK_DEPENDENCIES),
          instructions: redactPersistedText(task.instructions || '').slice(0, 1400),
          acceptanceCriteria: redactPersistedText(task.acceptanceCriteria || '').slice(0, 500),
          stage: String(task.stage || '').slice(0, 32),
          priority: clampCopilotInteger(task.priority, 0, 100, 50),
          reviewGate: Boolean(task.reviewGate),
          status: String(task.status || 'pending').slice(0, 20),
          attempts: clampCopilotInteger(task.attempts, 0, TASK_MAX_ATTEMPTS, 0),
          note: redactPersistedText(task.note || '').slice(0, 400),
          verification: task.verification && typeof task.verification === 'object'
            ? {
                status: String(task.verification.status || '').slice(0, 20),
                checkedAt: Number(task.verification.checkedAt) || 0,
                checks: (Array.isArray(task.verification.checks) ? task.verification.checks : []).map(String).slice(0, 12)
              }
            : null,
          verifiedAt: Number(task.verifiedAt) || 0,
          failureHistory: (Array.isArray(task.failureHistory) ? task.failureHistory : []).slice(-TASK_MAX_ATTEMPTS).map((failure) => redactPersistedText(failure).slice(0, 500)),
          fileDigests: Object.fromEntries(Object.entries(task.fileDigests || {}).filter(([path]) => !isSensitiveCopilotPath(path)).slice(0, 12))
        })),
        taskGraph: encodeCopilotTaskGraph(run.tasks),
        review: run.review && typeof run.review === 'object'
          ? {
              version: 1,
              updatedAt: Number(run.review.updatedAt) || 0,
              gates: Object.fromEntries(Object.entries(run.review.gates || {}).slice(0, 12).map(([name, gate]) => [
                String(name).slice(0, 32),
                {
                  status: String(gate?.status || 'pending').slice(0, 24),
                  checkedAt: Number(gate?.checkedAt) || 0,
                  summary: redactPersistedText(gate?.summary || '').slice(0, 360)
                }
              ])),
              history: (Array.isArray(run.review.history) ? run.review.history : []).slice(-40).map((entry) => ({
                gate: String(entry.gate || '').slice(0, 32),
                status: String(entry.status || '').slice(0, 24),
                checkedAt: Number(entry.checkedAt) || 0
              }))
            }
          : { version: 1, updatedAt: 0, gates: {}, history: [] }
      };
      const stored = await idb.set(`project-run-checkpoint-v1:${hashWorkspaceScope(run.workspaceScope)}`, checkpoint);
      if (!stored) throw new Error('Workspace run checkpoint could not be persisted.');
      return true;
    };
    const loadProjectRunCheckpoint = async () => {
      await ensureProjectMemory();
      const saved = await idb.get(`project-run-checkpoint-v1:${hashWorkspaceScope(activeMemoryWorkspace)}`, null);
      if (
        !saved ||
        saved.version !== 1 ||
        saved.scope !== activeMemoryWorkspace ||
        saved.status === 'complete' ||
        !Array.isArray(saved.tasks) ||
        Date.now() - Number(saved.updatedAt || 0) > 30 * 24 * 60 * 60 * 1000
      ) return null;
      return saved;
    };
    const scheduleProjectRunCheckpoint = () => {
      if (!activeProjectRun) return;
      clearTimeout(projectCheckpointTimer);
      const run = activeProjectRun;
      projectCheckpointTimer = setTimeout(() => {
        saveProjectRunCheckpoint(run).catch((error) => {
          run.checkpointError = String(error?.message || error);
        });
      }, 0);
    };
    const updateProjectMemory = (update = {}) => {
      const write = async () => {
        const memory = await ensureProjectMemory();
        if (update.goal) memory.goal = redactPersistedText(update.goal).slice(0, 700);
        if (update.blueprint) memory.blueprint = redactPersistedText(update.blueprint).slice(0, 3500);
        if (Array.isArray(update.tasks)) {
          if (update.tasks.length > COPILOT_MAX_PROJECT_TASKS) {
            throw new Error(`Project memory exceeds the ${COPILOT_MAX_PROJECT_TASKS}-task graph limit.`);
          }
          if (update.tasks.some((task) =>
            (Array.isArray(task?.dependsOn) ? task.dependsOn.length : 0) > COPILOT_MAX_TASK_DEPENDENCIES
          )) {
            throw new Error(`Project memory contains a task with more than ${COPILOT_MAX_TASK_DEPENDENCIES} dependencies.`);
          }
          memory.tasks = update.tasks.slice(-100).map((task) => ({
            id: String(task.id || '').slice(0, 40),
            title: redactPersistedText(task.title || '').slice(0, 140),
            status: String(task.status || 'pending').slice(0, 20),
            phase: String(task.phase || '').slice(0, 32),
            stage: String(task.stage || '').slice(0, 32),
            files: (Array.isArray(task.files) ? task.files : []).map(String).filter((path) => !isSensitiveCopilotPath(path)).slice(0, 8),
            dependsOn: (Array.isArray(task.dependsOn) ? task.dependsOn : []).map(String).slice(0, COPILOT_MAX_TASK_DEPENDENCIES),
            acceptanceCriteria: redactPersistedText(task.acceptanceCriteria || '').slice(0, 300),
            reviewGate: Boolean(task.reviewGate),
            verification: task.verification && typeof task.verification === 'object'
              ? { status: String(task.verification.status || '').slice(0, 20), checkedAt: Number(task.verification.checkedAt) || 0 }
              : null,
            attempts: clampCopilotInteger(task.attempts, 0, TASK_MAX_ATTEMPTS, 0),
            note: redactPersistedText(task.note || '').slice(0, 240)
          }));
          memory.taskGraph = encodeCopilotTaskGraph(update.tasks);
          memory.notes = update.tasks
            .filter((task) => task.status !== 'pending')
            .slice(-60)
            .map((task) => redactPersistedText(`[${task.status}] ${task.id}: ${String(task.title || '').slice(0, 90)}${task.note ? ` — ${String(task.note).slice(0, 140)}` : ''}`));
        }
        if (update.review && typeof update.review === 'object') {
          memory.review = {
            version: 1,
            updatedAt: Number(update.review.updatedAt) || Date.now(),
            gates: Object.fromEntries(Object.entries(update.review.gates || {}).slice(0, 12).map(([name, gate]) => [
              String(name).slice(0, 32),
              {
                status: String(gate?.status || 'pending').slice(0, 24),
                checkedAt: Number(gate?.checkedAt) || 0,
                summary: redactPersistedText(gate?.summary || '').slice(0, 360)
              }
            ])),
            history: (Array.isArray(update.review.history) ? update.review.history : []).slice(-40).map((entry) => ({
              gate: String(entry.gate || '').slice(0, 32),
              status: String(entry.status || '').slice(0, 24),
              checkedAt: Number(entry.checkedAt) || 0
            }))
          };
        }
        const touched = (Array.isArray(update.changes) ? update.changes : [])
          .map((change) => String(change.path || ''))
          .filter((path) => path && !isSensitiveCopilotPath(path));
        if (touched.length) memory.files = [...new Set([...memory.files, ...touched])].slice(-300);
        if (update.refreshGraph) {
          const eligiblePaths = [...new Set([...ctx.fs.listPaths(), ...(update.stagedMap ? [...update.stagedMap.keys()] : [])])]
            .filter((path) => !isSensitiveCopilotPath(path));
          const allPaths = eligiblePaths.slice(0, 400);
          const known = new Set(allPaths);
          const edges = [];
          for (const path of allPaths) {
            try {
              const content = update.stagedMap?.has(path) ? update.stagedMap.get(path) : await ctx.fs.readFile(path);
              for (const imported of parseFileConnections(path, content).imports) {
                if (imported.resolved && known.has(imported.resolved)) edges.push([path, imported.resolved]);
              }
            } catch {
              /* Keep an incomplete but usable graph when a file is unreadable. */
            }
          }
          memory.graph = encodeCopilotProjectGraph(allPaths, edges);
          memory.graph.truncated = memory.graph.truncated || eligiblePaths.length > allPaths.length;
        }
        memory.updatedAt = Date.now();
        const stored = await idb.set(`project-memory-v2:${hashWorkspaceScope(memory.scope)}`, memory);
        if (!stored) throw new Error('IndexedDB and local storage both rejected the project memory update.');
        return memory;
      };
      const queuedWrite = projectMemoryWriteQueue.then(write, write);
      projectMemoryWriteQueue = queuedWrite.catch((error) => {
        pushDbgLog({
          kind: 'system',
          level: 'warn',
          service: 'project-memory',
          keyId: 'system',
          keyLabel: 'Project Memory',
          model: 'deterministic',
          role: 'PERSIST',
          status: 'FAILED',
          durationMs: 0,
          summary: `Could not persist private project memory: ${String(error?.message || error).slice(0, 180)}`,
          requestPreview: '',
          responsePreview: ''
        });
        throw error;
      });
      return projectMemoryWriteQueue;
    };

    const makeSession = (title = 'New Chat') => ({
      id: `s_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      title,
      updatedAt: Date.now(),
      history: [],
      checkpoints: [],
      noticeBoard: [],
      summary: null
    });

    const savedConfig = { ...ctx.storage.get('config', {}) };
    delete savedConfig.workspaceCheckRunnerToken;
    const initialSession = makeSession('Chat 1');
    let workspaceCheckRunnerToken = '';
    const state = {
      models: ctx.storage.get('models', []),
      extraKeys: ctx.storage.get('extraKeys', {}),
      cooldowns: ctx.storage.get('cooldowns', {}),
      reliability: ctx.storage.get('reliability', {}),
      sessions: [initialSession],
      activeSessionId: initialSession.id,
      mode: ctx.storage.get('mode', 'agent'),
      pinnedModel: ctx.storage.get('pinnedModel', 'auto'),
      autoKeep: ctx.storage.get('autoKeep', false),
      expandedDiffIds: new Set(),
      promptQueue: [],
      pendingImages: [],
      steeringNotes: [],
      recentEdits: [],
      workingSet: ctx.storage.get('workingSet', []),
      noticeDrawerOpen: false,
      workingSetOpen: false,
      busy: false,
      liveStatus: '',
      abortController: null,
      activeGhost: null,
      activeNes: null,
      inlineOpen: false,
      config: {
        applyReviewPolicyVersion: 0,
        cooldownSeconds: 60,
        maxSteps: 12,
        maxOverwriteLines: 90,
        enableBoardParallel: true,
        confirmBeforeApply: true,
        enableReviewer: true,
        enableStreaming: true,
        enableNativeTools: true,
        redactSecrets: true,
        ghostEnabled: true,
        nesEnabled: true,
        enableLiveProbe: true,
        enableNoticeBoard: true,
        enableDeltaContext: true,
        liveMaxFixAttempts: 3,
        ghostDebounceMs: 850,
        timeoutMs: 65000,
        workspaceCheckRunnerUrl: 'http://127.0.0.1:49173',
        customInstructions: '',
        ...savedConfig
      },
      dbg: {
        view: 'matrix',
        paused: false,
        selectedLogId: null,
        filters: {
          kind: 'all',
          service: 'all',
          keyId: 'all',
          model: 'all',
          role: 'all',
          search: '',
          sort: 'newest',
          groupBy: 'none'
        },
        logs: [],
        activeCalls: new Map(),
        keyStats: ctx.storage.get('dbgKeyStats', {}),
        keyAliasMap: ctx.storage.get('dbgKeyAliasMap', {}),
        stats: ctx.storage.get('dbgStats', { toolTurns: 0, savedTokens: 0, noticePosts: 0, tierRoutes: {} })
      }
    };
    const savedReviewPolicyVersion = Number(state.config.applyReviewPolicyVersion);
    const configNeedsMigration = !Number.isFinite(savedReviewPolicyVersion) || savedReviewPolicyVersion < 1;
    if (configNeedsMigration) {
      state.config.confirmBeforeApply = true;
      state.config.applyReviewPolicyVersion = 1;
    }

    const activeSession = () => {
      let s = state.sessions.find((x) => x.id === state.activeSessionId);
      if (!s) {
        s = state.sessions[0] || makeSession('Chat 1');
        if (!state.sessions.length) state.sessions.push(s);
        state.activeSessionId = s.id;
      }
      return s;
    };

    let persistTimer = null;
    const persistNow = () => {
      ctx.storage.set('models', state.models);
      ctx.storage.set('extraKeys', state.extraKeys);
      ctx.storage.set('cooldowns', state.cooldowns);
      ctx.storage.set('reliability', state.reliability);
      ctx.storage.set('mode', state.mode);
      ctx.storage.set('pinnedModel', state.pinnedModel);
      ctx.storage.set('autoKeep', state.autoKeep);
      ctx.storage.set('config', state.config);
      ctx.storage.set('dbgKeyStats', state.dbg.keyStats);
      ctx.storage.set('dbgKeyAliasMap', state.dbg.keyAliasMap);
      ctx.storage.set('workingSet', state.workingSet);
      ctx.storage.set('dbgStats', state.dbg.stats);
      idb.set('sessions', state.sessions.slice(-25));
      idb.set('activeSessionId', state.activeSessionId);
      idb.set('dbgLogs', state.dbg.logs.slice(0, MAX_DBG_LOGS));
    };

    const persist = () => {
      clearTimeout(persistTimer);
      persistTimer = setTimeout(persistNow, 150);
    };
    if (configNeedsMigration) persist();
    const onBeforeUnload = () => {
      clearTimeout(persistTimer);
      persistNow();
    };
    window.addEventListener('beforeunload', onBeforeUnload);

    const esc = (s = '') =>
      String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

    const copyToClipboard = async (value, label) => {
      try {
        if (!navigator.clipboard?.writeText) throw new Error('Clipboard access is unavailable in this browser context.');
        await navigator.clipboard.writeText(String(value ?? ''));
        ctx.ui.toast(`${label} copied`, 'gold');
        return true;
      } catch (err) {
        ctx.ui.toast(`Could not copy ${label.toLowerCase()}: ${err.message}`, 'error');
        return false;
      }
    };

    const maskKey = (k = '') => (k.length <= 10 ? '****' : `${k.slice(0, 6)}…${k.slice(-4)}`);
    const estTokens = (s = '') => Math.ceil(String(s).length / 3.5);
    const SPIN_SVG = `<svg class="cp-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="9" stroke-opacity="0.2"/><path d="M12 3a9 9 0 0 1 9 9" stroke-linecap="round"/></svg>`;

    /* ======================================================================
       2. Secret Redaction & Debugger Telemetry Helpers
       ====================================================================== */
    const KNOWN_KEY_RE =
      /(AQ\.[0-9A-Za-z\-_]{16,}|AIza[0-9A-Za-z\-_]{16,}|gsk_[0-9A-Za-z\-_]{20,}|sk-or-(?:v1-)?[0-9A-Za-z\-_]{20,}|nvapi-[0-9A-Za-z\-_]{20,}|(?:vck_|vercel_)[0-9A-Za-z\-_]{16,}|csk-[0-9A-Za-z\-_]{20,}|co_[0-9A-Za-z\-_]{20,}|sk-[0-9A-Za-z\-_]{24,}|ghp_[0-9A-Za-z]{20,}|[0-9a-fA-F]{16,48}\.[0-9A-Za-z\-_]{10,})/g;

    const isSensitivePath = isSensitiveCopilotPath;
    const redactPersistedText = (text = '') =>
      String(text).replace(KNOWN_KEY_RE, '[REDACTED]').replace(/(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi, '$1[REDACTED]');

    const redactSecrets = (text = '') => {
      if (!state.config.redactSecrets || !text) return text;
      return String(text)
        .replace(KNOWN_KEY_RE, (m) => `[REDACTED:${maskKey(m)}]`)
        .replace(/(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi, '$1[REDACTED]');
    };

    const getKeyBadge = (rawKey = '', service = '') => {
      if (!rawKey) return { keyId: 'unknown', shortLabel: 'no-key', maskedKey: 'no-key', service };
      let hash = 2166136261;
      for (let i = 0; i < rawKey.length; i++) {
        hash ^= rawKey.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      const fp = (hash >>> 0).toString(36);
      if (!state.dbg.keyAliasMap[fp]) {
        const num = Object.keys(state.dbg.keyAliasMap).length + 1;
        state.dbg.keyAliasMap[fp] = `K${num}`;
      }
      const alias = state.dbg.keyAliasMap[fp];
      return {
        keyId: `${alias}:${fp}`,
        shortLabel: `${alias} (${maskKey(rawKey)})`,
        maskedKey: maskKey(rawKey),
        service
      };
    };

    let dbgRefreshScheduled = false;
    const scheduleDbgRefresh = () => {
      if (dbgRefreshScheduled) return;
      dbgRefreshScheduled = true;
      requestAnimationFrame(() => {
        dbgRefreshScheduled = false;
        renderRightDebugTab();
        if (dbgOverlayEl?.isConnected) renderFullDebuggerContent();
      });
    };

    const pushDbgLog = (entry) => {
      if (state.dbg.paused) return;
      state.dbg.logs.unshift({
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        ts: Date.now(),
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        tokensEstimated: true,
        costUsd: 0,
        protocol: '',
        tier: '',
        endpoint: '',
        toolCalls: 0,
        curlCommand: '',
        ...entry
      });
      if (state.dbg.logs.length > MAX_DBG_LOGS) state.dbg.logs.length = MAX_DBG_LOGS;
      scheduleDbgRefresh();
    };

    /* ======================================================================
       2A. Persistent Notice Board (Copilot's Live Session Memory) & Working Set
       ======================================================================
       Structured, deduplicated, per-session board (sess.noticeBoard) that all
       tiers/models share as one living source of truth. Deterministic hooks
       auto-post wiring failures, live-tab runtime errors and breaking export
       changes; AI agents post via the update_notice_board tool or the
       <<<AURELIA_NOTICE>>> tag. A compact digest is injected into every
       Ask / Edit / Agent / Inline / Live-Probe prompt. */
    const NOTICE_TYPES = ['DECISION', 'CONTRACT', 'WARNING', 'DISCOVERY', 'BUG_FIX'];

    const getNoticeBoard = () => {
      const sess = activeSession();
      if (!Array.isArray(sess.noticeBoard)) sess.noticeBoard = [];
      return sess.noticeBoard;
    };

    const noticeSig = (text = '') => String(text).toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 180);

    const postNotice = (type, text, meta = {}) => {
      if (!state.config.enableNoticeBoard) return null;
      const cleanType = NOTICE_TYPES.includes(String(type || '').toUpperCase()) ? String(type).toUpperCase() : 'DISCOVERY';
      const cleanText = redactSecrets(String(text || '').trim()).slice(0, 500);
      if (!cleanText) return null;
      const board = getNoticeBoard();
      const textSig = noticeSig(cleanText);
      const sig = `${cleanType}:${textSig}`;
      const existing = board.find((e) =>
        e.sig === sig || (e.type === cleanType && e.sig === textSig)
      );
      if (existing) {
        existing.ts = Date.now();
        existing.count = (existing.count || 1) + 1;
        existing.sig = sig;
        persist();
        renderNoticeBoard();
        return existing;
      }
      const entry = {
        id: `n_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        type: cleanType,
        text: cleanText,
        sig,
        ts: Date.now(),
        count: 1,
        pinned: Boolean(meta.pinned),
        source: String(meta.source || 'system').slice(0, 40)
      };
      board.unshift(entry);
      while (board.length > 60) {
        const idx = board.map((e, i) => (e.pinned ? -1 : i)).filter((i) => i >= 0).pop();
        if (idx === undefined) break;
        board.splice(idx, 1);
      }
      state.dbg.stats.noticePosts++;
      pushDbgLog({
        kind: 'notice',
        level: cleanType === 'WARNING' ? 'warn' : 'ok',
        service: 'notice-board',
        keyId: 'system',
        keyLabel: 'Notice Board',
        model: entry.source,
        role: `NOTICE/${cleanType}`,
        status: 'POSTED',
        durationMs: 0,
        summary: entry.text.slice(0, 160),
        requestPreview: JSON.stringify(meta).slice(0, 300),
        responsePreview: ''
      });
      persist();
      renderNoticeBoard();
      return entry;
    };

    const pinNotice = (id) => {
      const e = getNoticeBoard().find((x) => x.id === id);
      if (e) {
        e.pinned = !e.pinned;
        persist();
        renderNoticeBoard();
      }
    };

    const clearNoticeBoard = () => {
      getNoticeBoard().length = 0;
      persist();
      renderNoticeBoard();
      ctx.ui.toast('Notice Board cleared', 'gold');
    };

    const noticeBoardDigest = (maxChars = 1700) => {
      if (!state.config.enableNoticeBoard) return '';
      const board = getNoticeBoard();
      if (!board.length) return '';
      const pinned = board.filter((e) => e.pinned);
      const rest = board.filter((e) => !e.pinned).slice(0, 12);
      const lines = [...pinned, ...rest].map(
        (e) => `[${e.type}]${e.pinned ? ' (pinned)' : e.count > 1 ? ` (x${e.count})` : ''} ${e.text.slice(0, 220)}`
      );
      return `NOTICE BOARD — shared session memory (${board.length} entries). Obey DECISION/CONTRACT entries; heed WARNING entries:\n${lines.join('\n')}`.slice(0, maxChars);
    };

    /* Working Set: explicit Edit-mode scope, auto-populated from @file mentions,
       open tabs and 1-hop dependencies, editable by the user, live-synced with
       the Task List and the cp-changes-dock. */
    const addToWorkingSet = (paths = []) => {
      const clean = [...new Set(paths.map(String).filter(Boolean))].filter((p) => !isSensitivePath(p));
      let added = 0;
      for (const p of clean) {
        if (!state.workingSet.includes(p) && state.workingSet.length < 40) {
          state.workingSet.push(p);
          added++;
        }
      }
      if (added) {
        persist();
        renderWorkingSet();
      }
      return added;
    };

    const removeFromWorkingSet = (path) => {
      state.workingSet = state.workingSet.filter((p) => p !== path);
      persist();
      renderWorkingSet();
    };

    const syncWorkingSetForEdit = async (goal) => {
      const mentioned = [...String(goal || '').matchAll(/@file:([^\s]+)/gi)].map((m) => m[1]).filter((p) => !isSensitivePath(p));
      if (mentioned.length) {
        addToWorkingSet(mentioned);
        return;
      }
      if (state.workingSet.length) return;
      const seeds = ctx.state.getOpenFiles().filter((p) => !isSensitivePath(p)).slice(0, 8);
      const active = ctx.state.getActiveFile();
      if (active && !isSensitivePath(active)) {
        seeds.push(active);
        try {
          const imp = await getImpactNeighbors(active);
          seeds.push(...imp.imports.slice(0, 4));
        } catch {
          /* skip */
        }
      }
      addToWorkingSet([...new Set(seeds)].slice(0, 12));
    };

    /* ======================================================================
       3. Dual CSV Import & Benchmark Storage Sync
       ====================================================================== */
    const normalizeService = (raw = '') => {
      const s = raw.trim().toLowerCase();
      if (!s) return '';
      if (/gemini|google|aistudio|ai\s*studio|generativelanguage/.test(s)) return 'gemini';
      if (s.includes('groq')) return 'groq';
      if (s.includes('openrouter') || s.includes('open router')) return 'openrouter';
      if (s.includes('cloudflare') || s === 'cf' || s.includes('workers ai')) return 'cloudflare';
      if (s.includes('mistral')) return 'mistral';
      if (s.includes('nvidia') || s.includes('nim')) return 'nvidia';
      if (s.includes('vercel')) return 'vercel';
      if (s.includes('z.ai') || s === 'zai' || s.includes('glm') || s.includes('zhipu')) return 'zai';
      if (s.includes('cohere')) return 'cohere';
      if (s.includes('cerebras')) return 'cerebras';
      if (s.includes('openai')) return 'openai';
      return '';
    };

    const cleanToken = (val = '') => {
      let s = String(val || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
      if (/^bearer\s+/i.test(s)) s = s.replace(/^bearer\s+/i, '').trim();
      const env = s.match(/^[A-Z0-9_]+_?(?:KEY|TOKEN|SECRET)\s*=\s*(.+)$/i);
      if (env) s = env[1].trim();
      s = s.replace(/^['"`]+|['"`]+$/g, '').trim();
      const m = s.match(new RegExp(KNOWN_KEY_RE.source));
      return m ? m[1] : s;
    };

    const detectKeyService = (k) => {
      if (/^(?:AQ\.|AIza)[0-9A-Za-z\-_]{16,}$/.test(k)) return 'gemini';
      if (/^gsk_[0-9A-Za-z\-_]{20,}$/.test(k)) return 'groq';
      if (/^sk-or-(?:v1-)?[0-9A-Za-z\-_]{20,}$/.test(k)) return 'openrouter';
      if (/^nvapi-[0-9A-Za-z\-_]{20,}$/.test(k)) return 'nvidia';
      if (/^(?:vck_|vercel_)[0-9A-Za-z\-_]{16,}$/.test(k)) return 'vercel';
      if (/^[0-9a-fA-F]{16,48}\.[0-9A-Za-z\-_]{10,}$/.test(k)) return 'zai';
      if (/^co_[0-9A-Za-z\-_]{20,}$/.test(k)) return 'cohere';
      if (/^csk-[0-9A-Za-z\-_]{20,}$/.test(k)) return 'cerebras';
      return '';
    };

    const parseCsv = (text) => {
      const clean = text.replace(/^\uFEFF/, '');
      const first = clean.split(/\r?\n/).find((l) => l.trim() && !l.trim().startsWith('#')) || '';
      const delim = [',', ';', '\t'].sort((a, b) => (first.split(b).length - 1) - (first.split(a).length - 1))[0] || ',';
      const rows = [];
      let row = [];
      let field = '';
      let q = false;
      for (let i = 0; i < clean.length; i++) {
        const c = clean[i];
        const n = clean[i + 1];
        if (q) {
          if (c === '"' && n === '"') {
            field += '"';
            i++;
          } else if (c === '"') q = false;
          else field += c;
        } else if (c === '"') q = true;
        else if (c === delim) {
          row.push(field.trim());
          field = '';
        } else if (c === '\r' || c === '\n') {
          if (c === '\r' && n === '\n') i++;
          row.push(field.trim());
          if (row.some((x) => x !== '')) rows.push(row);
          row = [];
          field = '';
        } else field += c;
      }
      row.push(field.trim());
      if (row.some((x) => x !== '')) rows.push(row);
      return rows;
    };

    const importBenchmarkCsv = (text) => {
      const rows = parseCsv(text);
      if (rows.length < 2) return 0;
      const hdr = rows[0].map((h) => h.toLowerCase().trim());
      const col = (name) => hdr.indexOf(name);
      const iSvc = col('service_id');
      const iName = col('service_name');
      const iMod = col('model_id');
      const iEp = col('endpoint_url') >= 0 ? col('endpoint_url') : col('entrypoint_url');
      const iProto = col('request_protocol');
      const iAuthH = col('auth_header');
      const iAuthP = col('auth_prefix');
      const iCors = col('cors_proxy');
      const iStrict = col('strict_format');
      const iCtx = col('context_length');
      const iKeys = col('api_key') >= 0 ? col('api_key') : col('active_api_keys');

      if (iSvc < 0 || iMod < 0 || iEp < 0) {
        throw new Error('Benchmark CSV missing required columns: service_id, model_id, endpoint_url.');
      }

      const map = new Map(state.models.map((m) => [`${m.serviceId}::${m.modelId}`, m]));
      let count = 0;
      for (const r of rows.slice(1)) {
        const serviceId = (r[iSvc] || '').trim();
        const modelId = (r[iMod] || '').trim();
        const endpointUrl = (r[iEp] || '').trim();
        if (!serviceId || !modelId || !endpointUrl) continue;

        const inlineKeys = iKeys >= 0 && r[iKeys] ? r[iKeys].split('|').map(cleanToken).filter(Boolean) : [];
        if (inlineKeys.length) {
          const set = new Set(state.extraKeys[serviceId] || []);
          inlineKeys.forEach((k) => set.add(k));
          state.extraKeys[serviceId] = [...set];
        }

        const key = `${serviceId}::${modelId}`;
        const prev = map.get(key);
        map.set(key, {
          serviceId,
          serviceName: (iName >= 0 ? r[iName] : '') || serviceId,
          modelId,
          endpointUrl,
          protocol: iProto >= 0 ? r[iProto] || 'openai-chat' : 'openai-chat',
          authHeader: iAuthH >= 0 ? r[iAuthH] || 'Authorization' : 'Authorization',
          authPrefix: iAuthP >= 0 ? r[iAuthP] ?? 'Bearer ' : 'Bearer ',
          corsProxy: iCors >= 0 ? r[iCors] || '' : '',
          strictFormat: iStrict >= 0 ? r[iStrict] === 'true' : true,
          contextLength: iCtx >= 0 && r[iCtx] ? Number(r[iCtx]) : null,
          apiKeys: inlineKeys.length ? inlineKeys : prev?.apiKeys || []
        });
        count++;
      }
      state.models = [...map.values()];
      persist();
      return count;
    };

    const importKeysCsv = (text) => {
      const rows = parseCsv(text);
      if (!rows.length) return 0;
      const hdr = rows[0].map((c) => c.toLowerCase().replace(/[^a-z0-9]/g, ''));
      const row0IsData = rows[0].some((c) => Boolean(detectKeyService(c)));
      const hasHdr = !row0IsData && hdr.some((h) => h.includes('key') || h.includes('token') || h.includes('service'));
      const keyCol = hasHdr ? hdr.findIndex((h) => h.includes('key') || h.includes('token') || h.includes('secret')) : -1;
      const svcCol = hasHdr ? hdr.findIndex((h) => ['service', 'provider', 'vendor', 'serviceid'].includes(h)) : -1;

      let added = 0;
      for (const r of hasHdr ? rows.slice(1) : rows) {
        if (!r.length || r[0].startsWith('#')) continue;
        let cand = keyCol >= 0 ? r[keyCol] || '' : '';
        if (!cand || !detectKeyService(cand)) cand = r.find((c) => Boolean(detectKeyService(c))) || cand || r[0];
        let rawKey = cleanToken(cand);
        if (!rawKey) continue;
        if (rawKey.includes(':') && !rawKey.startsWith('http')) {
          const p = rawKey.split(':');
          if (p[0].length >= 20 && p[1].length >= 20) rawKey = p[1];
        }
        let svc = detectKeyService(rawKey) || (svcCol >= 0 ? normalizeService(r[svcCol] || '') : '');
        if (!svc) svc = r.map(normalizeService).find(Boolean) || '';
        if (!svc) continue;

        const set = new Set(state.extraKeys[svc] || []);
        if (!set.has(rawKey)) {
          set.add(rawKey);
          state.extraKeys[svc] = [...set];
          added++;
        }
      }
      persist();
      return added;
    };

    const syncFromBenchmark = (silent = false) => {
      const verified = ctx.storage.raw.get(BENCH_MODELS_KEY, []);
      const benchKeys = ctx.storage.raw.get(BENCH_KEYS_KEY, []);
      let mCount = 0;
      let kCount = 0;

      if (Array.isArray(benchKeys)) {
        for (const k of benchKeys) {
          if (k.authStatus === 'valid' && k.service && k.rawKey) {
            const set = new Set(state.extraKeys[k.service] || []);
            if (!set.has(k.rawKey)) {
              set.add(k.rawKey);
              state.extraKeys[k.service] = [...set];
              kCount++;
            }
          }
        }
      }
      if (Array.isArray(verified) && verified.length) {
        const map = new Map(state.models.map((m) => [`${m.serviceId}::${m.modelId}`, m]));
        for (const m of verified) {
          map.set(`${m.serviceId}::${m.modelId}`, m);
          if (Array.isArray(m.apiKeys)) {
            const set = new Set(state.extraKeys[m.serviceId] || []);
            m.apiKeys.forEach((ak) => set.add(ak));
            state.extraKeys[m.serviceId] = [...set];
          }
          mCount++;
        }
        state.models = [...map.values()];
      }
      persist();
      if (!silent) ctx.ui.toast(`Synced ${mCount} models & ${kCount} keys`, 'gold');
      return { mCount, kCount };
    };

    /* ======================================================================
       4. Live Repo Map, Dependency Graph, BM25 Index & Cross-File Verifier
       ====================================================================== */
    const tokenizeCode = (text = '') =>
      String(text)
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .toLowerCase()
        .split(/[^a-z0-9_]+/)
        .filter((w) => w.length >= 2 && w.length <= 40);

    const resolveRelPath = (fromFile, rel) => {
      const cleanRel = String(rel || '').split('?')[0].split('#')[0].trim();
      if (!cleanRel.startsWith('.')) return null;
      const baseParts = fromFile.split('/');
      baseParts.pop();
      for (const seg of cleanRel.split('/')) {
        if (!seg || seg === '.') continue;
        if (seg === '..') baseParts.pop();
        else baseParts.push(seg);
      }
      return baseParts.join('/');
    };

    const parseFileConnections = (path, content) => {
      const ext = path.split('.').pop()?.toLowerCase() || '';
      const imports = []; // { raw, resolved, named: [], needsDefault: false }
      const reExports = []; // { resolved, star: bool, names: [] }
      const exports = new Set();
      const exportSigs = [];
      let hasDefaultExport = false;
      let usesEsModuleSyntax = false;
      const scriptTags = []; // { raw, resolved, isModule }
      const domIds = new Set();
      const duplicateDomIds = [];
      const domRefs = new Set();
      const cssVars = new Set();
      const customEvents = new Set();

      if (['js', 'mjs', 'ts', 'jsx', 'tsx'].includes(ext)) {
        // Static ES Imports
        for (const m of content.matchAll(/import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/g)) {
          usesEsModuleSyntax = true;
          const spec = m[1].trim();
          const raw = m[2];
          const named = [];
          const braceM = spec.match(/\{([^}]+)\}/);
          if (braceM) {
            for (const part of braceM[1].split(',')) {
              const nm = part.trim().split(/\s+as\s+/i)[0]?.trim();
              if (nm) named.push(nm);
            }
          }
          const preBrace = spec.replace(/\{[^}]*\}/, '').replace(/\*\s+as\s+[\w$]+/, '').replace(/,/g, '').trim();
          const needsDefault = Boolean(preBrace && /^[\w$]+$/.test(preBrace));
          imports.push({ raw, resolved: resolveRelPath(path, raw), named, needsDefault });
        }
        for (const m of content.matchAll(/import\s+['"]([^'"]+)['"]/g)) {
          usesEsModuleSyntax = true;
          imports.push({ raw: m[1], resolved: resolveRelPath(path, m[1]), named: [], needsDefault: false });
        }
        for (const m of content.matchAll(/import\(\s*['"]([^'"]+)['"]\s*\)/g)) {
          imports.push({ raw: m[1], resolved: resolveRelPath(path, m[1]), named: [], needsDefault: false });
        }

        // Re-exports (barrel files)
        for (const m of content.matchAll(/export\s*\*\s*from\s+['"]([^'"]+)['"]/g)) {
          usesEsModuleSyntax = true;
          const resolved = resolveRelPath(path, m[1]);
          imports.push({ raw: m[1], resolved, named: [], needsDefault: false });
          if (resolved) reExports.push({ resolved, star: true, names: [] });
        }
        for (const m of content.matchAll(/export\s*\{([^}]+)\}\s*from\s+['"]([^'"]+)['"]/g)) {
          usesEsModuleSyntax = true;
          const resolved = resolveRelPath(path, m[2]);
          const names = [];
          for (const part of m[1].split(',')) {
            const parts = part.trim().split(/\s+as\s+/i);
            const orig = parts[0]?.trim();
            const expName = (parts[1] || parts[0])?.trim();
            if (orig && orig !== 'default') names.push({ orig, expName });
            if (expName === 'default') hasDefaultExport = true;
            else if (expName) exports.add(expName);
          }
          imports.push({ raw: m[2], resolved, named: names.map((n) => n.orig), needsDefault: false });
          if (resolved) reExports.push({ resolved, star: false, names });
        }

        // ES Exports + Signatures
        if (/export\s+default\b/.test(content)) {
          hasDefaultExport = true;
          usesEsModuleSyntax = true;
        }
        for (const m of content.matchAll(/export\s+(?:async\s+)?(?:function\s+([\w$]+)\s*(\([^)]*\))|class\s+([\w$]+)|(?:const|let|var)\s+([\w$]+))/g)) {
          usesEsModuleSyntax = true;
          const nm = m[1] || m[3] || m[4];
          if (nm) {
            exports.add(nm);
            exportSigs.push(m[2] ? `${nm}${m[2].replace(/\s+/g, ' ').slice(0, 45)}` : nm);
          }
        }
        for (const m of content.matchAll(/export\s*\{([^}]+)\}(?!\s*from)/g)) {
          usesEsModuleSyntax = true;
          for (const part of m[1].split(',')) {
            const parts = part.trim().split(/\s+as\s+/i);
            const expName = (parts[1] || parts[0])?.trim();
            if (expName === 'default') hasDefaultExport = true;
            else if (expName) {
              exports.add(expName);
              if (!exportSigs.some((s) => s === expName || s.startsWith(`${expName}(`))) exportSigs.push(expName);
            }
          }
        }

        // DOM IDs & CustomEvents
        for (const m of content.matchAll(/getElementById\(\s*['"]([A-Za-z0-9_-]+)['"]\s*\)/g)) domRefs.add(m[1]);
        for (const m of content.matchAll(/querySelector(?:All)?\(\s*['"]#([A-Za-z0-9_-]+)['"]\s*\)/g)) domRefs.add(m[1]);
        for (const m of content.matchAll(/\.id\s*=\s*['"]([A-Za-z0-9_-]+)['"]|id=['"]([A-Za-z0-9_-]+)['"]/g)) {
          domIds.add(m[1] || m[2]);
        }
        for (const m of content.matchAll(/new\s+CustomEvent\(\s*['"]([A-Za-z0-9_:-]+)['"]/g)) customEvents.add(m[1]);
      } else if (ext === 'html' || ext === 'htm') {
        for (const m of content.matchAll(/<script\b([^>]*)>/gi)) {
          const attrs = m[1];
          const srcM = attrs.match(/src\s*=\s*['"]([^'"]+)['"]/i);
          if (srcM) {
            const isModule = /type\s*=\s*['"]module['"]/i.test(attrs);
            const resolved = resolveRelPath(path, srcM[1]);
            imports.push({ raw: srcM[1], resolved, named: [], needsDefault: false });
            scriptTags.push({ raw: srcM[1], resolved, isModule });
          }
        }
        for (const m of content.matchAll(/<link\b[^>]*href=['"]([^'"]+)['"][^>]*>/gi)) {
          imports.push({ raw: m[1], resolved: resolveRelPath(path, m[1]), named: [], needsDefault: false });
        }
        for (const m of content.matchAll(/\bid\s*=\s*['"]([A-Za-z0-9_-]+)['"]/gi)) {
          if (domIds.has(m[1]) && !duplicateDomIds.includes(m[1])) duplicateDomIds.push(m[1]);
          domIds.add(m[1]);
        }
      } else if (ext === 'css') {
        for (const m of content.matchAll(/@import\s+(?:url\(\s*)?['"]([^'"]+)['"]/g)) {
          imports.push({ raw: m[1], resolved: resolveRelPath(path, m[1]), named: [], needsDefault: false });
        }
        for (const m of content.matchAll(/(--[a-zA-Z0-9_-]+)\s*:/g)) cssVars.add(m[1]);
      }

      return {
        imports,
        reExports,
        exports: [...exports],
        exportSigs,
        hasDefaultExport,
        usesEsModuleSyntax,
        scriptTags,
        domIds: [...domIds],
        duplicateDomIds,
        domRefs: [...domRefs],
        cssVars: [...cssVars],
        customEvents: [...customEvents]
      };
    };

    const outlineOf = (path, content) => {
      const lines = content.replaceAll('\r\n', '\n').split('\n');
      const ext = path.split('.').pop()?.toLowerCase() || '';
      const hits = [];
      const symbols = [];
      lines.forEach((raw, i) => {
        const l = raw.trim();
        if (!l) return;
        let sym = null;
        if (['js', 'mjs', 'ts', 'jsx', 'tsx'].includes(ext)) {
          const m = l.match(/^(?:export\s+(?:default\s+)?)?(?:async\s+)?(?:(function|class)\s+([\w$]+)|(const|let|var)\s+([\w$]+)\s*=\s*(?:async\s*)?(?:\([^)]*\)\s*=>|function|class|\{))/);
          if (m) sym = { name: m[2] || m[4], kind: m[1] || m[3], line: i + 1, sig: l.slice(0, 95) };
          else {
            const meth = l.match(/^(?:async\s+)?(#?[\w$]+)\s*\([^)]*\)\s*\{$/);
            if (meth && !/^(if|for|while|switch|catch|else)$/.test(meth[1])) {
              sym = { name: meth[1], kind: 'method', line: i + 1, sig: l.slice(0, 90) };
            }
          }
        } else if (ext === 'css' && /^(?:@media|@keyframes|[.#a-zA-Z\[][^{]*\{)/.test(l)) {
          sym = { name: l.replace(/\{.*/, '').trim().slice(0, 60), kind: 'rule', line: i + 1, sig: l.slice(0, 90) };
        } else if (ext === 'html' && /<(?:header|nav|main|section|aside|footer|div\s+id=|script)/i.test(l)) {
          sym = { name: l.slice(0, 50), kind: 'tag', line: i + 1, sig: l.slice(0, 90) };
        } else if (ext === 'md' && /^#{1,4}\s+/.test(l)) {
          sym = { name: l.replace(/^#+\s*/, ''), kind: 'heading', line: i + 1, sig: l.slice(0, 90) };
        } else if (ext === 'json' && /^"[^"]+"\s*:/.test(l) && raw.search(/\S/) <= 2) {
          sym = { name: l.match(/^"([^"]+)"/)?.[1] || l, kind: 'key', line: i + 1, sig: l.slice(0, 90) };
        } else if (ext === 'py' && /^(?:async\s+)?(?:def|class)\s+([\w_]+)/.test(l)) {
          const m = l.match(/^(?:async\s+)?(def|class)\s+([\w_]+)/);
          if (m) sym = { name: m[2], kind: m[1], line: i + 1, sig: l.slice(0, 90) };
        }
        if (sym) {
          symbols.push(sym);
          hits.push(`L${sym.line}: ${sym.sig}`);
        }
      });
      return { total: lines.length, symbols, summary: hits.slice(0, 120).join('\n') || `(${lines.length} lines)` };
    };

    const buildRepoMap = async (stagedMap = null, maxFiles = 120) => {
      const allPaths = [...new Set([...ctx.fs.listPaths(), ...(stagedMap ? [...stagedMap.keys()] : [])])]
        .filter((p) => !isSensitivePath(p));
      const focusPaths = [...state.workingSet, ...ctx.state.getOpenFiles(), ctx.state.getActiveFile()].filter(Boolean);
      const manifestPaths = allPaths.filter((path) =>
        /(?:^|\/)(?:package\.json|tsconfig\.json|jsconfig\.json|pyproject\.toml|requirements\.txt|cargo\.toml|go\.mod|pom\.xml|build\.gradle|composer\.json|gemfile|makefile|dockerfile)$/i.test(path)
      ).slice(0, 12);
      const limit = Math.max(1, Math.trunc(Number(maxFiles) || 120));
      const paths = [...new Set([...focusPaths, ...manifestPaths, ...allPaths])].filter((p) => !isSensitivePath(p)).slice(0, limit);
      if (!paths.length) return '(empty workspace)';

      const parsed = new Map();
      const inboundCount = new Map(paths.map((p) => [p, 0]));
      for (const p of paths) {
        try {
          const c = stagedMap?.has(p) ? stagedMap.get(p) : await ctx.fs.readFile(p);
          const out = outlineOf(p, c);
          const conn = parseFileConnections(p, c);
          parsed.set(p, { out, conn, content: c });
          for (const imp of conn.imports) {
            if (imp.resolved && inboundCount.has(imp.resolved)) {
              inboundCount.set(imp.resolved, inboundCount.get(imp.resolved) + 1);
            }
          }
        } catch {
          /* skip */
        }
      }

      const lines = [];
      for (const [p, { out, conn }] of parsed.entries()) {
        const inDeg = inboundCount.get(p) || 0;
        const isEntry = /\.html?$/i.test(p) || /test/i.test(p);
        const parts = [`${p} (${out.total}L${!isEntry && inDeg === 0 ? ', UNREFERENCED' : ''})`];
        if (conn.exportSigs.length || conn.hasDefaultExport) {
          parts.push(`exports:[${conn.hasDefaultExport ? 'default,' : ''}${conn.exportSigs.slice(0, 14).join(', ')}]`);
        }
        if (conn.imports.length) {
          parts.push(`imports:[${conn.imports.map((i) => i.resolved || i.raw).slice(0, 10).join(', ')}]`);
        }
        if (conn.domIds.length) {
          parts.push(`ids:[${conn.domIds.slice(0, 18).join(',')}]`);
        }
        if (conn.customEvents.length) {
          parts.push(`events:[${conn.customEvents.slice(0, 8).join(',')}]`);
        }
        if (conn.cssVars.length) {
          parts.push(`vars:[${conn.cssVars.slice(0, 10).join(',')}]`);
        }
        lines.push(parts.join(' | '));
      }
      const omitted = Math.max(0, allPaths.length - paths.filter((p) => allPaths.includes(p)).length);
      if (omitted) {
        lines.push(`[Repo map covers ${allPaths.length - omitted}/${allPaths.length} files; inspect omitted files with list_files, search_files, semantic_search, and read_lines.]`);
      }
      const profile = summarizeCopilotProjectProfile(
        [...parsed.entries()].map(([path, value]) => [path, value.content])
      );
      if (profile.languages.length || profile.manifests.length) {
        lines.unshift(
          `PROJECT PROFILE | extensions: ${profile.languages.map((item) => `${item.extension}(${item.files})`).join(', ') || 'unknown'} | package managers: ${profile.packageManagers.join(', ') || 'not detected'} | frameworks: ${profile.frameworks.join(', ') || 'not detected'} | test tools: ${profile.testTools.join(', ') || 'not detected'} | test/spec files: ${profile.testFileCount} | manifests: ${profile.manifests.join(', ') || 'none detected'} | validation scripts discovered (not yet run): ${profile.scripts.join(', ') || 'none'}${profile.unvalidatedLanguages.length ? ` | no built-in validator for: ${profile.unvalidatedLanguages.join(', ')}` : ''}`
        );
      }
      return lines.join('\n');
    };

    const discoverProjectProfile = async (stagedMap = null) => {
      const paths = [...new Set([...ctx.fs.listPaths(), ...(stagedMap ? [...stagedMap.keys()] : [])])]
        .filter((path) => !isSensitivePath(path));
      const entries = [];
      for (const path of paths) {
        const base = path.split('/').pop().toLowerCase();
        let content = '';
        if (base === 'package.json' && entries.filter(([item]) => item.endsWith('/package.json') || item === 'package.json').length < 8) {
          try {
            content = stagedMap?.has(path) ? stagedMap.get(path) : await ctx.fs.readFile(path);
          } catch {
            content = '';
          }
        }
        entries.push([path, content]);
      }
      return summarizeCopilotProjectProfile(entries);
    };

    const getImpactNeighbors = async (targetPath, stagedMap = null) => {
      const paths = [...new Set([...ctx.fs.listPaths(), ...(stagedMap ? [...stagedMap.keys()] : [])])].filter(
        (p) => !isSensitivePath(p)
      );
      const imports = [];
      const importedBy = [];
      for (const p of paths) {
        try {
          const c = stagedMap?.has(p) ? stagedMap.get(p) : await ctx.fs.readFile(p);
          const conn = parseFileConnections(p, c);
          if (p === targetPath) {
            conn.imports.forEach((i) => i.resolved && imports.push(i.resolved));
          } else if (conn.imports.some((i) => i.resolved === targetPath)) {
            importedBy.push(p);
          }
        } catch {
          /* skip */
        }
      }
      return { imports: [...new Set(imports)], importedBy: [...new Set(importedBy)] };
    };

    const findEnclosingBlock = (content, cursorLine) => {
      const lines = content.replaceAll('\r\n', '\n').split('\n');
      const idx = Math.max(0, Math.min(lines.length - 1, cursorLine - 1));
      let start = idx;
      let depth = 0;
      for (let i = idx; i >= Math.max(0, idx - 80); i--) {
        const l = lines[i];
        const opens = (l.match(/\{/g) || []).length;
        const closes = (l.match(/\}/g) || []).length;
        depth += closes - opens;
        if (depth < 0 || /^(?:export\s+)?(?:async\s+)?(?:function|class|const|let)\b/.test(l.trim())) {
          start = i;
          if (depth < 0) break;
        }
      }
      let end = idx;
      let fwd = 0;
      for (let i = start; i < Math.min(lines.length, start + 120); i++) {
        fwd += (lines[i].match(/\{/g) || []).length - (lines[i].match(/\}/g) || []).length;
        end = i;
        if (i > start && fwd <= 0) break;
      }
      return { startLine: start + 1, endLine: Math.max(start + 1, end + 1) };
    };

    const workspaceIndex = {
      docs: new Map(),
      df: new Map(),
      dirty: true,
      indexedCount: 0,
      totalCount: 0,
      removeDocument(path) {
        const previous = this.docs.get(path);
        if (!previous) return;
        for (const term of previous.tf.keys()) {
          const next = (this.df.get(term) || 0) - 1;
          if (next > 0) this.df.set(term, next);
          else this.df.delete(term);
        }
        this.docs.delete(path);
      },
      async rebuild(stagedMap = null) {
        this.docs.clear();
        this.df.clear();
        const allPaths = ctx.fs.listPaths().filter((p) => !isSensitivePath(p));
        const focusPaths = [...state.workingSet, ...ctx.state.getOpenFiles(), ctx.state.getActiveFile()].filter(Boolean);
        const stagedPaths = stagedMap instanceof Map ? [...stagedMap.keys()].filter((p) => !isSensitivePath(p)) : [];
        const paths = [...new Set([...focusPaths, ...stagedPaths, ...allPaths])]
          .filter((p) => !isSensitivePath(p))
          .slice(0, 250);
        this.totalCount = new Set([...allPaths, ...stagedPaths]).size;
        for (const p of paths) {
          await this.indexFile(p, stagedMap?.has(p) ? stagedMap.get(p) : undefined);
        }
        this.indexedCount = this.docs.size;
        this.dirty = false;
      },
      async indexFile(path, contentOverride = undefined) {
        if (isSensitivePath(path)) {
          this.removeDocument(path);
          return;
        }
        try {
          const content = contentOverride === undefined ? await ctx.fs.readFile(path) : String(contentOverride);
          const signature = hashCopilotFileContent(content);
          if (this.docs.get(path)?.signature === signature) return;
          this.removeDocument(path);
          if (content.length > 250000) return;
          const out = outlineOf(path, content);
          const toks = [...tokenizeCode(path), ...tokenizeCode(content)];
          const tf = new Map();
          for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1);
          this.docs.set(path, { tf, len: toks.length || 1, symbols: out.symbols, preview: out.summary, signature });
          for (const term of tf.keys()) this.df.set(term, (this.df.get(term) || 0) + 1);
        } catch {
          this.removeDocument(path);
        }
      },
      async query(q, topK = 6, stagedMap = null, focusPaths = []) {
        if (this.dirty || !this.docs.size) {
          await this.rebuild(stagedMap);
        } else if (stagedMap instanceof Map && stagedMap.size) {
          const focusedPaths = new Set(Array.isArray(focusPaths) ? focusPaths : []);
          const focusedEntries = [...stagedMap.entries()].filter(([path]) => focusedPaths.has(path)).slice(0, 250);
          const recentEntries = [...stagedMap.entries()].slice(-250);
          const remainingLimit = Math.max(0, 250 - focusedEntries.length);
          const remainingEntries = remainingLimit
            ? recentEntries.filter(([path]) => !focusedPaths.has(path)).slice(-remainingLimit)
            : [];
          const stagedEntries = [
            ...focusedEntries,
            ...remainingEntries
          ];
          for (const [path, content] of stagedEntries) {
            await this.indexFile(path, content);
          }
          this.totalCount = new Set([...ctx.fs.listPaths(), ...stagedMap.keys()].filter((path) => !isSensitivePath(path))).size;
          this.indexedCount = this.docs.size;
        }
        const qToks = tokenizeCode(q);
        if (!qToks.length) return [];
        const N = this.docs.size || 1;
        let avgLen = 0;
        for (const d of this.docs.values()) avgLen += d.len;
        avgLen = avgLen / N || 1;
        const k1 = 1.5;
        const b = 0.75;
        const scored = [];
        for (const [path, doc] of this.docs.entries()) {
          let score = 0;
          for (const term of qToks) {
            const freq = doc.tf.get(term) || 0;
            if (!freq) continue;
            const df = this.df.get(term) || 0;
            const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
            score += idf * ((freq * (k1 + 1)) / (freq + k1 * (1 - b + (b * doc.len) / avgLen)));
          }
          if (score > 0) scored.push({ path, score, symbols: doc.symbols, preview: doc.preview });
        }
        return scored.sort((a, b) => b.score - a.score).slice(0, topK);
      }
    };

    const findReferences = async (symbolName, maxHits = 60) => {
      const clean = String(symbolName || '').trim();
      if (!clean) return [];
      const re = new RegExp(`\\b${clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
      const hits = [];
      for (const p of ctx.fs.listPaths()) {
        if (isSensitivePath(p)) continue;
        try {
          const lines = (await ctx.fs.readFile(p)).split('\n');
          for (let i = 0; i < lines.length; i++) {
            if (re.test(lines[i])) {
              hits.push({ path: p, line: i + 1, text: lines[i].trim().slice(0, 140) });
              if (hits.length >= maxHits) return hits;
            }
          }
        } catch {
          /* skip */
        }
      }
      return hits;
    };

    /* ======================================================================
       5. Service Pods, Streaming SSE, Native Tools & Key Rotation
       ====================================================================== */
    const keysFor = (m) => [...new Set([...(state.extraKeys[m.serviceId] || []), ...(m.apiKeys || [])])].filter(Boolean);
    const cdKey = (m, k) => `${m.serviceId}::${m.modelId}::${k}`;

    const isCooling = (m, k) => {
      const exp = state.cooldowns[cdKey(m, k)] || 0;
      if (exp && Date.now() >= exp) {
        delete state.cooldowns[cdKey(m, k)];
        return false;
      }
      return exp > Date.now();
    };

    const setCooling = (m, k, reason = 'rate limit') => {
      const exp = Date.now() + Math.max(5, Number(state.config.cooldownSeconds) || 60) * 1000;
      state.cooldowns[cdKey(m, k)] = exp;
      const kb = getKeyBadge(k, m.serviceId);
      const authenticationFailure = reason === 'authentication';
      const rateLimited = reason === 'rate_limit' || reason === 'rate limit';
      pushDbgLog({
        kind: authenticationFailure ? 'error' : rateLimited ? 'ratelimit' : 'network',
        level: 'warn',
        service: m.serviceId,
        keyId: kb.keyId,
        keyLabel: kb.shortLabel,
        model: m.modelId,
        role: 'Cooldown',
        status: authenticationFailure ? 'KEY REJECTED' : `COOLING: ${String(reason).toUpperCase()}`,
        durationMs: 0,
        summary: authenticationFailure
          ? `Credential rejected; trying another key. Retry after ${new Date(exp).toLocaleTimeString()}`
          : `Provider ${reason} cooldown until ${new Date(exp).toLocaleTimeString()}`,
        requestPreview: `${m.serviceId}::${m.modelId}::${kb.keyId}`,
        responsePreview: ''
      });
      persist();
    };

    const trackReliability = (m, ok) => {
      const key = `${m.serviceId}::${m.modelId}`;
      const r = state.reliability[key] || { ok: 0, fail: 0 };
      if (ok) r.ok++;
      else r.fail++;
      state.reliability[key] = r;
      persist();
    };

    const modelCapabilities = (modelId = '') => {
      const id = modelId.toLowerCase();
      return {
        vision: /gemini-2|gemini-1\.5|gpt-4o|gpt-5|claude-3|claude-4|llama-3\.2.*vision|llama-4|qwen.*vl|pixtral/.test(id),
        fast: /flash|mini|nano|8b|7b|3b|codestral|cerebras|groq|air/.test(id),
        reasoning: /r1|qwq|o1|o3|2\.5-pro|thinking/.test(id),
        tools: !/gemma|3b|1b|nano/.test(id)
      };
    };

    const tierScore = (modelId = '', role = 'coder') => {
      const id = modelId.toLowerCase();
      let s = 100;
      if (/gemini-2\.5-pro|o3|o1|deepseek-r1|deepseek-v3|qwen3-235b|qwen-2\.5-coder-32b|qwen3-coder|qwq|glm-4\.7|glm-4\.6|claude|gpt-5|gpt-4o|mistral-large|codestral|command-a|405b|llama-4|llama-3\.3-70b/.test(id)) {
        s = 360;
      } else if (/gemini-2\.5-flash|gemini-2\.0-flash|glm-4\.5|glm-4-plus|mistral-medium|command-r-plus|70b|72b|32b|27b|coder|devstral/.test(id)) {
        s = 250;
      } else if (/gemma|8b|7b|mini|nano|flash-lite|flash-8b|3b/.test(id)) {
        s = 110;
      }
      if (role === 'ghost' || role === 'nes') {
        if (/coder|codestral|flash|glm-4\.5-air|qwen.*coder/.test(id)) s += 95;
        if (/r1|qwq|2\.5-pro|o1|o3/.test(id)) s -= 70;
      } else if (role === 'planner' || role === 'reviewer') {
        if (/r1|qwq|2\.5-pro|o1|o3|claude|gpt-5|405b|235b/.test(id)) s += 60;
      }
      return s;
    };

    /* Capability-based routing: every cognitive task maps to an optimal model tier
       (GitHub-Copilot-style "right brain for the right job"). Profiles steer
       rankModels scoring, clamp maxTokens on latency-critical roles and tighten
       timeouts for the fast tier. state.pinnedModel, cooldowns, reliability and
       contextLength are always respected by rankModels itself. */
    const ROLE_TIERS = {
      ghost: { name: 'fast', preferFast: true, maxTokens: 400, timeoutMs: 14000 },
      nes: { name: 'fast', preferFast: true, maxTokens: 400, timeoutMs: 16000 },
      router: { name: 'fast', preferFast: true, maxTokens: 512, timeoutMs: 20000 },
      summarize: { name: 'fast', preferFast: true, maxTokens: 512, timeoutMs: 20000 },
      planner: { name: 'reasoning', preferReasoning: true },
      reviewer: { name: 'reasoning', preferReasoning: true },
      oversight: { name: 'reasoning', preferReasoning: true, preferLongContext: true },
      diagnosis: { name: 'reasoning', preferReasoning: true },
      coder: { name: 'coder' },
      scout: { name: 'coder' },
      inline: { name: 'coder' },
      stitcher: { name: 'coder' }
    };
    const roleTierProfile = (role = 'coder') => ROLE_TIERS[role] || { name: 'coder' };

    const pruneExpiredCooldowns = () => {
      const now = Date.now();
      for (const k of Object.keys(state.cooldowns)) {
        if ((state.cooldowns[k] || 0) <= now) delete state.cooldowns[k];
      }
    };

    const rankModels = ({
      role = 'coder',
      reqTokens = 2000,
      excludeIds = [],
      onlyService = null,
      requireVision = false,
      preferFast = false,
      preferReasoning = false,
      preferLongContext = false
    }) => {
      pruneExpiredCooldowns();
      const pinned = state.pinnedModel !== 'auto' ? state.pinnedModel : null;
      const list = state.models
        .filter((m) => !onlyService || m.serviceId === onlyService)
        .filter((m) => !requireVision || modelCapabilities(m.modelId).vision)
        .map((m) => {
          const allKeys = keysFor(m);
          const readyKeys = allKeys.filter((k) => !isCooling(m, k));
          return { model: m, allKeys, readyKeys };
        })
        .filter((c) => c.readyKeys.length > 0)
        .filter((c) => !excludeIds.includes(`${c.model.serviceId}::${c.model.modelId}`))
        .filter((c) => {
          const ctxLen = Number(c.model.contextLength);
          return !ctxLen || Number.isNaN(ctxLen) || ctxLen >= reqTokens * 1.15;
        });

      list.sort((a, b) => {
        const idA = `${a.model.serviceId}::${a.model.modelId}`;
        const idB = `${b.model.serviceId}::${b.model.modelId}`;
        if (!onlyService && pinned && idA === pinned && role !== 'ghost') return -1;
        if (!onlyService && pinned && idB === pinned && role !== 'ghost') return 1;
        const score = (c) => {
          const rel = state.reliability[`${c.model.serviceId}::${c.model.modelId}`] || { ok: 0, fail: 0 };
          let v = tierScore(c.model.modelId, role) + (c.model.strictFormat ? 125 : 0);
          if (Number(c.model.contextLength) >= 100000) v += 45;
          const caps = modelCapabilities(c.model.modelId);
          if (preferFast) {
            if (caps.fast) v += 150;
            if (caps.reasoning) v -= 160;
            else if (!caps.fast && tierScore(c.model.modelId, role) >= 360) v -= 70;
          }
          if (preferReasoning) {
            if (caps.reasoning) v += 130;
            else if (tierScore(c.model.modelId, role) >= 360) v += 70;
            else if (tierScore(c.model.modelId, role) <= 110) v -= 110;
          }
          if (preferLongContext && Number(c.model.contextLength) >= 100000) v += 90;
          return v + rel.ok * 35 - rel.fail * 75;
        };
        return score(b) - score(a);
      });
      return list;
    };

    const getActiveServicePods = (reqTokens = 1000) => {
      const services = new Set(state.models.map((m) => m.serviceId));
      const pods = [];
      for (const svcId of services) {
        const ranked = rankModels({ role: 'coder', reqTokens, onlyService: svcId });
        if (ranked.length) pods.push({ serviceId: svcId, models: ranked });
      }
      return pods;
    };

    // Native edit tools stage changes; the text protocol remains the fallback for endpoints
    // without tool calling and for unusually large file bodies.
    const CP_TOOL_BELT = [
      { type: 'function', function: { name: 'list_files', description: 'List all file paths in the workspace.', parameters: { type: 'object', properties: {} } } },
      { type: 'function', function: { name: 'search_files', description: 'Substring search across workspace files.', parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } } },
      { type: 'function', function: { name: 'semantic_search', description: 'BM25 semantic search across workspace files.', parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } } },
      { type: 'function', function: { name: 'find_references', description: 'Find all references to a symbol across workspace.', parameters: { type: 'object', properties: { symbol: { type: 'string' } }, required: ['symbol'] } } },
      { type: 'function', function: { name: 'get_outline', description: 'Get symbol outline of a file.', parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } } },
      { type: 'function', function: { name: 'read_lines', description: 'Read numbered lines from a file.', parameters: { type: 'object', properties: { path: { type: 'string' }, start: { type: 'integer' }, end: { type: 'integer' } }, required: ['path'] } } },
      {
        type: 'function',
        function: {
          name: 'create_file',
          description: 'Stage a complete new or replacement file in the workspace change set. The file is validated before it can be applied.',
          parameters: {
            type: 'object',
            properties: { path: { type: 'string' }, content: { type: 'string' } },
            required: ['path', 'content']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'patch_file',
          description: 'Stage a precise edit to an existing file. Use search_replace with an exact unique search string, or line_range with 1-based inclusive start/end.',
          parameters: {
            type: 'object',
            properties: {
              path: { type: 'string' },
              mode: { type: 'string', enum: ['search_replace', 'line_range'] },
              start: { type: 'integer' },
              end: { type: 'integer' },
              search: { type: 'string' },
              replace: { type: 'string' }
            },
            required: ['path', 'replace']
          }
        }
      },
      { type: 'function', function: { name: 'get_preview_errors', description: 'Read live HTML preview runtime errors.', parameters: { type: 'object', properties: {} } } },
      { type: 'function', function: { name: 'get_notice_board', description: 'Read the shared Notice Board digest (decisions, contracts, warnings, discoveries, bug fixes).', parameters: { type: 'object', properties: {} } } },
      { type: 'function', function: { name: 'update_notice_board', description: 'Post a durable note (architectural decision, API contract, gotcha, bug fix) to the shared Notice Board used by all agents and the user.', parameters: { type: 'object', properties: { kind: { type: 'string', enum: ['DECISION', 'CONTRACT', 'WARNING', 'DISCOVERY', 'BUG_FIX'] }, text: { type: 'string' }, pinned: { type: 'boolean' } }, required: ['kind', 'text'] } } },
      { type: 'function', function: { name: 'manage_task_list', description: 'Add or update tasks on the shared, dependency-validated project board. Completion is accepted only through the task engine after verification.', parameters: { type: 'object', properties: { action: { type: 'string', enum: ['add', 'update', 'complete', 'fail', 'block', 'reopen'] }, taskId: { type: 'string' }, title: { type: 'string' }, phase: { type: 'string', enum: ['discovery', 'research', 'design', 'foundation', 'skeleton', 'setup', 'implementation', 'module', 'detail', 'integration', 'verification', 'verify', 'review', 'delivery', 'polish'] }, stage: { type: 'string', enum: ['discovery', 'design', 'foundation', 'implementation', 'integration', 'verification', 'review', 'delivery'] }, priority: { type: 'integer', minimum: 0, maximum: 100 }, reviewGate: { type: 'boolean' }, files: { type: 'array', items: { type: 'string' } }, dependsOn: { type: 'array', items: { type: 'string' } }, acceptanceCriteria: { type: 'string' }, note: { type: 'string' } }, required: ['action'] } } },
      {
        type: 'function',
        function: {
          name: 'run_workspace_check',
          description: 'Request a user-confirmed test, lint, typecheck, or build script discovered in the paired root package.json. No arbitrary command text is accepted; requires the local runner connection.',
          parameters: {
            type: 'object',
            properties: { check: { type: 'string', enum: ['test', 'lint', 'typecheck', 'build'] } },
            required: ['check']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'run_live_tab_check',
          description:
            'Boot/reload the AI Live Tab and run deterministic + interactive probes (click / type / submit / assert_dom / eval). Returns full runtime telemetry: errors, warnings, overflowX, broken images, interactive elements, text preview.',
          parameters: {
            type: 'object',
            properties: {
              reload: { type: 'boolean' },
              commands: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    action: { type: 'string', enum: ['click', 'type', 'submit', 'assert_dom', 'eval'] },
                    selector: { type: 'string' },
                    value: { type: 'string' },
                    script: { type: 'string' }
                  }
                }
              }
            }
          }
        }
      }
    ];

    const estimateCostUsd = (modelId = '', pTok = 0, cTok = 0) => {
      const id = modelId.toLowerCase();
      if (/free|:free|groq|cerebras|nvidia|cloudflare/.test(id)) return 0;
      if (/flash|mini|nano|8b/.test(id)) return (pTok * 0.1 + cTok * 0.4) / 1e6;
      if (/pro|4o|sonnet|large|70b|235b/.test(id)) return (pTok * 1.25 + cTok * 5.0) / 1e6;
      return (pTok * 0.5 + cTok * 1.5) / 1e6;
    };

    /* ---- True multi-turn conversation support (v7.4) ----
       Structured message arrays flow natively to OpenAI-compatible endpoints
       (system / user / assistant+tool_calls / tool) and Gemini (contents with
       functionCall / functionResponse parts). Protocols without tool support get
       a deterministic flattened transcript instead of breaking. */
    const redactMsgText = (t) => redactSecrets(String(t ?? ''));

    const flattenConversation = (msgs, sysText = '', userFallback = '') => {
      const lines = [];
      for (const m of msgs || []) {
        if (m.role === 'system') lines.push(`[SYSTEM] ${typeof m.content === 'string' ? m.content : ''}`);
        else if (m.role === 'assistant') {
          const tcs = (m.tool_calls || []).map((tc) => `\n[tool_call ${tc.name}(${JSON.stringify(tc.args ?? {}).slice(0, 300)})]`).join('');
          lines.push(`[ASSISTANT] ${typeof m.content === 'string' ? m.content : ''}${tcs}`);
        } else if (m.role === 'tool') lines.push(`[TOOL RESULT ${m.name || ''}] ${typeof m.content === 'string' ? m.content : ''}`);
        else lines.push(`[USER] ${typeof m.content === 'string' ? m.content : ''}`);
      }
      const transcript = lines.join('\n\n');
      return `${sysText ? `${sysText}\n\n` : ''}CONVERSATION TRANSCRIPT (this endpoint does not support native tool messages):\n${transcript.slice(-14000)}${userFallback ? `\n\n${userFallback}` : ''}`;
    };

    const toOpenAiConv = (msgs) =>
      (msgs || []).map((m) => {
        if (m.role === 'tool') {
          return { role: 'tool', tool_call_id: String(m.tool_call_id ?? m.callId ?? ''), content: redactMsgText(m.content).slice(0, 8000) };
        }
        if (m.role === 'assistant') {
          const out = { role: 'assistant', content: redactMsgText(m.content || '') };
          if (Array.isArray(m.tool_calls) && m.tool_calls.length) {
            out.tool_calls = m.tool_calls.map((tc, i) => ({
              id: tc.id || `tc_${i}`,
              type: 'function',
              function: {
                name: tc.name || tc.function?.name,
                arguments: typeof tc.arguments === 'string' ? tc.arguments : JSON.stringify(tc.args ?? tc.arguments ?? {})
              }
            }));
          }
          return out;
        }
        const imgs = Array.isArray(m.images) ? m.images : [];
        const txt = redactMsgText(m.content);
        return {
          role: m.role === 'system' ? 'system' : 'user',
          content: imgs.length ? [{ type: 'text', text: txt }, ...imgs.map((im) => ({ type: 'image_url', image_url: { url: im.dataUrl } }))] : txt
        };
      });

    const toGeminiConv = (msgs, toolRole) => {
      const contents = [];
      for (const m of msgs || []) {
        if (m.role === 'system') continue; /* merged into systemInstruction */
        if (m.role === 'assistant') {
          const parts = [];
          const txt = redactMsgText(m.content);
          if (txt) parts.push({ text: txt });
          for (const tc of m.tool_calls || []) {
            const fcPart = { functionCall: { name: tc.name, args: tc.args || {} } };
            if (tc.thoughtSignature) fcPart.thoughtSignature = tc.thoughtSignature;
            parts.push(fcPart);
          }
          contents.push({ role: 'model', parts: parts.length ? parts : [{ text: '' }] });
        } else if (m.role === 'tool') {
          let resp;
          try {
            resp = JSON.parse(String(m.content ?? ''));
            if (!resp || typeof resp !== 'object' || Array.isArray(resp)) {
              resp = { result: resp };
            }
          } catch {
            resp = { result: String(m.content ?? '').slice(0, 4000) };
          }
          const frPart = { functionResponse: { name: m.name || 'tool', response: resp } };
          const prev = contents[contents.length - 1];
          if (prev && prev.role === toolRole && Array.isArray(prev.parts) && prev.parts.every((p) => p.functionResponse)) {
            prev.parts.push(frPart);
          } else {
            contents.push({ role: toolRole, parts: [frPart] });
          }
        } else {
          const parts = [{ text: redactMsgText(m.content) }];
          for (const im of m.images || []) parts.push({ inlineData: { mimeType: im.mime || 'image/png', data: im.base64 } });
          contents.push({ role: 'user', parts });
        }
      }
      return contents;
    };

    const callModel = async (m, apiKey, sysPrompt, userPrompt, maxTokens = 8192, roleLabel = 'Coder', opts = {}) => {
      const controller = new AbortController();
      const master = state.abortController?.signal;
      const onAbort = () => controller.abort();
      master?.addEventListener('abort', onAbort, { once: true });
      const timeoutMs = Math.max(6000, Number(opts.timeoutMs) || Number(state.config.timeoutMs) || 65000);
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);

      const proxy = m.corsProxy || '';
      const wrapUrl = (u) => (proxy ? `${proxy}${encodeURIComponent(u)}` : u);
      const safeSys = redactSecrets(sysPrompt);
      const safeUser = redactSecrets(userPrompt);
      const useTools = Boolean(opts.useTools && state.config.enableNativeTools && modelCapabilities(m.modelId).tools && ['openai-chat', 'gemini-generateContent'].includes(m.protocol));
      const useStream = Boolean(opts.onToken && state.config.enableStreaming && !useTools && ['openai-chat', 'gemini-generateContent'].includes(m.protocol));
      const images = Array.isArray(opts.images) ? opts.images : [];
      const conv = Array.isArray(opts.messages) && opts.messages.length ? opts.messages : null;
      let flattenConv = false;
      let geminiToolRole = 'function';
      const tier = opts.tier || '';

      const keyInfo = getKeyBadge(apiKey, m.serviceId);
      const callId = `call_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const t0 = performance.now();

      if (!state.dbg.keyStats[keyInfo.keyId]) {
        state.dbg.keyStats[keyInfo.keyId] = {
          keyId: keyInfo.keyId,
          shortLabel: keyInfo.shortLabel,
          maskedKey: keyInfo.maskedKey,
          service: m.serviceId,
          calls: 0,
          ok: 0,
          errors: 0,
          rateLimits: 0,
          totalMs: 0,
          totalTokens: 0,
          totalCost: 0,
          lastModel: m.modelId,
          lastRole: roleLabel,
          lastStatus: 'ACTIVE',
          lastAt: Date.now()
        };
      }
      const ks = state.dbg.keyStats[keyInfo.keyId];
      ks.calls++;
      ks.lastModel = m.modelId;
      ks.lastRole = roleLabel;
      ks.lastStatus = 'CALLING';
      ks.lastAt = Date.now();

      state.dbg.activeCalls.set(callId, {
        id: callId,
        keyId: keyInfo.keyId,
        shortLabel: keyInfo.shortLabel,
        service: m.serviceId,
        model: m.modelId,
        role: roleLabel,
        tier,
        startedAt: Date.now()
      });
      scheduleDbgRefresh();

      let finalUrl = m.endpointUrl;
      let lastHeaders = {};
      let lastBody = {};
      const buildCurl = (u, h, b) => {
        const maskedH = Object.entries(h)
          .map(([k, v]) => `-H '${k}: ${/auth|key|token|secret/i.test(k) ? maskKey(String(v)) : v}'`)
          .join(' ');
        const safeUrl = String(u || '').replace(/([?&][^=]*(?:key|token|secret|auth)[^=]*)=[^&]*/gi, '$1=***');
        return `curl -X POST '${safeUrl}' ${maskedH} -d '${JSON.stringify(b ?? {}).slice(0, 600)}…'`;
      };

      try {
        const buildBody = (tokLimit, allowTools = useTools) => {
          finalUrl = m.endpointUrl;
          lastHeaders = { 'Content-Type': 'application/json' };

          if (m.protocol === 'gemini-generateContent') {
            finalUrl = `${m.endpointUrl}${useStream ? '?alt=sse&' : '?'}key=${encodeURIComponent(apiKey)}`;
            if (useStream) finalUrl = finalUrl.replace(':generateContent', ':streamGenerateContent');
            let sysText = safeSys;
            let contents;
            if (conv) {
              const convSys = conv.filter((x) => x.role === 'system').map((x) => redactMsgText(x.content));
              sysText = [safeSys, ...convSys].filter(Boolean).join('\n\n');
              contents = toGeminiConv(conv, geminiToolRole);
            } else {
              const parts = [{ text: safeUser }];
              for (const img of images) {
                parts.push({ inlineData: { mimeType: img.mime || 'image/png', data: img.base64 } });
              }
              contents = [{ role: 'user', parts }];
            }
            const b = {
              systemInstruction: { parts: [{ text: sysText }] },
              contents,
              generationConfig: { temperature: 0.1, maxOutputTokens: tokLimit }
            };
            if (allowTools) {
              b.tools = [{
                functionDeclarations: CP_TOOL_BELT.map((t) => ({
                  name: t.function.name,
                  description: t.function.description,
                  parameters: t.function.parameters
                }))
              }];
            }
            return b;
          }

          if (m.protocol === 'cloudflare-ai-run') {
            lastHeaders.Authorization = `Bearer ${apiKey}`;
            return {
              messages: [
                { role: 'system', content: safeSys },
                { role: 'user', content: conv ? flattenConversation(conv, safeSys, safeUser) : safeUser }
              ],
              max_tokens: tokLimit,
              temperature: 0.1
            };
          }

          lastHeaders[m.authHeader || 'Authorization'] = `${m.authPrefix ?? 'Bearer '}${apiKey}`;
          if (m.serviceId === 'openrouter') {
            lastHeaders['HTTP-Referer'] = location.origin;
            lastHeaders['X-Title'] = 'Aurelia Copilot';
          }
          const userContent = images.length
            ? [{ type: 'text', text: safeUser }, ...images.map((img) => ({ type: 'image_url', image_url: { url: img.dataUrl } }))]
            : safeUser;
          const b = {
            model: m.modelId,
            messages:
              conv && !flattenConv
                ? toOpenAiConv(conv)
                : [
                    { role: 'system', content: safeSys },
                    { role: 'user', content: flattenConv && conv ? flattenConversation(conv, safeSys, safeUser) : userContent }
                  ],
            max_tokens: tokLimit,
            temperature: 0.1
          };
          if (useStream) b.stream = true;
          if (allowTools) {
            b.tools = CP_TOOL_BELT;
            b.tool_choice = 'auto';
          }
          return b;
        };

        const sendFetch = async (payload) => {
          lastBody = payload;
          let res;
          try {
            res = await fetch(wrapUrl(finalUrl), { method: 'POST', headers: lastHeaders, body: JSON.stringify(payload), signal: controller.signal });
          } catch (err) {
            if (master?.aborted) throw new DOMException('Aborted', 'AbortError');
            const e = new Error(timedOut ? 'Timeout' : err.message);
            e.retryable = true;
            throw e;
          }
          if (!res.ok) {
            const raw = await res.text();
            const e = new Error(`HTTP ${res.status}: ${raw.slice(0, 220)}`);
            e.status = res.status;
            e.rawResponse = raw;
            e.retryable =
              [429, 502, 503, 504, 529].includes(res.status) ||
              /rate.?limit|overload|capacity|high demand|resource_exhausted/i.test(raw);
            throw e;
          }
          return res;
        };

        let res;
        try {
          res = await sendFetch(buildBody(maxTokens, useTools));
        } catch (err) {
          if (err.status === 400 && /thought_signature|thoughtSignature|tool|function|max_tokens|maxOutputTokens|max_completion_tokens|temperature|range|role|contents|message/i.test(err.message)) {
            let retryBody;
            if (conv && /thought_signature|thoughtSignature/i.test(err.message)) {
              /* Mid-loop recovery: missing thoughtSignature on functionCall — flatten history & fall back to text tools */
              flattenConv = true;
              retryBody = buildBody(Math.min(maxTokens, 4096), false);
            } else if (m.protocol === 'gemini-generateContent' && conv && /role|contents/i.test(err.message) && !/functionDeclarations|parameters/i.test(err.message)) {
              /* Mid-loop recovery: some Gemini revisions only accept functionResponse parts under role 'user' */
              geminiToolRole = 'user';
              retryBody = buildBody(Math.min(maxTokens, 4096), useTools);
            } else if (conv && !flattenConv && /message|role|contents/i.test(err.message) && !/tool|function/i.test(err.message)) {
              /* Mid-loop recovery: strict endpoints reject tool/assistant-tool_calls messages — flatten once */
              flattenConv = true;
              retryBody = buildBody(Math.min(maxTokens, 4096), useTools);
            } else {
              const retryTools = /tool|function/i.test(err.message) ? false : useTools;
              retryBody = buildBody(Math.min(maxTokens, 4096), retryTools);
              if (m.protocol === 'openai-chat' && /max_completion_tokens|temperature/i.test(err.message)) {
                delete retryBody.max_tokens;
                delete retryBody.temperature;
                retryBody.max_completion_tokens = Math.min(maxTokens, 4096);
              }
            }
            res = await sendFetch(retryBody);
          } else throw err;
        }

        let result = { text: '', truncated: false, toolCalls: [], usage: null };

        if (useStream && res.body && (res.headers.get('content-type') || '').includes('text/event-stream')) {
          const reader = res.body.getReader();
          const dec = new TextDecoder();
          let buf = '';
          let fullText = '';
          const processSsePayload = (payload) => {
            if (!payload || payload === '[DONE]') return;
            try {
              const j = JSON.parse(payload);
              if (m.protocol === 'gemini-generateContent') {
                const cand = j?.candidates?.[0];
                const parts = cand?.content?.parts || [];
                const chunk = parts.filter((p) => !p.thought).map((p) => p.text || '').join('');
                if (chunk) {
                  fullText += chunk;
                  opts.onToken?.(fullText, chunk);
                }
                const fcParts = parts.filter((p) => p.functionCall);
                for (const p of fcParts) {
                  result.toolCalls.push({
                    id: `gc_${result.toolCalls.length}_${p.functionCall.name}`,
                    name: p.functionCall.name,
                    args: p.functionCall.args || {},
                    thoughtSignature: p.thoughtSignature || p.thought_signature || undefined
                  });
                }
                if (cand?.finishReason === 'MAX_TOKENS') result.truncated = true;
                if (j.usageMetadata) {
                  result.usage = {
                    prompt: j.usageMetadata.promptTokenCount || 0,
                    completion: j.usageMetadata.candidatesTokenCount || 0,
                    total: j.usageMetadata.totalTokenCount || 0
                  };
                }
              } else {
                const ch = j?.choices?.[0];
                const delta = ch?.delta?.content || '';
                if (delta) {
                  fullText += delta;
                  opts.onToken?.(fullText, delta);
                }
                if (ch?.finish_reason === 'length') result.truncated = true;
                if (j.usage) {
                  result.usage = {
                    prompt: j.usage.prompt_tokens || 0,
                    completion: j.usage.completion_tokens || 0,
                    total: j.usage.total_tokens || 0
                  };
                }
              }
            } catch {
              /* Ignore malformed SSE events. */
            }
          };
          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              buf += dec.decode(value, { stream: true });
              const parsed = extractCopilotSseData(buf);
              buf = parsed.remainder;
              parsed.data.forEach(processSsePayload);
            }
            const trailing = extractCopilotSseData(buf + dec.decode(), true);
            trailing.data.forEach(processSsePayload);
            result.text = fullText;
          } finally {
            reader.cancel().catch(() => {});
          }
        } else {
          const data = await res.json();
          if (m.protocol === 'gemini-generateContent') {
            const cand = data?.candidates?.[0];
            const parts = cand?.content?.parts || [];
            const text = (parts.filter((p) => !p.thought).length ? parts.filter((p) => !p.thought) : parts).map((p) => p.text || '').join('');
            const fc = parts.filter((p) => p.functionCall).map((p, i) => ({ id: `gc_${i}_${p.functionCall.name}`, name: p.functionCall.name, args: p.functionCall.args || {}, thoughtSignature: p.thoughtSignature || p.thought_signature || undefined }));
            result.text = text;
            result.toolCalls = fc;
            result.truncated = cand?.finishReason === 'MAX_TOKENS';
            if (data.usageMetadata) {
              result.usage = {
                prompt: data.usageMetadata.promptTokenCount || 0,
                completion: data.usageMetadata.candidatesTokenCount || 0,
                total: data.usageMetadata.totalTokenCount || 0
              };
            }
          } else if (m.protocol === 'cohere-v2-chat') {
            result.text = (data?.message?.content || []).map((c) => c.text || '').join('');
            result.truncated = data?.finish_reason === 'MAX_TOKENS';
          } else if (m.protocol === 'cloudflare-ai-run') {
            result.text = String(data?.result?.response ?? data?.choices?.[0]?.message?.content ?? '');
          } else {
            const choice = data?.choices?.[0];
            const msg = choice?.message;
            result.text =
              typeof msg?.content === 'string'
                ? msg.content
                : Array.isArray(msg?.content)
                ? msg.content.map((p) => p.text || '').join('')
                : '';
            if (Array.isArray(msg?.tool_calls)) {
              result.toolCalls = msg.tool_calls.map((tc, i) => {
                let args = {};
                try {
                  args = JSON.parse(tc.function?.arguments || '{}');
                } catch {
                  /* ignore */
                }
                return { id: tc.id || `tc_${i}`, name: tc.function?.name, args };
              });
            }
            result.truncated = choice?.finish_reason === 'length';
            if (data.usage) {
              result.usage = {
                prompt: data.usage.prompt_tokens || 0,
                completion: data.usage.completion_tokens || 0,
                total: data.usage.total_tokens || 0
              };
            }
          }
        }

        const pTok = result.usage?.prompt || estTokens(safeSys + safeUser + (conv ? JSON.stringify(conv).slice(0, 40000) : ''));
        const cTok = result.usage?.completion || estTokens(result.text + JSON.stringify(result.toolCalls));
        const tTok = result.usage?.total || pTok + cTok;
        const costUsd = estimateCostUsd(m.modelId, pTok, cTok);
        const durationMs = Math.round(performance.now() - t0);

        ks.ok++;
        ks.totalMs += durationMs;
        ks.totalTokens += tTok;
        ks.totalCost += costUsd;
        ks.lastStatus = 'OK';

        pushDbgLog({
          kind: 'api',
          level: 'ok',
          service: m.serviceId,
          keyId: keyInfo.keyId,
          keyLabel: keyInfo.shortLabel,
          model: m.modelId,
          role: roleLabel,
          tier,
          protocol: m.protocol,
          endpoint: finalUrl.replace(/([?&][^=]*(?:key|token|secret|auth)[^=]*)=[^&]*/gi, '$1=***'),
          status: 'HTTP 200',
          durationMs,
          promptTokens: pTok,
          completionTokens: cTok,
          totalTokens: tTok,
          tokensEstimated: !result.usage,
          costUsd,
          toolCalls: result.toolCalls.length,
          summary: `${roleLabel} completed (${result.toolCalls.length ? `${result.toolCalls.length} tools` : `${cTok} tok`})`,
          requestPreview: safeUser.slice(0, 1500),
          responsePreview: (result.text || JSON.stringify(result.toolCalls)).slice(0, 2000),
          curlCommand: buildCurl(finalUrl, lastHeaders, lastBody)
        });
        return result;
      } catch (err) {
        const durationMs = Math.round(performance.now() - t0);
        ks.totalMs += durationMs;
        const failure = classifyCopilotProviderFailure(err);
        const is429 = failure.category === 'rate_limit';
        if (is429) ks.rateLimits++;
        ks.errors++;
        ks.lastStatus = err.name === 'AbortError' ? 'ABORTED' : err.status ? `HTTP ${err.status}` : 'ERROR';
        pushDbgLog({
          kind: is429 ? 'ratelimit' : failure.category === 'network' ? 'network' : 'error',
          level: failure.retryable ? 'warn' : 'error',
          service: m.serviceId,
          keyId: keyInfo.keyId,
          keyLabel: keyInfo.shortLabel,
          model: m.modelId,
          role: roleLabel,
          tier,
          protocol: m.protocol,
          endpoint: finalUrl.replace(/([?&][^=]*(?:key|token|secret|auth)[^=]*)=[^&]*/gi, '$1=***'),
          status: err.name === 'AbortError' ? 'ABORTED' : err.status ? `HTTP ${err.status}` : 'NETWORK',
          durationMs,
          promptTokens: estTokens(safeSys + safeUser),
          completionTokens: 0,
          totalTokens: estTokens(safeSys + safeUser),
          tokensEstimated: true,
          summary: `[${failure.category}] ${err.message}`,
          requestPreview: safeUser.slice(0, 1500),
          responsePreview: String(err.rawResponse || err.message).slice(0, 2000),
          curlCommand: buildCurl(finalUrl, lastHeaders, lastBody)
        });
        throw err;
      } finally {
        clearTimeout(timer);
        master?.removeEventListener('abort', onAbort);
        state.dbg.activeCalls.delete(callId);
        scheduleDbgRefresh();
      }
    };

    let keyRrCounter = 0;
    const askPool = async ({
      role = 'coder',
      roleLabel = null,
      sysPrompt,
      userPrompt,
      messages = null,
      maxTokens = 8192,
      excludeIds = [],
      preferredService = null,
      useTools = false,
      onToken = null,
      images = [],
      timeoutMs = null,
      stickyModel = null
    }) => {
      /* Capability-based routing: the role's tier profile steers model ranking,
         clamps maxTokens on latency-critical roles and tightens timeouts. */
      const profile = roleTierProfile(role);
      const tier = profile.name;
      if (profile.maxTokens) maxTokens = Math.min(maxTokens, profile.maxTokens);
      const effTimeout = Number(timeoutMs) || profile.timeoutMs || null;
      const convText = Array.isArray(messages) ? messages.map((m) => (typeof m.content === 'string' ? m.content : '')).join('\n') : '';
      const reqTokens = estTokens(sysPrompt + userPrompt + convText);
      const requireVision = images.length > 0;
      const rankOpts = {
        role,
        reqTokens,
        excludeIds,
        requireVision,
        preferFast: Boolean(profile.preferFast),
        preferReasoning: Boolean(profile.preferReasoning),
        preferLongContext: Boolean(profile.preferLongContext)
      };
      const localList = preferredService ? rankModels({ ...rankOpts, onlyService: preferredService }) : [];
      const globalList = rankModels(rankOpts);
      const seen = new Set();
      let candidates = [...localList, ...globalList].filter((c) => {
        const k = `${c.model.serviceId}::${c.model.modelId}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
      if (!candidates.length) candidates = rankModels({ ...rankOpts, reqTokens: 500 });
      if (!candidates.length && requireVision) candidates = rankModels({ ...rankOpts, reqTokens: 500, requireVision: false });
      if (!candidates.length) {
        throw new Error(
          state.models.length
            ? 'All models are cooling down. Wait a moment or clear cooldowns in Setup.'
            : 'No models configured yet. Click Setup to load your Benchmark & Keys CSVs.'
        );
      }
      /* Multi-turn continuity: keep the same model serving a conversation when possible. */
      if (stickyModel) {
        const stickyKey = typeof stickyModel === 'string'
          ? stickyModel
          : `${stickyModel.serviceId}::${stickyModel.modelId}`;
        const idx = candidates.findIndex((c) => `${c.model.serviceId}::${c.model.modelId}` === stickyKey);
        if (idx > 0) candidates.unshift(candidates.splice(idx, 1)[0]);
      }
      state.dbg.stats.tierRoutes[tier] = (state.dbg.stats.tierRoutes[tier] || 0) + 1;
      const tierTag = tier !== 'coder' ? ` [${tier}]` : '';
      const loggedRole = `${roleLabel || role}${tierTag}`;
      const microBackoff = (attempt) =>
        new Promise((r) => setTimeout(r, Math.min(2000, 180 * Math.pow(2, Math.min(attempt, 4))) + Math.floor(Math.random() * 220)));

      const attemptPool = async (pool) => {
        let lastErr = null;
        let sawRetryable = false;
        for (const c of pool) {
          const startOffset = keyRrCounter++ % c.readyKeys.length;
          for (let i = 0; i < c.readyKeys.length; i++) {
            const k = c.readyKeys[(startOffset + i) % c.readyKeys.length];
            if (state.abortController?.signal.aborted) throw new DOMException('Aborted', 'AbortError');
            try {
              const out = await callModel(c.model, k, sysPrompt, userPrompt, maxTokens, loggedRole, {
                useTools,
                onToken,
                images,
                messages,
                timeoutMs: effTimeout,
                tier
              });
              if ((!out.text || !out.text.trim()) && !out.toolCalls?.length) throw new Error('Empty response');
              trackReliability(c.model, true);
              return {
                ok: true,
                data: { text: out.text, truncated: out.truncated, toolCalls: out.toolCalls || [], model: c.model, tier }
              };
            } catch (err) {
              if (err.name === 'AbortError') throw err;
              lastErr = err;
              const failure = classifyCopilotProviderFailure(err);
              if (failure.retryable) {
                sawRetryable = true;
                trackReliability(c.model, false);
                if (failure.cooldown) setCooling(c.model, k, failure.category);
                updateHeaderMeta();
                await microBackoff(i);
                continue;
              }
              if (failure.category === 'authentication') {
                trackReliability(c.model, false);
                if (failure.cooldown) setCooling(c.model, k, failure.category);
                updateHeaderMeta();
                continue;
              }
              trackReliability(c.model, false);
              break;
            }
          }
        }
        return { ok: false, lastErr, sawRetryable };
      };

      let attempt = await attemptPool(candidates);
      if (attempt.ok) return attempt.data;
      /* Retry transient provider failures once after cooldowns and re-ranking. */
      if (attempt.sawRetryable && classifyCopilotProviderFailure(attempt.lastErr || {}).retryable) {
        await new Promise((r) => setTimeout(r, 900 + Math.floor(Math.random() * 700)));
        pruneExpiredCooldowns();
        const retryPool = rankModels({ ...rankOpts, excludeIds: [] });
        if (retryPool.length) {
          pushDbgLog({
            kind: 'network',
            level: 'warn',
            service: 'pool',
            keyId: 'system',
            keyLabel: 'Key Pool',
            model: `${retryPool.length} models`,
            role: `Transient retry [${tier}]`,
            status: 'RETRY',
            durationMs: 0,
            summary: 'Transient provider failure — re-ranked pool after jittered micro-backoff',
            requestPreview: '',
            responsePreview: ''
          });
          const retryAttempt = await attemptPool(retryPool);
          if (retryAttempt.ok) return retryAttempt.data;
          attempt = retryAttempt;
        }
      }
      throw attempt.lastErr || new Error('All candidate models failed.');
    };

    const probeProviderHealth = async () => {
      const services = [...new Set(state.models.map((model) => model.serviceId))].slice(0, 8);
      if (!services.length) {
        ctx.ui.toast('No configured provider services to probe.', 'error');
        return;
      }
      const approved = await ctx.ui.confirm({
        title: 'Probe Provider Connectivity',
        message: `Send up to two small requests per configured provider (text response and a non-executed list_files tool-call probe), for up to ${services.length} service(s). This may incur API charges. Continue only if you trust these providers and keys.`,
        confirmLabel: 'Probe providers'
      });
      if (!approved) return;
      const results = [];
      for (const serviceId of services) {
        const candidate = rankModels({ role: 'router', reqTokens: 80, onlyService: serviceId })[0];
        const apiKey = candidate?.readyKeys?.[0];
        if (!candidate || !apiKey) {
          results.push(`${serviceId}: no ready model/key`);
          continue;
        }
        try {
          const result = await callModel(
            candidate.model,
            apiKey,
            'Provider connectivity probe. Reply with exactly AURELIA_OK.',
            'AURELIA_OK',
            24,
            'Provider Health Probe',
            { timeoutMs: 12000 }
          );
          if (!/^\s*AURELIA_OK\s*$/i.test(result.text)) {
            trackReliability(candidate.model, false);
            results.push(`${serviceId}: reachable, but returned an unexpected response`);
            continue;
          }
          const toolResult = await callModel(
            candidate.model,
            apiKey,
            'You are testing whether this endpoint can return native function calls. Call the list_files function with no arguments. Do not answer in prose.',
            'Call list_files now. Do not execute the function; only return the function call.',
            80,
            'Provider Tool Probe',
            { timeoutMs: 12000, useTools: true }
          );
          const toolCalling = (toolResult.toolCalls || []).some((toolCall) => toolCall.name === 'list_files');
          trackReliability(candidate.model, toolCalling);
          results.push(toolCalling
            ? `${serviceId}: text + tool calling verified (${candidate.model.modelId})`
            : `${serviceId}: text reachable; native tool calling not verified (${candidate.model.modelId})`);
        } catch (error) {
          const failure = classifyCopilotProviderFailure(error);
          trackReliability(candidate.model, false);
          if (failure.cooldown) setCooling(candidate.model, apiKey, failure.category);
          results.push(`${serviceId}: ${failure.category} — ${redactSecrets(String(error?.message || error)).slice(0, 120)}`);
        }
      }
      ctx.ui.toast(results.join('\n'), results.every((result) => result.includes('text + tool calling verified')) ? 'gold' : 'error');
    };

    /* ======================================================================
       6. Deterministic Code Stack: 3-Tier Patch, Cross-File Verifier & Stitcher
       ====================================================================== */
    const numberLines = (content, start = 1, end = null) => {
      const lines = content.replaceAll('\r\n', '\n').split('\n');
      const s = Math.max(1, start);
      const e = Math.min(lines.length, end || Math.min(lines.length, s + 249));
      const out = [];
      for (let i = s; i <= e; i++) out.push(`${String(i).padStart(4, '0')} | ${lines[i - 1]}`);
      return { total: lines.length, start: s, end: e, text: out.join('\n') };
    };

    const computeDiff = (beforeText, afterText) => {
      const a = beforeText.replaceAll('\r\n', '\n').split('\n');
      const b = afterText.replaceAll('\r\n', '\n').split('\n');
      if (a.length * b.length > 350000) {
        let i = 0;
        while (i < a.length && i < b.length && a[i] === b[i]) i++;
        let ae = a.length - 1;
        let be = b.length - 1;
        while (ae >= i && be >= i && a[ae] === b[be]) {
          ae--;
          be--;
        }
        const res = [{ type: 'hdr', text: `@@ L${i + 1} -> L${i + 1} @@` }];
        for (let k = i; k <= ae; k++) res.push({ type: 'del', text: `- ${a[k]}` });
        for (let k = i; k <= be; k++) res.push({ type: 'add', text: `+ ${b[k]}` });
        return { lines: res, added: Math.max(0, be - i + 1), removed: Math.max(0, ae - i + 1) };
      }

      const n = a.length;
      const m = b.length;
      const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
      for (let i = n - 1; i >= 0; i--) {
        for (let j = m - 1; j >= 0; j--) {
          dp[i][j] = a[i] === b[j] ? 1 + dp[i + 1][j + 1] : Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
      }
      const ops = [];
      let i = 0;
      let j = 0;
      let added = 0;
      let removed = 0;
      while (i < n && j < m) {
        if (a[i] === b[j]) {
          ops.push({ type: 'ctx', la: i + 1, lb: j + 1, text: `  ${a[i]}` });
          i++;
          j++;
        } else if (dp[i + 1][j] >= dp[i][j + 1]) {
          ops.push({ type: 'del', la: i + 1, lb: j + 1, text: `- ${a[i]}` });
          removed++;
          i++;
        } else {
          ops.push({ type: 'add', la: i + 1, lb: j + 1, text: `+ ${b[j]}` });
          added++;
          j++;
        }
      }
      while (i < n) {
        ops.push({ type: 'del', la: ++i, lb: j + 1, text: `- ${a[i - 1]}` });
        removed++;
      }
      while (j < m) {
        ops.push({ type: 'add', la: i + 1, lb: ++j, text: `+ ${b[j - 1]}` });
        added++;
      }

      const keep = new Set();
      ops.forEach((op, idx) => {
        if (op.type !== 'ctx') {
          for (let d = -2; d <= 2; d++) if (idx + d >= 0 && idx + d < ops.length) keep.add(idx + d);
        }
      });
      const out = [];
      let inHunk = false;
      for (let idx = 0; idx < ops.length; idx++) {
        if (keep.has(idx)) {
          if (!inHunk) {
            out.push({ type: 'hdr', text: `@@ L${ops[idx].la} -> L${ops[idx].lb} @@` });
            inHunk = true;
          }
          out.push({ type: ops[idx].type, text: ops[idx].text });
        } else inHunk = false;
      }
      return { lines: out, added, removed };
    };

    const strSim = (a, b) => {
      if (a === b) return 1;
      if (!a || !b) return 0;
      const la = a.length;
      const lb = b.length;
      if (Math.abs(la - lb) > Math.max(la, lb) * 0.5) return 0;
      let matches = 0;
      const setB = new Set(b.split(/\s+/));
      for (const w of a.split(/\s+/)) if (setB.has(w)) matches++;
      return (2 * matches) / (a.split(/\s+/).length + setB.size || 1);
    };

    const applyPatch = (original, spec) => {
      const content = String(original || '').replace(/^\uFEFF/, '').replaceAll('\r\n', '\n');
      const lines = content.split('\n');
      if (spec.mode === 'line_range') {
        const s = Number(spec.start);
        const e = Number(spec.end);
        if (!Number.isInteger(s) || !Number.isInteger(e) || s < 1 || e < s || e > lines.length) {
          return { ok: false, error: `Invalid line range L${s}-L${e} (${lines.length} lines).` };
        }
        return { ok: true, content: [...lines.slice(0, s - 1), ...spec.replace.replaceAll('\r\n', '\n').split('\n'), ...lines.slice(e)].join('\n') };
      }

      const search = String(spec.search || '').replaceAll('\r\n', '\n');
      const replace = String(spec.replace || '').replaceAll('\r\n', '\n');
      if (!search) return { ok: false, error: 'Empty SEARCH block.' };

      const idx = content.indexOf(search);
      if (idx !== -1) {
        if (content.indexOf(search, idx + 1) !== -1) {
          return { ok: false, error: 'SEARCH matched multiple spots; include 2-3 context lines.' };
        }
        return { ok: true, content: content.slice(0, idx) + replace + content.slice(idx + search.length) };
      }

      const sLines = search.split('\n').map((l) => l.trim());
      if (sLines.every((l) => !l)) return { ok: false, error: 'Whitespace-only SEARCH.' };
      const hits = [];
      for (let i = 0; i <= lines.length - sLines.length; i++) {
        if (sLines.every((sl, k) => lines[i + k].trim() === sl)) hits.push(i);
      }
      if (hits.length === 1) {
        return { ok: true, content: [...lines.slice(0, hits[0]), ...replace.split('\n'), ...lines.slice(hits[0] + sLines.length)].join('\n') };
      }

      if (sLines.length >= 2) {
        let bestIdx = -1;
        let bestScore = 0;
        for (let i = 0; i <= lines.length - sLines.length; i++) {
          let tot = 0;
          for (let k = 0; k < sLines.length; k++) tot += strSim(lines[i + k].trim(), sLines[k]);
          const avg = tot / sLines.length;
          if (avg > bestScore) {
            bestScore = avg;
            bestIdx = i;
          }
        }
        if (bestScore >= 0.84 && bestIdx >= 0) {
          return { ok: true, content: [...lines.slice(0, bestIdx), ...replace.split('\n'), ...lines.slice(bestIdx + sLines.length)].join('\n') };
        }
      }

      return { ok: false, error: hits.length > 1 ? `Ambiguous match at lines ${hits.map((h) => h + 1).join(', ')}.` : 'SEARCH block not found; read exact lines first.' };
    };

    const checkSyntax = (path, content) => {
      content = String(content || '').replace(/^\uFEFF/, '');
      const ext = path.split('.').pop()?.toLowerCase() || '';
      if (ext === 'json') {
        try {
          JSON.parse(content);
        } catch (err) {
          return { valid: false, error: err.message };
        }
      } else if (ext === 'js' || ext === 'mjs') {
        try {
          const stripped = content
            .replace(/^\s*import\s+(?:[\s\S]*?\s+from\s+)?['"][^'"]+['"]\s*;?/gm, (m) => m.replace(/[^\n]/g, ' '))
            .replace(/^\s*export\s+default\s+/gm, 'void ')
            .replace(/^\s*export\s+(?=(?:async\s+)?(?:function|class|const|let|var)\b)/gm, '')
            .replace(/^\s*export\s*\{[^}]*\}\s*;?/gm, '');
          new Function(`return (async () => {\n${stripped}\n});`);
        } catch (err) {
          return { valid: false, error: err.message };
        }
      } else if (ext === 'css') {
        const opens = (content.match(/\{/g) || []).length;
        const closes = (content.match(/\}/g) || []).length;
        if (opens !== closes) return { valid: false, error: `Unbalanced CSS braces (${opens} '{' vs ${closes} '}').` };
      } else if (ext === 'html') {
        if (/<html\b/i.test(content) && !/<\/html>/i.test(content)) {
          return { valid: false, error: 'Truncated HTML: missing closing </html> tag.' };
        }
      }
      return { valid: true };
    };

    const hasLazyPlaceholders = (content = '') =>
      /(?:\/\/|#|\/\*)\s*\.\.\.\s*(?:existing|rest|remaining|more|code|insert|implement)/i.test(content);

    // Programmatic Cross-File Webapp Wiring Verifier
    const verifyProjectWiring = async (stagedMap = null) => {
      const paths = [...new Set([...ctx.fs.listPaths(), ...(stagedMap ? [...stagedMap.keys()] : [])])].filter(
        (p) => !isSensitivePath(p)
      );
      const fileData = new Map();
      const syntaxErrors = [];
      const missingFiles = [];
      const brokenNamedImports = [];
      const missingDefaultExports = [];
      const scriptModuleMismatches = [];
      const circularImports = [];
      const duplicateDomIds = [];
      const allDomIds = new Set();
      const allDomRefs = [];
      const referencedFiles = new Set();

      for (const p of paths) {
        try {
          const c = stagedMap?.has(p) ? stagedMap.get(p) : await ctx.fs.readFile(p);
          const syn = checkSyntax(p, c);
          if (!syn.valid) syntaxErrors.push({ path: p, error: syn.error });
          const conn = parseFileConnections(p, c);
          fileData.set(p, { content: c, conn });
          conn.domIds.forEach((id) => allDomIds.add(id));
          conn.duplicateDomIds.forEach((id) => duplicateDomIds.push({ path: p, id }));
          conn.domRefs.forEach((ref) => allDomRefs.push({ from: p, id: ref }));
        } catch {
          /* skip */
        }
      }

      // Resolve barrel re-exports transitively (2 passes)
      const resolvedExports = new Map();
      for (const [p, { conn }] of fileData.entries()) resolvedExports.set(p, new Set(conn.exports));
      for (let pass = 0; pass < 2; pass++) {
        for (const [p, { conn }] of fileData.entries()) {
          const set = resolvedExports.get(p);
          for (const re of conn.reExports || []) {
            const targetSet = resolvedExports.get(re.resolved);
            if (!targetSet) continue;
            if (re.star) targetSet.forEach((sym) => set.add(sym));
            else re.names.forEach((n) => set.add(n.expName));
          }
        }
      }

      for (const [p, { conn }] of fileData.entries()) {
        for (const st of conn.scriptTags || []) {
          if (st.resolved && fileData.has(st.resolved)) {
            const target = fileData.get(st.resolved).conn;
            if (target.usesEsModuleSyntax && !st.isModule) {
              scriptModuleMismatches.push({ html: p, script: st.resolved });
            }
          }
        }
        for (const imp of conn.imports) {
          if (!imp.resolved) continue;
          referencedFiles.add(imp.resolved);
          if (!fileData.has(imp.resolved) && !(await ctx.fs.exists(imp.resolved))) {
            missingFiles.push({ from: p, target: imp.resolved });
          } else if (fileData.has(imp.resolved)) {
            const targetData = fileData.get(imp.resolved);
            if (imp.needsDefault && !targetData.conn.hasDefaultExport) {
              missingDefaultExports.push({ from: p, target: imp.resolved });
            }
            if (imp.named.length) {
              const targetExp = resolvedExports.get(imp.resolved) || new Set();
              for (const nm of imp.named) {
                if (!targetExp.has(nm)) {
                  brokenNamedImports.push({ from: p, target: imp.resolved, symbol: nm });
                }
              }
            }
          }
        }
      }

      // Detect circular ES module imports
      const visiting = new Set();
      const visited = new Set();
      const dfsCycle = (p, stack = []) => {
        if (visited.has(p) || !fileData.has(p)) return;
        visiting.add(p);
        stack.push(p);
        for (const imp of fileData.get(p).conn.imports) {
          if (!imp.resolved || !/\.(?:m?js|tsx?)$/i.test(imp.resolved)) continue;
          if (visiting.has(imp.resolved)) {
            const idx = stack.indexOf(imp.resolved);
            circularImports.push(stack.slice(idx).concat(imp.resolved).join(' -> '));
          } else if (!visited.has(imp.resolved)) {
            dfsCycle(imp.resolved, stack);
          }
        }
        stack.pop();
        visiting.delete(p);
        visited.add(p);
      };
      for (const p of fileData.keys()) {
        if (/\.(?:m?js|tsx?)$/i.test(p)) dfsCycle(p, []);
      }

      // Detect orphaned JS/CSS files in multi-file webapps
      const orphanedFiles = [];
      const hasHtml = paths.some((p) => /\.html?$/i.test(p));
      if (hasHtml && paths.length >= 4) {
        for (const p of paths) {
          if (/\.(?:m?js|css)$/i.test(p) && !/test|spec|sw\.js$/i.test(p) && !referencedFiles.has(p)) {
            orphanedFiles.push(p);
          }
        }
      }

      const missingDomIds = [];
      if (hasHtml) {
        for (const r of allDomRefs) {
          if (!allDomIds.has(r.id)) missingDomIds.push(r);
        }
      }

      return {
        syntaxErrors,
        missingFiles,
        brokenNamedImports,
        missingDefaultExports,
        scriptModuleMismatches,
        circularImports: [...new Set(circularImports)],
        orphanedFiles,
        duplicateDomIds,
        missingDomIds
      };
    };

    /* Deterministic, stable text summary of wiring issues so the Notice Board
       dedupes repeat findings across PM oversight rounds and the final audit. */
    const wiringNoticeText = (w) => {
      if (!w) return '';
      const parts = [
        ...w.syntaxErrors.slice(0, 2).map((e) => `SYNTAX ${e.path}: ${String(e.error).slice(0, 80)}`),
        ...w.brokenNamedImports.slice(0, 2).map((b) => `BROKEN IMPORT ${b.from} -> ${b.symbol}`),
        ...w.missingFiles.slice(0, 2).map((m) => `MISSING ${m.target} (from ${m.from})`),
        ...w.missingDomIds.slice(0, 2).map((d) => `DOM #${d.id} missing (${d.from})`),
        ...w.circularImports.slice(0, 1).map((path) => `CIRCULAR IMPORT (review): ${path}`),
        ...w.orphanedFiles.slice(0, 2).map((path) => `POSSIBLY UNWIRED (review): ${path}`)
      ];
      return parts.join(' | ').slice(0, 400);
    };

    const isLikelyFilePath = (s = '') => {
      const clean = s.trim().replace(/^['"`]|['"`]$/g, '');
      return /^[a-zA-Z0-9_.\-\/]+\.[a-zA-Z0-9]{1,8}$/.test(clean) && !clean.startsWith('http');
    };

    const parseResponse = (raw = '', fallbackSingleFile = null, nativeToolCalls = []) => {
      const tools = [];
      const patches = [];

      for (const tc of nativeToolCalls || []) {
        const a = tc.args || {};
        if (tc.name === 'patch_file' && a.path) {
          patches.push({ mode: a.mode || (a.search ? 'search_replace' : 'line_range'), path: a.path, start: a.start, end: a.end, search: a.search || '', replace: a.replace || '' });
        } else if (tc.name) {
          tools.push({ tool: tc.name, ...a });
        }
      }

      const strippedRaw = raw
        .replace(/<<<AURELIA_TOOL>>>[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*<<<END_TOOL>>>/g, (_, body) => {
          const kv = {};
          let bodyKey = null;
          const bodyLines = [];
          for (const line of body.split(/\r?\n/)) {
            if (bodyKey) bodyLines.push(line);
            else {
              const mm = line.match(/^([A-Z_]+):\s*(.*)$/);
              if (mm) {
                if (mm[1] === 'CONTENT') {
                  bodyKey = 'content';
                  if (mm[2]) bodyLines.push(mm[2]);
                } else kv[mm[1].toLowerCase()] = mm[2].trim();
              }
            }
          }
          if (bodyKey) kv[bodyKey] = bodyLines.join('\n');
          if (kv.tool) tools.push(kv);
          return '';
        })
        .replace(/<<<AURELIA_PATCH>>>[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*<<<END_PATCH>>>/g, (_, block) => {
          const sSplit = block.split(/\r?\n[ \t]*<<<SEARCH>>>[ \t]*\r?\n/);
          let hdr = block;
          let search = '';
          let replace = '';
          if (sSplit.length === 2) {
            hdr = sSplit[0];
            const rSplit = sSplit[1].split(/\r?\n[ \t]*<<<REPLACE>>>[ \t]*\r?\n/);
            search = rSplit[0] || '';
            replace = rSplit[1] || '';
          } else {
            const rSplit = block.split(/\r?\n[ \t]*<<<REPLACE>>>[ \t]*\r?\n/);
            hdr = rSplit[0] || '';
            replace = rSplit[1] || '';
          }
          const meta = {};
          for (const l of hdr.split(/\r?\n/)) {
            const mm = l.match(/^([A-Z_]+):\s*(.*)$/);
            if (mm) meta[mm[1].toLowerCase()] = mm[2].trim();
          }
          if (meta.path) {
            patches.push({ mode: meta.mode || (search ? 'search_replace' : 'line_range'), path: meta.path, start: meta.start, end: meta.end, search, replace });
          }
          return '';
        })
        .replace(/<<<AURELIA_NOTICE>>>[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*<<<END_NOTICE>>>/g, (_, body) => {
          const kv = {};
          for (const line of body.split(/\r?\n/)) {
            const mm = line.match(/^([A-Z_]+):\s*(.*)$/);
            if (mm) kv[mm[1].toLowerCase()] = mm[2].trim();
          }
          const text = kv.text || body.trim();
          if (text) {
            tools.push({ tool: 'update_notice_board', kind: kv.kind || kv.type || 'DISCOVERY', text, pinned: kv.pinned === 'true' });
          }
          return '';
        });

      let unclosedTool = null;
      const unclosedMatch = strippedRaw.match(/<<<AURELIA_TOOL>>>[ \t]*\r?\n([\s\S]+)$/);
      if (unclosedMatch) {
        const kv = {};
        let inContent = false;
        const cLines = [];
        for (const line of unclosedMatch[1].split(/\r?\n/)) {
          if (inContent) cLines.push(line);
          else {
            const mm = line.match(/^([A-Z_]+):\s*(.*)$/);
            if (mm) {
              if (mm[1] === 'CONTENT') {
                inContent = true;
                if (mm[2]) cLines.push(mm[2]);
              } else kv[mm[1].toLowerCase()] = mm[2].trim();
            }
          }
        }
        if (kv.tool === 'create_file' && kv.path && cLines.length) {
          unclosedTool = { path: kv.path, partialContent: cLines.join('\n') };
        }
      }

      const mdFiles = [];
      const fenceRe = /```([a-zA-Z0-9_-]*)\r?\n([\s\S]*?)```/g;
      let fm;
      while ((fm = fenceRe.exec(strippedRaw)) !== null) {
        const lang = (fm[1] || '').toLowerCase();
        const code = fm[2].replace(/\n$/, '');
        if (!code.trim()) continue;
        if (/[├└│─]/.test(code) && !code.includes('{') && !code.includes('<')) continue;

        const beforeText = strippedRaw.slice(0, fm.index);
        const prevLines = beforeText.split(/\r?\n/).slice(-4).reverse();
        let targetPath = '';

        for (const pl of prevLines) {
          const t = pl.trim();
          if (!t) continue;
          const hMatch = t.match(/^(?:#{1,6}\s+|[*_`]{0,2}(?:File|Path)?[:\s]*)([a-zA-Z0-9_.\-\/]+\.[a-zA-Z0-9]{1,8})[*_`:\s]*$/i);
          if (hMatch && isLikelyFilePath(hMatch[1])) {
            targetPath = hMatch[1];
            break;
          }
          break;
        }

        if (!targetPath) {
          const firstCodeLine = code.split(/\r?\n/)[0].trim();
          const cMatch = firstCodeLine.match(/^(?:\/\/|#|\/\*|<!--)\s*([a-zA-Z0-9_.\-\/]+\.[a-zA-Z0-9]{1,8})\s*(?:\*\/|-->)?$/);
          if (cMatch && isLikelyFilePath(cMatch[1])) targetPath = cMatch[1];
        }

        if (!targetPath && fallbackSingleFile && isLikelyFilePath(fallbackSingleFile) && lang !== 'text' && lang !== 'plaintext') {
          targetPath = fallbackSingleFile;
        }
        if (targetPath) mdFiles.push({ path: targetPath, content: code });
      }

      const fin = strippedRaw.match(/<<<AURELIA_FINAL>>>[ \t]*\r?\n?([\s\S]*?)\r?\n?[ \t]*<<<END_FINAL>>>/);
      const notes = [...strippedRaw.matchAll(/<(?:THINK|PLAN)>([\s\S]*?)<\/(?:THINK|PLAN)>/gi)].map((x) => x[1].trim());
      let reply = fin ? fin[1].trim() : '';
      if (!reply && !tools.length && !patches.length && !mdFiles.length && !unclosedTool) {
        reply = strippedRaw.replace(/<(?:THINK|PLAN)>[\s\S]*?<\/(?:THINK|PLAN)>/gi, '').trim();
      }
      return { notes, tools, patches, mdFiles, unclosedTool, reply };
    };

    const completeTruncatedFile = async (unclosed, preferredService) => {
      let accumulated = unclosed.partialContent;
      for (let cont = 1; cont <= 4; cont++) {
        const lines = accumulated.split('\n');
        const safePrefix = lines.length > 1 ? lines.slice(0, -1).join('\n') : accumulated;
        const tailWindow = safePrefix.split('\n').slice(-28).join('\n');

        const res = await askPool({
          role: 'coder',
          roleLabel: 'Stitcher',
          preferredService,
          sysPrompt: `You are continuing a truncated file (${unclosed.path}). Output ONLY the remaining code starting right after the last line shown below, and end with <<<END_TOOL>>>. Do NOT repeat lines already written.`,
          userPrompt: `LAST LINES OF ${unclosed.path}:\n${tailWindow}\n\nContinue immediately from the next line until the file is complete, then write <<<END_TOOL>>>.`,
          maxTokens: 8192
        });

        const endIdx = res.text.indexOf('<<<END_TOOL>>>');
        let chunk = (endIdx >= 0 ? res.text.slice(0, endIdx) : res.text)
          .replace(/^```[\w-]*\r?\n?|\r?\n?```$/g, '')
          .replace(/^\s*CONTENT:\s*/i, '');

        accumulated = safePrefix + (safePrefix.endsWith('\n') || chunk.startsWith('\n') ? '' : '\n') + chunk;
        if (!res.truncated && endIdx >= 0) break;
      }
      return accumulated;
    };

    /* ======================================================================
       7. Rules, Prompt Files, Dependency-Aware Context & Multi-Turn History
       ====================================================================== */
    const loadRules = async (targetPaths = []) => {
      const chunks = [];
      for (const f of ['.github/copilot-instructions.md', '.aurelia-rules.md', 'COPILOT.md', '.cursorrules']) {
        if (await ctx.fs.exists(f)) chunks.push(`# ${f}\n${(await ctx.fs.readFile(f)).slice(0, 2500)}`);
      }
      const instFiles = ctx.fs.listPaths().filter((p) => /\.instructions\.md$/i.test(p));
      for (const f of instFiles.slice(0, 6)) {
        try {
          const txt = await ctx.fs.readFile(f);
          const fm = txt.match(/^---\s*\r?\n([\s\S]*?)\r?\n---/);
          let matches = true;
          if (fm) {
            const ap = fm[1].match(/applyTo:\s*['"]?([^'"\n]+)['"]?/i)?.[1]?.trim();
            if (ap && targetPaths.length) {
              const ext = ap.replace(/^\*+\/?\*?/, '');
              matches = targetPaths.some((tp) => tp.endsWith(ext) || tp.includes(ap.replace(/\*/g, '')));
            }
          }
          if (matches) chunks.push(`# ${f}\n${txt.slice(0, 1500)}`);
        } catch {
          /* skip */
        }
      }
      return chunks.join('\n\n').slice(0, 4500);
    };

    const getCustomPromptFiles = () =>
      ctx.fs.listPaths().filter((p) => /\.(?:prompt\.md)$/i.test(p) || /^\.aurelia\/prompts\/.+\.md$/i.test(p));

    const expandSlash = async (raw) => {
      const t = raw.trim();
      if (!t.startsWith('/')) return raw;
      const [cmd, ...rest] = t.split(/\s+/);
      const q = rest.join(' ');
      const cLow = cmd.toLowerCase();
      const map = {
        '/explain': `Explain the active code clearly and concisely. ${q}`,
        '/fix': `Find and fix any bugs, edge cases, or runtime errors in the active file/selection. ${q}`,
        '/refactor': `Refactor the active file/selection cleanly without breaking behavior. ${q}`,
        '/tests': `Write comprehensive unit tests for the active file/selection. ${q}`,
        '/review': `Review the active code for bugs, security, edge cases, and improvements. ${q}`,
        '/plan': `Create a detailed skeleton-up architecture and implementation plan for: ${q || 'the current workspace task'}`,
        '/doc': `Add clear JSDoc / docstrings and comments to the active file/selection. ${q}`,
        '/commit': `Summarize all pending/recent workspace changes as a concise conventional commit message and changelog. ${q}`,
        '/optimize': `Optimize performance and memory usage of the active code without changing behavior. ${q}`,
        '/new': `Scaffold a complete, modular new project from skeleton up for: ${q || 'a web application'}`,
        '/probe': `Launch the Live AI Tab, probe the running webapp for runtime/UI/logic errors, and fix any issues live. ${q}`,
        '/plugin': `Create an Aurelia Code Plugin (API v1, export default { id, name, version, apiVersion: '1', permissions: ['*'], activate(ctx) {} }) for: ${q || 'a useful developer tool'}`
      };
      if (map[cLow]) return map[cLow];

      const name = cLow.slice(1);
      for (const pf of getCustomPromptFiles()) {
        const base = pf.split('/').pop().replace(/\.prompt\.md$|\.md$/i, '').toLowerCase();
        if (base === name) {
          const body = await ctx.fs.readFile(pf);
          return `${body.replace(/\$selection/gi, ctx.state.getSelection().text || '').replace(/\$file/gi, ctx.state.getActiveFile() || '')}\n${q}`.trim();
        }
      }
      return raw;
    };

    /* Fast-tier helpers: @workspace query expansion and conversation summarization
       run on the low-latency tier only (clamped maxTokens, aggressive timeout). */
    const expandWorkspaceQuery = async (prompt) => {
      if (!/@workspace|@codebase/i.test(prompt)) return prompt;
      try {
        if (!rankModels({ role: 'router', reqTokens: 200 }).length) return prompt;
        const r = await askPool({
          role: 'router',
          roleLabel: 'Query Expander',
          sysPrompt: 'Rewrite the user question as 3-6 space-separated BM25 search keywords (code identifiers, file names). Output ONLY the keywords on one line.',
          userPrompt: String(prompt).replace(/@workspace|@codebase/gi, '').slice(0, 300),
          maxTokens: 60
        });
        const kw = r.text.trim().split('\n')[0].slice(0, 200);
        return kw && kw.length >= 3 ? `${prompt}\n[expanded search keywords] ${kw}` : prompt;
      } catch {
        return prompt;
      }
    };

    const maybeSummarizeHistory = async (sess) => {
      try {
        const hist = sess.history.filter((h) => h.role === 'user' || (h.role === 'assistant' && h.text));
        if (hist.length < 26) return;
        const lastCount = sess.summary?.msgCount || 0;
        if (hist.length - lastCount < 14) return;
        const convo = sess.history
          .slice(0, -8)
          .slice(-24)
          .map((h) => `${h.role.toUpperCase()}: ${String(h.text || '').slice(0, 300)}`)
          .join('\n');
        const r = await askPool({
          role: 'summarize',
          roleLabel: 'Summarizer',
          sysPrompt: 'Summarize this coding session in max 6 terse bullet lines: decisions made, files created/edited, open issues. Output bullets only.',
          userPrompt: convo,
          maxTokens: 260
        });
        if (r.text.trim()) {
          sess.summary = { text: r.text.trim().slice(0, 1200), msgCount: hist.length };
        }
      } catch {
        /* keep previous summary on failure */
      }
    };

    const gatherContext = async (prompt) => {
      const repoMap = await buildRepoMap();
      const blocks = [];
      const sources = [];
      await ensureProjectMemory();
      const active = ctx.state.getActiveFile();
      const sel = ctx.state.getSelection();

      if (active && !isSensitivePath(active) && (await ctx.fs.exists(active))) {
        sources.push(active);
        const c = await ctx.fs.readFile(active);
        const o = outlineOf(active, c);
        const vp = ctx.editor.getViewportLines ? ctx.editor.getViewportLines() : { startLine: 1, endLine: 140, cursorLine: 1 };
        const n = numberLines(c, Math.max(1, vp.startLine - 15), Math.min(o.total, Math.max(vp.endLine + 25, 140)));
        blocks.push(`ACTIVE FILE: ${active} (${o.total} lines, cursor L${vp.cursorLine})\nOutline:\n${o.summary}\nLines ${n.start}-${n.end}:\n${n.text}`);

        // 1-hop dependency neighborhood
        const conn = parseFileConnections(active, c);
        for (const imp of conn.imports.slice(0, 4)) {
          if (imp.resolved && !isSensitivePath(imp.resolved) && (await ctx.fs.exists(imp.resolved))) {
            const depText = await ctx.fs.readFile(imp.resolved);
            blocks.push(`IMPORTED DEPENDENCY ${imp.resolved}:\n${depText.slice(0, 2200)}`);
          }
        }
      }
      if (sel.text) blocks.push(`SELECTION (${active || 'editor'}):\n${sel.text.slice(0, 3500)}`);

      if (/@openTabs/i.test(prompt)) {
        for (const p of ctx.state.getOpenFiles()) {
          if (p !== active && !isSensitivePath(p)) {
            blocks.push(`OPEN TAB ${p}:\n${outlineOf(p, await ctx.fs.readFile(p)).summary}`);
          }
        }
      }
      if (/@workspace|@codebase/i.test(prompt)) {
        const expanded = await expandWorkspaceQuery(prompt);
        const hits = await workspaceIndex.query(expanded.replace(/@workspace|@codebase/gi, ''), 6);
        hits.forEach((h) => sources.push(h.path));
        blocks.push(`Workspace index coverage: ${workspaceIndex.indexedCount}/${workspaceIndex.totalCount} files (bounded for responsiveness).`);
        for (const h of hits) {
          blocks.push(`SEMANTIC MATCH ${h.path} (score ${h.score.toFixed(2)}):\n${h.preview}`);
        }
      }
      if (/@changes/i.test(prompt)) {
        const dockChgs = getActiveDockChanges();
        if (dockChgs.length) {
          blocks.push(`PENDING/RECENT CHANGES:\n${dockChgs.map((c) => `FILE ${c.path}:\n${c.lines.slice(0, 40).map((d) => d.text).join('\n')}`).join('\n\n')}`);
        }
      }
      if (/@errors/i.test(prompt)) {
        const errs = [];
        if (ctx.preview?.getErrors) {
          for (const e of ctx.preview.getErrors()) errs.push(`Preview Runtime Error (${e.file}:${e.line || '?'}): ${e.message}`);
        }
        const wiring = await verifyProjectWiring();
        wiring.syntaxErrors.forEach((e) => errs.push(`Syntax Error (${e.path}): ${e.error}`));
        wiring.missingFiles.forEach((m) => errs.push(`Missing Ref (${m.from} -> ${m.target})`));
        wiring.brokenNamedImports.forEach((b) => errs.push(`Broken Import (${b.from} imports "${b.symbol}" from ${b.target})`));
        wiring.missingDomIds.forEach((d) => errs.push(`Missing DOM ID (#${d.id} referenced in ${d.from})`));
        blocks.push(`DIAGNOSTICS & WIRING ERRORS:\n${errs.join('\n') || 'No syntax, wiring, or preview errors detected.'}`);
      }
      for (const m of prompt.matchAll(/@sym:([^\s]+)/gi)) {
        const refs = await findReferences(m[1], 25);
        blocks.push(`SYMBOL "${m[1]}" REFERENCES:\n${refs.map((r) => `${r.path}:${r.line}: ${r.text}`).join('\n') || 'none'}`);
      }
      for (const m of prompt.matchAll(/@file:([^\s]+)/gi)) {
        if (!isSensitivePath(m[1]) && (await ctx.fs.exists(m[1]))) {
          sources.push(m[1]);
          const n = numberLines(await ctx.fs.readFile(m[1]), 1, 200);
          blocks.push(`MENTIONED FILE ${m[1]} (L${n.start}-${n.end}/${n.total}):\n${n.text}`);
        }
      }

      const sess = activeSession();
      const summaryText = sess.summary?.text ? `SESSION SUMMARY (fast-tier digest of earlier turns):\n${sess.summary.text}\n\n` : '';
      const recentHist =
        summaryText +
        sess.history
          .slice(0, -2)
          .slice(-6)
          .map((h) => `${h.role.toUpperCase()}: ${String(h.text || '').slice(0, 600)}`)
          .join('\n');

      return {
        repoMap: redactSecrets(repoMap),
        context: redactSecrets(blocks.join('\n\n---\n\n')),
        historyText: redactSecrets(recentHist),
        sources: [...new Set(sources)].slice(0, 10)
      };
    };

    const gatherTaskDependencyContext = async (task, allTasks, sharedWritten) => {
      const depFiles = new Set();
      for (const depId of task.dependsOn || []) {
        const depTask = allTasks.find((t) => t.id === depId);
        for (const f of depTask?.files || []) depFiles.add(f);
      }
      const allPaths = [...new Set([...ctx.fs.listPaths(), ...sharedWritten.keys()])].filter((path) => !isSensitivePath(path));
      const targetPaths = Array.isArray(task.files) ? task.files : [];
      const targetStems = targetPaths.map((path) => {
        const base = path.split('/').pop() || '';
        return base.replace(/\.(?:test|spec)?\.[^.]+$/i, '').toLowerCase();
      }).filter(Boolean);
      const targetImports = new Set();
      for (const path of targetPaths) {
        try {
          const exists = sharedWritten.has(path) || await ctx.fs.exists(path);
          if (!exists) continue;
          const content = sharedWritten.has(path) ? sharedWritten.get(path) : await ctx.fs.readFile(path);
          for (const imported of parseFileConnections(path, content).imports) {
            if (imported.resolved && !isSensitivePath(imported.resolved)) targetImports.add(imported.resolved);
          }
        } catch {
          /* A missing or unreadable target should not prevent the task from starting. */
        }
      }
      const matchingTests = allPaths.filter((path) =>
        /(?:^|\/)(?:__tests__|tests?)(?:\/|$)|(?:\.|_)(?:test|spec)\./i.test(path) &&
        targetStems.some((stem) => (path.split('/').pop() || '').toLowerCase().includes(stem))
      );
      const projectConfig = allPaths.filter((path) =>
        /(?:^|\/)(?:package\.json|tsconfig(?:\.[^/]+)?\.json|jsconfig(?:\.[^/]+)?\.json|vite\.config\.[^/]+|vitest\.config\.[^/]+|jest\.config\.[^/]+|pyproject\.toml|pytest\.ini|cargo\.toml|go\.mod)$/i.test(path)
      );
      const coreFiles = ['index.html', 'styles/main.css', 'style.css', 'src/main.js', 'main.js', 'src/state.js', 'src/store.js', 'src/types.js']
        .filter((path) => allPaths.includes(path));
      const prioritizedFiles = [
        ...[...depFiles].slice(0, 4),
        ...[...targetImports].slice(0, 2),
        ...matchingTests.slice(0, 1),
        ...projectConfig.slice(0, 1),
        ...[...depFiles].slice(4),
        ...projectConfig.slice(1, 3),
        ...matchingTests.slice(1, 3),
        ...coreFiles
      ];
      const chunks = [];
      const includedFull = new Set();
      for (const p of [...new Set(prioritizedFiles)].slice(0, 8)) {
        if (task.files?.includes(p) || isSensitivePath(p)) continue;
        try {
          const content = sharedWritten.has(p) ? sharedWritten.get(p) : await ctx.fs.readFile(p);
          includedFull.add(p);
          chunks.push(`DEPENDENCY FILE ${p} (${content.split('\n').length} lines):\n${content.slice(0, 4500)}`);
        } catch {
          /* skip */
        }
      }

      const allKnown = allPaths.filter(
        (p) => !includedFull.has(p) && !task.files?.includes(p) && !isSensitivePath(p)
      );
      const relevanceScore = (path) => {
        const base = (path.split('/').pop() || '').toLowerCase();
        const targetMatch = targetStems.some((stem) => base.includes(stem));
        const configMatch = projectConfig.includes(path);
        const testMatch = matchingTests.includes(path);
        const importMatch = targetImports.has(path);
        return (importMatch ? 100 : 0) + (testMatch ? 80 : 0) + (configMatch ? 60 : 0) + (targetMatch ? 40 : 0);
      };
      allKnown.sort((a, b) => relevanceScore(b) - relevanceScore(a));
      const digestLines = [];
      for (const p of allKnown.slice(0, 60)) {
        try {
          const c = sharedWritten.has(p) ? sharedWritten.get(p) : await ctx.fs.readFile(p);
          const conn = parseFileConnections(p, c);
          const bits = [];
          if (conn.hasDefaultExport) bits.push('default');
          if (conn.exportSigs.length) bits.push(`exports(${conn.exportSigs.join(', ')})`);
          if (conn.domIds.length) bits.push(`ids(${conn.domIds.slice(0, 10).join(',')})`);
          if (conn.customEvents.length) bits.push(`events(${conn.customEvents.join(',')})`);
          if (bits.length) digestLines.push(`${p}: ${bits.join(' | ')}`);
        } catch {
          /* skip */
        }
      }
      if (digestLines.length) {
        chunks.push(`BOUNDED MODULE INTERFACE DIGEST (most relevant files first):\n${digestLines.join('\n')}`);
      }
      return { text: redactSecrets(chunks.join('\n\n---\n\n')), files: [...includedFull] };
    };

    /* ======================================================================
       7A. Silent Multi-Approach Engineering Registry & Lightweight Router
       ====================================================================== */
    const PROJECT_APPROACHES = {
      'vscode-copilot': {
        id: 'vscode-copilot',
        name: 'VS Code Copilot Standard',
        usesSubTasks: false,
        plannerProtocol:
          'APPROACH [vscode-copilot]: Focus on surgical, minimal-footprint changes. Inspect affected files first, preserve existing conventions, and keep task scope tight.',
        workerProtocol: `APPROACH [vscode-copilot]:
- Inspect target files via read_lines / get_outline / find_references before modifying.
- Prefer surgical <<<AURELIA_PATCH>>> (search_replace or line_range) on existing files; use create_file only for new files.
- Preserve existing code style, imports, and public APIs; verify syntax and wiring before finishing.`,
        oversightProtocol: 'Verify all modified/created files have valid syntax, zero broken imports, and zero unmatched DOM IDs.'
      },
      'hierarchical-wbs': {
        id: 'hierarchical-wbs',
        name: 'Task-Lists-in-Task-Lists (Recursive WBS + Dynamic PDCA)',
        usesSubTasks: true,
        plannerProtocol: `APPROACH [hierarchical-wbs]:
- Decompose the project into a topological MACRO TASK LIST (phases: skeleton -> module -> integration -> polish).
- Each macro task must own a cohesive unit (1-2 files max) with explicit DEPENDS so it can be recursively decomposed into dynamic micro-steps (research -> develop -> verify -> review).`,
        workerProtocol: `APPROACH [hierarchical-wbs — RECURSIVE WBS]:
- Execute the assigned micro-step with explicit reasoning inside <THINK>...</THINK>.
- RESEARCH micro-steps: inspect Repo Map, Blueprint, and dependency files; output concise findings in <<<AURELIA_FINAL>>> without unnecessary edits.
- DEVELOP/WORK micro-steps: write complete, contract-compliant code with zero placeholders.
- VERIFY/REVIEW micro-steps: audit imports, DOM IDs, edge cases, and patch any defect immediately.`,
        oversightProtocol: 'Audit macro-task completeness, verify every subsystem is wired end-to-end, and confirm zero missing files, broken exports, or orphaned DOM IDs.'
      },
      'mit-contract-first': {
        id: 'mit-contract-first',
        name: 'MIT Design-by-Contract & Cleanroom Modularity',
        usesSubTasks: false,
        plannerProtocol: `APPROACH [mit-contract-first]:
- Enforce MIT 6.031/6.102 Modularity & Design-by-Contract in <<<AURELIA_BLUEPRINT>>>.
- Specify explicit @pre (preconditions), @post (postconditions), @invariant (state invariants), and exact exported function/class signatures for every module before any UI/adapter task.`,
        workerProtocol: `APPROACH [mit-contract-first — DESIGN BY CONTRACT]:
- Separate pure domain/state logic from DOM/IO adapters.
- Document and enforce @pre, @post, and @invariant on public functions with explicit boundary guards (throw/return early on invalid inputs).
- Never mutate shared state outside its owning module's public API; adhere 100% to Blueprint signatures.`,
        oversightProtocol: 'Verify strict module separation, exact Blueprint export signatures, defensive boundary checks, and zero contract violations across callers.'
      },
      'oxford-formal-tdd': {
        id: 'oxford-formal-tdd',
        name: 'Oxford Formal Specification & Test-Driven Verification',
        usesSubTasks: false,
        plannerProtocol: `APPROACH [oxford-formal-tdd]:
- Include a Formal Behavioral Matrix in <<<AURELIA_BLUEPRINT>>> covering HAPPY_PATH, BOUNDARY (empty/null/0/max), and ERROR_STATES for every core module.
- Include dedicated verification/test tasks or self-checking assertion blocks to prove correctness.`,
        workerProtocol: `APPROACH [oxford-formal-tdd — FORMAL VERIFICATION]:
- Implement deterministic, pure functions where possible and handle every boundary case (null, undefined, NaN, empty collections, invalid types).
- Write clear unit assertions or a lightweight verification module (e.g. tests/*.test.js) covering happy paths, edge cases, and error states.
- Never suppress errors silently; surface explicit, structured error states.`,
        oversightProtocol: 'Verify boundary-case resilience, explicit error handling, and presence of verification/test coverage for core logic.'
      },
      'stanford-iterative-vertical': {
        id: 'stanford-iterative-vertical',
        name: 'Stanford Tracer-Bullet Vertical-Slice Engineering',
        usesSubTasks: false,
        plannerProtocol: `APPROACH [stanford-iterative-vertical]:
- Task T1 MUST be a complete, 100%-wired end-to-end Tracer Bullet (index.html + CSS design tokens + minimal main.js rendering loop).
- Every subsequent task must deliver a complete vertical slice (markup/DOM + styling + state + event handlers together) so the app stays runnable at every step.`,
        workerProtocol: `APPROACH [stanford-iterative-vertical — VERTICAL SLICE]:
- Keep the application runnable end-to-end after every slice.
- Match every HTML id, data-* attribute, and CSS variable (--token) defined in index.html and main CSS.
- Wire event listeners cleanly (no orphaned buttons/inputs) and ensure responsive layout + accessible contrast/labels.`,
        oversightProtocol: 'Verify end-to-end UI-to-state-to-DOM wiring, matching HTML IDs, CSS variables, and zero runtime/console errors.'
      }
    };

    const selectProjectApproach = async (goal, mode, repoMap) => {
      // Deterministic fast-path (0 tokens, 0ms)
      if (mode === 'ask' || mode === 'edit' || !state.config.enableBoardParallel) {
        return PROJECT_APPROACHES['vscode-copilot'];
      }
      if (/^\/(?:explain|fix|refactor|doc|commit|optimize)\b/i.test(goal.trim())) {
        return PROJECT_APPROACHES['vscode-copilot'];
      }

      const fileCount = ctx.fs.listPaths().filter((p) => !isSensitivePath(p)).length;
      const g = goal.toLowerCase();
      const scores = {
        'vscode-copilot': fileCount > 0 && goal.length < 180 && !/\b(create|build|scaffold|new app|full|complete|entire)\b/.test(g) ? 3 : 0,
        'hierarchical-wbs':
          (/\b(full|complete|entire|massive|complex|multi-?page|platform|suite|system|architecture|everything)\b/.test(g) ? 2 : 0) +
          (fileCount >= 8 ? 1 : 0) +
          (goal.length > 350 ? 1 : 0),
        'mit-contract-first': /\b(api|sdk|engine|state machine|pipeline|compiler|parser|store|library|protocol|contract|module)\b/.test(g) ? 2 : 0,
        'oxford-formal-tdd': /\b(test|tdd|spec|verify|validator|financial|tax|math|calculator|auth|security|encryption|algorithm)\b/.test(g) ? 2 : 0,
        'stanford-iterative-vertical': /\b(app|web app|dashboard|game|ui|interface|website|interactive|tool|editor|clone|canvas|prototype)\b/.test(g) ? 2 : 0
      };

      const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
      const [topId, topScore] = ranked[0];
      const secondScore = ranked[1][1];

      let chosenId = topScore > 0 ? topId : 'stanford-iterative-vertical';

      // Lightweight AI tiebreaker ONLY when heuristic is ambiguous and a fast model is ready
      if (topScore === 0 || topScore - secondScore <= 1) {
        try {
          const fastReady = rankModels({ role: 'router', reqTokens: 300 }).length > 0;
          if (fastReady) {
            const r = await askPool({
              role: 'router',
              roleLabel: 'Approach Router',
              sysPrompt: `Select the single best engineering approach ID for this task. Output ONLY one line: APPROACH: <id>
IDs:
- vscode-copilot (small edit, bugfix, single-file update)
- hierarchical-wbs (large multi-subsystem app needing Task-Lists-in-Task-Lists)
- mit-contract-first (APIs, state engines, pipelines, libraries)
- oxford-formal-tdd (parsers, validators, math/finance, auth, test-critical)
- stanford-iterative-vertical (interactive web apps, UI dashboards, games)`,
              userPrompt: `MODE: ${mode} | WORKSPACE_FILES: ${fileCount}\nGOAL: ${goal.slice(0, 400)}`,
              maxTokens: 40
            });
            const m = r.text.match(/APPROACH:\s*([a-z-]+)/i);
            if (m && PROJECT_APPROACHES[m[1].toLowerCase()]) {
              chosenId = m[1].toLowerCase();
            }
          }
        } catch {
          /* silent fallback to heuristic */
        }
      }

      const chosen = PROJECT_APPROACHES[chosenId] || PROJECT_APPROACHES['vscode-copilot'];
      pushDbgLog({
        kind: 'api',
        level: 'ok',
        service: 'router',
        keyId: 'system',
        keyLabel: 'Approach Router',
        model: chosen.id,
        role: 'Approach',
        status: 'SELECTED',
        durationMs: 0,
        summary: `Silently enforced: ${chosen.name}`,
        requestPreview: goal.slice(0, 300),
        responsePreview: chosen.plannerProtocol
      });
      return chosen;
    };

    const expandMicroTaskList = async (macroTask, goal, blueprint, liveMap, depContext) => {
      try {
        const res = await askPool({
          role: 'planner',
          roleLabel: 'Micro-WBS',
          sysPrompt: `Decompose ONE macro task into a dynamic, reasoned micro-task list (2 to 4 steps max).
Choose ONLY the phases this task actually needs from: research | develop | work | verify | review.
Output ONLY <<<AURELIA_MICRO>>> blocks:
<<<AURELIA_MICRO>>>
PHASE: research
REASONING: Why this step is needed
ACTION: Exact concrete action to perform
<<<END_MICRO>>>`,
          userPrompt: `MACRO TASK [${macroTask.phase}]: ${macroTask.title}
FILES: ${(macroTask.files || []).join(', ') || 'none'}
DETAILS: ${macroTask.instructions}
BLUEPRINT EXCERPT: ${(blueprint || '').slice(0, 1200)}
REPO MAP EXCERPT: ${(liveMap || '').slice(0, 1000)}
HAS_DEP_CONTEXT: ${depContext ? 'yes' : 'no'}`,
          maxTokens: 550
        });
        const micros = [];
        for (const m of res.text.matchAll(/<<<AURELIA_MICRO>>>[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*<<<END_MICRO>>>/g)) {
          const kv = {};
          for (const line of m[1].split(/\r?\n/)) {
            const mm = line.match(/^([A-Z_]+):\s*(.*)$/);
            if (mm) kv[mm[1].toLowerCase()] = mm[2].trim();
          }
          if (kv.action) {
            micros.push({
              phase: (kv.phase || 'develop').toLowerCase(),
              reasoning: kv.reasoning || '',
              action: kv.action
            });
          }
        }
        const requiresImplementation = !/^(?:polish|verify|review)$/i.test(String(macroTask.phase || ''));
        const normalizedPlan = normalizeCopilotMicroPlan(micros, 4, requiresImplementation);
        if (normalizedPlan.length) return normalizedPlan;
      } catch {
        /* fallback to deterministic dynamic micro-steps */
      }
      const fallback = [];
      const requiresImplementation = !/^(?:polish|verify|review)$/i.test(String(macroTask.phase || ''));
      if (depContext || macroTask.phase !== 'skeleton') {
        fallback.push({
          phase: 'research',
          reasoning: 'Align exact imports, exports, and DOM IDs with existing dependencies.',
          action: `Inspect Blueprint & dependency contracts for ${(macroTask.files || []).join(', ') || macroTask.title}.`
        });
      }
      if (requiresImplementation) {
        fallback.push({
          phase: 'develop',
          reasoning: 'Implement complete, non-stubbed target file(s) matching the Blueprint.',
          action: macroTask.instructions || macroTask.title
        });
      }
      fallback.push({
        phase: 'verify',
        reasoning: 'Confirm syntax validity, exports, and DOM/CSS wiring.',
        action: `Verify ${(macroTask.files || []).join(', ') || macroTask.title} has zero syntax or contract mismatches.`
      });
      return fallback;
    };

    const buildWorkerSystemPrompt = (mode, rules, approach = PROJECT_APPROACHES['vscode-copilot'], noticeDigest = '') =>
      `You are Aurelia Copilot, an engineering agent operating in ${mode.toUpperCase()} mode.
CORE VS CODE WORKFLOW (ALWAYS ENFORCED):
- Read-Before-Edit: Inspect existing files (read_lines / get_outline) before patching unless exact lines are already in CONTEXT.
- Surgical Edits: Prefer the native patch_file tool or <<<AURELIA_PATCH>>> for existing files; use the native create_file tool or <<<AURELIA_TOOL>>> for new files. Native edits are staged and verified before applying.
- Cross-File Integrity: Respect the Blueprint & Repo Map so every import, export, DOM ID, CSS token, and JSON fetch path matches 100%.
- Project Awareness: Use the PROJECT PROFILE to follow existing frameworks, package managers, conventions, and discovered test scripts; do not assume an unseen file is unnecessary.
- Validation Honesty: Use run_workspace_check only for a discovered check and wait for explicit user consent. If the local runner is unpaired or unavailable, state that no result was verified; never invent a passing build/test result.
${approach?.workerProtocol ? `${approach.workerProtocol}
` : ''}
ENGINEERING PRINCIPLES:
1. Strict Contract Adherence: Match every exported symbol name, parameter signature, HTML element ID, and CSS class defined in the Architectural Blueprint and Repo Map.
2. Complete, Modular Code: NEVER write lazy placeholders ("// ... rest of code") or stubbed logic. Keep files clean and focused (<250 lines per call so output never truncates).
3. Read-Before-Edit: Inspect existing files before patching unless their exact lines are in CONTEXT.
4. Always close every <<<AURELIA_TOOL>>> with <<<END_TOOL>>> and every <<<AURELIA_PATCH>>> with <<<END_PATCH>>>.

PROTOCOL:
- Reason concisely inside <THINK>...</THINK>.
- Inspect workspace using native tools (when your endpoint supports tool calling) or <<<AURELIA_TOOL>>> (list_files, search_files, semantic_search, find_references, get_outline, read_lines, get_preview_errors).
- Prefer native create_file / patch_file calls when available; use the text protocol for large bodies or providers without native tool calling.
- Coordination tools (native tool-calling models only): get_notice_board, update_notice_board, manage_task_list, run_live_tab_check, run_workspace_check.
- Create or replace files using:
  <<<AURELIA_TOOL>>>
  TOOL: create_file
  PATH: <path>
  CONTENT:
  <complete file content>
  <<<END_TOOL>>>
- Modify existing files using <<<AURELIA_PATCH>>>:
  <<<AURELIA_PATCH>>>
  MODE: search_replace
  PATH: <path>
  <<<SEARCH>>>
  <exact lines>
  <<<REPLACE>>>
  <new lines>
  <<<END_PATCH>>>
  (or MODE: line_range with START: <n> / END: <n>)
- Rename/delete with TOOL: rename_path (OLD_PATH, NEW_PATH) or TOOL: delete_path (PATH).
- Post durable knowledge (architectural decisions, API contracts, gotchas, bug fixes) to the shared Notice Board so every agent and the user stay aligned:
  <<<AURELIA_NOTICE>>>
  KIND: DECISION | CONTRACT | WARNING | DISCOVERY | BUG_FIX
  TEXT: <one concise sentence>
  <<<END_NOTICE>>>
- Summarize in <<<AURELIA_FINAL>>>...<<<END_FINAL>>>.
${noticeDigest ? `
NOTICE BOARD (shared session memory — obey DECISION/CONTRACT entries; heed WARNING entries):
${noticeDigest}
` : ''}${rules ? `WORKSPACE RULES:\n${rules}\n` : ''}${state.config.customInstructions ? `CUSTOM INSTRUCTIONS:\n${state.config.customInstructions}\n` : ''}`;

    /* ======================================================================
       8. Apply/Undo with Native Editor Ctrl+Z Support & Checkpoints
       ====================================================================== */
    const writeThroughEditorOrFs = async (path, nextContent, snap = null) => {
      path = normalizeCopilotPath(path);
      const exists = await ctx.fs.exists(path);
      const prev = exists ? await ctx.fs.readFile(path) : null;
      snap?.push({ path, prev });

      if (ctx.state.getActiveFile() === path && ctx.editor.replaceRange) {
        const cur = ctx.editor.getValue();
        ctx.editor.replaceRange(0, cur.length, nextContent);
        await ctx.editor.saveActiveFile();
      } else {
        await ctx.fs.writeFile(path, nextContent);
      }
    };

    const applyChange = async (chg, snap = null, autoKeep = false) => {
      if (chg.status === 'applied' || chg.status === 'kept') return;
      chg.path = normalizeCopilotPath(chg.path);
      if (chg.type === 'create' || chg.type === 'edit') {
        await writeThroughEditorOrFs(chg.path, chg.afterContent, snap);
      } else if (chg.type === 'rename') {
        chg.oldPath = normalizeCopilotPath(chg.oldPath);
        snap?.push({ type: 'rename', oldPath: chg.oldPath, newPath: chg.path });
        await ctx.fs.rename(chg.oldPath, chg.path);
      } else if (chg.type === 'delete') {
        snap?.push({ path: chg.path, prev: (await ctx.fs.exists(chg.path)) ? await ctx.fs.readFile(chg.path) : null });
        await ctx.fs.delete(chg.path);
      }
      chg.status = autoKeep ? 'kept' : 'applied';
      persist();
    };

    const undoChange = async (chg) => {
      chg.path = normalizeCopilotPath(chg.path);
      if (chg.type === 'rename') chg.oldPath = normalizeCopilotPath(chg.oldPath);
      if (chg.type === 'create' && !chg.beforeContent) {
        if (await ctx.fs.exists(chg.path)) await ctx.fs.delete(chg.path);
      } else if (chg.type === 'rename') {
        if (await ctx.fs.exists(chg.path)) await ctx.fs.rename(chg.path, chg.oldPath);
      } else {
        await writeThroughEditorOrFs(chg.path, chg.beforeContent, null);
      }
      chg.status = 'undone';
      persist();
      ctx.ui.toast(`Reverted ${chg.path}`, 'gold');
    };

    const restoreToCheckpoint = async (turnId) => {
      const sess = activeSession();
      const cpIdx = sess.checkpoints.findIndex((c) => c.turnId === turnId);
      if (cpIdx >= 0) {
        const toUndo = sess.checkpoints.slice(cpIdx).reverse().map((cp) => ({
          ...cp,
          entries: cp.entries.map(normalizeCopilotCheckpointEntry)
        }));
        for (const cp of toUndo) {
          for (const e of [...cp.entries].reverse()) {
            if (e.type === 'rename') {
              if (await ctx.fs.exists(e.newPath)) await ctx.fs.rename(e.newPath, e.oldPath);
            } else if (e.prev === null) {
              if (await ctx.fs.exists(e.path)) await ctx.fs.delete(e.path);
            } else {
              await writeThroughEditorOrFs(e.path, e.prev, null);
            }
          }
        }
        sess.checkpoints = sess.checkpoints.slice(0, cpIdx);
      }
      const msgIdx = sess.history.findIndex((m) => m.turnId === turnId);
      if (msgIdx >= 0) sess.history = sess.history.slice(0, msgIdx);
      persist();
      renderMessages();
      renderChangesDock();
      updateUiBars();
      ctx.ui.toast('Restored workspace & chat to checkpoint', 'gold');
    };

    const undoLastTurn = async () => {
      const sess = activeSession();
      const cp = sess.checkpoints[sess.checkpoints.length - 1];
      if (!cp) return;
      const entries = cp.entries.map(normalizeCopilotCheckpointEntry).reverse();
      sess.checkpoints.pop();
      for (const e of entries) {
        if (e.type === 'rename') {
          if (await ctx.fs.exists(e.newPath)) await ctx.fs.rename(e.newPath, e.oldPath);
        } else if (e.prev === null) {
          if (await ctx.fs.exists(e.path)) await ctx.fs.delete(e.path);
        } else {
          await writeThroughEditorOrFs(e.path, e.prev, null);
        }
      }
      for (const m of sess.history) {
        if (m.turnId === cp.turnId && m.changes) {
          m.changes.forEach((c) => {
            if (c.status === 'applied' || c.status === 'kept') c.status = 'undone';
          });
        }
      }
      persist();
      renderMessages();
      renderChangesDock();
      updateUiBars();
      ctx.ui.toast('Undid last turn changes', 'gold');
    };

    /* ======================================================================
       9. Board of Experts, Blueprint Contract, Verification & Persevering Workers
       ====================================================================== */
    const fileMutexes = new Map();
    const withFileLocks = async (paths, fn) => {
      const sorted = [...new Set(paths.filter(Boolean).map(normalizeCopilotPath))].sort();
      const releases = [];
      for (const p of sorted) {
        while (fileMutexes.has(p)) await fileMutexes.get(p);
        let rel;
        const prom = new Promise((r) => (rel = r));
        fileMutexes.set(p, prom);
        releases.push(() => {
          fileMutexes.delete(p);
          rel();
        });
      }
      try {
        return await fn();
      } finally {
        for (const r of releases.reverse()) r();
      }
    };

    const parseBoardSynthesis = (rawText = '') => {
      const bpMatch = rawText.match(/<<<AURELIA_BLUEPRINT>>>[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*<<<END_BLUEPRINT>>>/);
      const blueprint = bpMatch ? bpMatch[1].trim() : '';

      const tasks = [];
      for (const m of rawText.matchAll(/<<<AURELIA_TASK>>>[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*<<<END_TASK>>>/g)) {
        const kv = {};
        for (const line of m[1].split(/\r?\n/)) {
          const mm = line.match(/^([A-Z_]+):\s*(.*)$/);
          if (mm) kv[mm[1].toLowerCase()] = mm[2].trim();
        }
        if (kv.title || kv.details) {
          const files = (kv.files || '').split(',').map((s) => s.trim()).filter((s) => s && s.toLowerCase() !== 'none');
          const deps = (kv.depends || kv.dependson || '').split(',').map((s) => s.trim()).filter((s) => s && s.toLowerCase() !== 'none');
          tasks.push(normalizeCopilotTask({
            id: kv.id || `T${tasks.length + 1}`,
            phase: (kv.phase || 'module').toLowerCase(),
            title: kv.title || `Task ${tasks.length + 1}`,
            files,
            dependsOn: deps,
            instructions: kv.details || kv.instructions || kv.title || '',
            acceptanceCriteria: kv.acceptance || kv.acceptancecriteria || '',
            stage: kv.stage || '',
            priority: kv.priority,
            reviewGate: kv.review_gate === undefined ? undefined : /^(?:true|yes|1)$/i.test(kv.review_gate),
            tier: kv.tier || '',
            status: 'pending'
          }, tasks.length));
        }
      }
      if (tasks.length) return { blueprint, tasks };

      const jsonMatch = rawText.match(/\[\s*\{[\s\S]*\}\s*\]/);
      if (jsonMatch) {
        try {
          const arr = JSON.parse(jsonMatch[0]);
          if (Array.isArray(arr) && arr.length) {
            return {
              blueprint,
              tasks: arr.map((t, i) => normalizeCopilotTask({
                id: String(t.id || `T${i + 1}`),
                phase: String(t.phase || 'module').toLowerCase(),
                title: String(t.title || `Task ${i + 1}`),
                files: Array.isArray(t.files) ? t.files.map(String) : [],
                dependsOn: Array.isArray(t.dependsOn) ? t.dependsOn.map(String) : [],
                instructions: String(t.instructions || t.title || ''),
                acceptanceCriteria: String(t.acceptanceCriteria || ''),
                stage: String(t.stage || ''),
                priority: t.priority,
                reviewGate: t.reviewGate,
                tier: String(t.tier || ''),
                status: 'pending'
              }, i))
            };
          }
        } catch {
          /* ignore */
        }
      }
      return { blueprint, tasks: [] };
    };

    /* ======================================================================
       9A. Task List State Machine, Deterministic Verifier & Unified Tool Executor
       ======================================================================
       Tasks transition pending -> running -> verifying -> done | failed | blocked
       (an exhausted pending task can fail; failed/blocked can reopen to pending).
       Every transition is guarded and
       telemetry-logged; executeAgentTool is the single deterministic dispatcher
       shared by the native tool-calling loop AND the <<<AURELIA_TOOL>>> tag
       fallback, returning structured results (errors included) so models
       self-correct mid-loop without restarting. */
    const transitionTask = (task, nextStatus, note = '') => {
      if (nextStatus === 'done' && !hasCopilotTaskVerificationEvidence(task)) {
        pushDbgLog({
          kind: 'system',
          level: 'warn',
          service: 'task-engine',
          keyId: 'system',
          keyLabel: 'Task Engine',
          model: 'deterministic',
          role: 'VERIFY',
          status: 'REJECTED',
          durationMs: 0,
          summary: `Task completion rejected without verification evidence: ${task.id}`,
          requestPreview: task.title,
          responsePreview: 'A task must pass deterministic verification before it can be marked done.'
        });
        return false;
      }
      if (!canCopilotTaskTransition(task.status, nextStatus)) {
        pushDbgLog({
          kind: 'system',
          level: 'warn',
          service: 'task-engine',
          keyId: 'system',
          keyLabel: 'Task Engine',
          model: 'deterministic',
          role: 'STATE',
          status: 'REJECTED',
          durationMs: 0,
          summary: `Invalid task transition ${task.id}: ${task.status} -> ${nextStatus}`,
          requestPreview: task.title,
          responsePreview: note
        });
        return false;
      }
      task.status = nextStatus;
      if (note || nextStatus === 'done') task.note = String(note).slice(0, 500);
      if (nextStatus === 'pending') task.cancelled = false;
      task.updatedAt = Date.now();
      scheduleProjectRunCheckpoint();
      return true;
    };

    const makeBoardTask = ({ id, title, phase, files, dependsOn, acceptanceCriteria, instructions, tier, stage, priority, reviewGate }) => ({
      ...normalizeCopilotTask({
        id: id || `T${Date.now() % 10000}`,
        title: title || 'Untitled task',
        phase: phase || 'module',
        files,
        dependsOn,
        acceptanceCriteria,
        instructions,
        stage,
        priority,
        reviewGate
      }),
      status: 'pending',
      tier: String(tier || ''),
      attempts: 0,
      failureHistory: [],
      cancelled: false
    });

    /* Deterministic post-task verification: syntax-check every target file in
       its final staged/written state before a task may reach 'done'. */
    const verifyTaskFiles = async (task, sharedWritten) => {
      const errs = [];
      for (const f of task.files || []) {
        try {
          const path = normalizeCopilotPath(f);
          let content = null;
          if (sharedWritten?.has(path)) content = sharedWritten.get(path);
          else if (await ctx.fs.exists(path)) content = await ctx.fs.readFile(path);
          if (content === null) {
            if (task.phase !== 'research') errs.push(`${f} missing`);
            continue;
          }
          const syn = checkSyntax(path, content);
          if (!syn.valid) errs.push(`${f}: ${syn.error}`);
        } catch (e) {
          errs.push(`${f}: ${e.message}`);
        }
      }
      return errs;
    };

    /* Serialize live-tab control so parallel agent tasks never race the iframe. */
    let liveTabChain = Promise.resolve();
    const withLiveTab = (fn) => {
      const run = liveTabChain.then(() => fn());
      liveTabChain = run.catch(() => {});
      return run;
    };

    const executeAgentTool = async (t, api) => {
      try {
        if (!canCopilotWrite(t.tool, api.mode, api.allowWrites)) {
          return { ok: false, text: `Write tools are disabled for this ${api.mode} step.` };
        }
        switch (t.tool) {
          case 'list_files': {
            const all = ctx.fs.listPaths().filter((p) => !isSensitivePath(p));
            return { ok: true, text: `list_files (${all.length} files):\n${all.join('\n')}`, ref: `Listed ${all.length} files` };
          }
          case 'search_files': {
            const hits = await ctx.fs.search(t.query || '');
            return { ok: true, text: `search("${t.query}"):\n${hits.slice(0, 25).map((h) => `${h.path}:${h.line}: ${h.text}`).join('\n') || 'none'}`, ref: `Searched "${t.query}"` };
          }
          case 'semantic_search': {
            const hits = await workspaceIndex.query(t.query || '', 6, api.sharedWritten, api.targetFiles);
            const coverage = `${workspaceIndex.indexedCount}/${workspaceIndex.totalCount} files indexed`;
            return { ok: true, text: `semantic_search("${t.query}") [${coverage}]:\n${hits.map((h) => `${h.path} (${h.score.toFixed(2)}): ${h.preview.slice(0, 200)}`).join('\n') || 'none'}`, ref: `Semantic search "${t.query}" (${coverage})` };
          }
          case 'find_references': {
            const hits = await findReferences(t.symbol || '', 30);
            return { ok: true, text: `references("${t.symbol}"):\n${hits.map((h) => `${h.path}:${h.line}: ${h.text}`).join('\n') || 'none'}`, ref: `Found ${hits.length} refs for ${t.symbol}` };
          }
          case 'get_preview_errors': {
            const errs = ctx.preview?.getErrors ? ctx.preview.getErrors() : [];
            return { ok: true, text: `preview_errors:\n${errs.map((e) => `${e.file}:${e.line || '?'} ${e.message}`).join('\n') || 'none'}`, ref: `Checked preview errors (${errs.length})` };
          }
          case 'get_outline': {
            const path = normalizeCopilotPath(t.path);
            const o = outlineOf(path, await api.readFile(path));
            return { ok: true, text: `outline(${t.path}, ${o.total} lines):\n${o.summary}`, ref: `Outlined ${t.path}` };
          }
          case 'read_lines': {
            const path = normalizeCopilotPath(t.path);
            api.readFiles.add(path);
            const n = numberLines(await api.readFile(path), Number(t.start) || 1, Number(t.end) || null);
            return { ok: true, text: `read(${t.path} L${n.start}-${n.end}/${n.total}):\n${redactSecrets(n.text)}`, ref: `Read ${t.path} (L${n.start}–${n.end})` };
          }
          case 'create_file': {
            if (!t.path) return { ok: false, text: 'ERROR: create_file requires PATH and CONTENT.' };
            const path = api.guardWritePath(t.path);
            const r = await api.stage(path, String(t.content || ''));
            return { ok: r.ok, text: r.message, ref: r.ok ? `Staged ${t.path}` : null };
          }
          case 'patch_file': {
            const spec = {
              mode: t.mode || (t.search ? 'search_replace' : 'line_range'),
              path: api.guardWritePath(t.path),
              start: t.start,
              end: t.end,
              search: t.search || '',
              replace: t.replace || ''
            };
            if (!spec.path) return { ok: false, text: 'ERROR: patch_file requires PATH.' };
            let before = null;
            try {
              before = await api.readFile(spec.path);
            } catch {
              /* missing file */
            }
            if (before === null || before === undefined) {
              return { ok: false, text: `ERROR: cannot read ${spec.path} — file missing. Create it first with create_file.` };
            }
            const applied = applyPatch(before, spec);
            if (!applied.ok) {
              api.readFiles.add(spec.path);
              const n = numberLines(before, 1, 160);
              return {
                ok: false,
                text: `ERROR: patch failed on ${spec.path}: ${applied.error}\nExact current lines (re-read with read_lines, then retry with a corrected SEARCH block):\n${n.text.slice(0, 4000)}`
              };
            }
            if (!api.readFiles.has(spec.path) && !(api.targetFiles || []).includes(spec.path)) {
              api.readFiles.add(spec.path);
              postNotice('WARNING', `Patched ${spec.path} without a prior read — edit verified by deterministic matcher.`, { source: 'read-before-edit' });
            }
            const st = await api.stageEdit(spec.path, applied.content, before);
            return { ok: st.ok, text: st.ok ? st.message : `ERROR: ${st.message}`, ref: st.ok ? `Patched ${spec.path}` : null };
          }
          case 'rename_path': {
            if (!t.old_path || !t.new_path) return { ok: false, text: 'ERROR: rename_path requires OLD_PATH and NEW_PATH.' };
            const oldPath = api.guardWritePath(t.old_path);
            const newPath = api.guardWritePath(t.new_path);
            api.pushChange({
              id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
              turnId: api.msg.turnId,
              type: 'rename',
              path: newPath,
              oldPath,
              beforeContent: '',
              afterContent: '',
              lines: [{ type: 'hdr', text: `${oldPath} -> ${newPath}` }],
              added: 0,
              removed: 0,
              status: 'pending'
            });
            return { ok: true, text: `Staged rename ${oldPath} -> ${newPath}.`, ref: `Rename ${oldPath} → ${newPath}` };
          }
          case 'delete_path': {
            if (!t.path) return { ok: false, text: 'ERROR: delete_path requires PATH.' };
            const path = api.guardWritePath(t.path);
            const prev = (await ctx.fs.exists(path)) ? await api.readFile(path) : '';
            api.pushChange({
              id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
              turnId: api.msg.turnId,
              type: 'delete',
              path,
              beforeContent: prev,
              afterContent: '',
              lines: [{ type: 'del', text: `- DELETE ${path}` }],
              added: 0,
              removed: 1,
              status: 'pending'
            });
            return { ok: true, text: `Staged delete ${path}.`, ref: `Delete ${path}` };
          }
          case 'update_notice_board': {
            const kindRaw = String(t.kind || t.type || 'DISCOVERY').toUpperCase();
            const kind = NOTICE_TYPES.includes(kindRaw) ? kindRaw : 'DISCOVERY';
            const text = String(t.text || '').slice(0, 400);
            if (!text.trim()) return { ok: false, text: 'ERROR: update_notice_board requires non-empty TEXT.' };
            const posted = postNotice(kind, text, { source: 'ai', pinned: Boolean(t.pinned) });
            if (!posted) return { ok: false, text: 'ERROR: the Notice Board is disabled; the note was not saved.' };
            return { ok: true, text: `Posted ${kind} to the shared Notice Board.` };
          }
          case 'get_notice_board': {
            const d = noticeBoardDigest(2400);
            return { ok: true, text: d || 'Notice Board is empty.' };
          }
          case 'manage_task_list': {
            const list = api.tasks || [];
            const action = String(t.action || '').toLowerCase();
            if (action === 'add') {
              if (list.length >= COPILOT_MAX_PROJECT_TASKS) {
                return { ok: false, text: `ERROR: task board reached its ${COPILOT_MAX_PROJECT_TASKS}-task persistence limit; do not add untracked work.` };
              }
              const nt = makeBoardTask({
                id: t.taskId,
                title: t.title,
                phase: t.phase,
                stage: t.stage,
                priority: t.priority,
                reviewGate: t.reviewGate,
                files: t.files,
                dependsOn: t.dependsOn,
                acceptanceCriteria: t.acceptanceCriteria,
                instructions: t.note || t.title,
                tier: t.tier
              });
              const issues = validateCopilotTaskMutation(list, nt);
              if (issues.length) return { ok: false, text: `ERROR: task was not added because the task graph is invalid: ${issues.slice(0, 5).join(' ')}` };
              list.push(nt);
              scheduleProjectRunCheckpoint();
              try {
                await updateProjectMemory({ tasks: list, review: activeProjectRun?.review });
              } catch (error) {
                msg.refs.push(`Private project memory update failed: ${redactSecrets(String(error?.message || error)).slice(0, 180)}`);
              }
              renderMessages();
              return { ok: true, text: `Task ${nt.id} added as pending. Board: ${list.map((x) => `${x.id}[${x.status}]`).join(', ')}` };
            }
            const task = list.find((x) => x.id === t.taskId);
            if (!task) {
              return { ok: false, text: `ERROR: unknown taskId "${t.taskId}". Known ids: ${list.map((x) => x.id).join(', ') || '(none)'}` };
            }
            if (action === 'update') {
              if (['running', 'verifying'].includes(task.status)) {
                return { ok: false, text: `ERROR: task ${task.id} cannot be re-scoped while it is ${task.status}; add a follow-up task instead.` };
              }
              const candidate = normalizeCopilotTask({
                ...task,
                title: t.title || task.title,
                phase: t.phase || task.phase,
                stage: t.stage || task.stage,
                priority: t.priority === undefined ? task.priority : t.priority,
                reviewGate: t.reviewGate === undefined ? task.reviewGate : t.reviewGate,
                files: Array.isArray(t.files) ? t.files.map(String) : task.files,
                dependsOn: Array.isArray(t.dependsOn) ? t.dependsOn.map(String) : task.dependsOn,
                acceptanceCriteria: t.acceptanceCriteria || task.acceptanceCriteria,
                instructions: t.note || task.instructions
              });
              const issues = validateCopilotTaskMutation(list, candidate, task.id);
              if (issues.length) return { ok: false, text: `ERROR: task was not updated because the task graph is invalid: ${issues.slice(0, 5).join(' ')}` };
              const changed = ['title', 'phase', 'stage', 'priority', 'reviewGate', 'files', 'dependsOn', 'acceptanceCriteria', 'instructions']
                .some((key) => JSON.stringify(candidate[key]) !== JSON.stringify(task[key]));
              const activeDependents = changed ? getCopilotActiveTaskDependents(list, task.id) : [];
              if (activeDependents.length) {
                return {
                  ok: false,
                  text: `ERROR: task ${task.id} cannot be changed while dependent task(s) are active: ${activeDependents.join(', ')}. Wait for them to finish or stop them first.`
                };
              }
              if (changed && task.status === 'done') {
                candidate.status = 'pending';
                candidate.note = 'Reopened because its scope or acceptance criteria changed.';
                delete candidate.fileDigests;
                delete candidate.verification;
                delete candidate.verifiedAt;
              }
              const nextTasks = list.map((item) => item.id === task.id ? candidate : item);
              const updated = changed ? reopenCopilotTaskDependents(nextTasks, task.id) : nextTasks;
              list.splice(0, list.length, ...updated);
              scheduleProjectRunCheckpoint();
              try {
                await updateProjectMemory({ tasks: list, review: activeProjectRun?.review });
              } catch (error) {
                msg.refs.push(`Private project memory update failed: ${redactSecrets(String(error?.message || error)).slice(0, 180)}`);
              }
              renderMessages();
              const reopened = updated.filter((item) => item.status === 'pending').map((item) => item.id);
              return { ok: true, text: `Task ${task.id} updated${reopened.length ? `; revalidation required for ${reopened.join(', ')}` : ''}.` };
            }
            const map = { complete: 'done', fail: 'failed', block: 'blocked', reopen: 'pending' };
            const next = map[action];
            if (!next) {
              return { ok: false, text: `ERROR: unknown manage_task_list action "${action}". Use add | update | complete | fail | block | reopen.` };
            }
            if (next === 'done') {
              return { ok: false, text: 'ERROR: completion is controlled by the task engine and only allowed after file and workspace verification pass.' };
            }
            if (next === 'pending') {
              const activeDependents = getCopilotActiveTaskDependents(list, task.id);
              if (activeDependents.length) {
                return {
                  ok: false,
                  text: `ERROR: task ${task.id} cannot be reopened while dependent task(s) are active: ${activeDependents.join(', ')}. Wait for them to finish or stop them first.`
                };
              }
            }
            const okT = transitionTask(task, next, String(t.note || ''));
            let reopenedDependents = [];
            if (okT && next === 'pending') {
              delete task.fileDigests;
              delete task.verification;
              delete task.verifiedAt;
              const priorStatuses = list.map((item) => item.status);
              const updated = reopenCopilotTaskDependents(list, task.id);
              reopenedDependents = updated
                .filter((item, index) => priorStatuses[index] === 'done' && item.status === 'pending')
                .map((item) => item.id);
              list.splice(0, list.length, ...updated);
            }
            renderMessages();
            return {
              ok: okT,
              text: okT
                ? `Task ${task.id} -> ${next}.${reopenedDependents.length ? ` Reopened dependent task(s): ${reopenedDependents.join(', ')}.` : ''}`
                : `ERROR: invalid transition ${task.status} -> ${next} for task ${task.id}.`
            };
          }
          case 'run_workspace_check': {
            const check = String(t.check || '').toLowerCase();
            if (!['test', 'lint', 'typecheck', 'build'].includes(check)) {
              return { ok: false, text: 'ERROR: check must be test, lint, typecheck, or build.' };
            }
            const profile = await discoverProjectProfile(api.sharedWritten);
            const aliases = {
              test: ['test', 'test:unit'],
              lint: ['lint'],
              typecheck: ['typecheck', 'type-check'],
              build: ['build']
            };
            const scriptName = profile.scriptNames.find((script) =>
              aliases[check].some((name) => script === name || script.startsWith(`${name}:`))
            );
            if (!scriptName) {
              return {
                ok: false,
                text: `NOT AVAILABLE: no package script for "${check}" was discovered. Discovered script names: ${profile.scriptNames.join(', ') || 'none'}.`
              };
            }
            const runner = ctx.app?.runWorkspaceCheck;
            const inspectRunner = ctx.app?.getWorkspaceCheckRunnerInfo;
            if (typeof runner !== 'function' || typeof inspectRunner !== 'function') {
              msg.validationRuns.push({ taskId: api.taskId, check, scriptName, status: 'unavailable', output: 'Local project check runner is unavailable.' });
              return {
                ok: false,
                text: `NOT RUN: this editor host has no paired local workspace-check runner. The "${scriptName}" script was not executed.`
              };
            }
            let runnerInfo;
            try {
              runnerInfo = await inspectRunner.call(ctx.app, {
                runnerUrl: state.config.workspaceCheckRunnerUrl,
                runnerToken: workspaceCheckRunnerToken
              });
              if (!runnerInfo.scriptNames.includes(scriptName)) {
                throw new Error(`The paired project's package.json does not contain "${scriptName}". Save package.json and refresh the project profile.`);
              }
            } catch (error) {
              const output = redactSecrets(String(error?.message || error)).slice(0, 360);
              msg.validationRuns.push({ taskId: api.taskId, check, scriptName, status: 'unavailable', output });
              return { ok: false, text: `NOT RUN: local check runner is unavailable or unpaired. ${output}` };
            }
            const approved = await ctx.ui.confirm({
              title: `Run project ${check} check?`,
              message: `Run "${scriptName}" in "${runnerInfo.rootName}"? Project scripts can execute code, read and write files, and use the network. Continue only if this project is trusted.`,
              confirmLabel: 'Run project script'
            });
            if (!approved) {
              msg.validationRuns.push({ taskId: api.taskId, check, scriptName, status: 'cancelled', output: 'User declined execution.' });
              return { ok: false, text: 'CANCELLED: the user declined to run the project script.' };
            }
            let result;
            try {
              result = await runner.call(ctx.app, {
                kind: check,
                scriptName,
                runnerUrl: state.config.workspaceCheckRunnerUrl,
                runnerToken: workspaceCheckRunnerToken,
                timeoutMs: 120000,
                signal: state.abortController?.signal
              });
            } catch (error) {
              const cancelled = Boolean(state.abortController?.signal.aborted);
              const output = redactSecrets(String(error?.message || error)).slice(0, 360);
              msg.validationRuns.push({
                taskId: api.taskId,
                check,
                scriptName,
                status: cancelled ? 'cancelled' : 'unavailable',
                output: cancelled ? 'User stopped the project check.' : output
              });
              return {
                ok: false,
                text: cancelled
                  ? 'CANCELLED: the project check was stopped; no passing result was recorded.'
                  : `NO VERIFIED RESULT: the local runner did not return a check result. ${output}`
              };
            }
            const validation = normalizeCopilotValidationResult(result, {
              taskId: api.taskId,
              check,
              scriptName
            });
            validation.output = redactSecrets(validation.output);
            msg.validationRuns.push(validation);
            const status = validation.status === 'pass' ? 'PASS' : 'FAIL';
            const detail = validation.output ? `\n${validation.output}` : '';
            const text = `PROJECT_CHECK ${status}: ${check} (${scriptName})${validation.exitCode === null ? '' : `; exit ${validation.exitCode}`}${detail}`;
            return { ok: result.ok, text, ref: text.slice(0, 500) };
          }
          case 'run_live_tab_check': {
            if (!state.config.enableLiveProbe) return { ok: false, text: 'ERROR: Live probe is disabled in Copilot settings.' };
            return await withLiveTab(async () => {
              if (liveState.active) {
                if (t.reload !== false) await reloadLiveFrame(api.sharedWritten);
              } else {
                const opened = await openLiveTab(api.sharedWritten);
                if (!opened) return { ok: false, text: 'ERROR: Live tab unavailable — no HTML entry file found in the workspace.' };
              }
              let snap = (await sendLiveCmd('snapshot')).result;
              const commandResults = [];
              for (const c of (Array.isArray(t.commands) ? t.commands : []).slice(0, 6)) {
                const r = await sendLiveCmd(String(c.action || 'snapshot'), { selector: c.selector, value: c.value, script: c.script });
                commandResults.push({
                  action: c.action,
                  selector: c.selector || '',
                  ok: r.ok,
                  error: r.error || null,
                  errors: r.result?.errors || [],
                  textPreview: (r.result?.textPreview || '').slice(0, 180)
                });
                if (r.ok && r.result) snap = r.result;
              }
              const compact = {
                title: snap?.title || '',
                overflowX: Boolean(snap?.overflowX),
                viewport: snap?.viewport || null,
                errors: (snap?.errors || []).slice(0, 8),
                warnings: (snap?.warnings || []).slice(0, 6),
                brokenImgs: (snap?.brokenImgs || []).slice(0, 5),
                interactiveCount: (snap?.interactive || []).length,
                interactiveSample: (snap?.interactive || []).slice(0, 12),
                textPreview: (snap?.textPreview || '').slice(0, 350),
                commandResults
              };
              return { ok: true, text: `live_tab_check:\n${JSON.stringify(compact).slice(0, 3400)}`, ref: `Live tab probed (${compact.errors.length} errors)` };
            });
          }
          default:
            return {
              ok: false,
              text: `ERROR: unknown tool "${t.tool}". Valid tools: list_files, search_files, semantic_search, find_references, get_outline, read_lines, get_preview_errors, get_notice_board, update_notice_board, manage_task_list, run_workspace_check, run_live_tab_check, create_file, patch_file, rename_path, delete_path.`
            };
        }
      } catch (err) {
        return { ok: false, text: `Tool error: ${err.message}` };
      }
    };

    const runSingleTaskLoop = async ({
      taskPrompt,
      taskTitle,
      taskId = '',
      targetFiles = [],
      requireWrites = false,
      requireReview = false,
      allowWrites = true,
      strictTargetFiles = false,
      goal,
      blueprint = '',
      depContext = '',
      depFiles = [],
      sharedWritten = new Map(),
      mode,
      approach = PROJECT_APPROACHES['vscode-copilot'],
      rules,
      repoMap,
      context,
      historyText = '',
      images = [],
      preferredService = null,
      excludeModelIds = [],
      msg,
      snap,
      autoKeepTurn,
      allowStream = false
    }) => {
      const noticeDigest = noticeBoardDigest();
      const sys = buildWorkerSystemPrompt(mode, rules, approach, noticeDigest);
      const digest = [];
      const recentObs = [];
      let reviewPassed = false;
      const readFiles = new Set([...targetFiles.filter(Boolean), ...depFiles.filter(Boolean)]);
      const validateWritePath = createCopilotWritePathGuard(targetFiles, strictTargetFiles);
      const stagedFiles = new Map();
      const localChanges = [];
      const maxSteps = Number(state.config.maxSteps) === -1 ? 999 : Math.max(3, Number(state.config.maxSteps) || 12);
      const readFile = async (p) => {
        if (stagedFiles.has(p)) return stagedFiles.get(p);
        if (sharedWritten.has(p)) return sharedWritten.get(p);
        return await ctx.fs.readFile(p);
      };
      let coderModel = null;
      let finalReply = '';
      let reviewed = false;

      /* --- v7.4: multi-turn conversation, native tool loop & delta context packing --- */
      const conversation = [];
      let conversationStarted = false;
      let convModelKey = '';
      let totalToolRounds = 0;
      const MAX_TOOL_ROUNDS_PER_STEP = 6;
      const MAX_TOTAL_TOOL_ROUNDS = 24;
      const seenNoticeIds = new Set(getNoticeBoard().map((e) => e.id));
      let lastDeltaChangeCount = 0;
      let stepsUsed = 0;
      let savedTokens = 0;
      const baselinePromptTokens = estTokens(`${historyText}${goal}${blueprint}${repoMap}${depContext}${context}`);

      const stageCreateOrStitch = async (targetPath, nextContent) => {
        try {
          targetPath = validateWritePath(targetPath);
        } catch (err) {
          return { ok: false, message: `Rejected file path: ${err.message}` };
        }
        if (hasLazyPlaceholders(nextContent)) {
          return { ok: false, message: `Rejected ${targetPath}: contains lazy placeholder comments. Write full working code.` };
        }
        const syn = checkSyntax(targetPath, nextContent);
        if (!syn.valid) {
          return { ok: false, message: `Syntax/completeness error in ${targetPath}: ${syn.error}. Fix immediately.` };
        }
        const exists = sharedWritten.has(targetPath) || (await ctx.fs.exists(targetPath));
        const prev = exists ? await readFile(targetPath) : '';
        const isExplicitRewrite = /\b(?:rewrite|compact|replace|refactor)\b/i.test(taskTitle || '');
        if (exists && !isExplicitRewrite && prev.split('\n').length > Number(state.config.maxOverwriteLines)) {
          if (nextContent.split('\n').length < prev.split('\n').length * 0.7) {
            return { ok: false, message: `Rejected full overwrite of ${targetPath} (${prev.split('\n').length} lines). Emit <<<AURELIA_PATCH>>> instead.` };
          }
        }
        stagedFiles.set(targetPath, nextContent);
        sharedWritten.set(targetPath, nextContent);
        const diff = computeDiff(prev, nextContent);
        localChanges.push({
          id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          turnId: msg.turnId,
          type: exists ? 'edit' : 'create',
          path: targetPath,
          beforeContent: prev,
          afterContent: nextContent,
          ...diff,
          status: 'pending'
        });
        digest.push(`- Staged ${exists ? 'edit' : 'create'} ${targetPath} (${nextContent.split('\n').length} lines).`);
        /* Deterministic breaking-export guard -> Notice Board */
        try {
          if (exists && prev && /\.(?:m?js|tsx?)$/i.test(targetPath)) {
            const beforeConn = parseFileConnections(targetPath, prev);
            const afterConn = parseFileConnections(targetPath, nextContent);
            const removed = beforeConn.exports.filter((e) => !afterConn.exports.includes(e));
            if (beforeConn.hasDefaultExport && !afterConn.hasDefaultExport) removed.push('default');
            if (removed.length) {
              postNotice('WARNING', `${targetPath} no longer exports: ${removed.join(', ')} — importer files may break.`, { source: 'export-guard' });
            }
          }
        } catch {
          /* non-fatal */
        }
        return { ok: true, message: `Staged ${targetPath} successfully.` };
      };

      const stageEdit = async (path, nextContent, prev) => {
        try {
          path = validateWritePath(path);
        } catch (err) {
          return { ok: false, message: `Rejected file path: ${err.message}` };
        }
        const syn = checkSyntax(path, nextContent);
        if (!syn.valid) return { ok: false, message: `Syntax error after patching ${path}: ${syn.error}` };
        stagedFiles.set(path, nextContent);
        sharedWritten.set(path, nextContent);
        const diff = computeDiff(prev, nextContent);
        localChanges.push({ id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`, turnId: msg.turnId, type: 'edit', path, beforeContent: prev, afterContent: nextContent, ...diff, status: 'pending' });
        digest.push(`- Patched ${path}`);
        return { ok: true, message: `Patched ${path} cleanly.` };
      };

      const api = {
        msg,
        taskId,
        mode,
        allowWrites,
        obs: [],
        readFiles,
        stagedFiles,
        sharedWritten,
        localChanges,
        digest,
        targetFiles,
        tasks: msg.tasks || [],
        guardWritePath: validateWritePath,
        readFile,
        stage: stageCreateOrStitch,
        stageEdit,
        pushChange: (chg) => localChanges.push(chg)
      };

      const buildTurnOnePrompt = (steering) => {
        const memoryDigest = projectMemoryDigest();
        return (
          `${historyText ? `RECENT CONVERSATION:\n${historyText}\n\n` : ''}` +
          `PROJECT GOAL:\n${goal}\n\n` +
          `${memoryDigest ? `PRIVATE PROJECT MEMORY (compact progress, task dependency graph, review gates, and import graph; verify against current files):\n${memoryDigest}\n\n` : ''}` +
          `${blueprint ? `ARCHITECTURAL BLUEPRINT & INTERFACE CONTRACT:\n${blueprint}\n\n` : ''}` +
          `ASSIGNED TASK:\n${taskPrompt}\n\n` +
          `LIVE REPO MAP (EXPORTS / IMPORTS / DOM IDS):\n${repoMap}\n\n` +
          `${depContext ? `DEPENDENCY FILES:\n${depContext}\n\n` : ''}` +
          `${context ? `CONTEXT:\n${context}\n\n` : ''}` +
          `${digest.length ? `PROGRESS:\n${digest.join('\n')}\n\n` : ''}` +
          `${recentObs.length ? `OBSERVATIONS:\n${recentObs.slice(-3).join('\n\n')}\n\n` : ''}` +
          `${steering}Step 1: ${mode === 'ask' ? 'Answer clearly.' : 'Write ONLY the target file(s) using <<<AURELIA_TOOL>>> (create_file) or <<<AURELIA_PATCH>>>.'}`
        );
      };

      const buildDeltaPrompt = (step, steering) => {
        const parts = [
          `STEP ${step} DELTA UPDATE (full repo map, blueprint, dependency files and context were already sent in Turn 1 — do not request or restate them):`
        ];
        const newChanges = localChanges.slice(lastDeltaChangeCount);
        if (newChanges.length) {
          parts.push(
            `WORKSPACE DELTAS (edits staged since the last turn):\n${newChanges
              .slice(-8)
              .map((c) => {
                const dl = c.lines.filter((l) => l.type !== 'ctx').slice(0, 18).map((l) => l.text).join('\n');
                return `--- ${c.path} (+${c.added || 0}/-${c.removed || 0}) ---\n${dl}`;
              })
              .join('\n')}`
          );
          lastDeltaChangeCount = localChanges.length;
        }
        const freshNotices = getNoticeBoard().filter((e) => !seenNoticeIds.has(e.id)).slice(0, 6);
        if (freshNotices.length) {
          freshNotices.forEach((e) => seenNoticeIds.add(e.id));
          parts.push(`NOTICE BOARD UPDATES:\n${freshNotices.map((e) => `[${e.type}] ${e.text.slice(0, 200)}`).join('\n')}`);
        }
        if (digest.length) parts.push(`PROGRESS:\n${digest.slice(-10).join('\n')}`);
        if (recentObs.length) parts.push(`OBSERVATIONS:\n${recentObs.slice(-3).join('\n\n')}`);
        if (steering) parts.push(steering.trim());
        parts.push(`Step ${step}: ${mode === 'ask' ? 'Answer clearly.' : 'Write ONLY the target file(s) using <<<AURELIA_TOOL>>> (create_file) or <<<AURELIA_PATCH>>>.'}`);
        return parts.join('\n\n');
      };

      for (let step = 1; step <= maxSteps; step++) {
        if (state.abortController.signal.aborted) break;

        stepsUsed = step;
        let steering = '';
        if (state.steeringNotes.length) {
          steering = `\n\nUSER STEERING UPDATE:\n${state.steeringNotes.splice(0).join('\n')}\n`;
        }

        /* Conversation mode: Edit/Agent turns run as a true multi-turn thread with
           native tool calling; Ask keeps its streaming single-shot behaviour. */
        const useConversation = !allowStream && state.config.enableNativeTools && mode !== 'ask';
        let out;

        if (useConversation) {
          if (!conversationStarted) {
            conversation.push({ role: 'system', content: sys });
            conversation.push({ role: 'user', content: buildTurnOnePrompt(steering), ...(images.length ? { images } : {}) });
            conversationStarted = true;
          } else {
            const deltaText = state.config.enableDeltaContext ? buildDeltaPrompt(step, steering) : buildTurnOnePrompt(steering);
            if (state.config.enableDeltaContext) savedTokens += baselinePromptTokens;
            conversation.push({ role: 'user', content: deltaText });
          }
          /* Deterministic guard: never attach a huge tool schema to an oversized turn-1 payload */
          const heavyFirstTurn = conversation.length === 2 && estTokens(conversation[1].content) > 26000;
          const askOpts = {
            role: 'coder',
            roleLabel: 'Coder Agent',
            sysPrompt: sys,
            userPrompt: conversation[conversation.length - 1].content,
            messages: conversation,
            maxTokens: 8192,
            preferredService,
            excludeIds: excludeModelIds,
            useTools: !heavyFirstTurn,
            images,
            stickyModel: convModelKey || null
          };
          out = await askPool(askOpts);
          if (out.model) convModelKey = `${out.model.serviceId}::${out.model.modelId}`;
          conversation.push({ role: 'assistant', content: out.text || '', ...(out.toolCalls?.length ? { tool_calls: out.toolCalls } : {}) });

          /* Native tool-calling rounds with mid-loop recovery: structured tool
             results (including deterministic errors) go straight back as tool
             messages so the model self-corrects without restarting the task. */
          let stepToolRounds = 0;
          let toolGuard = 0;
          while (
            out.toolCalls?.length &&
            stepToolRounds < MAX_TOOL_ROUNDS_PER_STEP &&
            totalToolRounds < MAX_TOTAL_TOOL_ROUNDS &&
            toolGuard++ < MAX_TOOL_ROUNDS_PER_STEP + 2 &&
            !state.abortController.signal.aborted
          ) {
            stepToolRounds++;
            totalToolRounds++;
            state.dbg.stats.toolTurns++;
            for (const tc of out.toolCalls) {
              let args = tc.args || {};
              if (typeof args === 'string') {
                try {
                  args = JSON.parse(args || '{}');
                } catch {
                  args = {};
                }
              }
              const res = await executeAgentTool({ ...args, tool: tc.name }, api);
              if (res.ref) msg.refs.push(res.ref);
              conversation.push({
                role: 'tool',
                tool_call_id: tc.id || `tc_${totalToolRounds}`,
                name: tc.name,
                content: String(res.text).slice(0, 7000)
              });
            }
            renderMessages();
            out = await askPool({ ...askOpts, stickyModel: convModelKey || null, useTools: true, userPrompt: '(native tool results follow as tool messages)' });
            if (out.model) convModelKey = `${out.model.serviceId}::${out.model.modelId}`;
            conversation.push({ role: 'assistant', content: out.text || '', ...(out.toolCalls?.length ? { tool_calls: out.toolCalls } : {}) });
          }
          if (out.toolCalls?.length && !state.abortController.signal.aborted) {
            const exhausted = stepToolRounds >= MAX_TOOL_ROUNDS_PER_STEP
              ? 'per-step'
              : totalToolRounds >= MAX_TOTAL_TOOL_ROUNDS
                ? 'per-task'
                : 'safety';
            throw new Error(
              `Native tool-call ${exhausted} limit reached with ${out.toolCalls.length} unprocessed call(s); refusing to complete this task.`
            );
          }
        } else {
          const memoryDigest = step === 1 ? projectMemoryDigest() : '';
          const userPrompt =
            `${historyText ? `RECENT CONVERSATION:\n${historyText}\n\n` : ''}` +
            `PROJECT GOAL:\n${goal}\n\n` +
            `${memoryDigest ? `PRIVATE PROJECT MEMORY (compact progress, task dependency graph, review gates, and import graph; verify against current files):\n${memoryDigest}\n\n` : ''}` +
            `${blueprint ? `ARCHITECTURAL BLUEPRINT & INTERFACE CONTRACT:\n${blueprint}\n\n` : ''}` +
            `ASSIGNED TASK:\n${taskPrompt}\n\n` +
            `LIVE REPO MAP (EXPORTS / IMPORTS / DOM IDS):\n${repoMap}\n\n` +
            `${depContext ? `DEPENDENCY FILES:\n${depContext}\n\n` : ''}` +
            `${context ? `CONTEXT:\n${context}\n\n` : ''}` +
            `${digest.length ? `PROGRESS:\n${digest.join('\n')}\n\n` : ''}` +
            `${recentObs.length ? `OBSERVATIONS:\n${recentObs.slice(-3).join('\n\n')}\n\n` : ''}` +
            `${steering}Step ${step}: ${mode === 'ask' ? 'Answer clearly.' : 'Write ONLY the target file(s) using <<<AURELIA_TOOL>>> (create_file) or <<<AURELIA_PATCH>>>.'}`;

          out = await askPool({
            role: step === 1 && mode === 'agent' && !targetFiles.length ? 'scout' : 'coder',
            roleLabel: mode === 'ask' ? 'Ask' : 'Coder Agent',
            sysPrompt: sys,
            userPrompt,
            maxTokens: 8192,
            preferredService,
            excludeIds: excludeModelIds,
            useTools: mode === 'ask' ? false : !allowStream && step === 1 && !depContext,
            images: step === 1 ? images : [],
            onToken: allowStream
              ? (full) => {
                  msg.text = full.replace(/<(?:THINK|PLAN)>[\s\S]*?<\/(?:THINK|PLAN)>/gi, '').trim();
                  renderMessages();
                }
              : null
          });
        }
        coderModel = out.model;

        /* In conversation mode native calls were consumed by the tool loop, so parse
           tags only; in flattened mode native calls still flow through parseResponse. */
        const parsed = parseResponse(out.text, targetFiles.length === 1 ? targetFiles[0] : null, useConversation ? [] : out.toolCalls);
        if (parsed.notes.length) msg.notes.push(...parsed.notes);

        const obs = [];
        api.obs = obs;
        for (const t of parsed.tools) {
          const res = await executeAgentTool(t, api);
          obs.push(res.text);
          if (res.ref) msg.refs.push(res.ref);
        }

        if (mode !== 'ask' && allowWrites && parsed.unclosedTool) {
          try {
            msg.refs.push(`Auto-continuing ${parsed.unclosedTool.path}`);
            const completedContent = await completeTruncatedFile(parsed.unclosedTool, coderModel.serviceId);
            const r = await stageCreateOrStitch(parsed.unclosedTool.path, completedContent);
            obs.push(r.message);
          } catch (err) {
            obs.push(`Continuation failed for ${parsed.unclosedTool.path}: ${err.message}`);
          }
        }

        if (mode !== 'ask' && allowWrites) {
          for (const p of parsed.patches) {
            try {
              p.path = validateWritePath(p.path);
              let before;
              try {
                before = await readFile(p.path);
              } catch {
                obs.push(`Patch target ${p.path} does not exist yet — create it first with create_file.`);
                continue;
              }
              const applied = applyPatch(before, p);
              if (!applied.ok) {
                if (!readFiles.has(p.path)) {
                  readFiles.add(p.path);
                  const n = numberLines(before, 1, 160);
                  obs.push(`READ-BEFORE-EDIT — patch failed on ${p.path}: ${applied.error}\nExact current lines:\n${n.text}`);
                } else {
                  obs.push(`Patch failed on ${p.path}: ${applied.error}`);
                }
                continue;
              }
              if (!readFiles.has(p.path) && !targetFiles.includes(p.path)) {
                readFiles.add(p.path);
                postNotice('WARNING', `Patched ${p.path} without a prior read — edit was verified by the deterministic matcher.`, { source: 'read-before-edit' });
              }
              const st = await stageEdit(p.path, applied.content, before);
              obs.push(st.message);
            } catch (err) {
              obs.push(`Patch error on ${p.path}: ${err.message}`);
            }
          }

          for (const mf of parsed.mdFiles) {
            if (!stagedFiles.has(mf.path)) {
              const r = await stageCreateOrStitch(mf.path, mf.content);
              obs.push(r.message);
            }
          }
        }

        if (obs.length) recentObs.push(obs.join('\n'));
        renderMessages();

        if (requireWrites && !localChanges.length) {
          if (step < maxSteps) {
            recentObs.push(
              `PERSEVERANCE CHECK: Zero valid files were written yet. Output the COMPLETE file for: ${targetFiles.join(', ') || 'target file'} using:\n<<<AURELIA_TOOL>>>\nTOOL: create_file\nPATH: ${targetFiles[0] || 'file.js'}\nCONTENT:\n...\n<<<END_TOOL>>>`
            );
            continue;
          }
          throw new Error(`No valid files written for "${taskTitle}" after ${maxSteps} step(s).`);
        }

        const hasErr = obs.some((o) => /failed|error|Rejected/i.test(o));
        const readMore = parsed.tools.some((t) => ['list_files', 'search_files', 'semantic_search', 'find_references', 'get_outline', 'read_lines', 'get_preview_errors'].includes(t.tool)) && !parsed.reply && !localChanges.length;
        if (hasErr || readMore) continue;

        if ((state.config.enableReviewer || requireReview) && localChanges.length && !reviewed) {
          reviewed = true;
          const exclude = state.models.length > 1 && coderModel ? [`${coderModel.serviceId}::${coderModel.modelId}`] : [];
          const diffText = localChanges.map((c) => `FILE: ${c.path}\n${c.lines.map((d) => d.text).join('\n')}`).join('\n\n');
          try {
            const rev = await askPool({
              role: 'reviewer',
              roleLabel: 'Reviewer',
              excludeIds: exclude,
              sysPrompt: 'Review the exact code diff against the task acceptance criteria and project contracts. Check correctness, completeness, edge cases, and regressions. Start with VERDICT: APPROVE or VERDICT: CRITIQUE followed by concise actionable notes.',
              userPrompt: `TASK: ${taskTitle}\nACCEPTANCE CRITERIA:\n${taskPrompt.slice(0, 1200)}\n\nGOAL: ${goal}\n\n${blueprint ? `CONTRACT:\n${blueprint.slice(0, 1800)}\n\n` : ''}NOTICE BOARD:\n${noticeDigest || '(empty)'}\n\nCHANGES:\n${diffText}`,
              maxTokens: 1200
            });
            msg.critiques.push({
              task: taskTitle,
              model: `${rev.model.serviceId}/${rev.model.modelId}`,
              text: rev.text.trim()
            });
            renderMessages();
            const critique = /VERDICT:\s*CRITIQUE/i.test(rev.text) && !/VERDICT:\s*APPROVE/i.test(rev.text);
            const approve = /VERDICT:\s*APPROVE/i.test(rev.text) && !critique;
            if (critique) {
              if (step < maxSteps) {
                if (requireReview) reviewed = false;
                recentObs.push(`REVIEWER CRITIQUE (fix these issues before finishing):\n${rev.text.trim().slice(0, 1800)}`);
                continue;
              }
              if (requireReview) throw new Error(`Required reviewer found unresolved issues: ${rev.text.trim().slice(0, 500)}`);
            }
            if (requireReview && !approve) throw new Error('Required reviewer did not return an explicit APPROVE verdict.');
            if (approve) reviewPassed = true;
          } catch (error) {
            if (requireReview) throw new Error(`Required task review failed: ${String(error?.message || error).slice(0, 360)}`);
          }
        }

        finalReply = parsed.reply || (localChanges.length ? `Completed: ${taskTitle}` : 'Done.');
        break;
      }

      if (requireWrites && !localChanges.length) {
        throw new Error(`Task "${taskTitle}" produced 0 file changes.`);
      }

      /* Token-savings telemetry: delta packing skipped re-sending the full
         repo map / blueprint / dependency / context payload on every step. */
      if (savedTokens > 0) {
        state.dbg.stats.savedTokens += savedTokens;
        pushDbgLog({
          kind: 'system',
          level: 'ok',
          service: 'delta-packer',
          keyId: 'system',
          keyLabel: 'Delta Context',
          model: coderModel?.modelId || '-',
          role: 'Context',
          status: 'SAVED',
          durationMs: 0,
          summary: `Delta packing saved ~${savedTokens.toLocaleString()} prompt tokens over ${stepsUsed} step(s)`,
          requestPreview: taskTitle,
          responsePreview: ''
        });
        persist();
      }

      const shouldAutoApply = autoKeepTurn || !state.config.confirmBeforeApply;
      for (const c of localChanges) {
        if (shouldAutoApply && (autoKeepTurn || (c.type !== 'delete' && c.type !== 'rename'))) {
          await applyChange(c, snap, autoKeepTurn);
        }
        msg.changes.push(c);
      }
      renderChangesDock();
      return { reply: finalReply, model: coderModel, changes: localChanges, reviewPassed };
    };

    const runBoardOfExperts = async (goal, repoMap, context, rules, msg, approach = PROJECT_APPROACHES['vscode-copilot']) => {
      const pods = getActiveServicePods(estTokens(goal + repoMap + context));
      if (!pods.length) throw new Error('No active models available.');
      const workspaceFileCount = ctx.fs.listPaths().filter((path) => !isSensitivePath(path)).length;
      const proposalTokens = Math.min(4096, 2200 + Math.min(workspaceFileCount, 12) * 150);
      const synthesisTokens = Math.min(8192, Math.max(4096, 2400 + Math.min(workspaceFileCount, 16) * 350));
      await ensureProjectMemory();
      const memoryContext = projectMemoryDigest();

      state.liveStatus = pods.length > 1 ? `Board of ${pods.length} PMs designing architecture…` : 'Designing architectural blueprint…';
      updateUiBars();
      renderMessages();

      const pmSys = `You are a software architecture planner. Produce a concrete plan that can be implemented and verified:
1. A heading named "## File List" containing every required project file as one path per line, with a short purpose.
2. Module Interface Contracts (exact exported function/class names & signatures per file)
3. UI & CSS Contracts (exact HTML element IDs, data attributes, CSS custom properties)
4. Skeleton-to-finish breakdown with explicit dependencies, exactly one owned file per task, and testable acceptance criteria.
5. Use unique task IDs; every dependency must name a task in this plan. Keep tasks small enough to verify independently.
${approach?.plannerProtocol || ''}`;

      const pmProposals = await Promise.allSettled(
        pods.map((pod) =>
          askPool({
            role: 'planner',
            roleLabel: 'Board PM',
            preferredService: pod.serviceId,
            sysPrompt: pmSys,
            userPrompt: `GOAL:\n${goal}\n\n${memoryContext ? `PRIVATE PROJECT MEMORY:\n${memoryContext}\n\n` : ''}CURRENT REPO MAP:\n${repoMap}\n\n${context ? `CONTEXT:\n${context}` : ''}\n${rules ? `RULES:\n${rules}` : ''}`,
            maxTokens: proposalTokens
          })
        )
      );

      const unavailableProposals = pmProposals.flatMap((result, index) =>
        result.status === 'rejected'
          ? [`PM ${index + 1}: ${redactSecrets(String(result.reason?.message || result.reason || 'Unknown planner error')).slice(0, 180)}`]
          : []
      );
      if (unavailableProposals.length) {
        msg.refs.push(`Board PM proposals unavailable: ${unavailableProposals.join('; ')}`);
      }
      const validProposals = pmProposals.flatMap((result, index) =>
        result.status === 'fulfilled'
          ? [`PM ${index + 1} (${result.value.model.serviceId}):\n${result.value.text}`]
          : []
      );

      if (!validProposals.length) throw new Error('Board of Experts could not reach any service.');
      msg.notes.push(`Board Proposals (${validProposals.length} service PMs):\n` + validProposals.join('\n\n---\n\n'));

      state.liveStatus = 'Synthesizing Blueprint Contract & Task Board…';
      updateUiBars();
      renderMessages();

      const synthSys = `Synthesize the PM proposals into:
1. ONE shared <<<AURELIA_BLUEPRINT>>>...<<<END_BLUEPRINT>>> containing:
   - A "## File List" section with every required project file, one path per line and a short purpose
   - Exact exported symbols & signatures per JS file
   - Exact HTML element IDs & CSS variables/classes so every file wires together 100% accurately.
2. Ordered, non-overlapping <<<AURELIA_TASK>>> blocks from discovery/design through implementation, integration, verification, review and delivery as the project actually needs. Every listed file must be assigned to exactly one 1-file task. Give each task a useful dependency, explicit acceptance criteria, a stage, and priority from 0 (normal) to 100 (urgent). Make review checkpoints risk-based; every changed file task receives a reviewer gate:

<<<AURELIA_BLUEPRINT>>>
...concise interface & DOM ID contract...
<<<END_BLUEPRINT>>>

<<<AURELIA_TASK>>>
ID: T1
PHASE: skeleton
STAGE: foundation
PRIORITY: 70
REVIEW_GATE: true
TITLE: Create index.html entry shell
FILES: index.html
DEPENDS: none
ACCEPTANCE: index.html links styles/main.css & src/main.js with exact Blueprint IDs and zero wiring errors
DETAILS: Build complete HTML5 shell linking styles/main.css and src/main.js with exact IDs from Blueprint.
<<<END_TASK>>>`;

      const synth = await askPool({
        role: 'planner',
        roleLabel: 'Board Chair',
        sysPrompt: synthSys,
        userPrompt: `GOAL:\n${goal}\n\n${memoryContext ? `PRIVATE PROJECT MEMORY:\n${memoryContext}\n\n` : ''}REPO MAP:\n${repoMap}\n\nPM PROPOSALS:\n${validProposals.join('\n\n')}`,
        maxTokens: synthesisTokens
      });

      let parsed = parseBoardSynthesis(synth.text);
      let blueprint = parsed.blueprint;
      let tasks = parsed.tasks;
      const wholeProject = isWholeProjectRequest(goal);
      const initialSpecs = extractBlueprintFileSpecs(blueprint);
      const missingBeforeRepair = getUnassignedBlueprintFiles(initialSpecs, tasks);
      const initialPlanIssues = getCopilotProjectPlanIssues(blueprint, tasks);
      const needsPlanRepair = Boolean(
        synth.truncated ||
        (wholeProject && initialPlanIssues.length)
      );
      if (needsPlanRepair) {
        try {
          state.liveStatus = 'Completing and checking the project file plan…';
          updateUiBars();
          const repair = await askPool({
            role: 'planner',
            roleLabel: 'Plan Completeness Check',
            sysPrompt: `Repair an incomplete project plan. Return a complete concise <<<AURELIA_BLUEPRINT>>> with a "## File List" section and 1-file <<<AURELIA_TASK>>> blocks for every required file. Include dependencies, contracts, and acceptance criteria. Do not write code. Every task must have exactly one target file; do not emit unscoped tasks. Ensure the result is complete even if the earlier response was truncated.`,
            userPrompt: `GOAL:\n${goal}\n\nCURRENT PLAN ISSUES:\n${initialPlanIssues.join('\n') || '(only the response was truncated)'}\n\nCURRENT BLUEPRINT:\n${blueprint || '(missing)'}\n\nCURRENT TASKS:\n${tasks.map((task) => `${task.id}: ${task.title} [${(task.files || []).join(', ') || 'unscoped'}]`).join('\n') || '(none)'}\n\nUNASSIGNED FILES:\n${missingBeforeRepair.map((file) => `${file.path}${file.description ? ` — ${file.description}` : ''}`).join('\n') || '(file coverage not yet known)'}\n\nREPO MAP:\n${repoMap}`,
            maxTokens: Math.min(8192, Math.max(4096, 2500 + Math.min(missingBeforeRepair.length || 8, 14) * 350))
          });
          const repaired = parseBoardSynthesis(repair.text);
          const repairedBlueprint = repaired.blueprint || blueprint;
          const planScore = (candidateBlueprint, candidateTasks) => {
            const issues = getCopilotProjectPlanIssues(candidateBlueprint, candidateTasks);
            const scopedCount = candidateTasks.filter((task) => Array.isArray(task.files) && task.files.length === 1).length;
            return extractBlueprintFileSpecs(candidateBlueprint).length * 5 + scopedCount - issues.length * 1000;
          };
          if (planScore(repairedBlueprint, repaired.tasks) > planScore(blueprint, tasks)) {
            blueprint = repairedBlueprint;
            tasks = repaired.tasks;
          }
          msg.refs.push(
            `Plan completeness pass${repair.truncated ? ' (response still truncated)' : ''}: ${getCopilotProjectPlanIssues(blueprint, tasks).length} plan issue(s) remain before deterministic coverage.`
          );
        } catch (error) {
          msg.refs.push(`Plan completeness pass unavailable: ${redactSecrets(String(error?.message || error)).slice(0, 240)}`);
        }
      }

      if (wholeProject && !extractBlueprintFileSpecs(blueprint).length) {
        throw new Error('Project planning did not produce a usable file inventory after its completeness pass. No broad, unscoped code generation was started.');
      }
      if (!tasks.length && !wholeProject) {
        tasks = [
          { id: 'T1', phase: 'skeleton', title: 'Establish the project structure and entry points', files: [], dependsOn: [], instructions: `Create the minimal project structure required to deliver: ${goal}`, status: 'pending' },
          { id: 'T2', phase: 'module', title: 'Implement the required project modules', files: [], dependsOn: ['T1'], instructions: `Implement the complete features and modules required by: ${goal}`, status: 'pending' },
          { id: 'T3', phase: 'integration', title: 'Wire modules and project entry points', files: [], dependsOn: ['T2'], instructions: 'Connect the project modules, entry points, configuration, and user-facing flows.', status: 'pending' },
          { id: 'T4', phase: 'polish', title: 'Verify project completeness against the goal', files: [], dependsOn: ['T3'], instructions: `Review the complete project against the goal, fix gaps, and verify all available syntax and wiring checks: ${goal}`, status: 'pending' }
        ];
      }
      const covered = ensureCopilotBlueprintTaskCoverage(blueprint, tasks);
      tasks = covered.tasks;
      if (covered.added) {
        msg.refs.push(`Deterministic file coverage added ${covered.added} task(s) for blueprint files without an owner.`);
      }
      const finalPlanIssues = wholeProject ? getCopilotProjectPlanIssues(blueprint, tasks) : [];
      if (finalPlanIssues.length) {
        throw new Error(`Project plan is not safe to execute: ${finalPlanIssues.join(' ')}`);
      }
      if (synth.truncated) msg.refs.push('The architecture response was truncated; the plan received a bounded completeness pass.');
      if (blueprint) {
        msg.blueprint = blueprint;
        postNotice('CONTRACT', `Blueprint contract: ${blueprint.slice(0, 400)}`, { source: 'board-of-experts' });
      }
      if (tasks.length > COPILOT_MAX_PROJECT_TASKS) {
        throw new Error(`The generated task plan exceeds the ${COPILOT_MAX_PROJECT_TASKS}-task persistence limit. Narrow or stage the project scope.`);
      }
      try {
        await updateProjectMemory({ goal, blueprint, tasks, refreshGraph: true });
      } catch (memoryError) {
        msg.refs.push(`Private project memory update failed: ${redactSecrets(String(memoryError?.message || memoryError)).slice(0, 240)}`);
      }
      return { blueprint, tasks };
    };

    const runPmOversightReview = async (goal, tasks, blueprint, sharedWritten, approach = PROJECT_APPROACHES['vscode-copilot']) => {
      const repoMap = await buildRepoMap(sharedWritten);
      const wiring = await verifyProjectWiring(sharedWritten);
      const usedTaskIds = new Set(tasks.map((task) => String(task.id || '')));
      const uniqueTaskId = (base) => {
        let id = String(base);
        let suffix = 1;
        while (usedTaskIds.has(id)) id = `${base}_${suffix++}`;
        usedTaskIds.add(id);
        return id;
      };

      const blockingWiringIssues = [
        ...wiring.syntaxErrors.map((e) => `SYNTAX ERROR in ${e.path}: ${e.error}`),
        ...wiring.missingFiles.map((m) => `MISSING FILE: ${m.from} references "${m.target}"`),
        ...wiring.brokenNamedImports.map((b) => `BROKEN IMPORT: ${b.from} imports "${b.symbol}" from ${b.target} (not exported!)`),
        ...wiring.missingDefaultExports.map((d) => `MISSING DEFAULT EXPORT: ${d.from} default-imports from ${d.target}, which has no export default`),
        ...wiring.scriptModuleMismatches.map((s) => `SCRIPT TYPE MISMATCH: ${s.html} loads ${s.script} without type="module"`),
        ...wiring.duplicateDomIds.map((d) => `DUPLICATE DOM ID: #${d.id} appears multiple times in ${d.path}`),
        ...wiring.missingDomIds.map((d) => `MISSING DOM ID: ${d.from} queries "#${d.id}" which is missing in HTML/JS`)
      ];
      const advisoryWiringIssues = [
        ...wiring.circularImports.map((c) => `ADVISORY — circular import pattern needs review: ${c}`),
        ...wiring.orphanedFiles.map((o) => `ORPHANED SCRIPT/STYLE: ${o} is never imported by index.html or any module`)
      ];
      const wiringIssues = [...blockingWiringIssues, ...advisoryWiringIssues];

      updateProjectReviewGate(
        'integration',
        hasCopilotBlockingWiringIssues(wiring) ? 'needs_attention' : 'passed',
        blockingWiringIssues.slice(0, 4).join('; ') || 'No deterministic cross-file wiring blockers.'
      );
      if (hasCopilotBlockingWiringIssues(wiring)) {
        updateProjectReviewGate('projectReview', 'follow_up', 'Integration findings require targeted repair tasks.');
        const wNotice = wiringNoticeText(wiring);
        if (wNotice) postNotice('WARNING', `Cross-file wiring: ${wNotice}`, { source: 'verifyProjectWiring' });
        const fixTasks = [];
        const offset = tasks.length;
        const brokenTargets = new Set(wiring.missingFiles.map((m) => m.target));
        let idx = 1;
        for (const target of brokenTargets) {
          fixTasks.push({
            id: uniqueTaskId(`T_WIRING_${offset + idx++}`),
            phase: 'detail',
            title: `Create missing referenced file ${target}`,
            files: [target],
            dependsOn: [],
            instructions: `Create and fully implement ${target} matching all imports/references in the project.`,
            status: 'pending'
          });
        }
        const filesToPatch = new Set([
          ...wiring.syntaxErrors.map((e) => e.path),
          ...wiring.brokenNamedImports.map((b) => b.from),
          ...wiring.missingDefaultExports.map((d) => d.from),
          ...wiring.scriptModuleMismatches.map((s) => s.html),
          ...wiring.duplicateDomIds.map((d) => d.path),
          ...wiring.missingDomIds.map((d) => d.from)
        ]);
        for (const f of filesToPatch) {
          if (brokenTargets.has(f)) continue;
          const fileIssues = blockingWiringIssues.filter((w) => w.includes(f));
          fixTasks.push({
            id: uniqueTaskId(`T_FIX_${offset + idx++}`),
            phase: 'detail',
            title: `Fix wiring & syntax in ${f}`,
            files: [f],
            dependsOn: [],
            instructions: `Fix these verified issues in ${f}:\n${fileIssues.join('\n')}`,
            status: 'pending'
          });
        }
        if (fixTasks.length) return fixTasks.slice(0, 8);
      }

      const pmReview = await askPool({
        role: 'oversight',
        roleLabel: 'PM Oversight',
        sysPrompt: `You are the Board of Project Managers overseeing ongoing build progress.
Inspect the LIVE REPO MAP against the Goal, Blueprint, and Task History.
- Treat every task status other than "done" as incomplete; never report BOARD_STATUS: COMPLETE while any task is pending, running, failed, or blocked.
- Treat a "done" task without explicit passing verification evidence as incomplete.
- For failed tasks, diagnose the recorded attempt errors and identify a targeted correction; do not merely restate the original task.
- Circular-import and orphaned-file findings are heuristic advisories, not proven defects; propose work for them only when the project goal and source context confirm a real issue.
- If EVERYTHING required by the user goal is genuinely built, wired, and complete and every task has passing verification evidence, output ONLY: BOARD_STATUS: COMPLETE
- If ANY modules, files, or failed tasks still need work, output new 1-file <<<AURELIA_TASK>>> blocks for them!
${approach?.oversightProtocol || ''}`,
        userPrompt: `GOAL:\n${goal}\n\n${blueprint ? `BLUEPRINT:\n${blueprint.slice(0, 2000)}\n\n` : ''}TASK HISTORY:\n${tasks.map((t) => {
          const failures = (t.failureHistory || []).map((reason, index) => `attempt ${index + 1}: ${reason}`).join(' | ');
          const verification = t.verification?.status === 'pass' ? `; verified: ${(t.verification.checks || []).join(',')}` : '; no passing verification evidence';
          return `${t.id} [${t.status}; ${t.stage || t.phase}; priority ${t.priority ?? 50}; ${t.attempts || 0}/${TASK_MAX_ATTEMPTS} attempts] ${t.title} (${(t.files || []).join(',')})\n  ACCEPTANCE: ${t.acceptanceCriteria || '(missing)'}${verification}${t.note ? `\n  NOTE: ${t.note}` : ''}${failures ? `\n  FAILURES: ${failures}` : ''}`;
        }).join('\n')}\n\nDETERMINISTIC WIRING FINDINGS:\n${wiringIssues.join('\n') || 'No wiring findings.'}\n\nLIVE REPO MAP:\n${repoMap}`,
        maxTokens: 2400
      });

      const claimsComplete = /BOARD_STATUS:\s*COMPLETE/i.test(pmReview.text);
      const allTasksDone = tasks.every((task) => task.status === 'done' && hasCopilotTaskVerificationEvidence(task));
      const wiringClear = !hasCopilotBlockingWiringIssues(wiring);
      if (claimsComplete && allTasksDone && wiringClear) {
        updateProjectReviewGate('projectReview', 'passed', 'Final project review confirmed all tasks, contracts, and deterministic wiring checks.');
        return [];
      }
      if (claimsComplete) {
        updateProjectReviewGate('projectReview', 'needs_attention', 'Reviewer claimed completion while task or wiring evidence remains incomplete.');
      }
      const parsed = parseBoardSynthesis(pmReview.text);
      if (parsed.tasks.length) {
        updateProjectReviewGate('projectReview', 'follow_up', `${parsed.tasks.length} follow-up task(s) identified by project review.`);
      } else if (!claimsComplete) {
        updateProjectReviewGate('projectReview', 'needs_attention', 'Project review did not provide a completion decision or actionable follow-up tasks.');
      }
      const offset = tasks.length;
      return splitMultiFileTasks(parsed.tasks.map((t, i) => ({
        ...t,
        id: uniqueTaskId(`T_REVIEW_${offset + i + 1}`),
        dependsOn: []
      })));
    };

    /* ======================================================================
       9B. Autonomous Live AI Tab, ES-Module Bundler & Deterministic Probe Engine
       ====================================================================== */
    let liveOverlayEl = null;
    const liveState = {
      active: false,
      actionText: 'Initializing live sandbox…',
      logs: [],
      probeCount: 0,
      fixesApplied: 0,
      entryHtml: null
    };

    const pushLiveLog = (level, msg) => {
      liveState.logs.unshift({ ts: new Date().toLocaleTimeString([], { hour12: false }), level, msg: String(msg || '') });
      if (liveState.logs.length > 120) liveState.logs.length = 120;
      if (liveOverlayEl?.isConnected) {
        const feed = liveOverlayEl.querySelector('#cp-live-feed');
        if (feed) {
          feed.innerHTML = liveState.logs
            .map((l) => `<div class="cp-live-log ${esc(l.level)}"><span>[${esc(l.ts)}]</span> ${esc(l.msg)}</div>`)
            .join('');
        }
        const act = liveOverlayEl.querySelector('#cp-live-act');
        if (act) act.textContent = liveState.actionText;
        const meta = liveOverlayEl.querySelector('#cp-live-meta');
        if (meta) meta.textContent = `Probes: ${liveState.probeCount} • Live Fixes: ${liveState.fixesApplied}`;
      }
    };

    const resolveAssetPath = (fromFile, rawRef, allPaths) => {
      const clean = String(rawRef || '').split('?')[0].split('#')[0].trim();
      if (!clean || /^(?:https?:|data:|blob:|mailto:|javascript:|\/\/)/i.test(clean)) return null;
      if (clean.startsWith('/')) {
        const trimmed = clean.replace(/^\/+/, '');
        if (allPaths.includes(trimmed)) return trimmed;
      }
      if (clean.startsWith('.')) {
        const rel = resolveRelPath(fromFile, clean);
        if (rel && allPaths.includes(rel)) return rel;
      }
      const dir = fromFile.includes('/') ? fromFile.slice(0, fromFile.lastIndexOf('/') + 1) : '';
      const joined = `${dir}${clean.replace(/^\.\//, '')}`;
      if (allPaths.includes(joined)) return joined;
      if (allPaths.includes(clean)) return clean;
      return null;
    };

    const buildLiveBundle = async (stagedMap = null) => {
      const allPaths = [...new Set([...ctx.fs.listPaths(), ...(stagedMap ? [...stagedMap.keys()] : [])])].filter(
        (p) => !isSensitivePath(p)
      );
      const active = ctx.state.getActiveFile();
      const entry =
        (active && /\.html?$/i.test(active) && allPaths.includes(active) ? active : null) ||
        allPaths.find((p) => /^index\.html?$/i.test(p)) ||
        allPaths.find((p) => /\.html?$/i.test(p));
      if (!entry) return null;
      liveState.entryHtml = entry;

      const readAny = async (p) => (stagedMap?.has(p) ? stagedMap.get(p) : await ctx.fs.readFile(p));
      const jsModuleSources = new Map();
      const jsModuleUrls = new Map();
      const moduleSpecifierFor = copilotLiveModuleSpecifier;
      const moduleDataUrlFor = (path) => {
        if (jsModuleUrls.has(path)) return jsModuleUrls.get(path);
        const source = jsModuleSources.get(path);
        if (typeof source !== 'string') return '';
        const url = encodeCopilotLiveModuleDataUrl(source);
        jsModuleUrls.set(path, url);
        return url;
      };

      const bundleCss = async (cssPath, visiting = new Set()) => {
        if (visiting.has(cssPath)) return '';
        visiting.add(cssPath);
        let cssText = '';
        try { cssText = await readAny(cssPath); } catch { return ''; }
        const impMatches = [...cssText.matchAll(/@import\s+(?:url\(\s*)?['"]([^'"]+)['"]\s*\)?\s*;/gi)];
        for (const im of impMatches) {
          const target = resolveAssetPath(cssPath, im[1], allPaths);
          if (target) {
            const subCss = await bundleCss(target, visiting);
            cssText = cssText.replace(im[0], subCss);
          }
        }
        return cssText;
      };

      const bundleJsModule = async (jsPath, visiting = new Set()) => {
        if (jsModuleSources.has(jsPath) || visiting.has(jsPath)) return moduleSpecifierFor(jsPath);
        visiting.add(jsPath);

        let code = '';
        try { code = await readAny(jsPath); } catch { return ''; }

        if (/\.json$/i.test(jsPath)) {
          jsModuleSources.set(jsPath, `export default ${code.trim() || '{}'};`);
          return moduleSpecifierFor(jsPath);
        }

        let rewritten = code.replace(
          /(import\s+[\s\S]*?\s+from\s+['"][^'"]+\.json['"])\s+(?:with|assert)\s*\{[^}]*\}/g,
          '$1'
        );
        const matches = [...rewritten.matchAll(/(from\s+['"]|import\s*\(\s*['"]|import\s+['"])([^'"]+)['"]/g)];
        for (const m of matches) {
          const resolved = resolveAssetPath(jsPath, m[2], allPaths);
          if (resolved) {
            const targetSpecifier = await bundleJsModule(resolved, visiting);
            if (targetSpecifier) {
              rewritten = rewritten.replaceAll(m[0], `${m[1]}${targetSpecifier}'`);
            }
          }
        }
        jsModuleSources.set(jsPath, rewritten);
        return moduleSpecifierFor(jsPath);
      };

      let html = await readAny(entry);

      // Inline all local CSS <link ... href="..."> (with or without leading ./)
      const linkMatches = [...html.matchAll(/<link\b[^>]*href=['"]([^'"]+\.css(?:\?[^'"]*)?)['"][^>]*>/gi)];
      for (const lm of linkMatches) {
        const cssPath = resolveAssetPath(entry, lm[1], allPaths);
        if (cssPath) {
          const cssText = await bundleCss(cssPath);
          html = html.replace(lm[0], `<style data-src="${esc(cssPath)}">\n${cssText}\n</style>`);
        }
      }

      // Rewrite local scripts to isolated-origin data URLs (with or without leading ./).
      const scriptMatches = [...html.matchAll(/<script\b([^>]*)src=['"]([^'"]+)['"]([^>]*)>\s*<\/script>/gi)];
      for (const sm of scriptMatches) {
        const jsPath = resolveAssetPath(entry, sm[2], allPaths);
        if (jsPath) {
          const rawCode = await readAny(jsPath).catch(() => '');
          const isEsMod = /^\s*(?:import|export)\b/m.test(rawCode);
          const hasModuleAttr = /type\s*=\s*['"]module['"]/i.test(sm[1] + sm[3]);
          const moduleSpecifier = await bundleJsModule(jsPath);
          const moduleUrl = moduleSpecifier ? moduleDataUrlFor(jsPath) : '';
          if (moduleUrl) {
            const extraAttr = isEsMod && !hasModuleAttr ? ' type="module"' : '';
            if (isEsMod && !hasModuleAttr) {
              pushLiveLog('warn', `${entry}: <script src="${sm[2]}"> uses ES import/export without type="module" (auto-shimmed in Live Tab)`);
            }
            html = html.replace(sm[0], `<script${sm[1]}${extraAttr} src="${moduleUrl}"${sm[3]}></script>`);
          }
        } else if (!/^(?:https?:|data:|blob:)/i.test(sm[2])) {
          const missMsg = `Missing local script "${sm[2]}" referenced by ${entry}`;
          pushLiveLog('error', missMsg);
          html = html.replace(sm[0], `<script>console.error(${JSON.stringify(missMsg)});</script>`);
        }
      }

      const virtualImports = Object.fromEntries(
        [...jsModuleSources.keys()].map((path) => [moduleSpecifierFor(path), moduleDataUrlFor(path)])
      );
      if (Object.keys(virtualImports).length) {
        const importMaps = [...html.matchAll(/<script\b(?=[^>]*\btype\s*=\s*(['"])importmap\1)[^>]*>([\s\S]*?)<\/script\s*>/gi)];
        const imports = Object.create(null);
        const scopes = Object.create(null);
        for (const match of importMaps) {
          try {
            const parsed = JSON.parse(match[2]);
            if (parsed?.imports && typeof parsed.imports === 'object' && !Array.isArray(parsed.imports)) {
              Object.assign(imports, parsed.imports);
            }
            if (parsed?.scopes && typeof parsed.scopes === 'object' && !Array.isArray(parsed.scopes)) {
              for (const [scope, entries] of Object.entries(parsed.scopes)) {
                if (!entries || typeof entries !== 'object' || Array.isArray(entries)) continue;
                scopes[scope] = Object.assign(Object.create(null), scopes[scope] || {}, entries);
              }
            }
          } catch (error) {
            pushLiveLog('error', `${entry}: could not merge an invalid import map: ${String(error?.message || error).slice(0, 180)}`);
          }
          html = html.replace(match[0], '');
        }
        Object.assign(imports, virtualImports);
        const importMap = `<script type="importmap">${JSON.stringify({ imports, scopes }).replace(/<\/script/gi, '<\\/script')}</script>`;
        if (/<head\b[^>]*>/i.test(html)) html = html.replace(/<head\b[^>]*>/i, (match) => `${match}\n${importMap}`);
        else html = `${importMap}\n${html}`;
      }

      // Virtual File Map for JSON, CSV, TXT, SVG so fetch('./data.json') works in srcdoc
      const vfsAssets = {};
      for (const p of allPaths) {
        if (/\.(?:json|csv|txt|md|svg)$/i.test(p)) {
          try {
            vfsAssets[p] = await readAny(p);
          } catch { /* skip */ }
        }
      }
      const vfsScript = `<script>
(function(){
  const VFS = ${JSON.stringify(vfsAssets).replace(/<\/script/gi, '<\\/script')};
  const ENTRY_DIR = ${JSON.stringify(entry.includes('/') ? entry.slice(0, entry.lastIndexOf('/') + 1) : '')};
  const resolveVfsPath = ${resolveCopilotVfsPath.toString()}.bind(null, VFS, ENTRY_DIR);
  const mimeFor = (p) => p.endsWith('.json') ? 'application/json' : p.endsWith('.svg') ? 'image/svg+xml' : p.endsWith('.csv') ? 'text/csv' : 'text/plain';
  const origFetch = window.fetch ? window.fetch.bind(window) : null;
  window.fetch = async function(input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (!/^(?:https?:|data:|blob:)/i.test(url)) {
      const result = resolveVfsPath(url);
      if (result.path) return new Response(VFS[result.path], { status: 200, headers: { 'Content-Type': mimeFor(result.path) } });
      const message = 'Preview asset ' + result.error + ': ' + url;
      console.warn(message);
      return new Response(message, { status: 404, statusText: 'Not Found', headers: { 'Content-Type': 'text/plain' } });
    }
    if (!origFetch) throw new Error('Network fetch unavailable in sandbox for: ' + url);
    return origFetch(input, init);
  };
  try { window.localStorage.getItem('__test__'); } catch {
    const mem = new Map();
    Object.defineProperty(window, 'localStorage', {
      value: { getItem: (k) => mem.has(k) ? mem.get(k) : null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k), clear: () => mem.clear() }
    });
  }
})();
<\/script>`;

      // Deterministic Live Probe & Telemetry Harness
      const harness = `<script>
(function(){
  if (window.__AURELIA_LIVE__) return;
  const logs = [];
  const push = (level, msg) => {
    const entry = { ts: Date.now(), level, msg: String(msg).slice(0, 600) };
    logs.push(entry);
    if (logs.length > 80) logs.shift();
    try { window.parent.postMessage({ source: 'aurelia-live-evt', level, msg: entry.msg }, '*'); } catch {}
  };
  window.addEventListener('error', (e) => push('error', (e.message || 'Error') + (e.lineno ? ' @L' + e.lineno : '')));
  window.addEventListener('unhandledrejection', (e) => push('error', 'UnhandledRejection: ' + (e.reason?.message || e.reason)));
  const origErr = console.error.bind(console);
  const origWarn = console.warn.bind(console);
  console.error = (...a) => { push('error', a.map(String).join(' ')); return origErr(...a); };
  console.warn = (...a) => { push('warn', a.map(String).join(' ')); return origWarn(...a); };

  const highlight = (el) => {
    if (!el || !el.style) return;
    const prev = el.style.outline;
    el.style.outline = '2px solid #d4af37';
    el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    setTimeout(() => { try { el.style.outline = prev; } catch {} }, 450);
  };

  const getSnap = () => {
    const interactive = [...document.querySelectorAll('button,a,input,select,textarea,[role="button"],[data-action]')].slice(0, 40).map((el) => ({
      tag: el.tagName.toLowerCase(),
      id: el.id || '',
      type: el.type || '',
      text: (el.innerText || el.value || el.placeholder || '').trim().slice(0, 45),
      disabled: Boolean(el.disabled),
      selector: el.id ? '#' + el.id : el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\\s+/)[0] : '')
    }));
    const brokenImgs = [...document.querySelectorAll('img')].filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.src || i.alt);
    return {
      title: document.title,
      textPreview: (document.body?.innerText || '').trim().slice(0, 1200),
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 2,
      viewport: { w: window.innerWidth, h: window.innerHeight },
      interactive,
      brokenImgs,
      errors: logs.filter((l) => l.level === 'error').map((l) => l.msg),
      warnings: logs.filter((l) => l.level === 'warn').map((l) => l.msg)
    };
  };

  window.addEventListener('message', async (e) => {
    const d = e.data;
    if (!d || d.source !== 'aurelia-live-cmd') return;
    let res = { ok: true, result: null };
    try {
      if (d.action === 'snapshot') {
        res.result = getSnap();
      } else if (d.action === 'click') {
        const el = document.querySelector(d.selector);
        if (!el) throw new Error('Selector not found: ' + d.selector);
        highlight(el);
        el.click();
        await new Promise((r) => setTimeout(r, 140));
        res.result = getSnap();
      } else if (d.action === 'type') {
        const el = document.querySelector(d.selector);
        if (!el) throw new Error('Selector not found: ' + d.selector);
        highlight(el);
        el.focus();
        el.value = String(d.value ?? '');
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise((r) => setTimeout(r, 90));
        res.result = getSnap();
      } else if (d.action === 'submit') {
        const el = document.querySelector(d.selector);
        if (!el) throw new Error('Selector not found: ' + d.selector);
        highlight(el);
        if (el.tagName === 'FORM') el.requestSubmit ? el.requestSubmit() : el.submit();
        else el.click();
        await new Promise((r) => setTimeout(r, 150));
        res.result = getSnap();
      } else if (d.action === 'assert_dom') {
        const el = document.querySelector(d.selector);
        res.result = { exists: Boolean(el), visible: Boolean(el && (el.offsetParent !== null || el.getBoundingClientRect().height > 0)), text: el ? (el.innerText || '').trim().slice(0, 200) : '', snap: getSnap() };
      } else if (d.action === 'eval') {
        const rawScript = String(d.script || '').trim();
        let out;
        if (/\breturn\b/.test(rawScript) || /;|\n/.test(rawScript)) {
          out = await (new Function('return (async () => {\n' + rawScript + '\n})();'))();
        } else {
          try {
            out = (0, eval)(rawScript);
          } catch (evalErr) {
            if (/return/i.test(evalErr.message)) {
              out = await (new Function('return (async () => {\n' + rawScript + '\n})();'))();
            } else {
              throw evalErr;
            }
          }
        }
        res.result = { value: typeof out === 'object' ? JSON.stringify(out)?.slice(0, 800) : String(out), snap: getSnap() };
      }
    } catch (err) {
      res = { ok: false, error: err.message, result: getSnap() };
    }
    window.parent.postMessage({ source: 'aurelia-live-res', cmdId: d.cmdId, ...res }, '*');
  });
  window.__AURELIA_LIVE__ = true;
})();
<\/script>`;

      if (/<head\b[^>]*>/i.test(html)) html = html.replace(/<head\b[^>]*>/i, (m) => `${m}\n${vfsScript}\n${harness}`);
      else html = `${vfsScript}\n${harness}\n${html}`;
      return html;
    };

    const closeLiveTab = () => {
      liveState.active = false;
      liveOverlayEl = null;
      ctx.editor.setOverlay(null);
      ctx.dom.codeEditor.focus();
    };

    const reloadLiveFrame = async (stagedMap = null) => {
      if (!liveOverlayEl?.isConnected) return false;
      const frame = liveOverlayEl.querySelector('#cp-live-frame');
      if (!frame) return false;
      const doc = await buildLiveBundle(stagedMap);
      if (!doc) return false;
      await new Promise((resolve) => {
        const done = () => {
          frame.removeEventListener('load', done);
          setTimeout(resolve, 260);
        };
        frame.addEventListener('load', done, { once: true });
        frame.srcdoc = doc;
      });
      return true;
    };

    const openLiveTab = async (stagedMap = null) => {
      liveState.active = true;
      liveState.logs = [];
      liveState.probeCount = 0;
      liveState.fixesApplied = 0;
      liveState.actionText = 'Booting Live AI Tab…';

      ctx.editor.setOverlay((el) => {
        liveOverlayEl = el;
        el.innerHTML = `
          <div class="cp-live-wrap">
            <div class="cp-live-head">
              <div class="cp-live-badge"><span class="cp-live-dot"></span><span>AI LIVE CONTROL (READ-ONLY)</span></div>
              <span id="cp-live-act" style="font-family:var(--font-mono);font-size:11px;color:var(--gold-bright);flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(liveState.actionText)}</span>
              <span id="cp-live-meta" style="font-family:var(--font-mono);font-size:10.5px;color:var(--text-dim);">Probes: 0 • Live Fixes: 0</span>
              <button class="btn-ghost-xs" id="cp-live-reload">Reload</button>
              <button class="btn-danger-outline" id="cp-live-stop" style="padding:2px 8px;font-size:10.5px;">Stop AI</button>
              <button class="btn-gold-sm" id="cp-live-close">Close Tab</button>
            </div>
            <div class="cp-live-body">
              <div class="cp-live-stage">
                <iframe id="cp-live-frame" title="Copilot live project preview" sandbox="allow-scripts" style="width:100%;height:100%;border:none;background:#fff;pointer-events:none;"></iframe>
                <div class="cp-live-shield" title="AI is controlling this live tab — read-only for user"></div>
              </div>
              <div class="cp-live-side">
                <div style="font-size:10px;font-weight:600;letter-spacing:0.06em;color:var(--gold);border-bottom:1px solid var(--border);padding-bottom:4px;">LIVE TELEMETRY &amp; FIX FEED</div>
                <div id="cp-live-feed" class="cp-live-feed"></div>
              </div>
            </div>
          </div>
        `;
        el.querySelector('#cp-live-reload').onclick = () => reloadLiveFrame(stagedMap);
        el.querySelector('#cp-live-stop').onclick = () => state.abortController?.abort();
        el.querySelector('#cp-live-close').onclick = closeLiveTab;
      });

      const ok = await reloadLiveFrame(stagedMap);
      if (!ok) {
        closeLiveTab();
        return false;
      }
      return true;
    };

    const sendLiveCmd = (action, payload = {}) =>
      new Promise((resolve) => {
        const frame = liveOverlayEl?.querySelector('#cp-live-frame');
        if (!frame?.contentWindow) return resolve({ ok: false, error: 'Live frame unavailable', result: null });
        const cmdId = `lc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const timer = setTimeout(() => {
          window.removeEventListener('message', onMsg);
          resolve({ ok: false, error: 'Live probe command timed out', result: null });
        }, 4000);
        const onMsg = (e) => {
          if (e.source === frame.contentWindow && e.data?.source === 'aurelia-live-res' && e.data.cmdId === cmdId) {
            clearTimeout(timer);
            window.removeEventListener('message', onMsg);
            resolve(e.data);
          }
        };
        window.addEventListener('message', onMsg);
        frame.contentWindow.postMessage({ source: 'aurelia-live-cmd', cmdId, action, ...payload }, '*');
      });

    const onLiveEvtMessage = (e) => {
      const liveFrame = liveOverlayEl?.querySelector('#cp-live-frame');
      if (e.source === liveFrame?.contentWindow && e.data?.source === 'aurelia-live-evt' && liveState.active) {
        pushLiveLog(e.data.level || 'info', e.data.msg);
      }
    };
    window.addEventListener('message', onLiveEvtMessage);

    /* Stable error signature so retries are capped per unique bug, not per string variant */
    const liveErrSig = (msg) =>
      String(msg || '')
        .toLowerCase()
        .replace(/\\\//g, '/')
        .replace(/\d+/g, 'N')
        .replace(/[^a-z0-9: >().,_/-]/g, '')
        .slice(0, 110);

    const runLiveProbeAndFixLoop = async ({ goal, blueprint, rules, sharedWritten, msg, snap, autoKeepTurn }) => {
      const opened = await openLiveTab(sharedWritten);
      if (!opened) return { available: false, verified: false, errors: [] };

      pushLiveLog('ok', `Mounted ${liveState.entryHtml} in AI Live Tab`);
      let lastSnap = (await sendLiveCmd('snapshot')).result;
      let verified = false;

      const maxFixAttempts = Math.max(1, Number(state.config.liveMaxFixAttempts) || 3);
      const errorAttempts = new Map();
      const escalatedSigs = new Set();
      const fixedSigs = new Set();
      const liveReadFiles = new Set();
      let carryFeedback = [];
      const noticeDigest = noticeBoardDigest();

      for (let round = 1; round <= 5; round++) {
        if (state.abortController?.signal.aborted) break;
        liveState.probeCount = round;
        liveState.actionText = `AI Inspecting Live State (round ${round}/5)…`;

        /* --- Circuit breaker: cap fix attempts per unique error signature --- */
        const activeErrs = [...new Set((lastSnap?.errors || []).map(String))].slice(0, 6);
        const fixableErrs = [];
        const escalatedErrs = [];
        for (const e of activeErrs) {
          if ((errorAttempts.get(liveErrSig(e)) || 0) >= maxFixAttempts) escalatedErrs.push(e);
          else fixableErrs.push(e);
        }
        for (const e of escalatedErrs) {
          const sig = liveErrSig(e);
          if (!escalatedSigs.has(sig)) {
            escalatedSigs.add(sig);
            pushLiveLog('error', `Circuit breaker: giving up on "${e.slice(0, 100)}" after ${maxFixAttempts} attempt(s)`);
            postNotice('WARNING', `Live probe escalated unresolved error after ${maxFixAttempts} attempts: ${e.slice(0, 200)}`, { source: 'live-probe' });
          }
        }
        if (activeErrs.length && !fixableErrs.length) {
          msg.refs.push(`Live probe circuit breaker: ${escalatedErrs.length} error(s) escalated after ${maxFixAttempts} attempts each — full diagnostics in the Live feed`);
          pushLiveLog('warn', `All ${escalatedErrs.length} active error(s) hit the retry cap; escalating with diagnostics and stopping the fix loop.`);
          break;
        }

        pushLiveLog('info', `Probe round ${round}: ${activeErrs.length} runtime error(s), ${lastSnap?.interactive?.length || 0} interactive elements`);

        const liveMap = await buildRepoMap(sharedWritten);
        const probeSys = `You are controlling a LIVE running browser tab of the user's webapp.
You can:
1. Probe the live DOM with ONE command per round:
   <<<AURELIA_LIVE_CMD>>>
   ACTION: click | type | submit | assert_dom | eval
   SELECTOR: <css selector>
   VALUE: <optional text for type>
   SCRIPT: <optional js for eval>
   REASON: <why probing this>
   <<<END_LIVE_CMD>>>
2. Fix any runtime error, missing DOM wiring, broken interaction, or layout bug directly in the source files using <<<AURELIA_PATCH>>> or <<<AURELIA_TOOL>>> (create_file). When fixing one file, also patch any impacted supporting scripts (check the dependents reported for each file)!
3. HARD LIMIT: errors marked [GIVE UP] have exhausted ${maxFixAttempts} fix attempts — do NOT attempt them again; fix the remaining issues only.
4. If the live app renders cleanly, key interactive controls respond without errors, and zero runtime/console errors remain, output ONLY: LIVE_VERIFIED`;

        const errList = [
          ...fixableErrs.map((e) => `- [attempt ${(errorAttempts.get(liveErrSig(e)) || 0)}/${maxFixAttempts}] ${e}`),
          ...escalatedErrs.map((e) => `- [GIVE UP — circuit breaker tripped] ${e}`)
        ].join('\n');

        const res = await askPool({
          role: 'diagnosis',
          roleLabel: 'Live AI Probe',
          sysPrompt: `${probeSys}\n${rules ? `RULES:\n${rules}\n` : ''}${noticeDigest ? `NOTICE BOARD:\n${noticeDigest}\n` : ''}`,
          userPrompt: `GOAL:\n${goal}\n\n${blueprint ? `BLUEPRINT:\n${blueprint.slice(0, 1500)}\n\n` : ''}LIVE REPO MAP:\n${liveMap}\n\nRUNTIME ERRORS (deterministic telemetry):\n${errList || 'none'}\n\n${carryFeedback.length ? `FIX FEEDBACK (from previous round):\n${carryFeedback.join('\n').slice(0, 2200)}\n\n` : ''}LIVE SNAPSHOT:\n${JSON.stringify(lastSnap || {}, null, 2).slice(0, 3200)}`,
          maxTokens: 3500
        });
        carryFeedback = [];

        if (/LIVE_VERIFIED/i.test(res.text)) {
          const wCheck = await verifyProjectWiring(sharedWritten);
          const staticErrs =
            wCheck.syntaxErrors.length +
            wCheck.missingFiles.length +
            wCheck.brokenNamedImports.length +
            wCheck.missingDefaultExports.length +
            wCheck.scriptModuleMismatches.length +
            wCheck.duplicateDomIds.length +
            wCheck.missingDomIds.length;
          if (staticErrs === 0 && !(lastSnap?.errors || []).length) {
            verified = true;
            liveState.actionText = 'Live App Verified ✓';
            pushLiveLog('ok', 'AI verified live webapp & cross-file wiring: zero blocking errors.');
            msg.refs.push(`Live AI Tab verified app in ${round} probe(s)`);
            break;
          }
          pushLiveLog(
            'warn',
            `Live verification was not accepted: ${staticErrs} static wiring issue(s), ${(lastSnap?.errors || []).length} runtime error(s); continuing fix pass.`
          );
        }

        const parsed = parseResponse(res.text, null, res.toolCalls);
        let editedAny = false;

        if (parsed.patches.length || parsed.tools.length) {
          for (const p of parsed.patches) {
            try {
              const path = normalizeCopilotPath(p.path);
              const before = sharedWritten.has(path) ? sharedWritten.get(path) : await ctx.fs.readFile(path);
              const applied = applyPatch(before, p);
              if (!applied.ok) {
                if (!liveReadFiles.has(path)) {
                  liveReadFiles.add(path);
                  const n = numberLines(before, 1, 140);
                  carryFeedback.push(`Patch failed on ${path}: ${applied.error}\nExact current lines:\n${n.text}`);
                  pushLiveLog('warn', `READ-BEFORE-EDIT — patch failed on ${path}; exact lines injected into next round`);
                } else {
                  carryFeedback.push(`Patch failed on ${path}: ${applied.error}`);
                  pushLiveLog('warn', `Patch failed on ${path}: ${applied.error}`);
                }
                continue;
              }
              const syn = checkSyntax(path, applied.content);
              if (!syn.valid) {
                pushLiveLog('error', `Syntax error in ${path}: ${syn.error}`);
                continue;
              }
              sharedWritten.set(path, applied.content);
              const diff = computeDiff(before, applied.content);
              const chg = {
                id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                turnId: msg.turnId,
                type: 'edit',
                path,
                beforeContent: before,
                afterContent: applied.content,
                ...diff,
                status: 'pending'
              };
              if (autoKeepTurn || !state.config.confirmBeforeApply) await applyChange(chg, snap, autoKeepTurn);
              msg.changes.push(chg);
              editedAny = true;
              liveState.fixesApplied++;
              addToWorkingSet([path]);
              const imp = await getImpactNeighbors(path, sharedWritten);
              pushLiveLog('ok', `Live-patched ${path}${imp.importedBy.length ? ` (dependents: ${imp.importedBy.join(', ')})` : ''}`);
            } catch (err) {
              pushLiveLog('error', `Live fix error on ${p.path}: ${err.message}`);
            }
          }
          for (const t of parsed.tools) {
            if (t.tool === 'create_file' && t.path && t.content) {
              try {
                const path = normalizeCopilotPath(t.path);
                const content = String(t.content);
                const syn = checkSyntax(path, content);
                if (!syn.valid) {
                  pushLiveLog('error', `Syntax error in ${path}: ${syn.error}`);
                  continue;
                }
                const exists = sharedWritten.has(path) || (await ctx.fs.exists(path));
                const before = exists ? (sharedWritten.has(path) ? sharedWritten.get(path) : await ctx.fs.readFile(path)) : '';
                sharedWritten.set(path, content);
                const diff = computeDiff(before, content);
                const chg = {
                  id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                  turnId: msg.turnId,
                  type: exists ? 'edit' : 'create',
                  path,
                  beforeContent: before,
                  afterContent: content,
                  ...diff,
                  status: 'pending'
                };
                if (autoKeepTurn || !state.config.confirmBeforeApply) await applyChange(chg, snap, autoKeepTurn);
                msg.changes.push(chg);
                editedAny = true;
                liveState.fixesApplied++;
                addToWorkingSet([path]);
                pushLiveLog('ok', `Live-wrote ${path}`);
              } catch (err) {
                pushLiveLog('error', `Live write error on ${t.path}: ${err.message}`);
              }
            }
          }
          if (editedAny) {
            liveState.actionText = 'Hot-reloading Live Tab after fix…';
            await reloadLiveFrame(sharedWritten);
            const nextSnap = (await sendLiveCmd('snapshot')).result;
            /* Circuit-breaker accounting + BUG_FIX notices for errors that cleared */
            for (const e of activeErrs) {
              const sig = liveErrSig(e);
              const stillPresent = (nextSnap?.errors || []).some((x) => liveErrSig(x) === sig);
              if (stillPresent) {
                errorAttempts.set(sig, (errorAttempts.get(sig) || 0) + 1);
              } else if (!fixedSigs.has(sig)) {
                fixedSigs.add(sig);
                postNotice('BUG_FIX', `Live fix verified: "${e.slice(0, 160)}" no longer occurs after hot-reload.`, { source: 'live-probe' });
              }
            }
            lastSnap = nextSnap;
            renderChangesDock();
          }
        }

        const cmdMatch = res.text.match(/<<<AURELIA_LIVE_CMD>>>[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*<<<END_LIVE_CMD>>>/);
        if (cmdMatch) {
          const kv = {};
          let activeKey = null;
          for (const line of cmdMatch[1].split(/\r?\n/)) {
            const mm = line.match(/^(ACTION|SELECTOR|VALUE|SCRIPT|REASON):\s*(.*)$/);
            if (mm) {
              activeKey = mm[1].toLowerCase();
              kv[activeKey] = mm[2].trim();
            } else if (activeKey === 'script' || activeKey === 'value') {
              kv[activeKey] = (kv[activeKey] ? kv[activeKey] + '\n' : '') + line;
            }
          }
          if (kv.action) {
            const targetLabel = kv.selector || (kv.script ? kv.script.replace(/\s+/g, ' ').slice(0, 60) : '');
            liveState.actionText = `${kv.action.toUpperCase()} ${targetLabel} — ${kv.reason || ''}`;
            pushLiveLog('info', `Executing ${kv.action}(${targetLabel})`);
            const cmdRes = await sendLiveCmd(kv.action, { selector: kv.selector, value: kv.value, script: kv.script });
            if (!cmdRes.ok) pushLiveLog('warn', `Probe command error: ${cmdRes.error}`);
            if (cmdRes.result) lastSnap = cmdRes.result;
          }
        } else if (!editedAny) {
          break;
        }
      }
      const remainingErrors = [...new Set((lastSnap?.errors || []).map(String))].slice(0, 8);
      if (!verified) {
        const detail = remainingErrors.length
          ? `${remainingErrors.length} runtime error(s) remain: ${remainingErrors.join(' | ').slice(0, 600)}`
          : 'the live probe did not explicitly confirm a clean runtime after its bounded review.';
        msg.refs.push(`Live project verification incomplete: ${detail}`);
        pushLiveLog('warn', `Live verification incomplete: ${detail}`);
      }
      renderMessages();
      return { available: true, verified, errors: remainingErrors };
    };

    const runTurn = async (rawInput, opts = {}) => {
      if (state.busy) return;
      if (rawInput.trim().toLowerCase() === '/clear') {
        const sess = activeSession();
        sess.history = [];
        sess.checkpoints = [];
        persist();
        renderMessages();
        renderChangesDock();
        return;
      }

      const sess = activeSession();
      if (sess.history.length === 0) {
        sess.title = rawInput.trim().slice(0, 36) || 'Chat';
        refreshSessionSelect();
      }

      const goal = await expandSlash(rawInput);
      const runMode = opts.forceMode || state.mode;
      const wholeProjectRequest = isWholeProjectRequest(goal);
      const useProjectTaskBoard = runMode === 'agent' && (state.config.enableBoardParallel || wholeProjectRequest || Boolean(opts.presetTasks?.length));
      const autoKeepTurn = Boolean(state.autoKeep);
      const attachedImgs = state.pendingImages.splice(0);
      renderPendingImages();

      state.busy = true;
      state.liveStatus = runMode === 'plan' ? 'Drafting architectural plan…' : 'Mapping repository…';
      state.abortController = new AbortController();
      updateUiBars();

      const turnId = `t_${Date.now()}`;
      sess.history.push({ id: `u_${Date.now()}`, turnId, role: 'user', text: rawInput, images: attachedImgs.map((i) => i.name), ts: Date.now() });
      const msg = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        turnId,
        blueprint: opts.presetBlueprint || '',
        tasks: [],
        refs: [],
        notes: [],
        critiques: [],
        changes: [],
        validationRuns: [],
        planGoal: '',
        text: '',
        ts: Date.now()
      };
      sess.history.push(msg);
      sess.updatedAt = Date.now();
      renderMessages();

      try {
        const rules = await loadRules([ctx.state.getActiveFile()].filter(Boolean));
        await maybeSummarizeHistory(sess);
        const { repoMap, context, historyText, sources } = await gatherContext(goal);
        const approach = await selectProjectApproach(goal, runMode, repoMap);
        postNotice('DECISION', `Approach "${approach.name}" (${approach.id}) selected for: ${goal.slice(0, 90)}`, { source: 'approach-router' });
        if (runMode === 'edit') await syncWorkingSetForEdit(goal);
        const editScope = runMode === 'edit' && state.workingSet.length ? [...state.workingSet] : null;
        if (runMode === 'ask' && sources?.length) msg.refs.push(`Cited: ${sources.slice(0, 8).join(', ')}`);
        const snap = [];
        const sharedWritten = new Map();

        if (runMode === 'plan') {
          const { blueprint, tasks } = await runBoardOfExperts(goal, repoMap, context, rules, msg, approach);
          msg.blueprint = blueprint;
          msg.tasks = tasks;
          msg.planGoal = goal;
          addToWorkingSet([...new Set(tasks.flatMap((t) => t.files || []))].filter(Boolean));
          msg.text =
            `Prepared **${tasks.length}-step** Architecture & Implementation Plan:\n\n` +
            tasks.map((t) =>
              `- **${t.id}** [${t.phase}/${t.stage}; P${t.priority}${t.reviewGate ? '; review gate' : ''}] ${t.title}${t.files.length ? ` (\`${t.files.join(', ')}\`)` : ''}`
            ).join('\n');
        } else if (!useProjectTaskBoard) {
          state.liveStatus = runMode === 'ask' ? 'Answering…' : 'Editing…';
          updateUiBars();
          renderMessages();
          const res = await runSingleTaskLoop({
            taskPrompt: editScope ? `WORKING SET (Edit-mode scope — keep edits limited to these files unless a new file is strictly required):\n${editScope.join(', ')}\n\n${goal}` : goal,
            taskTitle: rawInput,
            targetFiles: editScope || [],
            requireWrites: runMode === 'edit',
            goal,
            sharedWritten,
            mode: runMode,
            approach,
            rules,
            repoMap,
            context,
            historyText,
            images: attachedImgs,
            msg,
            snap,
            autoKeepTurn,
            allowStream: runMode === 'ask'
          });
          msg.text = res.reply;
          if (/^\/probe\b/i.test(rawInput.trim()) && state.config.enableLiveProbe) {
            await runLiveProbeAndFixLoop({ goal, blueprint: '', rules, sharedWritten, msg, snap, autoKeepTurn });
          }
        } else {
          let blueprint = opts.presetBlueprint || '';
          let tasks;
          if (opts.presetTasks?.length) {
            tasks = opts.presetTasks.map((t) => opts.resumeCheckpoint
              ? { ...t, status: t.status, attempts: clampCopilotInteger(t.attempts, 0, TASK_MAX_ATTEMPTS, 0), failureHistory: Array.isArray(t.failureHistory) ? [...t.failureHistory] : [], cancelled: false }
              : { ...t, status: 'pending', attempts: 0, failureHistory: [], cancelled: false, note: '' });
          } else {
            const board = await runBoardOfExperts(goal, repoMap, context, rules, msg, approach);
            blueprint = board.blueprint;
            tasks = board.tasks;
          }
          if (tasks.length > COPILOT_MAX_PROJECT_TASKS) {
            throw new Error(`The generated task plan exceeds the ${COPILOT_MAX_PROJECT_TASKS}-task checkpoint limit. No work was started; narrow or stage the project scope.`);
          }
          msg.blueprint = blueprint;
          msg.tasks = tasks;
          activeProjectRun = {
            runId: opts.resumeCheckpoint?.runId || `run_${Date.now().toString(36)}`,
            workspaceScope: activeMemoryWorkspace,
            goal,
            blueprint,
            tasks,
            status: 'running',
            review: {
              version: 1,
              updatedAt: Date.now(),
              gates: {
                plan: { status: inspectTaskGraph(tasks).length ? 'needs_attention' : 'passed', checkedAt: Date.now(), summary: 'Plan graph and task metadata loaded.' },
                taskVerification: { status: 'pending', checkedAt: 0, summary: '' },
                integration: { status: 'pending', checkedAt: 0, summary: '' },
                projectReview: { status: 'pending', checkedAt: 0, summary: '' }
              },
              history: (Array.isArray(opts.resumeCheckpoint?.review?.history) ? opts.resumeCheckpoint.review.history : []).slice(-40)
            }
          };
          try {
            await updateProjectMemory({ goal, blueprint, tasks, review: activeProjectRun.review, refreshGraph: false });
          } catch (memoryError) {
            msg.refs.push(`Private project memory update failed: ${redactSecrets(String(memoryError?.message || memoryError)).slice(0, 240)}`);
          }
          await ensureProjectMemory();
          try {
            await saveProjectRunCheckpoint(activeProjectRun);
          } catch (checkpointError) {
            msg.refs.push(`Resume checkpoint could not be saved: ${redactSecrets(String(checkpointError?.message || checkpointError)).slice(0, 200)}`);
          }
          addToWorkingSet([...new Set(tasks.flatMap((t) => t.files || []))].filter(Boolean));
          renderMessages();

          const pods = getActiveServicePods(1000);
          const concurrencyLimit = state.config.enableBoardParallel ? Math.max(1, Math.min(4, pods.length || 1)) : 1;
          let podIdx = 0;
          let completedSinceGraphRefresh = 0;
          const summaries = [];
          const setTaskSummary = (task, detail) => {
            const line = `- **${task.id}** ${task.title} ${detail}`;
            const existing = summaries.findIndex((entry) => entry.startsWith(`- **${task.id}** `));
            if (existing < 0) summaries.push(line);
            else summaries[existing] = line;
          };
          const reopenRecoverableTasks = (round) => {
            let reopened = 0;
            for (const index of getRecoverableTaskIndexes(tasks)) {
              const task = tasks[index];
              const evidence = (task.failureHistory || []).slice(-2).join(' | ');
              if (transitionTask(task, 'pending', `PM recovery round ${round}: diagnose and repair prior failure(s). ${evidence}`)) {
                reopened++;
              }
            }
            for (const index of getUnblockedTaskIndexes(tasks)) {
              const task = tasks[index];
              if (transitionTask(task, 'pending', `Dependencies are now verified; resuming ${task.title}.`)) reopened++;
            }
            return reopened;
          };

          const executeTaskQueue = async () => {
            for (let taskIndex = 0; taskIndex < tasks.length; taskIndex++) {
              const task = tasks[taskIndex];
              Object.assign(task, normalizeCopilotTask(task, taskIndex));
              if (task.status === 'done' && !hasCopilotTaskVerificationEvidence(task)) {
                task.status = 'pending';
                task.note = 'Reopened because this task has no passing verification record.';
              }
              task.attempts = clampCopilotInteger(task.attempts, 0, TASK_MAX_ATTEMPTS, 0);
              task.failureHistory = Array.isArray(task.failureHistory)
                ? task.failureHistory.map((reason) => String(reason).slice(0, 700)).slice(-TASK_MAX_ATTEMPTS)
                : [];
              task.cancelled = Boolean(task.cancelled);
            }
            const graphIssues = inspectTaskGraph(tasks);
            const issuesByIndex = new Map();
            for (const issue of graphIssues) {
              if (!issuesByIndex.has(issue.index)) issuesByIndex.set(issue.index, []);
              issuesByIndex.get(issue.index).push(issue.reason);
            }
            tasks.forEach((task, index) => {
              const reasons = issuesByIndex.get(index);
              if (task.status === 'pending' && reasons?.length && transitionTask(task, 'blocked', reasons.join(' '))) {
                setTaskSummary(task, `(blocked): ${reasons.join(' ')}`);
              }
            });
            if (graphIssues.length) renderMessages();

            const activePromises = new Set();

            while (tasks.some((t) => t.status === 'pending' || t.status === 'running')) {
              if (state.abortController.signal.aborted) break;

              for (const x of tasks) {
                if (x.status !== 'pending') continue;
                const badDeps = getFailedTaskDependencies(x, tasks);
                if (badDeps.length && transitionTask(x, 'blocked', `dependency ${badDeps.join(', ')} failed or was blocked`)) {
                  setTaskSummary(x, `(blocked): dependency ${badDeps.join(', ')} failed`);
                  renderMessages();
                }
              }

              const ready = getReadyTaskIndexes(tasks).map((index) => tasks[index]);
              const hasUnscopedTaskRunning = tasks.some((task) => task.status === 'running' && !task.files?.length);
              const scopedReady = ready.filter((task) => task.files?.length);
              const unscopedReady = ready.filter((task) => !task.files?.length);
              const launchable = hasUnscopedTaskRunning
                ? []
                : activePromises.size
                  ? scopedReady
                  : scopedReady.length
                    ? scopedReady
                    : unscopedReady.slice(0, 1);
              if (!ready.length && !activePromises.size) {
                const stranded = tasks.filter((t) => t.status === 'pending');
                for (const task of stranded) {
                  if (transitionTask(task, 'blocked', 'No runnable dependency path remains.')) {
                    setTaskSummary(task, '(blocked): no runnable dependency path remains');
                  }
                }
                if (stranded.length) renderMessages();
                else break;
                continue;
              }

              const availableSlots = Math.max(0, concurrencyLimit - activePromises.size);
              for (const task of launchable.slice(0, availableSlots)) {
                if (task.attempts >= TASK_MAX_ATTEMPTS) {
                  if (transitionTask(task, 'failed', `Retry limit reached (${TASK_MAX_ATTEMPTS} attempts).`)) {
                    setTaskSummary(task, `(failed after ${task.attempts} attempts): retry limit reached`);
                  }
                  continue;
                }
                const pod = pods.length ? pods[podIdx++ % pods.length] : null;
                if (!transitionTask(task, 'running')) continue;
                const runN = tasks.filter((x) => x.status === 'running').length;
                const doneN = tasks.filter((x) => x.status === 'done').length;
                state.liveStatus =
                  runN > 1
                    ? `Running ${runN} parallel helpers (${doneN}/${tasks.length} done)…`
                    : `[${task.phase}] ${task.title} (${doneN}/${tasks.length})…`;
                updateUiBars();
                renderMessages();

                const p = withFileLocks(task.files, async () => {
                  const excludeModelIds = [];
                  for (let passAttempt = 1; passAttempt <= 2 && task.attempts < TASK_MAX_ATTEMPTS; passAttempt++) {
                    const attemptNumber = ++task.attempts;
                    const recoveryContext = task.failureHistory.length
                      ? `\nRECOVERY DIAGNOSIS — attempt ${attemptNumber}/${TASK_MAX_ATTEMPTS}:\nPrevious failure evidence:\n${task.failureHistory.map((reason, index) => `- Attempt ${index + 1}: ${reason}`).join('\n')}\nDiagnose the cause from this evidence, inspect the current workspace state, and make a targeted correction. Do not repeat a failed approach without addressing its cause. Re-check the task acceptance criteria before finishing.\n`
                      : '';
                    task.note = `Attempt ${attemptNumber}/${TASK_MAX_ATTEMPTS} in progress.`;
                    renderMessages();
                    try {
                      const liveMap = await buildRepoMap(sharedWritten);
                      const depCtxRes = await gatherTaskDependencyContext(task, tasks, sharedWritten);
                      const depContext = depCtxRes.text;
                      const depFiles = depCtxRes.files;
                      let res;
                      let taskReviewPassed = false;
                      const isFixTask = /^T_(?:WIRING|FIX|ORPHAN)_/.test(task.id || '');
                      if (approach.usesSubTasks && !isFixTask) {
                        const micros = await expandMicroTaskList(task, goal, blueprint, liveMap, depContext);
                        const microNotes = [];
                        for (let mi = 0; mi < micros.length; mi++) {
                          if (state.abortController.signal.aborted) break;
                          const mc = micros[mi];
                          const isWriteStep = mc.phase !== 'research';
                          const stepRes = await runSingleTaskLoop({
                            taskPrompt: `[${task.phase.toUpperCase()} / ${task.stage.toUpperCase()} -> MICRO ${mi + 1}/${micros.length} (${mc.phase.toUpperCase()})] ${task.title}\nPRIORITY: ${task.priority}/100\nREVIEW CHECKPOINT: ${task.reviewGate ? 'required after code changes' : 'not required'}\nACCEPTANCE: ${task.acceptanceCriteria}\nREASONING: ${mc.reasoning}\nACTION: ${mc.action}\nTarget file(s): ${task.files.join(', ') || 'create/edit appropriate files'}${recoveryContext}${microNotes.length ? `\nPREVIOUS MICRO-STEPS:\n${microNotes.join('\n')}` : ''}`,
                            taskTitle: `${task.title} (${mc.phase})`,
                            taskId: task.id,
                            targetFiles: task.files,
                            strictTargetFiles: Boolean(task.files?.length),
                            requireWrites: mc.phase === 'develop' || mc.phase === 'work',
                            requireReview: Boolean(task.reviewGate && isWriteStep),
                            allowWrites: isWriteStep,
                            goal,
                            blueprint,
                            depContext,
                            depFiles,
                            sharedWritten,
                            mode: 'agent',
                            approach,
                            rules,
                            repoMap: await buildRepoMap(sharedWritten),
                            context,
                            historyText,
                            images: attachedImgs,
                            preferredService: attemptNumber === 1 ? pod?.serviceId || null : null,
                            excludeModelIds,
                            msg,
                            snap,
                            autoKeepTurn
                          });
                          microNotes.push(`- [${mc.phase}] ${stepRes.reply}`);
                          if (stepRes.changes?.length && task.reviewGate && !stepRes.reviewPassed) {
                            throw new Error(`Required file review did not pass for micro-step ${mi + 1}: ${task.title}`);
                          }
                          if (stepRes.changes?.length && stepRes.reviewPassed) taskReviewPassed = true;
                          if (isWriteStep || !res) res = stepRes;
                        }
                        if (task.phase === 'polish' && !(res?.changes?.length)) {
                          const postWiring = await verifyProjectWiring(sharedWritten);
                          const hasWiringGaps = postWiring.missingFiles.length || postWiring.syntaxErrors.length || postWiring.brokenNamedImports.length || postWiring.missingDefaultExports.length;
                          if (hasWiringGaps) {
                            throw new Error(`Polish/verify task "${task.title}" exited with 0 file changes while ${hasWiringGaps} wiring/missing-file issue(s) remain.`);
                          }
                        }
                      } else {
                        res = await runSingleTaskLoop({
                          taskPrompt: `[${task.phase.toUpperCase()} / ${task.stage.toUpperCase()}] ${task.title}\nPRIORITY: ${task.priority}/100\nREVIEW CHECKPOINT: ${task.reviewGate ? 'required after code changes' : 'not required'}\nTarget file(s): ${task.files.join(', ') || 'create/edit appropriate files'}\nInstructions: ${task.instructions}\nACCEPTANCE CRITERIA (must satisfy before finishing): ${task.acceptanceCriteria}${recoveryContext}`,
                          taskTitle: task.title,
                          taskId: task.id,
                          targetFiles: task.files,
                          strictTargetFiles: Boolean(task.files?.length),
                          requireWrites: true,
                          requireReview: Boolean(task.reviewGate),
                          goal,
                          blueprint,
                          depContext,
                          depFiles,
                          sharedWritten,
                          mode: 'agent',
                          approach,
                          rules,
                          repoMap: liveMap,
                          context,
                          historyText,
                          images: attachedImgs,
                          preferredService: attemptNumber === 1 ? pod?.serviceId || null : null,
                          excludeModelIds,
                          msg,
                          snap,
                          autoKeepTurn
                        });
                        taskReviewPassed = Boolean(res?.reviewPassed);
                      }
                      if (state.abortController.signal.aborted) throw new Error('Task interrupted because the user stopped the run.');
                      if (transitionTask(task, 'verifying')) renderMessages();
                      const verifyErrs = await verifyTaskFiles(task, sharedWritten);
                      if (verifyErrs.length) {
                        throw new Error(`Verification failed: ${verifyErrs.slice(0, 3).join('; ')}`);
                      }
                      if (task.reviewGate && res?.changes?.length && !taskReviewPassed) {
                        throw new Error('Required task-level review did not pass for the changed file or snippet.');
                      }
                      const failedChecks = getCopilotFailedValidationChecks(msg.validationRuns)
                        .filter((check) => check.taskId === task.id);
                      if (failedChecks.length) {
                        throw new Error(`Workspace check failed: ${failedChecks.map((check) => `${check.check} (${check.scriptName})`).join(', ')}`);
                      }
                      if (state.abortController.signal.aborted) throw new Error('Task interrupted because the user stopped the run.');
                      const successfulChecks = (msg.validationRuns || [])
                        .filter((check) => check.taskId === task.id && check.status === 'pass')
                        .map((check) => `${check.check}:${check.scriptName || 'project'}`);
                      task.verification = {
                        status: 'pass',
                        checkedAt: Date.now(),
                        checks: [...new Set([
                          'target-files',
                          'syntax',
                          ...(task.reviewGate ? [taskReviewPassed ? 'reviewer-approval' : 'review-not-needed'] : []),
                          ...successfulChecks
                        ])].slice(0, 12)
                      };
                      task.verifiedAt = task.verification.checkedAt;
                      if (!transitionTask(task, 'done')) throw new Error(`Could not mark task ${task.id} complete after verification.`);
                      const digestPaths = [...new Set([
                        ...(Array.isArray(task.files) ? task.files : []),
                        ...(Array.isArray(res?.changes) ? res.changes.map((change) => change.path) : [])
                      ])].filter((path) => path && !isSensitivePath(path));
                      task.fileDigests = {};
                      for (const path of digestPaths) {
                        try {
                          const content = sharedWritten.has(path) ? sharedWritten.get(path) : await ctx.fs.readFile(path);
                          task.fileDigests[path] = hashCopilotFileContent(content);
                        } catch {
                          task.fileDigests[path] = null;
                        }
                      }
                      scheduleProjectRunCheckpoint();
                      setTaskSummary(task, `(${task.attempts} attempt(s)): ${res?.reply || 'Verified and completed'}`);
                      completedSinceGraphRefresh++;
                      const refreshProjectGraph = completedSinceGraphRefresh >= 3;
                      if (refreshProjectGraph) completedSinceGraphRefresh = 0;
                      try {
                        await updateProjectMemory({
                          goal,
                          blueprint,
                          tasks,
                          review: activeProjectRun?.review,
                          changes: msg.changes,
                          stagedMap: sharedWritten,
                          refreshGraph: refreshProjectGraph
                        });
                      } catch (memoryError) {
                        msg.refs.push(`Private project memory update failed: ${redactSecrets(String(memoryError?.message || memoryError)).slice(0, 240)}`);
                      }
                      break;
                    } catch (err) {
                      const reason = redactSecrets(String(err?.message || err || 'Unknown task failure')).slice(0, 700);
                      if (task.status !== 'done') {
                        delete task.verification;
                        delete task.verifiedAt;
                      }
                      task.failureHistory.push(reason);
                      task.failureHistory = task.failureHistory.slice(-TASK_MAX_ATTEMPTS);
                      if (state.abortController.signal.aborted) {
                        task.cancelled = true;
                        const note = `Stopped by user; not retried. Last state: ${reason}`;
                        if (['running', 'verifying'].includes(task.status)) transitionTask(task, 'blocked', note);
                        setTaskSummary(task, `(stopped): ${note}`);
                        break;
                      }
                      const canRetryInPass = passAttempt < 2 && task.attempts < TASK_MAX_ATTEMPTS;
                      const note = `Attempt ${attemptNumber}/${TASK_MAX_ATTEMPTS} failed: ${reason}`;
                      if (canRetryInPass) {
                        if (task.status === 'verifying') transitionTask(task, 'running', note);
                        else {
                          task.note = note.slice(0, 500);
                          task.updatedAt = Date.now();
                        }
                        renderMessages();
                        continue;
                      }
                      if (['running', 'verifying'].includes(task.status)) transitionTask(task, 'failed', note);
                      setTaskSummary(task, `(failed after ${task.attempts}/${TASK_MAX_ATTEMPTS} attempts): ${reason}`);
                      break;
                    }
                  }
                  renderMessages();
                });

                activePromises.add(p);
                p.then(
                  () => activePromises.delete(p),
                  () => activePromises.delete(p)
                );
              }

              if (activePromises.size) await Promise.race(activePromises);
            }
            if (activePromises.size) await Promise.all(activePromises);
          };

          await executeTaskQueue();

          for (let round = 1; round <= 4; round++) {
            if (state.abortController.signal.aborted) break;
            state.liveStatus = `Verifying cross-file wiring & PM audit (round ${round})…`;
            updateUiBars();
            renderMessages();

            let followUps = [];
            try {
              followUps = await runPmOversightReview(goal, tasks, blueprint, sharedWritten, approach);
            } catch (err) {
              const reason = redactSecrets(String(err?.message || err || 'Unknown PM review error')).slice(0, 500);
              updateProjectReviewGate('projectReview', 'unavailable', reason);
              msg.refs.push(`PM & Wiring Audit unavailable (round ${round}): ${reason}`);
            }
            const recovered = reopenRecoverableTasks(round);
            const followUpKey = (task) =>
              `${String(task.phase || '').toLowerCase()}|${String(task.title || '').trim().toLowerCase()}|${(task.files || []).map(String).sort().join(',')}`;
            const outstandingKeys = new Set(
              tasks.filter((task) => task.status !== 'done').map(followUpKey)
            );
            const novelFollowUps = followUps.filter((task) => {
              const key = followUpKey(task);
              if (outstandingKeys.has(key)) return false;
              outstandingKeys.add(key);
              return true;
            });
            if (!novelFollowUps.length && !recovered) break;
            if (novelFollowUps.length) {
              if (tasks.length + novelFollowUps.length > COPILOT_MAX_PROJECT_TASKS) {
                updateProjectReviewGate('projectReview', 'needs_attention', 'Follow-up tasks exceeded the persisted task-board limit.');
                msg.refs.push(`PM review identified follow-up work beyond the ${COPILOT_MAX_PROJECT_TASKS}-task limit; remaining tasks were not added.`);
                break;
              }
              msg.refs.push(`PM & Wiring Audit added ${novelFollowUps.length} new task(s) (round ${round})`);
              tasks.push(...novelFollowUps);
            }
            if (recovered) msg.refs.push(`PM recovery reopened ${recovered} failed/dependency-blocked task(s) (round ${round})`);
            renderMessages();
            await executeTaskQueue();
          }

          if (!state.abortController.signal.aborted && msg.changes.length) {
            state.liveStatus = 'Final cross-file verification & polish…';
            updateUiBars();
            renderMessages();
            const liveMap = await buildRepoMap(sharedWritten);
            const wiring = await verifyProjectWiring(sharedWritten);
            const wNotice = wiringNoticeText(wiring);
            if (wNotice) postNotice('WARNING', `Final wiring check: ${wNotice}`, { source: 'final-verify' });
            const touched = [...new Set(msg.changes.map((c) => c.path))];
            await runSingleTaskLoop({
              taskPrompt: `FINAL POLISH: Audit workspace (${touched.slice(0, 25).join(', ')}). Wiring check: ${wiring.missingFiles.length} missing files, ${wiring.brokenNamedImports.length} broken imports, ${wiring.missingDomIds.length} missing DOM IDs.`,
              taskTitle: 'Final Polish',
              requireWrites: false,
              requireReview: true,
              goal,
              blueprint,
              sharedWritten,
              mode: 'agent',
              approach,
              rules,
              repoMap: liveMap,
              context: '',
              msg,
              snap,
              autoKeepTurn
            });
          }

          const hasWebappHtml = [...new Set([...ctx.fs.listPaths(), ...sharedWritten.keys()])].some((p) => /\.html?$/i.test(p));
          let runtimeVerificationIncomplete = false;
          if (!state.abortController.signal.aborted && state.config.enableLiveProbe && hasWebappHtml) {
            state.liveStatus = 'AI probing & verifying Live Project Tab…';
            updateUiBars();
            renderMessages();
            try {
              const liveResult = await runLiveProbeAndFixLoop({ goal, blueprint, rules, sharedWritten, msg, snap, autoKeepTurn });
              runtimeVerificationIncomplete = !liveResult?.verified;
              if (!liveResult?.available) msg.refs.push('Live project verification was unavailable; the project received static checks only.');
            } catch (liveError) {
              runtimeVerificationIncomplete = true;
              msg.refs.push(`Live project verification failed: ${redactSecrets(String(liveError?.message || liveError)).slice(0, 240)}`);
            }
          }

          let finalWiring = await verifyProjectWiring(sharedWritten);
          const describeWiringIssues = (wiring, includeAdvisories = false) => [
            ...wiring.syntaxErrors.map((issue) => `Syntax error in ${issue.path}: ${issue.error}`),
            ...wiring.missingFiles.map((issue) => `Missing file ${issue.target} referenced by ${issue.from}`),
            ...wiring.brokenNamedImports.map((issue) => `${issue.from} imports missing "${issue.symbol}" from ${issue.target}`),
            ...wiring.missingDefaultExports.map((issue) => `${issue.from} expects a default export from ${issue.target}`),
            ...wiring.scriptModuleMismatches.map((issue) => `${issue.html} loads module ${issue.script} without type="module"`),
            ...wiring.duplicateDomIds.map((issue) => `Duplicate DOM ID #${issue.id} in ${issue.path}`),
            ...wiring.missingDomIds.map((issue) => `${issue.from} references missing DOM ID #${issue.id}`),
            ...(includeAdvisories ? [
              ...wiring.circularImports.map((issue) => `Circular import pattern (review): ${issue}`),
              ...wiring.orphanedFiles.map((path) => `Possibly unwired script/style (review): ${path}`)
            ] : [])
          ];
          for (let finalRound = 1; finalRound <= 4 && !state.abortController.signal.aborted; finalRound++) {
            state.liveStatus = `Final project review & wiring gate (${finalRound}/4)…`;
            updateUiBars();
            renderMessages();
            let followUps = [];
            try {
              followUps = await runPmOversightReview(goal, tasks, blueprint, sharedWritten, approach);
            } catch (error) {
              const reason = redactSecrets(String(error?.message || error)).slice(0, 240);
              updateProjectReviewGate('projectReview', 'unavailable', reason);
              msg.refs.push(`Final project review unavailable: ${reason}`);
            }
            const known = new Set(
              tasks.map((task) => `${String(task.phase || '').toLowerCase()}|${String(task.title || '').trim().toLowerCase()}|${(task.files || []).map(String).sort().join(',')}`)
            );
            const novel = followUps.filter((task) => {
              const key = `${String(task.phase || '').toLowerCase()}|${String(task.title || '').trim().toLowerCase()}|${(task.files || []).map(String).sort().join(',')}`;
              if (known.has(key)) return false;
              known.add(key);
              return true;
            });
            if (novel.length) {
              if (tasks.length + novel.length > COPILOT_MAX_PROJECT_TASKS) {
                updateProjectReviewGate('projectReview', 'needs_attention', 'Final review follow-ups exceeded the persisted task-board limit.');
                msg.refs.push(`Final project review identified follow-up work beyond the ${COPILOT_MAX_PROJECT_TASKS}-task limit; remaining tasks were not added.`);
                break;
              }
              msg.refs.push(`Final project review added ${novel.length} follow-up task(s).`);
              tasks.push(...novel);
              updateProjectReviewGate('taskVerification', 'pending', 'New project review tasks require execution.');
              renderMessages();
              await executeTaskQueue();
              finalWiring = await verifyProjectWiring(sharedWritten);
              continue;
            }
            if (hasCopilotBlockingWiringIssues(finalWiring)) {
              updateProjectReviewGate('integration', 'needs_attention', describeWiringIssues(finalWiring).slice(0, 4).join('; '));
            }
            break;
          }

          const finalWiringIssues = describeWiringIssues(finalWiring);
          const finalWiringAdvisories = describeWiringIssues(finalWiring, true).slice(finalWiringIssues.length);
          if (finalWiringIssues.length) {
            msg.refs.push(`Final deterministic verification: ${finalWiringIssues.length} wiring issue(s) remain.`);
          }
          if (finalWiringAdvisories.length) {
            msg.refs.push(`Final wiring review advisories (not completion blockers): ${finalWiringAdvisories.slice(0, 6).join('; ')}`);
          }
          try {
            await updateProjectMemory({ goal, blueprint, tasks, changes: msg.changes, stagedMap: sharedWritten, refreshGraph: true });
          } catch (memoryError) {
            msg.refs.push(`Private project memory update failed: ${redactSecrets(String(memoryError?.message || memoryError)).slice(0, 240)}`);
          }
          const doneCount = tasks.filter((task) => task.status === 'done' && hasCopilotTaskVerificationEvidence(task)).length;
          const incomplete = tasks.filter((task) => task.status !== 'done' || !hasCopilotTaskVerificationEvidence(task));
          const failedValidationChecks = getCopilotFailedValidationChecks(msg.validationRuns);
          updateProjectReviewGate(
            'taskVerification',
            incomplete.length ? 'needs_attention' : 'passed',
            incomplete.length ? `${incomplete.length} task(s) remain unfinished.` : `All ${tasks.length} tasks have passing verification evidence.`
          );
          updateProjectReviewGate(
            'integration',
            hasCopilotBlockingWiringIssues(finalWiring) ? 'needs_attention' : 'passed',
            finalWiringIssues.slice(0, 4).join('; ') || 'Final deterministic wiring checks passed.'
          );
          try {
            await updateProjectMemory({ tasks, review: activeProjectRun?.review });
          } catch (memoryError) {
            msg.refs.push(`Private project memory update failed: ${redactSecrets(String(memoryError?.message || memoryError)).slice(0, 240)}`);
          }
          const memoryPersistenceFailed = msg.refs.some((ref) => /Private project memory update failed/i.test(ref));
          const projectReviewPassed = activeProjectRun?.review?.gates?.projectReview?.status === 'passed';
          const projectReviewSummary = activeProjectRun?.review?.gates?.projectReview?.summary || 'The final project review gate did not pass.';
          const hasIncompleteWork = state.abortController.signal.aborted || incomplete.length || hasCopilotBlockingWiringIssues(finalWiring) || memoryPersistenceFailed || runtimeVerificationIncomplete || failedValidationChecks.length > 0 || !projectReviewPassed;
          const validationRuns = msg.validationRuns || [];
          if (validationRuns.length) {
            msg.refs.push(`Workspace validation: ${validationRuns.map((run) => `${run.check}=${run.status}${run.scriptName ? ` (${run.scriptName})` : ''}`).join(', ')}`);
          }
          const projectProfile = await discoverProjectProfile(sharedWritten);
          const notRunProjectChecks = getCopilotUnrunValidationChecks(projectProfile.scripts, validationRuns);
          if (notRunProjectChecks.length) {
            msg.refs.push(`Project checks not executed: ${notRunProjectChecks.join(', ')}. No test/build result is implied.`);
          }
          if (activeProjectRun) activeProjectRun.status = hasIncompleteWork ? 'incomplete' : 'complete';
          const failedValidationText = failedValidationChecks.map((run) => `${run.check} (${run.scriptName})${run.exitCode === null ? '' : ` exit ${run.exitCode}`}`).join(', ');
          const notRunValidationText = notRunProjectChecks.length ? `; project checks not run: ${notRunProjectChecks.join(', ')}` : '';
          const outcome = hasIncompleteWork
            ? `**${state.abortController.signal.aborted ? 'Stopped' : 'Incomplete'}:** ${doneCount}/${tasks.length} tasks verified complete; ${incomplete.length} remain unfinished${failedValidationChecks.length ? `; ${failedValidationChecks.length} project check(s) failed (${failedValidationText})` : ''}${finalWiringIssues.length ? ` and ${finalWiringIssues.length} final wiring issue(s) remain` : ''}${!projectReviewPassed ? `; final project review did not pass (${projectReviewSummary})` : ''}${runtimeVerificationIncomplete ? '; live runtime verification did not pass' : ''}${memoryPersistenceFailed ? '; project memory could not be saved' : ''}${notRunValidationText}.`
            : `**Completed all ${tasks.length} tasks with available static checks**${notRunValidationText}.`;
          const incompleteDetails = hasIncompleteWork
            ? `\n\nRemaining task details:\n${incomplete.map((task) => {
                const reason = task.note || (task.status === 'pending' ? 'Not started before the run ended.' : 'Requires manual review.');
                return `- **${task.id} ${task.title}** [${task.status}${task.attempts ? `, ${task.attempts}/${TASK_MAX_ATTEMPTS} attempts` : ''}]: ${reason}`;
              }).join('\n')}${failedValidationChecks.length ? `\n\nFailed project checks:\n${failedValidationText}` : ''}${finalWiringIssues.length ? `\n\nFinal verification findings:\n${finalWiringIssues.slice(0, 12).map((issue) => `- ${issue}`).join('\n')}` : ''}${!projectReviewPassed ? `\n\nFinal project review gate:\n- ${projectReviewSummary}` : ''}${runtimeVerificationIncomplete ? '\n\nThe live preview did not provide a clean, explicit runtime verification.' : ''}${memoryPersistenceFailed ? '\n\nProject notes/import graph were not saved to local plugin storage.' : ''}`
            : '';
          msg.text =
            `${outcome} (**${msg.changes.length}** file change(s)${autoKeepTurn ? ', auto-kept' : ''}).` +
            `${summaries.length ? `\n\n${summaries.join('\n')}` : ''}${incompleteDetails}`;
        }

        if (msg.changes.length) addToWorkingSet(msg.changes.map((c) => c.path));
        if (snap.length) sess.checkpoints.push({ turnId, entries: snap, ts: Date.now() });
        if (autoKeepTurn && msg.changes.length) {
          ctx.ui.toast(`Auto-kept ${msg.changes.length} file change(s)`, 'gold');
        }
      } catch (err) {
        msg.text = err.name === 'AbortError' ? (msg.text ? `${msg.text}\n\n*(Stopped)*` : 'Stopped.') : `**Unable to complete request:** ${err.message}`;
      } finally {
        if (activeProjectRun) {
          clearTimeout(projectCheckpointTimer);
          projectCheckpointTimer = null;
          if (state.abortController?.signal.aborted) activeProjectRun.status = 'interrupted';
          else if (activeProjectRun.status === 'running') activeProjectRun.status = 'incomplete';
          try {
            await saveProjectRunCheckpoint(activeProjectRun);
          } catch (checkpointError) {
            const reason = redactSecrets(String(checkpointError?.message || checkpointError)).slice(0, 180);
            msg.refs.push(`Resume checkpoint persistence failed: ${reason}`);
            if (activeProjectRun.status === 'complete') {
              activeProjectRun.status = 'incomplete';
              msg.text = msg.text.replace(
                /^\*\*Completed all \d+ tasks with available static checks\*\*/,
                `**Incomplete:** All tasks passed, but the final project checkpoint could not be saved (${reason})`
              );
            }
          }
          activeProjectRun = null;
        }
        workspaceIndex.dirty = true;
        state.busy = false;
        state.liveStatus = '';
        state.abortController = null;
        persist();
        updateUiBars();
        renderMessages();
        renderChangesDock();
        if (state.promptQueue.length) {
          const nextQ = state.promptQueue.shift();
          renderQueueBar();
          void runTurn(nextQ);
        }
      }
    };

    const resumeLastProjectRun = async () => {
      if (state.busy) return ctx.ui.toast('Wait for the current Copilot run to finish before resuming another.', 'error');
      let checkpoint;
      try {
        checkpoint = await loadProjectRunCheckpoint();
      } catch (error) {
        return ctx.ui.toast(`Could not load the saved project checkpoint: ${redactSecrets(String(error?.message || error)).slice(0, 180)}`, 'error');
      }
      if (!checkpoint) return ctx.ui.toast('No incomplete project checkpoint is available for this workspace.', 'gold');
      const currentFileDigests = Object.create(null);
      const checkpointPaths = [...new Set(checkpoint.tasks.flatMap((task) => Object.keys(task.fileDigests || {})))];
      const normalizedCheckpointPaths = normalizeCopilotCheckpointPaths(checkpointPaths);
      if (normalizedCheckpointPaths.invalidCount) {
        ctx.ui.toast(
          `${normalizedCheckpointPaths.invalidCount} unsafe saved file path fingerprint(s) were ignored and will require revalidation.`,
          'gold'
        );
      }
      for (const path of normalizedCheckpointPaths.normalized) {
        try {
          currentFileDigests[path] = await ctx.fs.exists(path) ? hashCopilotFileContent(await ctx.fs.readFile(path)) : null;
        } catch {
          currentFileDigests[path] = null;
        }
      }
      const tasks = prepareCopilotResumeTasks(checkpoint.tasks, currentFileDigests);
      if (!tasks.some((task) => task.status === 'pending')) {
        return ctx.ui.toast('The saved plan has no retryable tasks. Start a new project request or inspect the last run results.', 'gold');
      }
      const approved = await ctx.ui.confirm({
        title: 'Resume Copilot Project Run',
        message: `Resume "${checkpoint.goal.slice(0, 240)}"? Completed tasks whose target files changed will be reopened. Unaccepted staged edits are not saved in the checkpoint and will be regenerated.`,
        confirmLabel: 'Resume project'
      });
      if (!approved) return;
      state.mode = 'agent';
      persist();
      await runTurn(checkpoint.goal, {
        forceMode: 'agent',
        presetTasks: tasks,
        presetBlueprint: checkpoint.blueprint,
        resumeCheckpoint: checkpoint
      });
    };

    /* ======================================================================
       10. Multi-Turn Ctrl+K Inline Edit, Ghost Text & Next Edit Suggestions (NES)
       ====================================================================== */
    let inlineBox = null;
    const openInlineEdit = () => {
      const file = ctx.state.getActiveFile();
      if (!file) return ctx.ui.toast('Open a file first for Inline Edit (Ctrl+K).', 'error');
      if (isSensitivePath(file)) return ctx.ui.toast('Inline AI edits are disabled for sensitive files.', 'error');
      if (!state.models.length) return ctx.ui.toast('Configure a model in Setup before using Inline Edit.', 'error');
      if (state.inlineOpen) return;

      const sel = ctx.state.getSelection();
      const full = ctx.editor.getValue();
      let sLine = full.slice(0, sel.start).split('\n').length;
      let eLine = full.slice(0, sel.end).split('\n').length;
      if (sel.start === sel.end) {
        const enc = findEnclosingBlock(full, sLine);
        sLine = enc.startLine;
        eLine = enc.endLine;
      }

      state.inlineOpen = true;
      const inlineHistory = [];
      let currentCandidate = full;

      const box = document.createElement('div');
      inlineBox = box;
      box.className = 'cp-inline-k';
      box.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;">
          <span style="color:var(--gold);font-weight:600;">Copilot Inline Edit</span>
          <span style="color:var(--text-muted);font-family:var(--font-mono);">${esc(file)} • L${sLine}${eLine > sLine ? `–${eLine}` : ''}</span>
          <button class="micro-btn" id="ik-x" type="button" aria-label="Close inline edit">×</button>
        </div>
        <div style="display:flex;gap:6px;">
          <input type="text" class="thin-input" id="ik-inp" aria-label="Describe the inline edit" placeholder="Ask Copilot to edit this block… (Enter)" />
          <button class="btn-gold-sm" id="ik-go" type="button">Edit</button>
        </div>
        <div id="ik-out"></div>
      `;
      ctx.dom.editorStage.appendChild(box);

      const close = () => {
        state.inlineOpen = false;
        box.remove();
        if (inlineBox === box) inlineBox = null;
        ctx.dom.codeEditor.focus();
      };
      const inp = box.querySelector('#ik-inp');
      const go = box.querySelector('#ik-go');
      const outEl = box.querySelector('#ik-out');
      inp.focus();
      box.querySelector('#ik-x').onclick = close;
      inp.onkeydown = (e) => {
        if (e.key === 'Escape') close();
        if (e.key === 'Enter') go.click();
      };

      go.onclick = async () => {
        const q = inp.value.trim();
        if (!q) return;
        if (state.busy) return ctx.ui.toast('Wait for the current Copilot task to finish before inline editing.', 'error');
        if (ctx.state.getActiveFile() !== file || ctx.editor.getValue() !== full) {
          close();
          return ctx.ui.toast('The active file changed. Reopen Inline Edit to avoid replacing newer content.', 'error');
        }
        go.disabled = true;
        inp.value = '';
        outEl.innerHTML = `<div class="cp-working">${SPIN_SVG}<span>Editing…</span></div>`;
        const win = numberLines(currentCandidate, Math.max(1, sLine - 25), Math.min(currentCandidate.split('\n').length, eLine + 25));

        try {
          state.abortController = new AbortController();
          const prevCtx = inlineHistory.length ? `PREVIOUS INLINE TURNS:\n${inlineHistory.join('\n')}\n\n` : '';
          const res = await askPool({
            role: 'coder',
            roleLabel: 'Inline Ctrl+K',
            sysPrompt: `Output ONLY one <<<AURELIA_PATCH>>> block (search_replace or line_range) for ${file}.${noticeBoardDigest(900) ? `\nNOTICE BOARD (project conventions — obey):\n${noticeBoardDigest(900)}` : ''}`,
            userPrompt: `${prevCtx}TARGET: L${sLine}..L${eLine}\nREQUEST: ${q}\n\n${win.text}`,
            maxTokens: 2048
          });
          const p = parseResponse(res.text).patches[0];
          if (!p) throw new Error('Could not generate a clean patch.');
          if (ctx.state.getActiveFile() !== file || ctx.editor.getValue() !== full) {
            throw new Error('The active file changed while the suggestion was being generated.');
          }
          const applied = applyPatch(currentCandidate, p);
          if (!applied.ok) throw new Error(applied.error);
          const syn = checkSyntax(file, applied.content);
          if (!syn.valid) throw new Error(syn.error);
          currentCandidate = applied.content;
          inlineHistory.push(`User: ${q}`);
          const diff = computeDiff(full, currentCandidate);
          inp.placeholder = 'Follow-up refinement… (Enter) or Accept';
          outEl.innerHTML = `
            <div class="cp-diff" style="margin-top:4px;">
              <div class="cp-diff-lines">${diff.lines.map((d) => `<div class="dl ${d.type}">${esc(d.text)}</div>`).join('')}</div>
              <div style="display:flex;justify-content:flex-end;gap:6px;padding:6px;">
                <button class="btn-ghost-xs" id="ik-no">Discard</button>
                <button class="btn-gold-sm" id="ik-ok">Accept</button>
              </div>
            </div>`;
          box.querySelector('#ik-no').onclick = close;
          box.querySelector('#ik-ok').onclick = async () => {
            if (ctx.state.getActiveFile() !== file || ctx.editor.getValue() !== full) {
              close();
              ctx.ui.toast('The file changed while the suggestion was open. Reopen Inline Edit to apply safely.', 'error');
              return;
            }
            if (ctx.editor.replaceRange) {
              ctx.editor.replaceRange(0, full.length, currentCandidate);
              await ctx.editor.saveActiveFile();
            } else {
              await ctx.fs.writeFile(file, currentCandidate);
              await ctx.editor.openFile(file, sLine);
            }
            close();
          };
        } catch (err) {
          outEl.innerHTML = `<div style="color:var(--danger);font-size:11px;padding-top:4px;">${esc(err.message)}</div>`;
        } finally {
          state.abortController = null;
          go.disabled = false;
        }
      };
    };

    const ghostEl = document.createElement('div');
    ghostEl.className = 'cp-ghost hidden';
    const nesEl = document.createElement('div');
    nesEl.className = 'cp-nes hidden';
    ctx.dom.editorContainer.style.position = 'relative';
    ctx.dom.editorContainer.appendChild(ghostEl);
    ctx.dom.editorStage.appendChild(nesEl);

    const clearGhost = () => {
      state.activeGhost = null;
      ghostEl.classList.add('hidden');
      ghostEl.innerHTML = '';
    };

    const clearNes = () => {
      state.activeNes = null;
      nesEl.classList.add('hidden');
      nesEl.innerHTML = '';
    };

    const drawGhost = () => {
      if (!state.activeGhost) return clearGhost();
      const ta = ctx.dom.codeEditor;
      ghostEl.style.left = `${ctx.dom.lineNumbers.classList.contains('hidden') ? 0 : ctx.dom.lineNumbers.offsetWidth || 44}px`;
      ghostEl.classList.toggle('wrap-on', ta.classList.contains('wrap-on'));
      ghostEl.scrollTop = ta.scrollTop;
      ghostEl.scrollLeft = ta.scrollLeft;

      const curText = state.activeGhost.candidates[state.activeGhost.idx] || '';
      const before = ta.value.slice(0, state.activeGhost.pos);
      const lines = curText.split('\n');
      const multi = state.activeGhost.candidates.length > 1 ? ` • [${state.activeGhost.idx + 1}/${state.activeGhost.candidates.length}] Alt+]` : '';
      ghostEl.innerHTML =
        `<span style="visibility:hidden">${esc(before)}</span><span class="cp-ghost-in">${esc(lines[0])}</span>` +
        (lines.length > 1 || multi
          ? `<div class="cp-ghost-box">${lines.length > 1 ? esc(lines.slice(1, 6).join('\n')) : ''}${lines.length > 6 ? '\n…' : ''}<div class="cp-ghost-tip">Tab accept • Ctrl+→ word • Esc dismiss${multi}</div></div>`
          : '');
      ghostEl.classList.remove('hidden');
    };

    const drawNes = () => {
      if (!state.activeNes) return clearNes();
      nesEl.innerHTML = `
        <span class="cp-nes-badge">NES L${state.activeNes.line}</span>
        <span class="cp-nes-txt">${esc(state.activeNes.summary)}</span>
        <button class="btn-gold-sm" id="nes-go" type="button" style="padding:1px 6px;font-size:10px;">Jump &amp; Apply (Tab)</button>
        <button class="micro-btn" id="nes-no" type="button" aria-label="Dismiss Next Edit Suggestion">×</button>
      `;
      nesEl.classList.remove('hidden');
      nesEl.querySelector('#nes-no').onclick = clearNes;
      nesEl.querySelector('#nes-go').onclick = applyNes;
    };

    const applyNes = async () => {
      if (!state.activeNes) return;
      const nes = state.activeNes;
      clearNes();
      const file = ctx.state.getActiveFile();
      if (!file || file !== nes.file || isSensitivePath(file)) return;
      const full = ctx.editor.getValue();
      const applied = applyPatch(full, { mode: 'search_replace', search: nes.search, replace: nes.replace });
      if (full !== nes.content) {
        ctx.ui.toast('The file changed after this suggestion was generated; no changes were made.', 'error');
        return;
      }
      if (!applied.ok) {
        ctx.ui.toast('This Next Edit Suggestion is stale; no changes were made.', 'error');
        return;
      }
      const syn = checkSyntax(file, applied.content);
      if (!syn.valid) {
        ctx.ui.toast(`Suggestion rejected: ${syn.error}`, 'error');
        return;
      }
      if (applied.ok) {
        if (ctx.editor.replaceRange) {
          ctx.editor.replaceRange(0, full.length, applied.content);
          await ctx.editor.saveActiveFile();
        } else {
          await ctx.fs.writeFile(file, applied.content);
          await ctx.editor.openFile(file, nes.line);
        }
        ctx.editor.goToLine(nes.line);
        ctx.ui.toast(`Applied NES at L${nes.line}`, 'gold');
      }
    };

    let ghostTimer = null;
    const triggerGhost = async (manual = false) => {
      if ((!state.config.ghostEnabled && !manual) || state.busy || !state.models.length) return;
      const file = ctx.state.getActiveFile();
      if (!file) return;
      if (isSensitivePath(file)) {
        if (manual) ctx.ui.toast('AI completion is disabled for sensitive files.', 'error');
        return;
      }
      const ta = ctx.dom.codeEditor;
      const pos = ta.selectionStart;
      if (pos !== ta.selectionEnd) return;
      const capturedValue = ta.value;
      const pre = ta.value.slice(Math.max(0, pos - 2200), pos);
      const suf = ta.value.slice(pos, Math.min(ta.value.length, pos + 650));
      if (!manual && pre.trim().length < 6) return;

      const openSnippets = [];
      for (const p of ctx.state.getOpenFiles()) {
        if (p !== file && !isSensitivePath(p)) {
          try {
            openSnippets.push(`// ${p}\n${outlineOf(p, await ctx.fs.readFile(p)).summary.split('\n').slice(0, 8).join('\n')}`);
          } catch {
            /* skip */
          }
        }
      }

      try {
        const res = await askPool({
          role: 'ghost',
          roleLabel: 'Ghost',
          sysPrompt: 'Output ONLY raw code to insert at <CURSOR>. No markdown fences, no explanation, max 6 lines.',
          userPrompt: `${openSnippets.length ? `OPEN TABS:\n${openSnippets.slice(0, 2).join('\n')}\n\n` : ''}${file} (${ctx.editor.getLanguage()}):\n${pre}<CURSOR>${suf}`,
          maxTokens: 180
        });
        if (ta.selectionStart !== pos || ctx.state.getActiveFile() !== file || ta.value !== capturedValue) return;
        const text = res.text.replace(/<THINK>[\s\S]*?<\/THINK>/gi, '').replace(/^```[\w-]*\n?|\n?```$/g, '');
        if (!text.trim()) return;
        const candidates = [text];
        if (manual) {
          try {
            const alt = await askPool({
              role: 'ghost',
              roleLabel: 'Ghost Alt',
              sysPrompt: 'Provide a concise alternative code completion at <CURSOR>. Raw code only, max 6 lines.',
              userPrompt: `${file}:\n${pre}<CURSOR>${suf}`,
              maxTokens: 160
            });
            const t2 = alt.text.replace(/<THINK>[\s\S]*?<\/THINK>/gi, '').replace(/^```[\w-]*\n?|\n?```$/g, '');
            if (ta.selectionStart !== pos || ctx.state.getActiveFile() !== file || ta.value !== capturedValue) return;
            if (t2.trim() && t2 !== text) candidates.push(t2);
          } catch {
            /* ignore */
          }
        }
        state.activeGhost = { candidates, idx: 0, pos };
        drawGhost();
      } catch {
        /* silent */
      }
    };

    const triggerNes = async () => {
      if (!state.config.nesEnabled || state.busy || !state.models.length || state.recentEdits.length < 1) return;
      const file = ctx.state.getActiveFile();
      if (!file || isSensitivePath(file)) return;
      const ta = ctx.dom.codeEditor;
      const capturedValue = ta.value;
      const vp = ctx.editor.getViewportLines ? ctx.editor.getViewportLines() : { startLine: 1, endLine: 100, cursorLine: 1 };
      const win = numberLines(ta.value, Math.max(1, vp.cursorLine - 30), vp.cursorLine + 45);
      try {
        const res = await askPool({
          role: 'nes',
          roleLabel: 'NES',
          sysPrompt: 'Predict the NEXT edit needed in this file after the recent edit. If an obvious next edit exists (e.g. call site, import, return, type), output ONE <<<AURELIA_PATCH>>> (search_replace) and a 1-line SUMMARY: <text>. Otherwise output NONE.',
          userPrompt: `RECENT EDITS:\n${state.recentEdits.slice(-3).join('\n')}\n\n${file}:\n${win.text}`,
          maxTokens: 350
        });
        if (/^NONE/i.test(res.text.trim()) || ctx.state.getActiveFile() !== file || ta.value !== capturedValue) return;
        const p = parseResponse(res.text).patches[0];
        if (!p || !p.search) return;
        const sum = res.text.match(/SUMMARY:\s*(.+)/i)?.[1] || 'Next suggested edit';
        const lineMatch = ta.value.indexOf(p.search);
        const line = lineMatch >= 0 ? ta.value.slice(0, lineMatch).split('\n').length : vp.cursorLine;
        state.activeNes = { file, line, search: p.search, replace: p.replace, summary: sum.slice(0, 65), content: ta.value };
        drawNes();
      } catch {
        /* silent */
      }
    };

    let nesTimer = null;
    ctx.events.on('editor:change', () => {
      const ta = ctx.dom.codeEditor;
      const pos = ta.selectionStart;
      if (state.activeGhost && pos === state.activeGhost.pos + 1) {
        const typed = ta.value[pos - 1];
        const cur = state.activeGhost.candidates[state.activeGhost.idx] || '';
        if (typed && cur.startsWith(typed) && cur.length > 1) {
          state.activeGhost.candidates[state.activeGhost.idx] = cur.slice(1);
          state.activeGhost.pos = pos;
          drawGhost();
          return;
        }
      }
      clearGhost();
      clearNes();
      const lineNum = ta.value.slice(0, pos).split('\n').length;
      const lineText = ta.value.split('\n')[lineNum - 1] || '';
      state.recentEdits.push(`L${lineNum}: ${lineText.slice(0, 80)}`);
      if (state.recentEdits.length > 10) state.recentEdits.shift();

      clearTimeout(ghostTimer);
      clearTimeout(nesTimer);
      if (state.config.ghostEnabled) {
        const prevCh = ta.value[pos - 1] || '';
        const delay = /[.(={>]/.test(prevCh) ? 350 : Math.max(400, Number(state.config.ghostDebounceMs) || 850);
        ghostTimer = setTimeout(() => triggerGhost(false), delay);
      }
      if (state.config.nesEnabled) {
        nesTimer = setTimeout(() => triggerNes(), 1800);
      }
    });

    ctx.events.on('editor:open', () => {
      clearGhost();
      clearNes();
    });
    const onEditorClick = () => clearGhost();
    const onEditorScroll = () => {
      if (state.activeGhost) {
        ghostEl.scrollTop = ctx.dom.codeEditor.scrollTop;
        ghostEl.scrollLeft = ctx.dom.codeEditor.scrollLeft;
      }
    };
    ctx.dom.codeEditor.addEventListener('click', onEditorClick);
    ctx.dom.codeEditor.addEventListener('scroll', onEditorScroll);

    ctx.events.on('editor:keydown', ({ event }) => {
      if (state.activeGhost && (ctx.dom.codeEditor.selectionStart !== state.activeGhost.pos || ctx.dom.codeEditor.selectionStart !== ctx.dom.codeEditor.selectionEnd)) {
        clearGhost();
      }
      if (state.activeGhost) {
        const cur = state.activeGhost.candidates[state.activeGhost.idx] || '';
        if (event.key === 'Tab' && !event.shiftKey) {
          event.preventDefault();
          clearGhost();
          ctx.editor.insertText(cur);
          return;
        }
        if ((event.ctrlKey || event.metaKey) && event.key === 'ArrowRight') {
          event.preventDefault();
          const m = cur.match(/^\S+\s*|\s+\S+\s*/);
          const word = m ? m[0] : cur;
          const rest = cur.slice(word.length);
          if (rest) {
            state.activeGhost.candidates[state.activeGhost.idx] = rest;
            state.activeGhost.pos += word.length;
            ctx.editor.insertText(word);
            drawGhost();
          } else {
            clearGhost();
            ctx.editor.insertText(cur);
          }
          return;
        }
        if (event.altKey && event.key === ']') {
          event.preventDefault();
          state.activeGhost.idx = (state.activeGhost.idx + 1) % state.activeGhost.candidates.length;
          drawGhost();
          return;
        }
        if (event.altKey && event.key === '[') {
          event.preventDefault();
          state.activeGhost.idx = (state.activeGhost.idx - 1 + state.activeGhost.candidates.length) % state.activeGhost.candidates.length;
          drawGhost();
          return;
        }
        if (event.key === 'Escape') {
          event.preventDefault();
          clearGhost();
          return;
        }
      } else if (state.activeNes) {
        if (event.key === 'Tab' && !event.shiftKey) {
          event.preventDefault();
          applyNes();
          return;
        }
        if (event.key === 'Escape') {
          event.preventDefault();
          clearNes();
          return;
        }
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        openInlineEdit();
      } else if (event.altKey && event.key === '\\') {
        event.preventDefault();
        triggerGhost(true);
      }
    });

    /* ======================================================================
       11. CSS Styles
       ====================================================================== */
    ctx.ui.injectCSS(`
      .pane-right-plugin { width: 415px; }
      @media (max-width: 680px) {
        .workbench { position: relative; }
        .pane-right-plugin:has(.cp-shell) {
          position: absolute;
          inset: 0 0 0 auto;
          z-index: 20;
          width: min(415px, calc(100vw - 20px));
          min-width: 0;
          max-width: calc(100vw - 20px);
          box-shadow: -10px 0 24px rgba(0, 0, 0, 0.45);
        }
        .cp-head, .cp-head-actions { flex-wrap: wrap; }
        .cp-head-actions { justify-content: flex-end; max-width: 100%; }
      }
      .pane-right-plugin:has(.cp-shell) button { min-width: 24px; min-height: 24px; }
      .cp-shell, .dbg-wrap, .dbg-mini, .cp-live-wrap, .cp-inline-k, .cp-ghost, .cp-nes { --text-muted: #858591; }
      .cp-shell button, .cp-live-wrap button, .dbg-wrap button, .dbg-mini button, .cp-inline-k button, .cp-nes button,
      .cp-shell select, .cp-shell .cp-autokeep { min-height: 24px; }
      .cp-shell .micro-btn, .cp-live-wrap .micro-btn, .dbg-wrap .micro-btn, .dbg-mini .micro-btn,
      .cp-inline-k .micro-btn, .cp-nes .micro-btn { min-width: 24px; }
      .cp-shell { display: flex; flex-direction: column; height: 100%; gap: 6px; min-height: 0; }
      .cp-head { flex-shrink: 0; display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--border); padding-bottom: 6px; gap: 4px; }
      .cp-title { display: flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 600; letter-spacing: 0.08em; color: var(--gold); }
      .cp-head-actions { display: flex; align-items: center; gap: 4px; }
      .cp-spin { width: 13px; height: 13px; color: var(--gold); flex-shrink: 0; animation: cpSpin 0.85s linear infinite; }
      @keyframes cpSpin { to { transform: rotate(360deg); } }
      .cp-working { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; color: var(--gold); }
      .cp-stream { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; padding-right: 2px; }
      .cp-bubble { display: flex; flex-direction: column; gap: 6px; font-size: 12px; line-height: 1.48; }
      .cp-bubble.user { background: rgba(212, 175, 55, 0.07); border: 1px solid var(--border-gold); border-radius: 4px; padding: 7px 9px; }
      .cp-bubble.assistant { padding: 2px 2px 8px; border-bottom: 1px solid var(--border); }
      .cp-user-bar { display: flex; justify-content: flex-end; gap: 4px; margin-top: 2px; }
      .cp-refs { font-size: 10.5px; color: var(--text-muted); }
      .cp-refs summary { cursor: pointer; user-select: none; }
      .cp-refs summary:hover { color: var(--text-dim); }
      .cp-refs-list { min-width: 0; margin-top: 4px; padding-left: 10px; border-left: 1px solid var(--border); font-family: var(--font-mono); font-size: 10px; display: flex; flex-direction: column; gap: 2px; overflow-wrap: anywhere; }
      .cp-critique { border: 1px solid var(--border-gold); background: rgba(212, 175, 55, 0.05); border-radius: 3px; padding: 6px 8px; font-size: 11px; color: var(--text-dim); }
      .cp-critique-hdr { color: var(--gold-bright); font-weight: 600; font-size: 10px; margin-bottom: 3px; letter-spacing: 0.04em; }
      .cp-task-done { color: var(--success); }
      .cp-task-run { color: var(--gold); }
      .cp-task-fail { color: var(--danger); }
      .cp-msg-files { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 2px; }
      .cp-msg-file-pill { min-height: 24px; font-family: var(--font-mono); font-size: 10px; padding: 2px 6px; border-radius: 2px; border: 1px solid var(--border); background: var(--bg-0); color: var(--text-dim); cursor: pointer; text-align: left; }
      .cp-msg-file-pill:hover { border-color: var(--border-gold); color: var(--gold); }
      .cp-msg-file-pill:focus-visible, .cp-diff-file:focus-visible, .cp-refs summary:focus-visible, .dbg-table tr.clickable:focus-visible { outline: 2px solid var(--gold-bright); outline-offset: 2px; }
      .cp-code { border: 1px solid var(--border); background: var(--bg-0); border-radius: 3px; overflow: hidden; margin: 4px 0; }
      .cp-code-bar { display: flex; justify-content: space-between; align-items: center; padding: 3px 8px; background: var(--bg-1); border-bottom: 1px solid var(--border); font-family: var(--font-mono); font-size: 10px; color: var(--text-dim); }
      .cp-code pre { margin: 0; padding: 8px; overflow-x: auto; font-family: var(--font-mono); font-size: 11px; }

      /* Pinned Bottom Stacked Keep/Undo Dock */
      .cp-dock { flex-shrink: 0; border: 1px solid var(--border-gold); background: var(--bg-0); border-radius: 4px; display: flex; flex-direction: column; max-height: 225px; overflow: hidden; }
      .cp-dock-head { display: flex; justify-content: space-between; align-items: center; padding: 4px 8px; background: rgba(212, 175, 55, 0.08); border-bottom: 1px solid var(--border-gold); font-size: 10.5px; }
      .cp-dock-title { color: var(--gold-bright); font-weight: 600; letter-spacing: 0.04em; }
      .cp-dock-list { overflow-y: auto; display: flex; flex-direction: column; gap: 4px; padding: 5px; }
      .cp-diff { border: 1px solid var(--border); background: var(--bg-1); border-radius: 3px; overflow: hidden; font-family: var(--font-mono); font-size: 10.5px; flex-shrink: 0; }
      .cp-diff-bar { display: flex; justify-content: space-between; align-items: center; padding: 4px 7px; background: var(--bg-1); gap: 6px; }
      .cp-diff-file { color: var(--gold); cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; font-size: 10.5px; }
      button.cp-diff-file { border: 0; padding: 0; background: transparent; text-align: left; font-family: inherit; }
      .cp-diff-file:hover { text-decoration: underline; }
      .cp-diff-lines { max-height: 135px; overflow: auto; border-top: 1px solid var(--border); background: var(--bg-0); padding: 3px 0; }
      .dl { padding: 1px 8px; white-space: pre; }
      .dl.hdr { color: var(--gold); background: rgba(212, 175, 55, 0.06); }
      .dl.del { color: #f28b92; background: rgba(224, 108, 117, 0.12); }
      .dl.add { color: #7ee0ae; background: rgba(82, 196, 138, 0.11); }
      .dl.ctx { color: var(--text-muted); }

      /* Chat Box, Queue, Images & Split Send Dropdown */
      .cp-queue-bar { flex-shrink: 0; display: flex; flex-direction: column; gap: 3px; padding: 4px 6px; border: 1px solid var(--border-gold); background: rgba(212, 175, 55, 0.05); border-radius: 3px; font-size: 10.5px; }
      .cp-queue-item { display: flex; justify-content: space-between; align-items: center; gap: 6px; color: var(--text-dim); font-family: var(--font-mono); font-size: 10px; }
      .cp-box { flex-shrink: 0; border: 1px solid var(--border-strong); background: var(--bg-0); border-radius: 4px; padding: 6px 8px; display: flex; flex-direction: column; gap: 5px; position: relative; }
      .cp-box:focus-within { border-color: var(--border-gold); }
      .cp-ctx-row { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; font-size: 10px; }
      .cp-ctx-chip { font-family: var(--font-mono); color: var(--text-dim); background: var(--bg-2); border: 1px solid var(--border); padding: 1px 5px; border-radius: 2px; max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .cp-img-strip { display: flex; flex-wrap: wrap; gap: 4px; }
      .cp-img-pill { display: inline-flex; align-items: center; gap: 4px; font-size: 10px; padding: 1px 5px; border: 1px solid var(--border-gold); background: var(--gold-tint); color: var(--gold-bright); border-radius: 2px; }
      .cp-textarea { width: 100%; background: transparent; border: none; outline: none; resize: none; color: var(--text); font-family: var(--font-ui); font-size: 12px; line-height: 1.4; }
      .cp-box-foot { display: flex; justify-content: space-between; align-items: center; gap: 6px; flex-wrap: wrap; }
      .cp-sel-mini { background: var(--bg-1); border: 1px solid var(--border); color: var(--text-dim); border-radius: 2px; padding: 2px 5px; font-size: 10.5px; outline: none; max-width: 112px; }
      .cp-autokeep { display: inline-flex; align-items: center; gap: 4px; font-size: 10.5px; color: var(--text-dim); cursor: pointer; user-select: none; padding: 2px 5px; border-radius: 2px; border: 1px solid var(--border); background: var(--bg-1); }
      .cp-autokeep.on { color: var(--gold-bright); border-color: var(--border-gold); background: var(--gold-tint); }
      .cp-autokeep input { accent-color: var(--gold); margin: 0; }
      .cp-split-send { position: relative; display: inline-flex; align-items: stretch; }
      .cp-split-send > button:first-child { border-top-right-radius: 0; border-bottom-right-radius: 0; }
      .cp-send-dd-btn { border-top-left-radius: 0; border-bottom-left-radius: 0; border-left: 1px solid rgba(0,0,0,0.35); padding: 4px 5px; }
      .cp-send-menu { position: absolute; bottom: 100%; right: 0; margin-bottom: 4px; min-width: 175px; background: var(--bg-1); border: 1px solid var(--border-gold); border-radius: 3px; box-shadow: 0 10px 26px rgba(0,0,0,0.8); z-index: 30; padding: 3px 0; }
      .cp-at-pop { position: absolute; bottom: 100%; left: 0; right: 0; background: var(--bg-1); border: 1px solid var(--border-gold); border-radius: 3px; max-height: 165px; overflow-y: auto; z-index: 20; box-shadow: 0 8px 24px rgba(0,0,0,0.75); }
      .cp-at-opt { display: block; width: 100%; padding: 5px 8px; border: 0; background: transparent; color: var(--text); text-align: left; font-family: var(--font-mono); font-size: 11px; cursor: pointer; }
      .cp-at-opt:hover { background: var(--gold-tint); color: var(--gold-bright); }
      .cp-inline-k { position: absolute; top: 12px; left: 50%; transform: translateX(-50%); width: min(560px, 92%); z-index: 25; background: var(--bg-1); border: 1px solid var(--border-gold); border-radius: 3px; padding: 8px; box-shadow: 0 14px 40px rgba(0,0,0,0.8); display: flex; flex-direction: column; gap: 6px; }
      .cp-ghost { position: absolute; top: 0; right: 0; bottom: 0; pointer-events: none; overflow: hidden; padding: 10px 14px; font-family: var(--font-mono); font-size: var(--editor-font-size); line-height: var(--editor-line-height); tab-size: var(--editor-tab-size); white-space: pre; z-index: 3; }
      .cp-ghost.wrap-on { white-space: pre-wrap; overflow-wrap: break-word; }
      .cp-ghost-in { color: rgba(212, 175, 55, 0.45); font-style: italic; }
      .cp-ghost-box { margin-top: 2px; display: inline-block; background: rgba(11, 11, 14, 0.94); border: 1px solid var(--border-gold); padding: 4px 8px; border-radius: 2px; color: rgba(212, 175, 55, 0.65); }
      .cp-ghost-tip { font-size: 9.5px; color: var(--text-muted); margin-top: 3px; border-top: 1px solid var(--border); padding-top: 2px; }
      .cp-nes { position: absolute; bottom: 10px; right: 16px; z-index: 15; display: flex; align-items: center; gap: 7px; background: var(--bg-1); border: 1px solid var(--border-gold); padding: 5px 8px; border-radius: 3px; box-shadow: 0 8px 24px rgba(0,0,0,0.75); font-size: 11px; }
      .cp-nes-badge { font-family: var(--font-mono); font-size: 10px; font-weight: 700; color: #070709; background: var(--gold); padding: 1px 5px; border-radius: 2px; }
      .cp-nes-txt { color: var(--text-dim); max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

      /* Live AI-Controlled Read-Only Project Tab */
      .cp-live-wrap { display: flex; flex-direction: column; gap: 8px; height: 100%; min-height: 0; }
      .cp-live-head { flex-shrink: 0; display: flex; align-items: center; gap: 8px; border-bottom: 1px solid var(--border-gold); padding-bottom: 6px; flex-wrap: wrap; }
      .cp-live-badge { display: inline-flex; align-items: center; gap: 6px; padding: 2px 8px; border-radius: 2px; background: rgba(212, 175, 55, 0.14); border: 1px solid var(--border-gold); color: var(--gold-bright); font-size: 10px; font-weight: 700; letter-spacing: 0.06em; }
      .cp-live-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--gold); animation: cpPulse 1.2s ease-in-out infinite; }
      @keyframes cpPulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.25; } }
      @media (prefers-reduced-motion: reduce) {
        .cp-spin, .cp-live-dot { animation: none; }
      }
      .cp-live-body { flex: 1; min-height: 0; display: flex; gap: 8px; overflow: hidden; }
      .cp-live-stage { flex: 1; min-width: 0; position: relative; border: 1px solid var(--border-gold); border-radius: 3px; overflow: hidden; background: #fff; }
      .cp-live-shield { position: absolute; inset: 0; z-index: 5; cursor: not-allowed; background: transparent; }
      .cp-live-side { width: 275px; min-width: 210px; display: flex; flex-direction: column; gap: 6px; border: 1px solid var(--border); background: var(--bg-1); border-radius: 3px; padding: 7px; overflow: hidden; }
      .cp-live-feed { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 4px; font-family: var(--font-mono); font-size: 10px; }
      .cp-live-log { padding: 3px 5px; border-radius: 2px; background: var(--bg-0); border: 1px solid var(--border); word-break: break-word; }
      .cp-live-log.ok { border-color: rgba(82, 196, 138, 0.55); color: var(--text); background: rgba(82, 196, 138, 0.05); }
      .cp-live-log.warn { border-color: var(--border-gold); color: var(--gold-bright); background: rgba(212, 175, 55, 0.05); }
      .cp-live-log.error { border-color: rgba(224, 108, 117, 0.55); color: #f28b92; background: rgba(224, 108, 117, 0.06); }

      /* Integrated Debugger Console */
      .dbg-wrap { display: flex; flex-direction: column; gap: 10px; height: 100%; min-height: 0; color: var(--text); }
      .dbg-head { flex-shrink: 0; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; border-bottom: 1px solid var(--border); padding-bottom: 8px; }
      .dbg-title { font-size: 13px; font-weight: 600; letter-spacing: 0.08em; color: var(--gold); display: flex; align-items: center; gap: 8px; }
      .dbg-tabs { flex-shrink: 0; display: flex; flex-wrap: wrap; gap: 6px; border-bottom: 1px solid var(--border); padding-bottom: 5px; }
      .dbg-tab { background: transparent; border: 1px solid transparent; color: var(--text-dim); padding: 4px 10px; font-size: 11.5px; cursor: pointer; border-radius: 2px; }
      .dbg-tab.active { color: var(--gold-bright); border-color: var(--border-gold); background: var(--gold-tint); }
      .dbg-stats { flex-shrink: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(125px, 1fr)); gap: 6px; }
      .dbg-stat { border: 1px solid var(--border); background: var(--bg-1); padding: 6px 9px; border-radius: 3px; }
      .dbg-stat-lbl { font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.07em; color: var(--text-muted); }
      .dbg-stat-val { font-family: var(--font-mono); font-size: 13px; font-weight: 600; color: var(--text); }
      .dbg-toolbar { flex-shrink: 0; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; padding: 6px 8px; border: 1px solid var(--border); background: var(--bg-1); border-radius: 3px; }
      .dbg-sel { background: var(--bg-0); border: 1px solid var(--border); color: var(--text); border-radius: 2px; padding: 3px 6px; font-size: 11px; outline: none; }
      .dbg-split { flex: 1; min-height: 0; display: flex; gap: 8px; overflow: hidden; }
      .dbg-table-wrap { flex: 1; min-height: 150px; overflow: auto; border: 1px solid var(--border); background: var(--bg-1); border-radius: 3px; }
      .dbg-table { width: 100%; border-collapse: collapse; font-family: var(--font-mono); font-size: 11px; }
      .dbg-table th, .dbg-table td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--border); white-space: nowrap; max-width: 240px; overflow: hidden; text-overflow: ellipsis; }
      .dbg-table th { background: var(--bg-2); color: var(--gold); position: sticky; top: 0; z-index: 1; }
      .dbg-table tr.clickable { cursor: pointer; }
      .dbg-table tr.clickable:hover { background: var(--bg-hover); }
      .dbg-table tr.selected { background: var(--gold-tint); }
      .dbg-group-row td { background: var(--bg-2); color: var(--gold-bright); font-weight: 600; padding: 4px 8px; }
      .dbg-detail { width: 360px; min-width: 250px; border: 1px solid var(--border-gold); background: var(--bg-1); border-radius: 3px; padding: 8px; overflow: auto; display: flex; flex-direction: column; gap: 7px; font-size: 11px; }
      .dbg-pre { background: var(--bg-0); border: 1px solid var(--border); padding: 7px; border-radius: 2px; font-family: var(--font-mono); font-size: 10.5px; white-space: pre-wrap; word-break: break-word; margin: 0; max-height: 190px; overflow: auto; }
      .dbg-pill { padding: 1px 5px; border-radius: 2px; font-size: 9.5px; font-weight: 600; }
      .dbg-ok { background: rgba(82, 196, 138, 0.14); color: var(--success); border: 1px solid rgba(82, 196, 138, 0.3); }
      .dbg-warn { background: var(--gold-tint); color: var(--gold-bright); border: 1px solid var(--border-gold); }
      .dbg-err { background: rgba(224, 108, 117, 0.14); color: var(--danger); border: 1px solid rgba(224, 108, 117, 0.3); }
      .dbg-muted { background: var(--bg-2); color: var(--text-dim); border: 1px solid var(--border); }
      .dbg-mini { display: flex; flex-direction: column; gap: 8px; height: 100%; min-height: 0; }

      /* Persistent Notice Board & Working Set (v7.4) */
      .cp-notice { flex-shrink: 0; border: 1px solid var(--border-gold); background: var(--bg-0); border-radius: 4px; display: flex; flex-direction: column; max-height: 178px; overflow: hidden; }
      .cp-notice-head { display: flex; justify-content: space-between; align-items: center; gap: 6px; padding: 4px 8px; background: rgba(212, 175, 55, 0.08); border-bottom: 1px solid var(--border-gold); font-size: 10.5px; }
      .cp-notice-title { color: var(--gold-bright); font-weight: 600; letter-spacing: 0.05em; }
      .cp-notice-sub { color: var(--text-muted); font-family: var(--font-mono); font-size: 9.5px; margin-right: auto; margin-left: 6px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .cp-notice-list { overflow-y: auto; display: flex; flex-direction: column; gap: 3px; padding: 5px; }
      .cp-notice-item { display: flex; align-items: flex-start; gap: 5px; font-size: 10.5px; line-height: 1.4; color: var(--text-dim); }
      .cp-notice-kind { flex-shrink: 0; font-family: var(--font-mono); font-size: 8.5px; font-weight: 700; letter-spacing: 0.04em; padding: 1px 4px; border-radius: 2px; border: 1px solid var(--border); background: var(--bg-2); color: var(--text-muted); margin-top: 1px; }
      .cp-notice-kind.k-DECISION, .cp-notice-kind.k-CONTRACT { color: var(--gold-bright); border-color: var(--border-gold); background: var(--gold-tint); }
      .cp-notice-kind.k-WARNING { color: #f28b92; border-color: rgba(224, 108, 117, 0.4); }
      .cp-notice-kind.k-BUG_FIX { color: var(--success); border-color: rgba(82, 196, 138, 0.4); }
      .cp-notice-kind.k-DISCOVERY { color: var(--text-dim); }
      .cp-notice-txt { flex: 1; word-break: break-word; white-space: pre-wrap; }
      .cp-notice-item.pinned .cp-notice-txt { color: var(--text); }
      .cp-task-verify { color: var(--gold-bright); }
      .cp-task-block { color: var(--text-muted); font-style: italic; }
      .cp-wset { flex-shrink: 0; display: flex; align-items: center; gap: 5px; flex-wrap: wrap; border: 1px solid var(--border); background: var(--bg-1); border-radius: 3px; padding: 3px 6px; }
      .cp-wset-lbl { font-size: 9px; font-weight: 700; letter-spacing: 0.08em; color: var(--gold); }
      .cp-wset-chips { display: flex; flex-wrap: wrap; gap: 4px; flex: 1; }
      .cp-wset-chip { display: inline-flex; align-items: center; gap: 3px; font-family: var(--font-mono); font-size: 10px; padding: 1px 5px; border-radius: 2px; border: 1px solid var(--border); background: var(--bg-0); color: var(--text-dim); max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .cp-wset-chip .micro-btn { padding: 0 2px; font-size: 10px; line-height: 1; }
      #cp-note-btn.has, #cp-wset-btn.has { color: var(--gold-bright); border-color: var(--border-gold); }
    `);

    /* ======================================================================
       12. Chat UI, Queue Bar, Stacked Keep/Undo Dock & Session Management
       ====================================================================== */
    let hostEl = null;
    let rightDebugHost = null;
    let dbgOverlayEl = null;
    let sendMenuWinHandler = null;

    const formatMarkdown = (raw) => {
      const blocks = [];
      const stripped = String(raw || '').replace(/```([\w-]*)\r?\n([\s\S]*?)```/g, (_, lang, code) => {
        const idx = blocks.length;
        blocks.push({ lang: lang || 'code', code: code.replace(/\n$/, '') });
        return `@@CP_B_${idx}@@`;
      });
      let html = esc(stripped)
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/`([^`]+)`/g, '<code style="font-family:var(--font-mono);color:var(--gold-bright);background:var(--bg-1);padding:0 3px;border-radius:2px;">$1</code>')
        .replace(/\n/g, '<br>');

      html = html.replace(/@@CP_B_(\d+)@@/g, (_, i) => {
        const b = blocks[Number(i)];
        return `<div class="cp-code"><div class="cp-code-bar"><span>${esc(b.lang)}</span><span><button class="micro-btn" data-cp-c="${i}">Copy</button><button class="micro-btn" data-cp-i="${i}">Insert</button></span></div><pre>${esc(b.code)}</pre></div>`;
      });
      return { html, blocks };
    };

    const updateHeaderMeta = () => {
      if (!hostEl?.isConnected) return;
      const ready = rankModels({ reqTokens: 500 }).length;
      const setupBtn = hostEl.querySelector('#cp-setup-btn');
      if (setupBtn) setupBtn.textContent = ready ? `${ready} models` : 'Setup';
      const spinWrap = hostEl.querySelector('#cp-head-spin');
      if (spinWrap) spinWrap.classList.toggle('hidden', !state.busy);
    };

    const updateUiBars = () => {
      if (!hostEl?.isConnected) return;
      updateHeaderMeta();
      const sess = activeSession();
      const sendWrap = hostEl.querySelector('#cp-send-wrap');
      const stop = hostEl.querySelector('#cp-stop');
      const undoT = hostEl.querySelector('#cp-undo-turn');
      const activeChip = hostEl.querySelector('#cp-active-chip');
      if (sendWrap) sendWrap.classList.toggle('hidden', state.busy);
      if (stop) stop.classList.toggle('hidden', !state.busy);
      if (undoT) undoT.classList.toggle('hidden', !sess.checkpoints.length);
      if (activeChip) activeChip.textContent = ctx.state.getActiveFile() || 'No active file';
    };

    const renderQueueBar = () => {
      const qb = hostEl?.querySelector('#cp-queue-bar');
      if (!qb) return;
      if (!state.promptQueue.length) {
        qb.classList.add('hidden');
        qb.innerHTML = '';
        return;
      }
      qb.classList.remove('hidden');
      qb.innerHTML =
        `<div style="color:var(--gold);font-weight:600;">Queued Prompts (${state.promptQueue.length})</div>` +
        state.promptQueue
          .map((q, i) => {
            const prompt = String(q ?? '');
            return `<div class="cp-queue-item"><span title="${esc(prompt)}">${i + 1}. ${esc(prompt.slice(0, 60))}</span><button type="button" class="micro-btn" data-qrm="${i}" aria-label="Remove queued prompt ${i + 1}">×</button></div>`;
          })
          .join('');
      qb.querySelectorAll('[data-qrm]').forEach((b) => {
        b.onclick = () => {
          state.promptQueue.splice(Number(b.dataset.qrm), 1);
          renderQueueBar();
        };
      });
    };

    const renderPendingImages = () => {
      const strip = hostEl?.querySelector('#cp-img-strip');
      if (!strip) return;
      if (!state.pendingImages.length) {
        strip.classList.add('hidden');
        strip.innerHTML = '';
        return;
      }
      strip.classList.remove('hidden');
      strip.innerHTML = state.pendingImages
        .map((im, i) => `<span class="cp-img-pill">🖼 ${esc(im.name)} <button type="button" class="micro-btn" data-irm="${i}" aria-label="Remove attachment ${esc(im.name)}">×</button></span>`)
        .join('');
      strip.querySelectorAll('[data-irm]').forEach((b) => {
        b.onclick = () => {
          state.pendingImages.splice(Number(b.dataset.irm), 1);
          renderPendingImages();
        };
      });
    };

    /* Persistent Notice Board drawer — inspect, pin or clear board notes anytime */
    const renderNoticeBoard = () => {
      if (!hostEl?.isConnected) return;
      const board = getNoticeBoard();
      const btn = hostEl.querySelector('#cp-note-btn');
      if (btn) {
        btn.textContent = board.length ? `Notes ${board.length}` : 'Notes';
        btn.classList.toggle('has', board.length > 0);
      }
      const drawer = hostEl.querySelector('#cp-notice-drawer');
      if (!drawer) return;
      drawer.classList.toggle('hidden', !state.noticeDrawerOpen);
      const sub = hostEl.querySelector('#cp-notice-sub');
      if (sub) sub.textContent = board.length ? `${board.filter((e) => e.pinned).length} pinned · ${board.length} total` : 'shared session memory';
      const list = hostEl.querySelector('#cp-notice-list');
      if (!list) return;
      if (!board.length) {
        list.innerHTML = `<div style="color:var(--text-muted);font-size:10.5px;padding:2px;">Notice Board is empty — decisions, contracts, warnings and bug fixes from you or the AI appear here.</div>`;
        return;
      }
      const sorted = [...board].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.ts - a.ts).slice(0, 40);
      list.innerHTML = sorted
        .map(
          (e) => `<div class="cp-notice-item ${e.pinned ? 'pinned' : ''}" title="${esc(e.source)} · x${e.count || 1}">
            <span class="cp-notice-kind k-${esc(e.type)}">${esc(e.type)}</span>
            <span class="cp-notice-txt">${esc(e.text)}</span>
            <button class="micro-btn" data-npin="${esc(e.id)}" title="${e.pinned ? 'Unpin' : 'Pin'}">${e.pinned ? '★' : '☆'}</button>
          </div>`
        )
        .join('');
      list.querySelectorAll('[data-npin]').forEach((b) => {
        b.onclick = () => pinNotice(b.dataset.npin);
      });
    };

    /* Working Set chips — user-editable Edit-mode scope */
    const renderWorkingSet = () => {
      if (!hostEl?.isConnected) return;
      const btn = hostEl.querySelector('#cp-wset-btn');
      if (btn) {
        const n = state.workingSet.length;
        btn.textContent = `Set${n ? ` ${n}` : ''}`;
        btn.classList.toggle('has', n > 0);
      }
      const row = hostEl.querySelector('#cp-wset-row');
      if (!row) return;
      row.classList.toggle('hidden', !state.workingSetOpen);
      const chips = row.querySelector('#cp-wset-chips');
      if (chips) {
        chips.innerHTML =
          state.workingSet
            .map((p) => `<span class="cp-wset-chip" title="${esc(p)}">${esc(p)}<button class="micro-btn" data-wsrm="${esc(p)}">×</button></span>`)
            .join('') ||
          `<span style="color:var(--text-muted);font-size:10px;">empty — auto-fills in Edit mode from @file mentions, open tabs &amp; 1-hop deps</span>`;
        chips.querySelectorAll('[data-wsrm]').forEach((b) => {
          b.onclick = (e) => {
            e.stopPropagation();
            removeFromWorkingSet(b.dataset.wsrm);
          };
        });
      }
      const add = row.querySelector('#cp-wset-add');
      if (add) {
        const opts = ctx.fs.listPaths().filter((p) => !isSensitivePath(p) && !state.workingSet.includes(p)).slice(0, 200);
        add.innerHTML = `<option value="">+ add file…</option>` + opts.map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join('');
        add.onchange = () => {
          if (add.value) {
            addToWorkingSet([add.value]);
            add.value = '';
          }
        };
      }
    };

    const getActiveDockChanges = () => {
      const list = [];
      for (const m of activeSession().history) {
        if (m.role !== 'assistant' || !m.changes?.length) continue;
        for (const chg of m.changes) {
          if (chg.status === 'pending' || chg.status === 'applied') list.push(chg);
        }
      }
      return list;
    };

    const renderChangesDock = () => {
      const dock = hostEl?.querySelector('#cp-changes-dock');
      if (!dock) return;
      const activeChanges = getActiveDockChanges();
      if (!activeChanges.length) {
        dock.classList.add('hidden');
        dock.innerHTML = '';
        return;
      }

      dock.classList.remove('hidden');
      const pendingCount = activeChanges.filter((c) => c.status === 'pending').length;
      const appliedCount = activeChanges.filter((c) => c.status === 'applied').length;

      dock.innerHTML = `
        <div class="cp-dock-head">
          <span class="cp-dock-title">File Changes (${activeChanges.length})</span>
          <div style="display:flex;gap:4px;">
            ${pendingCount ? `<button class="btn-gold-sm" id="cp-dock-apply-all">Apply All</button>` : ''}
            ${appliedCount ? `<button class="btn-gold-sm" id="cp-dock-keep-all">Keep All</button>` : ''}
            <button class="btn-danger-outline" id="cp-dock-undo-all" style="padding:2px 6px;font-size:10px;">Undo All</button>
          </div>
        </div>
        <div class="cp-dock-list" id="cp-dock-list"></div>
      `;

      const listEl = dock.querySelector('#cp-dock-list');
      for (const chg of activeChanges) {
        const isExpanded = state.expandedDiffIds.has(chg.id);
        const dc = document.createElement('div');
        dc.className = 'cp-diff';
        const acts =
          chg.status === 'pending'
            ? `<button class="btn-gold-sm" data-a="apply">Apply</button><button class="btn-ghost-xs" data-a="reject">Discard</button>`
            : `<button class="btn-gold-sm" data-a="keep" style="padding:2px 7px;font-size:10px;">Keep</button><button class="btn-danger-outline" data-a="undo" style="padding:2px 7px;font-size:10px;">Undo</button>`;

        dc.innerHTML = `
          <div class="cp-diff-bar">
            <button class="micro-btn" data-a="toggle" title="Toggle Diff">${isExpanded ? '▾' : '▸'}</button>
            <button type="button" class="cp-diff-file" aria-label="Open changed file ${esc(chg.path)}">${esc(chg.path)} <span style="color:var(--success)">+${chg.added || 0}</span> <span style="color:var(--danger)">-${chg.removed || 0}</span></button>
            <span style="display:flex;gap:4px;">${acts}</span>
          </div>
          ${isExpanded ? `<div class="cp-diff-lines">${chg.lines.map((d) => `<div class="dl ${d.type}">${esc(d.text)}</div>`).join('')}</div>` : ''}
        `;

        dc.querySelector('[data-a="toggle"]').onclick = () => {
          if (state.expandedDiffIds.has(chg.id)) state.expandedDiffIds.delete(chg.id);
          else state.expandedDiffIds.add(chg.id);
          renderChangesDock();
        };
        dc.querySelector('.cp-diff-file').onclick = async () => {
          if (await ctx.fs.exists(chg.path)) ctx.editor.openFile(chg.path);
        };
        dc.querySelector('[data-a="apply"]')?.addEventListener('click', async () => {
          const snap = [];
          await applyChange(chg, snap, false);
          if (snap.length) activeSession().checkpoints.push({ turnId: chg.turnId, entries: snap, ts: Date.now() });
          updateUiBars();
          renderChangesDock();
        });
        dc.querySelector('[data-a="reject"]')?.addEventListener('click', () => {
          chg.status = 'discarded';
          persist();
          renderChangesDock();
        });
        dc.querySelector('[data-a="keep"]')?.addEventListener('click', () => {
          chg.status = 'kept';
          state.expandedDiffIds.delete(chg.id);
          persist();
          renderChangesDock();
        });
        dc.querySelector('[data-a="undo"]')?.addEventListener('click', async () => {
          await undoChange(chg);
          state.expandedDiffIds.delete(chg.id);
          renderChangesDock();
        });
        listEl.appendChild(dc);
      }

      dock.querySelector('#cp-dock-apply-all')?.addEventListener('click', async () => {
        const snap = [];
        for (const chg of activeChanges.filter((c) => c.status === 'pending')) {
          await applyChange(chg, snap, false);
        }
        if (snap.length) activeSession().checkpoints.push({ turnId: `batch_${Date.now()}`, entries: snap, ts: Date.now() });
        updateUiBars();
        renderChangesDock();
      });

      dock.querySelector('#cp-dock-keep-all')?.addEventListener('click', () => {
        for (const chg of activeChanges.filter((c) => c.status === 'applied')) {
          chg.status = 'kept';
          state.expandedDiffIds.delete(chg.id);
        }
        persist();
        renderChangesDock();
        ctx.ui.toast('Kept all file changes', 'gold');
      });

      dock.querySelector('#cp-dock-undo-all')?.addEventListener('click', async () => {
        for (const chg of [...activeChanges].reverse()) {
          if (chg.status === 'applied') await undoChange(chg);
          else chg.status = 'discarded';
          state.expandedDiffIds.delete(chg.id);
        }
        persist();
        renderChangesDock();
      });
    };

    const renderMessages = () => {
      const stream = hostEl?.querySelector('#cp-stream');
      if (!stream) return;
      const wasAtBottom = stream.scrollHeight - stream.scrollTop - stream.clientHeight < 48;
      const previousScrollTop = stream.scrollTop;
      const sess = activeSession();
      if (!sess.history.length) {
        stream.innerHTML = `<div class="empty-hint" style="margin-top:20px;">
          <b style="color:var(--gold);">Aurelia Copilot v11.1.0</b><br>
          Capability-routed AI pool • Notice Board • Native tool calling • Delta context.<br>
          Modes: Agent · Plan · Edit (Working Set) · Ask. Inline: Ctrl+K · Alt+\\ · NES.<br><br>
          <span style="font-family:var(--font-mono);font-size:10.5px;">Ctrl+K Inline Edit • Alt+\\ Ghost • Alt+Enter Queue • @workspace @errors @file:</span>
        </div>`;
        return;
      }

      stream.innerHTML = '';
      for (const m of sess.history) {
        const el = document.createElement('div');
        el.className = `cp-bubble ${m.role}`;

        if (m.role === 'user') {
          el.innerHTML = `
            <div style="white-space:pre-wrap;word-break:break-word;">${esc(m.text)}</div>
            ${m.images?.length ? `<div style="font-size:10px;color:var(--gold);">🖼 ${m.images.map(esc).join(', ')}</div>` : ''}
            <div class="cp-user-bar">
              ${m.turnId ? `<button class="btn-ghost-xs" data-cp-restore="${esc(m.turnId)}" title="Restore files &amp; chat to this checkpoint">↺ Restore</button>` : ''}
            </div>
          `;
          el.querySelector('[data-cp-restore]')?.addEventListener('click', () => restoreToCheckpoint(m.turnId));
          stream.appendChild(el);
          continue;
        }

        const isWorking = state.busy && m === sess.history[sess.history.length - 1];
        if (isWorking) {
          const w = document.createElement('div');
          w.className = 'cp-working';
          w.innerHTML = `${SPIN_SVG}<span>${esc(state.liveStatus || 'Working…')}</span>`;
          el.appendChild(w);
        }

        if (m.tasks?.length || m.refs?.length || m.notes?.length || m.blueprint) {
          const details = document.createElement('details');
          details.className = 'cp-refs';
          if (isWorking && m.tasks?.length) details.open = true;
          const doneN = (m.tasks || []).filter((t) => t.status === 'done' && hasCopilotTaskVerificationEvidence(t)).length;
          const label = m.tasks?.length
            ? `Task Board (${doneN}/${m.tasks.length} verified) · ${m.refs?.length || 0} refs`
            : `Used ${m.refs?.length || m.notes?.length || 1} reference(s)`;

          const taskHtml = (m.tasks || [])
            .map((t) => {
              const verified = hasCopilotTaskVerificationEvidence(t);
              const icon =
                t.status === 'done'
                  ? verified ? '✓' : '!'
                  : t.status === 'running'
                  ? '⟳'
                  : t.status === 'verifying'
                  ? '⌛'
                  : t.status === 'failed'
                  ? '✗'
                  : t.status === 'blocked'
                  ? '⊘'
                  : '○';
              const cls =
                t.status === 'done'
                  ? verified ? 'cp-task-done' : 'cp-task-fail'
                  : t.status === 'running'
                  ? 'cp-task-run'
                  : t.status === 'verifying'
                  ? 'cp-task-verify'
                  : t.status === 'failed'
                  ? 'cp-task-fail'
                  : t.status === 'blocked'
                  ? 'cp-task-block'
                  : '';
              const attemptLabel = t.attempts ? ` · ${esc(t.attempts)}/${TASK_MAX_ATTEMPTS} attempts` : '';
              const taskNote = t.note
                ? `<div style="opacity:.72;font-size:10px;margin:2px 0 5px 18px;white-space:pre-wrap;overflow-wrap:anywhere;">${esc(t.note)}</div>`
                : '';
              const stageLabel = t.stage ? `/${esc(t.stage)}` : '';
              const priorityLabel = t.priority === undefined ? '' : ` · P${esc(t.priority)}`;
              const reviewLabel = t.reviewGate ? ' · review gate' : '';
              const statusLabel = t.status === 'done'
                ? verified ? 'verified' : 'completion evidence missing'
                : String(t.status || 'pending');
              const evidence = verified
                ? `<div style="opacity:.62;font-size:9px;margin:0 0 4px 18px;">Verified: ${esc((t.verification.checks || []).join(', ') || 'task checks')}</div>`
                : t.status === 'done' ? '<div style="opacity:.8;font-size:9px;margin:0 0 4px 18px;">Completion evidence missing</div>' : '';
              return `<div class="${cls}"><span role="img" aria-label="Task status: ${esc(statusLabel)}">${icon}</span> [${esc(t.phase)}${stageLabel}${priorityLabel}] ${esc(t.title)}${reviewLabel}${attemptLabel}</div>${taskNote}${evidence}`;
            })
            .join('');

          details.innerHTML = `
            <summary>${esc(label)}</summary>
            <div class="cp-refs-list">
              ${taskHtml}
              ${m.blueprint ? `<div style="color:var(--gold);margin-top:4px;white-space:pre-wrap;">BLUEPRINT:\n${esc(m.blueprint)}</div>` : ''}
              ${(m.refs || []).map((r) => `<div>• ${esc(r)}</div>`).join('')}
              ${m.notes?.length ? `<div style="opacity:0.7;white-space:pre-wrap;margin-top:3px;">${esc(m.notes.join('\n'))}</div>` : ''}
            </div>
          `;
          el.appendChild(details);
        }

        if (m.critiques?.length) {
          for (const cr of m.critiques) {
            const cBox = document.createElement('div');
            cBox.className = 'cp-critique';
            cBox.innerHTML = `<div class="cp-critique-hdr">Reviewer (${esc(cr.model)}) — ${esc(cr.task)}</div><div style="white-space:pre-wrap;">${esc(cr.text)}</div>`;
            el.appendChild(cBox);
          }
        }

        let blocks = [];
        if (m.text) {
          const fmt = formatMarkdown(m.text);
          blocks = fmt.blocks;
          const txt = document.createElement('div');
          txt.style.wordBreak = 'break-word';
          txt.innerHTML = fmt.html;
          txt.querySelectorAll('[data-cp-c]').forEach((b) => {
            b.type = 'button';
            b.setAttribute('aria-label', `Copy ${blocks[Number(b.dataset.cpC)]?.lang || 'code'} block`);
            b.onclick = () => copyToClipboard(blocks[Number(b.dataset.cpC)]?.code || '', 'Code');
          });
          txt.querySelectorAll('[data-cp-i]').forEach((b) => {
            b.type = 'button';
            b.setAttribute('aria-label', `Insert ${blocks[Number(b.dataset.cpI)]?.lang || 'code'} block into active file`);
            b.onclick = () => {
              if (!ctx.state.getActiveFile()) return ctx.ui.toast('Open a file before inserting code.', 'error');
              ctx.editor.insertText(blocks[Number(b.dataset.cpI)]?.code || '');
            };
          });
          el.appendChild(txt);
        }

        if (m.planGoal && m.tasks?.length && !isWorking) {
          const pBtn = document.createElement('button');
          pBtn.className = 'btn-gold-sm';
          pBtn.style.alignSelf = 'flex-start';
          pBtn.textContent = '▶ Start Implementation';
          pBtn.onclick = () => {
            state.mode = 'agent';
            const mSel = hostEl?.querySelector('#cp-mode');
            if (mSel) mSel.value = 'agent';
            persist();
            runTurn(m.planGoal, { forceMode: 'agent', presetTasks: m.tasks, presetBlueprint: m.blueprint });
          };
          el.appendChild(pBtn);
        }

        if (m.changes?.length) {
          const uniquePaths = [...new Set(m.changes.map((c) => c.path))];
          const pills = document.createElement('div');
          pills.className = 'cp-msg-files';
          pills.innerHTML = uniquePaths.map((p) => `<button type="button" class="cp-msg-file-pill" data-open="${esc(p)}" aria-label="Open file ${esc(p)}">${esc(p)}</button>`).join('');
          pills.querySelectorAll('[data-open]').forEach((sp) => {
            sp.onclick = async () => {
              try {
                if (await ctx.fs.exists(sp.dataset.open)) ctx.editor.openFile(sp.dataset.open);
                else ctx.ui.toast(`File not found: ${sp.dataset.open}`, 'error');
              } catch (e) {
                ctx.ui.toast(`Could not open file: ${e.message}`, 'error');
              }
            };
          });
          el.appendChild(pills);
        }

        stream.appendChild(el);
      }
      stream.scrollTop = wasAtBottom ? stream.scrollHeight : Math.min(previousScrollTop, Math.max(0, stream.scrollHeight - stream.clientHeight));
    };

    const refreshSessionSelect = () => {
      const sel = hostEl?.querySelector('#cp-session-sel');
      if (!sel) return;
      sel.innerHTML = state.sessions
        .map((s) => `<option value="${esc(s.id)}" ${s.id === state.activeSessionId ? 'selected' : ''}>${esc(s.title)}</option>`)
        .join('');
    };

    /* ======================================================================
       13. Integrated Full-Telemetry Debugger Console
       ====================================================================== */
    const getFilteredDbgLogs = () => {
      const f = state.dbg.filters;
      const q = f.search.trim().toLowerCase();

      let list = state.dbg.logs.filter((l) => {
        if (f.kind === 'errors' && l.level !== 'error') return false;
        if (f.kind === 'ratelimit' && l.kind !== 'ratelimit') return false;
        if (f.kind === 'api' && l.kind !== 'api' && l.level !== 'error' && l.kind !== 'ratelimit') return false;
        if (f.kind === 'files' && l.kind !== 'file') return false;
        if (f.kind === 'notice' && l.kind !== 'notice') return false;
        if (f.service !== 'all' && l.service !== f.service) return false;
        if (f.keyId !== 'all' && l.keyId !== f.keyId) return false;
        if (f.model !== 'all' && l.model !== f.model) return false;
        if (f.role !== 'all' && l.role !== f.role) return false;
        if (q) {
          const hay = `${l.service} ${l.keyLabel} ${l.model} ${l.role} ${l.protocol} ${l.status} ${l.summary} ${l.requestPreview} ${l.responsePreview}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      const levelRank = { error: 0, warn: 1, ok: 2 };
      if (f.sort === 'oldest') list = [...list].sort((a, b) => a.ts - b.ts);
      else if (f.sort === 'slowest') list = [...list].sort((a, b) => (b.durationMs || 0) - (a.durationMs || 0));
      else if (f.sort === 'fastest') list = [...list].sort((a, b) => (a.durationMs || 0) - (b.durationMs || 0));
      else if (f.sort === 'tokens') list = [...list].sort((a, b) => (b.totalTokens || 0) - (a.totalTokens || 0));
      else if (f.sort === 'errors') list = [...list].sort((a, b) => (levelRank[a.level] ?? 9) - (levelRank[b.level] ?? 9) || b.ts - a.ts);
      else list = [...list].sort((a, b) => b.ts - a.ts);

      return list;
    };

    const getActiveCooldowns = () => {
      const now = Date.now();
      return Object.entries(state.cooldowns)
        .filter(([, exp]) => exp > now)
        .map(([k, exp]) => {
          const [svc, mod, rawKey] = k.split('::');
          const kb = getKeyBadge(rawKey || '', svc);
          return { svc, mod, keyLabel: kb.shortLabel, keyId: kb.keyId, secsLeft: Math.ceil((exp - now) / 1000) };
        });
    };

    const closeFullDebugger = (openChat = false) => {
      dbgOverlayEl = null;
      ctx.editor.setOverlay(null);
      if (openChat) rightPanel.open();
      ctx.dom.codeEditor.focus();
    };

    const renderFullDebuggerContent = () => {
      if (!dbgOverlayEl?.isConnected) return;
      const activeCooldowns = getActiveCooldowns();
      const errCount = state.dbg.logs.filter((l) => l.level === 'error').length;
      const rlCount = state.dbg.logs.filter((l) => l.kind === 'ratelimit').length;
      const activeCallsArr = [...state.dbg.activeCalls.values()];
      const totalTokens = state.dbg.logs.reduce((s, l) => s + (l.totalTokens || 0), 0);
      const totalCost = state.dbg.logs.reduce((s, l) => s + (l.costUsd || 0), 0);

      const statsEl = dbgOverlayEl.querySelector('#dbg-stats');
      if (statsEl) {
        statsEl.innerHTML = `
          <div class="dbg-stat"><div class="dbg-stat-lbl">Active Calls</div><div class="dbg-stat-val" style="color:var(--gold)">${activeCallsArr.length}</div></div>
          <div class="dbg-stat"><div class="dbg-stat-lbl">Tracked Keys</div><div class="dbg-stat-val">${Object.keys(state.dbg.keyStats).length}</div></div>
          <div class="dbg-stat"><div class="dbg-stat-lbl">Cooling Down</div><div class="dbg-stat-val" style="color:var(--gold-bright)">${activeCooldowns.length}</div></div>
          <div class="dbg-stat"><div class="dbg-stat-lbl">Total Tokens</div><div class="dbg-stat-val">${totalTokens.toLocaleString()}</div></div>
          <div class="dbg-stat"><div class="dbg-stat-lbl">Saved Tokens (Δ)</div><div class="dbg-stat-val" style="color:var(--success)">${(state.dbg.stats?.savedTokens || 0).toLocaleString()}</div></div>
          <div class="dbg-stat"><div class="dbg-stat-lbl">Tool Turns</div><div class="dbg-stat-val">${state.dbg.stats?.toolTurns || 0}</div></div>
          <div class="dbg-stat"><div class="dbg-stat-lbl">Notices Posted</div><div class="dbg-stat-val">${state.dbg.stats?.noticePosts || 0}</div></div>
          <div class="dbg-stat"><div class="dbg-stat-lbl">Est. Cost</div><div class="dbg-stat-val">$${totalCost.toFixed(4)}</div></div>
          <div class="dbg-stat"><div class="dbg-stat-lbl">Errors / 429s</div><div class="dbg-stat-val" style="color:${errCount ? 'var(--danger)' : 'var(--success)'}">${errCount} / ${rlCount}</div></div>
        `;
      }

      const pauseBtn = dbgOverlayEl.querySelector('#dbg-pause');
      if (pauseBtn) pauseBtn.textContent = state.dbg.paused ? 'Resume' : 'Pause';

      dbgOverlayEl.querySelectorAll('.dbg-tab').forEach((t) => {
        t.classList.toggle('active', t.dataset.v === state.dbg.view);
        if (t.dataset.v === 'errors') t.textContent = `Errors & 429s (${errCount + rlCount})`;
        else if (t.dataset.v === 'log') t.textContent = `Full Event Log (${state.dbg.logs.length})`;
      });

      const body = dbgOverlayEl.querySelector('#dbg-body');
      if (!body) return;
      const prevWrap = body.querySelector('.dbg-table-wrap');
      const prevScroll = prevWrap ? prevWrap.scrollTop : 0;

      if (state.dbg.view === 'matrix') {
        const keyRows = Object.values(state.dbg.keyStats).sort((a, b) => b.calls - a.calls);
        body.innerHTML = `
          ${
            activeCallsArr.length
              ? `<div class="dbg-toolbar" style="border-color:var(--border-gold);">
                  <span style="color:var(--gold);font-weight:600;font-size:11px;">RUNNING IN PARALLEL (${activeCallsArr.length}):</span>
                  ${activeCallsArr
                    .map((c) => `<span class="dbg-pill dbg-warn">${esc(c.shortLabel)} • ${esc(c.service)}/${esc(c.model)} [${esc(c.role)}] ${((Date.now() - c.startedAt) / 1000).toFixed(1)}s</span>`)
                    .join('')}
                </div>`
              : ''
          }
          <div class="dbg-table-wrap">
            <table class="dbg-table">
              <thead><tr><th>Key</th><th>Service</th><th>Live Status</th><th>Last Model</th><th>Last Role</th><th>Calls</th><th>OK</th><th>429s</th><th>Errors</th><th>Tokens</th><th>Cost</th><th>Avg ms</th></tr></thead>
              <tbody>
                ${
                  keyRows.length
                    ? keyRows
                        .map((k) => {
                          const active = activeCallsArr.find((a) => a.keyId === k.keyId);
                          const cooling = activeCooldowns.find((c) => c.keyId === k.keyId);
                          const statusText = active ? `CALLING (${active.role})` : cooling ? `COOLING (${cooling.secsLeft}s)` : k.lastStatus;
                          const cls = active ? 'dbg-warn' : cooling || k.lastStatus.includes('429') ? 'dbg-warn' : k.lastStatus.includes('ERR') || k.lastStatus === 'NETWORK' ? 'dbg-err' : k.ok > 0 ? 'dbg-ok' : 'dbg-muted';
                          const avg = k.calls ? Math.round(k.totalMs / k.calls) : 0;
                          return `<tr class="clickable" data-jump-key="${esc(k.keyId)}">
                            <td style="color:var(--gold-bright)">${esc(k.shortLabel)}</td>
                            <td>${esc(k.service)}</td>
                            <td><span class="dbg-pill ${cls}">${esc(statusText)}</span></td>
                            <td>${esc(k.lastModel)}</td>
                            <td>${esc(k.lastRole)}</td>
                            <td>${k.calls}</td>
                            <td style="color:var(--success)">${k.ok}</td>
                            <td style="color:var(--gold)">${k.rateLimits}</td>
                            <td style="color:${k.errors ? 'var(--danger)' : 'var(--text-muted)'}">${k.errors}</td>
                            <td>${(k.totalTokens || 0).toLocaleString()}</td>
                            <td>$${(k.totalCost || 0).toFixed(4)}</td>
                            <td>${avg}ms</td>
                          </tr>`;
                        })
                        .join('')
                    : `<tr><td colspan="12" style="text-align:center;color:var(--text-muted);padding:18px;">No API calls recorded yet.</td></tr>`
                }
              </tbody>
            </table>
          </div>
        `;
        body.querySelectorAll('[data-jump-key]').forEach((row) => {
          const jumpToKey = () => {
            state.dbg.filters.keyId = row.dataset.jumpKey;
            state.dbg.filters.kind = 'all';
            state.dbg.view = 'log';
            renderFullDebuggerContent();
          };
          row.tabIndex = 0;
          row.setAttribute('aria-label', `Show debugger events for ${row.cells[0]?.textContent || 'API key'}`);
          row.onclick = jumpToKey;
          row.onkeydown = (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              jumpToKey();
            }
          };
        });
      } else if (state.dbg.view === 'log' || state.dbg.view === 'errors') {
        const services = [...new Set(state.dbg.logs.map((l) => l.service).filter(Boolean))].sort();
        const keys = [...new Map(state.dbg.logs.map((l) => [l.keyId, l.keyLabel])).entries()];
        const models = [...new Set(state.dbg.logs.map((l) => l.model).filter(Boolean))].sort();
        const roles = [...new Set(state.dbg.logs.map((l) => l.role).filter(Boolean))].sort();

        let filtered = getFilteredDbgLogs();
        if (state.dbg.view === 'errors') filtered = filtered.filter((l) => l.level === 'error' || l.kind === 'ratelimit');
        const selected = filtered.find((l) => l.id === state.dbg.selectedLogId) || null;

        const renderRows = (items) => {
          if (!items.length) return `<tr><td colspan="11" style="text-align:center;color:var(--text-muted);padding:18px;">No matching events.</td></tr>`;
          const rowHtml = (l) => {
            const cls = l.level === 'error' ? 'dbg-err' : l.level === 'warn' ? 'dbg-warn' : 'dbg-ok';
            const t = new Date(l.ts).toLocaleTimeString([], { hour12: false });
            const tokStr = l.totalTokens ? `${l.tokensEstimated ? '~' : ''}${l.totalTokens} (${l.promptTokens}/${l.completionTokens})` : '—';
            return `<tr class="clickable ${l.id === state.dbg.selectedLogId ? 'selected' : ''}" data-log-id="${esc(l.id)}">
              <td>${t}</td>
              <td><span class="dbg-pill ${cls}">${esc(l.status)}</span></td>
              <td style="color:var(--gold)">${esc(l.keyLabel)}</td>
              <td>${esc(l.service)}</td>
              <td>${esc(l.model)}</td>
              <td>${esc(l.role)}</td>
              <td>${esc(l.protocol || '—')}</td>
              <td>${tokStr}</td>
              <td>${l.costUsd ? `$${l.costUsd.toFixed(5)}` : '—'}</td>
              <td>${l.durationMs ? `${l.durationMs}ms` : '—'}</td>
              <td title="${esc(l.summary)}">${esc(l.summary)}</td>
            </tr>`;
          };
          if (state.dbg.filters.groupBy === 'none') return items.map(rowHtml).join('');
          const groups = new Map();
          for (const l of items) {
            const gk = state.dbg.filters.groupBy === 'key' ? l.keyLabel : state.dbg.filters.groupBy === 'service' ? l.service : l.model;
            if (!groups.has(gk)) groups.set(gk, []);
            groups.get(gk).push(l);
          }
          return [...groups.entries()]
            .map(([gName, gItems]) => `<tr class="dbg-group-row"><td colspan="11">${esc(gName)} (${gItems.length})</td></tr>${gItems.map(rowHtml).join('')}`)
            .join('');
        };

        body.innerHTML = `
          <div class="dbg-toolbar">
            ${
              state.dbg.view === 'log'
                ? `                <select class="dbg-sel" id="f-kind" aria-label="Filter by event type">
                    <option value="all" ${state.dbg.filters.kind === 'all' ? 'selected' : ''}>All Events</option>
                    <option value="errors" ${state.dbg.filters.kind === 'errors' ? 'selected' : ''}>Errors Only</option>
                    <option value="ratelimit" ${state.dbg.filters.kind === 'ratelimit' ? 'selected' : ''}>429 &amp; Cooldowns</option>
                    <option value="api" ${state.dbg.filters.kind === 'api' ? 'selected' : ''}>API Calls</option>
                    <option value="files" ${state.dbg.filters.kind === 'files' ? 'selected' : ''}>File Edits</option>
                    <option value="notice" ${state.dbg.filters.kind === 'notice' ? 'selected' : ''}>Notice Board</option>
                  </select>`
                : ''
            }
            <select class="dbg-sel" id="f-svc" aria-label="Filter by service"><option value="all">All Services</option>${services.map((s) => `<option value="${esc(s)}" ${state.dbg.filters.service === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
            <select class="dbg-sel" id="f-key" aria-label="Filter by API key"><option value="all">All Keys</option>${keys.map(([id, lbl]) => `<option value="${esc(id)}" ${state.dbg.filters.keyId === id ? 'selected' : ''}>${esc(lbl)}</option>`).join('')}</select>
            <select class="dbg-sel" id="f-mod" aria-label="Filter by model"><option value="all">All Models</option>${models.map((m) => `<option value="${esc(m)}" ${state.dbg.filters.model === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select>
            <select class="dbg-sel" id="f-role" aria-label="Filter by AI role"><option value="all">All Roles</option>${roles.map((r) => `<option value="${esc(r)}" ${state.dbg.filters.role === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select>
            <select class="dbg-sel" id="f-group" aria-label="Group debugger events">
              <option value="none" ${state.dbg.filters.groupBy === 'none' ? 'selected' : ''}>Group: None</option>
              <option value="key" ${state.dbg.filters.groupBy === 'key' ? 'selected' : ''}>Group: By Key</option>
              <option value="service" ${state.dbg.filters.groupBy === 'service' ? 'selected' : ''}>Group: By Service</option>
              <option value="model" ${state.dbg.filters.groupBy === 'model' ? 'selected' : ''}>Group: By Model</option>
            </select>
            <select class="dbg-sel" id="f-sort" aria-label="Sort debugger events">
              <option value="newest" ${state.dbg.filters.sort === 'newest' ? 'selected' : ''}>Sort: Newest</option>
              <option value="oldest" ${state.dbg.filters.sort === 'oldest' ? 'selected' : ''}>Sort: Oldest</option>
              <option value="errors" ${state.dbg.filters.sort === 'errors' ? 'selected' : ''}>Sort: Errors First</option>
              <option value="slowest" ${state.dbg.filters.sort === 'slowest' ? 'selected' : ''}>Sort: Slowest</option>
              <option value="fastest" ${state.dbg.filters.sort === 'fastest' ? 'selected' : ''}>Sort: Fastest</option>
              <option value="tokens" ${state.dbg.filters.sort === 'tokens' ? 'selected' : ''}>Sort: Most Tokens</option>
            </select>
            <input type="text" class="thin-input" id="f-search" aria-label="Filter debugger events" style="width:145px;" placeholder="Filter text…" value="${esc(state.dbg.filters.search)}" />
            <button class="btn-ghost-xs" id="f-reset" type="button">Reset</button>
          </div>
          <div class="dbg-split">
            <div class="dbg-table-wrap">
              <table class="dbg-table">
                <thead><tr><th>Time</th><th>Status</th><th>Key</th><th>Service</th><th>Model</th><th>Role</th><th>Proto</th><th>Tokens (In/Out)</th><th>Cost</th><th>Dur</th><th>Summary</th></tr></thead>
                <tbody>${renderRows(filtered)}</tbody>
              </table>
            </div>
            ${
              selected
                ? `<div class="dbg-detail">
                    <div style="display:flex;justify-content:space-between;align-items:center;">
                      <b style="color:var(--gold);">${esc(selected.keyLabel)} • ${esc(selected.status)}</b>
                      <button class="micro-btn" id="dbg-close-det">×</button>
                    </div>
                    <div style="font-family:var(--font-mono);font-size:10px;color:var(--text-dim);">
                      ${esc(selected.service)} / ${esc(selected.model)} • ${esc(selected.role)}${selected.tier ? ` • tier: ${esc(selected.tier)}` : ''} • ${selected.durationMs}ms • ${selected.totalTokens} tok
                    </div>
                    ${selected.endpoint ? `<div style="font-family:var(--font-mono);font-size:9.5px;color:var(--text-muted);word-break:break-all;">${esc(selected.endpoint)}</div>` : ''}
                    ${selected.curlCommand ? `<button class="btn-ghost-xs" id="dbg-copy-curl" style="align-self:flex-start;">Copy cURL</button>` : ''}
                    <div class="field-label">Request / Context</div>
                    <pre class="dbg-pre">${esc(selected.requestPreview || '—')}</pre>
                    <div class="field-label">Response / Error</div>
                    <pre class="dbg-pre">${esc(selected.responsePreview || selected.summary || '—')}</pre>
                  </div>`
                : ''
            }
          </div>
        `;

        const bindSel = (id, key) => {
          const el = body.querySelector(id);
          if (el) {
            el.onchange = () => {
              state.dbg.filters[key] = el.value;
              renderFullDebuggerContent();
            };
          }
        };
        bindSel('#f-kind', 'kind');
        bindSel('#f-svc', 'service');
        bindSel('#f-key', 'keyId');
        bindSel('#f-mod', 'model');
        bindSel('#f-role', 'role');
        bindSel('#f-group', 'groupBy');
        bindSel('#f-sort', 'sort');

        const sInp = body.querySelector('#f-search');
        if (sInp) {
          sInp.oninput = () => {
            state.dbg.filters.search = sInp.value;
            renderFullDebuggerContent();
            const again = dbgOverlayEl?.querySelector('#f-search');
            if (again) {
              again.focus();
              again.setSelectionRange(again.value.length, again.value.length);
            }
          };
        }
        body.querySelector('#f-reset').onclick = () => {
          state.dbg.filters = { kind: 'all', service: 'all', keyId: 'all', model: 'all', role: 'all', search: '', sort: 'newest', groupBy: 'none' };
          renderFullDebuggerContent();
        };
        body.querySelectorAll('[data-log-id]').forEach((row) => {
          const selectLog = () => {
            state.dbg.selectedLogId = row.dataset.logId;
            renderFullDebuggerContent();
          };
          row.tabIndex = 0;
          row.setAttribute('aria-label', `Show debugger details for ${row.cells[1]?.textContent || 'event'}: ${row.cells[10]?.textContent || ''}`);
          row.onclick = selectLog;
          row.onkeydown = (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              selectLog();
            }
          };
        });
        body.querySelector('#dbg-copy-curl')?.addEventListener('click', () => selected?.curlCommand && copyToClipboard(selected.curlCommand, 'Redacted cURL'));
        body.querySelector('#dbg-close-det')?.addEventListener('click', () => {
          state.dbg.selectedLogId = null;
          renderFullDebuggerContent();
        });
      } else {
        const latestAssistant = [...activeSession().history].reverse().find((m) => m.role === 'assistant');
        const tasks = latestAssistant?.tasks || [];
        const changes = latestAssistant?.changes || [];
        body.innerHTML = `
          <div class="dbg-split">
            <div class="dbg-table-wrap">
              <table class="dbg-table">
                <thead><tr><th>ID</th><th>Phase</th><th>Status</th><th>Attempts / Last reason</th><th>Task</th><th>Target Files</th></tr></thead>
                <tbody>
                  ${
                    tasks.length
                      ? tasks.map((t) => {
                          const cls = t.status === 'done' ? 'dbg-ok' : t.status === 'running' ? 'dbg-warn' : t.status === 'failed' ? 'dbg-err' : 'dbg-muted';
                          const attempts = `${esc(t.attempts || 0)}/${TASK_MAX_ATTEMPTS}`;
                          return `<tr><td>${esc(t.id)}</td><td>${esc(t.phase)}</td><td><span class="dbg-pill ${cls}">${esc(t.status.toUpperCase())}</span></td><td>${attempts}${t.note ? `<div style="font-size:10px;opacity:.75;white-space:pre-wrap;">${esc(t.note)}</div>` : ''}</td><td>${esc(t.title)}</td><td>${esc((t.files || []).join(', '))}</td></tr>`;
                        }).join('')
                      : `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:18px;">No Board tasks in latest turn.</td></tr>`
                  }
                </tbody>
              </table>
            </div>
            <div class="dbg-table-wrap">
              <table class="dbg-table">
                <thead><tr><th>Action</th><th>File Path</th><th>Status</th><th>Diff</th></tr></thead>
                <tbody>
                  ${
                    changes.length
                      ? changes.map((c) => `<tr><td>${esc(c.type)}</td><td style="color:var(--gold)">${esc(c.path)}</td><td>${esc(c.status)}</td><td>+${c.added || 0} / -${c.removed || 0}</td></tr>`).join('')
                      : `<tr><td colspan="4" style="text-align:center;color:var(--text-muted);padding:18px;">No file edits in latest turn.</td></tr>`
                  }
                </tbody>
              </table>
            </div>
          </div>
        `;
      }

      const nextWrap = body.querySelector('.dbg-table-wrap');
      if (nextWrap && prevScroll) nextWrap.scrollTop = prevScroll;
    };

    const mountFullDebugger = () => {
      ctx.editor.setOverlay((el) => {
        dbgOverlayEl = el;
        el.innerHTML = `
          <div class="dbg-wrap">
            <div class="dbg-head">
              <div class="dbg-title">
                <span>COPILOT DEBUGGER</span>
                <span class="dbg-pill dbg-muted">FULL TELEMETRY</span>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button class="btn-ghost-sm" id="dbg-pause">Pause</button>
                <button class="btn-ghost-sm" id="dbg-exp-csv">Export CSV</button>
                <button class="btn-ghost-sm" id="dbg-exp-json">Export JSON</button>
                <button class="btn-ghost-sm" id="dbg-exp-err">Export Errors</button>
                <button class="btn-danger-outline" id="dbg-clear">Clear Logs</button>
                <button class="btn-ghost-sm" id="dbg-back-chat">← Back to Chat</button>
                <button class="btn-gold-sm" id="dbg-close">← Back to Code</button>
              </div>
            </div>
            <div class="dbg-stats" id="dbg-stats"></div>
            <div class="dbg-tabs">
              <button class="dbg-tab" data-v="matrix">Keys &amp; Live Activity</button>
              <button class="dbg-tab" data-v="log">Full Event Log</button>
              <button class="dbg-tab" data-v="errors">Errors &amp; 429s</button>
              <button class="dbg-tab" data-v="tasks">Tasks &amp; File Edits</button>
            </div>
            <div id="dbg-body" style="flex:1;min-height:0;display:flex;flex-direction:column;gap:8px;overflow:hidden;"></div>
          </div>
        `;

        el.querySelectorAll('.dbg-tab').forEach((t) => {
          t.onclick = () => {
            state.dbg.view = t.dataset.v;
            renderFullDebuggerContent();
          };
        });
        el.querySelector('#dbg-pause').onclick = () => {
          state.dbg.paused = !state.dbg.paused;
          renderFullDebuggerContent();
        };
        el.querySelector('#dbg-clear').onclick = () => {
          state.dbg.logs = [];
          state.dbg.keyStats = {};
          state.dbg.selectedLogId = null;
          persist();
          renderFullDebuggerContent();
          renderRightDebugTab();
        };
        el.querySelector('#dbg-exp-csv').onclick = () => {
          const cols = ['ts', 'status', 'keyLabel', 'service', 'model', 'role', 'protocol', 'promptTokens', 'completionTokens', 'totalTokens', 'costUsd', 'durationMs', 'summary'];
          const csvEsc = (v) => `"${String(v ?? '').replaceAll('"', '""')}"`;
          const lines = [cols.join(','), ...state.dbg.logs.map((l) => cols.map((c) => csvEsc(c === 'ts' ? new Date(l.ts).toISOString() : l[c])).join(','))];
          const u = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
          const a = document.createElement('a');
          a.href = u;
          a.download = `copilot-debug-${new Date().toISOString().slice(0, 10)}.csv`;
          a.click();
          URL.revokeObjectURL(u);
        };
        el.querySelector('#dbg-exp-json').onclick = () => {
          const u = URL.createObjectURL(new Blob([JSON.stringify({ logs: state.dbg.logs, keyStats: state.dbg.keyStats }, null, 2)], { type: 'application/json' }));
          const a = document.createElement('a');
          a.href = u;
          a.download = `copilot-debug-${new Date().toISOString().slice(0, 10)}.json`;
          a.click();
          URL.revokeObjectURL(u);
        };
        el.querySelector('#dbg-exp-err').onclick = () => {
          const errs = state.dbg.logs
            .filter((l) => l.level === 'error' || l.kind === 'ratelimit')
            .map((l) => `[${new Date(l.ts).toISOString()}] [${l.status}] ${l.keyLabel} | ${l.service}/${l.model} (${l.role})\n${l.summary}\n${l.responsePreview}\n---`)
            .join('\n');
          const u = URL.createObjectURL(new Blob([errs || 'No errors recorded.'], { type: 'text/plain' }));
          const a = document.createElement('a');
          a.href = u;
          a.download = `copilot-errors-${new Date().toISOString().slice(0, 10)}.txt`;
          a.click();
          URL.revokeObjectURL(u);
        };
        el.querySelector('#dbg-back-chat').onclick = () => closeFullDebugger(true);
        el.querySelector('#dbg-close').onclick = () => closeFullDebugger(false);

        renderFullDebuggerContent();
      });
    };

    const toggleFullDebugger = () => {
      if (dbgOverlayEl?.isConnected) closeFullDebugger(false);
      else mountFullDebugger();
    };

    const renderRightDebugTab = () => {
      if (!rightDebugHost?.isConnected) return;
      const activeCooldowns = getActiveCooldowns();
      const activeArr = [...state.dbg.activeCalls.values()];
      const errCount = state.dbg.logs.filter((l) => l.level === 'error').length;
      const recent = state.dbg.logs.slice(0, 25);

      rightDebugHost.innerHTML = `
        <div class="dbg-mini">
          <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--border);padding-bottom:6px;">
            <span style="font-size:11px;font-weight:600;color:var(--gold);letter-spacing:0.06em;">COPILOT DEBUG</span>
            <div style="display:flex;gap:4px;">
              <button class="btn-ghost-xs" id="dbg-mini-chat">← Chat</button>
              <button class="btn-gold-sm" id="dbg-open-full">Full Console</button>
            </div>
          </div>
          <div style="display:flex;gap:8px;font-size:10.5px;font-family:var(--font-mono);color:var(--text-dim);">
            <span>Active: <b style="color:var(--gold)">${activeArr.length}</b></span>
            <span>Cool: <b style="color:var(--gold-bright)">${activeCooldowns.length}</b></span>
            <span>Errors: <b style="color:${errCount ? 'var(--danger)' : 'var(--success)'}">${errCount}</b></span>
          </div>
          <div style="display:flex;gap:4px;">
            <button class="btn-ghost-xs" id="dbg-mini-all">Full Log</button>
            <button class="btn-ghost-xs" id="dbg-mini-err">Errors Only</button>
            <button class="btn-ghost-xs" id="dbg-mini-keys">Key Matrix</button>
          </div>
          <div style="flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:4px;">
            ${
              activeArr.length
                ? activeArr.map((a) => `<div class="plugin-card active" style="padding:5px 7px;"><div style="font-size:10.5px;color:var(--gold-bright);">${esc(a.shortLabel)} • ${esc(a.role)}${a.tier ? ` <span style="color:var(--text-muted);">[${esc(a.tier)}]</span>` : ''}</div><div class="plugin-card-meta">${esc(a.service)}/${esc(a.model)}</div></div>`).join('')
                : ''
            }
            ${
              recent.length
                ? recent.map((l) => {
                    const cls = l.level === 'error' ? 'dbg-err' : l.level === 'warn' ? 'dbg-warn' : 'dbg-ok';
                    return `<div style="border:1px solid var(--border);background:var(--bg-0);padding:4px 6px;border-radius:2px;font-family:var(--font-mono);font-size:10px;">
                      <div style="display:flex;justify-content:space-between;gap:4px;">
                        <span class="dbg-pill ${cls}">${esc(l.status)}</span>
                        <span style="color:var(--gold);overflow:hidden;text-overflow:ellipsis;">${esc(l.keyLabel)}</span>
                        <span style="color:var(--text-muted);">${l.durationMs ? `${l.durationMs}ms` : ''}</span>
                      </div>
                      <div style="color:var(--text-dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px;">${esc(l.model)} • ${esc(l.summary)}</div>
                    </div>`;
                  }).join('')
                : `<div class="empty-hint">Live Copilot key calls &amp; events appear here.</div>`
            }
          </div>
        </div>
      `;

      rightDebugHost.querySelector('#dbg-mini-chat').onclick = () => closeFullDebugger(true);
      rightDebugHost.querySelector('#dbg-open-full').onclick = () => mountFullDebugger();
      rightDebugHost.querySelector('#dbg-mini-all').onclick = () => {
        state.dbg.view = 'log';
        state.dbg.filters.kind = 'all';
        mountFullDebugger();
      };
      rightDebugHost.querySelector('#dbg-mini-err').onclick = () => {
        state.dbg.view = 'errors';
        mountFullDebugger();
      };
      rightDebugHost.querySelector('#dbg-mini-keys').onclick = () => {
        state.dbg.view = 'matrix';
        mountFullDebugger();
      };
    };

    /* ======================================================================
       14. Setup Modal & Panel Registration
       ====================================================================== */
    const openSetupModal = () => {
      ctx.app.ui.showModal({
        title: 'Copilot Models, Keys & Settings',
        wide: true,
        render: (body, footer) => {
          const readyCount = rankModels({ reqTokens: 500 }).length;
          const podsCount = getActiveServicePods(500).length;
          body.innerHTML = `
            <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
              <button class="btn-gold-sm" id="cm-sync">Sync from Benchmark</button>
              <button class="btn-ghost-sm" id="cm-probe">Probe Providers</button>
              <button class="btn-ghost-sm" id="cm-bcsv">Upload Benchmark CSV</button>
              <button class="btn-ghost-sm" id="cm-kcsv">Upload Keys CSV</button>
              <button class="btn-ghost-sm" id="cm-cool-clr">Clear Cooldowns</button>
              <span style="margin-left:auto;font-size:11px;color:var(--gold);">${readyCount}/${state.models.length} models • ${podsCount} service pod(s)</span>
              <input type="file" id="cm-fb" accept=".csv" hidden />
              <input type="file" id="cm-fk" accept=".csv,.txt" hidden />
            </div>
            <hr class="hairline" style="border:none;border-top:1px solid var(--border);margin:4px 0;" />
            <label class="setting-row"><span>Rate-Limit Cooldown (seconds)</span><input type="number" id="cm-cool" min="5" max="600" class="thin-input" style="width:75px" value="${state.config.cooldownSeconds}" /></label>
            <label class="setting-row"><span>Max Steps / Perseverance (-1 = no practical cap)</span><input type="number" id="cm-steps" min="-1" max="200" class="thin-input" style="width:75px" value="${state.config.maxSteps}" /></label>
            <label class="setting-row"><span>Protect Existing Files Above (lines)</span><input type="number" id="cm-over" min="20" max="500" class="thin-input" style="width:75px" value="${state.config.maxOverwriteLines}" /></label>
            <label class="setting-row"><span>Board of Experts + Parallel Service Pods</span><input type="checkbox" id="cm-board" ${state.config.enableBoardParallel ? 'checked' : ''} /></label>
            <label class="setting-row"><span>Optional single-edit review (project task reviews are required)</span><input type="checkbox" id="cm-rev" ${state.config.enableReviewer ? 'checked' : ''} /></label>
            <label class="setting-row"><span>Streaming SSE Responses</span><input type="checkbox" id="cm-stream" ${state.config.enableStreaming ? 'checked' : ''} /></label>
            <label class="setting-row"><span>Native Tool Calling (when supported)</span><input type="checkbox" id="cm-tools" ${state.config.enableNativeTools ? 'checked' : ''} /></label>
            <label class="setting-row"><span>Redact Secrets / .env / API Keys</span><input type="checkbox" id="cm-redact" ${state.config.redactSecrets ? 'checked' : ''} /></label>
            <label class="setting-row"><span>Review Edits Before Applying (Auto Keep overrides)</span><input type="checkbox" id="cm-conf" ${state.config.confirmBeforeApply ? 'checked' : ''} /></label>
            <label class="setting-row"><span>Ghost-Text Tab Autocomplete</span><input type="checkbox" id="cm-ghost" ${state.config.ghostEnabled ? 'checked' : ''} /></label>
            <label class="setting-row"><span>Next Edit Suggestions (NES)</span><input type="checkbox" id="cm-nes" ${state.config.nesEnabled ? 'checked' : ''} /></label>
            <label class="setting-row"><span>Autonomous AI Live Project Tab &amp; Probe</span><input type="checkbox" id="cm-live" ${state.config.enableLiveProbe ? 'checked' : ''} /></label>
            <label class="setting-row"><span>Persistent Notice Board (Session Memory)</span><input type="checkbox" id="cm-notes" ${state.config.enableNoticeBoard ? 'checked' : ''} /></label>
            <label class="setting-row"><span>Delta Context Packing (full Turn 1, then deltas only)</span><input type="checkbox" id="cm-delta" ${state.config.enableDeltaContext ? 'checked' : ''} /></label>
            <label class="setting-row"><span>Live-Probe Fix Attempts per Error (circuit breaker)</span><input type="number" id="cm-livecap" min="1" max="10" class="thin-input" style="width:75px" value="${state.config.liveMaxFixAttempts}" /></label>
            <label class="field-label" for="cm-runner-url">Local Project Check Runner</label>
            <p style="margin:0 0 6px;color:var(--text-dim);font-size:11px;">Optional Node companion. It only targets the paired local folder; each project script still requires confirmation.</p>
            <div style="display:flex;gap:6px;align-items:center;margin-bottom:4px;">
              <input id="cm-runner-url" class="thin-input" style="flex:1;min-width:180px" value="${esc(state.config.workspaceCheckRunnerUrl)}" placeholder="http://127.0.0.1:49173" autocomplete="off" />
              <button class="btn-ghost-sm" id="cm-runner-test">Test Runner Connection</button>
            </div>
            <label class="field-label" for="cm-runner-token">Pairing Token</label>
            <input id="cm-runner-token" type="password" class="thin-input" style="width:100%;margin-bottom:4px" value="${esc(workspaceCheckRunnerToken)}" autocomplete="new-password" spellcheck="false" />
            <p id="cm-runner-status" role="status" aria-live="polite" style="min-height:16px;margin:0 0 6px;color:var(--text-dim);font-size:11px;"></p>
            <label class="field-label" for="cm-inst">Custom Instructions</label>
            <textarea id="cm-inst" class="thin-input" rows="2" placeholder="Optional global instructions for Copilot…">${esc(state.config.customInstructions)}</textarea>
          `;
          footer.innerHTML = `<button class="btn-ghost-sm" id="cm-close">Close</button><button class="btn-gold-sm" id="cm-save">Save</button>`;

          const fb = body.querySelector('#cm-fb');
          const fk = body.querySelector('#cm-fk');
          body.querySelector('#cm-sync').onclick = () => {
            syncFromBenchmark();
            ctx.app.ui.closeModal();
            openSetupModal();
            refreshModelSelect();
          };
          body.querySelector('#cm-probe').onclick = async () => {
            try {
              await probeProviderHealth();
            } catch (error) {
              ctx.ui.toast(`Provider probe failed: ${redactSecrets(String(error?.message || error)).slice(0, 180)}`, 'error');
            }
          };
          body.querySelector('#cm-runner-test').onclick = async () => {
            const status = body.querySelector('#cm-runner-status');
            status.textContent = 'Checking local runner and project fingerprint…';
            try {
              if (typeof ctx.app?.getWorkspaceCheckRunnerInfo !== 'function') {
                throw new Error('This editor host does not provide the workspace-check bridge.');
              }
              const candidateToken = body.querySelector('#cm-runner-token').value.trim();
              const info = await ctx.app.getWorkspaceCheckRunnerInfo({
                runnerUrl: body.querySelector('#cm-runner-url').value,
                runnerToken: candidateToken
              });
              workspaceCheckRunnerToken = candidateToken;
              status.textContent = `Connected to ${info.rootName}; ${info.scriptNames.length} root package script(s) discovered.`;
            } catch (error) {
              status.textContent = redactSecrets(String(error?.message || error)).slice(0, 220);
            }
          };
          body.querySelector('#cm-bcsv').onclick = () => fb.click();
          body.querySelector('#cm-kcsv').onclick = () => fk.click();
          fb.onchange = async () => {
            try {
              const f = fb.files?.[0];
              if (f) {
                const n = importBenchmarkCsv(await f.text());
                ctx.ui.toast(`Loaded ${n} verified models`, 'gold');
                ctx.app.ui.closeModal();
                openSetupModal();
                refreshModelSelect();
              }
            } catch (e) {
              ctx.ui.toast(e.message, 'error');
            }
          };
          fk.onchange = async () => {
            try {
              const f = fk.files?.[0];
              if (f) {
                const n = importKeysCsv(await f.text());
                ctx.ui.toast(`Added ${n} keys`, 'gold');
                ctx.app.ui.closeModal();
                openSetupModal();
              }
            } catch (e) {
              ctx.ui.toast(e.message, 'error');
            }
          };
          body.querySelector('#cm-cool-clr').onclick = () => {
            state.cooldowns = {};
            persist();
            updateHeaderMeta();
            ctx.ui.toast('Cooldowns cleared');
          };
          footer.querySelector('#cm-close').onclick = () => ctx.app.ui.closeModal();
          footer.querySelector('#cm-save').onclick = () => {
            const st = Number(body.querySelector('#cm-steps').value);
            state.config.cooldownSeconds = clampCopilotInteger(body.querySelector('#cm-cool').value, 5, 600, 60);
            state.config.maxSteps = st === -1 ? -1 : clampCopilotInteger(st, 3, 200, 12);
            state.config.maxOverwriteLines = clampCopilotInteger(body.querySelector('#cm-over').value, 20, 500, 90);
            state.config.enableBoardParallel = body.querySelector('#cm-board').checked;
            state.config.enableReviewer = body.querySelector('#cm-rev').checked;
            state.config.enableStreaming = body.querySelector('#cm-stream').checked;
            state.config.enableNativeTools = body.querySelector('#cm-tools').checked;
            state.config.redactSecrets = body.querySelector('#cm-redact').checked;
            state.config.confirmBeforeApply = body.querySelector('#cm-conf').checked;
            state.config.ghostEnabled = body.querySelector('#cm-ghost').checked;
            state.config.nesEnabled = body.querySelector('#cm-nes').checked;
            state.config.enableLiveProbe = body.querySelector('#cm-live').checked;
            state.config.enableNoticeBoard = body.querySelector('#cm-notes').checked;
            state.config.enableDeltaContext = body.querySelector('#cm-delta').checked;
            state.config.liveMaxFixAttempts = clampCopilotInteger(body.querySelector('#cm-livecap').value, 1, 10, 3);
            state.config.workspaceCheckRunnerUrl = body.querySelector('#cm-runner-url').value.trim();
            workspaceCheckRunnerToken = body.querySelector('#cm-runner-token').value.trim();
            state.config.customInstructions = body.querySelector('#cm-inst').value;
            persist();
            ghostStatus.update(state.config.ghostEnabled ? 'Copilot: Ghost ON' : 'Copilot: Ghost OFF');
            ctx.app.ui.closeModal();
            updateHeaderMeta();
            ctx.ui.toast('Copilot settings saved', 'gold');
          };
        }
      });
    };

    const refreshModelSelect = () => {
      const sel = hostEl?.querySelector('#cp-pin');
      if (!sel) return;
      sel.innerHTML = `<option value="auto" ${state.pinnedModel === 'auto' ? 'selected' : ''}>Auto</option>` +
        state.models.map((m) => {
          const k = `${m.serviceId}::${m.modelId}`;
          return `<option value="${esc(k)}" ${state.pinnedModel === k ? 'selected' : ''}>${esc(m.modelId)}</option>`;
        }).join('');
      updateHeaderMeta();
    };

    const rightPanel = ctx.ui.addRightPanel({
      id: 'copilot',
      title: 'Copilot',
      render: (container) => {
        hostEl = container;
        container.innerHTML = `
          <div class="cp-shell">
            <div class="cp-head">
              <div class="cp-title">
                <span>COPILOT</span>
                <span id="cp-head-spin" class="hidden" title="AI working">${SPIN_SVG}</span>
                <select class="cp-sel-mini" id="cp-session-sel" style="max-width:105px;" aria-label="Switch chat session"></select>
              </div>
              <div class="cp-head-actions">
                <button class="btn-ghost-xs hidden" id="cp-undo-turn" type="button" aria-label="Undo last turn">↺</button>
                <button class="btn-ghost-xs" id="cp-note-btn" type="button" aria-label="Open notice board">Notes</button>
                <button class="btn-ghost-xs" id="cp-export-zip" type="button" aria-label="Export workspace as ZIP">Zip</button>
                <button class="btn-ghost-xs" id="cp-dbg-btn" type="button" aria-label="Open live debugger">Debug</button>
                <button class="btn-ghost-xs" id="cp-setup-btn" type="button" aria-label="Open models, keys, and settings">Setup</button>
                <button class="micro-btn" id="cp-new-chat" type="button" aria-label="New chat session">+</button>
                <button class="micro-btn" id="cp-del-chat" type="button" aria-label="Delete current chat">×</button>
              </div>
            </div>

            <div class="cp-notice hidden" id="cp-notice-drawer">
              <div class="cp-notice-head">
                <span class="cp-notice-title">NOTICE BOARD</span>
                <span class="cp-notice-sub" id="cp-notice-sub">shared session memory</span>
                <button class="micro-btn" id="cp-notice-clear" title="Clear all notices">×</button>
              </div>
              <div class="cp-notice-list" id="cp-notice-list"></div>
            </div>

            <div class="cp-stream" id="cp-stream"></div>

            <!-- Pinned Bottom Stacked Keep / Undo Dock -->
            <div class="cp-dock hidden" id="cp-changes-dock"></div>

            <!-- Queued Prompts Bar -->
            <div class="cp-queue-bar hidden" id="cp-queue-bar"></div>

            <!-- Working Set (Edit-mode scope) -->
            <div class="cp-wset hidden" id="cp-wset-row">
              <span class="cp-wset-lbl">SET</span>
              <div class="cp-wset-chips" id="cp-wset-chips"></div>
              <select class="cp-sel-mini" id="cp-wset-add" aria-label="Add a file to the Working Set" style="max-width:130px;"></select>
            </div>

            <div class="cp-box">
              <div class="cp-at-pop hidden" id="cp-at-pop" role="group" aria-label="Copilot prompt and context suggestions"></div>
              <div class="cp-ctx-row">
                <span class="cp-ctx-chip" id="cp-active-chip">No active file</span>
                <button class="micro-btn" id="cp-add-ctx" title="Mention file or context">@</button>
                <button class="micro-btn" id="cp-wset-btn" title="Edit-mode Working Set (auto: @file mentions, open tabs, 1-hop deps)">Set</button>
                <button class="micro-btn" id="cp-add-img" title="Attach image/screenshot">🖼</button>
                <input type="file" id="cp-img-inp" accept="image/*" hidden />
              </div>
              <div class="cp-img-strip hidden" id="cp-img-strip"></div>
              <textarea id="cp-inp" class="cp-textarea" rows="2" aria-label="Ask Copilot" aria-controls="cp-at-pop" aria-autocomplete="list" aria-expanded="false" placeholder="Ask Copilot, @ to mention, / for commands… (Alt+Enter to Queue)"></textarea>
              <div class="cp-box-foot">
                <div style="display:flex;gap:4px;align-items:center;flex-wrap:wrap;">
                  <select class="cp-sel-mini" id="cp-mode" aria-label="Copilot mode" style="max-width:72px;">
                    <option value="agent" ${state.mode === 'agent' ? 'selected' : ''}>Agent</option>
                    <option value="plan" ${state.mode === 'plan' ? 'selected' : ''}>Plan</option>
                    <option value="edit" ${state.mode === 'edit' ? 'selected' : ''}>Edit</option>
                    <option value="ask" ${state.mode === 'ask' ? 'selected' : ''}>Ask</option>
                  </select>
                  <select class="cp-sel-mini" id="cp-pin" aria-label="Select Copilot model"></select>
                  <label class="cp-autokeep ${state.autoKeep ? 'on' : ''}" id="cp-autokeep-lbl" title="Automatically apply & keep all file changes without pausing">
                    <input type="checkbox" id="cp-autokeep" ${state.autoKeep ? 'checked' : ''} />
                    <span>Auto Keep</span>
                  </label>
                </div>
                <div>
                  <div class="cp-split-send" id="cp-send-wrap">
                    <button class="btn-gold-sm" id="cp-send" type="button">Send</button>
                    <button class="btn-gold-sm cp-send-dd-btn" id="cp-send-dd" type="button" aria-label="Send or queue options" aria-controls="cp-send-menu" aria-expanded="false">▾</button>
                    <div class="cp-send-menu hidden" id="cp-send-menu" role="group" aria-label="Send options">
                      <button class="menu-item" id="cp-act-send"><span>Send Now</span><span class="menu-shortcut">Enter</span></button>
                      <button class="menu-item" id="cp-act-queue"><span>Queue Prompt</span><span class="menu-shortcut">Alt+Enter</span></button>
                    </div>
                  </div>
                  <button class="btn-danger-outline hidden" id="cp-stop">Stop</button>
                </div>
              </div>
            </div>
          </div>
        `;

        refreshSessionSelect();
        refreshModelSelect();
        renderMessages();
        renderChangesDock();
        renderQueueBar();
        renderPendingImages();
        renderNoticeBoard();
        renderWorkingSet();
        updateUiBars();

        const inp = container.querySelector('#cp-inp');
        const atPop = container.querySelector('#cp-at-pop');
        const autoKeepCb = container.querySelector('#cp-autokeep');
        const autoKeepLbl = container.querySelector('#cp-autokeep-lbl');
        const sendMenu = container.querySelector('#cp-send-menu');
        const sendMenuButton = container.querySelector('#cp-send-dd');
        const imgInp = container.querySelector('#cp-img-inp');
        const setSendMenuOpen = (open) => {
          sendMenu.classList.toggle('hidden', !open);
          sendMenuButton.setAttribute('aria-expanded', String(open));
        };

        const submitPrompt = (forceQueue = false) => {
          const v = inp.value.trim();
          if (!v) return;
          inp.value = '';
          atPop.classList.add('hidden');
          setSendMenuOpen(false);
          if (forceQueue || state.busy) {
            if (forceQueue) {
              state.promptQueue.push(v);
              renderQueueBar();
              ctx.ui.toast('Prompt queued', 'gold');
            } else {
              state.steeringNotes.push(v);
              ctx.ui.toast('Steering note injected into active run', 'gold');
            }
            return;
          }
          runTurn(v);
        };

        autoKeepCb.onchange = () => {
          state.autoKeep = autoKeepCb.checked;
          autoKeepLbl.classList.toggle('on', state.autoKeep);
          persist();
          ctx.ui.toast(state.autoKeep ? 'Auto Keep enabled' : 'Auto Keep disabled', 'gold');
        };

        container.querySelector('#cp-session-sel').onchange = (e) => {
          state.activeSessionId = e.target.value;
          persist();
          renderMessages();
          renderChangesDock();
          updateUiBars();
        };
        container.querySelector('#cp-new-chat').onclick = () => {
          const ns = makeSession(`Chat ${state.sessions.length + 1}`);
          state.sessions.push(ns);
          state.activeSessionId = ns.id;
          persist();
          refreshSessionSelect();
          renderMessages();
          renderChangesDock();
          updateUiBars();
        };
        container.querySelector('#cp-del-chat').onclick = () => {
          if (state.sessions.length <= 1) {
            activeSession().history = [];
            activeSession().checkpoints = [];
          } else {
            state.sessions = state.sessions.filter((s) => s.id !== state.activeSessionId);
            state.activeSessionId = state.sessions[state.sessions.length - 1].id;
          }
          persist();
          refreshSessionSelect();
          renderMessages();
          renderChangesDock();
          updateUiBars();
        };

        container.querySelector('#cp-export-zip').onclick = async () => {
          try {
            const n = await ctx.fs.exportWorkspace();
            ctx.ui.toast(`Exported ${n} file(s) as .zip`, 'gold');
          } catch (e) {
            ctx.ui.toast(e.message, 'error');
          }
        };
        container.querySelector('#cp-dbg-btn').onclick = toggleFullDebugger;
        container.querySelector('#cp-setup-btn').onclick = openSetupModal;
        container.querySelector('#cp-undo-turn').onclick = undoLastTurn;
        container.querySelector('#cp-note-btn').onclick = () => {
          state.noticeDrawerOpen = !state.noticeDrawerOpen;
          renderNoticeBoard();
        };
        container.querySelector('#cp-notice-clear').onclick = () => clearNoticeBoard();
        container.querySelector('#cp-wset-btn').onclick = () => {
          state.workingSetOpen = !state.workingSetOpen;
          renderWorkingSet();
        };
        container.querySelector('#cp-mode').onchange = (e) => {
          state.mode = e.target.value;
          persist();
        };
        container.querySelector('#cp-pin').onchange = (e) => {
          state.pinnedModel = e.target.value;
          persist();
        };
        container.querySelector('#cp-add-ctx').onclick = () => {
          inp.value += (inp.value && !inp.value.endsWith(' ') ? ' ' : '') + '@';
          inp.focus();
          inp.dispatchEvent(new Event('input'));
        };

        const addImageFile = (file) => {
          if (!file) return;
          if (!file.type?.startsWith('image/')) {
            ctx.ui.toast('Choose an image file to attach.', 'error');
            return;
          }
          const r = new FileReader();
          r.onload = () => {
            const dataUrl = String(r.result || '');
            if (!dataUrl.startsWith('data:image/')) {
              ctx.ui.toast('The selected file did not produce a readable image.', 'error');
              return;
            }
            state.pendingImages.push({ name: file.name || 'screenshot.png', mime: file.type, dataUrl, base64: dataUrl.split(',')[1] || '' });
            renderPendingImages();
          };
          r.onerror = () => ctx.ui.toast(`Could not read image "${file.name || 'attachment'}".`, 'error');
          r.onabort = () => ctx.ui.toast(`Reading image "${file.name || 'attachment'}" was cancelled.`, 'error');
          try {
            if (file.size > 10 * 1024 * 1024) {
              ctx.ui.toast('Image attachments must be 10 MB or smaller.', 'error');
              return;
            }
            r.readAsDataURL(file);
          } catch (e) {
            ctx.ui.toast(`Could not read image: ${e.message}`, 'error');
          }
        };
        container.querySelector('#cp-add-img').setAttribute('aria-label', 'Attach an image');
        container.querySelector('#cp-add-img').onclick = () => imgInp.click();
        imgInp.onchange = () => {
          if (imgInp.files?.[0]) addImageFile(imgInp.files[0]);
          imgInp.value = '';
        };
        inp.addEventListener('paste', (e) => {
          const item = [...(e.clipboardData?.items || [])].find((it) => it.type.startsWith('image/'));
          if (item) {
            e.preventDefault();
            const file = item.getAsFile();
            if (file) addImageFile(file);
            else ctx.ui.toast('Could not read the pasted image.', 'error');
          }
        });

        container.querySelector('#cp-send').onclick = () => submitPrompt(false);
        sendMenuButton.onclick = (e) => {
          e.stopPropagation();
          setSendMenuOpen(sendMenu.classList.contains('hidden'));
        };
        container.querySelector('#cp-act-send').onclick = () => submitPrompt(false);
        container.querySelector('#cp-act-queue').onclick = () => submitPrompt(true);
        container.querySelector('#cp-stop').onclick = () => state.abortController?.abort();

        if (sendMenuWinHandler) window.removeEventListener('click', sendMenuWinHandler);
        sendMenuWinHandler = (e) => {
          if (!e.target.closest('#cp-send-wrap')) setSendMenuOpen(false);
        };
        window.addEventListener('click', sendMenuWinHandler);
        container.addEventListener('keydown', (e) => {
          if (e.key === 'Escape' && !sendMenu.classList.contains('hidden')) {
            e.preventDefault();
            setSendMenuOpen(false);
            sendMenuButton.focus();
          }
        });

        inp.addEventListener('input', () => {
          const before = inp.value.slice(0, inp.selectionStart);
          const atM = before.match(/@([^\s]*)$/);
          const slM = !atM && before.match(/^\/([^\s]*)$/);
          if (!atM && !slM) {
            atPop.classList.add('hidden');
            inp.setAttribute('aria-expanded', 'false');
            return;
          }

          let items = [];
          if (atM) {
            const q = atM[1].toLowerCase();
            items = [
              '@activeFile',
              '@selection',
              '@openTabs',
              '@workspaceTree',
              '@workspace',
              '@codebase',
              '@changes',
              '@errors',
              ...ctx.fs.listPaths().filter((p) => !isSensitivePath(p)).map((p) => `@file:${p}`)
            ].filter((x) => x.toLowerCase().includes(q));
          } else if (slM) {
            const q = slM[1].toLowerCase();
            const custom = getCustomPromptFiles().map((pf) => `/${pf.split('/').pop().replace(/\.prompt\.md$|\.md$/i, '')}`);
            items = ['/explain', '/fix', '/refactor', '/tests', '/review', '/plan', '/doc', '/commit', '/optimize', '/new', '/probe', '/plugin', '/clear', ...custom].filter((x) =>
              x.toLowerCase().includes(q)
            );
          }

          atPop.innerHTML = items.slice(0, 14).map((x) => `<button type="button" class="cp-at-opt" data-v="${esc(x)}">${esc(x)}</button>`).join('');
          atPop.classList.toggle('hidden', !items.length);
          inp.setAttribute('aria-expanded', String(items.length > 0));
          atPop.querySelectorAll('.cp-at-opt').forEach((it) => {
            it.onmousedown = (e) => e.preventDefault();
            it.onclick = () => {
              const cursor = inp.selectionStart;
              const re = atM ? /@[^\s]*$/ : /^\/[^\s]*$/;
              inp.value = inp.value.slice(0, cursor).replace(re, it.dataset.v + ' ') + inp.value.slice(cursor);
              atPop.classList.add('hidden');
              inp.setAttribute('aria-expanded', 'false');
              inp.focus();
            };
          });
        });

        inp.addEventListener('keydown', (e) => {
          if (e.key === 'Escape' && !atPop.classList.contains('hidden')) {
            e.preventDefault();
            atPop.classList.add('hidden');
            inp.setAttribute('aria-expanded', 'false');
          } else if (e.key === 'Enter' && e.altKey) {
            e.preventDefault();
            submitPrompt(true);
          } else if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            submitPrompt(false);
          }
        });
      }
    });

    const rightDebugTab = ctx.ui.addRightPanel({
      id: 'copilot-debug',
      title: 'Debug',
      render: (container) => {
        rightDebugHost = container;
        renderRightDebugTab();
      }
    });

    /* ======================================================================
       15. Events, Toolbar, Menu, Status Bar & Async Hydration
       ====================================================================== */
    ctx.events.on('fs:changed', (evt) => {
      workspaceIndex.dirty = true;
      if (!String(evt.source || '').includes('copilot')) return;
      pushDbgLog({
        kind: 'file',
        level: 'ok',
        service: 'workspace',
        keyId: 'system',
        keyLabel: 'Workspace FS',
        model: 'Deterministic Stitcher',
        role: evt.type.toUpperCase(),
        status: 'APPLIED',
        durationMs: 0,
        summary: `${evt.type} ${evt.path}`,
        requestPreview: evt.oldPath ? `${evt.oldPath} -> ${evt.path}` : evt.path,
        responsePreview: (evt.content || '').slice(0, 1200)
      });
    });

    const dbgTimer = setInterval(() => {
      if (state.dbg.activeCalls.size) {
        if (dbgOverlayEl?.isConnected && state.dbg.view === 'matrix') renderFullDebuggerContent();
        renderRightDebugTab();
      }
    }, 500);

    const ghostStatus = ctx.ui.addStatusItem({
      id: 'ghost-status',
      align: 'right',
      text: state.config.ghostEnabled ? 'Copilot: Ghost ON' : 'Copilot: Ghost OFF',
      title: 'Toggle Ghost-Text Tab Autocomplete',
      onClick: () => {
        state.config.ghostEnabled = !state.config.ghostEnabled;
        persist();
        ghostStatus.update(state.config.ghostEnabled ? 'Copilot: Ghost ON' : 'Copilot: Ghost OFF');
        if (!state.config.ghostEnabled) clearGhost();
      }
    });

    ctx.ui.addToolbarButton({ id: 'cp-open', title: 'Open Copilot Chat', label: 'Copilot', onClick: () => rightPanel.open() });
    ctx.ui.addToolbarButton({ id: 'cp-dbg', title: 'Toggle Copilot Debugger', label: 'Debug', onClick: toggleFullDebugger });
    ctx.ui.addToolbarButton({ id: 'cp-live', title: 'Open Live AI Tab', label: 'Live Tab', onClick: () => openLiveTab() });
    ctx.ui.addToolbarButton({ id: 'cp-k', title: 'Inline Edit (Ctrl+K)', label: 'Ctrl+K', onClick: openInlineEdit });

    ctx.ui.addPluginMenuItem({ id: 'cp-m-open', label: 'Copilot: Open Chat Panel', onClick: () => rightPanel.open() });
    ctx.ui.addPluginMenuItem({ id: 'cp-m-resume', label: 'Copilot: Resume Last Project Run', onClick: resumeLastProjectRun });
    ctx.ui.addPluginMenuItem({ id: 'cp-m-dbg', label: 'Copilot: Toggle Debugger Console', onClick: toggleFullDebugger });
    ctx.ui.addPluginMenuItem({ id: 'cp-m-dbg-tab', label: 'Copilot: Open Debug Side Tab', onClick: () => rightDebugTab.open() });
    ctx.ui.addPluginMenuItem({ id: 'cp-m-setup', label: 'Copilot: Models, Keys & Settings…', onClick: openSetupModal });
    ctx.ui.addPluginMenuItem({ id: 'cp-m-k', label: 'Copilot: Inline Edit (Ctrl+K)', shortcut: 'Ctrl+K', onClick: openInlineEdit });

    ctx.commands.register({ id: 'copilot.open', category: 'Copilot', title: 'Open Copilot Panel', run: () => rightPanel.open() });
    ctx.commands.register({ id: 'copilot.debug', category: 'Copilot', title: 'Toggle Copilot Debugger', run: toggleFullDebugger });
    ctx.commands.register({ id: 'copilot.setup', category: 'Copilot', title: 'Copilot Models & Settings', run: openSetupModal });
    ctx.commands.register({ id: 'copilot.inlineEdit', category: 'Copilot', title: 'Inline Edit', keybinding: 'Ctrl+K', run: openInlineEdit });
    ctx.commands.register({ id: 'copilot.ghost', category: 'Copilot', title: 'Trigger Ghost Complete', keybinding: 'Alt+\\', run: () => triggerGhost(true) });

    ctx.events.on('editor:open', updateUiBars);
    ctx.events.on('ai-benchmark:updated', () => {
      syncFromBenchmark(true);
      refreshModelSelect();
    });

    if (!state.models.length) syncFromBenchmark(true);
    rightPanel.open();

    (async () => {
      const hydrationResults = await Promise.allSettled([
        idb.get('sessions', null),
        idb.get('activeSessionId', null),
        idb.get('dbgLogs', null)
      ]);
      const readHydratedValue = (result, key) => {
        if (result.status === 'fulfilled') return result.value;
        pushDbgLog({
          kind: 'system',
          level: 'warn',
          service: 'session-storage',
          keyId: 'system',
          keyLabel: 'Session Storage',
          model: 'deterministic',
          role: 'HYDRATE',
          status: 'FAILED',
          durationMs: 0,
          summary: `Could not restore ${key}: ${redactSecrets(String(result.reason?.message || result.reason || 'Unknown storage error')).slice(0, 180)}`,
          requestPreview: '',
          responsePreview: ''
        });
        return null;
      };
      const savedSessions = readHydratedValue(hydrationResults[0], 'sessions');
      const savedActiveId = readHydratedValue(hydrationResults[1], 'active session');
      const savedLogs = readHydratedValue(hydrationResults[2], 'debug logs');
      if (Array.isArray(savedSessions) && savedSessions.length) {
        state.sessions = savedSessions;
        if (savedActiveId && savedSessions.some((s) => s.id === savedActiveId)) {
          state.activeSessionId = savedActiveId;
        } else {
          state.activeSessionId = savedSessions[0].id;
        }
      }
      if (Array.isArray(savedLogs) && savedLogs.length) {
        state.dbg.logs = savedLogs;
      }
      refreshSessionSelect();
      renderMessages();
      renderChangesDock();
      updateUiBars();
      scheduleDbgRefresh();
    })();

    return () => {
      if (sendMenuWinHandler) window.removeEventListener('click', sendMenuWinHandler);
      clearTimeout(ghostTimer);
      clearTimeout(nesTimer);
      clearTimeout(persistTimer);
      clearInterval(dbgTimer);
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('message', onLiveEvtMessage);
      ctx.dom.codeEditor.removeEventListener('click', onEditorClick);
      ctx.dom.codeEditor.removeEventListener('scroll', onEditorScroll);
      state.abortController?.abort();
      clearGhost();
      clearNes();
      inlineBox?.remove();
      inlineBox = null;
      state.inlineOpen = false;
      if (dbgOverlayEl) ctx.editor.setOverlay(null);
      ghostEl.remove();
      nesEl.remove();
      hostEl = null;
      rightDebugHost = null;
      dbgOverlayEl = null;
    };
  }
};