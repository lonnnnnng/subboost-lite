import { createConnection, isIP, type Socket } from "node:net";
import type { ParsedNode } from "@subboost/core/types/node";
import { resolvePublicHost } from "../public-host";
import { DEFAULT_NODE_TEST_TIMEOUT_MS, type TcpProbeResult } from "./types";

const DEFAULT_TCP_TIMEOUT_MS = DEFAULT_NODE_TEST_TIMEOUT_MS;

export type TcpProbeDependencies = {
  resolveHost?: typeof resolvePublicHost;
  connect?: (options: { host: string; port: number; family: 4 | 6 }) => Socket;
  now?: () => number;
};

function publicProbeError(error: unknown): string {
  const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
  if (code === "ECONNREFUSED") return "连接被拒绝";
  if (code === "ETIMEDOUT") return "连接超时";
  if (code === "ENETUNREACH" || code === "EHOSTUNREACH") return "网络不可达";
  return "无法建立 TCP 连接";
}

async function connectAddress(
  address: string,
  port: number,
  timeoutMs: number,
  dependencies: TcpProbeDependencies
): Promise<number> {
  const now = dependencies.now ?? Date.now;
  const connect = dependencies.connect ?? ((options) => createConnection(options));
  const startedAt = now();

  return await new Promise<number>((resolve, reject) => {
    const socket = connect({ host: address, port, family: isIP(address) === 6 ? 6 : 4 });
    let settled = false;
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      callback();
    };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(() => resolve(Math.max(1, Math.round(now() - startedAt)))));
    socket.once("timeout", () => finish(() => reject(Object.assign(new Error("timeout"), { code: "ETIMEDOUT" }))));
    socket.once("error", (error) => finish(() => reject(error)));
  });
}

export async function probeNodeTcp(
  node: ParsedNode,
  dependencies: TcpProbeDependencies = {},
  timeoutMs = DEFAULT_TCP_TIMEOUT_MS
): Promise<TcpProbeResult> {
  const server = typeof node.server === "string" ? node.server.trim() : "";
  const port = Number(node.port);
  if (!server || !Number.isInteger(port) || port < 1 || port > 65535) {
    return { status: "unreachable", error: "节点服务器或端口无效" };
  }

  const now = dependencies.now ?? Date.now;
  const deadline = now() + timeoutMs;
  let addresses: string[];
  let resolveTimer: ReturnType<typeof setTimeout> | undefined;
  try {
    // long: 公网域名解析可能比 socket 等待更久，解析阶段也要受同一节点预算约束，避免慢 DNS 让整批检测一直挂起。
    const resolution = (dependencies.resolveHost ?? resolvePublicHost)(server);
    const resolutionTimeout = new Promise<never>((_resolve, reject) => {
      resolveTimer = setTimeout(() => reject(Object.assign(new Error("timeout"), { code: "ETIMEDOUT" })), timeoutMs);
    });
    addresses = await Promise.race([resolution, resolutionTimeout]);
  } catch (error) {
    const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
    if (code === "ETIMEDOUT") return { status: "unreachable", error: "连接超时" };
    return { status: "blocked", error: error instanceof Error ? error.message : "节点地址安全校验失败" };
  } finally {
    if (resolveTimer) clearTimeout(resolveTimer);
  }

  let lastError: unknown;
  for (const address of addresses) {
    const remainingMs = Math.floor(deadline - now());
    if (remainingMs <= 0) break;
    try {
      // long: 多个公网 A/AAAA 记录共享一次节点超时预算，避免每个地址都重新等待完整时长导致批量任务被成倍拖慢。
      const latencyMs = await connectAddress(address, port, remainingMs, dependencies);
      return { status: "reachable", latencyMs, pinnedServer: address };
    } catch (error) {
      lastError = error;
    }
  }
  return {
    status: "unreachable",
    pinnedServer: addresses[0],
    error: lastError ? publicProbeError(lastError) : "连接超时",
  };
}

export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const run = async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index], index);
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, concurrency), items.length) }, run));
  return results;
}
