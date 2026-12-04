import React, { useEffect, useMemo, useState } from 'react';
import { Badge, Button, GlassCard } from './components';
import './styles/batch4-research-depth.css';

export type ChartOverlayId =
  | 'ma_system'
  | 'volume_anomaly'
  | 'platform_breakout'
  | 'chanlun_stroke'
  | 'event_markers';

const CHART_OVERLAY_DEFS: ReadonlyArray<{
  id: ChartOverlayId;
  label: string;
  hint: string;
}> = [
  { id: 'ma_system', label: 'MA 均线系统', hint: '观察 5/10/20/60 日均线排列与乖离率' },
  { id: 'volume_anomaly', label: '放量/缩量异动', hint: '识别高位放量滞涨与缩量回踩支撑' },
  { id: 'platform_breakout', label: '平台突破位', hint: '标注箱体上沿、前高压力与突破有效性' },
  { id: 'chanlun_stroke', label: '缠论分型/笔', hint: '辅助判别顶底分型、中枢震荡与背驰点' },
  { id: 'event_markers', label: '财报/政策节点', hint: '对照公告、业绩预告与政策催化时间窗' },
];

export type ResonanceStance = 'bullish' | 'neutral' | 'bearish' | 'unknown';

export type ResonanceDimensionId =
  | 'fundamental'
  | 'prosperity'
  | 'capital'
  | 'policy'
  | 'sentiment'
  | 'technical'
  | 'macro_risk';

interface ResonanceDimensionDef {
  id: ResonanceDimensionId;
  title: string;
  tag: string;
  placeholder: string;
}

const RESONANCE_DIMENSIONS: ReadonlyArray<ResonanceDimensionDef> = [
  {
    id: 'fundamental',
    title: '1. 基本面与经营变化',
    tag: '公司阿尔法',
    placeholder: '营收/利润增速、毛利率、新订单/产能拐点、估值分位…',
  },
  {
    id: 'prosperity',
    title: '2. 行业景气度变化',
    tag: '中观贝塔',
    placeholder: '高频量价、库存周期、下游 CapEx 斜率、同业交叉验证…',
  },
  {
    id: 'capital',
    title: '3. 资金面与筹码结构',
    tag: '资金博弈',
    placeholder: '主力净流向、机构/北向持仓、两融余额、龙虎榜席位与套牢盘…',
  },
  {
    id: 'policy',
    title: '4. 政策与事件催化',
    tag: '事件窗口',
    placeholder: '产业政策定调、监管变化、财报/回购/并购/解禁时间线…',
  },
  {
    id: 'sentiment',
    title: '5. 情绪与题材炒作',
    tag: '主线情绪',
    placeholder: '市场主线共振度、游资接力阶段、交易拥挤度与预期差…',
  },
  {
    id: 'technical',
    title: '6. 量化与技术形态',
    tag: '量价择时',
    placeholder: '均线趋势、平台突破/缠论结构、相对强弱动量与波动率…',
  },
  {
    id: 'macro_risk',
    title: '7. 系统性风险约束',
    tag: '风险底线',
    placeholder: '大盘 ERP/市场宽度、宏观流动性、汇率利率或板块联动回撤…',
  },
];

const STANCE_META: Record<
  ResonanceStance,
  { label: string; tone: 'success' | 'neutral' | 'danger' | 'warning' }
> = {
  bullish: { label: '正向', tone: 'success' },
  neutral: { label: '中性', tone: 'neutral' },
  bearish: { label: '负向/警惕', tone: 'danger' },
  unknown: { label: '待核验', tone: 'warning' },
};

interface DimensionEntry {
  stance: ResonanceStance;
  note: string;
}

type ResonanceState = Record<ResonanceDimensionId, DimensionEntry>;

