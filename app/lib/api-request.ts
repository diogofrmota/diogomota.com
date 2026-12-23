/**
 * A refused API call: the message to show, the HTTP status (0: the server couldn't be
 * reached), and how long it asked to wait before another try (Retry-After), in milliseconds.
 */
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public retryAfterMs?: number,
  ) {
    super(message);
  }
}

/** The header that says which of the user's groups a request of Planner's is about: without it, the one they have open. */
export const groupHeader = "x-planner-group";

/** The header that says whose change a request is: refused when somebody else is logged in by now (lib/http.ts). */
export const userHeader = "x-user";
let sender: string | undefined;
/**
 * Runs `send`, whose request (the first, when there are more) says it is `user`'s. A page
 * left open can still send what was made on it while someone else logs in in another tab,
 * with their cookie: without this, it would be saved as theirs.
 */
export function sendAs<T>(user: string, send: () => T): T {
  sender = user;
  try {
    return send();
  } finally {
    sender = undefined;
  }
}

/** How long a queued change waits for its answer: past it, the connection has hung, and it is sent again. */
const answerWithin = 60_000;
/** Browsers refuse to keep more than 64 KB alive past the page: a larger change goes as usual, and from its journal if cut short. */
const keepaliveMax = 60_000;

/** A Retry-After header in milliseconds: only its seconds form, the one this site's servers send. */
const retryAfter = (response: Response) => {
  const seconds = Number(response.headers.get("Retry-After") ?? NaN);
  return seconds >= 0 ? seconds * 1000 : undefined;
};

/**
 * Calls one of the apps' JSON APIs from the browser and returns the `data` of
 * its answer, or throws an ApiError with the `error` it gave, or `fallback` when
 * the answer has none (a proxy's error page, say). Not reaching the server gets
 * a message of its own; an aborted request rejects as aborted.
 */
export async function apiRequest<T>(
  url: string,
  {
    method = "GET",
    body,
    signal,
    keepalive,
    queued,
    group,
    fallback,
  }: {
    /** Sent as JSON; FormData (a file upload) as it is, multipart. */
    method?: string;
    body?: object | FormData;
    signal?: AbortSignal;
    /** Sent even if the page is left meanwhile (a queued change always is, when small enough). */
    keepalive?: boolean;
    /** A change that waits in this browser until it is sent (components/common/changes.ts), so safe to send again. */
    queued?: boolean;
    /** Planner: the group it is about. */
    group?: string;
    fallback: string;
  },
): Promise<T> {
  const unreachable = (error: unknown): never => {
    if (signal?.aborted) throw error;
    throw new ApiError("Could not reach the server. Check your connection.", 0);
  };
  const json = body && !(body instanceof FormData) ? JSON.stringify(body) : undefined;
  const response = await fetch(url, {
    method,
    signal: signal ?? (queued ? AbortSignal.timeout(answerWithin) : undefined),
    keepalive: keepalive || (queued && new Blob([json ?? ""]).size < keepaliveMax),
    cache: "no-store",
    headers: {
      ...(group && { [groupHeader]: group }),
      ...(sender && { [userHeader]: sender }),
      ...(json && { "Content-Type": "application/json" }),
    },
    body: json ?? (body as FormData | undefined),
  }).catch(unreachable);
  // An answer cut short, or a hotspot's page in its place: as good as none.
  const result = await response.json().catch((error) => (response.ok ? unreachable(error) : {}));
  if (!response.ok) throw new ApiError(result.error ?? fallback, response.status, retryAfter(response));
  return result.data;
}
