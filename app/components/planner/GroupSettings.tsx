"use client";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { CalendarIcon, ClockIcon, ExternalIcon, LockIcon, UsersIcon } from "@/components/common/icons";
import { Card, SettingRow, SettingRows } from "@/components/common/parts";
import { Loading, OfflineLine, SkeletonRows } from "@/components/common/States";
import { Alert } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { UndoToast } from "@/components/common/Undo";
import type { GroupItem } from "@/lib/activity-types";
import { groupSize, type Group, type GroupContents, type GroupSummary } from "@/lib/group-types";
import { memberName } from "@/lib/names";
import { ChangeList } from "./ChangeRow";
import { CalendarFeed } from "./GroupSettingsFeed";
import { YourGroups } from "./GroupSettingsGroups";
import { Waiting } from "./GroupSettingsPart";
import { LeaveGroup } from "./GroupSettingsLeave";
import { GroupName } from "./GroupSettingsName";
import { CalendarsYouFollow, useFollowing } from "./ImportCalendars";
import { InviteLink } from "./InviteLink";
import { JoinedHello } from "./JoinedHello";
import { MemberCircle } from "./parts/MemberCircle";
import { PlannerData } from "./PlannerData";
import { plannerKeys, plannerRequest } from "./planner-data";
import styles from "./GroupSettingsPage.module.css";
import { useGroup } from "./useGroup";

/** What the page can open with (?open=), for who came for it. */
export type OpenPart = "calendars" | "phone" | "new-group" | "join";

/** The group itself: its name, its people, and inviting the next. */
function GroupCard({ group, userId }: { group: Group; userId: string }) {
  return (
    <Card className={styles.group}>
      <GroupName group={group} userId={userId} />
      <p className={styles.private}>
        <LockIcon />
        Only its members see what&rsquo;s in it.
      </p>
      <section className={styles.people} aria-labelledby="members-heading">
        <h3 id="members-heading">Members</h3>
        <ul className={styles.members}>
          {group.members.map((member) => (
            <li key={member.id}>
              <div className={styles.member}>
                <MemberCircle member={member} size="lg" />
                <span className={styles.memberName}>
                  {memberName(member)}
                  <small>
                    @{member.username}
                    {member.id === userId && " · you"}
                  </small>
                </span>
                {member.role === "owner" && <span className={styles.role}>Owner</span>}
              </div>
            </li>
          ))}
        </ul>
        {/* Under the last member, the way to invite the next, while there is room. */}
        {group.members.length < groupSize ? (
          <InviteLink group={group} />
        ) : (
          <p className={ui.muted}>The group is full: it has {groupSize} people.</p>
        )}
      </section>
    </Card>
  );
}

/** What happened in the group lately, everyone's, the user's own too. Asked for as it is opened. */
function RecentActivity({ group, groups, userId }: { group: Group; groups: readonly GroupSummary[]; userId: string }) {
  const activity = useQuery({
    queryKey: plannerKeys.activity,
    queryFn: ({ signal }) => plannerRequest<GroupItem[]>("/activity", { signal }),
  });
  return (
    <section className={styles.part} aria-label="Recent activity">
      {activity.isError && !activity.data ? (
        <Alert onRetry={() => void activity.refetch()}>{activity.error.message}</Alert>
      ) : !activity.data ? (
        <Waiting>
          <Loading label="Loading recent activity…">
            <SkeletonRows rows={3} />
          </Loading>
        </Waiting>
      ) : activity.data.length ? (
        <ChangeList
          plain
          items={activity.data}
          groupOf={() => ({ id: group.id })}
          groups={groups.map((each) => (each.id === group.id ? group : each))}
          userId={userId}
          limit={5}
        />
      ) : (
        <p className={ui.muted}>Nothing yet. What anyone adds, moves or deletes shows here.</p>
      )}
    </section>
  );
}

type SettingsProps = {
  userId: string;
  /** The group shown, and all of the user's (lib/groups.ts, openPlanner). */
  initialGroup: Group;
  groups: readonly GroupSummary[];
  /** What is in the group shown, when the user is alone in it: they can bring it into one they join. */
  bring: GroupContents | null;
  open?: OpenPart;
};

