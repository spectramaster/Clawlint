import type { LintResult } from './config/loader.js';
import type { ConfigDiagnostic } from './config/loader.js';
import type { ScanDiagnostic, ScanResult } from './scanner/filesystem.js';

export function buildPreflightResults(scan: ScanResult): LintResult[] {
  return buildDiagnosticResults(
    scan.diagnostics,
    'scan/parse-error',
    'a valid JSON/JSON5 document',
  );
}

export function buildConfigResults(diagnostics: ConfigDiagnostic[]): LintResult[] {
  return buildDiagnosticResults(diagnostics, 'config/parse-error', 'a valid YAML conventions file');
}

function buildDiagnosticResults(
  diagnostics: Array<ConfigDiagnostic | ScanDiagnostic>,
  rule: string,
  expected: string,
): LintResult[] {
  return diagnostics.map((diagnostic) => ({
    rule,
    severity: 'error',
    message: `Failed to parse ${diagnostic.file}: ${diagnostic.message}`,
    actual: diagnostic.file,
    expected,
    file: diagnostic.file,
    fixable: false,
  }));
}
