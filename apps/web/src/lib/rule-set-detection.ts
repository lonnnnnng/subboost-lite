import { createZstdDecompress } from "node:zlib";
import { detectRuleContent } from "@subboost/core/rules/rule-content-detection";
import { fetchRuleSetBytesDirect } from "./source-import";

export type DetectedRuleSet = {
  name: string;
  path: string;
  format: "mrs" | "yaml" | "text";
  behavior: "domain" | "ipcidr" | "classical";
};

async function detectMrsBehavior(bytes: Uint8Array): Promise<"domain" | "ipcidr"> {
  const header = Buffer.alloc(5);
  // long: MRS 使用 Zstandard 压缩，仅读取解压后的固定头部即可判断类型，限制解压输出避免压缩炸弹。
  const options = { chunkSize: 64, readableHighWaterMark: header.length } as Parameters<typeof createZstdDecompress>[0];
  const decoder = createZstdDecompress(options);
  let offset = 0;
  try {
    decoder.end(bytes);
    for await (const chunk of decoder) {
      offset += (chunk as Buffer).copy(header, offset);
      if (offset >= header.length) {
        decoder.destroy();
        break;
      }
    }
  } catch {
    throw new Error("无法识别 MRS 规则文件");
  }
  if (offset === header.length && header.toString("latin1", 0, 4) === "MRS\x01") {
    if (header[4] === 0) return "domain";
    if (header[4] === 1) return "ipcidr";
  }
  throw new Error("MRS 头部无效或行为类型不受支持");
}

function parseRuleSetUrl(input: string): { name: string; path: string; pathname: string } {
  const path = input.trim();
  let url: URL;
  try {
    url = new URL(path);
  } catch {
    throw new Error("请输入有效的规则集 HTTP/HTTPS 链接");
  }
  if (path.length > 8192 || !["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error("请输入有效的规则集 HTTP/HTTPS 链接");
  }
  let pathname: string;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    throw new Error("规则集链接的文件名编码无效");
  }
  const filename = pathname.split("/").pop() ?? "";
  const name = filename.replace(/\.(mrs|yaml|yml|txt|list)$/i, "") || url.hostname;
  return { name, path, pathname };
}

export async function detectRemoteRuleSet(url: string, signal?: AbortSignal): Promise<DetectedRuleSet> {
  const parsed = parseRuleSetUrl(url);
  const bytes = await fetchRuleSetBytesDirect(parsed.path, signal);
  if (/\.mrs$/i.test(parsed.pathname)) {
    return {
      name: parsed.name,
      path: parsed.path,
      format: "mrs",
      behavior: await detectMrsBehavior(bytes),
    };
  }
  const detected = detectRuleContent(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  return { name: parsed.name, path: parsed.path, ...detected };
}
