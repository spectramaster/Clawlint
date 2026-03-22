import chalk from 'chalk';
import type { LintResult, Severity } from '../config/loader.js';

const CLAW = '🦞';
const CHECK = chalk.green('✓');
const ERROR = chalk.red('✗');
const WARN = chalk.yellow('⚠');
const INFO = chalk.blue('ℹ');

/** Options accepted by the console reporter. */
export interface ConsoleReportOptions {
  version: string;
  root: string;
  results: LintResult[];
  elapsed?: number;
}

/** Print a colorful, human-readable report to stdout. */
export function printConsoleReport(opts: ConsoleReportOptions): void {
  const { version, root, results, elapsed } = opts;

  const errors = results.filter((r) => r.severity === 'error');
  const warnings = results.filter((r) => r.severity === 'warn');
  const infos = results.filter((r) => r.severity === 'info');

  console.log();
  console.log(`${CLAW} ${chalk.bold.red('ClawLint')} ${chalk.dim(`v${version}`)}`);
  console.log();
  console.log(`Scanning ${chalk.cyan(root)} ...`);
  console.log();

  if (results.length === 0) {
    console.log(CHECK + ' ' + chalk.green('All conventions pass. No issues found.'));
    if (elapsed !== undefined) {
      console.log(chalk.dim(`\nCompleted in ${elapsed}ms.`));
    }
    return;
  }

  // ── Errors ──────────────────────────────────────────────────────────────
  if (errors.length > 0) {
    console.log(chalk.bold.red(`ERRORS (must fix):`));
    for (const r of errors) {
      printResult(r, ERROR);
    }
    console.log();
  }

  // ── Warnings ─────────────────────────────────────────────────────────────
  if (warnings.length > 0) {
    console.log(chalk.bold.yellow(`WARNINGS (recommended):`));
    for (const r of warnings) {
      printResult(r, WARN);
    }
    console.log();
  }

  // ── Info ──────────────────────────────────────────────────────────────────
  if (infos.length > 0) {
    console.log(chalk.bold.blue(`INFO:`));
    for (const r of infos) {
      printResult(r, INFO);
    }
    console.log();
  }

  // ── Summary ──────────────────────────────────────────────────────────────
  const parts: string[] = [];
  if (errors.length > 0) parts.push(chalk.red(`${errors.length} error${errors.length !== 1 ? 's' : ''}`));
  if (warnings.length > 0) parts.push(chalk.yellow(`${warnings.length} warning${warnings.length !== 1 ? 's' : ''}`));
  if (infos.length > 0) parts.push(chalk.blue(`${infos.length} info`));

  console.log(`Found ${parts.join(' and ')} across ${countRules(results)} rule${countRules(results) !== 1 ? 's' : ''}.`);

  const fixable = results.filter((r) => r.fixable).length;
  if (fixable > 0) {
    console.log(chalk.dim(`Run ${chalk.white('clawlint fix')} to auto-fix ${fixable} of ${results.length} issue${results.length !== 1 ? 's' : ''}.`));
  }

  if (elapsed !== undefined) {
    console.log(chalk.dim(`\nCompleted in ${elapsed}ms.`));
  }
}

function printResult(r: LintResult, icon: string): void {
  const ruleTag = chalk.dim(r.rule);
  const fileHint = r.file ? chalk.dim(` at: ${r.file}`) : '';
  console.log(`  ${icon} ${ruleTag.padEnd(36)} ${r.message}${fileHint}`);

  if (r.actual !== undefined && r.expected !== undefined) {
    console.log(`       ${chalk.dim('actual:')}   ${chalk.red(r.actual)}`);
    console.log(`       ${chalk.dim('expected:')} ${chalk.green(r.expected)}`);
  }
}

function countRules(results: LintResult[]): number {
  return new Set(results.map((r) => r.rule.split('/')[0])).size;
}

/** Print the result of a `clawlint fix` run. */
export function printFixReport(fixed: number, skipped: number): void {
  console.log();
  if (fixed === 0 && skipped === 0) {
    console.log(CHECK + ' ' + chalk.green('All conventions already pass. No changes needed.'));
    console.log();
    return;
  }
  if (fixed > 0) {
    console.log(CHECK + ' ' + chalk.green(`Auto-fixed ${fixed} issue${fixed !== 1 ? 's' : ''}.`));
  }
  if (skipped > 0) {
    console.log(
      chalk.yellow(
        `${skipped} issue${skipped !== 1 ? 's' : ''} require${skipped !== 1 ? '' : 's'} manual attention.`,
      ),
    );
  }
  console.log();
}
