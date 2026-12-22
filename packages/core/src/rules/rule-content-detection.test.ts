import { describe, expect, it } from "vitest";
import { detectRuleContent } from "./rule-content-detection";

describe("detectRuleContent", () => {
  it("识别纯域名和 CIDR 文本，不混入规则行格式", () => {
    expect(detectRuleContent("example.com\n+.example.net\n# comment\n")).toEqual({ format: "text", behavior: "domain" });
    expect(detectRuleContent("192.168.0.0/16\n2001:db8::/32\n")).toEqual({ format: "text", behavior: "ipcidr" });
  });

  it("识别 classical 规则文本和 Mihomo payload YAML", () => {
    expect(detectRuleContent("DOMAIN-SUFFIX,example.com\nIP-CIDR,192.168.0.0/16,no-resolve")).toEqual({
      format: "text",
      behavior: "classical",
    });
    expect(detectRuleContent("payload:\n  - example.com\n  - example.net\n")).toEqual({
      format: "yaml",
      behavior: "domain",
    });
  });

  it("拒绝把混合规则、无效 YAML 或任意配置 YAML 误判为规则集", () => {
    expect(() => detectRuleContent("example.com\n192.168.0.0/16")).toThrow("无法识别规则文件");
    expect(() => detectRuleContent("proxies:\n  - name: node")).toThrow("无法识别规则文件");
    expect(() => detectRuleContent("payload:\n  - DOMAIN-SUFFIX,example.com,proxy\n")).toThrow("无法识别规则文件");
  });

  it("限制规则文件体积、条目数和单行长度", () => {
    expect(() => detectRuleContent("a".repeat(10 * 1024 * 1024 + 1))).toThrow("10 MiB");
    expect(() => detectRuleContent(Array.from({ length: 100_001 }, () => "a.example").join("\n"))).toThrow("100000 条");
    expect(() => detectRuleContent(`${"a".repeat(8193)}.example`)).toThrow("过长的行");
  });
});
