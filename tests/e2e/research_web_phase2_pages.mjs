/**
 * Phase 2 E2E acceptance suite for core migrated pages (FinGPT, Market, Assets)
 * and unmigrated module compatibility across viewports, themes, and glass modes.
 * Runs exclusively against an isolated ephemeral 127.0.0.1:0 fixture server.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const uiRoot = path.join(repoRoot, 'app/research_web/ui');
const chromePath = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const playwrightPath =
  process.env.PLAYWRIGHT_CORE_PATH ||
  '/Users/leon/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core/index.mjs';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

function startPhase2FixtureServer() {
  const account = {
    id: 'acct-phase2-admin',
    username: 'phase2_tester',
    display_name: 'Phase2 Tester',
    role: 'admin',
    primary: true,
    status: 'active',
  };

  let appearancePrefs = {
    themePreference: 'system',
    glass: 'frosted',
    motion: 'system',
    density: 'comfortable',
    contrast: 'standard',
    fontScale: 'default',
    railMode: 'standard',
  };

  const sessions = new Map([
    [
      's-fin-1',
      {
        id: 's-fin-1',
        mode: 'fingpt',
        title: '贵州茅台三季报分析',
        status: 'completed',
        updated_at: '2026-12-03T08:00:00Z',
        messages: [
          { id: 'm1', role: 'user', text: '分析贵州茅台现金流', content: '分析贵州茅台现金流' },
          {
            id: 'm2',
            role: 'assistant',
            text: '**结论**：经营性现金流稳健。',
            content: '**结论**：经营性现金流稳健。',
          },
        ],
        activities: [],
        files: [],
        datasets: [],
      },
    ],
    [
      's-fin-2',
      {
        id: 's-fin-2',
        mode: 'fingpt',
        title: '宁德时代出海毛利率对比',
        status: 'completed',
        updated_at: '2026-12-03T07:30:00Z',
        messages: [
          { id: 'm3', role: 'assistant', text: '储能业务毛利率维持高位。', content: '储能业务毛利率维持高位。' },
        ],
        activities: [],
        files: [],
        datasets: [],
      },
    ],
    [
      's-fin-3',
      {
        id: 's-fin-3',
        mode: 'fingpt',
        title: '待授权与提问会话',
        status: 'waiting_approval',
        updated_at: '2026-12-03T08:10:00Z',
        messages: [
          { id: 'm4', role: 'assistant', text: '需要您确认授权并回答参数问题。', content: '需要您确认授权并回答参数问题。' },
        ],
        approvals: [
          { id: 'app-e2e-1', title: '授权读取外部行情', detail: '验证会话级审批按钮', risk: 'low', status: 'pending' },
        ],
        questions: [
          {
            id: 'q-e2e-1',
            title: '研究范围确认',
            status: 'pending',
            items: [
              {
                id: 'qi-1',
                question: '选择目标市场',
                multiSelect: false,
                options: [{ label: 'A股' }, { label: '港股' }],
              },
            ],
          },
        ],
        activities: [],
        files: [],
        datasets: [],
      },
    ],
    [
      's-claw-1',
      {
        id: 's-claw-1',
        mode: 'claw',
        title: 'Claw 自动化任务',
        status: 'completed',
        updated_at: '2026-12-03T08:15:00Z',
        messages: [{ id: 'mc1', role: 'assistant', text: 'Claw 准备就绪。', content: 'Claw 准备就绪。' }],
        activities: [],
        files: [],
        datasets: [],
      },
    ],
  ]);

  let chartPrefs = {
    panels: ['volume', 'macd'],
    favorites: ['volume'],
    indicator_settings: {
      volume: { short: 5, long: 10 },
      macd: { fast: 12, slow: 26, signal: 9 },
    },
    chip_settings: {
      algorithm: 'triangle',
      decay: 1,
      peakUpperPct: 90,
      peakLowerPct: 10,
      showPeak: true,
      ageShort: 15,
      ageMiddle: 60,
      ageLong: 120,
      visibleAges: ['short', 'middle', 'long'],
      overlayEnabled: true,
      overlayDays: 60,
    },
    revision: 1,
  };

  const sseClients = new Map();
  const requests = [];
  let createdSeq = 0;
  let runtimeEngine = 'dsh';
  let watchlistSeq = 1;
  let noteSeq = 0;
  let alertSeq = 0;
  const watchlists = [{ id: 'wl-1', name: '核心持仓', items: [{ symbol: '600519.SH', name: '贵州茅台' }] }];
  const assetNotes = [];
  const assetAlerts = [];
  const todayIso = new Date().toISOString().slice(0, 10);
  const assetDatasets = {
    'ds-overview': [{ asset: '600519.SH', name: '贵州茅台', price: 1520, change_pct: 4.25, pe_ttm: 22.1, pb: 7.4 }],
    'ds-financials': [
      {
        report_period: '2026-09-30',
        revenue: 120000000000,
        net_profit_parent: 60000000000,
        roe: 24.5,
        gross_margin_pct: 91.8,
        operating_cashflow: 68500000000,
      },
    ],
    'ds-capital': [{ date: todayIso, main_net: 450000000, north_net: 120000000 }],
    'ds-history': [
      { date: '2026-12-01', open: 1480, high: 1495, low: 1475, close: 1490, volume: 10000 },
      { date: '2026-12-02', open: 1490, high: 1510, low: 1488, close: 1505, volume: 12000 },
      { date: '2026-12-03', open: 1506, high: 1528, low: 1502, close: 1520, volume: 15000 },
    ],
  };
  const assetObservation = {
    id: 'obs-600519',
    session_id: 's-fin-1',
    asset: '600519.SH',
    asset_type: 'stock',
    status: 'completed',
    updated_at: `${todayIso}T07:00:00Z`,
    blocks: {
      overview: { status: 'ready', dataset: { dataset_id: 'ds-overview', row_count: 1 } },
      financials: { status: 'ready', dataset: { dataset_id: 'ds-financials', row_count: 1 } },
      capital: { status: 'ready', dataset: { dataset_id: 'ds-capital', row_count: 1 } },
      history: { status: 'ready', dataset: { dataset_id: 'ds-history', row_count: 3 } },
    },
  };

  function broadcastSession(id) {
    const sess = sessions.get(id);
    const streams = sseClients.get(id);
    if (!sess || !streams) return;
    const line = `event: snapshot\ndata: ${JSON.stringify(sess)}\n\n`;
    for (const res of streams) {
      res.write(line);
    }
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const rawBody = Buffer.concat(chunks).toString('utf8');
    let body = null;
    if (rawBody) {
      try {
        body = JSON.parse(rawBody);
      } catch {
        body = null;
      }
    }
    requests.push({ method: req.method, path: url.pathname, search: url.search, body });

    const sendJson = (obj, status = 200) => {
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(JSON.stringify(obj));
    };

    if (url.pathname === '/' || url.pathname === '/index.html') {
      let html = fs.readFileSync(path.join(uiRoot, 'index.html'), 'utf8');
      const boot = `<script>window.__RWB_ACCOUNT__=${JSON.stringify(account)};window.__RWB_USER_ID__=${JSON.stringify(account.id)};window.__RWB_USER_ROLE__=${JSON.stringify(account.role)};document.documentElement.dataset.rwbPrimary="true";</script>`;
      html = html.replace('</head>', `${boot}</head>`);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }

    if (url.pathname === '/static/qa-dist/qa.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end('export function mountQA(el) { return { render() { el.dataset.qaMounted = "true"; el.textContent = "QA Ready"; }, dispose() {} }; }\n');
      return;
    }
    if (url.pathname === '/static/qa-dist/qa.css') {
      res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end('');
      return;
    }
    if (url.pathname.startsWith('/static/')) {
      const rel = url.pathname.slice('/static/'.length).replace(/^\/+/, '');
      const full = path.resolve(uiRoot, rel);
      if (!full.startsWith(uiRoot + path.sep) && full !== uiRoot) {
        res.writeHead(403);
        res.end();
        return;
      }
      if (!fs.existsSync(full) || fs.statSync(full).isDirectory()) {
        res.writeHead(404);
        res.end();
        return;
      }
      const ext = path.extname(full);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(full).pipe(res);
      return;
    }

    if (url.pathname === '/api/server/me') {
      sendJson({ user: account, primary: true });
      return;
    }
    if (url.pathname === '/api/server/discovery-tracking-status') {
      sendJson({ status: 'resident_owned' });
      return;
    }
    if (url.pathname === '/api/research/appearance') {
      if (req.method === 'PUT') {
        appearancePrefs = { ...appearancePrefs, ...(body || {}) };
        sendJson({ preferences: appearancePrefs, customized: true, updated_at: '2026-12-03T08:00:00Z' });
        return;
      }
      sendJson({ preferences: appearancePrefs, customized: false, updated_at: null });
      return;
    }
    if (url.pathname === '/__test/runtime') {
      runtimeEngine = url.searchParams.get('engine') || 'dsh';
      sendJson({ ok: true, execution_engine: runtimeEngine });
      return;
    }
    if (url.pathname === '/api/research/runtime') {
      sendJson({
        connected: true,
        credential_configured: true,
        execution_engine: runtimeEngine,
        provider: 'deepseek-official',
        model: 'deepseek-chat',
        report_workflows_allowed: true,
      });
      return;
    }
    if (url.pathname === '/api/research/models') {
      sendJson({
        groups: [{ provider: 'deepseek-official', models: ['deepseek-chat', 'deepseek-reasoner'] }],
        failures: [],
      });
      return;
    }
    if (url.pathname === '/api/research/workspaces') {
      sendJson({ items: [{ id: 'ws-default', name: '默认工作区' }] });
      return;
    }
    if (url.pathname === '/api/research/capabilities') {
      sendJson({
        items: [
          {
            id: 'company-research',
            kind: 'skill',
            name: '公司深度研报',
            description: '公司财报与估值全维度研究',
            enabled: true,
            version: 1,
          },
        ],
      });
      return;
    }
    if (url.pathname === '/api/research/sessions') {
      if (req.method === 'POST') {
        createdSeq += 1;
        const id = `s-fin-created-${createdSeq}`;
        const created = {
          id,
          mode: body?.mode || 'fingpt',
          title: '新投研对话',
          status: 'idle',
          updated_at: '2026-12-03T08:05:00Z',
          messages: [],
          activities: [],
          files: [],
          datasets: [],
        };
        sessions.set(id, created);
        sendJson(created, 201);
        return;
      }
      sendJson({
        items: [...sessions.values()].map((s) => ({
          id: s.id,
          mode: s.mode,
          title: s.title,
          status: s.status,
          updated_at: s.updated_at,
        })),
      });
      return;
    }
    const sessMatch = /^\/api\/research\/sessions\/([^/]+)(?:\/(messages|cancel|events|approvals|questions)(?:\/([^/]+))?)?$/.exec(url.pathname);
    if (sessMatch) {
      const sid = decodeURIComponent(sessMatch[1]);
      const action = sessMatch[2] || '';
      const subId = sessMatch[3] ? decodeURIComponent(sessMatch[3]) : '';
      const sess = sessions.get(sid);
      if (!sess) {
        sendJson({ error: { code: 'not_found', message: 'Session not found' } }, 404);
        return;
      }
      if (action === 'approvals' && req.method === 'POST') {
        const target = (sess.approvals || []).find((a) => a.id === subId);
        if (target) {
          target.status = body?.decision === 'approve' ? 'approved' : 'denied';
        }
        broadcastSession(sid);
        sendJson({ ok: true, approval_id: subId, decision: body?.decision });
        return;
      }
      if (action === 'questions' && req.method === 'POST') {
        const target = (sess.questions || []).find((q) => q.id === subId);
        if (target) {
          target.status = 'submitted';
          target.answered = true;
          target.answers = body?.answers || [];
        }
        broadcastSession(sid);
        sendJson({ ok: true, question_id: subId, answers: body?.answers || [] });
        return;
      }
      if (action === 'events') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.write(': connected\n\n');
        if (!sseClients.has(sid)) sseClients.set(sid, new Set());
        sseClients.get(sid).add(res);
        req.on('close', () => {
          sseClients.get(sid)?.delete(res);
        });
        return;
      }
      if (action === 'messages' && req.method === 'POST') {
        sess.status = 'running';
        sess.messages = [
          ...sess.messages,
          { id: `u-${Date.now()}`, role: 'user', text: body?.text || '', content: body?.text || '' },
          { id: `a-${Date.now()}`, role: 'assistant', text: '正在检索财报与行情数据...', content: '正在检索财报与行情数据...', streaming: true },
        ];
        broadcastSession(sid);
        sendJson({ accepted: true, session_id: sid }, 202);
        return;
      }
      if (action === 'cancel' && req.method === 'POST') {
        sess.status = 'cancelled';
        const last = sess.messages.at(-1);
        if (last && last.role === 'assistant') {
          last.streaming = false;
          last.stopped = true;
        }
        broadcastSession(sid);
        sendJson({ accepted: true, status: 'cancelled' });
        return;
      }
      sendJson(sess);
      return;
    }
    if (url.pathname.startsWith('/api/research/navigation/')) {
      sendJson({
        metadata: { mode: url.pathname.split('/').at(-1), revision: 1, pinned: [], project_order: ['default'] },
        projects: [{ id: 'default', name: '默认项目', archived: false }],
      });
      return;
    }
    if (url.pathname === '/api/research/market/snapshot') {
      sendJson({
        market_state: { state: 'closed', trade_date: '2026-12-03' },
        sections: {
          quotes: {
            snapshot_id: 'snap-quotes-1',
            complete: true,
            as_of: '2026-12-03T07:00:00Z',
            retrieved_at: '2026-12-03T07:05:00Z',
            provider: 'eastmoney',
            summary: {
              breadth: { up: 3100, down: 1850, flat: 120, unknown: 0 },
              amount: 1250000000000,
              gainers: [{ asset: '600519.SH', name: '贵州茅台', change_pct: 4.25 }],
              losers: [{ asset: '000001.SZ', name: '平安银行', change_pct: -2.15 }],
            },
            rows: [
              { asset: '600519.SH', code: '600519', name: '贵州茅台(SH600519-主)', exchange: 'SH', price: 1520.0, change_pct: 4.25, volume: 3200000000, amount: 4864000000 },
              { asset: '000001.SZ', code: '000001', name: '平安银行(SZ000001-深)', exchange: 'SZ', price: 11.2, change_pct: -2.15, volume: 9500000000, amount: 1064000000 },
            ],
          },
          industry: {
            snapshot_id: 'snap-ind-1',
            complete: true,
            rows: [{ board_id: 'BK0477', name: '酿酒行业', change_pct: 3.12 }],
          },
          concept: {
            snapshot_id: 'snap-con-1',
            complete: true,
            rows: [{ board_id: 'BK0800', name: '算力概念', change_pct: 2.45 }],
          },
          'flows:industry:today': {
            snapshot_id: 'snap-flow-1',
            complete: true,
            rows: [{ board_id: 'BK0477', name: '酿酒行业', change_pct: 3.12, main_net: 1250000000, main_ratio_pct: 4.5 }],
          },
        },
      });
      return;
    }
    if (url.pathname.startsWith('/api/research/data/tools/') && url.pathname.endsWith('/execute')) {
      const toolName = url.pathname.split('/')[5];
      if (toolName === 'get_index_price_indicators') {
        sendJson({
          data_success: true,
          status: 'complete',
          rows: [
            {
              index_id: '000001.SH',
              market: 'CN',
              name: '上证指数',
              price: 3320.5,
              change: 38.2,
              change_pct: 1.16,
              daily_bars: [
                { date: '2026-12-01', open: 3280, high: 3295, low: 3270, close: 3282.3, volume: 1000000 },
                { date: '2026-12-02', open: 3283, high: 3305, low: 3280, close: 3300.1, volume: 1100000 },
                { date: '2026-12-03', open: 3301, high: 3325, low: 3298, close: 3320.5, volume: 1200000 },
              ],
            },
          ],
        });
        return;
      }
      if (toolName === 'get_economic_calendar') {
        const srcId = body?.args?.source_id || body?.source_id || 'fed_fomc';
        sendJson({
          data_success: true,
          status: 'complete',
          retrieved_at: `${todayIso}T08:00:00Z`,
          rows:
            srcId === 'fed_fomc'
              ? [{ id: 'eco-today-1', date: todayIso, title: 'FOMC 利率决议纪要' }]
              : [],
        });
        return;
      }
      sendJson({
        data_success: true,
        status: 'complete',
        snapshot_id: 'snap-tool-1',
        rows: [
          { asset: '600519.SH', code: '600519', name: '贵州茅台', exchange: 'SH', price: 1520.0, change_pct: 4.25, volume: 3200000, amount: 4864000000 },
          { asset: '000001.SZ', code: '000001', name: '平安银行', exchange: 'SZ', price: 11.2, change_pct: -2.15, volume: 95000000, amount: 1064000000 },
        ],
        summary: {
          breadth: { up: 3100, down: 1850, flat: 120, unknown: 0 },
          amount: 1250000000000,
          gainers: [{ asset: '600519.SH', name: '贵州茅台', change_pct: 4.25 }],
          losers: [{ asset: '000001.SZ', name: '平安银行', change_pct: -2.15 }],
        },
        days: [{ date: todayIso, status: 'covered', counts: { economic: 1, ipo: 0, notify: 1, report: 0 } }],
        items: [{ id: 'cal-1', date: todayIso, title: '财新制造业 PMI', category: 'economic', market: 'CN' }],
      });
      return;
    }
    if (url.pathname === '/api/research/events/timeline') {
      const startParam = url.searchParams.get('start') || '';
      const isJumpDay = startParam === '2026-12-01' && url.searchParams.get('end') === '2026-12-01';
      sendJson({
        items: [
          isJumpDay
            ? {
                id: 'ev-jump-1',
                revision: 1,
                payload: {
                  title: '历史回放目标事件',
                  category: 'policy',
                  markets: ['CN'],
                  occurrence_start: '2026-12-01',
                  description: '验证 jump-date 提交跳转',
                },
              }
            : {
                id: 'ev-market-1',
                revision: 1,
                payload: {
                  title: '央行公开市场操作',
                  category: 'policy',
                  markets: ['CN'],
                  occurrence_start: '2026-12-03',
                  description: '开展 7 天期逆回购操作',
                },
              },
        ],
        sources: [{ id: 'pboc', label: '中国人民银行' }],
        next_cursor: '',
      });
      return;
    }
    if (url.pathname === '/api/research/events/ev-market-1') {
      sendJson({
        id: 'ev-market-1',
        revision: 1,
        payload: {
          title: '央行公开市场操作',
          category: 'policy',
          markets: ['CN'],
          occurrence_start: '2026-12-03',
          description: '开展 7 天期逆回购操作',
        },
      });
      return;
    }
    if (url.pathname === '/api/research/market-scores/runs') {
      sendJson({ items: [], next_cursor: '' });
      return;
    }
    if (url.pathname === '/api/research/assets/observations') {
      sendJson({ items: [assetObservation] });
      return;
    }
    if (url.pathname === '/api/research/assets/observations/obs-600519') {
      sendJson(assetObservation);
      return;
    }
    const blockLoadMatch = /^\/api\/research\/assets\/observations\/obs-600519\/blocks\/([^/]+)\/load$/.exec(url.pathname);
    if (blockLoadMatch && req.method === 'POST') {
      sendJson(assetObservation);
      return;
    }
    const dsRowsMatch = /^\/api\/research\/sessions\/[^/]+\/datasets\/([^/]+)\/rows$/.exec(url.pathname);
    if (dsRowsMatch) {
      const items = assetDatasets[decodeURIComponent(dsRowsMatch[1])] || [];
      sendJson({ items, total: items.length, offset: 0 });
      return;
    }
    if (url.pathname === '/api/research/assets/workspace') {
      sendJson({
        observations: [assetObservation],
        observation: assetObservation,
        rows: {
          overview: assetDatasets['ds-overview'],
          financials: assetDatasets['ds-financials'],
          capital: assetDatasets['ds-capital'],
          history: assetDatasets['ds-history'],
        },
        watchlists,
        notes: assetNotes,
        alerts: assetAlerts,
        notifications: [],
        preferences: chartPrefs,
      });
      return;
    }
    if (url.pathname === '/api/research/watchlists') {
      if (req.method === 'POST') {
        watchlistSeq += 1;
        const created = { id: `wl-${watchlistSeq}`, name: body?.name || `列表${watchlistSeq}`, items: [] };
        watchlists.push(created);
        sendJson(created, 201);
        return;
      }
      sendJson({ items: watchlists });
      return;
    }
    const wlItemsMatch = /^\/api\/research\/watchlists\/([^/]+)\/items$/.exec(url.pathname);
    if (wlItemsMatch && req.method === 'POST') {
      const targetList = watchlists.find((w) => w.id === decodeURIComponent(wlItemsMatch[1])) || watchlists[0];
      const entry = { symbol: body?.asset || '600519.SH', name: body?.name || body?.asset || '600519.SH' };
      if (!targetList.items.some((i) => i.symbol === entry.symbol)) {
        targetList.items.push(entry);
      }
      sendJson({ ok: true, item: entry }, 201);
      return;
    }
    if (url.pathname === '/api/research/asset-notes') {
      if (req.method === 'POST') {
        noteSeq += 1;
        const created = {
          id: `note-${noteSeq}`,
          asset: body?.asset || '600519.SH',
          title: body?.asset || '观察笔记',
          detail: body?.text || '',
          text: body?.text || '',
          updated_at: `${todayIso}T09:00:00Z`,
        };
        assetNotes.push(created);
        sendJson(created, 201);
        return;
      }
      sendJson({ items: assetNotes });
      return;
    }
    if (url.pathname === '/api/research/asset-alerts') {
      if (req.method === 'POST') {
        alertSeq += 1;
        const created = {
          id: `alert-${alertSeq}`,
          asset: body?.asset || '600519.SH',
          field: body?.field || 'price',
          operator: body?.operator || 'gte',
          threshold: body?.threshold ?? 0,
          enabled: true,
          condition_active: false,
        };
        assetAlerts.push(created);
        sendJson(created, 201);
        return;
      }
      sendJson({ items: assetAlerts });
      return;
    }
    if (url.pathname === '/api/research/assets/search') {
      sendJson({
        items: [
          { asset: '600519.SH', name: '贵州茅台', asset_type: 'stock', market: 'CN' },
          { asset: '300750.SZ', name: '宁德时代', asset_type: 'stock', market: 'CN' },
        ],
      });
      return;
    }
    if (url.pathname === '/api/research/assets/chart-preferences') {
      if (req.method === 'PUT') {
        chartPrefs = { ...chartPrefs, ...(body || {}), revision: chartPrefs.revision + 1 };
      }
      sendJson(chartPrefs);
      return;
    }
    if (url.pathname === '/api/research/operations/summary') {
      sendJson({
        usage: { total_tokens: 1200 },
        tools: { total: 4 },
        datahub: { sources: 3 },
        services: { status: 'ready' },
        storage: { used_bytes: 1024 },
      });
      return;
    }

    sendJson({
      items: [],
      groups: [],
      sources: [],
      capabilities: [],
      tools: [],
      workspaces: [],
      report_workflows: [],
      runs: [],
      profiles: [],
    });
  });

  return {
    server,
    origin: () => `http://127.0.0.1:${server.address().port}`,
    requests: () => requests,
    closeStreams() {
      for (const set of sseClients.values()) {
        for (const stream of set) stream.end();
      }
      sseClients.clear();
    },
  };
}

async function assertLayoutAndContrast(page, label) {
  const metrics = await page.evaluate(() => {
    const html = document.documentElement;
    const main = document.querySelector('#main');
    const bodyStyle = getComputedStyle(document.body);
    const mainStyle = main ? getComputedStyle(main) : bodyStyle;
    const h1 = document.querySelector('#main h1, #main h2');
    const hStyle = h1 ? getComputedStyle(h1) : mainStyle;
    return {
      innerWidth: window.innerWidth,
      scrollWidth: html.scrollWidth,
      mainScrollWidth: main ? main.scrollWidth : 0,
      mainClientWidth: main ? main.clientWidth : 0,
      bodyColor: bodyStyle.color,
      bodyBg: bodyStyle.backgroundColor,
      headingColor: hStyle.color,
      headingOpacity: hStyle.opacity,
    };
  });
  assert.ok(
    metrics.scrollWidth <= metrics.innerWidth + 1,
    `[${label}] horizontal overflow: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`,
  );
  assert.notEqual(
    metrics.headingColor,
    metrics.bodyBg,
    `[${label}] heading color matches body background (${metrics.headingColor})`,
  );
  assert.ok(Number(metrics.headingOpacity) >= 0.8, `[${label}] heading opacity too low: ${metrics.headingOpacity}`);
}

async function assertKeyboardTableScroll(page, { precedingSelector, tableSelector, expectedLabel, label }) {
  await page.waitForSelector(tableSelector, { state: 'visible' });
  const tableState = await page.evaluate(
    ({ sel }) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      return {
        tabIndex: el.getAttribute('tabindex'),
        role: el.getAttribute('role'),
        ariaLabel: el.getAttribute('aria-label') || '',
        scopeColCount: el.querySelectorAll('thead th[scope="col"]').length,
        thCount: el.querySelectorAll('thead th').length,
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
      };
    },
    { sel: tableSelector },
  );
  assert.ok(tableState, `[${label}] missing ${tableSelector}`);
  assert.equal(tableState.tabIndex, '0', `[${label}] ${tableSelector} must have tabindex="0"`);
  assert.equal(tableState.role, 'region', `[${label}] ${tableSelector} must have role="region"`);
  assert.ok(tableState.ariaLabel.trim().length > 0, `[${label}] ${tableSelector} must have non-empty aria-label`);
  if (expectedLabel) {
    assert.equal(tableState.ariaLabel, expectedLabel, `[${label}] unexpected aria-label`);
  }
  assert.ok(tableState.thCount > 0 && tableState.scopeColCount === tableState.thCount, `[${label}] all <th> must have scope="col"`);
  assert.ok(
    tableState.scrollWidth > tableState.clientWidth,
    `[${label}] expected overflowing table at 390px: scrollWidth=${tableState.scrollWidth}, clientWidth=${tableState.clientWidth}`,
  );

  await page.waitForSelector(precedingSelector, { state: 'visible' });
  await page.locator(precedingSelector).focus();
  let focused = false;
  for (let step = 0; step < 12; step += 1) {
    await page.keyboard.press('Tab');
    focused = await page.evaluate((sel) => document.activeElement === document.querySelector(sel), tableSelector);
    if (focused) break;
  }
  assert.equal(focused, true, `[${label}] Tab from ${precedingSelector} did not focus ${tableSelector}`);

  const focusMetrics = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    const style = getComputedStyle(el);
    return {
      matchesFocusVisible: el.matches(':focus-visible'),
      outlineStyle: style.outlineStyle,
      outlineWidth: style.outlineWidth,
      scrollLeftBefore: el.scrollLeft,
    };
  }, tableSelector);
  assert.equal(focusMetrics.matchesFocusVisible, true, `[${label}] ${tableSelector} must match :focus-visible on Tab`);
  assert.notEqual(focusMetrics.outlineStyle, 'none', `[${label}] ${tableSelector} must show visible outline`);

  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(
    ({ sel, before }) => {
      const el = document.querySelector(sel);
      return Boolean(el) && el.scrollLeft > before;
    },
    { sel: tableSelector, before: focusMetrics.scrollLeftBefore },
  );
  const scrollLeftAfter = await page.evaluate((sel) => document.querySelector(sel)?.scrollLeft || 0, tableSelector);
  assert.ok(
    scrollLeftAfter > focusMetrics.scrollLeftBefore,
    `[${label}] ArrowRight must increase scrollLeft (before=${focusMetrics.scrollLeftBefore}, after=${scrollLeftAfter})`,
  );
}

const fixture = startPhase2FixtureServer();
await new Promise((resolve) => fixture.server.listen(0, '127.0.0.1', resolve));
const origin = fixture.origin();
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

  const page = await ctx.newPage();
  page.on('pageerror', (err) => pageErrors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`console.error: ${msg.text()}`);
  });

  // 1. FinGPT Workbench (#/fingpt): quick skill, depth/source toggles, composer input, submit + SSE stream + cancel, session switch, #/qa, #/fingpt?view=projects
  await page.goto(`${origin}/#/fingpt`);
  await page.waitForSelector('[data-rwb-react-fingpt="true"]');
  await page.waitForSelector('#composer #prompt');

  // Research depth select (#research-depth) and source scope checkbox ([data-research-source]) toggles
  await page.waitForSelector('#research-depth');
  await page.selectOption('#research-depth', 'deep');
  await page.waitForFunction(() => document.querySelector('#research-depth')?.value === 'deep');
  await page.selectOption('#research-depth', 'quick');
  await page.waitForFunction(() => document.querySelector('#research-depth')?.value === 'quick');

  const uploadsCheckbox = page.locator('[data-research-source="uploads"]');
  await uploadsCheckbox.waitFor({ state: 'attached' });
  const wasChecked = await uploadsCheckbox.isChecked();
  await uploadsCheckbox.click();
  await page.waitForFunction((prev) => {
    const el = document.querySelector('[data-research-source="uploads"]');
    return Boolean(el) && el.checked !== prev;
  }, wasChecked);

  // [data-slash-search] real-time filtering on #/fingpt
  await page.waitForSelector('[data-slash-search]');
  await page.fill('[data-slash-search]', '公司');
  await page.waitForSelector('#slash-options [data-slash-command="company-research"]');
  await page.fill('[data-slash-search]', 'no-such-skill-xyz');
  await page.waitForSelector('#slash-options', { state: 'detached' });
  await page.fill('[data-slash-search]', '');

  // Quick skill shortcut & prompt input
  const shortcut = page.locator('[data-skill-shortcut]').first();
  if ((await shortcut.count()) > 0) {
    await shortcut.click();
  }
  await page.fill('#prompt', '请深度分析贵州茅台现金流与分红率');
  await page.click('#composer button[type="submit"]');

  // Verify session created & stream running -> cancel abort and assert UI stopped recovery
  await page.waitForSelector('[data-cancel]', { timeout: 10000 });
  const [cancelRes] = await Promise.all([
    page.waitForResponse((res) => res.request().method() === 'POST' && new URL(res.url()).pathname.endsWith('/cancel'), { timeout: 10000 }),
    page.click('[data-cancel]'),
  ]);
  assert.equal(cancelRes.status(), 200);
  await page.waitForSelector('[data-cancel]', { state: 'detached', timeout: 10000 });
  await page.waitForFunction(() => document.body.innerText.includes('已中止'), null, { timeout: 10000 });
  assert.ok(
    fixture.requests().some((r) => r.method === 'POST' && r.path.endsWith('/cancel')),
    'Clicking [data-cancel] must send POST /api/research/sessions/:id/cancel',
  );

  // Session switch
  await page.goto(`${origin}/#/fingpt?session=s-fin-2`);
  await page.waitForSelector('[data-rwb-react-fingpt="true"]');
  await page.waitForFunction(() => document.body.innerText.includes('储能业务毛利率维持高位'));

  // Session-level approvals & QuestionnaireCard selection-0 / custom-0 submission
  await page.goto(`${origin}/#/fingpt?session=s-fin-3`);
  await page.waitForSelector('[data-rwb-react-fingpt="true"]');
  await page.waitForSelector('[data-approval="app-e2e-1"][data-decision="approve"]');
  await page.waitForSelector('[data-approval="app-e2e-1"][data-decision="deny"]');
  const [approvalRes] = await Promise.all([
    page.waitForResponse((res) => res.request().method() === 'POST' && new URL(res.url()).pathname.endsWith('/approvals/app-e2e-1')),
    page.click('[data-approval="app-e2e-1"][data-decision="approve"]'),
  ]);
  assert.equal(approvalRes.status(), 200);
  await page.waitForSelector('[data-approval="app-e2e-1"]', { state: 'detached' });

  await page.waitForSelector('form[data-question-form="q-e2e-1"] input[name="selection-0"][value="A股"]');
  await page.check('form[data-question-form="q-e2e-1"] input[name="selection-0"][value="A股"]');
  await page.fill('form[data-question-form="q-e2e-1"] textarea[name="custom-0"]', '重点关注现金流');
  const [questionRes] = await Promise.all([
    page.waitForResponse((res) => res.request().method() === 'POST' && new URL(res.url()).pathname.endsWith('/questions/q-e2e-1')),
    page.click('form[data-question-form="q-e2e-1"] button[type="submit"]'),
  ]);
  assert.equal(questionRes.status(), 200);
  await page.waitForSelector('form[data-question-form="q-e2e-1"]', { state: 'detached' });

  // #/claw composerMenu (#claw-composer-menu & data-cm-open / data-cm-done)
  await page.goto(`${origin}/#/claw?session=s-claw-1`);
  await page.waitForSelector('[data-rwb-react-fingpt="true"][data-fingpt-page="claw"]');
  await page.waitForSelector('[data-cm-open="root"]');
  await page.click('[data-cm-open="root"]');
  await page.waitForSelector('#claw-composer-menu');
  await page.waitForSelector('#claw-composer-menu #composer-command-search');
  await page.waitForSelector('#claw-composer-menu [data-cm-row="0"]');
  await page.click('#claw-composer-menu [data-cm-done]');
  await page.waitForSelector('#claw-composer-menu', { state: 'detached' });

  // #/qa keeps #composer / #prompt and mounts [data-qa-app] when QA execution engine (alphadesk) is active
  await page.evaluate(async (o) => {
    await fetch(`${o}/__test/runtime?engine=alphadesk`);
  }, origin);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.goto(`${origin}/#/qa`);
  await page.waitForSelector('[data-rwb-react-fingpt="true"][data-fingpt-page="qa"]');
  await page.waitForSelector('[data-qa-app][data-qa-mounted="true"]');
  await page.waitForSelector('#composer #prompt');
  await page.evaluate(async (o) => {
    await fetch(`${o}/__test/runtime?engine=dsh`);
  }, origin);
  await page.reload({ waitUntil: 'domcontentloaded' });

  // #/fingpt?view=projects delegates cleanly without hijacking by FinGPTWorkspace
  await page.goto(`${origin}/#/fingpt?view=projects`);
  await page.waitForSelector('#main > .page-content');
  assert.equal(await page.locator('[data-rwb-react-fingpt="true"]').count(), 0);
  await page.waitForFunction(() => document.querySelector('#main > .page-content')?.textContent.trim().length > 0);

  // 2. Market Workbench (#/market): all 6 views + real search/sort row assertions + calendar events & switching + refresh + date select + asset link
  await page.goto(`${origin}/#/market`);
  await page.waitForSelector('[data-rwb-react-market="true"][data-market-view="dashboard"]');
  await page.waitForSelector('[data-md-action="refresh"]');
  await page.click('[data-md-action="refresh"]');
  assert.ok(
    fixture.requests().some(
      (r) => r.method === 'POST' && r.path.includes('/api/research/data/tools/get_index_price_indicators/execute'),
    ),
    'Market dashboard refresh must call index data tool execute',
  );
  if ((await page.locator('[data-md-action="day"]').count()) > 0) {
    await page.locator('[data-md-action="day"]').first().click();
  }
  await page.fill('form[data-md-select-date] input[data-md-date-draft="date"]', '2026-12-01');
  await page.click('form[data-md-select-date] button[type="submit"][data-md-focus="select-date"]');
  await page.waitForFunction(() => document.body.innerText.includes('历史回放目标事件'));

  for (const view of ['overview', 'quotes', 'sectors', 'calendar', 'workbench']) {
    await page.goto(`${origin}/#/market?view=${view}`);
    await page.waitForSelector(`[data-rwb-react-market="true"][data-market-view="${view}"]`);
    if (view === 'quotes') {
      // Wait for both initial rows before filtering
      await page.waitForSelector('tr[data-symbol="600519.SH"]');
      await page.waitForSelector('tr[data-symbol="000001.SZ"]');

      // Submit form[data-market-search] with input[data-market-search-draft] and assert row filtering
      await page.fill('input[data-market-search-draft]', '茅台');
      await page.click('form[data-market-search] button[type="submit"]');
      await page.waitForFunction(() => {
        const rows = [...document.querySelectorAll('tbody tr[data-symbol]')];
        return rows.length === 1 && rows[0].getAttribute('data-symbol') === '600519.SH';
      });

      // Clear search and re-submit to restore both rows, then sort by change_pct and assert row order flips
      await page.fill('input[data-market-search-draft]', '');
      await page.click('form[data-market-search] button[type="submit"]');
      await page.waitForFunction(() => document.querySelectorAll('tbody tr[data-symbol]').length === 2);

      const firstBefore = await page.locator('tbody tr[data-symbol]').first().getAttribute('data-symbol');
      await page.click('[data-market-sort="change_pct"]');
      await page.waitForFunction((prevFirst) => {
        const first = document.querySelector('tbody tr[data-symbol]')?.getAttribute('data-symbol');
        return Boolean(first) && first !== prevFirst;
      }, firstBefore);

      const assetLink = page.locator('a[href^="#/assets"]').first();
      assert.ok((await assetLink.count()) > 0, 'Quotes table must link to #/assets');
      await assetLink.click();
      await page.waitForFunction(() => location.hash.startsWith('#/assets'));
    } else if (view === 'calendar') {
      // Verify real calendar event rendered from get_economic_calendar -> calendar.events.days[*].items
      await page.waitForFunction(() => document.body.innerText.includes('FOMC 利率决议纪要'), null, { timeout: 10000 });
      // Switch category to ipo and mode to month cleanly
      await page.click('[data-financial-calendar-action="category"][data-value="ipo"]');
      await page.waitForSelector('[data-financial-calendar-action="category"][data-value="ipo"][data-variant="primary"]');
      await page.waitForFunction(() => document.body.innerText.includes('当前筛选条件下暂无财经日历事件'));
      await page.click('[data-financial-calendar-action="mode"][data-value="month"]');
      await page.waitForSelector('[data-financial-calendar-action="mode"][data-value="month"][data-variant="primary"]');
      // Restore economic + week view and verify event returns
      await page.click('[data-financial-calendar-action="mode"][data-value="week"]');
      await page.click('[data-financial-calendar-action="category"][data-value="economic"]');
      await page.waitForFunction(() => document.body.innerText.includes('FOMC 利率决议纪要'), null, { timeout: 10000 });
    }
  }

  // 3. Asset Observation (#/assets): asset selection, topic tabs, watchlist create/add + <rwb-watchlist-import>, note/alert forms, chart slot
  await page.goto(`${origin}/#/assets?asset=600519.SH&asset_type=stock`);
  await page.waitForSelector('[data-rwb-react-asset="true"][data-asset-identity="stock:600519.SH"]');
  await page.waitForSelector('[data-asset-chart-slot]');
  await page.waitForSelector('[data-asset-topic-slot]');

  // Switch topic tab and verify real topic content renders
  await page.click('[data-asset-tab="financials"]');
  await page.waitForSelector('[data-asset-tab="financials"][aria-selected="true"]');
  await page.waitForFunction(() => document.body.innerText.includes('24.5'));

  // Watchlist drawer + create watchlist + <rwb-watchlist-import>
  await page.click('[data-asset-list-toggle]');
  await page.waitForSelector('rwb-watchlist-import', { state: 'attached' });
  await page.fill('[data-asset-watchlist-create] input[name="name"]', '核心观察');
  await Promise.all([
    page.waitForResponse((res) => res.request().method() === 'POST' && new URL(res.url()).pathname === '/api/research/watchlists'),
    page.click('[data-asset-watchlist-create] button[type="submit"]'),
  ]);
  await page.waitForFunction(() => document.body.innerText.includes('核心观察'));

  // Personal research section: add watchlist item, save note, create alert
  const personalDetails = page.locator('[data-asset-personal]');
  const ensurePersonalOpen = async () => {
    await personalDetails.waitFor({ state: 'attached' });
    if (!(await personalDetails.evaluate((el) => el.open))) {
      await personalDetails.locator('summary').click();
    }
  };
  await ensurePersonalOpen();
  await Promise.all([
    page.waitForResponse((res) => res.request().method() === 'POST' && /\/api\/research\/watchlists\/[^/]+\/items$/.test(new URL(res.url()).pathname)),
    page.click('[data-watchlist-item] button[type="submit"]'),
  ]);
  await ensurePersonalOpen();
  await page.fill('[data-asset-note] textarea[name="text"]', '茅台现金流跟踪笔记');
  await Promise.all([
    page.waitForResponse((res) => res.request().method() === 'POST' && new URL(res.url()).pathname === '/api/research/asset-notes'),
    page.click('[data-asset-note] button[type="submit"]'),
  ]);
  await page.waitForFunction(() => document.body.innerText.includes('茅台现金流跟踪笔记'));

  await ensurePersonalOpen();
  await page.fill('[data-asset-alert] input[name="threshold"]', '1600');
  await Promise.all([
    page.waitForResponse((res) => res.request().method() === 'POST' && new URL(res.url()).pathname === '/api/research/asset-alerts'),
    page.click('[data-asset-alert] button[type="submit"]'),
  ]);
  await page.waitForFunction(() => document.body.innerText.includes('1600'));

  // Subroutes: indexes, funds, bonds
  for (const sub of ['indexes', 'funds', 'bonds']) {
    await page.goto(`${origin}/#/assets/${sub}`);
    await page.waitForSelector(`[data-rwb-react-asset="true"][data-asset-section="${sub}"]`);
  }

  // 4. Unmigrated tabs: zero console/page errors & clean LegacyMarkup render
  for (const hash of ['#/intel/discovery', '#/skills', '#/reports', '#/research-bots', '#/operations']) {
    await page.goto(`${origin}/${hash}`);
    await page.waitForSelector('#main > .page-content');
    await assertLayoutAndContrast(page, `desktop-1440 ${hash}`);
  }

  // 5. Matrix: viewports (1440x900, 1280x800, 768x1024, 390x844) x themes (light, dark) x glass (frosted, clear, solid)
  const routesToVerify = [
    '#/fingpt',
    '#/market',
    '#/market?view=quotes',
    '#/assets?asset=600519.SH&asset_type=stock',
    '#/intel/discovery',
    '#/skills',
    '#/reports',
    '#/research-bots',
    '#/operations',
  ];

  for (const [width, height] of [
    [1440, 900],
    [1280, 800],
    [768, 1024],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => window.ResearchWebTheme?.controller?.setPreference?.(t), theme);
      for (const glass of ['frosted', 'clear', 'solid']) {
        await page.evaluate((g) => window.ResearchWebTheme?.appearance?.set?.('glass', g), glass);
        // Spot-check core migrated routes + unmigrated routes on representative viewports
        const subset = width === 390 || (width === 1440 && glass === 'frosted') ? routesToVerify : ['#/fingpt', '#/market', '#/assets?asset=600519.SH'];
        for (const hash of subset) {
          await page.goto(`${origin}/${hash}`);
          await page.waitForSelector('#main > .page-content');
          await assertLayoutAndContrast(page, `${width}x${height} ${theme} ${glass} ${hash}`);
        }
      }
    }
  }

  // 6. Mobile 390x844 drawer check on #/fingpt + horizontal table keyboard accessibility
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${origin}/#/fingpt`);
  await page.waitForSelector('.topbar .menu-toggle');
  await page.click('.topbar .menu-toggle');
  await page.waitForSelector('.secondary-sidebar.mobile-open');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.secondary-sidebar')?.classList.contains('mobile-open'));

  await page.goto(`${origin}/#/market?view=quotes`);
  await page.waitForSelector('tr[data-symbol="600519.SH"]');
  await assertKeyboardTableScroll(page, {
    precedingSelector: '[data-market-action="export"]',
    tableSelector: '.market-quotes-stack .market-table-scroll',
    expectedLabel: '实时行情表',
    label: '390px market-quotes',
  });

  await page.goto(`${origin}/#/assets?asset=600519.SH&asset_type=stock&view=financials`);
  await page.waitForSelector('[data-rwb-react-asset="true"][data-asset-identity="stock:600519.SH"]');
  await assertKeyboardTableScroll(page, {
    precedingSelector: '[data-asset-tab="research"]',
    tableSelector: '[data-asset-topic-slot] .market-table-scroll',
    expectedLabel: '财务明细',
    label: '390px asset-financials',
  });

  assert.deepEqual(externalRequests, [], `Unexpected external requests: ${externalRequests.join(', ')}`);
  assert.deepEqual(pageErrors, [], `Browser page errors: ${pageErrors.join('; ')}`);
  assert.deepEqual(consoleErrors, [], `Browser console errors: ${consoleErrors.join('; ')}`);

  console.log(
    JSON.stringify({
      status: 'PASS',
      checks: [
        'fingpt-compose-submit-cancel-session-switch',
        'market-all-6-views-filter-sort-refresh-date-asset-link',
        'assets-topics-watchlist-import-subroutes',
        'unmigrated-modules-zero-errors',
        'viewports-1440-1280-768-390-light-dark-frosted-clear-solid',
        'mobile-390-drawer',
        'mobile-390-keyboard-table-scroll',
      ],
    }),
  );
  await ctx.close();
} finally {
  fixture.closeStreams();
  await browser.close();
  fixture.server.closeAllConnections();
  await new Promise((resolve) => fixture.server.close(resolve));
}
