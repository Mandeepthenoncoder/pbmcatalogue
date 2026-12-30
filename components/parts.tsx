"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import QRCode from "qrcode";
import { photoUrl } from "@/lib/photo";
import { sizeText } from "@/lib/size";
import type { Facts, Item, Kind, Option, Water } from "@/lib/types";
import { backend } from "@/lib/backend";
import { must, useApp } from "./app";
import { Camera } from "./camera";
import { Icon } from "./icon";

/** A button that opens the camera with the square guide. */
export function PhotoButton({ onPhoto, busy, className, children }: { onPhoto: (f: File) => void; busy?: boolean; className?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} disabled={busy} onClick={() => setOpen(true)}>{busy ? <span className="spin" /> : children}</button>
      {open && createPortal(<Camera onClose={() => setOpen(false)} onPhoto={(f) => { setOpen(false); onPhoto(f); }} />, document.body)}
    </>
  );
}

export function Question({ title, onBack }: { title: string; onBack?: () => void }) {
  const { t } = useApp();
  return (
    <div className="question">
      {onBack && <button className="quiet round" aria-label={t("back")} onClick={onBack}><Icon name="back" size={24} /></button>}
      <h1>{title}</h1>
    </div>
  );
}

export function PieceCard({ item, photo, onClick }: { item: Item; photo?: string; onClick?: () => void }) {
  const { t, label } = useApp();
  const id = photo ?? item.photo_id;
  return (
    <Link href={`/piece/${encodeURIComponent(item.code)}`} className="card" onClick={onClick}>
      {/* eslint-disable-next-line @next/next/no-img-element -- private photo behind sign-in */}
      {id ? <img src={photoUrl(id)} alt="" loading="lazy" /> : <span className="blank" />}
      <b>{label(item.shelf_id)} {item.number}</b>
      <span>{label(item.colour_id)}, {sizeText(item.size_mm, item.size_to)}</span>
      <span className="row between"><b>{item.item_no ?? item.code}</b><span className={item.stock > 0 ? "" : "bad"}>{item.stock} {t("inStock")}</span></span>
    </Link>
  );
}

export function Qr({ code, size }: { code: string; size?: number }) {
  const [svg, setSvg] = useState("");
  useEffect(() => { QRCode.toString(code, { type: "svg", margin: 0, errorCorrectionLevel: "M" }).then(setSvg); }, [code]);
  return <span className="qr" role="img" aria-label={`QR ${code}`} style={size ? { width: size, height: size } : undefined} dangerouslySetInnerHTML={{ __html: svg }} />;
}

const SIZES = [3, 4, 5, 6, 7, 8, 9, 10];

/** Free letters for a new design's QR codes, taken from its name: Mango becomes M, or MA, or MN. */
export function freePrefix(name: string, used: (string | null)[]) {
  const l = name.toUpperCase().replace(/[^A-Z]/g, "") || "X", abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const tries = [l[0], ...[...l.slice(1)].map((c) => l[0] + c), ...[...abc].map((c) => l[0] + c), ...[...abc].flatMap((a) => [...abc].map((b) => l[0] + a + b))];
  return tries.find((p) => !used.includes(p))!;
}

/** The admin adds a missing word right where it is missing, and it is chosen at once. */
function QuickAdd({ kind, piece, water, onDone }: { kind: Kind; piece: number | null; water: Water; onDone: (id: number | null) => void }) {
  const { t, options, reload, problem } = useApp();
  const [name, setName] = useState("");
  const [hex, setHex] = useState("#f3c3a5");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const label_en = name.trim();
    if (!label_en) return;
    setBusy(true);
    try {
      const known = options.find((o) => o.kind === kind && o.label_en.toLowerCase() === label_en.toLowerCase());
      let id = known?.id;
      if (known && !known.active) must(await backend().from("options").update({ active: true }).eq("id", known.id));
      if (!known) {
        const row = must(await backend().from("options").insert({
          kind, label_en, sort: 90, ...(kind === "colour" ? { hex } : {}), ...(kind === "pearl" ? { water } : {}), ...(kind === "piece" ? { weighed: /mala|necklace|haar/i.test(label_en) } : {}),
          ...(kind === "shelf" ? { prefix: freePrefix(label_en, options.map((o) => o.prefix)), piece_ids: piece ? [piece] : null } : {}),
        }).select("id").single()) as { id: number };
        id = row.id;
      }
      await reload();
      onDone(id!);
    } catch (error) { problem(error); setBusy(false); }
  };
  return (
    <div className="quick">
      <input autoFocus aria-label={t("newName")} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void save(); } }} />
      {kind === "colour" && <input type="color" aria-label={t("colour")} value={hex} onChange={(e) => setHex(e.target.value)} />}
      <button type="button" className="solid" disabled={busy || !name.trim()} onClick={save}>{busy ? <span className="spin" /> : t("add")}</button>
    </div>
  );
}

