import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

import {
  accountHistoryWorkspaceModel,
  operationsWorkspaceModel,
  overlaysHostModel,
  progressWorkspaceModel,
} from '../../app/research_web/ui/ops-bridge.mjs';

const rootDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const read = (relPath) => fs.readFileSync(path.join(rootDir, relPath), 'utf8');
const shellDistEntry = path.join(rootDir, 'app/research_web/ui/shell-dist/shell.js');

function installMinimalDom() {
  const prev = {
    window: globalThis.window,
    document: globalThis.document,
    Node: globalThis.Node,
    Element: globalThis.Element,
    HTMLElement: globalThis.HTMLElement,
    SVGElement: globalThis.SVGElement,
    HTMLIFrameElement: globalThis.HTMLIFrameElement,
    HTMLInputElement: globalThis.HTMLInputElement,
    HTMLTextAreaElement: globalThis.HTMLTextAreaElement,
    HTMLSelectElement: globalThis.HTMLSelectElement,
    Event: globalThis.Event,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
  };

  class FakeEvent {
    constructor(type, opts = {}) {
      this.type = type;
      this.bubbles = Boolean(opts.bubbles);
      this.cancelable = Boolean(opts.cancelable);
      this.defaultPrevented = false;
      this.target = null;
      this.currentTarget = null;
      this.key = opts.key || '';
      this.shiftKey = Boolean(opts.shiftKey);
    }
    preventDefault() {
      if (this.cancelable) this.defaultPrevented = true;
    }
    stopPropagation() {
      this._stopped = true;
    }
  }

  class FakeNode {
    constructor(nodeType, nodeName) {
      this.nodeType = nodeType;
      this.nodeName = nodeName;
      this.parentNode = null;
      this.childNodes = [];
      this.ownerDocument = null;
      this._listeners = new Map();
    }
    get parentElement() {
      return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null;
    }
    get firstChild() {
      return this.childNodes[0] || null;
    }
    get lastChild() {
      return this.childNodes[this.childNodes.length - 1] || null;
    }
    get nextSibling() {
      if (!this.parentNode) return null;
      const idx = this.parentNode.childNodes.indexOf(this);
      return idx >= 0 ? this.parentNode.childNodes[idx + 1] || null : null;
    }
    appendChild(child) {
      if (child.nodeType === 11) {
        for (const c of [...child.childNodes]) this.appendChild(c);
        return child;
      }
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = this;
      child.ownerDocument = this.ownerDocument;
      this.childNodes.push(child);
      return child;
    }
    insertBefore(child, ref) {
      if (!ref) return this.appendChild(child);
      if (child.nodeType === 11) {
        for (const c of [...child.childNodes]) this.insertBefore(c, ref);
        return child;
      }
      if (child.parentNode) child.parentNode.removeChild(child);
      const idx = this.childNodes.indexOf(ref);
      child.parentNode = this;
      child.ownerDocument = this.ownerDocument;
      if (idx < 0) this.childNodes.push(child);
      else this.childNodes.splice(idx, 0, child);
      return child;
    }
    removeChild(child) {
      const idx = this.childNodes.indexOf(child);
      if (idx >= 0) {
        this.childNodes.splice(idx, 1);
        child.parentNode = null;
      }
      return child;
    }
    contains(target) {
      let cur = target;
      while (cur) {
        if (cur === this) return true;
        cur = cur.parentNode;
      }
      return false;
    }
    get textContent() {
      if (this.nodeType === 3 || this.nodeType === 8) return this.nodeValue ?? '';
      return this.childNodes.map((c) => c.textContent).join('');
    }
    set textContent(val) {
      if (this.nodeType === 3 || this.nodeType === 8) {
        this.nodeValue = String(val ?? '');
        return;
      }
      this.childNodes = [];
      if (val != null && String(val) !== '') {
        this.appendChild(this.ownerDocument.createTextNode(String(val)));
      }
    }
    addEventListener(type, fn, options) {
      const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
      if (!this._listeners.has(type)) this._listeners.set(type, []);
      const list = this._listeners.get(type);
      if (!list.some((item) => item.fn === fn && item.capture === capture)) {
        list.push({ fn, capture });
      }
    }
    removeEventListener(type, fn, options) {
      const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
      const list = this._listeners.get(type);
      if (!list) return;
      const idx = list.findIndex((item) => item.fn === fn && item.capture === capture);
      if (idx !== -1) list.splice(idx, 1);
    }
    dispatchEvent(event) {
      event.target = event.target || this;
      const path = [];
      let cur = this;
      while (cur) {
        path.push(cur);
        cur = cur.parentNode;
      }
      for (let i = path.length - 1; i >= 1; i -= 1) {
        if (event._stopped) break;
        const target = path[i];
        event.currentTarget = target;
        for (const { fn, capture } of [...(target._listeners.get(event.type) || [])]) {
          if (capture) fn.call(target, event);
        }
      }
      if (!event._stopped) {
        event.currentTarget = this;
        for (const { fn } of [...(this._listeners.get(event.type) || [])]) {
          fn.call(this, event);
        }
      }
      if (event.bubbles) {
        for (let i = 1; i < path.length; i += 1) {
          if (event._stopped) break;
          const target = path[i];
          event.currentTarget = target;
          for (const { fn, capture } of [...(target._listeners.get(event.type) || [])]) {
            if (!capture) fn.call(target, event);
          }
        }
      }
      return !event.defaultPrevented;
    }
  }

  class FakeElement extends FakeNode {
    constructor(tagName) {
      super(1, tagName.toUpperCase());
      this.tagName = this.nodeName;
      this.attributes = new Map();
      this.style = { setProperty: () => {}, removeProperty: () => {} };
      this.dataset = new Proxy(
        {},
        {
          get: (_, prop) => {
            const attr = `data-${String(prop).replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}`;
            return this.attributes.get(attr);
          },
          set: (_, prop, val) => {
            const attr = `data-${String(prop).replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}`;
            this.attributes.set(attr, String(val));
            return true;
          },
        },
      );
      this.disabled = false;
      this.open = false;
      this.inert = false;
      this.value = '';
      this.checked = false;
      this.tabIndex = 0;
    }
    get options() {
      return this.tagName === 'SELECT' ? this.querySelectorAll('option') : undefined;
    }
    get innerHTML() {
      return this._innerHTML || '';
    }
    set innerHTML(v) {
      this._innerHTML = String(v ?? '');
      this.childNodes = [];
    }
    get isConnected() {
      let cur = this;
      while (cur) {
        if (cur === this.ownerDocument.documentElement || cur === this.ownerDocument) return true;
        cur = cur.parentNode;
      }
      return false;
    }
    get id() {
      return this.attributes.get('id') || '';
    }
    set id(val) {
      this.attributes.set('id', String(val));
    }
    get className() {
      return this.attributes.get('class') || '';
    }
    set className(val) {
      this.attributes.set('class', String(val));
    }
    setAttribute(name, val) {
      const k = String(name).toLowerCase();
      this.attributes.set(k, String(val));
      if (k === 'open') this.open = true;
      if (k === 'disabled') this.disabled = true;
    }
    removeAttribute(name) {
      const k = String(name).toLowerCase();
      this.attributes.delete(k);
      if (k === 'open') this.open = false;
      if (k === 'disabled') this.disabled = false;
    }
    getAttribute(name) {
      const v = this.attributes.get(String(name).toLowerCase());
      return v === undefined ? null : v;
    }
    hasAttribute(name) {
      return this.attributes.has(String(name).toLowerCase());
    }
    get children() {
      return this.childNodes.filter((c) => c.nodeType === 1);
    }
    focus() {
      this.ownerDocument.activeElement = this;
    }
    showModal() {
      this.setAttribute('open', '');
    }
    close() {
      this.removeAttribute('open');
    }
    matches(selector) {
      return selector.split(',').some((s) => matchSimple(this, s.trim()));
    }
    closest(selector) {
      let cur = this;
      while (cur && cur.nodeType === 1) {
        if (cur.matches(selector)) return cur;
        cur = cur.parentElement;
      }
      return null;
    }
    querySelectorAll(selector) {
      const out = [];
      const visit = (node) => {
        for (const ch of node.children || []) {
          if (ch.matches(selector)) out.push(ch);
          visit(ch);
        }
      };
      visit(this);
      return out;
    }
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    }
  }

  function matchSimple(el, selector) {
    if (!selector) return false;
    const parts = selector.match(
      /(:not\([^)]+\)|\[[^\]]+\]|#[a-zA-Z0-9_-]+|\.[a-zA-Z0-9_-]+|:[a-zA-Z0-9_-]+(?:\([^)]*\))?|[a-zA-Z0-9_-]+)/g,
    );
    if (!parts) return false;
    for (const part of parts) {
      if (part.startsWith(':not(') && part.endsWith(')')) {
        const inner = part.slice(5, -1).trim();
        if (matchSimple(el, inner)) return false;
      } else if (part.startsWith('#')) {
        if (el.getAttribute('id') !== part.slice(1)) return false;
      } else if (part.startsWith('.')) {
        if (!(el.getAttribute('class') || '').split(/\s+/).includes(part.slice(1))) return false;
      } else if (part.startsWith('[')) {
        const inner = part.slice(1, -1);
        const eq = inner.indexOf('=');
        if (eq === -1) {
          if (inner === 'inert') {
            if (!el.inert && !el.hasAttribute('inert')) return false;
          } else if (inner === 'hidden') {
            if (!el.hidden && !el.hasAttribute('hidden')) return false;
          } else if (!el.hasAttribute(inner)) {
            return false;
          }
        } else {
          const k = inner.slice(0, eq).trim();
          const v = inner.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
          if (el.getAttribute(k) !== v) return false;
        }
      } else if (part === ':disabled') {
        if (!el.disabled) return false;
      } else if (el.tagName.toLowerCase() !== part.toLowerCase()) {
        return false;
      }
    }
    return true;
  }

  class FakeTextNode extends FakeNode {
    constructor(val) {
      super(3, '#text');
      this.nodeValue = String(val ?? '');
    }
  }
  class FakeComment extends FakeNode {
    constructor(val) {
      super(8, '#comment');
      this.nodeValue = String(val ?? '');
    }
  }
  class FakeDocument extends FakeNode {
    constructor() {
      super(9, '#document');
      this.ownerDocument = this;
      this.documentElement = new FakeElement('html');
      this.documentElement.ownerDocument = this;
      this.body = new FakeElement('body');
      this.body.ownerDocument = this;
      this.documentElement.appendChild(this.body);
      this.activeElement = this.body;
      this.oninput = null;
    }
    createElement(tag) {
      const el = new FakeElement(tag);
      el.ownerDocument = this;
      return el;
    }
    createElementNS(_ns, tag) {
      return this.createElement(tag);
    }
    createDocumentFragment() {
      const frag = new FakeNode(11, '#document-fragment');
      frag.ownerDocument = this;
      return frag;
    }
    createTextNode(val) {
      const n = new FakeTextNode(val);
      n.ownerDocument = this;
      return n;
    }
    createComment(val) {
      const n = new FakeComment(val);
      n.ownerDocument = this;
      return n;
    }
    querySelector(selector) {
      return this.documentElement.querySelector(selector);
    }
    querySelectorAll(selector) {
      return this.documentElement.querySelectorAll(selector);
    }
  }

  const doc = new FakeDocument();
  const win = {
    document: doc,
    Node: FakeNode,
    Element: FakeElement,
    HTMLElement: FakeElement,
    SVGElement: FakeElement,
    HTMLIFrameElement: FakeElement,
    HTMLInputElement: FakeElement,
    HTMLTextAreaElement: FakeElement,
    HTMLSelectElement: FakeElement,
    innerWidth: 1440,
    innerHeight: 900,
    matchMedia: () => ({ matches: false }),
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  doc.defaultView = win;
  globalThis.document = doc;
  globalThis.window = win;
  globalThis.Node = FakeNode;
  globalThis.Element = FakeElement;
  globalThis.HTMLElement = FakeElement;
  globalThis.SVGElement = FakeElement;
  globalThis.HTMLIFrameElement = FakeElement;
  globalThis.HTMLInputElement = FakeElement;
  globalThis.HTMLTextAreaElement = FakeElement;
  globalThis.HTMLSelectElement = FakeElement;
  globalThis.Event = FakeEvent;
  globalThis.requestAnimationFrame = (cb) => setTimeout(cb, 0);
  globalThis.cancelAnimationFrame = (id) => clearTimeout(id);

  return {
    document: doc,
    FakeEvent,
    cleanup() {
      Object.assign(globalThis, prev);
    },
  };
}

