import { billingCaller, fail } from "@/lib/server";

const STATUS: Record<string, number> = { BAD_REQUEST: 400, NOT_FOUND: 404, NOT_APPROVED: 409, BILL_ALREADY_SENT: 409 };

/** Billing software reports a sale or a return. Sending the same bill again changes nothing. */
export async function POST(request: Request) {
  const caller = await billingCaller(request);
  if (!caller) return fail(401, "BAD_KEY");
  const body = await request.json().catch(() => ({}));
  if (!Number.isInteger(body.qty) || typeof body.code !== "string") return fail(400, "BAD_REQUEST");
  const { data, error } = await caller.db.rpc("billing_move", {
    p_code: body.code, p_qty: body.qty, p_bill_no: String(body.bill_no ?? ""), p_reason: body.reason ?? "sale", p_by: `billing: ${caller.name}`,
  });
  if (error) return fail(STATUS[error.message] ?? 500, STATUS[error.message] ? error.message : "FAILED");
  return Response.json(data[0]);
}
