import React from 'react';
import {
  Badge,
  Button,
  Field,
  GlassCard,
  Select,
  StateView,
  StatusBanner,
  type Tone,
} from './components';
import { sanitizeHref } from './workspace-utils';
import type { ProgressWorkspaceProps, WorkspaceNoticeTone } from './workspace-types';
import './styles/phase3-ops-overlays.css';

const PROGRESS_STATUSES: ReadonlyArray<readonly [string, string]> = [
  ['planned', '计划中'],
  ['developing', '开发中'],
  ['validating', '待验收'],
  ['delivered', '已交付'],
  ['paused', '已暂停'],
  ['cancelled', '已取消'],
];

const PROGRESS_KINDS: ReadonlyArray<readonly [string, string]> = [
  ['new', '新增'],
  ['improvement', '优化'],
  ['fix', '修复'],
  ['removal', '下线'],
  ['announcement', '公告'],
];

const CHANGELOG_DOC_URL =
  'https://github.com/Leon-Huang001208/ResearchWorkbench/blob/master/docs/CHANGELOG.md';

function noticeTone(tone: WorkspaceNoticeTone): Tone {
  return tone === 'error' ? 'danger' : tone;
}

function statusBadgeTone(statusOrKind: string): Tone {
  if (statusOrKind === 'delivered' || statusOrKind === 'fix') return 'success';
  if (statusOrKind === 'developing' || statusOrKind === 'new') return 'info';
  if (statusOrKind === 'validating' || statusOrKind === 'announcement') return 'warning';
  if (statusOrKind === 'cancelled' || statusOrKind === 'removal') return 'danger';
  return 'neutral';
}

