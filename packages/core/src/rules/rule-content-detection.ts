import { CORE_SCHEMA, load } from "js-yaml";
import type { RuleSetBehavior } from "../types/config";
import { isCustomRuleType } from "./custom-rule-utils";

export const RULE_CONTENT_MAX_BYTES = 10 * 1024 * 1024;
export const RULE_CONTENT_MAX_ENTRIES = 100_000;
const MAX_LINE_LENGTH = 8_192;
const INVALID_CONTENT = "无法识别规则文件，请使用有效的 text 或 Mihomo YAML 规则集";

function ipVersion(value: string): 0 | 4 | 6 {
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(value)) {
    return value.split(".").every((part) => Number(part) <= 255 && (part === "0" || !part.startsWith("0"))) ? 4 : 0;
  }
  if (!value.includes(":") || /[\[\]%/\s]/.test(value)) return 0;
  try {
    return new URL(`http://[${value}]/`).hostname.startsWith("[") ? 6 : 0;
  } catch {
    return 0;
  }
}

function validCidr(value: string, requiredVersion?: 4 | 6): boolean {
  const parts = value.split("/");
  const address = parts[0] ?? "";
  const prefix = parts[1] ?? "";
  const version = ipVersion(address);
  return parts.length === 2 && Boolean(version) && (!requiredVersion || requiredVersion === version) &&
    /^\d{1,3}$/.test(prefix) && Number(prefix) <= (version === 4 ? 32 : 128);
}

function validDomain(value: string, allowPatterns = true): boolean {
  if (!value || value.length > 253 || ipVersion(value) || /^[\d.]+$/.test(value)) return false;
  const domain = allowPatterns ? value.replace(/^(?:\+\.|\.)/, "") : value;
  return domain.split(".").every((label) =>
    Boolean(label) && label.length <= 63 &&
    (allowPatterns && label === "*" || /^[a-z\d_](?:[a-z\d_-]*[a-z\d_])?$/i.test(label))
  );
}

function validPort(value: string): boolean {
  return value.split("/").every((part) => {
    const bounds = part.split("-");
    return bounds.length <= 2 && bounds.every((bound) => /^\d{1,5}$/.test(bound) && Number(bound) <= 65535) &&
      (bounds.length === 1 || Number(bounds[0]) <= Number(bounds[1]));
  });
}

function validClassical(value: string): boolean {
  const [rawType, rawPattern, option, extra] = value.split(",").map((part) => part.trim());
  if (!isCustomRuleType(rawType ?? "") || !rawPattern || extra !== undefined) return false;
  if (option !== undefined && !(option === "no-resolve" && ["IP-CIDR", "IP-CIDR6", "GEOIP"].includes(rawType ?? ""))) return false;
  switch (rawType) {
    case "DOMAIN":
    case "DOMAIN-SUFFIX": return validDomain(rawPattern, false);
    case "IP-CIDR": return validCidr(rawPattern, 4);
    case "IP-CIDR6": return validCidr(rawPattern, 6);
    case "GEOIP":
    case "GEOSITE": return /^[a-z\d_@!-]+$/i.test(rawPattern);
    case "DST-PORT":
    case "SRC-PORT": return validPort(rawPattern);
    case "DOMAIN-KEYWORD": return !/[\s/:<>\[\]{}]/.test(rawPattern);
    case "PROCESS-NAME": return !/[\r\n\0]/.test(rawPattern);
    default: return false;
  }
}

function detectBehavior(entries: string[]): RuleSetBehavior | null {
  if (entries.every((entry) => validCidr(entry))) return "ipcidr";
  if (entries.every((entry) => validDomain(entry))) return "domain";
  if (entries.every(validClassical)) return "classical";
  return null;
}

/**
 * long: 规则集必须先按实际内容定出编码与行为，避免生成器将普通文本或 classical 误标成 MRS。
 */
export function detectRuleContent(content: string): { format: "yaml" | "text"; behavior: RuleSetBehavior } {
  if (new TextEncoder().encode(content).byteLength > RULE_CONTENT_MAX_BYTES) {
    throw new Error("规则文件超过 10 MiB 限制");
  }

  const normalized = content.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffd]/.test(normalized)) throw new Error(INVALID_CONTENT);
  const lines = normalized.split("\n");
  if (lines.length > RULE_CONTENT_MAX_ENTRIES + 1) throw new Error("规则条目超过 100000 条限制");
  if (lines.some((line) => line.length > MAX_LINE_LENGTH)) throw new Error("规则文件包含过长的行");

  const meaningful = lines.map((line) => line.trim()).filter((line) => line && !line.startsWith("#"));
  if (meaningful.length > RULE_CONTENT_MAX_ENTRIES) throw new Error("规则条目超过 100000 条限制");
  let entries = meaningful;
  let format: "yaml" | "text" = "text";

  if (!detectBehavior(meaningful)) {
    format = "yaml";
    try {
      // long: 深度和合并键上限在构造对象时生效，避免导入复杂 YAML 时消耗无界内存。
      const boundedOptions = { schema: CORE_SCHEMA, maxDepth: 32, maxTotalMergeKeys: 0 } as Parameters<typeof load>[1];
      const document = load(normalized, boundedOptions);
      if (!document || typeof document !== "object" || Array.isArray(document)) throw new Error(INVALID_CONTENT);
      const record = document as Record<string, unknown>;
      if (Object.keys(record).length !== 1 || !Array.isArray(record.payload) || !record.payload.every((entry) => typeof entry === "string")) {
        throw new Error(INVALID_CONTENT);
      }
      entries = record.payload.map((entry) => (entry as string).trim());
    } catch {
      throw new Error(INVALID_CONTENT);
    }
  }

  if (!entries.length || entries.length > RULE_CONTENT_MAX_ENTRIES || entries.some((entry) => !entry || entry.length > MAX_LINE_LENGTH)) {
    throw new Error(INVALID_CONTENT);
  }
  const behavior = detectBehavior(entries);
  if (!behavior) throw new Error(INVALID_CONTENT);
  return { format, behavior };
}
