import { describe, it, expect } from 'vitest';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { loadConfig, getSecretEnvFilePaths } from '../src/config/loader.js';
import { scanFilesystem } from '../src/scanner/filesystem.js';
import { namingRule } from '../src/rules/naming.js';
import type { LintContext } from '../src/config/loader.js';
import { makeCtx } from './helpers.js';

describe('naming rule', () => {
  describe('valid-setup', () => {
    it('reports no naming issues for a fully compliant setup', async () => {
      const ctx = makeCtx('valid-setup');
      const results = await namingRule.run(ctx);
      expect(results).toHaveLength(0);
    });
  });

  describe('drift-naming', () => {
    it('reports agent ID with uppercase/underscore as an error', async () => {
      const ctx = makeCtx('drift-naming');
      const results = await namingRule.run(ctx);
      const agentIdErrors = results.filter((r) => r.rule === 'naming/agent-id');
      expect(agentIdErrors.length).toBeGreaterThan(0);
      expect(agentIdErrors[0].severity).toBe('error');
      expect(agentIdErrors[0].actual).toBe('Main_Agent');
    });

    it('reports lowercase env var as a warning', async () => {
      const ctx = makeCtx('drift-naming');
      const results = await namingRule.run(ctx);
      const envVarWarnings = results.filter((r) => r.rule === 'naming/env-var');
      expect(envVarWarnings.length).toBeGreaterThan(0);
      expect(envVarWarnings[0].severity).toBe('warn');
      expect(envVarWarnings[0].actual).toBe('openclaw_telegram_bot_token');
      expect(envVarWarnings[0].fixable).toBe(true);
    });

    it('reports cron job name with uppercase as an error', async () => {
      const ctx = makeCtx('drift-naming');
      const results = await namingRule.run(ctx);
      const cronErrors = results.filter((r) => r.rule === 'naming/cron-job-id');
      expect(cronErrors.length).toBeGreaterThan(0);
      expect(cronErrors[0].severity).toBe('error');
      expect(cronErrors[0].actual).toBe('Daily_Summary');
    });

    it('reports keychain service not using dot notation as an error', async () => {
      const ctx = makeCtx('drift-naming');
      const results = await namingRule.run(ctx);
      const keychainErrors = results.filter((r) => r.rule === 'naming/keychain');
      expect(keychainErrors.length).toBeGreaterThan(0);
      expect(keychainErrors[0].severity).toBe('error');
      expect(keychainErrors[0].actual).toBe('openclaw-telegram-bot');
    });

    it('auto-fix converges env vars to the configured template', async () => {
      const ctx = makeTempNamingCtx({
        envScript: 'export api_key="x"\n',
        secretsScript: 'export api_key="x"\n',
      });
      const results = await namingRule.run(ctx);
      await Promise.all(results.filter((r) => r.fixable && r.fix).map((r) => r.fix!()));

      const rerun = await namingRule.run(makeTempNamingCtx({ root: ctx.root }));
      expect(rerun.filter((r) => r.rule === 'naming/env-var')).toHaveLength(0);
      expect(readFileSync(join(ctx.root, 'openclaw-env.sh'), 'utf-8')).toContain(
        'export OPENCLAW_API_KEY="x"',
      );
    });

    it('auto-fix rewrites security keychain lookups too', async () => {
      const ctx = makeTempNamingCtx({
        envScript: 'security find-generic-password -s bad_var\n',
        secretsScript: 'security find-generic-password -s bad_var\n',
      });
      const results = await namingRule.run(ctx);
      await Promise.all(results.filter((r) => r.fixable && r.fix).map((r) => r.fix!()));

      const rerun = await namingRule.run(makeTempNamingCtx({ root: ctx.root }));
      expect(rerun.filter((r) => r.rule === 'naming/env-var')).toHaveLength(0);
      expect(readFileSync(join(ctx.root, 'openclaw-env.sh'), 'utf-8')).toContain(
        '-s OPENCLAW_BAD_VAR',
      );
    });

    it('still checks default env files when secrets config adds custom paths', async () => {
      const ctx = makeTempNamingCtx({
        envScript: 'export bad_var="x"\n',
        secretsScript: 'export OPENCLAW_API_KEY="x"\n',
        configContent: [
          'version: "1"',
          'secrets:',
          '  must_exist_in:',
          '    - type: env_file',
          '      path: backup-secrets.sh',
          '',
        ].join('\n'),
        backupSecretsScript: 'export OPENCLAW_API_KEY="x"\n',
      });
      const results = await namingRule.run(ctx);
      expect(results.some((r) => r.rule === 'naming/env-var' && r.file === 'openclaw-env.sh')).toBe(true);
    });
  });
});

function makeTempNamingCtx(opts: {
  root?: string;
  envScript?: string;
  secretsScript?: string;
  configContent?: string;
  backupSecretsScript?: string;
}): LintContext {
  const root = opts.root ?? mkdtempSync(join(tmpdir(), 'clawlint-naming-'));

  if (!opts.root) {
    mkdirSync(join(root, 'agents', 'main-agent'), { recursive: true });
    mkdirSync(join(root, 'cron'), { recursive: true });
    writeFileSync(
      join(root, 'openclaw.json'),
      '{"agents":{"list":[{"id":"main-agent"}]},"keychain":[],"channels":[]}\n',
      'utf-8',
    );
    writeFileSync(
      join(root, 'cron', 'jobs.json'),
      '[{"name":"daily-task","agentId":"main-agent","schedule":{"expr":"0 9 * * *"}}]\n',
      'utf-8',
    );
    writeFileSync(join(root, 'agents', 'main-agent', 'agent.md'), '# agent\n', 'utf-8');
    writeFileSync(join(root, 'agents', 'main-agent', 'SOUL.md'), '# soul\n', 'utf-8');
    writeFileSync(join(root, 'openclaw-env.sh'), opts.envScript ?? '', 'utf-8');
    writeFileSync(join(root, 'secrets.sh'), opts.secretsScript ?? '', 'utf-8');
    if (opts.backupSecretsScript) {
      writeFileSync(join(root, 'backup-secrets.sh'), opts.backupSecretsScript, 'utf-8');
    }
    if (opts.configContent) {
      writeFileSync(join(root, '.clawconventions.yml'), opts.configContent, 'utf-8');
    }
  }

  const config = loadConfig(root);
  return {
    root,
    config,
    scan: scanFilesystem(root, { envFilePaths: getSecretEnvFilePaths(config) }),
  };
}
