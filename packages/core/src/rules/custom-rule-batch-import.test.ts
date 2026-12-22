import { describe, expect, it } from "vitest";
import { parseCustomRuleBatchImport } from "./custom-rule-batch-import";

const defaults = {
  defaultType: "DOMAIN-SUFFIX" as const,
  defaultTarget: "DIRECT",
  defaultNoResolve: false,
  targetOptions: ["DIRECT"],
  existingRules: [],
};

describe("parseCustomRuleBatchImport resource bounds", () => {
  it("rejects oversized batch text before creating preview rows", () => {
    const result = parseCustomRuleBatchImport({ ...defaults, text: "x".repeat(1024 * 1024 + 1) });
    expect(result).toMatchObject({ readyCount: 0, errorCount: 1, canImport: false });
    expect(result.items[0]?.message).toContain("1 MiB");
  });

  it("rejects excessive lines and very long individual rules", () => {
    const tooManyLines = parseCustomRuleBatchImport({ ...defaults, text: "example.com\n".repeat(10_000) });
    expect(tooManyLines.items[0]?.message).toContain("10000 行");
    const longLine = parseCustomRuleBatchImport({ ...defaults, text: "a".repeat(8_193) });
    expect(longLine.items[0]?.message).toContain("8192 字符");
  });
});
