import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import { COCOPI_ORIGINATOR, codexUserAgent } from "../lib/codex-api/codex-headers.js";
import { CODEX_CLIENT_VERSION } from "../lib/codex-api/config.js";
import { chooseCodexModel, fetchCodexModelsResponse, listCodexModels, parseModelsResponse } from "../lib/codex-api/models.js";

const chatgptProCatalogFixture = JSON.parse(await readFile(new URL("fixtures/codex-models/chatgpt-pro-catalog.json", import.meta.url), "utf8"));

test("default client version matches the pinned upstream compatibility baseline", () => {
  assert.equal(CODEX_CLIENT_VERSION, "0.178.0-alpha.3");
});

test("chatgpt pro catalog fixture uses captured server model ids", () => {
  const rawModels = chatgptProCatalogFixture.models;

  assert.ok(Array.isArray(rawModels), "expected captured catalog fixture to include models");
  assert.deepEqual(rawModels.map((model) => model.slug), ["gpt-5.3-codex-spark", "gpt-5.5"]);
  assert.equal(rawModels.some((model) => /fixture/u.test(`${model.slug ?? ""} ${model.display_name ?? ""}`)), false);
});

test("parseModelsResponse reads Codex backend model catalog", () => {
  assert.deepEqual(parseModelsResponse({
    models: [
      {
        slug: "gpt-5-codex",
        display_name: "GPT-5 Codex",
        description: "Coding model.",
        supported_in_api: true,
        priority: 1,
        context_window: 272_000,
        max_context_window: 1_000_000,
        auto_compact_token_limit: null,
        additional_speed_tiers: ["fast"],
        service_tiers: [
          { id: "priority", name: "Fast", description: "Priority processing." },
          { id: "flex", name: "Flex", description: "Lower-cost processing." }
        ],
        default_service_tier: "priority",
        default_reasoning_level: "max",
        supported_reasoning_levels: [
          { effort: "low", description: "Quick scan" },
          { effort: "xhigh", description: "Deep work" },
          { effort: "max", description: "Hardest problems" },
          { effort: "ultra", description: "Automatic task delegation" }
        ],
        supports_reasoning_summaries: true,
        supports_reasoning_summary_parameter: true,
        default_reasoning_summary: "detailed",
        multi_agent_version: "v2",
        multi_agent_reasoning_effort: "xhigh",
        tool_mode: "direct",
        use_responses_lite: true,
        supports_parallel_tool_calls: true,
        available_in_plans: ["pro", "business"],
        capabilities: { image_input: false }
      },
      { slug: "gpt-5.2", display_name: "GPT-5.2", supports_images: true }
    ]
  }), [
    {
      id: "gpt-5-codex",
      displayName: "GPT-5 Codex",
      description: "Coding model.",
      supportedInApi: true,
      priority: 1,
      contextWindow: 272_000,
      maxContextWindow: 1_000_000,
      autoCompactTokenLimit: null,
      additionalSpeedTiers: ["fast"],
      serviceTiers: [
        { id: "priority", name: "Fast", description: "Priority processing." },
        { id: "flex", name: "Flex", description: "Lower-cost processing." }
      ],
      defaultServiceTier: "priority",
      defaultReasoningLevel: "max",
      supportedReasoningLevels: [
        { effort: "low", description: "Quick scan" },
        { effort: "xhigh", description: "Deep work" },
        { effort: "max", description: "Hardest problems" },
        { effort: "ultra", description: "Automatic task delegation" }
      ],
      supportsReasoningSummaries: true,
      defaultReasoningSummary: "detailed",
      multiAgentVersion: "v2",
      multiAgentReasoningEffort: "xhigh",
      toolMode: "direct",
      useResponsesLite: true,
      supportsParallelToolCalls: true,
      availableInPlans: ["pro", "business"],
      imageInput: false
    },
    { id: "gpt-5.2", displayName: "GPT-5.2", imageInput: true }
  ]);
});

test("parseModelsResponse also accepts OpenAI-compatible data arrays", () => {
  assert.deepEqual(parseModelsResponse({ data: [{ id: "gpt-test" }] }), [{ id: "gpt-test", displayName: "gpt-test" }]);
});

test("parseModelsResponse preserves empty supported reasoning levels", () => {
  assert.deepEqual(parseModelsResponse({
    models: [{ slug: "gpt-no-reasoning", supported_reasoning_levels: [] }]
  }), [{ id: "gpt-no-reasoning", displayName: "gpt-no-reasoning", supportedReasoningLevels: [] }]);
});

