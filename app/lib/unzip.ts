// Reading a zip file in the browser (a Letterboxd or TV Time export): the files
// wanted, as text. lib/zip.ts writes them, on the server.
//
// A small zip can hold gigabytes (a zip bomb), so what comes out is counted as it
// does, whatever the zip says its files' sizes are, and too much stops it.

const maxFiles = 2000;
const maxFileBytes = 30 * 1024 * 1024;
const maxTotalBytes = 60 * 1024 * 1024;

/** Why a file can't be read, in words for the person who chose it. */
export class FileProblem extends Error {}
const damaged = () => new FileProblem("This zip file can’t be read. Download it again, or choose the CSV files in it.");
const tooMuch = () => new FileProblem("There is too much in this zip file. Choose the CSV files in it instead.");

/** Whether these bytes start as a zip file does. */
export const isZip = (bytes: Uint8Array) => bytes[0] === 0x50 && bytes[1] === 0x4b;

async function inflate(data: Uint8Array<ArrayBuffer>, limit: number): Promise<Uint8Array<ArrayBuffer>> {
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read().catch(() => {
      throw damaged();
    });
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      void reader.cancel().catch(() => {});
      throw tooMuch();
    }
    chunks.push(value);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

/** The zip's files that `wanted` says yes to, by their path in it; refused when one unpacks to more than `maxBytes`. */
export async function readZip(
  bytes: Uint8Array<ArrayBuffer>,
  wanted: (path: string) => boolean,
  maxBytes = maxFileBytes,
): Promise<{ name: string; text: string }[]> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // The end record, whose comment can be up to 64 KB, says where the list of files is.
  let end = bytes.byteLength - 22;
  const first = Math.max(0, end - 0xffff);
  while (end >= first && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < first || end < 0) throw damaged();
  const count = view.getUint16(end + 10, true);
  if (count > maxFiles) throw tooMuch();

  const files: { name: string; text: string }[] = [];
  let total = 0;
  let at = view.getUint32(end + 16, true);
  try {
    for (let i = 0; i < count; i++) {
      if (view.getUint32(at, true) !== 0x02014b50) throw damaged();
      const flags = view.getUint16(at + 8, true);
      const method = view.getUint16(at + 10, true);
      const packed = view.getUint32(at + 20, true);
      const nameLength = view.getUint16(at + 28, true);
      const offset = view.getUint32(at + 42, true);
      const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
      at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
      if (!wanted(name)) continue;
      // Encrypted, or packed in a way only few programs use.
      if (flags & 1 || (method !== 0 && method !== 8) || view.getUint32(offset, true) !== 0x04034b50) throw damaged();
      const start = offset + 30 + view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true);
      if (start + packed > bytes.byteLength) throw damaged();
      const data = bytes.subarray(start, start + packed);
      const limit = Math.min(maxBytes, maxTotalBytes - total);
      const content = method === 8 ? await inflate(data, limit) : data;
      if (content.byteLength > limit) throw tooMuch();
      total += content.byteLength;
      files.push({ name, text: new TextDecoder().decode(content) });
    }
  } catch (error) {
    // Read past its end: cut short.
    throw error instanceof RangeError ? damaged() : error;
  }
  return files;
}
