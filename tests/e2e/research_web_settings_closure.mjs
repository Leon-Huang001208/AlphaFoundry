/**
 * End-to-end R2 Settings Closure acceptance suite booting a real isolated
 * FastAPI backend (app/research_web/main.py:create_app) + multiuser gateway
 * (app/research_web/multiuser/gateway.py:create_gateway) on 127.0.0.1:0.
 *
 * Covers:
 * - #/settings/channels: create -> test send (mocked outbound transport + SSRF 422 feedback) -> inline delete -> reload persistence
 * - #/settings/general: appearance PUT /api/research/appearance -> fresh context restore -> 390px mobile drawer does not clobber railMode -> reset
 * - #/settings/data: ext_finance_mcp save api_key -> data-verify-source-auth -> verified badge without secret leakage
 * - #/settings/general & #/settings/model: data-runtime-refresh + discovery tracking resident_owned protection & admin control
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const pythonPath =
  process.env.RWB_TEST_PYTHON ||
  '/Users/leon/.research-workbench/test-envs/08644973dd0d8504548771fdc7e999143233ed2e818ac1cb088c8a7e8b0341c4/bin/python';
const chromePath = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const playwrightPath =
  process.env.PLAYWRIGHT_CORE_PATH ||
  '/Users/leon/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core/index.mjs';

const PYTHON_HARNESS = `
import asyncio
import json
import os
import socket
import sys
import tempfile
from pathlib import Path
from types import SimpleNamespace

import httpx
import keyring
import uvicorn

repo_root = Path(sys.argv[1]).resolve()
sys.path.insert(0, str(repo_root))

tmp_root = Path(tempfile.mkdtemp(prefix="rwb-settings-closure-"))
data_home = tmp_root / "data"
data_home.mkdir(mode=0o700, parents=True, exist_ok=True)
(tmp_root / "logs").mkdir(parents=True, exist_ok=True)

os.environ["RESEARCH_DATA_HOME"] = str(data_home)
os.environ["LOG_DIR"] = str(tmp_root / "logs")
os.environ["RESEARCH_AUTOMATIONS_ENABLED"] = "1"
os.environ["RESEARCH_MCP_RUNTIME_ENABLED"] = "0"

# Isolate keyring in memory so macOS Keychain is never touched.
_keyring_values = {}
keyring.get_password = lambda s, a: _keyring_values.get((s, a))
keyring.set_password = lambda s, a, v: _keyring_values.__setitem__((s, a), v)
keyring.delete_password = lambda s, a: _keyring_values.pop((s, a), None)

from app.research_web.automation.transport import DeliveryTransport
from app.research_web.datahub.connections import MySQLConnectionStore
from app.research_web.main import create_app
from app.research_web.multiuser.accounts import AccountStore
from app.research_web.multiuser.gateway import create_gateway
from app.research_web.service import ResearchService
from app.research_web.store import Store

class _MemoryKeyring:
    def __init__(self):
        self.values = {}
    def get_password(self, service, account):
        return self.values.get((service, account))
    def set_password(self, service, account, value):
        self.values[(service, account)] = value
    def delete_password(self, service, account):
        self.values.pop((service, account), None)

class _MockRuntimeClient:
    async def rpc(self, method, params=None):
        if method == "host.describe":
            return {"version": "0.9.99-closure", "cwd": str(tmp_root)}
        if method == "credentials.describe":
            refs = (params or {}).get("refs", [])
            return {"credentials": {ref: {"configured": True, "source": "system_keychain"} for ref in refs}}
        if method == "llm.models":
            return {
                "groups": [
                    {
                        "id": "deepseek-official",
                        "label": "DeepSeek 官方",
                        "models": [{"id": "deepseek-chat", "label": "DeepSeek Chat"}],
                    }
                ],
                "failures": [],
            }
        return {}
    async def history(self, *_args, **_kwargs):
        return []
    async def respond(self, *_args, **_kwargs):
        return {}
    async def plugin_json(self, *_args, **_kwargs):
        return {}
    async def close(self):
        return None

_mem_keyring = _MemoryKeyring()
admin_store = Store(tmp_root / "research_admin")
admin_service = ResearchService(
    _MockRuntimeClient(),
    admin_store,
    owned=False,
    delivery_keyring_backend=_mem_keyring,
)
admin_service.connected = {"mux", "host"}
admin_service.datahub.connections = MySQLConnectionStore(tmp_root / "research_admin", keyring_backend=_mem_keyring)

# Inject mocked outbound transport for delivery channel test sends while keeping real SSRF validation!
def _mock_webhook_handler(request: httpx.Request) -> httpx.Response:
    return httpx.Response(200, json={"ok": True, "mock": "delivered"})

def _mock_public_resolver(host: str, port: int):
    return ["93.184.216.34"]

admin_service.automations.dispatcher.transport = DeliveryTransport(
    admin_service.delivery_channels,
    http_transport=httpx.MockTransport(_mock_webhook_handler),
    resolver=_mock_public_resolver,
)

# Inject mocked MCP HTTP transport for ext_finance_mcp verify without outbound network.
def _mock_mcp_handler(request: httpx.Request) -> httpx.Response:
    if request.method == "GET":
        return httpx.Response(405)
    data = json.loads(request.content)
    method = data.get("method")
    if method == "notifications/initialized":
        return httpx.Response(202)
    if method == "tools/list":
        result = {
            "tools": [
                {"name": "finance_list_tools", "inputSchema": {"type": "object"}},
                {"name": "finance_sources", "inputSchema": {"type": "object"}},
            ]
        }
    elif method == "tools/call":
        result = {
            "content": [],
            "structuredContent": {"ok": True, "tools": ["finance_sources"]},
            "isError": False,
        }
    else:
        result = {
            "protocolVersion": "2025-11-25",
            "capabilities": {"tools": {}},
            "serverInfo": {"name": "finance-mcp-mock", "version": "1.0"},
        }
    return httpx.Response(200, json={"jsonrpc": "2.0", "id": data.get("id"), "result": result})

admin_service.datahub.transport = httpx.MockTransport(_mock_mcp_handler)

admin_app = create_app(admin_service)
admin_app.state.research = admin_service
admin_app.state.hot = SimpleNamespace(close=lambda: asyncio.sleep(0))

member_store = Store(tmp_root / "research_member")
member_service = ResearchService(
    _MockRuntimeClient(),
    member_store,
    owned=False,
    delivery_keyring_backend=_mem_keyring,
)
member_service.connected = {"mux", "host"}
member_service.datahub.connections = MySQLConnectionStore(tmp_root / "research_member", keyring_backend=_mem_keyring)
member_app = create_app(member_service)
member_app.state.research = member_service
member_app.state.hot = SimpleNamespace(close=lambda: asyncio.sleep(0))

accounts = AccountStore(tmp_root / "accounts")
admin_user = accounts.create_user("admin", "ClosureAdminPass123!", role="admin")
member_user = accounts.create_user("alice", "ClosureMemberPass123!", role="user")

apps_by_user = {
    admin_user.id: admin_app,
    member_user.id: member_app,
}

class _Pool:
    def __init__(self, primary_id: str):
        self.primary_user_id = primary_id
        self.primary_ui = repo_root / "app" / "research_web" / "ui"
        self.discovery_restoration = {
            member_user.id: {"status": "not_required"},
        }
        self.discovery_tracking_paused = {}

    async def backend_for(self, user_id: str):
        return SimpleNamespace(url="http://127.0.0.1:19999", key=user_id)

    async def stop(self, user_id: str):
        return None

    async def close(self):
        return None

sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
sock.bind(("127.0.0.1", 0))
sock.listen(128)
port = sock.getsockname()[1]
origin = f"http://127.0.0.1:{port}"

transports = {uid: httpx.ASGITransport(app=app) for uid, app in apps_by_user.items()}

async def _upstream_dispatch(request: httpx.Request) -> httpx.Response:
    uid = request.headers.get("x-rwb-tenant-gateway-key") or admin_user.id
    transport = transports.get(uid, transports[admin_user.id])
    return await transport.handle_async_request(request)

upstream_client = httpx.AsyncClient(transport=httpx.MockTransport(_upstream_dispatch))
pool = _Pool(admin_user.id)
gateway_app = create_gateway(accounts, pool, origin=origin, upstream=upstream_client)

async def main():
    config = uvicorn.Config(gateway_app, loop="asyncio", lifespan="off", access_log=False, log_level="warning")
    server = uvicorn.Server(config)
    task = asyncio.create_task(server.serve(sockets=[sock]))
    while not server.started:
        await asyncio.sleep(0.02)
    print(json.dumps({
        "ready": True,
        "origin": origin,
        "tmp_root": str(tmp_root),
        "admin": {"id": admin_user.id, "username": "admin", "password": "ClosureAdminPass123!"},
        "member": {"id": member_user.id, "username": "alice", "password": "ClosureMemberPass123!"},
    }), flush=True)
    await task

try:
    asyncio.run(main())
finally:
    sock.close()
    import shutil
    shutil.rmtree(tmp_root, ignore_errors=True)
`;

async function startRealBackend() {
  const child = spawn(pythonPath, ['-c', PYTHON_HARNESS, repoRoot], {
    cwd: repoRoot,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString('utf8');
  });

  const info = await new Promise((resolve, reject) => {
    const rl = readline.createInterface({ input: child.stdout });
    const timer = setTimeout(() => {
      rl.close();
      reject(new Error(`Timed out waiting for real FastAPI backend startup. stderr=${stderr}`));
    }, 25000);
    rl.on('line', (line) => {
      try {
        const parsed = JSON.parse(line);
        if (parsed.ready) {
          clearTimeout(timer);
          rl.close();
          resolve(parsed);
        }
      } catch {
        // ignore non-JSON log lines
      }
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      rl.close();
      reject(new Error(`Backend exited early with code ${code}. stderr=${stderr}`));
    });
  });

  return {
    ...info,
    async stop() {
      await new Promise((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        child.once('exit', finish);
        try { child.kill('SIGTERM'); } catch {}
        setTimeout(() => {
          if (!settled) {
            try { child.kill('SIGKILL'); } catch {}
          }
        }, 800);
        setTimeout(finish, 3000);
      });
      if (info.tmp_root && fs.existsSync(info.tmp_root)) {
        try {
          fs.rmSync(info.tmp_root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
        } catch (cleanupErr) {
          console.error('cleanup warning:', cleanupErr?.message || cleanupErr);
        }
      }
    },
  };
}

const backend = await startRealBackend();
const { origin, admin, member } = backend;
const { chromium } = await import(pathToFileURL(playwrightPath).href);
const browser = await chromium.launch({ headless: true, executablePath: chromePath });

const pageErrors = [];
const consoleErrors = [];
const externalRequests = [];

try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.route('**/*', async (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== origin) {
      externalRequests.push(u.href);
      await route.abort();
    } else {
      await route.continue();
    }
  });

  // Authenticate as primary admin via real POST /api/server/login
  const loginRes = await ctx.request.post(`${origin}/api/server/login`, {
    headers: { Origin: origin },
    data: { username: admin.username, password: admin.password },
  });
  assert.equal(loginRes.status(), 200, `Admin login failed: ${await loginRes.text()}`);

  const page = await ctx.newPage();
  const serverErrors5xx = [];
  page.on('pageerror', (err) => pageErrors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`console.error: ${msg.text()}`);
  });
  page.on('response', (resp) => {
    if (resp.status() >= 500) serverErrors5xx.push(`${resp.status()} ${resp.url()}`);
  });

  // 1. #/settings/channels: create -> test send -> SSRF 422 feedback -> inline delete -> reload
  await page.goto(`${origin}/#/settings/channels`);
  await page.waitForSelector('[data-settings-delivery-channel-form]');

  // 1a. Create safe HTTPS webhook channel & verify test send succeeds
  const safeSecret = 'wh-closure-secret-safe-001';
  await page.fill('#dc-name', '闭环验证通道');
  await page.selectOption('#dc-kind', 'webhook');
  await page.fill('#dc-endpoint', 'https://hooks.example.com/rwb-closure');
  await page.fill('#dc-secret', safeSecret);
  await page.click('[data-settings-delivery-channel-form] button[type="submit"]');
  await page.waitForFunction(() => document.querySelector('.rwb-channel-list')?.textContent?.includes('闭环验证通道'));
  assert.equal(await page.evaluate((s) => document.body.innerText.includes(s), safeSecret), false, 'Secret must not appear in DOM');

  const safeTestBtn = page.locator('[data-channel-test]').first();
  const safeChannelId = await safeTestBtn.getAttribute('data-channel-test');
  assert.ok(safeChannelId, 'Missing data-channel-test attribute');
  await safeTestBtn.click();
  await page.waitForSelector(`[data-channel-test-result="${safeChannelId}"][data-tone="success"]`);

  // 1b. Create SSRF-unsafe target (169.254.169.254 metadata address) -> test send must fail with 422 feedback
  await page.fill('#dc-name', 'SSRF阻断验证');
  await page.selectOption('#dc-kind', 'webhook');
  await page.fill('#dc-endpoint', 'https://169.254.169.254/latest/meta-data/');
  await page.fill('#dc-secret', 'wh-ssrf-secret-002');
  await page.click('[data-settings-delivery-channel-form] button[type="submit"]');
  await page.waitForFunction(() => document.querySelector('.rwb-channel-list')?.textContent?.includes('SSRF阻断验证'));

  const ssrfTestBtn = page.locator('.rwb-channel-item', { hasText: 'SSRF阻断验证' }).locator('[data-channel-test]');
  const ssrfChannelId = await ssrfTestBtn.getAttribute('data-channel-test');
  await ssrfTestBtn.click();
  await page.waitForSelector(`[data-channel-test-result="${ssrfChannelId}"][data-tone="danger"]`);
  consoleErrors.length = 0; // consume intentional 422 browser resource log

  // 1c. Delete both channels via inline confirmation & verify removed across reload
  for (const cid of [safeChannelId, ssrfChannelId]) {
    await page.click(`[data-channel-delete="${cid}"]`);
    await page.waitForSelector(`[data-channel-delete-confirm="${cid}"]`);
    await page.click(`[data-channel-delete-confirm="${cid}"]`);
    await page.waitForFunction(
      (id) => !document.querySelector(`[data-channel-delete="${id}"]`),
      cid,
    );
  }
  await page.reload();
  await page.waitForSelector('[data-settings-delivery-channel-form]');
  assert.equal(await page.locator('[data-channel-delete]').count(), 0, 'Deleted channels must stay removed on reload');

  // 2. #/settings/general: Appearance PUT /api/research/appearance -> fresh context restore -> 390px isolation -> reset
  await page.goto(`${origin}/#/settings/general`);
  await page.waitForSelector('.appearance-settings');

  const putPromise = page.waitForResponse(
    (resp) => resp.url().includes('/api/research/appearance') && resp.request().method() === 'PUT',
  );
  await page.selectOption('select[data-appearance-option="glass"]', 'clear');
  const putResp = await putPromise;
  assert.equal(putResp.status(), 200);

  await page.click('[role="radiogroup"][aria-label="字体缩放"] label:has-text("大号")');
  await page.click('[role="radiogroup"][aria-label="主导航栏模式"] label:has-text("紧凑")');
  await page.click('label:has(#ux-contrast-toggle)');
  await page.waitForSelector('[data-appearance-sync-status="synced"]');

  // Open a second fresh browser context (no localStorage) and log in as same admin -> preferences must restore from server
  const freshCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await freshCtx.route('**/*', async (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== origin) await route.abort();
    else await route.continue();
  });
  await freshCtx.request.post(`${origin}/api/server/login`, {
    headers: { Origin: origin },
    data: { username: admin.username, password: admin.password },
  });
  const freshPage = await freshCtx.newPage();
  freshPage.on('pageerror', (err) => pageErrors.push(`fresh pageerror: ${err.message}`));
  await freshPage.goto(`${origin}/#/settings/general`);
  await freshPage.waitForFunction(
    () =>
      document.documentElement.dataset.glass === 'clear' &&
      document.documentElement.dataset.fontScale === 'large' &&
      document.documentElement.dataset.railMode === 'compact' &&
      document.documentElement.dataset.contrast === 'high',
  );

  // Mobile 390px drawer must NOT clobber desktop railMode
  await freshPage.setViewportSize({ width: 390, height: 844 });
  await freshPage.click('.topbar .menu-toggle');
  await freshPage.waitForSelector('.secondary-sidebar.mobile-open');
  await freshPage.keyboard.press('Escape');
  await freshPage.setViewportSize({ width: 1440, height: 900 });
  assert.equal(
    await freshPage.evaluate(() => document.documentElement.dataset.railMode),
    'compact',
    'Mobile 390px drawer must not clobber desktop railMode',
  );
  await freshCtx.close();

  // Reset appearance defaults
  const resetPut = page.waitForResponse(
    (resp) => resp.url().includes('/api/research/appearance') && resp.request().method() === 'PUT',
  );
  await page.click('[data-appearance-reset]');
  const resetResp = await resetPut;
  assert.equal(resetResp.status(), 200);
  await page.waitForFunction(
    () =>
      document.documentElement.dataset.glass === 'frosted' &&
      document.documentElement.dataset.railMode === 'standard',
  );

  // 3. #/settings/data: ext_finance_mcp save api_key -> verify without secret leakage
  const mcpSecret = 'mcp-closure-secret-never-leak-999';
  await page.goto(`${origin}/#/settings/data?connection=ext_finance_mcp`);
  await page.waitForSelector('[data-connection-config="ext_finance_mcp"] input[name="api_key"]');
  await page.fill('[data-connection-config="ext_finance_mcp"] input[name="api_key"]', mcpSecret);
  await page.click('[data-connection-config="ext_finance_mcp"] button[type="submit"]');
  await page.waitForSelector('[data-verify-source-auth="ext_finance_mcp"]');
  const verifyRespPromise = page.waitForResponse(
    (resp) => resp.url().includes('/api/research/data/sources/ext_finance_mcp/configuration/verify'),
  );
  await page.click('[data-verify-source-auth="ext_finance_mcp"]');
  const verifyResp = await verifyRespPromise;
  assert.equal(verifyResp.status(), 200);
  const verifyText = await verifyResp.text();
  assert.equal(verifyText.includes(mcpSecret), false, 'Verify response must never leak api_key');
  await page.waitForSelector('[data-source-auth-status="verified"]');
  assert.equal(
    await page.evaluate((s) => document.body.innerText.includes(s), mcpSecret),
    false,
    'DOM must never expose ext_finance_mcp api_key',
  );

  // 4. #/settings/general & #/settings/model: runtime refresh + discovery tracking status/control
  await page.goto(`${origin}/#/settings/general`);
  await page.waitForSelector('[data-runtime-refresh]');
  const rtRefreshGeneral = page.waitForResponse(
    (resp) => resp.url().includes('/api/research/runtime/refresh') && resp.request().method() === 'POST',
  );
  await page.click('.rwb-discovery-diagnostics [data-runtime-refresh]');
  const rtGeneralResp = await rtRefreshGeneral;
  assert.equal(rtGeneralResp.status(), 200);
  const rtGeneralPayload = await rtGeneralResp.json();
  assert.equal(rtGeneralPayload.ok, true);
  assert.ok(rtGeneralPayload.refreshed_at);
  await page.waitForFunction(
    (ts) => document.querySelector('[data-runtime-diagnostic-summary]')?.textContent?.includes(ts),
    rtGeneralPayload.refreshed_at,
  );

  // Resident protection on primary scope
  await page.waitForSelector('[data-discovery-resident-protected]');
  assert.equal(await page.locator('[data-discovery-control="pause"]').count(), 0);

  // Also test runtime refresh on #/settings/model
  await page.goto(`${origin}/#/settings/model`);
  await page.waitForSelector('.rwb-runtime-diagnostics [data-runtime-refresh]');
  const rtRefreshModel = page.waitForResponse(
    (resp) => resp.url().includes('/api/research/runtime/refresh') && resp.request().method() === 'POST',
  );
  await page.click('.rwb-runtime-diagnostics [data-runtime-refresh]');
  assert.equal((await rtRefreshModel).status(), 200);
  await page.waitForSelector('.rwb-runtime-diagnostics [data-runtime-refreshed-at]');

  // Non-primary user discovery tracking pause/resume control by admin
  await page.goto(`${origin}/#/settings/general`);
  await page.waitForSelector('#discovery-target-user');
  await page.selectOption('#discovery-target-user', member.id);
  await page.waitForSelector('[data-discovery-control="pause"]');
  const pausePromise = page.waitForResponse(
    (resp) => resp.url().includes('/api/server/discovery-tracking/control') && resp.request().method() === 'POST',
  );
  await page.click('[data-discovery-control="pause"]');
  const pauseResp = await pausePromise;
  assert.equal(pauseResp.status(), 200);
  assert.equal((await pauseResp.json()).paused, true);

  const resumePromise = page.waitForResponse(
    (resp) => resp.url().includes('/api/server/discovery-tracking/control') && resp.request().method() === 'POST',
  );
  await page.click('[data-discovery-control="resume"]');
  const resumeResp = await resumePromise;
  assert.equal(resumeResp.status(), 200);
  assert.equal((await resumeResp.json()).paused, false);

  assert.deepEqual(externalRequests, [], `Unexpected external requests: ${externalRequests.join(', ')}`);
  assert.deepEqual(serverErrors5xx, [], `Unexpected 5xx responses: ${serverErrors5xx.join(', ')}`);
  assert.deepEqual(pageErrors, [], `Browser page errors: ${pageErrors.join('; ')}`);
  assert.deepEqual(consoleErrors, [], `Browser console errors: ${consoleErrors.join('; ')}`);

  console.log(
    JSON.stringify({
      status: 'PASS',
      checks: [
        'channels-create-test-ssrf-delete-reload',
        'appearance-put-cross-context-restore-mobile-isolation-reset',
        'ext-finance-mcp-save-verify-no-secret-leak',
        'runtime-refresh-general-and-model',
        'discovery-tracking-resident-protected-and-admin-control',
      ],
    }),
  );
  await ctx.close();
} finally {
  await browser.close();
  await backend.stop();
}
