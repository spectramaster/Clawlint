import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import type { LintContext, LintResult, RuleDefinition } from '../config/loader.js';

/**
 * Rule: secrets
 *
 * Validates that every secret declared in env files exists in ALL required
 * locations (e.g. both openclaw-env.sh and secrets.sh).
 *
 * A "secret" is any exported variable found in any of the must_exist_in files.
 * The rule checks for variables that are present in one file but missing from
 * another, ensuring disaster-recovery scripts stay in sync.
 */
export const secretsRule: RuleDefinition = {
  id: 'secrets',
  name: 'Secret Pipeline Consistency',
  description:
    'Validates that secrets are declared consistently across all env files (openclaw-env.sh, secrets.sh). Prevents disaster-recovery gaps.',

  async run(ctx: LintContext): Promise<LintResult[]> {
    const results: LintResult[] = [];
    const { config, scan, root } = ctx;
    const must = config.secrets?.must_exist_in ?? [];

    if (must.length < 2) {
      // Nothing to cross-check with fewer than 2 targets
      return results;
    }

    // Collect which files are actually present on disk
    const presentTargets = must
      .filter((t) => t.type === 'env_file' && scan.envFiles.has(t.path))
      .map((t) => t.path);
    const missingTargets = must
      .filter((t) => t.type === 'env_file' && !scan.envFiles.has(t.path))
      .map((t) => t.path);

    const allVars = new Set<string>();
    for (const target of presentTargets) {
      const vars = scan.envFiles.get(target) ?? new Set<string>();
      for (const v of vars) allVars.add(v);
    }

    for (const target of missingTargets) {
      const targetPath = join(root, target);
      results.push({
        rule: 'secrets/missing-target-file',
        severity: 'error',
        message: `Required secret file "${target}" does not exist`,
        actual: `"${target}" is missing`,
        expected: `${target} to exist`,
        file: target,
        fixable: true,
        fix: async () => {
          mkdirSync(dirname(targetPath), { recursive: true });
          const exports = [...allVars]
            .map((varName) => `export ${varName}="REPLACE_ME"`)
            .join('\n');
          const content = exports
            ? `# Added by clawlint fix\n${exports}\n`
            : '# Added by clawlint fix\n';
          writeFileSync(targetPath, content, 'utf-8');
        },
      });
    }

    if (presentTargets.length < 2) {
      // Can't cross-check if fewer than 2 files exist
      return results;
    }

    // For each variable, check that it appears in ALL present targets
    for (const varName of allVars) {
      for (const target of presentTargets) {
        const vars = scan.envFiles.get(target) ?? new Set<string>();
        if (!vars.has(varName)) {
          const targetPath = join(root, target);
          results.push({
            rule: 'secrets/pipeline',
            severity: 'error',
            message: `Secret "${varName}" is missing from ${target}`,
            actual: `"${varName}" not found in ${target}`,
            expected: `export ${varName}=... in ${target}`,
            file: target,
            fixable: true,
            fix: async () => {
              if (existsSync(targetPath)) {
                appendFileSync(
                  targetPath,
                  `\n# Added by clawlint fix\nexport ${varName}="REPLACE_ME"\n`,
                  'utf-8',
                );
              }
            },
          });
        }
      }
    }

    return results;
  },
};
