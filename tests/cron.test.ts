import { describe, it, expect } from 'vitest';
import { join } from 'path';
import { loadConfig, getSecretEnvFilePaths } from '../src/config/loader.js';
import { scanFilesystem } from '../src/scanner/filesystem.js';
import { cronRule } from '../src/rules/cron.js';
import type { LintContext } from '../src/config/loader.js';
import type { CronJob } from '../src/scanner/filesystem.js';
import { FIXTURES, makeCtx } from './helpers.js';

/** Helper to inject custom cron jobs into a context */
function ctxWithJobs(root: string, cronJobs: CronJob[]): LintContext {
  const config = loadConfig(root);
  const scan = scanFilesystem(root, { envFilePaths: getSecretEnvFilePaths(config) });
  scan.cronJobs = cronJobs;
  scan.cronJobsStatus = 'ok';
  return { root, config, scan };
}

describe('cron rule', () => {
  describe('valid-setup', () => {
    it('reports no cron errors for valid jobs', async () => {
      const ctx = makeCtx('valid-setup');
      const results = await cronRule.run(ctx);
      expect(results.filter((r) => r.severity === 'error')).toHaveLength(0);
    });
  });

  describe('missing name', () => {
    it('reports error when a job has no name field', async () => {
      const root = join(FIXTURES, 'valid-setup');
      const ctx = ctxWithJobs(root, [
        { agentId: 'main-agent', schedule: { expr: '0 9 * * *' } },
      ]);
      const results = await cronRule.run(ctx);
      const nameErrors = results.filter((r) => r.rule === 'cron/missing-name');
      expect(nameErrors.length).toBeGreaterThan(0);
      expect(nameErrors[0].severity).toBe('error');
    });
  });

  describe('invalid cron expression', () => {
    it('reports error for a clearly invalid expression', async () => {
      const root = join(FIXTURES, 'valid-setup');
      const ctx = ctxWithJobs(root, [
        { name: 'bad-job', agentId: 'main-agent', schedule: { expr: 'not-a-cron' } },
      ]);
      const results = await cronRule.run(ctx);
      const exprErrors = results.filter((r) => r.rule === 'cron/invalid-expression');
      expect(exprErrors.length).toBeGreaterThan(0);
      expect(exprErrors[0].severity).toBe('error');
      expect(exprErrors[0].actual).toBe('not-a-cron');
    });

    it('does not report error for valid cron expressions', async () => {
      const root = join(FIXTURES, 'valid-setup');
      const validExpressions = ['0 9 * * *', '*/5 * * * *', '0 0 1 1 *', '0 12 * * 1-5'];
      for (const expr of validExpressions) {
        const ctx = ctxWithJobs(root, [
          { name: 'valid-job', agentId: 'main-agent', schedule: { expr } },
        ]);
        const results = await cronRule.run(ctx);
        const exprErrors = results.filter((r) => r.rule === 'cron/invalid-expression');
        expect(exprErrors, `Expected no errors for expr "${expr}"`).toHaveLength(0);
      }
    });
  });

  describe('duplicate names', () => {
    it('reports error for duplicate job names', async () => {
      const root = join(FIXTURES, 'valid-setup');
      const ctx = ctxWithJobs(root, [
        { name: 'daily-task', agentId: 'main-agent', schedule: { expr: '0 9 * * *' } },
        { name: 'daily-task', agentId: 'main-agent', schedule: { expr: '0 10 * * *' } },
      ]);
      const results = await cronRule.run(ctx);
      const dupErrors = results.filter((r) => r.rule === 'cron/duplicate-name');
      expect(dupErrors.length).toBeGreaterThan(0);
      expect(dupErrors[0].severity).toBe('error');
    });
  });

  describe('missing target', () => {
    it('warns when job has no agentId or sessionTarget', async () => {
      const root = join(FIXTURES, 'valid-setup');
      const ctx = ctxWithJobs(root, [
        { name: 'untargeted-job', schedule: { expr: '0 9 * * *' } },
      ]);
      const results = await cronRule.run(ctx);
      const targetWarns = results.filter((r) => r.rule === 'cron/missing-target');
      expect(targetWarns.length).toBeGreaterThan(0);
      expect(targetWarns[0].severity).toBe('warn');
    });
  });

  describe('drift-cross-refs fixture', () => {
    it('does not duplicate agentId errors already caught by cross-refs rule', async () => {
      // agentId validity is the responsibility of the cross-refs rule.
      // The cron rule only validates structural concerns (name, schedule, target).
      const ctx = makeCtx('drift-cross-refs');
      const results = await cronRule.run(ctx);
      expect(results.some((r) => r.message.includes('ghost-agent'))).toBe(false);
    });
  });

  describe('invalid cron fixture', () => {
    it('skips structural cron findings when the file cannot be parsed', async () => {
      const ctx = makeCtx('invalid-cron');
      const results = await cronRule.run(ctx);
      expect(results).toHaveLength(0);
    });
  });
});
