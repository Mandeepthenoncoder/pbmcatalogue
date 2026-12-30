/** One kind of tag to print. A mala has its own weight, so each mala is its own tag. */
export type Tag = { code: string; item?: string | null; no?: string | null; grams?: number | null; n: number };

/** What the QR holds. Our code always comes first; scanners need only the part before the first space. */
export const qrText = (x: Omit<Tag, "n">) => [x.code, x.item, x.grams ? `${Number(x.grams)}g` : null, x.no ? `No${x.no}` : null].filter(Boolean).join(" ");

/** The printed lines. A mala has three: grams, code, no. Other pieces have two: code, and ours. */
export const tagLines = (x: Omit<Tag, "n">) => (x.grams ? [`${Number(x.grams)} g`, x.item || "–", `No. ${x.no || x.code}`] : x.item ? [x.item, x.code] : [x.code]);

export const labelsLink = (tags: Tag[]) => `/labels?tags=${encodeURIComponent(tags.map((x) => [x.code, x.item ?? "", x.n, x.grams ?? "", x.no ?? ""].join("~")).join(","))}`;

const word = (v = "") => (/^[A-Za-z0-9/.+-]{1,20}$/.test(v) ? v : "");
export const readLabels = (value: string): Tag[] =>
  value.split(",").slice(0, 200).map((x) => x.split("~")).filter(([code]) => /^[A-Z]{1,3}\d+-[A-Z]+$/.test(code))
    .map(([code, item, n, grams, no]) => ({ code, item: word(item), n: Math.min(500, Math.max(0, Math.round(Number(n)) || 0)), grams: Number(grams) > 0 ? Number(grams) : null, no: word(no) }));

/** Typed weights to numbers, or null while one is missing. */
export const gramsOf = (typed: string[], qty: number) => {
  const all = Array.from({ length: qty }, (_, i) => Number(typed[i]));
  return qty > 0 && all.every((g) => g > 0) ? all : null;
};
