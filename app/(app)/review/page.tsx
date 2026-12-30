"use client";

import { useCallback, useEffect, useState } from "react";
import { must, useApp } from "@/components/app";
import { Icon } from "@/components/icon";
import { CardNumber, FactPicker, factsReady, Photo, Stepper } from "@/components/parts";
import { backend } from "@/lib/backend";
import type { Bag, Entry, Facts, Item } from "@/lib/types";

type Waiting = Entry & { bag: Bag; item: Item };

/**
 * One waiting piece at a time, oldest first. No list and no look-alikes, on purpose: the owner
 * found both confusing. Add already asks "Do we have this?". After each answer the next piece
 * opens by itself, and Skip puts one aside until the end.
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
  const name = `${label(item.shelf_id)} ${item.number}`;
  const own: Facts = { piece: item.piece_id, shelf: item.shelf_id, pearl: item.pearl_id, colour: item.colour_id, shape: item.shape_id, size: Number(item.size_mm) };
  const [price, setPrice] = useState(item.price == null ? "" : String(Number(item.price)));
  const [fixing, setFixing] = useState(false);
  const [facts, setFacts] = useState(own);
  const [qty, setQty] = useState(entry.qty);
  const [itemNo, setItemNo] = useState(entry.item_no ?? "");
  const [busy, setBusy] = useState(false);

  const run = async (rpc: string, args: Record<string, unknown>, done = "") => {
    setBusy(true);
    try { must(await backend().rpc(rpc, { p_entry: entry.id, ...args })); onDone(done); } catch (error) { problem(error); }
    await reload();
    setBusy(false);
  };

  const same = entry.kind === "same";
  const words = [label(item.piece_id), t(item.water), label(item.pearl_id), label(item.colour_id), label(item.shape_id), `${Number(item.size_mm)} mm`, `${entry.qty} ${t(entry.qty === 1 ? "onePiece" : "pieces")}`, entry.item_no ? `No. ${entry.item_no}` : ""].filter(Boolean);

  return (
    <section className="one">
      <Photo id={entry.photo_id} alt="" full />
      <div className="stack">
        <div><h2>{name}</h2><p className="soft">{item.code}{same && item.live ? ` · ${item.stock} ${t("inStock")}` : ""}</p></div>
        {fixing ? (
          <>
            <Stepper value={qty} onChange={setQty} name={t("howMany")} />
            <CardNumber value={itemNo} onChange={setItemNo} />
            <FactPicker facts={facts} water={item.water} set={setFacts} />
            <div className="actions">
              <button onClick={() => { setFixing(false); setFacts(own); setQty(entry.qty); setItemNo(entry.item_no ?? ""); }}>{t("back")}</button>
              <button className="danger" disabled={busy} onClick={() => run("reject_entry", {}, `${name}: ${t("rejected")}`)}>{t("notOurs")}</button>
              <button className="solid" disabled={busy || qty < 1 || !factsReady(facts, item.water, true)} onClick={() => run("fix_entry", {
                p_qty: Math.max(1, qty), p_pearl: item.water === "salt" ? facts.pearl : null, p_colour: facts.colour, p_shape: facts.shape, p_size: facts.size,
                p_shelf: facts.shelf, p_piece: facts.piece, p_item_no: itemNo || null,
              })}>{t("save")}</button>
            </div>
          </>
        ) : (
          <>
            <label className="price">{t("price")} ₹<input inputMode="decimal" value={price} onChange={(e) => /^\d*\.?\d{0,2}$/.test(e.target.value) && setPrice(e.target.value)} /></label>
            <button className="words" onClick={() => setFixing(true)} aria-label={`${t("fix")}: ${words.join(", ")}`}>{words.map((w) => <span key={w} className="chip">{w}</span>)}</button>
            <div className="actions">
              <button disabled={busy} onClick={() => setFixing(true)}>{t("fix")}</button>
              <button className="solid" disabled={busy} onClick={() => run("approve_entry", { p_price: price.trim() === "" ? null : Number(price) }, `${name}: ${t("addedToStock")}`)}><Icon name="tick" size={22} />{t("okAdd")}</button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
