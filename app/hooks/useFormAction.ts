"use client";

import { unstable_isUnrecognizedActionError, unstable_rethrow } from "next/navigation";
import { useActionState } from "react";
import type { FormState } from "@/lib/form-state";

type FormAction = (previous: FormState, formData: FormData) => Promise<FormState>;

/** What was typed, to put back in the form: never a password, nor what Next.js or a file input adds. */
export function typedValues(formData: FormData): Record<string, string> {
  return Object.fromEntries(
    [...formData.entries()].filter(
      (entry): entry is [string, string] =>
        typeof entry[1] === "string" && !/password/i.test(entry[0]) && !entry[0].startsWith("$"),
    ),
  );
}

/**
 * useActionState for a site form's server action, which may not get there: the
 * connection is gone, a deploy is restarting the app, or the page is from before
 * one that changed the action. Without this the error page takes the form's
 * place, and what was typed goes with it; with it, the form says so and keeps it.
 */
export function useFormAction(action: FormAction) {
  return useActionState<FormState, FormData>(async (previous, formData) => {
    try {
      return await action(previous, formData);
    } catch (error) {
      // A redirect (logged in, say) comes as an error too.
      unstable_rethrow(error);
      return {
        error: unstable_isUnrecognizedActionError(error)
          ? "The site was updated since you opened this page. Copy what you typed, load the page again and send it."
          : "Couldn't reach the site, so this wasn't sent. Try again in a moment.",
        values: typedValues(formData),
      };
    }
  }, {});
}
