export type WorkspaceNoticeTone = 'info' | 'success' | 'warning' | 'error';

export interface WorkspaceNotice {
  id?: string;
  tone: WorkspaceNoticeTone;
  text: string;
}

export interface WorkspaceOption {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
  meta?: string;
}

export interface WorkspaceLink {
  label: string;
  href: string;
  variant?: 'default' | 'primary' | 'ghost';
  meta?: string;
}

export interface WorkspaceBadge {
  label: string;
  tone?: 'default' | 'accent' | 'success' | 'warning' | 'danger';
}

export interface WorkspaceMetric {
  label: string;
  value: string;
  change?: string;
  tone?: 'default' | 'up' | 'down' | 'warn';
  meta?: string;
}

export interface FinGPTArtifactItem {
  id?: string;
  title: string;
  kind?: string;
  format?: string;
  href?: string;
  path?: string;
  summary?: string;
  previewText?: string;
  downloadName?: string;
}

export interface FinGPTCitationItem {
  id?: string;
  title: string;
  source?: string;
  href?: string;
  publishedAt?: string;
  snippet?: string;
}

export interface FinGPTToolStep {
  id: string;
  name: string;
  status: string;
  summary?: string;
  detail?: string;
  durationLabel?: string;
}

export interface FinGPTChartSpec {
  id: string;
  title?: string;
  kind?: 'line' | 'bar' | 'echarts' | 'table';
  labels?: string[];
  series?: Array<{ name: string; values: number[]; tone?: string }>;
  option?: Record<string, unknown>;
  caption?: string;
}

export interface FinGPTQuestionnaireField {
  id: string;
  label: string;
  type?: 'text' | 'select' | 'multi' | 'boolean';
  required?: boolean;
  placeholder?: string;
  value?: string | string[] | boolean;
  options?: WorkspaceOption[];
}

export interface FinGPTQuestionnaireStep {
  id: string;
  question: string;
  multiSelect?: boolean;
  options: Array<{ value: string; label: string; description?: string }>;
  selected?: string[];
  custom?: string;
  skipped?: boolean;
}

export interface FinGPTQuestionnaire {
  id: string;
  title: string;
  subtitle?: string;
  status: 'pending' | 'submitted' | 'dismissed';
  fields: FinGPTQuestionnaireField[];
  steps?: FinGPTQuestionnaireStep[];
  activeIndex?: number;
  collapsed?: boolean;
  summary?: string;
}

export interface FinGPTApprovalItem {
  id: string;
  title: string;
  detail?: string;
  risk?: string;
  /** @deprecated Prefer 'approve' | 'deny' matching app.mjs; 'rejected' kept for compatibility */
  status?: 'pending' | 'approved' | 'rejected' | 'denied';
}

export interface FinGPTPackItem {
  id: string;
  title: string;
  subtitle?: string;
  badge?: string;
  rows?: Array<Record<string, string>>;
  actions?: Array<{ label: string; action: string; payload?: string }>;
}

export interface FinGPTMessageItem {
  id: string;
  role: 'user' | 'assistant' | 'system';
  title?: string;
  content: string;
  thinking?: string;
  timestamp?: string;
  streaming?: boolean;
  stopped?: boolean;
  error?: string;
  feedback?: 'good' | 'bad' | 'up' | 'down' | '';
  modelLabel?: string;
  citations?: FinGPTCitationItem[];
  artifacts?: FinGPTArtifactItem[];
  toolSteps?: FinGPTToolStep[];
  charts?: FinGPTChartSpec[];
  packs?: FinGPTPackItem[];
  questionnaire?: FinGPTQuestionnaire | null;
  approvals?: FinGPTApprovalItem[];
}

export interface FinGPTSessionSummary {
  id: string;
  title: string;
  updatedAt?: string;
  mode?: string;
  active?: boolean;
  unread?: boolean;
}

export interface FinGPTAttachmentItem {
  id: string;
  name: string;
  sizeLabel?: string;
  kind?: string;
  status?: string;
}

export interface FinGPTSkillShortcut {
  id: string;
  label: string;
  prompt?: string;
  category?: string;
  description?: string;
  active?: boolean;
}

export interface FinGPTMenuItem {
  id: string;
  label: string;
  command?: string;
  description?: string;
  category?: string;
  disabled?: boolean;
}

