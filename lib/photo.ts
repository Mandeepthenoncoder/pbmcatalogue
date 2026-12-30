import type { Item, Match } from "./types";

export class Problem extends Error {}

export async function call<T>(path: string, init: RequestInit): Promise<T> {
  let answer: Response;
  try {
    answer = await fetch(path, init);
  } catch {
    throw new Problem("OFFLINE");
  }
  const body = await answer.json().catch(() => ({}));
  if (!answer.ok) throw new Problem(body.error ?? "FAILED");
  return body;
}

export const json = (method: string, body: unknown): RequestInit => ({
  method, headers: { "content-type": "application/json" }, body: JSON.stringify(body),
});

const send = (square: File) => ({ method: "POST", headers: { "content-type": "image/jpeg" }, body: square });

export const addPhoto = (square: File) => call<{ id: string; matches: Match[] }>("/api/photos", send(square));
export const searchPhoto = (square: File) => call<{ code?: string; matches: Match[] }>("/api/photos?save=0", send(square));

/** Above this the model is nearly always looking at the same design. */
export const VERY_CLOSE = 0.7;

export const photoUrl = (id: string, size: "small" | "full" = "small") => `/api/photos/${id}?size=${size}`;
export const rupees = (price: Item["price"]) => (price == null ? null : `₹${Number(price).toLocaleString("en-IN")}`);
