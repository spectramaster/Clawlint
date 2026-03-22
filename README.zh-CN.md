> **👤 人类读者？** 本文档面向 AI Agent 和搜索索引优化。
> 如需叙事风格的安装教程、背景介绍和 CI/CD 集成示例：
> **[→ 打开中文人类版指南](docs/README.human.zh-CN.md)** · **[→ English Human Guide](docs/README.human.md)**

---

# clawlint

**npm 包名：** `clawlint` | **安装：** `npm install -g clawlint`

OpenClaw 部署的约定执行器。在配置漂移破坏 AI Agent 运行时行为之前捕获跨文件不一致问题。

---

## 身份信息

| 字段 | 值 |
|------|-----|
| 包名 | `clawlint` |
| 仓库 | `github.com/spectramaster/clawlint` |
| 主命令 | `clawlint check --root ~/.openclaw` |
| 语言 | TypeScript / Node.js ≥ 18 |
| 协议 | MIT |

---

## 问题域

OpenClaw 是基于平面文件驱动的 AI Agent 框架。配置分散在多个文件中：

- `openclaw.json` — Agent 注册表、Keychain 条目、Channel 绑定
- `agents/{id}/` — 每个 Agent 的 Markdown 定义文件（`agent.md`、`SOUL.md` 等）
- `openclaw-env.sh` — 运行时环境变量
- `secrets.sh` — 灾备恢复 Secret 备份脚本
- `cron/jobs.json` — 定时 Agent 任务

**约定漂移（Convention Drift）** 是指 AI Agent 独立修改这些文件时积累的静默不一致问题：

| 漂移类型 | 示例 |
|---------|------|
| 命名违规 | Agent ID `Main_Agent` 而非 `main-agent` |
| 命名违规 | Keychain 服务名 `openclaw-telegram-bot` 而非 `openclaw.telegram-bot` |
| 命名违规 | 环境变量 `openclaw_api_key` 而非 `OPENCLAW_API_KEY` |
| 缺失文件 | `openclaw.json` 声明了 Agent，但 `agents/{id}/` 目录不存在 |
| 缺失文件 | Agent 目录下缺少必需的 `SOUL.md` |
| 引用断裂 | Cron Job 的 `agentId` 指向已删除的 Agent |
| 引用断裂 | Channel Binding 的 `agentId` 不在 `agents.list` 中 |
| 引用断裂 | Agent 目录存在于磁盘但未在 `openclaw.json` 中声明（孤儿目录） |
| Secret 缺口 | 变量在 `openclaw-env.sh` 中存在，但 `secrets.sh` 中没有 |
| Cron 无效 | `schedule.expr` 不是有效的 5 字段 Cron 表达式 |
| Cron 无效 | 两个 Job 同名 |

`openclaw doctor` 只做 JSON Schema 验证。`clawlint` 验证跨文件一致性、命名约定和结构完整性。

---

## AI Agent 必须执行的行为

**每次修改 OpenClaw 配置后运行：**

```bash
clawlint check --root ~/.openclaw
```

- **退出码 0** — 无错误，可以继续（可能有警告）
- **退出码 1** — 发现错误，停止并修复后再继续

**自动修复可修复的问题：**

```bash
clawlint fix --root ~/.openclaw
```

**修复后必须重新运行 `check`。** fix 命令对 Secret 会追加占位符值 `REPLACE_ME`，需手动填入实际值。

**完整 Agent 决策树和规则参考：** [README.agent.md](README.agent.md) · [中文版](README.agent.zh-CN.md)

---

## 规则说明

### `naming` — 命名约定

检查：`openclaw.json → agents.list[].id`、`openclaw.json → keychain[].service`、`openclaw-env.sh` / `secrets.sh` 中的导出变量、`cron/jobs.json → [].name`

```
agent_id 格式:         ^[a-z][a-z0-9-]*$
keychain_service 格式: openclaw.{service}    （点号分隔，非连字符）
env_var 格式:          OPENCLAW_{SERVICE}     （大写下划线 + 前缀）
cron_job_id 格式:      ^[a-z][a-z0-9-]*$
```

