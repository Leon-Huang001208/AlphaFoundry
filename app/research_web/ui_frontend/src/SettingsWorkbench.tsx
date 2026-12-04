import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import {
  Badge,
  Button,
  Field,
  GlassCard,
  GlassSurface,
  SecretInput,
  SegmentedControl,
  Select,
  StateView,
  StatusBanner,
  ToggleSwitch,
} from './components';
import { hasShellIcon, ShellIcon } from './icons';
import './styles/t3-style-settings.css';

export type SettingsSectionId =
  | 'general'
  | 'users'
  | 'model'
  | 'data'
  | 'local'
  | 'channels'
  | 'hot'
  | 'docs';

export interface SettingsSectionMeta {
  id: SettingsSectionId;
  label: string;
  group?: string;
  icon?: string;
  eyebrow: string;
  description: string;
  adminOnly?: boolean;
  refreshable?: boolean;
}

export interface AppearanceChoice {
  name: 'glass' | 'motion' | 'density';
  label: string;
  choices: ReadonlyArray<readonly [string, string]>;
}

export interface DiscoveryTrackingUser {
  id: string;
  username: string;
  role?: string;
}

export interface DiscoveryTrackingDiagnostic {
  status: string;
  mode: 'loading' | 'standalone' | 'multiuser' | 'restricted' | 'error';
  httpStatus?: number | null;
  detail?: string;
  paused?: boolean;
  checkedAt?: string;
  controlPending?: boolean;
  controlError?: string;
  controlMessage?: string;
  users?: DiscoveryTrackingUser[];
}

export interface AppearanceSyncState {
  status: 'local' | 'saving' | 'synced';
  message?: string;
}

export interface DeliveryChannelActionResult {
  ok: boolean;
  error?: string;
  status?: number | null;
  code?: string;
  data?: {
    ok?: boolean;
    channel_id?: string;
    kind?: string;
    status?: string;
    delivered_at?: string;
    latency_ms?: number;
  };
}

export interface DeliveryChannelItem {
  id: string;
  name: string;
  kind: 'webhook' | 'smtp' | 'feishu' | 'wecom' | 'dingtalk';
  enabled: boolean;
  configured?: boolean;
}

export interface DeliveryChannelSavePayload {
  id?: string;
  name: string;
  kind: 'webhook' | 'smtp' | 'feishu' | 'wecom' | 'dingtalk';
  enabled: boolean;
  endpoint?: string;
  smtp_host?: string;
  smtp_port?: number;
  smtp_username?: string | null;
  sender?: string;
  recipients?: string[];
  secret?: string;
}

export interface ChartChipSettings {
  algorithm: 'triangle' | 'uniform';
  decay: number;
  peakUpperPct: number;
  peakLowerPct: number;
  showPeak: boolean;
  ageShort: number;
  ageMiddle: number;
  ageLong: number;
  visibleAges: string[];
  overlayEnabled: boolean;
  overlayDays: number;
}

export interface ChartPreferencesData {
  panels: string[];
  favorites: string[];
  indicator_settings: Record<string, Record<string, number>>;
  chip_settings: ChartChipSettings;
  revision?: number;
}

export interface TabbitInstanceInfo {
  id: string;
  name?: string;
  online?: boolean;
}

export interface TabbitStatusData {
  status?: string;
  plugin_version?: string;
  browser_version?: string;
  online_instances?: number;
  selected_instance?: string | null;
  instance_id?: string | null;
  browser_enabled?: boolean;
  web_fetch_enabled?: boolean;
  restart_required?: boolean;
  saved_config?: { browser_enabled?: boolean; web_fetch_enabled?: boolean; instance_id?: string | null };
  applied_config?: { browser_enabled?: boolean; web_fetch_enabled?: boolean; instance_id?: string | null };
  instances?: TabbitInstanceInfo[];
}

export interface RuntimeDiagnosticData {
  connected?: boolean;
  version?: string;
  execution_engine?: string;
  execution_mode?: string;
  owned_runtime?: boolean;
  provider?: string;
  model?: string;
  credential_configured?: boolean;
  credential_storage?: string;
  configuration_saved?: boolean;
  configuration_uncertain?: boolean;
  runtime_applied?: boolean;
  last_model_test?: { status?: string; code?: string } | null;
  web_access?: boolean | { enabled?: boolean; mode?: string } | null;
  research_bot?: { configuration?: string; status?: string } | null;
  message?: string;
}

export interface SettingsWorkbenchProps {
  section: SettingsSectionId;
  sections: SettingsSectionMeta[];
  account: { username?: string; role?: string; primary?: boolean; mcp_readonly_enabled?: boolean } | null;
  busy: boolean;
  appearanceFields: AppearanceChoice[];
  appearanceSync?: AppearanceSyncState;
  onUpdateAppearance?: (payload: Record<string, unknown>) => Promise<{ ok: boolean; error?: string }> | void;
  runtime: RuntimeDiagnosticData | null;
  runtimeLabel: string;
  runtimeError?: string;
  runtimeErrorCode?: string;
  runtimeErrorStatus?: number | null;
  runtimeRefreshedAt?: string;
  runtimeRefreshPending?: boolean;
  runtimeRefreshError?: string;
  runtimeRefreshErrorCode?: string;
  runtimeRefreshErrorStatus?: number | null;
  onRefreshRuntime?: () => void;
  tabbit: TabbitStatusData | null;
  tabbitError?: string;
  tabbitErrorCode?: string;
  tabbitErrorStatus?: number | null;
  localCategory: string;
  connectionsHtml: string;
  localIntegrationsHtml: string;
  hotHtml: string;
  discoveryTracking: DiscoveryTrackingDiagnostic;
  onRefreshDiscoveryTracking?: () => void;
  onControlDiscoveryTracking?: (payload: {
    action: 'refresh_status' | 'pause' | 'resume';
    targetUserId?: string;
  }) => Promise<void> | void;
  deliveryChannels: {
    items: DeliveryChannelItem[];
    loading: boolean;
    saving: boolean;
    error: string;
    errorStatus?: number | null;
    errorCode?: string;
  };
  onSaveDeliveryChannel?: (payload: DeliveryChannelSavePayload) => Promise<{ ok: boolean; error?: string }>;
  onDeleteDeliveryChannel?: (channelId: string) => Promise<DeliveryChannelActionResult>;
  onTestDeliveryChannel?: (channelId: string) => Promise<DeliveryChannelActionResult>;
  chartPreferences: {
    data: ChartPreferencesData | null;
    loading: boolean;
    saving: boolean;
    error: string;
  };
  onSaveChartPreferences?: (payload: ChartPreferencesData) => Promise<{ ok: boolean; error?: string }>;
}

const THEME_OPTIONS: ReadonlyArray<readonly [string, string]> = [
  ['system', '跟随系统'],
  ['light', '浅色'],
  ['dark', '深色'],
];

const FONT_SCALE_OPTIONS = [
  { value: 'compact', label: '紧凑' },
  { value: 'default', label: '标准' },
  { value: 'large', label: '大号' },
] as const;

const RAIL_MODE_OPTIONS = [
  { value: 'standard', label: '标准导航栏' },
  { value: 'compact', label: '紧凑导航栏' },
] as const;

const CHANNEL_KIND_OPTIONS: ReadonlyArray<readonly [DeliveryChannelItem['kind'], string]> = [
  ['webhook', '签名 Webhook'],
  ['smtp', 'SMTP 邮件'],
  ['feishu', '飞书机器人'],
  ['wecom', '企业微信机器人'],
  ['dingtalk', '钉钉机器人'],
];

const INDICATOR_DEFS: ReadonlyArray<{
  id: string;
  name: string;
  fields: ReadonlyArray<{ key: string; label: string; min: number; max: number; step: number; integer: boolean; def: number }>;
}> = [
  { id: 'volume', name: '成交量', fields: [{ key: 'short', label: '短期', min: 1, max: 250, step: 1, integer: true, def: 5 }, { key: 'long', label: '长期', min: 1, max: 250, step: 1, integer: true, def: 10 }] },
  { id: 'macd', name: 'MACD', fields: [{ key: 'fast', label: '快线', min: 1, max: 250, step: 1, integer: true, def: 12 }, { key: 'slow', label: '慢线', min: 2, max: 250, step: 1, integer: true, def: 26 }, { key: 'signal', label: '信号线', min: 1, max: 250, step: 1, integer: true, def: 9 }] },
  { id: 'kdj', name: 'KDJ', fields: [{ key: 'period', label: '周期', min: 1, max: 250, step: 1, integer: true, def: 9 }, { key: 'k', label: 'K', min: 1, max: 250, step: 1, integer: true, def: 3 }, { key: 'd', label: 'D', min: 1, max: 250, step: 1, integer: true, def: 3 }] },
  { id: 'rsi', name: 'RSI', fields: [{ key: 'period', label: '周期', min: 1, max: 250, step: 1, integer: true, def: 14 }] },
  { id: 'boll', name: 'BOLL', fields: [{ key: 'period', label: '周期', min: 2, max: 250, step: 1, integer: true, def: 20 }, { key: 'deviation', label: '倍数', min: 0.1, max: 10, step: 0.1, integer: false, def: 2 }] },
  { id: 'wr', name: 'W&R', fields: [{ key: 'long', label: '长期', min: 2, max: 250, step: 1, integer: true, def: 10 }, { key: 'short', label: '短期', min: 1, max: 249, step: 1, integer: true, def: 6 }] },
  { id: 'sar', name: 'SAR', fields: [{ key: 'step', label: '步长', min: 0.001, max: 1, step: 0.001, integer: false, def: 0.02 }, { key: 'maximum', label: '极值', min: 0.001, max: 1, step: 0.001, integer: false, def: 0.2 }] },
  { id: 'dmi', name: 'DMI', fields: [{ key: 'period', label: '周期', min: 2, max: 250, step: 1, integer: true, def: 14 }, { key: 'adx', label: 'ADX', min: 1, max: 250, step: 1, integer: true, def: 6 }] },
  { id: 'cci', name: 'CCI', fields: [{ key: 'period', label: '周期', min: 2, max: 250, step: 1, integer: true, def: 14 }] },
  { id: 'bias', name: 'BIAS', fields: [{ key: 'short', label: '短', min: 1, max: 248, step: 1, integer: true, def: 6 }, { key: 'middle', label: '中', min: 2, max: 249, step: 1, integer: true, def: 12 }, { key: 'long', label: '长', min: 3, max: 250, step: 1, integer: true, def: 24 }] },
  { id: 'roc', name: 'ROC', fields: [{ key: 'period', label: '周期', min: 1, max: 250, step: 1, integer: true, def: 12 }, { key: 'average', label: '均线', min: 1, max: 250, step: 1, integer: true, def: 6 }] },
  { id: 'obv', name: 'OBV', fields: [{ key: 'average', label: '均线', min: 1, max: 250, step: 1, integer: true, def: 30 }] },
  { id: 'vr', name: 'VR', fields: [{ key: 'period', label: '周期', min: 1, max: 250, step: 1, integer: true, def: 26 }, { key: 'average', label: '均线', min: 1, max: 250, step: 1, integer: true, def: 6 }] },
  { id: 'emv', name: 'EMV', fields: [{ key: 'period', label: '周期', min: 1, max: 250, step: 1, integer: true, def: 14 }, { key: 'average', label: '均线', min: 1, max: 250, step: 1, integer: true, def: 9 }] },
  { id: 'atr', name: 'ATR', fields: [{ key: 'period', label: '周期', min: 1, max: 250, step: 1, integer: true, def: 14 }] },
];

