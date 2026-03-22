import { describe, it, expect } from 'vitest';
import { crossRefsRule } from '../src/rules/cross-refs.js';
import { makeCtx } from './helpers.js';

describe('cross-refs rule', () => {
  describe('valid-setup', () => {
    it('reports no cross-reference issues for a compliant setup', async () => {
      const ctx = makeCtx('valid-setup');
      const results = await crossRefsRule.run(ctx);
      expect(results.filter((r) => r.severity === 'error')).toHaveLength(0);
    });
  });

  describe('drift-cross-refs', () => {
    it('reports error when cron job agentId is not declared', async () => {
      const ctx = makeCtx('drift-cross-refs');
      const results = await crossRefsRule.run(ctx);
      const cronErrors = results.filter((r) => r.rule === 'cross-refs/cron-agent-id');
      expect(cronErrors.length).toBeGreaterThan(0);
      expect(cronErrors[0].severity).toBe('error');
      expect(cronErrors[0].actual).toBe('ghost-agent');
    });

    it('reports error when channel binding agentId is not declared', async () => {
      const ctx = makeCtx('drift-cross-refs');
      const results = await crossRefsRule.run(ctx);
      const bindingErrors = results.filter((r) => r.rule === 'cross-refs/binding-agent-id');
      expect(bindingErrors.length).toBeGreaterThan(0);
      expect(bindingErrors[0].severity).toBe('error');
      expect(bindingErrors[0].actual).toBe('nonexistent-agent');
    });

    it('reports warning for orphan agent directories', async () => {
      const ctx = makeCtx('drift-cross-refs');
      const results = await crossRefsRule.run(ctx);
      const orphanWarnings = results.filter((r) => r.rule === 'cross-refs/orphan-dir');
      expect(orphanWarnings.length).toBeGreaterThan(0);
      expect(orphanWarnings[0].severity).toBe('warn');
      // orphan-agent dir exists but not in openclaw.json
      expect(orphanWarnings.some((w) => w.message.includes('orphan-agent'))).toBe(true);
    });

    it('marks cross-ref issues as not fixable (requires human decision)', async () => {
      const ctx = makeCtx('drift-cross-refs');
      const results = await crossRefsRule.run(ctx);
      const errors = results.filter((r) => r.severity === 'error');
      expect(errors.every((r) => r.fixable === false)).toBe(true);
    });
  });

  describe('invalid openclaw fixture', () => {
    it('does not emit derived cross-reference errors when openclaw.json is malformed', async () => {
      const ctx = makeCtx('invalid-openclaw');
      const results = await crossRefsRule.run(ctx);
      expect(results).toHaveLength(0);
    });
  });
});
