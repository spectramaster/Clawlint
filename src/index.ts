#!/usr/bin/env node
import { Command } from 'commander';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { homedir } from 'os';
import { join, resolve } from 'path';
import { fileURLToPath } from 'url';
import { getSecretEnvFilePaths, loadConfig, loadConfigSafely } from './config/loader.js';
import { buildConfigResults, buildPreflightResults } from './preflight.js';
import { scanFilesystem } from './scanner/filesystem.js';
import { ALL_RULES, getRuleById } from './rules/index.js';
import { printConsoleReport, printFixReport } from './reporter/console.js';
import { buildJsonReport, printJsonReport } from './reporter/json.js';
import { stringifyYaml } from './utils/yaml.js';
import type { LintContext, LintResult } from './config/loader.js';

// Package version — read at startup to avoid repeated I/O
const PKG_VERSION = (() => {
  try {
    const candidates = [
      fileURLToPath(new URL('../package.json', import.meta.url)),
      join(process.cwd(), 'package.json'),
    ];
    for (const c of candidates) {
      if (existsSync(c)) {
        return JSON.parse(readFileSync(c, 'utf-8')).version as string;
      }
    }
  } catch {
    // ignore
  }
  return '1.0.0';
})();

const program = new Command();
const MAX_FIX_OPERATIONS = 50;

program
  .name('clawlint')
  .description('🦞 Convention enforcer for OpenClaw deployments')
  .version(PKG_VERSION);

// ─────────────────────────────────────────────
// clawlint check
// ─────────────────────────────────────────────

program
  .command('check')
  .description('Run convention checks against an OpenClaw deployment')
  .option('--root <path>', 'OpenClaw root directory', resolveDefaultRoot())
  .option('--config <path>', 'Path to .clawconventions.yml')
  .option('--rule <id>', 'Run only this rule (e.g. naming, cross-refs)')
  .option('--format <format>', 'Output format: console | json', 'console')
  .action(async (opts) => {
    const root = resolve(opts.root);
    const start = Date.now();

    const loadedConfig = loadConfigSafely(root, opts.config);
    const config = loadedConfig.config;
    const scan = scanFilesystem(root, {
      envFilePaths: getSecretEnvFilePaths(config),
    });
    const ctx: LintContext = { root, config, scan };

    const rulesToRun = resolveRulesToRun(opts.rule);
    if (!rulesToRun) {
      process.exitCode = 1;
      return;
    }

    const allResults: LintResult[] = [
      ...buildConfigResults(loadedConfig.diagnostics),
      ...buildPreflightResults(scan),
    ];
    for (const rule of rulesToRun) {
      const ruleResults = await rule.run(ctx);
      allResults.push(...ruleResults);
    }

    const elapsed = Date.now() - start;

    if (opts.format === 'json') {
      const report = buildJsonReport({ version: PKG_VERSION, root, results: allResults });
      printJsonReport(report);
    } else {
      printConsoleReport({ version: PKG_VERSION, root, results: allResults, elapsed });
    }

    const hasErrors = allResults.some((r) => r.severity === 'error');
    process.exitCode = hasErrors ? 1 : 0;
  });

// ─────────────────────────────────────────────
// clawlint fix
// ─────────────────────────────────────────────

program
  .command('fix')
  .description('Auto-fix fixable convention violations')
  .option('--root <path>', 'OpenClaw root directory', resolveDefaultRoot())
  .option('--config <path>', 'Path to .clawconventions.yml')
  .option('--rule <id>', 'Fix only this rule')
  .action(async (opts) => {
    const root = resolve(opts.root);

    const rulesToRun = resolveRulesToRun(opts.rule);
    if (!rulesToRun) {
      process.exitCode = 1;
      return;
    }

    let fixed = 0;
    let finalResults: LintResult[] = [];

    for (let pass = 0; pass < MAX_FIX_OPERATIONS; pass++) {
      const { results } = await collectLintResults(root, opts.config, rulesToRun);
      finalResults = results;

      if (results.some((result) => isPreflightError(result))) {
        printConsoleReport({ version: PKG_VERSION, root, results });
        process.exitCode = 1;
        return;
      }

      const nextFix = results.find((r) => r.fixable && r.fix);
      if (!nextFix) {
        break;
      }

      try {
        await nextFix.fix!();
        fixed++;
      } catch (err) {
        console.error(`🦞 Failed to fix "${nextFix.rule}": ${err}`);
        break;
      }
    }

    finalResults = (await collectLintResults(root, opts.config, rulesToRun)).results;
    printFixReport(fixed, finalResults.length);
    process.exitCode = finalResults.some((r) => r.severity === 'error') ? 1 : 0;
  });

