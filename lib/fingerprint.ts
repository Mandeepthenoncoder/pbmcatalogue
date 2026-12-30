import "server-only";
import { BedrockRuntimeClient, InvokeModelCommand } from "@aws-sdk/client-bedrock-runtime";
import sharp from "sharp";

/**
 * Turns a photo into numbers that can be compared, so the closest pieces can be found.
 *
 * With Amazon Bedrock connected (BEDROCK_REGION is set) an image model does it.
 * Without it, an outline-and-colour fingerprint is used: it finds the same piece on
 * the same white card well, but is weaker with different light or angles.
 * Fingerprints from different methods are never compared with each other.
 */
export type Fingerprint = { model: string; embedding: number[]; piece: Buffer };

const SIDE = 64, CELLS = 8, ANGLES = 9;

/** Cuts the piece out of its plain background, on a white square. */
export async function cropToPiece(photo: Buffer) {
  const upright = await sharp(photo).rotate().resize(1024, 1024, { fit: "inside", withoutEnlargement: true }).flatten({ background: "#fff" }).toBuffer();
  const n = 128;
  const { data, info } = await sharp(upright).resize(n, n, { fit: "fill" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const at = (x: number, y: number) => [0, 1, 2].map((c) => data[(y * n + x) * info.channels + c]);
  const edge: number[][] = [];
  for (let i = 0; i < n; i++) edge.push(at(i, 1), at(i, n - 2), at(1, i), at(n - 2, i));
  const paper = [0, 1, 2].map((c) => edge.map((p) => p[c]).sort((a, b) => a - b)[edge.length >> 1]);
  const rows = new Array(n).fill(0), cols = new Array(n).fill(0);
  for (let y = 2; y < n - 2; y++) for (let x = 2; x < n - 2; x++) {
    const p = at(x, y);
    if (Math.abs(p[0] - paper[0]) + Math.abs(p[1] - paper[1]) + Math.abs(p[2] - paper[2]) > 54) { rows[y]++; cols[x]++; }
  }
  const first = (a: number[]) => a.findIndex((v) => v > 1), last = (a: number[]) => a.findLastIndex((v) => v > 1);
  const [x0, x1, y0, y1] = [first(cols), last(cols), first(rows), last(rows)];
  const meta = await sharp(upright).metadata();
  const w = meta.width!, h = meta.height!;
  const found = x0 >= 0 && y0 >= 0 && x1 - x0 > 6 && y1 - y0 > 6;
  const box = found
    ? { left: Math.floor((x0 / n) * w), top: Math.floor((y0 / n) * h), width: Math.ceil(((x1 - x0 + 1) / n) * w), height: Math.ceil(((y1 - y0 + 1) / n) * h) }
    : { left: 0, top: 0, width: w, height: h };
  box.width = Math.min(box.width, w - box.left);
  box.height = Math.min(box.height, h - box.top);
  return sharp(upright).extract(box).resize(384, 384, { fit: "contain", background: { r: paper[0], g: paper[1], b: paper[2] } }).extend({ top: 28, bottom: 28, left: 28, right: 28, background: { r: paper[0], g: paper[1], b: paper[2] } }).jpeg({ quality: 90 }).toBuffer();
}

const unit = (v: number[]) => {
  const len = Math.hypot(...v) || 1;
  return v.map((x) => x / len);
};

/** Outline (edge directions in an 8x8 grid) plus a coarse colour histogram. */
async function outline(piece: Buffer) {
  const grey = await sharp(piece).resize(SIDE, SIDE).greyscale().blur(0.8).raw().toBuffer();
  const cell = SIDE / CELLS, hog = new Array(CELLS * CELLS * ANGLES).fill(0);
  for (let y = 1; y < SIDE - 1; y++) for (let x = 1; x < SIDE - 1; x++) {
    const gx = grey[y * SIDE + x + 1] - grey[y * SIDE + x - 1], gy = grey[(y + 1) * SIDE + x] - grey[(y - 1) * SIDE + x];
    const angle = ((Math.atan2(gy, gx) + Math.PI) % Math.PI) / Math.PI;
    hog[(Math.floor(y / cell) * CELLS + Math.floor(x / cell)) * ANGLES + Math.min(ANGLES - 1, Math.floor(angle * ANGLES))] += Math.hypot(gx, gy);
  }
  const rgb = await sharp(piece).resize(32, 32).removeAlpha().raw().toBuffer(), colours = new Array(64).fill(0);
  for (let i = 0; i < rgb.length; i += 3) colours[(rgb[i] >> 6) * 16 + (rgb[i + 1] >> 6) * 4 + (rgb[i + 2] >> 6)]++;
  const shape = unit(hog.map(Math.sqrt)), colour = unit(colours.map(Math.sqrt));
  return unit([...shape.map((v) => v * 0.93), ...colour.map((v) => v * 0.37)]);
}

let bedrock: BedrockRuntimeClient | undefined;

export async function fingerprint(photo: Buffer): Promise<Fingerprint> {
  const piece = await cropToPiece(photo);
  const region = process.env.BEDROCK_REGION;
  if (!region) return { model: "outline-1", embedding: await outline(piece), piece };
  const modelId = process.env.BEDROCK_MODEL_ID ?? process.env.AI_MODEL_ID ?? "amazon.titan-embed-image-v1";
  bedrock ??= new BedrockRuntimeClient({ region });
  const answer = await bedrock.send(new InvokeModelCommand({
    modelId, contentType: "application/json", accept: "application/json",
    body: JSON.stringify({ inputImage: piece.toString("base64"), embeddingConfig: { outputEmbeddingLength: 1024 } }),
  }));
  return { model: modelId, embedding: JSON.parse(new TextDecoder().decode(answer.body)).embedding, piece };
}
