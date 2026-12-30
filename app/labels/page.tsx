"use client";

import { useEffect, useState } from "react";
import { Qr } from "@/components/parts";

const SIZES = ["25x15", "30x20", "40x20", "50x25"];

/** Prints one QR tag for each piece, one tag to a page, sized for a label printer. */
export default function Labels() {
  const [tag, setTag] = useState<{ code: string; n: number } | null>(null);
  const [size, setSize] = useState("30x20");
  useEffect(() => {
    const ask = new URLSearchParams(location.search);
    const code = ask.get("code") ?? "";
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the address
    if (/^[A-Z]{1,3}\d+-[A-Z]+$/.test(code)) setTag({ code, n: Math.min(500, Math.max(1, Number(ask.get("n")) || 1)) });
    try { const saved = localStorage.getItem("tag-size"); if (saved && SIZES.includes(saved)) setSize(saved); } catch {}
  }, []);
  if (!tag) return null;
  const [w, h] = size.split("x").map(Number);
  const side = Math.min(h - 3, w * 0.55);
  return (
    <main className="labels">
      <style>{`@page { size: ${w}mm ${h}mm; margin: 0 }`}</style>
      <div className="controls">
        <label>Tag size (mm)<select value={size} onChange={(e) => { setSize(e.target.value); try { localStorage.setItem("tag-size", e.target.value); } catch {} }}>{SIZES.map((s) => <option key={s} value={s}>{s.replace("x", " × ")}</option>)}</select></label>
        <label>How many<input type="number" min={1} max={500} value={tag.n} onChange={(e) => setTag({ ...tag, n: Math.min(500, Math.max(1, Number(e.target.value) || 1)) })} /></label>
        <button className="solid" onClick={() => window.print()}>Print</button>
      </div>
      <div className="sheets">
        {Array.from({ length: tag.n }, (_, i) => (
          <div key={i} className="label" style={{ width: `${w}mm`, height: `${h}mm` }}>
            <span style={{ width: `${side}mm`, height: `${side}mm` }}><Qr code={tag.code} /></span>
            <b style={{ fontSize: `${Math.min(h / 4.5, (w - side - 3.5) / (tag.code.length * 0.62))}mm` }}>{tag.code}</b>
          </div>
        ))}
      </div>
    </main>
  );
}
