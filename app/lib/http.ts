import "server-only";
import { z } from "./zod";
import { getSession, type SessionUser } from "@/auth";
import { groupHeader, userHeader } from "./api-request";
import { requestLimit, savedLimit, savedTooMuch } from "./rate-limit";

/** A refused request: the message the API answers with, and its HTTP status. */
export class HttpError extends Error {
  constructor(
    message: string,
    public status = 400,
    /** For a 429: in how many seconds to try again. */
    public retryAfter?: number,
  ) {
    super(message);
  }
}

/**
 * Whether a request that changes something comes from this site: its Origin, when
 * it has one, is the site's, and the browser doesn't say it is cross-site. The
 * session cookie is SameSite=Lax; this covers what that doesn't.
 */
export function fromThisSite(request: Request): boolean {
  const origin = request.headers.get("origin");
  // Next's internal request URL can use the container hostname behind nginx.
  const siteOrigin = new URL(process.env.AUTH_URL ?? request.url).origin;
  return !(origin && origin !== siteOrigin) && request.headers.get("sec-fetch-site") !== "cross-site";
}

/** Refuses text with a NUL character, which PostgreSQL can't keep, wherever in a request it is. */
function refuseNul(value: unknown) {
  if (typeof value === "string" && value.includes("\0"))
    throw new HttpError("The text has a character that can't be saved. Remove it and try again.");
}

/** What a change counts as on top of its own size: the rows it makes can be larger than it is. */
const rowsBytes = 1024;

/** The JSON a change by `userId` sends, counted in what they save in a day (savedLimit). */
async function jsonBody(request: Request, userId: string): Promise<unknown> {
  if (!request.headers.get("content-type")?.includes("application/json"))
    throw new HttpError("Send a JSON request.", 415);
  const text = await request.text().catch(() => "");
  if (!savedLimit(userId, Buffer.byteLength(text) + rowsBytes))
    throw new HttpError(savedTooMuch, 429, savedLimit.retryAfter(userId));
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    // Not JSON: refused below.
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError("Invalid JSON request.");
  // Every text in it, however deep (JSON.stringify goes through them all).
  JSON.stringify(body, (_key, value: unknown) => {
    refuseNul(value);
    return value;
  });
  return body;
}

type RouteContext = { params: Promise<Record<string, string | string[] | undefined>> };

export type ApiContext<Body> = {
  user: SessionUser;
  /** The user in the group the page shows (groupHeader), for Planner's data (lib/groups.ts, Who). */
  who: { id: string; group: string | null };
  body: Body;
  /** The route's dynamic segments, e.g. { id } for /api/planner/events/[id]. */
  params: Record<string, string>;
  request: Request;
  searchParams: URLSearchParams;
};

/**
 * An API route handler for one method: `{ data }` (with `status`), or `{ error }`
 * and its status for a refused request. It checks the session, that a change
 * comes from this site, the rate limit (`limit`, per user; without one of its own,
 * the one every such route shares, and null for none), that it is within what
 * they can save in a day, and the JSON body against `body` (a zod schema, whose
 * first problem is the answer), then runs `handler`. Errors it doesn't know
 * become a 500, logged with `label`; `mapError` can answer some of them first (a
 * TMDB failure, say).
 */
export function apiRoute<Schema extends z.ZodType = z.ZodType<Record<string, never>>>(
  options: {
    label: string;
    body?: Schema;
    status?: number;
    limit?: (((userId: string) => boolean) & { retryAfter: (userId: string) => number }) | null;
    mapError?: (error: unknown) => Response | undefined;
  },
  handler: (context: ApiContext<z.output<Schema>>) => Promise<unknown>,
) {
  const limit = options.limit === undefined ? requestLimit : options.limit;
  return async (request: Request, context: RouteContext): Promise<Response> => {
    const headers = { "Cache-Control": "no-store" };
    const session = await getSession();
    // A change that waited on a page of someone who was logged in here before is theirs, not this user's.
    const from = request.headers.get(userHeader);
    if (!session || (from && from !== session.user.id))
      return Response.json({ error: "Please log in again." }, { status: 401, headers });
    try {
      if (request.method !== "GET" && !fromThisSite(request))
        throw new HttpError("Request must come from this site.", 403);
      if (limit && !limit(session.user.id))
        throw new HttpError("Too many requests. Wait a minute and try again.", 429, limit.retryAfter(session.user.id));
      let body: unknown = {};
      if (options.body) {
        const raw =
          request.method === "GET" || request.method === "DELETE" ? {} : await jsonBody(request, session.user.id);
        const parsed = options.body.safeParse(raw);
        if (!parsed.success) throw new HttpError(parsed.error.issues[0]?.message ?? "Invalid request.");
        body = parsed.data;
      } else if (request.method === "POST" || request.method === "PATCH") {
        await jsonBody(request, session.user.id);
      }
      const params = Object.fromEntries(
        Object.entries((await context?.params) ?? {}).map(([key, value]) => [key, String(value ?? "")]),
      );
      const { searchParams } = new URL(request.url);
      for (const text of [...Object.values(params), ...searchParams.values()]) refuseNul(text);
      const data = await handler({
        user: session.user,
        who: { id: session.user.id, group: request.headers.get(groupHeader) },
        body: body as z.output<Schema>,
        params,
        request,
        searchParams,
      });
      if (data instanceof Response) return data;
      return Response.json({ data: data ?? null }, { status: options.status ?? 200, headers });
    } catch (error) {
      if (error instanceof HttpError)
        return Response.json(
          { error: error.message },
          {
            status: error.status,
            // A change made offline waits that long, and is then sent (lib/offline-retry.ts).
            headers: { ...headers, ...(error.retryAfter && { "Retry-After": String(error.retryAfter) }) },
          },
        );
      const mapped = options.mapError?.(error);
      if (mapped) return mapped;
      console.error(`${options.label} failed`, error);
      return Response.json({ error: "Something went wrong. Please try again." }, { status: 500, headers });
    }
  };
}
