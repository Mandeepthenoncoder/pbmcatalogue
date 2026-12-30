"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { must, useApp } from "@/components/app";
import { Icon } from "@/components/icon";
import { PieceCard } from "@/components/parts";
import { backend } from "@/lib/backend";
import { photoUrl } from "@/lib/photo";
import type { Item, Water } from "@/lib/types";

type Folder = { water: Water; pearl_id: number | null; designs: number; pieces: number; photo_id: string | null };
type Sent = { pieces: number; bags: number; last_at: string | null };
const PAGE = 48;

/**
 * Stock in folders: Freshwater or Saltwater, then the pearl type, then the pieces. Searching shows
 * pieces at once, inside the open folder. The place is kept in the address, so the phone's back
 * button goes up one folder.
 */
export default function Page() {
  return <Suspense><Stock /></Suspense>;
}

function Stock() {
  const { t, of, label, me, vendors, problem } = useApp();
  const router = useRouter(), ask = useSearchParams();
  const water = (["fresh", "salt"] as const).find((w) => w === ask.get("water")) ?? null;
  const type = water ? ask.get("type") : null; // a pearl type's id, or "none" for pieces without one
  const vendor = me.role === "admin" ? vendors.find((v) => v.code === ask.get("vendor")) ?? null : null;
  const [text, setText] = useState("");
  const [folders, setFolders] = useState<Folder[] | null>(null);
  const [sent, setSent] = useState<Sent | null>(null);

  const link = (to: { water?: Water | null; type?: string | null; vendor?: string | null }) => {
    const next = { water, type, vendor: vendor?.code ?? null, ...to };
    const query = new URLSearchParams(Object.entries(next).filter((x): x is [string, string] => !!x[1])).toString();
    return `/stock${query ? `?${query}` : ""}`;
  };

  const code = vendor?.code ?? null;
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const [f, s] = await Promise.all([backend().rpc("stock_folders", { p_vendor: code }), code ? backend().rpc("vendor_sent", { p_vendor: code }) : null]);
        if (!live) return;
        setFolders(must(f) as Folder[]);
        setSent(s ? (must(s) as Sent[])[0] : null);
      } catch (error) { if (live) { problem(error); setFolders((old) => old ?? []); } }
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- problem only changes when the lists reload
  }, [code]);

  const find = text.replace(/[^\p{L}\p{M}\p{N} /-]/gu, "").trim();
  const here = (folders ?? []).filter((f) => !water || f.water === water);
  const add = (list: Folder[]) => ({ designs: list.reduce((n, f) => n + f.designs, 0), pieces: list.reduce((n, f) => n + f.pieces, 0), photo: list.find((f) => f.photo_id)?.photo_id ?? null });

  return (
    <main className="wide">
      <div className="finders">
        <input className="find" type="search" placeholder={t(me.role === "admin" ? "findAdmin" : "findPiece")} aria-label={t("findPiece")} value={text} onChange={(e) => setText(e.target.value)} />
        {me.role === "admin" && (
          <select aria-label={t("vendor")} value={code ?? ""} onChange={(e) => router.push(link({ vendor: e.target.value || null }))}>
            <option value="">{t("allVendors")}</option>
            {vendors.map((v) => <option key={v.id} value={v.code}>{v.code} · {v.name}</option>)}
          </select>
        )}
      </div>
      {vendor && sent && <div className="from"><p><b>{vendor.code}</b>{vendor.name}</p><p className="soft">{sent.pieces} pieces received in {sent.bags} {sent.bags === 1 ? "bag" : "bags"}{sent.last_at ? `, last on ${new Date(sent.last_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}` : ""}</p></div>}
      {water && (
        <nav className="crumbs" aria-label={t("stock")}>
          <Link href={link({ water: null, type: null })}>{t("everything")}</Link>
          {type ? <Link href={link({ type: null })}>{t(water)}</Link> : <span>{t(water)}</span>}
          {type && <span>{type === "none" ? t("notSet") : label(Number(type))}</span>}
        </nav>
      )}
      {find || type ? <Pieces key={`${water}-${type}-${code}`} find={find} water={water} type={type} vendor={code} /> : folders && (
        <div className="folders">
          {!water
            ? (["fresh", "salt"] as const).map((w) => <FolderCard key={w} sent={!!vendor} href={link({ water: w })} name={t(w)} {...add(here.filter((f) => f.water === w))} />)
            : <>
                {of("pearl").filter((o) => o.water === water || here.some((f) => f.pearl_id === o.id)).map((o) => <FolderCard key={o.id} sent={!!vendor} href={link({ type: String(o.id) })} name={o.label_en} {...add(here.filter((f) => f.pearl_id === o.id))} />)}
                {here.some((f) => !f.pearl_id) && <FolderCard sent={!!vendor} href={link({ type: "none" })} name={t("notSet")} {...add(here.filter((f) => !f.pearl_id))} />}
              </>}
        </div>
      )}
    </main>
  );
}

