import { useLayoutEffect, useRef } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { Field, GlassCard, Select } from './components';
import { ContextPanel, type ContextPanelProps } from './ContextPanel';
import { PrimaryRail, type PrimaryRailProps } from './PrimaryRail';
import { SecondarySidebar, type SecondarySidebarProps } from './SecondarySidebar';
import { AssetWorkspace } from './AssetWorkspace';
import { FinGPTWorkspace } from './FinGPTWorkspace';
import { MarketWorkspace } from './MarketWorkspace';
import { SettingsWorkbench, type SettingsWorkbenchProps } from './SettingsWorkbench';
import type {
  AssetWorkspaceProps,
  FinGPTWorkspaceProps,
  MarketWorkspaceProps,
  WorkspaceNotice,
} from './workspace-types';
import { Topbar, type SearchResultsModel, type TopbarProps } from './Topbar';

type AppearanceField = { name: string; label: string; choices: [string, string][] };

export interface WorkbenchProps {
  className: string;
  topbar: TopbarProps | string;
  rail: PrimaryRailProps;
  sidebar: SecondarySidebarProps | string | null;
  page: string;
  context: ContextPanelProps | string | null;
  backdropOpen?: boolean;
  overlays: string;
  preserveFinGPT: boolean;
  appearance: { picker: string; fields: AppearanceField[] } | null;
  settings?: SettingsWorkbenchProps | null;
  fingpt?: FinGPTWorkspaceProps | null;
  market?: MarketWorkspaceProps | null;
  assets?: AssetWorkspaceProps | null;
  notices?: WorkspaceNotice[];
  noticesHtml?: string;
}

const EMPTY_SEARCH_RESULTS: SearchResultsModel = {
  isClawNative: false,
  pending: false,
  error: '',
  unavailableCount: 0,
  hasMore: false,
  heading: '',
  emptyText: '',
  sessions: [],
  capabilities: [],
};

function normalizeTopbar(topbar: WorkbenchProps['topbar']): TopbarProps {
  if (topbar && typeof topbar === 'object') return topbar;
  return {
    secondaryOpen: false,
    searchOpen: false,
    searchQuery: '',
    breadcrumb: null,
    hasContextControl: false,
    contextOpen: false,
    runtimeStatus: null,
    searchResults: EMPTY_SEARCH_RESULTS,
  };
}

function normalizeSidebar(sidebar: WorkbenchProps['sidebar']): SecondarySidebarProps | null {
  if (!sidebar || typeof sidebar !== 'object') return null;
  return sidebar;
}

function normalizeContext(context: WorkbenchProps['context']): ContextPanelProps | null {
  if (!context || typeof context !== 'object') return null;
  return context;
}

// Legacy modal fragments & appearance picker remain owned by existing callers until M4.
function LegacyMarkup({ markup }: { markup: string }) {
  const start = useRef<HTMLTemplateElement>(null);
  const end = useRef<HTMLTemplateElement>(null);
  useLayoutEffect(() => {
    if (!start.current || !end.current || !markup) return;
    const template = document.createElement('template');
    template.innerHTML = markup;
    const first = start.current;
    const last = end.current;
    first.after(template.content);
    return () => {
      const range = document.createRange();
      range.setStartAfter(first);
      range.setEndBefore(last);
      range.deleteContents();
    };
  }, [markup]);
  return <><template ref={start} /><template ref={end} /></>;
}

function AppearanceSettings({ picker, fields }: NonNullable<WorkbenchProps['appearance']>) {
  return (
    <GlassCard title="外观" className="settings-card appearance-settings">
      <p className="muted">偏好仅保存在此浏览器。</p>
      <LegacyMarkup markup={picker} />
      <div className="appearance-preferences">
        {fields.map(({ name, label, choices }) => (
          <Field key={name} id={`appearance-${name}`} label={label}>
            {attributes => (
              <Select {...attributes} data-appearance-option={name}>
                {choices.map(([value, title]) => <option key={value} value={value}>{title}</option>)}
              </Select>
            )}
          </Field>
        ))}
      </div>
    </GlassCard>
  );
}

