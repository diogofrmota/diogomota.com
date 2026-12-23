"use client";

import { useState } from "react";
import { signUp } from "@/app/signup/actions";
import { Field, FormMessage, SubmitButton } from "@/components/site/Form";
import formStyles from "@/components/site/Form.module.css";
import { useFormAction } from "@/hooks/useFormAction";
import {
  EMAIL_MAX,
  NAME_MAX,
  PASSWORD_MIN,
  passwordHint,
  USERNAME_MAX,
  USERNAME_MIN,
  usernameHint,
} from "@/lib/account-rules";

// The constraint attributes are there for password managers and assistive
// tech; noValidate leaves checking to the server, which explains what's wrong.
export function SignUpForm({ next }: { next: string | null }) {
  const [state, action, pending] = useFormAction(signUp);
  const errors = state.fieldErrors ?? {};
  // Kept here, as the server never sends it back: a taken username doesn't mean typing it again.
  const [password, setPassword] = useState("");

  return (
    <form action={action} noValidate className={formStyles.form}>
      {next && <input type="hidden" name="next" value={next} />}
      <Field
        label="Name"
        name="name"
        error={errors.name}
        autoComplete="name"
        required
        maxLength={NAME_MAX}
        defaultValue={state.values?.name}
      />
      <Field
        label="Username"
        name="username"
        hint={usernameHint}
        error={errors.username}
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        required
        minLength={USERNAME_MIN}
        maxLength={USERNAME_MAX}
        defaultValue={state.values?.username}
      />
      <Field
        label="Email"
        name="email"
        type="email"
        error={errors.email}
        autoComplete="email"
        required
        maxLength={EMAIL_MAX}
        defaultValue={state.values?.email}
      />
      <Field
        label="Password"
        name="password"
        type="password"
        hint={passwordHint}
        error={errors.password}
        autoComplete="new-password"
        required
        minLength={PASSWORD_MIN}
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
      <FormMessage error={state.error} />
      <SubmitButton label="Sign up" pending={pending} wide />
    </form>
  );
}
