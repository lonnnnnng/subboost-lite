import { createServer, type Server } from "node:http";
import { brotliCompressSync, deflateSync, gzipSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import { requestPinnedBytes } from "./pinned-http";

const servers: Server[] = [];

async function serve(content: Uint8Array, encoding?: string): Promise<{ url: string; close: () => Promise<void> }> {
  const server = createServer((_request, response) => {
    if (encoding) response.setHeader("Content-Encoding", encoding);
    response.end(content);
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test server did not bind to a TCP port");
  return {
    url: `http://127.0.0.1:${address.port}/rules`,
    close: () => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
  };
}

async function fetchBytes(url: string, maxBytes: number) {
  return requestPinnedBytes({
    url,
    addresses: ["127.0.0.1"],
    method: "GET",
    userAgent: "subboost-test",
    maxBytes,
    signal: new AbortController().signal,
  });
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
});

describe("requestPinnedBytes", () => {
  it.each([
    ["gzip", (value: Buffer) => gzipSync(value)],
    ["deflate", (value: Buffer) => deflateSync(value)],
    ["br", (value: Buffer) => brotliCompressSync(value)],
  ] as const)("解压 %s 响应并返回原始字节", async (encoding, compress) => {
    const content = Buffer.from("DOMAIN-SUFFIX,example.com\n");
    const server = await serve(compress(content), encoding);
    const response = await fetchBytes(server.url, 1024);
    expect(Buffer.from(response.content).toString()).toBe(content.toString());
    await server.close();
  });

  it("按解压后的体积限制压缩响应，阻止压缩炸弹占用内存", async () => {
    const server = await serve(gzipSync(Buffer.alloc(1024 * 1024, 65)), "gzip");
    await expect(fetchBytes(server.url, 1024)).rejects.toThrow("configured byte limit");
    await server.close();
  });
});
