"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { AppFrame } from "@/components/common/AppShell";
import { ChevronRightIcon, LockIcon, SettingsIcon } from "@/components/common/icons";
import { LinkPending } from "@/components/common/LinkPending";
import { OfflineSupport } from "@/components/common/OfflineSupport";
import ui from "@/components/common/ui.module.css";
import type { GridApp } from "@/components/site/AppGrid";
import type { Theme } from "@/lib/themes";
import { CouplesWelcome } from "./CouplesWelcome";
import styles from "./SharedHome.module.css";

/**
 * Shared (/shared): the group's three apps, Calendar, Tasks and Recipes, as
 * blocks, each its icon, name, what it is and what is waiting in it, going
 * into the app; over them, who sees them (a lock: only the group's two
 * people) and the way to the group's settings. Before there is a group,
 * creating or joining one; once in one, the page loads again with the blocks.
 */
export function SharedHome({
  user,
  theme,
  inGroup,
  blocks,
}: {
  user: { username: string; name: string | null; avatarUrl: string | null };
  theme: Theme;
  inGroup: boolean;
  blocks: readonly GridApp[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <>
      <OfflineSupport />
      <AppFrame
        theme={theme}
        username={user.username}
        name={user.name}
        avatarUrl={user.avatarUrl}
        inApp
        appName="Shared"
      >
        {inGroup ? (
          <section className={styles.page} aria-labelledby="shared-title">
            <h1 id="shared-title" className={ui.srOnly}>
              Shared
            </h1>
            <div className={styles.header}>
              <p className={styles.note}>
                <LockIcon />
                Private group: only you and your partner.
              </p>
              <Link href="/couples" className={`${ui.button} ${styles.settings}`}>
                <LinkPending icon={<SettingsIcon />} />
                Group settings
              </Link>
            </div>
            <ul className={styles.blocks}>
              {blocks.map(({ app, href, badge, badgeLabel }, i) => (
                <li key={app.href} style={{ "--i": i } as React.CSSProperties}>
                  <Link href={href} className={styles.block}>
                    <Image unoptimized src={app.logo} alt="" width={56} height={56} className={styles.logo} />
                    <span className={styles.text}>
                      <span className={styles.name}>{app.name}</span>
                      <span className={styles.description}>{app.description}</span>
                      {badge > 0 && <span className={styles.count}>{badgeLabel}</span>}
                    </span>
                    <span className={styles.chevron} aria-hidden="true">
                      <LinkPending icon={<ChevronRightIcon />} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <CouplesWelcome onJoined={() => startTransition(() => router.refresh())} busy={pending} />
        )}
      </AppFrame>
    </>
  );
}
