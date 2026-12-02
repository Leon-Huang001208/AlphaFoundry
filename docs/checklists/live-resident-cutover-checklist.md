# Mac mini 线上常驻服务切换与回滚待确认清单

> **状态**：待用户确认后在 Mac mini 本机维护窗口手动执行（R3 约束：本次交付改造禁止擅自切换或中断线上运行中的 `8088` / `3081` / `8089` 服务）。
> **目标目录**：`~/.research-workbench`
> **目标端口**：Web `8088`、DSH Runtime `3081`、Multiuser Gateway `8089`

---

## 1. 线上现状基线（实测只读核验）

在执行切换前，已通过只读检查核实当前 Mac mini 线上常驻基线如下：

- **实际运行版本**：`1b37a7a759836dcfa5a90d4ad60a5f1d3b4794cf`（PR #395 合并提交；早期文档曾提及的 `4b7c610f` 为更早历史提交，并非当前线上版本）。
- **监听进程与端口**：
  - `3081`（DSH Runtime）：PID `27973`（`~/.research-workbench/runtime/dsh/7ecf564f2e09b829240c5553687223bdd1e2df73`）
  - `8088`（Web 后端）：PID `28146`（uvicorn `--app-dir ~/.local/share/research-workbench/releases/d744029a5`）
  - `8089`（Multiuser Gateway）：PID `28293`（`WorkingDirectory=/Users/leon/Developer/rwb-resident-gateway-1315d11a5b82`，LaunchAgent `com.research-workbench.multiuser-server`）
- **当前磁盘布局（旧版双目录布局，尚未迁入不可变 slot）**：
  - Web/Runtime 旧检出：`~/.local/share/research-workbench/releases/d744029a5`（`HEAD=1b37a7a759836dcfa5a90d4ad60a5f1d3b4794cf`）
  - Gateway 旧检出：`/Users/leon/Developer/rwb-resident-gateway-1315d11a5b82`（`HEAD=1b37a7a759836dcfa5a90d4ad60a5f1d3b4794cf`）
  - `~/.research-workbench/current`、`~/.research-workbench/previous`、`~/.research-workbench/releases/`、`~/.research-workbench/resident/service.json` 均尚未创建。
- **LaunchAgents 状态**：
  - `com.research-workbench.multiuser-server`（enabled，`KeepAlive: true`）
  - `com.research-workbench.resident`（enabled，`StartInterval: 60`，执行旧版 `controller.pyz tick`，且当前 `state.json` 为 `blocked` on `f7cfd22d`）
  - `~/Library/LaunchAgents/` 下存在 48 个历史 `com.research-workbench.model-recovery.<hash>.plist` 与 4 个历史 `com.research-workbench.gateway-recovery.<hash>.plist` 残留文件。
- **必须保留的网关与集成参数**（来自 `~/.research-workbench/server/resident.json`）：
  - `origin`: `"https://mac-mini-1.tail947973.ts.net"`
  - `weknora_origin`: `"https://mac-mini-1.tail947973.ts.net:9443"`
  - `weknora_oauth_origin`: `"https://mac-mini-1.tail947973.ts.net:9443"`
  - `weknora_cookie_isolated`: `true`
  - `alphadesk_qa`: `true`
  - `mcp_readonly_enabled`: `true`
  - `max_additional_instances`: `3`
  - `primary_user_id`: `"2702bd93-2da1-46b7-b2f7-eb643636fd3e"`

---

## 2. 切换前关键前置说明（必读）

1. **必须先停用旧版 `com.research-workbench.resident`（60 秒轮询 `controller.pyz tick`）**：否则旧定时器会持续竞争 `supervisor.lock` 并按旧 `quarantine.json` / `state.json` 覆写状态。
2. **必须预先写入 `~/.research-workbench/resident/service.json`（权限 `0600`）**：`rwb resident deploy` 在 `service.json` 缺失时不会从旧 `server/resident.json` 自动回填 `origin`、`weknora_origin`、`weknora_oauth_origin`、`weknora_cookie_isolated` 和 `max_additional_instances`。若不预填，首次切换会把 `origin` 重置为 `http://127.0.0.1:8089` 并清空 Tailscale/WeKnora 配置，导致 `Host: mac-mini-1.tail947973.ts.net` 健康检查失败。
3. **首次从旧布局迁移时的回滚策略**：因为迁移前不存在 `~/.research-workbench/current`，直接部署新目标 SHA 不会自动生成 `previous` 符号链接。建议先用当前线上同源提交 `1b37a7a759836dcfa5a90d4ad60a5f1d3b4794cf` 执行一次基线 `rwb resident deploy` 建立首个 `current` slot，再部署目标 `master` SHA（从而立即拥有 `previous` 支持一键 `rwb resident rollback`）；或者在出现异常时按第 7 节执行旧版 `d744029a5` 完整恢复流程。

