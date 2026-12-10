# Aurelia Copilot 9.1.0: behavior, interface, and editor capabilities

This is the implementation inventory for `copilot_plugin.js`. It describes the actual browser-editor integration and its limits; it does not claim parity with the VS Code Copilot extension.

## V9.1 upgrades (#2–#6)

| Upgrade | Change and boundary |
| --- | --- |
| **#2 — Project validation** | Discovers package scripts for test, lint, typecheck, and build. A run requires explicit confirmation and a host-provided `runWorkspaceCheck` adapter; the current editor host does not provide one, so scripts are reported as not run rather than simulated. |
| **#3 — Project profile** | Adds a bounded evidence summary of file languages, manifests, frameworks, package managers, tests, and discovered scripts to planning context. This improves project recognition but is not a compiler, language server, or complete dependency resolver. |
| **#4 — Resumable project work** | Saves compact plans, task state, retry counts, and target-file fingerprints outside the project. “Resume Last Project Run” reopens tasks when tracked files changed and preserves attempt budgets; staged, unaccepted source edits are regenerated rather than restored. |
| **#5 — Workspace-scoped memory** | Virtual workspaces receive persistent IDs; native roots are distinguished using a bounded IndexedDB directory-handle registry where supported. If identity cannot be resolved, memory falls back to the workspace name, so collisions remain possible in that fallback case. Existing V9.0 name-keyed memory is not migrated. |
| **#6 — Provider health** | Classifies authentication, configuration, quota, timeout, network, and provider-availability failures for retry/cooldown decisions. The consented Setup probe checks basic text connectivity for configured services; it does not certify tool calling, vision, or model quality. |

## Operating and edit-approval policy

Models propose plans, tool calls, and patches. Deterministic plugin code validates paths, write scope, task transitions, patch matching, selected syntax, and supported project wiring checks.

- New installs and pre-8.0 configurations migrate to **Review Edits Before Applying**. The migration is versioned and runs once; later user choices are preserved. **Auto Keep** is the explicit setting that applies and keeps generated changes without pausing.
- Agent file tools stage changes in the Changes dock. With review enabled, a user chooses Apply, Discard, Keep, or Undo. Rename and delete remain staged unless Auto Keep is enabled.
- Inline Edit, Ghost Text, and Next Edit Suggestions (NES) are editor-assist flows: Inline Edit writes only after the user selects Accept; Ghost Text is inserted by Tab; NES applies through its explicit action/Tab. Inline/NES verify current file content and supported syntax before writing.
- Chat, code, debugger, settings, and preview actions are separate surfaces. Chat history is session-scoped; the Notice Board and Working Set are shared across the planner and worker steps.

## Module and named-function inventory

Small DOM event callbacks are described with their owning surface below. This inventory covers the named helpers and stateful behavior functions.

