# ClawLint — OpenClaw 配置约定执行器

## 项目概述

**项目名:** `clawlint`
**一句话描述:** A convention enforcer for OpenClaw deployments — catch config drift before it breaks your agents.
**GitHub 仓库名:** `clawlint`
**开源协议:** MIT
**语言:** TypeScript (Node.js)
**目标用户:** OpenClaw 部署者（个人开发者和团队）

---

## 解决的核心问题

OpenClaw 配置完全由平面文件驱动（JSON、Markdown、Shell 脚本）。当 AI Agent 修改这些配置时，它们会产生"约定漂移"：
- 命名约定不一致（`openclaw-telegram-bot` vs `openclaw.telegram-bot-token`）
- 新增 Agent 时漏更新关联文件
- Secret 只写入了 Keychain 但忘了更新 `secrets.sh` 灾备脚本
- Cron Job 引用了不存在的 Agent ID
- 目录结构与 `openclaw.json` 中的声明不匹配

现有工具（`openclaw doctor`、`config-validator`）只做 JSON Schema 验证，不检查跨文件一致性和命名约定。

---

## 仓库文件结构

```
clawlint/
├── README.md                     # 项目主文档（英文）
├── README.zh-CN.md               # 中文文档
├── LICENSE                       # MIT License
├── package.json                  # npm 包配置
├── tsconfig.json                 # TypeScript 配置
├── .gitignore
├── .clawconventions.example.yml  # 示例约定文件（用户参考）
│
├── src/
│   ├── index.ts                  # CLI 入口 (#!/usr/bin/env node)
│   ├── config/
│   │   └── loader.ts             # 加载 .clawconventions.yml
│   ├── rules/
│   │   ├── index.ts              # 规则注册中心
│   │   ├── naming.ts             # 命名约定检查
│   │   ├── file-deps.ts          # 文件依赖完整性检查
│   │   ├── cross-refs.ts         # 跨文件交叉引用检查
│   │   ├── secrets.ts            # Secret 管道一致性检查
│   │   └── cron.ts               # Cron Job 引用检查
│   ├── scanner/
│   │   └── filesystem.ts         # 文件系统扫描器
│   ├── reporter/
│   │   ├── console.ts            # 终端彩色输出
│   │   └── json.ts               # JSON 输出（供 CI/CD 使用）
│   └── utils/
│       ├── json5.ts              # JSON5 解析（OpenClaw 用 JSON5）
│       └── yaml.ts               # YAML 解析
│
├── skill/                        # OpenClaw Skill 集成
│   └── SKILL.md                  # Skill 定义文件
│
├── hooks/                        # Git hooks
│   └── pre-commit                # pre-commit hook 脚本
│
├── tests/
│   ├── fixtures/                 # 测试用例的模拟文件系统
│   │   ├── valid-setup/          # 一个完全合规的配置
│   │   ├── drift-naming/         # 命名漂移的配置
│   │   ├── drift-missing-files/  # 缺失文件的配置
│   │   └── drift-cross-refs/     # 交叉引用不一致的配置
│   ├── naming.test.ts
│   ├── file-deps.test.ts
│   ├── cross-refs.test.ts
│   ├── secrets.test.ts
│   └── cron.test.ts
│
└── docs/
    ├── RULES.md                  # 所有规则的详细说明
    └── CONTRIBUTING.md           # 贡献指南
```

---

## 核心约定文件格式 (`.clawconventions.yml`)

这是整个项目的灵魂。用户在 OpenClaw 根目录放置此文件来声明约定：

