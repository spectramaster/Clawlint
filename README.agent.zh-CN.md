# ClawLint — AI Agent 操作手册

> **本文档面向修改 OpenClaw 配置的 AI Agent。**
> 每次配置变更前后都必须运行 `clawlint check`。这是你的完整参考文档。

---

## 什么时候必须运行 ClawLint

以下操作执行后，**立即**运行 `clawlint check --root ~/.openclaw`：

- 向 `openclaw.json` 新增或删除 Agent
- 在 `agents/` 下创建、重命名或删除目录
- 修改 `cron/jobs.json`（新增、删除或编辑任何 Job）
- 在 `openclaw-env.sh` 或 `secrets.sh` 中新增、删除或重命名 Secret
- 修改 `openclaw.json` 中的 channels、keychain 或 bindings
- 复制或脚手架任何 OpenClaw 配置文件

**如果 `clawlint check` 返回退出码 1，不得继续执行下一个任务。**

如果 ClawLint 报出 `scan/parse-error` 或 `config/parse-error`，先修复损坏的文件，再继续其他操作。

---

## 快速决策树

```
你修改了 OpenClaw 配置文件
          │
          ▼
clawlint check --root ~/.openclaw
          │
     ┌────┴────┐
  退出码 0    退出码 1
  (无错误)     (发现错误)
     │             │
  继续执行    clawlint fix --root ~/.openclaw
               │
          重新运行 check
               │
          ┌────┴────┐
       退出码 0    退出码 1
       继续执行   手动修复（错误不可自动修复）
```

---

## 命令速查

### 检查所有规则
```bash
clawlint check --root ~/.openclaw
```
- 退出码 0 = 无错误（有警告可以继续）
- 退出码 1 = 有错误，不得继续

### 只检查某条规则
```bash
clawlint check --root ~/.openclaw --rule naming
clawlint check --root ~/.openclaw --rule file-deps
clawlint check --root ~/.openclaw --rule cross-refs
clawlint check --root ~/.openclaw --rule secrets
clawlint check --root ~/.openclaw --rule cron
```

### 获取机器可读输出
```bash
clawlint check --root ~/.openclaw --format json
```
输出格式：`{ summary: { errors, warnings }, results: [{ rule, severity, message, actual, expected, file, fixable }] }`

### 自动修复可修复的问题
```bash
clawlint fix --root ~/.openclaw
```
修复后必须重新运行 `check` 确认已解决。

### 列出所有可用规则
```bash
clawlint rules
```

---

## 每条规则检查什么

### `naming` — 命名约定

| 检查项 | 数据来源 | 约定格式 | 严重级别 |
|------|-------|---------|----------|
| Agent ID | `openclaw.json → agents.list[].id` | `^[a-z][a-z0-9-]*$` | error |
| Keychain 服务名 | `openclaw.json → keychain[].service` | `openclaw.{service}` | error |
| 环境变量名 | `openclaw-env.sh`、`secrets.sh` | `OPENCLAW_{SERVICE}` | warn |
| Cron Job 名称 | `cron/jobs.json → [].name` | `^[a-z][a-z0-9-]*$` | error |

**新增 Agent 时：** ID 必须是全小写 kebab-case。正确：`telegram-bot`，错误：`Telegram_Bot`。

**新增 Secret 时：** 变量名必须是 `OPENCLAW_` + `大写下划线格式`。正确：`OPENCLAW_TELEGRAM_BOT_TOKEN`。

**新增 Keychain 条目时：** 使用点号分隔。正确：`openclaw.telegram-bot`，错误：`openclaw-telegram-bot`。

---

### `file-deps` — 文件依赖完整性

每个 Agent 目录**必须**包含：
- `agent.md` — Agent 身份定义
- `SOUL.md` — Agent 个性/灵魂定义

每个 Agent 目录**建议**包含（仅警告）：
- `TOOLS.md` — 工具声明
- `AGENTS.md` — 行为手册