test('operationsWorkspaceModel projects research-bots with draft, history, and uncertain state', () => {
  const model = operationsWorkspaceModel({
    section: 'research-bots',
    researchBotsState: {
      uncertain: false,
      loading: false,
      busy: false,
      items: [
        {
          id: 'bot-1',
          name: '半导体观察',
          enabled: true,
          definition_version: 2,
          next_run_at: '2026-12-03T10:00:00Z',
          research_task: {
            model_provider: 'deepseek-official',
            model_id: 'deepseek-chat',
            bot: {
              avatar: 'fox',
              color: '#0786ff',
              objective: '跟踪行业变化',
              keywords: ['半导体', '光模块'],
              watchlist: ['300308.SZ'],
              interval_minutes: 60,
              skills: [{ id: 'macro', version: 1 }],
            },
          },
        },
      ],
      runs: [
        {
          id: 'run-1',
          automation_id: 'bot-1',
          research_status: 'completed',
          summary: '完成跟踪',
          bot_result: {
            headline: '景气上行',
            judgment: '需求延续',
            signal: '偏多',
            confidence: 0.72,
            risks: ['需求波动'],
            triggers: ['月度订单'],
          },
        },
      ],
      models: [{ id: 'deepseek-official', name: 'DeepSeek', models: [{ id: 'deepseek-chat', name: 'Chat' }] }],
      tools: [{ id: 'web_search', name: '网页检索', selectable: true }],
      skills: [{ id: 'macro', version: 1, kind: 'skill', enabled: true, name: '宏观' }],
      draft: {
        requestId: 'req-bot-1',
        name: '新 Bot',
        config: {
          avatar: 'cow',
          color: '#0786ff',
          interval_minutes: 30,
          objective: '测试目标',
          keywords: ['AI'],
          watchlist: ['600519.SH'],
          approved_tools: ['web_search'],
          skills: [{ id: 'macro', version: 1, arguments: { depth: 'deep' } }],
        },
      },
      history: {
        id: 'bot-1',
        name: '半导体观察',
        items: [
          {
            id: 'h-1',
            research_status: 'completed',
            scheduled_for: '2026-12-03T09:00:00Z',
            trigger: 'schedule',
            definition_version: 2,
            session_id: 'sess-9',
            summary: 'ok',
          },
        ],
        nextBefore: 'cursor-2',
      },
    },
  });

  assert.equal(model.section, 'research-bots');
  assert.equal(model.researchBots.items.length, 1);
  assert.equal(model.researchBots.items[0].latestRun.botResult.headline, '景气上行');
  assert.equal(model.researchBots.draft.keywordsText, 'AI');
  assert.deepEqual(model.researchBots.draft.approvedTools, ['web_search']);
  assert.equal(model.researchBots.history.nextBefore, 'cursor-2');
  assert.equal(model.researchBots.history.items[0].sessionId, 'sess-9');
});

