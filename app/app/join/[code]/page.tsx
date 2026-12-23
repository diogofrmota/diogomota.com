import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/auth";
import { AuthPage } from "@/components/auth/AuthPage";
import ui from "@/components/common/ui.module.css";
import { appViewport } from "@/lib/apps";
import { memberName } from "@/lib/names";
import { authHref } from "@/lib/next-path";
import { inviteCodeOf } from "@/lib/schemas";
import { bringable, listGroups, previewInvite } from "@/lib/groups";
import { groupSize } from "@/lib/group-types";
import { JoinForm } from "./JoinForm";

// The code is in the URL: no Referer header carries it anywhere, and no search engine lists it.
export const metadata: Metadata = {
  title: "join a group",
  robots: { index: false },
  referrer: "no-referrer",
};

export const viewport = appViewport;

// An invite link (SH14, components/planner/InviteLink) to a group of
// Planner: who sent it, then Log in or Sign up (which come back here), or,
// logged in, Join. Opening it never joins by itself (a link preview or a
// prefetch would). Codes work once, for 24 hours, while the group has room.
export default async function JoinPage({ params }: PageProps<"/join/[code]">) {
  const code = inviteCodeOf((await params).code);
  const valid = /^[A-HJ-NP-Z2-9]{8}$/.test(code);
  const [preview, session] = await Promise.all([valid ? previewInvite(code) : null, getSession()]);
  const from = preview?.from ? memberName(preview.from) : null;

  if (!preview || preview.state !== "open") {
    return (
      <AuthPage
        title="This invite doesn't work"
        intro={
          preview?.state === "used"
            ? "Someone already joined with it: each invite works once. Ask for a new one."
            : preview?.state === "full"
              ? `This group is full: it has ${groupSize} people.`
              : preview?.state === "expired"
                ? "It expired: each invite works for 24 hours. Ask for a new one."
                : "There's no such invite. Ask for a new link."
        }
      />
    );
  }

  const group = preview.name ?? (from ? "their group" : "a group");
  const title = from ? `${from} invited you to ${group}` : `You're invited to ${group}`;
  const intro = "A calendar, task lists and recipes for everyone in it: dinners, trips, the bins and the shopping.";
  if (!session) {
    const next = `/join/${code}`;
    return (
      <AuthPage title={title} intro={intro}>
        <p className={ui.actions}>
          {/* As everywhere: Log in plain and first, Sign up filled after it. */}
          <Link href={authHref("/login", next)} className={ui.button}>
            Log in
          </Link>
          <Link href={authHref("/signup", next)} className={`${ui.button} ${ui.primary}`}>
            Sign up
          </Link>
        </p>
        <p>Then you join, and Planner opens.</p>
      </AuthPage>
    );
  }

  const [groups, bring] = await Promise.all([listGroups(session.user.id), bringable(session.user.id)]);
  if (groups.some((group) => group.id === preview.groupId)) {
    return (
      <AuthPage
        title="This invite is yours to send"
        intro="It's to a group you're in. Send the link to someone else, and they join from it."
        action={{ href: "/planner/settings", label: "Open group settings" }}
      />
    );
  }
  return (
    <AuthPage
      title={title}
      intro={
        // Someone with things of their own in Planner: they stay where they are.
        bring || groups.length > 1 || (groups[0]?.members.length ?? 0) > 1
          ? `${intro} The groups you're in stay as they are.`
          : intro
      }
      form={
        <JoinForm
          code={code}
          label={preview.name ? `Join ${preview.name}` : from ? `Join ${from}'s group` : "Join the group"}
          bring={bring}
        />
      }
    />
  );
}