**向 `openclaw.json` 新增 Agent 时：** 必须同步创建 `agents/{id}/` 目录，至少包含 `agent.md` 和 `SOUL.md`。可使用 `clawlint fix` 自动生成模板。

---

### `cross-refs` — 跨文件引用一致性

| 检查项 | 严重级别 |
|-------|----------|
| `agents.list` 中的每个 ID 在 `agents/{id}/` 有对应目录 | error |
| `agents/` 下的每个目录都在 `openclaw.json` 中声明（孤儿检查） | warn |
| `cron/jobs.json[].agentId` 必须存在于 `agents.list` | error |
| `channels[].agentId` 必须存在于 `agents.list` | error |

**删除 Agent 时：** 从 `openclaw.json` 移除，更新所有引用它的 Cron Job，更新所有 Channel Binding，可选择保留或删除其目录（保留则会有孤儿警告）。

---

### `secrets` — Secret 管道一致性

`openclaw-env.sh` 中的每个环境变量都必须同时存在于 `secrets.sh`，反之亦然。

**新增 Secret 时：**
1. 在 `openclaw-env.sh` 中添加 `export OPENCLAW_MY_SECRET="value"`
2. 在 `secrets.sh` 中添加 `export OPENCLAW_MY_SECRET="value"`
3. 运行 `clawlint check --rule secrets` 确认

如果忘记第 2 步，`clawlint fix` 会追加占位符 `export OPENCLAW_MY_SECRET="REPLACE_ME"`，你需要手动填入实际值。

---

### `cron` — Cron Job 合法性

| 检查项 | 严重级别 |
|-------|----------|
| 每个 Job 有 `name` 字段 | error |
| 没有两个 Job 同名 | error |
| `schedule.expr` 是有效的 5 字段 Cron 表达式 | error |
| 每个 Job 有 `agentId` 或 `sessionTarget` | warn |

**有效 Cron 表达式示例：** `0 9 * * *`（每天 9 点）、`*/15 * * * *`（每 15 分钟）、`0 0 * * 1`（每周一零点）

**新增 Cron Job 时：** 确保 `agentId` 指向已声明的 Agent（由 `cross-refs` 规则验证）。

---

## 常见错误模式

### 新增 Agent 但忘了创建目录
```
openclaw.json: 新增了 "new-agent"   ← 你做了这步
agents/new-agent/                   ← 你忘了这步
```
**修复：** 创建目录和必需文件，或运行 `clawlint fix`。

### 只在一个文件里添加了 Secret
```
openclaw-env.sh: export OPENCLAW_NEW_KEY="..."  ← 你做了这步
secrets.sh:                                      ← 你忘了这步
```
**修复：** 在 `secrets.sh` 中添加相同的 export，或运行 `clawlint fix`。

### Cron Job 引用了已删除的 Agent
```
cron/jobs.json: { "agentId": "old-agent" }  ← 该 Agent 已不存在
```
**修复：** 更新 Cron Job 指向现有 Agent，或删除该 Job。

### 命名格式错误
```
Agent ID: "MyAgent"             → 应改为 "my-agent"
Keychain: "openclaw-myservice"  → 应改为 "openclaw.my-service"
Env var:  "myvar"               → 应改为 "OPENCLAW_MYVAR"
```
**修复：** 按约定重命名。环境变量可用 `clawlint fix` 自动重写为配置模板，并同步修正 `security ... -s` 引用。

---

## 退出码含义

| 退出码 | 含义 | 应对动作 |
|--------|------|---------|
| `0` | 无错误（可能有警告） | 可以继续 |
| `1` | 有一个或多个错误 | 停止，修复后再继续 |

警告（退出码 0）表示配置漂移，不会立即破坏部署，但应在日常维护中处理。

---

## JSON 输出结构（供程序化处理）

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

**severity 取值：** `"error"` | `"warn"` | `"info"`

**`fixable: true`** — `clawlint fix` 可自动修复。

**`fixable: false`** — 需要人工或 Agent 决策（例如，删除 Agent 后的 Cron 引用需要结合业务意图更新）。
