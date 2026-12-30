import "server-only";
import { cookies } from "next/headers";
import { createHash } from "node:crypto";
import { createServerAdmin, createServerAuth } from "@aws-amplifygen3/auth-js/server";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { fromNodeProviderChain } from "@aws-sdk/credential-providers";
import type { Role } from "./types";

const url = () => process.env.AMPLIFY_BACKEND_URL!;
const key = () => process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!;

export const fail = (status: number, error: string) => Response.json({ error }, { status });

/** The signed-in, active staff member behind a request, with a client that acts as them. */
export async function signedIn(...roles: Role[]) {
  const auth = createServerAuth({ baseUrl: `${url()}/auth`, publishableKey: key(), cookies: await cookies() });
  const { data } = await auth.getSession();
  const token = data.session?.access_token;
  const userId = data.session?.user.id;
  if (!token || !userId) return null;
  const db = createClient(url(), key(), { webTokenProvider: () => token });
  const { data: me } = await db.from("staff").select("user_id, name, role, active").eq("user_id", userId).maybeSingle();
  if (!me?.active || (roles.length && !roles.includes(me.role as Role))) return null;
  return { db, userId, role: me.role as Role };
}

/** Full access. Server only: used for staff accounts and the billing connection. */
export const adminDb = () => createClient(url(), { awsCredentialsProvider: fromNodeProviderChain() });
export const adminAuth = () => createServerAdmin({ baseUrl: `${url()}/auth` });

export const hashKey = (value: string) => createHash("sha256").update(value).digest("hex");

/** Checks the key the billing software sends, and returns its name. */
export async function billingCaller(request: Request) {
  const sent = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  if (!sent) return null;
  const db = adminDb();
  const { data } = await db.from("billing_keys").select("id, name").eq("key_hash", hashKey(sent)).is("revoked_at", null).maybeSingle();
  if (!data) return null;
  await db.from("billing_keys").update({ last_used_at: new Date().toISOString() }).eq("id", data.id);
  return { db, name: data.name as string };
}
