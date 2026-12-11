// VS Code owns scheduling and approvals. Only guide sampling the host has requested.
const DEFAULT_GUIDANCE = `## Proactivity

If sampled again without a new user request after answering, prefer verifying a change or establishing an awaited result over inventing work. Follow up only within the authorized task. Identify the evidence needed and a stopping condition. Prefer existing completion notifications; respect cancellation and pending approvals. Avoid duplicate messages and report only meaningful changes.

Persistence grants no new authority. Obtain approval before expanding scope or making external changes not already authorized.`;

/**
 * @param {Map<string, number>} starts
 * @param {string} sessionId
 * @param {boolean} continuation
 * @param {import('../../data/Codex.js').CodexModelSummary | undefined} model
 * @param {number} [now]
 */
export function persistentModeInstructions(starts, sessionId, continuation, model, now = Date.now()) {
  const previous = starts.get(sessionId);
  starts.delete(sessionId);
  if (!model) return;
  const guidance = (model.persistentInstructions ?? DEFAULT_GUIDANCE).trim()
    .replaceAll("{{ approval_request_channel }}", "")
    .replaceAll("{{ async_message_tool }}", "the host's normal response channel");
  const sections = guidance ? [`<persistent_mode>\n${guidance}\n</persistent_mode>`] : [];
  const budget = model.persistentTurnBudget;
  if (budget) {
    const refresh = budget.refresh_interval_seconds;
    const start = !continuation || previous === undefined || (refresh && now - previous >= refresh * 1000) ? now : previous;
    starts.set(sessionId, start);
    if (starts.size > 256) starts.delete(/** @type {string} */ (starts.keys().next().value));
    const deadline = new Date(start + budget.budget_seconds * 1000).toISOString().slice(0, 19).replace("T", " ") + " UTC";
    sections.push(`<developer_instructions>${budget.instructions}</developer_instructions>`, budget.deadline_template.replaceAll("{{ deadline }}", deadline));
  }
  return sections.join("\n\n");
}