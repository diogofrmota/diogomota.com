"use server";

import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { getSession } from "@/auth";
import type { FormState } from "@/lib/form-state";
import { HttpError } from "@/lib/http";
import { homeWithNext } from "@/lib/next-path";
import { groupJoinLimit } from "@/lib/rate-limit";
import { joinInput } from "@/lib/schemas";
import { joinGroup } from "@/lib/groups";

/**
 * Joins the group of an invite link's code, then opens Planner, on Calendar
 * (/calendar), with its apps as tabs. In place of the invite's page, which works only once:
 * Back doesn't land on it.
 */
export async function joinWithLink(_previous: FormState, formData: FormData): Promise<FormState> {
  const parsed = joinInput.safeParse({ code: formData.get("code"), bring: formData.get("bring") === "on" });
  if (!parsed.success) return { error: "This invite link isn't right. Ask for a new one." };
  const session = await getSession();
  if (!session) redirect(homeWithNext(`/join/${parsed.data.code}`));
  if (!groupJoinLimit(session.user.id)) return { error: "Too many attempts. Try again in 15 minutes." };
  try {
    await joinGroup(session.user.id, parsed.data.code, { bring: parsed.data.bring });
  } catch (error) {
    if (error instanceof HttpError) return { error: error.message };
    throw error;
  }
  revalidatePath("/");
  revalidatePath("/calendar");
  redirect("/calendar", RedirectType.replace);
}
