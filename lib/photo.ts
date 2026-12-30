import type { Item, Match } from "./types";

export class Problem extends Error {}

/** Shrinks a photo on the phone before sending, so it uploads fast on a weak connection. */
async function shrink(file: File): Promise<Blob> {
  try {
    const picture = await createImageBitmap(file);
    const scale = Math.min(1, 1280 / Math.max(picture.width, picture.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(picture.width * scale);
    canvas.height = Math.round(picture.height * scale);
    canvas.getContext("2d")!.drawImage(picture, 0, 0, canvas.width, canvas.height);
    picture.close();
    return await new Promise((done, stop) => canvas.toBlob((b) => (b ? done(b) : stop(new Error())), "image/jpeg", 0.86));
  } catch {
    return file;
  }
}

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

const send = async (file: File, query = "") => ({ method: "POST", headers: { "content-type": "image/jpeg" }, body: await shrink(file), query });

export async function addPhoto(file: File) {
  return call<{ id: string; matches: Match[] }>("/api/photos", await send(file));
}
export async function searchPhoto(file: File) {
  return call<{ code?: string; matches: Match[] }>("/api/photos?save=0", await send(file));
}

export const photoUrl = (id: string, size: "small" | "full" = "small") => `/api/photos/${id}?size=${size}`;
export const rupees = (price: Item["price"]) => (price == null ? null : `₹${Number(price).toLocaleString("en-IN")}`);
