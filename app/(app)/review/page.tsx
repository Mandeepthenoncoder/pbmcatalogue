"use client";

import { useCallback, useEffect, useState } from "react";
import { must, useApp } from "@/components/app";
import { Icon } from "@/components/icon";
import { CardNumber, FactPicker, factsReady, Photo, Stepper } from "@/components/parts";
import { backend } from "@/lib/backend";
import { WORTH_SHOWING } from "@/lib/match";
import type { Bag, Entry, Facts, Item, Match } from "@/lib/types";

type Waiting = Entry & { bag: Bag; item: Item };

/**
 * One waiting piece at a time, oldest first, next to the closest old one. There is no list on
 * purpose: after each answer the next piece opens by itself, and Skip puts one aside until the end.
 */
export default function Review() {
  const { t, me, vendors, problem } = useApp();
  const [list, setList] = useState<Waiting[] | null>(null);
  const [total, setTotal] = useState(0);
  const [skipped, setSkipped] = useState<number[]>([]);
  const [last, setLast] = useState("");

  const load = useCallback(async () => {
    try {
      const answer = await backend().from("entries").select("*, bag:bags(*)", { count: "exact" }).eq("status", "waiting").order("created_at").limit(50);
      const rows = must(answer) as unknown as Waiting[];
      const items = rows.length ? must(await backend().from("catalogue").select("*").in("id", rows.map((r) => r.type_id))) as Item[] : [];
      setTotal(answer.count ?? rows.length);
      setList(rows.map((r) => ({ ...r, item: items.find((i) => i.id === r.type_id)! })).filter((r) => r.item));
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
        <div><h1>{total} {t("leftToCheck")}</h1><p className="soft">{t("from")} {vendors.find((v) => v.id === entry.bag.vendor_id)?.name}</p></div>
        {list.length > 1 && <button onClick={skip}>{t("skip")}</button>}
      </div>
      {last && <p className="last" role="status"><Icon name="tick" size={20} />{last}</p>}
      <One key={`${entry.id}-${entry.type_id}-${entry.qty}-${entry.item_no}`} entry={entry} reload={load} onDone={(text) => { setLast(text); window.scrollTo(0, 0); }} />
    </main>
  );
}

function One({ entry, reload, onDone }: { entry: Waiting; reload: () => Promise<void>; onDone: (text: string) => void }) {
  const { t, label, problem } = useApp();
  const { item } = entry;
  const name = (i: Item) => `${label(i.shelf_id)} ${i.number}`;
  const own: Facts = { piece: item.piece_id, shelf: item.shelf_id, pearl: item.pearl_id, colour: item.colour_id, shape: item.shape_id, size: Number(item.size_mm) };
  const [near, setNear] = useState<Match[] | null>(null);
  const [shown, setShown] = useState(0);
  const [price, setPrice] = useState(item.price == null ? "" : String(Number(item.price)));
  const [fixing, setFixing] = useState(false);
  const [facts, setFacts] = useState(own);
  const [qty, setQty] = useState(entry.qty);
  const [itemNo, setItemNo] = useState(entry.item_no ?? "");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const rows = (must(await backend().rpc("match_entry", { p_entry: entry.id, p_limit: 3 })) as Match[]).filter((m) => m.likeness >= WORTH_SHOWING);
        const items = rows.length ? must(await backend().from("catalogue").select("*").in("id", rows.map((r) => r.type_id))) as Item[] : [];
        if (live) setNear(rows.map((r) => ({ ...r, item: items.find((i) => i.id === r.type_id)! })).filter((r) => r.item));
      } catch (error) { if (live) { setNear([]); problem(error); } }
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one search for each entry
  }, [entry.id]);

  const run = async (work: () => PromiseLike<{ data: unknown; error: { message: string } | null }>, done = "") => {
    setBusy(true);
    try { must(await work()); onDone(done); } catch (error) { problem(error); }
    await reload();
    setBusy(false);
  };
  const rpc = (name: string, args: Record<string, unknown>) => backend().rpc(name, { p_entry: entry.id, ...args });
  const fix = (f: Facts, design: number | null) => rpc("fix_entry", {
    p_qty: Math.max(1, qty), p_pearl: item.water === "salt" ? f.pearl : null, p_colour: f.colour, p_shape: f.shape, p_size: f.size,
    p_design: design, p_shelf: design ? null : f.shelf, p_piece: design ? null : f.piece, p_item_no: itemNo || null,
  });

  const same = entry.kind === "same";
  const old = same ? { photo: item.photo_id, item } : near?.[shown] ? { photo: near[shown].photo_id, item: near[shown].item } : null;
  const words = [label(item.piece_id), t(item.water), label(item.pearl_id), label(item.colour_id), label(item.shape_id), `${Number(item.size_mm)} mm`, `${entry.qty} ${t(entry.qty === 1 ? "onePiece" : "pieces")}`, entry.item_no ? `No. ${entry.item_no}` : ""].filter(Boolean);
  const amount = price.trim() === "" ? null : Number(price);

  return (
    <section className="one">
      <div className="compare">
        <figure><Photo id={entry.photo_id} alt="" full /><figcaption><b>{t("newPhoto")}</b><span className="soft">{name(item)} · {item.code}</span></figcaption></figure>
        <figure>
          {old?.photo ? <Photo id={old.photo} alt="" full /> : <span className="photo none">{near ? t("noClosest") : <span className="spin dark" />}</span>}
          {old && <figcaption><b>{t(same ? "addedTo" : "closest")}</b><span className="soft">{name(old.item)}, {label(old.item.colour_id)}, {Number(old.item.size_mm)} mm</span>
            {!same && near!.length > 1 && <button className="link" onClick={() => setShown((shown + 1) % near!.length)}>{t("another")}</button>}</figcaption>}
        </figure>
      </div>
      {fixing ? (
        <>
          <Stepper value={qty} onChange={setQty} name={t("howMany")} />
          <CardNumber value={itemNo} onChange={setItemNo} />
          <FactPicker facts={facts} water={item.water} set={setFacts} />
          <div className="actions">
            <button onClick={() => { setFixing(false); setFacts(own); setQty(entry.qty); setItemNo(entry.item_no ?? ""); }}>{t("back")}</button>
            <button className="danger" disabled={busy} onClick={() => run(() => rpc("reject_entry", {}), `${name(item)}: ${t("rejected")}`)}>{t("notOurs")}</button>
            <button className="solid" disabled={busy || qty < 1 || !factsReady(facts, item.water, true)} onClick={() => run(() => fix(facts, null))}>{t("save")}</button>
          </div>
        </>
      ) : (
        <>
          <button className="words" onClick={() => setFixing(true)} aria-label={`${t("fix")}: ${words.join(", ")}`}>{words.map((w) => <span key={w} className="chip">{w}</span>)}</button>
          <label className="price">{t("price")} ₹<input inputMode="decimal" value={price} onChange={(e) => /^\d*\.?\d{0,2}$/.test(e.target.value) && setPrice(e.target.value)} /></label>
          <div className="actions">
            <button disabled={busy} onClick={() => setFixing(true)}>{t("fix")}</button>
            {!same && old && <button disabled={busy} onClick={() => run(() => fix(own, old.item.design_id))}>{t("sameAsOld")}</button>}
            <button className="solid" disabled={busy} onClick={() => run(() => rpc("approve_entry", { p_price: amount }), `${name(item)}: ${t("addedToStock")}`)}><Icon name="tick" size={22} />{t(same ? "okAdd" : entry.kind === "new_type" ? "okType" : "okNew")}</button>
          </div>
        </>
      )}
    </section>
  );
}