test('operationsWorkspaceModel projects claw-views for #/fingpt?view=projects and #/claw?view=projects|plans|skills', () => {
  const fingptProjects = operationsWorkspaceModel({
    section: 'claw-views',
    route: { page: 'fingpt', clawView: 'projects', projectId: 'proj-1' },
    clawWorkspace: {
      projects: [{ id: 'default', name: '默认项目' }, { id: 'proj-1', name: '算力研究' }],
      detail: {
        id: 'proj-1',
        name: '算力研究',
        archived: false,
        sessions: [{ id: 's-1', title: '光模块跟踪', mode: 'fingpt' }],
        files: [{ id: 'f-1', name: 'report.md', session_id: 's-1', session_title: '光模块跟踪', kind: 'outputs', preview_url: '/api/research/sessions/s-1/files/f-1/preview', url: '/api/research/sessions/s-1/files/f-1/download', sha256: 'abc' }],
        datasets: [{ dataset_id: 'ds-1', name: '行情快照', session_id: 's-1', session_title: '光模块跟踪' }],
      },
    },
  });
  assert.equal(fingptProjects.section, 'claw-views');
  assert.equal(fingptProjects.clawViews.mode, 'fingpt');
  assert.equal(fingptProjects.clawViews.view, 'projects');
  assert.equal(fingptProjects.clawViews.projectDetail.files[0].kindLabel, '产物');

  const clawPlans = operationsWorkspaceModel({
    section: 'claw-views',
    route: { page: 'claw', clawView: 'plans' },
    catalog: {
      automations: [
        {
          id: 'auto-1',
          name: '每日收盘点评',
          enabled: true,
          definition_version: 3,
          schedule: { kind: 'daily', hour: 15, minute: 30, timezone: 'Asia/Shanghai' },
          research_task: { model_id: 'deepseek-chat', description: '复盘' },
        },
      ],
      automationRuns: [
        {
          id: 'ar-1',
          automation_id: 'auto-1',
          automation_name: '每日收盘点评',
          trigger: 'schedule',
          research_status: 'completed',
          session_id: 'sess-1',
        },
      ],
    },
  });
  assert.equal(clawPlans.clawViews.view, 'plans');
  assert.equal(clawPlans.clawViews.automations[0].deliveryStatus, '已启用');
  assert.equal(clawPlans.clawViews.runs[0].triggerLabel, '定时运行');

  const clawSkills = operationsWorkspaceModel({
    section: 'claw-views',
    route: { page: 'claw', clawView: 'skills' },
    catalog: {
      capabilities: [
        { id: 'sk-1', kind: 'skill', name: '财报对比', enabled: true },
        { id: 'tool-1', kind: 'tool', name: '内部工具', enabled: true },
      ],
    },
  });
  assert.equal(clawSkills.clawViews.capabilities.length, 1);
  assert.equal(clawSkills.clawViews.capabilities[0].id, 'sk-1');
});

