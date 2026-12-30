"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { must, useApp } from "@/components/app";
import { Icon } from "@/components/icon";
import { CardNumber, Photo, PieceCard, Qr, qrText } from "@/components/parts";
import { backend } from "@/lib/backend";
import { rupees } from "@/lib/photo";
import type { Item } from "@/lib/types";

type Move = { id: number; qty: number; reason: string; bill_no: string | null; note: string | null; created_at: string };

export default function Piece() {
  const code = decodeURIComponent(useParams<{ code: string }>().code);
  const { t, label, me, problem } = useApp();
  const [item, setItem] = useState<Item | null | undefined>();
  const [others, setOthers] = useState<Item[]>([]);
  const [moves, setMoves] = useState<Move[]>([]);
  const [price, setPrice] = useState("");
  const [count, setCount] = useState("");
  const [itemNo, setItemNo] = useState("");

  const load = useCallback(async () => {
    try {
      const found = (must(await backend().rpc("find_code", { p_code: code })) as Item[])[0] ?? null;
      setItem(found);
      if (!found) return;
      setPrice(found.price == null ? "" : String(Number(found.price)));
      setCount(String(found.stock));
      setItemNo(found.item_no ?? "");
      const [o, m] = await Promise.all([
        backend().from("catalogue").select("*").eq("design_id", found.design_id).eq("live", true).neq("id", found.id),
        backend().from("stock_moves").select("id, qty, reason, bill_no, note, created_at").eq("type_id", found.id).order("id", { ascending: false }).limit(20),
      ]);
      setOthers(must(o) as Item[]);
      setMoves(must(m) as Move[]);
    } catch (error) { problem(error); setItem((old) => old ?? null); }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- problem only changes when the lists reload
  }, [code]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the network answers
  useEffect(() => { void load(); }, [load]);

  if (item === undefined) return null;
  if (!item) return <main className="centre"><h1>{t("nothingFound")}</h1><p>{code}</p></main>;
  const boss = me.role !== "cataloger";
  const change = async (name: string, args: Record<string, unknown>) => {
    try { must(await backend().rpc(name, { p_type: item.id, ...args })); await load(); } catch (error) { problem(error); }
  };
  const facts: [string, string][] = [
    [t("piece"), label(item.piece_id)], [t("pearl"), [t(item.water), label(item.pearl_id)].filter(Boolean).join(", ")], [t("colour"), label(item.colour_id)],
    [t("shape"), label(item.shape_id)], [t("size"), `${Number(item.size_mm)} mm`], [t("vendor"), item.vendors.join(", ") || "–"],
  ];
  return (
    <main className="wide piece">
      {item.photo_id && <Photo id={item.photo_id} alt="" full />}
      <div className="stack">
        <h1>{label(item.shelf_id)} {item.number}</h1>
        <p className="headline"><b>{rupees(item.price) ?? t("noPrice")}</b><span className={item.stock > 0 ? "" : "bad"}>{item.live ? `${item.stock} ${t("inStock")}` : t("waiting")}</span></p>
        <dl>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <div className="row"><Qr code={qrText(item.code, item.item_no)} size={84} /><b className="code">{item.code}{item.item_no && <span>{item.item_no}</span>}</b>
          <Link className="button grow" href={`/labels?code=${encodeURIComponent(item.code)}&n=${Math.max(1, item.stock)}&no=${encodeURIComponent(item.item_no ?? "")}`} target="_blank"><Icon name="print" size={24} />{t("printTags")}</Link></div>
        {boss && item.live && (
          <form className="inline" onSubmit={(e) => { e.preventDefault(); void change("set_price", { p_price: price.trim() ? Number(price) : null }); }}>
            <label>{t("price")} ₹<input inputMode="decimal" pattern="\d*\.?\d{0,2}" value={price} onChange={(e) => setPrice(e.target.value)} /></label><button>{t("save")}</button>
          </form>
        )}
        {boss && (
          <form className="inline" onSubmit={(e) => { e.preventDefault(); void change("set_item_no", { p_item_no: itemNo || null }); }}>
            <CardNumber value={itemNo} onChange={setItemNo} /><button>{t("save")}</button>
          </form>
        )}
        {me.role === "admin" && item.live && (
          <form className="inline" onSubmit={(e) => { e.preventDefault(); void change("correct_stock", { p_new_stock: Number(count), p_note: "Counted by admin" }); }}>
            <label>Correct the count<input inputMode="numeric" pattern="\d+" required value={count} onChange={(e) => setCount(e.target.value)} /></label><button>{t("save")}</button>
          </form>
        )}
      </div>
      {others.length > 0 && <section><h2>{t("otherTypes")}</h2><div className="cards">{others.map((o) => <PieceCard key={o.id} item={o} />)}</div></section>}
      {boss && moves.length > 0 && <section><h2>{t("stock")}</h2><ul className="moves">{moves.map((m) => (
        <li key={m.id}><b className={m.qty < 0 ? "bad" : ""}>{m.qty > 0 ? `+${m.qty}` : m.qty}</b><span>{{ entry: "Bag", sale: "Sold", return: "Returned", correction: "Corrected" }[m.reason]}{m.bill_no ? `, bill ${m.bill_no}` : ""}</span><span className="soft">{new Date(m.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span></li>
      ))}</ul></section>}
    </main>
  );
}