test("parseModelsResponse preserves future catalog-defined reasoning efforts", () => {
  assert.deepEqual(parseModelsResponse({
    models: [{
      slug: "gpt-future-reasoning",
      default_reasoning_level: "future",
      supported_reasoning_levels: [
        { effort: "medium", description: "Balanced" },
        { effort: "future", description: "Future model-defined effort" },
        { effort: "", description: "Invalid empty effort" }
      ]
    }]
  }), [{
    id: "gpt-future-reasoning",
    displayName: "gpt-future-reasoning",
    defaultReasoningLevel: "future",
    supportedReasoningLevels: [
      { effort: "medium", description: "Balanced" },
      { effort: "future", description: "Future model-defined effort" }
    ]
  }]);
});

test("parseModelsResponse preserves recognized orchestration selectors", () => {
  assert.deepEqual(parseModelsResponse({
    models: [
      { slug: "gpt-disabled", multi_agent_version: "disabled", tool_mode: "code_mode", supports_parallel_tool_calls: false },
      { slug: "gpt-v1", multi_agent_version: "v1", tool_mode: "code_mode_only" },
      { slug: "gpt-v2", multi_agent_version: "v2", tool_mode: "direct", supports_parallel_tool_calls: true }
    ]
  }), [
    { id: "gpt-disabled", displayName: "gpt-disabled", multiAgentVersion: "disabled", toolMode: "code_mode", supportsParallelToolCalls: false },
    { id: "gpt-v1", displayName: "gpt-v1", multiAgentVersion: "v1", toolMode: "code_mode_only" },
    { id: "gpt-v2", displayName: "gpt-v2", multiAgentVersion: "v2", toolMode: "direct", supportsParallelToolCalls: true }
  ]);
});

test("parseModelsResponse omits unknown orchestration selectors", () => {
  assert.deepEqual(parseModelsResponse({
    models: [{
      slug: "gpt-future-orchestration",
      multi_agent_version: "v3",
      tool_mode: "future",
      supports_parallel_tool_calls: "true"
    }]
  }), [{ id: "gpt-future-orchestration", displayName: "gpt-future-orchestration" }]);
});

test("parseModelsResponse preserves empty service tier lists and ignores invalid entries", () => {
  assert.deepEqual(parseModelsResponse({
    models: [
      { slug: "gpt-standard", service_tiers: [] },
      { slug: "gpt-tiered", service_tiers: [{ id: "priority" }, { name: "Missing id" }, null] }
    ]
  }), [
    { id: "gpt-standard", displayName: "gpt-standard", serviceTiers: [] },
    { id: "gpt-tiered", displayName: "gpt-tiered", serviceTiers: [{ id: "priority" }] }
  ]);
});

test("parseModelsResponse preserves explicit false reasoning summary support", () => {
  assert.deepEqual(parseModelsResponse({
    models: [{
      slug: "gpt-no-summary",
      supports_reasoning_summaries: false,
      default_reasoning_summary: "detailed"
    }]
  }), [{
    id: "gpt-no-summary",
    displayName: "gpt-no-summary",
    supportsReasoningSummaries: false,
    defaultReasoningSummary: "detailed"
  }]);
});

test("parseModelsResponse prefers current reasoning summary parameter support", () => {
  assert.deepEqual(parseModelsResponse({
    models: [{
      slug: "gpt-current-summary-contract",
      supports_reasoning_summary_parameter: false,
      supports_reasoning_summaries: true
    }]
  }), [{
    id: "gpt-current-summary-contract",
    displayName: "gpt-current-summary-contract",
    supportsReasoningSummaries: false
  }]);
});

test("parseModelsResponse preserves live catalog API-key-mode support metadata", () => {
  const models = parseModelsResponse(chatgptProCatalogFixture);
  const unsupportedModel = models.find((model) => model.supportedInApi === false);

  assert.ok(unsupportedModel, "expected fixture to include a model disabled for API-key mode");
  assert.equal(unsupportedModel.supportedInApi, false);
  assert.equal(unsupportedModel.defaultReasoningLevel, "high");
  assert.equal(unsupportedModel.supportedReasoningLevels?.length, 4);
  assert.equal(unsupportedModel.supportsReasoningSummaries, true);
  assert.equal(unsupportedModel.defaultReasoningSummary, "none");
});

test("parseModelsResponse reads image input from catalog modalities", () => {
  assert.deepEqual(parseModelsResponse({
    models: [
      { slug: "gpt-image-modalities", input_modalities: ["text", "image"] },
      { slug: "gpt-vision-capabilities", capabilities: { supports_vision: true } }
    ]
  }), [
    { id: "gpt-image-modalities", displayName: "gpt-image-modalities", imageInput: true },
    { id: "gpt-vision-capabilities", displayName: "gpt-vision-capabilities", imageInput: true }
  ]);
});

