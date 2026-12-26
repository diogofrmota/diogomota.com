import { useId } from "react";
import ui from "@/components/common/ui.module.css";

/** Whether what was typed can be a code: its eight letters and numbers, spaced or not, or the whole link (the server reads it, inviteCodeOf). */
export const isInviteCode = (text: string) =>
  /^[a-z0-9]{8}$/i.test((/\/join\/([^/?#\s]+)/i.exec(text)?.[1] ?? text).replace(/[^a-z0-9]/gi, ""));

/** The code of an invite to a group, typed or pasted (named "code" in its form). `error`: what is wrong with it. */
export function InviteCodeField({ disabled, error }: { disabled: boolean; error?: string }) {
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
        autoFocus
        spellCheck={false}
        placeholder="8 letters and numbers, or the link"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        disabled={disabled}
      />
      {error && (
        <p id={`${id}-error`} role="alert" className={ui.alert}>
          {error}
        </p>
      )}
    </div>
  );
}
