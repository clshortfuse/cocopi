import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { CODEX_CLIENT_VERSION, DEFAULT_CODEX_API_BASE_URL, DEFAULT_CODEX_MODEL } from "../lib/codex-api/config.js";
import { COCOPI_AUTH_MODES, COCOPI_CHAT_INSTRUCTIONS_PLACEMENTS, COCOPI_COMPACTION_FALLBACK_STRATEGIES, COCOPI_DEBUG_LEVELS, COCOPI_INLINE_COMPLETION_MODEL_AUTO, COCOPI_REASONING_EFFORTS, COCOPI_REASONING_SUMMARIES, COCOPI_SERVICE_TIERS, COCOPI_TOKEN_TRACKER_TIMELINE_MODES, COCOPI_TRANSPORTS, COCOPI_ULTRA_MULTI_AGENT_MODE_INSTRUCTIONS, DEFAULT_COCOPI_CHAT_INSTRUCTIONS_REGEX_REPLACEMENTS, DEFAULT_COCOPI_CHAT_PARTICIPANT_INSTRUCTIONS, DEFAULT_COCOPI_CHAT_TOOL_DESCRIPTION_REGEX_REPLACEMENTS, DEFAULT_EDIT_PROGRESS_INTERVAL_MS, DEFAULT_INLINE_COMPLETION_MAX_PREFIX_CHARACTERS, DEFAULT_INLINE_COMPLETION_MAX_SUFFIX_CHARACTERS, DEFAULT_INLINE_COMPLETION_TIMEOUT_MS, DEFAULT_STREAM_IDLE_TIMEOUT_MS, DEFAULT_TOKEN_TRACKER_TIMELINE_DAYS, codexReasoningFromCocopiOptions, codexServiceTierFromCocopiOptions, codexToolOptionsFromCocopiOptions, cocopiUltraMultiAgentModeFromOptions, readCocopiConfiguration, resolveChatParticipantInstructions, resolveCocopiUltraMultiAgentInstructions, resolveVscodeLanguageModelTools } from "../lib/vscode/configuration.js";
import { clearCocopiInstructionReplacementSnapshots, readCocopiInstructionReplacementSnapshots } from "../lib/vscode/instruction-replacements.js";
import { codexToolsFromLanguageModelTools } from "../lib/vscode/tool-bridge.js";

test("readCocopiConfiguration reads defaults", () => {
  assert.deepEqual(readCocopiConfiguration(fakeVscodeConfiguration()), {
    apiBaseUrl: DEFAULT_CODEX_API_BASE_URL,
    clientVersion: CODEX_CLIENT_VERSION,
    model: DEFAULT_CODEX_MODEL,
    authMode: COCOPI_AUTH_MODES.secretStorage,
    serviceTier: COCOPI_SERVICE_TIERS.auto,
    reasoningEffort: COCOPI_REASONING_EFFORTS.default,
    reasoningSummary: COCOPI_REASONING_SUMMARIES.auto,
    lowestContextWindow: true,
    transport: COCOPI_TRANSPORTS.websocket,
    workerTransport: true,
    debugLevel: COCOPI_DEBUG_LEVELS.off,
    issueTracking: true,
    tokenTracking: true,
    showTokenTrackerTimeline: true,
    tokenTrackerTimelineDays: DEFAULT_TOKEN_TRACKER_TIMELINE_DAYS,
    tokenTrackerTimelineMode: COCOPI_TOKEN_TRACKER_TIMELINE_MODES.both,
    toolStrict: false,
    editProgressIntervalMs: DEFAULT_EDIT_PROGRESS_INTERVAL_MS,
    streamIdleTimeoutMs: DEFAULT_STREAM_IDLE_TIMEOUT_MS,
    chatInstructions: DEFAULT_COCOPI_CHAT_PARTICIPANT_INSTRUCTIONS,
    chatInstructionsPlacement: COCOPI_CHAT_INSTRUCTIONS_PLACEMENTS.append,
    chatRegexFlags: "g",
    chatInstructionsRegexReplacements: DEFAULT_COCOPI_CHAT_INSTRUCTIONS_REGEX_REPLACEMENTS,
    chatToolDescriptionRegexReplacements: DEFAULT_COCOPI_CHAT_TOOL_DESCRIPTION_REGEX_REPLACEMENTS,
    subagents: { enabled: true, defaultChoice: "", choices: [], preset: "gpt6-ultra" },
    routes: {
      utility: { model: "auto", reasoningEffort: "max", serviceTier: "auto" },
      utilitySmall: { model: "auto", reasoningEffort: "low", serviceTier: "auto" },
      autocomplete: { model: "", reasoningEffort: "lowest", serviceTier: "auto" }
    },
    inlineCompletions: {
      enabled: false,
      model: COCOPI_INLINE_COMPLETION_MODEL_AUTO,
      maxPrefixCharacters: DEFAULT_INLINE_COMPLETION_MAX_PREFIX_CHARACTERS,
      maxSuffixCharacters: DEFAULT_INLINE_COMPLETION_MAX_SUFFIX_CHARACTERS,
      timeoutMs: DEFAULT_INLINE_COMPLETION_TIMEOUT_MS
    },
    useModelDefaultCompactionLimit: true,
    compactionFallbackStrategy: COCOPI_COMPACTION_FALLBACK_STRATEGIES.ninetyPercent
  });
});

