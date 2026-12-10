# Local workspace check runner

Aurelia Code runs in the browser and cannot launch local processes by itself. This optional Node.js companion runs the selected workspace's real npm scripts. It binds only to `127.0.0.1`, is restricted to one exact editor origin and one project root, and requires a pairing token plus a separate in-editor confirmation for every script.

## Start the companion

From the Aurelia Code folder, run this in PowerShell, replacing both paths/origins with the actual project folder and the origin shown in the browser address bar:

```powershell
node .\workspace_check_runner.mjs --root "C:\path\to\your\project" --origin "http://127.0.0.1:4173"
```

Keep the terminal open while using checks. The runner prints a one-time pairing token. Do not share that token. To use a non-default port, add `--port 49174`; the default is `49173`.

## Pair with Copilot

1. In Aurelia Code, open **Plugins → Manage Plugins** if the Copilot panel is not already open, then open Copilot's **Models, Keys & Settings**.
2. Enter the runner URL (normally `http://127.0.0.1:49173`) and the pairing token printed by the runner.
3. Use **Test Runner Connection**. Pairing succeeds only when the editor has a native local folder open and its root `package.json` fingerprint and folder name match the runner's project.
4. Save the settings. The URL is persisted; the pairing token stays in memory only and must be re-entered after a reload. Copilot can now request discovered `test`, `lint`, `typecheck`, or `build` scripts. Each run displays the exact script and project name for confirmation.

The runner only invokes a matching named script from the root `package.json`, without extra arguments. It limits request bodies to 4 KB, manifests to 1 MB, output to 32 KB, and each check to 120 seconds. It does not install dependencies, run arbitrary shell commands, or run pre/post lifecycle scripts (`--ignore-scripts`). The selected project script itself can still execute arbitrary code, access files and use the network; only run projects you trust. Stop the companion with Ctrl+C and clear the in-memory token by reloading the editor or unloading Copilot.

Checks operate on files saved in the selected native folder; staged or unsaved editor changes are not executed. The runner intentionally does not support virtual/imported workspaces or nested package roots.
