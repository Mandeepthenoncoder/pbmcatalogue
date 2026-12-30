"use client";

import { useState } from "react";
import { must, useApp } from "@/components/app";
import { Icon, PIECE_ICONS, SHELF_ICONS } from "@/components/icon";
import { backend } from "@/lib/backend";
import type { Kind } from "@/lib/types";

const TABS: ["vendor" | Kind, string][] = [["piece", "Pieces"], ["shelf", "Designs"], ["colour", "Colours"], ["shape", "Shapes"], ["pearl", "Saltwater pearls"], ["vendor", "Vendors"]];

/** Every word and picture the catalogers see. */
export default function Lists() {
  const { me, options, vendors, reload, problem } = useApp();
  const [tab, setTab] = useState<"vendor" | Kind>("piece");
  const [icon, setIcon] = useState<string | null>(null);
  const [note, setNote] = useState("");
  if (me.role !== "admin") return null;

  const run = async (work: () => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>) => {
    setNote("");
    const answer = await work();
    if (answer.error?.code === "WRITE_CONFLICT") { setNote("That name or those letters are already used."); return false; }
    try { must(answer); await reload(); return true; } catch (error) { problem(error); return false; }
  };
  const icons = tab === "piece" ? PIECE_ICONS : tab === "shelf" ? SHELF_ICONS : null;

  return (
    <main className="wide">
      <h1>Lists</h1>
      <div className="scroller">{TABS.map(([k, name]) => <button key={k} className="chip" aria-pressed={tab === k} onClick={() => { setTab(k); setIcon(null); setNote(""); }}>{name}</button>)}</div>
      {tab === "shelf" && <p className="soft">New designs are numbered by the app: Butterfly 1, Butterfly 2. The letters start the QR code.</p>}

      <form className="adder" key={tab} onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget, get = (k: string) => String(new FormData(form).get(k) ?? "").trim() || null;
        const ok = await run(() => tab === "vendor"
          ? backend().from("vendors").insert({ code: get("code")!.toUpperCase(), name: get("name") })
          : backend().from("options").insert({
              kind: tab, label_en: get("en"), label_hi: get("hi"), label_te: get("te"),
              ...(icons ? { icon: icon ?? "other" } : {}), ...(tab === "colour" ? { hex: get("hex") } : {}), ...(tab === "shelf" ? { prefix: get("prefix")!.toUpperCase() } : {}),
            }));
        if (ok) { form.reset(); setIcon(null); }
      }}>
        {tab === "vendor" ? (
          <><label>Short name<input name="code" required maxLength={6} pattern="[A-Za-z0-9]{1,6}" placeholder="HM" /></label><label>Full name<input name="name" required maxLength={120} /></label></>
        ) : (
          <>
            <label>English<input name="en" required maxLength={60} /></label>
            <label>Hindi<input name="hi" maxLength={60} lang="hi" /></label>
            <label>Telugu<input name="te" maxLength={60} lang="te" /></label>
            {tab === "colour" && <label>Colour<input name="hex" type="color" defaultValue="#f3c3a5" /></label>}
            {tab === "shelf" && <label>Code letters<input name="prefix" required maxLength={3} pattern="[A-Za-z]{1,3}" placeholder="B" /></label>}
          </>
        )}
        {icons && <div className="tiles icons" role="group" aria-label="Picture">{icons.map((n) => <button key={n} type="button" className="tile" aria-label={n} aria-pressed={(icon ?? "other") === n} onClick={() => setIcon(n)}><Icon name={n} size={34} /></button>)}</div>}
        <button className="solid">Add</button>
        {note && <p className="bad" role="alert">{note}</p>}
      </form>

      <ul className="list">
        {tab === "vendor"
          ? vendors.map((v) => <li key={v.id} className={v.active ? "" : "off"}><b className="tagcode">{v.code}</b><span className="grow">{v.name}</span><button onClick={() => run(() => backend().from("vendors").update({ active: !v.active }).eq("id", v.id))}>{v.active ? "Hide" : "Show"}</button></li>)
          : options.filter((o) => o.kind === tab).map((o) => (
            <li key={o.id} className={o.active ? "" : "off"}>
              {o.hex ? <span className="pearl" style={{ "--c": o.hex } as React.CSSProperties} /> : o.icon ? <Icon name={o.icon} size={36} /> : null}
              <span className="grow"><b>{o.label_en}</b><span className="soft">{[o.label_hi, o.label_te].filter(Boolean).join(" · ")}</span></span>
              {o.prefix && <b className="tagcode">{o.prefix}</b>}
              <button onClick={() => run(() => backend().from("options").update({ active: !o.active }).eq("id", o.id))}>{o.active ? "Hide" : "Show"}</button>
            </li>
          ))}
      </ul>
    </main>
  );
}
