import { createServer, request as httpRequest, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { gzipSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import { isPublicAddress, safeFetch, type Transport } from "../lib/safe-fetch";

const servers: Server[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    server.close();
  }
});

/** A server on this machine, reached as if it were on the internet; `asked` is every host looked up. */
async function internet(answer: RequestListener, names: Record<string, string> = {}) {
  const server = createServer(answer);
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  const asked: string[] = [];
  const transport: Transport = {
    lookup: (hostname, callback) => {
      asked.push(hostname);
      callback(null, [{ address: names[hostname] ?? "93.184.216.34", family: 4 }]);
    },
    // Goes through the real lookup first, as a connection does, then to the test's server.
    request: (options, onResponse) =>
      httpRequest(
        {
          ...options,
          port,
          lookup: (hostname, wanted, callback) =>
            options.lookup!(hostname, { ...wanted, all: false }, (error) =>
              error
                ? callback(error, "", 4)
                : wanted.all
                  ? (callback as unknown as (e: null, a: object[]) => void)(null, [{ address: "127.0.0.1", family: 4 }])
                  : callback(null, "127.0.0.1", 4),
            ),
        },
        onResponse,
      ),
  };
  return { transport, asked };
}

describe("isPublicAddress", () => {
  it.each(["93.184.216.34", "1.1.1.1", "172.32.0.1", "2606:4700:4700::1111"])("%s is public", (address) =>
    expect(isPublicAddress(address)).toBe(true),
  );
  it.each([
    "127.0.0.1",
    "0.0.0.0",
    "10.1.2.3",
    "172.17.0.2",
    "192.168.1.1",
    "100.64.0.1",
    "169.254.169.254",
    "224.0.0.1",
    "255.255.255.255",
    "::1",
    "::",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "64:ff9b::7f00:1",
    "fe80::1",
    "fd00::1",
    "ff02::1",
    "2002:7f00:1::",
    "2001:db8::1",
    "localhost",
    "",
  ])("%s isn't", (address) => expect(isPublicAddress(address)).toBe(false));
});

describe("safeFetch", () => {
  const limits = { maxBytes: 1000, timeoutMs: 2000 };

  it("reads a page, unzipped", async () => {
    const { transport } = await internet((_request, response) => {
      response.setHeader("Content-Encoding", "gzip");
      response.end(gzipSync("Olá"));
    });
    const page = await safeFetch("https://example.com/a", limits, transport);
    expect(page).toMatchObject({ status: 200, url: "https://example.com/a" });
    expect(page.body.toString("utf8")).toBe("Olá");
  });

  it.each([
    "http://example.com/",
    "file:///etc/passwd",
    "https://127.0.0.1/",
    "https://2130706433/",
    "https://0x7f.1/",
    "https://[::1]/",
    "https://[::ffff:10.0.0.1]/",
    "https://user:pass@example.com/",
    "https://example.com:5432/",
    "nonsense",
  ])("refuses %s without asking anyone", async (address) => {
    const { transport, asked } = await internet((_request, response) => response.end("secret"));
    await expect(safeFetch(address, limits, transport)).rejects.toMatchObject({ reason: "address" });
    expect(asked).toEqual([]);
  });

  it("refuses a public name with a private address", async () => {
    const { transport } = await internet((_request, response) => response.end("secret"), {
      "inside.example": "172.18.0.2",
    });
    await expect(safeFetch("https://inside.example/", limits, transport)).rejects.toMatchObject({ reason: "address" });
  });

  it("follows redirects, each checked again", async () => {
    const { transport, asked } = await internet(
      (request, response) => {
        if (request.url === "/old") return response.writeHead(301, { Location: "https://b.example/new" }).end();
        if (request.url === "/in") return response.writeHead(302, { Location: "https://inside.example/" }).end();
        if (request.url === "/ip") return response.writeHead(302, { Location: "https://169.254.169.254/" }).end();
        if (request.url === "/plain") return response.writeHead(302, { Location: "http://b.example/" }).end();
        if (request.url === "/loop") return response.writeHead(302, { Location: "/loop" }).end();
        response.end("here");
      },
      { "inside.example": "10.0.0.5" },
    );
    const page = await safeFetch("https://a.example/old", limits, transport);
    expect([page.url, page.body.toString()]).toEqual(["https://b.example/new", "here"]);
    expect(asked).toEqual(["a.example", "b.example"]);
    for (const path of ["in", "ip", "plain"])
      await expect(safeFetch(`https://a.example/${path}`, limits, transport)).rejects.toMatchObject({
        reason: "address",
      });
    await expect(safeFetch("https://a.example/loop", limits, transport)).rejects.toMatchObject({
      reason: "unreachable",
    });
  });

  it("stops at the size limit, counted unzipped, and at the time limit", async () => {
    const { transport } = await internet((request, response) => {
      if (request.url === "/slow") return void response.write("a");
      if (request.url === "/zip") response.setHeader("Content-Encoding", "gzip");
      response.end(request.url === "/zip" ? gzipSync("a".repeat(100_000)) : "a".repeat(1001));
    });
    for (const path of ["big", "zip"])
      await expect(safeFetch(`https://a.example/${path}`, limits, transport)).rejects.toMatchObject({
        reason: "too-large",
      });
    await expect(safeFetch("https://a.example/slow", { ...limits, timeoutMs: 200 }, transport)).rejects.toMatchObject({
      reason: "timeout",
    });
  });

  it("knows the tests' own servers only in the tests of the whole site", async () => {
    const { transport } = await internet((_request, response) => response.end("x"), { "local-80.test": "127.0.0.1" });
    await expect(safeFetch("https://local-80.test/", limits, transport)).rejects.toMatchObject({ reason: "address" });
  });
});
