"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LANGUAGES } from "@/components/app";
import { backend } from "@/lib/backend";
import { loginToEmail } from "@/lib/login";
import type { Lang } from "@/lib/types";
import { isWord, say, type Word } from "@/lib/words";

export default function Login() {
  const router = useRouter();
  const [lang, setLang] = useState<Lang>("en");
  const [problem, setProblem] = useState<Word | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const code = new URLSearchParams(location.search).get("problem") ?? "";
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the address
    if (isWord(code)) setProblem(code);
  }, []);

  async function submit(form: FormData) {
    const email = loginToEmail(String(form.get("login")));
    if (!email) return setProblem("INVALID_EMAIL_OR_PASSWORD");
    setBusy(true);
    const { error } = await backend().auth.signIn.email({ email, password: String(form.get("password")) });
    setBusy(false);
    if (!error) return router.replace("/");
    setProblem(error.status === 0 ? "OFFLINE" : error.code === "BANNED_USER" ? "NOT_STAFF" : error.code === "INVALID_EMAIL_OR_PASSWORD" ? "INVALID_EMAIL_OR_PASSWORD" : "FAILED");
  }

  return (
    <main className="login">
      <span className="big-pearl" aria-hidden="true" />
      <h1>{say(lang, "brand")}</h1>
      <div className="row centre-row" role="group" aria-label="Language">
        {LANGUAGES.map(([code, name]) => <button key={code} className="chip" aria-pressed={lang === code} onClick={() => setLang(code)}>{name}</button>)}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); void submit(new FormData(e.currentTarget)); }}>
        <label>{say(lang, "loginName")}<input name="login" autoComplete="username" autoCapitalize="none" required /></label>
        <label>{say(lang, "password")}<input name="password" type="password" autoComplete="current-password" required /></label>
        {problem && <p className="bad" role="alert">{say(lang, problem)}</p>}
        <button className="solid" disabled={busy}>{busy ? <span className="spin" /> : say(lang, "signIn")}</button>
      </form>
      <Link className="soft" href="/reset">Admin: set or reset my password</Link>
    </main>
  );
}
