import { heicPhoto } from "./recipe-types";

// Making a photo smaller in the browser before it is sent: a phone's is 3 to 12
// MB, and the server keeps one of 1,600 px (lib/recipe-photos.ts). It also turns
// what only this browser can open, an iPhone's HEIC in Safari, into a JPEG. The
// server still checks and shrinks whatever arrives.

/** More than the server keeps, so making it smaller twice doesn't show. */
const longestSide = 2400;
/** A photo this small goes as it is. */
const smallEnough = 700 * 1024;

const isHeic = (file: File) => /^image\/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name);

/** The size to draw a photo at: the same shape, at most `longestSide` a side. */
export function shrunkSize(width: number, height: number) {
  const scale = Math.min(1, longestSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * The photo to send: a smaller JPEG, or the file itself when it is small already or
 * this browser can't open it (the server may, or says why not). An iPhone's that
 * this browser can't open is refused here, as the server can't either.
 */
export async function shrinkPhoto(file: File): Promise<File> {
  const heic = isHeic(file);
  if (!heic && file.size <= smallEnough) return file;
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const { width, height } = shrunkSize(image.naturalWidth, image.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d")!;
    context.imageSmoothingQuality = "high";
    // A JPEG has nothing see-through.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.88));
    if (!blob) throw new Error("The canvas gave no photo.");
    if (!heic && blob.size >= file.size) return file;
    return new File([blob], `${file.name.replace(/\.[^.]*$/, "") || "photo"}.jpg`, { type: "image/jpeg" });
  } catch {
    if (heic) throw new Error(heicPhoto);
    return file;
  } finally {
    URL.revokeObjectURL(url);
  }
}
