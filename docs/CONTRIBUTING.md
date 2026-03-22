# Contributing to ClawLint

Thank you for your interest in contributing to ClawLint! This guide will help you get started.

---

## Development Setup

```bash
# Enter your local checkout
git clone https://github.com/spectramaster/Openlint.git
cd Openlint

# Install dependencies
npm install

# Run tests
npm test

# Build
npm run build

# Run in dev mode (no build required)
npm run dev -- check --root ./tests/fixtures/valid-setup
```

---

## Project Structure

```
src/
├── index.ts              # CLI entry point (commander)
├── config/
│   └── loader.ts         # Config loading + all shared types
├── rules/
│   ├── index.ts          # Rule registry (add new rules here)
│   ├── naming.ts         # Rule implementation
│   ├── file-deps.ts
│   ├── cross-refs.ts
│   ├── secrets.ts
│   └── cron.ts
├── scanner/
│   └── filesystem.ts     # Reads the filesystem, returns ScanResult
├── reporter/
│   ├── console.ts        # Colorful terminal output
│   └── json.ts           # Structured JSON output
└── utils/
    ├── yaml.ts
    └── json5.ts
```

---

## Adding a New Rule

1. Create `src/rules/your-rule.ts`:

```typescript
import type { LintContext, LintResult, RuleDefinition } from '../config/loader.js';

export const yourRule: RuleDefinition = {
  id: 'your-rule',
  name: 'Human Readable Name',
  description: 'One sentence describing what this rule checks.',

  async run(ctx: LintContext): Promise<LintResult[]> {
    const results: LintResult[] = [];
    // ... your check logic ...
    return results;
  },
};
```

2. Register it in `src/rules/index.ts`:

```typescript
import { yourRule } from './your-rule.js';
export const ALL_RULES = [...existingRules, yourRule];
```

3. Add tests in `tests/your-rule.test.ts`.

4. Document it in `docs/RULES.md`.

---

## Writing Tests

Tests use [Vitest](https://vitest.dev/) and run against real fixture directories.

```typescript
import { describe, it, expect } from 'vitest';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { loadConfig, getSecretEnvFilePaths } from '../src/config/loader.js';
import { scanFilesystem } from '../src/scanner/filesystem.js';
import { yourRule } from '../src/rules/your-rule.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

function makeCtx(fixture: string) {
  const root = join(__dirname, 'fixtures', fixture);
  const config = loadConfig(root);
  return {
    root,
    config,
    scan: scanFilesystem(root, { envFilePaths: getSecretEnvFilePaths(config) }),
  };
}

describe('your-rule', () => {
  it('should detect ...', async () => {
    const ctx = makeCtx('your-fixture');
    const results = await yourRule.run(ctx);
    expect(results).toHaveLength(1);
    expect(results[0].rule).toBe('your-rule/sub-rule');
  });
});
```

### Fixture Guidelines

- Create a dedicated fixture directory under `tests/fixtures/` for your rule
- Keep fixtures minimal — only include files relevant to what you're testing
- Name fixtures descriptively: `drift-my-rule/`, `valid-my-rule/`

---

## Pull Request Guidelines

1. **Tests required** — all new rules must have tests
2. **Docs required** — update `docs/RULES.md` for new rules
3. **No breaking changes** — don't change existing rule IDs or output formats
4. **Keep it focused** — one rule or feature per PR

---

## Reporting Issues

Please use your repository issue tracker and include:

- Your OpenClaw directory structure (redact secrets)
- The output of `clawlint check --format json`
- Your `.clawconventions.yml` (if you have one)