```yaml
# .clawconventions.yml — ClawLint 约定定义文件
# 放置于 ~/.openclaw/.clawconventions.yml 或项目根目录

version: "1"

# ═══════════════════════════════════════════
# 1. 命名约定
# ═══════════════════════════════════════════
naming:
  # Agent ID 命名格式（正则）
  agent_id: "^[a-z][a-z0-9-]*$"

  # Keychain 服务命名模板
  # {service} 会被自动替换为服务名
  keychain_service: "openclaw.{service}"

  # 环境变量命名模板
  env_var: "OPENCLAW_{SERVICE}"

  # Cron Job ID 命名格式
  cron_job_id: "^[a-z][a-z0-9-]*$"

# ═══════════════════════════════════════════
# 2. Agent 文件依赖
# ═══════════════════════════════════════════
agent_files:
  # 每个 Agent 目录下必须存在的文件
  required:
    - "agent.md"       # Agent 身份定义
    - "SOUL.md"        # 个性/灵魂定义

  # 可选但建议存在的文件（只警告不报错）
  recommended:
    - "TOOLS.md"       # 工具声明
    - "AGENTS.md"      # 行为手册

# ═══════════════════════════════════════════
# 3. Secret 管道
# ═══════════════════════════════════════════
secrets:
  # 每个 secret 必须同时存在于以下位置
  must_exist_in:
    - type: "env_file"
      path: "openclaw-env.sh"
    - type: "env_file"
      path: "secrets.sh"
  # 注意：Keychain 验证为可选，因为不是所有环境都有 Keychain

# ═══════════════════════════════════════════
# 4. 跨文件引用检查
# ═══════════════════════════════════════════
cross_references:
  # openclaw.json 中 agents.list 的每个 ID 必须有对应目录
  agent_dirs: true

  # cron jobs 中的 agentId 必须在 agents.list 中存在
  cron_agent_ids: true

  # channel bindings 中的 agentId 必须有效
  binding_agent_ids: true

# ═══════════════════════════════════════════
# 5. 自定义规则（高级用户）
# ═══════════════════════════════════════════
custom_checks:
  # 检查指定路径下的文件是否匹配某个 glob
  - name: "memory-dir-exists"
    description: "每个 Agent 应有 memory 目录"
    check: "dir_exists"
    path: "agents/{agent_id}/memory"
    severity: "warn"  # error | warn | info
```

---

## CLI 设计

### 命令

```bash
# 基本检查（从当前目录或 ~/.openclaw 自动发现配置）
clawlint check

# 指定 OpenClaw 根目录
clawlint check --root ~/.openclaw

# 指定约定文件路径
clawlint check --config ./.clawconventions.yml

# JSON 输出（供 CI/CD 管道使用）
clawlint check --format json

# 只检查特定规则
clawlint check --rule naming
clawlint check --rule cross-refs

# 初始化约定文件（从现有配置反推约定）
clawlint init

# 自动修复可修复的问题
clawlint fix

# 查看所有可用规则
clawlint rules
```

### 输出示例（终端）

```
🦞 ClawLint v1.0.0

Scanning ~/.openclaw ...

ERRORS (must fix):
  ✗ naming/keychain    openclaw-telegram-bot → should be openclaw.telegram-bot
                       at: keychain service entry
  ✗ cross-refs/agent   Agent "dev-helper" in openclaw.json but no directory at
                       agents/dev-helper/
  ✗ secrets/pipeline   Secret "TELEGRAM_BOT_TOKEN" found in openclaw-env.sh
                       but missing from secrets.sh

WARNINGS (recommended):
  ⚠ agent-files/recommended  agents/main/ missing TOOLS.md
  ⚠ naming/env-var           ENV var "openclaw_api_key" should be "OPENCLAW_API_KEY"

Found 3 errors and 2 warnings across 5 rules.
Run `clawlint fix` to auto-fix 2 of 3 errors.
```

### 输出示例（JSON）

```json
{
  "version": "1.0.0",
  "root": "~/.openclaw",
  "timestamp": "2026-03-21T10:00:00Z",
  "summary": { "errors": 3, "warnings": 2, "info": 0 },
  "results": [
    {
      "rule": "naming/keychain",
      "severity": "error",
      "message": "Keychain service name does not match convention",
      "actual": "openclaw-telegram-bot",
      "expected": "openclaw.telegram-bot",
      "file": "keychain",
      "fixable": true
    }
  ]
}
```