test("readCocopiConfiguration normalizes configured values", () => {
  const values = configurationValues({
    apiBaseUrl: "https://example.test/codex///",
    clientVersion: " 9.8.7 ",
    model: "model-test",
    serviceTier: "priority",
    reasoningEffort: "xhigh",
    reasoningSummary: "detailed",
    chatParticipantModelSource: "configured",
    transport: "websocket",
    workerTransport: false,
    debugLevel: "payloads",
    issueTracking: false,
    tokenTracking: false,
    showTokenTrackerTimeline: false,
    tokenTrackerTimelineDays: 14,
    tokenTrackerTimelineMode: "split",
    toolStrict: false,
    editProgressIntervalMs: 2345.67,
    streamIdleTimeoutMs: 1234.56,
    chatInstructions: "Use a pirate accent and concise responses.",
    chatInstructionsPlacement: "replace",
    chatRegexFlags: "gi",
    chatInstructionsRegexReplacements: {
      "": "ignored",
      "summary": "final answer",
      " tool metadata": "leading-space pattern",
      "tool metadata": "host metadata"
    },
    chatToolDescriptionRegexReplacements: {
      "Do not restate": "Emit visible summary first"
    },
    "routes.utility.model": "gpt-utility",
    "routes.utility.reasoningEffort": "medium",
    "routes.utility.serviceTier": "flex",
    "routes.utilitySmall.model": "gpt-small",
    "routes.utilitySmall.reasoningEffort": "none",
    "routes.utilitySmall.serviceTier": "priority",
    "routes.autocomplete.model": "gpt-autocomplete",
    "routes.autocomplete.reasoningEffort": "minimal",
    "routes.autocomplete.serviceTier": "flex",
    "inlineCompletions.enabled": true,
    "inlineCompletions.model": "gpt-5-spark",
    "inlineCompletions.maxPrefixCharacters": 1234.56,
    "inlineCompletions.maxSuffixCharacters": 2345.67,
    "inlineCompletions.timeoutMs": 3456.78,
    useModelDefaultCompactionLimit: false,
    compactionFallbackStrategy: "full"
  });

  assert.deepEqual(readCocopiConfiguration(fakeVscodeConfiguration(values)), {
    apiBaseUrl: "https://example.test/codex",
    clientVersion: "9.8.7",
    model: "model-test",
    authMode: COCOPI_AUTH_MODES.secretStorage,
    serviceTier: COCOPI_SERVICE_TIERS.priority,
    reasoningEffort: COCOPI_REASONING_EFFORTS.xhigh,
    reasoningSummary: COCOPI_REASONING_SUMMARIES.detailed,
    lowestContextWindow: true,
    transport: COCOPI_TRANSPORTS.websocket,
    workerTransport: false,
    debugLevel: COCOPI_DEBUG_LEVELS.payloads,
    issueTracking: false,
    tokenTracking: false,
    showTokenTrackerTimeline: false,
    tokenTrackerTimelineDays: 14,
    tokenTrackerTimelineMode: COCOPI_TOKEN_TRACKER_TIMELINE_MODES.split,
    toolStrict: false,
    editProgressIntervalMs: 2345,
    streamIdleTimeoutMs: 1234,
    chatInstructions: "Use a pirate accent and concise responses.",
    chatInstructionsPlacement: COCOPI_CHAT_INSTRUCTIONS_PLACEMENTS.replace,
    chatRegexFlags: "gi",
    chatInstructionsRegexReplacements: {
      ...DEFAULT_COCOPI_CHAT_INSTRUCTIONS_REGEX_REPLACEMENTS,
      "summary": "final answer",
      " tool metadata": "leading-space pattern",
      "tool metadata": "host metadata"
    },
    chatToolDescriptionRegexReplacements: {
      ...DEFAULT_COCOPI_CHAT_TOOL_DESCRIPTION_REGEX_REPLACEMENTS,
      "Do not restate": "Emit visible summary first"
    },
    subagents: { enabled: true, defaultChoice: "", choices: [], preset: "gpt6-ultra" },
    routes: {
      utility: { model: "gpt-utility", reasoningEffort: "medium", serviceTier: "flex" },
      utilitySmall: { model: "gpt-small", reasoningEffort: "none", serviceTier: "priority" },
      autocomplete: { model: "gpt-autocomplete", reasoningEffort: "minimal", serviceTier: "flex" }
    },
    inlineCompletions: {
      enabled: true,
      model: "gpt-5-spark",
      maxPrefixCharacters: 1234,
      maxSuffixCharacters: 2345,
      timeoutMs: 3456
    },
    useModelDefaultCompactionLimit: false,
    compactionFallbackStrategy: COCOPI_COMPACTION_FALLBACK_STRATEGIES.full
  });
});

