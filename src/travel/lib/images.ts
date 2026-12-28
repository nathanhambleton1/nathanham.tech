// Travel photos are stored twice: a screen-sized copy and a small thumbnail.
// Originals are never uploaded, because storage and bandwidth are limited.

const FULL_SEGMENT = "/v2/full/";
const THUMB_SEGMENT = "/v2/thumb/";

export const FULL_MAX_PX = 2048;
export const THUMB_MAX_PX = 800;

export class UnreadableImageError extends Error {
  constructor(fileName: string) {
    super(`${fileName} can't be read here. Export it as a JPEG and try again.`);
    this.name = "UnreadableImageError";
  }
}

/** The thumbnail for a stored photo. Other URLs are returned unchanged. */
export function thumbUrl(url: string): string {
  return url.replace(FULL_SEGMENT, THUMB_SEGMENT);
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
}

async function encode(
  bitmap: ImageBitmap,
  maxPx: number,
  quality: number,
  type: "image/webp" | "image/jpeg"
): Promise<Blob | null> {
  const scale = Math.min(1, maxPx / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  if (type === "image/jpeg") {
    // JPEG has no transparency; without this, clear areas turn black.
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await toBlob(canvas, type, quality);
  // Browsers that can't write the requested format hand back a PNG instead.
  return blob?.type === type ? blob : null;
}

export interface PreparedImage {
  full: Blob;
  thumb: Blob;
  extension: "webp" | "jpg";
}

/** Shrink a picked file to the two sizes we store, turned the right way up. */
export async function prepareImage(file: File): Promise<PreparedImage> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new UnreadableImageError(file.name);
  }
  try {
    for (const [type, extension] of [
      ["image/webp", "webp"],
      ["image/jpeg", "jpg"],
    ] as const) {
      const full = await encode(bitmap, FULL_MAX_PX, 0.82, type);
      const thumb = full && (await encode(bitmap, THUMB_MAX_PX, 0.75, type));
      if (full && thumb) return { full, thumb, extension };
    }
  } finally {
    bitmap.close();
  }
  throw new UnreadableImageError(file.name);
}
