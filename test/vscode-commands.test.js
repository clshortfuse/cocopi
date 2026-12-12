// @ts-nocheck
import test from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";

import { COCOPI_COMMANDS, registerCocopiCommands, selectInlineCompletionModel, selectModel, showAuthStatus, showInlineCompletionOptions, signIn, signInWithDeviceCode, signOut, toggleInlineCompletions } from "../lib/vscode/commands.js";
import { clearCocopiInstructionReplacementSnapshots, recordCocopiInstructionReplacementSnapshot } from "../lib/vscode/instruction-replacements.js";
import { recordCocopiIssue, clearCocopiIssues } from "../lib/vscode/issues.js";
import { CODEX_SECRET_KEYS } from "../lib/vscode/secret-storage.js";
import { startCocopiLiveRequest } from "../lib/vscode/live-sessions.js";
import { clearCocopiRateLimitSnapshots, clearCocopiRemoteUsageAnalyticsSnapshots, clearCocopiTokenCacheDebugSummaries, recordCocopiRateLimitSnapshots, recordCocopiRemoteUsageAnalytics, recordCocopiTokenCacheSummary, waitForCocopiTokenCacheDebugStorage } from "../lib/vscode/token-cache-debug.js";

class MarkdownString {
  constructor(value = "", supportThemeIcons = false) {
    this.value = value;
    this.supportThemeIcons = supportThemeIcons;
  }
}

test("active requests use compact cards with escaped details and stable refresh targets", async (testContext) => {
  const now = 1000.25;
  testContext.mock.method(performance, "now", () => now);
  const request = startCocopiLiveRequest("model<fixture>");
  request.update({ sessionId: "session<private>", turn: 2, stage: "Waiting for server" });
  request.recordTransportStatus({ transport: "websocket", heartbeat: "waiting", lastDataAt: now, lastPingAt: now + 60_000, lastPongAt: now + 30_000, pongDeadlineAt: now + 90_000, responseIdleDeadlineAt: now + 120_000 });
  testContext.mock.method(performance, "now", () => now + 65_000);
  testContext.mock.method(Date, "now", () => 9_000_000_000_000);
  request.recordEvent({ type: "response.in_progress" });
  const context = fakeContext();
  const vscode = fakeVscode({ statusBar: true });
  try {
    registerCocopiCommands(context, vscode);
    const openTracker = () => vscode.commands.callbacks.get(COCOPI_COMMANDS.showLiveTracker)?.();
    await openTracker();
    const html = vscode.panels[0].webview.html;
    assert.equal(vscode.panels[0].viewType, "cocopiLiveTracker");
    assert.match(html, /aria-label="Active requests"/u);
    assert.match(html, /<h1>Live Tracker<\/h1>/u);
    assert.equal(vscode.statusBarItems[0].text, "$(cocopi-logo) 1");
    const tooltip = vscode.statusBarItems[0].tooltip;
    assert.match(tooltip.value, /\$\(pulse\) Requests<\/th><td>1<\/td>/u);
    request.update({ stage: "Receiving server events" });
    assert.equal(vscode.statusBarItems[0].tooltip, tooltip);
    request.update({ stage: "Waiting for server" });
    assert.match(html, /data-live-count>1<\/span>/u);
    assert.match(html, /class="live-request-card" data-live-request-id="\d+"/u);
    assert.match(html, /data-live-model>model&lt;fixture&gt;</u);
    assert.match(html, /data-live-stage>Waiting for server</u);
    assert.match(html, /data-live-elapsed>1m 5s elapsed</u);
    assert.match(html, /data-live-activity>Last event 0s ago</u);
    assert.match(html, /data-live-progress>No output progress yet</u);
    assert.match(html, /data-live-deadline>Response idle timeout in 55s</u);
    assert.match(html, /data-live-heartbeat>WebSocket heartbeat: waiting; ping 5s ago; pong 35s ago</u);
    assert.match(html, /data-live-heartbeat-deadline>Transport silence timeout in 25s</u);
    assert.match(html, /data-live-wire>Last transport data 65s ago; server ping not observed</u);
    assert.match(html, /data-live-event>response\.in_progress</u);
    assert.match(html, /<details class="live-request-details"><summary>Request details<\/summary>/u);
    assert.match(html, /data-live-session>session&lt;private&gt;</u);
    assert.match(html, /data-live-turn>2</u);
    assert.doesNotMatch(html, /<details class="live-request-details" open/u);
    assert.doesNotMatch(html, /liveRequests\.innerHTML\s*=/u);
    request.recordTransportStatus({ transport: "websocket", heartbeat: "waiting", pongDeadlineAt: now + 60_000, responseIdleDeadlineAt: now + 60_000 });
    await openTracker();
    const overdue = vscode.panels.at(-1).webview.html;
    assert.match(overdue, /Response idle timeout overdue by 5s/u);
    assert.match(overdue, /Transport silence timeout overdue by 5s/u);
    request.recordTransportStatus({ transport: "websocket", heartbeat: "probing", pongDeadlineAt: now + 90_000 });
    await openTracker();
    assert.match(vscode.panels.at(-1).webview.html, /Transport silence timeout in 25s/u);
    request.recordTransportStatus({ transport: "websocket", heartbeat: "unconfirmed" });
    await openTracker();
    assert.match(vscode.panels.at(-1).webview.html, /pong support unconfirmed; incoming traffic monitored/u);
    request.recordTransportStatus({ transport: "sse", heartbeat: "unsupported", lastDataAt: now + 64_000 });
    await openTracker();
    const sse = vscode.panels.at(-1).webview.html;
    assert.match(sse, /SSE: no ping\/pong; byte activity monitored/u);
    assert.match(sse, /Last transport data 1s ago/u);
    assert.match(sse, /Response idle timer inactive/u);
    request.recordTransportStatus({ transport: "websocket", heartbeat: "unsupported" });
    await openTracker();
    assert.match(vscode.panels.at(-1).webview.html, /WebSocket heartbeat unavailable in this runtime/u);
    request.dispose();
    assert.match(vscode.statusBarItems[0].tooltip.value, /\$\(pulse\) Requests<\/th><td>0<\/td>/u);
    assert.equal(vscode.statusBarItems[0].text, "$(cocopi-logo) 0");
    assert.equal(vscode.statusBarItems[0].visible, true);
    await openTracker();
    const empty = vscode.panels.at(-1).webview.html;
    assert.match(empty, /data-live-count>0<\/span>/u);
    assert.match(empty, /data-live-empty>No active model requests\.<\/p>/u);
    await vscode.commands.callbacks.get(COCOPI_COMMANDS.status)?.();
    const dashboard = vscode.panels.at(-1).webview.html;
    assert.doesNotMatch(dashboard, /cocopiLiveRequests|data-live-request-id|Live request diagnostics/u);
    assert.match(dashboard, /cocopi\.showLiveTracker/u);
  } finally {
    request.dispose();
    for (const subscription of context.subscriptions) subscription.dispose();
    for (const panel of vscode.panels) panel.dispose?.();
  }
});

test("Live Tracker refreshes independently of settings and clears its timer on close", async (testContext) => {
  testContext.mock.timers.enable({ apis: ["setInterval"] });
  const context = fakeContext();
  const vscode = fakeVscode({ statusBar: true });
  registerCocopiCommands(context, vscode);
  await vscode.commands.callbacks.get(COCOPI_COMMANDS.status)?.();
  const dashboard = vscode.panels[0];
  await vscode.commands.callbacks.get(COCOPI_COMMANDS.showLiveTracker)?.();
  const tracker = vscode.panels[1];
  const request = startCocopiLiveRequest("fixture");
  try {
    testContext.mock.timers.tick(1000);
    assert.equal(tracker.postedMessages.length, 1);
    assert.equal(tracker.postedMessages[0].type, "cocopiLiveRequests");
    assert.match(tracker.postedMessages[0].html, /data-live-count>1</u);
    assert.deepEqual(dashboard.postedMessages, []);
    tracker.dispose();
    request.dispose();
    testContext.mock.timers.tick(5000);
    assert.equal(tracker.postedMessages.length, 1);
    assert.equal(vscode.statusBarItems[0].text, "$(cocopi-logo) 0");
    assert.equal(vscode.statusBarItems[0].visible, true);
  } finally {
    request.dispose();
    for (const subscription of context.subscriptions) subscription.dispose();
    for (const panel of vscode.panels) panel.dispose?.();
  }
});