| Module | Functions | Responsibility |
| --- | --- | --- |
| Safety, validation, and task graph | `isSensitiveCopilotPath`, `normalizeCopilotPath`, `createCopilotWritePathGuard`, `canCopilotWrite`, `clampCopilotInteger`, `inspectTaskGraph`, `getReadyTaskIndexes`, `getFailedTaskDependencies`, `getRecoverableTaskIndexes`, `getUnblockedTaskIndexes`, `extractBlueprintFileSpecs`, `getUnassignedBlueprintFiles`, `splitMultiFileTasks`, `ensureCopilotBlueprintTaskCoverage`, `encodeCopilotProjectGraph`, `isWholeProjectRequest`, `normalizeCopilotMicroPlan`, `resolveCopilotVfsPath`, `hasCopilotBlockingWiringIssues`, `getCopilotFailedValidationChecks`, `getCopilotUnrunValidationChecks`, `normalizeCopilotValidationResult` | Normalize paths, deny sensitive/out-of-scope writes, clamp settings, detect invalid task graphs, select ready work, enforce bounded recovery, route whole-project requests, split broad file ownership, validate blueprint coverage, resolve preview assets, classify completion blockers, and normalize/report project-check results. |
| Persistence, redaction, telemetry | `makeSession`, `activeSession`, `persistNow`, `persist`, `onBeforeUnload`, `loadProjectMemory`, `ensureProjectMemory`, `resolveWorkspaceMemoryScope`, `projectMemoryDigest`, `updateProjectMemory`, `saveProjectRunCheckpoint`, `resumeLastProjectRun`, `esc`, `copyToClipboard`, `maskKey`, `estTokens`, `redactSecrets`, `getKeyBadge`, `scheduleDbgRefresh`, `pushDbgLog` | Maintain chat/configuration state, flush saved state, keep compact workspace-scoped notes and task checkpoints in plugin-local IndexedDB with plugin-storage fallbacks, escape rendered text, report clipboard failures, redact known credentials, create stable key aliases, and bound/update debugger telemetry. |
| Shared project memory | `getNoticeBoard`, `noticeSig`, `postNotice`, `pinNotice`, `clearNoticeBoard`, `noticeBoardDigest`, `addToWorkingSet`, `removeFromWorkingSet`, `syncWorkingSetForEdit` | Deduplicate and redact shared decisions/warnings; keep an explicit, sensitive-path-filtered Working Set and derive its Edit-mode context. |
| Providers and routing | `normalizeService`, `cleanToken`, `detectKeyService`, `classifyCopilotProviderFailure`, `parseCsv`, `importBenchmarkCsv`, `importKeysCsv`, `syncFromBenchmark`, `keysFor`, `cdKey`, `isCooling`, `setCooling`, `trackReliability`, `modelCapabilities`, `tierScore`, `roleTierProfile`, `pruneExpiredCooldowns`, `rankModels`, `getActiveServicePods`, `estimateCostUsd`, `redactMsgText`, `flattenConversation`, `toOpenAiConv`, `toGeminiConv`, `callModel`, `buildCurl`, `buildBody`, `sendFetch`, `askPool`, `microBackoff`, `attemptPool` | Load configured providers and keys, normalize imports, rank models by role/capability/cost/reliability, classify failures, rotate/cool down keys, translate supported protocols, invoke providers, retry eligible failures, and optionally probe basic text connectivity after consent through the Setup action. Cooldown logs use an alias, not the raw key. |
| Workspace understanding | `tokenizeCode`, `resolveRelPath`, `parseFileConnections`, `outlineOf`, `summarizeCopilotProjectProfile`, `buildRepoMap`, `getImpactNeighbors`, `findEnclosingBlock`, `workspaceIndex.rebuild`, `workspaceIndex.query`, `findReferences`, `gatherContext`, `gatherTaskDependencyContext`, `selectProjectApproach`, `expandWorkspaceQuery` | Build bounded file summaries, language/framework/script profile evidence, and a BM25-style index; parse supported import/export, DOM, script, CSS-variable, and event relationships; retrieve relevant source, dependencies, and references. |
| Prompt and response handling | `loadRules`, `getCustomPromptFiles`, `expandSlash`, `maybeSummarizeHistory`, `expandMicroTaskList`, `buildWorkerSystemPrompt`, `parseResponse`, `completeTruncatedFile`, `parseBoardSynthesis`, `buildTurnOnePrompt`, `buildDeltaPrompt` | Load project instructions, expand user shortcuts and small task lists, bound history/context, define worker/tool protocols, parse response formats and board proposals, and recover incomplete file output. |
| Patch, write, and recovery | `numberLines`, `computeDiff`, `strSim`, `applyPatch`, `checkSyntax`, `hasLazyPlaceholders`, `writeThroughEditorOrFs`, `applyChange`, `undoChange`, `restoreToCheckpoint`, `undoLastTurn`, `withFileLocks`, `stageCreateOrStitch`, `stageEdit` | Create review diffs, apply unique exact or explicit line-range edits, check supported syntax and placeholder patterns, serialize conflicting file work, stage file operations, and restore snapshots. |
| Wiring and task execution | `verifyProjectWiring`, `wiringNoticeText`, `transitionTask`, `makeBoardTask`, `verifyTaskFiles`, `executeAgentTool`, `runSingleTaskLoop`, `runBoardOfExperts`, `runPmOversightReview`, `executeTaskQueue`, `hashCopilotFileContent`, `prepareCopilotResumeTasks`, `scheduleProjectRunCheckpoint`, `runTurn` | Check supported import/export and web wiring patterns; manage validated task states; execute tool turns; plan, sequence, verify, review, checkpoint, resume, and summarize multi-file work. Whole-project requests use the board even when worker parallelism is disabled; that setting then limits execution to one worker. Unassigned blueprint files receive deterministic tasks. Failed tasks retain bounded error history, receive error-informed retries, and can be reopened by PM recovery rounds; dependents reopen only after prerequisites complete. Parallel work is file-scoped and serialized on conflicts. |
| Live preview and probe | `withLiveTab`, `revokeLiveBlobs`, `pushLiveLog`, `resolveAssetPath`, `buildLiveBundle`, `readAny`, `bundleCss`, `bundleJsModule`, `mimeFor`, `getSnap`, `closeLiveTab`, `reloadLiveFrame`, `openLiveTab`, `sendLiveCmd`, `onLiveEvtMessage`, `liveErrSig`, `runLiveProbeAndFixLoop` | Bundle local project assets for the preview, serialize commands, collect diagnostics, identify repeated errors, and cap automated fix attempts. |
| Inline and predictive assistance | `openInlineEdit`, `clearGhost`, `clearNes`, `drawGhost`, `drawNes`, `applyNes`, `triggerGhost`, `triggerNes` | Render, validate, accept, cancel, and clear the Ctrl+K editor overlay, Ghost Text completions, and delayed NES suggestions. Sensitive active files are excluded; stale content is rejected. |
| Chat and interface rendering | `formatMarkdown`, `updateHeaderMeta`, `updateUiBars`, `renderQueueBar`, `renderPendingImages`, `renderNoticeBoard`, `renderWorkingSet`, `getActiveDockChanges`, `renderChangesDock`, `renderMessages`, `refreshSessionSelect`, `submitPrompt`, `addImageFile` | Render messages/markdown, task and change states, controls, queues, attachments, and shared memory; handle session changes, prompt routing, image validation, and UI status. |
| Debugger and setup | `getFilteredDbgLogs`, `getActiveCooldowns`, `closeFullDebugger`, `renderFullDebuggerContent`, `mountFullDebugger`, `toggleFullDebugger`, `renderRightDebugTab`, `openSetupModal`, `refreshModelSelect` | Filter and inspect telemetry, view provider/key status, export redacted request information, configure model/key options, and validate bounded numeric settings. |