---

## 3. 步骤一：Pre-Flight 健康、空闲与 LaunchAgent 核查

```bash
set -euo pipefail

# 1) 检查端口监听
lsof -nP -iTCP:8088,3081,8089 -sTCP:LISTEN

# 2) 检查 8088 与 8089 健康及空闲状态（要求 active == false）
curl -fsS http://127.0.0.1:8088/api/research/resident | python3 -m json.tool
curl -fsS -H "Host: mac-mini-1.tail947973.ts.net" http://127.0.0.1:8089/api/server/health | python3 -m json.tool

python3 - <<'PY'
import json, urllib.request
with urllib.request.urlopen("http://127.0.0.1:8088/api/research/resident", timeout=5) as resp:
    data = json.loads(resp.read().decode("utf-8"))
assert data.get("enabled") is True, data
assert data.get("active") is False, f"Resident busy, wait before cutover: {data}"
print("Pre-flight OK: active=False, revision=", data.get("revision"))
PY

# 3) 检查 LaunchAgents 状态
launchctl list | grep -E 'research-workbench|rwb' | grep -v 'model-recovery' | grep -v 'gateway-recovery' || true
ls -1 ~/Library/LaunchAgents/com.research-workbench.*
```

---

## 4. 步骤二：强制完整备份旧版配置与 LaunchAgents

```bash
set -euo pipefail

BACKUP_DIR="$HOME/.research-workbench/backups/legacy-pre-cutover-$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "${BACKUP_DIR}/resident" "${BACKUP_DIR}/launchagents"
chmod 700 "${BACKUP_DIR}"

cp -p ~/.research-workbench/install/manifest.json "${BACKUP_DIR}/manifest.json"
cp -p ~/.research-workbench/server/resident.json "${BACKUP_DIR}/resident.json"
cp -p ~/.research-workbench/resident/*.json "${BACKUP_DIR}/resident/" 2>/dev/null || true
cp -p ~/Library/LaunchAgents/com.research-workbench.multiuser-server.plist "${BACKUP_DIR}/launchagents/"
cp -p ~/Library/LaunchAgents/com.research-workbench.resident.plist "${BACKUP_DIR}/launchagents/"

ls -la "${BACKUP_DIR}" "${BACKUP_DIR}/resident" "${BACKUP_DIR}/launchagents"
echo "Backup directory created at: ${BACKUP_DIR}"
```

---

## 5. 步骤三：预置 `~/.research-workbench/resident/service.json` 并停用旧控制器

### 5.1 生成 `service.json`（保留现有 Tailscale/WeKnora/MCP/QA 配置）

```bash
set -euo pipefail

mkdir -p ~/.research-workbench/resident
chmod 700 ~/.research-workbench/resident

python3 - <<'PY'
import json, os
from pathlib import Path

home = Path.home() / ".research-workbench"
rj = json.loads((home / "server" / "resident.json").read_text(encoding="utf-8"))
service_path = home / "resident" / "service.json"
if service_path.exists():
    raise SystemExit(f"service.json already exists at {service_path}; inspect before overwriting")

payload = {
    "schema_version": 1,
    "origin": rj["origin"],
    "weknora_origin": rj.get("weknora_origin", ""),
    "weknora_oauth_origin": rj.get("weknora_oauth_origin", ""),
    "weknora_cookie_isolated": bool(rj.get("weknora_cookie_isolated", True)),
    "alphadesk_qa": bool(rj.get("alphadesk_qa", True)),
    "mcp_readonly_enabled": bool(rj.get("mcp_readonly_enabled", True)),
    "max_additional_instances": int(rj.get("max_additional_instances", 3)),
    "primary_user_id": (rj.get("binding") or {}).get("primary_user_id", ""),
    "node": rj.get("node", str(home / "toolchain/node-v24.19.0-darwin-arm64/bin/node")),
    "ports": {
        "web": 8088,
        "runtime": 3081,
        "gateway": 8089,
    },
}
tmp = service_path.with_suffix(".json.tmp")
tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
os.chmod(tmp, 0o600)
os.replace(tmp, service_path)
print("Wrote", service_path, "with origin=", payload["origin"])
PY
```

