import { hasShellIcon, ShellIcon } from './icons';

export interface RailLinkItem {
  href: string;
  title: string;
  glyph?: string;
  glyphName?: string;
  active: boolean;
}

export interface RailAccountSummary {
  username?: string;
  role?: string;
  primary?: boolean;
  mcp_readonly_enabled?: boolean;
}

export interface PrimaryRailProps {
  page: string;
  links: RailLinkItem[];
  account?: RailAccountSummary | null;
}

function RailLink({
  href,
  title,
  glyphName,
  glyph,
  active,
  extra = '',
}: RailLinkItem & { extra?: string }) {
  const iconName = glyphName && hasShellIcon(glyphName)
    ? glyphName
    : glyph && hasShellIcon(glyph)
      ? glyph
      : 'document';
  return (
    <a
      href={href}
      className={`rail-link ${extra} ${active ? 'active' : ''}`.trim()}
      title={title}
      aria-current={active ? 'page' : undefined}
    >
      <span className="rail-icon" aria-hidden="true">
        <ShellIcon name={iconName} />
      </span>
      <span className="rail-label">{title}</span>
    </a>
  );
}

export function PrimaryRail({ page, links, account = null }: PrimaryRailProps) {
  const avatarChar = account
    ? Array.from(String(account.username || '账号').trim())[0]?.toLocaleUpperCase() || '账'
    : '';
  return (
    <nav className="primary-rail" aria-label="产品主导航">
      <a className="rail-brand" href="#/market" aria-label="Research Workbench 首页">
        <span className="brand-mark" aria-hidden="true">
          <img src="/static/assets/brand/brand-mark.png" alt="" width={108} height={120} />
        </span>
        <span className="brand-name">Research Workbench</span>
      </a>
      <button
        type="button"
        className="icon-button rail-mobile-close"
        data-toggle-sidebar=""
        aria-label="关闭导航"
      >
        ×
      </button>
      <button
        type="button"
        className="search-trigger"
        data-toggle-search=""
        aria-label="搜索会话与能力"
      >
        <ShellIcon name="search" />
        <span>搜索</span>
      </button>
      <div className="primary-nav">
        {links.map((link) => (
          <RailLink key={link.href} {...link} />
        ))}
      </div>
      <div className="navigation-footer">
        <RailLink
          href="#/progress"
          extra="rail-progress"
          title="研发进展"
          glyphName="milestones"
          active={page === 'progress'}
        />
        {account ? (
          <button
            type="button"
            id="account-menu-trigger"
            className="account-trigger"
            data-account-trigger=""
            aria-label={`${account.username || '我的账号'}的账号菜单`}
            title="我的账号"
            aria-haspopup="menu"
            aria-expanded="false"
            aria-controls="account-menu"
          >
            <span className="account-avatar" aria-hidden="true">
              {avatarChar}
            </span>
          </button>
        ) : (
          <RailLink
            href="#/settings/general"
            extra="rail-settings"
            title="设置"
            glyphName="settings"
            active={page === 'settings'}
          />
        )}
      </div>
    </nav>
  );
}
