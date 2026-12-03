/**
 * Shared LIVE-PREVIEW OAuth client (server-only — NEVER import from the client).
 *
 * The sandbox serves each live preview on a dynamic `https://*.grok-sandbox.com`
 * URL. A preview client, when one is configured, accepts
 * `https://*.grok-sandbox.com/api/auth/callback/*`. Credentials are never stored
 * in this file. Set `GROK_PREVIEW_CLIENT_ID` and `GROK_PREVIEW_CLIENT_SECRET`
 * in the environment. Deployed apps use `GROK_AUTH_CLIENT_ID` /
 * `GROK_AUTH_CLIENT_SECRET` instead (see `server.ts`). If neither pair is set,
 * federated sign-in stays off. That is fail-closed: no baked secret, no crash.
 */

function readEnv(key: string): string | undefined {
  const value = process.env[key]?.trim();
  return value ? value : undefined;
}

/** Preview OAuth client id from the environment, or undefined when unset. */
export function previewClientId(): string | undefined {
  return readEnv("GROK_PREVIEW_CLIENT_ID");
}

/** Preview OAuth client secret from the environment, or undefined when unset. */
export function previewClientSecret(): string | undefined {
  return readEnv("GROK_PREVIEW_CLIENT_SECRET");
}

/** The shared auth broker issuer (OIDC discovery lives under it). */
export const GROK_ISSUER_DEFAULT = "https://auth.grok.me";

/**
 * Host patterns whose callbacks a preview client may accept. Better Auth derives
 * the live preview's real origin from the request host and validates it against
 * this list (wildcard-matched).
 */
export const PREVIEW_ALLOWED_HOSTS = ["*.grok-sandbox.com"] as const;