## AI-to-workspace capability matrix

| Capability | Actual behavior and guard |
| --- | --- |
| Discover and read files | `list_files`, `search_files`, `semantic_search`, `find_references`, `get_outline`, and `read_lines`; sensitive paths are excluded or rejected, secrets in line reads are redacted, and indexing is bounded. |
| Create a file | `create_file` stages new content after normalized-path, sensitive-path, task-scope, placeholder, overwrite-size, and supported syntax checks. |
| Edit a file | `patch_file` stages an exact unique search/replace or 1-based inclusive line-range patch. Missing or ambiguous searches fail instead of guessing. |
| Rename or delete | `rename_path` and `delete_path` stage explicit operations; guarded workspace-relative paths and normal approval policy apply. |
| Coordinate multi-file work | `manage_task_list` tracks task IDs, phases, target files, prerequisites, acceptance criteria, attempts, failure reasons, and status. Failed tasks receive at most four total execution attempts across bounded PM recovery rounds; the next attempt receives prior failure evidence. Dependents blocked by a failed prerequisite reopen after that prerequisite is verified done. A real user Stop remains stopped. `withFileLocks` prevents conflicting writers. |
| Plan full-project work | Explicit whole-project Agent requests enter the task board even with parallel helpers disabled. The board requests a complete file list, dynamically budgets plan output, gives truncated or unassigned plans one bounded completeness pass, splits multi-file ownership, and deterministically adds a task for each unassigned blueprint file. |
| Retain project understanding | Compact notes, task status, planned/touched paths, and an indexed import graph (`nodes` plus integer edge pairs) are stored in plugin-local IndexedDB (falling back to plugin storage), keyed by a virtual workspace ID or native directory-handle identity when available. Name fallback can still collide, and V9.0 name-keyed memory is not migrated. Memory is bounded, excludes sensitive paths, redacts common key formats, and is treated as a hint that must be checked against current files. |
| Resume project work | “Resume Last Project Run” restores sanitized plan/task metadata and compares target-file fingerprints with current workspace content. Changed/unverified work reopens while attempts are preserved. Checkpoints do not contain staged source, so unaccepted edits must be generated again. |
| Check project wiring | `verifyProjectWiring` checks selected syntax, relative imports/exports, missing files, circular modules, script-module mismatches, duplicate/missing DOM IDs, and likely orphaned web assets. Confirmed missing/syntax/contract findings can block completion; circular-import patterns and orphaned assets remain review advisories because both can be valid by design. These are source-pattern checks, not a full compiler or language server. |
| Run project checks | `run_workspace_check` accepts only test/lint/typecheck/build categories, discovers matching `package.json` scripts, and requires explicit user confirmation before invoking the optional `runWorkspaceCheck` host adapter. The current editor host has no adapter; no project script is run there. |
| Diagnose providers | The Setup “Probe Providers” action requires confirmation and performs a small text request to up to eight configured services. It distinguishes basic connectivity failures but does not validate provider tool calls or output quality. |
| Inspect runtime preview | `get_preview_errors` reads available preview errors. `run_live_tab_check` supports capped snapshot/click/type/submit/DOM assertion/evaluation commands when enabled and when a supported HTML entry exists. Its virtual-file fetch resolves nested entry-relative assets, root-relative paths, and unique suffixes; missing or ambiguous local assets return explicit 404 responses. |
| Inline changes | Ctrl+K proposes a patch for the selection or enclosing block. It checks the captured file before showing/applying and writes only after explicit Accept. |
| Ghost completion | Alt+\\ requests a short completion using the current file window and safe open-file outlines; Tab inserts, while Escape or cursor/content movement clears the stale proposal. |
| Next edit suggestion | NES uses recent edit context and a visible source window, refuses sensitive paths and stale source, checks supported syntax, and requires explicit application. |
| Undo and recovery | Applied changes retain snapshots for per-change undo, turn undo, and checkpoint restore. `Keep` records acceptance without another write. |
| Project execution | No arbitrary shell, compiler, package manager, or language-server integration is exposed. Project scripts require an optional host runner and explicit approval; the current editor host does not implement that adapter. Preview probes are the built-in runtime execution path; project completion is withheld if the enabled live probe cannot explicitly confirm a clean runtime. |