### 5.2 停用旧版 `com.research-workbench.resident` 并归档历史 recovery plist（可选）

```bash
set -euo pipefail

UID_NUM="$(id -u)"

# 1) 禁用并卸载旧版 60s controller.pyz 定时器
launchctl bootout "gui/${UID_NUM}/com.research-workbench.resident" 2>/dev/null || true
launchctl disable "gui/${UID_NUM}/com.research-workbench.resident" || true

# 2) （可选）停用并归档历史 model-recovery.* 与 gateway-recovery.* 残留 plist
ARCHIVE_DIR="$HOME/.research-workbench/backups/retired-recovery-plists-$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "${ARCHIVE_DIR}"
for plist in ~/Library/LaunchAgents/com.research-workbench.model-recovery.*.plist \
             ~/Library/LaunchAgents/com.research-workbench.gateway-recovery.*.plist; do
  [ -e "${plist}" ] || continue
  label="$(basename "${plist}" .plist)"
  launchctl bootout "gui/${UID_NUM}/${label}" 2>/dev/null || true
  launchctl disable "gui/${UID_NUM}/${label}" 2>/dev/null || true
  mv "${plist}" "${ARCHIVE_DIR}/"
done
echo "Retired legacy controller and archived recovery plists to ${ARCHIVE_DIR}"
```

### 5.3 优雅停止旧版 `8089` / `8088` / `3081` 服务

```bash
set -euo pipefail

UID_NUM="$(id -u)"
LEGACY_RELEASE="$HOME/.local/share/research-workbench/releases/d744029a5"

# 1) 停止旧版 8089 multiuser gateway
launchctl bootout "gui/${UID_NUM}/com.research-workbench.multiuser-server" 2>/dev/null || true

# 2) 使用旧版 release 自带 venv 停止 8088 Web 与 3081 DSH
if [ -x "${LEGACY_RELEASE}/.venv/bin/python" ]; then
  "${LEGACY_RELEASE}/.venv/bin/python" -m research_workbench_entrypoint web stop || true
fi

# 3) 确认旧端口已释放
lsof -nP -iTCP:8088,3081,8089 -sTCP:LISTEN || echo "Ports 8088/3081/8089 are clear"
```

---

## 6. 步骤四：执行不可变 Release-Slot 切换与切换后验收

> 先准备一份干净的目标仓库检出（如 `SOURCE_REPO` 指向干净的 `origin/master` clone；切勿使用含未提交 WIP 的目录）。
> 如需切换后立即具备一键 `rwb resident rollback` 能力，建议先对 `1b37a7a759836dcfa5a90d4ad60a5f1d3b4794cf` 部署一次基线 slot，再部署目标 `TARGET_SHA`。

```bash
set -euo pipefail

# 示例：使用独立干净 clone（请替换为实际已合并后的 master 目标 SHA）
SOURCE_REPO="${SOURCE_REPO:-$HOME/Developer/ResearchWorkbench-release-source}"
BASELINE_SHA="1b37a7a759836dcfa5a90d4ad60a5f1d3b4794cf"
TARGET_SHA="${TARGET_SHA:?Set TARGET_SHA to the merged master commit SHA}"

# 1) （推荐）建立基线 slot，使后续切换自动生成 ~/.research-workbench/previous
"${SOURCE_REPO}/rwb" resident deploy \
  --home ~/.research-workbench \
  --source "${SOURCE_REPO}" \
  --ref "${BASELINE_SHA}" \
  --web-port 8088 \
  --runtime-port 3081 \
  --gateway-port 8089 \
  --wait \
  --json

# 2) 部署目标版本到新 slot 并原子切换 current/previous
"${SOURCE_REPO}/rwb" resident deploy \
  --home ~/.research-workbench \
  --source "${SOURCE_REPO}" \
  --ref "${TARGET_SHA}" \
  --web-port 8088 \
  --runtime-port 3081 \
  --gateway-port 8089 \
  --wait \
  --json
```

### 6.1 切换后验收（Post-Cutover Verification）