/** The code written on the piece's card, such as 250/350, or with `label` another short text for the tag. */
export function CardNumber({ value, onChange, label }: { value: string; onChange: (v: string) => void; label?: string }) {
  const { t } = useApp();
  return <label className="cardno">{label ?? t("cardNumber")}<input value={value} maxLength={20} autoCapitalize="characters" autoComplete="off" onChange={(e) => onChange(e.target.value.replace(/[^A-Za-z0-9/.+-]/g, "").replace(/^[^A-Za-z0-9]+/, ""))} /></label>;
}

/** The weight of each mala: no two weigh the same. */
export function Grams({ qty, value, onChange }: { qty: number; value: string[]; onChange: (v: string[]) => void }) {
  const { t } = useApp();
  return (
    <fieldset className="grams">
      <legend>{t(qty > 1 ? "gramsEach" : "grams")}</legend>
      <div className="tiles">{Array.from({ length: Math.min(qty, 200) }, (_, i) => (
        <label key={i}>{qty > 1 && <span className="soft">{i + 1}</span>}<input aria-label={`${t("grams")} ${i + 1}`} inputMode="decimal" value={value[i] ?? ""} onChange={(e) => {
          if (!/^\d{0,5}\.?\d{0,2}$/.test(e.target.value)) return;
          const next = Array.from({ length: Math.max(qty, value.length) }, (_, k) => value[k] ?? "");
          next[i] = e.target.value;
          onChange(next);
        }} /></label>
      ))}</div>
    </fieldset>
  );
}

