import type { LintContext, LintResult, RuleDefinition } from '../config/loader.js';

/**
 * Rule: cross-refs
 *
 * Validates consistency of agent IDs across openclaw.json, the filesystem,
 * cron/jobs.json, and channel bindings.
 *
 * Checks:
 *   1. Every agent ID in openclaw.json has a directory on disk
 *   2. Every agent directory on disk is declared in openclaw.json (orphan check)
 *   3. Every cron job's agentId refers to a declared agent
 *   4. Every channel binding's agentId refers to a declared agent
 */
export const crossRefsRule: RuleDefinition = {
  id: 'cross-refs',
  name: 'Cross-File Reference Consistency',
  description:
    'Checks that agent IDs, cron agentIds, and channel binding agentIds are consistent across openclaw.json, the filesystem, and cron/jobs.json.',

  async run(ctx: LintContext): Promise<LintResult[]> {
    const results: LintResult[] = [];
    const { config, scan } = ctx;
    const refs = config.cross_references ?? {};

    if (scan.openclawConfigStatus === 'invalid') {
      return results;
    }

    const declaredAgents = new Set(
      (scan.openclawConfig?.agents?.list ?? []).map((a) => a.id),
    );

    // ── 1. Declared agents must have directories ─────────────────────────
    if (refs.agent_dirs !== false) {
      for (const agentId of declaredAgents) {
        if (!scan.agentDirs.includes(agentId)) {
          results.push({
            rule: 'cross-refs/agent-dir',
            severity: 'error',
            message: `Agent "${agentId}" is in openclaw.json but no directory exists at agents/${agentId}/`,
            actual: agentId,
            expected: `agents/${agentId}/ to exist on disk`,
            file: 'openclaw.json',
            fixable: false,
          });
        }
      }
    }

    // ── 2. Orphan agent directories ──────────────────────────────────────
    if (refs.agent_dirs !== false) {
      for (const dirName of scan.agentDirs) {
        if (!declaredAgents.has(dirName)) {
          results.push({
            rule: 'cross-refs/orphan-dir',
            severity: 'warn',
            message: `Directory agents/${dirName}/ exists on disk but is not declared in openclaw.json`,
            actual: `agents/${dirName}/ exists`,
            expected: `agents/${dirName}/ to be declared in openclaw.json`,
            file: `agents/${dirName}/`,
            fixable: false,
          });
        }
      }
    }

    // ── 3. Cron job agentIds must be declared ────────────────────────────
    if (refs.cron_agent_ids !== false && scan.cronJobsStatus !== 'invalid') {
      for (const job of scan.cronJobs ?? []) {
        if (job.agentId !== undefined && !declaredAgents.has(job.agentId)) {
          results.push({
            rule: 'cross-refs/cron-agent-id',
            severity: 'error',
            message: `Cron job "${job.name ?? '(unnamed)'}" references agentId "${job.agentId}" which is not in openclaw.json`,
            actual: job.agentId,
            expected: `one of: ${[...declaredAgents].join(', ') || '(none declared)'}`,
            file: 'cron/jobs.json',
            fixable: false,
          });
        }
      }
    }

    // ── 4. Channel binding agentIds must be declared ─────────────────────
    if (refs.binding_agent_ids !== false) {
      for (const binding of scan.openclawConfig?.channels ?? []) {
        if (binding.agentId !== undefined && !declaredAgents.has(binding.agentId)) {
          results.push({
            rule: 'cross-refs/binding-agent-id',
            severity: 'error',
            message: `Channel binding "${binding.id}" references agentId "${binding.agentId}" which is not in openclaw.json`,
            actual: binding.agentId,
            expected: `one of: ${[...declaredAgents].join(', ') || '(none declared)'}`,
            file: 'openclaw.json',
            fixable: false,
          });
        }
      }
    }

    return results;
  },
};