const DEFAULT_PANELS = ['volume'];
const DEFAULT_FAVORITES = ['volume', 'macd', 'kdj', 'rsi', 'boll', 'wr', 'sar'];

const DEFAULT_CHIP_SETTINGS: ChartChipSettings = {
  algorithm: 'triangle',
  decay: 1,
  peakUpperPct: 10,
  peakLowerPct: 10,
  showPeak: true,
  ageShort: 2,
  ageMiddle: 10,
  ageLong: 100,
  visibleAges: ['long', 'middle', 'short', 'ultra'],
  overlayEnabled: false,
  overlayDays: 100,
};

const CHIP_AGE_LABELS: ReadonlyArray<readonly [string, string]> = [
  ['long', '长线筹码'],
  ['middle', '中线筹码'],
  ['short', '短线筹码'],
  ['ultra', '超短筹码'],
];

function defaultIndicatorSettingsMap(): Record<string, Record<string, number>> {
  const result: Record<string, Record<string, number>> = {};
  for (const def of INDICATOR_DEFS) {
    const entry: Record<string, number> = {};
    for (const field of def.fields) entry[field.key] = field.def;
    result[def.id] = entry;
  }
  return result;
}

function normalizeChartPreferencesDraft(input: ChartPreferencesData | null): ChartPreferencesData {
  const defaults = defaultIndicatorSettingsMap();
  const rawIndicators = input?.indicator_settings || {};
  const indicator_settings: Record<string, Record<string, number>> = {};
  for (const def of INDICATOR_DEFS) {
    indicator_settings[def.id] = { ...defaults[def.id], ...(rawIndicators[def.id] || {}) };
  }
  const chip = input?.chip_settings || DEFAULT_CHIP_SETTINGS;
  return {
    panels: Array.isArray(input?.panels) ? [...input.panels] : [...DEFAULT_PANELS],
    favorites: Array.isArray(input?.favorites) ? [...input.favorites] : [...DEFAULT_FAVORITES],
    indicator_settings,
    chip_settings: {
      ...DEFAULT_CHIP_SETTINGS,
      ...chip,
      visibleAges: Array.isArray(chip.visibleAges) ? [...chip.visibleAges] : [...DEFAULT_CHIP_SETTINGS.visibleAges],
    },
  };
}

interface AppearanceApiShape {
  controller?: { preference?: string; resolved?: string; setPreference?: (v: string) => string };
  appearance?: {
    get?: (k: string) => string;
    set?: (k: string, v: string) => string;
    reset?: () => Record<string, string>;
    snapshot?: () => Record<string, string>;
  };
  resetDefaults?: () => void;
}

function readAppearanceState() {
  const api = (globalThis as { __RWB_APPEARANCE__?: AppearanceApiShape }).__RWB_APPEARANCE__;
  const ds = typeof document !== 'undefined' ? document.documentElement?.dataset : undefined;
  const snap = api?.appearance?.snapshot?.() || {};
  return {
    themePreference: api?.controller?.preference || ds?.themePreference || 'system',
    glass: snap.glass || ds?.glass || 'frosted',
    motion: snap.motion || ds?.motion || 'system',
    density: snap.density || ds?.density || 'comfortable',
    contrast: snap.contrast || ds?.contrast || 'standard',
    fontScale: snap.fontScale || ds?.fontScale || 'default',
    railMode: snap.railMode || ds?.railMode || 'standard',
  };
}

function ReplaceWithIslandHost({
  attrName,
  tag = 'div',
  loadingText = '',
}: {
  attrName: string;
  tag?: 'div' | 'section';
  loadingText?: string;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    if (host.children.length === 0) {
      const marker = document.createElement(tag);
      marker.setAttribute(attrName, '');
      if (loadingText) {
        const p = document.createElement('p');
        p.className = 'muted';
        p.setAttribute('role', 'status');
        p.textContent = loadingText;
        marker.appendChild(p);
      }
      host.appendChild(marker);
    }
  }, [attrName, tag, loadingText]);
  return <div ref={hostRef} className="rwb-island-host" />;
}

function HtmlIslandHost({ html, className = 'rwb-html-island' }: { html: string; className?: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const lastHtml = useRef<string>('');
  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    if (lastHtml.current !== html || host.children.length === 0) {
      host.innerHTML = html;
      lastHtml.current = html;
    }
  }, [html]);
  return <div ref={hostRef} className={className} />;
}

