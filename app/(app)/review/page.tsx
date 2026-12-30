"use client";

import { useCallback, useEffect, useState } from "react";
import { must, useApp } from "@/components/app";
import { Icon } from "@/components/icon";
import { CardNumber, FactPicker, factsReady, Grams, Photo, Stepper } from "@/components/parts";
import { backend } from "@/lib/backend";
import { sizeText } from "@/lib/size";
import { gramsOf } from "@/lib/tag";
import type { Bag, Entry, Facts, Item } from "@/lib/types";

type Waiting = Entry & { bag: Bag; item: Item; by: string };

/**
 * One waiting piece at a time, oldest first. No list and no look-alikes, on purpose: the owner
 * found both confusing. Add already asks "Do we have this?". After each answer the next piece
 * opens by itself, and Skip puts one aside until the end.
 */
export default function Review() {
  const { t, me, problem } = useApp();
  const [list, setList] = useState<Waiting[] | null>(null);
  const [total, setTotal] = useState(0);
  const [skipped, setSkipped] = useState<number[]>([]);
  const [last, setLast] = useState("");

  const load = useCallback(async () => {
    try {
      const answer = await backend().from("entries").select("*, bag:bags(*)", { count: "exact" }).eq("status", "waiting").order("created_at").limit(50);
      const rows = must(answer) as unknown as Waiting[];
      const items = rows.length ? must(await backend().from("catalogue").select("*").in("id", rows.map((r) => r.type_id))) as Item[] : [];
      const people = rows.length ? must(await backend().from("staff").select("user_id, name").in("user_id", rows.map((r) => r.created_by))) as { user_id: string; name: string }[] : [];
      setTotal(answer.count ?? rows.length);
      setList(rows.map((r) => ({ ...r, item: items.find((i) => i.id === r.type_id)!, by: people.find((x) => x.user_id === r.created_by)?.name ?? "" })).filter((r) => r.item));
    } catch (error) { problem(error); setList((old) => old ?? []); }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- problem only changes when the lists reload
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the network answers
  useEffect(() => { void load(); }, [load]);

  if (me.role === "cataloger" || !list) return null;
  const open = list.filter((r) => !skipped.includes(r.id));
  const entry = open[0] ?? list[0];
  if (!entry) return <main className="centre"><Icon name="tick" size={64} /><h1>{t("nothingWaiting")}</h1>{last && <p className="soft">{last}</p>}</main>;
  const skip = () => { setLast(""); setSkipped(open.length > 1 ? [...skipped, entry.id] : []); window.scrollTo(0, 0); };
  return (
    <main className="review">
      <div className="row between">
        <h1>{total} {t("leftToCheck")}</h1>
        {list.length > 1 && <button onClick={skip}>{t("skip")}</button>}
      </div>
      {last && <p className="last" role="status"><Icon name="tick" size={20} />{last}</p>}
      <One key={`${entry.id}-${entry.type_id}-${entry.qty}-${entry.item_no}`} entry={entry} reload={load} onDone={(text) => { setLast(text); window.scrollTo(0, 0); }} />
    </main>
  );
}

function One({ entry, reload, onDone }: { entry: Waiting; reload: () => Promise<void>; onDone: (text: string) => void }) {
  const { t, label, options, vendors, problem } = useApp();
  const { item } = entry;
  const vendor = vendors.find((v) => v.id === entry.bag.vendor_id);
  const name = `${label(item.shelf_id)} ${item.number}`;
  const own: Facts = { piece: item.piece_id, shelf: item.shelf_id, pearl: item.pearl_id, colour: item.colour_id, shape: item.shape_id, size: Number(item.size_mm), sizeTo: item.size_to == null ? null : Number(item.size_to) };
  const [fixing, setFixing] = useState(false);
  const [facts, setFacts] = useState(own);
  const [qty, setQty] = useState(entry.qty);
  const [itemNo, setItemNo] = useState(entry.item_no ?? "");
  const [malaNo, setMalaNo] = useState(entry.tag_no ?? "");
  const [grams, setGrams] = useState((entry.grams ?? []).map((g) => String(Number(g))));
  const [busy, setBusy] = useState(false);

  const weighed = (f: Facts) => !!options.find((o) => o.id === f.piece)?.weighed;
  const code = itemNo.replace(/[^A-Za-z0-9]+$/, "");
  const call = async (rpc: string, args: Record<string, unknown> = {}) => must(await backend().rpc(rpc, { p_entry: entry.id, ...args }));
  const saveFix = (f: Facts) => call("fix_entry", {
    p_qty: Math.max(1, qty), p_pearl: item.water === "salt" ? f.pearl : null, p_colour: f.colour, p_shape: f.shape, p_size: f.size, p_size_to: f.sizeTo,
    p_shelf: f.shelf, p_piece: f.piece, p_item_no: code || null,
    p_grams: weighed(f) ? gramsOf(grams, qty) : null, p_tag_no: (weighed(f) && malaNo.replace(/[^A-Za-z0-9]+$/, "")) || null,
  });
  const run = async (work: () => Promise<unknown>, done = "") => {
    setBusy(true);
    try { await work(); onDone(done); } catch (error) { problem(error); }
    await reload();
    setBusy(false);
  };

  const same = entry.kind === "same";
  const words = [entry.grams?.map((g) => `${Number(g)} g`).join(", ") ?? "", entry.tag_no ? `No. ${entry.tag_no}` : "", label(item.piece_id), t(item.water), label(item.pearl_id), label(item.colour_id), label(item.shape_id), sizeText(item.size_mm, item.size_to), `${entry.qty} ${t(entry.qty === 1 ? "onePiece" : "pieces")}`].filter(Boolean);

  return (
    <section className="one">
      <Photo id={entry.photo_id} alt="" full />
      <div className="stack">
        <div><h2>{name}, {label(item.colour_id)}</h2><p className="soft">{item.code}{same && item.live ? ` · ${item.stock} ${t("inStock")}` : ""}</p></div>
        <div className="from">
          <p><b>{vendor?.code}</b>{vendor?.name}</p>
          <p className="soft">{t("addedBy")} {entry.by}, {new Date(entry.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</p>
        </div>
        {fixing ? (
          <>
            <Stepper value={qty} onChange={setQty} name={t("howMany")} />
            <CardNumber value={itemNo} onChange={setItemNo} />
            {weighed(facts) && qty > 0 && <><Grams qty={qty} value={grams} onChange={setGrams} /><CardNumber value={malaNo} onChange={setMalaNo} label={t("tagNumber")} /></>}
            <FactPicker facts={facts} water={item.water} set={setFacts} />
            <div className="actions">
              <button onClick={() => { setFixing(false); setFacts(own); setQty(entry.qty); setItemNo(entry.item_no ?? ""); setMalaNo(entry.tag_no ?? ""); setGrams((entry.grams ?? []).map((g) => String(Number(g)))); }}>{t("back")}</button>
              <button className="danger" disabled={busy} onClick={() => run(() => call("reject_entry"), `${name}: ${t("rejected")}`)}>{t("notOurs")}</button>
              <button className="solid" disabled={busy || qty < 1 || !factsReady(facts, item.water, true) || (weighed(facts) && !gramsOf(grams, qty))} onClick={() => run(() => saveFix(facts))}>{t("save")}</button>
            </div>
          </>
        ) : (
          <>
            <CardNumber value={itemNo} onChange={setItemNo} />
            <button className="words" onClick={() => setFixing(true)} aria-label={`${t("fix")}: ${words.join(", ")}`}>{words.map((w) => <span key={w} className="chip">{w}</span>)}</button>
            <div className="actions">
              <button disabled={busy} onClick={() => setFixing(true)}>{t("fix")}</button>
              <button className="solid" disabled={busy} onClick={() => run(async () => { if (code !== (entry.item_no ?? "")) await saveFix(own); await call("approve_entry"); }, `${name}: ${t("addedToStock")}`)}><Icon name="tick" size={22} />{t("okAdd")}</button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
