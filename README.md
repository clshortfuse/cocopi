![Cocopi — Codex-backed chat models for VS Code](./media/promo.png)

# Cocopi

Bring Codex-backed ChatGPT models into VS Code Chat.

Cocopi is an unofficial VS Code extension for using ChatGPT/Codex-backed models from the editor. It adds Cocopi models to the VS Code Chat model picker and includes local status, token, cache, and diagnostics views to help you understand what happened during a request.

Use Cocopi when you want Codex-style responses without leaving VS Code: ask coding questions, review files, continue a debugging conversation, or compare model behavior from the same Chat interface you already use.

## Highlights

- **Use Cocopi from VS Code Chat** — pick a Cocopi model in the Copilot harness's Chat model selector.
- **Opt in to AI autocomplete** — enable Cocopi inline completions and choose a dedicated low-latency model for ghost text.
- **Sign in from the editor** — use browser or device-code sign-in and keep runtime credentials in VS Code SecretStorage.
- **Tune response behavior** — choose reasoning effort, context size, reasoning summaries, service tier, and transport settings.
- **Track local usage** — review token usage, prompt-cache behavior, selected model, service tier, and transport details in Token Tracker.
- **Diagnose safely** — inspect redacted local diagnostics when requests fail or backend responses look unexpected.
- **Stay in flow** — use the Cocopi status-bar item for sign-in state, usage status, and quick access to Cocopi actions.

## Requirements

- VS Code 1.146+ with the chat model provider support used by this extension. See `package.json` for the current engine range.
- A signed-in account with access to the ChatGPT/Codex backend services Cocopi uses.
- Internet access for authentication and model requests.

Backend availability, model access, rate limits, and exact capabilities depend on the signed-in account and upstream service behavior.

## Get started

