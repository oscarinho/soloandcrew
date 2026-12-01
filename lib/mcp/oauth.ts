const METADATA_PATH = "/.well-known/oauth-protected-resource";
const ALLOWED_REDIRECTS = new Set(["claude.ai", "claude.com", "localhost"]);

// Auth proporciona un identificador opaco. Solo se acepta un segmento de URL.
export function oauthAuthorizationId(value: unknown): string | null {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,512}$/.test(value) ? value : null;
}

export function oauthRedirect(value: string): URL | null {
  try {
    const url = new URL(value);
    const secure = url.protocol === "https:" || (url.hostname === "localhost" && url.protocol === "http:");
    if (secure && ALLOWED_REDIRECTS.has(url.hostname) && !url.username && !url.password && !url.hash) return url;
  } catch {
    return null;
  }
  return null;
}

export function resourceMetadataUrl(requestUrl: string): string {
  return new URL(METADATA_PATH, requestUrl).href;
}

export function protectedResource(requestUrl: string, supabaseUrl: string) {
  return {
    resource: new URL("/api/mcp", requestUrl).href,
    authorization_servers: [new URL("/auth/v1", supabaseUrl).href],
    bearer_methods_supported: ["header"],
  };
}
