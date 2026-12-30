import { fail, signedIn } from "@/lib/server";
import { readPhoto } from "@/lib/storage";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await signedIn())) return fail(401, "SIGNED_OUT");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return fail(404, "NOT_FOUND");
  const photo = await readPhoto(id, new URL(request.url).searchParams.get("size") === "full" ? "full" : "small");
  if (!photo) return fail(404, "NOT_FOUND");
  return new Response(new Uint8Array(photo), {
    headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=31536000, immutable" },
  });
}
