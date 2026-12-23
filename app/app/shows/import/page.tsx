import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/auth";
import { AppFrame } from "@/components/common/AppShell";
import { ImportTitles } from "@/components/social/ImportTitles";
import { appViewport } from "@/lib/apps";
import { findUserById } from "@/lib/users";

export const metadata: Metadata = { title: "Trackers: import", robots: { index: false, follow: false } };
export const viewport = appViewport;

// Bringing a library from Letterboxd or TV Time, from Profile (components/social/ImportTitles).
export default async function ImportPage() {
  const { id } = await requireUser("/shows/import");
  const user = await findUserById(id);
  if (!user) notFound();
  return (
    <AppFrame
      theme={user.themePreference}
      username={user.username}
      name={user.name}
      avatarUrl={user.avatarUrl}
      appName="Trackers"
      back={{ label: "Profile", href: "/shows/profile" }}
    >
      <ImportTitles />
    </AppFrame>
  );
}
