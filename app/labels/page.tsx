"use client";

import { useEffect, useState } from "react";
import { Qr } from "@/components/parts";
import { qrText, readLabels, tagLines, type Tag } from "@/lib/tag";

const SIZES = ["25x15", "30x20", "40x20", "50x25"];
const upTo500 = (n: number) => Math.min(500, Math.max(0, Math.round(n) || 0));

/** Prints one QR tag for each piece, one tag to a page, sized for a label printer. */
export default function Labels() {
  const [tags, setTags] = useState<Tag[]>([]);
  const [size, setSize] = useState("30x20");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the address
    setTags(readLabels(new URLSearchParams(location.search).get("tags") ?? ""));
    try { const saved = localStorage.getItem("tag-size"); if (saved && SIZES.includes(saved)) setSize(saved); } catch {}
  }, []);
  if (!tags.length) return null;
  const [w, h] = size.split("x").map(Number);
  /** The QR and the text sizes of one tag. A mala's three lines are equally big, so its QR is a little smaller. */
  const fit = (tag: Tag) => {
    const lines = tagLines(tag), three = lines.length === 3, side = Math.min(h - 3, w * (three ? 0.44 : 0.55));
    const wide = (line: string) => (w - side - 4) / (line.length * 0.54);
    const even = Math.min(h / 4.2, ...lines.map(wide));
    return { side, lines: lines.map((text, k) => ({ text, size: three ? even : Math.min(k ? h / 7 : h / 4, wide(text)) })) };
  };
  return (
    <main className="labels">
      <style>{`@page { size: ${w}mm ${h}mm; margin: 0 }`}</style>
      <div className="controls">
        <label>Tag size (mm)<select value={size} onChange={(e) => { setSize(e.target.value); try { localStorage.setItem("tag-size", e.target.value); } catch {} }}>{SIZES.map((s) => <option key={s} value={s}>{s.replace("x", " × ")}</option>)}</select></label>
        {tags.map((tag, i) => <label key={i}>{tags.length > 1 ? tagLines(tag).slice(0, tag.grams ? 1 : 2).join(" · ") : "How many"}<input type="number" min={0} max={500} value={tag.n} onChange={(e) => setTags(tags.map((x) => (x === tag ? { ...x, n: upTo500(Number(e.target.value)) } : x)))} /></label>)}
        <button className="solid" onClick={() => window.print()}>Print</button>
      </div>
      <div className="sheets">
        {tags.flatMap((tag, at) => {
          const { side, lines } = fit(tag);
          return Array.from({ length: tag.n }, (_, i) => (
            <div key={`${at}-${i}`} className="label" style={{ width: `${w}mm`, height: `${h}mm` }}>
              <span style={{ width: `${side}mm`, height: `${side}mm` }}><Qr code={qrText(tag)} /></span>
              <b>{lines.map((line) => <span key={line.text} style={{ fontSize: `${line.size}mm` }}>{line.text}</span>)}</b>
            </div>
          ));
        })}
      </div>
    </main>
  );
}
