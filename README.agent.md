# ClawLint — Agent Reference Guide

> **For AI agents modifying OpenClaw configurations.**
> Run `clawlint check` before and after EVERY config change. This document is your complete reference.

---

## When You MUST Run ClawLint

Run `clawlint check --root ~/.openclaw` immediately after any of these actions:

- Adding or removing an agent from `openclaw.json`
- Creating, renaming, or deleting a directory under `agents/`
- Modifying `cron/jobs.json` (add, remove, or edit any job)
- Adding, removing, or renaming a secret in `openclaw-env.sh` or `secrets.sh`
- Modifying `openclaw.json` channels, keychain, or bindings
- Copying or scaffolding any OpenClaw config file

**Do not proceed to the next task if `clawlint check` exits with code 1.**

If ClawLint reports `scan/parse-error` or `config/parse-error`, fix the broken file before doing anything else.

---

## Quick Decision Tree

```
You modified an OpenClaw config file
          │
          ▼
clawlint check --root ~/.openclaw
          │
     ┌────┴────┐
  Exit 0     Exit 1
  (no errors)  (errors found)
     │             │
  Proceed      clawlint fix --root ~/.openclaw
               │
          Re-run check
               │
          ┌────┴────┐
       Exit 0     Exit 1
       Proceed    Fix manually (errors are not auto-fixable)
```

---

## Commands Reference

### Check all rules
```bash
clawlint check --root ~/.openclaw
```
- Exit 0 = no errors (warnings are OK to proceed)
- Exit 1 = errors exist, do NOT proceed

### Check a single rule
```bash
clawlint check --root ~/.openclaw --rule naming
clawlint check --root ~/.openclaw --rule file-deps
clawlint check --root ~/.openclaw --rule cross-refs
clawlint check --root ~/.openclaw --rule secrets
clawlint check --root ~/.openclaw --rule cron
```

### Get machine-readable output
```bash
clawlint check --root ~/.openclaw --format json
```
Output schema: `{ summary: { errors, warnings }, results: [{ rule, severity, message, actual, expected, file, fixable }] }`

### Auto-fix fixable issues
```bash
clawlint fix --root ~/.openclaw
```
Always re-run `check` after `fix` to confirm resolution.

### List available rules
```bash
clawlint rules
```

---

## What Each Rule Checks

### `naming` — Naming Conventions

| What | Where | Pattern | Severity |
|------|-------|---------|----------|
| Agent IDs | `openclaw.json → agents.list[].id` | `^[a-z][a-z0-9-]*$` | error |
| Keychain services | `openclaw.json → keychain[].service` | `openclaw.{service}` | error |
| Env var names | `openclaw-env.sh`, `secrets.sh` | `OPENCLAW_{SERVICE}` | warn |
| Cron job names | `cron/jobs.json → [].name` | `^[a-z][a-z0-9-]*$` | error |

**When you add an agent:** Its ID must be lowercase kebab-case only. Example: `telegram-bot`, not `Telegram_Bot`.

**When you add a secret:** The env var name must be `OPENCLAW_` + `UPPER_SNAKE_CASE`. Example: `OPENCLAW_TELEGRAM_BOT_TOKEN`.

**When you add a keychain entry:** Use dot notation. Example: `openclaw.telegram-bot`, not `openclaw-telegram-bot`.

---

### `file-deps` — File Dependency Integrity

Every agent directory **must** contain:
- `agent.md` — agent identity definition
- `SOUL.md` — agent personality

Every agent directory **should** contain (warning only):
- `TOOLS.md` — tool declarations
- `AGENTS.md` — behavioral handbook

**When you add an agent to `openclaw.json`:** You must also create `agents/{id}/` with at minimum `agent.md` and `SOUL.md`. Use `clawlint fix` to auto-generate templates.

---

### `cross-refs` — Cross-File Reference Consistency