test("readCocopiConfiguration falls back from blank and disabled values", () => {
  const values = configurationValues({
    apiBaseUrl: "",
    clientVersion: "  ",
    model: "",
    authMode: "unsupported",
    serviceTier: "unsupported",
    reasoningEffort: "unsupported",
    reasoningSummary: "unsupported",
    chatParticipantModelSource: "unsupported",
    transport: "unsupported",
    workerTransport: "unsupported",
    debugLevel: "unsupported",
    chatInstructionsPlacement: "unsupported",
    "routes.utility.model": "  ",
    "routes.utility.reasoningEffort": "unsupported",
    "routes.utility.serviceTier": "unsupported",
    "routes.utilitySmall.model": "cocopi/utility",
    "routes.utilitySmall.reasoningEffort": "default",
    "routes.utilitySmall.serviceTier": "unsupported",
    "routes.autocomplete.model": "  ",
    "routes.autocomplete.reasoningEffort": "ultra",
    "routes.autocomplete.serviceTier": "priority",
    tokenTrackerTimelineDays: 0,
    tokenTrackerTimelineMode: "unsupported",
    editProgressIntervalMs: 0,
    streamIdleTimeoutMs: 0,
    "inlineCompletions.enabled": "unsupported",
    "inlineCompletions.model": "   ",
    "inlineCompletions.maxPrefixCharacters": -1,
    "inlineCompletions.maxSuffixCharacters": -1,
    "inlineCompletions.timeoutMs": 0,
    useModelDefaultCompactionLimit: "unsupported",
    compactionFallbackStrategy: "unsupported"
  });

  assert.deepEqual(readCocopiConfiguration(fakeVscodeConfiguration(values)), {
    apiBaseUrl: DEFAULT_CODEX_API_BASE_URL,
    clientVersion: CODEX_CLIENT_VERSION,
    model: DEFAULT_CODEX_MODEL,
    authMode: COCOPI_AUTH_MODES.secretStorage,
    serviceTier: COCOPI_SERVICE_TIERS.auto,
    reasoningEffort: COCOPI_REASONING_EFFORTS.default,
    reasoningSummary: COCOPI_REASONING_SUMMARIES.auto,
    lowestContextWindow: true,
    transport: COCOPI_TRANSPORTS.websocket,
    workerTransport: true,
    debugLevel: COCOPI_DEBUG_LEVELS.off,
    issueTracking: true,
    tokenTracking: true,
    showTokenTrackerTimeline: true,
    tokenTrackerTimelineDays: DEFAULT_TOKEN_TRACKER_TIMELINE_DAYS,
    tokenTrackerTimelineMode: COCOPI_TOKEN_TRACKER_TIMELINE_MODES.both,
    toolStrict: false,
    editProgressIntervalMs: undefined,
    streamIdleTimeoutMs: undefined,
    chatInstructions: DEFAULT_COCOPI_CHAT_PARTICIPANT_INSTRUCTIONS,
    chatInstructionsPlacement: COCOPI_CHAT_INSTRUCTIONS_PLACEMENTS.append,
    chatRegexFlags: "g",
    chatInstructionsRegexReplacements: DEFAULT_COCOPI_CHAT_INSTRUCTIONS_REGEX_REPLACEMENTS,
    chatToolDescriptionRegexReplacements: DEFAULT_COCOPI_CHAT_TOOL_DESCRIPTION_REGEX_REPLACEMENTS,
    subagents: { enabled: true, defaultChoice: "", choices: [], preset: "gpt6-ultra" },
    routes: {
      utility: { model: "", reasoningEffort: "max", serviceTier: "auto" },
      utilitySmall: { model: "cocopi/utility", reasoningEffort: "default", serviceTier: "auto" },
      autocomplete: { model: "", reasoningEffort: "lowest", serviceTier: "priority" }
    },
    inlineCompletions: {
      enabled: false,
      model: COCOPI_INLINE_COMPLETION_MODEL_AUTO,
      maxPrefixCharacters: DEFAULT_INLINE_COMPLETION_MAX_PREFIX_CHARACTERS,
      maxSuffixCharacters: DEFAULT_INLINE_COMPLETION_MAX_SUFFIX_CHARACTERS,
      timeoutMs: undefined
    },
    useModelDefaultCompactionLimit: true,
    compactionFallbackStrategy: COCOPI_COMPACTION_FALLBACK_STRATEGIES.ninetyPercent
  });
});

test("codexReasoningFromCocopiOptions defaults to auto summary", () => {
  assert.deepEqual(codexReasoningFromCocopiOptions(readCocopiConfiguration(fakeVscodeConfiguration())), { summary: "auto" });
});

test("codexReasoningFromCocopiOptions uses catalog default reasoning effort", () => {
  assert.deepEqual(codexReasoningFromCocopiOptions(readCocopiConfiguration(fakeVscodeConfiguration()), undefined, {
    defaultEffort: "xhigh",
    supportedEfforts: ["medium", "xhigh"],
    defaultSummary: "auto"
  }), { effort: "xhigh", summary: "auto" });
});

test("codexReasoningFromCocopiOptions defaults to auto over catalog default reasoning summary", () => {
  assert.deepEqual(codexReasoningFromCocopiOptions(readCocopiConfiguration(fakeVscodeConfiguration()), undefined, {
    defaultEffort: "high",
    supportedEfforts: ["low", "medium", "high", "xhigh"],
    defaultSummary: "detailed"
  }), { effort: "high", summary: "auto" });
});

