import { expect, test } from "vitest";
import { isPicture } from "@/lib/pictures";

test("only a file that begins as a photo does is one, whatever comes after", () => {
  const file = (start: string) => isPicture(Buffer.from(`${start}<svg xmlns="http://www.w3.org/2000/svg"/>`, "latin1"));
  const size = "\0\0\0\x20";
  for (const start of [
    "\xff\xd8\xff\xe0",
    "\x89PNG\r\n\x1a\n",
    "GIF89a",
    "RIFF\n\r\n\0WEBPVP8 ",
    `${size}ftypavif`,
    // An iPhone's: sharp says what it is, and the page how to send another.
    `${size}ftypheic`,
    `${size}ftypmif1`,
  ])
    expect(file(start), start).toBe(true);
  for (const start of ["", " ", "II*\0", "%PDF-1.7", "RIFF\0\0\0\0WAVE", `${size}ftypmp42`, "x\xff\xd8\xff"])
    expect(file(start), start).toBe(false);
  expect(isPicture(Buffer.alloc(0))).toBe(false);
});
