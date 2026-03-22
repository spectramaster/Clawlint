import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import type { LintContext, LintResult, RuleDefinition } from '../config/loader.js';

/**
 * Rule: naming
 *
 * Validates that agent IDs, environment variables, cron job names, and
 * keychain service names all follow the conventions declared in
 * .clawconventions.yml.
 */
export const namingRule: RuleDefinition = {
  id: 'naming',
  name: 'Naming Conventions',
  description:
    'Ensures agent IDs, env vars, cron job IDs, and keychain services follow configured naming patterns.',

  async run(ctx: LintContext): Promise<LintResult[]> {
    const results: LintResult[] = [];
    const { config, scan, root } = ctx;
    const naming = config.naming ?? {};

    // ── 1. Agent ID format ───────────────────────────────────────────────
    if (naming.agent_id && scan.openclawConfigStatus !== 'invalid') {
      const pattern = new RegExp(naming.agent_id);
      for (const agent of scan.openclawConfig?.agents?.list ?? []) {
        if (!pattern.test(agent.id)) {
          results.push({
            rule: 'naming/agent-id',
            severity: 'error',
            message: `Agent ID "${agent.id}" does not match pattern ${naming.agent_id}`,
            actual: agent.id,
            expected: `matching ${naming.agent_id}`,
            file: 'openclaw.json',
            fixable: false,
          });
        }
      }
    }

    // ── 2. Env var naming ────────────────────────────────────────────────
    if (naming.env_var) {
      // Build a regex from the template, e.g. "OPENCLAW_{SERVICE}" → /^OPENCLAW_[A-Z0-9_]+$/
      const prefix = naming.env_var.split('{SERVICE}')[0];
      const suffix = naming.env_var.split('{SERVICE}')[1] ?? '';
      const envPattern = new RegExp(
        `^${escapeRegex(prefix)}[A-Z0-9_]+${escapeRegex(suffix)}$`,
      );

      for (const [fileName, vars] of scan.envFiles) {
        for (const varName of vars) {
          if (!envPattern.test(varName)) {
            const corrected = canonicalizeEnvVarName(varName, prefix, suffix);
            const filePath = join(root, fileName);
            results.push({
              rule: 'naming/env-var',
              severity: 'warn',
              message: `Env var "${varName}" in ${fileName} does not match convention "${naming.env_var}"`,
              actual: varName,
              expected: corrected,
              file: fileName,
              fixable: true,
              fix: async () => {
                const content = readFileSync(filePath, 'utf-8');
                const fixed = rewriteEnvVarReferences(content, varName, corrected);
                writeFileSync(filePath, fixed, 'utf-8');
              },
            });
          }
        }
      }
    }

    // ── 3. Cron job name format ──────────────────────────────────────────
    if (naming.cron_job_id && scan.cronJobsStatus !== 'invalid') {
      const pattern = new RegExp(naming.cron_job_id);
      for (const job of scan.cronJobs ?? []) {
        if (job.name !== undefined && !pattern.test(job.name)) {
          results.push({
            rule: 'naming/cron-job-id',
            severity: 'error',
            message: `Cron job name "${job.name}" does not match pattern ${naming.cron_job_id}`,
            actual: job.name,
            expected: `matching ${naming.cron_job_id}`,
            file: 'cron/jobs.json',
            fixable: false,
          });
        }
      }
    }

    // ── 4. Keychain service naming ───────────────────────────────────────
    if (naming.keychain_service && scan.openclawConfigStatus !== 'invalid') {
      const prefix = naming.keychain_service.split('{service}')[0];

      for (const entry of scan.openclawConfig?.keychain ?? []) {
        if (!entry.service.startsWith(prefix)) {
          // Derive the expected name: strip any leading vendor-prefix pattern
          const bare = entry.service.replace(/^[^.\-_]+[-._]/, '');
          const expected = naming.keychain_service.replace('{service}', bare);
          results.push({
            rule: 'naming/keychain',
            severity: 'error',
            message: `Keychain service "${entry.service}" does not match convention "${naming.keychain_service}"`,
            actual: entry.service,
            expected,
            file: 'openclaw.json',
            fixable: false,
          });
        }
      }
    }

    return results;
  },
};

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function canonicalizeEnvVarName(varName: string, prefix: string, suffix: string): string {
  let serviceToken = varName;

  if (prefix && serviceToken.startsWith(prefix)) {
    serviceToken = serviceToken.slice(prefix.length);
  }

  if (suffix && serviceToken.endsWith(suffix)) {
    serviceToken = serviceToken.slice(0, -suffix.length);
  }

  const normalized = serviceToken
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');

  return `${prefix}${normalized || 'VALUE'}${suffix}`;
}

function rewriteEnvVarReferences(content: string, from: string, to: string): string {
  return content
    .replace(
      new RegExp(`(\\bexport\\s+)${escapeRegex(from)}(\\s*=)`, 'g'),
      `$1${to}$2`,
    )
    .replace(
      new RegExp(`(^|\\s)(-s\\s+["']?)${escapeRegex(from)}(["']?)`, 'gm'),
      (_match, leading: string, flag: string, quote: string) => `${leading}${flag}${to}${quote}`,
    );
}