test("codexReasoningFromCocopiOptions defaults to auto over none catalog default summary", () => {
  assert.deepEqual(codexReasoningFromCocopiOptions(readCocopiConfiguration(fakeVscodeConfiguration()), undefined, {
    defaultEffort: "high",
    supportedEfforts: ["low", "medium", "high", "xhigh"],
    defaultSummary: "none"
  }), { effort: "high", summary: "auto" });
});

test("codexReasoningFromCocopiOptions uses auto summary when catalog default is none", () => {
  assert.deepEqual(codexReasoningFromCocopiOptions(readCocopiConfiguration(fakeVscodeConfiguration()), undefined, {
    defaultEffort: "high",
    supportedEfforts: ["low", "medium", "high", "xhigh"],
    supportsSummaries: true,
    defaultSummary: "none"
  }), { effort: "high", summary: "auto" });
});

test("codexReasoningFromCocopiOptions keeps auto summary over catalog default", () => {
  assert.deepEqual(codexReasoningFromCocopiOptions(readCocopiConfiguration(fakeVscodeConfiguration()), undefined, {
    defaultEffort: "high",
    supportedEfforts: ["low", "medium", "high", "xhigh"],
    supportsSummaries: true,
    defaultSummary: "auto"
  }), { effort: "high", summary: "auto" });
});

test("codexReasoningFromCocopiOptions maps configured model default summary", () => {
  const configuration = readCocopiConfiguration(fakeVscodeConfiguration(configurationValues({
    reasoningSummary: "model-default"
  })));

  assert.deepEqual(codexReasoningFromCocopiOptions(configuration, undefined, {
    defaultEffort: "medium",
    supportedEfforts: ["low", "medium", "high"],
    supportsSummaries: true,
    defaultSummary: "concise"
  }), { effort: "medium", summary: "concise" });
});

test("codexReasoningFromCocopiOptions omits model default summary when catalog default is none", () => {
  const configuration = readCocopiConfiguration(fakeVscodeConfiguration(configurationValues({
    reasoningSummary: "model-default"
  })));

  assert.deepEqual(codexReasoningFromCocopiOptions(configuration, undefined, {
    defaultEffort: "medium",
    supportedEfforts: ["low", "medium", "high"],
    supportsSummaries: true,
    defaultSummary: "none"
  }), { effort: "medium" });
});

test("codexReasoningFromCocopiOptions omits summaries for models that do not support them", () => {
  assert.deepEqual(codexReasoningFromCocopiOptions(readCocopiConfiguration(fakeVscodeConfiguration()), undefined, {
    defaultEffort: "xhigh",
    supportedEfforts: ["medium", "xhigh"],
    supportsSummaries: false
  }), { effort: "xhigh" });
});

test("codexReasoningFromCocopiOptions can request summaries without supported efforts", () => {
  assert.deepEqual(codexReasoningFromCocopiOptions(readCocopiConfiguration(fakeVscodeConfiguration()), undefined, {
    defaultEffort: "xhigh",
    supportedEfforts: []
  }), { summary: "auto" });
});

test("codexReasoningFromCocopiOptions maps unsupported selected effort to nearest catalog effort", () => {
  assert.deepEqual(codexReasoningFromCocopiOptions(readCocopiConfiguration(fakeVscodeConfiguration()), {
    reasoningEffort: "high"
  }, {
    defaultEffort: "low",
    supportedEfforts: ["low", "medium"]
  }), { effort: "medium", summary: "auto" });
});

test("Persistent is catalog-gated and is never an Ultra wire fallback", () => {
  const configuration = readCocopiConfiguration(fakeVscodeConfiguration());
  const options = { supportedEfforts: ["persistent", "max"], multiAgentReasoningEffort: "persistent" };
  const global = readCocopiConfiguration(fakeVscodeConfiguration(new Map([["reasoningEffort", "persistent"]])));
  assert.equal(codexReasoningFromCocopiOptions(global, undefined, options)?.effort, "disabled");
  assert.equal(codexReasoningFromCocopiOptions(global, { reasoningEffort: "max" }, options)?.effort, "max");
  assert.equal(codexReasoningFromCocopiOptions(configuration, { reasoningEffort: "persistent" }, options)?.effort, "disabled");
  assert.equal(codexReasoningFromCocopiOptions(configuration, { reasoningEffort: "ultra" }, options)?.effort, "max");
  assert.equal(codexReasoningFromCocopiOptions(configuration, { reasoningEffort: "persistent" }, { defaultEffort: "low", supportedEfforts: ["low"] })?.effort, "low");
});

test("codexReasoningFromCocopiOptions sends Max on the wire for Ultra orchestration", () => {
  assert.deepEqual(codexReasoningFromCocopiOptions(readCocopiConfiguration(fakeVscodeConfiguration()), {
    reasoningEffort: "ultra"
  }, {
    defaultEffort: "medium",
    supportedEfforts: ["low", "medium", "high", "xhigh", "max", "ultra"]
  }), { effort: "max", summary: "auto" });
});

test("codexReasoningFromCocopiOptions uses the model's Ultra wire effort", () => {
  assert.deepEqual(codexReasoningFromCocopiOptions(readCocopiConfiguration(fakeVscodeConfiguration()), {
    reasoningEffort: "ultra"
  }, {
    defaultEffort: "low",
    supportedEfforts: ["low", "medium", "high", "xhigh", "max", "ultra"],
    multiAgentReasoningEffort: "xhigh"
  }), { effort: "xhigh", summary: "auto" });
});

