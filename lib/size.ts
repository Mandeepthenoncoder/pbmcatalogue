/** "6 mm" for one size, "3–8 mm graded" for a graded string of pearls. */
export const sizeText = (from: number | null, to?: number | null) => (from == null ? "" : to ? `${Number(from)}–${Number(to)} mm graded` : `${Number(from)} mm`);
