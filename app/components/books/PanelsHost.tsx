"use client";
import { QueryProvider } from "@/components/common/QueryProvider";
import type { Theme } from "@/lib/themes";
import { setupBooks, ShelvesProvider } from "./books-data";
import { BooksPanels } from "./Panels";

/** Books' panels with its data, for a page that isn't Books: Shows' profile, a friend's (components/social/ProfilePanels). */
export default function BooksPanelsHost({
  children,
  ...props
}: {
  userId: string;
  version: string;
  theme: Theme;
  /** A panel of the page's own that needs Books' data. */
  children?: React.ReactNode;
}) {
  return (
    <QueryProvider app="books" setup={setupBooks} {...props}>
      <ShelvesProvider>
        <BooksPanels />
        {children}
      </ShelvesProvider>
    </QueryProvider>
  );
}
