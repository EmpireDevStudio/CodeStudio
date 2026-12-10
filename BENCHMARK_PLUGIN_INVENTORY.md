# Benchmark Plugin: Function, Module, and Visual Inventory

This inventory describes `benchmark_plugin.js` as shipped in this project. It follows the existing Aurelia dark/gold visual system and the editor's optional ES-module plugin contract (`id`, `name`, `version`, `apiVersion`, `activate(ctx)`). The plugin is not auto-enabled: load the active file with **Plugins > Load Active File as Plugin**.

The review walks every named function and provider adapter. A change is marked **Applied** where this pass changed behavior. **Retained** means the existing behavior was reviewed and kept to avoid unsupported provider/API changes; it is not a claim that every line was rewritten.

## 1. Module inventory

| Section | Contents | Individual refinement |
|---|---|---|
| 1. Provider registry | Ten adapters: Gemini, Groq, OpenRouter, Cloudflare Workers AI, Mistral, NVIDIA NIM, Vercel AI Gateway, Z.ai/GLM, Cohere, Cerebras. Each describes identity, URLs, protocol/auth metadata, key detection, model discovery, and inference. | **Applied:** activation now checks unique adapter IDs/names and required URL, detection, discovery, and inference functions before any benchmark starts. Endpoints and provider-specific semantics are unchanged. |
| 2. Persistent state and telemetry | Keys, results, retry queue, configuration, per-run counters, workers, service progress, verified-model synchronization, persistence, HTML escaping, masking, durations, cancellation sleep, and log output. | **Applied:** persisted numeric settings are bounded; abort listeners are cleaned up on completion/cancellation. The verified catalog still publishes API keys for existing Copilot integration. |
| 3. Key detection and import | Provider-name normalization, token cleanup, key pattern detection, ambiguous-key redetection, CSV/TSV/semicolon delimiter choice, quoted-row parser, headers, deduplication, and import feedback. | **Applied:** malformed unterminated quoted input is rejected; file and paste import failures are shown rather than becoming unhandled errors. |
| 4. Deterministic exam | Seeded integer-math prompt construction and strict five-line response verification. | **Applied:** seed input is normalized to a bounded positive integer before construction; exam content and scoring remain unchanged for normal seeds. |
| 5. HTTP and OpenAI compatibility | Provider error classification, Retry-After parsing, abortable timeout fetch, JSON/error decoding, chat-response extraction, and compatibility adjustments for token/temperature limits. | **Applied:** exhausted compatibility attempts throw the last provider error instead of returning an empty result. Existing bounded retries and request transformations are retained. |
| 6. Benchmark engine | Status pill and ticker, retry queue, ambiguous-key probing, key rotation/backoff, endpoint/result metadata, ping plus exam, worker pool, complete benchmark runs, and queued retries. | **Applied:** unexpected retry-run errors update telemetry, logs, and the toast; validated concurrency and timeout settings constrain work. |
| 7. CSV export and workspace save | CSV cell quoting, columns, optional per-key rows, optional raw-key column, browser download, and `benchmarks/passed-models.csv` workspace save. | **Applied:** raw keys are excluded by default; save failures are reported. Existing explicit raw-key opt-in remains supported. |
| 8. Dashboard | Injected CSS, title/counts/actions, telemetry, progress, worker list, four views, key import/settings/provider matrix, key/results tables, filtering, copy, retry controls, and empty states. | **Applied:** focus visibility, reduced-motion support, narrow-screen layout, progressbar semantics, explicit labels, and accessible copy buttons. |
| 9. Commands and lifecycle | Toggle command, open/run/retry/export menu entries, toolbar button, initialization, and cleanup disposer. | **Retained:** uses the editor's tracked command/UI registrations and abort/interval cleanup; no duplicate global lifecycle mechanism was introduced. |

## 2. Function inventory

### Provider adapters (Section 1)

All ten adapters expose `baseUrl`, `entrypointFor`, `openAICompatUrl`, `detect`, `listModels`, and `infer`. Most OpenAI-compatible adapters delegate inference to the shared compatibility helper.

