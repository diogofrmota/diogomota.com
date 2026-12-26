"use client";
import { useEffect, useState, type FormEvent } from "react";
import { useFormDraft } from "@/components/common/form-guards";
import { PlusIcon } from "@/components/common/icons";
import { Button, Notice } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import {
  groupLabel,
  groupNameMax,
  maxGroups,
  type Group,
  type GroupContents,
  type GroupSummary,
} from "@/lib/group-types";
import { loadPlanner } from "@/lib/planner-pages";
import { BringField } from "./BringField";
import { useOpenPart } from "./GroupSettingsPart";
import { InviteCodeField, isInviteCode } from "./InviteCodeField";
import { joinedGroup } from "./JoinedHello";
import { People } from "./parts/MemberCircle";
import { plannerRequest } from "./planner-data";
import { openGroup } from "./PlannerNav";
import styles from "./GroupSettingsPage.module.css";

const settingsPath = "/planner/settings";
const isName = (value: unknown): value is { name: string } =>
  typeof value === "object" && !!value && "name" in value && typeof value.name === "string";

type Run = (what: string, action: () => Promise<void>) => void;

function NewGroup({
  userId,
  busy,
  run,
  onCancel,
}: {
  userId: string;
  busy: string | null;
  run: Run;
  onCancel: () => void;
}) {
  const draft = useFormDraft(userId, "group-new", "new", { name: "" }, isName);
  const [name, setName] = useState(draft.start.name);
  useEffect(() => draft.keep({ name }), [draft, name]);
  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    run("create", async () => {
      await plannerRequest("/spaces", { method: "POST", body: { name } });
      draft.drop();
      await loadPlanner(settingsPath);
    });
  }
  return (
    <form className={styles.boxed} onSubmit={create}>
      <div className={ui.field}>
        <label htmlFor="new-group-name">Name of the new group</label>
        <input
          id="new-group-name"
          className={ui.input}
          required
          maxLength={groupNameMax}
          placeholder="Family"
          autoComplete="off"
          autoFocus
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </div>
      <div className={ui.actions}>
        <Button type="submit" variant="primary" busy={busy === "create"} disabled={!!busy}>
          Create group
        </Button>
        <Button
          disabled={!!busy}
          onClick={() => {
            draft.drop();
            onCancel();
          }}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}

function JoinWithCode({
  bring,
  busy,
  run,
  refused,
  onCancel,
}: {
  bring: GroupContents | null;
  busy: string | null;
  run: Run;
  /** What the server said of the code. */
  refused: string;
  onCancel: () => void;
}) {
  const [wrong, setWrong] = useState("");
  function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const code = String(form.get("code"));
    if (!isInviteCode(code)) {
      event.currentTarget.querySelector("input")?.focus();
      return setWrong("A code has 8 letters and numbers. Check it and try again.");
    }
    setWrong("");
    run("join", async () => {
      const { id } = await plannerRequest<Group>("/spaces/join", {
        method: "POST",
        body: { code, bring: form.get("bring") === "on" },
      });
      joinedGroup(id);
      await loadPlanner(settingsPath);
    });
  }
  return (
    <form className={styles.boxed} onSubmit={join} noValidate>
      <InviteCodeField disabled={!!busy} error={wrong || refused} />
      {bring && <BringField contents={bring} disabled={!!busy} />}
      <div className={ui.actions}>
        <Button type="submit" variant="primary" busy={busy === "join"} disabled={!!busy}>
          Join group
        </Button>
        <Button disabled={!!busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/**
 * All of the user's groups: opening another, making one more, and joining one with
 * a code. What is in a group of their own stays in it, unless they say to bring it
 * (`bring`: what the one shown has, when they are alone in it: lib/groups.ts, joinGroup).
 * `start`: the form open from the start, for who came for it.
 */
export function YourGroups({
  group,
  groups,
  userId,
  bring,
  start,
}: {
  group: Group;
  groups: readonly GroupSummary[];
  userId: string;
  bring: GroupContents | null;
  start?: "new-group" | "join";
}) {
  const { open: making, button: makeButton, show: make, hide: stopMaking } = useOpenPart(start === "new-group");
  const { open: joining, button: joinButton, show: join, hide: stopJoining } = useOpenPart(start === "join");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ what: string; text: string } | null>(null);
  // Each ends with the page loading again, on the group open by then: busy until it has.
  const run: Run = (what, action) => {
    setBusy(what);
    setError(null);
    action().catch((error: Error) => {
      setError({ what, text: error.message });
      setBusy(null);
    });
  };
  return (
    <section className={styles.part} aria-label="Your groups">
      <ul className={styles.groups}>
        {groups.map((each) => {
          // The one shown, as it is now: renamed, or with someone new.
          const now = each.id === group.id ? group : each;
          const label = groupLabel(now, userId);
          const members = now.members.map((member) => ({
            role: "member" as const,
            ...member,
            avatarUrl: member.avatarUrl ?? null,
            color: member.color ?? "#8a8a8a",
          }));
          return (
            <li key={each.id}>
              <span className={styles.faces}>
                <People who={{ members, together: false }} max={2} />
              </span>
              <span className={styles.groupName}>
                {label}
                {each.id === group.id && <small>Open now</small>}
              </span>
              {each.id !== group.id && (
                <Button
                  variant="soft"
                  aria-label={`Open ${label}`}
                  busy={busy === each.id}
                  disabled={!!busy}
                  onClick={() => run(each.id, () => openGroup(each.id, "/calendar"))}
                >
                  Open
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <p className={ui.muted}>
        Each has its own calendar, tasks and recipes: one with your partner, one for the family, one for the flat.
      </p>
      {groups.length >= maxGroups ? (
        <p className={ui.muted}>You&rsquo;re in {maxGroups}, the most there can be.</p>
      ) : (
        <>
          {making && <NewGroup userId={userId} busy={busy} run={run} onCancel={stopMaking} />}
          {joining && (
            <JoinWithCode
              bring={bring}
              busy={busy}
              run={run}
              refused={error?.what === "join" ? error.text : ""}
              onCancel={stopJoining}
            />
          )}
          {!(making && joining) && (
            <div className={ui.actions}>
              {!making && (
                <Button ref={makeButton} variant="soft" onClick={make}>
                  <PlusIcon />
                  New group
                </Button>
              )}
              {!joining && (
                <Button ref={joinButton} variant="soft" onClick={join}>
                  Join with a code
                </Button>
              )}
            </div>
          )}
        </>
      )}
      {error && error.what !== "join" && <Notice error>{error.text}</Notice>}
    </section>
  );
}
