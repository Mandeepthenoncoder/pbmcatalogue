"use client";

import { useCallback, useEffect, useState } from "react";
import { must, useApp } from "@/components/app";
import { backend } from "@/lib/backend";
import { call, json } from "@/lib/photo";

type Key = { id: number; name: string; hint: string; created_at: string; last_used_at: string | null; revoked_at: string | null };

export default function Billing() {
  const { me, problem } = useApp();
  const [keys, setKeys] = useState<Key[]>([]);
  const [fresh, setFresh] = useState<string | null>(null);
  const [site, setSite] = useState("");
  const load = useCallback(async () => {
    try { setKeys(must(await backend().from("billing_keys").select("id, name, hint, created_at, last_used_at, revoked_at").order("id")) as Key[]); } catch (error) { problem(error); }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- problem only changes when the lists reload
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- browser address and network answers
  useEffect(() => { setSite(location.origin); void load(); }, [load]);
  if (me.role !== "admin") return null;

  return (
    <main className="wide">
      <h1>Billing connection</h1>
      <p>The billing software scans a tag, asks this catalogue what it is, and reports each sale so stock goes down by itself. Give the person who looks after the billing software a key and the instructions below.</p>
      <form className="adder" onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        try { setFresh((await call<{ key: string }>("/api/billing/keys", json("POST", Object.fromEntries(new FormData(form))))).key); form.reset(); await load(); } catch (error) { problem(error); }
      }}><label>Name of the billing software<input name="name" required maxLength={60} /></label><button className="solid">Make a key</button></form>
      {fresh && <div className="fresh" role="status"><p><b>Copy this key now.</b> It is not shown again.</p><code>{fresh}</code><button onClick={() => navigator.clipboard.writeText(fresh)}>Copy</button></div>}
      <ul className="list">{keys.map((k) => (
        <li key={k.id} className={k.revoked_at ? "off" : ""}><span className="grow"><b>{k.name}</b><span className="soft">ends in {k.hint}, {k.revoked_at ? "turned off" : k.last_used_at ? `last used ${new Date(k.last_used_at).toLocaleString("en-IN")}` : "not used yet"}</span></span>
          {!k.revoked_at && <button onClick={async () => { try { await call("/api/billing/keys", json("DELETE", { id: k.id })); await load(); } catch (error) { problem(error); } }}>Turn off</button>}</li>
      ))}</ul>
      <h2>Instructions for the billing software</h2>
      <p>Send the key with every request, as <code>Authorization: Bearer KEY</code>. The QR on a tag holds our code and, after a space, the code from the card: <code>B3-A 250/350</code>. A mala also has its grams and number: <code>NA1-A 250/350 45.2g No12</code>. Send the part before the space. A graded mala has <code>size_to_mm</code> as its largest pearl.</p>
      <h3>What is this tag?</h3>
      <pre>{`GET ${site}/api/billing/items/B3-A\n\n{ "code": "B3-A", "name": "Butterfly 3", "piece": "Earrings",\n  "colour": "White", "size_mm": 6, "item_no": "250/350", "stock": 13, "approved": true, ... }`}</pre>
      <h3>A piece was sold, or came back</h3>
      <pre>{`POST ${site}/api/billing/moves\n{ "code": "B3-A", "qty": 1, "bill_no": "INV-1042", "reason": "sale" }\n\n{ "code": "B3-A", "stock": 12, "repeated": false }`}</pre>
      <p>Use <code>&quot;reason&quot;: &quot;return&quot;</code> when a piece comes back. Sending the same bill number, code and reason twice counts once. Send one line for each code on a bill, with the total quantity.</p>
    </main>
  );
}
