import type { CSSProperties } from "react";

const ring = (cx: number, cy: number, rx: number, ry: number, from: number, to: number, n: number, r = 3) =>
  Array.from({ length: n }, (_, i) => {
    const a = ((from + ((to - from) * i) / (n - 1)) * Math.PI) / 180;
    return <circle key={`${rx}-${i}`} cx={(cx + rx * Math.cos(a)).toFixed(1)} cy={(cy + ry * Math.sin(a)).toFixed(1)} r={r} />;
  });
const mirror = (d: string) => <><path d={d} /><path d={d} transform="matrix(-1 0 0 1 64 0)" /></>;

const ART: Record<string, React.ReactNode> = {
  tops: <><circle cx="19" cy="24" r="10" /><circle cx="45" cy="24" r="10" /><path d="M19 34v14M45 34v14" /></>,
  mala1: ring(32, 12, 23, 40, 0, 180, 15),
  mala2: <>{ring(32, 10, 26, 44, 0, 180, 17, 2.6)}{ring(32, 10, 17, 30, 0, 180, 12, 2.6)}</>,
  mala3: <>{ring(32, 8, 27, 48, 0, 180, 19, 2.2)}{ring(32, 8, 20, 36, 0, 180, 15, 2.2)}{ring(32, 8, 13, 24, 0, 180, 10, 2.2)}</>,
  ring: <><circle cx="32" cy="41" r="17" /><circle cx="32" cy="16" r="8" /></>,
  bracelet: ring(32, 32, 24, 16, 0, 340, 18),
  bangle: <><ellipse cx="32" cy="32" rx="26" ry="20" /><ellipse cx="32" cy="32" rx="19" ry="13" /></>,
  locket: <><path d="M9 8c4 20 14 28 23 32 9-4 19-12 23-32" /><path d="M32 40c-9 4-9 17 0 18 9-1 9-14 0-18Z" /></>,
  chain: <path d="M10 8c2 26 12 44 22 44S52 34 54 8" strokeDasharray="6 5" />,
  mangalsutra: <><path d="M9 8c3 24 13 34 20 36M55 8c-3 24-13 34-20 36" /><circle cx="27" cy="50" r="6" /><circle cx="39" cy="50" r="6" /></>,
  cufflinks: <><circle cx="19" cy="22" r="9" /><circle cx="45" cy="22" r="9" /><path d="M19 31v12M45 31v12M12 46h14M38 46h14" /></>,
  plain: <circle cx="32" cy="32" r="18" />,
  butterfly: <>{mirror("M32 32C24 6 2 6 6 22c-4 12 14 16 26 12-18 2-24 16-14 22 10 4 15-10 14-20")}<circle cx="32" cy="35" r="5" /></>,
  flower: <><circle cx="32" cy="32" r="6" />{[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cx="32" cy="15" rx="8" ry="11" transform={`rotate(${a} 32 32)`} />)}</>,
  leaf: <path d="M12 52C8 24 26 10 54 10c0 28-14 46-42 42Zm0 0L40 24" />,
  peacock: <><path d="M32 56C10 50 8 22 20 12c4 6 8 8 12 8s8-2 12-8c12 10 10 38-12 44Z" /><circle cx="22" cy="26" r="3" /><circle cx="42" cy="26" r="3" /><circle cx="32" cy="32" r="3" /></>,
  drop: <path d="M32 8c10 14 16 22 16 31a16 16 0 0 1-32 0c0-9 6-17 16-31Z" />,
  set: <><path d="M12 8c2 20 12 30 20 30S50 28 52 8" strokeDasharray="1 6" strokeWidth="5" /><circle cx="18" cy="52" r="5" /><circle cx="46" cy="52" r="5" /></>,
  brooch: <><circle cx="32" cy="32" r="9" />{ring(32, 32, 19, 19, 0, 324, 10, 4)}</>,
  gem: <path d="M18 12h28l12 14-26 28L6 26Zm-12 14h52M24 26l8 28 8-28-8-14Z" />,
  combo: <><rect x="8" y="22" width="48" height="32" rx="4" /><path d="M8 34h48M32 22v32M32 22c-14 0-14-14-6-14 6 0 6 14 6 14s0-14 6-14c8 0 8 14-6 14Z" /></>,
  bali: <><path d="M46 14a22 22 0 1 0 4 28" /><circle cx="50" cy="28" r="5" /></>,
  chand: <><path d="M10 22a22 22 0 0 0 44 0 26 26 0 0 1-44 0Z" />{ring(32, 28, 20, 22, 30, 150, 5, 3)}</>,
  jhumka: <><circle cx="32" cy="12" r="5" /><path d="M14 42c0-14 8-22 18-22s18 8 18 22Z" />{ring(32, 50, 16, 0.1, 180, 0, 5, 3)}</>,
  heart: <path d="M32 54C6 36 8 14 21 14c6 0 9 4 11 8 2-4 5-8 11-8 13 0 15 22-11 40Z" />,
  bow: <><path d="M28 30C18 16 8 16 8 30s10 14 20 6M36 30c10-14 20-14 20 0s-10 14-20 6M29 38l-9 16M35 38l9 16" /><circle cx="32" cy="33" r="5" /></>,
  star: <path d="m32 8 7 16 17 2-13 12 4 18-15-9-15 9 4-18L8 26l17-2Z" />,
  choker: <>{ring(32, 16, 24, 26, 10, 170, 13)}{ring(32, 16, 17, 18, 15, 165, 9, 2.6)}</>,
  rani: <>{ring(32, 6, 20, 40, 0, 180, 17, 2.6)}<circle cx="32" cy="55" r="6" /></>,
  tangled: <path d="M8 24c16-20 32 28 48 6M8 38c16-20 32 28 48 6M8 52c16-20 32 20 48-4" />,
  charms: <><path d="M8 14c8 16 40 16 48 0M18 24v8M32 27v10M46 24v8" /><circle cx="18" cy="37" r="5" /><circle cx="32" cy="42" r="5" /><circle cx="46" cy="37" r="5" /></>,
  other: <path d="M20 32h.1M32 32h.1M44 32h.1" strokeWidth="7" />,
  oneSize: <>{ring(32, 12, 24, 36, 0, 180, 11, 3.4)}</>,
  graded: <>{[2, 2.6, 3.3, 4.2, 5.2, 6.4, 5.2, 4.2, 3.3, 2.6, 2].map((r, i) => { const a = (Math.PI * i) / 10; return <circle key={i} cx={(32 + 25 * Math.cos(a)).toFixed(1)} cy={(10 + 38 * Math.sin(a)).toFixed(1)} r={r} />; })}</>,
  // app
  camera: <><path d="M6 20h13l5-8h16l5 8h13v32H6Z" /><circle cx="32" cy="35" r="10" /></>,
  photoSearch: <><path d="M8 20V10h10M56 20V10H46M8 44v10h10" /><circle cx="31" cy="31" r="11" /><path d="m40 40 14 14" /></>,
  plus: <path d="M32 12v40M12 32h40" />,
  minus: <path d="M12 32h40" />,
  tick: <path d="m12 34 14 14 27-32" />,
  back: <path d="M38 12 18 32l20 20" />,
  eye: <><path d="M5 32c12-20 42-20 54 0-12 20-42 20-54 0Z" /><circle cx="32" cy="32" r="8" /></>,
  folder: <path d="M6 14h19l6 8h27v32H6Z" />,
  boxes: <path d="M8 22 32 10l24 12v22L32 56 8 44Zm0 0 24 12 24-12M32 34v22" />,
  lists: <path d="M10 16h6M10 32h6M10 48h6M26 16h28M26 32h28M26 48h28" />,
  people: <><circle cx="24" cy="22" r="10" /><path d="M6 54c0-24 36-24 36 0M42 13c12 2 12 17 1 19M47 38c8 2 11 8 11 16" /></>,
  bill: <path d="M14 8h36v48l-6-5-6 5-6-5-6 5-6-5-6 5ZM22 22h20M22 34h20" />,
  print: <path d="M18 22V8h28v14M18 46H8V22h48v24H46M18 38h28v18H18Z" />,
  close: <path d="m14 14 36 36M50 14 14 50" />,
  out: <path d="M36 10H10v44h26M26 32h30M46 22l10 10-10 10" />,
};

export function Icon({ name, size = 28, style }: { name: string | null; size?: number; style?: CSSProperties }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" style={style}>
      {ART[name ?? "other"] ?? ART.other}
    </svg>
  );
}

export const PIECE_ICONS = ["tops", "mala1", "set", "bracelet", "ring", "bangle", "locket", "cufflinks", "brooch", "gem", "combo", "chain", "mangalsutra", "other"];
export const SHELF_ICONS = ["tops", "drop", "flower", "plain", "gem", "bali", "chand", "heart", "butterfly", "leaf", "peacock", "jhumka", "bow", "star", "mala1", "mala2", "mala3", "choker", "rani", "chain", "locket", "tangled", "charms", "other"];
