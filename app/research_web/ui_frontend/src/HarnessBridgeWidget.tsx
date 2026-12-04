import React, { useEffect, useMemo, useState } from 'react';
import { ShellIcon } from './icons';

export interface InstituteGroupOption {
  id: string;
  name: string;
  division: string;
}

const DEFAULT_INSTITUTE_GROUPS: InstituteGroupOption[] = [
  { id: 'macro', name: '宏观经济', division: '总量研究' },
  { id: 'geopolitics', name: '地缘政治与政策', division: '总量研究' },
  { id: 'strategy', name: '策略研究', division: '总量研究' },
  { id: 'fixed_income', name: '固定收益', division: '总量研究' },
  { id: 'quant', name: '金工量化', division: '总量研究' },
  { id: 'tech', name: '大科技（TMT）', division: '产业研究' },
  { id: 'manufacturing', name: '大制造与新能源', division: '产业研究' },
  { id: 'consumer', name: '大消费', division: '产业研究' },
  { id: 'healthcare', name: '医药保健', division: '产业研究' },
  { id: 'energy_materials', name: '能源材料与基建公用', division: '产业研究' },
  { id: 'financials', name: '大金融与地产', division: '产业研究' },
  { id: 'common', name: '公共研究底座', division: '公共底座' },
  { id: 'investors', name: '买方大师视角库', division: '思维视角' },
];

const ENDPOINT_STORAGE_KEY = 'rwb.harness_bridge.endpoint.v1';

export interface PageContextSnapshot {
  hash: string;
  module: string;
  asset: string;
  view: string;
}

