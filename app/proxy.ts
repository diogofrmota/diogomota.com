import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/auth";
import { emailLinkResult } from "@/lib/email-link";
import { authHref, homeWithNext } from "@/lib/next-path";
import { photoMaxBytes, photoTooBig } from "@/lib/recipe-types";

// Keeps logged-out users out of the apps and account settings: pages redirect
// to home (which offers to log in and come back), API routes answer 401.
// The pages, routes and actions behind it check the session again themselves.
//
// It is also where a session is extended, once a day (auth.ts, updateAge): here
// the row and the browser's cookie are renewed together, which a page can't do
// as it renders (auth.ts, getSession). So home, where the installed app opens,
// comes through it too, though it is for everyone: nobody is sent away from it,
// and without a session cookie nothing is looked up.
export async function proxy(request: NextRequest) {
  // A recipe photo that is too large (with the form around it) is refused before it is read.
  if (
    /^\/api\/recipes\/[^/]+\/photos$/.test(request.nextUrl.pathname) &&
    Number(request.headers.get("content-length")) > photoMaxBytes + 64 * 1024
  )
    return Response.json({ error: photoTooBig }, { status: 413 });
  const home = request.nextUrl.pathname === "/";
  if (home && !getSessionCookie(request)) return NextResponse.next();
  const reading = auth.api.getSession({ headers: request.headers });
  // Home says itself that something went wrong (app/error.tsx) when the session can't be read.
  const session = await (home ? reading.catch(() => null) : reading);
  if (session || home) return NextResponse.next();

  const { pathname, search } = request.nextUrl;
  if (pathname.startsWith("/api/")) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  // An emailed link opened logged out: what it did is said over Log in, which goes on to Account.
  if (pathname === "/account" && emailLinkResult(request.nextUrl.searchParams)) {
    const login = new URL(authHref("/login", "/account"), request.nextUrl);
    for (const key of ["email", "error"]) {
      const value = request.nextUrl.searchParams.get(key);
      if (value) login.searchParams.set(key, value);
    }
    return NextResponse.redirect(login);
  }
  return NextResponse.redirect(new URL(homeWithNext(`${pathname}${search}`), request.nextUrl));
}

export const config = {
  matcher: [
    "/",
    "/books/:path*",
    "/api/books/:path*",
    "/calendar/:path*",
    "/tasks/:path*",
    "/planner/:path*",
    "/shows/:path*",
    "/movies/:path*",
    "/api/social/:path*",
    "/recipes/:path*",
    "/fitness/:path*",
    "/friends/:path*",
    "/account/:path*",
    "/api/planner/:path*",
    "/api/shows/:path*",
    "/api/recipes/:path*",
    "/api/fitness/:path*",
  ],
};
