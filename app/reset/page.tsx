"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { backend } from "@/lib/backend";

/** For people who sign in with an email. Staff with a short sign-in name ask the admin for a new password. */
export default function Reset() {
  const [token, setToken] = useState<string | null>(null);
  const [done, setDone] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the emailed link
    setToken(new URLSearchParams(location.search).get("token"));
  }, []);

  async function submit(form: FormData) {
    setBusy(true);
    setProblem("");
    const { error } = token
      ? await backend().auth.resetPassword({ token, newPassword: String(form.get("password")) })
      : await backend().auth.requestPasswordReset({ email: String(form.get("email")).trim().toLowerCase(), redirectTo: `${location.origin}/reset` });
    setBusy(false);
    if (!error) return setDone(token ? "Password saved. You can sign in now." : "If that email has an account, a link is on its way. Check spam too.");
    setProblem(error.status === 0 ? "No internet. Try again." : error.code === "PASSWORD_TOO_SHORT" ? "Use at least 8 characters."
      : token ? "This link has expired or was already used. Ask for a new one." : "That did not work. Wait a minute and try again.");
  }

  return (
    <main className="login">
      <span className="big-pearl" aria-hidden="true" />
      <h1>{token ? "Choose a password" : "Set your password"}</h1>
      {done ? <p role="status">{done}</p> : (
        <form onSubmit={(e) => { e.preventDefault(); void submit(new FormData(e.currentTarget)); }}>
          {token
            ? <label>New password<input key="password" name="password" type="password" autoComplete="new-password" minLength={8} required /></label>
            : <label>Your email<input key="email" name="email" type="email" autoComplete="email" required /></label>}
          {problem && <p className="bad" role="alert">{problem}</p>}
          <button className="solid" disabled={busy}>{busy ? <span className="spin" /> : token ? "Save password" : "Email me a link"}</button>
        </form>
      )}
      <Link className="soft" href="/login">Back to sign in</Link>
    </main>
  );
}