export function readPageContext(hashValue = ''): PageContextSnapshot {
  const raw = hashValue || (typeof window !== 'undefined' ? window.location?.hash || '' : '');
  const [pathPart, queryPart = ''] = raw.replace(/^#\/?/, '').split('?');
  const [moduleSegment = 'market', subSegment = ''] = pathPart.split('/');
  const params = new URLSearchParams(queryPart);
  return {
    hash: raw || '#/market',
    module: moduleSegment || 'market',
    asset: params.get('asset') || '',
    view: params.get('view') || subSegment || '',
  };
}

export function buildHarnessTaskPayload({
  group,
  prompt,
  context,
}: {
  group: InstituteGroupOption;
  prompt: string;
  context: PageContextSnapshot;
}) {
  return {
    schema_version: 'rwb-harness-dispatch-v1',
    institute_group: group.id,
    institute_group_label: `${group.division} · ${group.name}`,
    page_context: context,
    prompt: prompt.trim(),
    mcp_hint:
      '优先通过 RWB Inbound MCP 调用现役 DataHub 业务工具与对应研究所 Skill 完成核验并沉淀结果。',
  };
}

export function formatClipboardTaskBrief(payload: ReturnType<typeof buildHarnessTaskPayload>): string {
  const lines = [
    `【RWB 研究所派单】${payload.institute_group_label} (${payload.institute_group})`,
    `页面上下文：${payload.page_context.hash}` +
      (payload.page_context.asset ? ` | 标的：${payload.page_context.asset}` : ''),
    `研究问题：${payload.prompt}`,
    `执行指引：${payload.mcp_hint}`,
  ];
  return lines.join('\n');
}

function readStoredEndpoint(): string {
  try {
    return window.localStorage.getItem(ENDPOINT_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function HarnessBridgeWidget() {
  const [open, setOpen] = useState(false);
  const [groups, setGroups] = useState<InstituteGroupOption[]>(DEFAULT_INSTITUTE_GROUPS);
  const [selectedGroupId, setSelectedGroupId] = useState('strategy');
  const [prompt, setPrompt] = useState('');
  const [endpoint, setEndpoint] = useState(() =>
    typeof window !== 'undefined' ? readStoredEndpoint() : '',
  );
  const [statusMessage, setStatusMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [context, setContext] = useState<PageContextSnapshot>(() => readPageContext());

  useEffect(() => {
    const sync = () => setContext(readPageContext());
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  useEffect(() => {
    if (!open) return;
    setContext(readPageContext());
    fetch('/api/research/capabilities?kind=skill', { credentials: 'same-origin' })
      .then((resp) => (resp.ok ? resp.json() : null))
      .then((data) => {
        if (Array.isArray(data?.institute_groups) && data.institute_groups.length > 0) {
          setGroups(data.institute_groups);
        }
      })
      .catch(() => {});
  }, [open]);

  const selectedGroup = useMemo(
    () => groups.find((item) => item.id === selectedGroupId) || groups[0],
    [groups, selectedGroupId],
  );

  const saveEndpoint = (nextValue: string) => {
    setEndpoint(nextValue);
    try {
      window.localStorage.setItem(ENDPOINT_STORAGE_KEY, nextValue.trim());
    } catch {
      /* ignore storage errors */
    }
  };

  const handleCopyBrief = async () => {
    if (!prompt.trim()) {
      setStatusMessage('请先输入要派发的研究问题。');
      return;
    }
    const payload = buildHarnessTaskPayload({ group: selectedGroup, prompt, context });
    const text = formatClipboardTaskBrief(payload);
    try {
      await navigator.clipboard.writeText(text);
      setStatusMessage('已复制结构化任务单，可直接粘贴到 Paperclip / Claude Code / Codex / Antigravity。');
    } catch {
      setStatusMessage('浏览器限制了剪贴板写入，请手动复制问题文本。');
    }
  };

  const handleDispatch = async () => {
    if (!prompt.trim()) {
      setStatusMessage('请先输入要派发的研究问题。');
      return;
    }
    const target = endpoint.trim();
    if (!target || !/^https?:\/\//i.test(target)) {
      setStatusMessage('未配置有效的外部编排器 HTTP 地址，已切换提示：可直接点「复制任务单」或先填写 Paperclip API 地址。');
      return;
    }
    const payload = buildHarnessTaskPayload({ group: selectedGroup, prompt, context });
    setBusy(true);
    setStatusMessage('正在向外部编排器派单…');
    try {
      const resp = await fetch(target, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      setStatusMessage(`已成功派单至外部编排器（${selectedGroup.name}）。`);
      setPrompt('');
    } catch (err) {
      setStatusMessage(
        `派单失败（${err instanceof Error ? err.message : '网络错误'}），可使用「复制任务单」降级发送。`,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rwb-harness-bridge" data-harness-bridge="1">
      {open ? (
        <section
          className="rwb-harness-drawer"
          role="dialog"
          aria-label="外部 Harness 研究所派单"
        >
          <header className="rwb-harness-head">
            <div>
              <strong>研究所外部 Harness 桥接</strong>
              <span className="rwb-harness-sub">
                上下文：{context.module}
                {context.asset ? ` · ${context.asset}` : ''}
              </span>
            </div>
            <button
              type="button"
              className="icon-button"
              onClick={() => setOpen(false)}
              aria-label="关闭派单抽屉"
            >
              ×
            </button>
          </header>

          <div className="rwb-harness-body">
            <label className="rwb-harness-field">
              <span>派发给研究所分组</span>
              <select
                value={selectedGroupId}
                onChange={(e) => setSelectedGroupId(e.target.value)}
                aria-label="选择研究所分组"
              >
                {groups.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.division} · {item.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="rwb-harness-field">
              <span>研究问题 / 任务指令</span>
              <textarea
                rows={4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="例如：结合最新财报、龙虎榜资金和缠论形态，按 7 维共振拆解当前标的逻辑…"
              />
            </label>

            <details className="rwb-harness-config">
              <summary>外部编排器连接（Paperclip / Webhook，可选）</summary>
              <input
                type="url"
                value={endpoint}
                onChange={(e) => saveEndpoint(e.target.value)}
                placeholder="例如：http://127.0.0.1:3100/api/tasks"
                aria-label="外部编排器地址"
              />
            </details>

            {statusMessage ? (
              <p className="rwb-harness-status" role="status">
                {statusMessage}
              </p>
            ) : null}

            <div className="rwb-harness-actions">
              <button
                type="button"
                className="rwb-button"
                data-variant="secondary"
                onClick={handleCopyBrief}
                disabled={busy}
              >
                复制结构化任务单
              </button>
              <button
                type="button"
                className="rwb-button"
                data-variant="primary"
                onClick={handleDispatch}
                disabled={busy}
              >
                {busy ? '派单中…' : '派单给外部 Harness'}
              </button>
            </div>
          </div>
        </section>
      ) : null}

      <button
        type="button"
        className="rwb-harness-fab"
        data-harness-bridge-trigger="1"
        aria-expanded={open}
        aria-label="打开外部 Harness 研究所派单"
        title="派单给外部研究所 Agent（Paperclip / Claude / Codex）"
        onClick={() => setOpen((prev) => !prev)}
      >
        <ShellIcon name="chat" />
        <span>问研究所</span>
      </button>
    </div>
  );
}
