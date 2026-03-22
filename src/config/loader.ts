import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { parseYaml } from '../utils/yaml.js';
import type { ScanResult } from '../scanner/filesystem.js';

// ─────────────────────────────────────────────
// Shared type definitions (used across all rules)
// ─────────────────────────────────────────────

export type Severity = 'error' | 'warn' | 'info';

/**
 * A single lint finding emitted by a rule.
 * `fix` is callable by `clawlint fix`; it is stripped before JSON serialization.
 */
export interface LintResult {
  rule: string;
  severity: Severity;
  message: string;
  actual?: string;
  expected?: string;
  file?: string;
  fixable: boolean;
  fix?: () => Promise<void>;
}

/** Context passed into every rule's `run()` function. */
export interface LintContext {
  root: string;
  config: ConventionsConfig;
  scan: ScanResult;
}

/** A registered rule with metadata and a run function. */
export interface RuleDefinition {
  id: string;
  name: string;
  description: string;
  run: (ctx: LintContext) => Promise<LintResult[]>;
}

// ─────────────────────────────────────────────
// .clawconventions.yml schema
// ─────────────────────────────────────────────

export interface NamingConfig {
  /** Regex for valid agent IDs, e.g. "^[a-z][a-z0-9-]*$" */
  agent_id?: string;
  /** Template for keychain service names, e.g. "openclaw.{service}" */
  keychain_service?: string;
  /** Template for env variable names, e.g. "OPENCLAW_{SERVICE}" */
  env_var?: string;
  /** Regex for valid cron job names */
  cron_job_id?: string;
}

export interface AgentFilesConfig {
  /** Files that MUST exist inside each agent directory (error if missing) */
  required?: string[];
  /** Files that SHOULD exist (warning if missing) */
  recommended?: string[];
}

export interface SecretTarget {
  type: 'env_file';
  path: string;
}

export interface SecretsConfig {
  /** Every secret must exist in all listed locations */
  must_exist_in?: SecretTarget[];
}

export interface CrossRefsConfig {
  /** Each agent ID in openclaw.json must have a directory on disk */
  agent_dirs?: boolean;
  /** Each cron job agentId must exist in the agents list */
  cron_agent_ids?: boolean;
  /** Each channel binding agentId must exist in the agents list */
  binding_agent_ids?: boolean;
}

export interface CustomCheck {
  name: string;
  description?: string;
  check: string;
  path: string;
  severity: Severity;
}

export interface ConventionsConfig {
  version: string;
  naming?: NamingConfig;
  agent_files?: AgentFilesConfig;
  secrets?: SecretsConfig;
  cross_references?: CrossRefsConfig;
  custom_checks?: CustomCheck[];
}

export interface ConfigDiagnostic {
  file: string;
  message: string;
}

export interface LoadedConfig {
  config: ConventionsConfig;
  diagnostics: ConfigDiagnostic[];
}

// ─────────────────────────────────────────────
// Sensible defaults (mirrors .clawconventions.example.yml)
// ─────────────────────────────────────────────

const DEFAULT_CONFIG: ConventionsConfig = {
  version: '1',
  naming: {
    agent_id: '^[a-z][a-z0-9-]*$',
    keychain_service: 'openclaw.{service}',
    env_var: 'OPENCLAW_{SERVICE}',
    cron_job_id: '^[a-z][a-z0-9-]*$',
  },
  agent_files: {
    required: ['agent.md', 'SOUL.md'],
    recommended: ['TOOLS.md', 'AGENTS.md'],
  },
  secrets: {
    must_exist_in: [
      { type: 'env_file', path: 'openclaw-env.sh' },
      { type: 'env_file', path: 'secrets.sh' },
    ],
  },
  cross_references: {
    agent_dirs: true,
    cron_agent_ids: true,
    binding_agent_ids: true,
  },
};

export function getSecretEnvFilePaths(config: ConventionsConfig): string[] {
  const defaults = ['openclaw-env.sh', 'secrets.sh'];
  const paths = config.secrets?.must_exist_in
    ?.filter((target) => target.type === 'env_file')
    .map((target) => target.path) ?? [];

  return [...new Set([...defaults, ...paths])];
}

export function loadConfigSafely(root: string, configPath?: string): LoadedConfig {
  const candidates = configPath
    ? [configPath]
    : [
        join(root, '.clawconventions.yml'),
        join(root, '.clawconventions.yaml'),
      ];

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      try {
        const raw = readFileSync(candidate, 'utf-8');
        const parsed = parseYaml(raw);
        if (!isPlainRecord(parsed)) {
          return {
            config: DEFAULT_CONFIG,
            diagnostics: [
              {
                file: candidate,
                message: 'Expected a top-level mapping/object in the conventions file',
              },
            ],
          };
        }
        return {
          config: mergeWithDefaults(DEFAULT_CONFIG, parsed as Partial<ConventionsConfig>),
          diagnostics: [],
        };
      } catch (error) {
        return {
          config: DEFAULT_CONFIG,
          diagnostics: [
            {
              file: candidate,
              message: toErrorMessage(error),
            },
          ],
        };
      }
    }
  }

  return { config: DEFAULT_CONFIG, diagnostics: [] };
}

// ─────────────────────────────────────────────
// Loader
// ─────────────────────────────────────────────

/**
 * Load conventions config from disk, falling back to defaults.
 * Searches `root/.clawconventions.yml` then `root/.clawconventions.yaml`.
 */
export function loadConfig(root: string, configPath?: string): ConventionsConfig {
  return loadConfigSafely(root, configPath).config;
}

function mergeWithDefaults(
  defaults: ConventionsConfig,
  overrides: Partial<ConventionsConfig>,
): ConventionsConfig {
  const naming = isPlainRecord(overrides.naming) ? overrides.naming : {};
  const agentFiles = isPlainRecord(overrides.agent_files) ? overrides.agent_files : {};
  const crossReferences = isPlainRecord(overrides.cross_references)
    ? overrides.cross_references
    : {};
  const secrets = isPlainRecord(overrides.secrets) ? overrides.secrets : {};

  return {
    ...defaults,
    ...overrides,
    naming: { ...defaults.naming, ...naming },
    agent_files: { ...defaults.agent_files, ...agentFiles },
    secrets: {
      must_exist_in:
        Array.isArray(secrets.must_exist_in)
          ? secrets.must_exist_in
          : defaults.secrets?.must_exist_in,
    },
    cross_references: {
      ...defaults.cross_references,
      ...crossReferences,
    },
  };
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
