import type { RuleDefinition } from '../config/loader.js';
import { namingRule } from './naming.js';
import { fileDepsRule } from './file-deps.js';
import { crossRefsRule } from './cross-refs.js';
import { secretsRule } from './secrets.js';
import { cronRule } from './cron.js';

/**
 * The central rule registry.
 * Add new rules here to make them available to the CLI and tests.
 */
export const ALL_RULES: RuleDefinition[] = [
  namingRule,
  fileDepsRule,
  crossRefsRule,
  secretsRule,
  cronRule,
];

/** Lookup a rule by its ID (e.g. "naming", "cross-refs"). */
export function getRuleById(id: string): RuleDefinition | undefined {
  return ALL_RULES.find((r) => r.id === id);
}

export { namingRule, fileDepsRule, crossRefsRule, secretsRule, cronRule };
