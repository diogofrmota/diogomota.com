// The `next` query parameter: where to send the user after logging in or signing up.

// A same-site path, or null for anything else (absolute URLs, "//host", "/\host", "/.//host"),
// so `next` can never redirect off the site.
export function safeNextPath(value: unknown): string | null {
  if (typeof value !== "string" || !value.startsWith("/") || /^\/[/\\]/.test(value)) return null;
  try {
    const base = "http://n.invalid";
    const url = new URL(value, base);
    const path = `${url.pathname}${url.search}${url.hash}`;
    // Read as a URL, its dots are gone: "/.//host" has become "//host".
    return url.origin === base && !path.startsWith("//") ? path : null;
  } catch {
    return null;
  }
}

// Login or sign-up page that sends the user on to `next` afterwards.
export function authHref(page: "/login" | "/signup", next?: string | null): string {
  return next ? `${page}?${new URLSearchParams({ next })}` : page;
}

// Home, where a logged-out user can log in and is then sent on to `path`.
export function homeWithNext(path: string): string {
  return `/?${new URLSearchParams({ next: path })}`;
}
