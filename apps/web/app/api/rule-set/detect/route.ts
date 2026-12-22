import { NextResponse } from "next/server";
import { isAllowedApiRequest } from "@/lib/api-access";
import { detectRemoteRuleSet } from "@/lib/rule-set-detection";

export const runtime = "nodejs";
const MAX_REQUEST_BYTES = 64 * 1024;

async function readRequestJson(request: Request): Promise<unknown> {
  if (!request.body) throw new Error("empty");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_REQUEST_BYTES) {
      await reader.cancel("request too large").catch(() => undefined);
      throw new RangeError("large");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

export async function POST(request: Request) {
  if (!isAllowedApiRequest(request)) {
    return NextResponse.json({ ok: false, error: "当前访问地址未获允许或请求不是同源" }, { status: 403 });
  }
  let body: unknown;
  try {
    body = await readRequestJson(request);
  } catch (error) {
    const tooLarge = error instanceof RangeError;
    return NextResponse.json({ ok: false, error: tooLarge ? "请求内容过大" : "请求格式无效" }, { status: tooLarge ? 413 : 400 });
  }
  const url = body && typeof body === "object" && !Array.isArray(body) && "url" in body && typeof body.url === "string"
    ? body.url.trim()
    : "";
  if (!url) return NextResponse.json({ ok: false, error: "请输入规则集 URL" }, { status: 400 });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 16_000);
  try {
    const detected = await detectRemoteRuleSet(url, AbortSignal.any([request.signal, controller.signal]));
    return NextResponse.json({ ok: true, ...detected }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ ok: false, error: "无法读取或识别规则集，请确认链接可访问且内容格式正确" }, { status: 422 });
  } finally {
    clearTimeout(timer);
  }
}