---

## 5 条核心检查规则

### Rule 1: `naming` — 命名约定检查

**检查内容：**
- Agent ID 是否匹配 `agent_id` 正则
- 环境变量是否符合 `env_var` 模板（大写+下划线）
- Cron Job ID 是否匹配约定

**数据来源：**
- `openclaw.json` → `agents.list[].id`
- `openclaw-env.sh` → `export` 语句
- `cron/jobs.json` → `[].name`

**自动修复：** 对于环境变量命名漂移可自动修复，并可补齐缺失模板文件与 Secret 占位符。

---

### Rule 2: `file-deps` — 文件依赖完整性

**检查内容：**
- 每个在 `openclaw.json` 中声明的 Agent，其对应目录是否存在
- 每个 Agent 目录下的必需文件（`agent.md`, `SOUL.md`）是否存在
- 推荐文件是否存在（只警告）

**数据来源：**
- `openclaw.json` → `agents.list`
- 文件系统扫描 `agents/` 目录

**自动修复：** 可以生成缺失文件的模板。

---

### Rule 3: `cross-refs` — 跨文件交叉引用

**检查内容：**
- `openclaw.json` 中 `agents.list` 的每个 ID 在文件系统中有对应目录
- `cron/jobs.json` 中每个 job 引用的 `agentId` 在 `agents.list` 中存在
- Channel Bindings 中的 `agentId` 有效
- 文件系统中存在的 Agent 目录但未在 `openclaw.json` 中声明（孤儿目录）

**数据来源：**
- `openclaw.json`
- `cron/jobs.json`
- 文件系统 `agents/` 目录

**自动修复：** 不自动修复（涉及业务决策）。

---

### Rule 4: `secrets` — Secret 管道一致性

**检查内容：**
- 扫描 `openclaw-env.sh` 中所有以 `OPENCLAW_` 开头的环境变量
- 验证这些变量是否同时存在于 `secrets.sh`（灾备恢复脚本）
- 检查是否有变量只在一个文件中存在

**数据来源：**
- `openclaw-env.sh` → `export` 行
- `secrets.sh` → `export` 或 `security` 命令行

**自动修复：** 可以生成缺失的 `export` 行到目标文件。

---

### Rule 5: `cron` — Cron Job 合法性检查

**检查内容：**
- 每个 Cron Job 有 `name` 字段
- `schedule.expr` 是有效的 cron 表达式
- `agentId` 或 `sessionTarget` 引用有效
- 无重复的 Job 名称

**数据来源：**
- `cron/jobs.json`
- `openclaw.json` → `agents.list`

**自动修复：** 不自动修复。

---

## OpenClaw Skill 集成

`skill/SKILL.md` 内容：

```markdown
---
name: clawlint
description: "Validate OpenClaw configuration conventions and catch drift"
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
- Adding a new agent
- Modifying openclaw.json
- Adding or changing cron jobs
- Adding secrets or API keys
- Modifying channel bindings

## How to Use
Run the following command:

\`\`\`bash
clawlint check --root ~/.openclaw
\`\`\`

If errors are found, fix them before proceeding.
For auto-fixable issues, run:

\`\`\`bash
clawlint fix --root ~/.openclaw
\`\`\`

## CRITICAL
NEVER skip this check after configuration changes.
Convention drift compounds silently and breaks disaster recovery.
```

---

## Git Hook 集成

`hooks/pre-commit` 内容：

```bash
#!/bin/sh
# ClawLint pre-commit hook
# Install: cp hooks/pre-commit .git/hooks/pre-commit && chmod +x .git/hooks/pre-commit

# Only run if OpenClaw config files changed
CHANGED=$(git diff --cached --name-only | grep -E "(openclaw\.json|agents/|cron/|secrets\.sh|openclaw-env\.sh)")

if [ -n "$CHANGED" ]; then
  echo "🦞 ClawLint: Checking configuration conventions..."
  npx clawlint check --format json --root ~/.openclaw
  if [ $? -ne 0 ]; then
    echo ""
    echo "❌ Convention violations found. Fix them before committing."
    echo "   Run: clawlint fix --root ~/.openclaw"
    exit 1
  fi
  echo "✅ All conventions pass."
fi
```

