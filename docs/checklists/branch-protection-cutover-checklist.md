# GitHub `master` 分支保护变更与回滚待确认清单

> **状态**：待用户确认后手动执行（R3 约束：本次交付改造禁止擅自修改线上 GitHub 分支保护规则）。
> **适用仓库**：`Leon-Huang001208/ResearchWorkbench`
> **目标分支**：`master`
> **前置条件**：改造后的 CI 流水线已在 PR 与合并后的 `master` 上跑通，且 `Project Constraints` (`check`) 与 `Research Web Checks` (`checks`) 均可稳定产出同名状态上下文。

---

## 1. 现状基线与变更说明

### 1.1 当前线上基线（实测只读快照）

通过 `gh api repos/Leon-Huang001208/ResearchWorkbench/branches/master/protection` 采集到的当前 `master` 分支保护规则：

- `required_status_checks.strict`: `true`
- `required_status_checks.contexts`: `["check"]`
- `required_status_checks.checks`: `[{"context": "check", "app_id": 15368}]`
- `required_pull_request_reviews`:
  - `dismiss_stale_reviews`: `true`
  - `require_code_owner_reviews`: `false`
  - `require_last_push_approval`: `false`
  - `required_approving_review_count`: `0`
- `enforce_admins`: `true`
- `restrictions`: `null`（未启用推送白名单）
- `required_linear_history`: `false`
- `allow_force_pushes`: `false`
- `allow_deletions`: `false`
- `block_creations`: `false`
- `required_conversation_resolution`: `true`
- `lock_branch`: `false`
- `allow_fork_syncing`: `false`

### 1.2 变更内容与原因

1. **新增必需状态检查 `"checks"`（`app_id: 15368`，对应 `.github/workflows/research-web-checks.yml` 的汇总作业 `checks`）**：
   - `checks` 作业配置为 `if: always()` 且 `needs: [scope, contracts]`，在每个 PR 上无论进入 `docs_only`、`js_only`、`scoped`、`full` 还是 `skip` 模式都会稳定汇报成功或失败结果，不会因路径过滤而永久 `Expected — Waiting for status to be reported`。
   - 保留现有 `"check"`（`app_id: 15368`，对应 `.github/workflows/project-constraints.yml` 的 `check` 作业）。
2. **明确不将 `"Clean Web install (macos-15)"` 加入 `required_status_checks`**：
   - `.github/workflows/research-web-bootstrap.yml` 在 `pull_request` 上启用了精确的 `paths:` 过滤（仅命中安装/打包/CLI/DSH/共享运行时表面时触发）。
   - 若把带 `paths:` 过滤的作业设为分支保护必需检查，未触及这些路径的常规 PR 将无法触发该作业并永久卡在等待状态。该作业继续通过 `pull_request` 路径触发、`push` 到 `master` 全量兜底以及 `workflow_dispatch` 执行。
3. **其余保护属性全部保持原样**（`strict: true`、`enforce_admins: true`、`required_conversation_resolution: true`、`required_approving_review_count: 0` 等）。

---

## 2. 执行前预检（Pre-Flight）

确认当前 `master` 保护配置与基线一致，且目标工作流最近一次运行已成功上报 `check` 与 `checks`：

```bash
set -euo pipefail

REPO="Leon-Huang001208/ResearchWorkbench"

# 1) 备份当前线上保护规则到本机临时文件
BACKUP_FILE="/tmp/rwb-master-protection-backup-$(date -u +%Y%m%dT%H%M%SZ).json"
gh api "repos/${REPO}/branches/master/protection" > "${BACKUP_FILE}"
echo "Saved live protection snapshot to ${BACKUP_FILE}"

# 2) 检查当前 required_status_checks 仅含 check
jq '.required_status_checks | {strict, contexts, checks}' "${BACKUP_FILE}"

# 3) 验证最近 master / PR 上的 check 与 checks 状态上下文均可正常上报
MASTER_SHA="$(gh api "repos/${REPO}/branches/master" --jq '.commit.sha')"
gh api "repos/${REPO}/commits/${MASTER_SHA}/check-runs" \
  --jq '.check_runs[] | {name, app_id: .app.id, status, conclusion}'
```

---

## 3. 变更 Payload（Apply）与执行命令

> 说明：GitHub REST API `PUT /repos/{owner}/{repo}/branches/{branch}/protection` 要求提交全部 11 个顶层键，且 `required_status_checks` 中 `checks` 与旧字段 `contexts` 不可同时提交；本清单统一使用带 `app_id: 15368`（GitHub Actions App ID）的 `checks` 数组。

### 3.1 Apply JSON Payload

