import "server-only";
import path from "node:path";
import * as ort from "onnxruntime-node";
import sharp, { type Sharp } from "sharp";

/**
 * Turns a photo into numbers that can be compared, so the closest pieces can be found.
 *
 * DINOv2 small (Meta, Apache 2.0; the file is in model/) runs inside the app: no outside
 * service. Photos arrive as the square from the camera guide. The model looks twice, at
 * the middle of the square (the piece) and at the whole square; the middle counts more,
 * because hands and counters around the piece differ from photo to photo.
 *
 * Change MODEL whenever anything here changes: fingerprints with another name are never
 * compared, so saved photos must then be done again (scripts/refingerprint.mts).
 */
export const MODEL = "dinov2-small-2";
const SIDE = 224, MIDDLE = 0.68, WEIGHT = { middle: 0.85, whole: 0.53 };
const MEAN = [0.485, 0.456, 0.406], SPREAD = [0.229, 0.224, 0.225];

let session: Promise<ort.InferenceSession> | undefined;
const load = () => (session ??= ort.InferenceSession.create(path.join(process.cwd(), "model", "dinov2-small.onnx")));

async function look(photo: Sharp) {
  const rgb = await photo.resize(SIDE, SIDE, { fit: "fill" }).removeAlpha().toColourspace("srgb").raw().toBuffer();
  const input = new Float32Array(3 * SIDE * SIDE);
  for (let i = 0; i < SIDE * SIDE; i++) for (let c = 0; c < 3; c++) input[c * SIDE * SIDE + i] = (rgb[i * 3 + c] / 255 - MEAN[c]) / SPREAD[c];
  const model = await load();
  const out = await model.run({ [model.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, SIDE, SIDE]) });
  const all = out[model.outputNames[0]];
  const summary = Array.from((all.data as Float32Array).subarray(0, all.dims[2]));
  const length = Math.hypot(...summary) || 1;
  return summary.map((v) => v / length);
}

/** `square` is a square photo with the piece in the middle. */
export async function fingerprint(square: Buffer) {
  const { width = 0 } = await sharp(square).metadata();
  const size = Math.round(width * MIDDLE), edge = Math.floor((width - size) / 2);
  const middle = await look(sharp(square).extract({ left: edge, top: edge, width: size, height: size }));
  const whole = await look(sharp(square));
  return { model: MODEL, embedding: [...middle.map((v) => v * WEIGHT.middle), ...whole.map((v) => v * WEIGHT.whole)] };
}

/** Any photo to an upright square of at most 1024: the middle, as the camera guide already sends. */
export async function toSquare(photo: Buffer) {
  const upright = await sharp(photo).rotate().flatten({ background: "#fff" }).toBuffer({ resolveWithObject: true });
  const side = Math.min(upright.info.width, upright.info.height);
  return sharp(upright.data).resize(Math.min(side, 1024), Math.min(side, 1024), { fit: "cover" }).jpeg({ quality: 86 }).toBuffer();
}