test("codexReasoningFromCocopiOptions sends Max for Ultra orchestration without catalog metadata", () => {
  assert.deepEqual(codexReasoningFromCocopiOptions(readCocopiConfiguration(fakeVscodeConfiguration()), {
    reasoningEffort: "ultra"
  }), { effort: "max", summary: "auto" });
});

test("codexReasoningFromCocopiOptions translates a catalog-default Ultra to wire Max", () => {
  assert.deepEqual(codexReasoningFromCocopiOptions(readCocopiConfiguration(fakeVscodeConfiguration()), undefined, {
    defaultEffort: "ultra"
  }), { effort: "max", summary: "auto" });
});

test("codexReasoningFromCocopiOptions maps Max and Ultra to the nearest supported wire effort", () => {
  const configuration = readCocopiConfiguration(fakeVscodeConfiguration());
  const options = {
    defaultEffort: /** @type {import("../data/Codex.js").CodexReasoningEffort} */ ("medium"),
    supportedEfforts: ["low", "medium", "high", "xhigh"]
  };

  assert.deepEqual(codexReasoningFromCocopiOptions(configuration, { reasoningEffort: "max" }, options), { effort: "xhigh", summary: "auto" });
  assert.deepEqual(codexReasoningFromCocopiOptions(configuration, { reasoningEffort: "ultra" }, options), { effort: "xhigh", summary: "auto" });
});

test("codexReasoningFromCocopiOptions preserves a catalog-supported custom effort", () => {
  assert.deepEqual(codexReasoningFromCocopiOptions(readCocopiConfiguration(fakeVscodeConfiguration()), {
    reasoningEffort: "future"
  }, {
    defaultEffort: "medium",
    supportedEfforts: ["medium", "future"]
  }), { effort: "future", summary: "auto" });
});

test("Cocopi Ultra mode requires the VS Code runSubagent tool", () => {
  const configuration = readCocopiConfiguration(fakeVscodeConfiguration());
  const modelOptions = { reasoningEffort: "ultra" };

  assert.equal(cocopiUltraMultiAgentModeFromOptions(configuration, modelOptions, [{ name: "runSubagent" }]), true);
  assert.equal(cocopiUltraMultiAgentModeFromOptions(configuration, modelOptions, [{ name: "runSubagent" }], { multiAgentVersion: "v2" }), true);
  assert.equal(cocopiUltraMultiAgentModeFromOptions(configuration, modelOptions, [{ name: "runSubagent" }], { multiAgentVersion: "v1" }), false);
  assert.equal(cocopiUltraMultiAgentModeFromOptions(configuration, modelOptions, [{ name: "runSubagent" }], { multiAgentVersion: "disabled" }), false);
  assert.equal(cocopiUltraMultiAgentModeFromOptions(configuration, modelOptions, [{ name: "read_file" }]), false);
  assert.equal(cocopiUltraMultiAgentModeFromOptions(configuration, { reasoningEffort: "max" }, [{ name: "runSubagent" }]), false);
});

test("resolveCocopiUltraMultiAgentInstructions appends proactive runSubagent guidance once", () => {
  const resolved = resolveCocopiUltraMultiAgentInstructions("Base instructions.", true);

  assert.equal(resolved, `Base instructions.\n\n${COCOPI_ULTRA_MULTI_AGENT_MODE_INSTRUCTIONS}`);
  assert.match(resolved ?? "", /Proactive multi-agent delegation is active/u);
  assert.match(resolved ?? "", /`runSubagent` tool/u);
  assert.match(resolved ?? "", /multiple independent `runSubagent` calls/u);
  assert.equal(resolveCocopiUltraMultiAgentInstructions(resolved, true), resolved);
  assert.equal(resolveCocopiUltraMultiAgentInstructions("Base instructions.", false), "Base instructions.");
});

test("resolveCocopiUltraMultiAgentInstructions avoids parallel claims when unsupported", () => {
  const resolved = resolveCocopiUltraMultiAgentInstructions("Base instructions.", true, { parallelToolCalls: false });

  assert.match(resolved ?? "", /delegate one task at a time/u);
  assert.doesNotMatch(resolved ?? "", /host can run them in parallel/u);
  assert.equal(resolveCocopiUltraMultiAgentInstructions(resolved, true, { parallelToolCalls: false }), resolved);
});

test("codexReasoningFromCocopiOptions maps selected reasoning options", () => {
  assert.deepEqual(codexReasoningFromCocopiOptions(readCocopiConfiguration(fakeVscodeConfiguration()), {
    reasoningEffort: "medium",
    reasoningSummary: "concise"
  }), {
    effort: "medium",
    summary: "concise"
  });
});

test("codexReasoningFromCocopiOptions maps configured reasoning settings", () => {
  const configuration = readCocopiConfiguration(fakeVscodeConfiguration(configurationValues({
    reasoningEffort: "xhigh",
    reasoningSummary: "detailed"
  })));

  assert.deepEqual(codexReasoningFromCocopiOptions(configuration), {
    effort: "xhigh",
    summary: "detailed"
  });
});

