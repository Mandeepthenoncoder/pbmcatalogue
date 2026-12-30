"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import QRCode from "qrcode";
import { photoUrl, rupees } from "@/lib/photo";
import type { Facts, Item, Kind, Water } from "@/lib/types";
import { useApp } from "./app";
import { Icon } from "./icon";

/** Opens the camera on a phone, or a file picker on a computer. */
export function PhotoButton({ onPhoto, busy, className, children }: { onPhoto: (f: File) => void; busy?: boolean; className?: string; children: React.ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={className} disabled={busy} onClick={() => input.current?.click()}>{busy ? <span className="spin" /> : children}</button>
      <input ref={input} type="file" accept="image/*" capture="environment" hidden onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (file) onPhoto(file);
      }} />
    </>
  );
}

export function Question({ title, read, onBack }: { title: string; read?: string; onBack?: () => void }) {
  const { t, speak } = useApp();
  return (
    <div className="question">
      {onBack && <button className="quiet round" aria-label={t("back")} onClick={onBack}><Icon name="back" size={24} /></button>}
      <h1>{title}</h1>
      <button className="round listen" aria-label={t("listen")} onClick={() => speak(read ?? title)}><Icon name="speaker" size={26} /></button>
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
      <span>{label(item.colour_id)}, {Number(item.size_mm)} mm</span>
      <span className="row between"><span>{rupees(item.price) ?? t("noPrice")}</span><b className={item.stock > 0 ? "" : "bad"}>{item.stock}</b></span>
    </Link>
  );
}

export function Qr({ code, size }: { code: string; size?: number }) {
  const [svg, setSvg] = useState("");
  useEffect(() => { QRCode.toString(code, { type: "svg", margin: 0, errorCorrectionLevel: "M" }).then(setSvg); }, [code]);
  return <span className="qr" role="img" aria-label={`QR ${code}`} style={size ? { width: size, height: size } : undefined} dangerouslySetInnerHTML={{ __html: svg }} />;
}

const SIZES = [4, 5, 6, 7, 8, 9, 10];

/** The picture tiles for what makes a piece different. Used by the cataloger and by the approver's Fix. */
export function FactPicker({ facts, water, set, only }: { facts: Facts; water: Water; set: (f: Facts) => void; only?: (keyof Facts)[] }) {
  const { of, label, t } = useApp();
  const [open, setOpen] = useState<Partial<Record<Kind, boolean>>>({});
  const [anySize, setAnySize] = useState(facts.size != null && !SIZES.includes(facts.size));
  const base = useId();
  const show = (k: keyof Facts) => !only || only.includes(k);
  const rows: [Kind, string][] = [["piece", t("piece")], ["shelf", t("design")], ["pearl", t("pearl")], ["colour", t("colour")], ["shape", t("shape")]];
  return (
    <div className="facts">
      {rows.filter(([k]) => show(k) && (k !== "pearl" || water === "salt")).map(([kind, title]) => {
        const all = of(kind), chosen = facts[kind], limit = kind === "piece" || kind === "shelf" ? 7 : 8;
        const first = all.slice(0, limit);
        const visible = open[kind] || all.length <= limit + 1 ? all : chosen && !first.some((o) => o.id === chosen) ? [...first.slice(0, -1), all.find((o) => o.id === chosen)!].filter(Boolean) : first;
        return (
          <fieldset key={kind}>
            <legend id={`${base}-${kind}`}>{title}</legend>
            <div className="tiles">
              {visible.map((o) => (
                <button key={o.id} type="button" className="tile" aria-pressed={chosen === o.id} onClick={() => set({ ...facts, [kind]: o.id })}>
                  {o.hex ? <span className="pearl" style={{ "--c": o.hex } as React.CSSProperties} /> : o.icon ? <Icon name={o.icon} size={40} /> : null}
                  {label(o.id)}
                </button>
              ))}
              {visible.length < all.length && <button type="button" className="tile dashed" onClick={() => setOpen({ ...open, [kind]: true })}>{t("more")}</button>}
            </div>
          </fieldset>
        );
      })}
      {show("size") && (
        <fieldset>
          <legend>{t("size")} (mm)</legend>
          <div className="tiles">
            {SIZES.map((n) => <button key={n} type="button" className="tile short" aria-pressed={facts.size === n} onClick={() => { setAnySize(false); set({ ...facts, size: n }); }}>{n}</button>)}
            <button type="button" className="tile short dashed" aria-pressed={anySize} onClick={() => { setAnySize(true); set({ ...facts, size: facts.size ?? 6 }); }}>{t("more")}</button>
          </div>
          {anySize && <Stepper value={facts.size ?? 6} step={0.5} min={0.5} max={99} onChange={(size) => set({ ...facts, size })} name={t("size")} />}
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

export const factsReady = (f: Facts, water: Water, withDesign: boolean) =>
  !!(f.colour && f.shape && f.size && (water === "fresh" || f.pearl) && (!withDesign || (f.piece && f.shelf)));

export function Photo({ id, alt, full }: { id: string; alt: string; full?: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element -- private photo behind sign-in
  return <img className="photo" src={photoUrl(id, full ? "full" : "small")} alt={alt} />;
}
