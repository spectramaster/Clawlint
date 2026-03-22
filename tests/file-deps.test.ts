import { describe, it, expect } from 'vitest';
import { fileDepsRule } from '../src/rules/file-deps.js';
import { makeCtx } from './helpers.js';

describe('file-deps rule', () => {
  describe('valid-setup', () => {
    it('reports no file dependency issues for a compliant setup', async () => {
      const ctx = makeCtx('valid-setup');
      const results = await fileDepsRule.run(ctx);
      // valid-setup has SOUL.md and agent.md; TOOLS.md present for main-agent
      // telegram-bot is missing TOOLS.md → expect a warn but no errors
      const errors = results.filter((r) => r.severity === 'error');
      expect(errors).toHaveLength(0);
    });

    it('warns about missing recommended files', async () => {
      const ctx = makeCtx('valid-setup');
      const results = await fileDepsRule.run(ctx);
      const warnings = results.filter((r) => r.rule === 'file-deps/recommended');
      // telegram-bot missing TOOLS.md and AGENTS.md; main-agent missing AGENTS.md
      expect(warnings.length).toBeGreaterThan(0);
      expect(warnings.every((w) => w.severity === 'warn')).toBe(true);
    });
  });

  describe('drift-missing-files', () => {
    it('reports error when declared agent has no directory', async () => {
      const ctx = makeCtx('drift-missing-files');
      const results = await fileDepsRule.run(ctx);
      const missingDir = results.filter((r) => r.rule === 'file-deps/missing-dir');
      expect(missingDir.length).toBeGreaterThan(0);
      expect(missingDir[0].severity).toBe('error');
      // ghost-agent is declared but has no directory
      expect(missingDir[0].message).toContain('ghost-agent');
    });

    it('reports error when required files are missing from an agent dir', async () => {
      const ctx = makeCtx('drift-missing-files');
      const results = await fileDepsRule.run(ctx);
      // main-agent exists but only has agent.md, missing SOUL.md
      const requiredErrors = results.filter((r) => r.rule === 'file-deps/required');
      expect(requiredErrors.length).toBeGreaterThan(0);
      expect(requiredErrors[0].severity).toBe('error');
      expect(requiredErrors.some((r) => r.message.includes('SOUL.md'))).toBe(true);
    });

    it('marks missing required files as fixable', async () => {
      const ctx = makeCtx('drift-missing-files');
      const results = await fileDepsRule.run(ctx);
      const fixable = results.filter((r) => r.fixable && r.fix !== undefined);
      expect(fixable.length).toBeGreaterThan(0);
    });
  });

  describe('invalid openclaw fixture', () => {
    it('does not invent missing-dir errors when openclaw.json is malformed', async () => {
      const ctx = makeCtx('invalid-openclaw');
      const results = await fileDepsRule.run(ctx);
      expect(results.filter((r) => r.rule === 'file-deps/missing-dir')).toHaveLength(0);
    });
  });
});
