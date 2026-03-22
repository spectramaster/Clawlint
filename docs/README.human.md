# 🦞 ClawLint

[![npm version](https://img.shields.io/npm/v/clawlint.svg)](https://www.npmjs.com/package/clawlint)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![OpenClaw Compatible](https://img.shields.io/badge/OpenClaw-compatible-orange.svg)](https://openclaw.dev)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18-green.svg)](https://nodejs.org)

**Convention enforcer for OpenClaw deployments — catch config drift before it breaks your agents.**

---

## The Problem

OpenClaw deployments are driven entirely by flat files: JSON configs, Markdown agent definitions, shell scripts. When AI agents modify these files, *convention drift* creeps in silently:

- `openclaw-telegram-bot` in Keychain vs. `openclaw.telegram-bot` (wrong separator)
- New agent added to `openclaw.json` but directory never created
- `TELEGRAM_BOT_TOKEN` in `openclaw-env.sh` but missing from `secrets.sh` disaster-recovery script
- Cron job references `agentId: "dev-helper"` — an agent that was deleted months ago

`openclaw doctor` only validates JSON schema. ClawLint checks **cross-file consistency** and **naming conventions** — the problems that cause 3am incidents.

---

## Quick Start

```bash
# Install globally
npm install -g clawlint

# Generate a conventions file from your existing setup
clawlint init --root ~/.openclaw

# Run all checks
clawlint check --root ~/.openclaw

# Auto-fix what can be fixed
clawlint fix --root ~/.openclaw
```

---

## How It Works

ClawLint reads a `.clawconventions.yml` file from your OpenClaw root directory and enforces it across all config files.

```
~/.openclaw/
├── .clawconventions.yml   ← Your convention rules
├── openclaw.json          ← Scanned for agent IDs, keychain, channels
├── openclaw-env.sh        ← Scanned for env var names
├── secrets.sh             ← Cross-checked against openclaw-env.sh
├── cron/jobs.json         ← Validated for valid expressions + agent refs
└── agents/
    └── my-agent/
        ├── agent.md       ← Required
        └── SOUL.md        ← Required
```

---

## Rules Reference

| Rule | What It Checks | Severity |
|------|---------------|----------|
| `naming` | Agent IDs, env vars, cron names, keychain services | error/warn |
| `file-deps` | Required files per agent directory | error/warn |
| `cross-refs` | Agent ID consistency across all files | error/warn |
| `secrets` | Required env files exist and vars stay in sync across them | error |
| `cron` | Valid cron expressions, required fields, duplicate-name checks | error/warn |

See [docs/RULES.md](docs/RULES.md) for detailed documentation.

---

## CLI Reference

```bash
# Run all checks
clawlint check

# Specify root directory
clawlint check --root ~/.openclaw

# Specify conventions file
clawlint check --config /path/to/.clawconventions.yml

# Run a single rule
clawlint check --rule naming
clawlint check --rule cross-refs

# JSON output (for CI/CD)
clawlint check --format json

# Generate conventions file from existing deployment
clawlint init --root ~/.openclaw
clawlint init --root ~/.openclaw --out ./my-conventions.yml

# Auto-fix fixable issues
clawlint fix --root ~/.openclaw
clawlint fix --root ~/.openclaw --rule secrets

# List available rules
clawlint rules
```

---

## Configuration

Place `.clawconventions.yml` in your OpenClaw root directory:

```yaml
version: "1"

naming:
  agent_id: "^[a-z][a-z0-9-]*$"
  keychain_service: "openclaw.{service}"
  env_var: "OPENCLAW_{SERVICE}"
  cron_job_id: "^[a-z][a-z0-9-]*$"

agent_files:
  required:
    - "agent.md"
    - "SOUL.md"
  recommended:
    - "TOOLS.md"
    - "AGENTS.md"

secrets:
  must_exist_in:
    - type: "env_file"
      path: "openclaw-env.sh"
    - type: "env_file"
      path: "secrets.sh"

cross_references:
  agent_dirs: true
  cron_agent_ids: true
  binding_agent_ids: true
```

See [../.clawconventions.example.yml](../.clawconventions.example.yml) for the fully annotated reference.

---

## Use as OpenClaw Skill

Copy `skill/SKILL.md` to your OpenClaw skills directory:

```bash
cp skill/SKILL.md ~/.openclaw/skills/clawlint.md
```

Once installed, OpenClaw agents will automatically run ClawLint after configuration changes.

---

## Use as Git Hook

```bash
# Install pre-commit hook
cp hooks/pre-commit .git/hooks/pre-commit
chmod +x .git/hooks/pre-commit
```

The hook runs `clawlint check` only when OpenClaw config files are staged, keeping commit times fast.
By default it checks the detected repo-local OpenClaw root; set `CLAWLINT_ROOT` to override.

---

## CI/CD Integration

ClawLint exits with code `1` when errors are found, making it CI-friendly out of the box.

### GitHub Actions

```yaml
name: ClawLint

on: [push, pull_request]

jobs:
  clawlint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '20'
      - run: npm install -g clawlint
      - run: clawlint check --root ./openclaw --format json
```

### JSON Output

```json
{
  "version": "1.0.0",
  "root": "~/.openclaw",
  "timestamp": "2026-03-21T10:00:00Z",
  "summary": { "errors": 2, "warnings": 1, "info": 0, "total": 3 },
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

---

## Contributing

See [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md).

---

## License

MIT — see [LICENSE](LICENSE).