test("codexReasoningFromCocopiOptions lets request options override configured reasoning", () => {
  const configuration = readCocopiConfiguration(fakeVscodeConfiguration(configurationValues({
    reasoningEffort: "xhigh",
    reasoningSummary: "detailed"
  })));

  assert.deepEqual(codexReasoningFromCocopiOptions(configuration, {
    reasoningEffort: "low",
    reasoningSummary: "concise"
  }), {
    effort: "low",
    summary: "concise"
  });
});

test("codexReasoningFromCocopiOptions omits off summary", () => {
  assert.ok(codexReasoningFromCocopiOptions(readCocopiConfiguration(fakeVscodeConfiguration()), {
    reasoningSummary: "off"
  }) === undefined);
});

test("codexReasoningFromCocopiOptions reads nested request reasoning options", () => {
  assert.deepEqual(codexReasoningFromCocopiOptions(readCocopiConfiguration(fakeVscodeConfiguration()), {
    reasoning: { effort: "low", summary: "off" }
  }), {
    effort: "low"
  });
});

test("codexServiceTierFromCocopiOptions maps configured service tier", () => {
  const configuration = readCocopiConfiguration(fakeVscodeConfiguration(configurationValues({
    serviceTier: "priority"
  })));

  assert.equal(codexServiceTierFromCocopiOptions(configuration), "priority");
});

test("codexServiceTierFromCocopiOptions lets request modelOptions override configuration", () => {
  const configuration = readCocopiConfiguration(fakeVscodeConfiguration(configurationValues({
    serviceTier: "flex"
  })));

  assert.equal(codexServiceTierFromCocopiOptions(configuration, { serviceTier: "priority" }), "priority");
  assert.equal(codexServiceTierFromCocopiOptions(configuration, { service_tier: "flex" }), "flex");
});

test("codexServiceTierFromCocopiOptions falls back for unsupported modelOptions", () => {
  const configuration = readCocopiConfiguration(fakeVscodeConfiguration(configurationValues({
    serviceTier: "flex"
  })));

  assert.equal(codexServiceTierFromCocopiOptions(configuration, { serviceTier: "unsupported" }), "auto");
  assert.equal(codexServiceTierFromCocopiOptions(configuration, { serviceTier: "fast" }), "auto");
  assert.equal(codexServiceTierFromCocopiOptions(configuration, { service_tier: "default" }), "auto");
});

test("default bridged tools match upstream Codex non-strict decoding and preserve optional fields", () => {
  const configuration = readCocopiConfiguration(fakeVscodeConfiguration());
  const tools = [{
    name: "run_in_terminal",
    description: "Run a terminal command.",
    inputSchema: {
      type: "object",
      properties: {
        command: { type: "string" },
        mode: { type: "string", enum: ["sync", "async"] },
        timeout: { type: "number" }
      },
      required: ["command"]
    }
  }];
  const original = structuredClone(tools);
  const [tool] = codexToolsFromLanguageModelTools(tools, codexToolOptionsFromCocopiOptions(configuration));
  const parameters = /** @type {import("../lib/vscode/tool-bridge.js").CodexToolParametersSchema} */ (tool.parameters);
  assert.equal(tool.strict, false);
  assert.deepEqual(parameters.required, ["command"]);
  assert.equal(parameters.additionalProperties, undefined);
  assert.deepEqual(tools, original);

  for (const options of [{ toolStrict: true }, { tools: { strict: true } }]) {
    const [strictTool] = codexToolsFromLanguageModelTools(tools, codexToolOptionsFromCocopiOptions(configuration, options));
    const strictParameters = /** @type {import("../lib/vscode/tool-bridge.js").CodexToolParametersSchema} */ (strictTool.parameters);
    assert.equal(strictTool.strict, true);
    assert.deepEqual(strictParameters.required, ["command", "mode", "timeout"]);
    assert.equal(strictParameters.additionalProperties, false);
  }
});

test("terminal wire schema preserves omission of timeout and legacy background flag", () => {
  const configuration = readCocopiConfiguration(fakeVscodeConfiguration());
  const required = ["command", "explanation", "goal", "mode"];
  const [tool] = codexToolsFromLanguageModelTools([{
    name: "run_in_terminal",
    description: "Run a terminal command.",
    inputSchema: {
      type: "object",
      properties: {
        command: { type: "string" },
        explanation: { type: "string" },
        goal: { type: "string" },
        isBackground: { type: "boolean" },
        mode: { type: "string", enum: ["sync", "async"] },
        timeout: { type: "number" }
      },
      required
    }
  }], codexToolOptionsFromCocopiOptions(configuration));
  const parameters = /** @type {import("../lib/vscode/tool-bridge.js").CodexToolParametersSchema} */ (tool.parameters);
  assert.deepEqual(parameters.required, required);
  assert.deepEqual(parameters.properties?.timeout, { type: "number" });
  assert.deepEqual(parameters.properties?.isBackground, { type: "boolean" });
  assert.equal(tool.strict, false);
});

test("contributed tool strictness default matches upstream Codex", () => {
  const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(manifest.contributes.configuration.properties["cocopi.toolStrict"].default, false);
});

