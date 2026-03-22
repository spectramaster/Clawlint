// cron-parser is a CommonJS module; use default import for ESM compatibility
import cronParser from 'cron-parser';
const { parseExpression } = cronParser;
import type { LintContext, LintResult, RuleDefinition } from '../config/loader.js';

/**
 * Rule: cron
 *
 * Validates cron/jobs.json structural integrity:
 *   1. Each job has a name field
 *   2. No duplicate job names
 *   3. schedule.expr is present and is a valid cron expression
 *   4. Each job has agentId or sessionTarget (warn if missing)
 *
 * Note: agentId cross-reference validity (does the agent exist?) is handled
 * by the cross-refs rule to avoid duplicate reporting.
 */
export const cronRule: RuleDefinition = {
  id: 'cron',
  name: 'Cron Job Validity',
  description:
    'Validates cron/jobs.json: required fields, valid cron expressions, and no duplicate names.',

  async run(ctx: LintContext): Promise<LintResult[]> {
    const results: LintResult[] = [];
    const { scan } = ctx;

    if (!scan.cronJobs || scan.cronJobsStatus === 'invalid') return results;

    const seenNames = new Map<string, number>(); // name → first occurrence index

    for (let i = 0; i < scan.cronJobs.length; i++) {
      const job = scan.cronJobs[i];
      const label = `job[${i}]${job.name ? ` ("${job.name}")` : ''}`;

      // ── 1. Name field required ───────────────────────────────────────
      if (!job.name) {
        results.push({
          rule: 'cron/missing-name',
          severity: 'error',
          message: `Cron ${label} is missing a "name" field`,
          file: 'cron/jobs.json',
          fixable: false,
        });
      } else {
        // ── 2. Duplicate name check ────────────────────────────────────
        if (seenNames.has(job.name)) {
          results.push({
            rule: 'cron/duplicate-name',
            severity: 'error',
            message: `Duplicate cron job name "${job.name}" (first seen at index ${seenNames.get(job.name)}, repeated at index ${i})`,
            actual: job.name,
            file: 'cron/jobs.json',
            fixable: false,
          });
        } else {
          seenNames.set(job.name, i);
        }
      }

      // ── 3. Valid cron expression ─────────────────────────────────────
      const expr = job.schedule?.expr;
      if (expr === undefined || expr === null || expr === '') {
        results.push({
          rule: 'cron/missing-schedule',
          severity: 'error',
          message: `Cron ${label} is missing schedule.expr`,
          file: 'cron/jobs.json',
          fixable: false,
        });
      } else if (!isValidCronExpression(expr)) {
        results.push({
          rule: 'cron/invalid-expression',
          severity: 'error',
          message: `Cron ${label} has an invalid schedule expression: "${expr}"`,
          actual: expr,
          expected: 'a valid cron expression, e.g. "0 9 * * *"',
          file: 'cron/jobs.json',
          fixable: false,
        });
      }

      // ── 4. Must have agentId or sessionTarget ───────────────────────
      if (!job.agentId && !job.sessionTarget) {
        results.push({
          rule: 'cron/missing-target',
          severity: 'warn',
          message: `Cron ${label} has neither agentId nor sessionTarget — who will run this job?`,
          file: 'cron/jobs.json',
          fixable: false,
        });
      }
    }

    return results;
  },
};

function isValidCronExpression(expr: string): boolean {
  try {
    parseExpression(expr);
    return true;
  } catch {
    return false;
  }
}
