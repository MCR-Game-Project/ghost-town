// Shrink a photo to a JPEG of at most 250 KB, about 1600 pixels on the long
// side. Re-encoding through a canvas also drops EXIF and GPS. Used by the
// upload form. The server only accepts the JPEG that comes out of this.

export const TARGET_BYTES = 250 * 1024;
export const MAX_EDGE = 1600;
export const SOURCE_MAX_BYTES = 20 * 1024 * 1024;
const QUALITIES = [0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.55, 0.5, 0.45, 0.4];

function isHeic(file) {
  return /heic|heif/i.test(file.type || "") || /\.hei[cf]$/i.test(file.name || "");
}

function openError(file) {
  if (isHeic(file)) {
    return new Error("This phone or browser can't open HEIC photos. Please save it as a JPEG and try again.");
  }
  return new Error("That file could not be opened as a photo. Please send a JPEG, PNG or WebP.");
}

async function loadImage(file) {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      // Fall through to an <img>, which some browsers can still decode.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(openError(file));
      img.src = url;
    });
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function makeCanvas(width, height) {
  if (typeof OffscreenCanvas === "function") return new OffscreenCanvas(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

async function encodeJpeg(canvas, quality) {
  if (canvas.convertToBlob) return canvas.convertToBlob({ type: "image/jpeg", quality });
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The photo could not be saved as a JPEG."))), "image/jpeg", quality);
  });
}

function fit(width, height, edge) {
  const long = Math.max(width, height);
  const scale = long > edge ? edge / long : 1;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

// Returns { blob, width, height, quality, bytes } for a JPEG of at most 250 KB.
export async function toUploadJpeg(file) {
  if (file.size > SOURCE_MAX_BYTES) {
    throw new Error("That photo is too large to open. Please use a smaller photo.");
  }
  const image = await loadImage(file);
  const sourceW = image.width;
  const sourceH = image.height;
  if (!sourceW || !sourceH) {
    image.close?.();
    throw openError(file);
  }

  let best = null;
  let edge = Math.min(MAX_EDGE, Math.max(sourceW, sourceH));
  try {
    while (edge >= 320) {
      const { width, height } = fit(sourceW, sourceH, edge);
      const canvas = makeCanvas(width, height);
      const ctx = canvas.getContext("2d", { alpha: false });
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(image, 0, 0, width, height);
      for (const quality of QUALITIES) {
        const blob = await encodeJpeg(canvas, quality);
        if (!best || blob.size < best.bytes) best = { blob, width, height, quality, bytes: blob.size };
        if (blob.size <= TARGET_BYTES) return best;
      }
      edge = Math.floor(edge * 0.8);
    }
  } finally {
    image.close?.();
  }
  if (best && best.bytes <= TARGET_BYTES) return best;
  throw new Error("This photo could not be reduced to 250 KB. Please try a simpler photo or a JPEG.");
}
