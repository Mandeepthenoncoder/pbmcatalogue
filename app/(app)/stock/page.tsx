"use client";

import { useEffect, useState } from "react";
import { must, useApp } from "@/components/app";
import { PieceCard } from "@/components/parts";
import { backend } from "@/lib/backend";
import type { Item } from "@/lib/types";

const PAGE = 48;

export default function Stock() {
  const { t, of, label, problem } = useApp();
  const [text, setText] = useState("");
  const [piece, setPiece] = useState<number | null>(null);
  const [items, setItems] = useState<Item[] | null>(null);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);

  useEffect(() => {
    let live = true;
    const timer = setTimeout(async () => {
      try {
        let ask = backend().from("catalogue").select("*", { count: "exact" }).eq("live", true).order("id", { ascending: false }).range(0, pages * PAGE - 1);
        const find = text.replace(/[^\p{L}\p{M}\p{N} /-]/gu, "").trim();
        if (find) ask = ask.or(`code.ilike.%${find}%,name.ilike.%${find}%,item_no.ilike.%${find}%`);
        if (piece) ask = ask.eq("piece_id", piece);
        const answer = await ask;
        if (live) { setItems(must(answer) as Item[]); setTotal(answer.count ?? 0); }
      } catch (error) { if (live) { problem(error); setItems((old) => old ?? []); } }
    }, text ? 250 : 0);
    return () => { live = false; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- problem only changes when the lists reload
  }, [text, piece, pages]);

  return (
    <main className="wide">
      <input className="find" type="search" placeholder={t("findPiece")} aria-label={t("findPiece")} value={text} onChange={(e) => { setText(e.target.value); setPages(1); }} />
      <div className="scroller">{of("piece").map((o) => <button key={o.id} className="chip" aria-pressed={piece === o.id} onClick={() => { setPiece(piece === o.id ? null : o.id); setPages(1); }}>{label(o.id)}</button>)}</div>
      {items?.length === 0 && <p className="soft">{t("nothingFound")}</p>}
      <div className="cards">{items?.map((i) => <PieceCard key={i.id} item={i} />)}</div>
      {items && items.length < total && <button onClick={() => setPages(pages + 1)}>{t("more")}</button>}
    </main>
  );
}
