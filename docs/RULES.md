# ClawLint Rules Reference

This document provides detailed documentation for each ClawLint rule, including what it checks, example violations, and how to fix them.

---

## Preflight Diagnostics

### `config/parse-error` (error)

Raised when `.clawconventions.yml` or `.clawconventions.yaml` exists but cannot be parsed as YAML.

ClawLint falls back to built-in defaults so you still get a usable report, but the conventions file itself must be fixed before trusting the result.

### `scan/parse-error` (error)

Raised when `openclaw.json` or `cron/jobs.json` exists but cannot be parsed as JSON/JSON5.

Dependent rules suppress derived findings for malformed inputs to avoid misleading noise.

---

## Rule: `naming`

**ID:** `naming`
**Sub-rules:** `naming/agent-id`, `naming/env-var`, `naming/cron-job-id`, `naming/keychain`

### What It Checks

Validates that identifiers follow the naming conventions defined in `.clawconventions.yml`.

#### `naming/agent-id` (error)

Agent IDs in `openclaw.json → agents.list[].id` must match the configured regex.

**Default pattern:** `^[a-z][a-z0-9-]*$`

| Violation | Reason |
|-----------|--------|
| `Main_Agent` | Uppercase + underscore |
| `123agent` | Starts with digit |
| `my agent` | Contains space |

**Fix:** Rename the agent ID and update all references.

#### `naming/env-var` (warn)

Exported variable names in `openclaw-env.sh` must match the `env_var` template.

**Default template:** `OPENCLAW_{SERVICE}` → all caps, prefixed with `OPENCLAW_`

| Violation | Expected |
|-----------|----------|
| `openclaw_telegram_bot_token` | `OPENCLAW_TELEGRAM_BOT_TOKEN` |
| `telegram_token` | `OPENCLAW_TELEGRAM_TOKEN` |

**Auto-fixable:** Yes — ClawLint will rename the variable in the file.

#### `naming/cron-job-id` (error)

Cron job names in `cron/jobs.json → [].name` must match the configured regex.

**Default pattern:** `^[a-z][a-z0-9-]*$`

| Violation | Expected |
|-----------|----------|
| `Daily_Summary` | `daily-summary` |
| `HOURLY CHECK` | `hourly-check` |

#### `naming/keychain` (error)

Keychain service names in `openclaw.json → keychain[].service` must match the `keychain_service` template.

**Default template:** `openclaw.{service}` → prefix `openclaw.` with dot separator

| Violation | Expected |
|-----------|----------|
| `openclaw-telegram-bot` | `openclaw.telegram-bot` |
| `telegram-bot` | `openclaw.telegram-bot` |

---

## Rule: `file-deps`

**ID:** `file-deps`
**Sub-rules:** `file-deps/required`, `file-deps/recommended`, `file-deps/missing-dir`

### What It Checks

Validates that every agent directory contains the required and recommended files.

#### `file-deps/required` (error)

Each agent directory (found on disk) must contain all files listed in `agent_files.required`.

**Default required:** `agent.md`, `SOUL.md`

```
agents/my-agent/
├── agent.md    ✓ present
└── SOUL.md     ✗ MISSING → error
```

**Auto-fixable:** Yes — ClawLint will create a template file.

#### `file-deps/recommended` (warn)

Each agent directory should contain all files listed in `agent_files.recommended`.

**Default recommended:** `TOOLS.md`, `AGENTS.md`

**Auto-fixable:** Yes — ClawLint will create a template file.

#### `file-deps/missing-dir` (error)

Every agent ID declared in `openclaw.json → agents.list` must have a corresponding directory on disk.

```
openclaw.json declares: "ghost-agent"
agents/ghost-agent/  ← does not exist → error
```

**Auto-fixable:** Yes — ClawLint will create the directory and all required template files.

---

## Rule: `cross-refs`

**ID:** `cross-refs`
**Sub-rules:** `cross-refs/agent-dir`, `cross-refs/orphan-dir`, `cross-refs/cron-agent-id`, `cross-refs/binding-agent-id`

### What It Checks

Validates that agent ID references are consistent across all files.

#### `cross-refs/agent-dir` (error)

Every agent ID in `openclaw.json → agents.list` must have a directory at `agents/{id}/`.

#### `cross-refs/orphan-dir` (warn)

Every directory in `agents/` must be declared in `openclaw.json → agents.list`. Undeclared directories are "orphans" — likely forgotten agents.

#### `cross-refs/cron-agent-id` (error)

Every `agentId` field in `cron/jobs.json` must match an ID in `openclaw.json → agents.list`.

#### `cross-refs/binding-agent-id` (error)

Every `agentId` in `openclaw.json → channels[]` must match a declared agent.

**Not auto-fixable** — these violations require a human decision: was the agent renamed, deleted, or is the reference wrong?

---

## Rule: `secrets`

**ID:** `secrets`
**Sub-rules:** `secrets/missing-target-file`, `secrets/pipeline`

### What It Checks

Validates that every secret environment variable appears in **all** required env files.

The default configuration requires secrets to exist in both:
- `openclaw-env.sh` (the active environment file)
- `secrets.sh` (the disaster-recovery backup script)

#### `secrets/pipeline` (error)

#### `secrets/missing-target-file` (error)

A configured env-file target does not exist on disk.

**Example violation:**
```
secrets.sh: missing entirely
```

**Auto-fixable:** Yes — ClawLint creates the file and seeds it with `REPLACE_ME` placeholders for known variables.

#### `secrets/pipeline` (error)

A variable found in one file but missing from another.

**Example violation:**
```
openclaw-env.sh: export OPENCLAW_NEW_API_KEY="..."
secrets.sh:      ← OPENCLAW_NEW_API_KEY missing → error
```

**Auto-fixable:** Yes — ClawLint appends `export OPENCLAW_NEW_API_KEY="REPLACE_ME"` to the target file.

> **Important:** The auto-fix uses `"REPLACE_ME"` as the placeholder value. You must update it with the actual secret.

---

## Rule: `cron`

**ID:** `cron`
**Sub-rules:** `cron/missing-name`, `cron/duplicate-name`, `cron/missing-schedule`, `cron/invalid-expression`, `cron/missing-target`

### What It Checks

Validates `cron/jobs.json` for structural correctness.

#### `cron/missing-name` (error)

Every cron job must have a `name` field.

#### `cron/duplicate-name` (error)

No two cron jobs may share the same name.

#### `cron/missing-schedule` (error)

Every cron job must have `schedule.expr`.

#### `cron/invalid-expression` (error)

`schedule.expr` must be a valid 5-field cron expression.

| Valid | Invalid |
|-------|---------|
| `0 9 * * *` | `not-a-cron` |
| `*/5 * * * *` | `0 9 * *` (only 4 fields) |
| `0 0 1 1 *` | `60 * * * *` (minute out of range) |

#### `cron/missing-target` (warn)

A job should have either `agentId` or `sessionTarget`. A job with neither is likely misconfigured.

`agentId` cross-reference validity is handled by the `cross-refs` rule.

**Not auto-fixable** — cron violations require manual correction.
