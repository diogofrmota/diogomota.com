"use client";
import { QueryProvider } from "@/components/common/QueryProvider";
import type { Theme } from "@/lib/themes";
import { LibraryProvider, setupShows } from "./library";

/**
 * Shows' data (the query client and the library), around both of Trackers'
 * tabs that are Shows, Movies (/movies) and TV Shows (/shows): their layout
 * keeps it while one tab goes to the other, so nothing loads again.
 */
export function ShowsData({
  userId,
  version,
  theme,
  children,
}: {
  userId: string;
  version: string;
  theme: Theme;
  children: React.ReactNode;
}) {
  return (
    <QueryProvider app="shows" userId={userId} version={version} setup={setupShows} theme={theme}>
      <LibraryProvider>{children}</LibraryProvider>
    </QueryProvider>
  );
}
