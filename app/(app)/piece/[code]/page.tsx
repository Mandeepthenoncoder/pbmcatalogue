"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { must, useApp } from "@/components/app";
import { Icon } from "@/components/icon";
import { CardNumber, Photo, PieceCard, Qr } from "@/components/parts";
import { backend } from "@/lib/backend";
import { sizeText } from "@/lib/size";
import { labelsLink, qrText, type Tag } from "@/lib/tag";
import type { Item } from "@/lib/types";

type Move = { id: number; qty: number; reason: string; bill_no: string | null; note: string | null; created_at: string };

export default function Piece() {
  const code = decodeURIComponent(useParams<{ code: string }>().code);
  const { t, of, label, me, problem } = useApp();
  const [item, setItem] = useState<Item | null | undefined>();
  const [others, setOthers] = useState<Item[]>([]);
  const [moves, setMoves] = useState<Move[]>([]);
  const [weights, setWeights] = useState<{ grams: number; no: string | null }[]>([]);
  const [count, setCount] = useState("");
  const [itemNo, setItemNo] = useState("");

  const load = useCallback(async () => {
    try {
      const found = (must(await backend().rpc("find_code", { p_code: code })) as Item[])[0] ?? null;
      setItem(found);
      if (!found) return;
      setCount(String(found.stock));
      setItemNo(found.item_no ?? "");
      const [o, m, e] = await Promise.all([
        backend().from("catalogue").select("*").eq("design_id", found.design_id).eq("live", true).neq("id", found.id),
        backend().from("stock_moves").select("id, qty, reason, bill_no, note, created_at").eq("type_id", found.id).order("id", { ascending: false }).limit(20),
        backend().from("entries").select("grams, tag_no").eq("type_id", found.id).neq("status", "rejected").not("grams", "is", null).order("id"),
      ]);
      setOthers(must(o) as Item[]);
      setMoves(must(m) as Move[]);
      setWeights((must(e) as { grams: number[]; tag_no: string | null }[]).flatMap((x) => x.grams.map((g) => ({ grams: Number(g), no: x.tag_no }))));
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
    [t("shape"), label(item.shape_id)], [t("size"), sizeText(item.size_mm, item.size_to)], [t("vendor"), item.vendors.join(", ") || "–"],
    ...(weights.length ? [[t("grams"), weights.map((w) => w.grams).join(", ")] as [string, string]] : []),
  ];
  const tag = { code: item.code, item: item.item_no };
  const tags: Tag[] = weights.length ? weights.map((w) => ({ ...tag, ...w, n: 1 })) : [{ ...tag, n: Math.max(1, item.stock) }];
  return (
    <main className="wide piece">
      {item.photo_id && <Photo id={item.photo_id} alt="" full />}
      <div className="stack">
        <h1>{label(item.shelf_id)} {item.number}</h1>
        <p className="headline"><b>{item.item_no ?? item.code}</b><span className={item.stock > 0 ? "" : "bad"}>{item.live ? `${item.stock} ${t("inStock")}` : t("waiting")}</span></p>
        <dl>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <div className="row"><Qr code={qrText(tag)} size={84} /><b className="code">{item.item_no ?? item.code}{item.item_no && <span>{item.code}</span>}</b>
          <Link className="button grow" href={labelsLink(tags)} target="_blank"><Icon name="print" size={24} />{t("printTags")}</Link></div>
        {boss && !item.pearl_id && (
          <label>{t("pearlMissing")}<select value="" onChange={(e) => change("set_pearl", { p_pearl: Number(e.target.value) })}><option value="" disabled>{t("choose")}</option>{of("pearl").filter((o) => o.water === item.water).map((o) => <option key={o.id} value={o.id}>{o.label_en}</option>)}</select></label>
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
