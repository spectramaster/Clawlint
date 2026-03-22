---
name: clawlint
description: "Validate OpenClaw configuration conventions and catch config drift before it breaks your agents"
version: 1.0.0
openclaw:
  emoji: "🔍"
  requires:
    bins:
      - node
---

# ClawLint — Configuration Convention Enforcer

## When to Use

Run this skill after ANY configuration change, including:
- Adding a new agent to `openclaw.json`
- Modifying agent directories or their files
- Adding or changing cron jobs in `cron/jobs.json`
- Adding, rotating, or removing secrets/API keys
- Modifying channel bindings or keychain entries
- Restructuring the OpenClaw directory

## How to Use

Run the following command to check all conventions:

```bash
clawlint check --root ~/.openclaw
```

If errors are found, review each violation and fix them before proceeding.

For auto-fixable issues (env var naming drift, missing file templates, secret pipeline gaps), run:

```bash
clawlint fix --root ~/.openclaw
```

To check only a specific rule:

```bash
clawlint check --root ~/.openclaw --rule naming
clawlint check --root ~/.openclaw --rule cross-refs
clawlint check --root ~/.openclaw --rule secrets
```

For machine-readable output (e.g., when processing results programmatically):

```bash
clawlint check --root ~/.openclaw --format json
```

## Installation Check

If `clawlint` is not installed, install it first:

```bash
npm install -g clawlint
```

## CRITICAL

NEVER skip this check after configuration changes.

Convention drift compounds silently. A missing `SOUL.md` is just a warning today. A dangling `agentId` in a cron job means that job silently fails at 3am. A secret missing from `secrets.sh` means disaster recovery is broken — you won't know until you need it.

The cost of running `clawlint check` is ~1 second. The cost of convention drift is hours of debugging.

## Understanding Results

- **ERRORS** (exit code 1): Must be fixed. These indicate broken cross-references, missing required files, or invalid configuration.
- **WARNINGS**: Recommended fixes. Won't break your deployment immediately but indicate drift.
- **INFO**: Informational only.

## Example Output

```
🦞 ClawLint v1.0.0

Scanning ~/.openclaw ...

ERRORS (must fix):
  ✗ cross-refs/agent-dir    Agent "dev-helper" in openclaw.json has no directory
  ✗ secrets/pipeline        "OPENCLAW_NEW_KEY" missing from secrets.sh

WARNINGS (recommended):
  ⚠ file-deps/recommended   agents/main/ missing TOOLS.md

Found 2 errors and 1 warning across 3 rules.
Run `clawlint fix` to auto-fix 1 of 2 errors.
```
