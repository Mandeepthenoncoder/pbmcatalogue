"use client";

import { useEffect, useState } from "react";
import { Qr, qrText } from "@/components/parts";

type Tag = { code: string; no: string; n: number };
const SIZES = ["25x15", "30x20", "40x20", "50x25"];
const upTo500 = (n: number) => Math.min(500, Math.max(1, Math.round(n) || 1));

/** Prints one QR tag for each piece, one tag to a page, sized for a label printer. */
export default function Labels() {
  const [tags, setTags] = useState<Tag[]>([]);
  const [size, setSize] = useState("30x20");
  useEffect(() => {
    const asked = (new URLSearchParams(location.search).get("tags") ?? "").split(",").slice(0, 40).map((x) => x.split("~"));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the address
    setTags(asked.filter(([code]) => /^[A-Z]{1,3}\d+-[A-Z]+$/.test(code)).map(([code, no = "", n]) => ({ code, no: /^[A-Za-z0-9/.+-]{1,20}$/.test(no) ? no : "", n: upTo500(Number(n)) })));
    try { const saved = localStorage.getItem("tag-size"); if (saved && SIZES.includes(saved)) setSize(saved); } catch {}
  }, []);
  if (!tags.length) return null;
  const [w, h] = size.split("x").map(Number);
  const side = Math.min(h - 3, w * 0.55);
  return (
    <main className="labels">
      <style>{`@page { size: ${w}mm ${h}mm; margin: 0 }`}</style>
      <div className="controls">
        <label>Tag size (mm)<select value={size} onChange={(e) => { setSize(e.target.value); try { localStorage.setItem("tag-size", e.target.value); } catch {} }}>{SIZES.map((s) => <option key={s} value={s}>{s.replace("x", " × ")}</option>)}</select></label>
        {tags.map((tag) => <label key={tag.code}>{tags.length > 1 ? `How many ${tag.code}` : "How many"}<input type="number" min={1} max={500} value={tag.n} onChange={(e) => setTags(tags.map((x) => (x === tag ? { ...x, n: upTo500(Number(e.target.value)) } : x)))} /></label>)}
        <button className="solid" onClick={() => window.print()}>Print</button>
      </div>
      <div className="sheets">
        {tags.flatMap((tag) => Array.from({ length: tag.n }, (_, i) => (
          <div key={`${tag.code}-${i}`} className="label" style={{ width: `${w}mm`, height: `${h}mm` }}>
            <span style={{ width: `${side}mm`, height: `${side}mm` }}><Qr code={qrText(tag.code, tag.no)} /></span>
            <b>{[tag.no, tag.code].filter(Boolean).map((line, at) => <span key={line} style={{ fontSize: `${Math.min(at ? h / 7 : h / 4, (w - side - 4.5) / (line.length * 0.6))}mm` }}>{line}</span>)}</b>
          </div>
        )))}
      </div>
    </main>
  );
}