export interface FinGPTSpecialistConfig {
  active: boolean;
  confirmed?: boolean;
  title?: string;
  subtitle?: string;
  target?: string;
  budgetTokens?: string;
  budgetSteps?: string;
  budgetMinutes?: string;
  confirmLabel?: string;
  summaryRows?: WorkspaceMetric[];
}

export interface FinGPTRecipeCard {
  id: string;
  title: string;
  description: string;
  prompt: string;
  badge?: string;
  tag?: string;
}

export interface FinGPTWorkspaceProps {
  page: 'fingpt' | 'qa' | 'specialist' | 'claw';
  accountNamespace: string;
  routeHash?: string;
  title: string;
  subtitle?: string;
  notices?: WorkspaceNotice[];
  sessionId?: string;
  sessionTitle?: string;
  sessionModel?: string;
  contextExpanded?: boolean;
  canUpgrade?: boolean;
  upgradeDisabled?: boolean;
  sendDisabled?: boolean;
  sessions?: FinGPTSessionSummary[];
  messages: FinGPTMessageItem[];
  streaming: boolean;
  busy?: boolean;
  loading?: boolean;
  error?: string | null;
  draft: string;
  composerKey?: string;
  model: string;
  modelOptions: WorkspaceOption[];
  researchDepth: string;
  researchDepthOptions: WorkspaceOption[];
  researchAsOf: string;
  researchSourceScope: string;
  researchSourceScopes?: string[];
  researchSourceOptions: WorkspaceOption[];
  selectedSkill?: string;
  skillOptions?: WorkspaceOption[];
  quickSkills: FinGPTSkillShortcut[];
  slashMenuOpen?: boolean;
  slashQuery?: string;
  slashItems?: FinGPTMenuItem[];
  tabbitMenuOpen?: boolean;
  tabbitItems?: FinGPTMenuItem[];
  clawCommandsOpen?: boolean;
  clawCommandItems?: FinGPTMenuItem[];
  clawCommandView?: string;
  clawCommandQuery?: string;
  attachments?: FinGPTAttachmentItem[];
  specialist?: FinGPTSpecialistConfig | null;
  landingRecipes?: FinGPTRecipeCard[];
  researchAttention?: Array<{ title: string; detail: string; href?: string; tone?: string }>;
  approvals?: FinGPTApprovalItem[];
  pendingQuestionnaire?: FinGPTQuestionnaire | null;
  historyQuestionnaires?: FinGPTQuestionnaire[];
  qaRouteQuery?: string;
  qaMountHtml?: string;
  onSubmit?: (payload: { prompt: string; sessionId?: string }) => void;
  onCancel?: () => void;
  onNewSession?: () => void;
  onSelectSession?: (sessionId: string) => void;
  onPromptChange?: (value: string) => void;
  onModelChange?: (model: string) => void;
  onResearchDepthChange?: (depth: string) => void;
  onResearchAsOfChange?: (asOf: string) => void;
  onResearchSourceChange?: (scope: string, checked?: boolean) => void;
  onSelectSkill?: (skillId: string, prompt?: string) => void;
  onSlashSearch?: (query: string) => void;
  onUploadFiles?: (files: FileList | File[]) => void;
  onRemoveAttachment?: (attachmentId: string) => void;
  onConfirmSpecialist?: () => void;
  onFeedback?: (messageId: string, vote: 'good' | 'bad' | 'up' | 'down') => void;
  onCopyMessage?: (messageId: string) => void;
  onSubmitQuestionnaire?: (questionnaireId: string, values: Record<string, string>) => void;
  onApprovalAction?: (approvalId: string, decision: 'approve' | 'deny' | 'reject') => void;
  onRetry?: () => void;
}

export type MarketViewKind =
  | 'dashboard'
  | 'overview'
  | 'quotes'
  | 'sectors'
  | 'calendar'
  | 'workbench';

export interface MarketIndexCard {
  code: string;
  name: string;
  market: string;
  value: string;
  changePct: string;
  changeVal?: string;
  tone: 'up' | 'down' | 'flat';
  mode: 'intraday' | 'candle';
  scoreMode?: 'research' | 'formal';
  meta?: string;
  points?: number[];
  labels?: string[];
  candles?: Array<{
    date: string;
    open: number;
    close: number;
    low: number;
    high: number;
    volume?: number;
  }>;
  echartsOption?: Record<string, unknown>;
}

