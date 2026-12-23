type Params = URLSearchParams | Record<string, string | string[] | undefined>;

/**
 * What the emailed link that led to a page did, from the page's address
 * (?email=changed or confirmed, and Better Auth's ?error=, which wins): said on
 * Account, or over Log in when it was opened logged out (proxy.ts). Null without one.
 */
export function emailLinkResult(params: Params): "changed" | "confirmed" | "failed" | null {
  const { email, error } = params instanceof URLSearchParams ? Object.fromEntries(params) : params;
  if (typeof error === "string") return "failed";
  return email === "changed" || email === "confirmed" ? email : null;
}
