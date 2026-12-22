"use client";
import { useId, useState, useSyncExternalStore, type FormEvent } from "react";
import { Spinner } from "@/components/common/Spinner";
import { Alert, Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { AppPreview } from "@/components/site/AppPreview";
import type { Space } from "@/lib/space-types";
import { sharedRequest } from "./shared-data";
import styles from "./Spaces.module.css";

const subscribeNever = () => () => {};

/**
 * Before there is a group: what Planner is (a calendar, task lists and
 * recipes for a couple), then the two ways in: create one, and invite your
 * partner from it, or join theirs with the code from their invite. On Planner
 * itself, its apps (Calendar, Tasks, Recipes) and the group's settings without
 * a group, with its heading and a picture of Calendar. `busy` is for what
 * comes after (the page loading again with the group).
 */
export function CouplesWelcome({
  onJoined,
  busy: after = false,
}: {
  onJoined: (space: Space) => void;
  busy?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Rendered by the server: until hydrated, a press would send the form as a
  // page load (to ?, losing it), so the buttons wait.
  const hydrated = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
  const id = useId();
  async function submit(event: FormEvent<HTMLFormElement>, join: boolean) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const space = await sharedRequest<Space>(join ? "/spaces/join" : "/spaces", {
        method: "POST",
        body: join ? { code: values.get("code") } : {},
      });
      onJoined(space);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not connect. Try again.");
    } finally {
      setBusy(false);
    }
  }
  const working = busy || after;
  const disabled = working || !hydrated;
  return (
    <section className={ui.view}>
      <h1 className={ui.heading}>Planner</h1>
      <p className={ui.muted}>
        A calendar, task lists and recipes for the two of you, with one shopping list. Create a group and invite your
        partner, or join theirs with the code from their invite.
      </p>
      <AppPreview href="/calendar" className={styles.preview} />
      <div className={styles.options}>
        <form className={ui.card} onSubmit={(event) => submit(event, false)}>
          <h2 className={ui.cardHeading}>Create a group</h2>
          <p className={ui.muted}>Your calendar, tasks and recipes, then a link to send your partner.</p>
          <Button variant="primary" type="submit" disabled={disabled}>
            Create a group
          </Button>
        </form>
        <form className={ui.card} onSubmit={(event) => submit(event, true)}>
          <h2 className={ui.cardHeading}>Join your partner&rsquo;s group</h2>
          <div className={ui.field}>
            <label htmlFor={`${id}-code`}>Invite code</label>
            <input
              id={`${id}-code`}
              name="code"
              className={ui.input}
              required
              // Room for the whole invite link pasted in: the server reads the code out of it (inviteCodeOf).
              maxLength={300}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              placeholder="8-character code, or the link"
              disabled={working}
            />
          </div>
          <Button variant="primary" type="submit" disabled={disabled}>
            Join group
          </Button>
        </form>
      </div>
      {working && <Spinner label="Opening your group…" />}
      {error && <Alert className={styles.welcomeError}>{error}</Alert>}
      <p className={ui.note}>A group is two people, and you can be in one at a time.</p>
    </section>
  );
}