export interface MarketEventItem {
  id: string;
  date: string;
  title: string;
  category?: string;
  market?: string;
  impact?: string;
  summary?: string;
  href?: string;
}

export interface MarketTableColumn {
  key: string;
  label: string;
  align?: 'left' | 'right';
  sortable?: boolean;
  hidden?: boolean;
}

export interface MarketTableRow {
  id: string;
  cells: Record<string, string>;
  toneMap?: Record<string, 'up' | 'down' | 'flat' | 'warn'>;
  href?: string;
  symbol?: string;
}

export interface MarketHeatmapTile {
  id: string;
  name: string;
  changePct: string;
  valueLabel?: string;
  tone: 'up' | 'down' | 'flat';
  weight?: number;
  href?: string;
}

export interface MarketTimelineDay {
  date: string;
  label: string;
  count: number;
  active?: boolean;
  highlight?: boolean;
}

export interface MarketChartPanel {
  id: string;
  title: string;
  subtitle?: string;
  option?: Record<string, unknown>;
  labels?: string[];
  series?: Array<{ name: string; values: number[]; tone?: string }>;
  emptyText?: string;
}

export interface MarketWorkspaceProps {
  marketView: MarketViewKind;
  title: string;
  subtitle?: string;
  notices?: WorkspaceNotice[];
  loading?: boolean;
  error?: string | null;
  emptyText?: string;
  updatedAt?: string;
  replayDate?: string | null;
  replayMode?: boolean;
  selectedIndexCode?: string | null;
  selectedEventId?: string | null;
  selectedEvent?: MarketEventItem | null;
  tabs?: Array<{ id: MarketViewKind; label: string; href: string; active?: boolean }>;
  indices?: MarketIndexCard[];
  detailIndex?: MarketIndexCard | null;
  timelineDays?: MarketTimelineDay[];
  dayEvents?: MarketEventItem[];
  calendarMonthLabel?: string;
  eventsExpanded?: boolean;
  dayExpanded?: boolean;
  overviewMetrics?: WorkspaceMetric[];
  overviewChart?: MarketChartPanel | null;
  styleMatrix?: Array<{ label: string; value: string; score?: string; tone?: 'up' | 'down' | 'flat' }>;
  gainers?: MarketTableRow[];
  losers?: MarketTableRow[];
  heatmapMode?: 'industry' | 'concept';
  heatmapPeriod?: string;
  heatmapTiles?: MarketHeatmapTile[];
  sectorFlowRows?: MarketTableRow[];
  sectorFlowColumns?: MarketTableColumn[];
  marketFlowHistory?: MarketTableRow[];
  marketFlowColumns?: MarketTableColumn[];
  quotesQuery?: string;
  quotesMarket?: string;
  quotesBoard?: string;
  quotesSortKey?: string;
  quotesSortDir?: 'asc' | 'desc';
  quotesColumns?: MarketTableColumn[];
  quotesRows?: MarketTableRow[];
  quotesPage?: number;
  quotesTotalPages?: number;
  quotesTotalCount?: number;
  calendarMode?: 'week' | 'month';
  calendarCategory?: string;
  calendarMarket?: string;
  calendarSubtype?: string;
  calendarCategoryOptions?: WorkspaceOption[];
  calendarMarketOptions?: WorkspaceOption[];
  calendarSubtypeOptions?: WorkspaceOption[];
  calendarRows?: MarketTableRow[];
  calendarColumns?: MarketTableColumn[];
  calendarMonthCells?: Array<{ date: string; day: number; inMonth: boolean; active?: boolean; events: MarketEventItem[] }>;
  dailyStatus?: {
    date?: string;
    state?: string;
    summary?: string;
    steps?: Array<{ name: string; status: string; detail?: string }>;
    links?: WorkspaceLink[];
    groups?: Array<{
      id: 'events' | 'scores';
      title: string;
      detail: string;
      stage: string;
      message: string;
      canPreview: boolean;
      canExecute: boolean;
      executeLabel: string;
      rangeText?: string;
      items?: Array<{ label: string; asOf?: string; detail: string; href?: string; attemptText?: string }>;
    }>;
  } | null;
  onRefresh?: () => void;
  onMdAction?: (action: string, payload?: Record<string, string>) => void;
  onQuoteSearch?: (query: string) => void;
  onQuoteFilter?: (key: string, value: string) => void;
  onQuoteSort?: (columnKey: string) => void;
  onQuotePage?: (page: number) => void;
  onQuoteExport?: () => void;
  onSectorAction?: (action: string, value?: string) => void;
  onCalendarAction?: (action: string, value?: string) => void;
  onDailyAction?: (action: string) => void;
}

