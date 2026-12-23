import type { APIRequestContext } from "@playwright/test";
import { readZip } from "./zip";

/** Download my data's files, by name (data.json, profile-picture.webp, photos/…). */
export async function exportedFiles(request: APIRequestContext): Promise<Map<string, Buffer>> {
  const response = await request.get("/api/account/export");
  if (!response.ok()) throw new Error(`Download my data answered ${response.status()}`);
  return readZip(await response.body());
}

/** What its data.json has. */
export const exportedData = async (request: APIRequestContext) =>
  JSON.parse((await exportedFiles(request)).get("data.json")!.toString("utf8"));