| Adapter | Adapter-specific functions | Individual review outcome |
|---|---|---|
| Gemini | `baseUrl`, `entrypointFor`, `openAICompatUrl`, `detect`, `listModels`, `infer` | Retained Gemini pagination, generateContent request, response extraction, and token fallback. |
| Groq | `baseUrl`, `entrypointFor`, `openAICompatUrl`, `detect`, `listModels`, `infer` | Retained model catalog and common chat inference route. |
| OpenRouter | `baseUrl`, `entrypointFor`, `openAICompatUrl`, `detect`, `listModels`, `infer` | Retained free-model and output-modality filtering. |
| Cloudflare Workers AI | `baseUrl`, `entrypointFor`, `openAICompatUrl`, `detect`, `resolveAccountId`, `listModels`, `infer` | Retained account discovery, pagination, account-aware URLs, and native response parsing. |
| Mistral | `baseUrl`, `entrypointFor`, `openAICompatUrl`, `detect`, `listModels`, `infer` | Retained probe-based key identification and shared compatible inference. |
| NVIDIA NIM | `baseUrl`, `entrypointFor`, `openAICompatUrl`, `detect`, `listModels`, `infer` | Retained NVIDIA catalog and shared compatible inference. |
| Vercel AI Gateway | `baseUrl`, `entrypointFor`, `openAICompatUrl`, `detect`, `listModels`, `infer` | Retained gateway catalog and shared compatible inference. |
| Z.ai / GLM | `baseUrl`, `entrypointFor`, `openAICompatUrl`, `detect`, `listModels`, `infer` | Retained configurable regional endpoint and shared compatible inference. |
| Cohere | `baseUrl`, `entrypointFor`, `openAICompatUrl`, `detect`, `listModels`, `infer` | Retained v2 chat request and reasoning/text extraction. |
| Cerebras | `baseUrl`, `entrypointFor`, `openAICompatUrl`, `detect`, `listModels`, `infer` | Retained catalog filtering and shared compatible inference. |

The registry check is the small shared improvement for these adapter functions: a missing/mismatched method now fails activation with the adapter name rather than failing later during a benchmark.

### Named helpers and event handlers (Sections 2-9)

Each named helper was individually traced to its caller and contract. The applied changes are indicated; other helpers keep their provider-facing behavior.

