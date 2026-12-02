import { useLayoutEffect, useRef } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { Field, GlassCard, Select } from './components';

type Link = { href: string; title: string; glyph: string; active: boolean };
type Rail = {
  page: string;
  links: Link[];
  accountTrigger: string;
  progressIcon: string;
  searchIcon: string;
  settingsIcon: string;
};
type AppearanceField = { name: string; label: string; choices: [string, string][] };
type WorkbenchProps = {
  className: string;
  topbar: string;
  rail: Rail;
  sidebar: string;
  page: string;
  context: string;
  overlays: string;
  preserveFinGPT: boolean;
  appearance: { picker: string; fields: AppearanceField[] } | null;
};

// These fragments are produced by the existing escaped rendering functions. Keep
// their direct-parent relationships and let the existing delegated handlers own them.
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

function RailLink({ href, title, glyph, active, extra = '' }: Link & { extra?: string }) {
  return (
    <a href={href} className={`rail-link ${extra} ${active ? 'active' : ''}`.trim()}
      title={title} aria-current={active ? 'page' : undefined}>
      <span className="rail-icon" aria-hidden="true" dangerouslySetInnerHTML={{ __html: glyph }} />
      <span className="rail-label">{title}</span>
    </a>
  );
}

function PrimaryRail({ page, links, accountTrigger, progressIcon, searchIcon, settingsIcon }: Rail) {
  return (
    <nav className="primary-rail" aria-label="产品主导航">
      <a className="rail-brand" href="#/market" aria-label="Research Workbench 首页">
        <span className="brand-mark" aria-hidden="true">
          <img src="/static/assets/brand/brand-mark.png" alt="" width={108} height={120} />
        </span>
        <span className="brand-name">Research Workbench</span>
      </a>
      <button type="button" className="icon-button rail-mobile-close" data-toggle-sidebar="" aria-label="关闭导航">×</button>
      <button type="button" className="search-trigger" data-toggle-search="" aria-label="搜索会话与能力">
        <LegacyMarkup markup={searchIcon} />
        <span>搜索</span>
      </button>
      <div className="primary-nav">
        {links.map(link => <RailLink key={link.href} {...link} />)}
      </div>
      <div className="navigation-footer">
        <RailLink href="#/progress" extra="rail-progress" title="研发进展" glyph={progressIcon} active={page === 'progress'} />
        {accountTrigger ? <LegacyMarkup markup={accountTrigger} /> : (
          <RailLink href="#/settings/general" extra="rail-settings" title="设置" glyph={settingsIcon} active={page === 'settings'} />
        )}
      </div>
    </nav>
  );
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

function Workbench({ className, topbar, rail, sidebar, page, context, overlays, preserveFinGPT, appearance }: WorkbenchProps) {
  const content = useRef<HTMLDivElement>(null);
  const lastPainted = useRef<{ node: HTMLDivElement; page: string } | null>(null);
  // The detached host lets React own the settings card while the existing settings
  // router continues to place it among the backend-backed sections.
  const appearanceHost = useRef<HTMLElement | null>(null);
  if (!appearanceHost.current) {
    appearanceHost.current = document.createElement('div');
    appearanceHost.current.className = 'workbench-appearance';
  }
  const settings = appearanceHost.current;
  useLayoutEffect(() => {
    const node = content.current;
    if (!node || (preserveFinGPT && node.querySelector('.fingpt-native-frame'))) return;
    if (lastPainted.current?.node !== node || lastPainted.current.page !== page) {
      node.innerHTML = page;
      lastPainted.current = { node, page };
    }
    if (appearance) node.querySelector('[data-workbench-appearance]')?.replaceWith(settings);
  }, [page, preserveFinGPT, appearance, settings]);

  return (
    <>
      <div className={className} data-shell-marker="rwb-shell-ready">
        <LegacyMarkup markup={topbar} />
        <div className="navigation-column">
          <PrimaryRail {...rail} />
          <LegacyMarkup markup={sidebar} />
        </div>
        <main id="main" tabIndex={-1}>
          <div className="page-content" ref={content} />
        </main>
        <LegacyMarkup markup={context} />
      </div>
      <LegacyMarkup markup={overlays} />
      {appearance && createPortal(<AppearanceSettings {...appearance} />, settings)}
    </>
  );
}

export function createWorkbench(element: HTMLElement) {
  const root = createRoot(element);
  return {
    paint(props: WorkbenchProps) {
      // The app restores scroll, focus and module mounts immediately after paint.
      flushSync(() => root.render(<Workbench {...props} />));
    },
  };
}
