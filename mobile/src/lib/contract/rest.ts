/**
 * REST v1 DTO types for the remote contract.
 *
 * Design §7: BASE = /api/remote/v1. All endpoints except pairing/complete
 * require a valid device Cookie. Response bodies NEVER carry credential,
 * token, apiKey, RemoteToken or cookie fields — the Cookie is the sole device
 * credential carrier. Pairing code appears ONLY in PairingCompleteRequest.
 */
import type { APIVersion, CLIType, DeviceID, Seq, SessionID, SessionState } from './scalars';

/**
 * 保留稳定引用常量（与后端 internal/remote/contract/rest.go 严格对齐）：
 *   · AGY_NATIVE_PROVIDER_REF / AGY_NATIVE_PRESET_REF：Antigravity 本机认证
 *   · OPENCODE_GLOBAL_PRESET_REF：OpenCode 使用全局配置
 */
export const AGY_NATIVE_PROVIDER_REF = 'agy/native';
export const AGY_NATIVE_PRESET_REF = 'agy/native/default';
export const OPENCODE_GLOBAL_PRESET_REF = 'opencode/global';

export interface DeviceSummary {
  id: DeviceID;
  name: string;
  pairedAt: string; // RFC3339 UTC 'Z'
}

export interface CLIAvailability {
  cliType: CLIType;
  available: boolean; // required; false is meaningful (no omitempty)
}

interface LaunchPathOption {
  path: string;
  label: string;
}

interface LaunchProviderOption {
  ref: string;
  label: string;
  kind?: string;
  defaultModel?: string;
}

interface LaunchPresetOption {
  ref: string;
  label: string;
  providerRef?: string;
  modelRef?: string;
}

interface LaunchDefaults {
  providerRef?: string;
  presetRef?: string;
  modelRef?: string;
  shellRef?: string;
}

interface CLILaunchSettings {
  cliType: CLIType;
  providers: LaunchProviderOption[];
  presets: LaunchPresetOption[];
  defaults?: LaunchDefaults;
}

export interface LaunchSettings {
  workdirs: LaunchPathOption[];
  shells: LaunchPathOption[];
  clis: CLILaunchSettings[];
}

export interface HostSummary {
  apiVersion: APIVersion;
  serverVersion: string;
  cliAvailability: CLIAvailability[]; // one entry per frozen CLI type
  launchSettings?: LaunchSettings;
}

export interface PairingCompleteResponse {
  device: DeviceSummary;
  host: HostSummary;
}

/**
 * ControlSnapshot — four-variant discriminated union on `state`. deviceName is
 * REQUIRED only when state === 'other' and MUST be absent otherwise.
 */
export type ControlSnapshot =
  | { state: 'other'; deviceName: string }
  | { state: 'none' | 'you' | 'desktop'; deviceName?: never };

export interface SessionSummary {
  id: SessionID;
  title: string;
  cliType: CLIType;
  state: SessionState;
  control: ControlSnapshot;
  lastActivityAt: string; // RFC3339 UTC 'Z'
}

/** SessionDetail extends the summary with authorized-device detail fields. */
export interface SessionDetail extends SessionSummary {
  workdir: string; // lowercase per P6 freeze (NOT workDir)
  startedAt: string; // RFC3339 UTC 'Z'
  earliestSeq: Seq; // required even when 0 (empty-history sentinel)
  latestSeq: Seq; // required even when 0
}

/** SessionList — GET /sessions top-level array. Empty list MUST be `[]` (design §5.3). */
export type SessionList = SessionSummary[];

/** CreateSessionRequest — cliType required; workdir optional (host default). */
export interface CreateSessionRequest {
  cliType: CLIType;
  workdir?: string;
  providerRef?: string;
  presetRef?: string;
  modelRef?: string;
  shellRef?: string;
}

/**
 * ConfirmActionRequest — confirm MUST be literal true; false/omitted/null is
 * bad_request. Protocol-level intent; does not replace frontend PG-06 confirm.
 */
