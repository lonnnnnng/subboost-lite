import { zstdCompressSync } from "node:zlib";
import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchBytes = vi.hoisted(() => vi.fn());
vi.mock("./source-import", () => ({ fetchRuleSetBytesDirect: fetchBytes }));

import { detectRemoteRuleSet } from "./rule-set-detection";

describe("detectRemoteRuleSet", () => {
  beforeEach(() => fetchBytes.mockReset());

  it.each([[0, "domain"], [1, "ipcidr"]] as const)("根据压缩 MRS 文件头识别行为类型 %s", async (kind, behavior) => {
    fetchBytes.mockResolvedValue(zstdCompressSync(Buffer.from([0x4d, 0x52, 0x53, 0x01, kind])));
    await expect(detectRemoteRuleSet("https://rules.example/custom.mrs?token=a")).resolves.toEqual({
      name: "custom",
      path: "https://rules.example/custom.mrs?token=a",
      format: "mrs",
      behavior,
    });
  });

  it("根据文本内容保留 text 与 classical 边界", async () => {
    fetchBytes.mockResolvedValue(new TextEncoder().encode("DOMAIN-SUFFIX,example.com\nIP-CIDR,10.0.0.0/8,no-resolve"));
    await expect(detectRemoteRuleSet("https://rules.example/custom.list")).resolves.toMatchObject({
      format: "text",
      behavior: "classical",
    });
  });

  it("拒绝无效 MRS 头部和带凭据的规则集 URL", async () => {
    fetchBytes.mockResolvedValue(zstdCompressSync(Buffer.from("wrong")));
    await expect(detectRemoteRuleSet("https://rules.example/custom.mrs")).rejects.toThrow("MRS");
    await expect(detectRemoteRuleSet("https://user:password@rules.example/custom.list")).rejects.toThrow("有效");
  });
});
