"use client";

import { useId, useState } from "react";
import { logOut } from "@/app/account/actions";
import { Dialog } from "@/components/common/Dialog";
import { CloseIcon, LogoutIcon } from "@/components/common/icons";
import ui from "@/components/common/ui.module.css";
import formStyles from "@/components/site/Form.module.css";
import { unsentChanges } from "@/lib/offline-journals";
import styles from "./AccountSettings.module.css";
import { LogoutButton } from "./LogoutButton";

const list = new Intl.ListFormat("en-GB", { type: "conjunction" });

/**
 * Account's Log out. With changes of the user's still waiting on this device
 * (made offline, and not sent yet), it says so first, and asks whether to keep
 * them here for the next login or delete them. Anyone else's stay either way.
 */
export function LogOut({
  userId,
  asking,
  onAsk,
  onClose,
}: {
  userId: string;
  /** Whether its popup is open: in the page's history, as Account's others are, so Back closes it. */
  asking: boolean;
  onAsk: () => void;
  onClose: () => void;
}) {
  const headingId = useId();
  const [unsent, setUnsent] = useState<{ count: number; apps: string[] } | null>(null);
  const one = unsent?.count === 1;
  return (
    <>
      <form
        action={logOut}
        className={styles.logout}
        onSubmit={(event) => {
          let waiting;
          try {
            waiting = unsentChanges(localStorage, userId);
          } catch {
            return; // No storage in this browser: nothing is waiting in it.
          }
          if (!waiting.count) return;
          event.preventDefault();
          setUnsent(waiting);
          onAsk();
        }}
      >
        <LogoutButton className={`${ui.button} ${styles.logoutButton}`} icon={<LogoutIcon />} />
      </form>
      {asking && unsent && (
        <Dialog className={styles.dialog} aria-labelledby={headingId} onClose={onClose}>
          <div className={styles.dialogBody}>
            <div className={styles.dialogHeader}>
              <h2 id={headingId}>Changes not saved yet</h2>
              <button type="button" className={styles.close} aria-label="Close" onClick={onClose}>
                <CloseIcon />
              </button>
            </div>
            <div className={formStyles.form}>
              <p>
                {one ? "1 change" : `${unsent.count} changes`} in {list.format(unsent.apps)}{" "}
                {one ? "is only on this device" : "are only on this device"}. Keep {one ? "it" : "them"} here, to be
                saved when you next log in on it, or delete {one ? "it" : "them"} if the device isn&rsquo;t yours.
              </p>
              <form action={logOut}>
                <LogoutButton className={`${ui.button} ${ui.primary}`} label="Log out and keep" />
              </form>
              <form action={logOut}>
                <input type="hidden" name="unsent" value="delete" />
                <LogoutButton className={`${ui.button} ${ui.remove}`} label="Log out and delete" />
              </form>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