export interface ConfirmActionRequest {
  confirm: true;
}

// ---------------------------------------------------------------------------
// Production endpoint manifest (addendum §6.1). The sole consumer-importable
// 10-endpoint surface; consumers must NOT copy path strings.
// ---------------------------------------------------------------------------
type RestMethod = 'GET' | 'POST' | 'DELETE';

export interface RestEndpoint {
  readonly method: RestMethod;
  readonly path: string; // relative to REST_BASE_PATH
  readonly successStatus: 200 | 201 | 204;
}

export const V1_REST_ENDPOINTS = [
  { method: 'POST', path: '/pairing/complete', successStatus: 201 },
  { method: 'GET', path: '/host/summary', successStatus: 200 },
  { method: 'GET', path: '/sessions', successStatus: 200 },
  { method: 'GET', path: '/sessions/{id}', successStatus: 200 },
  { method: 'POST', path: '/sessions', successStatus: 201 },
  { method: 'POST', path: '/sessions/{id}/stop', successStatus: 200 },
  { method: 'POST', path: '/sessions/{id}/restart', successStatus: 200 },
  { method: 'DELETE', path: '/sessions/{id}', successStatus: 204 },
  { method: 'POST', path: '/sessions/{id}/control/acquire', successStatus: 200 },
  { method: 'POST', path: '/sessions/{id}/control/release', successStatus: 200 },
] as const satisfies readonly RestEndpoint[];

/**
 * Named endpoint handles consumed by clients (Minor-01). These are direct
 * references INTO the frozen manifest above — consumers must import these
 * (or index V1_REST_ENDPOINTS themselves) instead of copying method/path
 * strings, so a contract change cannot silently drift from the client.
 */
export const V1_ENDPOINT_PAIRING_COMPLETE: RestEndpoint = V1_REST_ENDPOINTS[0];
export const V1_ENDPOINT_HOST_SUMMARY: RestEndpoint = V1_REST_ENDPOINTS[1];
// Session endpoints (design §5.2 indices 2-9). Same additive handle pattern as
// index 0/1 — direct references INTO the frozen manifest, never copied values.
export const V1_ENDPOINT_SESSIONS_LIST: RestEndpoint = V1_REST_ENDPOINTS[2];
export const V1_ENDPOINT_SESSION_DETAIL: RestEndpoint = V1_REST_ENDPOINTS[3];
export const V1_ENDPOINT_SESSION_CREATE: RestEndpoint = V1_REST_ENDPOINTS[4];
export const V1_ENDPOINT_SESSION_STOP: RestEndpoint = V1_REST_ENDPOINTS[5];
export const V1_ENDPOINT_SESSION_RESTART: RestEndpoint = V1_REST_ENDPOINTS[6];
export const V1_ENDPOINT_SESSION_REMOVE: RestEndpoint = V1_REST_ENDPOINTS[7];
export const V1_ENDPOINT_CONTROL_ACQUIRE: RestEndpoint = V1_REST_ENDPOINTS[8];
export const V1_ENDPOINT_CONTROL_RELEASE: RestEndpoint = V1_REST_ENDPOINTS[9];

// ---------------------------------------------------------------------------
// WebUI 状态契约（C2 冻结：GET /api/remote/v1/session/{id}/webui）
// ---------------------------------------------------------------------------

export type WebUIState = 'probing' | 'available' | 'unavailable' | 'ended' | 'unknown';

export interface SessionWebUIStatus {
  state: WebUIState;
  url?: string;
}

export const V1_ENDPOINT_SESSION_WEBUI: RestEndpoint = {
  method: 'GET',
  path: '/session/{id}/webui',
  successStatus: 200,
};

export const V1_ENDPOINT_SESSIONS_WEBUI: RestEndpoint = {
  method: 'GET',
  path: '/sessions/{id}/webui',
  successStatus: 200,
};

