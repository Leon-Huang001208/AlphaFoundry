/* Shared presentation metadata; routes and permissions remain authoritative. */
export const PRIMARY_NAVIGATION = [
  { page: 'market', glyph: 'globe', title: '市场看板', href: '#/market' },
  { page: 'assets', glyph: 'candles', title: '资产终端', href: '#/assets' },
  { page: 'intel', glyph: 'radar', title: '情报中心', href: '#/intel/discovery' },
  { page: 'frameworks', glyph: 'network', title: '逻辑与指标看板', href: '#/frameworks' },
  { page: 'simulation', glyph: 'flask', title: '量化与策略', href: '#/simulation/etf' },
  { page: 'skills', glyph: 'grid', title: '研究所与能力', href: '#/skills' },
];

export const QA_NAVIGATION = [];

export const settingsSections = Object.freeze([
  { id: 'general', label: '通用', eyebrow: 'GENERAL', description: '管理当前账号与浏览器的显示偏好。' },
  { id: 'users', label: '用户管理', eyebrow: 'USER MANAGEMENT', description: '邀请用户，并管理账号和研究实例。', adminOnly: true },
  { id: 'model', label: '模型服务', eyebrow: 'MODEL SERVICE', description: '配置 Research Runtime 使用的模型服务。', refreshable: true },
  { id: 'data', label: '数据源', eyebrow: 'DATA CONNECTIONS', description: '管理专业数据源、API 数据源与公开来源。', refreshable: true },
  { id: 'local', label: '本机集成', eyebrow: 'LOCAL INTEGRATIONS', description: '诊断当前服务设备上的本机服务、文件夹、Office、浏览器与 MCP 能力。', refreshable: true },
  { id: 'channels', label: '渠道与偏好', eyebrow: 'CHANNELS & PREFERENCES', description: '管理外发交付渠道与账号级资产图表默认偏好。', refreshable: true },
  {id:'hot',label:'热点与事件',eyebrow:'HOT EVENTS',description:'配置持续采集、事件与频道的独立服务。'},
  { id: 'docs', label: '架构文档', eyebrow: 'DOCUMENTATION', description: '只读查看当前架构与实现说明。' },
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
