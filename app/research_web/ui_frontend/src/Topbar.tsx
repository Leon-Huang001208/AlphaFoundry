import { useLayoutEffect, useRef } from 'react';
import { Badge, Button } from './components';
import { ShellIcon } from './icons';

export interface SearchSessionResult {
  id: string;
  title: string;
  href: string;
  pageLabel: string;
  snippet?: string;
}

export type SearchCapabilityAttr =
  | 'data-tool-detail'
  | 'data-data-capability-detail'
  | 'data-report-workflow-detail'
  | 'data-skill-detail'
  | 'data-skill-shortcut';

export interface SearchCapabilityResult {
  kind: 'skill' | 'tool' | 'data' | 'report-workflow';
  id: string;
  name: string;
  description: string;
  detailAttr: SearchCapabilityAttr;
}

export interface SearchResultsModel {
  isClawNative: boolean;
  pending: boolean;
  error: string;
  unavailableCount: number;
  hasMore: boolean;
  heading: string;
  emptyText: string;
  sessions: SearchSessionResult[];
  capabilities: SearchCapabilityResult[];
}

export interface TopbarProps {
  secondaryOpen: boolean;
  searchOpen: boolean;
  searchQuery: string;
  breadcrumb?: { moduleLabel: string; sectionLabel?: string } | null;
  hasContextControl?: boolean;
  hasSidebarControl?: boolean;
  contextOpen?: boolean;
  runtimeStatus: { label: string; tone: 'warning' | 'danger'; title: string } | null;
  searchResults: SearchResultsModel;
}

export function Topbar({
  secondaryOpen,
  searchOpen,
  searchQuery,
  breadcrumb = null,
  hasContextControl = false,
  hasSidebarControl = true,
  contextOpen = false,
  runtimeStatus,
  searchResults,
}: TopbarProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    if (searchQuery === '' && input.value !== '') {
      input.value = '';
    } else if (document.activeElement !== input && input.value !== searchQuery) {
      input.value = searchQuery;
    }
  }, [searchQuery, searchOpen]);

  const searchLabel = searchResults.isClawNative
    ? '搜索Claw会话标题、正文和能力'
    : '搜索会话标题和能力名称或简介';
  const searchPlaceholder = searchResults.isClawNative
    ? '搜索Claw标题、正文或能力…'
    : '搜索会话标题、能力名称或简介…';
  const hasAnyResults = searchResults.sessions.length > 0 || searchResults.capabilities.length > 0;
  const searchExpanded = Boolean(searchQuery.trim() || searchResults.isClawNative);

  return (
    <header className={`topbar rwb-topbar ${searchOpen ? 'search-open' : ''}`.trim()}>
      {hasSidebarControl ? (
        <>
          <button
            type="button"
            className="icon-button sidebar-reopen"
            data-toggle-sidebar=""
            aria-label="展开二级导航"
            aria-controls="module-secondary-navigation"
            aria-expanded="false"
          >
            <ShellIcon name="sidebar" />
          </button>
          <button
            type="button"
            className="icon-button menu-toggle"
            data-toggle-sidebar=""
            aria-label="打开二级导航"
            aria-controls="module-secondary-navigation"
            aria-expanded={secondaryOpen}
          >
            <ShellIcon name="sidebar" />
          </button>
        </>
      ) : null}

      {breadcrumb?.moduleLabel ? (
        <nav className="topbar-breadcrumb" aria-label="当前位置">
          <Badge tone="neutral" size="sm" className="topbar-crumb-module">
            {breadcrumb.moduleLabel}
          </Badge>
          {breadcrumb.sectionLabel ? (
            <>
              <span className="topbar-crumb-sep" aria-hidden="true">/</span>
              <span className="topbar-crumb-section">{breadcrumb.sectionLabel}</span>
            </>
          ) : null}
        </nav>
      ) : null}

      <div
        className="search-popover"
        role="dialog"
        aria-label="搜索会话与能力"
        hidden={!searchOpen}
      >
        <button
          type="button"
          className="icon-button search-close"
          data-close-search=""
          aria-label="关闭搜索"
        >
          <ShellIcon name="close" />
        </button>
        <div className="global-search">
          <label className="sr-only" htmlFor="global-search">{searchLabel}</label>
          <ShellIcon name="search" />
          <input
            ref={inputRef}
            id="global-search"
            data-global-search=""
            type="search"
            defaultValue={searchQuery}
            placeholder={searchPlaceholder}
            maxLength={searchResults.isClawNative ? 500 : undefined}
            autoComplete="off"
            role="combobox"
            aria-expanded={searchExpanded}
            aria-controls="global-search-results"
          />
          <div
            className="global-results"
            id="global-search-results"
            role="listbox"
            aria-label="搜索结果"
          >
            {searchResults.heading ? (
              <p className="small muted">{searchResults.heading}</p>
            ) : null}
            {searchResults.pending ? (
              <p className="small muted" role="status">正在搜索 Claw 正文…</p>
            ) : null}
            {searchResults.error ? (
              <p className="small muted" role="status">
                {searchResults.error}{' '}
                <button type="button" className="text-button" data-retry-native-search="">
                  重试正文搜索
                </button>
              </p>
            ) : null}
            {!searchResults.pending && searchResults.unavailableCount > 0 ? (
              <p className="small muted" role="status">
                部分历史未搜索：{searchResults.unavailableCount} 个会话格式暂不支持或原生不可见；当前结果不代表全部历史。
              </p>
            ) : null}
            {searchResults.hasMore ? (
              <p className="small muted">结果可能不完整，请缩小关键词。</p>
            ) : null}
            {!hasAnyResults && searchResults.emptyText && !searchResults.pending && !searchResults.error ? (
              <p className="muted small">{searchResults.emptyText}</p>
            ) : null}
            {searchResults.sessions.map((session) => (
              <a
                key={`session:${session.id}`}
                role="option"
                href={session.href}
                data-global-result="session"
                data-global-result-key={`session:${session.id}`}
                data-session-id={session.id}
              >
                <strong>{session.title}</strong>
                <span>会话 · {session.pageLabel}</span>
                {session.snippet ? (
                  <span className="native-search-snippet">{session.snippet}</span>
                ) : null}
              </a>
            ))}
            {searchResults.capabilities.map((cap) => {
              const attrProps = { [cap.detailAttr]: cap.id };
              return (
                <button
                  key={`${cap.kind}:${cap.id}`}
                  type="button"
                  role="option"
                  data-global-result={cap.kind}
                  data-global-result-key={`${cap.kind}:${cap.id}`}
                  {...attrProps}
                >
                  <strong>{cap.name}</strong>
                  <span>{cap.description}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {(hasContextControl || runtimeStatus) ? (
        <div className="topbar-right">
          {hasContextControl ? (
            <Button
              size="sm"
              variant="ghost"
              className="topbar-context-button"
              data-toggle-context=""
              aria-expanded={Boolean(contextOpen)}
            >
              <ShellIcon name="panel" />
              <span>研究空间</span>
            </Button>
          ) : null}
          {runtimeStatus ? (
            <a
              href="#/settings/model"
              className={`runtime-status ${runtimeStatus.tone}`}
              title={runtimeStatus.title}
            >
              <span className="tiny-dot" aria-hidden="true" />
              {runtimeStatus.label}
            </a>
          ) : null}
        </div>
      ) : null}
    </header>
  );
}
