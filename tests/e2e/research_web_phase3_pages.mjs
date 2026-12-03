/**
 * Phase 3 E2E acceptance suite for all migrated Domain 1-4 React workspaces,
 * OverlaysHost flows, and Phase 1/2 regression routes in real Google Chrome.
 * Runs exclusively against an isolated ephemeral 127.0.0.1:0 fixture server.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { goldTestData } from '../../app/research_web/ui/frameworks/fixtures/gold-v0.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const uiRoot = path.join(repoRoot, 'app/research_web/ui');
const embedsRoot = path.join(repoRoot, 'app/research_web/frameworks/embeds');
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
  '.woff2': 'font/woff2',
};

function startPhase3FixtureServer() {
  const account = {
    id: 'acct-phase3-admin',
    username: 'phase3_tester',
    display_name: 'Phase3 Tester',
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

  const todayIso = new Date().toISOString().slice(0, 10);
  const sessions = new Map([
    [
      's-fin-1',
      {
        id: 's-fin-1',
        mode: 'fingpt',
        title: '贵州茅台三季报分析',
        status: 'completed',
        updated_at: `${todayIso}T08:00:00Z`,
        messages: [
          { id: 'm1', role: 'user', text: '分析贵州茅台现金流', content: '分析贵州茅台现金流' },
          { id: 'm2', role: 'assistant', text: '**结论**：经营性现金流稳健。', content: '**结论**：经营性现金流稳健。' },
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
        updated_at: `${todayIso}T08:15:00Z`,
        messages: [{ id: 'mc1', role: 'assistant', text: 'Claw 准备就绪。', content: 'Claw 准备就绪。' }],
        activities: [],
        files: [],
        datasets: [],
      },
    ],
  ]);

  const deletedSessions = [
    {
      id: 's-del-1',
      mode: 'fingpt',
      title: '已归档旧会话',
      status: 'completed',
      deleted_at: `${todayIso}T06:00:00Z`,
      purge_at: '2027-01-02T06:00:00Z',
    },
  ];

  const goldData = goldTestData();
  const dossierId = '11111111111111111111111111111111';
  const reportProjects = [
    {
      id: 'huaan-etf-weekly',
      name: '华安ETF周报',
      description: '每周五自动跟踪指数ETF资金与动量',
      status: 'enabled',
      current_version: 6,
      delivery_formats: ['docx'],
      next_run_at: `${todayIso}T15:30:00+08:00`,
      weekly_production: { enabled: true, data_source: 'wind_client_api' },
      versions: [{ current: true, version: 6, published: true, manifest: { resources: [], blocks: [], providers: [] } }],
      runs: [
        {
          id: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
          version: 6,
          trigger: 'manual',
          status: 'completed',
          quality_status: 'passed',
          delivery_status: 'complete',
          finalization_status: 'finalized',
          updated_at: `${todayIso}T09:00:00Z`,
          created_at: `${todayIso}T08:50:00Z`,
          artifacts: [{ name: 'weekly.docx', format: 'docx', valid: true, url: '/api/research/files/weekly.docx' }],
        },
      ],
      providers_status: [],
      schedule: { kind: 'weekly', enabled: true, weekday: 4, hour: 15, minute: 30, timezone: 'Asia/Shanghai' },
    },
    {
      id: 'macro-monthly',
      name: '宏观月度跟踪',
      description: '月度利率与流动性复盘',
      status: 'needs_attention',
      current_version: 2,
      delivery_formats: ['md'],
      versions: [{ current: true, version: 2, published: true, manifest: { resources: [], blocks: [], providers: [] } }],
      runs: [],
      providers_status: [],
      schedule: { kind: 'manual', enabled: false, timezone: 'Asia/Shanghai' },
    },
  ];

  const sseClients = new Map();
  const requests = [];
  let chartPrefs = {
    panels: ['volume', 'macd'],
    favorites: ['volume'],
    indicator_settings: { volume: { short: 5, long: 10 }, macd: { fast: 12, slow: 26, signal: 9 } },
    chip_settings: { algorithm: 'triangle', decay: 1, peakUpperPct: 90, peakLowerPct: 10, showPeak: true },
    revision: 1,
  };
  const assetDatasets = {
    'ds-overview': [{ asset: '600519.SH', name: '贵州茅台', price: 1520, change_pct: 4.25, pe_ttm: 22.1, pb: 7.4 }],
    'ds-financials': [{ report_period: '2026-09-30', revenue: 120000000000, net_profit_parent: 60000000000, roe: 24.5 }],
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
    request_parameters: { end_date: todayIso },
    updated_at: `${todayIso}T07:00:00Z`,
    blocks: {
      overview: { status: 'ready', dataset: { dataset_id: 'ds-overview', row_count: 1 } },
      financials: { status: 'ready', dataset: { dataset_id: 'ds-financials', row_count: 1 } },
      capital: { status: 'ready', dataset: { dataset_id: 'ds-capital', row_count: 1 } },
      history: { status: 'ready', dataset: { dataset_id: 'ds-history', row_count: 3 } },
    },
  };

  function serveSafeFile(baseRoot, relPath, res) {
    const cleanRel = relPath.replace(/^\/+/, '');
    let full = path.resolve(baseRoot, cleanRel);
    if (!full.startsWith(baseRoot + path.sep) && full !== baseRoot) {
      res.writeHead(403);
      res.end();
      return;
    }
    if (fs.existsSync(full) && fs.statSync(full).isDirectory()) {
      full = path.join(full, 'index.html');
    }
    if (!fs.existsSync(full) || fs.statSync(full).isDirectory()) {
      res.writeHead(404);
      res.end();
      return;
    }
    const ext = path.extname(full);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(full).pipe(res);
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
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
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
      res.end('export function mountQA(el) { return { render() { el.dataset.qaMounted = "true"; }, dispose() {} }; }\n');
      return;
    }
    if (url.pathname === '/static/qa-dist/qa.css') {
      res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end('');
      return;
    }
    if (url.pathname.startsWith('/static/')) {
      serveSafeFile(uiRoot, url.pathname.slice('/static/'.length), res);
      return;
    }
    if (url.pathname.startsWith('/frameworks-embed/')) {
      serveSafeFile(embedsRoot, url.pathname.slice('/frameworks-embed/'.length), res);
      return;
    }

    // Core & Shell
    if (url.pathname === '/api/server/me') return sendJson({ user: account, primary: true });
    if (url.pathname === '/api/server/discovery-tracking-status') return sendJson({ status: 'resident_owned' });
    if (url.pathname === '/api/server/users') return sendJson({ items: [account] });
    if (url.pathname === '/api/research/appearance') {
      if (req.method === 'PUT') {
        appearancePrefs = { ...appearancePrefs, ...(body || {}) };
        return sendJson({ preferences: appearancePrefs, customized: true, updated_at: `${todayIso}T08:00:00Z` });
      }
      return sendJson({ preferences: appearancePrefs, customized: false, updated_at: null });
    }
    if (url.pathname === '/api/research/runtime') {
      return sendJson({ connected: true, credential_configured: true, execution_engine: 'dsh', provider: 'deepseek-official', model: 'deepseek-chat', report_workflows_allowed: true });
    }
    if (url.pathname === '/api/research/models') {
      return sendJson({ groups: [{ id: 'deepseek-official', name: 'DeepSeek', provider: 'deepseek-official', models: [{ id: 'deepseek-chat', name: 'DeepSeek Chat' }] }], failures: [] });
    }
    if (url.pathname === '/api/research/workspaces') return sendJson({ items: [{ id: 'ws-default', name: '默认工作区' }] });
    if (url.pathname.startsWith('/api/research/navigation/')) {
      return sendJson({ metadata: { mode: url.pathname.split('/').at(-1), revision: 1, pinned: [], project_order: ['default'] }, projects: [{ id: 'default', name: '默认项目', archived: false }] });
    }

    // Sessions
    if (url.pathname === '/api/research/sessions') {
      const view = url.searchParams.get('view') || 'active';
      const items = view === 'deleted' ? deletedSessions : [...sessions.values()].map((s) => ({ id: s.id, mode: s.mode, title: s.title, status: s.status, updated_at: s.updated_at }));
      return sendJson({ items });
    }
    const sessMatch = /^\/api\/research\/sessions\/([^/]+)(?:\/(events|files|restore))?$/.exec(url.pathname);
    if (sessMatch) {
      const sid = decodeURIComponent(sessMatch[1]);
      const action = sessMatch[2] || '';
      const sess = sessions.get(sid);
      if (action === 'events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store' });
        res.write(': connected\n\n');
        if (!sseClients.has(sid)) sseClients.set(sid, new Set());
        sseClients.get(sid).add(res);
        req.on('close', () => sseClients.get(sid)?.delete(res));
        return;
      }
      if (req.method === 'PATCH' && !action && sess) {
        sess.title = body?.title || sess.title;
        return sendJson(sess);
      }
      if (action === 'files') return sendJson({ items: [] });
      return sendJson(sess || { id: sid, mode: 'fingpt', title: '研究会话', status: 'completed', messages: [], activities: [], files: [], datasets: [] });
    }

    // Intel & Data tools
    if (url.pathname.startsWith('/api/research/data/tools/') && url.pathname.endsWith('/execute')) {
      const toolName = url.pathname.split('/')[5];
      if (toolName === 'get_intel_feed') {
        const feed = body?.arguments?.feed || body?.args?.feed || body?.feed || 'overview';
        if (feed === 'story_focus') {
          return sendJson({ data_success: true, payload: { stories: [{ id: 'st-1', title: '算力基建主线', focus_level: '高', why_now: '资本开支持续上修', market_chain: '算力 -> 光模块', next_watch: '关注指引兑现', timeline: [{ at: `${todayIso}T08:00:00Z`, event_id: 'ev-intel-1', title: '算力资本开支扩张' }] }] } });
        }
        if (feed === 'breakfast_focus') return sendJson({ data_success: true, payload: { stories: [] } });
        if (feed === 'reports') {
          return sendJson({ data_success: true, payload: { total: 1, items: [{ id: 'rep-intel-1', title: '半导体行业深度研究', source: '券商研究所', published_at: `${todayIso}T08:00:00Z`, summary: '景气周期上行', processing: { status: 'complete' } }] } });
        }
        if (feed === 'radar') {
          return sendJson({ data_success: true, payload: { generated_at: `${todayIso}T08:00:00Z`, industries: [{ key: 'semi', name: '半导体', total: 1, items: [{ id: 'rad-1', title: '晶圆厂产能利用率回升', source: '公开RSS', time: `${todayIso}T08:00:00Z`, url: 'https://example.com/rad1' }] }] } });
        }
        if (feed === 'wsc') {
          return sendJson({ data_success: true, payload: { items: [{ id: 'wsc-1', title: '美联储纪要释放温和信号', time: `${todayIso}T08:00:00Z` }], has_more: false } });
        }
        if (feed === 'social') {
          return sendJson({ data_success: true, payload: { accounts: [{ id: '1', name: 'MacroDesk', platform: 'x' }], posts: [{ id: 'p-1', platform: 'x', account_id: '1', author: 'MacroDesk', text: 'Cloud capex remains elevated.' }] } });
        }
        if (feed === 'event_detail') {
          return sendJson({ data_success: true, payload: { event: { id: 'ev-intel-1', title: 'AI 算力景气延续', impact: 'high', credibility: 'high', first_public_at: `${todayIso}T08:00:00Z`, last_change: '多家云厂商上调全年资本开支' }, explanation: { text: '上游算力芯片与光模块订单同步扩张。' }, articles: [{ source: '财联社', received_at: `${todayIso}T08:00:00Z`, url: 'https://example.com/ev1', content: '原文报道摘要' }], revisions: [] } });
        }
        if (feed === 'report_detail') {
          return sendJson({
            data_success: true,
            payload: {
              id: 'rep-intel-1',
              title: '半导体行业深度研究',
              source: '券商研究所',
              published_at: `${todayIso}T08:00:00Z`,
              summary: '景气周期上行',
              content:
                '## 深度财报对比\n\n| 股票代码 | 营业收入(亿元) | 归母净利润(亿元) | 净资产收益率 | 市盈率TTM | 自由现金流(亿元) |\n| --- | --- | --- | --- | --- | --- |\n| 688981.SH | 580.42 | 64.18 | 11.85% | 42.50x | 92.30 |',
              processing: { status: 'complete', sections: [] },
            },
          });
        }
        return sendJson({
          data_success: true,
          payload: {
            as_of: `${todayIso}T08:00:00Z`,
            logics: [{ id: 'tech', name: '科技' }],
            reading: [{ id: 'ev-intel-1', title: 'AI 算力景气延续', impact: 'high', credibility: 'high', groups: ['tech'], report_count: 3, updated_at: `${todayIso}T08:00:00Z`, last_change: '资本开支上修' }],
            challenges: [],
            potential: [],
            trading: [{ name: '光模块', support_level: '高', summary: '成交放量', counter_ids: [] }],
          },
        });
      }
      if (toolName === 'get_index_price_indicators') {
        return sendJson({ data_success: true, status: 'complete', rows: [{ index_id: '000001.SH', market: 'CN', name: '上证指数', price: 3320.5, change: 38.2, change_pct: 1.16, daily_bars: [{ date: todayIso, open: 3300, high: 3325, low: 3298, close: 3320.5, volume: 1200000 }] }] });
      }
      if (toolName === 'get_economic_calendar') {
        return sendJson({ data_success: true, status: 'complete', retrieved_at: `${todayIso}T08:00:00Z`, rows: [] });
      }
      return sendJson({ data_success: true, status: 'complete', rows: [], days: [], items: [] });
    }

    if (url.pathname === '/api/research/data/catalog') {
      return sendJson({
        summary: { capabilities: 2, sources: 1, callable_sources: 1, needs_configuration: 0, unavailable: 0 },
        capabilities: [
          { id: 'search_news', name: '新闻检索', category: '资讯', description: '检索财经新闻', tool_id: 'search_news', source_count: 1, callable_source_count: 1, markets: ['A股'] },
          { id: 'index_data', name: '指数行情', category: '行情', description: '主要指数日线', tool_id: 'get_index_price_indicators', source_count: 1, callable_source_count: 1, markets: ['A股'] },
        ],
        sources: [
          { id: 'eastmoney', name: '东方财富', family: 'datahub', source_type: 'public', auth_type: 'none', markets: ['A股'], readiness: { code_exists: true, integration_completed: true, configured: true, allowed: true, callable: true, integration_state: 'ready', health: 'healthy' } },
        ],
      });
    }
    if (url.pathname === '/api/research/data/connections') {
      return sendJson({ groups: [{ id: 'local', label: '本机' }], sources: [{ id: 'excel', name: 'Microsoft Excel', group: 'local', callable: true, integration_completed: true }] });
    }
    if (url.pathname === '/api/research/data/tools') return sendJson({ items: [] });
    if (url.pathname === '/api/research/data/queries') return sendJson({ items: [] });

    // Discovery
    if (url.pathname === '/api/research/discovery/feed') {
      const discoveryNewsTheme = {
        id: 'th-news-1',
        name: '储能出海加速',
        title: '海外大储需求超预期增长',
        category: '产业',
        source_kind: 'news',
        publisher: '财联社',
        published_at: todayIso,
        counter: ['欧美并网审批趋严'],
        invalidation: ['海外降息推迟'],
        chain: [{ title: '储能逆变器', reason: '订单能见度提升' }],
        materials: [{ id: 'mat-1', title: '储能季度追踪', publisher: '财联社', url: 'https://example.com/mat1' }],
      };
      const discoveryEventTheme = {
        id: 'th-ev-1',
        name: '黄金定价重估',
        title: '央行购金维持高位',
        category: '宏观',
        source_kind: 'event',
        publisher: 'WGC',
        published_at: todayIso,
        materials: [],
      };
      return sendJson({
        feed_id: 'feed-1',
        themes: [discoveryNewsTheme, discoveryEventTheme],
        news: [discoveryNewsTheme],
        events: [discoveryEventTheme],
      });
    }
    if (url.pathname === '/api/research/discovery/selection') {
      return sendJson({ key: 'feed-1:medium:th-news-1', theme_id: 'th-news-1', material_ids: ['mat-1'], selection_ready: true });
    }
    if (url.pathname === '/api/research/discovery/tracks' || url.pathname === '/api/research/discovery/handoffs') {
      return sendJson({ items: [] });
    }

    // Hot
    if (url.pathname === '/api/research/hot/status') return sendJson({ state: 'initialized', model: 'ready' });
    if (url.pathname === '/api/research/hot/events') {
      return sendJson({ items: [{ id: '22222222-2222-4222-8222-222222222222', title: '算力与电网协同', importance: 'high', published_at: `${todayIso}T07:00:00Z`, source: '本地热点库' }] });
    }
    if (url.pathname === '/api/research/hot/sources') return sendJson({ items: [] });
    if (url.pathname === '/api/research/hot/channels') return sendJson({ items: [] });
    if (url.pathname === '/api/research/hot/briefs') return sendJson({ items: [] });
    if (url.pathname === '/api/research/hot/follows') return sendJson({ items: [] });
    if (url.pathname === '/api/research/hot/research/runs') return sendJson({ items: [] });
    if (url.pathname === '/api/research/automations/hot-brief-plans') return sendJson({ items: [] });

    // Dossiers
    if (url.pathname === '/api/research/dossiers/signals') {
      return sendJson({ items: [{ id: 'sig-1', dossier_id: dossierId, kind: 'catalyst', state: 'open', summary: '批价企稳回升', subject: '600519.SH' }] });
    }
    if (url.pathname === '/api/research/dossiers') {
      return sendJson({ items: [{ id: dossierId, title: '贵州茅台长期研究档案', subject: '600519.SH', quality: 'passed', updated_at: `${todayIso}T08:00:00Z` }] });
    }
    if (url.pathname === `/api/research/dossiers/${dossierId}`) {
      return sendJson({ id: dossierId, title: '贵州茅台长期研究档案', subject: '600519.SH', revision: 1, quality: 'passed', records: [], evidence: [], links: [], tracking: { enabled: false } });
    }
    if (url.pathname === `/api/research/dossiers/${dossierId}/timeline`) return sendJson({ items: [] });

    // Events & EventLab
    if (url.pathname === '/api/research/events' || url.pathname === '/api/research/events/timeline') {
      return sendJson({
        items: [{ id: 'ev-lab-1', revision: 1, payload: { title: 'FOMC 议息窗口', category: 'policy', markets: ['US'], occurrence_start: todayIso, lifecycle: 'candidate', description: '事件研究样本' } }],
        sources: [{ id: 'pboc', label: '央行公告' }],
        next_cursor: '',
      });
    }
    if (url.pathname === '/api/research/events/sources/choices') return sendJson({ items: [] });
    if (url.pathname === '/api/research/event-studies') {
      return sendJson({ items: [{ id: 'study-1', title: '节假日前后效应', status: 'completed', family: 'holiday', rule: 'before_1d', index_id: '000001.SH' }] });
    }
    if (url.pathname === '/api/research/event-studies/validation-batches') return sendJson({ items: [] });

    // AIHot
    if (url.pathname === '/api/research/aihot/reports/daily/latest-page') {
      return sendJson({
        report: { key: todayIso, title: `AI 热点日报 ${todayIso}`, summary: '大模型推理优化进展', items: [{ id: 'ai-1', title: '开源推理框架吞吐翻倍', summary: 'FP8 量化加速', source: 'arXiv' }] },
        index: [{ key: todayIso, title: `AI 热点日报 ${todayIso}` }],
      });
    }
    if (url.pathname === '/api/research/aihot/pages/hot') {
      return sendJson({ entries: [{ id: 'topic-1', title: 'Agent 工作流', score: 92 }] });
    }
    if (url.pathname.startsWith('/api/research/aihot/')) return sendJson({ items: [] });

    // Frameworks & Simulation
    if (url.pathname === '/api/research/frameworks') {
      return sendJson({ items: [{ slug: 'gold', version: '2.0.0', status: '可用', coverage: 78, updated_at: '2026-08-30' }, { slug: 'dollar', version: '1.0.0', status: '可用', coverage: 82, updated_at: '2026-08-30' }] });
    }
    if (url.pathname === '/api/research/frameworks/gold/data') return sendJson(goldData);
    if (url.pathname === '/api/research/portfolio-decisions/readiness') return sendJson({ gaps: [] });
    if (url.pathname === '/api/research/portfolio-decisions/runs') return sendJson({ items: [] });
    if (url.pathname === '/api/research/strategy-validation') return sendJson({ datasets: [], runs: [] });

    // Skills, Plugins, MCP, Automations
    if (url.pathname === '/api/research/capabilities') {
      return sendJson({ items: [{ id: 'company-research', kind: 'skill', name: '公司深度研报', description: '公司财报与估值全维度研究', builtin: true, enabled: true, status: 'enabled', version: 1, metadata: { category: '基本面', default_formats: ['md'], scenarios: [], inputs: [], required_tools: [] } }] });
    }
    if (url.pathname === '/api/research/tools') return sendJson({ items: [{ id: 'read_financials', name: '财务指标查询', description: '只读财务表', category: '数据', selectable: true }] });
    if (url.pathname === '/api/research/plugins' || url.pathname.startsWith('/api/server/plugins/')) return sendJson({ items: [], reviews: [] });
    if (url.pathname === '/api/research/mcp/registries') return sendJson({ items: [{ id: 'official', name: 'Official Registry', official: true }] });
    if (url.pathname.startsWith('/api/research/mcp/')) return sendJson({ items: [], count: 0 });
    if (url.pathname === '/api/research/automations') {
      return sendJson({
        items: [
          {
            id: 'auto-e2e-1',
            name: '每周五半导体景气度跟踪与估值对比自动化研究日程',
            target_id: 'company-research',
            target_version: 3,
            schedule: { kind: 'weekly', weekday: 4, hour: 16, minute: 0 },
            next_run_at: `${todayIso} 16:00`,
            enabled: true,
          },
        ],
      });
    }
    if (url.pathname === '/api/research/automation-runs') return sendJson({ items: [] });
    if (url.pathname === '/api/research/delivery-channels') return sendJson({ items: [] });

    // Reports
    if (url.pathname === '/api/research/report-workflows') return sendJson({ items: reportProjects });
    if (url.pathname === '/api/research/report-workflows/providers') return sendJson({ items: [] });
    const repMatch = /^\/api\/research\/report-workflows\/([^/]+)$/.exec(url.pathname);
    if (repMatch) {
      const found = reportProjects.find((p) => p.id === decodeURIComponent(repMatch[1]));
      return sendJson(found || reportProjects[0]);
    }

    // Bots, Claw Projects, Operations, Scenarios
    if (url.pathname === '/api/research/research-bots') return sendJson({ items: [], runs: [], models: [], tools: [], skills: [] });
    if (url.pathname === '/api/research/claw/projects') return sendJson({ items: [{ id: 'claw-proj-1', name: '半导体跟踪项目', archived: false }] });
    if (url.pathname.startsWith('/api/research/claw/projects/')) {
      return sendJson({ id: 'claw-proj-1', name: '半导体跟踪项目', archived: false, sessions: [{ id: 's-claw-1', mode: 'claw', title: 'Claw 自动化任务' }], files: [], datasets: [] });
    }
    if (url.pathname === '/api/research/operations/summary') {
      return sendJson({ usage: { total_tokens: 1200, request_count: 8 }, tools: { total: 4, items: [] }, datahub: { sources: 3, items: [] }, services: { status: 'ready', items: [] }, storage: { used_bytes: 1024, categories: [] } });
    }
    if (url.pathname === '/api/research/scenarios') {
      return sendJson({ items: [{ id: 'company-onepager', name: '公司简报', description: '快速生成公司一页纸', coverage: ['财务'], steps: ['核验'], examples: [{ question: '分析贵州茅台' }], expected_artifacts: ['draft'], required_inputs: [], capabilities: [] }] });
    }

    // Market & Assets regression routes
    if (url.pathname === '/api/research/market/snapshot') {
      return sendJson({
        market_state: { state: 'closed', trade_date: todayIso },
        sections: {
          quotes: { snapshot_id: 'snap-q', complete: true, rows: [{ asset: '600519.SH', code: '600519', name: '贵州茅台', exchange: 'SH', price: 1520, change_pct: 4.25 }] },
          industry: { snapshot_id: 'snap-i', complete: true, rows: [] },
          concept: { snapshot_id: 'snap-c', complete: true, rows: [] },
          'flows:industry:today': { snapshot_id: 'snap-f', complete: true, rows: [] },
        },
      });
    }
    if (url.pathname === '/api/research/assets/workspace') {
      return sendJson({
        observations: [assetObservation],
        observation: assetObservation,
        rows: { overview: assetDatasets['ds-overview'], financials: assetDatasets['ds-financials'], capital: assetDatasets['ds-capital'], history: assetDatasets['ds-history'] },
        watchlists: [{ id: 'wl-1', name: '核心持仓', items: [{ symbol: '600519.SH', name: '贵州茅台' }] }],
        notes: [],
        alerts: [],
        notifications: [],
        preferences: chartPrefs,
      });
    }
    if (url.pathname === '/api/research/assets/observations') return sendJson({ items: [assetObservation] });
    if (url.pathname === '/api/research/assets/chart-preferences') return sendJson(chartPrefs);
    if (url.pathname === '/api/research/watchlists') return sendJson({ items: [{ id: 'wl-1', name: '核心持仓', items: [{ symbol: '600519.SH', name: '贵州茅台' }] }] });
    if (url.pathname === '/api/research/assets/research/catalog') {
      return sendJson({ observations: [assetObservation], materials: [], can_import: true });
    }
    if (url.pathname === '/api/research/assets/research/preview') {
      return sendJson({
        asset: '600519.SH',
        observation_id: 'obs-600519',
        material: null,
        summaries: [],
        comparisons: [{ role: 'subject', asset: '600519.SH', observation_id: 'obs-600519', datasets: [], records: [] }],
        relations: [],
        required_source_scope: [],
      });
    }

    return sendJson({ items: [], groups: [], sources: [], capabilities: [], tools: [], workspaces: [], report_workflows: [], runs: [], profiles: [] });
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

const fixture = startPhase3FixtureServer();
await new Promise((resolve) => fixture.server.listen(0, '127.0.0.1', resolve));
const origin = fixture.origin();
const { chromium } = await import(pathToFileURL(playwrightPath).href);
const browser = await chromium.launch({ headless: true, executablePath: chromePath });

const pageErrors = [];
const consoleErrors = [];
const externalRequests = [];
const failedLocalRequests = [];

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
  page.on('response', (res) => {
    const u = new URL(res.url());
    if (u.origin === origin && res.status() >= 400) {
      failedLocalRequests.push(`${res.status()} ${res.request().method()} ${u.pathname}`);
    }
  });
  page.on('requestfailed', (req) => {
    const u = new URL(req.url());
    if (u.origin === origin && req.failure()?.errorText !== 'net::ERR_ABORTED') {
      failedLocalRequests.push(`FAILED ${req.method()} ${u.pathname}: ${req.failure()?.errorText}`);
    }
  });

  // 1. Intel Overview: tab switch, item detail drawer, Escape/close
  await page.goto(`${origin}/#/intel/overview`);
  await page.waitForSelector('[data-rwb-react-intel="true"]');
  await page.waitForSelector('.intel-event-row[data-intel-action="event"][data-id="ev-intel-1"]', { timeout: 10000 });
  await page.click('.intel-event-row[data-intel-action="event"][data-id="ev-intel-1"]');
  await page.waitForSelector('#intel-detail-title');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#intel-detail-title', { state: 'detached' });
  await page.click('.secondary-sidebar .module-links a[href="#/intel/research-reports"]');
  await page.waitForFunction(() => location.hash.includes('#/intel/research-reports'));

  // 2. Discovery: feed, open .d-drawer, verify .inert on background, typing preserves focus, Escape close
  await page.goto(`${origin}/#/intel/discovery`);
  await page.waitForSelector('[data-discovery-feed]');
  const openBtn = page.locator('[data-discovery-action="research"]').first();
  await openBtn.waitFor({ state: 'visible', timeout: 10000 });
  await openBtn.focus();
  await openBtn.click();
  await page.waitForSelector('.d-drawer #discovery-drawer-title');
  const bgInert = await page.evaluate(() => Boolean(document.querySelector('.topbar')?.inert));
  assert.equal(bgInert, true, 'Discovery drawer must set .inert on background');
  const discoveryQuestion = page.locator('#discovery-research-question');
  await discoveryQuestion.waitFor({ state: 'visible' });
  await discoveryQuestion.focus();
  await page.keyboard.type('储能逆变器订单持续性核验', { delay: 10 });
  const focusedDiscoveryQuestion = await page.evaluate(() => document.activeElement?.id || '');
  assert.equal(
    focusedDiscoveryQuestion,
    'discovery-research-question',
    'Typing in Discovery drawer must preserve focus on #discovery-research-question',
  );
  await page.keyboard.press('Escape');
  await page.waitForSelector('.d-drawer', { state: 'detached' });
  const bgRestored = await page.evaluate(() => !document.querySelector('.topbar')?.inert);
  assert.equal(bgRestored, true, 'Discovery drawer close must clear .inert');

  // 3. Hot, Signals / Dossiers, Timeline, Search, AIHot
  await page.goto(`${origin}/#/intel/hot`);
  await page.waitForSelector('[data-hot-workspace]');

  await page.goto(`${origin}/#/intel/signals`);
  await page.waitForSelector('[data-dossier-workspace]');
  await page.goto(`${origin}/#/assets?view=dossiers`);
  await page.waitForSelector('[data-dossier-workspace]');

  await page.goto(`${origin}/#/intel/timeline`);
  await page.waitForSelector('[data-event-timeline]');

  await page.goto(`${origin}/#/intel/search`);
  await page.waitForSelector('[data-workbench-search] #workbench-query');

  await page.goto(`${origin}/#/aihot/daily`);
  await page.waitForSelector('[data-aihot-page]');

  // 4. Frameworks hub & native gold framework (iframe identity preserved across bot interactions)
  await page.goto(`${origin}/#/frameworks`);
  await page.waitForSelector('[data-rwb-react-simulation="true"] [data-frameworks-hub]');

  await page.goto(`${origin}/#/frameworks/gold`);
  await page.waitForSelector('iframe[data-native-framework]');
  await page.waitForSelector('[data-framework-bot-slot]');
  await page.evaluate(() => {
    window.__phase3GoldFrame = document.querySelector('iframe[data-native-framework]');
  });
  await page.goto(`${origin}/#/frameworks/gold?tab=drivers`);
  await page.waitForSelector('iframe[data-native-framework]');
  const sameFrame = await page.evaluate(
    () => window.__phase3GoldFrame === document.querySelector('iframe[data-native-framework]'),
  );
  assert.equal(sameFrame, true, 'iframe[data-native-framework] must not detach/recreate on anchor tab change');

  // Direct transition regression: #/frameworks/gold -> #/skills?kind=plugin must mount plugin workspace
  await page.goto(`${origin}/#/skills?kind=plugin`);
  await page.waitForSelector('[data-rwb-react-skills="true"] [data-plugin-workspace]');

  // 5. Simulation routes
  await page.goto(`${origin}/#/simulation/etf`);
  await page.waitForSelector('[data-etf-workspace]');
  await page.goto(`${origin}/#/simulation/strategies`);
  await page.waitForSelector('[data-strategy-validation]');
  await page.goto(`${origin}/#/simulation/events`);
  await page.waitForSelector('[data-event-lab]');
  await page.goto(`${origin}/#/simulation/scores`);
  await page.waitForSelector('[data-event-score]');

  // 6. Skills, Data, Connections, Plugin ([data-plugin-workspace]), Automations
  await page.goto(`${origin}/#/skills`);
  await page.waitForSelector('[data-rwb-react-skills="true"]');
  await page.goto(`${origin}/#/skills?kind=data`);
  await page.waitForSelector('[data-data-category]');
  await page.goto(`${origin}/#/skills?kind=connector&view=connections`);
  await page.waitForSelector('[data-rwb-react-skills="true"]');
  await page.goto(`${origin}/#/skills?kind=plugin`);
  await page.waitForSelector('[data-rwb-react-skills="true"] [data-plugin-workspace]');
  await page.goto(`${origin}/#/automations`);
  await page.waitForSelector('[data-rwb-react-skills="true"]');

  // 7. Reports: directory filter & project detail
  await page.goto(`${origin}/#/reports`);
  await page.waitForSelector('[data-report-workspace] [data-report-directory-filter]');
  await page.fill('[data-report-directory-filter] input', 'ETF');
  await page.goto(`${origin}/#/reports/huaan-etf-weekly`);
  await page.waitForSelector('[data-report-workspace]');

  // 8. Research Bots, Claw Views (no data-rwb-react-fingpt), Operations
  await page.goto(`${origin}/#/research-bots`);
  await page.waitForSelector('[data-rwb-react-operations="true"] [data-research-bots]');
  await page.goto(`${origin}/#/fingpt?view=projects`);
  await page.waitForSelector('[data-rwb-react-claw-views="true"]');
  assert.equal(await page.locator('[data-rwb-react-fingpt="true"]').count(), 0);
  await page.goto(`${origin}/#/claw?view=plans`);
  await page.waitForSelector('[data-rwb-react-claw-views="true"] [data-claw-schedules]');
  await page.goto(`${origin}/#/operations`);
  await page.waitForSelector('[data-rwb-react-operations="true"] [data-operations-workspace]');

  // 9. Progress: overview / changelog tabs & filters
  await page.goto(`${origin}/#/progress`);
  await page.waitForSelector('[data-rwb-react-progress="true"][data-progress-workspace]');
  await page.waitForSelector('[data-progress-filter="status"]');
  await page.selectOption('[data-progress-filter="module"]', '产品体验');
  await page.waitForSelector('.progress-day');
  await page.selectOption('[data-progress-filter="module"]', '');
  const monthLink = page.locator('.progress-months a[data-progress-target]').first();
  await monthLink.waitFor({ state: 'visible' });
  const targetMonth = await monthLink.getAttribute('data-progress-target');
  await monthLink.click();
  await page.waitForFunction(
    (expectedMonth) => {
      const q = location.hash.split('?')[1] || '';
      return new URLSearchParams(q).get('month') === expectedMonth;
    },
    targetMonth,
  );
  await page.click('.secondary-sidebar .module-links a[href="#/progress/changelog"]');
  await page.waitForFunction(() => location.hash.includes('#/progress/changelog'));
  await page.waitForSelector('[data-progress-filter="kind"]');

  // 10. History, Account & OverlaysHost (rename modal + scenario drawer)
  await page.goto(`${origin}/#/history`);
  await page.waitForSelector('[data-rwb-react-account-history="true"] [data-history-workspace]');
  await page.click('[data-rename-history="s-fin-1"]');
  await page.waitForSelector('#rename-form #rename-title');
  await page.fill('#rename-title', '贵州茅台深度复盘');
  await Promise.all([
    page.waitForResponse((res) => res.request().method() === 'PATCH' && new URL(res.url()).pathname === '/api/research/sessions/s-fin-1'),
    page.click('#rename-form button[type="submit"]'),
  ]);
  await page.waitForSelector('#rename-form', { state: 'detached' });

  await page.goto(`${origin}/#/account`);
  await page.waitForSelector('[data-rwb-react-account-history="true"] [data-account-profile]');

  // Scenario drawer via Asset research section ([data-asset-research-action="research"])
  await page.goto(`${origin}/#/assets?asset=600519.SH&asset_type=stock`);
  const scenarioTrigger = page.locator('[data-asset-research-action="research"]');
  await scenarioTrigger.waitFor({ state: 'visible' });
  await page.waitForFunction(() => {
    const btn = document.querySelector('[data-asset-research-action="research"]');
    return Boolean(btn && !btn.disabled);
  });
  await scenarioTrigger.focus();
  await scenarioTrigger.click();
  await page.waitForSelector('.scenario-panel #scenario-query');
  const appInert = await page.evaluate(() => Boolean(document.querySelector('.app-shell')?.inert));
  assert.equal(appInert, true, 'Scenario drawer must set .app-shell inert=true');
  await page.locator('.scenario-panel .d-drawer').focus();
  await page.keyboard.press('Shift+Tab');
  const scenarioTrapped = await page.evaluate(() => {
    const panel = document.querySelector('.scenario-panel');
    const active = document.activeElement;
    return Boolean(panel && active && panel.contains(active) && !active.classList?.contains('skip-link'));
  });
  assert.equal(scenarioTrapped, true, 'Shift+Tab from .scenario-panel .d-drawer must keep focus inside .scenario-panel');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.scenario-panel', { state: 'detached' });
  const appRestored = await page.evaluate(() => !document.querySelector('.app-shell')?.inert);
  assert.equal(appRestored, true, 'Scenario drawer Escape must clear .app-shell inert');
  const restoredFocus = await page.evaluate(() => document.activeElement?.getAttribute('data-asset-research-action'));
  assert.equal(restoredFocus, 'research', 'Scenario drawer Escape must restore focus to trigger');

  // 11. Phase 1/2 regression routes
  for (const hash of ['#/settings/general', '#/fingpt', '#/market', '#/assets?asset=600519.SH&asset_type=stock']) {
    await page.goto(`${origin}/${hash}`);
    await page.waitForSelector('#main > .page-content');
    await assertLayoutAndContrast(page, `regression ${hash}`);
  }

  // 12. Responsive & theme & surface matrix across Phase 3 routes
  const matrixRoutes = [
    '#/intel/overview',
    '#/intel/discovery',
    '#/intel/hot',
    '#/intel/signals',
    '#/intel/timeline',
    '#/intel/search',
    '#/aihot/daily',
    '#/frameworks',
    '#/simulation/etf',
    '#/simulation/strategies',
    '#/skills',
    '#/reports',
    '#/research-bots',
    '#/fingpt?view=projects',
    '#/operations',
    '#/progress',
    '#/history',
    '#/account',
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
        const subset = width === 390 || (width === 1440 && glass === 'frosted')
          ? matrixRoutes
          : ['#/intel/overview', '#/simulation/etf', '#/skills', '#/reports', '#/operations', '#/progress'];
        for (const hash of subset) {
          await page.goto(`${origin}/${hash}`);
          await page.waitForSelector('#main > .page-content');
          await assertLayoutAndContrast(page, `${width}x${height} ${theme} ${glass} ${hash}`);
        }
      }
    }
  }

  // 13. Mobile 390x844 keyboard table accessibility: Operations schedule & SafeMarkdown table
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${origin}/#/claw?view=plans`);
  await page.waitForSelector('[data-rwb-react-claw-views="true"] [data-claw-schedules]');
  await assertKeyboardTableScroll(page, {
    precedingSelector: '[data-claw-case="schedule"]',
    tableSelector: '[data-claw-schedules] .market-table-scroll',
    expectedLabel: '已确认日程',
    label: '390px claw-schedules',
  });

  await page.goto(`${origin}/#/intel/research-reports`);
  await page.waitForSelector('[data-intel-action="report"][data-id="rep-intel-1"]', { timeout: 10000 });
  await page.click('[data-intel-action="report"][data-id="rep-intel-1"]');
  await page.waitForSelector('.intel-document .market-table-scroll', { timeout: 10000 });
  await assertKeyboardTableScroll(page, {
    precedingSelector: '.intel-detail-section > summary',
    tableSelector: '.intel-document .market-table-scroll',
    expectedLabel: 'Markdown 数据表格',
    label: '390px intel-safemarkdown-table',
  });
  await page.keyboard.press('Escape');
  await page.waitForSelector('#intel-detail-title', { state: 'detached' });

  assert.deepEqual(externalRequests, [], `Unexpected external requests: ${externalRequests.join(', ')}`);
  assert.deepEqual(failedLocalRequests, [], `Failed local requests: ${failedLocalRequests.join(', ')}`);
  assert.deepEqual(pageErrors, [], `Browser page errors: ${pageErrors.join('; ')}`);
  assert.deepEqual(consoleErrors, [], `Browser console errors: ${consoleErrors.join('; ')}`);

  console.log(
    JSON.stringify({
      status: 'PASS',
      matrixRoutes: matrixRoutes.length,
      checks: [
        'intel-overview-discovery-hot-dossiers-timeline-search-aihot',
        'frameworks-hub-and-gold-iframe-stability',
        'simulation-etf-strategies-events-scores',
        'skills-data-connections-plugin-automations',
        'reports-filter-and-detail',
        'research-bots-claw-views-operations',
        'progress-history-account-overlays',
        'phase1-phase2-regression',
        'viewports-1440-1280-768-390-light-dark-frosted-clear-solid',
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
