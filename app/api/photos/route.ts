import sharp from "sharp";
import jsQR from "jsqr";
import { fingerprint, toSquare } from "@/lib/fingerprint";
import { fail, signedIn } from "@/lib/server";
import { savePhoto } from "@/lib/storage";

export const maxDuration = 30;

let check: Promise<number[]> | undefined;

/** Self-check: does photo matching run on this server? Worked out once, from a drawn picture. */
export async function GET() {
  check ??= sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="#fff"/><circle cx="200" cy="200" r="90" fill="#e8b48c"/></svg>'))
    .jpeg().toBuffer().then(fingerprint).then((f) => f.embedding);
  try {
    return Response.json({ matching: "ok", sample: (await check).slice(0, 384).map((v) => Number(v.toFixed(3))) });
  } catch (error) {
    check = undefined;
    console.error("photo matching does not run", error);
    return fail(500, "MATCHING_DOWN");
  }
}

/**
 * A photo comes in. It is matched against the catalogue, and saved unless it is only a search (?save=0).
 * If the photo shows one of our QR tags, the code is returned too.
 */
export async function POST(request: Request) {
  const me = await signedIn();
  if (!me) return fail(401, "SIGNED_OUT");
  const save = new URL(request.url).searchParams.get("save") !== "0";
  const raw = Buffer.from(await request.arrayBuffer());
  if (!raw.length || raw.length > 5 * 1024 * 1024) return fail(413, "PHOTO_TOO_BIG");

  let full: Buffer;
  try {
    full = await toSquare(raw);
  } catch {
    return fail(400, "NOT_A_PHOTO");
  }

  if (!save) {
    const { data, info } = await sharp(full).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const code = jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data;
    if (code) {
      const { data: items } = await me.db.rpc("find_code", { p_code: code });
      if (items?.length) return Response.json({ code: items[0].code, matches: [] });
    }
  }

  const { model, embedding } = await fingerprint(full);
  const vector = JSON.stringify(embedding.map((v) => Number(v.toFixed(6))));
  const { data: near, error } = await me.db.rpc("match_photo", { p_embedding: vector, p_model: model, p_limit: save ? 3 : 9 });
  if (error) return fail(500, "SEARCH_FAILED");
  // Below this it is clearly another piece: showing it would only confuse.
  const matches = (near as { type_id: number; likeness: number }[]).filter((m) => m.likeness >= 0.4);
  const { data: items } = matches.length
    ? await me.db.from("catalogue").select("*").in("id", matches.map((m) => m.type_id))
    : { data: [] };
  const found = matches.map((m) => ({ ...m, item: items?.find((i) => i.id === m.type_id) })).filter((m) => m.item);
  if (!save) return Response.json({ matches: found });

  const id = crypto.randomUUID();
  const small = await sharp(full).resize(440, 440).jpeg({ quality: 78 }).toBuffer();
  await Promise.all([savePhoto(id, "full", full), savePhoto(id, "small", small)]);
  const added = await me.db.from("photos").insert({ id, model, embedding: vector });
  if (added.error) return fail(500, "SAVE_FAILED");
  return Response.json({ id, matches: found });
}
