import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/auth";
import { AccountSettings } from "@/components/account/AccountSettings";
import { AppFrame } from "@/components/common/AppShell";
import ui from "@/components/common/ui.module.css";
import { accountPopups } from "@/lib/account-popups";
import { appViewport } from "@/lib/apps";
import { emailLinkResult } from "@/lib/email-link";
import { findUserById } from "@/lib/users";
import styles from "./page.module.css";

export const metadata: Metadata = { title: "account", robots: { index: false } };

export const viewport = appViewport;

// Account settings, opened from Account settings on / and the user's picture
// in the top bar of the apps and the pages around them. In the apps' frame and
// the user's theme, which is set here (and only here), with that top bar less
// Account: only ‹ Home, the way back. The title, then the settings, each
// opening a popup (AccountSettings), Log out, and the user's data.
export default async function AccountPage({ searchParams }: PageProps<"/account">) {
  const { id } = await requireUser("/account");
  const params = await searchParams;
  // What an emailed link did, when it comes back here (auth.ts, app/account/actions.ts).
  const message = {
    changed: "Your email is changed.",
    confirmed: "Your email is confirmed.",
    failed: "That link has expired or was already used. Send yourself a new one.",
    none: undefined,
  }[emailLinkResult(params) ?? "none"];
  const popup = [params.p].flat().find((panel) => accountPopups.some((name) => name === panel));
  const user = await findUserById(id);
  if (!user) notFound();

  return (
    <AppFrame
      theme={user.themePreference}
      username={user.username}
      name={user.name}
      avatarUrl={user.avatarUrl}
      current="account"
    >
      <div className={`${ui.view} ${styles.page}`}>
        <h1 className={`${ui.heading} ${styles.title}`}>Account</h1>
        <AccountSettings user={user} message={message} popup={popup} />
      </div>
    </AppFrame>
  );
}