/** What unfolds in place, each saying how things stand while it is closed. */
function Parts({ group, groups, bring, userId, open }: Omit<SettingsProps, "initialGroup"> & { group: Group }) {
  const following = useFollowing();
  const [calendars, setCalendars] = useState(open === "calendars");
  const [phone, setPhone] = useState(open === "phone");
  const [yours, setYours] = useState(open === "new-group" || open === "join");
  const place = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    // Opened for that once: not again on a reload, or on Back.
    const url = new URL(window.location.href);
    url.searchParams.delete("open");
    window.history.replaceState(window.history.state, "", url);
    const row = place.current?.querySelector<HTMLElement>('[aria-expanded="true"]');
    row?.scrollIntoView({ block: "start" });
    // The form in it has the focus, else the row. A page just loaded refuses it for its
    // first frames, so it is asked again until it takes it.
    const until = performance.now() + 1000;
    let frame = 0;
    const focus = () => {
      if (document.activeElement !== document.body) return;
      (row?.nextElementSibling?.querySelector<HTMLElement>("form input") ?? row)?.focus({ preventScroll: true });
      if (performance.now() < until) frame = requestAnimationFrame(focus);
    };
    focus();
    return () => cancelAnimationFrame(frame);
  }, [open]);
  return (
    <>
      <div ref={place} className={styles.rows}>
        <SettingRows>
          <SettingRow
            icon={<CalendarIcon />}
            title="Calendars you follow"
            note={following.summary === null ? "\u00a0" : following.summary || "Football, holidays, or any by its link"}
            open={calendars}
            onToggle={setCalendars}
          >
            <CalendarsYouFollow following={following} />
          </SettingRow>
          <SettingRow
            icon={<ExternalIcon />}
            title="Calendar in your phone"
            note="Google, Apple or Outlook"
            open={phone}
            onToggle={setPhone}
          >
            <CalendarFeed several={groups.length > 1} />
          </SettingRow>
          <SettingRow
            icon={<UsersIcon />}
            title="Your groups"
            note={groups.length > 1 ? "Open another, or start one" : "Start one, or join with a code"}
            value={groups.length}
            open={yours}
            onToggle={setYours}
          >
            <YourGroups
              group={group}
              groups={groups}
              userId={userId}
              bring={bring}
              start={open === "new-group" || open === "join" ? open : undefined}
            />
          </SettingRow>
          <SettingRow icon={<ClockIcon />} title="Recent activity" note="Who did what, and when">
            <RecentActivity group={group} groups={groups} userId={userId} />
          </SettingRow>
        </SettingRows>
      </div>
      <UndoToast undo={following.undo} />
    </>
  );
}

function Settings({ userId, initialGroup, groups, bring, open }: SettingsProps) {
  const { group, checked } = useGroup(initialGroup);
  return (
    <div className={styles.page}>
      <h1 className={ui.heading}>Group settings</h1>
      <OfflineLine asOf={checked.dataUpdatedAt} />
      {checked.isError && <Alert onRetry={() => void checked.refetch()}>{checked.error.message}</Alert>}
      <div className={styles.columns}>
        <GroupCard group={group} userId={userId} />
        <div className={styles.rest}>
          <Parts
            group={group}
            groups={groups}
            bring={group.members.length === 1 ? bring : null}
            userId={userId}
            open={open}
          />
          <LeaveGroup group={group} userId={userId} />
        </div>
      </div>
      <JoinedHello group={group} groups={groups} userId={userId} />
    </div>
  );
}

/**
 * Planner's settings (/planner/settings, from the gear on Planner), of the group
 * shown: its name and its people (and under them, inviting more), then what unfolds in
 * place: the calendars it follows, its calendar in a phone's own, the user's groups
 * (opening another, making one, joining one) and recent activity; leaving is last. The
 * group is checked as the page is shown (useGroup), so members who came or went show.
 * Its data is Planner's (PlannerData, as Calendar's and Tasks').
 */
export function GroupSettingsPage({ version, ...props }: SettingsProps & { version: string }) {
  return (
    <PlannerData key={props.initialGroup.id} groupId={props.initialGroup.id} userId={props.userId} version={version}>
      <Settings {...props} />
    </PlannerData>
  );
}
