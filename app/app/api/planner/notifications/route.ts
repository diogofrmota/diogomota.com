import { apiRoute } from "@/lib/http";
import { listChanges, readNotificationSettings, saveNotificationSettings } from "@/lib/notifications";
import type { Notifications } from "@/lib/notification-types";
import { pushPublicKey } from "@/lib/push";
import { notificationSettings } from "@/lib/schemas";

// GET /api/planner/notifications: what the others in your groups did lately, the ones
// you haven't seen marked, and what you want to be told ({changes, settings, publicKey}).
export const GET = apiRoute({ label: "Reading the notifications" }, async ({ user }): Promise<Notifications> => ({
  changes: await listChanges(user.id),
  settings: await readNotificationSettings(user.id),
  publicKey: await pushPublicKey(),
}));

// PATCH /api/planner/notifications {reminderMinutes, tasks, changes, episodes?, friends?, streak?, evening?}: what you want to be told.
export const PATCH = apiRoute({ label: "Changing the notifications", body: notificationSettings }, ({ user, body }) =>
  saveNotificationSettings(user.id, body),
);
