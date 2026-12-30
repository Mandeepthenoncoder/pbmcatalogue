import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

// Photos live in the private S3 bucket connected to the app (BUCKET_NAME, BUCKET_REGION).
// Only on a developer's computer, with no bucket, they go to .photos/ instead.
let s3: S3Client | undefined;
const bucket = () => process.env.BUCKET_NAME;
const client = () => (s3 ??= new S3Client({ region: process.env.BUCKET_REGION }));
const localFile = (id: string, size: string) => path.join(process.cwd(), ".photos", `${id}-${size}.jpg`);

export type Size = "full" | "small";

export async function savePhoto(id: string, size: Size, body: Buffer) {
  if (bucket()) {
    await client().send(new PutObjectCommand({ Bucket: bucket(), Key: `photos/${id}/${size}.jpg`, Body: body, ContentType: "image/jpeg" }));
  } else if (process.env.NODE_ENV !== "production" || process.env.LOCAL_PHOTOS === "1") {
    await mkdir(path.dirname(localFile(id, size)), { recursive: true });
    await writeFile(localFile(id, size), body);
  } else throw new Error("No photo bucket is connected (BUCKET_NAME is missing).");
}

export async function readPhoto(id: string, size: Size): Promise<Uint8Array | null> {
  try {
    if (!bucket()) return await readFile(localFile(id, size));
    const answer = await client().send(new GetObjectCommand({ Bucket: bucket(), Key: `photos/${id}/${size}.jpg` }));
    return (await answer.Body?.transformToByteArray()) ?? null;
  } catch (error) {
    const name = (error as { name?: string; code?: string }).name === "NoSuchKey" || (error as { code?: string }).code === "ENOENT";
    if (name) return null;
    throw error;
  }
}