function FolderCard({ href, name, designs, pieces, photo, sent }: { href: string; name: string; designs: number; pieces: number; photo: string | null; sent: boolean }) {
  const { t } = useApp();
  return (
    <Link className="folder" href={href}>
      {/* eslint-disable-next-line @next/next/no-img-element -- private photo behind sign-in */}
      {photo ? <img src={photoUrl(photo)} alt="" /> : <span className="blank"><Icon name="folder" size={40} /></span>}
      <span><b>{name}</b><span className="soft">{designs} {t(designs === 1 ? "oneDesign" : "designs")} · {pieces} {t(sent ? "received" : pieces === 1 ? "onePiece" : "pieces")}</span></span>
    </Link>
  );
}

function Pieces({ find, water, type, vendor }: { find: string; water: Water | null; type: string | null; vendor: string | null }) {
  const { t, of, label, me, vendors, problem } = useApp();
  const [piece, setPiece] = useState<number | null>(null);
  const [items, setItems] = useState<Item[] | null>(null);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  // An admin can also type a vendor's name or short code in the search box.
  const named = find && me.role === "admin" ? vendors.filter((v) => `${v.code} ${v.name}`.toLowerCase().includes(find.toLowerCase())).map((v) => v.code).join(",") : "";

  useEffect(() => {
    let live = true;
    const timer = setTimeout(async () => {
      try {
        let ask = backend().from("catalogue").select("*", { count: "exact" }).eq("live", true).order("id", { ascending: false }).range(0, pages * PAGE - 1);
        if (find) ask = ask.or(`code.ilike.%${find}%,name.ilike.%${find}%,item_no.ilike.%${find}%${named ? `,vendors.ov.{${named}}` : ""}`);
        if (water) ask = ask.eq("water", water);
        if (type) ask = type === "none" ? ask.is("pearl_id", null) : ask.eq("pearl_id", Number(type));
        if (vendor) ask = ask.contains("vendors", [vendor]);
        if (piece) ask = ask.eq("piece_id", piece);
        const answer = await ask;
        if (live) { setItems(must(answer) as Item[]); setTotal(answer.count ?? 0); }
      } catch (error) { if (live) { problem(error); setItems((old) => old ?? []); } }
    }, find ? 250 : 0);
    return () => { live = false; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- problem only changes when the lists reload
  }, [find, named, water, type, vendor, piece, pages]);

  return (
    <>
      <div className="scroller">{of("piece").map((o) => <button key={o.id} className="chip" aria-pressed={piece === o.id} onClick={() => { setPiece(piece === o.id ? null : o.id); setPages(1); }}>{label(o.id)}</button>)}</div>
      {items?.length === 0 && <p className="soft">{t("nothingFound")}</p>}
      <div className="cards">{items?.map((i) => <PieceCard key={i.id} item={i} />)}</div>
      {items && items.length < total && <button onClick={() => setPages(pages + 1)}>{t("more")}</button>}
    </>
  );
}
