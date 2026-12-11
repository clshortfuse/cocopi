import { CODEX_ORIGINATOR } from "../auth/oauth.js";
import { CODEX_TURN_METADATA_HEADER, codexAuthHeaders, codexRoutingHintHeaderFromResponseBody, codexTurnMetadataHeaderFromResponseBody, responseBodyWithoutCodexTurnMetadata } from "./codex-headers.js";
import { fetchWithRetries, readJsonResponse, retryAfterMilliseconds, throwHttpError } from "../utils/http.js";
import { canonicalCodexJsonValue } from "./json.js";
import { decodeSseStream } from "./sse.js";
import { codexResponseBodyForWire } from "./response-body.js";

/** @typedef {import("../../data/Codex.js").CodexResponse} CodexResponse */
/** @typedef {import("../../data/Codex.js").CodexResponseCompletedEvent} CodexResponseCompletedEvent */
/** @typedef {import("../../data/Codex.js").CodexResponseCreateRequest} CodexResponseCreateRequest */
/** @typedef {import("../../data/Codex.js").CodexJsonValue} CodexJsonValue */
/** @typedef {import("../../data/Codex.js").CodexResponseStreamEvent} CodexResponseStreamEvent */

const TERMINAL_RESPONSE_ERROR_CODES = new Set([
  "insufficient_quota", "credit_balance_exhausted", "organization_spend_limit_exceeded", "project_spend_limit_exceeded",
  "usage_not_included", "cyber_policy", "bio_policy", "misalignment_policy_violation", "invalid_prompt",
  "inference_hook_denied", "context_length_exceeded", "invalid_access_program", "unsupported_access_program",
  "content_policy_violation", "access_program_not_enabled", "budget_reached", "flex_unavailable", "model_not_found",
  "audio_too_large", "audio_too_short", "invalid_audio", "invalid_audio_data", "invalid_audio_format", "missing_audio_sample_rate"
]);

export class CodexResponseStreamError extends Error {
  /**
   * @param {string} message
   * @param {{ event?: CodexResponseStreamEvent, cause?: Error }} [options]
   */
  constructor(message, options = {}) {
    super(message, { cause: options.cause });
    this.name = "CodexResponseStreamError";
    this.event = options.event;
    const event = options.event;
    /** @type {Record<string, CodexJsonValue> | null | undefined} */
    const detail = (event && ("error" in event ? event.error : undefined))
      ?? (event && "response" in event ? event.response?.error : undefined)
      ?? (event?.type === "error" ? { code: event.code ?? null, message: event.message ?? null } : undefined);
    this.providerCode = typeof detail?.code === "string" ? detail.code : undefined;
    const headers = detail?.headers;
    const retryAfter = headers && typeof headers === "object" && !Array.isArray(headers)
      ? Object.entries(headers).find(([name]) => name.toLowerCase() === "retry-after")?.[1]
      : undefined;
    this.retryAfter = typeof retryAfter === "string" || typeof retryAfter === "number"
      ? retryAfterMilliseconds(String(retryAfter)) : undefined;
    /** @type {'terminal' | 'rate-limit' | 'capacity' | undefined} */
    this.failureKind = event?.type === "response.incomplete" || TERMINAL_RESPONSE_ERROR_CODES.has(this.providerCode ?? "") ? "terminal"
      : (this.providerCode === "rate_limit_exceeded" || this.providerCode === "slow_down" ? "rate-limit" : undefined);
    if (!this.failureKind && (this.providerCode === "policy_capacity_unavailable" || this.providerCode === "server_is_overloaded")) {
      this.failureKind = "capacity";
    }
    if (this.failureKind === "rate-limit" && this.retryAfter === undefined && typeof detail?.message === "string") {
      const match = /try again in\s*(\d+(?:\.\d+)?)\s*(s|ms|seconds?)/iu.exec(detail.message);
      const delay = match ? (match[2].toLowerCase() === "ms" ? Math.trunc(Number(match[1])) : Number(match[1]) * 1000) : Number.NaN;
      if (Number.isFinite(delay) && delay <= Number.MAX_SAFE_INTEGER) this.retryAfter = delay;
    }
  }
}

/**
 * @param {{
 *   apiBaseUrl: string,
 *   accessToken: string,
 *   chatgptAccountId?: string,
 *   clientVersion?: string,
 *   body: CodexResponseCreateRequest,
 *   fetch?: typeof fetch,
 *   signal?: AbortSignal,
 *   idleTimeoutMs?: number
 *   maxEventBytes?: number
 *   onTransportStatus?: (status: import('./websocket-heartbeat.js').CodexTransportStatus) => void
 * }} options
 * @returns {Promise<ReadableStream<CodexResponseStreamEvent>>}
 */