function GeneralSettingsTab({
  account,
  appearanceFields,
  appearanceSync,
  onUpdateAppearance,
  discoveryTracking,
  onRefreshDiscoveryTracking,
  onControlDiscoveryTracking,
  runtime,
  runtimeRefreshedAt,
  runtimeRefreshPending,
  runtimeRefreshError,
  runtimeRefreshErrorCode,
  runtimeRefreshErrorStatus,
  onRefreshRuntime,
}: {
  account: SettingsWorkbenchProps['account'];
  appearanceFields: AppearanceChoice[];
  appearanceSync?: AppearanceSyncState;
  onUpdateAppearance?: SettingsWorkbenchProps['onUpdateAppearance'];
  discoveryTracking: DiscoveryTrackingDiagnostic;
  onRefreshDiscoveryTracking?: () => void;
  onControlDiscoveryTracking?: SettingsWorkbenchProps['onControlDiscoveryTracking'];
  runtime: RuntimeDiagnosticData | null;
  runtimeRefreshedAt?: string;
  runtimeRefreshPending?: boolean;
  runtimeRefreshError?: string;
  runtimeRefreshErrorCode?: string;
  runtimeRefreshErrorStatus?: number | null;
  onRefreshRuntime?: () => void;
}) {
  const [appearance, setAppearance] = useState(readAppearanceState);
  const [resetMessage, setResetMessage] = useState('');
  const [selectedTargetUserId, setSelectedTargetUserId] = useState('');

  useEffect(() => {
    const sync = () => setAppearance(readAppearanceState());
    sync();
    window.addEventListener('rwb-appearance-change', sync);
    return () => window.removeEventListener('rwb-appearance-change', sync);
  }, []);

  const api = (globalThis as { __RWB_APPEARANCE__?: AppearanceApiShape }).__RWB_APPEARANCE__;

  const updateTheme = (value: string) => {
    setResetMessage('');
    api?.controller?.setPreference?.(value);
    setAppearance(readAppearanceState());
    void onUpdateAppearance?.({ themePreference: value });
  };

  const updateDimension = (name: string, value: string) => {
    setResetMessage('');
    api?.appearance?.set?.(name, value);
    setAppearance(readAppearanceState());
    void onUpdateAppearance?.({ [name]: value });
  };

  const handleReset = () => {
    if (api?.resetDefaults) {
      api.resetDefaults();
    } else {
      api?.controller?.setPreference?.('system');
      api?.appearance?.reset?.();
    }
    setAppearance(readAppearanceState());
    setResetMessage('已恢复默认外观设置（跟随系统主题与标准磨砂参数）。');
    void onUpdateAppearance?.({ reset: true });
  };

  const syncTone =
    appearanceSync?.status === 'synced'
      ? 'success'
      : appearanceSync?.status === 'saving'
        ? 'info'
        : 'neutral';
  const syncLabel =
    appearanceSync?.message ||
    (appearanceSync?.status === 'synced'
      ? '已同步当前账号外观偏好'
      : appearanceSync?.status === 'saving'
        ? '正在同步外观偏好…'
        : '当前仅保存在本机');

  const discoveryTone =
    discoveryTracking.mode === 'multiuser'
      ? 'success'
      : discoveryTracking.mode === 'restricted' || discoveryTracking.mode === 'error'
        ? 'warning'
        : 'neutral';
  const discoveryBadge =
    discoveryTracking.mode === 'loading'
      ? '检测中'
      : discoveryTracking.mode === 'standalone'
        ? '单机运行模式'
        : discoveryTracking.mode === 'multiuser'
          ? discoveryTracking.status === 'resident_owned'
            ? '主实例托管'
            : discoveryTracking.status || '多用户已连接'
          : discoveryTracking.mode === 'restricted'
            ? '权限受限'
            : '状态未知';
  const discoveryModeLabel =
    discoveryTracking.mode === 'multiuser'
      ? '多用户网关模式'
      : discoveryTracking.mode === 'restricted'
        ? '多用户网关模式（权限受限）'
        : discoveryTracking.mode === 'error'
          ? '多用户网关模式（状态读取异常）'
          : discoveryTracking.mode === 'loading'
            ? '检测中'
            : '单机运行模式';

  const isAdminMultiuser = account?.role === 'admin' && discoveryTracking.mode === 'multiuser';
  const managedUsers = Array.isArray(discoveryTracking.users) ? discoveryTracking.users : [];
  const isResidentScope =
    !selectedTargetUserId &&
    (discoveryTracking.status === 'resident_owned' || account?.primary === true);
  const runtimeRefreshBlocked =
    runtimeRefreshErrorStatus === 403 || runtimeRefreshErrorCode === 'server_capability_disabled';

  const fieldDescriptions: Record<string, string> = {
    glass: '控制侧栏与浮层材质风格，推荐使用克制通透或纯色表面。',
    motion: '减少界面过渡动画以提升低功耗或专注阅读体验。',
    density: '调整卡片、表格与表单的留白间距。',
  };

  return (
    <div className="rwb-settings-stack">
      <div className="workbench-appearance rwb-t3-group">
        <div className="rwb-t3-group-header">
          <h2 className="rwb-t3-group-title">外观</h2>
          <div className="rwb-card-actions">
            <Badge
              tone={syncTone}
              size="sm"
              className="rwb-appearance-sync"
              data-appearance-sync-status={appearanceSync?.status || 'local'}
            >
              {syncLabel}
            </Badge>
            <Button variant="ghost" size="sm" data-appearance-reset="" onClick={handleReset}>
              恢复默认外观
            </Button>
          </div>
        </div>

        {resetMessage ? (
          <StatusBanner
            tone="success"
            className="rwb-settings-banner"
            onDismiss={() => setResetMessage('')}
          >
            {resetMessage}
          </StatusBanner>
        ) : null}

        <div className="rwb-t3-card appearance-settings">
          <div className="rwb-t3-row">
            <div className="rwb-t3-row-copy">
              <span className="rwb-t3-row-title">主题模式</span>
              <span className="rwb-t3-row-desc">
                选择浅色、深色或自动跟随系统外观；支持当前账号服务端同步。
              </span>
            </div>
            <div className="rwb-t3-row-control">
              <div className="rwb-t3-theme-radios" role="radiogroup" aria-label="主题模式">
                {THEME_OPTIONS.map(([value, label]) => (
                  <label
                    key={value}
                    className={`rwb-t3-theme-radio${appearance.themePreference === value ? ' is-active' : ''}`}
                  >
                    <input
                      type="radio"
                      name="appearance-theme"
                      value={value}
                      data-theme-option=""
                      checked={appearance.themePreference === value}
                      onChange={() => updateTheme(value)}
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          {appearanceFields.map(({ name, label, choices }) => (
            <div className="rwb-t3-row" key={name}>
              <div className="rwb-t3-row-copy">
                <label className="rwb-t3-row-title" htmlFor={`appearance-${name}`}>
                  {label}
                </label>
                <span className="rwb-t3-row-desc">
                  {fieldDescriptions[name] || '调整当前浏览器的显示偏好。'}
                </span>
              </div>
              <div className="rwb-t3-row-control">
                <Select
                  id={`appearance-${name}`}
                  data-appearance-option={name}
                  value={appearance[name]}
                  onChange={(event) => updateDimension(name, event.target.value)}
                >
                  {choices.map(([value, title]) => (
                    <option key={value} value={value}>
                      {title}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          ))}

          <div className="rwb-t3-row">
            <div className="rwb-t3-row-copy">
              <span className="rwb-t3-row-title">字体缩放</span>
              <span className="rwb-t3-row-desc">调整全局正文与表格数据的阅读字号比例。</span>
            </div>
            <div className="rwb-t3-row-control">
              <SegmentedControl
                label="字体缩放"
                size="sm"
                options={FONT_SCALE_OPTIONS}
                value={appearance.fontScale}
                onChange={(value) => updateDimension('fontScale', value)}
              />
            </div>
          </div>

          <div className="rwb-t3-row">
            <div className="rwb-t3-row-copy">
              <span className="rwb-t3-row-title">主导航栏模式</span>
              <span className="rwb-t3-row-desc">控制左侧一级导航栏展开宽度与紧凑图标模式。</span>
            </div>
            <div className="rwb-t3-row-control">
              <SegmentedControl
                label="主导航栏模式"
                size="sm"
                options={RAIL_MODE_OPTIONS}
                value={appearance.railMode}
                onChange={(value) => updateDimension('railMode', value)}
              />
            </div>
          </div>

          <div className="rwb-t3-row">
            <div className="rwb-t3-row-copy">
              <span className="rwb-t3-row-title">高对比度模式</span>
              <span className="rwb-t3-row-desc">增强边框描边、次要文本与表面对比度。</span>
            </div>
            <div className="rwb-t3-row-control">
              <ToggleSwitch
                id="ux-contrast-toggle"
                label=""
                checked={appearance.contrast === 'high'}
                onChange={(event) =>
                  updateDimension('contrast', event.target.checked ? 'high' : 'standard')
                }
              />
            </div>
          </div>

          <div className="rwb-t3-row">
            <div className="rwb-t3-row-copy">
              <span className="rwb-t3-row-title">减少界面动效</span>
              <span className="rwb-t3-row-desc">停用弹性与过渡动画，配合系统减少动效设置。</span>
            </div>
            <div className="rwb-t3-row-control">
              <ToggleSwitch
                id="ux-motion-toggle"
                label=""
                checked={appearance.motion === 'reduced'}
                onChange={(event) =>
                  updateDimension('motion', event.target.checked ? 'reduced' : 'system')
                }
              />
            </div>
          </div>
        </div>
      </div>

      <GlassCard
        title="运行环境与发现追踪诊断"
        subtitle="读取 /api/server/discovery-tracking-status 确认当前托管模式与发现追踪同步状态，并支持安全刷新进程内运行时诊断。"
        className="settings-card rwb-discovery-diagnostics"
        actions={
          <div className="rwb-card-actions">
            <Badge tone={discoveryTone} data-discovery-status-badge="">
              {discoveryBadge}
            </Badge>
            <Button
              size="sm"
              variant="secondary"
              data-discovery-tracking-refresh=""
              pending={discoveryTracking.mode === 'loading'}
              onClick={() => onRefreshDiscoveryTracking?.()}
            >
              刷新诊断
            </Button>
            <Button
              size="sm"
              variant="secondary"
              data-runtime-refresh=""
              pending={Boolean(runtimeRefreshPending)}
              onClick={() => onRefreshRuntime?.()}
            >
              刷新运行时诊断
            </Button>
          </div>
        }
      >
        {runtimeRefreshError ? (
          <StatusBanner
            tone={runtimeRefreshBlocked ? 'warning' : 'danger'}
            className="rwb-settings-banner"
          >
            {runtimeRefreshBlocked
              ? '多用户租户模式下不允许手动触发运行时诊断刷新（403）。'
              : runtimeRefreshError}
          </StatusBanner>
        ) : null}
        {discoveryTracking.controlError ? (
          <StatusBanner tone="danger" className="rwb-settings-banner">
            {discoveryTracking.controlError}
          </StatusBanner>
        ) : null}
        {discoveryTracking.controlMessage ? (
          <StatusBanner tone="success" className="rwb-settings-banner">
            {discoveryTracking.controlMessage}
          </StatusBanner>
        ) : null}
        <dl className="rwb-diagnostics-grid">
          <div>
            <dt>运行模式</dt>
            <dd>{discoveryModeLabel}</dd>
          </div>
          <div>
            <dt>发现追踪状态</dt>
            <dd>{discoveryTracking.status || 'standalone'}</dd>
          </div>
          <div>
            <dt>说明</dt>
            <dd>{discoveryTracking.detail || '当前处于单机本地运行模式，未挂载多用户发现追踪接口。'}</dd>
          </div>
          <div>
            <dt>运行时诊断</dt>
            <dd data-runtime-diagnostic-summary="">
              {runtime ? (runtime.connected ? `已连接 (${runtime.version || 'local'})` : '未连接') : '待读取'}
              {runtimeRefreshedAt ? ` · ${runtimeRefreshedAt}` : ''}
            </dd>
          </div>
        </dl>
        {isAdminMultiuser ? (
          <div className="rwb-discovery-controls" data-discovery-control-panel="">
            {managedUsers.length ? (
              <Field id="discovery-target-user" label="受控账号范围">
                {(attrs) => (
                  <Select
                    {...attrs}
                    value={selectedTargetUserId}
                    onChange={(event) => setSelectedTargetUserId(event.target.value)}
                  >
                    <option value="">当前账号（{account?.username || 'admin'}）</option>
                    {managedUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.username}（托管账号）
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            ) : null}
            {isResidentScope ? (
              <div className="rwb-discovery-protected-row">
                <Badge tone="warning" data-discovery-resident-protected="">
                  宿主机常驻服务受保护
                </Badge>
                <span className="small muted">
                  主实例（3081/8088）发现追踪由宿主常驻服务托管，不可在 Web 端暂停或恢复。
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  data-discovery-control="refresh_status"
                  pending={Boolean(discoveryTracking.controlPending)}
                  onClick={() => void onControlDiscoveryTracking?.({ action: 'refresh_status' })}
                >
                  刷新托管状态
                </Button>
              </div>
            ) : (
              <div className="button-row">
                <Button
                  size="sm"
                  variant="secondary"
                  data-discovery-control="refresh_status"
                  pending={Boolean(discoveryTracking.controlPending)}
                  onClick={() =>
                    void onControlDiscoveryTracking?.({
                      action: 'refresh_status',
                      targetUserId: selectedTargetUserId || undefined,
                    })
                  }
                >
                  刷新控制状态
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  data-discovery-control="pause"
                  pending={Boolean(discoveryTracking.controlPending)}
                  onClick={() =>
                    void onControlDiscoveryTracking?.({
                      action: 'pause',
                      targetUserId: selectedTargetUserId || undefined,
                    })
                  }
                >
                  暂停追踪
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  data-discovery-control="resume"
                  pending={Boolean(discoveryTracking.controlPending)}
                  onClick={() =>
                    void onControlDiscoveryTracking?.({
                      action: 'resume',
                      targetUserId: selectedTargetUserId || undefined,
                    })
                  }
                >
                  恢复追踪
                </Button>
              </div>
            )}
          </div>
        ) : null}
      </GlassCard>

      <div className="rwb-t3-group" data-settings-project-docs="">
        <div className="rwb-t3-group-header">
          <h2 className="rwb-t3-group-title">项目文档</h2>
        </div>
        <div className="rwb-t3-card">
          <div className="rwb-t3-row">
            <div className="rwb-t3-row-copy">
              <span className="rwb-t3-row-title">项目文档中心</span>
              <span className="rwb-t3-row-desc">
                查看当前架构说明、DataHub 数据源、API 接口、技能目录与 Paperclip 外部编排协作文档。
              </span>
            </div>
            <div className="rwb-t3-row-control">
              <a
                className="rwb-button"
                data-variant="primary"
                data-size="sm"
                href="/api/research/documentation/index.html"
                target="_blank"
                rel="noopener noreferrer"
              >
                打开项目文档 ↗
              </a>
            </div>
          </div>
          {account ? (
            <div className="rwb-t3-row" data-settings-authorized-apps="">
              <div className="rwb-t3-row-copy">
                <span className="rwb-t3-row-title">已授权应用</span>
                <span className="rwb-t3-row-desc">
                  管理已获准通过只读 MCP 访问当前账号的外部应用，支持随时撤销授权。
                </span>
              </div>
              <div className="rwb-t3-row-control">
                {account.mcp_readonly_enabled === true ? (
                  <a className="rwb-button" data-variant="secondary" data-size="sm" href="/mcp/applications">
                    管理已授权应用 ↗
                  </a>
                ) : (
                  <a className="rwb-button" data-variant="secondary" data-size="sm" href="#/account">
                    前往账号页查看
                  </a>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function ModelSettingsTab({
  runtime,
  runtimeLabel,
  runtimeError,
  runtimeErrorCode,
  runtimeErrorStatus,
  runtimeRefreshedAt,
  runtimeRefreshPending,
  runtimeRefreshError,
  runtimeRefreshErrorCode,
  runtimeRefreshErrorStatus,
  onRefreshRuntime,
  busy,
}: {
  runtime: RuntimeDiagnosticData | null;
  runtimeLabel: string;
  runtimeError?: string;
  runtimeErrorCode?: string;
  runtimeErrorStatus?: number | null;
  runtimeRefreshedAt?: string;
  runtimeRefreshPending?: boolean;
  runtimeRefreshError?: string;
  runtimeRefreshErrorCode?: string;
  runtimeRefreshErrorStatus?: number | null;
  onRefreshRuntime?: () => void;
  busy: boolean;
}) {
  const credentialStorageMap: Record<string, string> = {
    system_keychain: '系统 Keychain',
    docker_encrypted: '本实例加密存储',
    docker_encrypted_file: '加密文件存储',
    not_required: '无需凭据',
  };
  const testStatus = runtime?.last_model_test;
  const testText =
    testStatus?.status === 'passed'
      ? '通过（已收到最终文本）'
      : testStatus
        ? `失败：${testStatus.code || 'model_generation_failed'}`
        : '尚未测试';
  const webAccessText =
    typeof runtime?.web_access === 'boolean'
      ? runtime.web_access
        ? '允许'
        : '已禁止'
      : runtime?.web_access && typeof runtime.web_access === 'object'
        ? runtime.web_access.enabled === false
          ? '已禁止'
          : runtime.web_access.mode || '已配置'
        : '未知';
  const researchBotText =
    runtime?.research_bot?.configuration || runtime?.research_bot?.status || '默认';
  const runtimeFailureTitle = runtimeErrorStatus
    ? `Runtime 诊断读取失败（HTTP ${runtimeErrorStatus}）`
    : runtimeErrorCode
      ? `Runtime 诊断读取失败（${runtimeErrorCode}）`
      : 'Runtime 诊断读取失败';
  const runtimeRefreshBlocked =
    runtimeRefreshErrorStatus === 403 || runtimeRefreshErrorCode === 'server_capability_disabled';

  let paperclipEndpoint = '';
  try {
    const rawBridge = globalThis.localStorage?.getItem('rwb.harness.bridge.v1');
    if (rawBridge) {
      const parsed = JSON.parse(rawBridge) as { endpoint?: string };
      const url = String(parsed?.endpoint || '').trim();
      if (/^https?:\/\//i.test(url)) paperclipEndpoint = url;
    }
  } catch {
    paperclipEndpoint = '';
  }

  return (
    <div className="rwb-settings-stack">
      <div className="rwb-t3-group" data-paperclip-control-plane="">
        <div className="rwb-t3-group-header">
          <h2 className="rwb-t3-group-title">Paperclip 外部编排与 Agent 管理</h2>
          <Badge tone="info" size="sm">职责分离</Badge>
        </div>
        <div className="rwb-t3-card">
          <div className="rwb-t3-row">
            <div className="rwb-t3-row-copy">
              <span className="rwb-t3-row-title">由 Paperclip 原生界面统一管理</span>
              <span className="rwb-t3-row-desc">
                Research Workbench 不再内嵌对话式 Agent 工作台，也不在本页重复配置 Agent 身份、Skill、插件或模型路由；请直接在 Paperclip 控制面管理并由右下角悬浮桥接窗一键派单。
              </span>
            </div>
            <div className="rwb-t3-row-control">
              {paperclipEndpoint ? (
                <a
                  className="rwb-button"
                  data-variant="primary"
                  data-size="sm"
                  href={paperclipEndpoint}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  打开 Paperclip ↗
                </a>
              ) : (
                <Badge tone="neutral" size="sm">未配置外链</Badge>
              )}
            </div>
          </div>
          <div className="rwb-t3-row">
            <div className="rwb-t3-row-copy">
              <span className="rwb-t3-row-title">当前桥接地址</span>
              <span className="rwb-t3-row-desc">
                {paperclipEndpoint
                  ? paperclipEndpoint
                  : '尚未在右下角悬浮桥接窗配置 Paperclip / Webhook 地址，当前可使用「复制结构化任务单」协作。'}
              </span>
            </div>
            <div className="rwb-t3-row-control">
              <a className="rwb-button" data-variant="secondary" data-size="sm" href="#/skills">
                查看能力目录
              </a>
            </div>
          </div>
        </div>
      </div>

      <GlassCard
        title="外部运行时只读状态映射"
        subtitle="实时读取底层运行时连接、模型绑定与凭据存储状态（只读映射，不在 RWB 中重复配置 Agent）。"
        className="settings-card rwb-runtime-diagnostics"
        elevated
        actions={
          <div className="rwb-card-actions">
            <Badge
              tone={runtime?.connected ? 'success' : !runtime && runtimeError ? 'danger' : 'warning'}
              data-runtime-connected-badge=""
            >
              {!runtime && runtimeError
                ? '诊断失败'
                : runtimeLabel || (runtime?.connected ? '已连接' : '未连接或待确认')}
            </Badge>
            <Button size="sm" variant="secondary" data-refresh="" pending={busy}>
              {!runtime && runtimeError ? '刷新诊断' : '刷新状态'}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              data-runtime-refresh=""
              pending={Boolean(runtimeRefreshPending)}
              onClick={() => onRefreshRuntime?.()}
            >
              刷新运行时诊断
            </Button>
          </div>
        }
      >
        {runtimeRefreshError ? (
          <StatusBanner
            tone={runtimeRefreshBlocked ? 'warning' : 'danger'}
            className="rwb-settings-banner"
          >
            {runtimeRefreshBlocked
              ? '多用户租户模式下不允许手动触发运行时诊断刷新（403）。'
              : runtimeRefreshError}
          </StatusBanner>
        ) : null}
        {runtimeRefreshedAt ? (
          <p className="small muted rwb-runtime-meta" data-runtime-refreshed-at={runtimeRefreshedAt}>
            最近诊断刷新：<time dateTime={runtimeRefreshedAt}>{runtimeRefreshedAt}</time>
          </p>
        ) : null}
        {!runtime ? (
          runtimeError ? (
            <StatusBanner
              tone="danger"
              className="rwb-settings-banner"
              title={runtimeFailureTitle}
            >
              {runtimeError}
            </StatusBanner>
          ) : (
            <StateView variant="loading" title="正在读取 Runtime 状态…" />
          )
        ) : (
          <>
            {runtimeError ? (
              <StatusBanner tone="danger" className="rwb-settings-banner" title={runtimeFailureTitle}>
                {runtimeError}
              </StatusBanner>
            ) : null}
            {runtime.configuration_uncertain ? (
              <StatusBanner tone="warning" className="rwb-settings-banner">
                凭据提交结果未知，请重新录入或明确清除后再继续。
              </StatusBanner>
            ) : null}
            {runtime.owned_runtime === false ? (
              <StatusBanner tone="info" className="rwb-settings-banner">
                当前运行时为只读外部实例，连接修改已被锁定。
              </StatusBanner>
            ) : null}
            <dl className="rwb-runtime-grid">
              <div>
                <dt>连接状态</dt>
                <dd>{runtime.connected ? '已连接' : '未连接'}</dd>
              </div>
              <div>
                <dt>版本</dt>
                <dd>{runtime.version || '未知'}</dd>
              </div>
              <div>
                <dt>执行引擎</dt>
                <dd>{runtime.execution_engine || 'dsh'}</dd>
              </div>
              <div>
                <dt>执行模式</dt>
                <dd>{runtime.execution_mode || 'local'}</dd>
              </div>
              <div>
                <dt>运行时归属</dt>
                <dd>{runtime.owned_runtime === false ? '外部只读' : '本实例托管'}</dd>
              </div>
              <div>
                <dt>当前服务商</dt>
                <dd>{runtime.provider || '未配置'}</dd>
              </div>
              <div>
                <dt>当前模型</dt>
                <dd>{runtime.model || '未选择'}</dd>
              </div>
              <div>
                <dt>凭据配置</dt>
                <dd>
                  {runtime.credential_configured === true
                    ? '已配置'
                    : runtime.credential_configured === false
                      ? '未配置'
                      : '未知'}
                </dd>
              </div>
              <div>
                <dt>凭据存储</dt>
                <dd>{credentialStorageMap[runtime.credential_storage || ''] || runtime.credential_storage || '未知'}</dd>
              </div>
              <div>
                <dt>配置保存</dt>
                <dd>
                  {runtime.configuration_saved === true
                    ? '已保存'
                    : runtime.configuration_saved === false
                      ? '尚未保存'
                      : '未知'}
                </dd>
              </div>
              <div>
                <dt>运行时应用</dt>
                <dd>{runtime.runtime_applied === true ? '已应用于新会话' : '待新会话应用'}</dd>
              </div>
              <div>
                <dt>最近生成测试</dt>
                <dd>{testText}</dd>
              </div>
              <div>
                <dt>联网访问</dt>
                <dd>{webAccessText}</dd>
              </div>
              <div>
                <dt>Research Bot</dt>
                <dd>{researchBotText}</dd>
              </div>
            </dl>
          </>
        )}
      </GlassCard>

      <ReplaceWithIslandHost
        attrName="data-model-profiles-root"
        tag="section"
        loadingText="正在读取模型连接…"
      />
    </div>
  );
}

function TabbitCliCard({
  tabbit,
  error,
  errorCode,
  errorStatus,
  busy,
}: {
  tabbit: TabbitStatusData | null;
  error?: string;
  errorCode?: string;
  errorStatus?: number | null;
  busy: boolean;
}) {
  const labels: Record<string, string> = {
    ready: '已就绪',
    disabled: '已关闭',
    launcher_missing: '缺少 CLI',
    browser_offline: '浏览器离线',
    unsupported_version: '版本过低',
    instance_selection_required: '请选择实例',
    error: '诊断失败',
  };
  const status = tabbit?.status || 'error';
  const instances = Array.isArray(tabbit?.instances) ? tabbit.instances : [];
  const saved = tabbit
    ? tabbit.saved_config || {
        browser_enabled: tabbit.browser_enabled !== false,
        web_fetch_enabled: tabbit.web_fetch_enabled === true,
        instance_id: tabbit.selected_instance || tabbit.instance_id || '',
      }
    : {
        browser_enabled: false,
        web_fetch_enabled: false,
        instance_id: '',
      };
  const applied = tabbit ? tabbit.applied_config || saved : saved;

  const [browserEnabled, setBrowserEnabled] = useState(Boolean(saved.browser_enabled));
  const [webFetchEnabled, setWebFetchEnabled] = useState(Boolean(saved.web_fetch_enabled));
  const [instanceId, setInstanceId] = useState(String(tabbit?.selected_instance || tabbit?.instance_id || ''));

  useEffect(() => {
    setBrowserEnabled(Boolean(saved.browser_enabled));
    setWebFetchEnabled(Boolean(saved.web_fetch_enabled));
    setInstanceId(String(tabbit?.selected_instance || tabbit?.instance_id || ''));
  }, [saved.browser_enabled, saved.web_fetch_enabled, tabbit?.selected_instance, tabbit?.instance_id]);

  const isTenantForbidden = Boolean(
    errorStatus === 403 ||
      errorCode === 'server_capability_disabled' ||
      (error && /403|租户|tenant|服务器模式|server_capability_disabled/i.test(error)),
  );

  const subtitle = tabbit
    ? `dsh-tabbit ${tabbit.plugin_version || '0.3.4'} · 浏览器 ${tabbit.browser_version || '未检测到'} · 在线实例 ${tabbit.online_instances ?? 0}`
    : isTenantForbidden
      ? '多用户租户模式已禁用本机浏览器自动化'
      : error
        ? '诊断状态不可用'
        : '正在读取 Tabbit CLI 诊断…';

  return (
    <GlassCard
      title="Tabbit CLI"
      subtitle={subtitle}
      className="settings-card tabbit-settings"
      elevated
      actions={
        <Badge tone={status === 'ready' ? 'success' : 'danger'}>
          {labels[status] || labels.error}
        </Badge>
      }
    >
      {isTenantForbidden ? (
        <StatusBanner tone="warning" className="rwb-settings-banner">
          多用户租户模式下已禁用本机 Tabbit CLI 浏览器配置（403）。
        </StatusBanner>
      ) : !tabbit ? (
        <>
          {error ? (
            <StatusBanner tone="danger" className="rwb-settings-banner">
              {error}
            </StatusBanner>
          ) : (
            <p className="muted" role="status">
              正在读取 Tabbit CLI 诊断状态…
            </p>
          )}
          <div className="button-row">
            <Button variant="secondary" data-tabbit-refresh="" disabled={busy}>
              刷新诊断
            </Button>
          </div>
        </>
      ) : (
        <>
          {error ? (
            <StatusBanner tone="danger" className="rwb-settings-banner">
              {error}
            </StatusBanner>
          ) : null}
          <div className="rwb-tabbit-badges">
            <Badge tone={saved.browser_enabled ? 'success' : 'neutral'}>
              已保存 · 浏览器自动化：{saved.browser_enabled ? '开启' : '关闭'}
            </Badge>
            <Badge tone={saved.web_fetch_enabled ? 'info' : 'neutral'}>
              已保存 · web_fetch：{saved.web_fetch_enabled ? '开启' : '关闭'}
            </Badge>
            <Badge tone={applied.browser_enabled ? 'success' : 'neutral'}>
              Runtime 已应用 · 浏览器：{applied.browser_enabled ? '开启' : '关闭'}
            </Badge>
            <Badge tone={applied.web_fetch_enabled ? 'info' : 'neutral'}>
              Runtime 已应用 · web_fetch：{applied.web_fetch_enabled ? '开启' : '关闭'}
            </Badge>
          </div>

          {tabbit?.restart_required ? (
            <StatusBanner tone="warning" className="rwb-settings-banner">
              配置已保存，需在研究任务空闲后重启 Runtime 才会应用。
            </StatusBanner>
          ) : null}

          <form id="tabbit-settings-form" className="rwb-tabbit-form">
            <ToggleSwitch
              name="browser_enabled"
              label="浏览器自动化"
              description="允许 Agent 按任务使用 tabbit_browser；默认开启。"
              checked={browserEnabled}
              onChange={(event) => {
                const next = event.target.checked;
                setBrowserEnabled(next);
                if (!next) setWebFetchEnabled(false);
              }}
            />
            <ToggleSwitch
              name="web_fetch_enabled"
              label="Tabbit 接管 web_fetch"
              description="使用真实浏览器登录态获取网页；默认关闭，开启时浏览器自动化必须同时开启。"
              checked={webFetchEnabled}
              onChange={(event) => {
                const next = event.target.checked;
                setWebFetchEnabled(next);
                if (next) setBrowserEnabled(true);
              }}
            />
            {instances.length > 1 ? (
              <Field id="tabbit-instance-select" label="运行实例" required>
                {(attrs) => (
                  <Select
                    {...attrs}
                    name="instance_id"
                    required
                    value={instanceId}
                    onChange={(event) => setInstanceId(event.target.value)}
                  >
                    <option value="">请选择实例</option>
                    {instances.map((item) => (
                      <option key={item.id} value={item.id}>
                        {`${item.name || item.id} · ${item.online ? '在线' : '离线'} · ${item.id}`}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            ) : (
              <input type="hidden" name="instance_id" value={instanceId} />
            )}
            <div className="button-row">
              <Button variant="primary" type="submit" disabled={busy}>
                保存 Tabbit 配置
              </Button>
              <Button variant="secondary" data-tabbit-refresh="" disabled={busy}>
                刷新诊断
              </Button>
            </div>
          </form>

          <p className="small muted">
            Research Workbench 不会下载或升级 Tabbit。缺少 CLI、浏览器离线或版本低于 1.9.0 时，请按{' '}
            <a
              href="https://github.com/Tabbit-Browser/dsh-tabbit#readme"
              target="_blank"
              rel="noopener noreferrer"
            >
              官方安装说明 ↗
            </a>{' '}
            手动处理并重启 Tabbit。
          </p>
          <p className="small muted">
            只读调用依赖调用方的 <code>read_only: true</code> 声明，并非对 Playwright 代码的静态证明；写操作会逐次请求原生审批。
          </p>
        </>
      )}
    </GlassCard>
  );
}

function validateSafeEndpoint(raw: string): string {
  const value = raw.trim();
  if (!value) return '请填写交付地址';
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return '交付地址不是合法 URL';
  }
  if (parsed.username || parsed.password || parsed.hash) {
    return '交付地址不允许包含账号密码或 # 片段';
  }
  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  const isLoopback = host === '127.0.0.1' || host === '::1';
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLoopback)) {
    return '交付地址必须使用 HTTPS 或字面 loopback IP（127.0.0.1 / [::1]）';
  }
  return '';
}

function validatePlainMailbox(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || /[\s<>(),;:"'\\]/.test(trimmed)) return false;
  const parts = trimmed.split('@');
  return parts.length === 2 && parts[0].length > 0 && parts[1].includes('.');
}

function ChannelsAndPreferencesTab({
  deliveryChannels,
  onSaveDeliveryChannel,
  onDeleteDeliveryChannel,
  onTestDeliveryChannel,
  chartPreferences,
  onSaveChartPreferences,
}: {
  deliveryChannels: SettingsWorkbenchProps['deliveryChannels'];
  onSaveDeliveryChannel?: SettingsWorkbenchProps['onSaveDeliveryChannel'];
  onDeleteDeliveryChannel?: SettingsWorkbenchProps['onDeleteDeliveryChannel'];
  onTestDeliveryChannel?: SettingsWorkbenchProps['onTestDeliveryChannel'];
  chartPreferences: SettingsWorkbenchProps['chartPreferences'];
  onSaveChartPreferences?: SettingsWorkbenchProps['onSaveChartPreferences'];
}) {
  // Delivery channel form state
  const [editingId, setEditingId] = useState<string>('');
  const [channelName, setChannelName] = useState('');
  const [channelKind, setChannelKind] = useState<DeliveryChannelItem['kind']>('webhook');
  const [channelEnabled, setChannelEnabled] = useState(true);
  const [endpoint, setEndpoint] = useState('');
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState('587');
  const [smtpUsername, setSmtpUsername] = useState('');
  const [sender, setSender] = useState('');
  const [recipients, setRecipients] = useState('');
  const [secret, setSecret] = useState('');
  const [channelFeedback, setChannelFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [channelFieldErrors, setChannelFieldErrors] = useState<Record<string, string>>({});
  const [testingChannelId, setTestingChannelId] = useState<string | null>(null);
  const [channelTestResults, setChannelTestResults] = useState<
    Record<string, { tone: 'success' | 'danger'; text: string }>
  >({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingChannelId, setDeletingChannelId] = useState<string | null>(null);

  const resetChannelEditor = () => {
    setEditingId('');
    setChannelName('');
    setChannelKind('webhook');
    setChannelEnabled(true);
    setEndpoint('');
    setSmtpHost('');
    setSmtpPort('587');
    setSmtpUsername('');
    setSender('');
    setRecipients('');
    setSecret('');
    setChannelFieldErrors({});
  };

  const startEditChannel = (item: DeliveryChannelItem) => {
    setEditingId(item.id);
    setChannelName(item.name);
    setChannelKind(item.kind);
    setChannelEnabled(Boolean(item.enabled));
    setEndpoint('');
    setSmtpHost('');
    setSmtpPort('587');
    setSmtpUsername('');
    setSender('');
    setRecipients('');
    setSecret('');
    setChannelFieldErrors({});
    setChannelFeedback(null);
  };

  const handleChannelSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const submittedSecret = secret;
    // Always clear secret state immediately on submit.
    setSecret('');
    setChannelFeedback(null);

    const errors: Record<string, string> = {};
    const trimmedName = channelName.trim();
    if (!trimmedName) errors.name = '请填写渠道名称';

    if (channelKind === 'smtp') {
      const host = smtpHost.trim();
      const port = Number(smtpPort);
      const senderEmail = sender.trim();
      const recipientList = recipients
        .split(',')
        .map((r) => r.trim())
        .filter(Boolean);
      if (!host || host.includes('/') || host.includes('@')) errors.smtp_host = '请填写有效的 SMTP 主机名';
      if (!Number.isInteger(port) || port < 1 || port > 65535) errors.smtp_port = '端口须为 1–65535 整数';
      if (smtpUsername.trim() && !validatePlainMailbox(smtpUsername)) errors.smtp_username = 'SMTP 用户名须为纯邮箱地址';
      if (!validatePlainMailbox(senderEmail)) errors.sender = '请填写有效的纯发件人邮箱';
      if (!recipientList.length || recipientList.length > 32 || recipientList.some((r) => !validatePlainMailbox(r))) {
        errors.recipients = '请填写 1–32 个逗号分隔的有效纯邮箱地址';
      }
      if (Object.keys(errors).length) {
        setChannelFieldErrors(errors);
        return;
      }
      const payload: DeliveryChannelSavePayload = {
        ...(editingId ? { id: editingId } : {}),
        name: trimmedName,
        kind: 'smtp',
        enabled: channelEnabled,
        smtp_host: host,
        smtp_port: port,
        smtp_username: smtpUsername.trim() || null,
        sender: senderEmail,
        recipients: recipientList,
        ...(submittedSecret ? { secret: submittedSecret } : {}),
      };
      setChannelFieldErrors({});
      const result = await onSaveDeliveryChannel?.(payload);
      if (result?.ok) {
        setChannelFeedback({ tone: 'success', text: editingId ? '外发渠道已更新并保存到系统凭据库。' : '外发渠道已创建并保存到系统凭据库。' });
        resetChannelEditor();
      } else {
        setChannelFeedback({ tone: 'danger', text: result?.error || '保存外发渠道失败，请核对参数。' });
      }
      return;
    }

    const endpointError = validateSafeEndpoint(endpoint);
    if (endpointError) errors.endpoint = endpointError;
    if (channelKind === 'webhook' && !editingId && !submittedSecret) {
      errors.secret = '新建签名 Webhook 必须提供签名秘密';
    }
    if (Object.keys(errors).length) {
      setChannelFieldErrors(errors);
      return;
    }
    const payload: DeliveryChannelSavePayload = {
      ...(editingId ? { id: editingId } : {}),
      name: trimmedName,
      kind: channelKind,
      enabled: channelEnabled,
      endpoint: endpoint.trim(),
      ...(submittedSecret ? { secret: submittedSecret } : {}),
    };
    setChannelFieldErrors({});
    const result = await onSaveDeliveryChannel?.(payload);
    if (result?.ok) {
      setChannelFeedback({ tone: 'success', text: editingId ? '外发渠道已更新并保存到系统凭据库。' : '外发渠道已创建并保存到系统凭据库。' });
      resetChannelEditor();
    } else {
      setChannelFeedback({ tone: 'danger', text: result?.error || '保存外发渠道失败，请核对参数。' });
    }
  };

  // Asset chart preferences state
  const [chartDraft, setChartDraft] = useState<ChartPreferencesData>(() =>
    normalizeChartPreferencesDraft(chartPreferences.data),
  );
  const [numericTextDrafts, setNumericTextDrafts] = useState<Record<string, string>>({});
  const [chartFeedback, setChartFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  useEffect(() => {
    if (chartPreferences.data) {
      setChartDraft(normalizeChartPreferencesDraft(chartPreferences.data));
      setNumericTextDrafts({});
    }
  }, [chartPreferences.data]);

  const toggleChartIndicator = (listKey: 'panels' | 'favorites', id: string) => {
    setChartFeedback(null);
    setChartDraft((prev) => {
      const exists = prev[listKey].includes(id);
      const next = exists ? prev[listKey].filter((item) => item !== id) : [...prev[listKey], id];
      return { ...prev, [listKey]: next };
    });
  };

  const numericInputValue = (draftKey: string, current: number) =>
    Object.hasOwn(numericTextDrafts, draftKey) ? numericTextDrafts[draftKey] : String(current);

  const handleIndicatorInputChange = (id: string, key: string, raw: string) => {
    const draftKey = `ind:${id}.${key}`;
    setChartFeedback(null);
    setNumericTextDrafts((prev) => ({ ...prev, [draftKey]: raw }));
    if (raw.trim() === '') return;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    setChartDraft((prev) => ({
      ...prev,
      indicator_settings: {
        ...prev.indicator_settings,
        [id]: { ...(prev.indicator_settings[id] || {}), [key]: parsed },
      },
    }));
  };

  const handleChipNumericChange = (
    chipKey: 'decay' | 'overlayDays' | 'ageShort' | 'ageMiddle' | 'ageLong',
    raw: string,
  ) => {
    const draftKey = `chip:${chipKey}`;
    setChartFeedback(null);
    setNumericTextDrafts((prev) => ({ ...prev, [draftKey]: raw }));
    if (raw.trim() === '') return;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return;
    setChartDraft((prev) => ({
      ...prev,
      chip_settings: { ...prev.chip_settings, [chipKey]: parsed },
    }));
  };

  const handleNumericInputBlur = (draftKey: string) => {
    setNumericTextDrafts((prev) => {
      if (!Object.hasOwn(prev, draftKey)) return prev;
      const raw = prev[draftKey];
      if (raw.trim() === '' || !Number.isFinite(Number(raw))) {
        return prev;
      }
      const next = { ...prev };
      delete next[draftKey];
      return next;
    });
  };

  const validateChartDraft = (draft: ChartPreferencesData): string => {
    const ind = draft.indicator_settings;
    for (const def of INDICATOR_DEFS) {
      for (const field of def.fields) {
        const val = ind[def.id]?.[field.key];
        if (!Number.isFinite(val) || val < field.min || val > field.max || (field.integer && !Number.isInteger(val))) {
          return `${def.name} · ${field.label} 参数须在 ${field.min}–${field.max} 之间${field.integer ? '（整数）' : ''}`;
        }
      }
    }
    if (ind.volume.short >= ind.volume.long) return '成交量短期周期必须小于长期周期';
    if (ind.wr.short >= ind.wr.long) return 'W&R 短期周期必须小于长期周期';
    if (ind.macd.fast >= ind.macd.slow) return 'MACD 快线周期必须小于慢线周期';
    if (!(ind.bias.short < ind.bias.middle && ind.bias.middle < ind.bias.long)) {
      return 'BIAS 周期必须满足 短 < 中 < 长';
    }
    if (ind.sar.step > ind.sar.maximum) return 'SAR 步长不能超过极值';
    const c = draft.chip_settings;
    if (!Number.isFinite(c.ageShort) || !Number.isFinite(c.ageMiddle) || !Number.isFinite(c.ageLong) || !(c.ageShort < c.ageMiddle && c.ageMiddle < c.ageLong)) {
      return '筹码峰时间分段必须满足 短线 < 中线 < 长线';
    }
    if (!Number.isFinite(c.decay) || c.decay < 0 || c.decay > 10) return '筹码衰减系数必须在 0–10 之间';
    if (!Number.isFinite(c.overlayDays) || c.overlayDays < 1 || c.overlayDays > 10000 || !Number.isInteger(c.overlayDays)) {
      return '叠加天数必须为 1–10000 整数';
    }
    return '';
  };

  const handleSaveChartPrefs = async (event: FormEvent) => {
    event.preventDefault();
    const hasIncompleteNumeric = Object.values(numericTextDrafts).some(
      (val) => val.trim() === '' || !Number.isFinite(Number(val)),
    );
    if (hasIncompleteNumeric) {
      setChartFeedback({ tone: 'danger', text: '请填写完整的指标与筹码数值参数' });
      return;
    }
    const error = validateChartDraft(chartDraft);
    if (error) {
      setChartFeedback({ tone: 'danger', text: error });
      return;
    }
    setChartFeedback(null);
    const payload: ChartPreferencesData = {
      panels: chartDraft.panels,
      favorites: chartDraft.favorites,
      indicator_settings: chartDraft.indicator_settings,
      chip_settings: chartDraft.chip_settings,
    };
    const result = await onSaveChartPreferences?.(payload);
    if (result?.ok) {
      setNumericTextDrafts({});
      setChartFeedback({ tone: 'success', text: '账号级资产图表默认偏好已保存并完成回读。' });
    } else {
      setChartFeedback({ tone: 'danger', text: result?.error || '保存资产图表偏好失败。' });
    }
  };

  const handleTestChannel = async (item: DeliveryChannelItem) => {
    if (testingChannelId || deletingChannelId) return;
    setTestingChannelId(item.id);
    setChannelFeedback(null);
    const res = await onTestDeliveryChannel?.(item.id);
    setTestingChannelId(null);
    if (res?.ok) {
      const status = res.data?.status || 'sent';
      const latency = res.data?.latency_ms;
      const latencyText = typeof latency === 'number' ? ` · ${latency} ms` : '';
      setChannelTestResults((prev) => ({
        ...prev,
        [item.id]: {
          tone: 'success',
          text: `测试发送成功（${status}${latencyText}）`,
        },
      }));
      return;
    }
    const errMsg =
      res?.status === 422 || res?.code === 'delivery_channel_unsafe_target'
        ? res?.error || '目标地址未通过安全校验（422），已拦截。'
        : res?.status === 429 || res?.code === 'delivery_channel_test_rate_limited'
          ? res?.error || '测试发送过于频繁（429），请稍后再试。'
          : res?.error || '投递渠道测试发送失败。';
    setChannelTestResults((prev) => ({
      ...prev,
      [item.id]: { tone: 'danger', text: errMsg },
    }));
  };

  const handleConfirmDeleteChannel = async (item: DeliveryChannelItem) => {
    if (deletingChannelId || testingChannelId) return;
    setDeletingChannelId(item.id);
    setChannelFeedback(null);
    const res = await onDeleteDeliveryChannel?.(item.id);
    setDeletingChannelId(null);
    setConfirmDeleteId(null);
    if (res?.ok) {
      if (editingId === item.id) resetChannelEditor();
      setChannelTestResults((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      setChannelFeedback({ tone: 'success', text: `已删除外发交付渠道「${item.name}」。` });
      return;
    }
    const errMsg =
      res?.status === 409 || res?.code === 'delivery_channel_in_use'
        ? res?.error || '该投递渠道正被自动化任务引用，请先解除关联后再删除。'
        : res?.status === 404 || res?.code === 'delivery_channel_not_found'
          ? res?.error || '该投递渠道不存在或已被删除，已刷新列表。'
          : res?.error || '删除外发交付渠道失败。';
    setChannelFeedback({ tone: 'danger', text: errMsg });
  };

  const isAutomationDisabled = deliveryChannels.errorStatus === 404 || deliveryChannels.errorCode === 'automation_disabled';
  const isTenantBlocked = deliveryChannels.errorStatus === 403 || deliveryChannels.errorCode === 'server_capability_disabled';

  return (
    <div className="rwb-settings-stack">
      <GlassCard
        title="外发交付渠道"
        subtitle="支持列出、新建、编辑、启停、在线测试发送与安全删除 Webhook / SMTP / 飞书 / 企微 / 钉钉渠道；凭据仅存入系统凭据库。"
        className="settings-card rwb-delivery-channels-card"
        elevated
        actions={
          <div className="rwb-card-actions">
            <Badge tone="info">{deliveryChannels.items.length} 个渠道</Badge>
            <Button size="sm" variant="secondary" data-refresh="" pending={deliveryChannels.loading}>
              刷新列表
            </Button>
          </div>
        }
      >

        {isAutomationDisabled ? (
          <StateView variant="empty" title="自动化外发渠道已禁用">
            当前服务未启用自动化功能（RESEARCH_AUTOMATIONS_ENABLED=0），暂不开放渠道配置。
          </StateView>
        ) : isTenantBlocked ? (
          <StatusBanner tone="warning" className="rwb-settings-banner">
            多用户租户模式暂不允许独立修改外发交付渠道（403），请联系管理员或使用主实例。
          </StatusBanner>
        ) : (
          <>
            {deliveryChannels.error ? (
              <StatusBanner tone="danger" className="rwb-settings-banner">
                {deliveryChannels.error}
              </StatusBanner>
            ) : null}
            {channelFeedback ? (
              <StatusBanner
                tone={channelFeedback.tone}
                className="rwb-settings-banner"
                onDismiss={() => setChannelFeedback(null)}
              >
                {channelFeedback.text}
              </StatusBanner>
            ) : null}

            {deliveryChannels.items.length ? (
              <div className="rwb-channel-list" role="list" aria-label="已配置交付渠道">
                {deliveryChannels.items.map((item) => {
                  const testResult = channelTestResults[item.id];
                  const isConfirmingDelete = confirmDeleteId === item.id;
                  const isTesting = testingChannelId === item.id;
                  const isDeleting = deletingChannelId === item.id;
                  return (
                    <GlassSurface
                      key={item.id}
                      elevation="base"
                      interactive
                      className="rwb-channel-item"
                      role="listitem"
                    >
                      <div className="rwb-channel-row">
                        <div className="rwb-channel-meta">
                          <strong>{item.name}</strong>
                          <span className="small muted">
                            {item.kind} · {item.id} · 系统凭据库
                          </span>
                        </div>
                        <div className="rwb-card-actions">
                          <Badge tone={item.enabled ? 'success' : 'neutral'}>
                            {item.enabled ? '已启用' : '已停用'}
                          </Badge>
                          <Button
                            size="sm"
                            variant="secondary"
                            data-channel-test={item.id}
                            pending={isTesting}
                            disabled={Boolean(testingChannelId) || isDeleting}
                            onClick={() => void handleTestChannel(item)}
                          >
                            {isTesting ? '测试中…' : '测试发送'}
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            data-channel-edit={item.id}
                            disabled={isTesting || isDeleting}
                            onClick={() => startEditChannel(item)}
                          >
                            编辑
                          </Button>
                          {isConfirmingDelete ? (
                            <div className="rwb-channel-confirm">
                              <Button
                                size="sm"
                                variant="danger"
                                data-channel-delete-confirm={item.id}
                                pending={isDeleting}
                                disabled={isTesting}
                                onClick={() => void handleConfirmDeleteChannel(item)}
                              >
                                确认删除
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                data-channel-delete-cancel={item.id}
                                disabled={isDeleting}
                                onClick={() => setConfirmDeleteId(null)}
                              >
                                取消
                              </Button>
                            </div>
                          ) : (
                            <Button
                              size="sm"
                              variant="danger"
                              data-channel-delete={item.id}
                              disabled={Boolean(deletingChannelId) || isTesting}
                              onClick={() => {
                                setChannelFeedback(null);
                                setConfirmDeleteId(item.id);
                              }}
                            >
                              删除
                            </Button>
                          )}
                        </div>
                      </div>
                      {testResult ? (
                        <div
                          className="rwb-channel-feedback"
                          data-channel-test-result={item.id}
                          data-tone={testResult.tone}
                          role={testResult.tone === 'danger' ? 'alert' : 'status'}
                        >
                          <Badge tone={testResult.tone} size="sm">
                            {testResult.tone === 'success' ? 'sent' : 'failed'}
                          </Badge>
                          <span>{testResult.text}</span>
                        </div>
                      ) : null}
                    </GlassSurface>
                  );
                })}
              </div>
            ) : (
              <StateView variant="empty" title="尚未配置外发交付渠道">
                下方可直接新增签名 Webhook、SMTP 或即时通讯机器人渠道。
              </StateView>
            )}

            <form
              className="rwb-channel-form"
              data-settings-delivery-channel-form=""
              onSubmit={handleChannelSubmit}
            >
              <div className="rwb-form-header">
                <h3>{editingId ? `编辑渠道（${editingId}）` : '新建交付渠道'}</h3>
                {editingId ? (
                  <Button size="sm" variant="ghost" onClick={resetChannelEditor}>
                    取消编辑
                  </Button>
                ) : null}
              </div>

              {editingId ? (
                <p className="small muted">
                  编辑已有渠道时，为避免泄露系统凭据库中的配置，请重新确认传输地址或 SMTP 参数；秘密字段留空即可保留原秘密。
                </p>
              ) : null}

              <div className="rwb-form-grid">
                <Field id="dc-name" label="渠道名称" required error={channelFieldErrors.name}>
                  {(attrs) => (
                    <input
                      {...attrs}
                      name="name"
                      maxLength={160}
                      required
                      value={channelName}
                      onChange={(e) => setChannelName(e.target.value)}
                      placeholder="例如 每日研报飞书群"
                    />
                  )}
                </Field>
                <Field id="dc-kind" label="传输类型">
                  {(attrs) => (
                    <Select
                      {...attrs}
                      name="kind"
                      value={channelKind}
                      onChange={(e) => {
                        setChannelKind(e.target.value as DeliveryChannelItem['kind']);
                        setChannelFieldErrors({});
                      }}
                    >
                      {CHANNEL_KIND_OPTIONS.map(([val, text]) => (
                        <option key={val} value={val}>
                          {text}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
              </div>

              <ToggleSwitch
                id="dc-enabled"
                label="启用此交付渠道"
                description="停用后，关联自动化任务将跳过此渠道。"
                checked={channelEnabled}
                onChange={(e) => setChannelEnabled(e.target.checked)}
              />

              {channelKind === 'smtp' ? (
                <div className="rwb-form-grid">
                  <Field id="dc-smtp-host" label="SMTP Host" required error={channelFieldErrors.smtp_host}>
                    {(attrs) => (
                      <input
                        {...attrs}
                        name="smtp_host"
                        value={smtpHost}
                        onChange={(e) => setSmtpHost(e.target.value)}
                        placeholder="smtp.example.com"
                      />
                    )}
                  </Field>
                  <Field id="dc-smtp-port" label="SMTP Port" required error={channelFieldErrors.smtp_port}>
                    {(attrs) => (
                      <input
                        {...attrs}
                        name="smtp_port"
                        type="number"
                        min={1}
                        max={65535}
                        value={smtpPort}
                        onChange={(e) => setSmtpPort(e.target.value)}
                      />
                    )}
                  </Field>
                  <Field id="dc-smtp-user" label="SMTP 用户名（可选）" error={channelFieldErrors.smtp_username}>
                    {(attrs) => (
                      <input
                        {...attrs}
                        name="smtp_username"
                        value={smtpUsername}
                        onChange={(e) => setSmtpUsername(e.target.value)}
                        placeholder="bot@example.com"
                      />
                    )}
                  </Field>
                  <Field id="dc-sender" label="发件人邮箱" required error={channelFieldErrors.sender}>
                    {(attrs) => (
                      <input
                        {...attrs}
                        name="sender"
                        type="email"
                        value={sender}
                        onChange={(e) => setSender(e.target.value)}
                        placeholder="reports@example.com"
                      />
                    )}
                  </Field>
                  <Field
                    id="dc-recipients"
                    label="收件人（逗号分隔，最多 32 个）"
                    required
                    error={channelFieldErrors.recipients}
                  >
                    {(attrs) => (
                      <input
                        {...attrs}
                        name="recipients"
                        value={recipients}
                        onChange={(e) => setRecipients(e.target.value)}
                        placeholder="a@example.com, b@example.com"
                      />
                    )}
                  </Field>
                </div>
              ) : (
                <Field
                  id="dc-endpoint"
                  label="Webhook / 机器人地址"
                  description="仅接受 https:// 或字面 loopback IP（http://127.0.0.1 / [::1]）。"
                  required
                  error={channelFieldErrors.endpoint}
                >
                  {(attrs) => (
                    <input
                      {...attrs}
                      name="endpoint"
                      type="url"
                      value={endpoint}
                      onChange={(e) => setEndpoint(e.target.value)}
                      placeholder="https://open.feishu.cn/open-apis/bot/v2/hook/..."
                    />
                  )}
                </Field>
              )}

              <Field
                id="dc-secret"
                label="密码 / 签名秘密"
                description={
                  editingId
                    ? '留空保留原秘密；输入新值则覆盖。提交后立即清空输入框。'
                    : channelKind === 'webhook'
                      ? '签名 Webhook 必须填写签名秘密；提交后立即清空。'
                      : '可选填密码或签名密钥；提交后立即清空。'
                }
                required={channelKind === 'webhook' && !editingId}
                error={channelFieldErrors.secret}
              >
                {(attrs) => (
                  <SecretInput
                    {...attrs}
                    name="secret"
                    value={secret}
                    onChange={(e) => setSecret(e.target.value)}
                    placeholder="仅本次提交写入系统凭据库"
                  />
                )}
              </Field>

              <div className="button-row">
                <Button variant="primary" type="submit" pending={deliveryChannels.saving}>
                  {editingId ? '更新渠道' : '创建渠道'}
                </Button>
              </div>
            </form>
          </>
        )}
      </GlassCard>

      <GlassCard
        title="资产图表默认偏好（账号级）"
        subtitle="与浏览器本地外观设置不同，此处配置通过 /api/research/assets/chart-preferences 保存在当前账号服务端。"
        className="settings-card rwb-chart-preferences-card"
        elevated
        actions={
          <div className="rwb-card-actions">
            <Badge tone="info">账号级服务端保存</Badge>
            {chartPreferences.data?.revision !== undefined ? (
              <Badge tone="neutral">版本 r{chartPreferences.data.revision}</Badge>
            ) : null}
          </div>
        }
      >
        {chartPreferences.error ? (
          <StatusBanner tone="danger" className="rwb-settings-banner">
            {chartPreferences.error}
          </StatusBanner>
        ) : null}
        {chartFeedback ? (
          <StatusBanner
            tone={chartFeedback.tone}
            className="rwb-settings-banner"
            onDismiss={() => setChartFeedback(null)}
          >
            {chartFeedback.text}
          </StatusBanner>
        ) : null}

        {chartPreferences.loading && !chartPreferences.data ? (
          <StateView variant="loading" title="正在读取资产图表偏好…" />
        ) : (
          <form
            className="rwb-chart-prefs-form"
            data-chart-preferences-form=""
            onSubmit={handleSaveChartPrefs}
          >
            <fieldset className="rwb-fieldset">
              <legend>默认展开指标面板（panels）</legend>
              <div className="rwb-chip-select-grid">
                {INDICATOR_DEFS.map((def) => {
                  const checked = chartDraft.panels.includes(def.id);
                  return (
                    <label key={def.id} className="rwb-checkbox-chip">
                      <input
                        type="checkbox"
                        data-chart-panel={def.id}
                        checked={checked}
                        onChange={() => toggleChartIndicator('panels', def.id)}
                      />
                      <span>{def.name}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <fieldset className="rwb-fieldset">
              <legend>常用收藏指标（favorites）</legend>
              <div className="rwb-chip-select-grid">
                {INDICATOR_DEFS.map((def) => {
                  const checked = chartDraft.favorites.includes(def.id);
                  return (
                    <label key={def.id} className="rwb-checkbox-chip">
                      <input
                        type="checkbox"
                        data-chart-favorite={def.id}
                        checked={checked}
                        onChange={() => toggleChartIndicator('favorites', def.id)}
                      />
                      <span>{def.name}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <details className="rwb-indicator-details">
              <summary>指标计算参数默认值（15 项指标）</summary>
              <div className="rwb-indicator-grid">
                {INDICATOR_DEFS.map((def) => (
                  <div key={def.id} className="rwb-indicator-card">
                    <strong>{def.name}</strong>
                    <div className="rwb-indicator-fields">
                      {def.fields.map((field) => {
                        const draftKey = `ind:${def.id}.${field.key}`;
                        return (
                          <label key={field.key} className="rwb-mini-field">
                            <span>{field.label}</span>
                            <input
                              type="number"
                              data-indicator-param={`${def.id}.${field.key}`}
                              min={field.min}
                              max={field.max}
                              step={field.step}
                              value={numericInputValue(
                                draftKey,
                                chartDraft.indicator_settings[def.id]?.[field.key] ?? field.def,
                              )}
                              onChange={(e) => handleIndicatorInputChange(def.id, field.key, e.target.value)}
                              onBlur={() => handleNumericInputBlur(draftKey)}
                            />
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </details>

            <fieldset className="rwb-fieldset">
              <legend>筹码分布估算参数（chip_settings）</legend>
              <div className="rwb-form-grid">
                <Field id="chip-algo" label="分布核算法">
                  {(attrs) => (
                    <Select
                      {...attrs}
                      name="chip_algorithm"
                      value={chartDraft.chip_settings.algorithm}
                      onChange={(e) =>
                        setChartDraft((prev) => ({
                          ...prev,
                          chip_settings: {
                            ...prev.chip_settings,
                            algorithm: e.target.value as 'triangle' | 'uniform',
                          },
                        }))
                      }
                    >
                      <option value="triangle">三角分布（triangle）</option>
                      <option value="uniform">均匀分布（uniform）</option>
                    </Select>
                  )}
                </Field>
                <Field id="chip-decay" label="换手衰减系数（0–10）">
                  {(attrs) => (
                    <input
                      {...attrs}
                      name="chip_decay"
                      type="number"
                      min={0}
                      max={10}
                      step={0.1}
                      value={numericInputValue('chip:decay', chartDraft.chip_settings.decay)}
                      onChange={(e) => handleChipNumericChange('decay', e.target.value)}
                      onBlur={() => handleNumericInputBlur('chip:decay')}
                    />
                  )}
                </Field>
                <Field id="chip-overlay-days" label="主图筹码叠加回溯天数">
                  {(attrs) => (
                    <input
                      {...attrs}
                      name="chip_overlay_days"
                      type="number"
                      min={1}
                      max={10000}
                      step={1}
                      value={numericInputValue('chip:overlayDays', chartDraft.chip_settings.overlayDays)}
                      onChange={(e) => handleChipNumericChange('overlayDays', e.target.value)}
                      onBlur={() => handleNumericInputBlur('chip:overlayDays')}
                    />
                  )}
                </Field>
                <Field id="chip-age-short" label="短线筹码天数上限">
                  {(attrs) => (
                    <input
                      {...attrs}
                      name="chip_age_short"
                      type="number"
                      min={1}
                      max={9998}
                      step={1}
                      value={numericInputValue('chip:ageShort', chartDraft.chip_settings.ageShort)}
                      onChange={(e) => handleChipNumericChange('ageShort', e.target.value)}
                      onBlur={() => handleNumericInputBlur('chip:ageShort')}
                    />
                  )}
                </Field>
                <Field id="chip-age-middle" label="中线筹码天数上限">
                  {(attrs) => (
                    <input
                      {...attrs}
                      name="chip_age_middle"
                      type="number"
                      min={2}
                      max={9999}
                      step={1}
                      value={numericInputValue('chip:ageMiddle', chartDraft.chip_settings.ageMiddle)}
                      onChange={(e) => handleChipNumericChange('ageMiddle', e.target.value)}
                      onBlur={() => handleNumericInputBlur('chip:ageMiddle')}
                    />
                  )}
                </Field>
                <Field id="chip-age-long" label="长线筹码天数上限">
                  {(attrs) => (
                    <input
                      {...attrs}
                      name="chip_age_long"
                      type="number"
                      min={3}
                      max={10000}
                      step={1}
                      value={numericInputValue('chip:ageLong', chartDraft.chip_settings.ageLong)}
                      onChange={(e) => handleChipNumericChange('ageLong', e.target.value)}
                      onBlur={() => handleNumericInputBlur('chip:ageLong')}
                    />
                  )}
                </Field>
              </div>
              <div className="rwb-ux-toggles">
                <ToggleSwitch
                  id="chip-show-peak"
                  label="显示筹码主峰价格线"
                  checked={chartDraft.chip_settings.showPeak}
                  onChange={(e) =>
                    setChartDraft((prev) => ({
                      ...prev,
                      chip_settings: { ...prev.chip_settings, showPeak: e.target.checked },
                    }))
                  }
                />
                <ToggleSwitch
                  id="chip-overlay-enabled"
                  label="默认在 K 线主图叠加筹码分布"
                  checked={chartDraft.chip_settings.overlayEnabled}
                  onChange={(e) =>
                    setChartDraft((prev) => ({
                      ...prev,
                      chip_settings: { ...prev.chip_settings, overlayEnabled: e.target.checked },
                    }))
                  }
                />
              </div>
              <div className="rwb-chip-select-grid">
                {CHIP_AGE_LABELS.map(([ageId, ageLabel]) => (
                  <label key={ageId} className="rwb-checkbox-chip">
                    <input
                      type="checkbox"
                      data-chip-age={ageId}
                      checked={chartDraft.chip_settings.visibleAges.includes(ageId)}
                      onChange={() =>
                        setChartDraft((prev) => {
                          const exists = prev.chip_settings.visibleAges.includes(ageId);
                          const nextAges = exists
                            ? prev.chip_settings.visibleAges.filter((a) => a !== ageId)
                            : [...prev.chip_settings.visibleAges, ageId];
                          return {
                            ...prev,
                            chip_settings: { ...prev.chip_settings, visibleAges: nextAges },
                          };
                        })
                      }
                    />
                    <span>{ageLabel}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="button-row">
              <Button variant="primary" type="submit" pending={chartPreferences.saving}>
                保存图表偏好
              </Button>
              <Button
                variant="ghost"
                type="button"
                onClick={() => {
                  setChartDraft(normalizeChartPreferencesDraft(null));
                  setNumericTextDrafts({});
                  setChartFeedback(null);
                }}
              >
                恢复默认指标与筹码参数
              </Button>
            </div>
          </form>
        )}
      </GlassCard>
    </div>
  );
}

export function SettingsWorkbench({
  section,
  sections,
  account,
  busy,
  appearanceFields,
  appearanceSync,
  onUpdateAppearance,
  runtime,
  runtimeLabel,
  runtimeError,
  runtimeErrorCode,
  runtimeErrorStatus,
  runtimeRefreshedAt,
  runtimeRefreshPending,
  runtimeRefreshError,
  runtimeRefreshErrorCode,
  runtimeRefreshErrorStatus,
  onRefreshRuntime,
  tabbit,
  tabbitError,
  tabbitErrorCode,
  tabbitErrorStatus,
  localCategory,
  connectionsHtml,
  localIntegrationsHtml,
  hotHtml,
  discoveryTracking,
  onRefreshDiscoveryTracking,
  onControlDiscoveryTracking,
  deliveryChannels,
  onSaveDeliveryChannel,
  onDeleteDeliveryChannel,
  onTestDeliveryChannel,
  chartPreferences,
  onSaveChartPreferences,
}: SettingsWorkbenchProps) {
  const visibleSections = sections.filter(
    (item) => item.id !== 'docs' && (!item.adminOnly || account?.role === 'admin'),
  );
  const normalizedSection = section === 'docs' ? 'general' : section;
  const activeMeta = visibleSections.find((item) => item.id === normalizedSection) || visibleSections[0];
  const activeId = activeMeta?.id || 'general';
  const showTabbit = !localCategory || ['all', 'browsers'].includes(localCategory);

  const [navFilter, setNavFilter] = useState('');
  const navSearchRef = useRef<HTMLInputElement | null>(null);

  const closeSettingsModal = () => {
    if (globalThis.location) {
      globalThis.location.hash = '#/market';
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeSettingsModal();
        return;
      }
      if (event.key === '/' && !event.metaKey && !event.ctrlKey && !event.altKey) {
        const target = event.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable)
        ) {
          return;
        }
        event.preventDefault();
        navSearchRef.current?.focus();
      }
    };
    globalThis.addEventListener?.('keydown', onKeyDown);
    return () => globalThis.removeEventListener?.('keydown', onKeyDown);
  }, []);

  const navItems: Array<{ id: string; label: string; href: string; group: string; icon: string; active: boolean }> = [
    ...visibleSections.map((item) => ({
      id: item.id,
      label: item.label,
      href: `#/settings/${item.id}`,
      group: item.group || '',
      icon: item.icon || 'settings',
      active: item.id === activeId,
    })),
    { id: 'operations', label: '运行与用量', href: '#/operations', group: '运行时与协作', icon: 'activity', active: false },
    { id: 'progress', label: '研发进展', href: '#/progress', group: '项目', icon: 'milestones', active: false },
  ];

  const query = navFilter.trim().toLowerCase();
  const filteredNavItems = query
    ? navItems.filter(
        (item) =>
          item.label.toLowerCase().includes(query) ||
          item.group.toLowerCase().includes(query),
      )
    : navItems;

  const groupedNav: Array<{ group: string; items: typeof navItems }> = [];
  for (const item of filteredNavItems) {
    const last = groupedNav[groupedNav.length - 1];
    if (last && last.group === item.group) {
      last.items.push(item);
    } else {
      groupedNav.push({ group: item.group, items: [item] });
    }
  }

  return (
    <div
      className="settings-layout rwb-settings-modal-backdrop"
      data-settings-modal-backdrop=""
      onClick={(event) => {
        if (event.target === event.currentTarget) closeSettingsModal();
      }}
    >
      <div
        className="rwb-settings-modal"
        role="dialog"
        aria-modal="true"
        aria-label="设置"
        data-settings-modal=""
      >
        <aside className="rwb-settings-modal-rail">
          <label className="rwb-settings-modal-search">
            <ShellIcon name="search" />
            <input
              ref={navSearchRef}
              type="search"
              value={navFilter}
              placeholder="搜索"
              aria-label="搜索设置项"
              data-settings-sidebar-search=""
              onChange={(e) => setNavFilter(e.currentTarget.value)}
            />
            <kbd className="rwb-settings-sidebar-kbd" aria-hidden="true">/</kbd>
          </label>

          <nav className="settings-navigation rwb-settings-modal-nav" aria-label="设置分类">
            {groupedNav.length > 0 ? (
              groupedNav.map((grp) => (
                <div key={grp.group || '__top__'} className="rwb-settings-sidebar-group">
                  {grp.group ? (
                    <span className="rwb-settings-sidebar-group-title">{grp.group}</span>
                  ) : null}
                  {grp.items.map((item) => {
                    const iconName = hasShellIcon(item.icon) ? item.icon : 'settings';
                    return (
                      <a
                        key={item.id}
                        href={item.href}
                        className={`settings-navigation-link rwb-settings-modal-nav-link ${item.active ? 'active' : ''}`.trim()}
                        aria-current={item.active ? 'page' : undefined}
                      >
                        <ShellIcon name={iconName} />
                        <span>{item.label}</span>
                      </a>
                    );
                  })}
                </div>
              ))
            ) : (
              <p className="small muted">未找到匹配的设置项</p>
            )}
          </nav>
        </aside>

        <section className="settings-page rwb-settings-modal-main" data-settings-section={activeId}>
          <header className="settings-page-header rwb-t3-settings-topbar">
            <div className="rwb-t3-breadcrumb" aria-label="设置位置">
              <span>设置</span>
              <span aria-hidden="true">/</span>
              <strong>{activeMeta?.label || '通用'}</strong>
            </div>
            <div className="rwb-t3-topbar-actions">
              {activeMeta?.refreshable ? (
                <Button size="sm" variant="secondary" data-refresh="" pending={busy}>
                  {['data', 'local'].includes(activeMeta.id) ? '重新检测全部' : '刷新状态'}
                </Button>
              ) : null}
              <button
                type="button"
                className="rwb-t3-close-btn"
                data-settings-close=""
                aria-label="关闭设置"
                title="关闭设置 (Esc)"
                onClick={closeSettingsModal}
              >
                <ShellIcon name="close" />
              </button>
            </div>
          </header>

          <div className="rwb-t3-settings-scroll">
            <div className="rwb-t3-settings-content">
              {activeMeta?.description ? (
                <p className="rwb-t3-section-intro">{activeMeta.description}</p>
              ) : null}

              {activeId === 'general' ? (
                <GeneralSettingsTab
                  account={account}
                  appearanceFields={appearanceFields}
                  appearanceSync={appearanceSync}
                  onUpdateAppearance={onUpdateAppearance}
                  discoveryTracking={discoveryTracking}
                  onRefreshDiscoveryTracking={onRefreshDiscoveryTracking}
                  onControlDiscoveryTracking={onControlDiscoveryTracking}
                  runtime={runtime}
                  runtimeRefreshedAt={runtimeRefreshedAt}
                  runtimeRefreshPending={runtimeRefreshPending}
                  runtimeRefreshError={runtimeRefreshError}
                  runtimeRefreshErrorCode={runtimeRefreshErrorCode}
                  runtimeRefreshErrorStatus={runtimeRefreshErrorStatus}
                  onRefreshRuntime={onRefreshRuntime}
                />
              ) : null}

              {activeId === 'users' ? (
                <div data-account-management-slot="" className="rwb-island-host" />
              ) : null}

              {activeId === 'model' ? (
                <ModelSettingsTab
                  runtime={runtime}
                  runtimeLabel={runtimeLabel}
                  runtimeError={runtimeError}
                  runtimeErrorCode={runtimeErrorCode}
                  runtimeErrorStatus={runtimeErrorStatus}
                  runtimeRefreshedAt={runtimeRefreshedAt}
                  runtimeRefreshPending={runtimeRefreshPending}
                  runtimeRefreshError={runtimeRefreshError}
                  runtimeRefreshErrorCode={runtimeRefreshErrorCode}
                  runtimeRefreshErrorStatus={runtimeRefreshErrorStatus}
                  onRefreshRuntime={onRefreshRuntime}
                  busy={busy}
                />
              ) : null}

              {activeId === 'data' ? (
                <div className="rwb-settings-stack rwb-t3-group" data-settings-data-group="">
                  <div className="rwb-t3-group-header">
                    <h2 className="rwb-t3-group-title">研究仓、知识库与数据源连接</h2>
                  </div>
                  <ReplaceWithIslandHost attrName="data-research-warehouse-root" />
                  <ReplaceWithIslandHost attrName="data-research-knowledge-root" />
                  <HtmlIslandHost html={connectionsHtml} />
                </div>
              ) : null}

              {activeId === 'local' ? (
                <div className="rwb-settings-stack">
                  <HtmlIslandHost html={localIntegrationsHtml} />
                  {showTabbit ? (
                    <TabbitCliCard
                      tabbit={tabbit}
                      error={tabbitError}
                      errorCode={tabbitErrorCode}
                      errorStatus={tabbitErrorStatus}
                      busy={busy}
                    />
                  ) : null}
                </div>
              ) : null}

              {activeId === 'channels' ? (
                <div className="rwb-t3-group" data-settings-channels-group="">
                  <ChannelsAndPreferencesTab
                    deliveryChannels={deliveryChannels}
                    onSaveDeliveryChannel={onSaveDeliveryChannel}
                    onDeleteDeliveryChannel={onDeleteDeliveryChannel}
                    onTestDeliveryChannel={onTestDeliveryChannel}
                    chartPreferences={chartPreferences}
                    onSaveChartPreferences={onSaveChartPreferences}
                  />
                </div>
              ) : null}

              {activeId === 'hot' ? <HtmlIslandHost html={hotHtml} /> : null}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
