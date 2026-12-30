/**
 * Redoes the fingerprint of every saved photo that was made with another method.
 * Run after changing lib/fingerprint.ts, with AWS access to the environment:
 *
 *   AMPLIFY_BACKEND_URL=... BUCKET_NAME=... BUCKET_REGION=ap-south-1 \\
 *     node --conditions=react-server scripts/refingerprint.mts
 */
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { fromNodeProviderChain } from "@aws-sdk/credential-providers";

const { fingerprint, toSquare, MODEL } = await import("../lib/fingerprint.ts");
const { readPhoto } = await import("../lib/storage.ts");

const db = createClient(process.env.AMPLIFY_BACKEND_URL!, { awsCredentialsProvider: fromNodeProviderChain() });
const { data, error } = await db.from("photos").select("id").neq("model", MODEL);
if (error) throw error;
for (const { id } of data as { id: string }[]) {
  const photo = await readPhoto(id, "full");
  if (!photo) { console.log(id, "photo file is missing"); continue; }
  const { model, embedding } = await fingerprint(await toSquare(Buffer.from(photo)));
  const saved = await db.from("photos").update({ model, embedding: JSON.stringify(embedding) }).eq("id", id);
  console.log(id, saved.error?.message ?? "done");
}
