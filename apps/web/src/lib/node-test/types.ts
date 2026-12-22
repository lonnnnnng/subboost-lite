import type { ParsedNode } from "@subboost/core/types/node";

export const MAX_SPEED_TEST_NODES = 5;
export const DEFAULT_NODE_TEST_TIMEOUT_SECONDS = 8;
export const DEFAULT_NODE_TEST_TIMEOUT_MS = DEFAULT_NODE_TEST_TIMEOUT_SECONDS * 1000;

export type NodeTestMode = "latency" | "speed";

export type SpeedTestSource = "cloudflare" | "github" | "custom";

export type NodeTestRequestItem = {
  key: string;
  node: ParsedNode;
};

export type NodeTestRequest = {
  nodes: NodeTestRequestItem[];
  mode: NodeTestMode;
  durationSeconds?: number;
  speedConcurrency?: number;
  speedSource?: SpeedTestSource;
  speedUrl?: string;
  speedMaxDataMb?: number;
  probeTimeoutSeconds?: number;
  /** long: 兼容升级前仍打开的工作台标签页，同时复用为 TCP 和代理延迟探测超时。 */
  tcpTimeoutSeconds?: number;
};

export type TcpProbeResult = {
  status: "reachable" | "unreachable" | "blocked";
  latencyMs?: number;
  pinnedServer?: string;
  error?: string;
};

export type ProxyProbeResult = {
  status: "available" | "unavailable" | "unsupported" | "core-unavailable";
  latencyMs?: number;
  downloadCurrentMbps?: number;
  downloadSpeedMbps?: number;
  downloadSampleBytes?: number;
  downloadTransferredBytes?: number;
  downloadComplete?: boolean;
  downloadPeakMbps?: number;
  downloadStabilityPercent?: number;
  downloadDurationSeconds?: number;
  downloadSource?: SpeedTestSource;
  downloadStopReason?: "duration" | "data-limit" | "stream-error";
  downloadFailedStreams?: number;
  downloadSampleCount?: number;
  egressIp?: string;
  egressCountryCode?: string;
  egressProvider?: string;
  egressError?: string;
  error?: string;
};

export type NodeTestResult = {
  key: string;
  tcp: TcpProbeResult;
  proxy: ProxyProbeResult;
  testedAt: string;
};

export type NodeTestProgress = {
  type: "progress";
  mode: "speed";
  key: string;
  proxy: Pick<ProxyProbeResult, "status" | "downloadCurrentMbps" | "downloadPeakMbps" | "downloadSampleBytes" | "downloadTransferredBytes" | "downloadDurationSeconds">;
  testedAt: string;
};

export type NodeTestResultMessage = {
  type: "result";
  mode: NodeTestMode;
  result: NodeTestResult;
};

export type NodeTestStreamMessage =
  | NodeTestProgress
  | NodeTestResultMessage
  | ({ type: "complete" } & Extract<NodeTestApiResponse, { ok: true }>)
  | { type: "error"; error: string };

export type NodeTestApiResponse =
  | { ok: true; mode: NodeTestMode; results: NodeTestResult[]; coreVersion?: string }
  | { ok: false; error: string };
