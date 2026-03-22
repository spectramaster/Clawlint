import { existsSync, readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
import { parseJson5 } from '../utils/json5.js';

// ─────────────────────────────────────────────
// OpenClaw config types
// ─────────────────────────────────────────────

export interface AgentEntry {
  id: string;
  name?: string;
  [key: string]: unknown;
}

export interface KeychainEntry {
  service: string;
  account?: string;
  [key: string]: unknown;
}

export interface ChannelBinding {
  id: string;
  agentId?: string;
  [key: string]: unknown;
}

export interface OpenClawConfig {
  agents?: {
    list?: AgentEntry[];
  };
  keychain?: KeychainEntry[];
  channels?: ChannelBinding[];
  [key: string]: unknown;
}

export interface CronJob {
  name?: string;
  agentId?: string;
  sessionTarget?: string;
  schedule?: { expr?: string };
  [key: string]: unknown;
}

export type ScanStatus = 'ok' | 'missing' | 'invalid';

export interface ScanDiagnostic {
  file: string;
  message: string;
}

export interface ScanOptions {
  envFilePaths?: string[];
}

// ─────────────────────────────────────────────
// Scan result
// ─────────────────────────────────────────────

export interface ScanResult {
  root: string;
  /** Parsed openclaw.json, or null if absent / unparseable */
  openclawConfig: OpenClawConfig | null;
  openclawConfigStatus: ScanStatus;
  /** Parsed cron/jobs.json, or null if absent / unparseable */
  cronJobs: CronJob[] | null;
  cronJobsStatus: ScanStatus;
  /** Names of directories present inside agents/ */
  agentDirs: string[];
  /** Map from agent dir name to list of filenames inside that dir */
  agentFiles: Map<string, string[]>;
  /**
   * Map from env-file basename (e.g. "openclaw-env.sh") to Set of exported
   * variable names parsed from that file.
   */
  envFiles: Map<string, Set<string>>;
  /** Configured env-file targets scanned from disk. */
  envFileTargets: string[];
  /** Parse-level diagnostics discovered before lint rules run. */
  diagnostics: ScanDiagnostic[];
}

// ─────────────────────────────────────────────
// Scanner
// ─────────────────────────────────────────────

/**
 * Scan an OpenClaw root directory and return a structured ScanResult.
 * This is the only place we touch the filesystem; rules consume the ScanResult.
 */
export function scanFilesystem(root: string, options: ScanOptions = {}): ScanResult {
  const envFileTargets = dedupeEnvFilePaths(options.envFilePaths);
  const openclawConfigResult = loadOpenClawConfig('openclaw.json', join(root, 'openclaw.json'));
  const cronJobsResult = loadCronJobs('cron/jobs.json', join(root, 'cron', 'jobs.json'));
  const { agentDirs, agentFiles } = scanAgentsDir(join(root, 'agents'));
  const envFiles = scanEnvFiles(root, envFileTargets);
  const diagnostics = [
    ...buildDiagnostics(openclawConfigResult),
    ...buildDiagnostics(cronJobsResult),
  ];

  return {
    root,
    openclawConfig: openclawConfigResult.value,
    openclawConfigStatus: openclawConfigResult.status,
    cronJobs: cronJobsResult.value,
    cronJobsStatus: cronJobsResult.status,
    agentDirs,
    agentFiles,
    envFiles,
    envFileTargets,
    diagnostics,
  };
}

// ─────────────────────────────────────────────
// Internal helpers
// ─────────────────────────────────────────────

interface FileLoadResult<T> {
  status: ScanStatus;
  value: T | null;
  file: string;
  message?: string;
}

function loadOpenClawConfig(displayPath: string, filePath: string): FileLoadResult<OpenClawConfig> {
  const parsed = loadJson5File<unknown>(displayPath, filePath);
  if (parsed.status !== 'ok') {
    return parsed as FileLoadResult<OpenClawConfig>;
  }

  if (!isPlainRecord(parsed.value)) {
    return {
      status: 'invalid',
      value: null,
      file: displayPath,
      message: 'Expected a top-level object in openclaw.json',
    };
  }

  return {
    status: 'ok',
    value: parsed.value as OpenClawConfig,
    file: displayPath,
  };
}

function loadJson5File<T>(displayPath: string, filePath: string): FileLoadResult<T> {
  if (!existsSync(filePath)) {
    return { status: 'missing', value: null, file: displayPath };
  }

  try {
    return {
      status: 'ok',
      value: parseJson5(readFileSync(filePath, 'utf-8')) as T,
      file: displayPath,
    };
  } catch (error) {
    return {
      status: 'invalid',
      value: null,
      file: displayPath,
      message: toErrorMessage(error),
    };
  }
}

function loadCronJobs(displayPath: string, filePath: string): FileLoadResult<CronJob[]> {
  const parsed = loadJson5File<unknown>(displayPath, filePath);
  if (parsed.status !== 'ok') {
    return parsed as FileLoadResult<CronJob[]>;
  }

  if (!Array.isArray(parsed.value)) {
    return {
      status: 'invalid',
      value: null,
      file: displayPath,
      message: 'Expected a top-level array of cron jobs',
    };
  }

  return {
    status: 'ok',
    value: parsed.value as CronJob[],
    file: displayPath,
  };
}

function scanAgentsDir(agentsDir: string): {
  agentDirs: string[];
  agentFiles: Map<string, string[]>;
} {
  const agentDirs: string[] = [];
  const agentFiles = new Map<string, string[]>();

  if (!existsSync(agentsDir)) return { agentDirs, agentFiles };

  for (const entry of readdirSync(agentsDir)) {
    const entryPath = join(agentsDir, entry);
    if (statSync(entryPath).isDirectory()) {
      agentDirs.push(entry);
      const files = readdirSync(entryPath).filter((f) =>
        statSync(join(entryPath, f)).isFile(),
      );
      agentFiles.set(entry, files);
    }
  }

  return { agentDirs, agentFiles };
}

/**
 * Parse exported variable names from shell env files.
 * Supports two patterns:
 *   export VAR_NAME="value"
 *   security find-generic-password -s VAR_NAME  (Keychain recovery scripts)
 */
function scanEnvFiles(root: string, targets: string[]): Map<string, Set<string>> {
  const envFiles = new Map<string, Set<string>>();

  for (const fileName of targets) {
    const filePath = join(root, fileName);
    if (existsSync(filePath)) {
      envFiles.set(fileName, parseEnvFile(readFileSync(filePath, 'utf-8')));
    }
  }

  return envFiles;
}

function buildDiagnostics<T>(result: FileLoadResult<T>): ScanDiagnostic[] {
  if (result.status !== 'invalid' || !result.message) {
    return [];
  }

  return [{ file: result.file, message: result.message }];
}

function dedupeEnvFilePaths(paths?: string[]): string[] {
  const defaults = ['openclaw-env.sh', 'secrets.sh'];
  return [...new Set(paths && paths.length > 0 ? paths : defaults)];
}

function toErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  return String(error);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseEnvFile(content: string): Set<string> {
  const vars = new Set<string>();

  for (const rawLine of content.split('\n')) {
    const line = rawLine.trim();
    if (line.startsWith('#') || !line) continue;

    // Pattern: export VAR_NAME="value"
    const exportMatch = line.match(/^export\s+([A-Za-z_][A-Za-z0-9_]*)\s*=/);
    if (exportMatch) {
      vars.add(exportMatch[1]);
      continue;
    }

    // Pattern: security ... -s VAR_NAME (macOS Keychain disaster-recovery scripts)
    const secMatch = line.match(/security\s+\S+\s+.*-s\s+["']?([A-Za-z_][A-Za-z0-9_]*)["']?/);
    if (secMatch) {
      vars.add(secMatch[1]);
    }
  }

  return vars;
}
