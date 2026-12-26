import Link from "next/link";
import type { ReactNode } from "react";
import { AppFrame } from "@/components/common/AppShell";
import { UsersIcon } from "@/components/common/icons";
import { LoggedOut } from "@/components/common/LoggedOut";
import { Card } from "@/components/common/parts";
import ui from "@/components/common/ui.module.css";
import { MemberCircle } from "@/components/planner/parts/MemberCircle";
import type { InvitePreview } from "@/lib/group-types";
import { defaultTheme } from "@/lib/themes";
import type { User } from "@/lib/users";
import styles from "./InvitePage.module.css";

/**
 * An invite's page, as a card in the middle of the page: whoever sent it, large, in
 * their color in the group (`from`), what it is, and its one button (`children`). In
 * the theme of whoever opens it, or the default one logged out.
 */
export function InvitePage({
  user,
  from,
  title,
  line,
  children,
  after,
}: {
  user: User | null;
  from: InvitePreview["from"] | undefined;
  title: string;
  line: ReactNode;
  children?: ReactNode;
  /** A quiet line under the card. */
  after?: ReactNode;
}) {
  return (
    <AppFrame
      theme={user?.themePreference ?? defaultTheme}
      username={user?.username ?? null}
      name={user?.name}
      avatarUrl={user?.avatarUrl}
    >
      {!user && <LoggedOut />}
      <div className={styles.page}>
        <Card className={styles.card} aria-labelledby="invite-heading">
          {from ? (
            <MemberCircle
              size="xl"
              // Without their picture: anyone with the link can open this page.
              member={{ ...from, id: "", role: "member", avatarUrl: null, color: from.color ?? "#8a8a8a" }}
            />
          ) : (
            <span className={styles.nobody} aria-hidden="true">
              <UsersIcon />
            </span>
          )}
          <h1 id="invite-heading">{title}</h1>
          <p className={ui.muted}>{line}</p>
          {children}
        </Card>
        {after && <p className={styles.after}>{after}</p>}
      </div>
    </AppFrame>
  );
}

/** The page's one button, when it goes somewhere. Never fetched ahead: opening Planner on a group is what the link does. */
export function MainLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} prefetch={false} className={`${ui.button} ${ui.primary} ${ui.go} ${styles.main}`}>
      {children}
    </Link>
  );
}
