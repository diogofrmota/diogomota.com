"use client";
import type { QueryClient } from "@tanstack/react-query";
import { useCallback, useEffect } from "react";
import { QueryProvider } from "@/components/common/QueryProvider";
import { renewDevice } from "@/lib/push-client";
import type { Theme } from "@/lib/themes";
import { setupPlanner } from "./planner-data";
import { showGroup } from "./shown-group";

/** What QueryProvider keeps the views of a page of Planner under: they are one group's. */
export const plannerVersion = (version: string, groupId: string) => `${version}:${groupId}`;

/** Tells the server this device still wants its notifications, once Planner is open. */
export function useDeviceRenewal() {
  useEffect(() => void renewDevice(), []);
}

/**
 * The data of a page of Planner, about one group: QueryProvider's app "shared" (the
 * name it was kept under in browsers before the app was renamed) for Calendar, Tasks,
 * the group's settings and the notifications alike, so what waits in this browser for
 * the connection is sent from any of them. The views kept are one group's (its id is
 * in their version); the changes waiting are kept whichever is shown, each with its group.
 */
export function PlannerData({
  userId,
  groupId,
  version,
  theme,
  children,
}: {
  userId: string;
  groupId: string;
  version: string;
  theme?: Theme;
  children: React.ReactNode;
}) {
  const setup = useCallback(
    (client: QueryClient) => {
      showGroup(groupId);
      setupPlanner(client);
    },
    [groupId],
  );
  useDeviceRenewal();
  return (
    <QueryProvider app="shared" userId={userId} version={plannerVersion(version, groupId)} setup={setup} theme={theme}>
      {children}
    </QueryProvider>
  );
}
