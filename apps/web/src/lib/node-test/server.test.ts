import { describe, expect, it } from "vitest";
import type { NodeTestRequestItem } from "./types";
import { haveUniqueNodeTestKeys, testNodeBatch } from "./server";

const first: NodeTestRequestItem = {
  key: "source:0",
  node: { name: "one", type: "http", server: "node.example", port: 443 } as NodeTestRequestItem["node"],
};

describe("node test request keys", () => {
  it("identifies duplicate keys before result maps can overwrite node records", () => {
    expect(haveUniqueNodeTestKeys([first, { ...first, node: { ...first.node, name: "two" } }])).toBe(false);
    expect(haveUniqueNodeTestKeys([first, { ...first, key: "source:1" }])).toBe(true);
  });

  it("rejects duplicate keys before starting network work", async () => {
    await expect(testNodeBatch([first, { ...first }], "latency")).rejects.toThrow("节点测试请求包含重复 key");
  });
});
