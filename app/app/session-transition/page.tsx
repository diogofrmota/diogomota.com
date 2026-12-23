import type { Metadata } from "next";
import { SessionTransition } from "@/components/account/SessionTransition";
import { appViewport } from "@/lib/apps";
import { safeNextPath } from "@/lib/next-path";
import { sessionTransition } from "@/lib/session-transition";
import { notFound } from "next/navigation";

export const metadata: Metadata = { title: "one moment", robots: { index: false } };

export const viewport = appViewport;

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const transition = await sessionTransition(params.key);
  if (!transition) notFound();
  return <SessionTransition destination={safeNextPath(params.next) ?? "/"} forget={transition.forget} />;
}
