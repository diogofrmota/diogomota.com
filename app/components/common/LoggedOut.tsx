"use client";

import { useEffect } from "react";

/**
 * On the pages shown logged out: a login that ended somewhere else leaves its
 * pages and data on this device, to open offline, until this clears them.
 */
export function LoggedOut() {
  useEffect(() => {
    void import("@/lib/clear-offline-data")
      .then(({ clearAfterRemoteLogout }) => clearAfterRemoteLogout())
      // Offline, say: the next logged-out page tries again.
      .catch(() => {});
  }, []);
  return null;
}