```bash
set -euo pipefail

SOURCE_REPO="${SOURCE_REPO:-$HOME/Developer/ResearchWorkbench-release-source}"

# 1) 查看统一状态与 current/previous 符号链接
"${SOURCE_REPO}/rwb" resident status --home ~/.research-workbench --web-port 8088 --runtime-port 3081 --gateway-port 8089 --json
ls -la ~/.research-workbench/current ~/.research-workbench/previous

# 2) 验证 8088 / 3081 / 8089 均指向同一 TARGET_SHA 且配置完整
curl -fsS http://127.0.0.1:8088/api/research/resident | python3 -m json.tool
curl -fsS -H "Host: mac-mini-1.tail947973.ts.net" http://127.0.0.1:8089/api/server/health | python3 -m json.tool
lsof -nP -iTCP:8088,3081,8089 -sTCP:LISTEN
```

---

## 7. 回滚流程（Rollback）

### 7.1 场景 A：已有 `previous` 符号链接时的标准一键回滚

当按第 6 节先建立了基线 slot 后再切换新版本时，可直接使用 `rwb resident rollback` 原子切回上一版本：

```bash
set -euo pipefail

SOURCE_REPO="${SOURCE_REPO:-$HOME/Developer/ResearchWorkbench-release-source}"

"${SOURCE_REPO}/rwb" resident rollback \
  --home ~/.research-workbench \
  --web-port 8088 \
  --runtime-port 3081 \
  --gateway-port 8089 \
  --wait \
  --json

"${SOURCE_REPO}/rwb" resident status --home ~/.research-workbench --web-port 8088 --runtime-port 3081 --gateway-port 8089 --json
curl -fsS http://127.0.0.1:8088/api/research/resident | python3 -m json.tool
curl -fsS -H "Host: mac-mini-1.tail947973.ts.net" http://127.0.0.1:8089/api/server/health | python3 -m json.tool
```

### 7.2 场景 B：未建立 `previous` 且需要退回旧版 `d744029a5` 布局的应急回滚

若首次迁移未经过基线 slot（`~/.research-workbench/previous` 不存在）或需彻底还原到迁移前的旧目录布局：

```bash
set -euo pipefail

UID_NUM="$(id -u)"
BACKUP_DIR="${BACKUP_DIR:?Set BACKUP_DIR to the legacy backup folder created in Step 2}"
LEGACY_RELEASE="$HOME/.local/share/research-workbench/releases/d744029a5"

# 1) 停止新版服务并清理新布局符号链接/service.json
launchctl bootout "gui/${UID_NUM}/com.research-workbench.multiuser-server" 2>/dev/null || true
if [ -e ~/.research-workbench/current/rwb ]; then
  ~/.research-workbench/current/rwb web stop || true
fi
rm -f ~/.research-workbench/current ~/.research-workbench/previous ~/.research-workbench/resident/service.json

# 2) 还原旧版配置文件与 LaunchAgents
cp -p "${BACKUP_DIR}/manifest.json" ~/.research-workbench/install/manifest.json
cp -p "${BACKUP_DIR}/resident.json" ~/.research-workbench/server/resident.json
cp -p "${BACKUP_DIR}/resident/"*.json ~/.research-workbench/resident/ 2>/dev/null || true
cp -p "${BACKUP_DIR}/launchagents/com.research-workbench.multiuser-server.plist" ~/Library/LaunchAgents/
cp -p "${BACKUP_DIR}/launchagents/com.research-workbench.resident.plist" ~/Library/LaunchAgents/

# 3) 重启旧版 8088/3081 与 8089，并恢复旧版 resident 定时器
"${LEGACY_RELEASE}/.venv/bin/python" -m research_workbench_entrypoint web start --no-open
launchctl enable "gui/${UID_NUM}/com.research-workbench.multiuser-server"
launchctl bootstrap "gui/${UID_NUM}" ~/Library/LaunchAgents/com.research-workbench.multiuser-server.plist
launchctl enable "gui/${UID_NUM}/com.research-workbench.resident"
launchctl bootstrap "gui/${UID_NUM}" ~/Library/LaunchAgents/com.research-workbench.resident.plist

# 4) 验证已恢复至 1b37a7a759836dcfa5a90d4ad60a5f1d3b4794cf
curl -fsS http://127.0.0.1:8088/api/research/resident | python3 -m json.tool
curl -fsS -H "Host: mac-mini-1.tail947973.ts.net" http://127.0.0.1:8089/api/server/health | python3 -m json.tool
```
