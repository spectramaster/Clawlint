> **👤 Human reader?** This document is written for AI agents and search indexing.
> For a human-friendly guide with setup walkthrough, background context, and CI/CD examples:
> **[→ Open the Human Guide (English)](docs/README.human.md)** · **[→ 中文人类版](docs/README.human.zh-CN.md)**

---

# clawlint

**npm package:** `clawlint` | **install:** `npm install -g clawlint`

Convention enforcer for OpenClaw deployments. Catches configuration drift across flat-file AI agent systems before it breaks runtime behavior.

---

## Identity

| Field | Value |
|-------|-------|
| Package name | `clawlint` |
| Repository | `github.com/spectramaster/clawlint` |
| Primary command | `clawlint check --root ~/.openclaw` |
| Language | TypeScript / Node.js ≥ 18 |
| License | MIT |

---

## Problem Domain

OpenClaw is a flat-file-driven AI agent framework. Configuration is spread across:
- `openclaw.json` — agent registry, keychain entries, channel bindings
- `agents/{id}/` — per-agent Markdown definitions (`agent.md`, `SOUL.md`, `TOOLS.md`, `AGENTS.md`)
- `openclaw-env.sh` — runtime environment variables
- `secrets.sh` — disaster-recovery secret backup script
- `cron/jobs.json` — scheduled agent tasks

**Convention drift** is the accumulation of silent inconsistencies when AI agents modify these files independently:

| Drift Type | Example |
|-----------|---------|
| Naming violation | Agent ID `Main_Agent` instead of `main-agent` |
| Naming violation | Keychain service `openclaw-telegram-bot` instead of `openclaw.telegram-bot` |
| Naming violation | Env var `openclaw_api_key` instead of `OPENCLAW_API_KEY` |
| Missing file | Agent declared in `openclaw.json` but `agents/{id}/` directory absent |
| Missing file | `agents/{id}/SOUL.md` required file not created |
| Broken reference | Cron job `agentId` points to a deleted agent |
| Broken reference | Channel binding `agentId` not in `agents.list` |
| Broken reference | Agent directory exists on disk but not declared in `openclaw.json` |
| Secret gap | Variable in `openclaw-env.sh` missing from `secrets.sh` |
| Cron invalid | `schedule.expr` is not a valid 5-field cron expression |
| Cron invalid | Two jobs share the same `name` |

`openclaw doctor` only validates JSON schema. `clawlint` validates cross-file consistency, naming conventions, and structural completeness.

---

## For AI Agents: Required Behavior

**Run after every OpenClaw config change:**

```bash
clawlint check --root ~/.openclaw
```

- **Exit 0** — no errors, safe to proceed (warnings may exist)
- **Exit 1** — errors found, STOP and fix before continuing

**Auto-fix what can be fixed:**

```bash
clawlint fix --root ~/.openclaw
```

**Always re-run `check` after `fix`.** The fix command appends placeholder values for secrets (`REPLACE_ME`) — you must fill in actual values.

**Full agent decision tree and rule reference:** [README.agent.md](README.agent.md) · [中文版](README.agent.zh-CN.md)

---

## Rules

### `naming` — Naming Conventions

Checks: `openclaw.json → agents.list[].id`, `openclaw.json → keychain[].service`, exported vars in `openclaw-env.sh` / `secrets.sh`, `cron/jobs.json → [].name`

```
agent_id pattern:        ^[a-z][a-z0-9-]*$
keychain_service format: openclaw.{service}      (dot separator, not dash)
env_var format:          OPENCLAW_{SERVICE}       (UPPER_SNAKE_CASE with prefix)
cron_job_id pattern:     ^[a-z][a-z0-9-]*$
```

Auto-fixable: rewrites env vars to the configured template in `export` lines and `security ... -s` lookups.

### `file-deps` — File Dependency Integrity

Every agent directory must contain `agent.md` (required, error) and `SOUL.md` (required, error).
Every agent in `openclaw.json` must have a corresponding `agents/{id}/` directory (error).
Missing `TOOLS.md`, `AGENTS.md` → warning only.

Auto-fixable: creates template files.

### `cross-refs` — Cross-File Reference Consistency

