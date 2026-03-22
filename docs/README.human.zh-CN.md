# 🦞 ClawLint

[![npm version](https://img.shields.io/npm/v/clawlint.svg)](https://www.npmjs.com/package/clawlint)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![OpenClaw Compatible](https://img.shields.io/badge/OpenClaw-compatible-orange.svg)](https://openclaw.dev)

**OpenClaw 配置约定执行器 — 在约定漂移破坏你的 Agent 之前捕获它。**

---

## 解决的问题

OpenClaw 部署完全由平面文件驱动：JSON 配置、Markdown Agent 定义、Shell 脚本。当 AI Agent 修改这些文件时，*约定漂移*会悄悄积累：

- Keychain 里用了 `openclaw-telegram-bot`，但约定是 `openclaw.telegram-bot`（分隔符错误）
- `openclaw.json` 新增了 Agent，但对应目录从未创建
- `TELEGRAM_BOT_TOKEN` 在 `openclaw-env.sh` 里，但漏写进了灾备恢复脚本 `secrets.sh`
- Cron Job 引用了 `agentId: "dev-helper"`——一个几个月前就删掉的 Agent

`openclaw doctor` 只做 JSON Schema 验证。ClawLint 检查**跨文件一致性**和**命名约定**——那些导致凌晨三点故障的根本问题。

---

## 快速开始

```bash
# 全局安装
npm install -g clawlint

# 从现有配置反推生成约定文件
clawlint init --root ~/.openclaw

# 运行全部检查
clawlint check --root ~/.openclaw

# 自动修复可修复的问题
clawlint fix --root ~/.openclaw
```

---

## 工作原理

ClawLint 读取 OpenClaw 根目录下的 `.clawconventions.yml` 文件，并在所有配置文件上执行约定。

```
~/.openclaw/
├── .clawconventions.yml   ← 你的约定规则
├── openclaw.json          ← 扫描 Agent ID、Keychain、Channel
├── openclaw-env.sh        ← 扫描环境变量名
├── secrets.sh             ← 与 openclaw-env.sh 交叉验证
├── cron/jobs.json         ← 验证 Cron 表达式 + Agent 引用
└── agents/
    └── my-agent/
        ├── agent.md       ← 必需
        └── SOUL.md        ← 必需
```

---

## 规则一览

| 规则 | 检查内容 | 严重级别 |
|------|---------|---------|
| `naming` | Agent ID、环境变量、Cron 名称、Keychain 服务名 | error/warn |
| `file-deps` | 每个 Agent 目录下的必需文件 | error/warn |
| `cross-refs` | Agent ID 在所有文件中的一致性 | error/warn |
| `secrets` | 必需 env 文件是否存在，以及变量是否保持同步 | error |
| `cron` | Cron 表达式、必需字段和重名检查 | error/warn |

详细说明见 [docs/RULES.md](docs/RULES.md)。

---

## CLI 命令

```bash
# 运行所有检查
clawlint check

# 指定根目录
clawlint check --root ~/.openclaw

# 指定约定文件
clawlint check --config /path/to/.clawconventions.yml

# 只运行某条规则
clawlint check --rule naming
clawlint check --rule cross-refs

# JSON 输出（供 CI/CD 使用）
clawlint check --format json

# 从现有部署生成约定文件
clawlint init --root ~/.openclaw

# 自动修复可修复的问题
clawlint fix --root ~/.openclaw

# 列出所有可用规则
clawlint rules
```

---

## 配置文件

在 OpenClaw 根目录放置 `.clawconventions.yml`：

```yaml
version: "1"

naming:
  agent_id: "^[a-z][a-z0-9-]*$"           # Agent ID 正则
  keychain_service: "openclaw.{service}"    # Keychain 命名模板
  env_var: "OPENCLAW_{SERVICE}"             # 环境变量命名模板
  cron_job_id: "^[a-z][a-z0-9-]*$"         # Cron Job 名称正则

agent_files:
  required:
    - "agent.md"    # 报错（缺失即报错）
    - "SOUL.md"
  recommended:
    - "TOOLS.md"   # 只警告
    - "AGENTS.md"

secrets:
  must_exist_in:
    - type: "env_file"
      path: "openclaw-env.sh"
    - type: "env_file"
      path: "secrets.sh"

cross_references:
  agent_dirs: true          # 声明的 Agent 必须有目录
  cron_agent_ids: true      # Cron 引用的 Agent 必须存在
  binding_agent_ids: true   # Channel Binding 引用的 Agent 必须存在
```

---

## OpenClaw Skill 集成

```bash
cp skill/SKILL.md ~/.openclaw/skills/clawlint.md
```

安装后，OpenClaw Agent 会在配置变更后自动运行 ClawLint。

---

## Git Hook 集成

```bash
cp hooks/pre-commit .git/hooks/pre-commit
chmod +x .git/hooks/pre-commit
```

Hook 只在 OpenClaw 相关文件被暂存时触发，不影响正常提交速度。
默认会检查当前仓库里自动推断出的 OpenClaw 根目录；如需覆盖可设置 `CLAWLINT_ROOT`。

---

## CI/CD 集成

ClawLint 在发现错误时返回退出码 `1`，天然兼容所有 CI 环境。

### GitHub Actions 示例

```yaml
- run: npm install -g clawlint
- run: clawlint check --root ./openclaw --format json
```

---

## 贡献

见 [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md)。

---

## 协议

MIT — 见 [LICENSE](LICENSE)。
