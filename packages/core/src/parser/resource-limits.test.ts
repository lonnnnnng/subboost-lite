import { describe, expect, it } from "vitest";
import { getSubscriptionContentLimitError } from "./resource-limits";

describe("subscription parser resource limits", () => {
  it("measures UTF-8 bytes without allocating an encoded copy", () => {
    expect(getSubscriptionContentLimitError("界".repeat(3_500_000))).toBe("订阅内容超过 10 MiB 限制");
  });

  it("counts LF, CRLF, and legacy CR-only line endings", () => {
    expect(getSubscriptionContentLimitError("x\r".repeat(100_000))).toBe("订阅内容超过 100000 行限制");
    expect(getSubscriptionContentLimitError("x\r\n".repeat(100_000))).toBe("订阅内容超过 100000 行限制");
  });
});
