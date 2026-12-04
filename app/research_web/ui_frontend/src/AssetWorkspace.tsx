import React, { useEffect, useRef, useState } from 'react';
import { Badge, Button, GlassCard, GlassSurface, StateView, StatusBanner, type Tone } from './components';
import { ShellIcon } from './icons';
import { KlineOverlayToolbar, StockResonancePanel } from './StockResonancePanel';
import type {
  AssetTopicBlock,
  AssetWorkspaceProps,
  MarketTableColumn,
  MarketTableRow,
  WorkspaceNoticeTone,
} from './workspace-types';

function toTone(tone: WorkspaceNoticeTone): Tone {
  return tone === 'error' ? 'danger' : tone;
}

const SAFE_URL_RE = /^(?:https?:\/\/|mailto:|\/(?!\/)|#)/i;

function sanitizeHref(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (SAFE_URL_RE.test(trimmed)) return trimmed;
  return null;
}

type ChartJsLike = new (
  ctx: HTMLElement | CanvasRenderingContext2D,
  config: Record<string, unknown>,
) => { destroy: () => void };

function CapitalFlowChart({ block }: { block: AssetTopicBlock }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chart = block.chart;

  useEffect(() => {
    const canvas = canvasRef.current;
    const ChartCtor = (globalThis as { Chart?: ChartJsLike }).Chart;
    if (!canvas || !ChartCtor || !chart?.labels?.length) return;

    const datasets = chart.series?.length
      ? chart.series.map((s) => ({ label: s.name, data: s.values }))
      : [{ label: chart.title || '资金净流向', data: chart.values || [] }];

    const instance = new ChartCtor(canvas, {
      type: 'bar',
      data: {
        labels: chart.labels,
        datasets,
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
      },
    });
    canvas.setAttribute('data-chart-ready', 'true');

    return () => {
      instance.destroy();
      canvas.removeAttribute('data-chart-ready');
    };
  }, [chart]);

  if (!chart) return null;

  return (
    <div className="asset-capital-chart">
      {chart.title ? <div className="asset-block-subtitle">{chart.title}</div> : null}
      <div className="asset-capital-canvas-wrap">
        <canvas ref={canvasRef} data-capital-flow-canvas="" />
      </div>
      {!(globalThis as { Chart?: ChartJsLike }).Chart && chart.values?.length ? (
        <div className="fingpt-mini-bars" aria-label={chart.title || '资金流向'}>
          {chart.values.map((val, idx) => {
            const max = Math.max(...(chart.values || []).map((v) => Math.abs(v)), 1);
            const pct = Math.max(8, Math.round((Math.abs(val) / max) * 100));
            return (
              <div key={`${block.id}-cf-${idx}`} className="fingpt-mini-bar-col">
                <div className="fingpt-mini-bar" style={{ height: `${pct}%` }} />
                <span className="fingpt-mini-bar-label">{chart.labels?.[idx] ?? `${idx + 1}`}</span>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function AssetTable({
  columns,
  rows,
  ariaLabel,
}: {
  columns: MarketTableColumn[];
  rows: MarketTableRow[];
  ariaLabel?: string;
}) {
  if (!rows.length) return <div className="rwb-muted">暂无明细行</div>;
  return (
    <div
      className="market-table-scroll"
      tabIndex={0}
      role="region"
      aria-label={ariaLabel || '资产明细表格'}
    >
      <table className="market-table">
        <thead>
          <tr>
            {columns.map((col) => (
              <th key={col.key} scope="col" className={col.align === 'right' ? 'is-num' : undefined}>
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} data-row-id={row.id} data-symbol={row.symbol}>
              {columns.map((col, idx) => {
                const value = row.cells[col.key] ?? '—';
                const tone = row.toneMap?.[col.key];
                const toneClass = tone && tone !== 'flat' ? ` tone-${tone}` : '';
                const safeRowHref = idx === 0 ? sanitizeHref(row.href) : null;
                return (
                  <td key={col.key} className={`${col.align === 'right' ? 'is-num' : ''}${toneClass}`}>
                    {safeRowHref ? (
                      <a
                        className="market-row-link"
                        href={safeRowHref}
                        target={/^https?:/i.test(safeRowHref) ? '_blank' : undefined}
                        rel={/^https?:/i.test(safeRowHref) ? 'noopener noreferrer' : undefined}
                      >
                        {value}
                      </a>
                    ) : (
                      value
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function WatchlistImportHost({
  accountNamespace,
  draftInstanceId,
  listsJson,
  onImportWatchlist,
}: {
  accountNamespace: string;
  draftInstanceId: string;
  listsJson: string;
  onImportWatchlist?: AssetWorkspaceProps['onImportWatchlist'];
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let el = host.querySelector('rwb-watchlist-import') as HTMLElement | null;
    if (!el) {
      el = document.createElement('rwb-watchlist-import');
      host.appendChild(el);
    }
    el.setAttribute('data-lists', listsJson || '[]');
    el.setAttribute('data-account-namespace', accountNamespace);
    el.setAttribute('data-draft-instance-id', draftInstanceId);
  }, [accountNamespace, draftInstanceId, listsJson]);

  return (
    <div className="asset-watchlist-import-wrap" key={`${accountNamespace}:${draftInstanceId}`}>
      <div ref={hostRef} className="asset-watchlist-import-host" />
      {onImportWatchlist ? (
        <Button
          type="button"
          variant="ghost"
          data-watchlist-quick-import=""
          onClick={() => onImportWatchlist({ listName: '默认自选' })}
        >
          导入自选清单
        </Button>
      ) : null}
    </div>
  );
}

export function AssetWorkspace(props: AssetWorkspaceProps) {
  const {
    section,
    accountNamespace,
    draftInstanceId,
    symbol,
    assetType = 'stock',
    assetIdentity,
    assetName,
    marketLabel,
    observationId = '',
    activeTopic,
    title,
    subtitle,
    notices = [],
    loading = false,
    error = null,
    listDrawerOpen = false,
    moreMenuOpen = false,
    listsJson = '[]',
    watchlists = [],
    watchlistNames = [],
    activeListName = '',
    watchlistItems = [],
    quoteMetrics = [],
    windMetrics = [],
    windMetricsOpen = false,
    topicTabs,
    topicBlocks = [],
    topicLoading = false,
    topicError = null,
    personalNotes = [],
    alerts = [],
    notifications = [],
    searchPlaceholder = '筛选指数、基金或债券代码/名称',
    workbenchQuery = '',
    workbenchHandoffHref = '#/fingpt',
    fingptHandoffHref = '#/fingpt',
    workbenchRows = [],
    workbenchColumns = [],
    workbenchSummaryCards = [],
    workbenchCapabilities = [],
    workbenchDatasetIds = [],
    workbenchSourceSession = '',
    workbenchResult = null,
    onSelectSymbol,
    onSelectTopic,
    onToggleListDrawer,
    onToggleMoreMenu,
    onToggleWindMetrics,
    onWorkbenchSearch,
    onHandoffToFinGPT,
    onImportWatchlist,
    onRefresh,
  } = props;

  const [drawerOpen, setDrawerOpen] = useState(Boolean(listDrawerOpen));
  const [menuOpen, setMenuOpen] = useState(Boolean(moreMenuOpen));
  const [wbQuery, setWbQuery] = useState(workbenchQuery);

  useEffect(() => {
    setDrawerOpen(Boolean(listDrawerOpen));
  }, [listDrawerOpen]);

  useEffect(() => {
    setMenuOpen(Boolean(moreMenuOpen));
  }, [moreMenuOpen]);

  useEffect(() => {
    setWbQuery(workbenchQuery);
  }, [workbenchQuery]);

  if (section !== 'assets') {
    return (
      <section
        className="asset-workbench-page"
        data-rwb-react-asset="true"
        data-asset-section={section}
      >
        <header className="asset-page-head">
          <div>
            <h1>{title}</h1>
            {subtitle ? <p className="rwb-muted">{subtitle}</p> : null}
          </div>
          <div className="asset-head-actions">
            <button
              type="button"
              className="rwb-btn rwb-btn-ghost"
              data-refresh=""
              onClick={onRefresh ? () => onRefresh() : undefined}
            >
              <ShellIcon name="refresh" />
              <span>刷新目录与查询状态</span>
            </button>
            <a
              className="rwb-btn"
              href={sanitizeHref(workbenchHandoffHref) || '#/fingpt'}
              data-workbench-handoff="fingpt"
              data-source-session={workbenchSourceSession}
              data-dataset-ids={JSON.stringify(workbenchDatasetIds)}
              onClick={
                onHandoffToFinGPT
                  ? (e) => {
                      e.preventDefault();
                      onHandoffToFinGPT(section);
                    }
                  : undefined
              }
            >
              <ShellIcon name="chat" />
              <span>交给 FinGPT 研究</span>
            </a>
          </div>
        </header>

        <nav className="asset-topic-tabs" aria-label="资产工作台子视图">
          <a href="#/assets" className="asset-topic-tab">个股/ETF</a>
          <a href="#/assets/indexes" className={`asset-topic-tab${section === 'indexes' ? ' is-active' : ''}`}>指数</a>
          <a href="#/assets/funds" className={`asset-topic-tab${section === 'funds' ? ' is-active' : ''}`}>基金</a>
          <a href="#/assets/bonds" className={`asset-topic-tab${section === 'bonds' ? ' is-active' : ''}`}>债券</a>
        </nav>

        <div className="asset-notices" data-asset-workspace-notices="">
          {notices.map((n, idx) => (
            <StatusBanner key={n.id || `aw-notice-${idx}`} tone={toTone(n.tone)}>
              {n.text}
            </StatusBanner>
          ))}
        </div>

        <GlassSurface className="rwb-card asset-workbench-toolbar">
          <div className="market-filter-controls">
            <input
              type="search"
              className="rwb-input"
              placeholder={searchPlaceholder}
              value={wbQuery}
              onChange={(e) => {
                const next = e.currentTarget.value;
                setWbQuery(next);
                onWorkbenchSearch?.(next);
              }}
            />
          </div>
          {section === 'bonds' ? (
            <p className="rwb-muted">债券查询待接入。档案、行情和收益率数据将按已核验的来源逐项开放。</p>
          ) : null}
          {workbenchCapabilities.length > 0 ? (
            <div className="workbench-query-list">
              {workbenchCapabilities.map((cap) => (
                <form
                  key={cap.id}
                  className="workbench-query-form"
                  data-workbench-query=""
                  data-capability={cap.id}
                >
                  <div className="workbench-form-grid">
                    <strong>{cap.name}</strong>
                    <label>
                      <span>来源</span>
                      <select name="source" className="rwb-select" defaultValue="auto">
                        {(cap.sources?.length ? cap.sources : [{ value: 'auto', label: '自动选择' }]).map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    {section === 'funds' ? (
                      <>
                        <label>
                          <span>基金代码</span>
                          <input name="code" className="rwb-input" pattern="[0-9]{6}" defaultValue="000001" required />
                        </label>
                        <label>
                          <span>数据集</span>
                          <select name="dataset" className="rwb-select" defaultValue="nav">
                            <option value="nav">历史净值</option>
                            <option value="profile">基本资料</option>
                            <option value="distributions">分红</option>
                            <option value="holdings">披露持仓</option>
                          </select>
                        </label>
                      </>
                    ) : (
                      <label>
                        <span>指数代码</span>
                        <input
                          name={cap.id === 'market_bars' ? 'asset' : 'index'}
                          className="rwb-input"
                          defaultValue={symbol || '000300.SH'}
                          placeholder="例如 000300.SH"
                          required
                        />
                      </label>
                    )}
                    {cap.id === 'market_bars' || section === 'funds' ? (
                      <>
                        {cap.id === 'market_bars' ? (
                          <>
                            <input type="hidden" name="asset_type" value="index" />
                            <input type="hidden" name="frequency" value="daily" />
                            <input type="hidden" name="adjustment" value="none" />
                          </>
                        ) : null}
                        <label>
                          <span>开始日期</span>
                          <input name="start_date" type="date" className="rwb-input" />
                        </label>
                        <label>
                          <span>结束日期</span>
                          <input name="end_date" type="date" className="rwb-input" />
                        </label>
                      </>
                    ) : (
                      <input type="hidden" name="dataset" value="quotes" />
                    )}
                  </div>
                  <div className="workbench-form-actions">
                    <Button type="submit" variant="primary" disabled={cap.callable === false}>
                      {cap.callable === false ? '当前没有可调用来源' : '查询并生成快照'}
                    </Button>
                  </div>
                </form>
              ))}
            </div>
          ) : (
            <form
              className="workbench-query-form"
              data-workbench-query=""
              data-capability={section === 'funds' ? 'fund_data' : 'index_data'}
            >
              <input
                type="hidden"
                name={section === 'funds' ? 'code' : 'index'}
                value={wbQuery || (section === 'funds' ? '000001' : '000300.SH')}
              />
              <Button type="submit" variant="primary">
                查询并生成快照
              </Button>
            </form>
          )}
        </GlassSurface>

        {workbenchResult ? (
          <GlassCard title="最近查询" actions={workbenchResult.status ? <Badge>{workbenchResult.status}</Badge> : undefined}>
            <div className="asset-block-metrics">
              {workbenchResult.provider ? (
                <div className="asset-block-metric">
                  <span className="rwb-muted">来源</span>
                  <strong>{workbenchResult.provider}</strong>
                </div>
              ) : null}
              {workbenchResult.resultStatus ? (
                <div className="asset-block-metric">
                  <span className="rwb-muted">结果</span>
                  <strong>{workbenchResult.resultStatus}</strong>
                </div>
              ) : null}
              {workbenchResult.rowCount != null ? (
                <div className="asset-block-metric">
                  <span className="rwb-muted">行数</span>
                  <strong>{String(workbenchResult.rowCount)}</strong>
                </div>
              ) : null}
              {workbenchResult.asOf ? (
                <div className="asset-block-metric">
                  <span className="rwb-muted">截止时间</span>
                  <strong>{workbenchResult.asOf}</strong>
                </div>
              ) : null}
            </div>
          </GlassCard>
        ) : null}

        {workbenchSummaryCards.length > 0 ? (
          <div className="market-metrics-grid">
            {workbenchSummaryCards.map((card) => (
              <GlassSurface key={card.label} className="rwb-card market-metric-card">
                <span className="rwb-muted">{card.label}</span>
                <strong>{card.value}</strong>
                {card.change ? <span className="rwb-muted">{card.change}</span> : null}
              </GlassSurface>
            ))}
          </div>
        ) : null}

        {error ? (
          <StateView variant="error" title="资产列表加载失败">
            <p>{error}</p>
          </StateView>
        ) : loading ? (
          <StateView variant="loading" title="正在加载资产研究工作台">
            <p>正在同步行情与研究清单。</p>
          </StateView>
        ) : workbenchColumns.length > 0 && workbenchRows.length > 0 ? (
          <GlassCard title={title}>
            <AssetTable
              columns={workbenchColumns}
              rows={workbenchRows}
              ariaLabel={title || '资产研究工作台表格'}
            />
          </GlassCard>
        ) : (
          <StateView variant="empty" title="暂无匹配资产">
            <p>请调整搜索关键字或前往 FinGPT 发起检索。</p>
          </StateView>
        )}
      </section>
    );
  }

  return (
    <section
      className="asset-observation-page"
      data-rwb-react-asset="true"
      data-asset-identity={assetIdentity}
      data-asset-view={activeTopic}
      data-observation-id={observationId}
    >
      <header className="asset-page-head">
        <div className="asset-title-group">
          <div className="asset-title-row">
            <h1>{assetName || title}</h1>
            {symbol ? <Badge tone="info">{symbol}</Badge> : null}
            {marketLabel ? <Badge>{marketLabel}</Badge> : null}
          </div>
          {subtitle ? <p className="rwb-muted">{subtitle}</p> : null}
        </div>

        <div className="asset-head-controls">
          <div className="asset-search-host" data-asset-search-slot="" />
          <form className="asset-select-form" data-asset-select="">
            <input
              type="search"
              name="asset"
              className="rwb-input"
              defaultValue={symbol}
              placeholder="代码如 600519.SH"
            />
            <select name="asset_type" className="rwb-select" defaultValue={assetType}>
              <option value="stock">股票</option>
              <option value="etf">ETF</option>
              <option value="index">指数</option>
              <option value="fund">基金</option>
            </select>
            <Button type="submit" variant="ghost">
              切换标的
            </Button>
          </form>
          <form className="asset-observation-form" data-asset-observation="">
            <input type="hidden" name="asset" value={symbol} />
            <input type="hidden" name="asset_type" value={assetType} />
            <Button type="submit" variant="ghost" disabled={!symbol}>
              采集观察快照
            </Button>
          </form>
          <Button
            type="button"
            variant="ghost"
            data-asset-list-toggle=""
            aria-expanded={drawerOpen}
            onClick={() => {
              const next = !drawerOpen;
              setDrawerOpen(next);
              onToggleListDrawer?.(next);
            }}
          >
            <ShellIcon name="layers" />
            <span>自选清单</span>
          </Button>
          <a
            className="rwb-btn rwb-btn-primary"
            href={sanitizeHref(fingptHandoffHref) || '#/fingpt'}
            data-asset-handoff="fingpt"
            onClick={
              onHandoffToFinGPT
                ? (e) => {
                    e.preventDefault();
                    onHandoffToFinGPT(symbol);
                  }
                : undefined
            }
          >
            <ShellIcon name="chat" />
            <span>发起深研</span>
          </a>
          <div className="asset-more-wrap">
            <Button
              type="button"
              variant="ghost"
              data-asset-more-toggle=""
              aria-expanded={menuOpen}
              onClick={() => {
                const next = !menuOpen;
                setMenuOpen(next);
                onToggleMoreMenu?.(next);
              }}
            >
              <ShellIcon name="more" />
            </Button>
            {menuOpen ? (
              <div className="asset-more-menu" role="menu">
                <button
                  type="button"
                  className="asset-more-item"
                  data-asset-action="refresh"
                  onClick={onRefresh ? () => onRefresh() : undefined}
                >
                  刷新标的数据
                </button>
                <a className="asset-more-item" href={`#/assets/${encodeURIComponent(symbol)}?view=dossiers`}>
                  查看标的研究档案
                </a>
              </div>
            ) : null}
          </div>
        </div>
      </header>

      <div className="asset-notices" data-asset-workspace-notices="">
        {notices.map((n, idx) => (
          <StatusBanner key={n.id || `asset-notice-${idx}`} tone={toTone(n.tone)}>
            {n.text}
          </StatusBanner>
        ))}
      </div>

      {drawerOpen ? (
        <aside className="asset-list-drawer" aria-label="自选与持仓清单">
          <GlassCard
            title="自选股与观察列表"
            elevated
            actions={
              <Button
                type="button"
                variant="ghost"
                data-asset-list-close=""
                onClick={() => {
                  setDrawerOpen(false);
                  onToggleListDrawer?.(false);
                }}
              >
                <ShellIcon name="close" />
              </Button>
            }
          >
            {watchlistNames.length > 0 ? (
              <div className="asset-watchlist-names">
                {watchlistNames.map((name) => (
                  <Badge key={name} tone={name === activeListName ? 'info' : 'neutral'}>
                    {name}
                  </Badge>
                ))}
              </div>
            ) : null}
            <form className="asset-list-filter" data-asset-list-filter="">
              <input
                name="query"
                type="search"
                className="rwb-input"
                data-asset-list-query=""
                placeholder="输入代码筛选"
                autoComplete="off"
              />
            </form>
            <form className="asset-watchlist-create" data-asset-watchlist-create="">
              <input
                name="name"
                type="text"
                className="rwb-input"
                required
                maxLength={80}
                placeholder="新建自选列表名称"
              />
              <Button type="submit" variant="ghost">
                创建列表
              </Button>
            </form>
            <WatchlistImportHost
              accountNamespace={accountNamespace}
              draftInstanceId={draftInstanceId}
              listsJson={listsJson}
              onImportWatchlist={onImportWatchlist}
            />
            {watchlistItems.length > 0 ? (
              <div className="asset-watchlist-items">
                {watchlistItems.map((item) => (
                  <button
                    key={`${item.listName || 'default'}-${item.symbol}`}
                    type="button"
                    className={`asset-watchlist-row${item.active || item.symbol === symbol ? ' is-active' : ''}`}
                    data-asset-watchlist-symbol={item.symbol}
                    data-asset-list-code={item.symbol}
                    onClick={onSelectSymbol ? () => onSelectSymbol(item.symbol) : undefined}
                  >
                    <div className="asset-watchlist-title">
                      <strong>{item.name}</strong>
                      <span className="rwb-muted">{item.symbol}</span>
                    </div>
                    <div className="asset-watchlist-quote">
                      {item.price ? <span>{item.price}</span> : null}
                      {item.changePct ? (
                        <span className={item.tone && item.tone !== 'flat' ? `tone-${item.tone}` : undefined}>
                          {item.changePct}
                        </span>
                      ) : null}
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="rwb-muted">当前分组暂无标的，可上传或导入自选列表。</div>
            )}
          </GlassCard>
        </aside>
      ) : null}

      {error ? (
        <StateView variant="error" title="标的数据加载失败">
          <p>{error}</p>
        </StateView>
      ) : loading ? (
        <StateView variant="loading" title="正在加载标的工作台">
          <p>正在同步 {symbol || '标的'} 行情与研究数据。</p>
        </StateView>
      ) : (
        <>
          {quoteMetrics.length > 0 ? (
            <div className="asset-quote-metrics">
              {quoteMetrics.map((m) => (
                <GlassSurface key={m.label} className="rwb-card market-metric-card">
                  <span className="rwb-muted">{m.label}</span>
                  <strong className={m.tone && m.tone !== 'default' ? `tone-${m.tone}` : undefined}>{m.value}</strong>
                  {m.change ? <span className="rwb-muted">{m.change}</span> : null}
                </GlassSurface>
              ))}
            </div>
          ) : null}

          {windMetrics.length > 0 ? (
            <details className="asset-wind-metrics" open={windMetricsOpen}>
              <summary
                onClick={
                  onToggleWindMetrics
                    ? (e) => {
                        e.preventDefault();
                        onToggleWindMetrics();
                      }
                    : undefined
                }
              >
                Wind 指标扩展（{windMetrics.length} 项）
              </summary>
              <div className="asset-wind-grid">
                {windMetrics.map((m) => (
                  <div key={m.label} className="asset-wind-cell">
                    <span className="rwb-muted">{m.label}</span>
                    <strong>{m.value}</strong>
                  </div>
                ))}
              </div>
            </details>
          ) : null}

          <GlassSurface className="rwb-card asset-chart-card">
            <KlineOverlayToolbar symbol={symbol} />
            <div className="asset-chart-slot" data-asset-chart-slot="" />
          </GlassSurface>

          <nav className="asset-topic-tabs" role="tablist" aria-label="标的专题视角">
            {topicTabs.map((tab) => {
              const isActive = tab.active || tab.id === activeTopic;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  className={`asset-topic-tab${isActive ? ' is-active' : ''}`}
                  data-asset-tab={tab.id}
                  aria-selected={isActive}
                  onClick={() => {
                    if (onSelectTopic) {
                      onSelectTopic(tab.id);
                    } else if (tab.href && globalThis.location) {
                      globalThis.location.hash = tab.href;
                    }
                  }}
                >
                  <span>{tab.label}</span>
                  {tab.badge ? <Badge>{tab.badge}</Badge> : null}
                </button>
              );
            })}
          </nav>

          <div className="asset-topic-slot" data-asset-topic-slot="">
            {activeTopic === 'news' ? <div className="asset-news-slot" data-asset-news-slot="" /> : null}
            {activeTopic === 'capital' && !topicBlocks.some((b) => b.chart) ? (
              <div className="asset-capital-canvas-wrap">
                <canvas data-capital-flow-canvas="" />
              </div>
            ) : null}
            {topicError ? (
              <StateView variant="error" title="专题数据加载异常">
                <p>{topicError}</p>
              </StateView>
            ) : topicLoading ? (
              <StateView variant="loading" title="正在加载专题视图">
                <p>正在同步财务、资金或公告数据。</p>
              </StateView>
            ) : topicBlocks.length > 0 ? (
              <div className="asset-topic-blocks">
                {topicBlocks.map((block) => (
                  <GlassCard
                    key={block.id}
                    title={block.title}
                    subtitle={block.subtitle}
                    className="asset-topic-block"
                    data-topic-block={block.id}
                  >
                    {block.metrics?.length ? (
                      <div className="asset-block-metrics">
                        {block.metrics.map((m) => (
                          <div key={m.label} className="asset-block-metric">
                            <span className="rwb-muted">{m.label}</span>
                            <strong className={m.tone && m.tone !== 'default' ? `tone-${m.tone}` : undefined}>
                              {m.value}
                            </strong>
                          </div>
                        ))}
                      </div>
                    ) : null}
                    {block.chart ? <CapitalFlowChart block={block} /> : null}
                    {block.columns?.length && block.rows?.length ? (
                      <AssetTable
                        columns={block.columns}
                        rows={block.rows}
                        ariaLabel={block.title || '资产专题数据表格'}
                      />
                    ) : null}
                    {block.items?.length ? (
                      <div className="asset-topic-list">
                        {block.items.map((item, idx) => {
                          const safeItemHref = sanitizeHref(item.href);
                          return (
                            <div key={item.id || `${block.id}-item-${idx}`} className="asset-topic-item">
                              <div className="asset-topic-item-head">
                                {safeItemHref ? (
                                  <a
                                    href={safeItemHref}
                                    target={/^https?:/i.test(safeItemHref) ? '_blank' : undefined}
                                    rel={/^https?:/i.test(safeItemHref) ? 'noopener noreferrer' : undefined}
                                  >
                                    {item.title}
                                  </a>
                                ) : (
                                  <strong>{item.title}</strong>
                                )}
                                {item.meta ? <span className="rwb-muted">{item.meta}</span> : null}
                              </div>
                              {item.summary ? <p className="rwb-muted">{item.summary}</p> : null}
                            </div>
                          );
                        })}
                      </div>
                    ) : null}
                    {!block.metrics?.length &&
                    !block.chart &&
                    !(block.columns?.length && block.rows?.length) &&
                    !block.items?.length ? (
                      <div className="rwb-muted">{block.emptyText || '暂无该分栏数据'}</div>
                    ) : null}
                  </GlassCard>
                ))}
              </div>
            ) : (
              <StateView variant="empty" title="暂无专题内容">
                <p>切换其他专题标签或刷新当前标的。</p>
              </StateView>
            )}
          </div>

          <div className="asset-research-slot" data-asset-research-slot="" />

          <StockResonancePanel symbol={symbol} assetName={assetName || title} />

          <details className="asset-personal-details" data-asset-personal="" open={personalNotes.length > 0 || alerts.length > 0}>
            <summary>个人研究 · 自选、笔记与提醒（{personalNotes.length}）</summary>
            <div className="asset-personal-forms">
              {watchlists.length > 0 ? (
                <form className="asset-personal-form" data-watchlist-item="">
                  <input type="hidden" name="asset" value={symbol} />
                  <label>
                    <span>加入列表</span>
                    <select name="watchlist_id" className="rwb-select">
                      {watchlists.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Button type="submit" variant="ghost" disabled={!symbol}>
                    加入自选
                  </Button>
                </form>
              ) : null}
              <form className="asset-personal-form" data-asset-note="">
                <input type="hidden" name="asset" value={symbol} />
                <label>
                  <span>观察笔记</span>
                  <textarea
                    name="text"
                    className="rwb-input"
                    maxLength={10000}
                    required
                    placeholder="记录判断、待验证事项和后续动作"
                  />
                </label>
                <Button type="submit" variant="primary" disabled={!symbol}>
                  保存笔记
                </Button>
              </form>
              <form className="asset-personal-form" data-asset-alert="">
                <input type="hidden" name="asset" value={symbol} />
                <div className="mini-form">
                  <select name="field" className="rwb-select">
                    <option value="price">价格</option>
                    <option value="change_pct">涨跌幅</option>
                    <option value="volume">成交量</option>
                  </select>
                  <select name="operator" className="rwb-select">
                    <option value="gte">≥</option>
                    <option value="lte">≤</option>
                    <option value="gt">＞</option>
                    <option value="lt">＜</option>
                  </select>
                  <input name="threshold" type="number" step="any" className="rwb-input" required placeholder="阈值" />
                </div>
                <Button type="submit" variant="ghost" disabled={!symbol}>
                  添加提醒
                </Button>
              </form>
            </div>
            {personalNotes.length > 0 ? (
              <div className="asset-personal-list">
                {personalNotes.map((note) => (
                  <div key={note.id} className="asset-personal-item">
                    <div className="asset-personal-head">
                      <strong>{note.title}</strong>
                      {note.updatedAt ? <span className="rwb-muted">{note.updatedAt}</span> : null}
                    </div>
                    <p className="rwb-muted">{note.detail}</p>
                  </div>
                ))}
              </div>
            ) : null}
            {alerts.length > 0 ? (
              <div className="asset-personal-list">
                {alerts.map((al, idx) => (
                  <p key={al.id || `alert-${idx}`} className="personal-entry">
                    {al.field} {al.operator} {String(al.threshold)} · {al.conditionActive ? '已触发' : '监控中'}
                  </p>
                ))}
              </div>
            ) : null}
            {notifications.length > 0 ? (
              <div className="asset-personal-list">
                {notifications.slice(0, 3).map((nt, idx) => (
                  <StatusBanner key={nt.id || `notif-${idx}`} tone="warning">
                    已触发：{nt.field} = {String(nt.value)}
                  </StatusBanner>
                ))}
              </div>
            ) : null}
          </details>
        </>
      )}
    </section>
  );
}