```json
{
  "required_status_checks": {
    "strict": true,
    "checks": [
      {
        "context": "check",
        "app_id": 15368
      },
      {
        "context": "checks",
        "app_id": 15368
      }
    ]
  },
  "enforce_admins": true,
  "required_pull_request_reviews": {
    "dismiss_stale_reviews": true,
    "require_code_owner_reviews": false,
    "require_last_push_approval": false,
    "required_approving_review_count": 0
  },
  "restrictions": null,
  "required_linear_history": false,
  "allow_force_pushes": false,
  "allow_deletions": false,
  "block_creations": false,
  "required_conversation_resolution": true,
  "lock_branch": false,
  "allow_fork_syncing": false
}
```

### 3.2 Apply 执行命令

```bash
set -euo pipefail

REPO="Leon-Huang001208/ResearchWorkbench"

gh api \
  -X PUT \
  -H "Accept: application/vnd.github+json" \
  "repos/${REPO}/branches/master/protection" \
  --input - <<'EOF'
{
  "required_status_checks": {
    "strict": true,
    "checks": [
      {
        "context": "check",
        "app_id": 15368
      },
      {
        "context": "checks",
        "app_id": 15368
      }
    ]
  },
  "enforce_admins": true,
  "required_pull_request_reviews": {
    "dismiss_stale_reviews": true,
    "require_code_owner_reviews": false,
    "require_last_push_approval": false,
    "required_approving_review_count": 0
  },
  "restrictions": null,
  "required_linear_history": false,
  "allow_force_pushes": false,
  "allow_deletions": false,
  "block_creations": false,
  "required_conversation_resolution": true,
  "lock_branch": false,
  "allow_fork_syncing": false
}
EOF
```

### 3.3 Apply 后验收命令

```bash
set -euo pipefail

REPO="Leon-Huang001208/ResearchWorkbench"
gh api "repos/${REPO}/branches/master/protection" \
  --jq '{
    strict: .required_status_checks.strict,
    contexts: .required_status_checks.contexts,
    checks: .required_status_checks.checks,
    enforce_admins: .enforce_admins.enabled,
    required_conversation_resolution: .required_conversation_resolution.enabled,
    dismiss_stale_reviews: .required_pull_request_reviews.dismiss_stale_reviews,
    required_approving_review_count: .required_pull_request_reviews.required_approving_review_count,
    allow_force_pushes: .allow_force_pushes.enabled,
    allow_deletions: .allow_deletions.enabled
  }'
```

预期输出中 `contexts` 为 `["check", "checks"]`，`checks` 含 `check` 与 `checks`（`app_id: 15368`），其余字段与基线完全一致。

---

## 4. 一键回滚方案（Rollback）

若新增 `"checks"` 门禁后发现任何阻塞（如分支工作流异常导致 PR 无法合并），可立即执行以下回滚 Payload，将 `master` 保护规则精确恢复至原基线（仅保留 `"check"`）。

### 4.1 Rollback JSON Payload

```json
{
  "required_status_checks": {
    "strict": true,
    "checks": [
      {
        "context": "check",
        "app_id": 15368
      }
    ]
  },
  "enforce_admins": true,
  "required_pull_request_reviews": {
    "dismiss_stale_reviews": true,
    "require_code_owner_reviews": false,
    "require_last_push_approval": false,
    "required_approving_review_count": 0
  },
  "restrictions": null,
  "required_linear_history": false,
  "allow_force_pushes": false,
  "allow_deletions": false,
  "block_creations": false,
  "required_conversation_resolution": true,
  "lock_branch": false,
  "allow_fork_syncing": false
}
```

### 4.2 Rollback 执行与回滚后核验命令

```bash
set -euo pipefail

REPO="Leon-Huang001208/ResearchWorkbench"

gh api \
  -X PUT \
  -H "Accept: application/vnd.github+json" \
  "repos/${REPO}/branches/master/protection" \
  --input - <<'EOF'
{
  "required_status_checks": {
    "strict": true,
    "checks": [
      {
        "context": "check",
        "app_id": 15368
      }
    ]
  },
  "enforce_admins": true,
  "required_pull_request_reviews": {
    "dismiss_stale_reviews": true,
    "require_code_owner_reviews": false,
    "require_last_push_approval": false,
    "required_approving_review_count": 0
  },
  "restrictions": null,
  "required_linear_history": false,
  "allow_force_pushes": false,
  "allow_deletions": false,
  "block_creations": false,
  "required_conversation_resolution": true,
  "lock_branch": false,
  "allow_fork_syncing": false
}
EOF

# 验证已回滚至 ["check"]
gh api "repos/${REPO}/branches/master/protection" \
  --jq '{strict: .required_status_checks.strict, contexts: .required_status_checks.contexts, checks: .required_status_checks.checks}'
```
