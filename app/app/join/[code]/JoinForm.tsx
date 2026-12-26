"use client";

import { useEffect } from "react";
import { Button } from "@/components/common/ui";
import { BringField } from "@/components/planner/BringField";
import { joinedGroup } from "@/components/planner/JoinedHello";
import { FormMessage } from "@/components/site/Form";
import { useFormAction } from "@/hooks/useFormAction";
import type { GroupContents } from "@/lib/group-types";
import { joinWithLink } from "./actions";
import styles from "./InvitePage.module.css";

/**
 * Join, for someone logged in: one button, so opening the link never joins by
 * itself, and whether what is in the group of their own (`bring`) comes along.
 */
export function JoinForm({
  code,
  groupId,
  label,
  bring,
}: {
  code: string;
  groupId: string;
  label: string;
  bring: GroupContents | null;
}) {
  const [state, action, pending] = useFormAction(joinWithLink);
  // It ends on the group's calendar, which says hello once; refused, it isn't to.
  useEffect(() => {
    if (state.error) joinedGroup(null);
  }, [state]);
  return (
    <form action={action} className={styles.form} onSubmit={() => joinedGroup(groupId)}>
      <input type="hidden" name="code" value={code} />
      {bring && <BringField contents={bring} />}
      <FormMessage error={state.error} />
      <Button type="submit" variant="go" className={styles.main} busy={pending}>
        {label}
      </Button>
    </form>
  );
}
