import { setTimeout as delay } from "node:timers/promises";
import { exchangeAuthorizationCode, pollDeviceAuthorizationOnce, requestDeviceCode } from "./oauth.js";

/**
 * @param {{ issuer?: string, fetch?: typeof fetch, signal?: AbortSignal, showCode: (verificationUrl: string, userCode: string) => void }} options
 */
export async function runDeviceCodexLogin(options) {
  const timeout = AbortSignal.timeout(15 * 60 * 1000);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  const auth = {
    issuer: options.issuer,
    /** @type {typeof fetch} */
    fetch: (url, init) => (options.fetch ?? fetch)(url, { ...init, signal })
  };
  try {
    signal.throwIfAborted();
    const { verificationUrl, userCode, deviceAuthId, intervalSeconds } = await requestDeviceCode(auth);
    signal.throwIfAborted();
    options.showCode(verificationUrl, userCode);
    const interval = Number.isFinite(intervalSeconds) ? Math.min(900, Math.max(1, intervalSeconds)) : 5;
    while (true) {
      signal.throwIfAborted();
      const authorization = await pollDeviceAuthorizationOnce({ ...auth, deviceAuthId, userCode });
      if (authorization) {
        signal.throwIfAborted();
        const tokens = await exchangeAuthorizationCode({ ...auth, authorizationCode: authorization.authorizationCode, codeVerifier: authorization.codeVerifier });
        signal.throwIfAborted();
        return tokens;
      }
      await delay(interval * 1000, undefined, { signal });
    }
  } catch (error) {
    if (timeout.aborted) throw new Error("Codex device login timed out after 15 minutes. Start sign-in again.", { cause: error });
    throw error;
  }
}