export async function fetchCodexResponseStream(options) {
  options.onTransportStatus?.({ transport: "sse", heartbeat: "unsupported" });
  const conversationId = options.body.prompt_cache_key || crypto.randomUUID();
  const headers = codexAuthHeaders({
    accessToken: options.accessToken,
    chatgptAccountId: options.chatgptAccountId,
    clientVersion: options.clientVersion,
    originator: CODEX_ORIGINATOR
  });
  headers.Accept = options.body.stream === true ? "text/event-stream" : "application/json";
  headers["x-codex-exclude"] = "tools";
  headers["session-id"] = conversationId;
  headers["thread-id"] = conversationId;
  headers["x-client-request-id"] = conversationId;
  headers["x-codex-routing-hint"] = codexRoutingHintHeaderFromResponseBody(options.body);
  const turnMetadataHeader = codexTurnMetadataHeaderFromResponseBody(options.body);
  if (turnMetadataHeader) {
    headers[CODEX_TURN_METADATA_HEADER] = turnMetadataHeader;
  }

  const { model, stream, service_tier: serviceTier, ...payload } = codexResponseBodyForWire(responseBodyWithoutCodexTurnMetadata(options.body));
  const wireBody = Object.assign({ model, stream, service_tier: serviceTier }, canonicalCodexJsonValue(payload));
  const response = await fetchWithRetries(`${options.apiBaseUrl}/responses`, {
    method: "POST",
    headers,
    signal: options.signal,
    body: JSON.stringify(wireBody)
  }, {
    fetch: options.fetch
  });

  if (!response.ok) {
    await throwHttpError(response, "Codex Responses request");
  }

  const contentType = response.headers?.get?.("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const body = await readJsonResponse(response, "Codex Responses request");
    return withStreamControls(responseEventsFromCompletedJson(/** @type {CodexResponse} */ (body)), options);
  }

  if (!response.body) {
    throw new Error("Codex Responses request did not include a readable event stream");
  }

  return decodeSseStream(withStreamControls(response.body, options), options);
}

/**
 * @param {CodexResponseStreamEvent} event
 */
export function readCodexTextDelta(event) {
  return event.type === "response.output_text.delta" ? event.delta : "";
}

/**
 * @param {Map<string, string | null>} phases
 * @param {CodexResponseStreamEvent} event
 */
export function captureCodexOutputItemPhase(phases, event) {
  if (event.type !== "response.output_item.added" && event.type !== "response.output_item.done") {
    return;
  }

  const itemId = codexOutputItemEventId(event);
  const phase = codexOutputItemEventPhase(event);
  if (!itemId || phase === undefined) {
    return;
  }

  phases.set(itemId, phase);
}

/**
 * @param {Map<string, string | null>} phases
 * @param {CodexResponseStreamEvent} event
 * @returns {string | null | undefined}
 */
export function codexOutputTextDeltaPhase(phases, event) {
  return event.type === "response.output_text.delta" && typeof event.item_id === "string"
    ? phases.get(event.item_id)
    : undefined;
}

/**
 * @param {CodexResponseStreamEvent} event
 * @returns {string | undefined}
 */
export function codexOutputTextPartId(event) {
  return event.type === "response.output_text.delta" && typeof event.item_id === "string"
    ? `${event.item_id}:output:${event.content_index ?? 0}`
    : undefined;
}

/**
 * @param {CodexResponseStreamEvent} event
 * @param {string | null | undefined} phase
 * @returns {Record<string, string | number> | undefined}
 */
export function codexOutputTextMetadata(event, phase) {
  if (event.type !== "response.output_text.delta") {
    return;
  }

  return {
    openai_event_type: event.type,
    ...(typeof event.item_id === "string" ? { openai_item_id: event.item_id } : {}),
    ...(typeof event.output_index === "number" ? { openai_output_index: event.output_index } : {}),
    ...(typeof event.content_index === "number" ? { openai_content_index: event.content_index } : {}),
    ...(typeof event.sequence_number === "number" ? { openai_sequence_number: event.sequence_number } : {}),
    ...(typeof phase === "string" ? { openai_phase: phase } : {})
  };
}

/** @param {string | null | undefined} phase */
export function isCodexCommentaryOutputPhase(phase) {
  return phase === "commentary";
}

/**
 * @param {CodexResponseStreamEvent} event
 */