| Section | Function | Responsibility and review result |
|---|---|---|
| 2 | `clampConfigNumber` | **Applied:** normalizes numeric settings and bounds concurrency (1-8), delay (0-5000 ms), and timeout (5000-120000 ms). |
| 2 | `syncVerifiedModelsToGlobalStorage` | Publishes passed-model metadata and keys for the existing Copilot integration; retained intentionally. |
| 2 | `persistState` | Writes plugin state and synchronizes the verified catalog; retained. |
| 2 | `esc` | Escapes interpolated HTML text/attributes; retained as the shared output boundary. |
| 2 | `maskKey` | Masks credentials for display; retained. |
| 2 | `formatDuration` | Formats telemetry durations; retained. |
| 2 | `sleep` | **Applied previously:** removes its abort listener when the timer resolves or aborts. |
| 2 | `addLog` | Adds timestamped, bounded diagnostic entries and forwards them to editor output; retained. |
| 3 | `normalizeServiceId` | Maps user-entered provider labels to adapter IDs; retained. |
| 3 | `cleanRawToken` | Removes wrapping quotes/BOM/`Bearer`/environment assignment and extracts known token shapes; retained. |
| 3 | `detectServiceFromKey` | Uses provider detector functions or returns ambiguous; retained. |
| 3 | `redetectAllKeys` | Cleans existing keys and reassigns known providers; retained. |
| 3 | `detectCsvDelimiter` | Selects comma, semicolon, or tab from the first non-comment row; retained. |
| 3 | `parseCsvRows` | Handles BOM, delimiters, escaped quotes, and line breaks; **applied:** reports unterminated quoted fields. |
| 3 | `importKeysFromText` | Detects headers/provider columns, deduplicates, updates labels/accounts, persists, and returns counts; retained. |
| 3 | CSV file `onchange` handler | Reads multiple files and combines counts; **applied:** continues after per-file failures, reports failed filenames, and refreshes successful imports. |
| 3 | Paste import `onclick` handler | Imports textarea data; **applied:** reports failures and preserves the pasted text for recovery. |
| 4 | `buildMathExam` | Creates deterministic recurrence, determinant, filtered sum, combined value, checksum, and prompt; **applied:** normalizes the seed. |
| 4 | `verifyMathExam` | Validates delimiters, exact line count/format, and expected values; retained. |
| 5 | `classifyError` | Maps HTTP/status text into retry, auth, quota, access, and failure categories; retained. |
| 5 | `parseRetryAfterMs` | Parses seconds or date-form Retry-After values; retained. |
| 5 | `makeHelpers` | Creates per-run request helpers; contains `fetchJson`, `chatCompletion`, response `extract`, and `openAICompatInfer`. **Applied previously:** compatibility exhaustion throws the last provider error. |
| 6 | `startTicker` | Starts telemetry refresh; retained. |
| 6 | `stopTicker` | Clears the telemetry interval; retained. |
| 6 | `updateStatusBar` | Updates concise pass/retry/progress status; retained. |
| 6 | `upsertRetryItem` | Adds or refreshes one model/phase retry record; retained. |
| 6 | `removeRetryItem` | Removes a model from the retry queue; retained. |
| 6 | `probeAmbiguousKey` | Tries supported providers for unknown key formats; retained. |
| 6 | `runWithKeyRotationAndBackoff` | Rotates eligible keys and applies bounded retry/backoff; retained. |
| 6 | `getEndpointMetadata` | Resolves account and regional endpoint metadata; retained. |
| 6 | `buildResultRecord` | Creates the normalized per-model result object; retained. |
| 6 | `mapErrorToResultStatus` | Maps categorized failures to phase-specific result statuses; retained. |
| 6 | `testModel` | Runs ping and deterministic exam phases and updates results/retry state; retained. |
| 6 | `runPool` | Runs a bounded number of workers over models; receives clamped concurrency. |
| 6 | `resetRunTelemetry` | Initializes run counters and progress state; retained. |
| 6 | `runBenchmark` | Discovers keys/catalogs, authenticates, schedules models, and finalizes results; retained. |
| 6 | `retryHighDemand` | Re-runs queued items; **applied previously:** unexpected errors now reach telemetry, logs, and UI. |
| 7 | `csvCell` | Quotes CSV delimiters/quotes/newlines; retained. |
| 7 | `buildPassedCsv` | Builds passed-model metadata and optional key columns; **applied:** raw-key export defaults off. |
| 7 | `downloadBlob` | Downloads generated CSV/sample files; retained. |
| 7 | `downloadPassedCsv` | Checks results and reports export outcome; retained. |
| 7 | `saveCsvToWorkspace` | Writes and opens the generated workspace CSV; **applied:** reports write/open errors. |
| 8 | `updateTelemetryUI` | Renders stage, ETA, progress, metrics, and worker pills; **applied:** bounds progress and exposes a progressbar value. |
| 8 | `isRetryStatus` | Identifies queued/retryable statuses; retained. |
| 8 | `isFailStatus` | Identifies terminal failure statuses; retained. |
| 8 | `updateShellHeader` | Refreshes counts, actions, and view labels; retained. |
| 8 | `renderKeysTbodyAndMatrix` | Renders provider chips and key rows; **applied:** run/provider/delete controls have accessible names. |
| 8 | `refreshDynamicTables` | Refreshes content while preserving inputs/focus; retained. |
| 8 | `showImportFeedback` | Summarizes imported/updated keys by provider; retained. |
| 8 | `copyEndpointUrl` | Copies endpoint text and reports clipboard availability; retained. |
| 8 | `renderPassedRowsHtml` | Renders passing model rows; **applied previously:** endpoint values use labeled buttons. |
| 8 | `renderAllRowsHtml` | Renders all benchmark results; retained. |
| 8 | `updateFilteredTableOnly` | Updates filtered result rows/counts without rebuilding the view; retained. |
| 8 | `bindFilterAndCopyHandlers` | Binds search, clear, and endpoint-copy actions; retained. |
| 8 | `renderTabBody` | Renders keys/settings, passed, retry, or all/log views; **applied:** input bounds are normalized and errors are surfaced. |
| 8 | `mountDashboard` | Creates the overlay shell and wires primary controls; **applied:** progress, region, labels, and pressed-state semantics are exposed. |
| 8 | `toggleDashboard` | Opens/closes the overlay; retained. |
| 9 | `activate` cleanup disposer | Stops the ticker, aborts active work, and releases the overlay; retained with the editor's own tracked disposers. |

