/* Shared presentation metadata; routes and permissions remain authoritative. */
export const PRIMARY_NAVIGATION = [
  { page: 'market', glyph: 'globe', title: '市场', href: '#/market' },
  { page: 'assets', glyph: 'candles', title: '资产', href: '#/assets' },
  { page: 'intel', glyph: 'radar', title: '情报', href: '#/intel/discovery' },
  { page: 'frameworks', glyph: 'network', title: '逻辑', href: '#/frameworks' },
  { page: 'simulation', glyph: 'flask', title: '策略', href: '#/simulation/etf' },
  { page: 'skills', glyph: 'grid', title: '能力', href: '#/skills' },
];

export const QA_NAVIGATION = [];

export const settingsSections = Object.freeze([
  { id: 'general', label: '通用', group: '', icon: 'settings', eyebrow: 'GENERAL', description: '管理显示偏好、项目文档入口与本机运行状态。' },
  { id: 'users', label: '用户管理', group: '', icon: 'user', eyebrow: 'USER MANAGEMENT', description: '邀请用户，并管理账号和研究实例。', adminOnly: true },
  { id: 'data', label: '数据源', group: '连接与数据', icon: 'database', eyebrow: 'DATA CONNECTIONS', description: '管理专业数据源、API 数据源、知识库与公开来源。', refreshable: true },
  { id: 'channels', label: '渠道与偏好', group: '连接与数据', icon: 'send', eyebrow: 'CHANNELS & PREFERENCES', description: '管理外发交付渠道与账号级资产图表默认偏好。', refreshable: true },
  { id: 'local', label: '本机集成', group: '连接与数据', icon: 'plug', eyebrow: 'LOCAL INTEGRATIONS', description: '诊断当前服务设备上的本机服务、文件夹、Office、浏览器与 MCP 能力。', refreshable: true },
  { id: 'hot', label: '热点与事件', group: '连接与数据', icon: 'radar', eyebrow: 'HOT EVENTS', description: '配置持续采集、事件与频道的独立服务。' },
  { id: 'model', label: '模型服务', group: '运行时与协作', icon: 'spark', eyebrow: 'PAPERCLIP & RUNTIME', description: '查看与 Paperclip 外部编排器及底层运行时的只读状态映射；Agent 与模型均由 Paperclip 统一管理。', refreshable: true },
]);

export const intelTabs = [
  ['timeline', '事件时间线'],
];

export const assetTabs = [
  ['assets', '个股', '#/assets'],
  ['indexes', '指数', '#/assets/indexes'],
  ['funds', '基金', '#/assets/funds'],
  ['bonds', '债券', '#/assets/bonds'],
  ['dossiers', '研究档案', '#/assets?view=dossiers'],
];
export function activeAssetTab(route = {}) {
  if (route.assetView === 'dossiers') return 'dossiers';
  if (route.section === 'assets' && route.assetType === 'index') return 'indexes';
  return route.section || 'assets';
}
export function renderAssetTabs(active) {
  return `<nav class="workbench-tabs" aria-label="资产观察视图">${assetTabs.map(([id, title, href]) => `<a href="${href}" class="${id === active ? 'active' : ''}" ${id === active ? 'aria-current="page"' : ''}>${title}</a>`).join('')}</nav>`;
}

export const marketTabs = [
  ['dashboard', '综合总览', '#/market'],
  ['overview', '行情分析', '#/market?view=overview'],
  ['quotes', '沪深北行情', '#/market?view=quotes'],
  ['sectors', '板块与资金', '#/market?view=sectors'],
  ['calendar', '财经日历', '#/market?view=calendar'],
  ['workbench', '研究工作台', '#/market?view=workbench'],
];
