import assert from "node:assert/strict";
import test from "node:test";
import { parseModelsResponse } from "../lib/codex-api/models.js";
import { persistentModeInstructions } from "../lib/vscode/persistent-mode.js";

const budget = { instructions: "Keep checking.", deadline_template: "Until {{ deadline }}", budget_seconds: 60 };

test("Persistent catalog preserves empty guidance independently of budget and rejects invalid duration", () => {
  const [empty, fallback] = parseModelsResponse({ models: [
    { slug: "empty", model_messages: { persistent_instructions: "", persistent_turn_budget: { ...budget, refresh_interval_seconds: 0 } } },
    { slug: "fallback", model_messages: { persistent_instructions: null, persistent_turn_budget: { ...budget, budget_seconds: -1 } } }
  ] });
  assert.deepEqual(empty.persistentTurnBudget, budget);
  assert.equal(fallback.persistentTurnBudget, undefined);
  const starts = new Map();
  const first = persistentModeInstructions(starts, "a", false, empty, 0);
  assert.equal(first, "<developer_instructions>Keep checking.</developer_instructions>\n\nUntil 1970-01-01 00:01:00 UTC");
  assert.equal(persistentModeInstructions(starts, "a", true, empty, 90_000), first);
  assert.match(persistentModeInstructions(starts, "a", false, fallback) ?? "", /<persistent_mode>\n## Proactivity/u);
  assert.equal(starts.size, 0);
});

test("Persistent deadlines refresh per session only at the next eligible request", () => {
  const starts = new Map();
  const model = { id: "test", displayName: "Test", persistentTurnBudget: { ...budget, refresh_interval_seconds: 10 } };
  const first = persistentModeInstructions(starts, "a", false, model, 0);
  assert.notEqual(persistentModeInstructions(starts, "b", false, model, 5000), first);
  assert.equal(persistentModeInstructions(starts, "a", true, model, 9999), first);
  assert.match(persistentModeInstructions(starts, "a", true, model, 10_000) ?? "", /00:01:10 UTC/u);
  assert.match(persistentModeInstructions(starts, "a", false, model, 11_000) ?? "", /00:01:11 UTC/u);
  assert.equal(persistentModeInstructions(starts, "a", true, undefined, 12_000), undefined);
  assert.deepEqual([...starts], [["b", 5000]]);
});