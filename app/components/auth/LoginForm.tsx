"use client";

import { logIn } from "@/app/login/actions";
import { Field, FormMessage, SubmitButton } from "@/components/site/Form";
import formStyles from "@/components/site/Form.module.css";
import { useFormAction } from "@/hooks/useFormAction";

export function LoginForm({ next }: { next: string | null }) {
  const [state, action, pending] = useFormAction(logIn);

  return (
    <form action={action} noValidate className={formStyles.form}>
      {next && <input type="hidden" name="next" value={next} />}
      <Field
        label="Username or email"
        name="login"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        required
        defaultValue={state.values?.login}
      />
      <Field label="Password" name="password" type="password" autoComplete="current-password" required />
      {/* On (as it starts): logged in for 30 days. Off: until the browser closes, at most a day. */}
      <label className={formStyles.check}>
        <input type="checkbox" name="remember" defaultChecked={state.values?.remember !== "no"} />
        Remember me
      </label>
      <FormMessage error={state.error} />
      <SubmitButton label="Log in" pending={pending} wide />
    </form>
  );
}
