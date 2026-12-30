import { adminAuth, adminDb, fail, signedIn } from "@/lib/server";
import { loginToEmail } from "@/lib/login";

const ROLES = ["cataloger", "approver", "admin"];
const LANGS = ["en", "hi", "te"];

/** Admin adds a person. */
export async function POST(request: Request) {
  if (!(await signedIn("admin"))) return fail(403, "NOT_ALLOWED");
  const { name, login, password, role, language } = await request.json();
  const email = loginToEmail(String(login ?? ""));
  if (!String(name ?? "").trim() || !email || !ROLES.includes(role) || !LANGS.includes(language)) return fail(400, "BAD_REQUEST");
  if (String(password ?? "").length < 8) return fail(400, "PASSWORD_TOO_SHORT");
  const made = await adminAuth().createUser({ email, password, name: String(name).trim() });
  if (made.error) return fail(409, /EXIST/i.test(made.error.code ?? "") ? "LOGIN_TAKEN" : "COULD_NOT_ADD");
  const user = (made.data as { user?: { id: string }; id?: string });
  const user_id = user.user?.id ?? user.id!;
  const row = await adminDb().from("staff").insert({ user_id, name: String(name).trim(), login: String(login).trim().toLowerCase(), role, language });
  if (row.error) {
    await adminAuth().deleteUser({ userId: user_id });
    return fail(409, "LOGIN_TAKEN");
  }
  return Response.json({ ok: true });
}

/** Admin changes a person's role, password, or whether they can sign in. */
export async function PATCH(request: Request) {
  const me = await signedIn("admin");
  if (!me) return fail(403, "NOT_ALLOWED");
  const { user_id, role, active, password } = await request.json();
  if (typeof user_id !== "string") return fail(400, "BAD_REQUEST");
  if (user_id === me.userId && (active === false || (role && role !== "admin"))) return fail(400, "NOT_YOURSELF");
  const change: Record<string, unknown> = {};
  if (ROLES.includes(role)) change.role = role;
  if (typeof active === "boolean") change.active = active;
  if (Object.keys(change).length) {
    const { error } = await adminDb().from("staff").update(change).eq("user_id", user_id);
    if (error) return fail(500, "COULD_NOT_SAVE");
  }
  const auth = adminAuth();
  if (active === false) {
    const { error } = await auth.banUser({ userId: user_id, reason: "Stopped by admin" });
    if (error) return fail(500, "COULD_NOT_SAVE");
  }
  if (active === true) {
    const { error } = await auth.unbanUser({ userId: user_id });
    if (error) return fail(500, "COULD_NOT_SAVE");
  }
  if (password) {
    if (String(password).length < 8) return fail(400, "PASSWORD_TOO_SHORT");
    const { error } = await auth.setUserPassword({ userId: user_id, newPassword: String(password) });
    if (error) return fail(500, "COULD_NOT_SAVE");
    await auth.revokeUserSessions({ userId: user_id });
  }
  return Response.json({ ok: true });
}
