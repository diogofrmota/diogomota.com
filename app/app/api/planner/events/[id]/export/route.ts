import { calendarIcs } from "@/lib/calendar-file";
import { getStoredEvents } from "@/lib/events";
import { apiRoute } from "@/lib/http";
import { memberName } from "@/lib/names";
import { inGroup } from "@/lib/groups";

// GET /api/planner/events/{id}/export: the event as an .ics file, for any calendar app,
// with the reminder you chose; a repeating one with all its dates.
export const GET = apiRoute({ label: "Exporting an event" }, ({ user, who, params }) =>
  inGroup(who, async (db, group) => {
    const events = await getStoredEvents(db, group, params.id);
    const names = new Map(group.members.map((member) => [member.id, memberName(member)]));
    const { rows } = await db.query<{ minutes: number | null }>(
      "SELECT event_reminder_minutes AS minutes FROM users WHERE id = $1",
      [user.id],
    );
    return new Response(calendarIcs(events, names, { reminder: { userId: user.id, minutes: rows[0].minutes } }), {
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'attachment; filename="event.ics"',
      },
    });
  }),
);
