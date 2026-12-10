# `copilot_plugin.js` source index

Generated from the current source (9470 lines): 234 named function-like declarations, 149 injected CSS rule/at-rule starts, 90 inline-style-bearing lines, and 121 event-binding lines. This is a location crosswalk; responsibilities and UX goals are described in [`COPILOT_ARCHITECTURE.md`](COPILOT_ARCHITECTURE.md).

## Named function-like declarations

| Line | Name | Source section |
| ---: | --- | --- |
| 27 | `isSensitiveCopilotPath` | Module setup and top-level helpers |
| 30 | `normalizeCopilotPath` | Module setup and top-level helpers |
| 47 | `normalizeCopilotCheckpointEntry` | Module setup and top-level helpers |
| 52 | `normalizeCopilotCheckpointPaths` | Module setup and top-level helpers |
| 70 | `createCopilotWritePathGuard` | Module setup and top-level helpers |
| 82 | `canCopilotWrite` | Module setup and top-level helpers |
| 85 | `clampCopilotInteger` | Module setup and top-level helpers |
| 90 | `copilotLiveModuleSpecifier` | Module setup and top-level helpers |
| 92 | `encodeCopilotLiveModuleDataUrl` | Module setup and top-level helpers |
| 103 | `inspectTaskGraph` | Module setup and top-level helpers |
| 115 | `addIssue` | Module setup and top-level helpers |
| 151 | `visit` | Module setup and top-level helpers |
| 198 | `normalizeCopilotTask` | Module setup and top-level helpers |
| 234 | `hasCopilotTaskVerificationEvidence` | Module setup and top-level helpers |
| 241 | `getCopilotTaskIdentityKey` | Module setup and top-level helpers |
| 258 | `encodeCopilotTaskGraph` | Module setup and top-level helpers |
| 295 | `validateCopilotTaskMutation` | Module setup and top-level helpers |
| 313 | `reopenCopilotTaskDependents` | Module setup and top-level helpers |
| 336 | `getCopilotActiveTaskDependents` | Module setup and top-level helpers |
| 359 | `getReadyTaskIndexes` | Module setup and top-level helpers |
| 377 | `getFailedTaskDependencies` | Module setup and top-level helpers |
| 399 | `canCopilotTaskTransition` | Module setup and top-level helpers |
| 406 | `getRecoverableTaskIndexes` | Module setup and top-level helpers |
| 417 | `getUnblockedTaskIndexes` | Module setup and top-level helpers |
| 442 | `extractBlueprintFileSpecs` | Module setup and top-level helpers |
| 482 | `getUnassignedBlueprintFiles` | Module setup and top-level helpers |
| 497 | `splitMultiFileTasks` | Module setup and top-level helpers |
| 519 | `terminalId` | Module setup and top-level helpers |
| 546 | `ensureCopilotBlueprintTaskCoverage` | Module setup and top-level helpers |
| 573 | `getCopilotProjectPlanIssues` | Module setup and top-level helpers |
| 614 | `encodeCopilotProjectGraph` | Module setup and top-level helpers |
| 665 | `isWholeProjectRequest` | Module setup and top-level helpers |
| 670 | `normalizeCopilotMicroPlan` | Module setup and top-level helpers |
| 685 | `resolveCopilotVfsPath` | Module setup and top-level helpers |
| 702 | `hasCopilotBlockingWiringIssues` | Module setup and top-level helpers |
| 713 | `summarizeCopilotProjectProfile` | Module setup and top-level helpers |
| 775 | `classifyCopilotProviderFailure` | Module setup and top-level helpers |
| 788 | `extractCopilotSseData` | Module setup and top-level helpers |
| 798 | `hashCopilotFileContent` | Module setup and top-level helpers |
| 808 | `prepareCopilotResumeTasks` | Module setup and top-level helpers |
| 847 | `getCopilotFailedValidationChecks` | Module setup and top-level helpers |
| 856 | `getCopilotUnrunValidationChecks` | Module setup and top-level helpers |
| 863 | `normalizeCopilotValidationResult` | Module setup and top-level helpers |
| 966 | `workspaceMemoryName` | 1. IndexedDB + Storage Hybrid Persistence |
| 967 | `workspaceMemoryScope` | 1. IndexedDB + Storage Hybrid Persistence |
| 971 | `resolveWorkspaceMemoryScope` | 1. IndexedDB + Storage Hybrid Persistence |
| 996 | `hashWorkspaceScope` | 1. IndexedDB + Storage Hybrid Persistence |
| 1004 | `emptyProjectMemory` | 1. IndexedDB + Storage Hybrid Persistence |
| 1018 | `loadProjectMemory` | 1. IndexedDB + Storage Hybrid Persistence |
| 1051 | `updateProjectReviewGate` | 1. IndexedDB + Storage Hybrid Persistence |
| 1072 | `ensureProjectMemory` | 1. IndexedDB + Storage Hybrid Persistence |
| 1083 | `projectMemoryDigest` | 1. IndexedDB + Storage Hybrid Persistence |
| 1107 | `saveProjectRunCheckpoint` | 1. IndexedDB + Storage Hybrid Persistence |
| 1176 | `loadProjectRunCheckpoint` | 1. IndexedDB + Storage Hybrid Persistence |
| 1189 | `scheduleProjectRunCheckpoint` | 1. IndexedDB + Storage Hybrid Persistence |
| 1199 | `updateProjectMemory` | 1. IndexedDB + Storage Hybrid Persistence |
| 1200 | `write` | 1. IndexedDB + Storage Hybrid Persistence |
| 1303 | `makeSession` | 1. IndexedDB + Storage Hybrid Persistence |
| 1392 | `activeSession` | 1. IndexedDB + Storage Hybrid Persistence |
| 1403 | `persistNow` | 1. IndexedDB + Storage Hybrid Persistence |
| 1421 | `persist` | 1. IndexedDB + Storage Hybrid Persistence |
| 1426 | `onBeforeUnload` | 1. IndexedDB + Storage Hybrid Persistence |
| 1432 | `esc` | 1. IndexedDB + Storage Hybrid Persistence |
| 1435 | `copyToClipboard` | 1. IndexedDB + Storage Hybrid Persistence |
| 1447 | `maskKey` | 1. IndexedDB + Storage Hybrid Persistence |
| 1448 | `estTokens` | 1. IndexedDB + Storage Hybrid Persistence |
| 1458 | `redactPersistedText` | 2. Secret Redaction & Debugger Telemetry Helpers |
| 1461 | `redactSecrets` | 2. Secret Redaction & Debugger Telemetry Helpers |
| 1468 | `getKeyBadge` | 2. Secret Redaction & Debugger Telemetry Helpers |
| 1490 | `scheduleDbgRefresh` | 2. Secret Redaction & Debugger Telemetry Helpers |
| 1500 | `pushDbgLog` | 2. Secret Redaction & Debugger Telemetry Helpers |
| 1532 | `getNoticeBoard` | 2A. Persistent Notice Board (Copilot's Live Session Memory) & Working Set |
| 1538 | `noticeSig` | 2A. Persistent Notice Board (Copilot's Live Session Memory) & Working Set |
| 1540 | `postNotice` | 2A. Persistent Notice Board (Copilot's Live Session Memory) & Working Set |
| 1595 | `pinNotice` | 2A. Persistent Notice Board (Copilot's Live Session Memory) & Working Set |
| 1604 | `clearNoticeBoard` | 2A. Persistent Notice Board (Copilot's Live Session Memory) & Working Set |
| 1611 | `noticeBoardDigest` | 2A. Persistent Notice Board (Copilot's Live Session Memory) & Working Set |
| 1626 | `addToWorkingSet` | 2A. Persistent Notice Board (Copilot's Live Session Memory) & Working Set |
| 1642 | `removeFromWorkingSet` | 2A. Persistent Notice Board (Copilot's Live Session Memory) & Working Set |
| 1648 | `syncWorkingSetForEdit` | 2A. Persistent Notice Board (Copilot's Live Session Memory) & Working Set |
| 1672 | `normalizeService` | 3. Dual CSV Import & Benchmark Storage Sync |
| 1689 | `cleanToken` | 3. Dual CSV Import & Benchmark Storage Sync |
| 1699 | `detectKeyService` | 3. Dual CSV Import & Benchmark Storage Sync |
| 1711 | `parseCsv` | 3. Dual CSV Import & Benchmark Storage Sync |
| 1745 | `importBenchmarkCsv` | 3. Dual CSV Import & Benchmark Storage Sync |
| 1749 | `col` | 3. Dual CSV Import & Benchmark Storage Sync |
| 1803 | `importKeysCsv` | 3. Dual CSV Import & Benchmark Storage Sync |
| 1838 | `syncFromBenchmark` | 3. Dual CSV Import & Benchmark Storage Sync |
| 1877 | `tokenizeCode` | 4. Live Repo Map, Dependency Graph, BM25 Index & Cross-File Verifier |
| 1884 | `resolveRelPath` | 4. Live Repo Map, Dependency Graph, BM25 Index & Cross-File Verifier |
| 1897 | `parseFileConnections` | 4. Live Repo Map, Dependency Graph, BM25 Index & Cross-File Verifier |
| 2035 | `outlineOf` | 4. Live Repo Map, Dependency Graph, BM25 Index & Cross-File Verifier |
| 2073 | `buildRepoMap` | 4. Live Repo Map, Dependency Graph, BM25 Index & Cross-File Verifier |
| 2139 | `discoverProjectProfile` | 4. Live Repo Map, Dependency Graph, BM25 Index & Cross-File Verifier |
| 2158 | `getImpactNeighbors` | 4. Live Repo Map, Dependency Graph, BM25 Index & Cross-File Verifier |
| 2180 | `findEnclosingBlock` | 4. Live Repo Map, Dependency Graph, BM25 Index & Cross-File Verifier |
| 2303 | `findReferences` | 4. Live Repo Map, Dependency Graph, BM25 Index & Cross-File Verifier |
| 2328 | `keysFor` | 5. Service Pods, Streaming SSE, Native Tools & Key Rotation |
| 2329 | `cdKey` | 5. Service Pods, Streaming SSE, Native Tools & Key Rotation |
| 2331 | `isCooling` | 5. Service Pods, Streaming SSE, Native Tools & Key Rotation |
| 2340 | `setCooling` | 5. Service Pods, Streaming SSE, Native Tools & Key Rotation |
| 2365 | `trackReliability` | 5. Service Pods, Streaming SSE, Native Tools & Key Rotation |
| 2374 | `modelCapabilities` | 5. Service Pods, Streaming SSE, Native Tools & Key Rotation |
| 2384 | `tierScore` | 5. Service Pods, Streaming SSE, Native Tools & Key Rotation |
| 2422 | `roleTierProfile` | 5. Service Pods, Streaming SSE, Native Tools & Key Rotation |
| 2424 | `pruneExpiredCooldowns` | 5. Service Pods, Streaming SSE, Native Tools & Key Rotation |
| 2463 | `score` | 5. Service Pods, Streaming SSE, Native Tools & Key Rotation |
| 2486 | `getActiveServicePods` | 5. Service Pods, Streaming SSE, Native Tools & Key Rotation |
| 2580 | `estimateCostUsd` | 5. Service Pods, Streaming SSE, Native Tools & Key Rotation |
| 2593 | `redactMsgText` | 5. Service Pods, Streaming SSE, Native Tools & Key Rotation |
| 2595 | `flattenConversation` | 5. Service Pods, Streaming SSE, Native Tools & Key Rotation |
| 2609 | `toOpenAiConv` | 5. Service Pods, Streaming SSE, Native Tools & Key Rotation |
| 2636 | `toGeminiConv` | 5. Service Pods, Streaming SSE, Native Tools & Key Rotation |
| 2676 | `callModel` | 5. Service Pods, Streaming SSE, Native Tools & Key Rotation |
| 2679 | `onAbort` | 5. Service Pods, Streaming SSE, Native Tools & Key Rotation |
| 2689 | `wrapUrl` | 5. Service Pods, Streaming SSE, Native Tools & Key Rotation |
| 2745 | `buildCurl` | 5. Service Pods, Streaming SSE, Native Tools & Key Rotation |
| 2754 | `buildBody` | 5. Service Pods, Streaming SSE, Native Tools & Key Rotation |
| 2831 | `sendFetch` | 5. Service Pods, Streaming SSE, Native Tools & Key Rotation |
| 2893 | `processSsePayload` | 5. Service Pods, Streaming SSE, Native Tools & Key Rotation |
| 2962 | `text` | 5. Service Pods, Streaming SSE, Native Tools & Key Rotation |
| 3149 | `microBackoff` | 5. Service Pods, Streaming SSE, Native Tools & Key Rotation |
| 3152 | `attemptPool` | 5. Service Pods, Streaming SSE, Native Tools & Key Rotation |
| 3231 | `probeProviderHealth` | 5. Service Pods, Streaming SSE, Native Tools & Key Rotation |
| 3293 | `numberLines` | 6. Deterministic Code Stack: 3-Tier Patch, Cross-File Verifier & Stitcher |
| 3302 | `computeDiff` | 6. Deterministic Code Stack: 3-Tier Patch, Cross-File Verifier & Stitcher |
| 3377 | `strSim` | 6. Deterministic Code Stack: 3-Tier Patch, Cross-File Verifier & Stitcher |
| 3389 | `applyPatch` | 6. Deterministic Code Stack: 3-Tier Patch, Cross-File Verifier & Stitcher |
| 3443 | `checkSyntax` | 6. Deterministic Code Stack: 3-Tier Patch, Cross-File Verifier & Stitcher |
| 3475 | `hasLazyPlaceholders` | 6. Deterministic Code Stack: 3-Tier Patch, Cross-File Verifier & Stitcher |
| 3479 | `verifyProjectWiring` | 6. Deterministic Code Stack: 3-Tier Patch, Cross-File Verifier & Stitcher |
| 3559 | `dfsCycle` | 6. Deterministic Code Stack: 3-Tier Patch, Cross-File Verifier & Stitcher |
| 3613 | `wiringNoticeText` | 6. Deterministic Code Stack: 3-Tier Patch, Cross-File Verifier & Stitcher |
| 3626 | `isLikelyFilePath` | 6. Deterministic Code Stack: 3-Tier Patch, Cross-File Verifier & Stitcher |
| 3631 | `parseResponse` | 6. Deterministic Code Stack: 3-Tier Patch, Cross-File Verifier & Stitcher |
| 3771 | `completeTruncatedFile` | 6. Deterministic Code Stack: 3-Tier Patch, Cross-File Verifier & Stitcher |
| 3801 | `loadRules` | 7. Rules, Prompt Files, Dependency-Aware Context & Multi-Turn History |
| 3827 | `getCustomPromptFiles` | 7. Rules, Prompt Files, Dependency-Aware Context & Multi-Turn History |
| 3830 | `expandSlash` | 7. Rules, Prompt Files, Dependency-Aware Context & Multi-Turn History |
| 3865 | `expandWorkspaceQuery` | 7. Rules, Prompt Files, Dependency-Aware Context & Multi-Turn History |
| 3883 | `maybeSummarizeHistory` | 7. Rules, Prompt Files, Dependency-Aware Context & Multi-Turn History |
| 3909 | `gatherContext` | 7. Rules, Prompt Files, Dependency-Aware Context & Multi-Turn History |
| 4000 | `gatherTaskDependencyContext` | 7. Rules, Prompt Files, Dependency-Aware Context & Multi-Turn History |
| 4060 | `relevanceScore` | 7. Rules, Prompt Files, Dependency-Aware Context & Multi-Turn History |
| 4161 | `selectProjectApproach` | 7A. Silent Multi-Approach Engineering Registry & Lightweight Router |
| 4235 | `expandMicroTaskList` | 7A. Silent Multi-Approach Engineering Registry & Lightweight Router |
| 4301 | `buildWorkerSystemPrompt` | 7A. Silent Multi-Approach Engineering Registry & Lightweight Router |
| 4354 | `writeThroughEditorOrFs` | 8. Apply/Undo with Native Editor Ctrl+Z Support & Checkpoints |
| 4369 | `applyChange` | 8. Apply/Undo with Native Editor Ctrl+Z Support & Checkpoints |
| 4386 | `undoChange` | 8. Apply/Undo with Native Editor Ctrl+Z Support & Checkpoints |
| 4401 | `restoreToCheckpoint` | 8. Apply/Undo with Native Editor Ctrl+Z Support & Checkpoints |
| 4431 | `undoLastTurn` | 8. Apply/Undo with Native Editor Ctrl+Z Support & Checkpoints |
| 4464 | `withFileLocks` | 9. Board of Experts, Blueprint Contract, Verification & Persevering Workers |
| 4484 | `parseBoardSynthesis` | 9. Board of Experts, Blueprint Contract, Verification & Persevering Workers |
| 4556 | `transitionTask` | 9A. Task List State Machine, Deterministic Verifier & Unified Tool Executor |
| 4599 | `makeBoardTask` | 9A. Task List State Machine, Deterministic Verifier & Unified Tool Executor |
| 4621 | `verifyTaskFiles` | 9A. Task List State Machine, Deterministic Verifier & Unified Tool Executor |
| 4644 | `withLiveTab` | 9A. Task List State Machine, Deterministic Verifier & Unified Tool Executor |
| 4650 | `executeAgentTool` | 9A. Task List State Machine, Deterministic Verifier & Unified Tool Executor |
| 5079 | `readFile` | 9A. Task List State Machine, Deterministic Verifier & Unified Tool Executor |
| 5101 | `stageCreateOrStitch` | 9A. Task List State Machine, Deterministic Verifier & Unified Tool Executor |
| 5153 | `stageEdit` | 9A. Task List State Machine, Deterministic Verifier & Unified Tool Executor |
| 5189 | `buildTurnOnePrompt` | 9A. Task List State Machine, Deterministic Verifier & Unified Tool Executor |
| 5206 | `buildDeltaPrompt` | 9A. Task List State Machine, Deterministic Verifier & Unified Tool Executor |
| 5519 | `runBoardOfExperts` | 9A. Task List State Machine, Deterministic Verifier & Unified Tool Executor |
| 5630 | `planScore` | 9A. Task List State Machine, Deterministic Verifier & Unified Tool Executor |
| 5683 | `runPmOversightReview` | 9A. Task List State Machine, Deterministic Verifier & Unified Tool Executor |
| 5687 | `uniqueTaskId` | 9A. Task List State Machine, Deterministic Verifier & Unified Tool Executor |
| 5815 | `pushLiveLog` | 9B. Autonomous Live AI Tab, ES-Module Bundler & Deterministic Probe Engine |
| 5832 | `resolveAssetPath` | 9B. Autonomous Live AI Tab, ES-Module Bundler & Deterministic Probe Engine |
| 5850 | `buildLiveBundle` | 9B. Autonomous Live AI Tab, ES-Module Bundler & Deterministic Probe Engine |
| 5862 | `readAny` | 9B. Autonomous Live AI Tab, ES-Module Bundler & Deterministic Probe Engine |
| 5866 | `moduleDataUrlFor` | 9B. Autonomous Live AI Tab, ES-Module Bundler & Deterministic Probe Engine |
| 6001 | `mimeFor` | 9B. Autonomous Live AI Tab, ES-Module Bundler & Deterministic Probe Engine |
| 6029 | `push` | 9B. Autonomous Live AI Tab, ES-Module Bundler & Deterministic Probe Engine |
| 6042 | `highlight` | 9B. Autonomous Live AI Tab, ES-Module Bundler & Deterministic Probe Engine |
| 6050 | `getSnap` | 9B. Autonomous Live AI Tab, ES-Module Bundler & Deterministic Probe Engine |
| 6139 | `closeLiveTab` | 9B. Autonomous Live AI Tab, ES-Module Bundler & Deterministic Probe Engine |
| 6146 | `reloadLiveFrame` | 9B. Autonomous Live AI Tab, ES-Module Bundler & Deterministic Probe Engine |
| 6153 | `done` | 9B. Autonomous Live AI Tab, ES-Module Bundler & Deterministic Probe Engine |
| 6163 | `openLiveTab` | 9B. Autonomous Live AI Tab, ES-Module Bundler & Deterministic Probe Engine |
| 6207 | `sendLiveCmd` | 9B. Autonomous Live AI Tab, ES-Module Bundler & Deterministic Probe Engine |
| 6216 | `onMsg` | 9B. Autonomous Live AI Tab, ES-Module Bundler & Deterministic Probe Engine |
| 6227 | `onLiveEvtMessage` | 9B. Autonomous Live AI Tab, ES-Module Bundler & Deterministic Probe Engine |
| 6236 | `liveErrSig` | 9B. Autonomous Live AI Tab, ES-Module Bundler & Deterministic Probe Engine |
| 6244 | `runLiveProbeAndFixLoop` | 9B. Autonomous Live AI Tab, ES-Module Bundler & Deterministic Probe Engine |
| 6482 | `runTurn` | 9B. Autonomous Live AI Tab, ES-Module Bundler & Deterministic Probe Engine |
| 6639 | `setTaskSummary` | 9B. Autonomous Live AI Tab, ES-Module Bundler & Deterministic Probe Engine |
| 6645 | `reopenRecoverableTasks` | 9B. Autonomous Live AI Tab, ES-Module Bundler & Deterministic Probe Engine |
| 6661 | `executeTaskQueue` | 9B. Autonomous Live AI Tab, ES-Module Bundler & Deterministic Probe Engine |
| 6964 | `followUpKey` | 9B. Autonomous Live AI Tab, ES-Module Bundler & Deterministic Probe Engine |
| 7035 | `describeWiringIssues` | 9B. Autonomous Live AI Tab, ES-Module Bundler & Deterministic Probe Engine |
| 7194 | `resumeLastProjectRun` | 9B. Autonomous Live AI Tab, ES-Module Bundler & Deterministic Probe Engine |
| 7243 | `openInlineEdit` | 10. Multi-Turn Ctrl+K Inline Edit, Ghost Text & Next Edit Suggestions (NES) |
| 7281 | `close` | 10. Multi-Turn Ctrl+K Inline Edit, Ghost Text & Next Edit Suggestions (NES) |
| 7374 | `clearGhost` | 10. Multi-Turn Ctrl+K Inline Edit, Ghost Text & Next Edit Suggestions (NES) |
| 7380 | `clearNes` | 10. Multi-Turn Ctrl+K Inline Edit, Ghost Text & Next Edit Suggestions (NES) |
| 7386 | `drawGhost` | 10. Multi-Turn Ctrl+K Inline Edit, Ghost Text & Next Edit Suggestions (NES) |
| 7406 | `drawNes` | 10. Multi-Turn Ctrl+K Inline Edit, Ghost Text & Next Edit Suggestions (NES) |
| 7419 | `applyNes` | 10. Multi-Turn Ctrl+K Inline Edit, Ghost Text & Next Edit Suggestions (NES) |
| 7454 | `triggerGhost` | 10. Multi-Turn Ctrl+K Inline Edit, Ghost Text & Next Edit Suggestions (NES) |
| 7516 | `triggerNes` | 10. Multi-Turn Ctrl+K Inline Edit, Ghost Text & Next Edit Suggestions (NES) |
| 7582 | `onEditorClick` | 10. Multi-Turn Ctrl+K Inline Edit, Ghost Text & Next Edit Suggestions (NES) |
| 7583 | `onEditorScroll` | 10. Multi-Turn Ctrl+K Inline Edit, Ghost Text & Next Edit Suggestions (NES) |
| 7844 | `formatMarkdown` | 12. Chat UI, Queue Bar, Stacked Keep/Undo Dock & Session Management |
| 7863 | `updateHeaderMeta` | 12. Chat UI, Queue Bar, Stacked Keep/Undo Dock & Session Management |
| 7872 | `updateUiBars` | 12. Chat UI, Queue Bar, Stacked Keep/Undo Dock & Session Management |
| 7886 | `renderQueueBar` | 12. Chat UI, Queue Bar, Stacked Keep/Undo Dock & Session Management |
| 7911 | `renderPendingImages` | 12. Chat UI, Queue Bar, Stacked Keep/Undo Dock & Session Management |
| 7932 | `renderNoticeBoard` | 12. Chat UI, Queue Bar, Stacked Keep/Undo Dock & Session Management |
| 7967 | `renderWorkingSet` | 12. Chat UI, Queue Bar, Stacked Keep/Undo Dock & Session Management |
| 8005 | `getActiveDockChanges` | 12. Chat UI, Queue Bar, Stacked Keep/Undo Dock & Session Management |
| 8016 | `renderChangesDock` | 12. Chat UI, Queue Bar, Stacked Keep/Undo Dock & Session Management |
| 8126 | `renderMessages` | 12. Chat UI, Queue Bar, Stacked Keep/Undo Dock & Session Management |
| 8303 | `refreshSessionSelect` | 12. Chat UI, Queue Bar, Stacked Keep/Undo Dock & Session Management |
| 8314 | `getFilteredDbgLogs` | 13. Integrated Full-Telemetry Debugger Console |
| 8346 | `getActiveCooldowns` | 13. Integrated Full-Telemetry Debugger Console |
| 8357 | `closeFullDebugger` | 13. Integrated Full-Telemetry Debugger Console |
| 8364 | `renderFullDebuggerContent` | 13. Integrated Full-Telemetry Debugger Console |
| 8451 | `jumpToKey` | 13. Integrated Full-Telemetry Debugger Console |
| 8477 | `renderRows` | 13. Integrated Full-Telemetry Debugger Console |
| 8479 | `rowHtml` | 13. Integrated Full-Telemetry Debugger Console |
| 8573 | `bindSel` | 13. Integrated Full-Telemetry Debugger Console |
| 8607 | `selectLog` | 13. Integrated Full-Telemetry Debugger Console |
| 8668 | `mountFullDebugger` | 13. Integrated Full-Telemetry Debugger Console |
| 8719 | `csvEsc` | 13. Integrated Full-Telemetry Debugger Console |
| 8755 | `toggleFullDebugger` | 13. Integrated Full-Telemetry Debugger Console |
| 8760 | `renderRightDebugTab` | 13. Integrated Full-Telemetry Debugger Console |
| 8831 | `openSetupModal` | 14. Setup Modal & Panel Registration |
| 8978 | `refreshModelSelect` | 14. Setup Modal & Panel Registration |
| 9095 | `setSendMenuOpen` | 14. Setup Modal & Panel Registration |
| 9100 | `submitPrompt` | 14. Setup Modal & Panel Registration |
| 9193 | `addImageFile` | 14. Setup Modal & Panel Registration |
| 9407 | `readHydratedValue` | 15. Events, Toolbar, Menu, Status Bar & Async Hydration |

## Injected CSS rule and at-rule starts

| Line | Selector / at-rule |
| ---: | --- |
| 7663 | `.pane-right-plugin` |
| 7664 | `@media (max-width: 680px)` |
| 7665 | `.workbench` |
| 7666 | `.pane-right-plugin:has(.cp-shell)` |
| 7675 | `.cp-head, .cp-head-actions` |
| 7676 | `.cp-head-actions` |
| 7678 | `.pane-right-plugin:has(.cp-shell) button` |
| 7679 | `.cp-shell, .dbg-wrap, .dbg-mini, .cp-live-wrap, .cp-inline-k, .cp-ghost, .cp-nes` |
| 7681 | `.cp-shell select, .cp-shell .cp-autokeep` |
| 7683 | `.cp-inline-k .micro-btn, .cp-nes .micro-btn` |
| 7684 | `.cp-shell` |
| 7685 | `.cp-head` |
| 7686 | `.cp-title` |
| 7687 | `.cp-head-actions` |
| 7688 | `.cp-spin` |
| 7689 | `@keyframes cpSpin` |
| 7690 | `.cp-working` |
| 7691 | `.cp-stream` |
| 7692 | `.cp-bubble` |
| 7693 | `.cp-bubble.user` |
| 7694 | `.cp-bubble.assistant` |
| 7695 | `.cp-user-bar` |
| 7696 | `.cp-refs` |
| 7697 | `.cp-refs summary` |
| 7698 | `.cp-refs summary:hover` |
| 7699 | `.cp-refs-list` |
| 7700 | `.cp-critique` |
| 7701 | `.cp-critique-hdr` |
| 7702 | `.cp-task-done` |
| 7703 | `.cp-task-run` |
| 7704 | `.cp-task-fail` |
| 7705 | `.cp-msg-files` |
| 7706 | `.cp-msg-file-pill` |
| 7707 | `.cp-msg-file-pill:hover` |
| 7708 | `.cp-msg-file-pill:focus-visible, .cp-diff-file:focus-visible, .cp-refs summary:focus-visible, .dbg-table tr.clickable:focus-visible` |
| 7709 | `.cp-code` |
| 7710 | `.cp-code-bar` |
| 7711 | `.cp-code pre` |
| 7714 | `.cp-dock` |
| 7715 | `.cp-dock-head` |
| 7716 | `.cp-dock-title` |
| 7717 | `.cp-dock-list` |
| 7718 | `.cp-diff` |
| 7719 | `.cp-diff-bar` |
| 7720 | `.cp-diff-file` |
| 7721 | `button.cp-diff-file` |
| 7722 | `.cp-diff-file:hover` |
| 7723 | `.cp-diff-lines` |
| 7724 | `.dl` |
| 7725 | `.dl.hdr` |
| 7726 | `.dl.del` |
| 7727 | `.dl.add` |
| 7728 | `.dl.ctx` |
| 7731 | `.cp-queue-bar` |
| 7732 | `.cp-queue-item` |
| 7733 | `.cp-box` |
| 7734 | `.cp-box:focus-within` |
| 7735 | `.cp-ctx-row` |
| 7736 | `.cp-ctx-chip` |
| 7737 | `.cp-img-strip` |
| 7738 | `.cp-img-pill` |
| 7739 | `.cp-textarea` |
| 7740 | `.cp-box-foot` |
| 7741 | `.cp-sel-mini` |
| 7742 | `.cp-autokeep` |
| 7743 | `.cp-autokeep.on` |
| 7744 | `.cp-autokeep input` |
| 7745 | `.cp-split-send` |
| 7746 | `.cp-split-send > button:first-child` |
| 7747 | `.cp-send-dd-btn` |
| 7748 | `.cp-send-menu` |
| 7749 | `.cp-at-pop` |
| 7750 | `.cp-at-opt` |
| 7751 | `.cp-at-opt:hover` |
| 7752 | `.cp-inline-k` |
| 7753 | `.cp-ghost` |
| 7754 | `.cp-ghost.wrap-on` |
| 7755 | `.cp-ghost-in` |
| 7756 | `.cp-ghost-box` |
| 7757 | `.cp-ghost-tip` |
| 7758 | `.cp-nes` |
| 7759 | `.cp-nes-badge` |
| 7760 | `.cp-nes-txt` |
| 7763 | `.cp-live-wrap` |
| 7764 | `.cp-live-head` |
| 7765 | `.cp-live-badge` |
| 7766 | `.cp-live-dot` |
| 7767 | `@keyframes cpPulse` |
| 7768 | `@media (prefers-reduced-motion: reduce)` |
| 7769 | `.cp-spin, .cp-live-dot` |
| 7771 | `.cp-live-body` |
| 7772 | `.cp-live-stage` |
| 7773 | `.cp-live-shield` |
| 7774 | `.cp-live-side` |
| 7775 | `.cp-live-feed` |
| 7776 | `.cp-live-log` |
| 7777 | `.cp-live-log.ok` |
| 7778 | `.cp-live-log.warn` |
| 7779 | `.cp-live-log.error` |
| 7782 | `.dbg-wrap` |
| 7783 | `.dbg-head` |
| 7784 | `.dbg-title` |
| 7785 | `.dbg-tabs` |
| 7786 | `.dbg-tab` |
| 7787 | `.dbg-tab.active` |
| 7788 | `.dbg-stats` |
| 7789 | `.dbg-stat` |
| 7790 | `.dbg-stat-lbl` |
| 7791 | `.dbg-stat-val` |
| 7792 | `.dbg-toolbar` |
| 7793 | `.dbg-sel` |
| 7794 | `.dbg-split` |
| 7795 | `.dbg-table-wrap` |
| 7796 | `.dbg-table` |
| 7797 | `.dbg-table th, .dbg-table td` |
| 7798 | `.dbg-table th` |
| 7799 | `.dbg-table tr.clickable` |
| 7800 | `.dbg-table tr.clickable:hover` |
| 7801 | `.dbg-table tr.selected` |
| 7802 | `.dbg-group-row td` |
| 7803 | `.dbg-detail` |
| 7804 | `.dbg-pre` |
| 7805 | `.dbg-pill` |
| 7806 | `.dbg-ok` |
| 7807 | `.dbg-warn` |
| 7808 | `.dbg-err` |
| 7809 | `.dbg-muted` |
| 7810 | `.dbg-mini` |
| 7813 | `.cp-notice` |
| 7814 | `.cp-notice-head` |
| 7815 | `.cp-notice-title` |
| 7816 | `.cp-notice-sub` |
| 7817 | `.cp-notice-list` |
| 7818 | `.cp-notice-item` |
| 7819 | `.cp-notice-kind` |
| 7820 | `.cp-notice-kind.k-DECISION, .cp-notice-kind.k-CONTRACT` |
| 7821 | `.cp-notice-kind.k-WARNING` |
| 7822 | `.cp-notice-kind.k-BUG_FIX` |
| 7823 | `.cp-notice-kind.k-DISCOVERY` |
| 7824 | `.cp-notice-txt` |
| 7825 | `.cp-notice-item.pinned .cp-notice-txt` |
| 7826 | `.cp-task-verify` |
| 7827 | `.cp-task-block` |
| 7828 | `.cp-wset` |
| 7829 | `.cp-wset-lbl` |
| 7830 | `.cp-wset-chips` |
| 7831 | `.cp-wset-chip` |
| 7832 | `.cp-wset-chip .micro-btn` |
| 7833 | `#cp-note-btn.has, #cp-wset-btn.has` |

## Inline style locations

| Line | Source excerpt |
| ---: | --- |
| 6176 | `<span id="cp-live-act" style="font-family:var(--font-mono);font-size:11px;color:var(--gold-bright);flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(liveStat` |
| 6177 | `<span id="cp-live-meta" style="font-family:var(--font-mono);font-size:10.5px;color:var(--text-dim);">Probes: 0 • Live Fixes: 0</span>` |
| 6179 | `<button class="btn-danger-outline" id="cp-live-stop" style="padding:2px 8px;font-size:10.5px;">Stop AI</button>` |
| 6184 | `<iframe id="cp-live-frame" title="Copilot live project preview" sandbox="allow-scripts" style="width:100%;height:100%;border:none;background:#fff;pointer-events:none;"></iframe>` |
| 6188 | `<div style="font-size:10px;font-weight:600;letter-spacing:0.06em;color:var(--gold);border-bottom:1px solid var(--border);padding-bottom:4px;">LIVE TELEMETRY &amp; FIX FEED</div>` |
| 7268 | `<div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;">` |
| 7269 | `<span style="color:var(--gold);font-weight:600;">Copilot Inline Edit</span>` |
| 7270 | `<span style="color:var(--text-muted);font-family:var(--font-mono);">${esc(file)} • L${sLine}${eLine > sLine ? &#96;–${eLine}&#96; : ''}</span>` |
| 7273 | `<div style="display:flex;gap:6px;">` |
| 7334 | `<div class="cp-diff" style="margin-top:4px;">` |
| 7336 | `<div style="display:flex;justify-content:flex-end;gap:6px;padding:6px;">` |
| 7358 | `outEl.innerHTML = &#96;<div style="color:var(--danger);font-size:11px;padding-top:4px;">${esc(err.message)}</div>&#96;;` |
| 7399 | `&#96;<span style="visibility:hidden">${esc(before)}</span><span class="cp-ghost-in">${esc(lines[0])}</span>&#96; +` |
| 7411 | `<button class="btn-gold-sm" id="nes-go" type="button" style="padding:1px 6px;font-size:10px;">Jump &amp; Apply (Tab)</button>` |
| 7853 | `.replace(/&#96;([^&#96;]+)&#96;/g, '<code style="font-family:var(--font-mono);color:var(--gold-bright);background:var(--bg-1);padding:0 3px;border-radius:2px;">$1</code>')` |
| 7896 | `&#96;<div style="color:var(--gold);font-weight:600;">Queued Prompts (${state.promptQueue.length})</div>&#96; +` |
| 7948 | `list.innerHTML = &#96;<div style="color:var(--text-muted);font-size:10.5px;padding:2px;">Notice Board is empty — decisions, contracts, warnings and bug fixes from you or the AI appear ` |
| 7984 | `&#96;<span style="color:var(--text-muted);font-size:10px;">empty — auto-fills in Edit mode from @file mentions, open tabs &amp; 1-hop deps</span>&#96;;` |
| 8033 | `<div style="display:flex;gap:4px;">` |
| 8036 | `<button class="btn-danger-outline" id="cp-dock-undo-all" style="padding:2px 6px;font-size:10px;">Undo All</button>` |
| 8050 | `: &#96;<button class="btn-gold-sm" data-a="keep" style="padding:2px 7px;font-size:10px;">Keep</button><button class="btn-danger-outline" data-a="undo" style="padding:2px 7px;font-size:` |
| 8055 | `<button type="button" class="cp-diff-file" aria-label="Open changed file ${esc(chg.path)}">${esc(chg.path)} <span style="color:var(--success)">+${chg.added \|\| 0}</span> <span style` |
| 8056 | `<span style="display:flex;gap:4px;">${acts}</span>` |
| 8133 | `stream.innerHTML = &#96;<div class="empty-hint" style="margin-top:20px;">` |
| 8134 | `<b style="color:var(--gold);">Aurelia Copilot v11.1.0</b><br>` |
| 8137 | `<span style="font-family:var(--font-mono);font-size:10.5px;">Ctrl+K Inline Edit • Alt+\\ Ghost • Alt+Enter Queue • @workspace @errors @file:</span>` |
| 8149 | `<div style="white-space:pre-wrap;word-break:break-word;">${esc(m.text)}</div>` |
| 8150 | `${m.images?.length ? &#96;<div style="font-size:10px;color:var(--gold);">🖼 ${m.images.map(esc).join(', ')}</div>&#96; : ''}` |
| 8206 | `? &#96;<div style="opacity:.72;font-size:10px;margin:2px 0 5px 18px;white-space:pre-wrap;overflow-wrap:anywhere;">${esc(t.note)}</div>&#96;` |
| 8215 | `? &#96;<div style="opacity:.62;font-size:9px;margin:0 0 4px 18px;">Verified: ${esc((t.verification.checks \|\| []).join(', ') \|\| 'task checks')}</div>&#96;` |
| 8216 | `: t.status === 'done' ? '<div style="opacity:.8;font-size:9px;margin:0 0 4px 18px;">Completion evidence missing</div>' : '';` |
| 8225 | `${m.blueprint ? &#96;<div style="color:var(--gold);margin-top:4px;white-space:pre-wrap;">BLUEPRINT:\n${esc(m.blueprint)}</div>&#96; : ''}` |
| 8227 | `${m.notes?.length ? &#96;<div style="opacity:0.7;white-space:pre-wrap;margin-top:3px;">${esc(m.notes.join('\n'))}</div>&#96; : ''}` |
| 8237 | `cBox.innerHTML = &#96;<div class="cp-critique-hdr">Reviewer (${esc(cr.model)}) — ${esc(cr.task)}</div><div style="white-space:pre-wrap;">${esc(cr.text)}</div>&#96;;` |
| 8376 | `<div class="dbg-stat"><div class="dbg-stat-lbl">Active Calls</div><div class="dbg-stat-val" style="color:var(--gold)">${activeCallsArr.length}</div></div>` |
| 8378 | `<div class="dbg-stat"><div class="dbg-stat-lbl">Cooling Down</div><div class="dbg-stat-val" style="color:var(--gold-bright)">${activeCooldowns.length}</div></div>` |
| 8380 | `<div class="dbg-stat"><div class="dbg-stat-lbl">Saved Tokens (Δ)</div><div class="dbg-stat-val" style="color:var(--success)">${(state.dbg.stats?.savedTokens \|\| 0).toLocaleString()}` |
| 8384 | `<div class="dbg-stat"><div class="dbg-stat-lbl">Errors / 429s</div><div class="dbg-stat-val" style="color:${errCount ? 'var(--danger)' : 'var(--success)'}">${errCount} / ${rlCount}` |
| 8407 | `? &#96;<div class="dbg-toolbar" style="border-color:var(--border-gold);">` |
| 8408 | `<span style="color:var(--gold);font-weight:600;font-size:11px;">RUNNING IN PARALLEL (${activeCallsArr.length}):</span>` |
| 8429 | `<td style="color:var(--gold-bright)">${esc(k.shortLabel)}</td>` |
| 8435 | `<td style="color:var(--success)">${k.ok}</td>` |
| 8436 | `<td style="color:var(--gold)">${k.rateLimits}</td>` |
| 8437 | `<td style="color:${k.errors ? 'var(--danger)' : 'var(--text-muted)'}">${k.errors}</td>` |
| 8444 | `: &#96;<tr><td colspan="12" style="text-align:center;color:var(--text-muted);padding:18px;">No API calls recorded yet.</td></tr>&#96;` |
| 8478 | `if (!items.length) return &#96;<tr><td colspan="11" style="text-align:center;color:var(--text-muted);padding:18px;">No matching events.</td></tr>&#96;;` |
| 8486 | `<td style="color:var(--gold)">${esc(l.keyLabel)}</td>` |
| 8541 | `<input type="text" class="thin-input" id="f-search" aria-label="Filter debugger events" style="width:145px;" placeholder="Filter text…" value="${esc(state.dbg.filters.search)}" />` |
| 8554 | `<div style="display:flex;justify-content:space-between;align-items:center;">` |
| 8555 | `<b style="color:var(--gold);">${esc(selected.keyLabel)} • ${esc(selected.status)}</b>` |
| 8558 | `<div style="font-family:var(--font-mono);font-size:10px;color:var(--text-dim);">` |
| 8561 | `${selected.endpoint ? &#96;<div style="font-family:var(--font-mono);font-size:9.5px;color:var(--text-muted);word-break:break-all;">${esc(selected.endpoint)}</div>&#96; : ''}` |
| 8562 | `${selected.curlCommand ? &#96;<button class="btn-ghost-xs" id="dbg-copy-curl" style="align-self:flex-start;">Copy cURL</button>&#96; : ''}` |
| 8641 | `return &#96;<tr><td>${esc(t.id)}</td><td>${esc(t.phase)}</td><td><span class="dbg-pill ${cls}">${esc(t.status.toUpperCase())}</span></td><td>${attempts}${t.note ? &#96;<div style="font-siz` |
| 8643 | `: &#96;<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:18px;">No Board tasks in latest turn.</td></tr>&#96;` |
| 8654 | `? changes.map((c) => &#96;<tr><td>${esc(c.type)}</td><td style="color:var(--gold)">${esc(c.path)}</td><td>${esc(c.status)}</td><td>+${c.added \|\| 0} / -${c.removed \|\| 0}</td></tr>&#96;).joi` |
| 8655 | `: &#96;<tr><td colspan="4" style="text-align:center;color:var(--text-muted);padding:18px;">No file edits in latest turn.</td></tr>&#96;` |
| 8678 | `<div style="display:flex;gap:6px;flex-wrap:wrap;">` |
| 8695 | `<div id="dbg-body" style="flex:1;min-height:0;display:flex;flex-direction:column;gap:8px;overflow:hidden;"></div>` |
| 8769 | `<div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--border);padding-bottom:6px;">` |
| 8770 | `<span style="font-size:11px;font-weight:600;color:var(--gold);letter-spacing:0.06em;">COPILOT DEBUG</span>` |
| 8771 | `<div style="display:flex;gap:4px;">` |
| 8776 | `<div style="display:flex;gap:8px;font-size:10.5px;font-family:var(--font-mono);color:var(--text-dim);">` |
| 8777 | `<span>Active: <b style="color:var(--gold)">${activeArr.length}</b></span>` |
| 8778 | `<span>Cool: <b style="color:var(--gold-bright)">${activeCooldowns.length}</b></span>` |
| 8779 | `<span>Errors: <b style="color:${errCount ? 'var(--danger)' : 'var(--success)'}">${errCount}</b></span>` |
| 8781 | `<div style="display:flex;gap:4px;">` |
| 8786 | `<div style="flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:4px;">` |
| 8789 | `? activeArr.map((a) => &#96;<div class="plugin-card active" style="padding:5px 7px;"><div style="font-size:10.5px;color:var(--gold-bright);">${esc(a.shortLabel)} • ${esc(a.role)}${a.ti` |
| 8796 | `return &#96;<div style="border:1px solid var(--border);background:var(--bg-0);padding:4px 6px;border-radius:2px;font-family:var(--font-mono);font-size:10px;">` |
| 8797 | `<div style="display:flex;justify-content:space-between;gap:4px;">` |
| 8799 | `<span style="color:var(--gold);overflow:hidden;text-overflow:ellipsis;">${esc(l.keyLabel)}</span>` |
| 8800 | `<span style="color:var(--text-muted);">${l.durationMs ? &#96;${l.durationMs}ms&#96; : ''}</span>` |
| 8802 | `<div style="color:var(--text-dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px;">${esc(l.model)} • ${esc(l.summary)}</div>` |
| 8839 | `<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">` |
| 8845 | `<span style="margin-left:auto;font-size:11px;color:var(--gold);">${readyCount}/${state.models.length} models • ${podsCount} service pod(s)</span>` |
| 8849 | `<hr class="hairline" style="border:none;border-top:1px solid var(--border);margin:4px 0;" />` |
| 8850 | `<label class="setting-row"><span>Rate-Limit Cooldown (seconds)</span><input type="number" id="cm-cool" min="5" max="600" class="thin-input" style="width:75px" value="${state.config` |
| 8851 | `<label class="setting-row"><span>Max Steps / Perseverance (-1 = no practical cap)</span><input type="number" id="cm-steps" min="-1" max="200" class="thin-input" style="width:75px" ` |
| 8852 | `<label class="setting-row"><span>Protect Existing Files Above (lines)</span><input type="number" id="cm-over" min="20" max="500" class="thin-input" style="width:75px" value="${stat` |
| 8864 | `<label class="setting-row"><span>Live-Probe Fix Attempts per Error (circuit breaker)</span><input type="number" id="cm-livecap" min="1" max="10" class="thin-input" style="width:75p` |
| 8866 | `<p style="margin:0 0 6px;color:var(--text-dim);font-size:11px;">Optional Node companion. It only targets the paired local folder; each project script still requires confirmation.</` |
| 8867 | `<div style="display:flex;gap:6px;align-items:center;margin-bottom:4px;">` |
| 8868 | `<input id="cm-runner-url" class="thin-input" style="flex:1;min-width:180px" value="${esc(state.config.workspaceCheckRunnerUrl)}" placeholder="http://127.0.0.1:49173" autocomplete="` |
| 8872 | `<input id="cm-runner-token" type="password" class="thin-input" style="width:100%;margin-bottom:4px" value="${esc(workspaceCheckRunnerToken)}" autocomplete="new-password" spellcheck` |
| 8873 | `<p id="cm-runner-status" role="status" aria-live="polite" style="min-height:16px;margin:0 0 6px;color:var(--text-dim);font-size:11px;"></p>` |
| 9000 | `<select class="cp-sel-mini" id="cp-session-sel" style="max-width:105px;" aria-label="Switch chat session"></select>` |
| 9034 | `<select class="cp-sel-mini" id="cp-wset-add" aria-label="Add a file to the Working Set" style="max-width:130px;"></select>` |
| 9049 | `<div style="display:flex;gap:4px;align-items:center;flex-wrap:wrap;">` |
| 9050 | `<select class="cp-sel-mini" id="cp-mode" aria-label="Copilot mode" style="max-width:72px;">` |

## Event binding locations

| Line | Source excerpt |
| ---: | --- |
| 905 | `req.onupgradeneeded = () => {` |
| 910 | `req.onsuccess = () => resolve(req.result);` |
| 911 | `req.onerror = () => reject(req.error);` |
| 921 | `req.onsuccess = () => res(req.result !== undefined ? req.result : fallback);` |
| 922 | `req.onerror = () => rej(req.error \|\| tx.error \|\| new Error('IndexedDB read failed.'));` |
| 923 | `tx.onerror = () => rej(tx.error \|\| new Error('IndexedDB read transaction failed.'));` |
| 924 | `tx.onabort = () => rej(tx.error \|\| new Error('IndexedDB read transaction aborted.'));` |
| 936 | `tx.oncomplete = res;` |
| 937 | `tx.onerror = () => rej(tx.error);` |
| 938 | `tx.onabort = () => rej(tx.error \|\| new Error('IndexedDB write transaction aborted.'));` |
| 949 | `tx.oncomplete = res;` |
| 950 | `tx.onerror = () => rej(tx.error);` |
| 951 | `tx.onabort = () => rej(tx.error \|\| new Error('IndexedDB quota-retry transaction aborted.'));` |
| 1430 | `window.addEventListener('beforeunload', onBeforeUnload);` |
| 2680 | `master?.addEventListener('abort', onAbort, { once: true });` |
| 6035 | `window.addEventListener('error', (e) => push('error', (e.message \|\| 'Error') + (e.lineno ? ' @L' + e.lineno : '')));` |
| 6036 | `window.addEventListener('unhandledrejection', (e) => push('error', 'UnhandledRejection: ' + (e.reason?.message \|\| e.reason)));` |
| 6072 | `window.addEventListener('message', async (e) => {` |
| 6157 | `frame.addEventListener('load', done, { once: true });` |
| 6194 | `el.querySelector('#cp-live-reload').onclick = () => reloadLiveFrame(stagedMap);` |
| 6195 | `el.querySelector('#cp-live-stop').onclick = () => state.abortController?.abort();` |
| 6196 | `el.querySelector('#cp-live-close').onclick = closeLiveTab;` |
| 6223 | `window.addEventListener('message', onMsg);` |
| 6233 | `window.addEventListener('message', onLiveEvtMessage);` |
| 7291 | `box.querySelector('#ik-x').onclick = close;` |
| 7292 | `inp.onkeydown = (e) => {` |
| 7297 | `go.onclick = async () => {` |
| 7341 | `box.querySelector('#ik-no').onclick = close;` |
| 7342 | `box.querySelector('#ik-ok').onclick = async () => {` |
| 7415 | `nesEl.querySelector('#nes-no').onclick = clearNes;` |
| 7416 | `nesEl.querySelector('#nes-go').onclick = applyNes;` |
| 7546 | `ctx.events.on('editor:change', () => {` |
| 7578 | `ctx.events.on('editor:open', () => {` |
| 7589 | `ctx.dom.codeEditor.addEventListener('click', onEditorClick);` |
| 7590 | `ctx.dom.codeEditor.addEventListener('scroll', onEditorScroll);` |
| 7592 | `ctx.events.on('editor:keydown', ({ event }) => {` |
| 7904 | `b.onclick = () => {` |
| 7924 | `b.onclick = () => {` |
| 7962 | `b.onclick = () => pinNotice(b.dataset.npin);` |
| 7986 | `b.onclick = (e) => {` |
| 7996 | `add.onchange = () => {` |
| 8061 | `dc.querySelector('[data-a="toggle"]').onclick = () => {` |
| 8066 | `dc.querySelector('.cp-diff-file').onclick = async () => {` |
| 8069 | `dc.querySelector('[data-a="apply"]')?.addEventListener('click', async () => {` |
| 8076 | `dc.querySelector('[data-a="reject"]')?.addEventListener('click', () => {` |
| 8081 | `dc.querySelector('[data-a="keep"]')?.addEventListener('click', () => {` |
| 8087 | `dc.querySelector('[data-a="undo"]')?.addEventListener('click', async () => {` |
| 8095 | `dock.querySelector('#cp-dock-apply-all')?.addEventListener('click', async () => {` |
| 8105 | `dock.querySelector('#cp-dock-keep-all')?.addEventListener('click', () => {` |
| 8115 | `dock.querySelector('#cp-dock-undo-all')?.addEventListener('click', async () => {` |
| 8155 | `el.querySelector('[data-cp-restore]')?.addEventListener('click', () => restoreToCheckpoint(m.turnId));` |
| 8252 | `b.onclick = () => copyToClipboard(blocks[Number(b.dataset.cpC)]?.code \|\| '', 'Code');` |
| 8257 | `b.onclick = () => {` |
| 8270 | `pBtn.onclick = () => {` |
| 8286 | `sp.onclick = async () => {` |
| 8459 | `row.onclick = jumpToKey;` |
| 8460 | `row.onkeydown = (event) => {` |
| 8576 | `el.onchange = () => {` |
| 8592 | `sInp.oninput = () => {` |
| 8602 | `body.querySelector('#f-reset').onclick = () => {` |
| 8613 | `row.onclick = selectLog;` |
| 8614 | `row.onkeydown = (event) => {` |
| 8621 | `body.querySelector('#dbg-copy-curl')?.addEventListener('click', () => selected?.curlCommand && copyToClipboard(selected.curlCommand, 'Redacted cURL'));` |
| 8622 | `body.querySelector('#dbg-close-det')?.addEventListener('click', () => {` |
| 8700 | `t.onclick = () => {` |
| 8705 | `el.querySelector('#dbg-pause').onclick = () => {` |
| 8709 | `el.querySelector('#dbg-clear').onclick = () => {` |
| 8717 | `el.querySelector('#dbg-exp-csv').onclick = () => {` |
| 8728 | `el.querySelector('#dbg-exp-json').onclick = () => {` |
| 8736 | `el.querySelector('#dbg-exp-err').onclick = () => {` |
| 8748 | `el.querySelector('#dbg-back-chat').onclick = () => closeFullDebugger(true);` |
| 8749 | `el.querySelector('#dbg-close').onclick = () => closeFullDebugger(false);` |
| 8811 | `rightDebugHost.querySelector('#dbg-mini-chat').onclick = () => closeFullDebugger(true);` |
| 8812 | `rightDebugHost.querySelector('#dbg-open-full').onclick = () => mountFullDebugger();` |
| 8813 | `rightDebugHost.querySelector('#dbg-mini-all').onclick = () => {` |
| 8818 | `rightDebugHost.querySelector('#dbg-mini-err').onclick = () => {` |
| 8822 | `rightDebugHost.querySelector('#dbg-mini-keys').onclick = () => {` |
| 8881 | `body.querySelector('#cm-sync').onclick = () => {` |
| 8887 | `body.querySelector('#cm-probe').onclick = async () => {` |
| 8894 | `body.querySelector('#cm-runner-test').onclick = async () => {` |
| 8912 | `body.querySelector('#cm-bcsv').onclick = () => fb.click();` |
| 8913 | `body.querySelector('#cm-kcsv').onclick = () => fk.click();` |
| 8914 | `fb.onchange = async () => {` |
| 8928 | `fk.onchange = async () => {` |
| 8941 | `body.querySelector('#cm-cool-clr').onclick = () => {` |
| 8947 | `footer.querySelector('#cm-close').onclick = () => ctx.app.ui.closeModal();` |
| 8948 | `footer.querySelector('#cm-save').onclick = () => {` |
| 9120 | `autoKeepCb.onchange = () => {` |
| 9127 | `container.querySelector('#cp-session-sel').onchange = (e) => {` |
| 9134 | `container.querySelector('#cp-new-chat').onclick = () => {` |
| 9144 | `container.querySelector('#cp-del-chat').onclick = () => {` |
| 9159 | `container.querySelector('#cp-export-zip').onclick = async () => {` |
| 9167 | `container.querySelector('#cp-dbg-btn').onclick = toggleFullDebugger;` |
| 9168 | `container.querySelector('#cp-setup-btn').onclick = openSetupModal;` |
| 9169 | `container.querySelector('#cp-undo-turn').onclick = undoLastTurn;` |
| 9170 | `container.querySelector('#cp-note-btn').onclick = () => {` |
| 9174 | `container.querySelector('#cp-notice-clear').onclick = () => clearNoticeBoard();` |
| 9175 | `container.querySelector('#cp-wset-btn').onclick = () => {` |
| 9179 | `container.querySelector('#cp-mode').onchange = (e) => {` |
| 9183 | `container.querySelector('#cp-pin').onchange = (e) => {` |
| 9187 | `container.querySelector('#cp-add-ctx').onclick = () => {` |
| 9200 | `r.onload = () => {` |
| 9209 | `r.onerror = () => ctx.ui.toast(&#96;Could not read image "${file.name \|\| 'attachment'}".&#96;, 'error');` |
| 9210 | `r.onabort = () => ctx.ui.toast(&#96;Reading image "${file.name \|\| 'attachment'}" was cancelled.&#96;, 'error');` |
| 9222 | `container.querySelector('#cp-add-img').onclick = () => imgInp.click();` |
| 9223 | `imgInp.onchange = () => {` |
| 9227 | `inp.addEventListener('paste', (e) => {` |
| 9237 | `container.querySelector('#cp-send').onclick = () => submitPrompt(false);` |
| 9238 | `sendMenuButton.onclick = (e) => {` |
| 9242 | `container.querySelector('#cp-act-send').onclick = () => submitPrompt(false);` |
| 9243 | `container.querySelector('#cp-act-queue').onclick = () => submitPrompt(true);` |
| 9244 | `container.querySelector('#cp-stop').onclick = () => state.abortController?.abort();` |
| 9250 | `window.addEventListener('click', sendMenuWinHandler);` |
| 9251 | `container.addEventListener('keydown', (e) => {` |
| 9259 | `inp.addEventListener('input', () => {` |
| 9295 | `it.onmousedown = (e) => e.preventDefault();` |
| 9296 | `it.onclick = () => {` |
| 9307 | `inp.addEventListener('keydown', (e) => {` |
| 9335 | `ctx.events.on('fs:changed', (evt) => {` |
| 9392 | `ctx.events.on('editor:open', updateUiBars);` |
| 9393 | `ctx.events.on('ai-benchmark:updated', () => {` |

## Task-engine constituent anchors

| Concern | Exact source anchors |
| --- | --- |
| Path and task normalization | 27?100, 103?257 |
| Task graph checks, state transitions, scheduling | 103?441 |
| Plan coverage, graph encoding, project profile, resume evidence | 442?876 |
| Checkpoint and workspace memory | 966?1301 |
| Tool schema and task-list mutation dispatch | 2539, 4546?5038 |
| Planner, blueprint, micro-plan and recovery prompt | 4090?5801 |
| Task queue, concurrency, retries, verification and final gates | 6482?7193 |
| Resume path fingerprint normalization | 7194?7231 |
| Task status rendering | 8126?8310 |

## Coverage boundary

This index covers named function-like declarations, matched injected CSS starts, inline-style-bearing lines, and event-binding lines. It does not treat every individual CSS declaration or anonymous callback as a separately changed behavior. The linked architecture inventory gives definitions, goals, existing safeguards, user-visible surfaces, and known boundaries; the audit report distinguishes applied refinements from recommendations.
