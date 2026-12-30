import { randomBytes } from "node:crypto";
import { adminDb, fail, hashKey, signedIn } from "@/lib/server";

/** Admin makes a key for the billing software. It is shown once; only its hash is kept. */
export async function POST(request: Request) {
  if (!(await signedIn("admin"))) return fail(403, "NOT_ALLOWED");
  const { name } = await request.json();
  if (!String(name ?? "").trim()) return fail(400, "BAD_REQUEST");
  const key = `pbm_${randomBytes(24).toString("base64url")}`;
  const { error } = await adminDb().from("billing_keys").insert({ name: String(name).trim(), key_hash: hashKey(key), hint: key.slice(-4) });
  return error ? fail(500, "COULD_NOT_SAVE") : Response.json({ key });
}

export async function DELETE(request: Request) {
  if (!(await signedIn("admin"))) return fail(403, "NOT_ALLOWED");
  const { id } = await request.json();
  const { error } = await adminDb().from("billing_keys").update({ revoked_at: new Date().toISOString() }).eq("id", Number(id));
  return error ? fail(500, "COULD_NOT_SAVE") : Response.json({ ok: true });
}