function createEmptyResonance(): ResonanceState {
  return {
    fundamental: { stance: 'unknown', note: '' },
    prosperity: { stance: 'unknown', note: '' },
    capital: { stance: 'unknown', note: '' },
    policy: { stance: 'unknown', note: '' },
    sentiment: { stance: 'unknown', note: '' },
    technical: { stance: 'unknown', note: '' },
    macro_risk: { stance: 'unknown', note: '' },
  };
}

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonStorage(key: string, value: unknown): void {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

export function KlineOverlayToolbar({
  symbol,
}: {
  symbol: string;
}) {
  const storageKey = `rwb.kline.overlays:${symbol || 'default'}`;
  const [activeOverlays, setActiveOverlays] = useState<ChartOverlayId[]>(() =>
    readJsonStorage<ChartOverlayId[]>(storageKey, ['ma_system', 'volume_anomaly']),
  );

  useEffect(() => {
    setActiveOverlays(
      readJsonStorage<ChartOverlayId[]>(storageKey, ['ma_system', 'volume_anomaly']),
    );
  }, [storageKey]);

  useEffect(() => {
    writeJsonStorage(storageKey, activeOverlays);
    try {
      globalThis.dispatchEvent?.(
        new CustomEvent('rwb:chart-overlays', {
          detail: { symbol, overlays: activeOverlays },
        }),
      );
    } catch {
      // Ignore non-browser environments.
    }
  }, [activeOverlays, storageKey, symbol]);

  const toggleOverlay = (id: ChartOverlayId) => {
    setActiveOverlays((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const activeHints = CHART_OVERLAY_DEFS.filter((item) => activeOverlays.includes(item.id));

  return (
    <div className="rwb-kline-overlay-bar" data-kline-overlay-bar="">
      <div className="rwb-kline-overlay-head">
        <span className="rwb-kline-overlay-title">K 线形态与择时图层</span>
        <div className="rwb-kline-overlay-chips" role="group" aria-label="K 线形态叠加开关">
          {CHART_OVERLAY_DEFS.map((item) => {
            const active = activeOverlays.includes(item.id);
            return (
              <button
                key={item.id}
                type="button"
                className={`rwb-overlay-chip${active ? ' is-active' : ''}`}
                aria-pressed={active}
                data-kline-overlay={item.id}
                onClick={() => toggleOverlay(item.id)}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>
      {activeHints.length > 0 ? (
        <div className="rwb-kline-overlay-hints">
          {activeHints.map((item) => (
            <span key={item.id} className="rwb-kline-hint-item">
              <strong>{item.label}：</strong>
              {item.hint}
            </span>
          ))}
        </div>
      ) : (
        <div className="rwb-kline-overlay-hints rwb-muted">
          当前仅显示原始价格走势，可按需开启上方形态与择时图层。
        </div>
      )}
    </div>
  );
}

export function StockResonancePanel({
  symbol,
  assetName,
}: {
  symbol: string;
  assetName?: string;
}) {
  const storageKey = `rwb.stock.resonance:${symbol || 'default'}`;
  const [entries, setEntries] = useState<ResonanceState>(() => ({
    ...createEmptyResonance(),
    ...readJsonStorage<Partial<ResonanceState>>(storageKey, {}),
  }));
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setEntries({
      ...createEmptyResonance(),
      ...readJsonStorage<Partial<ResonanceState>>(storageKey, {}),
    });
    setCopied(false);
  }, [storageKey]);

  const updateDimension = (
    id: ResonanceDimensionId,
    patch: Partial<DimensionEntry>,
  ) => {
    setEntries((prev) => {
      const next: ResonanceState = {
        ...prev,
        [id]: { ...prev[id], ...patch },
      };
      writeJsonStorage(storageKey, next);
      return next;
    });
  };

  const summary = useMemo(() => {
    let bullish = 0;
    let bearish = 0;
    let neutral = 0;
    let unknown = 0;
    for (const def of RESONANCE_DIMENSIONS) {
      const stance = entries[def.id].stance;
      if (stance === 'bullish') bullish += 1;
      else if (stance === 'bearish') bearish += 1;
      else if (stance === 'neutral') neutral += 1;
      else unknown += 1;
    }

    let label = '待补充核验';
    let tone: 'success' | 'neutral' | 'danger' | 'warning' = 'warning';
    if (entries.macro_risk.stance === 'bearish' && bullish >= 2) {
      label = '系统性风险制约·谨慎控制仓位';
      tone = 'danger';
    } else if (bullish >= 4 && bearish === 0) {
      label = '多维共振偏多';
      tone = 'success';
    } else if (
      (entries.capital.stance === 'bullish' || entries.sentiment.stance === 'bullish') &&
      entries.fundamental.stance !== 'bullish'
    ) {
      label = '资金/情绪驱动·基本面待验';
      tone = 'warning';
    } else if (bearish >= 3) {
      label = '多维承压偏空';
      tone = 'danger';
    } else if (bullish > 0 || bearish > 0 || neutral > 0) {
      label = '多空分歧·继续跟踪';
      tone = 'neutral';
    }
    return { bullish, bearish, neutral, unknown, label, tone };
  }, [entries]);

  const buildBriefMarkdown = () => {
    const title = assetName ? `${assetName} (${symbol})` : symbol || '当前标的';
    const lines = [
      `# 个股七维共振研判清单 — ${title}`,
      `- 汇总判别：${summary.label}（正向 ${summary.bullish} / 中性 ${summary.neutral} / 负向 ${summary.bearish} / 待核验 ${summary.unknown}）`,
      `- 推荐调用技能：\`stock-resonance-analysis\``,
      '',
      '| 维度 | 方向 | 关键事实/反证 |',
      '| --- | --- | --- |',
      ...RESONANCE_DIMENSIONS.map((def) => {
        const entry = entries[def.id];
        const note = entry.note.trim().replace(/\|/g, '\\|') || '（待补充可核验证据）';
        return `| ${def.title} | ${STANCE_META[entry.stance].label} | ${note} |`;
      }),
    ];
    return lines.join('\n');
  };

  const handleCopyBrief = async () => {
    const md = buildBriefMarkdown();
    try {
      await globalThis.navigator?.clipboard?.writeText(md);
      setCopied(true);
      globalThis.setTimeout?.(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  const handleReset = () => {
    const fresh = createEmptyResonance();
    setEntries(fresh);
    writeJsonStorage(storageKey, fresh);
  };

  return (
    <GlassCard
      title="个股 7 维共振研判面板"
      subtitle="按基本面、景气度、资金、政策、情绪、量化技术与系统性风险独立核验，避免单一逻辑掩盖分歧"
      className="rwb-resonance-card"
      data-stock-resonance-panel=""
      actions={
        <div className="rwb-resonance-actions">
          <Badge tone={summary.tone}>{summary.label}</Badge>
          <Button type="button" variant="ghost" size="sm" onClick={handleReset}>
            重置
          </Button>
          <Button type="button" variant="secondary" size="sm" onClick={handleCopyBrief}>
            {copied ? '已复制简报' : '复制 7 维简报'}
          </Button>
        </div>
      }
    >
      <div className="rwb-resonance-stats">
        <span>
          正向 <strong>{summary.bullish}</strong>
        </span>
        <span>
          中性 <strong>{summary.neutral}</strong>
        </span>
        <span>
          负向/警惕 <strong>{summary.bearish}</strong>
        </span>
        <span>
          待核验 <strong>{summary.unknown}</strong>
        </span>
      </div>

      <div className="rwb-resonance-grid">
        {RESONANCE_DIMENSIONS.map((def) => {
          const entry = entries[def.id];
          return (
            <div
              key={def.id}
              className={`rwb-resonance-item is-${entry.stance}`}
              data-resonance-dim={def.id}
            >
              <div className="rwb-resonance-item-head">
                <div>
                  <strong>{def.title}</strong>
                  <span className="rwb-resonance-tag">{def.tag}</span>
                </div>
                <Badge tone={STANCE_META[entry.stance].tone} size="sm">
                  {STANCE_META[entry.stance].label}
                </Badge>
              </div>

              <div className="rwb-stance-group" role="group" aria-label={`${def.title}方向选择`}>
                {(['bullish', 'neutral', 'bearish', 'unknown'] as const).map((stance) => (
                  <button
                    key={stance}
                    type="button"
                    className={`rwb-stance-btn${entry.stance === stance ? ' is-selected' : ''}`}
                    onClick={() => updateDimension(def.id, { stance })}
                  >
                    {STANCE_META[stance].label}
                  </button>
                ))}
              </div>

              <input
                type="text"
                className="rwb-input rwb-resonance-note"
                value={entry.note}
                placeholder={def.placeholder}
                onChange={(e) => updateDimension(def.id, { note: e.target.value })}
              />
            </div>
          );
        })}
      </div>
    </GlassCard>
  );
}
