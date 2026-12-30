import { billingCaller, fail } from "@/lib/server";

/** Billing software scans a tag and asks what it is. */
export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const caller = await billingCaller(request);
  if (!caller) return fail(401, "BAD_KEY");
  const { data, error } = await caller.db.rpc("billing_item", { p_code: decodeURIComponent((await params).code) });
  if (error) return fail(500, "FAILED");
  if (!data?.length) return fail(404, "NOT_FOUND");
  const { code, name, piece, water, pearl, colour, shape, size_mm, stock, live, item_no, size_to_mm } = data[0];
  return Response.json({ code, name, piece, water, pearl, colour, shape, size_mm, size_to_mm, stock, item_no, approved: live });
}
