import type { LintResult } from '../config/loader.js';

/** Shape of the JSON report — used by CI/CD pipelines. */
export interface JsonReport {
  version: string;
  root: string;
  timestamp: string;
  summary: {
    errors: number;
    warnings: number;
    info: number;
    total: number;
  };
  results: JsonLintResult[];
}

/** A serializable lint result (no function fields). */
export interface JsonLintResult {
  rule: string;
  severity: 'error' | 'warn' | 'info';
  message: string;
  actual?: string;
  expected?: string;
  file?: string;
  fixable: boolean;
}

/** Build a JSON-serializable report from lint results. */
export function buildJsonReport(opts: {
  version: string;
  root: string;
  results: LintResult[];
}): JsonReport {
  const { version, root, results } = opts;

  return {
    version,
    root,
    timestamp: new Date().toISOString(),
    summary: {
      errors: results.filter((r) => r.severity === 'error').length,
      warnings: results.filter((r) => r.severity === 'warn').length,
      info: results.filter((r) => r.severity === 'info').length,
      total: results.length,
    },
    // Strip non-serializable fields (fix function)
    results: results.map(({ fix: _fix, ...rest }) => rest as JsonLintResult),
  };
}

/** Print JSON report to stdout. */
export function printJsonReport(report: JsonReport): void {
  console.log(JSON.stringify(report, null, 2));
}