export function readCodexReasoningSummaryTextDelta(event) {
  return event.type === "response.reasoning_summary_text.delta" ? event.delta : "";
}

/**
 * @param {CodexResponseStreamEvent} event
 */
export function readCodexReasoningTextDelta(event) {
  return event.type === "response.reasoning_text.delta" ? event.delta : "";
}

/**
 * @param {CodexResponse} response
 * @returns {ReadableStream<CodexResponseStreamEvent>}
 */
function responseEventsFromCompletedJson(response) {
  return new ReadableStream({
    start(controller) {
      if (response.status === "failed" || response.status === "incomplete") {
        controller.enqueue({ type: response.status === "failed" ? "response.failed" : "response.incomplete", response });
        controller.close();
        return;
      }
      if (response.status && response.status !== "completed") {
        controller.error(new CodexResponseStreamError(`Codex JSON response returned non-completed status: ${response.status}.`));
        return;
      }
      let textEmitted = false;
      if (Array.isArray(response.output)) {
        for (const [index, outputItem] of response.output.entries()) {
          const text = outputTextFromResponseOutputItem(outputItem);
          if (text) {
            const itemId = responseOutputItemId(outputItem) ?? `output-${index}`;
            controller.enqueue(/** @type {CodexResponseStreamEvent} */ ({
              type: "response.output_item.added",
              response_id: response.id,
              output_index: index,
              item: outputItem
            }));
            textEmitted = true;
            controller.enqueue(/** @type {CodexResponseStreamEvent} */ ({
              type: "response.output_text.delta",
              response_id: response.id,
              item_id: itemId,
              output_index: index,
              content_index: 0,
              delta: text
            }));
          }

          if (!isMessageResponseOutputItem(outputItem)) {
            controller.enqueue(/** @type {CodexResponseStreamEvent} */ ({
              type: "response.output_item.done",
              response_id: response.id,
              item_id: responseOutputItemId(outputItem) ?? `output-${index}`,
              output_index: index,
              item: outputItem
            }));
          }
        }
      }

      if (!textEmitted && typeof response.output_text === "string" && response.output_text) {
        controller.enqueue(/** @type {CodexResponseStreamEvent} */ ({
          type: "response.output_text.delta",
          response_id: response.id,
          delta: response.output_text
        }));
      }

      controller.enqueue(/** @type {CodexResponseCompletedEvent} */ ({
        type: "response.completed",
        response
      }));
      controller.close();
    }
  });
}

/**
 * @param {CodexJsonValue} item
 * @returns {boolean}
 */
function isMessageResponseOutputItem(item) {
  return Boolean(item && typeof item === "object" && !Array.isArray(item) && /** @type {Record<string, CodexJsonValue>} */ (item).type === "message");
}

/**
 * @param {CodexJsonValue} item
 * @returns {string | undefined}
 */
function responseOutputItemId(item) {
  if (!item || typeof item !== "object" || Array.isArray(item)) {
    return;
  }

  const outputItem = /** @type {Record<string, CodexJsonValue>} */ (item);
  return typeof outputItem.id === "string" && outputItem.id.trim()
    ? outputItem.id
    : undefined;
}

/**
 * @param {CodexResponseStreamEvent} event
 * @returns {string | undefined}
 */
function codexOutputItemEventId(event) {
  if ("item_id" in event && typeof event.item_id === "string" && event.item_id.trim()) {
    return event.item_id;
  }

  if (!("item" in event) || !event.item || typeof event.item !== "object" || Array.isArray(event.item)) {
    return;
  }

  const item = /** @type {Record<string, CodexJsonValue>} */ (event.item);
  return typeof item.id === "string" && item.id.trim() ? item.id : undefined;
}

/**
 * @param {CodexResponseStreamEvent} event
 * @returns {string | null | undefined}
 */
function codexOutputItemEventPhase(event) {
  if (!("item" in event) || !event.item || typeof event.item !== "object" || Array.isArray(event.item)) {
    return;
  }

  const item = /** @type {Record<string, CodexJsonValue>} */ (event.item);
  return typeof item.phase === "string" || item.phase === null ? item.phase : undefined;
}

/**
 * @param {CodexJsonValue} item
 * @returns {string | undefined}
 */
