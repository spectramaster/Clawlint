import { describe, it, expect } from 'vitest';
import { mkdtempSync, mkdirSync, existsSync, readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { tmpdir } from 'os';
import { fileURLToPath } from 'url';
import { loadConfig, getSecretEnvFilePaths } from '../src/config/loader.js';
import { scanFilesystem } from '../src/scanner/filesystem.js';
import { secretsRule } from '../src/rules/secrets.js';
import type { LintContext } from '../src/config/loader.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(__dirname, 'fixtures');

function makeCtx(fixture: string): LintContext {
  const root = join(FIXTURES, fixture);
  const config = loadConfig(root);
  return {
    root,
    config,
    scan: scanFilesystem(root, { envFilePaths: getSecretEnvFilePaths(config) }),
  };
}

describe('secrets rule', () => {
  describe('valid-setup', () => {
    it('reports no secrets pipeline issues when all vars are in both files', async () => {
      const ctx = makeCtx('valid-setup');
      const results = await secretsRule.run(ctx);
      expect(results).toHaveLength(0);
    });
  });

  describe('drift-naming (openclaw-env.sh and secrets.sh have same vars)', () => {
    it('reports no pipeline gap when both files are in sync', async () => {
      // drift-naming has the same (bad-cased) vars in both files
      const ctx = makeCtx('drift-naming');
      const results = await secretsRule.run(ctx);
      // Secrets are consistent (both files have same vars), no pipeline errors
      const pipelineErrors = results.filter((r) => r.rule === 'secrets/pipeline');
      expect(pipelineErrors).toHaveLength(0);
    });
  });

  describe('custom config with mismatched secrets', () => {
    it('reports error when a var is in openclaw-env.sh but not secrets.sh', async () => {
      // Simulate: openclaw-env.sh has EXTRA_VAR but secrets.sh does not
      const root = join(FIXTURES, 'valid-setup');
      const config = loadConfig(root);

      // Inject a mismatch: fake scan result
      const scan = scanFilesystem(root, { envFilePaths: getSecretEnvFilePaths(config) });
      scan.envFiles.set('openclaw-env.sh', new Set(['OPENCLAW_TELEGRAM_BOT_TOKEN', 'OPENCLAW_API_KEY', 'OPENCLAW_EXTRA']));
      scan.envFiles.set('secrets.sh', new Set(['OPENCLAW_TELEGRAM_BOT_TOKEN', 'OPENCLAW_API_KEY']));

      const ctx: LintContext = { root, config, scan };
      const results = await secretsRule.run(ctx);

      const pipelineErrors = results.filter((r) => r.rule === 'secrets/pipeline');
      expect(pipelineErrors.length).toBeGreaterThan(0);
      expect(pipelineErrors[0].severity).toBe('error');
      expect(pipelineErrors.some((r) => r.message.includes('OPENCLAW_EXTRA'))).toBe(true);
      expect(pipelineErrors[0].fixable).toBe(true);
    });

    it('reports error when a var is in secrets.sh but not openclaw-env.sh', async () => {
      const root = join(FIXTURES, 'valid-setup');
      const config = loadConfig(root);

      const scan = scanFilesystem(root, { envFilePaths: getSecretEnvFilePaths(config) });
      scan.envFiles.set('openclaw-env.sh', new Set(['OPENCLAW_API_KEY']));
      scan.envFiles.set('secrets.sh', new Set(['OPENCLAW_API_KEY', 'OPENCLAW_SECRET_ONLY']));

      const ctx: LintContext = { root, config, scan };
      const results = await secretsRule.run(ctx);

      const pipelineErrors = results.filter((r) => r.rule === 'secrets/pipeline');
      expect(pipelineErrors.some((r) => r.message.includes('OPENCLAW_SECRET_ONLY'))).toBe(true);
    });
  });

  describe('missing target file', () => {
    it('reports an error when a required secret file does not exist', async () => {
      const ctx = makeTempSecretsCtx({
        withSecretsFile: false,
      });
      const results = await secretsRule.run(ctx);
      const missingFileErrors = results.filter((r) => r.rule === 'secrets/missing-target-file');
      expect(missingFileErrors).toHaveLength(1);
      expect(missingFileErrors[0].severity).toBe('error');
      expect(missingFileErrors[0].file).toBe('secrets.sh');
    });

    it('auto-fix creates a missing target file with placeholders', async () => {
      const ctx = makeTempSecretsCtx({
        withSecretsFile: false,
      });
      const results = await secretsRule.run(ctx);
      const missingFileFix = results.find((r) => r.rule === 'secrets/missing-target-file');
      expect(missingFileFix?.fixable).toBe(true);
      await missingFileFix?.fix?.();

      const secretsPath = join(ctx.root, 'secrets.sh');
      expect(existsSync(secretsPath)).toBe(true);
      expect(readFileSync(secretsPath, 'utf-8')).toContain('export OPENCLAW_API_KEY="REPLACE_ME"');
    });
  });

  describe('custom env-file targets', () => {
    it('scans and validates custom must_exist_in paths from config', async () => {
      const ctx = makeTempSecretsCtx({
        configContent: [
          'version: "1"',
          'secrets:',
          '  must_exist_in:',
          '    - type: env_file',
          '      path: openclaw-env.sh',
          '    - type: env_file',
          '      path: backup-secrets.sh',
          '',
        ].join('\n'),
        backupSecretsScript: 'export OPENCLAW_API_KEY="x"\nexport OPENCLAW_ONLY_HERE="y"\n',
      });
      const results = await secretsRule.run(ctx);
      const pipelineErrors = results.filter((r) => r.rule === 'secrets/pipeline');
      expect(pipelineErrors.some((r) => r.message.includes('OPENCLAW_ONLY_HERE'))).toBe(true);
    });
  });
});

function makeTempSecretsCtx(opts: {
  withSecretsFile?: boolean;
  configContent?: string;
  openclawEnvScript?: string;
  secretsScript?: string;
  backupSecretsScript?: string;
}): LintContext {
  const root = mkdtempSync(join(tmpdir(), 'clawlint-secrets-'));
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
  writeFileSync(
    join(root, 'openclaw-env.sh'),
    opts.openclawEnvScript ?? 'export OPENCLAW_API_KEY="x"\n',
    'utf-8',
  );

  if (opts.withSecretsFile !== false) {
    writeFileSync(
      join(root, 'secrets.sh'),
      opts.secretsScript ?? 'export OPENCLAW_API_KEY="x"\n',
      'utf-8',
    );
  }

  if (opts.backupSecretsScript) {
    writeFileSync(join(root, 'backup-secrets.sh'), opts.backupSecretsScript, 'utf-8');
  }

  if (opts.configContent) {
    writeFileSync(join(root, '.clawconventions.yml'), opts.configContent, 'utf-8');
  }

  const config = loadConfig(root);
  return {
    root,
    config,
    scan: scanFilesystem(root, { envFilePaths: getSecretEnvFilePaths(config) }),
  };
}
