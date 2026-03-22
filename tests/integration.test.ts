import { chmodSync, copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'fs';
import { execFileSync } from 'child_process';
import { join } from 'path';
import { tmpdir } from 'os';
import { describe, expect, it } from 'vitest';
import { FIXTURES, WORKSPACE_ROOT } from './helpers.js';

const CLI_ENTRY = join(WORKSPACE_ROOT, 'src', 'index.ts');
const TSX_LOADER = join(WORKSPACE_ROOT, 'node_modules', 'tsx', 'dist', 'loader.mjs');

describe('cli integration', () => {
  it('fix converges across interacting rules in a real workflow', () => {
    const root = mkdtempSync(join(tmpdir(), 'clawlint-e2e-fix-'));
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
    writeFileSync(join(root, 'openclaw-env.sh'), 'export bad_var="x"\n', 'utf-8');

    expect(runCli(['check', '--root', root]).status).toBe(1);
    expect(runCli(['fix', '--root', root]).status).toBe(0);

    const postCheck = runCli(['check', '--root', root]);
    expect(postCheck.status).toBe(0);
    expect(postCheck.stdout).toContain('All conventions pass');
    expect(readFileSync(join(root, 'openclaw-env.sh'), 'utf-8')).toContain('OPENCLAW_BAD_VAR');
    expect(readFileSync(join(root, 'secrets.sh'), 'utf-8')).toContain('OPENCLAW_BAD_VAR');
    expect(readFileSync(join(root, 'agents', 'main-agent', 'SOUL.md'), 'utf-8')).toContain('Soul');
  });

  it('emits stable JSON output for machine consumers', () => {
    const root = join(FIXTURES, 'drift-cross-refs');
    const result = runCli(['check', '--root', root, '--format', 'json']);
    expect(result.status).toBe(1);

    const report = JSON.parse(result.stdout);
    expect(report.version).toBe('1.0.0');
    expect(report.root).toBe(root);
    expect(report.summary.errors).toBeGreaterThan(0);
    expect(Array.isArray(report.results)).toBe(true);
    expect(report.results.some((entry: { rule: string }) => entry.rule === 'cross-refs/cron-agent-id')).toBe(true);
  });

  it('emits zero-error JSON for a valid setup', () => {
    const root = join(FIXTURES, 'valid-setup');
    const result = runCli(['check', '--root', root, '--format', 'json']);
    expect(result.status).toBe(0);

    const report = JSON.parse(result.stdout);
    expect(report.summary).toEqual({
      errors: 0,
      warnings: 3,
      info: 0,
      total: 3,
    });
    expect(report.results.every((entry: { severity: string }) => entry.severity === 'warn')).toBe(true);
  });

  it('uses the current working directory as the default root', () => {
    const root = mkdtempSync(join(tmpdir(), 'clawlint-e2e-default-root-'));
    cpSync(join(FIXTURES, 'valid-setup'), root, { recursive: true });

    const result = runCli(['check'], { cwd: root });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(`Scanning ${realpathSync(root)} ...`);
  });

  it('honors a custom conventions file path in real CLI usage', () => {
    const root = mkdtempSync(join(tmpdir(), 'clawlint-e2e-config-'));
    mkdirSync(join(root, 'agents', 'main-agent'), { recursive: true });
    mkdirSync(join(root, 'cron'), { recursive: true });
    mkdirSync(join(root, 'config'), { recursive: true });

    writeFileSync(
      join(root, 'openclaw.json'),
      '{"agents":{"list":[{"id":"main-agent"}]},"keychain":[],"channels":[]}\n',
      'utf-8',
    );
    writeFileSync(
      join(root, 'cron', 'jobs.json'),
      '[{"name":"daily-task","agentId":"ghost-agent","schedule":{"expr":"0 9 * * *"}}]\n',
      'utf-8',
    );
    writeFileSync(join(root, 'agents', 'main-agent', 'agent.md'), '# agent\n', 'utf-8');
    writeFileSync(join(root, 'agents', 'main-agent', 'SOUL.md'), '# soul\n', 'utf-8');
    writeFileSync(join(root, 'agents', 'main-agent', 'TOOLS.md'), '# tools\n', 'utf-8');
    writeFileSync(join(root, 'agents', 'main-agent', 'AGENTS.md'), '# agents\n', 'utf-8');
    writeFileSync(join(root, 'openclaw-env.sh'), 'export OPENCLAW_API_KEY="x"\n', 'utf-8');
    writeFileSync(join(root, 'secrets.sh'), 'export OPENCLAW_API_KEY="x"\n', 'utf-8');
    writeFileSync(
      join(root, 'config', 'custom.yml'),
      'version: "1"\ncross_references:\n  cron_agent_ids: false\n',
      'utf-8',
    );

    expect(runCli(['check', '--root', root]).status).toBe(1);
    const customCheck = runCli(['check', '--root', root, '--config', join(root, 'config', 'custom.yml')]);
    expect(customCheck.status).toBe(0);
    expect(customCheck.stdout).toContain('All conventions pass');
  });

  it('generates conventions with init --out for an existing deployment', () => {
    const root = mkdtempSync(join(tmpdir(), 'clawlint-e2e-init-'));
    cpSync(join(FIXTURES, 'valid-setup'), root, { recursive: true });

    const outPath = join(root, 'generated', 'conventions.yml');
    mkdirSync(join(root, 'generated'), { recursive: true });

    const initRun = runCli(['init', '--root', root, '--out', outPath]);
    expect(initRun.status).toBe(0);
    const generated = readFileSync(outPath, 'utf-8');
    expect(generated).toContain('Detected 2 agent(s): main-agent, telegram-bot');
    expect(generated).toContain('env_var: OPENCLAW_{SERVICE}');
  });

  it('reuses init output as a follow-up config file', () => {
    const root = mkdtempSync(join(tmpdir(), 'clawlint-e2e-init-reuse-'));
    cpSync(join(FIXTURES, 'valid-setup'), root, { recursive: true });

    const outPath = join(root, 'generated.yml');
    expect(runCli(['init', '--root', root, '--out', outPath]).status).toBe(0);

    const followUp = runCli(['check', '--root', root, '--config', outPath]);
    expect(followUp.status).toBe(0);
  });

  it('repairs secret drift with a single-rule fix workflow', () => {
    const root = mkdtempSync(join(tmpdir(), 'clawlint-e2e-secrets-'));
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
    writeFileSync(join(root, 'agents', 'main-agent', 'TOOLS.md'), '# tools\n', 'utf-8');
    writeFileSync(join(root, 'agents', 'main-agent', 'AGENTS.md'), '# agents\n', 'utf-8');
    writeFileSync(join(root, 'openclaw-env.sh'), 'export OPENCLAW_API_KEY="x"\n', 'utf-8');
    writeFileSync(join(root, 'secrets.sh'), '', 'utf-8');

    expect(runCli(['check', '--root', root, '--rule', 'secrets']).status).toBe(1);
    expect(runCli(['fix', '--root', root, '--rule', 'secrets']).status).toBe(0);

    const postCheck = runCli(['check', '--root', root, '--rule', 'secrets']);
    expect(postCheck.status).toBe(0);
    expect(readFileSync(join(root, 'secrets.sh'), 'utf-8')).toContain('OPENCLAW_API_KEY');
  });

  it('creates missing agent files and directories with file-deps fix', () => {
    const root = mkdtempSync(join(tmpdir(), 'clawlint-e2e-filedeps-'));
    cpSync(join(FIXTURES, 'drift-missing-files'), root, { recursive: true });

    expect(runCli(['check', '--root', root, '--rule', 'file-deps']).status).toBe(1);
    expect(runCli(['fix', '--root', root, '--rule', 'file-deps']).status).toBe(0);

    const postCheck = runCli(['check', '--root', root, '--rule', 'file-deps']);
    expect(postCheck.status).toBe(0);
    expect(readFileSync(join(root, 'agents', 'ghost-agent', 'agent.md'), 'utf-8')).toContain('# ghost-agent');
    expect(readFileSync(join(root, 'agents', 'main-agent', 'SOUL.md'), 'utf-8')).toContain('Soul');
  });

  it('does not mutate files when fix aborts on preflight errors', () => {
    const root = mkdtempSync(join(tmpdir(), 'clawlint-e2e-preflight-fix-'));
    mkdirSync(join(root, 'agents', 'main-agent'), { recursive: true });
    mkdirSync(join(root, 'cron'), { recursive: true });

    writeFileSync(join(root, 'openclaw.json'), '{ invalid json\n', 'utf-8');
    writeFileSync(
      join(root, 'cron', 'jobs.json'),
      '[{"name":"daily-task","agentId":"main-agent","schedule":{"expr":"0 9 * * *"}}]\n',
      'utf-8',
    );
    writeFileSync(join(root, 'openclaw-env.sh'), 'export bad_var="x"\n', 'utf-8');
    writeFileSync(join(root, 'secrets.sh'), 'export bad_var="x"\n', 'utf-8');
    writeFileSync(join(root, 'agents', 'main-agent', 'agent.md'), '# agent\n', 'utf-8');

    const before = readFileSync(join(root, 'openclaw-env.sh'), 'utf-8');
    const fixRun = runCli(['fix', '--root', root]);
    expect(fixRun.status).toBe(1);
    expect(fixRun.stdout).toContain('scan/parse-error');
    expect(readFileSync(join(root, 'openclaw-env.sh'), 'utf-8')).toBe(before);
  });

  it('keeps a clean tree unchanged during a no-op fix run', () => {
    const root = mkdtempSync(join(tmpdir(), 'clawlint-e2e-fix-clean-'));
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
    writeFileSync(join(root, 'openclaw-env.sh'), 'export OPENCLAW_API_KEY="x"\n', 'utf-8');
    writeFileSync(join(root, 'secrets.sh'), 'export OPENCLAW_API_KEY="x"\n', 'utf-8');
    writeFileSync(join(root, 'agents', 'main-agent', 'agent.md'), '# agent\n', 'utf-8');
    writeFileSync(join(root, 'agents', 'main-agent', 'SOUL.md'), '# soul\n', 'utf-8');
    writeFileSync(join(root, 'agents', 'main-agent', 'TOOLS.md'), '# tools\n', 'utf-8');
    writeFileSync(join(root, 'agents', 'main-agent', 'AGENTS.md'), '# agents\n', 'utf-8');

    const envPath = join(root, 'openclaw-env.sh');
    const before = readFileSync(envPath, 'utf-8');
    const fixRun = runCli(['fix', '--root', root]);

    expect(fixRun.status).toBe(0);
    expect(fixRun.stdout).toContain('All conventions already pass. No changes needed.');
    expect(readFileSync(envPath, 'utf-8')).toBe(before);
  });

  it('lists all available rules for discoverability', () => {
    const result = runCli(['rules']);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('naming');
    expect(result.stdout).toContain('file-deps');
    expect(result.stdout).toContain('cross-refs');
    expect(result.stdout).toContain('secrets');
    expect(result.stdout).toContain('cron');
  });
});

describe('hook integration', () => {
  it('blocks commits for invalid nested OpenClaw roots', () => {
    const repo = mkdtempSync(join(tmpdir(), 'clawlint-hook-repo-'));
    const openclawRoot = join(repo, 'sandbox', 'openclaw');
    mkdirSync(join(openclawRoot, 'agents', 'main-agent'), { recursive: true });
    mkdirSync(join(openclawRoot, 'cron'), { recursive: true });

    writeFileSync(
      join(openclawRoot, 'openclaw.json'),
      '{"agents":{"list":[{"id":"main-agent"}]},"keychain":[],"channels":[]}\n',
      'utf-8',
    );
    writeFileSync(
      join(openclawRoot, 'cron', 'jobs.json'),
      '[{"name":"daily-task","agentId":"main-agent","schedule":{"expr":"0 9 * * *"}}]\n',
      'utf-8',
    );
    writeFileSync(join(openclawRoot, 'openclaw-env.sh'), 'export OPENCLAW_API_KEY="x"\n', 'utf-8');
    writeFileSync(join(openclawRoot, 'agents', 'main-agent', 'agent.md'), '# agent\n', 'utf-8');
    writeFileSync(join(openclawRoot, 'agents', 'main-agent', 'SOUL.md'), '# soul\n', 'utf-8');

    execFileSync('git', ['init'], { cwd: repo, stdio: 'pipe' });
    execFileSync('git', ['config', 'user.name', 'Codex Test'], { cwd: repo, stdio: 'pipe' });
    execFileSync('git', ['config', 'user.email', 'codex@example.com'], { cwd: repo, stdio: 'pipe' });

    mkdirSync(join(repo, '.git', 'hooks'), { recursive: true });
    copyFileSync(join(WORKSPACE_ROOT, 'hooks', 'pre-commit'), join(repo, '.git', 'hooks', 'pre-commit'));
    chmodSync(join(repo, '.git', 'hooks', 'pre-commit'), 0o755);

    const binDir = join(repo, 'test-bin');
    mkdirSync(binDir, { recursive: true });
    const wrapperPath = join(binDir, 'clawlint');
    writeFileSync(
      wrapperPath,
      `#!/bin/sh\nexec "${process.execPath}" --import "${TSX_LOADER}" "${CLI_ENTRY}" "$@"\n`,
      'utf-8',
    );
    chmodSync(wrapperPath, 0o755);

    execFileSync('git', ['add', '.'], { cwd: repo, stdio: 'pipe' });
    const commit = runGit(
      ['commit', '-m', 'test nested hook'],
      repo,
      { PATH: `${binDir}:${process.env.PATH ?? ''}` },
    );

    expect(commit.status).toBe(1);
    expect(commit.output).toContain('secrets/missing-target-file');
    expect(commit.output).toContain('sandbox/openclaw');
  });

  it('allows commits when the detected OpenClaw root is valid', () => {
    const repo = mkdtempSync(join(tmpdir(), 'clawlint-hook-valid-'));
    const openclawRoot = join(repo, 'sandbox', 'openclaw');
    mkdirSync(join(openclawRoot, 'agents', 'main-agent'), { recursive: true });
    mkdirSync(join(openclawRoot, 'cron'), { recursive: true });

    writeFileSync(
      join(openclawRoot, 'openclaw.json'),
      '{"agents":{"list":[{"id":"main-agent"}]},"keychain":[],"channels":[]}\n',
      'utf-8',
    );
    writeFileSync(
      join(openclawRoot, 'cron', 'jobs.json'),
      '[{"name":"daily-task","agentId":"main-agent","schedule":{"expr":"0 9 * * *"}}]\n',
      'utf-8',
    );
    writeFileSync(join(openclawRoot, 'openclaw-env.sh'), 'export OPENCLAW_API_KEY="x"\n', 'utf-8');
    writeFileSync(join(openclawRoot, 'secrets.sh'), 'export OPENCLAW_API_KEY="x"\n', 'utf-8');
    writeFileSync(join(openclawRoot, 'agents', 'main-agent', 'agent.md'), '# agent\n', 'utf-8');
    writeFileSync(join(openclawRoot, 'agents', 'main-agent', 'SOUL.md'), '# soul\n', 'utf-8');

    execFileSync('git', ['init'], { cwd: repo, stdio: 'pipe' });
    execFileSync('git', ['config', 'user.name', 'Codex Test'], { cwd: repo, stdio: 'pipe' });
    execFileSync('git', ['config', 'user.email', 'codex@example.com'], { cwd: repo, stdio: 'pipe' });

    mkdirSync(join(repo, '.git', 'hooks'), { recursive: true });
    copyFileSync(join(WORKSPACE_ROOT, 'hooks', 'pre-commit'), join(repo, '.git', 'hooks', 'pre-commit'));
    chmodSync(join(repo, '.git', 'hooks', 'pre-commit'), 0o755);

    const binDir = join(repo, 'test-bin');
    mkdirSync(binDir, { recursive: true });
    const wrapperPath = join(binDir, 'clawlint');
    writeFileSync(
      wrapperPath,
      `#!/bin/sh\nexec "${process.execPath}" --import "${TSX_LOADER}" "${CLI_ENTRY}" "$@"\n`,
      'utf-8',
    );
    chmodSync(wrapperPath, 0o755);

    execFileSync('git', ['add', '.'], { cwd: repo, stdio: 'pipe' });
    const commit = runGit(
      ['commit', '-m', 'valid nested hook'],
      repo,
      { PATH: `${binDir}:${process.env.PATH ?? ''}` },
    );

    expect(commit.status).toBe(0);
  });

  it('skips hook execution when only unrelated files are staged', () => {
    const repo = mkdtempSync(join(tmpdir(), 'clawlint-hook-skip-'));
    execFileSync('git', ['init'], { cwd: repo, stdio: 'pipe' });
    execFileSync('git', ['config', 'user.name', 'Codex Test'], { cwd: repo, stdio: 'pipe' });
    execFileSync('git', ['config', 'user.email', 'codex@example.com'], { cwd: repo, stdio: 'pipe' });

    mkdirSync(join(repo, '.git', 'hooks'), { recursive: true });
    copyFileSync(join(WORKSPACE_ROOT, 'hooks', 'pre-commit'), join(repo, '.git', 'hooks', 'pre-commit'));
    chmodSync(join(repo, '.git', 'hooks', 'pre-commit'), 0o755);

    writeFileSync(join(repo, 'README.md'), '# unrelated\n', 'utf-8');
    execFileSync('git', ['add', 'README.md'], { cwd: repo, stdio: 'pipe' });

    const commit = runGit(['commit', '-m', 'skip hook'], repo, process.env);
    expect(commit.status).toBe(0);
  });

  it('honors CLAWLINT_ROOT overrides in git-hook workflows', () => {
    const repo = mkdtempSync(join(tmpdir(), 'clawlint-hook-override-'));
    const stagedRoot = join(repo, 'broken-openclaw');
    const overrideRoot = join(repo, 'real-openclaw');
    mkdirSync(join(stagedRoot, 'agents', 'main-agent'), { recursive: true });
    mkdirSync(join(stagedRoot, 'cron'), { recursive: true });
    mkdirSync(join(overrideRoot, 'agents', 'main-agent'), { recursive: true });
    mkdirSync(join(overrideRoot, 'cron'), { recursive: true });

    writeFileSync(
      join(stagedRoot, 'openclaw.json'),
      '{"agents":{"list":[{"id":"main-agent"}]},"keychain":[],"channels":[]}\n',
      'utf-8',
    );
    writeFileSync(
      join(stagedRoot, 'cron', 'jobs.json'),
      '[{"name":"daily-task","agentId":"main-agent","schedule":{"expr":"0 9 * * *"}}]\n',
      'utf-8',
    );
    writeFileSync(join(stagedRoot, 'openclaw-env.sh'), 'export OPENCLAW_API_KEY="x"\n', 'utf-8');
    writeFileSync(join(stagedRoot, 'agents', 'main-agent', 'agent.md'), '# agent\n', 'utf-8');

    writeFileSync(
      join(overrideRoot, 'openclaw.json'),
      '{"agents":{"list":[{"id":"main-agent"}]},"keychain":[],"channels":[]}\n',
      'utf-8',
    );
    writeFileSync(
      join(overrideRoot, 'cron', 'jobs.json'),
      '[{"name":"daily-task","agentId":"main-agent","schedule":{"expr":"0 9 * * *"}}]\n',
      'utf-8',
    );
    writeFileSync(join(overrideRoot, 'openclaw-env.sh'), 'export OPENCLAW_API_KEY="x"\n', 'utf-8');
    writeFileSync(join(overrideRoot, 'secrets.sh'), 'export OPENCLAW_API_KEY="x"\n', 'utf-8');
    writeFileSync(join(overrideRoot, 'agents', 'main-agent', 'agent.md'), '# agent\n', 'utf-8');
    writeFileSync(join(overrideRoot, 'agents', 'main-agent', 'SOUL.md'), '# soul\n', 'utf-8');

    execFileSync('git', ['init'], { cwd: repo, stdio: 'pipe' });
    execFileSync('git', ['config', 'user.name', 'Codex Test'], { cwd: repo, stdio: 'pipe' });
    execFileSync('git', ['config', 'user.email', 'codex@example.com'], { cwd: repo, stdio: 'pipe' });

    mkdirSync(join(repo, '.git', 'hooks'), { recursive: true });
    copyFileSync(join(WORKSPACE_ROOT, 'hooks', 'pre-commit'), join(repo, '.git', 'hooks', 'pre-commit'));
    chmodSync(join(repo, '.git', 'hooks', 'pre-commit'), 0o755);

    const binDir = join(repo, 'test-bin');
    mkdirSync(binDir, { recursive: true });
    const wrapperPath = join(binDir, 'clawlint');
    writeFileSync(
      wrapperPath,
      `#!/bin/sh\nexec "${process.execPath}" --import "${TSX_LOADER}" "${CLI_ENTRY}" "$@"\n`,
      'utf-8',
    );
    chmodSync(wrapperPath, 0o755);

    execFileSync('git', ['add', '.'], { cwd: repo, stdio: 'pipe' });
    const commit = runGit(
      ['commit', '-m', 'override hook root'],
      repo,
      {
        ...process.env,
        PATH: `${binDir}:${process.env.PATH ?? ''}`,
        CLAWLINT_ROOT: 'real-openclaw',
      },
    );

    expect(commit.status).toBe(0);
  });

  it('validates every detected OpenClaw root in a multi-root commit', () => {
    const repo = mkdtempSync(join(tmpdir(), 'clawlint-hook-multiroot-'));
    const validRoot = join(repo, 'apps', 'alpha', 'openclaw');
    const invalidRoot = join(repo, 'apps', 'beta', 'openclaw');
    mkdirSync(join(validRoot, 'agents', 'main-agent'), { recursive: true });
    mkdirSync(join(validRoot, 'cron'), { recursive: true });
    mkdirSync(join(invalidRoot, 'agents', 'main-agent'), { recursive: true });
    mkdirSync(join(invalidRoot, 'cron'), { recursive: true });

    writeFileSync(
      join(validRoot, 'openclaw.json'),
      '{"agents":{"list":[{"id":"main-agent"}]},"keychain":[],"channels":[]}\n',
      'utf-8',
    );
    writeFileSync(
      join(validRoot, 'cron', 'jobs.json'),
      '[{"name":"daily-task","agentId":"main-agent","schedule":{"expr":"0 9 * * *"}}]\n',
      'utf-8',
    );
    writeFileSync(join(validRoot, 'openclaw-env.sh'), 'export OPENCLAW_API_KEY="x"\n', 'utf-8');
    writeFileSync(join(validRoot, 'secrets.sh'), 'export OPENCLAW_API_KEY="x"\n', 'utf-8');
    writeFileSync(join(validRoot, 'agents', 'main-agent', 'agent.md'), '# agent\n', 'utf-8');
    writeFileSync(join(validRoot, 'agents', 'main-agent', 'SOUL.md'), '# soul\n', 'utf-8');

    writeFileSync(
      join(invalidRoot, 'openclaw.json'),
      '{"agents":{"list":[{"id":"main-agent"}]},"keychain":[],"channels":[]}\n',
      'utf-8',
    );
    writeFileSync(
      join(invalidRoot, 'cron', 'jobs.json'),
      '[{"name":"daily-task","agentId":"main-agent","schedule":{"expr":"0 9 * * *"}}]\n',
      'utf-8',
    );
    writeFileSync(join(invalidRoot, 'openclaw-env.sh'), 'export OPENCLAW_API_KEY="x"\n', 'utf-8');
    writeFileSync(join(invalidRoot, 'agents', 'main-agent', 'agent.md'), '# agent\n', 'utf-8');
    writeFileSync(join(invalidRoot, 'agents', 'main-agent', 'SOUL.md'), '# soul\n', 'utf-8');

    execFileSync('git', ['init'], { cwd: repo, stdio: 'pipe' });
    execFileSync('git', ['config', 'user.name', 'Codex Test'], { cwd: repo, stdio: 'pipe' });
    execFileSync('git', ['config', 'user.email', 'codex@example.com'], { cwd: repo, stdio: 'pipe' });

    mkdirSync(join(repo, '.git', 'hooks'), { recursive: true });
    copyFileSync(join(WORKSPACE_ROOT, 'hooks', 'pre-commit'), join(repo, '.git', 'hooks', 'pre-commit'));
    chmodSync(join(repo, '.git', 'hooks', 'pre-commit'), 0o755);

    const binDir = join(repo, 'test-bin');
    mkdirSync(binDir, { recursive: true });
    const wrapperPath = join(binDir, 'clawlint');
    writeFileSync(
      wrapperPath,
      `#!/bin/sh\nexec "${process.execPath}" --import "${TSX_LOADER}" "${CLI_ENTRY}" "$@"\n`,
      'utf-8',
    );
    chmodSync(wrapperPath, 0o755);

    execFileSync('git', ['add', '.'], { cwd: repo, stdio: 'pipe' });
    const commit = runGit(
      ['commit', '-m', 'multi root hook'],
      repo,
      { PATH: `${binDir}:${process.env.PATH ?? ''}` },
    );

    expect(commit.status).toBe(1);
    expect(commit.output).toContain('apps/beta/openclaw');
    expect(commit.output).toContain('secrets/missing-target-file');
  });
});

function runCli(
  args: string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv } = {},
): { status: number; stdout: string; stderr: string } {
  try {
    const stdout = execFileSync(
      process.execPath,
      ['--import', TSX_LOADER, CLI_ENTRY, ...args],
      {
        cwd: options.cwd ?? WORKSPACE_ROOT,
        encoding: 'utf-8',
        env: { ...process.env, ...options.env },
        stdio: 'pipe',
      },
    );
    return { status: 0, stdout, stderr: '' };
  } catch (error) {
    return extractExecResult(error);
  }
}

function runGit(
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
): { status: number; output: string } {
  try {
    const stdout = execFileSync('git', args, {
      cwd,
      encoding: 'utf-8',
      env: { ...process.env, ...env },
      stdio: 'pipe',
    });
    return { status: 0, output: stdout };
  } catch (error) {
    const result = extractExecResult(error);
    return { status: result.status, output: `${result.stdout}${result.stderr}` };
  }
}

function extractExecResult(error: unknown): { status: number; stdout: string; stderr: string } {
  const err = error as {
    status?: number;
    stdout?: string | Buffer;
    stderr?: string | Buffer;
  };

  return {
    status: err.status ?? 1,
    stdout: typeof err.stdout === 'string' ? err.stdout : err.stdout?.toString() ?? '',
    stderr: typeof err.stderr === 'string' ? err.stderr : err.stderr?.toString() ?? '',
  };
}
