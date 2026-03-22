import { describe, it, expect } from 'vitest';
import { loadConfigSafely } from '../src/config/loader.js';
import { buildConfigResults, buildPreflightResults } from '../src/preflight.js';
import { makeCtx } from './helpers.js';
import { FIXTURES } from './helpers.js';

describe('preflight diagnostics', () => {
  it('emits an explicit parse error for malformed openclaw.json', () => {
    const ctx = makeCtx('invalid-openclaw');
    const results = buildPreflightResults(ctx.scan);
    expect(results).toHaveLength(1);
    expect(results[0].rule).toBe('scan/parse-error');
    expect(results[0].file).toBe('openclaw.json');
  });

  it('emits an explicit parse error for malformed cron/jobs.json', () => {
    const ctx = makeCtx('invalid-cron');
    const results = buildPreflightResults(ctx.scan);
    expect(results).toHaveLength(1);
    expect(results[0].rule).toBe('scan/parse-error');
    expect(results[0].file).toBe('cron/jobs.json');
  });

  it('emits an explicit parse error for openclaw.json with the wrong top-level shape', () => {
    const ctx = makeCtx('invalid-openclaw-shape');
    const results = buildPreflightResults(ctx.scan);
    expect(results).toHaveLength(1);
    expect(results[0].rule).toBe('scan/parse-error');
    expect(results[0].file).toBe('openclaw.json');
  });

  it('emits an explicit config parse error for malformed .clawconventions.yml', () => {
    const loaded = loadConfigSafely(`${FIXTURES}/invalid-config`);
    const results = buildConfigResults(loaded.diagnostics);
    expect(results).toHaveLength(1);
    expect(results[0].rule).toBe('config/parse-error');
    expect(results[0].file).toContain('.clawconventions.yml');
  });

  it('emits an explicit config parse error for a conventions file with the wrong top-level shape', () => {
    const loaded = loadConfigSafely(`${FIXTURES}/invalid-config-shape`);
    const results = buildConfigResults(loaded.diagnostics);
    expect(results).toHaveLength(1);
    expect(results[0].rule).toBe('config/parse-error');
    expect(results[0].file).toContain('.clawconventions.yml');
  });
});
