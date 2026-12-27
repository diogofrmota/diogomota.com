import type { Metadata } from "next";
import Link from "next/link";
import { getUser } from "@/auth";
import ui from "@/components/common/ui.module.css";
import { appViewport } from "@/lib/apps";
import { bringable, listGroups, previewInvite } from "@/lib/groups";
import { groupLabel, groupSize, type GroupSummary, type InvitePreview } from "@/lib/group-types";
import { memberName } from "@/lib/names";
import { authHref } from "@/lib/next-path";
import { inviteCodeOf } from "@/lib/schemas";
import { InvitePage, MainLink } from "./InvitePage";
import styles from "./InvitePage.module.css";
import { JoinForm } from "./JoinForm";

// The code is in the URL: no Referer header carries it anywhere, and no search engine lists it.
export const metadata: Metadata = {
  title: "join a group",
  robots: { index: false },
  referrer: "no-referrer",
};

export const viewport = appViewport;

const firstName = (name: string) => name.split(/\s+/)[0];

/** Why an invite doesn't work, and who has a new one. */
function whyNot(preview: InvitePreview | null, from: string | null): string {
  const ask = from ? `Ask ${firstName(from)} for a new one.` : "Ask for a new one.";
  switch (preview?.state) {
    case "used":
      return `Someone already joined with it: each invite works once. ${ask}`;
    case "expired":
      return `It expired: each invite works for 24 hours. ${ask}`;
    case "full":
      return `This group is full: it has ${groupSize} people. Nobody can join until someone leaves.`;
    case "gone":
      return `The group it was to is gone. ${ask}`;
    default:
      return "There’s no such invite. Ask whoever sent it for a new link.";
  }
}

function youAreIn(group: GroupSummary, userId: string): string {
  if (group.name) return `You’re in ${group.name}`;
  return group.members.length > 1 ? `You’re in the group with ${groupLabel(group, userId)}` : "This is your own group";
}

// An invite link (SH14, components/planner/InviteLink) to a group of
// Planner: who sent it, then Sign up or Log in (which come back here), or,
// logged in, Join. Opening it never joins by itself (a link preview or a
// prefetch would). Codes work once, for 24 hours, while the group has room.
// Someone in the group already is told so first, whatever became of the invite:
// whoever joined with it and opens it again has nothing to ask for.
export default async function JoinPage({ params }: PageProps<"/join/[code]">) {
  const code = inviteCodeOf((await params).code);
  const valid = /^[A-HJ-NP-Z2-9]{8}$/.test(code);
  const [preview, user] = await Promise.all([valid ? previewInvite(code) : null, getUser()]);
  const from = preview?.from ? memberName(preview.from) : null;
  const groups = user ? await listGroups(user.id) : [];

  const mine = groups.find((group) => group.id === preview?.groupId);
  if (user && mine) {
    return (
      <InvitePage
        user={user}
        from={preview!.from}
        title={youAreIn(mine, user.id)}
        line={
          preview!.state === "open"
            ? "This invite is still open: send its link to someone else, and they join from it."
            : "Its calendar, tasks and recipes are in Planner."
        }
      >
        <MainLink href={`/calendar?group=${mine.id}`}>Open Planner</MainLink>
      </InvitePage>
    );
  }

  if (!preview || preview.state !== "open") {
    return (
      <InvitePage
        user={user}
        from={preview?.from}
        title="This invite doesn’t work"
        line={whyNot(preview, from)}
        after={user ? undefined : "In the group already? Log in, and it’s in Planner."}
      >
        {user ? (
          <MainLink href="/calendar">Open Planner</MainLink>
        ) : (
          <MainLink href={authHref("/login", "/calendar")}>Log in</MainLink>
        )}
      </InvitePage>
    );
  }

  const group = preview.name ?? (from ? "their group" : "a group");
  const invite = {
    user,
    from: preview.from,
    title: from ? `${from} invited you to ${group}` : `You’re invited to ${group}`,
    line: `You’ll share one calendar, task lists and recipes. ${preview.members === 1 ? "1 person is" : `${preview.members} people are`} in it now.`,
  };
  if (!user) {
    const next = `/join/${code}`;
    return (
      <InvitePage {...invite} after="Sign up or log in, then tap Join.">
        <div className={styles.ways}>
          <MainLink href={authHref("/signup", next)}>Sign up</MainLink>
          <Link href={authHref("/login", next)} className={`${ui.button} ${ui.soft} ${styles.main}`}>
            Log in
          </Link>
        </div>
      </InvitePage>
    );
  }

  const bring = await bringable(user.id);
  // Someone with things of their own in Planner: they stay where they are.
  const settled = bring || groups.length > 1 || (groups[0]?.members.length ?? 0) > 1;
  return (
    <InvitePage
      {...invite}
      after={
        bring
          ? "If you don’t move them, they stay yours alone: tap the name at the top of Planner to see them."
          : settled
            ? "The groups you’re in stay as they are."
            : undefined
      }
    >
      <JoinForm
        code={code}
        groupId={preview.groupId}
        label={preview.name ? `Join ${preview.name}` : from ? `Join ${firstName(from)}’s group` : "Join the group"}
        bring={bring}
      />
    </InvitePage>
  );
}
