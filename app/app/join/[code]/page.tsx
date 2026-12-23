import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/auth";
import { AuthPage } from "@/components/auth/AuthPage";
import ui from "@/components/common/ui.module.css";
import { appViewport } from "@/lib/apps";
import { memberName } from "@/lib/names";
import { authHref } from "@/lib/next-path";
import { inviteCodeOf } from "@/lib/schemas";
import { readSpace, previewInvite } from "@/lib/spaces";
import { JoinForm } from "./JoinForm";

// The code is in the URL: no Referer header carries it anywhere, and no search engine lists it.
export const metadata: Metadata = {
  title: "join a group",
  robots: { index: false },
  referrer: "no-referrer",
};

export const viewport = appViewport;

// An invite link (SH14, components/shared/InviteLink) to a group of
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
              ? "This group already has two people."
              : preview?.state === "expired"
                ? "It expired: each invite works for 24 hours. Ask for a new one."
                : "There's no such invite. Ask for a new link."
        }
      />
    );
  }

  const title = from ? `${from} invited you to their group` : "You're invited to a group";
  const intro = "A calendar, task lists and recipes for the two of you: dinners, trips, the bins and the shopping.";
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

  const current = await readSpace(session.user.id);
  if (current?.id === preview.spaceId) {
    return (
      <AuthPage
        title="This invite is yours to send"
        intro="It's to the group you're in. Send the link to your partner, and they join from it."
        action={{ href: "/planner/settings", label: "Open group settings" }}
      />
    );
  }
  if (current && current.members.length > 1) {
    return (
      <AuthPage
        title={title}
        intro="You're already in a group with your partner, and you can be in one at a time. To join this one, leave yours first in the group's settings."
        action={{ href: "/planner/settings", label: "Open group settings" }}
      />
    );
  }
  return (
    <AuthPage
      title={title}
      intro={
        current
          ? "You have a group of your own. Its events, tasks and recipes come with you into this one, for the two of you, and it closes."
          : intro
      }
      form={<JoinForm code={code} label={from ? `Join ${from}'s group` : "Join the group"} />}
    />
  );
}