---

## package.json 关键配置

```json
{
  "name": "clawlint",
  "version": "1.0.0",
  "description": "Convention enforcer for OpenClaw — catch config drift before it breaks your agents",
  "keywords": ["openclaw", "clawdbot", "moltbot", "ai-agent", "linter", "configuration", "convention"],
  "license": "MIT",
  "bin": {
    "clawlint": "./dist/index.js"
  },
  "main": "./dist/index.js",
  "type": "module",
  "scripts": {
    "build": "tsc",
    "dev": "tsx src/index.ts",
    "test": "vitest",
    "lint": "tsc --noEmit",
    "prepublishOnly": "npm run build"
  },
  "engines": {
    "node": ">=18"
  },
  "dependencies": {
    "commander": "^12.0.0",
    "yaml": "^2.4.0",
    "json5": "^2.2.3",
    "chalk": "^5.3.0",
    "glob": "^10.3.0",
    "cron-parser": "^4.9.0"
  },
  "devDependencies": {
    "typescript": "^5.4.0",
    "tsx": "^4.7.0",
    "vitest": "^1.4.0",
    "@types/node": "^20.0.0"
  }
}
```

---

## README.md 大纲

1. **Hero 区域** — 项目名 + 一句话描述 + Badge（npm version, license, OpenClaw compatible）
2. **The Problem** — 用真实案例说明约定漂移（引用那篇 Substack 文章的场景）
3. **Quick Start** — `npm install -g clawlint && clawlint init && clawlint check`
4. **How It Works** — `.clawconventions.yml` + 三种使用方式（CLI / Git Hook / Skill）
5. **Rules Reference** — 5 条规则的简要说明
6. **Configuration** — `.clawconventions.yml` 完整参考
7. **Use as OpenClaw Skill** — 安装和配置步骤
8. **Use as Git Hook** — 安装步骤
9. **CI/CD Integration** — JSON 输出 + GitHub Actions 示例
10. **Contributing** — 指向 CONTRIBUTING.md
11. **License** — MIT

---

## 开发步骤（按顺序执行）

### Phase 1：基础框架（先跑起来）
1. 初始化项目（package.json, tsconfig.json, .gitignore）
2. CLI 入口 + Commander 命令定义
3. YAML 配置加载器
4. 文件系统扫描器
5. Console Reporter（彩色输出）

### Phase 2：核心规则
6. `naming` 规则实现
7. `file-deps` 规则实现
8. `cross-refs` 规则实现
9. `secrets` 规则实现
10. `cron` 规则实现

### Phase 3：辅助功能
11. `clawlint init` — 从现有配置反推约定
12. `clawlint fix` — 自动修复
13. JSON Reporter
14. `clawlint rules` — 列出所有规则

### Phase 4：集成
15. OpenClaw SKILL.md
16. Git pre-commit hook
17. GitHub Actions 示例

### Phase 5：文档和测试
18. 测试 fixtures（4 种场景）
19. 5 条规则的测试
20. README.md（英文）
21. README.zh-CN.md（中文）
22. RULES.md 详细规则文档
23. CONTRIBUTING.md

---

## 成功指标

- [ ] `npm install -g clawlint` 一条命令安装
- [ ] `clawlint init` 生成约定文件
- [ ] `clawlint check` 在 < 2 秒内完成扫描
- [ ] 5 条规则全部通过测试
- [ ] 作为 OpenClaw Skill 可一键安装
- [ ] README 清晰到一个新用户 5 分钟内可以开始使用
- [ ] 可以发布到 npm 和 ClawHub

---

*文档版本: v1.0 | 日期: 2026-03-21 | 作者: Friday for Boss*