test("registerCocopiCommands wires diagnostics webview commands", async () => {
  clearCocopiIssues();
  clearCocopiTokenCacheDebugSummaries();
  clearCocopiRemoteUsageAnalyticsSnapshots();
  recordCocopiIssue({
    severity: "warning",
    category: "token-cache",
    title: "Cache miss",
    details: "A cache miss was detected.",
    metadata: { model: "gpt-test", cachedTokens: 0 }
  });
  recordCocopiTokenCacheSummary(tokenCacheSummary({
    id: 1,
    hostRequestIndex: 1,
    conversationSummary: "Setup conversation",
    conversationDescription: "Initial setup of cache summary UI",
    selectedModel: "gpt-test:fast",
    serviceTier: "priority",
    serviceTierSource: "model",
    reasoningEffort: "xhigh",
    reasoningSummary: "detailed",
    fastRequested: true,
    sessionInitialTokens: 100,
    sessionCumulativeTokens: 120
  }));
  recordCocopiTokenCacheSummary(tokenCacheSummary({
    id: 3,
    hostRequestIndex: 1,
    sessionId: "cocopi-language-model-blank"
  }));

  const vscode = fakeVscode();
  const context = fakeContext();
  registerCocopiCommands(context, vscode);
  await waitForCocopiTokenCacheDebugStorage();
  recordCocopiRemoteUsageAnalytics({
    startDate: "2026-04-01",
    endDate: "2026-04-30",
    tokenUnits: "tokens",
    dailyTokenUsage: [{
      date: "2026-04-30",
      productSurfaceUsageValues: {
        unknown: 60
      }
    }],
    dailyWorkspaceUsage: [{
      date: "2026-04-30",
      totals: {
        turns: 1,
        textTotalTokens: 60
      },
      clients: [{
        clientId: "CODEX_UNKNOWN_DEFAULT",
        turns: 1,
        textTotalTokens: 60
      }]
    }]
  }, {
    capturedAt: new Date("2026-04-30T12:00:00.000Z")
  });

  await vscode.commands.callbacks.get(COCOPI_COMMANDS.showDiagnostics)?.();
  assert.equal(vscode.panels[0].viewType, "cocopiDiagnostics");
  assert.equal(vscode.panels[0].title, "Diagnostics");
  assert.equal(vscode.panels[0].showOptions, vscode.ViewColumn.Active);
  assert.match(vscode.panels[0].webview.html, /Cache miss/u);
  assert.match(vscode.panels[0].webview.html, /model=gpt-test/u);
  assert.match(vscode.panels[0].webview.html, /<td title="\d{4}-\d{2}-\d{2}T[^"]+Z">[^<]+<\/td>/u);
  assert.doesNotMatch(vscode.panels[0].webview.html, /<td>\d{4}-\d{2}-\d{2}T[^<]+Z<\/td>/u);
  assert.doesNotMatch(vscode.panels[0].webview.html, /location\.reload/u);
  assert.match(vscode.panels[0].webview.html, /Extension host memory/u);
  assert.match(vscode.panels[0].webview.html, /Heap used/u);
  assert.match(vscode.panels[0].webview.html, /Captured from the VS Code extension host process/u);
  assert.match(vscode.panels[0].webview.html, /refreshDiagnostics/u);
  recordCocopiIssue({
    severity: "info",
    category: "runtime",
    title: "Live update",
    details: "Diagnostics should update without reloading the webview.",
    metadata: { source: "test" }
  });
  assert.match(vscode.panels[0].webview.html, /Live update/u);
  assert.deepEqual(vscode.panels[0].postedMessages, []);

  await vscode.commands.callbacks.get(COCOPI_COMMANDS.showTokenTracker)?.();
  assert.equal(vscode.panels[1].viewType, "cocopiTokenTracker");
  assert.equal(vscode.panels[1].title, "Token Tracker");
  assert.equal(vscode.panels[1].showOptions, vscode.ViewColumn.Active);
  assert.match(vscode.panels[1].webview.html, /Token Tracker/u);
  assert.match(vscode.panels[1].webview.html, /data-workload-filter="chat"[^>]*>Chat/u);
  assert.match(vscode.panels[1].webview.html, /data-workload-filter="utility"[^>]*>Utility/u);
  assert.match(vscode.panels[1].webview.html, /data-workload-filter="autocomplete"[^>]*>Autocomplete/u);
  assert.match(vscode.panels[1].webview.html, /General utility/u);
  assert.match(vscode.panels[1].webview.html, /Small utility/u);
  assert.match(vscode.panels[1].webview.html, /Usage by workload/u);
  assert.match(vscode.panels[1].webview.html, /State restored/u);
  assert.match(vscode.panels[1].webview.html, /text=2 toolCalls=1 toolResults=1 data=2 cocopiData=1/u);
  assert.match(vscode.panels[1].webview.html, /Conversation summary/u);
  assert.match(vscode.panels[1].webview.html, /Setup conversation/u);
  assert.match(vscode.panels[1].webview.html, /Language Model · Setup conversation · …/u);
  assert.match(vscode.panels[1].webview.html, /Language Model · Language Model host request 1 · gpt-test · hit · 60 tokens/u);
  assert.match(vscode.panels[1].webview.html, /Language Model host request 1 · gpt-test · websocket · 3 input items/u);
  assert.match(vscode.panels[1].webview.html, /Selected model/u);
  assert.match(vscode.panels[1].webview.html, /Workload subtype/u);
  assert.match(vscode.panels[1].webview.html, /Requested model/u);
  assert.match(vscode.panels[1].webview.html, /Resolved model/u);
  assert.match(vscode.panels[1].webview.html, /gpt-test:fast/u);
  assert.match(vscode.panels[1].webview.html, /Reasoning effort/u);
  assert.match(vscode.panels[1].webview.html, /xhigh/u);
  assert.match(vscode.panels[1].webview.html, /Reasoning summary/u);
  assert.match(vscode.panels[1].webview.html, /detailed/u);
  assert.match(vscode.panels[1].webview.html, /Service tier/u);
  assert.match(vscode.panels[1].webview.html, /priority/u);
  assert.match(vscode.panels[1].webview.html, /Request kind/u);
  assert.match(vscode.panels[1].webview.html, /compaction/u);
  assert.match(vscode.panels[1].webview.html, /Turn kind/u);
  assert.match(vscode.panels[1].webview.html, /VS Code summary generation/u);
  assert.match(vscode.panels[1].webview.html, /Cache risk/u);
  assert.match(vscode.panels[1].webview.html, /low risk/u);
  assert.match(vscode.panels[1].webview.html, /Low risk because uncached input stayed below 10000 tokens/u);
  assert.match(vscode.panels[1].webview.html, /Uncached input tokens/u);
  assert.match(vscode.panels[1].webview.html, /50 uncached input/u);
  assert.match(vscode.panels[1].webview.html, /Continuation/u);
  assert.match(vscode.panels[1].webview.html, /previous-response/u);
  assert.match(vscode.panels[1].webview.html, /Current weekly cycle token totals/u);
  assert.match(vscode.panels[1].webview.html, /Rolling 7d fallback/u);
  assert.match(vscode.panels[1].webview.html, /API-metered units/u);
  assert.match(vscode.panels[1].webview.html, /Raw Cocopi-local counters only/u);
  assert.match(vscode.panels[1].webview.html, /This extension local usage/u);
  assert.match(vscode.panels[1].webview.html, /Account quota depletion/u);
  assert.match(vscode.panels[1].webview.html, /This extension chat and session usage/u);
  assert.match(vscode.panels[1].webview.html, /Account usage by surface/u);
  assert.match(vscode.panels[1].webview.html, /not Cocopi-only/u);
  assert.match(vscode.panels[1].webview.html, /CODEX_UNKNOWN_DEFAULT \(unknown\/default; may include Cocopi\)/u);
  assert.match(vscode.panels[1].webview.html, /not uniquely Cocopi/u);
  assert.match(vscode.panels[1].webview.html, /Request duration/u);
  assert.match(vscode.panels[1].webview.html, /First output/u);
  assert.match(vscode.panels[1].webview.html, /5\.00 output tokens\/s/u);
  assert.match(vscode.panels[1].webview.html, /Wire mode/u);
  assert.match(vscode.panels[1].webview.html, /previous-response/u);
  assert.match(vscode.panels[1].webview.html, /Fast requested/u);
  assert.match(vscode.panels[1].webview.html, /title="\d{4}-\d{2}-\d{2}T/u);
  assert.match(vscode.panels[1].webview.html, /Conversation description/u);
  assert.match(vscode.panels[1].webview.html, /Initial setup of cache summary UI/u);
  assert.match(vscode.panels[1].webview.html, /Session token count/u);
  assert.match(vscode.panels[1].webview.html, /100 \+ 20 = 120/u);
  assert.match(vscode.panels[1].webview.html, /\b1 request · 60 tokens · 50 uncached · avg 2\.00s · 5\.00 output tokens\/s/u);
  assert.doesNotMatch(vscode.panels[1].webview.html, /when token tracking is enabled/u);
  assert.match(vscode.panels[1].webview.html, /Private local diagnostics stored in VS Code private storage/u);
  assert.match(vscode.panels[1].webview.html, /Delete 1-request sessions/u);
  assert.match(vscode.panels[1].webview.html, /Delete all sessions/u);
  assert.match(vscode.panels[1].webview.html, /deleteTokenCacheSessions/u);
  assert.match(vscode.panels[1].webview.html, /data-delete-entry-id="1"/u);
  assert.match(vscode.panels[1].webview.html, /data-delete-session-id="cocopi-language-model-test"/u);
  assert.match(vscode.panels[1].webview.html, /\.cache-status-hit \{ background: var\(--vscode-testing-iconPassed, #73c991\)/u);
  assert.match(vscode.panels[1].webview.html, /\.phase-summary-generation/u);
  assert.match(vscode.panels[1].webview.html, /\.phase-tool-continuation/u);
  assert.match(vscode.panels[1].webview.html, /\.risk-high/u);
  assert.match(vscode.panels[1].webview.html, /<span class="cache-status cache-status-hit">hit<\/span> 50\.0% hit/u);
  assert.match(vscode.panels[1].webview.html, /50\.0% hit · 50 uncached input · 60 tokens \(in 50 \/ out 10\) · 2\.00s · 5\.00 output tokens\/s/u);

  recordCocopiTokenCacheSummary(tokenCacheSummary({ id: 2, hostRequestIndex: 2, cacheHitRatio: undefined, sessionId: "cocopi-language-model-test" }));
  await new Promise((resolve) => setTimeout(resolve, 280));
  assert.deepEqual(vscode.panels[1].postedMessages.map((message) => message.type), ["appendTokenCacheSummaries"]);
  assert.equal(vscode.panels[1].postedMessages[0].groups?.[0]?.sessionId, "cocopi-language-model-test");
  assert.equal(vscode.panels[1].postedMessages[0].groups?.[0]?.conversationSummary, "Setup conversation");
  assert.match(vscode.panels[1].postedMessages[0].groups?.[0]?.entriesHtml, /100 \+ 80 = 180/u);
  assert.match(vscode.panels[1].postedMessages[0].groups?.[0]?.entriesHtml, /<span class="cache-status cache-status-hit">hit<\/span> 50\.0% hit/u);
  assert.match(vscode.panels[1].postedMessages[0].groups?.[0]?.entriesHtml, /50\.0% hit · 50 uncached input · 60 tokens \(in 50 \/ out 10\) · 2\.00s · 5\.00 output tokens\/s/u);
  assert.equal(vscode.panels[1].postedMessages[0].groups?.[0]?.sessionCumulativeTokens, 180);
  assert.match(vscode.panels[1].postedMessages[0].groups?.[0]?.sessionStats ?? "", /120 tokens · 100 uncached/u);
  assert.match(vscode.panels[1].postedMessages[0].analyticsHtml ?? "", /This extension local usage/u);
  assert.match(vscode.panels[1].postedMessages[0].analyticsHtml ?? "", /Current weekly cycle token totals/u);

  vscode.panels[1].dispose();
  assert.equal(context.subscriptions.length, Object.keys(COCOPI_COMMANDS).length + 1);
});

test("Cocopi status bar item is clickable", () => {
  const vscode = fakeVscode({ statusBar: true });
  const context = fakeContext();
  registerCocopiCommands(context, vscode);

  assert.equal(vscode.statusBarItems[0].alignment, 2);
  assert.equal(vscode.statusBarItems[0].priority, 0);
  assert.equal(vscode.statusBarItems[0].name, "Cocopi");
  assert.equal(vscode.statusBarItems[0].command, COCOPI_COMMANDS.status);
  assert.equal(vscode.statusBarItems[0].text, "$(cocopi-logo) 0");
  assert.equal(vscode.statusBarItems[0].tooltip.supportThemeIcons, true);
  assert.equal(vscode.statusBarItems[0].tooltip.supportHtml, true);
  assert.match(vscode.statusBarItems[0].tooltip.value, /\*\*Cocopi\*\*/u);
  assert.match(vscode.statusBarItems[0].tooltip.value, /<table>/u);
  assert.match(vscode.statusBarItems[0].tooltip.value, /\$\((?:sync~spin|warning|check)\) Account/u);
  assert.match(vscode.statusBarItems[0].tooltip.value, /Loading|Not signed in/u);
  assert.match(vscode.statusBarItems[0].tooltip.value, /\$\(server\) Model/u);
  assert.match(vscode.statusBarItems[0].tooltip.value, /\$\(edit\) Inline/u);
  assert.match(vscode.statusBarItems[0].tooltip.value, /\$\(pulse\) Usage/u);
  assert.doesNotMatch(vscode.statusBarItems[0].tooltip.value, /Diagnostics|cocopi\.showDiagnostics/u);
  assert.doesNotMatch(vscode.statusBarItems[0].tooltip.value, /class="/u);
  assert.doesNotMatch(vscode.statusBarItems[0].tooltip.value, /\| Status \| Detail \|/u);
  assert.match(vscode.statusBarItems[0].tooltip.value, /Open Dashboard/u);
  assert.match(vscode.statusBarItems[0].tooltip.value, /Token Tracker/u);
  assert.match(vscode.statusBarItems[0].tooltip.value, /Sign In/u);
  assert.doesNotMatch(vscode.statusBarItems[0].tooltip.value, /Enable Inline/u);
  assert.doesNotMatch(vscode.statusBarItems[0].tooltip.value, /Set Inline Model/u);
  assert.doesNotMatch(vscode.statusBarItems[0].tooltip.value, /Inline Options/u);
  assert.match(vscode.statusBarItems[0].tooltip.value, /Click for the full Cocopi dashboard/u);
  assert.doesNotMatch(vscode.statusBarItems[0].tooltip.value, /management menu/u);
  assert.doesNotMatch(vscode.statusBarItems[0].tooltip.value, /pin these actions/u);
  assert.deepEqual(vscode.statusBarItems[0].tooltip.isTrusted, {
    enabledCommands: [
      COCOPI_COMMANDS.status,
      COCOPI_COMMANDS.showTokenTracker,
      COCOPI_COMMANDS.showLiveTracker,
      COCOPI_COMMANDS.showDiagnostics,
      COCOPI_COMMANDS.signIn,
      COCOPI_COMMANDS.signOut,
      COCOPI_COMMANDS.selectModel,
      COCOPI_COMMANDS.showInlineCompletionOptions,
      COCOPI_COMMANDS.selectInlineCompletionModel,
      COCOPI_COMMANDS.toggleInlineCompletions
    ]
  });
  assert.equal(vscode.statusBarItems[0].visible, true);
});

test("Cocopi status action opens the dashboard webview", async (testContext) => {
  clearCocopiRateLimitSnapshots();
  clearCocopiTokenCacheDebugSummaries();
  const calls = [];
  testContext.mock.method(globalThis, "fetch", async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (/\/models\?/u.test(String(url))) {
      return Response.json({
        models: [
          { slug: "gpt-5.6-sol", display_name: "GPT-5.6 Sol", context_window: 372_000 },
          { slug: "gpt-5.6-terra", display_name: "GPT-5.6 Terra", context_window: 372_000 },
          { slug: "gpt-5.6-luna", display_name: "GPT-5.6 Luna", context_window: 372_000 },
          { slug: "gpt-5.5", display_name: "GPT-5.5", context_window: 128_000 },
          { slug: "gpt-5.3-codex-spark", display_name: "GPT-5.3 Codex Spark", context_window: 64_000, supported_in_api: false }
        ]
      });
    }

    return Response.json({
      plan_type: "pro",
      rate_limit: {
        primary_window: {
          used_percent: 42,
          limit_window_seconds: 18_000,
          reset_at: 1_700_000_000
        },
        secondary_window: {
          used_percent: 21,
          limit_window_seconds: 604_800,
          reset_at: 1_700_604_800
        }
      },
      additional_rate_limits: [{
        limit_name: "GPT-5.3-Codex-Spark",
        metered_feature: "codex_bengalfox",
        rate_limit: {
          primary_window: {
            used_percent: 6,
            limit_window_seconds: 18_000,
            reset_at: 1_700_000_000
          },
          secondary_window: {
            used_percent: 0,
            limit_window_seconds: 604_800,
            reset_at: 1_700_604_800
          }
        }
      }]
    });
  });
  const context = fakeContext(new Map([
    [CODEX_SECRET_KEYS.accessToken, "access-token"],
    [CODEX_SECRET_KEYS.refreshToken, "refresh-token"],
    [CODEX_SECRET_KEYS.idToken, "id-token"],
    [CODEX_SECRET_KEYS.chatgptAccountId, "account-id"],
    [CODEX_SECRET_KEYS.chatgptPlanType, "pro"]
  ]));
  const vscode = fakeVscode({ statusBar: true });
  registerCocopiCommands(context, vscode);

  await vscode.commands.callbacks.get(COCOPI_COMMANDS.status)?.();

  assert.match(calls[0]?.url ?? "", /\/usage$/u);
  assert.ok(calls.some((call) => /\/models\?/u.test(call.url)));
  assert.equal(vscode.panels[0].viewType, "cocopiStatus");
  assert.equal(vscode.panels[0].title, "Cocopi");
  assert.equal(vscode.panels[0].options.enableScripts, true);
  assert.match(vscode.panels[0].webview.html, /<h1>Cocopi<\/h1>/u);
  assert.match(vscode.panels[0].webview.html, /class="dashboard"/u);
  assert.match(vscode.panels[0].webview.html, /class="status-card hero"/u);
  assert.match(vscode.panels[0].webview.html, /Codex account ready/u);
  assert.match(vscode.panels[0].webview.html, /Signed in · pro/u);
  assert.doesNotMatch(vscode.panels[0].webview.html, /class="card-grid"/u);
  assert.doesNotMatch(vscode.panels[0].webview.html, /Codex usage limits/u);
  assert.match(vscode.panels[0].webview.html, /Quota windows/u);
  assert.match(vscode.panels[0].webview.html, /<progress max="100" value="58">58%<\/progress>/u);
  assert.match(vscode.panels[0].webview.html, /Regular weekly/u);
  assert.match(vscode.panels[0].webview.html, /94% left/u);
  assert.match(vscode.panels[0].webview.html, /Spark weekly/u);
  assert.doesNotMatch(vscode.panels[0].webview.html, /Extension host memory/u);
  assert.match(vscode.panels[0].webview.html, /Feature gates/u);
  assert.match(vscode.panels[0].webview.html, /Inline autocomplete/u);
  assert.match(vscode.panels[0].webview.html, /Token Tracker recording/u);
  assert.match(vscode.panels[0].webview.html, /Runtime diagnostics/u);
  assert.match(vscode.panels[0].webview.html, /Reasoning summaries/u);
  assert.match(vscode.panels[0].webview.html, /data-setting="editor\.inlineSuggest\.enabled"/u);
  assert.doesNotMatch(vscode.panels[0].webview.html, /Checkpoint file changes/u);
  assert.doesNotMatch(vscode.panels[0].webview.html, /Context usage indicator/u);
  assert.match(vscode.panels[0].webview.html, /Chat fallback model/u);
  assert.match(vscode.panels[0].webview.html, /Inline autocomplete/u);
  assert.doesNotMatch(vscode.panels[0].webview.html, /\$\(check\)|\$\(server\)|\$\(sparkle\)|\$\(pulse\)|\$\(bug\)/u);
  assert.match(vscode.panels[0].webview.html, /data-subagent-matrix/u);
  assert.match(vscode.panels[0].webview.html, /data-agent-feature-coverage/u);
  assert.match(vscode.panels[0].webview.html, /data-command="cocopi.previewSdkAgentProfile"/u);
  assert.match(vscode.panels[0].webview.html, /This does not disable SDK task, execution-subagent or session tools/u);
  assert.match(vscode.panels[0].webview.html, /Cocopi defaults to the lowest catalog tier and a fixed recommended input budget/u);
  assert.match(vscode.panels[0].webview.html, /data-matrix-parents/u);
  assert.match(vscode.panels[0].webview.html, /data-command="refresh">Refresh/u);
  assert.match(vscode.panels[0].webview.html, /<select name="model">/u);
  assert.match(vscode.panels[0].webview.html, /<option value="gpt-current" selected>gpt-current/u);
  assert.match(vscode.panels[0].webview.html, /<option value="gpt-5\.3-codex-spark">GPT-5\.3 Codex Spark/u);
  assert.match(vscode.panels[0].webview.html, /<select name="inlineCompletionChoice">/u);
  assert.match(vscode.panels[0].webview.html, /<option value="off" selected>Off/u);
  assert.match(vscode.panels[0].webview.html, /<option value="auto">Auto \(GPT-6 Luna\)/u);
  assert.doesNotMatch(vscode.panels[0].webview.html, /<option value="default">default<\/option>/u);
  assert.match(vscode.panels[0].webview.html, /Background tasks/u);
  assert.match(vscode.panels[0].webview.html, /<span class="utility-state off">Off<\/span>/u);
  assert.match(vscode.panels[0].webview.html, /Choose how VS Code handles chat titles, summaries, and quick helpers/u);
  assert.match(vscode.panels[0].webview.html, /<select name="utilitySetupChoice">/u);
  assert.match(vscode.panels[0].webview.html, /<option value="recommended">Recommended Cocopi workload routes/u);
  assert.match(vscode.panels[0].webview.html, /<option value="mainAgent">Use main chat model/u);
  assert.match(vscode.panels[0].webview.html, /<option value="copilot">Use GitHub Copilot/u);
  assert.match(vscode.panels[0].webview.html, /<option value="none" selected>Disable background tasks/u);
  assert.match(vscode.panels[0].webview.html, /<option value="specific">Advanced custom models/u);
  assert.match(vscode.panels[0].webview.html, /id="utilitySetupDescription"[^>]*>Reserve model use for the main conversation/u);
  assert.match(vscode.panels[0].webview.html, /id="utilityAdvancedModels" class="advanced-models" hidden>/u);
  assert.match(vscode.panels[0].webview.html, /<option value="cocopi\/gpt-current" selected>gpt-current/u);
  assert.match(vscode.panels[0].webview.html, /<select name="utilitySmallModel">/u);
  assert.match(vscode.panels[0].webview.html, /<option value="cocopi\/gpt-current" selected>gpt-current/u);
  assert.match(vscode.panels[0].webview.html, /VS Code user settings to write[\s\S]*<pre id="utilitySettingsPreview" class="utility-preview">\{[\s\S]*&quot;chat\.utilityModel&quot;: &quot;&quot;,[\s\S]*&quot;chat\.utilitySmallModel&quot;: &quot;&quot;,[\s\S]*&quot;chat\.byokUtilityModelDefault&quot;: &quot;none&quot;/u);
  assert.doesNotMatch(vscode.panels[0].webview.html, /selects the fallback when the two model fields are empty/u);
  assert.match(vscode.panels[0].webview.html, /id="applyUtilitySetup" class="primary" type="button">Apply setup/u);
  assert.doesNotMatch(vscode.panels[0].webview.html, /class="utility-choice"|data-utility-mode|utility-settings-write/u);
  assert.match(vscode.panels[0].webview.html, /Conversation context[\s\S]*Compaction follows the main model\. GPT-5\.6 currently allows about 320K input\./u);
  assert.doesNotMatch(vscode.panels[0].webview.html, /An Auto main agent compacts/u);
  assert.doesNotMatch(vscode.panels[0].webview.html, /GPT-5\.6 exposes 372K context/u);
  assert.match(vscode.panels[0].webview.html, /data-setting="chat\.byokUtilityModelDefault"/u);
  assert.match(vscode.panels[0].webview.html, /<details class="dashboard-section" data-dashboard-disclosure="autocomplete" open>/u);
  assert.match(vscode.panels[0].webview.html, /data-dashboard-disclosure="chat-routing"/u);
  assert.doesNotMatch(vscode.panels[0].webview.html, /data-dashboard-disclosure="usage"/u);
  assert.match(vscode.panels[0].webview.html, /data-dashboard-disclosure="health"/u);
  assert.match(vscode.panels[0].webview.html, /data-dashboard-disclosure="advanced"/u);
  assert.doesNotMatch(vscode.panels[0].webview.html, /data-dashboard-disclosure="(?:chat-routing|health|advanced)" open/u);
  assert.ok(vscode.panels[0].webview.html.indexOf('aria-label="Codex usage quota windows"') < vscode.panels[0].webview.html.indexOf('data-dashboard-disclosure="autocomplete"'));
  assert.match(vscode.panels[0].webview.html, /Inline autocomplete[\s\S]*Generates editor ghost text independently of the model selected for Chat/u);
  assert.match(vscode.panels[0].webview.html, /Configuration[\s\S]*<select name="inlineCompletionChoice">/u);
  assert.match(vscode.panels[0].webview.html, /Effective state[\s\S]*Cocopi[\s\S]*VS Code inline suggestions[\s\S]*Codex target/u);
  assert.match(vscode.panels[0].webview.html, /Accept ghost text with the configured inline-suggestion keybinding, commonly Tab/u);
  assert.match(vscode.panels[0].webview.html, /Open VS Code settings/u);
  assert.match(vscode.panels[0].webview.html, /\.dashboard-section \{ overflow: visible; \}/u);
  assert.match(vscode.panels[0].webview.html, /\.workload-route \.field-grid \{ grid-template-columns: repeat\(auto-fit, minmax\(min\(100%, 32ch\), 1fr\)\); \}/u);
  assert.match(vscode.panels[0].webview.html, /\.workload-route select \{ max-width: 100%; min-width: 0; \}/u);
  assert.doesNotMatch(vscode.panels[0].webview.html, /route-flow|Turn it on|Type normally/u);
  assert.match(vscode.panels[0].webview.html, /Advanced autocomplete route and request limits/u);
  assert.match(vscode.panels[0].webview.html, /No prompt-cache key is sent for autocomplete requests/u);
  assert.match(vscode.panels[0].webview.html, /Advanced utility route tuning/u);
  assert.match(vscode.panels[0].webview.html, /rememberedDisclosures/u);
  assert.match(vscode.panels[0].webview.html, /scrollY/u);
  const disclosureOrder = ["autocomplete", "chat-routing", "health", "advanced"]
    .map((id) => vscode.panels[0].webview.html.indexOf(`data-dashboard-disclosure="${id}"`));
  assert.deepEqual(disclosureOrder, disclosureOrder.toSorted((left, right) => left - right));
  assert.doesNotMatch(vscode.panels[0].webview.html, /Hidden aliases/u);
  assert.match(vscode.panels[0].webview.html, /<code>cocopi\/utility<\/code>/u);
  assert.match(vscode.panels[0].webview.html, /<code>cocopi\/utility-small<\/code>/u);
  assert.match(vscode.panels[0].webview.html, /<code>cocopi\/autocomplete<\/code>/u);
  assert.match(vscode.panels[0].webview.html, /name="routes\.utility\.model"/u);
  assert.match(vscode.panels[0].webview.html, /name="routes\.utilitySmall\.reasoningEffort"/u);
  assert.match(vscode.panels[0].webview.html, /name="routes\.autocomplete\.serviceTier"/u);
  assert.doesNotMatch(vscode.panels[0].webview.html, /name="routes\.autocomplete\.model"|Use Autocomplete selection above/u);
  assert.match(vscode.panels[0].webview.html, /The Autocomplete Mode above controls the model/u);
  assert.match(vscode.panels[0].webview.html, /Changes apply immediately/u);
  assert.doesNotMatch(vscode.panels[0].webview.html, /Save (model|autocomplete|diagnostics)/u);
  assert.doesNotMatch(vscode.panels[0].webview.html, /cocopi\.(toggleInlineCompletions|selectInlineCompletionModel|showInlineCompletionOptions|selectModel)/u);
  assert.doesNotMatch(vscode.panels[0].webview.html, /Edit common Cocopi and VS Code routing settings here/u);
  assert.match(vscode.statusBarItems[0].tooltip.value, /\$\(pulse\) Regular 5h/u);
  assert.match(vscode.statusBarItems[0].tooltip.value, /58% left · resets/u);
  assert.match(vscode.statusBarItems[0].tooltip.value, /\$\(pulse\) Weekly Usage/u);
  assert.doesNotMatch(vscode.statusBarItems[0].tooltip.value, /Regular weekly|Diagnostics/u);
  assert.match(vscode.statusBarItems[0].tooltip.value, /79% left · resets/u);
  assert.match(vscode.statusBarItems[0].tooltip.value, /\$\(sparkle\) Spark 5h/u);
  assert.match(vscode.statusBarItems[0].tooltip.value, /94% left · resets/u);
  assert.match(vscode.statusBarItems[0].tooltip.value, /\$\(sparkle\) Spark weekly/u);
  assert.match(vscode.statusBarItems[0].tooltip.value, /100% left · resets/u);

  await vscode.panels[0].receiveMessage({
    type: "updateSettings",
    settings: { inlineCompletionChoice: "auto" }
  });
  assert.deepEqual(vscode.configurationUpdates.slice(-3), [
    { key: "inlineCompletions.enabled", value: true, target: true },
    { key: "inlineCompletions.model", value: "auto", target: true },
    { key: "routes.autocomplete.model", value: "auto", target: true }
  ]);
  assert.match(vscode.panels[0].webview.html, /Codex target<\/span><strong>gpt-5\.6-sol<\/strong>/u);

  await vscode.panels[0].receiveMessage({
    type: "updateSettings",
    settings: { inlineCompletionChoice: "model:gpt-5.3-codex-spark" }
  });
  assert.deepEqual(vscode.configurationUpdates.slice(-3), [
    { key: "inlineCompletions.enabled", value: true, target: true },
    { key: "inlineCompletions.model", value: "gpt-5.3-codex-spark", target: true },
    { key: "routes.autocomplete.model", value: "gpt-5.3-codex-spark", target: true }
  ]);
  assert.match(vscode.panels[0].webview.html, /Codex target<\/span><strong>gpt-5\.3-codex-spark<\/strong>/u);
});

test("SDK profile preview action does not rerender the dashboard", async (testContext) => {
  const vscode = fakeVscode();
  const context = fakeContext();
  registerCocopiCommands(context, vscode);
  testContext.after(() => {
    for (const subscription of context.subscriptions) subscription.dispose();
  });
  await vscode.commands.callbacks.get(COCOPI_COMMANDS.status)?.();
  const panel = vscode.panels[0];
  const sentinel = "dashboard should remain unchanged";
  panel.webview.html = sentinel;
  await panel.receiveMessage({ type: "command", command: COCOPI_COMMANDS.previewSdkAgentProfile });
  assert.equal(panel.webview.html, sentinel);
});

test("utility route controls use the catalog model default and disable tuning for Auto", async (testContext) => {
  testContext.mock.method(globalThis, "fetch", async (url) => {
    if (/\/models\?/u.test(String(url))) {
      return Response.json({ models: [
        { slug: "gpt-6-luna", display_name: "GPT-6 Luna", default_reasoning_level: "medium", supported_reasoning_levels: [{ effort: "low" }, { effort: "medium" }, { effort: "max" }] },
        { slug: "gpt-6-sol", display_name: "GPT-6 Sol", default_reasoning_level: "high", supported_reasoning_levels: [{ effort: "low" }, { effort: "high" }, { effort: "max" }] }
      ] });
    }
    return Response.json({ plan_type: "pro", rate_limit: {} });
  });
  const vscode = fakeVscode();
  const context = fakeContext(new Map([
    [CODEX_SECRET_KEYS.accessToken, "access-token"],
    [CODEX_SECRET_KEYS.refreshToken, "refresh-token"],
    [CODEX_SECRET_KEYS.idToken, "id-token"],
    [CODEX_SECRET_KEYS.chatgptAccountId, "account-id"]
  ]));
  registerCocopiCommands(context, vscode);
  await vscode.commands.callbacks.get(COCOPI_COMMANDS.status)?.();

  const autoHtml = vscode.panels[0].webview.html;
  const autoUtility = autoHtml.match(/<div class="workload-route" data-workload-route="utility">([\s\S]*?)<\/div>/u)?.[1] ?? "";
  const autoSmall = autoHtml.match(/<div class="workload-route" data-workload-route="utility-small">([\s\S]*?)<\/div>/u)?.[1] ?? "";
  for (const route of [autoUtility, autoSmall]) {
    assert.match(route, /<option value="medium">medium \(default\)<\/option>/u);
    assert.match(route, /name="routes\.utility(?:Small)?\.reasoningEffort" disabled/u);
    assert.match(route, /name="routes\.utility(?:Small)?\.serviceTier" disabled/u);
    assert.doesNotMatch(route, /(?:low|max) \(default\)/u);
  }
  assert.match(autoHtml, /field\.name === 'routes\.utility\.model' \|\| field\.name === 'routes\.utilitySmall\.model'/u);

  await vscode.panels[0].receiveMessage({ type: "updateSettings", settings: { "routes.utility.model": "gpt-6-sol" } });
  const namedUtility = vscode.panels[0].webview.html.match(/<div class="workload-route" data-workload-route="utility">([\s\S]*?)<\/div>/u)?.[1] ?? "";
  assert.match(namedUtility, /<option value="high">high \(default\)<\/option>/u);
  assert.match(namedUtility, /name="routes\.utility\.reasoningEffort">/u);
  assert.match(namedUtility, /name="routes\.utility\.serviceTier">/u);
  assert.doesNotMatch(namedUtility, /name="routes\.utility\.(?:reasoningEffort|serviceTier)" disabled/u);
  vscode.panels[0].dispose();
});

test("live activity preserves hover content and only writes changed counter values", async (testContext) => {
  const vscode = fakeVscode({ chatStatus: true, statusBar: true });
  const context = fakeContext();
  const reads = testContext.mock.method(context.secrets, "get");
  registerCocopiCommands(context, vscode);
  await vscode.commands.callbacks.get(COCOPI_COMMANDS.status)?.();
  const count = reads.mock.calls.length;
  const item = vscode.statusBarItems[0];
  const diagnosticsRow = item.tooltip.value.match(/<tr><th[^>]*>[^<]*Diagnostics<\/th><td>[^<]*<\/td><\/tr>/u)?.[0];
  assert.match(item.tooltip.value, /\$\(pulse\) Requests<\/th><td>0<\/td>/u);
  assert.match(vscode.chatStatusItems[0].detail, /^\$\(pulse\) Requests: 0/u);
  let text = item.text;
  let writes = 0;
  Object.defineProperty(item, "text", {
    get() { return text; },
    set(value) { text = value; writes += 1; },
    configurable: true
  });
  const request = startCocopiLiveRequest("fixture");
  try {
    assert.equal(item.text, "$(cocopi-logo) 1");
    const tooltip = item.tooltip;
    const detail = vscode.chatStatusItems[0].detail;
    assert.equal(tooltip.value.match(/<tr><th[^>]*>[^<]*Diagnostics<\/th><td>[^<]*<\/td><\/tr>/u)?.[0], diagnosticsRow, "request start must preserve diagnostics");
    assert.match(tooltip.value, /\$\(pulse\) Requests<\/th><td>1<\/td>/u);
    assert.match(detail, /^\$\(pulse\) Requests: 1/u);
    request.update({ stage: "Waiting for server" });
    request.update({ stage: "Receiving server events" });
    assert.equal(item.tooltip, tooltip);
    assert.equal(vscode.chatStatusItems[0].detail, detail);
    assert.equal(writes, 1, "stage changes must not reassign unchanged status text");
    assert.equal(reads.mock.calls.length, count, "live activity must not read auth or trigger remote refreshes");
    request.dispose();
    assert.equal(item.text, "$(cocopi-logo) 0");
    assert.equal(item.tooltip.value.match(/<tr><th[^>]*>[^<]*Diagnostics<\/th><td>[^<]*<\/td><\/tr>/u)?.[0], diagnosticsRow, "request finish must preserve diagnostics");
    assert.match(item.tooltip.value, /\$\(pulse\) Requests<\/th><td>0<\/td>/u);
    assert.match(vscode.chatStatusItems[0].detail, /^\$\(pulse\) Requests: 0/u);
    assert.equal(writes, 2);
    for (const subscription of context.subscriptions) subscription.dispose();
    const idleTooltip = item.tooltip;
    const idleDetail = vscode.chatStatusItems[0].detail;
    const later = startCocopiLiveRequest("fixture");
    later.dispose();
    assert.equal(writes, 2);
    assert.equal(vscode.statusBarItems[0].tooltip, idleTooltip);
    assert.equal(vscode.chatStatusItems[0].detail, idleDetail);
  } finally {
    request.dispose();
    for (const subscription of context.subscriptions) subscription.dispose();
    for (const panel of vscode.panels) panel.dispose?.();
  }
});

test("Cocopi native chat status item is registered when available", async () => {
  clearCocopiRateLimitSnapshots();
  clearCocopiTokenCacheDebugSummaries();
  const vscode = fakeVscode({ chatStatus: true });
  const context = fakeContext();
  registerCocopiCommands(context, vscode);

  await vscode.commands.callbacks.get(COCOPI_COMMANDS.status)?.();

  assert.equal(vscode.chatStatusItems[0].id, "cocopi.status");
  assert.equal(vscode.chatStatusItems[0].visible, true);
  assert.equal(vscode.chatStatusItems[0].title, "Cocopi");
  assert.equal(vscode.chatStatusItems[0].description, "$(warning) Not signed in");
  assert.match(vscode.chatStatusItems[0].detail ?? "", /Fallback model: gpt-current/u);
  assert.match(vscode.chatStatusItems[0].detail ?? "", /Inline completions: Disabled · auto/u);
  assert.match(vscode.chatStatusItems[0].detail ?? "", /\[Sign In\]\(command:cocopi\.signIn\)/u);
  assert.match(vscode.chatStatusItems[0].tooltip ?? "", /native Chat status dashboard/u);
  assert.equal(vscode.panels.length, 1);
  assert.equal(vscode.panels[0].viewType, "cocopiStatus");
  assert.doesNotMatch(vscode.panels[0].webview.html, /Edit common Cocopi and VS Code routing settings here/u);
  assert.equal(vscode.quickPickItems.length, 0);
});

test("Cocopi skips chat status creation when runtime authorization is stripped", () => {
  const vscode = fakeVscode({ chatStatus: true });
  const context = fakeContext();
  context.extension.packageJSON.enabledApiProposals = [];
  registerCocopiCommands(context, vscode);
  assert.equal(vscode.chatStatusItems.length, 0);
  assert.ok(vscode.commands.callbacks.has(COCOPI_COMMANDS.status));
  for (const subscription of context.subscriptions) {
    subscription.dispose();
  }
});

test("Cocopi commands stay registered if chat status item setup fails", async () => {
  const vscode = fakeVscode({ chatStatus: true });
  vscode.window.createChatStatusItem = () => {
    throw new Error("chat status unavailable");
  };
  const context = fakeContext();

  assert.doesNotThrow(() => registerCocopiCommands(context, vscode));
  assert.ok(vscode.commands.callbacks.has(COCOPI_COMMANDS.status));

  await vscode.commands.callbacks.get(COCOPI_COMMANDS.status)?.();

  assert.equal(vscode.panels[0].viewType, "cocopiStatus");
});

test("Cocopi notifies when main account usage resets to effectively full", async (testContext) => {
  clearCocopiRateLimitSnapshots();
  const vscode = fakeVscode();
  const context = fakeContext();
  registerCocopiCommands(context, vscode);
  testContext.after(() => {
    for (const subscription of context.subscriptions) {
      subscription.dispose();
    }
    clearCocopiRateLimitSnapshots();
  });
  await waitForCocopiTokenCacheDebugStorage();

  recordCocopiRateLimitSnapshots({
    limitId: "codex_bengalfox",
    primary: { usedPercent: 40 }
  });
  recordCocopiRateLimitSnapshots({
    limitId: "codex_bengalfox",
    primary: { usedPercent: 0 }
  });
  recordCocopiRateLimitSnapshots({
    limitId: "codex",
    primary: { usedPercent: 42 },
    secondary: { usedPercent: 21 }
  });
  assert.deepEqual(vscode.informationMessages, []);

  recordCocopiRateLimitSnapshots({
    limitId: "codex",
    primary: { usedPercent: 0.01 },
    secondary: { usedPercent: 21 }
  });
  recordCocopiRateLimitSnapshots({
    limitId: "codex",
    primary: { usedPercent: 0 },
    secondary: { usedPercent: 21 }
  });

  assert.deepEqual(vscode.informationMessages, ["Account usage has been reset"]);
});

test("Cocopi dashboard reports features limited by user settings", async () => {
  clearCocopiRateLimitSnapshots();
  clearCocopiTokenCacheDebugSummaries();
  const context = fakeContext();
  const vscode = fakeVscode({
    inlineCompletionsEnabled: true,
    tokenTracking: false,
    settings: {
      "cocopi.editProgressIntervalMs": 0,
      "cocopi.issueTracking": false,
      "cocopi.reasoningSummary": "off",
      "cocopi.toolStrict": false,
      "cocopi.useModelDefaultCompactionLimit": false,
      "editor.inlineSuggest.enabled": false
    }
  });
  registerCocopiCommands(context, vscode);

  await vscode.commands.callbacks.get(COCOPI_COMMANDS.status)?.();

  const html = vscode.panels[0].webview.html;
  assert.match(html, /Feature gates/u);
  assert.match(html, /Inline autocomplete[\s\S]*Limited[\s\S]*editor\.inlineSuggest\.enabled/u);
  assert.match(html, /Token Tracker recording[\s\S]*Disabled[\s\S]*cocopi\.tokenTracking/u);
  assert.match(html, /Runtime diagnostics[\s\S]*Disabled[\s\S]*cocopi\.issueTracking/u);
  assert.match(html, /Reasoning summaries[\s\S]*Disabled[\s\S]*cocopi\.reasoningSummary/u);
  assert.match(html, /Tool schema strictness[\s\S]*Enabled[\s\S]*cocopi\.toolStrict/u);
  assert.match(html, /Edit progress updates[\s\S]*Disabled[\s\S]*cocopi\.editProgressIntervalMs/u);
  assert.match(html, /Context budgeting[\s\S]*Limited[\s\S]*cocopi\.useModelDefaultCompactionLimit/u);
  assert.match(html, /recommended true/u);
  assert.doesNotMatch(html, /Checkpoint file changes/u);
  assert.doesNotMatch(html, /Context usage indicator/u);
  assert.doesNotMatch(html, /Native Chat status/u);

  await vscode.panels[0].receiveMessage({ type: "openSettings", query: "cocopi.reasoningSummary" });
  await vscode.panels[0].receiveMessage({ type: "openSettings", query: "unknown.setting" });

  assert.deepEqual(vscode.executedCommands, ["workbench.action.openSettings"]);
  assert.deepEqual(vscode.executedCommandArgs, [["cocopi.reasoningSummary"]]);
});

test("Cocopi dashboard previews and applies instruction replacements", async (testContext) => {
  clearCocopiInstructionReplacementSnapshots();
  testContext.after(clearCocopiInstructionReplacementSnapshots);
  recordCocopiInstructionReplacementSnapshot("instructions", "<host>Quote me.</host>", "<host>Replace me.</host>");
  recordCocopiInstructionReplacementSnapshot("toolDescriptions", "Quote this tool summary.", "Replace this tool summary.", {
    entries: [
      { label: "task_complete", original: "Quote this tool summary.", rewritten: "Replace this tool summary." },
      { label: "alpha_tool", original: "Nothing to replace.", rewritten: "Nothing to replace." }
    ]
  });
  const vscode = fakeVscode({
    settings: {
      "cocopi.chatInstructionsRegexReplacements": { "Quote me\\.": "" }
    }
  });
  const context = fakeContext();
  registerCocopiCommands(context, vscode);

  await vscode.commands.callbacks.get(COCOPI_COMMANDS.status)?.();

  const html = vscode.panels[0].webview.html;
  assert.match(html, /Instruction replacements/u);
  assert.match(html, /last host text Cocopi saw/u);
  assert.match(html, /data-replacement-scope="instructions" open/u);
  assert.match(html, /data-replacement-source[^>]*>&lt;host&gt;Quote me\.&lt;\/host&gt;<\/textarea>/u);
  assert.match(html, /data-replacement-preview readonly[^>]*>&lt;host&gt;Replace me\.&lt;\/host&gt;<\/textarea>/u);
  assert.match(html, /data-replacement-scope="toolDescriptions"/u);
  assert.match(html, /<h3>task_complete<\/h3>/u);
  assert.ok(html.indexOf("<h3>task_complete</h3>") < html.indexOf("<h3>alpha_tool</h3>"));
  assert.match(html, /data-replacement-label="task_complete"/u);
  assert.match(html, /data-replacement-text-matched hidden>Matched<\/span>/u);
  assert.match(html, /data-replacement-text-modified hidden>Modified<\/span>/u);
  assert.match(html, /Quote this tool summary\./u);
  assert.match(html, /data-replacement-pattern/u);
  assert.match(html, /data-replacement-enabled checked/u);
  assert.match(html, /Built-in rules have an Enabled checkbox/u);
  assert.match(html, /Custom rules are active while present/u);
  assert.match(html, /placeholder="\(Remove matched text\)"/u);
  assert.doesNotMatch(html, /Custom rule · blank text removes matches/u);
  assert.match(html, /<span class="field-hint">Custom<\/span>[\s\S]*?<span class="replacement-rule-spacer"><\/span>[\s\S]*?<span class="replacement-match" data-replacement-match hidden>Matched<\/span>[\s\S]*?<button type="button" data-remove-replacement>Remove<\/button>[\s\S]*?data-replacement-pattern[^>]*>Quote me\\\.<\/textarea>[\s\S]*?Replacement text<textarea data-replacement-value placeholder="\(Remove matched text\)"[^>]*><\/textarea>/u);
  assert.match(html, /data-add-replacement>Add rule/u);
  assert.match(html, /data-apply-replacements>Apply rules/u);
  assert.match(html, /updateInstructionReplacementPreview/u);
  assert.match(html, /new RegExp\(rule\.pattern, flags\)/u);
  assert.match(html, /matchedRules\.set\(rule, labels\)/u);
  assert.match(html, /rule\.matchBadge\.textContent = labels\.length > 0 \? 'Matched: ' \+ labels\.join\(', '\) : 'Matched'/u);
  assert.match(html, /matchedBadge\.hidden = !matched/u);
  assert.match(html, /modifiedBadge\.hidden = text === sourceText/u);
  assert.match(html, /\.replacement-rule-head \{[^}]*display: flex;/u);
  assert.match(html, /\.replacement-rule-spacer \{ flex: 1 1 auto; \}/u);
  assert.doesNotMatch(html, /\.replacement-match \{[^}]*margin-(?:left|right):/u);
  assert.match(html, /\.replacement-match\[hidden\] \{ display: none; \}/u);
  assert.doesNotMatch(html, />Unmatched</u);
  assert.doesNotMatch(html, /Preview is current/u);
  assert.match(html, /instructionReplacementSnapshot/u);
  assert.match(html, /texts\.innerHTML = message\.textsHtml/u);
  assert.match(html, /data-replacement-capture/u);
  assert.match(html, /querySelector\('\[data-replacement-enabled\]'\)\?\.checked \?\? true/u);
  assert.doesNotMatch(html, /data-replacement-enabled checked> Enabled<\/label><button type="button" data-remove-replacement/u);
  assert.ok(html.indexOf('<span class="field-hint">Custom</span>') < html.indexOf('<span class="field-hint">Built-in</span>'));
  assert.ok(html.indexOf('<div class="replacement-rules">') < html.indexOf('<div class="replacement-texts" data-replacement-texts>'));
  assert.match(html, /pair\.dataset\.replacementModified = String\(text !== sourceText\)/u);
  assert.match(html, /modificationOrder \|\| \(left\.dataset\.replacementLabel/u);

  recordCocopiInstructionReplacementSnapshot("instructions", "New live source.", "New live preview.");
  assert.equal(vscode.panels[0].postedMessages.length, 1);
  assert.equal(vscode.panels[0].postedMessages[0].type, "instructionReplacementSnapshot");
  assert.equal(vscode.panels[0].postedMessages[0].scope, "instructions");
  assert.equal(vscode.panels[0].postedMessages[0].snapshot?.original, "New live source.");
  assert.equal(vscode.panels[0].postedMessages[0].snapshot?.rewritten, "New live preview.");
  assert.match(vscode.panels[0].postedMessages[0].textsHtml ?? "", /New live source\./u);
  assert.match(vscode.panels[0].postedMessages[0].textsHtml ?? "", /New live preview\./u);

  await vscode.panels[0].receiveMessage({
    type: "updateInstructionReplacements",
    scope: "instructions",
    flags: "gi",
    replacements: {
      "Quote me\\.": "Replace me.",
      "Remove me": ""
    }
  });
  await vscode.panels[0].receiveMessage({
    type: "updateInstructionReplacements",
    scope: "toolDescriptions",
    flags: "invalid",
    replacements: {
      "tool summary": "tool result"
    }
  });

  assert.deepEqual(vscode.configurationUpdates, [
    { key: "chatRegexFlags", value: "gi", target: true },
    {
      key: "chatInstructionsRegexReplacements",
      value: {
        "Quote me\\.": "Replace me.",
        "Remove me": ""
      },
      target: true
    },
    {
      key: "chatToolDescriptionRegexReplacements",
      value: { "tool summary": "tool result" },
      target: true
    }
  ]);

  vscode.panels[0].dispose();
  recordCocopiInstructionReplacementSnapshot("instructions", "After close.", "After close.");
  assert.equal(vscode.panels[0].postedMessages.length, 1);
});

test("Cocopi status matrix persists choices atomically and escapes unavailable entries", async () => {
  const vscode = fakeVscode({ statusBar: true });
  registerCocopiCommands(fakeContext(), vscode);
  await vscode.commands.callbacks.get(COCOPI_COMMANDS.status)?.();
  const matrix = {
    enabled: true, defaultChoice: "lookup",
    choices: [{ id: "lookup", model: "gpt-missing", reasoningEffort: "low", label: '<img src="x">', description: '<script>alert(1)</script>' }]
  };
  await vscode.panels[0].receiveMessage({ type: "updateSettings", settings: { subagents: matrix } });
  assert.deepEqual(vscode.configurationUpdates, [{ key: "subagents", value: matrix, target: true }]);
  const html = vscode.panels[0].webview.html;
  assert.match(html, /gpt-missing/u);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/u);
  assert.doesNotMatch(html, /<script>alert\(1\)/u);
  assert.match(html, /<summary>Subagents<\/summary>/u);
  assert.match(html, /data-matrix-targets/u);
  assert.match(html, /data-matrix-catalog/u);
  assert.match(html, /class="subagent-checklist" role="group" aria-label="Parent models"/u);
  assert.match(html, /class="subagent-checklist" role="group" aria-label="Allowed subagents"/u);
  const makeRow = (choice) => {
    const input = {};
    return { dataset: { choice }, style: {}, querySelector: (selector) => selector === 'input' ? input : { setAttribute() {} } };
  };
  const parents = { children: [makeRow('a'), makeRow('b')], scrollTop: 50 };
  const targets = { children: [makeRow('a'), makeRow('b')], scrollTop: 60 };
  const renderSource = html.slice(html.indexOf('const renderMatrix = () => {'), html.indexOf('const createMatrix = () => {'));
  const renderContext = { parents, targets, selected: 'b', state: { routes: [{ parent: 'b', targets: ['b'] }] } };
  runInNewContext(renderSource + 'renderMatrix();', renderContext);
  assert.deepEqual(parents.children.map(row => row.style.order), ['0', '-1']);
  assert.deepEqual(targets.children.map(row => row.style.order), ['0', '-1']);
  renderContext.selected = 'a';
  runInNewContext('renderMatrix();', renderContext);
  assert.deepEqual(targets.children.map(row => row.style.order), ['0', '0']);
  assert.equal(parents.scrollTop, 50);
  assert.equal(targets.scrollTop, 60);
  const matrixHtml = html.slice(html.indexOf('<details class="nested-disclosure" data-subagent-matrix>'), html.indexOf('data-matrix-feedback'));
  assert.doesNotMatch(matrixHtml, /> Enable|data-choice-label|name="subagent-default"|data-matrix-enabled|data-matrix-add|data-matrix-remove/u);
  const cross = { ...matrix, routes: [{ parent: "lookup", targets: ["lookup"] }] };
  await vscode.panels[0].receiveMessage({ type: "updateSettings", settings: { subagents: cross } });
  assert.deepEqual(vscode.configurationUpdates.at(-1), { key: "subagents", value: cross, target: true });
});

test("Cocopi status webview applies embedded settings immediately", async () => {
  const vscode = fakeVscode({
    statusBar: true,
    settings: {
      "inlineCompletions.enabled": true,
      "inlineCompletions.model": "auto",
      "routes.autocomplete.model": "gpt-route-override"
    }
  });
  const context = fakeContext();
  registerCocopiCommands(context, vscode);

  await vscode.commands.callbacks.get(COCOPI_COMMANDS.status)?.();
  assert.match(vscode.panels[0].webview.html, /<option value="model:gpt-route-override" selected>gpt-route-override<\/option>/u);
  assert.doesNotMatch(vscode.panels[0].webview.html, /name="routes\.autocomplete\.model"/u);
  await vscode.panels[0].receiveMessage({
    type: "updateSettings",
    settings: {
      model: " gpt-next ",
      inlineCompletionChoice: "model:gpt-spark-test",
      "inlineCompletions.maxPrefixCharacters": 3200,
      "inlineCompletions.maxSuffixCharacters": "1200",
      "inlineCompletions.timeoutMs": 8000,
      debugLevel: "events",
      unknownSetting: "ignored"
    }
  });

  assert.deepEqual(vscode.executedCommands, []);
  assert.deepEqual(vscode.configurationUpdates, [
    { key: "model", value: "gpt-next", target: true },
    { key: "inlineCompletions.enabled", value: true, target: true },
    { key: "inlineCompletions.model", value: "gpt-spark-test", target: true },
    { key: "routes.autocomplete.model", value: "gpt-spark-test", target: true },
    { key: "inlineCompletions.maxPrefixCharacters", value: 3200, target: true },
    { key: "inlineCompletions.maxSuffixCharacters", value: 1200, target: true },
    { key: "inlineCompletions.timeoutMs", value: 8000, target: true },
    { key: "debugLevel", value: "events", target: true }
  ]);
  assert.match(vscode.panels[0].webview.html, /<option value="gpt-next" selected>gpt-next/u);
  assert.match(vscode.panels[0].webview.html, /<option value="model:gpt-spark-test" selected>gpt-spark-test/u);
  assert.match(vscode.panels[0].webview.html, /Codex target<\/span><strong>gpt-spark-test<\/strong>/u);
  assert.doesNotMatch(vscode.panels[0].webview.html, /Codex target<\/span><strong>gpt-route-override<\/strong>/u);
  assert.match(vscode.panels[0].webview.html, /<option value="events" selected>Events/u);
});

test("Cocopi dashboard applies background task setup choices", async () => {
  const vscode = fakeVscode({
    settings: { "chat.byokUtilityModelDefault": "none" }
  });
  const context = fakeContext();
  registerCocopiCommands(context, vscode);

  await vscode.commands.callbacks.get(COCOPI_COMMANDS.status)?.();
  await vscode.panels[0].receiveMessage({
    type: "updateUtilityRouting",
    mode: "recommended"
  });

  assert.deepEqual(vscode.configurationUpdates, [
    { key: "utilityModel", value: "cocopi/utility", target: true },
    { key: "utilitySmallModel", value: "cocopi/utility-small", target: true },
    { key: "byokUtilityModelDefault", value: "none", target: true }
  ]);
  assert.match(vscode.panels[0].webview.html, /<span class="utility-state recommended">Recommended active<\/span>/u);
  assert.match(vscode.panels[0].webview.html, /<option value="recommended" selected>Recommended Cocopi workload routes/u);
  assert.match(vscode.panels[0].webview.html, /Use Cocopi's specialized general and small utility workload models/u);
  assert.doesNotMatch(vscode.panels[0].webview.html, /Terra for larger tasks\. Luna for quick tasks\./u);
  assert.doesNotMatch(vscode.panels[0].webview.html, /cocopi\/gpt-5\.6-(?:terra|luna)/u);
  assert.match(vscode.panels[0].webview.html, /choice === 'recommended' \? 'cocopi\/utility'/u);
  assert.match(vscode.panels[0].webview.html, /choice === 'recommended' \? 'cocopi\/utility-small'/u);
  assert.match(vscode.panels[0].webview.html, /id="utilityAdvancedModels" class="advanced-models" hidden/u);
  assert.match(vscode.panels[0].webview.html, /<pre id="utilitySettingsPreview" class="utility-preview">\{[\s\S]*&quot;chat\.utilityModel&quot;: &quot;cocopi\/utility&quot;,[\s\S]*&quot;chat\.utilitySmallModel&quot;: &quot;cocopi\/utility-small&quot;/u);

  await vscode.panels[0].receiveMessage({
    type: "updateUtilityRouting",
    mode: "copilot"
  });

  assert.deepEqual(vscode.configurationUpdates.slice(3), [
    { key: "utilityModel", value: "", target: true },
    { key: "utilitySmallModel", value: "", target: true },
    { key: "byokUtilityModelDefault", value: "copilot", target: true }
  ]);
  assert.match(vscode.panels[0].webview.html, /<span class="utility-state custom">Uses GitHub Copilot<\/span>/u);
  assert.match(vscode.panels[0].webview.html, /<option value="copilot" selected>Use GitHub Copilot/u);
  assert.match(vscode.panels[0].webview.html, /<pre id="utilitySettingsPreview" class="utility-preview">\{[\s\S]*&quot;chat\.utilityModel&quot;: &quot;&quot;,[\s\S]*&quot;chat\.utilitySmallModel&quot;: &quot;&quot;,[\s\S]*&quot;chat\.byokUtilityModelDefault&quot;: &quot;copilot&quot;/u);

  await vscode.panels[0].receiveMessage({
    type: "updateUtilityRouting",
    mode: "specific",
    utilityModel: "cocopi/gpt-custom-large",
    utilitySmallModel: "cocopi/gpt-custom-quick"
  });

  assert.deepEqual(vscode.configurationUpdates.slice(6), [
    { key: "utilityModel", value: "cocopi/gpt-custom-large", target: true },
    { key: "utilitySmallModel", value: "cocopi/gpt-custom-quick", target: true },
    { key: "byokUtilityModelDefault", value: "none", target: true }
  ]);
  assert.match(vscode.panels[0].webview.html, /<span class="utility-state custom">Custom models<\/span>/u);
  assert.match(vscode.panels[0].webview.html, /<option value="specific" selected>Advanced custom models/u);
  assert.match(vscode.panels[0].webview.html, /id="utilityAdvancedModels" class="advanced-models">/u);
  assert.match(vscode.panels[0].webview.html, /<option value="cocopi\/gpt-custom-large" selected>gpt-custom-large/u);
  assert.match(vscode.panels[0].webview.html, /<option value="cocopi\/gpt-custom-quick" selected>gpt-custom-quick/u);
});

test("Cocopi dashboard reports incomplete custom background task models", async () => {
  const vscode = fakeVscode({
    settings: {
      "chat.byokUtilityModelDefault": "none",
      "chat.utilityModel": "cocopi/gpt-custom-large"
    }
  });
  const context = fakeContext();
  registerCocopiCommands(context, vscode);

  await vscode.commands.callbacks.get(COCOPI_COMMANDS.status)?.();

  assert.match(vscode.panels[0].webview.html, /<span class="utility-state required">Setup required<\/span>/u);
  assert.match(vscode.panels[0].webview.html, /Choose Cocopi models for both larger and quick background tasks/u);
  assert.match(vscode.panels[0].webview.html, /<option value="specific" selected>Advanced custom models/u);
  assert.match(vscode.panels[0].webview.html, /id="utilityAdvancedModels" class="advanced-models">/u);
});

test("showAuthStatus exposes compact configuration actions", async () => {
  const context = fakeContext();
  const vscode = fakeVscode({ quickPickSelectionIndex: 2 });
  registerCocopiCommands(context, vscode);

  await showAuthStatus(context, vscode);

  assert.deepEqual(vscode.executedCommands, [COCOPI_COMMANDS.showInlineCompletionOptions]);

  const fallbackModelVscode = fakeVscode({ quickPickSelectionIndex: 3 });
  await showAuthStatus(context, fallbackModelVscode);
  assert.deepEqual(fallbackModelVscode.executedCommands, [COCOPI_COMMANDS.selectModel]);
});

test("showInlineCompletionOptions exposes expanded inline controls", async () => {
  const context = fakeContext();
  const toggleVscode = fakeVscode({ quickPickSelectionIndex: 0 });

  await showInlineCompletionOptions(context, toggleVscode);

  assert.deepEqual(toggleVscode.quickPickItems[0].map((item) => item.label), [
    "$(circle-slash) Cocopi Inline Completions",
    "$(settings-gear) Inline Completion Model",
    "$(list-selection) Cocopi Inline Settings",
    "$(symbol-event) VS Code Inline Suggest Settings",
    "$(output) Enable Event Debug Logs",
    "$(circle-slash) Disable Debug Logs"
  ]);
  assert.equal(toggleVscode.quickPickItems[0][0].description, "Disabled");
  assert.equal(toggleVscode.quickPickItems[0][1].description, "auto");
  assert.match(toggleVscode.quickPickItems[0][2].description ?? "", /6000 prefix · 2000 suffix/u);
  assert.deepEqual(toggleVscode.executedCommands, [COCOPI_COMMANDS.toggleInlineCompletions]);

  const modelVscode = fakeVscode({ quickPickSelectionIndex: 1 });
  await showInlineCompletionOptions(context, modelVscode);
  assert.deepEqual(modelVscode.executedCommands, [COCOPI_COMMANDS.selectInlineCompletionModel]);

  const settingsVscode = fakeVscode({ quickPickSelectionIndex: 2 });
  await showInlineCompletionOptions(context, settingsVscode);
  assert.deepEqual(settingsVscode.executedCommands, ["workbench.action.openSettings"]);
  assert.deepEqual(settingsVscode.executedCommandArgs, [["cocopi.inlineCompletions"]]);

  const debugVscode = fakeVscode({ quickPickSelectionIndex: 4 });
  await showInlineCompletionOptions(context, debugVscode);
  assert.deepEqual(debugVscode.configurationUpdates, [{ key: "debugLevel", value: "events", target: true }]);
  assert.match(debugVscode.informationMessages.at(-1) ?? "", /event debug logs enabled/u);
});

test("Token Tracker warns when token tracking is disabled", async () => {
  clearCocopiTokenCacheDebugSummaries();
  const vscode = fakeVscode({ tokenTracking: false });
  const context = fakeContext();
  registerCocopiCommands(context, vscode);

  await vscode.commands.callbacks.get(COCOPI_COMMANDS.showTokenTracker)?.();

  assert.match(vscode.panels[0].webview.html, /Token tracking is disabled/u);
  assert.match(vscode.panels[0].webview.html, /cocopi\.tokenTracking/u);
  assert.doesNotMatch(vscode.panels[0].webview.html, /when token tracking is enabled/u);
});

test("Token Tracker distinguishes utility and subagent rows sharing a Codex model", async () => {
  clearCocopiTokenCacheDebugSummaries();
  for (const [index, selectedModel] of ["cocopi/utility", "cocopi/utility-small", "subagent-lookup"].entries()) {
    recordCocopiTokenCacheSummary({
      ...tokenCacheSummary({ id: index + 1, hostRequestIndex: index + 1 }),
      model: "gpt-6-luna",
      selectedModel,
      requestedModel: selectedModel,
      resolvedModel: "gpt-6-luna",
      workload: selectedModel === "subagent-lookup" ? "chat" : "utility",
      workloadSubtype: /** @type {const} */ (["general", "small", "main"])[index]
    });
  }
  const vscode = fakeVscode();
  registerCocopiCommands(fakeContext(), vscode);

  await vscode.commands.callbacks.get(COCOPI_COMMANDS.showTokenTracker)?.();
  const html = vscode.panels[0].webview.html;
  assert.match(html, /Utility \(gpt-6-luna\)/u);
  assert.match(html, /Utility small \(gpt-6-luna\)/u);
  assert.match(html, /Subagent lookup \(gpt-6-luna\)/u);
  assert.match(html, /Requested model<\/span><span>cocopi\/utility-small/u);
  assert.match(html, /Selected model<\/span><span>subagent-lookup/u);
  assert.match(html, /Resolved model<\/span><span>gpt-6-luna/u);

  vscode.panels[0].dispose();
  clearCocopiTokenCacheDebugSummaries();
});

test("Token Tracker workload filters refresh host analytics", async () => {
  clearCocopiTokenCacheDebugSummaries();
  recordCocopiTokenCacheSummary(tokenCacheSummary({ id: 1, hostRequestIndex: 1 }));
  recordCocopiTokenCacheSummary({
    ...tokenCacheSummary({ id: 2, hostRequestIndex: 2 }),
    workload: "utility",
    workloadSubtype: "general",
    requestedModel: "cocopi/utility",
    resolvedModel: "gpt-general"
  });
  recordCocopiTokenCacheSummary({
    ...tokenCacheSummary({ id: 3, hostRequestIndex: 3 }),
    workload: "utility",
    workloadSubtype: "small",
    requestedModel: "cocopi/utility-small",
    resolvedModel: "gpt-small"
  });
  const vscode = fakeVscode();
  const context = fakeContext();
  registerCocopiCommands(context, vscode);

  await vscode.commands.callbacks.get(COCOPI_COMMANDS.showTokenTracker)?.();
  await vscode.panels[0].receiveMessage({
    type: "updateTokenTrackerFilter",
    workload: "utility",
    workloadSubtype: "small"
  });

  assert.equal(vscode.panels[0].postedMessages.at(-1)?.type, "updateTokenCacheUsageStatus");
  const analyticsHtml = vscode.panels[0].postedMessages.at(-1)?.analyticsHtml ?? "";
  assert.match(analyticsHtml, /<strong>Utility<\/strong><\/td><td>1<\/td>/u);
  assert.match(analyticsHtml, /↳ Small<\/td><td>1<\/td>/u);
  assert.doesNotMatch(analyticsHtml, /<strong>Chat<\/strong>/u);
  assert.doesNotMatch(analyticsHtml, /↳ General<\/td>/u);

  vscode.panels[0].dispose();
  clearCocopiTokenCacheDebugSummaries();
});

test("Token Tracker keeps active workload filters after delayed usage refresh", async (testContext) => {
  clearCocopiRateLimitSnapshots();
  clearCocopiTokenCacheDebugSummaries();
  recordCocopiTokenCacheSummary(tokenCacheSummary({ id: 1, hostRequestIndex: 1 }));
  recordCocopiTokenCacheSummary({
    ...tokenCacheSummary({ id: 2, hostRequestIndex: 2 }),
    workload: "utility",
    workloadSubtype: "small",
    requestedModel: "cocopi/utility-small",
    resolvedModel: "gpt-small"
  });
  /** @type {(response: Response) => void} */
  let resolveUsage;
  const usageResponse = new Promise((resolve) => {
    resolveUsage = resolve;
  });
  testContext.mock.method(globalThis, "fetch", async (url) => {
    if (/\/usage$/u.test(String(url))) {
      return usageResponse;
    }
    return Response.json({ data: [] });
  });
  const vscode = fakeVscode();
  const context = fakeContext(new Map([
    [CODEX_SECRET_KEYS.accessToken, "access-token"],
    [CODEX_SECRET_KEYS.refreshToken, "refresh-token"],
    [CODEX_SECRET_KEYS.idToken, "id-token"],
    [CODEX_SECRET_KEYS.chatgptAccountId, "account-id"]
  ]));
  registerCocopiCommands(context, vscode);

  const opening = vscode.commands.callbacks.get(COCOPI_COMMANDS.showTokenTracker)?.();
  await new Promise((resolve) => setImmediate(resolve));
  await vscode.panels[0].receiveMessage({
    type: "updateTokenTrackerFilter",
    workload: "utility",
    workloadSubtype: "small"
  });
  resolveUsage?.(Response.json({ plan_type: "pro", rate_limit: {} }));
  await opening;

  const analyticsHtml = vscode.panels[0].postedMessages.at(-1)?.analyticsHtml ?? "";
  assert.match(analyticsHtml, /<strong>Utility<\/strong><\/td><td>1<\/td>/u);
  assert.doesNotMatch(analyticsHtml, /<strong>Chat<\/strong>/u);

  vscode.panels[0].dispose();
  clearCocopiTokenCacheDebugSummaries();
});

test("Token Tracker refreshes usage limits when opened", async (testContext) => {
  clearCocopiRateLimitSnapshots();
  clearCocopiTokenCacheDebugSummaries();
  const calls = [];
  testContext.mock.method(globalThis, "fetch", async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (/\/models\?/u.test(String(url))) {
      return Response.json({ models: [{ slug: "gpt-current", display_name: "GPT Current" }] });
    }

    return Response.json({
      plan_type: "pro",
      rate_limit: {
        primary_window: {
          used_percent: 42,
          limit_window_seconds: 18_000,
          reset_at: 1_700_000_000
        }
      }
    });
  });
  const vscode = fakeVscode();
  const context = fakeContext(new Map([
    [CODEX_SECRET_KEYS.accessToken, "access-token"],
    [CODEX_SECRET_KEYS.refreshToken, "refresh-token"],
    [CODEX_SECRET_KEYS.idToken, "id-token"],
    [CODEX_SECRET_KEYS.chatgptAccountId, "account-id"]
  ]));
  registerCocopiCommands(context, vscode);

  await vscode.commands.callbacks.get(COCOPI_COMMANDS.showTokenTracker)?.();

  assert.match(calls[0]?.url ?? "", /\/usage$/u);
  assert.equal(calls[0]?.options.headers.Authorization, "Bearer access-token");
  assert.equal(calls[0]?.options.headers["ChatGPT-Account-ID"], "account-id");
  assert.deepEqual(vscode.panels[0].postedMessages.map((message) => message.type), ["updateTokenCacheUsageStatus"]);
  assert.match(vscode.panels[0].postedMessages[0].html, /Codex usage limits/u);
  assert.match(vscode.panels[0].postedMessages[0].html, /pro/u);
  assert.match(vscode.panels[0].postedMessages[0].html, /58% left \(42% used\)/u);
});

test("usage refresh is shared and throttled across status surfaces", async (testContext) => {
  clearCocopiRateLimitSnapshots();
  clearCocopiTokenCacheDebugSummaries();
  const calls = [];
  testContext.mock.method(globalThis, "fetch", async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (String(url).endsWith("/rate-limit-reset-credits")) {
      const credit = { reset_type: "codex_rate_limits", status: "available", is_supported_by_plan: true };
      return Response.json({ credits: [
        { ...credit, expires_at: "2099-10-05T04:21:17Z" },
        { ...credit, expires_at: "2099-10-22T21:06:04Z" },
        { ...credit, expires_at: "2000-01-01T00:00:00Z" }
      ] });
    }
    return Response.json({
      plan_type: "pro",
      rate_limit: {
        primary_window: {
          used_percent: 42,
          limit_window_seconds: 18_000,
          reset_at: 1_700_000_000
        }
      }
    });
  });
  const vscode = fakeVscode();
  const context = fakeContext(new Map([
    [CODEX_SECRET_KEYS.accessToken, "access-token"],
    [CODEX_SECRET_KEYS.refreshToken, "refresh-token"],
    [CODEX_SECRET_KEYS.idToken, "id-token"],
    [CODEX_SECRET_KEYS.chatgptAccountId, "account-id"]
  ]));
  registerCocopiCommands(context, vscode);

  await vscode.commands.callbacks.get(COCOPI_COMMANDS.status)?.();
  await vscode.commands.callbacks.get(COCOPI_COMMANDS.showTokenTracker)?.();
  await vscode.commands.callbacks.get(COCOPI_COMMANDS.status)?.();

  const usageCalls = calls.filter((call) => !/\/models\?/u.test(call.url));
  assert.equal(usageCalls.length, 4);
  assert.equal(calls.filter((call) => call.url.endsWith("/rate-limit-reset-credits")).length, 1);
  assert.match(vscode.panels[0].webview.html, /\(2\) · Next exp\./u);
  assert.ok(calls.some((call) => /\/usage$/u.test(call.url)));
  assert.ok(calls.some((call) => /\/usage\/daily-token-usage-breakdown/u.test(call.url)));
  assert.ok(calls.some((call) => /\/analytics\/daily-workspace-usage-counts/u.test(call.url)));
  assert.match(vscode.panels[0].webview.html, /Quota windows/u);
  assert.match(vscode.panels[0].webview.html, /Regular 5h/u);
  assert.match(vscode.panels[0].webview.html, /<progress max="100" value="58">58%<\/progress>/u);
  assert.equal(vscode.panels[1].viewType, "cocopiTokenTracker");
  assert.deepEqual(vscode.panels[1].postedMessages, []);
});

test("signIn stores browser login tokens and account metadata", async () => {
  const secrets = new Map();
  const context = fakeContext(secrets);
  const vscode = fakeVscode();

  await signIn(context, vscode, {
    runLogin: async ({ openExternal }) => {
      await openExternal("https://chatgpt.example.test/auth");
      return {
        accessToken: jwt({ "https://api.openai.com/auth": { chatgpt_account_id: "account-id" } }),
        refreshToken: "refresh-token",
        idToken: jwt({ "https://api.openai.com/auth": { chatgpt_plan_type: "plus" } })
      };
    }
  });

  assert.equal(secrets.get(CODEX_SECRET_KEYS.refreshToken), "refresh-token");
  assert.equal(secrets.get(CODEX_SECRET_KEYS.chatgptAccountId), "account-id");
  assert.equal(secrets.get(CODEX_SECRET_KEYS.chatgptPlanType), "plus");
  assert.deepEqual(vscode.externalUrls, ["https://chatgpt.example.test/auth"]);
  assert.deepEqual(vscode.statusMessages.map((entry) => entry.message), [
    "Opening ChatGPT sign-in for Cocopi.",
    "Cocopi sign-in complete."
  ]);
});

function deviceLoginVscode() {
  const vscode = fakeVscode();
  const cancellation = new AbortController();
  /** @type {string[]} */
  const messages = [];
  /** @type {typeof import("vscode").window.withProgress} */
  const withProgress = async (options, task) => {
    assert.equal(options.cancellable, true);
    return task({ report: ({ message }) => messages.push(message ?? "") }, {
      isCancellationRequested: false,
      onCancellationRequested(listener) {
        cancellation.signal.addEventListener("abort", listener);
        return { dispose: () => cancellation.signal.removeEventListener("abort", listener) };
      }
    });
  };
  return {
    ...vscode, cancellation, messages,
    ProgressLocation: /** @type {typeof import("vscode").ProgressLocation} */ ({ Notification: 15 }),
    window: { ...vscode.window, withProgress }
  };
}

test("device sign-in shows only the user code and verification URL, then stores approved credentials", async () => {
  const secrets = new Map();
  const vscode = deviceLoginVscode();
  let polls = 0;
  const success = await signInWithDeviceCode(fakeContext(secrets), vscode, {
    async fetch(url, init) {
      if (String(url).endsWith("/usercode")) return Response.json({ device_auth_id: "private-id", user_code: "TEST-1234", interval: 1 });
      if (String(url).endsWith("/deviceauth/token")) {
        if (++polls === 1) return new Response(null, { status: 403 });
        return Response.json({ authorization_code: "approved", code_verifier: "verifier", code_challenge: "challenge" });
      }
      assert.equal(String(url), "https://auth.openai.com/oauth/token");
      const form = new URLSearchParams(String(init?.body));
      assert.equal(form.get("redirect_uri"), "https://auth.openai.com/deviceauth/callback");
      assert.equal(form.get("code_verifier"), "verifier");
      return Response.json({ access_token: jwt({ "https://api.openai.com/auth": { chatgpt_account_id: "device-account" } }), id_token: jwt({}), refresh_token: "device-refresh" });
    }
  });
  assert.equal(success, true);
  assert.deepEqual(vscode.externalUrls, ["https://auth.openai.com/codex/device"]);
  assert.match(vscode.messages.join(" "), /TEST-1234.*auth\.openai\.com\/codex\/device/u);
  assert.doesNotMatch(vscode.messages.join(" "), /private-id|device-refresh/u);
  assert.equal(secrets.get(CODEX_SECRET_KEYS.refreshToken), "device-refresh");
  assert.equal(secrets.get(CODEX_SECRET_KEYS.chatgptAccountId), "device-account");
});

test("cancelling device sign-in aborts polling and preserves existing credentials", async () => {
  const secrets = new Map([[CODEX_SECRET_KEYS.refreshToken, "existing"]]);
  const vscode = deviceLoginVscode();
  let pollAborted = false;
  const success = await signInWithDeviceCode(fakeContext(secrets), vscode, {
    async fetch(url, init) {
      if (String(url).endsWith("/usercode")) return Response.json({ device_auth_id: "private-id", usercode: "TEST-1234" });
      vscode.cancellation.abort();
      pollAborted = init?.signal?.aborted === true;
      return new Response(null, { status: 404 });
    }
  });
  assert.equal(pollAborted, true);
  assert.equal(success, false);
  assert.deepEqual([...secrets], [[CODEX_SECRET_KEYS.refreshToken, "existing"]]);
});

test("status and sign-out commands report auth state", async () => {
  const secrets = new Map([
    [CODEX_SECRET_KEYS.accessToken, "access-token"],
    [CODEX_SECRET_KEYS.refreshToken, "refresh-token"],
    [CODEX_SECRET_KEYS.idToken, "id-token"],
    [CODEX_SECRET_KEYS.chatgptPlanType, "plus"]
  ]);
  const context = fakeContext(secrets);
  const vscode = fakeVscode({ warningSelection: "Sign Out" });

  await showAuthStatus(context, vscode);
  assert.equal(vscode.quickPickItems[0][0].label, "$(check) Signed in");
  assert.equal(vscode.quickPickItems[0][0].description, "Plan: plus");
  assert.match(vscode.quickPickItems[0][0].detail ?? "", /Cocopi can use ChatGPT Codex/u);

  await signOut(context, vscode);
  assert.equal(secrets.has(CODEX_SECRET_KEYS.accessToken), false);
  assert.equal(vscode.informationMessages.at(-1), "Cocopi credentials cleared.");

  await showAuthStatus(context, vscode);
  assert.equal(vscode.quickPickItems.at(-1)[0].label, "$(warning) Not signed in");
  assert.equal(vscode.quickPickItems.at(-1)[0].action, "sign-in");
});

test("selectModel updates the configured fallback model", async (testContext) => {
  const context = fakeContext(new Map([
    [CODEX_SECRET_KEYS.accessToken, "access-token"],
    [CODEX_SECRET_KEYS.refreshToken, "refresh-token"],
    [CODEX_SECRET_KEYS.idToken, "id-token"]
  ]));
  const vscode = fakeVscode({ quickPickSelectionIndex: 1 });
  testContext.mock.method(globalThis, "fetch", /** @type {typeof fetch} */ (async () => Response.json({
    models: [
      { slug: "gpt-current", display_name: "Current" },
      { slug: "gpt-next", display_name: "Next", context_window: 128_000, additional_speed_tiers: ["fast"] }
    ]
  })));

  await selectModel(context, vscode);

  assert.deepEqual(vscode.configurationUpdates, [{ key: "model", value: "gpt-next", target: true }]);
  assert.match(vscode.quickPickItems[0][1].detail ?? "", /128,000 tokens \| Fast available/u);
});

test("selectInlineCompletionModel updates the configured inline completion model", async (testContext) => {
  const context = fakeContext(new Map([
    [CODEX_SECRET_KEYS.accessToken, "access-token"],
    [CODEX_SECRET_KEYS.refreshToken, "refresh-token"],
    [CODEX_SECRET_KEYS.idToken, "id-token"]
  ]));
  const vscode = fakeVscode({ quickPickSelectionIndex: 1 });
  testContext.mock.method(globalThis, "fetch", /** @type {typeof fetch} */ (async () => Response.json({
    models: [
      { slug: "gpt-current", display_name: "Current" },
      { slug: "gpt-5-spark-test", display_name: "Spark Test", context_window: 64_000 },
      { slug: "gpt-6-luna", display_name: "GPT-6 Luna" },
      { slug: "gpt-next", display_name: "Next" }
    ]
  })));

  await selectInlineCompletionModel(context, vscode);

  assert.equal(vscode.quickPickItems[0][0].modelId, "auto");
  assert.equal(vscode.quickPickItems[0][1].modelId, "gpt-6-luna");
  assert.deepEqual(vscode.configurationUpdates, [{ key: "inlineCompletions.model", value: "gpt-6-luna", target: true }]);
  assert.match(vscode.informationMessages.at(-1) ?? "", /inline completion model set to gpt-6-luna/u);
});

test("selectInlineCompletionModel can enable inline completions from the confirmation popup", async (testContext) => {
  const context = fakeContext(new Map([
    [CODEX_SECRET_KEYS.accessToken, "access-token"],
    [CODEX_SECRET_KEYS.refreshToken, "refresh-token"],
    [CODEX_SECRET_KEYS.idToken, "id-token"]
  ]));
  const vscode = fakeVscode({ informationSelection: "Enable Now", quickPickSelectionIndex: 0 });
  testContext.mock.method(globalThis, "fetch", /** @type {typeof fetch} */ (async () => Response.json({
    models: [
      { slug: "gpt-current", display_name: "Current" }
    ]
  })));

  await selectInlineCompletionModel(context, vscode);

  assert.deepEqual(vscode.configurationUpdates, [
    { key: "inlineCompletions.model", value: "auto", target: true },
    { key: "inlineCompletions.enabled", value: true, target: true }
  ]);
  assert.match(vscode.informationMessages.at(-1) ?? "", /inline completions enabled/u);
});

test("toggleInlineCompletions flips the enabled setting", async () => {
  const context = fakeContext();
  const vscode = fakeVscode();

  await toggleInlineCompletions(context, vscode);

  assert.deepEqual(vscode.configurationUpdates, [{ key: "inlineCompletions.enabled", value: true, target: true }]);
  assert.match(vscode.informationMessages.at(-1) ?? "", /inline completions enabled/u);

  const disabledVscode = fakeVscode({ inlineCompletionsEnabled: true });
  await toggleInlineCompletions(context, disabledVscode);

  assert.deepEqual(disabledVscode.configurationUpdates, [{ key: "inlineCompletions.enabled", value: false, target: true }]);
  assert.match(disabledVscode.informationMessages.at(-1) ?? "", /inline completions disabled/u);
});

/**
 * @param {{ id: number, hostRequestIndex: number, cacheHitRatio?: number, sessionId?: string, conversationSummary?: string, conversationDescription?: string, selectedModel?: string, serviceTier?: string, serviceTierSource?: string, reasoningEffort?: string, reasoningSummary?: string, fastRequested?: boolean, sessionInitialTokens?: number, sessionCumulativeTokens?: number }} options
 * @returns {import("../lib/vscode/token-cache-debug.js").CocopiTokenCacheDebugSummary}
 */
function tokenCacheSummary(options) {
  return {
    id: options.id,
    recordedAt: "2026-04-27T00:00:00.000Z",
    source: "language-model",
    hostRequestIndex: options.hostRequestIndex,
    sessionId: options.sessionId ?? "cocopi-language-model-test",
    conversationSummary: options.conversationSummary,
    conversationDescription: options.conversationDescription,
    model: "gpt-test",
    selectedModel: options.selectedModel,
    workload: "chat",
    workloadSubtype: "main",
    requestedModel: options.selectedModel ?? "gpt-test",
    resolvedModel: "gpt-test",
    inputItems: 3,
    stateRestored: true,
    requestMessages: 4,
    requestTextParts: 2,
    requestToolCallParts: 1,
    requestToolResultParts: 1,
    requestDataParts: 2,
    requestCocopiDataParts: 1,
    requestCocopiDataBytes: 1234,
    requestDataMimeTypes: "stateful_marker:1,image/png:1",
    transport: "websocket",
    serviceTier: options.serviceTier,
    serviceTierSource: options.serviceTierSource,
    reasoningEffort: options.reasoningEffort,
    reasoningSummary: options.reasoningSummary,
    fastRequested: options.fastRequested,
    promptCacheKey: "cocopi-language-model-test",
    requestKind: options.hostRequestIndex === 1 ? "compaction" : undefined,
    requestInputDigest: options.hostRequestIndex === 1 ? "sha256:requestinput" : undefined,
    requestToolsDigest: options.hostRequestIndex === 1 ? "sha256:requesttools" : undefined,
    requestBodyDigest: options.hostRequestIndex === 1 ? "sha256:requestbody" : undefined,
    wireMode: options.hostRequestIndex === 1 ? "previous-response" : undefined,
    wireInputItems: options.hostRequestIndex === 1 ? 1 : undefined,
    wireInputDigest: options.hostRequestIndex === 1 ? "sha256:wireinput" : undefined,
    wireToolsDigest: options.hostRequestIndex === 1 ? "sha256:wiretools" : undefined,
    wireBodyDigest: options.hostRequestIndex === 1 ? "sha256:wirebody" : undefined,
    requestStartedAt: "2026-04-27T00:00:00.000Z",
    requestCompletedAt: "2026-04-27T00:00:02.000Z",
    requestDurationMs: 2000,
    firstEventLatencyMs: 250,
    firstOutputLatencyMs: 500,
    responseId: "resp-test",
    inputTokens: 100,
    outputTokens: 10,
    reasoningTokens: 5,
    totalTokens: 110,
    sessionInitialTokens: options.sessionInitialTokens,
    sessionCumulativeTokens: options.sessionCumulativeTokens,
    cachedTokens: 50,
    cacheStatus: "hit",
    cacheHitRatio: options.cacheHitRatio ?? 50
  };
}

/** @param {Map<string, string>} [secrets] */
function fakeContext(secrets = new Map()) {
  return {
    extension: { packageJSON: { enabledApiProposals: ["chatStatusItem"] } },
    subscriptions: [],
    secrets: {
      /** @param {string} key */
      async get(key) {
        return secrets.get(key);
      },
      /**
       * @param {string} key
       * @param {string} value
       */
      async store(key, value) {
        secrets.set(key, value);
      },
      /** @param {string} key */
      async delete(key) {
        secrets.delete(key);
      }
    }
  };
}

/**
 * @param {{ informationSelection?: string, warningSelection?: string, quickPickSelectionIndex?: number, tokenTracking?: boolean, inlineCompletionsEnabled?: boolean, chatStatus?: boolean, settings?: Record<string, string | number | boolean> }} [options]
 */
function fakeVscode(options = {}) {
  const configuration = new Map([["model", "gpt-current"]]);
  const configuredSettingKeys = new Set();
  for (const [key, value] of Object.entries(options.settings ?? {})) {
    configuration.set(key, value);
    configuredSettingKeys.add(key);
  }
  if (typeof options.inlineCompletionsEnabled === "boolean") {
    configuration.set("inlineCompletions.enabled", options.inlineCompletionsEnabled);
    configuredSettingKeys.add("cocopi.inlineCompletions.enabled");
  }
  if (typeof options.tokenTracking === "boolean") {
    configuration.set("tokenTracking", options.tokenTracking);
    configuredSettingKeys.add("cocopi.tokenTracking");
  }
  const vscode = {
    commands: {
      callbacks: new Map(),
      /**
       * @param {string} command
       * @param {() => void | Promise<void>} callback
       */
      registerCommand(command, callback) {
        this.callbacks.set(command, callback);
        return { dispose() {} };
      },
      /**
       * @param {string} command
       * @param {...unknown} args
       */
      async executeCommand(command, ...args) {
        vscode.executedCommands.push(command);
        vscode.executedCommandArgs.push(args);
      }
    },
    env: {
      /** @param {{ toString(): string }} target */
      async openExternal(target) {
        vscode.externalUrls.push(target.toString());
        return true;
      }
    },
    Uri: {
      /** @param {string} value */
      parse(value) {
        return { toString: () => value };
      }
    },
    workspace: {
      /** @param {string} [section] */
      getConfiguration(section) {
        return {
          /**
           * @param {string} key
           * @param {string | number | boolean} defaultValue
           */
          get(key, defaultValue) {
            if (key === "tokenTracking" && typeof options.tokenTracking === "boolean") {
              return options.tokenTracking;
            }
            return configuration.get(key) ?? configuration.get(fullConfigurationKey(section, key)) ?? defaultValue;
          },
          /** @param {string} key */
          inspect(key) {
            const fullKey = fullConfigurationKey(section, key);
            const value = configuration.get(fullKey) ?? configuration.get(key);
            if (configuredSettingKeys.has(fullKey) || configuredSettingKeys.has(key)) {
              return { globalValue: value };
            }
            return { defaultValue: value };
          },
          /**
           * @param {string} key
           * @param {string | number | boolean} value
           * @param {boolean} target
           */
          async update(key, value, target) {
            vscode.configurationUpdates.push({ key, value, target });
            configuration.set(key, value);
            configuredSettingKeys.add(fullConfigurationKey(section, key));
          }
        };
      }
    },
    window: {
      /**
       * @param {string} viewType
       * @param {string} title
       * @param {number} showOptions
       * @param {{ enableScripts?: boolean }} panelOptions
       */
      createWebviewPanel(viewType, title, showOptions, panelOptions) {
        const panel = createPanel(viewType, title, showOptions, panelOptions);
        vscode.panels.push(panel);
        return panel;
      },
      /**
       * @param {string} message
       * @param {...string} items
       */
      async showInformationMessage(message, ...items) {
        vscode.informationMessages.push(message);
        vscode.informationMessageItems.push(items);
        return options.informationSelection;
      },
      /** @param {string} message */
      async showWarningMessage(message) {
        vscode.warningMessages.push(message);
        return options.warningSelection;
      },
      /** @param {Array<string | { label: string }>} items */
      async showQuickPick(items) {
        vscode.quickPickItems.push(items);
        return items[options.quickPickSelectionIndex ?? 0];
      },
      /**
       * @param {string} message
       * @param {number} hideAfterTimeout
       */
      setStatusBarMessage(message, hideAfterTimeout) {
        vscode.statusMessages.push({ message, hideAfterTimeout });
        return { dispose() {} };
      }
    },
    panels: [],
    postedMessages: [],
    quickPickItems: [],
    informationMessages: [],
    informationMessageItems: [],
    warningMessages: [],
    statusMessages: [],
    statusBarItems: [],
    chatStatusItems: [],
    externalUrls: [],
    executedCommands: [],
    executedCommandArgs: [],
    configurationUpdates: [],
    MarkdownString,
    ViewColumn: { Active: -1, One: 1, Two: 2 }
  };

  if (options.statusBar) {
    vscode.StatusBarAlignment = { Right: 2 };
    vscode.window.createStatusBarItem = (alignment, priority) => {
      const item = {
        alignment,
        priority,
        text: "",
        tooltip: "",
        command: "",
        visible: false,
        show() {
          item.visible = true;
        },
        hide() {
          item.visible = false;
        },
        dispose() {}
      };
      vscode.statusBarItems.push(item);
      return item;
    };
  }

  if (options.chatStatus) {
    vscode.window.createChatStatusItem = (id) => {
      const item = {
        id,
        title: "",
        description: "",
        detail: undefined,
        tooltip: undefined,
        visible: false,
        disposed: false,
        show() {
          item.visible = true;
        },
        hide() {
          item.visible = false;
        },
        dispose() {
          item.disposed = true;
          item.visible = false;
        }
      };
      vscode.chatStatusItems.push(item);
      return item;
    };
  }

  return vscode;
}

/**
 * @param {string | undefined} section
 * @param {string} key
 */
function fullConfigurationKey(section, key) {
  return section ? `${section}.${key}` : key;
}

function createPanel(viewType, title, showOptions, options) {
  let disposeListener = () => {};
  let messageListener = async () => {};
  const panel = {
    viewType,
    title,
    showOptions,
    options,
    postedMessages: [],
    webview: {
      html: "",
      async postMessage(message) {
        panel.postedMessages.push(message);
        return true;
      },
      onDidReceiveMessage(listener) {
        messageListener = listener;
        return { dispose() {} };
      }
    },
    /** @param {() => void} listener */
    onDidDispose(listener) {
      disposeListener = listener;
      return { dispose() {} };
    },
    dispose() {
      disposeListener();
    },
    async receiveMessage(message) {
      await messageListener(message);
    }
  };
  return panel;
}

/** @param {object} payload */
function jwt(payload) {
  return `header.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.signature`;
}