/** The picture tiles for what makes a piece different. Used by the cataloger and by the approver's Fix. */
export function FactPicker({ facts, water, set, only, colours, setColours }: {
  facts: Facts; water: Water; set: (f: Facts) => void; only?: (keyof Facts)[];
  /** With these, several colours can be chosen: one design often arrives in white, peach and lavender together. */
  colours?: number[]; setColours?: (ids: number[]) => void;
}) {
  const { of, label, t, me } = useApp();
  const [open, setOpen] = useState<Partial<Record<Kind, boolean>>>({});
  const [adding, setAdding] = useState<Kind | null>(null);
  const [anySize, setAnySize] = useState(facts.size != null && !SIZES.includes(facts.size));
  const show = (k: keyof Facts) => !only || only.includes(k);
  const boss = me.role === "admin";
  const strung = of("piece").find((o) => o.id === facts.piece)?.graded ?? false, graded = facts.sizeTo != null;
  const rows: [Kind, string][] = [["piece", t("piece")], ["shelf", t("design")], ["pearl", t("pearl")], ["colour", t("colour")], ["shape", t("shape")]];
  const fits = (o: Option, piece: number | null) => (o.kind === "pearl" ? o.water === water : o.kind !== "shelf" || !piece || !o.piece_ids || o.piece_ids.includes(piece));
  const many = (kind: Kind) => (kind === "colour" && setColours ? colours ?? [] : null);
  const choose = (kind: Kind, o: Option) => {
    const picked = many(kind);
    if (picked) return setColours!(picked.includes(o.id) ? picked.filter((id) => id !== o.id) : [...picked, o.id]);
    // A design that this piece never has is cleared, so nobody saves "2 line" earrings.
    const shelf = kind === "piece" ? of("shelf").find((x) => x.id === facts.shelf) : undefined;
    set({ ...facts, [kind]: o.id, ...(shelf && !fits(shelf, o.id) ? { shelf: null } : {}), ...(kind === "piece" && !o.graded ? { sizeTo: null } : {}) });
    setAdding(boss && kind === "shelf" && o.label_en === "Other" ? "shelf" : null);
  };
  return (
    <div className="facts">
      {rows.filter(([k]) => show(k)).map(([kind, title]) => {
        const all = of(kind).filter((o) => fits(o, facts.piece) || o.id === facts[kind]), chosen = facts[kind], limit = 7;
        const first = all.slice(0, limit);
        const visible = open[kind] || all.length <= limit + 1 ? all : chosen && !first.some((o) => o.id === chosen) ? [...first.slice(0, -1), ...all.filter((o) => o.id === chosen)] : first;
        return (
          <fieldset key={kind}>
            <legend>{title}{many(kind) && <span className="soft"> · {t("allYouHave")}</span>}</legend>
            <div className="tiles">
              {visible.map((o) => (
                <button key={o.id} type="button" className="tile" aria-pressed={many(kind)?.includes(o.id) ?? chosen === o.id} onClick={() => choose(kind, o)}>
                  {o.hex ? <span className="pearl" style={{ "--c": o.hex } as React.CSSProperties} /> : o.icon ? <Icon name={o.icon} size={40} /> : null}
                  {label(o.id)}
                </button>
              ))}
              {visible.length < all.length && <button type="button" className="tile dashed" onClick={() => setOpen({ ...open, [kind]: true })}>{t("more")}</button>}
              {boss && <button type="button" className="tile dashed" aria-expanded={adding === kind} onClick={() => setAdding(adding === kind ? null : kind)}><Icon name="plus" size={24} />{t("add")}</button>}
            </div>
            {boss && adding === kind && <QuickAdd kind={kind} piece={facts.piece} water={water} onDone={(id) => { setAdding(null); if (id) { setOpen({ ...open, [kind]: true }); if (many(kind)) setColours!([...many(kind)!, id]); else set({ ...facts, [kind]: id }); } }} />}
          </fieldset>
        );
      })}
      {show("size") && (
        <fieldset>
          <legend>{t("size")} (mm)</legend>
          {strung && (
            <div className="tiles two mode">
              <button type="button" className="tile short" aria-pressed={!graded} onClick={() => set({ ...facts, sizeTo: null })}><Icon name="oneSize" size={40} />{t("oneSize")}</button>
              <button type="button" className="tile short" aria-pressed={graded} onClick={() => { if (!graded) set({ ...facts, size: 3, sizeTo: 8 }); }}><Icon name="graded" size={40} />{t("graded")}</button>
            </div>
          )}
          {graded ? (
            <div className="range">
              <span>{t("smallest")}</span><Stepper value={facts.size ?? 3} step={0.5} min={0.5} max={98} onChange={(size) => set({ ...facts, size, sizeTo: Math.max(facts.sizeTo!, size + 0.5) })} name={t("smallest")} />
              <span>{t("largest")}</span><Stepper value={facts.sizeTo!} step={0.5} min={1} max={99} onChange={(sizeTo) => set({ ...facts, sizeTo, size: Math.min(facts.size ?? 3, sizeTo - 0.5) })} name={t("largest")} />
            </div>
          ) : <div className="tiles">
            {SIZES.map((n) => <button key={n} type="button" className="tile short" aria-pressed={facts.size === n} onClick={() => { setAnySize(false); set({ ...facts, size: n }); }}>{n}</button>)}
            <button type="button" className="tile short dashed" aria-pressed={anySize} onClick={() => { setAnySize(true); set({ ...facts, size: facts.size ?? 6 }); }}>{t("more")}</button>
          </div>}
          {anySize && !graded && <Stepper value={facts.size ?? 6} step={0.5} min={0.5} max={99} onChange={(size) => set({ ...facts, size })} name={t("size")} />}
        </fieldset>
      )}
    </div>
  );
}

export function Stepper({ value, step = 1, min = 1, max = 10000, onChange, name }: { value: number; step?: number; min?: number; max?: number; onChange: (n: number) => void; name: string }) {
  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(n / step) * step));
  return (
    <div className="stepper">
      <button type="button" aria-label="Less" onClick={() => onChange(clamp(value - step))}><Icon name="minus" /></button>
      <input aria-label={name} inputMode={step < 1 ? "decimal" : "numeric"} value={value} onFocus={(e) => e.target.select()} onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n)) onChange(n > max ? max : n); }} onBlur={() => onChange(clamp(value))} />
      <button type="button" aria-label="More" onClick={() => onChange(clamp(value + step))}><Icon name="plus" /></button>
    </div>
  );
}

export const factsReady = (f: Facts, withDesign: boolean) =>
  !!(f.colour && f.shape && f.size && (f.sizeTo == null || f.sizeTo > f.size) && f.pearl && (!withDesign || (f.piece && f.shelf)));

export function Photo({ id, alt, full }: { id: string; alt: string; full?: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element -- private photo behind sign-in
  return <img className="photo" src={photoUrl(id, full ? "full" : "small")} alt={alt} />;
}