// ─────────────────────────────────────────────
// clawlint init
// ─────────────────────────────────────────────

program
  .command('init')
  .description('Generate a .clawconventions.yml from an existing OpenClaw deployment')
  .option('--root <path>', 'OpenClaw root directory', resolveDefaultRoot())
  .option('--out <path>', 'Output path for the generated file')
  .action(async (opts) => {
    const root = resolve(opts.root);
    const config = loadConfigSafely(root).config;
    const scan = scanFilesystem(root, {
      envFilePaths: getSecretEnvFilePaths(config),
    });
    const preflightResults = buildPreflightResults(scan);
    if (preflightResults.some((result) => result.severity === 'error')) {
      printConsoleReport({ version: PKG_VERSION, root, results: preflightResults });
      process.exitCode = 1;
      return;
    }

    // Introspect the deployment to infer conventions
    const agentIds = scan.openclawConfig?.agents?.list?.map((a) => a.id) ?? [];
    const envVarSamples = [...(scan.envFiles.values())].flatMap((s) => [...s]);

    // Detect env var prefix pattern
    const prefixes = envVarSamples
      .map((v) => v.split('_')[0])
      .filter(Boolean);
    const topPrefix = mostCommon(prefixes) ?? 'OPENCLAW';

    const generated = {
      version: '1',
      naming: {
        agent_id: '^[a-z][a-z0-9-]*$',
        keychain_service: 'openclaw.{service}',
        env_var: `${topPrefix}_{SERVICE}`,
        cron_job_id: '^[a-z][a-z0-9-]*$',
      },
      agent_files: {
        required: ['agent.md', 'SOUL.md'],
        recommended: ['TOOLS.md', 'AGENTS.md'],
      },
      secrets: {
        must_exist_in: [
          { type: 'env_file', path: 'openclaw-env.sh' },
          { type: 'env_file', path: 'secrets.sh' },
        ],
      },
      cross_references: {
        agent_dirs: true,
        cron_agent_ids: true,
        binding_agent_ids: true,
      },
    };

    const outPath = opts.out ?? join(root, '.clawconventions.yml');
    const yaml = `# .clawconventions.yml — generated by clawlint init\n# Detected ${agentIds.length} agent(s): ${agentIds.join(', ') || 'none'}\n\n${stringifyYaml(generated)}`;

    writeFileSync(outPath, yaml, 'utf-8');
    console.log(`🦞 Generated ${outPath}`);
    console.log('   Review and adjust before committing.');
  });

// ─────────────────────────────────────────────
// clawlint rules
// ─────────────────────────────────────────────

program
  .command('rules')
  .description('List all available lint rules')
  .action(() => {
    console.log('\n🦞 Available ClawLint rules:\n');
    for (const rule of ALL_RULES) {
      console.log(`  ${rule.id.padEnd(14)} ${rule.name}`);
      console.log(`  ${' '.repeat(14)} ${rule.description}`);
      console.log();
    }
  });

// ─────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────

function resolveDefaultRoot(): string {
  const openclawDir = join(homedir(), '.openclaw');
  return existsSync(openclawDir) ? openclawDir : process.cwd();
}

function mostCommon(arr: string[]): string | undefined {
  if (!arr.length) return undefined;
  const counts = new Map<string, number>();
  for (const item of arr) counts.set(item, (counts.get(item) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

function resolveRulesToRun(ruleId?: string) {
  if (!ruleId) {
    return ALL_RULES;
  }

  const found = getRuleById(ruleId);
  if (!found) {
    console.error(`🦞 Unknown rule: "${ruleId}". Run \`clawlint rules\` to see available rules.`);
    return null;
  }

  return [found];
}

async function collectLintResults(
  root: string,
  configPath: string | undefined,
  rulesToRun: typeof ALL_RULES,
): Promise<{ ctx: LintContext; results: LintResult[] }> {
  const loadedConfig = loadConfigSafely(root, configPath);
  const config = loadedConfig.config;
  const scan = scanFilesystem(root, {
    envFilePaths: getSecretEnvFilePaths(config),
  });
  const ctx: LintContext = { root, config, scan };
  const results: LintResult[] = [
    ...buildConfigResults(loadedConfig.diagnostics),
    ...buildPreflightResults(scan),
  ];

  if (!results.some((result) => isPreflightError(result))) {
    for (const rule of rulesToRun) {
      results.push(...(await rule.run(ctx)));
    }
  }

  return { ctx, results };
}

function isPreflightError(result: LintResult): boolean {
  return result.rule === 'scan/parse-error' || result.rule === 'config/parse-error';
}

await program.parseAsync();