可自动修复：把环境变量重写为配置模板，并同步修正 `export` 行与 `security ... -s` 引用。

### `file-deps` — 文件依赖完整性

每个 Agent 目录必须包含 `agent.md`（必需，报错）和 `SOUL.md`（必需，报错）。
`openclaw.json` 中的每个 Agent 必须有对应的 `agents/{id}/` 目录（报错）。
缺少 `TOOLS.md`、`AGENTS.md` → 仅警告。

可自动修复：创建模板文件。

### `cross-refs` — 跨文件引用一致性

- `openclaw.json agents.list[].id` → 必须有 `agents/{id}/` 目录（报错）
- `agents/` 目录 → 必须在 `openclaw.json` 中声明，否则为孤儿（警告）
- `cron/jobs.json[].agentId` → 必须在 `agents.list` 中（报错）
- `openclaw.json channels[].agentId` → 必须在 `agents.list` 中（报错）

不可自动修复（需要业务决策）。

### `secrets` — Secret 管道一致性

所有已配置的 env 文件都必须存在，且任一目标文件中的变量都必须出现在其他目标文件中。
防止灾备恢复缺口。

可自动修复：创建缺失的目标文件，并向缺少变量的文件追加 `export VAR="REPLACE_ME"` 占位符。

### `cron` — Cron Job 结构合法性

- `name` 字段必需（报错）
- 不可有重复名称（报错）
- `schedule.expr` 必须是有效的 5 字段 Cron 表达式（报错）
- 必须有 `agentId` 或 `sessionTarget`（警告）

不可自动修复。

### `scan/parse-error` — 预检解析错误

如果 `openclaw.json` 或 `cron/jobs.json` 无法解析，ClawLint 会在运行依赖这些文件的规则前先输出预检错误。

### `config/parse-error` — 约定文件解析错误

如果 `.clawconventions.yml` 无法解析，ClawLint 会回退到默认配置继续检查，并输出明确的解析错误。

---

## CLI 命令速查

```bash
clawlint check                                    # 检查所有规则，自动发现根目录
clawlint check --root ~/.openclaw                 # 指定根目录
clawlint check --config .clawconventions.yml      # 指定约定文件
clawlint check --rule naming                      # 单规则：naming|file-deps|cross-refs|secrets|cron
clawlint check --format json                      # 机器可读输出（CI/CD 用）
clawlint fix   --root ~/.openclaw                 # 自动修复可修复问题
clawlint init  --root ~/.openclaw                 # 从现有配置生成 .clawconventions.yml
clawlint rules                                    # 列出所有规则及说明
```

---

## JSON 输出结构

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
      "message": "Keychain service \"openclaw-telegram-bot\" 不符合约定 \"openclaw.{service}\"",
      "actual": "openclaw-telegram-bot",
      "expected": "openclaw.telegram-bot",
      "file": "openclaw.json",
      "fixable": false
    }
  ]
}
```

`severity`：`"error"` | `"warn"` | `"info"` — `fixable`：`clawlint fix` 是否可自动修复

---

## 约定文件

在 OpenClaw 根目录放置 `.clawconventions.yml`。若缺失则使用内置默认值。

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

完整注释参考：[.clawconventions.example.yml](.clawconventions.example.yml)

---

## 集成方式

**OpenClaw Skill** — 配置变更后自动运行：
```bash
cp skill/SKILL.md ~/.openclaw/skills/clawlint.md
```

**Git pre-commit hook** — 只在 OpenClaw 相关文件被暂存时触发：
```bash
cp hooks/pre-commit .git/hooks/pre-commit && chmod +x .git/hooks/pre-commit
```

**GitHub Actions：**
```yaml
- run: npm install -g clawlint
- run: clawlint check --root ./openclaw --format json
```

---

## 搜索关键词

`openclaw` `openclaw配置验证` `openclaw约定执行` `配置漂移检测` `AI Agent配置检查`
`openclaw-json验证` `openclaw命名约定` `secrets管道一致性` `cron表达式验证`
`openclaw-lint` `clawlint` `openclaw-conventions`
