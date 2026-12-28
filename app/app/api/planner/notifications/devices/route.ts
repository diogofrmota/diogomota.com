import { getSession } from "@/auth";
import { apiRoute, HttpError } from "@/lib/http";
import { addDevice, isPushService, pushPublicKey, removeDevice, sendPush } from "@/lib/push";
import { deviceLimit } from "@/lib/rate-limit";
import { pushDevice } from "@/lib/schemas";

// GET /api/planner/notifications/devices: the key to ask this browser for notifications with (Trackers' Library and Fitness ask too).
export const GET = apiRoute({ label: "Reading the notifications' key" }, async () => ({
  publicKey: await pushPublicKey(),
}));

// POST /api/planner/notifications/devices {endpoint, keys}: this device wants notifications, while it
// is logged in; a new one is sent its first, which says so. Sent again as Planner opens, in case the login changed.
export const POST = apiRoute(
  { label: "Turning notifications on", body: pushDevice, limit: deviceLimit },
  async ({ user, body }) => {
    if (!isPushService(body.endpoint)) throw new HttpError("This browser's notifications aren't supported.");
    const session = await getSession();
    if (!session) throw new HttpError("Please log in again.", 401);
    if (await addDevice(user.id, session.id, body))
      await sendPush(
        user.id,
        {
          title: "Notifications are on",
          body: "You'll be told here of your events and tasks, what the others change, new episodes, and what you ask Fitness for.",
          url: "/planner/notifications",
          tag: "notifications-on",
        },
        { ttl: 3600, endpoint: body.endpoint },
      );
    return null;
  },
);

// DELETE /api/planner/notifications/devices?endpoint=: no more notifications on this device.
export const DELETE = apiRoute({ label: "Turning notifications off" }, async ({ user, searchParams }) => {
  await removeDevice(user.id, searchParams.get("endpoint") ?? "");
  return null;
});