| Check | Severity |
|-------|----------|
| Every `agents.list[].id` in openclaw.json has a directory at `agents/{id}/` | error |
| Every directory in `agents/` is declared in `openclaw.json` (orphan check) | warn |
| Every `cron/jobs.json[].agentId` is in `agents.list` | error |
| Every `channels[].agentId` in openclaw.json is in `agents.list` | error |

**When you delete an agent:** Remove it from `openclaw.json`, update any cron jobs that reference it, update any channel bindings, and optionally remove its directory (or keep it as an archive — you will get an orphan warning).

---

### `secrets` — Secret Pipeline Consistency

Every exported variable in `openclaw-env.sh` must also exist in `secrets.sh`, and vice versa.

**When you add a new secret:**
1. Add `export OPENCLAW_MY_SECRET="value"` to `openclaw-env.sh`
2. Add `export OPENCLAW_MY_SECRET="value"` to `secrets.sh`
3. Run `clawlint check --rule secrets` to confirm

If you forget step 2, `clawlint fix` will append a placeholder: `export OPENCLAW_MY_SECRET="REPLACE_ME"`. You must then fill in the actual value.

---

### `cron` — Cron Job Validity

| Check | Severity |
|-------|----------|
| Every job has a `name` field | error |
| No two jobs share the same `name` | error |
| `schedule.expr` is a valid 5-field cron expression | error |
| Every job has `agentId` or `sessionTarget` | warn |

**Valid cron expressions:** `0 9 * * *`, `*/15 * * * *`, `0 0 * * 1`, `30 8 1 * *`

**When you add a cron job:** Ensure `agentId` matches a declared agent (verified by the `cross-refs` rule).

---

## Common Mistake Patterns

### Adding an agent but forgetting the directory
```
openclaw.json: added "new-agent"   ← you did this
agents/new-agent/                  ← you forgot this
```
**Fix:** Create the directory and required files, or run `clawlint fix`.

### Adding a secret to only one file
```
openclaw-env.sh: export OPENCLAW_NEW_KEY="..."  ← you did this
secrets.sh:                                       ← you forgot this
```
**Fix:** Add the same export to `secrets.sh`, or run `clawlint fix`.

### Referencing a deleted agent in cron
```
cron/jobs.json: { "agentId": "old-agent" }  ← agent no longer exists
```
**Fix:** Update the cron job to reference an existing agent, or remove it.

### Wrong naming conventions
```
Agent ID: "MyAgent"              → should be "my-agent"
Keychain: "openclaw-myservice"   → should be "openclaw.my-service"
Env var:  "myvar"                → should be "OPENCLAW_MYVAR"
```
**Fix:** Rename to match conventions. For env vars, `clawlint fix` rewrites them to the configured template and updates `security ... -s` lookups.

---

## Understanding Exit Codes

| Exit Code | Meaning | Action |
|-----------|---------|--------|
| `0` | No errors (warnings may exist) | Safe to proceed |
| `1` | One or more errors | Stop and fix before continuing |

Warnings (exit 0) indicate configuration drift that won't break your deployment immediately but should be addressed during normal maintenance.

---

## JSON Output Schema (for programmatic use)

```json
{
  "version": "1.0.0",
  "root": "/path/to/.openclaw",
  "timestamp": "2026-03-21T10:00:00Z",
  "summary": {
    "errors": 2,
    "warnings": 1,
    "info": 0,
    "total": 3
  },
  "results": [
    {
      "rule": "naming/keychain",
      "severity": "error",
      "message": "Keychain service \"openclaw-telegram-bot\" does not match convention",
      "actual": "openclaw-telegram-bot",
      "expected": "openclaw.telegram-bot",
      "file": "openclaw.json",
      "fixable": false
    }
  ]
}
```

**Severity values:** `"error"` | `"warn"` | `"info"`

**`fixable: true`** means `clawlint fix` can resolve it automatically.

**`fixable: false`** means human or agent decision required (e.g., a deleted agent's cron references must be updated with knowledge of intent).
