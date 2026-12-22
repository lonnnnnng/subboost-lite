export const MAX_SUBSCRIPTION_CONTENT_BYTES = 10 * 1024 * 1024;
export const MAX_SUBSCRIPTION_LINES = 100_000;
export const MAX_SUBSCRIPTION_NODES = 10_000;

/**
 * long: 在预处理、YAML 解码和协议逐行解析前限制输入规模，避免大文件或超长行占满浏览器内存。
 */
export function getSubscriptionContentLimitError(content: string): string | null {
  if (content.length > MAX_SUBSCRIPTION_CONTENT_BYTES) return "订阅内容超过 10 MiB 限制";
  let bytes = 0;
  let lines = 1;
  for (let index = 0; index < content.length; index += 1) {
    const code = content.charCodeAt(index);
    if (code <= 0x7f) bytes += 1;
    else if (code <= 0x7ff) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff && index + 1 < content.length &&
        content.charCodeAt(index + 1) >= 0xdc00 && content.charCodeAt(index + 1) <= 0xdfff) {
      bytes += 4;
      index += 1;
    } else bytes += 3;
    if (bytes > MAX_SUBSCRIPTION_CONTENT_BYTES) return "订阅内容超过 10 MiB 限制";

    if (code === 10 || (code === 13 && content.charCodeAt(index + 1) !== 10)) {
      lines += 1;
    }
    if (lines > MAX_SUBSCRIPTION_LINES) {
      return "订阅内容超过 100000 行限制";
    }
  }
  return null;
}

export function createSubscriptionLimitResult(message: string) {
  return {
    nodes: [],
    errors: [message],
    totalParsed: 0,
    totalFailed: 1,
  };
}