function outputTextFromResponseOutputItem(item) {
  if (!item || typeof item !== "object" || Array.isArray(item)) {
    return;
  }

  const outputItem = /** @type {Record<string, CodexJsonValue>} */ (item);
  if (outputItem.type !== "message" || !Array.isArray(outputItem.content)) {
    return;
  }

  let text = "";
  for (const contentItem of outputItem.content) {
    if (!contentItem || typeof contentItem !== "object" || Array.isArray(contentItem)) {
      continue;
    }

    const outputContentItem = /** @type {Record<string, CodexJsonValue>} */ (contentItem);
    if (outputContentItem.type === "output_text" && typeof outputContentItem.text === "string") {
      text += outputContentItem.text;
    }
  }

  return text || undefined;
}

/**
 * @param {CodexResponseStreamEvent} event
 * @returns {string | undefined}
 */
export function codexReasoningSummaryPartId(event) {
  switch (event.type) {
    case "response.reasoning_summary_part.added":
    case "response.reasoning_summary_text.delta":
    case "response.reasoning_summary_text.done":
    case "response.reasoning_summary_part.done": {
      return `${event.item_id}:${event.summary_index}`;
    }
    default: {
      return;
    }
  }
}

/**
 * @param {CodexResponseStreamEvent} event
 * @returns {string | undefined}
 */
export function codexReasoningTextPartId(event) {
  switch (event.type) {
    case "response.reasoning_text.delta":
    case "response.reasoning_text.done": {
      return `${event.item_id}:reasoning:${event.content_index}`;
    }
    default: {
      return;
    }
  }
}

/**
 * @param {CodexResponseStreamEvent} event
 * @returns {Record<string, string | number> | undefined}
 */
export function codexReasoningSummaryMetadata(event) {
  switch (event.type) {
    case "response.reasoning_summary_part.added":
    case "response.reasoning_summary_text.delta":
    case "response.reasoning_summary_text.done":
    case "response.reasoning_summary_part.done": {
      return {
        openai_event_type: event.type,
        openai_item_id: event.item_id,
        openai_output_index: event.output_index,
        openai_summary_index: event.summary_index,
        ...(typeof event.sequence_number === "number" ? { openai_sequence_number: event.sequence_number } : {})
      };
    }
    default: {
      return;
    }
  }
}

/**
 * @param {CodexResponseStreamEvent} event
 * @returns {Record<string, string | number> | undefined}
 */
export function codexReasoningTextMetadata(event) {
  switch (event.type) {
    case "response.reasoning_text.delta":
    case "response.reasoning_text.done": {
      return {
        openai_event_type: event.type,
        openai_item_id: event.item_id,
        openai_output_index: event.output_index,
        openai_content_index: event.content_index,
        ...(typeof event.sequence_number === "number" ? { openai_sequence_number: event.sequence_number } : {})
      };
    }
    default: {
      return;
    }
  }
}

/**
 * @param {CodexResponseStreamEvent} event
 */
export function isCodexReasoningSummaryDoneEvent(event) {
  return event.type === "response.reasoning_summary_text.done" || event.type === "response.reasoning_summary_part.done";
}

/**
 * @param {CodexResponseStreamEvent} event
 */
export function isCodexReasoningTextDoneEvent(event) {
  return event.type === "response.reasoning_text.done";
}

/** @param {CodexResponseStreamEvent} event */
export function throwIfCodexTerminalEvent(event) {
  switch (event.type) {
    case "error":
    case "response.failed": {
      throw new CodexResponseStreamError(formatTerminalEventMessage("failed", event), { event });
    }
    case "response.incomplete": {
      throw new CodexResponseStreamError(formatTerminalEventMessage("incomplete", event), { event });
    }
    default:
  }
}

/**
 * @param {AsyncIterable<CodexResponseStreamEvent>} events
 * @returns {Promise<CodexResponse>}
 */
export async function collectCodexResponseFromEvents(events) {
  let eventCount = 0;
  let outputText = "";
  /** @type {CodexResponse | undefined} */
  let completedResponse;

  for await (const event of events) {
    eventCount += 1;
    outputText += readCodexTextDelta(event);

    switch (event.type) {
      case "response.completed": {
        if (completedResponse) {
          throw new CodexResponseStreamError("Codex response request returned multiple completed response events.", { event });
        }

        completedResponse = event.response;
        break;
      }

      case "error":
      case "response.failed":
      case "response.incomplete": {
        throwIfCodexTerminalEvent(event);
        break;
      }
      default:
    }
  }

  if (completedResponse) {
    const response = { ...completedResponse, status: "completed" };
    if (outputText) {
      response.output_text = outputText;
    }
    return /** @type {CodexResponse} */ (response);
  }

  throw new CodexResponseStreamError(eventCount > 0
    ? "Codex response stream ended without a terminal response."
    : "Codex response request returned an empty event stream.");
}