Inline callbacks are grouped by their owning control above: provider selection/deletion/run, filter/copy, tab selection, settings changes, CSV sample/upload, run/stop/retry/export/save, and menu/toolbar entry points.

## 3. Visual-element inventory

| Visual element | Sub-elements and states | Individual refinement |
|---|---|---|
| Dashboard shell | Full-height overlay, dark surfaces, gold title, version pill, count line, wrapping action toolbar | Retained the editor's dark/gold tokens; patch version shown as 1.5.1. |
| Main actions | Bench all, stop, retry queue, export, save to editor, return to editor | Existing enabled/disabled/hidden states retained; errors from save are now visible. |
| Telemetry panel | Idle/running/complete/stopped/error state, detail text, elapsed/ETA, progress track/fill, pass/retry/fail/skip totals | Progress is clamped and exposed with accessible progressbar semantics. |
| Live worker display | Animated live dot, provider/model/phase/duration pills | Pulse respects reduced-motion preference. |
| View navigation | Keys & Services, Passed Exam, Retry Queue, All Results & Logs; counts and active styling | Buttons expose `aria-pressed` state. |
| Key intake | CSV upload, sample, redetect, clear, paste textarea, import button, provider key links | Import failures are explicit; pasted content survives failed imports. |
| Settings | Concurrency, delay, timeout, Cloudflare account, Z.ai endpoint, CORS proxy, non-chat/free-model toggles, raw-key and per-key CSV settings | Numeric settings normalize to supported bounds; raw-key export is unchecked by default and warned as sensitive. |
| Provider matrix | Ten service chips, key validity count, readiness/progress, pass/retry totals, single-service run, home/key links | Run buttons have provider-specific accessible labels; grid collapses to one column on narrow screens. |
| Keys table | Provider selector, masked key, label/account, auth status/detail, remove control; empty state | Provider and remove controls are named for assistive technology. |
| Passed-model table | Filter, count, provider/model, endpoint columns, auth header, ping/exam times, empty state | Endpoint cells are keyboard-operable copy buttons with accessible labels. |
| Retry table | Service/model, phase/category/attempts/reason, per-item retry; empty state | Existing running-state disablement and retry error reporting retained/improved. |
| All-results and log view | Status/provider/model/timing/details table, filter/count, bounded diagnostic log block, empty state | Existing escaping/filter behavior retained. |
| Shared surface states | Gold focus ring, hover/active/disabled styling, scrollable tables, tabular timing values, reduced motion | Added explicit focus-visible styling and reduced-motion handling; on narrow screens the plugin overlay spans the content viewport below the editor bars, with horizontally scrollable tables. |
| Editor integration | Status-bar item, plugin menu actions, toolbar button, toasts, workspace CSV opening | Uses editor-managed cleanup; no new global listeners or styling scope outside `.bench-wrap`. |

## 4. Applied refinement summary

- Provider adapter contract validation at activation.
- Bounded persisted and live numeric settings.
- Stricter malformed CSV handling and recoverable import errors.
- Bounded deterministic exam seed.
- Raw-key CSV export opt-in instead of default inclusion.
- Explicit workspace-save error reporting.
- Accessible focus/labels/progress, reduced-motion handling, and narrow-screen layout.
- Previously implemented reliability fixes preserved: abort-listener cleanup, compatibility error propagation, retry error reporting, and keyboard-operable endpoint copy.

The original API endpoints and scoring rules remain unchanged. The plugin still stores imported API keys for benchmarking and shares validated keys through the editor's existing verified-model catalog; use trusted workspaces and exports accordingly.