test("chooseCodexModel prefers configured Codex model then Codex-looking fallback", () => {
  assert.equal(chooseCodexModel([{ id: "gpt-5-codex", displayName: "GPT-5 Codex" }]), "gpt-5-codex");
  assert.equal(chooseCodexModel([{ id: "gpt-5.2-codex", displayName: "GPT-5.2 Codex" }]), "gpt-5.2-codex");
  assert.equal(chooseCodexModel([{ id: "gpt-5.2", displayName: "GPT-5.2" }]), "gpt-5.2");
});

test("codexUserAgent returns a stable process value", () => {
  assert.equal(codexUserAgent(), codexUserAgent());
  assert.match(codexUserAgent(), /^cocopi\/0\.0\.1 \(.+; .+\) node\/\d+\.\d+\.\d+$/u);
});

test("listCodexModels sends bearer auth to backend models endpoint", async () => {
  /** @type {Array<{ url: string, options: RequestInit & { headers: Record<string, string> } }>} */
  const calls = [];
  const models = await listCodexModels({
    apiBaseUrl: "https://chatgpt.example.test/backend-api/codex",
    accessToken: "access-token",
    fetch: /** @type {typeof fetch} */ (async (url, options = {}) => {
      calls.push({
        url: String(url),
        options: /** @type {RequestInit & { headers: Record<string, string> }} */ (options)
      });
      return /** @type {Response} */ ({
        ok: true,
        status: 200,
        json: async () => ({ models: [{ slug: "gpt-5-codex" }] })
      });
    })
  });

  assert.deepEqual(models, [{ id: "gpt-5-codex", displayName: "gpt-5-codex" }]);
  assert.equal(calls[0].url, `https://chatgpt.example.test/backend-api/codex/models?client_version=${CODEX_CLIENT_VERSION}`);
  assert.equal(calls[0].options.method, "GET");
  assert.equal(calls[0].options.headers.Authorization, "Bearer access-token");
  assert.equal(calls[0].options.headers.originator, COCOPI_ORIGINATOR);
  assert.equal(calls[0].options.headers.version, CODEX_CLIENT_VERSION);
  assert.equal(calls[0].options.headers["User-Agent"], codexUserAgent());
  assert.match(calls[0].options.headers["User-Agent"], /^cocopi\/0\.0\.1 \(.+; .+\) node\/\d+\.\d+\.\d+$/u);
});

test("fetchCodexModelsResponse returns redaction-safe debug metadata", async () => {
  const result = await fetchCodexModelsResponse({
    apiBaseUrl: "https://chatgpt.example.test/backend-api/codex",
    accessToken: "access-token",
    clientVersion: "1.2.3",
    fetch: /** @type {typeof fetch} */ (async () => /** @type {Response} */ ({
      ok: true,
      status: 200,
      headers: new Headers({ etag: "abc" }),
      json: async () => ({ models: [{ slug: "gpt-5-codex" }, { slug: "gpt-5.2" }] })
    }))
  });

  assert.deepEqual(result, {
    models: [
      { id: "gpt-5-codex", displayName: "gpt-5-codex" },
      { id: "gpt-5.2", displayName: "gpt-5.2" }
    ],
    debug: {
      url: "https://chatgpt.example.test/backend-api/codex/models?client_version=1.2.3",
      status: 200,
      etag: "abc",
      modelIds: ["gpt-5-codex", "gpt-5.2"]
    }
  });
});

test("listCodexModels can include ChatGPT account header", async () => {
  /** @type {Array<{ options: RequestInit & { headers: Record<string, string> } }>} */
  const calls = [];
  await listCodexModels({
    apiBaseUrl: "https://chatgpt.example.test/backend-api/codex",
    accessToken: "access-token",
    chatgptAccountId: "account-id",
    fetch: /** @type {typeof fetch} */ (async (_url, options = {}) => {
      calls.push({ options: /** @type {RequestInit & { headers: Record<string, string> }} */ (options) });
      return /** @type {Response} */ ({
        ok: true,
        status: 200,
        json: async () => ({ models: [{ slug: "gpt-5-codex" }] })
      });
    })
  });

  assert.equal(calls[0].options.headers["ChatGPT-Account-ID"], "account-id");
});

test("fetchCodexModelsResponse reports an overridden client version in query and headers", async () => {
  /** @type {Array<{ url: string, options: RequestInit & { headers: Record<string, string> } }>} */
  const calls = [];
  await fetchCodexModelsResponse({
    apiBaseUrl: "https://chatgpt.example.test/backend-api/codex",
    accessToken: "access-token",
    clientVersion: "9.8.7",
    fetch: /** @type {typeof fetch} */ (async (url, options = {}) => {
      calls.push({ url: String(url), options: /** @type {RequestInit & { headers: Record<string, string> }} */ (options) });
      return Response.json({ models: [] });
    })
  });

  assert.equal(calls[0].url, "https://chatgpt.example.test/backend-api/codex/models?client_version=9.8.7");
  assert.equal(calls[0].options.headers.version, "9.8.7");
});
