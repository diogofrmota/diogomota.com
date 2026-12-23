"use server";

import { APIError } from "better-auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { takenBy } from "@/lib/accounts";
import {
  emailError,
  formPassword,
  nameError,
  normalizeEmail,
  normalizeName,
  normalizeUsername,
  passwordError,
  usernameError,
} from "@/lib/account-rules";
import type { FormState } from "@/lib/form-state";
import { safeNextPath } from "@/lib/next-path";
import { grantSessionTransition } from "@/lib/session-transition";
import { clientNetwork, signUpLimit, signUpTryLimit } from "@/lib/rate-limit";

// Signs up and logs straight in. A link to confirm the email is sent at the same
// time (auth.ts). A username or an email that is taken says so on its field: that
// tells whoever asks who has an account, which signUpTryLimit keeps slow.
export async function signUp(_previous: FormState, formData: FormData): Promise<FormState> {
  const name = normalizeName(formData.get("name"));
  const username = normalizeUsername(formData.get("username"));
  const email = normalizeEmail(formData.get("email"));
  const password = formPassword(formData.get("password"));
  const values = { name, username, email };

  const fieldErrors = {
    name: nameError(name) ?? undefined,
    username: usernameError(username) ?? undefined,
    email: emailError(email) ?? undefined,
    password: passwordError(password) ?? undefined,
  };
  if (Object.values(fieldErrors).some(Boolean)) return { fieldErrors, values };

  // Before hashing, which is the slow part.
  const requestHeaders = await headers();
  const network = clientNetwork(requestHeaders);
  const tooMany = { error: "Too many sign-ups from your network. Try again in an hour.", values };
  if (!signUpTryLimit(network)) return tooMany;
  const taken = await takenBy(username, email);
  if (taken.username || taken.email) {
    return {
      fieldErrors: {
        username: taken.username ? "That username is taken. Try another one." : undefined,
        email: taken.email ? "An account already uses that email. Log in, or reset its password." : undefined,
      },
      values,
    };
  }
  if (!signUpLimit(network)) return tooMany;

  try {
    await auth.api.signUpEmail({
      body: { name, username, email, password, callbackURL: "/account?email=confirmed" },
      headers: requestHeaders,
    });
  } catch (error) {
    if (!(error instanceof APIError)) throw error;
    // Such as when someone else took the username just now: trying again says which it is.
    return { error: "Couldn't sign up. Try again.", values };
  }
  redirect(await grantSessionTransition(safeNextPath(formData.get("next")) ?? "/"));
}