/**
 * @template T
 * @param {ReadableStream<T>} stream
 * @param {{ signal?: AbortSignal, idleTimeoutMs?: number, onTransportStatus?: (status: import('./websocket-heartbeat.js').CodexTransportStatus) => void }} options
 */
function withStreamControls(stream, options) {
  return withAbortControl(withIdleTimeout(stream, options), options);
}

/**
 * @template T
 * @param {ReadableStream<T>} stream
 * @param {{ signal?: AbortSignal }} options
 */
function withAbortControl(stream, options) {
  if (!options.signal) {
    return stream;
  }

  /** @type {TransformStreamDefaultController<T> | undefined} */
  let activeController;

  const abortStream = () => {
    const reason = options.signal?.reason;
    activeController?.error(reason instanceof Error ? reason : new CodexResponseStreamError("Codex Responses stream was aborted."));
  };

  return stream.pipeThrough(new TransformStream({
    start(controller) {
      activeController = controller;
      if (options.signal?.aborted) {
        abortStream();
        return;
      }

      options.signal?.addEventListener("abort", abortStream, { once: true });
    },
    transform(chunk, controller) {
      controller.enqueue(chunk);
    },
    flush() {
      options.signal?.removeEventListener("abort", abortStream);
    }
  }));
}

/**
 * @template T
 * @param {ReadableStream<T>} stream
 * @param {{ idleTimeoutMs?: number, signal?: AbortSignal, onTransportStatus?: (status: import('./websocket-heartbeat.js').CodexTransportStatus) => void }} options
 */
function withIdleTimeout(stream, options) {
  if ((!options.idleTimeoutMs || options.idleTimeoutMs <= 0) && !options.onTransportStatus) {
    return stream;
  }

  /** @type {import('./websocket-heartbeat.js').CodexTransportStatus} */
  const status = { transport: "sse", heartbeat: "unsupported" };

  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timeout;
  /** @type {ReadableStreamDefaultController<T> | undefined} */
  let activeController;
  const reader = stream.getReader();

  const clearIdleTimer = () => {
    if (timeout) {
      clearTimeout(timeout);
      timeout = undefined;
    }
  };

  const resetIdleTimer = () => {
    clearIdleTimer();
    if (options.idleTimeoutMs && options.idleTimeoutMs > 0) {
      status.responseIdleDeadlineAt = performance.now() + options.idleTimeoutMs;
      timeout = setTimeout(() => {
        stopIdleTimer();
        activeController?.error(new CodexResponseStreamError(`Codex Responses stream was idle for ${options.idleTimeoutMs}ms.`));
        void reader.cancel().catch(() => {});
      }, options.idleTimeoutMs);
    }
    options.onTransportStatus?.({ ...status });
  };

  const stopIdleTimer = () => {
    clearIdleTimer();
    status.responseIdleDeadlineAt = undefined;
    options.onTransportStatus?.({ ...status });
    options.signal?.removeEventListener("abort", stopIdleTimer);
  };

  return new ReadableStream({
    start(controller) {
      activeController = controller;
      if (options.signal?.aborted) {
        return;
      }

      options.signal?.addEventListener("abort", stopIdleTimer, { once: true });
      resetIdleTimer();
    },
    async pull(controller) {
      try {
        const result = await reader.read();
        if (result.done) {
          stopIdleTimer();
          controller.close();
        } else {
          status.lastDataAt = performance.now();
          resetIdleTimer();
          controller.enqueue(result.value);
        }
      } catch (error) {
        stopIdleTimer();
        controller.error(error);
      }
    },
    cancel(reason) {
      stopIdleTimer();
      return reader.cancel(reason);
    }
  });
}

/**
 * @param {'failed' | 'incomplete'} status
 * @param {CodexResponseStreamEvent} event
 */
function formatTerminalEventMessage(status, event) {
  if (event.type === "response.failed" || event.type === "error") {
    const error = event.error ?? ("response" in event ? event.response?.error : undefined)
      ?? (event.type === "error" ? { code: event.code, message: event.message } : undefined);
    const detail = typeof error?.message === "string" && error.message.trim() ? error.message : error?.code;
    const message = typeof detail === "string" ? ` ${detail}` : "";
    return `Codex response ${status}.${message}`;
  }

  const reason = event.type === "response.incomplete" ? event.response?.incomplete_details?.reason : undefined;
  return `Codex response ${status}.${reason ? ` reason=${reason}` : ""}`;
}
