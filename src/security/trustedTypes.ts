/**
 * Trusted Types helper (Phase 7 best-practices audit).
 *
 * The CSP sets `require-trusted-types-for 'script'` and
 * `trusted-types gestumotion`. Browsers that enforce Trusted Types require
 * TrustedScriptURL values for Worker and Service Worker scripts. The policy
 * only accepts same-origin URLs. Browsers without Trusted Types get the plain
 * URL string unchanged.
 */
interface ScriptUrlPolicy {
  createScriptURL(input: string): string;
}

interface TrustedTypesFactory {
  createPolicy?: (
    name: string,
    rules: { createScriptURL: (input: string) => string },
  ) => ScriptUrlPolicy;
}

const POLICY_NAME = "gestumotion";
let cachedPolicy: ScriptUrlPolicy | null | undefined;

function getPolicy(): ScriptUrlPolicy | null {
  if (typeof window === "undefined") return null;
  const factory = (window as Window & { trustedTypes?: TrustedTypesFactory }).trustedTypes;
  if (!factory || typeof factory.createPolicy !== "function") return null;
  return factory.createPolicy(POLICY_NAME, {
    createScriptURL(input: string): string {
      const url = new URL(input, window.location.href);
      if (url.origin !== window.location.origin) {
        throw new TypeError(`Blocked script URL from another origin: ${url.origin}`);
      }
      // Runtime value is a TrustedScriptURL object; typed as string for callers.
      return url.href;
    },
  });
}

export function trustedScriptUrl(url: string): string {
  if (cachedPolicy === undefined) {
    try {
      cachedPolicy = getPolicy();
    } catch {
      cachedPolicy = null;
    }
  }
  return cachedPolicy ? cachedPolicy.createScriptURL(url) : url;
}