export function ProgressWorkspace(props: ProgressWorkspaceProps) {
  const changes = props.tab === 'changelog';
  const filterOptions = changes ? PROGRESS_KINDS : PROGRESS_STATUSES;
  const activeFilterValue = changes ? props.filters.kind : props.filters.status;
  const uniqueDates = [...new Set(props.entries.map((entry) => entry.date))];
  const overviewHref = sanitizeHref('#/progress');
  const changelogHref = sanitizeHref('#/progress/changelog');
  const changelogDocHref = sanitizeHref(CHANGELOG_DOC_URL);

  return (
    <section
      className="progress-page rwb-progress-workspace"
      aria-label="研发进展"
      data-rwb-react-progress="true"
      data-progress-workspace=""
    >
      <header className="progress-heading">
        <div>
          <span className="eyebrow">PRODUCT PROGRESS</span>
          <h1>研发进展</h1>
          <p className="muted">看见每一步改进，了解接下来会发生什么。</p>
        </div>
        {props.asOf ? (
          <p className="progress-snapshot">
            进展截至 <time dateTime={props.asOf}>{props.asOf}</time>
            <small>随本版本提供的进展快照</small>
          </p>
        ) : null}
      </header>

      {props.notices?.map((n, idx) => (
        <StatusBanner key={n.id || `progress-notice-${idx}`} tone={noticeTone(n.tone)}>
          {n.text}
        </StatusBanner>
      ))}

      <nav className="progress-tabs" role="tablist" aria-label="研发进展视图">
        <a
          role="tab"
          href={overviewHref}
          data-progress-tab="overview"
          aria-selected={props.tab === 'overview'}
          aria-current={props.tab === 'overview' ? 'page' : undefined}
          onClick={(e) => {
            if (props.onTabChange) {
              e.preventDefault();
              props.onTabChange('overview');
            }
          }}
        >
          进展概览
        </a>
        <a
          role="tab"
          href={changelogHref}
          data-progress-tab="changelog"
          aria-selected={props.tab === 'changelog'}
          aria-current={props.tab === 'changelog' ? 'page' : undefined}
          onClick={(e) => {
            if (props.onTabChange) {
              e.preventDefault();
              props.onTabChange('changelog');
            }
          }}
        >
          更新日志
        </a>
      </nav>

      {props.invalid ? (
        <StatusBanner tone="danger">进展地址无效，请从进展概览重新打开。</StatusBanner>
      ) : props.loading ? (
        <StateView variant="loading" title="正在读取版本内的进展记录…">
          <p>正在校验随本版本提供的研发进展数据。</p>
        </StateView>
      ) : props.error ? (
        <StateView
          variant="error"
          title={
            props.error === 'invalid_content'
              ? '进展内容未通过完整性检查，暂不能展示。'
              : '暂时无法读取进展记录，请重试。'
          }
          action={
            <Button data-progress-retry="" onClick={() => props.onRetry?.()}>
              重新读取
            </Button>
          }
        />
      ) : (
        <div className="progress-body rwb-progress-body">
          <div className="rwb-progress-main">
            <form
              className="progress-filters"
              data-progress-filters=""
              onSubmit={(e) => e.preventDefault()}
            >
              <Field
                id={`progress-filter-${changes ? 'kind' : 'status'}`}
                label={changes ? '类型' : '状态'}
              >
                {(attrs) => (
                  <Select
                    {...attrs}
                    name={changes ? 'kind' : 'status'}
                    data-progress-filter={changes ? 'kind' : 'status'}
                    value={activeFilterValue || 'all'}
                    onChange={(e) => {
                      const val = e.currentTarget.value;
                      props.onFilterChange?.(
                        changes ? { kind: val, item: '', month: '' } : { status: val, item: '', month: '' },
                      );
                    }}
                  >
                    <option value="all">{changes ? '全部类型' : '全部状态'}</option>
                    {filterOptions.map(([val, label]) => (
                      <option key={val} value={val}>
                        {label}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>

              <Field id="progress-filter-module" label="模块">
                {(attrs) => (
                  <Select
                    {...attrs}
                    name="module"
                    data-progress-filter="module"
                    value={props.filters.module || ''}
                    onChange={(e) => {
                      props.onFilterChange?.({
                        module: e.currentTarget.value,
                        item: '',
                        month: '',
                      });
                    }}
                  >
                    <option value="">全部模块</option>
                    {props.modules.map((mod) => (
                      <option key={mod} value={mod}>
                        {mod}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            </form>

            {props.missingTarget ? (
              <StatusBanner tone="info">该条目不存在或不符合当前筛选。</StatusBanner>
            ) : null}

            {!uniqueDates.length ? (
              <StateView variant="empty" title="没有符合筛选条件的进展记录。">
                <p>请调整状态、类型或模块筛选条件。</p>
              </StateView>
            ) : (
              uniqueDates.map((day) => {
                const dayEntries = props.entries.filter((entry) => entry.date === day);
                const firstEntry = dayEntries[0];
                return (
                  <GlassCard
                    key={day}
                    id={`progress-day-${day}`}
                    className="progress-day"
                    title={
                      <span className="rwb-progress-day-heading">
                        <time dateTime={day}>{firstEntry?.dateLabel || day}</time>
                        <span className="muted small">{firstEntry?.year || day.slice(0, 4)}</span>
                      </span>
                    }
                  >
                    <div className="rwb-progress-entries">
                      {dayEntries.map((entry) => {
                        const itemHref = sanitizeHref(entry.href);
                        const sourceHref = sanitizeHref(entry.sourceUrl);
                        return (
                          <article
                            key={entry.id}
                            className="progress-entry"
                            id={`progress-item-${entry.id}`}
                          >
                            <div className={`progress-meta progress-${entry.statusOrKind}`}>
                              <Badge tone={statusBadgeTone(entry.statusOrKind)}>
                                {entry.statusOrKindLabel}
                              </Badge>
                            </div>
                            <div className="progress-copy">
                              <h3>
                                {itemHref ? (
                                  <a
                                    data-progress-target={entry.id}
                                    href={itemHref}
                                    onClick={(e) => {
                                      if (props.onSelectTarget) {
                                        e.preventDefault();
                                        props.onSelectTarget(entry.id);
                                      }
                                    }}
                                  >
                                    {entry.title}
                                  </a>
                                ) : (
                                  <span>{entry.title}</span>
                                )}
                              </h3>
                              <p>{entry.summary}</p>
                              <div className="progress-tags">
                                <Badge size="sm">{entry.module}</Badge>
                                {entry.blocked ? (
                                  <Badge size="sm" tone="warning" className="progress-blocked">
                                    存在阻塞
                                  </Badge>
                                ) : null}
                              </div>
                              <details
                                data-disclosure-key={`progress:${entry.id}`}
                                open={Boolean(entry.open)}
                              >
                                <summary>查看详情与依据</summary>
                                <div className="progress-detail">
                                  <dl>
                                    <dt>功能范围</dt>
                                    <dd>{entry.scope}</dd>
                                    <dt>下一步</dt>
                                    <dd>{entry.next}</dd>
                                    <dt>负责人</dt>
                                    <dd>{entry.owner}</dd>
                                    <dt>本版本包含实现</dt>
                                    <dd>{entry.included ? '是' : '否'}</dd>
                                    <dt>适用平台</dt>
                                    <dd>{entry.platformsLabel}</dd>
                                    <dt>启用情况</dt>
                                    <dd>{entry.activationLabel}</dd>
                                    <dt>验证与限制</dt>
                                    <dd>{entry.limitations}</dd>
                                  </dl>
                                  {entry.blocked ? (
                                    <p className="progress-blocked">
                                      阻塞原因：{entry.blocked.reason}
                                      <br />
                                      下一步：{entry.blocked.next}
                                    </p>
                                  ) : null}
                                  <ul className="progress-evidence">
                                    {sourceHref ? (
                                      <li>
                                        <a
                                          href={sourceHref}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                        >
                                          功能来源与目标 ↗
                                        </a>
                                      </li>
                                    ) : null}
                                    {entry.evidence.map((ev, eIdx) => {
                                      const evHref = sanitizeHref(ev.url);
                                      return evHref ? (
                                        <li key={`${entry.id}-ev-${eIdx}`}>
                                          <a
                                            href={evHref}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                          >
                                            {ev.label} ↗
                                          </a>
                                        </li>
                                      ) : null;
                                    })}
                                  </ul>
                                </div>
                              </details>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </GlassCard>
                );
              })
            )}
          </div>

          <aside className="progress-months rwb-progress-months">
            <GlassCard compact title="按月份">
              <details open>
                <summary>月份索引</summary>
                <nav aria-label="按月份">
                  {props.months.map((m) => {
                    const mHref = sanitizeHref(m.href);
                    return mHref ? (
                      <a
                        key={m.month}
                        data-progress-target={m.month}
                        href={mHref}
                        aria-current={m.active ? 'date' : undefined}
                        onClick={(e) => {
                          if (props.onFilterChange) {
                            e.preventDefault();
                            props.onFilterChange({ month: m.month, item: '' });
                          }
                        }}
                      >
                        <span>{m.label}</span>
                        <span>{m.count} 条</span>
                      </a>
                    ) : null;
                  })}
                </nav>
              </details>
              <p className="muted small">
                先看功能变化，
                <br />
                再按需展开细节。
              </p>
            </GlassCard>
          </aside>
        </div>
      )}

      <footer className="progress-footnote">
        <p>
          “已交付”表示已合并并通过必需验收。本版本包含实现、适用平台与启用情况分别说明；其他环境的可用情况未确认。
        </p>
        <p>
          这是一份版本内快照，不实时追踪开发状态。
          {changelogDocHref ? (
            <>
              {' '}
              <a href={changelogDocHref} target="_blank" rel="noopener noreferrer">
                历史文档 ↗
              </a>
            </>
          ) : null}
        </p>
      </footer>
    </section>
  );
}
