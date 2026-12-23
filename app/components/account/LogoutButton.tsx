"use client";

import { useFormStatus } from "react-dom";
import { InlineSpinner, PendingOverlay } from "@/components/common/Spinner";

/**
 * Log out, as the submit button of a form whose action logs out (logOut):
 * pressed, it can't be pressed again, and a spinner shows until the page
 * changes. With `icon` (Account's), the spinner takes the icon's place;
 * without, it turns over the label. What the apps kept on this device for
 * offline use goes too, but for changes not sent yet (LogOut).
 */
export function LogoutButton({
  className,
  icon,
  label = "Log out",
}: {
  className: string;
  icon?: React.ReactNode;
  label?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending} aria-busy={pending || undefined}>
      {icon !== undefined && (pending ? <InlineSpinner /> : icon)}
      {label}
      {icon === undefined && <PendingOverlay pending={pending} />}
    </button>
  );
}