Ask mode and read-only worker steps deny all write tools. Task-scoped workers can write only their assigned normalized paths; provider-native function calls and text-protocol fallback use the same dispatcher and guards.

## Visual and interaction inventory

| Surface | Elements and behavior |
| --- | --- |
| Copilot panel header | Session selector, active model/setup status, undo, Notice Board, ZIP export, debugger, setup, new-chat, and delete-chat actions. |
| Conversation stream | Empty state/version, user and assistant messages, task/reference disclosure, reviewer notes, code blocks with copy/insert, plan-to-implementation action, file links, and checkpoint restore. Scroll position now follows the latest message only when the reader was already near the bottom. |
| Changes dock | Per-file diff, expand/collapse, open-file action, Apply/Discard/Keep/Undo, and batch controls. File navigation is a semantic button. |
| Prompt composer | Context and Working Set controls, image attachment, prompt field, keyboard-focusable @/slash suggestions, Agent/Plan/Edit/Ask mode, model selector, Auto Keep, send/queue dropdown, and Stop. Image reads are limited to 10 MB and surface invalid type/read failures. |
| Notice Board and Working Set | Expandable shared decisions/warnings, pin/clear controls, and file chips filtered against sensitive paths. |
| Setup | Provider/model/key imports, project instructions, bounded cooldown/step/overwrite/probe settings, native-tool/redaction/review/assist toggles. Inputs have associated labels; CSV and clipboard failures are explicit. |
| Debugger | Side-tab and full overlay; provider/key matrix, event filters/sorts/search, request/response detail, task board, file changes, and redacted cURL copy. Clickable rows support Enter/Space and visible focus. |
| Live tab | Sandboxed preview frame, interaction shield, runtime status, logs, reload/command controls, and capped probe loop. Spin and pulse animations respect reduced-motion preferences. |
| Editor assist | Positioned Ctrl+K patch dialog, Ghost Text overlay, and NES chip/action. Assist proposals clear on file/content movement and on plugin teardown. |
| Responsive/accessibility refinements | On narrow screens the Copilot panel overlays rather than collapses into the editor; controls have names, keyboard support, visible focus, and plugin buttons meet a 24 px minimum target. Plugin-muted copy is brightened for normal-text contrast, and motion respects reduced-motion preferences. Existing dark/gold hierarchy remains unchanged. |

