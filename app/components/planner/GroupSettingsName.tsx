"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, type FormEvent } from "react";
import { useFormDraft, useOnce } from "@/components/common/form-guards";
import { PencilIcon } from "@/components/common/icons";
import { DraftNote, IconButton } from "@/components/common/parts";
import { Button, Notice } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { ApiError } from "@/lib/api-request";
import { groupLabel, groupNameMax, type Group } from "@/lib/group-types";
import { useOpenPart } from "./GroupSettingsPart";
import { groupQuery, plannerRequest } from "./planner-data";
import styles from "./GroupSettingsPage.module.css";

const tidy = (name: string) => name.trim().replace(/\s+/g, " ");
const isName = (value: unknown): value is { name: string } =>
  typeof value === "object" && !!value && "name" in value && typeof value.name === "string";

/** How often the name is looked at while it is being changed here: somebody else may be at it too. */
const lookEvery = 5000;

function NameForm({ group, userId, onDone }: { group: Group; userId: string; onDone: (said?: string) => void }) {
  const id = useId();
  const client = useQueryClient();
  const router = useRouter();
  const theirs = group.name ?? "";
  const draft = useFormDraft(userId, "group-name", group.id, { name: theirs }, isName);
  const [noted, setNoted] = useState(draft.restored);
  const [name, setName] = useState(draft.start.name);
  // The name this one is typed over. Somebody else's newer one takes its place while nothing is typed.
  const [was, setWas] = useState(theirs);
  if (theirs !== was && name === was) {
    setName(theirs);
    setWas(theirs);
  }
  const clash = theirs !== was && tidy(name) !== theirs;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const once = useOnce();
  useEffect(() => draft.keep({ name }), [draft, name]);
  useQuery({ ...groupQuery, refetchInterval: lookEvery });

  function close(said?: string) {
    draft.drop();
    onDone(said);
  }
  async function save(over: string) {
    if (tidy(name) === theirs) return close();
    setBusy(true);
    setError("");
    try {
      const renamed = await plannerRequest<Group>(`/spaces/${group.id}`, {
        method: "PATCH",
        body: { name: tidy(name), was: { name: over } },
      });
      client.setQueryData(groupQuery.queryKey, renamed);
      // The pages loaded ahead still have the old one.
      router.refresh();
      close(renamed.name ? "Name saved." : "Name removed.");
    } catch (error) {
      setError((error as Error).message);
      // Somebody else named it meanwhile: theirs, to choose between the two.
      if (error instanceof ApiError && error.status === 409)
        await client.refetchQueries({ queryKey: groupQuery.queryKey }).then(() => setError(""));
      setBusy(false);
      once.again();
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!clash) once(() => void save(was));
  }
  return (
    <form
      className={styles.form}
      onSubmit={submit}
      onKeyDown={(event) => {
        if (event.key === "Escape") close();
      }}
    >
      {noted && (
        <DraftNote
          changedSince={draft.changedSince}
          onStartOver={() => {
            setName(theirs);
            setWas(theirs);
            setNoted(false);
            document.getElementById(id)?.focus();
          }}
        />
      )}
      <div className={ui.field}>
        <label htmlFor={id}>Group name</label>
        <input
          id={id}
          className={ui.input}
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={groupNameMax}
          placeholder={groupLabel({ ...group, name: null }, userId)}
          autoComplete="off"
          autoFocus
          aria-describedby={`${id}-hint`}
        />
        <p id={`${id}-hint`} className={ui.muted}>
          Everyone in it sees it. Left empty, it&rsquo;s called by the names of the others.
        </p>
      </div>
      {clash ? (
        <div className={styles.clash} role="alert">
          <p>
            {theirs ? (
              <>
                Somebody else named it <strong>{theirs}</strong> meanwhile.
              </>
            ) : (
              "Somebody else took its name away meanwhile."
            )}
          </p>
          <div className={ui.actions}>
            <Button disabled={busy} onClick={() => close()}>
              {theirs ? `Keep “${theirs}”` : "Keep it without a name"}
            </Button>
            <Button variant="primary" busy={busy} onClick={() => once(() => void save(theirs))}>
              {tidy(name) ? `Use “${tidy(name)}”` : "Use no name"}
            </Button>
          </div>
        </div>
      ) : (
        <div className={ui.actions}>
          <Button type="submit" variant="primary" busy={busy}>
            Save name
          </Button>
          <Button disabled={busy} onClick={() => close()}>
            Cancel
          </Button>
        </div>
      )}
      {error && <Notice error>{error}</Notice>}
    </form>
  );
}

/** What the group is called, large, with a pencil that turns it into a field. Anyone in it can change it. */
export function GroupName({ group, userId }: { group: Group; userId: string }) {
  const { open, button, show, hide } = useOpenPart();
  const [said, setSaid] = useState("");
  return (
    <>
      {open ? (
        <NameForm
          group={group}
          userId={userId}
          onDone={(done = "") => {
            setSaid(done);
            hide();
          }}
        />
      ) : (
        <div className={styles.nameRow}>
          <h2 className={styles.name}>{groupLabel(group, userId)}</h2>
          <IconButton
            ref={button}
            label={group.name ? "Change the group’s name" : "Name the group"}
            onClick={() => {
              setSaid("");
              show();
            }}
          >
            <PencilIcon />
          </IconButton>
        </div>
      )}
      {said && <Notice>{said}</Notice>}
    </>
  );
}
