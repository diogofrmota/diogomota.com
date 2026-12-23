import { useId } from "react";
import ui from "@/components/common/ui.module.css";

/** The code of an invite to a group, typed or pasted (named "code" in its form). */
export function InviteCodeField({ disabled }: { disabled: boolean }) {
  const id = useId();
  return (
    <div className={ui.field}>
      <label htmlFor={id}>Invite code</label>
      <input
        id={id}
        name="code"
        className={ui.input}
        required
        // Room for the whole invite link pasted in: the server reads the code out of it (inviteCodeOf).
        maxLength={300}
        autoCapitalize="characters"
        autoComplete="off"
        spellCheck={false}
        placeholder="8-character code, or the link"
        disabled={disabled}
      />
    </div>
  );
}