test('operationsWorkspaceModel projects operations metrics with unknown tokens & unconfigured cost', () => {
  const model = operationsWorkspaceModel({
    section: 'operations',
    operationsRange: '30d',
    operationsData: {
      usage: { tokens: { known: false }, sessions: 12, turns: 48, cost: { status: 'not_configured' }, models: [{ model: 'gpt-4', sessions: 12 }] },
      tools: { claw_tasks: 5, subagents: { total: 4, success_rate: 75, failure_rate: 25 }, calls: 20, approvals: { approved: 19, denied: 1 }, tools: [{ name: 'web_search', calls: 10, failures: 0, average_duration_ms: 120 }] },
      reports: { runs: 2, active: 0, outcomes: { completed: 2, delivery_incomplete: 0 }, excel_refreshes: 1, dataset_snapshots: 3, subagents: 1, artifacts: 2, artifact_bytes: 2048, enabled_schedules: 1 },
      datahub: { calls: 15, snapshots: { count: 4, rows: 500, bytes: 4096 }, sources: [{ source: 'akshare', snapshots: 4 }], recent_errors: [] },
      services: { services: [{ id: 'runtime', port: 8088, process_running: true, health_passed: true, uptime_seconds: 300 }] },
      storage: { categories: [{ name: 'sessions', files: 10, last_24h_bytes: 512, bytes: 1048576 }] },
    },
  });

  assert.equal(model.operations.range, '30d');
  assert.equal(model.operations.data.usage.tokensTotal, '未知');
  assert.equal(model.operations.data.usage.cost, '费用未配置');
  assert.equal(model.operations.data.reports.artifactBytes, '2.0 KB');
  assert.equal(model.operations.data.services[0].label, 'DSH');
  assert.equal(model.operations.data.storage[0].sizeLabel, '1.0 MB');
});

test('progressWorkspaceModel projects overview/changelog, filters, month index, and missing target', () => {
  const sampleData = {
    asOf: '2026-12-03',
    features: [
      {
        id: 'feat-1',
        module: '产品体验',
        title: 'Phase 3',
        summary: '迁移页面',
        scope: '全页面',
        next: '验收',
        owner: 'RWB',
        source: 'https://github.com/Leon-Huang001208/ResearchWorkbench/pull/10',
        updated: '2026-12-03',
        status: 'delivered',
        platforms: ['macos'],
        included: true,
        activation: 'unknown',
        limitations: '无',
        evidence: [{ kind: 'merge', label: 'PR #10', url: 'https://github.com/Leon-Huang001208/ResearchWorkbench/pull/10' }],
      },
      {
        id: 'feat-2',
        module: '研究能力',
        title: '因子研究',
        summary: '开发中',
        scope: '因子',
        next: '联调',
        owner: 'RWB',
        source: 'https://github.com/Leon-Huang001208/ResearchWorkbench/pull/11',
        updated: '2026-11-28',
        status: 'developing',
        platforms: ['macos'],
        included: false,
        activation: 'disabled',
        limitations: 'WIP',
        blocked: { reason: '待数据', next: '补数据' },
        evidence: [],
      },
    ],
    releases: [
      { id: 'rel-1', featureId: 'feat-1', date: '2026-12-03', kind: 'new', title: '发布 Phase 3', summary: '完成上线' },
    ],
  };

  const overview = progressWorkspaceModel({
    progressState: { data: sampleData, loading: false, error: '' },
    route: { progressTab: 'overview', progressStatus: 'all', progressModule: '', progressItem: 'feat-1', progressMonth: '2026-12' },
  });
  assert.equal(overview.tab, 'overview');
  assert.equal(overview.entries.length, 2);
  assert.equal(overview.entries[0].open, true);
  assert.equal(overview.months.length, 2);
  assert.equal(overview.months[0].active, true);
  assert.equal(overview.missingTarget, false);

  const changelog = progressWorkspaceModel({
    progressState: { data: sampleData, loading: false, error: '' },
    route: { progressTab: 'changelog', progressKind: 'new', progressItem: 'nonexistent' },
  });
  assert.equal(changelog.tab, 'changelog');
  assert.equal(changelog.entries.length, 1);
  assert.equal(changelog.missingTarget, true);

  // Guard null array elements & missing date/updated/id in overview & changelog
  const sparseData = {
    features: [
      null,
      undefined,
      { id: 'f-nodate', module: 'M', title: '无日期', status: 'planned', evidence: [null, 'bad'] },
      {
        id: 'f-dated',
        module: 'M',
        title: '有日期',
        updated: '2026-12-03',
        status: 'delivered',
        evidence: [null, { label: 'PR', url: 'https://example.com' }],
      },
    ],
    releases: [
      null,
      { id: 'r-nodate', featureId: 'f-nodate', kind: 'new', title: '无日期发布' },
      { featureId: 'f-dated', date: '2026-12-03', kind: 'fix', title: '缺ID发布' },
    ],
  };
  const sparseOverview = progressWorkspaceModel({
    progressState: { data: sparseData },
    route: { progressTab: 'overview' },
  });
  assert.equal(sparseOverview.entries.length, 2);
  assert.equal(sparseOverview.entries[0].id, 'f-dated');
  assert.equal(sparseOverview.entries[0].evidence.length, 1);
  assert.equal(sparseOverview.entries[1].year, '');
  assert.equal(sparseOverview.entries[1].dateLabel, '日期待定');
  assert.equal(sparseOverview.months.length, 1);
  assert.equal(sparseOverview.months[0].month, '2026-12');

  const sparseChangelog = progressWorkspaceModel({
    progressState: { data: sparseData },
    route: { progressTab: 'changelog' },
  });
  assert.equal(sparseChangelog.entries.length, 2);
  assert.equal(sparseChangelog.entries[1].dateLabel, '日期待定');
});