function Workbench({
  className,
  topbar,
  rail,
  sidebar,
  page,
  context,
  backdropOpen = false,
  overlays,
  preserveFinGPT,
  appearance,
  settings = null,
  fingpt = null,
  market = null,
  assets = null,
  notices = [],
  noticesHtml = '',
}: WorkbenchProps) {
  const content = useRef<HTMLDivElement>(null);
  const lastPainted = useRef<{ node: HTMLDivElement; page: string } | null>(null);
  // The detached host lets React own the settings card when legacy markup mounts it.
  const appearanceHost = useRef<HTMLElement | null>(null);
  if (!appearanceHost.current) {
    appearanceHost.current = document.createElement('div');
    appearanceHost.current.className = 'workbench-appearance';
  }
  const settingsHost = appearanceHost.current;
  const reactFinGPT = Boolean(fingpt && !preserveFinGPT);
  const reactManaged = Boolean(settings || reactFinGPT || market || assets);

  useLayoutEffect(() => {
    if (reactManaged) {
      lastPainted.current = null;
      return;
    }
    const node = content.current;
    if (!node || (preserveFinGPT && node.querySelector('.fingpt-native-frame'))) return;
    if (lastPainted.current?.node !== node || lastPainted.current.page !== page) {
      node.innerHTML = page;
      lastPainted.current = { node, page };
    }
    if (appearance) node.querySelector('[data-workbench-appearance]')?.replaceWith(settingsHost);
  }, [page, preserveFinGPT, appearance, settingsHost, reactManaged]);

  const topbarProps = normalizeTopbar(topbar);
  const sidebarProps = normalizeSidebar(sidebar);
  const contextProps = normalizeContext(context);

  return (
    <>
      <div className={className} data-shell-marker="rwb-shell-ready">
        <Topbar {...topbarProps} />
        <div className="navigation-column">
          <PrimaryRail {...rail} />
          {sidebarProps ? <SecondarySidebar {...sidebarProps} /> : null}
        </div>
        <main id="main" tabIndex={-1}>
          {settings ? (
            <div className="page-content" key="rwb-settings-page">
              {noticesHtml ? <LegacyMarkup markup={noticesHtml} /> : null}
              <SettingsWorkbench {...settings} />
            </div>
          ) : reactFinGPT && fingpt ? (
            <div className="page-content" key="rwb-fingpt-page">
              <FinGPTWorkspace {...fingpt} notices={[...notices, ...(fingpt.notices || [])]} />
            </div>
          ) : market ? (
            <div className="page-content" key="rwb-market-page">
              <MarketWorkspace {...market} notices={[...notices, ...(market.notices || [])]} />
            </div>
          ) : assets ? (
            <div className="page-content" key="rwb-asset-page">
              <AssetWorkspace {...assets} notices={[...notices, ...(assets.notices || [])]} />
            </div>
          ) : (
            <div className="page-content" ref={content} key="rwb-legacy-page" />
          )}
        </main>
        {contextProps ? <ContextPanel {...contextProps} /> : null}
      </div>
      {backdropOpen ? (
        <button
          type="button"
          className="mobile-backdrop"
          data-close-drawers=""
          aria-label="关闭面板"
        />
      ) : null}
      {overlays ? <LegacyMarkup markup={overlays} /> : null}
      {!settings && appearance && createPortal(<AppearanceSettings {...appearance} />, settingsHost)}
    </>
  );
}

export function createWorkbench(element: HTMLElement) {
  const root = createRoot(element);
  let lastProps: WorkbenchProps | null = null;
  return {
    paint(props: WorkbenchProps) {
      lastProps = props;
      // The app restores scroll, focus and module mounts immediately after paint.
      flushSync(() => root.render(<Workbench {...props} />));
    },
    paintTopbar(topbar: TopbarProps) {
      if (!lastProps) return;
      lastProps = { ...lastProps, topbar };
      flushSync(() => root.render(<Workbench {...lastProps!} />));
    },
  };
}