export type AssetSectionKind = 'assets' | 'indexes' | 'funds' | 'bonds';

export type AssetTopicKind =
  | 'overview'
  | 'financials'
  | 'capital'
  | 'holders'
  | 'news'
  | 'announcements'
  | 'materials'
  | 'research';

export interface AssetTopicTab {
  id: AssetTopicKind;
  label: string;
  href?: string;
  badge?: string;
  active?: boolean;
}

export interface AssetWatchlistItem {
  id?: string;
  symbol: string;
  name: string;
  market?: string;
  price?: string;
  changePct?: string;
  tone?: 'up' | 'down' | 'flat';
  active?: boolean;
  listName?: string;
}

export interface AssetTopicBlock {
  id: string;
  title: string;
  subtitle?: string;
  metrics?: WorkspaceMetric[];
  columns?: MarketTableColumn[];
  rows?: MarketTableRow[];
  items?: Array<{
    id?: string;
    title: string;
    meta?: string;
    summary?: string;
    href?: string;
    tone?: string;
  }>;
  chart?: {
    kind: 'capital-flow' | 'bars' | 'line';
    title?: string;
    labels?: string[];
    values?: number[];
    series?: Array<{ name: string; values: number[]; tone?: string }>;
  } | null;
  emptyText?: string;
}

export interface AssetWorkspaceProps {
  section: AssetSectionKind;
  accountNamespace: string;
  draftInstanceId: string;
  symbol: string;
  assetType?: string;
  assetIdentity: string;
  assetName: string;
  marketLabel?: string;
  observationId?: string;
  activeTopic: AssetTopicKind;
  title: string;
  subtitle?: string;
  notices?: WorkspaceNotice[];
  loading?: boolean;
  error?: string | null;
  listDrawerOpen?: boolean;
  moreMenuOpen?: boolean;
  listsJson?: string;
  watchlists?: Array<{ id: string; name: string }>;
  watchlistNames?: string[];
  activeListName?: string;
  watchlistItems?: AssetWatchlistItem[];
  quoteMetrics?: WorkspaceMetric[];
  windMetrics?: WorkspaceMetric[];
  windMetricsOpen?: boolean;
  topicTabs: AssetTopicTab[];
  topicBlocks?: AssetTopicBlock[];
  topicLoading?: boolean;
  topicError?: string | null;
  newsHtml?: string;
  personalNotes?: Array<{ id: string; title: string; detail: string; updatedAt?: string }>;
  alerts?: Array<{ id?: string; field: string; operator: string; threshold: number | string; enabled?: boolean; conditionActive?: boolean }>;
  notifications?: Array<{ id?: string; field: string; value: number | string }>;
  searchPlaceholder?: string;
  workbenchQuery?: string;
  workbenchHandoffHref?: string;
  fingptHandoffHref?: string;
  workbenchRows?: MarketTableRow[];
  workbenchColumns?: MarketTableColumn[];
  workbenchSummaryCards?: WorkspaceMetric[];
  workbenchCapabilities?: Array<{
    id: string;
    name: string;
    callable?: boolean;
    description?: string;
    sourceCount?: number;
    callableSourceCount?: number;
    sources?: WorkspaceOption[];
  }>;
  workbenchDatasetIds?: string[];
  workbenchSourceSession?: string;
  workbenchResult?: {
    status?: string;
    failureCode?: string;
    provider?: string;
    resultStatus?: string;
    rowCount?: string | number;
    asOf?: string;
    missing?: string[];
    limitations?: string[];
  } | null;
  onSelectSymbol?: (symbol: string) => void;
  onSelectTopic?: (topic: AssetTopicKind) => void;
  onToggleListDrawer?: (open?: boolean) => void;
  onToggleMoreMenu?: (open?: boolean) => void;
  onToggleWindMetrics?: () => void;
  onWorkbenchSearch?: (query: string) => void;
  onHandoffToFinGPT?: (symbol: string) => void;
  onImportWatchlist?: (payload: { listName: string; fileName?: string; text?: string }) => void;
  onRefresh?: () => void;
}
