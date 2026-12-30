"use client";

import { useCallback, useEffect, useState } from "react";
import { LANGUAGES, must, useApp } from "@/components/app";
import { backend } from "@/lib/backend";
import { call, json } from "@/lib/photo";
import type { Me, Role } from "@/lib/types";

const ROLES: [Role, string][] = [["cataloger", "Cataloger: adds pieces"], ["approver", "Approver: checks and prices"], ["admin", "Admin: everything"]];
const SAY: Record<string, string> = {
  LOGIN_TAKEN: "That sign-in name is already used.", PASSWORD_TOO_SHORT: "The password needs at least 8 characters.",
  BAD_REQUEST: "Sign-in name: letters, numbers, dot or dash, no spaces.", NOT_YOURSELF: "You cannot remove your own admin access.",
};

export default function People() {
  const { me, problem } = useApp();
  const [people, setPeople] = useState<Me[]>([]);
  const [note, setNote] = useState("");
  const [resetting, setResetting] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { setPeople(must(await backend().from("staff").select("*").order("created_at")) as Me[]); } catch (error) { problem(error); }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- problem changes with the language only
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the network answers
  useEffect(() => { void load(); }, [load]);
  if (me.role !== "admin") return null;

  const send = async (method: string, body: unknown, done: string) => {
    setNote("");
    try { await call("/api/staff", json(method, body)); setNote(done); await load(); return true; }
    catch (error) { const code = (error as Error).message; if (SAY[code]) setNote(SAY[code]); else problem(error); return false; }
  };

  return (
    <main className="wide">
      <h1>People</h1>
      <form className="adder" onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        if (await send("POST", Object.fromEntries(new FormData(form)), "Added. Give them the sign-in name and password.")) form.reset();
      }}>
        <label>Name<input name="name" required maxLength={80} /></label>
        <label>Sign-in name<input name="login" required autoCapitalize="none" autoComplete="off" placeholder="ravi" /></label>
        <label>Password<input name="password" type="text" required minLength={8} autoComplete="off" /></label>
        <label>Job<select name="role">{ROLES.map(([r, text]) => <option key={r} value={r}>{text}</option>)}</select></label>
        <label>Language<select name="language" defaultValue="hi">{LANGUAGES.map(([l, text]) => <option key={l} value={l}>{text}</option>)}</select></label>
        <button className="solid">Add</button>
        {note && <p role="status">{note}</p>}
      </form>
      <ul className="list">
        {people.map((p) => (
          <li key={p.user_id} className={p.active ? "" : "off"}>
            <span className="grow"><b>{p.name}</b><span className="soft">{p.login}</span></span>
            {resetting === p.user_id ? (
              <form className="row" onSubmit={async (e) => { e.preventDefault(); if (await send("PATCH", { user_id: p.user_id, password: new FormData(e.currentTarget).get("password") }, `New password saved for ${p.name}.`)) setResetting(null); }}>
                <input name="password" aria-label={`New password for ${p.name}`} placeholder="New password" minLength={8} required autoComplete="off" /><button className="solid">Save</button>
              </form>
            ) : (
              <>
                <select aria-label={`Job of ${p.name}`} value={p.role} disabled={p.user_id === me.user_id} onChange={(e) => send("PATCH", { user_id: p.user_id, role: e.target.value }, "Saved.")}>{ROLES.map(([r, text]) => <option key={r} value={r}>{text.split(":")[0]}</option>)}</select>
                <button onClick={() => setResetting(p.user_id)}>New password</button>
                {p.user_id !== me.user_id && <button onClick={() => send("PATCH", { user_id: p.user_id, active: !p.active }, "Saved.")}>{p.active ? "Stop access" : "Allow again"}</button>}
              </>
            )}
          </li>
        ))}
      </ul>
    </main>
  );
}