test("codexToolOptionsFromCocopiOptions maps strict defaults and request overrides", () => {
  const configuration = readCocopiConfiguration(fakeVscodeConfiguration(configurationValues({
    apiBaseUrl: "https://example.test/codex",
    toolStrict: true
  })));

  assert.deepEqual(codexToolOptionsFromCocopiOptions(configuration), { strict: true });
  assert.deepEqual(codexToolOptionsFromCocopiOptions(configuration, {
    toolStrict: false
  }), { strict: false });
  assert.deepEqual(codexToolOptionsFromCocopiOptions(configuration, {
    tools: { strict: false }
  }), { strict: false });
});

test("resolveChatParticipantInstructions applies placement and records the replacement preview", (testContext) => {
  clearCocopiInstructionReplacementSnapshots();
  testContext.after(clearCocopiInstructionReplacementSnapshots);
  const configuration = readCocopiConfiguration(fakeVscodeConfiguration(configurationValues({
    chatInstructions: "Use concise responses.",
    chatInstructionsPlacement: "append",
    chatInstructionsRegexReplacements: {
      "coding": "coding & architecture"
    }
  })));

  const base = "Custom base instructions for integration tests.";
  assert.equal(resolveChatParticipantInstructions(base, { ...configuration, chatInstructionsPlacement: COCOPI_CHAT_INSTRUCTIONS_PLACEMENTS.off }), base);
  assert.equal(resolveChatParticipantInstructions(base, { ...configuration, chatInstructionsPlacement: COCOPI_CHAT_INSTRUCTIONS_PLACEMENTS.replace }), "Use concise responses.");
  assert.equal(resolveChatParticipantInstructions(base, { ...configuration, chatInstructionsPlacement: COCOPI_CHAT_INSTRUCTIONS_PLACEMENTS.append }), `${base}\n\nUse concise responses.`);
  assert.equal(resolveChatParticipantInstructions("coding summary", {
    ...configuration,
    chatInstructionsPlacement: COCOPI_CHAT_INSTRUCTIONS_PLACEMENTS.off,
    chatInstructionsRegexReplacements: {
      "coding": "engineering",
      "summary": "final answer"
    }
  }), "engineering final answer");
  const snapshot = readCocopiInstructionReplacementSnapshots().instructions;
  assert.equal(snapshot?.original, "coding summary");
  assert.equal(snapshot?.rewritten, "engineering final answer");
  assert.equal(snapshot?.truncated, false);
  assert.ok(Number.isFinite(Date.parse(snapshot?.capturedAt ?? "")));
});

test("empty custom instruction replacements remove matches while empty built-ins are disabled", (testContext) => {
  clearCocopiInstructionReplacementSnapshots();
  testContext.after(clearCocopiInstructionReplacementSnapshots);
  const [builtInPattern] = Object.keys(DEFAULT_COCOPI_CHAT_INSTRUCTIONS_REGEX_REPLACEMENTS);
  const builtInSource = "When you ARE done, first provide a brief text summary of what was accomplished, then call task_complete. Both the summary message and the tool call are required.";
  const configuration = readCocopiConfiguration(fakeVscodeConfiguration(configurationValues({
    chatInstructionsPlacement: "off",
    chatInstructionsRegexReplacements: {
      [builtInPattern]: "",
      "\\nFollow company policies\\.": ""
    }
  })));

  assert.equal(resolveChatParticipantInstructions(`${builtInSource}\nFollow company policies.`, configuration), builtInSource);
  const snapshot = readCocopiInstructionReplacementSnapshots().instructions;
  assert.equal(snapshot?.original, `${builtInSource}\nFollow company policies.`);
  assert.equal(snapshot?.rewritten, builtInSource);
});

test("complete host completion guidance agrees with the answer carrier", () => {
  const tools = [{
    name: "task_complete",
    description: "Provide a brief summary of what was accomplished. Do not restate the summary in your message text — it is shown to the user directly.\n\nIMPORTANT: Before calling this tool, you MUST output a brief text message summarizing what was done. The task is not complete until both your summary message AND this tool call are present.\n\nWhen NOT to call: If a terminal command failed.",
    inputSchema: { type: "object", properties: { summary: { type: "string", description: "Brief summary of what was accomplished. Omit for trivial interactions." } } }
  }];
  const original = structuredClone(tools);
  const configuration = readCocopiConfiguration(fakeVscodeConfiguration());
  const [rewritten] = resolveVscodeLanguageModelTools(tools, configuration);
  assert.match(rewritten.description, /complete user-facing answer/u);
  assert.doesNotMatch(rewritten.description, /Provide a brief summary|MUST output a brief text message/u);
  assert.match(rewritten.description, /If a terminal command failed/u);
  assert.match(rewritten.inputSchema.properties.summary.description, /complete user-facing answer/u);
  assert.deepEqual(tools, original);
  const pattern = String.raw`^Brief summary of what was accomplished\. Omit for trivial interactions\.$`;
  for (const replacement of ["", "Custom answer policy."]) {
    const custom = readCocopiConfiguration(fakeVscodeConfiguration(configurationValues({ chatToolDescriptionRegexReplacements: { [pattern]: replacement } })));
    assert.equal(resolveVscodeLanguageModelTools(tools, custom)[0].inputSchema.properties.summary.description,
      replacement || original[0].inputSchema.properties.summary.description);
  }
});

