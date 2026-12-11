import assert from "node:assert/strict";
import test from "node:test";
import { createFailClosedCocopiLanguageModelProvider } from "../lib/vscode/fail-closed-language-model-provider.js";

for (const version of ["1.149.0", "1.150.1"]) {
  test(`Cocopi tool search compatibility on ${version}`, async () => {
    const other = { family: "other" };
    /** @type {Record<string, {family?: string, excludedTools?: string[]}>} */
    let globalValue = { "*": { excludedTools: ["custom:existing"] }, "other/future": other };
    let writes = 0;
    const config = {
      /**
       * @param {string} key
       * @param {string} fallback
       */
      get(key, fallback) { return key === "model" ? "future" : fallback; },
      inspect() { return { globalValue }; },
      /**
       * @param {string} key
       * @param {typeof globalValue} next
       * @param {boolean} target
       */
      async update(key, next, target) {
        assert.equal(key, "modelCapabilityOverrides");
        assert.equal(target, true);
        writes++;
        globalValue = next;
      }
    };
    // eslint-disable-next-line jsdoc/check-types -- Discovery needs only the settings portion of the editor fixture.
    const api = /** @type {Parameters<typeof createFailClosedCocopiLanguageModelProvider>[1]} */ (/** @type {unknown} */ ({ version, workspace: { getConfiguration: () => config } }));
    const { provider } = createFailClosedCocopiLanguageModelProvider({ subscriptions: [], secrets: { async get() { return; }, async store() {} } }, api);
    const token = /** @type {import("vscode").CancellationToken} */ ({});
    await provider.provideLanguageModelChatInformation({ silent: true }, token);
    await provider.provideLanguageModelChatInformation({ silent: true }, token);
    assert.equal(writes, version === "1.150.1" ? 1 : 0);
    assert.equal(globalValue["other/future"], other);
    assert.deepEqual(globalValue["*"].excludedTools, ["custom:existing"]);
    assert.deepEqual(globalValue["cocopi/future"]?.excludedTools, version === "1.150.1" ? ["custom:existing", "custom:tool_search_tool"] : undefined);
  });
}