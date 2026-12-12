// Run once as the server starts (Next.js instrumentation): the hourly look for
// the followed calendars due their daily check (lib/calendar-imports.ts). Only
// in Node.js, where the database is.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startCalendarImports } = await import("./lib/calendar-imports");
  startCalendarImports();
}