## Deterministic coordination rules

The planning board requests proposals from active provider pods, then a chair model synthesizes one blueprint and task graph. This is structured synthesis, not a vote or factual consensus. Deterministic graph/workspace checks determine whether work may proceed; model narrative is not validation.

1. Missing or duplicate task IDs, unknown dependencies, ambiguous references, or cycles block the affected plan rather than being silently repaired.
2. A task is ready only when every prerequisite is `done`; failed/blocked dependencies never count as success.
3. Every parsed blueprint file must be assigned to a task; uncovered paths receive a deterministic task. Multi-file task ownership is split into sequential one-file tasks.
4. Declared task file scopes are enforced. Unscoped work is serialized against scoped writers.
5. Research micro-steps are read-only. Ask and explicitly read-only worker steps cannot write.
6. Native provider tools and text-protocol fallback share the dispatcher and path/write-scope checks.
7. File verification failures stay visible on tasks; failed work is retried with its error evidence and is never reported as success without passing verification. Write-required micro-plans must include a develop/work phase or fall back to a deterministic implementation-and-verification sequence.
8. PM recovery is bounded. Exhausted or user-stopped tasks remain explicitly incomplete, and final status reports their reasons instead of claiming the task list is complete.
9. Native tool calls remaining after the per-step or per-task round limit fail the task explicitly instead of being silently dropped.
10. Heuristic circular-import and orphan-file findings are surfaced for review but do not alone trigger automatic rewrites or block the final status.

## Known boundaries and residual risks

- The semantic index and repository map are bounded for responsiveness and report partial coverage; neither is a full language-server index.
- Syntax checks are implemented for JSON, JavaScript/MJS, CSS brace balance, and a basic HTML closure condition. Wiring checks are heuristic and focus on web projects; other languages can be edited but do not receive equivalent compiler/type validation.
- The live preview currently uses `sandbox="allow-scripts allow-same-origin"` because the module bundler creates Blob URLs in the parent context. This permits preview code to reach same-origin editor storage; it is not a safe boundary for untrusted projects. Removing `allow-same-origin` breaks the existing Blob-module imports, so genuine isolation needs a redesigned loader, not a token-only change.
- Provider APIs, CORS/proxy configuration, model limits, and model output quality remain external variables. Retrying alternatives cannot guarantee delivery or correctness.
- Preview is not an operating-system sandbox. Code that users explicitly accept and execute may still have effects outside the editor's modeled checks.

## Focused checks

Run the deterministic helper tests with Node.js:

```text
node --test copilot_plugin.test.mjs
```

They cover path normalization and sensitivity, task write scopes, Ask/read-only write denial, bounded numeric settings, invalid dependency graphs, readiness after successful or failed prerequisites, bounded retry eligibility, cancellation exclusion, dependent-task reopening, whole-project routing, micro-plan requirements, preview asset resolution, wiring-blocker classification, project profile discovery, resumable task revalidation, provider failure classification, validation result normalization, failed/unrun-check aggregation, blueprint file coverage, task splitting, and compact graph encoding.
