"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRightIcon, FlameIcon } from "@/components/common/icons";
import { LinkPending } from "@/components/common/LinkPending";
import ui from "@/components/common/ui.module.css";
import type { HomeStreak } from "@/lib/home-today";
import styles from "./HomeToday.module.css";
import { PlannerLink } from "./PlannerLink";

// What the cards of home's Today are made of (HomeToday.tsx, WatchNext.tsx).

/** A row: what it is, and what is said of it, all of it the link. */
export function Row({
  href,
  otherGroup = false,
  lead,
  title,
  children,
  control,
}: {
  href: string;
  /** In a group that isn't the one open. */
  otherGroup?: boolean;
  lead?: string;
  title: string;
  children?: ReactNode;
  /** In the place of the ›, and pressed by itself: a tick. */
  control?: ReactNode;
}) {
  const face = (
    <>
      {lead && <span className={styles.lead}>{lead}</span>}
      <span className={styles.text}>
        <span className={styles.title}>{title}</span>
        {children && <span className={styles.meta}>{children}</span>}
      </span>
    </>
  );
  return (
    <li className={control ? styles.withControl : undefined}>
      <PlannerLink href={href} otherGroup={otherGroup} className={styles.row}>
        {face}
        {!control && (otherGroup ? <ChevronRightIcon /> : <LinkPending icon={<ChevronRightIcon />} />)}
      </PlannerLink>
      {control}
    </li>
  );
}

export function Card({
  name,
  empty,
  children,
  more,
  aside,
}: {
  name: string;
  /** Said with nothing in it. */
  empty: string;
  children: ReactNode[];
  more?: { count: number; href: string; where: string };
  /** At the heading's end. */
  aside?: ReactNode;
}) {
  return (
    <section className={styles.card} aria-label={name}>
      <div className={styles.cardHead}>
        <h3>{name}</h3>
        {aside}
      </div>
      {children.length ? <ul>{children}</ul> : <p className={ui.muted}>{empty}</p>}
      {!!more?.count && (
        <Link href={more.href} className={styles.more}>
          {more.count} more in {more.where}
          <LinkPending icon={<ChevronRightIcon />} />
        </Link>
      )}
    </section>
  );
}

/** At a card's heading: the days in a row in its app, on to all of them. */
export function StreakLink({ href, streak }: { href: string; streak: HomeStreak }) {
  return (
    <Link
      href={href}
      className={styles.streak}
      data-on={streak.today || undefined}
      aria-label={`${streak.days}-day streak. ${streak.line}`}
    >
      <FlameIcon />
      {streak.days}-day streak
    </Link>
  );
}