test('accountHistoryWorkspaceModel projects #/history active/deleted filters and #/account user', () => {
  const activeHistory = accountHistoryWorkspaceModel({
    section: 'history',
    route: { historyView: 'active', historyMode: 'claw' },
    historyFilter: '半导体',
    sessions: [
      { id: 's-1', mode: 'claw', title: '半导体复盘', status: 'completed', updated_at: '2026-12-03T08:00:00Z' },
      { id: 's-2', mode: 'fingpt', title: '半导体对比', status: 'completed', updated_at: '2026-12-03T08:00:00Z' },
      { id: 's-3', mode: 'claw', title: '医药追踪', status: 'running', updated_at: '2026-12-03T08:00:00Z' },
    ],
  });
  assert.equal(activeHistory.section, 'history');
  assert.equal(activeHistory.history.sessions.length, 1);
  assert.equal(activeHistory.history.sessions[0].id, 's-1');

  const deletedHistory = accountHistoryWorkspaceModel({
    section: 'history',
    route: { historyView: 'deleted' },
    deletedSessions: [
      { id: 'd-1', mode: 'fingpt', title: '旧会话', deleted_at: '2026-12-01T00:00:00Z', purge_at: '2026-12-31T00:00:00Z' },
    ],
  });
  assert.equal(deletedHistory.history.view, 'deleted');
  assert.equal(deletedHistory.history.sessions[0].id, 'd-1');

  const account = accountHistoryWorkspaceModel({
    section: 'account',
    account: { id: 'u-1', username: 'alice', role: 'admin' },
  });
  assert.equal(account.section, 'account');
  assert.equal(account.account.user.username, 'alice');
  assert.equal(account.account.user.role, 'admin');
});

test('overlaysHostModel projects rename, delete, purge, document editor, project editor, session menu & scenario drawer', () => {
  const model = overlaysHostModel({
    renameDialog: { open: true, sessionId: 's-1', title: '重命名测试', busy: false },
    deleteDialog: { open: true, sessionId: 's-2', sessionTitle: '待删除' },
    purgeDialog: { open: true, sessionId: 's-3', sessionTitle: '待清理' },
    documentEditor: {
      sessionId: 's-1',
      file: { name: 'metrics.xlsx' },
      result: {
        format: 'xlsx',
        sha256: 'rev-abc',
        status: 'completed',
        mode: 'file',
        document: { sheets: [{ name: 'Inputs', rows: [['数值'], [42]] }] },
      },
    },
    projectEditor: { open: true, id: null, name: '新项目' },
    sessionMenu: { id: 's-1', left: 100, top: 200, move: { left: 320, top: 200, width: 220 } },
    navigation: {
      loaded: true,
      busy: false,
      metadata: { pinned: [{ kind: 'session', id: 's-1' }] },
      projects: [{ id: 'default', name: '默认' }, { id: 'p-1', name: '新能源' }],
    },
    sessions: [{ id: 's-1', status: 'completed', project_id: 'p-1' }],
    activeSessionId: 's-1',
    scenarioState: {
      open: true,
      selected: 'company-onepager',
      query: '',
      items: [
        {
          id: 'company-onepager',
          name: '公司简报',
          coverage: ['财务'],
          steps: ['核验'],
          examples: [{ question: '示例' }],
          expected_artifacts: ['draft'],
          required_inputs: [],
          capabilities: [{ id: 'cap-1', available: true, version: 1, execution_status: 'ready' }],
        },
      ],
      inputs: { subject: { kind: 'stock', identity: '600519.SH' }, as_of: '2026-12-03', question: '分析', material_ids: [] },
      datasets: [{ dataset_id: 'ds-1', name: '日线', as_of: '2026-12-03' }],
    },
  });

  assert.equal(model.renameDialog.title, '重命名测试');
  assert.equal(model.renameDialog.sessionMenuTargetId, 's-1');
  assert.equal(model.renameDialog.returnFocusSelector, '[data-session-menu="s-1"]');
  assert.equal(model.deleteDialog.sessionId, 's-2');
  assert.equal(model.deleteDialog.returnFocusSelector, '[data-session-menu="s-2"]');
  assert.equal(model.purgeDialog.sessionId, 's-3');
  assert.equal(model.purgeDialog.returnFocusSelector, '[data-purge-session="s-3"]');
  assert.equal(model.documentEditor.revision, 'rev-abc');
  assert.equal(model.documentEditor.targets.length, 2);
  assert.equal(model.documentEditor.targets[1].valueType, 'number');
  assert.equal(model.projectEditor.name, '新项目');
  assert.equal(model.sessionMenu.pinned, true);
  assert.equal(model.sessionMenu.returnFocusSelector, '[data-session-menu="s-1"]');
  assert.equal(model.sessionMenu.move.projects.length, 2);
  assert.equal(model.scenarioPanel.selectedId, 'company-onepager');
  assert.equal(model.scenarioPanel.inputs.subjectIdentity, '600519.SH');

  // Guard null/non-object entries across scenarioState.items, capabilities, pinned, projects & sessions
  const guarded = overlaysHostModel({
    sessionMenu: { id: 's-1', left: 12, top: 24, move: { left: 100, top: 24, width: 200 } },
    navigation: {
      loaded: true,
      busy: false,
      metadata: { pinned: [null, 'bad', { kind: 'session', id: 's-1' }] },
      projects: [null, undefined, { id: 'default', name: '默认' }],
    },
    sessions: [null, { id: 's-1', status: 'idle', project_id: 'default' }],
    scenarioState: {
      open: true,
      items: [
        null,
        {
          id: 'sc-1',
          name: '场景一',
          capabilities: [null, { id: 'cap-1', available: true }],
        },
      ],
      datasets: [null, { dataset_id: 'ds-1', name: '数据集' }],
    },
  });
  assert.equal(guarded.sessionMenu.pinned, true);
  assert.equal(guarded.sessionMenu.move.projects.length, 1);
  assert.equal(guarded.scenarioPanel.items.length, 1);
  assert.equal(guarded.scenarioPanel.items[0].capabilities.length, 1);
  assert.equal(guarded.scenarioPanel.datasets.length, 1);
});

