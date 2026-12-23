"use client";

import { createContext, useContext } from "react";
import type { OfflineNotice as Notice } from "@/lib/offline-notice";
import styles from "./OfflineNotice.module.css";
import { Alert, Button } from "./ui";

/** What the app's data has to say about keeping changes on this device (QueryProvider), with the download that saves them. */
export const NoticeContext = createContext<{ notice: Notice; download: () => void } | null>(null);

/** Whether this is inside AppFrame's page already, as the group's settings' data is: then QueryProvider shows its notice itself. */
export const InFrame = createContext(false);

/**
 * That notice, at the top of the page, under the top bar (AppFrame), in the
 * app's look: offline saving isn't available here, a change couldn't be kept,
 * the login has expired.
 */
export function OfflineNotice() {
  const value = useContext(NoticeContext);
  if (!value) return null;
  return (
    <div className={styles.notice}>
      <Alert>{value.notice.message}</Alert>
      {value.notice.offerRecovery && <Button onClick={value.download}>Download pending changes</Button>}
    </div>
  );
}
