/** The kinds of HEIF there are: AVIF, and an iPhone's photo, which sharp recognises, though it can't open it. */
const heif = /^ftyp(?:avi[fs]|hei[cfmsx]|hev[cmsx]|m[is]f1)$/;

/**
 * Whether an uploaded file begins as a photo does: as what phones, cameras and browsers
 * save. sharp opens far more (SVG, TIFF and other formats), whichever a file turns out to
 * be, so uploads are asked this before it sees them. Not sharp.block, which would be for
 * the whole app: Next.js draws the pages' share images from SVG with it.
 */
export function isPicture(file: Buffer): boolean {
  const start = file.subarray(0, 12).toString("latin1");
  return (
    start.startsWith("\xff\xd8\xff") || // JPEG
    start.startsWith("\x89PNG\r\n\x1a\n") ||
    /^GIF8[79]a/.test(start) ||
    /^RIFF[^]{4}WEBP/.test(start) ||
    heif.test(start.slice(4))
  );
}