test("enabled built-in instruction replacements rewrite catalog wording", () => {
  const source = "When you ARE done, first provide a brief text summary of what was accomplished, then call task_complete. Both the summary message and the tool call are required.";
  const configuration = readCocopiConfiguration(fakeVscodeConfiguration(configurationValues({
    chatInstructionsPlacement: "off"
  })));

  const rewritten = resolveChatParticipantInstructions(source, configuration);

  assert.match(rewritten ?? "", /call task_complete with the complete user-facing answer/u);
  assert.doesNotMatch(rewritten ?? "", /Both the summary message and the tool call are required/u);
});

test("resolveVscodeLanguageModelTools records all tool descriptions for replacement preview", (testContext) => {
  clearCocopiInstructionReplacementSnapshots();
  testContext.after(clearCocopiInstructionReplacementSnapshots);
  const configuration = readCocopiConfiguration(fakeVscodeConfiguration(configurationValues({
    chatToolDescriptionRegexReplacements: { "old summary": "new summary" }
  })));

  const tools = resolveVscodeLanguageModelTools([
    { name: "last", description: "Return the old summary." },
    { name: "first", description: "Unchanged first tool." }
  ], configuration);

  assert.equal(tools[0].description, "Return the new summary.");
  const snapshot = readCocopiInstructionReplacementSnapshots().toolDescriptions;
  assert.equal(snapshot?.original, "Unchanged first tool.\n\n---\n\nReturn the old summary.");
  assert.equal(snapshot?.rewritten, "Unchanged first tool.\n\n---\n\nReturn the new summary.");
  assert.deepEqual(snapshot?.entries, [
    { label: "first", original: "Unchanged first tool.", rewritten: "Unchanged first tool." },
    { label: "last", original: "Return the old summary.", rewritten: "Return the new summary." }
  ]);
  assert.equal(snapshot?.truncated, false);
});

test("empty custom tool description replacements remove matches", (testContext) => {
  clearCocopiInstructionReplacementSnapshots();
  testContext.after(clearCocopiInstructionReplacementSnapshots);
  const configuration = readCocopiConfiguration(fakeVscodeConfiguration(configurationValues({
    chatToolDescriptionRegexReplacements: { "Return the old summary\\.": "" }
  })));

  const tools = resolveVscodeLanguageModelTools([
    { name: "last", description: "Return the old summary." }
  ], configuration);

  assert.equal(tools[0].description, "");
  const snapshot = readCocopiInstructionReplacementSnapshots().toolDescriptions;
  assert.equal(snapshot?.original, "Return the old summary.");
  assert.equal(snapshot?.rewritten, "");
});

test("enabled built-in tool replacement matches when task_complete is not the last tool", (testContext) => {
  clearCocopiInstructionReplacementSnapshots();
  testContext.after(clearCocopiInstructionReplacementSnapshots);
  const configuration = readCocopiConfiguration(fakeVscodeConfiguration());

  const tools = resolveVscodeLanguageModelTools([
    { name: "task_complete", description: "Do not restate the summary in your message text — it is shown to the user directly." },
    { name: "other", description: "Another tool." }
  ], configuration);

  assert.match(tools[0].description, /Put the complete user-facing answer/u);
  assert.equal(tools[1].description, "Another tool.");
  const snapshot = readCocopiInstructionReplacementSnapshots().toolDescriptions;
  assert.match(snapshot?.original ?? "", /Do not restate the summary/u);
  assert.match(snapshot?.rewritten ?? "", /Put the complete user-facing answer/u);
});

test("default instruction rewrites route completion summaries without suppressing work notes", () => {
  const defaultReplacementText = [
    ...Object.values(DEFAULT_COCOPI_CHAT_INSTRUCTIONS_REGEX_REPLACEMENTS),
    ...Object.values(DEFAULT_COCOPI_CHAT_TOOL_DESCRIPTION_REGEX_REPLACEMENTS)
  ].join("\n");

  assert.match(defaultReplacementText, /shown to the user|shown as normal assistant text/u);
  assert.match(defaultReplacementText, /do not emit (?:a duplicate|the same) completion summary/u);
  assert.doesNotMatch(defaultReplacementText, /Cocopi/u);
  assert.doesNotMatch(defaultReplacementText, /final-answer content/u);
  assert.doesNotMatch(defaultReplacementText, /Commentary, thinking, reasoning/u);
  assert.doesNotMatch(defaultReplacementText, /must stay in hidden reasoning/u);
});

/**
 * @param {Map<string, unknown>} [values]
 */
function fakeVscodeConfiguration(values = new Map()) {
  return {
    workspace: {
      /** @param {string} section */
      getConfiguration(section) {
        assert.equal(section, "cocopi");
        return {
          /**
           * @template T
           * @param {string} key
           * @param {T} defaultValue
           * @returns {T}
           */
          get(key, defaultValue) {
            return /** @type {T} */ (values.get(key) ?? defaultValue);
          }
        };
      }
    }
  };
}

/**
 * @param {Record<string, unknown>} record
 */
function configurationValues(record) {
  /** @type {Map<string, unknown>} */
  const values = new Map();
  for (const [key, value] of Object.entries(record)) {
    values.set(key, value);
  }

  return values;
}