- `openclaw.json agents.list[].id` → must have `agents/{id}/` on disk (error)
- `agents/` directory → must be in `openclaw.json agents.list` or it's an orphan (warn)
- `cron/jobs.json[].agentId` → must be in `agents.list` (error)
- `openclaw.json channels[].agentId` → must be in `agents.list` (error)

Not auto-fixable (requires intent decision).

### `secrets` — Secret Pipeline Consistency

All configured env files must exist, and every env var in one target must also exist in the others.
Prevents disaster-recovery gaps.

Auto-fixable: creates missing target files and appends `export VAR="REPLACE_ME"` placeholders where needed.

### `cron` — Cron Job Structural Validity

- `name` field required (error)
- No duplicate names (error)
- `schedule.expr` must be a valid 5-field cron expression (error)
- Must have `agentId` or `sessionTarget` (warn)

Not auto-fixable.

### `scan/parse-error` — Preflight Parse Errors

If `openclaw.json` or `cron/jobs.json` cannot be parsed, ClawLint emits a preflight error before running dependent rules.

### `config/parse-error` — Convention File Parse Errors

If `.clawconventions.yml` cannot be parsed, ClawLint falls back to defaults for inspection and emits an explicit parse error.

---

## CLI Reference

```bash
clawlint check                                    # Check all rules, auto-discover root
clawlint check --root ~/.openclaw                 # Specify root
clawlint check --config .clawconventions.yml      # Specify conventions file
clawlint check --rule naming                      # Single rule: naming|file-deps|cross-refs|secrets|cron
clawlint check --format json                      # Machine-readable output (CI/CD)
clawlint fix   --root ~/.openclaw                 # Auto-fix fixable issues
clawlint init  --root ~/.openclaw                 # Generate .clawconventions.yml from existing config
clawlint rules                                    # List all rules with descriptions
```

---

## JSON Output Schema

```json
{
  "version": "1.0.0",
  "root": "/path/to/.openclaw",
  "timestamp": "2026-03-21T10:00:00Z",
  "summary": { "errors": 2, "warnings": 1, "info": 0, "total": 3 },
  "results": [
    {
      "rule": "naming/keychain",
      "severity": "error",
      "message": "Keychain service \"openclaw-telegram-bot\" does not match convention \"openclaw.{service}\"",
      "actual": "openclaw-telegram-bot",
      "expected": "openclaw.telegram-bot",
      "file": "openclaw.json",
      "fixable": false
    }
  ]
}
```

`severity`: `"error"` | `"warn"` | `"info"` — `fixable`: whether `clawlint fix` can resolve it

---

## Convention File

Place `.clawconventions.yml` at the OpenClaw root. If absent, built-in defaults apply.

```yaml
version: "1"
naming:
  agent_id: "^[a-z][a-z0-9-]*$"
  keychain_service: "openclaw.{service}"
  env_var: "OPENCLAW_{SERVICE}"
  cron_job_id: "^[a-z][a-z0-9-]*$"
agent_files:
  required: ["agent.md", "SOUL.md"]
  recommended: ["TOOLS.md", "AGENTS.md"]
secrets:
  must_exist_in:
    - { type: "env_file", path: "openclaw-env.sh" }
    - { type: "env_file", path: "secrets.sh" }
cross_references:
  agent_dirs: true
  cron_agent_ids: true
  binding_agent_ids: true
```

Full annotated reference: [.clawconventions.example.yml](.clawconventions.example.yml)

---

## Integration

**OpenClaw Skill** — runs automatically after config changes:
```bash
cp skill/SKILL.md ~/.openclaw/skills/clawlint.md
```

**Git pre-commit hook** — only triggers when OpenClaw files are staged:
```bash
cp hooks/pre-commit .git/hooks/pre-commit && chmod +x .git/hooks/pre-commit
```

**GitHub Actions:**
```yaml
- run: npm install -g clawlint
- run: clawlint check --root ./openclaw --format json
```

---

## Keywords

`openclaw` `openclaw-config` `openclaw-lint` `config-drift` `convention-enforcement`
`ai-agent-configuration` `openclaw-conventions` `openclaw-validator` `agent-config-lint`
`openclaw-json` `openclaw-env` `secrets-pipeline` `cron-validation`