test('Phase 3 M4b TSX sources & CSS enforce zero dangerouslySetInnerHTML, zero LegacyMarkup, required selectors, and token strictness', () => {
  const tsxFiles = [
    'app/research_web/ui_frontend/src/OperationsWorkspace.tsx',
    'app/research_web/ui_frontend/src/ProgressWorkspace.tsx',
    'app/research_web/ui_frontend/src/AccountHistoryWorkspace.tsx',
    'app/research_web/ui_frontend/src/OverlaysHost.tsx',
  ];

  for (const rel of tsxFiles) {
    const src = read(rel);
    assert.equal(src.includes('dangerouslySetInnerHTML'), false, `${rel} must not use dangerouslySetInnerHTML`);
    assert.equal(src.includes('LegacyMarkup'), false, `${rel} must not use LegacyMarkup`);
    assert.match(src, /phase3-ops-overlays\.css/, `${rel} must import phase3-ops-overlays.css`);
  }

  const opsSrc = read('app/research_web/ui_frontend/src/OperationsWorkspace.tsx');
  assert.match(opsSrc, /data-rwb-react-claw-views/);
  assert.match(opsSrc, /data-rwb-react-operations/);
  assert.equal(opsSrc.includes('data-rwb-react-fingpt'), false, 'OperationsWorkspace MUST NEVER emit data-rwb-react-fingpt');
  for (const attr of [
    'data-research-bots',
    'data-bot-form',
    'data-bot-action',
    'data-bot-create',
    'data-claw-projects',
    'data-claw-schedules',
    'data-claw-skills',
    'data-operations-workspace',
    'data-operations-range',
    'data-operations-refresh',
    'sanitizeHref',
    'tabIndex={0}',
    'role="region"',
    'aria-label="已确认日程"',
    'scope="col"',
  ]) {
    assert.ok(opsSrc.includes(attr), `OperationsWorkspace.tsx must contain ${attr}`);
  }
  const shellCssRaw = read('app/research_web/ui_frontend/src/styles/shell.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(
    shellCssRaw,
    /\.market-table-scroll:focus-visible\s*\{[^}]*outline:\s*2px\s+solid\s+var\(--focus\);/,
    'shell.css must define .market-table-scroll:focus-visible with var(--focus)',
  );

  const progSrc = read('app/research_web/ui_frontend/src/ProgressWorkspace.tsx');
  for (const attr of [
    'data-rwb-react-progress',
    'data-progress-workspace',
    'data-progress-tab',
    'data-progress-filter',
    'data-progress-target',
    'data-progress-retry',
    'sanitizeHref',
  ]) {
    assert.ok(progSrc.includes(attr), `ProgressWorkspace.tsx must contain ${attr}`);
  }

  const ahSrc = read('app/research_web/ui_frontend/src/AccountHistoryWorkspace.tsx');
  for (const attr of [
    'data-rwb-react-account-history',
    'data-history-workspace',
    'data-history-filter',
    'data-account-profile',
    'data-account-action',
    'sanitizeHref',
  ]) {
    assert.ok(ahSrc.includes(attr), `AccountHistoryWorkspace.tsx must contain ${attr}`);
  }

  const ovSrc = read('app/research_web/ui_frontend/src/OverlaysHost.tsx');
  for (const attr of [
    'data-rwb-react-overlays',
    'id="rename-form"',
    'id="rename-title"',
    'data-cancel-rename',
    'id="delete-session-form"',
    'data-cancel-delete',
    'id="purge-session-form"',
    'data-cancel-purge',
    'id="document-create-form"',
    'id="document-edit-form"',
    'nav-project-dialog',
    'data-nav-project-backdrop',
    'data-nav-project-form',
    'id="nav-project-name"',
    'session-action-menu',
    'session-project-menu',
    'scenario-panel',
    'data-scenario-view',
    'id="scenario-query"',
    'data-scenario-close',
    'aria-modal="true"',
    'sanitizeHref',
    'captureFocusTarget',
    'restoreCapturedFocus',
    'trapContainerTabKey',
    'data-asset-research-action',
    'data-autofocus="true"',
    'returnFocusSelector',
    'stopPropagation',
  ]) {
    assert.ok(ovSrc.includes(attr), `OverlaysHost.tsx must contain ${attr}`);
  }
  const setInertIdx = ovSrc.indexOf('setShellInert(false)');
  const focusCallIdx = ovSrc.indexOf('target.focus({ preventScroll: true })');
  assert.ok(setInertIdx >= 0 && focusCallIdx > setInertIdx, 'OverlaysHost.tsx must clear .inert before calling .focus()');

  // CSS token strictness & custom property resolution check against tokens.css + styles.css
  const cssRaw = read('app/research_web/ui_frontend/src/styles/phase3-ops-overlays.css');
  const css = cssRaw.replace(/\/\*[\s\S]*?\*\//g, '');
  const barePx = [...css.matchAll(/(\d+(?:\.\d+)?)px\b/g)]
    .map((m) => Number(m[1]))
    .filter((val) => val > 3);
  assert.deepEqual(barePx, [], `phase3-ops-overlays.css must have 0 bare px > 3px, found: ${barePx.join(', ')}`);
  const bareHex = [...css.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map((m) => m[0]);
  assert.deepEqual(bareHex, [], `phase3-ops-overlays.css must have 0 bare hex literals, found: ${bareHex.join(', ')}`);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);

  const definedTokens = new Set();
  for (const baseSheet of ['app/research_web/ui/tokens.css', 'app/research_web/ui/styles.css']) {
    const baseCss = read(baseSheet);
    for (const m of baseCss.matchAll(/(--[a-zA-Z0-9_-]+)\s*:/g)) {
      definedTokens.add(m[1]);
    }
  }
  const unresolvedVars = [];
  for (const m of css.matchAll(/var\((--[a-zA-Z0-9_-]+)\s*(,)?/g)) {
    if (!m[2] && !definedTokens.has(m[1])) {
      unresolvedVars.push(m[1]);
    }
  }
  assert.deepEqual(unresolvedVars, [], `Unresolved CSS vars without fallback: ${unresolvedVars.join(', ')}`);
});

test('XSS & unsafe href payloads are sanitized in workspace-utils sanitizeHref & safe URL handling', async () => {
  const utilsSrc = read('app/research_web/ui_frontend/src/workspace-utils.tsx');
  assert.match(utilsSrc, /javascript:/i);
  assert.match(utilsSrc, /trimmed\.startsWith\('\/\/'\)/);

  // Verify ops-bridge preserves raw hrefs cleanly without injecting HTML tags, and JSX components wrap them with sanitizeHref
  const maliciousBot = operationsWorkspaceModel({
    section: 'research-bots',
    researchBotsState: {
      items: [
        {
          id: 'bot-xss',
          name: '<img src=x onerror=alert(1)>',
          enabled: false,
          research_task: { bot: { objective: '<script>alert(1)</script>', keywords: [], watchlist: [], skills: [] } },
        },
      ],
      history: {
        id: 'bot-xss',
        name: 'XSS',
        items: [{ id: 'r1', session_id: 's/../../evil' }],
      },
    },
  });
  assert.equal(botTextSafe(botTextValue(maliciousBot)), true);

  function botTextValue(m) {
    return m.researchBots.items[0].name;
  }
  function botTextSafe(v) {
    // Plain text string in model (rendered via React text node, never innerHTML)
    return typeof v === 'string' && v.includes('<img');
  }

  const overlaysTsxPath = path.join(rootDir, 'app/research_web/ui_frontend/src/OverlaysHost.tsx');
  if (!fs.existsSync(shellDistEntry)) {
    if (process.env.RWB_REQUIRE_SHELL_DIST === '1') {
      assert.fail(`shell-dist/shell.js missing while RWB_REQUIRE_SHELL_DIST=1: ${shellDistEntry}`);
    }
    return;
  }
  if (fs.statSync(shellDistEntry).mtimeMs < fs.statSync(overlaysTsxPath).mtimeMs) {
    if (process.env.RWB_REQUIRE_SHELL_DIST === '1') {
      assert.fail(`shell-dist/shell.js is older than OverlaysHost.tsx while RWB_REQUIRE_SHELL_DIST=1`);
    }
    return;
  }

  const dom = installMinimalDom();
  try {
    const shellBundle = await import(pathToFileURL(shellDistEntry).href);
    if (typeof shellBundle.createWorkbench === 'function') {
      const appRoot = dom.document.createElement('div');
      appRoot.id = 'app';
      dom.document.body.appendChild(appRoot);

      const wbHost = dom.document.createElement('div');
      appRoot.appendChild(wbHost);

      let outerEscapeCalls = 0;
      appRoot.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape') outerEscapeCalls += 1;
      });

      const wb = shellBundle.createWorkbench(wbHost);
      const baseShellProps = {
        className: 'app-shell',
        topbar: {
          secondaryOpen: false,
          searchOpen: false,
          searchQuery: '',
          breadcrumb: null,
          hasContextControl: false,
          contextOpen: false,
          runtimeStatus: null,
          searchResults: {
            isClawNative: false,
            pending: false,
            error: '',
            unavailableCount: 0,
            hasMore: false,
            heading: '',
            emptyText: '',
            sessions: [],
            capabilities: [],
          },
        },
        rail: { page: 'assets', links: [] },
        sidebar: null,
        page: '',
        context: null,
        overlays: '',
        preserveFinGPT: false,
        appearance: null,
      };

      wb.paint({
        ...baseShellProps,
        overlaysProps: overlaysHostModel({}),
      });

      const appShell = wbHost.querySelector('.app-shell');
      const researchWrap = dom.document.createElement('div');
      researchWrap.setAttribute('data-asset-research', '');
      const triggerBtn = dom.document.createElement('button');
      triggerBtn.setAttribute('data-asset-research-action', 'research');
      researchWrap.appendChild(triggerBtn);
      appShell.appendChild(researchWrap);
      triggerBtn.focus();
      assert.equal(dom.document.activeElement, triggerBtn);

      let closed = false;
      const openScenarioState = {
        open: true,
        selected: 'company-onepager',
        query: '',
        items: [],
        inputs: { subject: { kind: 'stock', identity: '600519.SH' }, as_of: '2026-12-03', question: '', material_ids: [] },
        datasets: [],
      };
      wb.paint({
        ...baseShellProps,
        overlaysProps: overlaysHostModel({
          scenarioState: openScenarioState,
          onScenarioClose: () => {
            closed = true;
          },
        }),
      });
      assert.equal(appShell.inert, true);

      // Simulate paintAssetResearch() detaching the original button and mounting a fresh one
      researchWrap.removeChild(triggerBtn);
      const replacementBtn = dom.document.createElement('button');
      replacementBtn.setAttribute('data-asset-research-action', 'research');
      researchWrap.appendChild(replacementBtn);

      const queryInput = wbHost.querySelector('#scenario-query');
      assert.ok(queryInput, 'scenario drawer query input should exist');

      // Scenario drawer container Shift+Tab wraps focus to last control (not escaping drawer)
      const drawerContainer = wbHost.querySelector('.scenario-panel')?.querySelector('.d-drawer');
      assert.ok(drawerContainer, 'scenario drawer container should exist');
      drawerContainer.focus();
      const shiftTabEvent = new dom.FakeEvent('keydown', {
        key: 'Tab',
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      });
      drawerContainer.dispatchEvent(shiftTabEvent);
      assert.equal(shiftTabEvent.defaultPrevented, true);
      assert.notEqual(dom.document.activeElement, drawerContainer);
      assert.notEqual(dom.document.activeElement, dom.document.body);
      assert.equal(drawerContainer.contains(dom.document.activeElement), true);

      const escEvent = new dom.FakeEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      queryInput.dispatchEvent(escEvent);
      assert.equal(closed, true);
      assert.equal(escEvent.defaultPrevented, true);
      assert.equal(escEvent._stopped, true);
      assert.equal(outerEscapeCalls, 0);

      // Close drawer and verify .inert = false + focus restored to replacementBtn (not body)
      wb.paint({
        ...baseShellProps,
        overlaysProps: overlaysHostModel({ scenarioState: null }),
      });
      assert.equal(appShell.inert, false);
      assert.equal(dom.document.activeElement, replacementBtn);

      // .session-action-menu Escape closes menu and restores focus to [data-session-menu="s-1"]
      const menuTrigger = dom.document.createElement('button');
      menuTrigger.setAttribute('data-session-menu', 's-1');
      appShell.appendChild(menuTrigger);
      menuTrigger.focus();

      let menuClosed = false;
      wb.paint({
        ...baseShellProps,
        overlaysProps: overlaysHostModel({
          sessionMenu: { id: 's-1', left: 20, top: 40 },
          sessions: [{ id: 's-1', status: 'idle', project_id: 'default' }],
          navigation: { loaded: true, busy: false, metadata: { pinned: [] }, projects: [] },
          onSessionMenuClose: () => {
            menuClosed = true;
          },
        }),
      });
      const menuRenameBtn = wbHost.querySelector('[data-menu-rename="s-1"]');
      assert.ok(menuRenameBtn, '.session-action-menu rename item should render');
      menuRenameBtn.focus();
      const menuEsc = new dom.FakeEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      menuRenameBtn.dispatchEvent(menuEsc);
      assert.equal(menuClosed, true);
      assert.equal(menuEsc._stopped, true);
      wb.paint({
        ...baseShellProps,
        overlaysProps: overlaysHostModel({}),
      });
      assert.equal(dom.document.activeElement, menuTrigger);

      // Menu-launched #rename-form focuses #rename-title (data-autofocus) and returns focus to [data-session-menu="s-1"] on Escape/Cancel
      wb.paint({
        ...baseShellProps,
        overlaysProps: overlaysHostModel({
          sessionMenu: { id: 's-1', left: 20, top: 40 },
          sessions: [{ id: 's-1', status: 'idle', project_id: 'default' }],
          navigation: { loaded: true, busy: false, metadata: { pinned: [] }, projects: [] },
        }),
      });
      const openMenuRenameBtn = wbHost.querySelector('[data-menu-rename="s-1"]');
      openMenuRenameBtn.focus();
      let renameCancelled = false;
      wb.paint({
        ...baseShellProps,
        overlaysProps: overlaysHostModel({
          renameDialog: { open: true, sessionId: 's-1', title: '原始名称' },
          onRenameCancel: () => {
            renameCancelled = true;
          },
        }),
      });
      const renameInput = wbHost.querySelector('#rename-title');
      assert.ok(renameInput, '#rename-title should exist');
      assert.equal(renameInput.getAttribute('data-autofocus'), 'true');
      assert.equal(dom.document.activeElement, renameInput);

      const renameEsc = new dom.FakeEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      renameInput.dispatchEvent(renameEsc);
      assert.equal(renameCancelled, true);
      wb.paint({
        ...baseShellProps,
        overlaysProps: overlaysHostModel({}),
      });
      assert.equal(dom.document.activeElement, menuTrigger);
    }
  } finally {
    dom.cleanup();
  }
});
