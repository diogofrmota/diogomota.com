import "server-only";
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { request as httpRequest, type IncomingMessage, type RequestOptions } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP } from "node:net";
import type { Readable } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import { testHooksEnabled } from "./test-hooks";

// Fetching a web address someone typed (a recipe's page, a calendar's link), from the
// server. The server can reach what they can't (the database, the machine's own
// services, the hosting company's network), so none of that may be fetched:
//
// - Only https, on its usual port, without a username or password in the address.
// - Only public addresses. The name is looked up once, every address it has is
//   checked, and the connection goes to those very ones: a name that answers
//   something else a moment later (DNS rebinding) gains nothing.
// - Each redirect is checked the same way, up to maxRedirects of them.
// - It stops at `maxBytes` (once unzipped) and after `timeoutMs`, redirects included.
//
// It sends no cookies and nothing about the user. The messages of its errors can
// be shown as they are. What to do with the status (a 404, a 304) is the caller's.
//
//   const page = await safeFetch(url, { maxBytes: 5_000_000, accept: "text/html" });
//   if (page.status !== 200) …
//   page.body.toString("utf8");
//
// In the e2e and integration tests, which have no internet (lib/test-hooks.ts),
// https://local-<port>.test/… is http://127.0.0.1:<port>/…, a server the test runs.

export class SafeFetchError extends Error {
  constructor(
    message: string,
    public reason: "address" | "unreachable" | "timeout" | "too-large",
  ) {
    super(message);
  }
}

export type SafeResponse = {
  /** The address it came from, after any redirects. */
  url: string;
  status: number;
  /** Header names in lower case. */
  headers: IncomingMessage["headers"];
  body: Buffer;
};

const maxRedirects = 5;
const userAgent = "Mozilla/5.0 (compatible; LinkImport/1.0)";

const blocked = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10], // carriers' and some hosts' internal networks
  ["127.0.0.0", 8],
  ["169.254.0.0", 16], // link-local, with the cloud's metadata service
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3], // multicast, reserved and broadcast
] as const)
  blocked.addSubnet(net, bits, "ipv4");
// Within 2000::/3, the only part of IPv6 that is public (below): these aren't,
// or carry an IPv4 address inside, which could be a private one.
for (const [net, bits] of [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
] as const)
  blocked.addSubnet(net, bits, "ipv6");
const publicIpv6 = new BlockList();
publicIpv6.addSubnet("2000::", 3, "ipv6");

/** Whether an IP address is on the public internet: not this machine, its network, or anything reserved. */
export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !blocked.check(address, "ipv4");
  if (family === 6) return publicIpv6.check(address, "ipv6") && !blocked.check(address, "ipv6");
  return false;
}

const refused = () => new SafeFetchError("That address can't be opened from here. Use a public https link.", "address");
const unreachable = () =>
  new SafeFetchError("Could not reach that site. Check the link, or try again later.", "unreachable");

/** What the tests replace. */
export type Transport = {
  request: (
    options: RequestOptions,
    onResponse: (response: IncomingMessage) => void,
  ) => ReturnType<typeof httpsRequest>;
  lookup: (hostname: string, callback: (error: Error | null, addresses: LookupAddress[]) => void) => void;
};
const internet: Transport = {
  request: httpsRequest,
  lookup: (hostname, callback) =>
    dnsLookup(hostname, { all: true }, (error, addresses) => callback(error, addresses ?? [])),
};

/** An https address that may be asked for, its name not looked up yet; throws for any other. */
function checkedUrl(text: string | URL, base?: URL): URL {
  let url: URL;
  try {
    url = new URL(text, base);
  } catch {
    throw refused();
  }
  // new URL() has turned every way of writing an IPv4 address (0x7f.1, 2130706433) into the usual one.
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (url.protocol !== "https:" || url.port || url.username || url.password || !host) throw refused();
  if (isIP(host) && !isPublicAddress(host)) throw refused();
  return url;
}

/** One request, to an address of the host's that has been checked. */
function ask(url: URL, headers: Record<string, string>, signal: AbortSignal, transport: Transport) {
  const local = testHooksEnabled() && /^local-(\d+)\.test$/.exec(url.hostname);
  return new Promise<IncomingMessage>((resolve, reject) => {
    const options: RequestOptions = {
      method: "GET",
      host: url.hostname.replace(/^\[|\]$/g, ""),
      path: url.pathname + url.search,
      headers,
      signal,
      // A connection of its own: none kept from an earlier request, whose address was checked then.
      agent: false,
      lookup: (hostname, { all }, callback) =>
        transport.lookup(hostname, (error, addresses) => {
          if (error || !addresses.length) return callback(error ?? unreachable(), "", 4);
          // One private address is enough to refuse: a public name has no reason for one.
          if (!addresses.every(({ address }) => isPublicAddress(address))) return callback(refused(), "", 4);
          if (all) (callback as unknown as (error: null, addresses: LookupAddress[]) => void)(null, addresses);
          else callback(null, addresses[0].address, addresses[0].family);
        }),
    };
    const request = local
      ? httpRequest({ ...options, host: "127.0.0.1", port: Number(local[1]), lookup: undefined }, resolve)
      : transport.request(options, resolve);
    request.on("error", reject);
    request.end();
  });
}

/** The body, unzipped, up to `maxBytes`. */
async function readBody(response: IncomingMessage, maxBytes: number): Promise<Buffer> {
  const encoding = response.headers["content-encoding"]?.trim().toLowerCase();
  const unzip =
    encoding === "gzip" || encoding === "x-gzip"
      ? createGunzip()
      : encoding === "br"
        ? createBrotliDecompress()
        : encoding === "deflate"
          ? createInflate()
          : null;
  if (unzip) response.on("error", (error) => unzip.destroy(error));
  const stream: Readable = unzip ? response.pipe(unzip) : response;
  const chunks: Buffer[] = [];
  let length = 0;
  try {
    for await (const chunk of stream as AsyncIterable<Buffer>) {
      length += chunk.length;
      if (length > maxBytes) throw new SafeFetchError("That page is too large to read.", "too-large");
      chunks.push(chunk);
    }
  } finally {
    response.destroy();
  }
  return Buffer.concat(chunks);
}

export async function safeFetch(
  address: string,
  {
    maxBytes,
    timeoutMs = 10_000,
    accept = "*/*",
    headers = {},
  }: {
    maxBytes: number;
    /** For all of it, redirects included. */
    timeoutMs?: number;
    accept?: string;
    /** More to send, such as If-None-Match. */
    headers?: Record<string, string>;
  },
  transport: Transport = internet,
): Promise<SafeResponse> {
  const signal = AbortSignal.timeout(timeoutMs);
  const sent = { "User-Agent": userAgent, Accept: accept, "Accept-Encoding": "gzip, br", ...headers };
  try {
    let url = checkedUrl(address);
    for (let redirects = 0; ; redirects++) {
      const response = await ask(url, sent, signal, transport);
      const status = response.statusCode ?? 0;
      const { location } = response.headers;
      if ([301, 302, 303, 307, 308].includes(status) && location) {
        response.destroy();
        if (redirects >= maxRedirects) throw unreachable();
        url = checkedUrl(location, url);
        continue;
      }
      return { url: url.href, status, headers: response.headers, body: await readBody(response, maxBytes) };
    }
  } catch (error) {
    if (error instanceof SafeFetchError) throw error;
    if (signal.aborted) throw new SafeFetchError("That site took too long to answer. Try again later.", "timeout");
    throw unreachable();
  }
}
