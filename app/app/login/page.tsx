import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/auth";
import { AuthPage } from "@/components/auth/AuthPage";
import { LoginForm } from "@/components/auth/LoginForm";
import { appAt, appViewport } from "@/lib/apps";
import { emailLinkResult } from "@/lib/email-link";
import { authHref, safeNextPath } from "@/lib/next-path";

export const metadata: Metadata = { title: "login", robots: { index: false } };

export const viewport = appViewport;

// Why they are here, when something sent them: a password reset, an emailed link
// opened logged out (proxy.ts), or a session that ended (QueryProvider).
function reason(params: Record<string, string | string[] | undefined>): string | undefined {
  if (params.password === "changed") return "Your password was changed. Log in with the new one.";
  if (params.ended !== undefined)
    return "You've been logged out on this device. Log in to go on: changes that weren't saved yet are kept for you.";
  const link = emailLinkResult(params);
  if (link === "changed") return "Your email is changed. Log in with the new one, or with your username.";
  if (link === "confirmed") return "Your email is confirmed. Log in to go on.";
  if (link === "failed") return "That link has expired or was already used. Log in to send yourself a new one.";
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = safeNextPath(params.next);
  if (await getSession()) redirect(next ?? "/");
  // Sent from an app (its login prompt on home): the title says which.
  const app = appAt(next);

  return (
    <AuthPage
      title={app ? `Log in to open ${app.name}` : "Log in"}
      intro={reason(params)}
      form={<LoginForm next={next} />}
    >
      <p>
        No account yet? <Link href={authHref("/signup", next)}>Sign up</Link>
      </p>
      <p>
        <Link href="/forgot-password">Forgot password?</Link>
      </p>
    </AuthPage>
  );
}
