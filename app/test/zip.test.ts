import { describe, expect, test } from "vitest";
import { readZip } from "../e2e/zip";
import { zipStream, type ZipFile } from "@/lib/zip";

async function* these(files: ZipFile[]) {
  yield* files;
}
const made = async (files: ZipFile[]) => Buffer.from(await new Response(zipStream(these(files))).arrayBuffer());

describe("Download my data's zip", () => {
  test("has every file as it was, whatever its name and size", async () => {
    const photo = Buffer.from(Array.from({ length: 70_000 }, (_, i) => (i * 31) % 256));
    const files = readZip(
      await made([
        { name: "data.json", data: Buffer.from('{"name":"Água"}') },
        { name: "photos/pão-1.webp", data: photo },
        { name: "empty", data: Buffer.alloc(0) },
      ]),
    );
    expect([...files.keys()]).toEqual(["data.json", "photos/pão-1.webp", "empty"]);
    expect(files.get("data.json")!.toString()).toBe('{"name":"Água"}');
    expect(files.get("photos/pão-1.webp")!.equals(photo)).toBe(true);
    expect(files.get("empty")!.length).toBe(0);
  });

  test("with nothing in it is still a zip", async () => {
    expect((await made([])).length).toBe(22);
    expect(readZip(await made([])).size).toBe(0);
  });
});