1. Install Cocopi from a VSIX package or a published build. In VS Code 1.130+, published model-provider builds can also be found from the Language Models editor's **Install Model Providers** search.
2. Run **Cocopi: Sign In** from the command palette. In GitHub Codespaces or another remote environment without a localhost callback, run **Cocopi: Sign In with Device Code** instead.
3. Complete sign-in in your browser. For device sign-in, enter the one-time code shown in VS Code at [auth.openai.com/codex/device](https://auth.openai.com/codex/device). Never share this code. You can cancel from the notification or restart the command after the 15-minute timeout. Your account or workspace must allow device-code sign-in.
4. Open VS Code Chat, select the Copilot harness, and pick a Cocopi model (full build required for the BYOK bridge).
5. Optional: hover the Cocopi status-bar icon for a compact summary and quick links. Click the icon to open the richer Cocopi dashboard with card-style status and configuration actions. In VS Code builds with the proposed Chat status item API, Cocopi also mirrors the same summary into the native Chat/Copilot status dashboard. Open **Inline Options** for expanded autocomplete controls.
6. Use the Cocopi status-bar item to check sign-in state, usage status, Token Tracker, and Diagnostics.

## Everyday use

### Pick a Cocopi model

Open VS Code Chat and select a Cocopi model from the model picker. If no Cocopi model is selected, Cocopi can fall back to the configured `cocopi.model` value.

Models with Codex reasoning metadata show **Thinking Effort** options. Cocopi defaults to a fixed lowest-tier context budget; opting out with `cocopi.lowestContextWindow: false` restores catalog-backed **Context Size** choices where the host supports them. Copilot BYOK does not preserve these choices.

### Use Cocopi in Agent Host sessions

VS Code 1.130 can route Cocopi's BYOK models into its built-in Copilot SDK harness when Agent Host and its BYOK-model bridge are enabled. VS Code owns the Agent Host process, Agent Host Protocol, assisted approval policy, and `@github/copilot-sdk` runtime; Cocopi continues to use its existing language-model provider and does not install or launch the Copilot SDK or CLI. VS Code 1.130 also keeps Agent Host BYOK model snapshots synchronized across eligible windows and improves host-side model/configuration restoration; neither change requires a Cocopi runtime dependency.

The current Agent Host bridge forwards text, tool definitions, tool calls, and tool results to Cocopi. It does not preserve Cocopi thinking parts or hidden state-marker data parts, so standard VS Code Chat remains the fullest Cocopi experience for streamed reasoning and response continuation metadata.

Agent Host session-management tools reach Cocopi through that same ordinary tool-definition path; VS Code owns their execution, confirmation prompts, and safety limits. A message beginning with `!` is different: Agent Host intercepts and runs the terminal command locally before any model request, so the command is not sent to Cocopi.

### Use the Copilot harness

Select **Copilot** in the harness picker and a **Cocopi** model in the model picker. The legacy `@cocopi` participant and `cocopi.chatParticipantModelSource` setting have been removed. Existing conversation data is not deleted, but automatic migration of participant conversations is not provided. VS Code 1.146 deprecates the Local harness and announces its removal in February 2027.

The upstream Copilot BYOK bridge loses provider context-size defaults/choices. Cocopi therefore enables `cocopi.lowestContextWindow` by default: it advertises only the lowest catalog context tier, fixes the input limit to that tier's recommended budget, and omits larger context choices. This is a conservative workaround, not an upstream fix. Disable the option to restore catalog-backed extended-context reporting; the host may ignore the selected/default budget. It applies consistently to provider variants and both package profiles, not only requests identifiable as Copilot.

### Check status and usage

Hover the Cocopi status-bar item for a compact status summary. Click it to open the richer Cocopi dashboard with card-style status and configuration actions. The **Instruction replacements** workbench shows the latest host instructions and tool description captured in extension-host memory, lets you paste alternate text, and previews regex rules while you toggle or edit them before applying the corresponding Cocopi settings. On VS Code versions that require an explicit utility-model choice for BYOK agents, the dashboard explains the available routing options and can apply the selected VS Code configuration.

### Use AI inline completions

Hover the Cocopi status-bar icon for a compact account/model/usage summary plus quick links to the dashboard, Token Tracker, and Diagnostics. Click the icon to open the richer Cocopi dashboard with card-style status and configuration actions; VS Code builds with the proposed Chat status item API also mirror that summary in the native Chat/Copilot status dashboard. **Inline Options** expands autocomplete controls for Cocopi context-budget settings, VS Code's native inline-suggest setting, and event debug logs. You can also run **Cocopi: Toggle Inline Completions** from the command palette, or use **Manage Cocopi** → **Toggle Inline Completions**, to enable or disable Cocopi ghost-text completions. The command shows a small confirmation popup after changing the setting. You can also set `cocopi.inlineCompletions.enabled` directly in Settings.

Run **Cocopi: Set Inline Completion Model** to choose the autocomplete model. If inline completions are disabled, the command offers an **Enable Now** popup action. The default `auto` mode prefers GPT-6 Luna from the signed-in account catalog, then GPT-6 Sol, and only then `cocopi.model`. VS Code's own `editor.inlineSuggest.enabled` setting must also allow inline suggestions.

For testing, set `cocopi.debugLevel` to `events` or `payloads` and open the **Cocopi** output channel. Inline completion attempts log request metadata, selected model, context sizes, and stream event types. `payloads` also logs request/event payloads and can include surrounding editor text.

### Review local diagnostics

Diagnostics are intended for troubleshooting extension behavior. They are stored locally, redact credentials, and can be disabled with `cocopi.issueTracking`.

## Cocopi Goalkeeper

Goalkeeper stands in for you in a Copilot chat. `/goalkeeper <goal>` delegates the follow-up; it does not change the agent's permissions. When you send a normal message, including by steering an active turn, you take over. Goalkeeper stops scheduling follow-ups without cancelling the agent's current work. To hand control back, start a new `/goalkeeper` goal.

In a Copilot session, use **Chat: Install Plugin from Source** and select `plugins/goalkeeper`. Start with `/goalkeeper <goal>`. While the agent is working, **Steer with** `/goalkeeper off` to dismiss Goalkeeper without stopping the current turn. If the chat is idle, send `/goalkeeper off` normally. A normal user message also dismisses the goal; only an explicit `/goalkeeper <goal>` starts a new delegation. A `<goal>` marker from the agent does not enable Goalkeeper.

Goalkeeper normally uses Copilot's background shell wake-ups. If a pending reply ends without an armed watcher, the Stop hook requests one recovery turn to arm it. It requires Node.js and an available background shell tool. End replies with a final standalone `<goal>complete</goal>` or `<goal>pending</goal>`, or use a final `<goal>` block to request user input. For an existing background task, `<goal wait="120" shell="123">Waiting for tests.</goal>` schedules a check-in in seconds, capped at five minutes. Use the actual shell ID to cancel the check-in when that command completes; omit `shell` if the ID is unknown. A newer wait replaces the previous check-in automatically; the agent does not need to cancel the old watcher first.

Use `cocopi.goalkeeper.prependInstructions` and `cocopi.goalkeeper.appendInstructions` to customize the goal instructions. Goals and settings are stored locally under `$COPILOT_HOME/cocopi-goalkeeper` (default `~/.copilot/cocopi-goalkeeper`).

## Commands

| Command | Description |
| --- | --- |
| `Cocopi: Sign In` | Starts browser OAuth and stores credentials in VS Code SecretStorage. |
| `Cocopi: Sign Out` | Clears stored Cocopi credentials and closes reusable Codex WebSocket sessions. |
| `Cocopi: Show Status` | Shows sign-in state, fallback model, usage-limit status, and tracker actions. |
| `Cocopi: Set Fallback Model` | Sets `cocopi.model`, used when no selected Cocopi model is available. |
| `Cocopi: Set Inline Completion Model` | Sets `cocopi.inlineCompletions.model`, used by Cocopi AI autocomplete. |
| `Cocopi: Show Inline Completion Options` | Opens expanded inline autocomplete controls for state, model, settings, and debug logging. |
| `Cocopi: Toggle Inline Completions` | Enables or disables Cocopi AI autocomplete with a confirmation popup. |
| `Cocopi: Show Token Tracker` | Opens local token, cache, model, reasoning, transport, and usage-limit summaries. |
| `Cocopi: Show Diagnostics` | Opens local redacted diagnostics for runtime anomalies. |
| `Manage Cocopi` | Opens the compact Cocopi management menu. |

## Settings

### Common settings

| Setting | Default | Description |
| --- | --- | --- |
| `cocopi.model` | `gpt-5.5` | Fallback Codex model id. |
| `cocopi.reasoningEffort` | `default` | Reasoning mode for Cocopi requests: `default`, `none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`, or `ultra`. Ultra sends the model's valid catalog `multi_agent_reasoning_effort` when present, otherwise `max` or its compatibility fallback; unlike Max, it also adds proactive VS Code `runSubagent` policy when the tool and model catalog permit it. It never sends literal `ultra` or means model-default reasoning. |
| `cocopi.reasoningSummary` | `auto` | Reasoning summary behavior: `auto`, `model-default`, `off`, `concise`, or `detailed`. |
| `cocopi.serviceTier` | `auto` | Processing tier override: `auto`, `flex`, or `priority`. |
| `cocopi.transport` | `websocket` | Responses transport: `websocket` or `sse`. |
| `cocopi.tokenTracking` | `true` | Enables local Token Tracker entries. |
| `cocopi.issueTracking` | `true` | Enables local Diagnostics entries. |
| `cocopi.debugLevel` | `off` | Controls output-channel diagnostics. `payloads` can include prompt and output text; credentials are still redacted. |

### Inline completion settings

| Setting | Default | Description |
| --- | --- | --- |
| `cocopi.inlineCompletions.enabled` | `false` | Enables Cocopi AI autocomplete. Kept opt-in because it sends editor context as you type. |
| `cocopi.inlineCompletions.model` | `auto` | Autocomplete model id. `auto` prefers GPT-6 Luna, then GPT-6 Sol, then `cocopi.model`. |
| `cocopi.inlineCompletions.maxPrefixCharacters` | `6000` | Maximum characters before the cursor sent as completion context. |
| `cocopi.inlineCompletions.maxSuffixCharacters` | `2000` | Maximum characters after the cursor sent as completion context. |
| `cocopi.inlineCompletions.timeoutMs` | `10000` | Inline completion stream idle timeout. Set `0` to disable this timeout. |

### Advanced settings

| Setting | Default | Description |
| --- | --- | --- |
| `cocopi.apiBaseUrl` | `https://chatgpt.com/backend-api/codex` | Base URL for the ChatGPT Codex backend API. |
| `cocopi.authMode` | `secretStorage` | Credential source for runtime requests. |
| `cocopi.chatInstructions` | empty | Custom instructions to apply to Cocopi chat requests. |
| `cocopi.chatInstructionsPlacement` | `append` | How to place `cocopi.chatInstructions`: append to source instructions, replace source instructions, or turn custom instructions off. |
| `Cocopi: Sign In with Device Code` | Signs in without a localhost callback or port forwarding and uses the same VS Code SecretStorage. |
| `cocopi.chatRegexFlags` | `g` | Regex flags used with Cocopi chat instruction and tool description replacement maps. |
| `cocopi.chatInstructionsRegexReplacements` | built-in regex map | Regex pattern-to-replacement entries always applied to chat instruction text. User entries add patterns or override defaults by using the same pattern key. Empty replacement text removes matches for a custom pattern; set a default pattern to empty text to disable that built-in replacement. |
| `cocopi.chatToolDescriptionRegexReplacements` | built-in regex map | Regex pattern-to-replacement entries always applied to VS Code tool descriptions. User entries add patterns or override defaults by using the same pattern key. Empty replacement text removes matches for a custom pattern; set a default pattern to empty text to disable that built-in replacement. |
| `cocopi.editProgressIntervalMs` | `30000` | Elapsed-time edit progress cadence in milliseconds. Set `0` to disable timed edit progress. |
| `cocopi.streamIdleTimeoutMs` | `120000` | Stream idle timeout in milliseconds. Set `0` to disable. |
| `cocopi.workerTransport` | `true` | Worker-owned WebSocket/SSE reception and idle timers. Keeps receiving during extension-host stalls; does not make a frozen UI responsive. Requires direct network access; VS Code proxy/certificate patches are not inherited. Set to `false` to use in-host transport. |
| `cocopi.useModelDefaultCompactionLimit` | `true` | Uses the model-provided auto-compaction limit when available. |
| `cocopi.lowestContextWindow` | `true` | Advertises only the lowest catalog context tier and its fixed default input budget, working around the upstream Copilot BYOK context-window bug. Disable to restore extended choices at your own discretion. |
| `cocopi.compactionFallbackStrategy` | `ninety-percent` | Fallback compaction threshold when no model-provided limit is available. |

## Privacy and storage

- Runtime credentials are stored in **VS Code SecretStorage**.
- Token Tracker and Diagnostics are private local extension data.
- Cocopi redacts credentials from diagnostics and debug output.
- Cocopi does not intentionally log bearer tokens, refresh tokens, ID tokens, or raw credentials.
- `cocopi.debugLevel: payloads` can log prompt and output payload text. Keep it off unless debugging locally.
- Inline completions are opt-in because they send limited surrounding editor text to the selected Codex model as you type.
- `.env` is only for local development and live smoke tests; it is not used as runtime extension storage.
- When worker transport is enabled, response backlog can spill into encrypted, request-scoped temporary files. Keys stay in worker memory; files are removed after delivery/cancellation/disposal. No request credentials are written to this spool. See [worker transport limits and verification](docs/worker-transport-plan.md).

## Troubleshooting

- If requests fail after a successful sign-in, run **Cocopi: Show Status** to check usage-limit and fallback-model state.
- `cocopi.workerTransport` is enabled by default and preserves reception of the original generation while the host is blocked; increasing the timeout or switching between in-host WebSocket/SSE does not isolate reception. If direct worker networking is incompatible with your proxy/certificate setup, set it to `false` for subsequent requests. Installed-extension and proxy/certificate testing remain pending.
- Genuine server silence still triggers `cocopi.streamIdleTimeoutMs`. Worker/storage failures remain explicit and never silently switch to in-host transport or replay the request. Oversized requests/events and exhausted storage budgets are rejected rather than buffered without limit.
- Select a Cocopi model directly in the Copilot harness; `@cocopi` is no longer an entry point.
- If inline completions do not appear, run **Cocopi: Toggle Inline Completions**, ensure VS Code's `editor.inlineSuggest.enabled` is enabled, then run **Cocopi: Set Inline Completion Model**. Set `cocopi.debugLevel` to `events` to confirm requests appear in the **Cocopi** output channel.
- If you need detailed request diagnostics, temporarily set `cocopi.debugLevel` to `metadata` or `events`. Use `payloads` only for local debugging because it can include prompt and output text.

## Support

If Cocopi has helped your workflow, consider supporting the project so tools like this can keep existing.

- [Ko-fi](https://ko-fi.com/shortfuse)
- [Patreon](https://www.patreon.com/c/CLShortFuse)

## Development from source

Install dependencies:

```powershell
npm install
```

Run validation:

```powershell
npm run check
npm run lint
npm test
npm run validate
```

Package a VSIX:

```powershell
npm run package:vsix
```

The packaged extension is written to `out/cocopi-<version>.vsix`.

Nightly GitHub prereleases are created by `.github/workflows/nightly-release.yml`. The workflow packages a VSIX and skips itself when there are no commits since the latest `nightly-*` prerelease.

Regenerate PNG artwork and the status icon font from the SVG sources with:

```powershell
npm run assets:render
```

## Maintainer docs

If you are working on Cocopi itself and need the rationale behind bridge behavior or host-specific workarounds, start with these docs:

- [docs/cocopi-local-semantics.md](./docs/cocopi-local-semantics.md) for Cocopi-specific behavior, heuristics, host quirks, and rationale.
- [docs/previous-response-continuation.md](./docs/previous-response-continuation.md) for `previous_response_id`, replay restoration, and continuation decisions.
- [docs/compaction-strategy.md](./docs/compaction-strategy.md) for VS Code compaction behavior and parity goals.
- [docs/testing.md](./docs/testing.md) for validation scope and test commands.
- [docs/construction-plan.md](./docs/construction-plan.md) for broader implementation constraints and project direction.

## Notes

Cocopi targets Codex-backed ChatGPT backend behavior and follows upstream Codex wire semantics where practical. Cocopi is not an official Microsoft, GitHub, or OpenAI extension.
