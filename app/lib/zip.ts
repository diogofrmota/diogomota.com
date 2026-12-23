import { crc32 } from "node:zlib";

export type ZipFile = { name: string; data: Uint8Array };

// A zip file's records (PKWARE's APPNOTE), with every file stored as it is: what
// goes in one here is mostly WebP photos, which don't get smaller. Up to 65,535
// files and 4 GB, which is more than an account can hold; past it, it throws.

const maxFiles = 0xffff;
const maxBytes = 0xffffffff;

/** The date and time as a zip has them: two 16-bit numbers, the time first. */
function dosTime(at: Date): number {
  const time = (at.getUTCHours() << 11) | (at.getUTCMinutes() << 5) | (at.getUTCSeconds() >> 1);
  const date = ((at.getUTCFullYear() - 1980) << 9) | ((at.getUTCMonth() + 1) << 5) | at.getUTCDate();
  return ((date << 16) | time) >>> 0;
}

/** The fields both of a file's headers have, from the version needed to the name's length. */
function fields(name: Buffer, data: Uint8Array, time: number): Buffer {
  const header = Buffer.alloc(24);
  header.writeUInt16LE(20, 0);
  header.writeUInt16LE(0x0800, 2); // The name is UTF-8.
  header.writeUInt16LE(0, 4); // Stored.
  header.writeUInt32LE(time, 6);
  header.writeUInt32LE(crc32(data), 10);
  header.writeUInt32LE(data.byteLength, 14);
  header.writeUInt32LE(data.byteLength, 18);
  header.writeUInt16LE(name.byteLength, 22);
  return header;
}

const signature = (value: number) => {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32LE(value);
  return bytes;
};

async function* records(files: AsyncIterable<ZipFile>, at: Date): AsyncGenerator<Uint8Array> {
  const time = dosTime(at);
  const directory: Buffer[] = [];
  let offset = 0;
  for await (const { name: text, data } of files) {
    const name = Buffer.from(text);
    const common = fields(name, data, time);
    const local = Buffer.concat([signature(0x04034b50), common, Buffer.alloc(2), name]);
    const rest = Buffer.alloc(16); // Extra field, comment, disk and attributes: none.
    rest.writeUInt32LE(offset, 12);
    directory.push(Buffer.concat([signature(0x02014b50), Buffer.from([20, 0]), common, rest, name]));
    offset += local.byteLength + data.byteLength;
    if (offset > maxBytes || directory.length > maxFiles) throw new Error("Too much for one zip file");
    yield local;
    yield data;
  }
  const entries = Buffer.concat(directory);
  const end = Buffer.alloc(18);
  end.writeUInt16LE(directory.length, 4);
  end.writeUInt16LE(directory.length, 6);
  end.writeUInt32LE(entries.byteLength, 8);
  end.writeUInt32LE(offset, 12);
  yield entries;
  yield Buffer.concat([signature(0x06054b50), end]);
}

/** `files` as a zip file, made as it is read: one of them in memory at a time. */
export function zipStream(files: AsyncIterable<ZipFile>, at = new Date()): ReadableStream<Uint8Array> {
  const parts = records(files, at);
  return new ReadableStream({
    async pull(controller) {
      const { done, value } = await parts.next();
      if (done) controller.close();
      else controller.enqueue(value);
    },
    async cancel() {
      await parts.return(undefined);
    },
  });
}
