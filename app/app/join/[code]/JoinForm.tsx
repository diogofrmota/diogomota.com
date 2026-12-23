"use client";

import { BringField } from "@/components/planner/BringField";
import { FormMessage, SubmitButton } from "@/components/site/Form";
import formStyles from "@/components/site/Form.module.css";
import { useFormAction } from "@/hooks/useFormAction";
import type { GroupContents } from "@/lib/group-types";
import { joinWithLink } from "./actions";

/**
 * Join, for someone logged in: one button, so opening the link never joins by
 * itself, and whether what is in the group of their own (`bring`) comes along.
 */
export function JoinForm({ code, label, bring }: { code: string; label: string; bring: GroupContents | null }) {
  const [state, action, pending] = useFormAction(joinWithLink);
  return (
    <form action={action} className={formStyles.form}>
      <input type="hidden" name="code" value={code} />
      {bring && <BringField contents={bring} />}
      <FormMessage error={state.error} />
      <SubmitButton label={label} pending={pending} wide />
    </form>
  );
}
