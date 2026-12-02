import { escapeHTML as e } from './markdown.mjs';
import { renderAssetWorkspace } from './asset-workspace.mjs';
import { renderEtfPaper } from './etf-paper.mjs';
import { renderIntelligenceNavigation } from './intel.mjs';

export const SECTIONS = [
  ['market', '新闻', '市场新闻与主题资讯检索', 'search_news'],
  ['assets', '个股', '证券检索、行情、财务和公告', 'market_bars'],
  ['indexes', '指数', '沪深指数最新报价和历史日线', 'index_data'],
  ['bonds', '债券', '债券档案和行情', null],
  ['funds', '基金数据', '基本资料、净值、分红和披露持仓', 'fund_data'],
  ['industry', '研报', '行业与主题检索', 'search_research'],
  ['documents', '公告', '证券与主题公告检索', 'search_announcements'],
  ['etf-paper', 'ETF 模拟', '受约束的策略模拟与复盘', null],
];

import { activeAssetTab, renderAssetTabs } from './navigation-catalog.mjs';
const searchTabs = [['market', '新闻', '#/intel/search?kind=news'], ['industry', '研报', '#/intel/search?kind=research'], ['documents', '公告', '#/intel/search?kind=announcements']];
const navigation = (section, tabs, label) => `<nav class="workbench-tabs" aria-label="${label}">${tabs.map(([id, title, href]) => `<a href="${href}" class="${section === id ? 'active' : ''}" ${section === id ? 'aria-current="page"' : ''}>${title}</a>`).join('')}</nav>`;

function latestQuery(queries, section) {
  return [...(queries || [])].filter(item => item.section === section).sort((a, b) => (b.created_at || 0) - (a.created_at || 0))[0] || null;
}

export async function startWorkbenchQuery(api, section, query, queries, current) {
  const sessionId = latestQuery(queries, section)?.session_id || null;
  const payload = query && typeof query === 'object' && query.tool_name
    ? { session_id: sessionId, section, tool_name: query.tool_name, arguments: query.arguments || {}, refresh: Boolean(query.refresh) }
    : { session_id: sessionId, section, query };
  const start = session_id => api.startDataQuery({ ...payload, session_id }, crypto.randomUUID());
  try {
    return await start(sessionId);
  } catch (error) {
    if (!sessionId || error.code !== 'workbench_session_unavailable' || !current()) throw error;
    return start(null);
  }
}

function queryForm(section, capability, catalog, draft = {}, indexAsset = '', busy = false) {
  if (!capability) return '';
  const parameters = draft?.parameters || {};
  const sourceIds = new Set((catalog.bindings || []).filter(binding => binding.capability_id === capability.id).map(binding => binding.source_id));
  const indexHistory = section === 'indexes' && capability.id === 'market_bars';
  const indexSources = indexHistory ? ['akshare'] : ['tinysoft', 'wind'];
  const bindings = (catalog.sources || []).filter(source => sourceIds.has(source.id) && source.readiness?.callable && (section !== 'indexes' || indexSources.includes(source.id)));
  const callable = section === 'indexes' ? bindings.length > 0 : capability.callable_source_count > 0;
  const requestedSource = indexHistory ? 'akshare' : draft?.source || 'auto';
  const selectedSource = indexHistory || requestedSource === 'auto' || bindings.some(source => source.id === requestedSource) ? requestedSource : 'auto';
  const sourceOptions = [`<option value="auto" ${selectedSource === 'auto' ? 'selected' : ''}>自动选择</option>`, ...bindings.map(source => `<option value="${e(source.id)}" ${selectedSource === source.id ? 'selected' : ''}>${e(source.name)}</option>`)].join('');
  const common = indexHistory
    ? '<input type="hidden" name="source" value="akshare"><span class="muted">数据来源：AKShare</span>'
    : `<label>数据来源<select name="source">${sourceOptions}</select></label>`;
  const requiredDate = section === 'indexes' ? 'required' : '';
  const dates = `<label>开始日期<input type="date" ${requiredDate} name="start_date" value="${e(parameters.start_date || '')}"></label><label>结束日期<input type="date" ${requiredDate} name="end_date" value="${e(parameters.end_date || '')}"></label>`;
  let fields = '';
  if (section === 'funds') {
    const datasets = [['nav', '历史净值'], ['profile', '基本资料'], ['distributions', '分红'], ['holdings', '披露持仓']];
    const dataset = datasets.some(([id]) => id === parameters.dataset) ? parameters.dataset : 'nav';
    fields = `<label>基金代码<input name="code" pattern="[0-9]{6}" value="${e(parameters.code ?? '000001')}" required></label><label>数据集<select name="dataset">${datasets.map(([id, label]) => `<option value="${id}" ${dataset === id ? 'selected' : ''}>${label}</option>`).join('')}</select></label>${dates}`;
  }
  else if (section === 'indexes') {
    const codeField = indexHistory ? 'asset' : 'index';
    const code = parameters[codeField] || indexAsset;
    fields = `<label>指数代码<input name="${codeField}" pattern="(000[0-9]{3}\\.SH|93[0-9]{4}\\.SH|399[0-9]{3}\\.SZ)" value="${e(code)}" placeholder="例如 000300.SH" required></label>`;
    fields += indexHistory
      ? `<input type="hidden" name="asset_type" value="index"><input type="hidden" name="frequency" value="daily"><input type="hidden" name="adjustment" value="none">${dates}`
      : '<input type="hidden" name="dataset" value="quotes">';
  }
  else if (section === 'market') fields = `<label>资讯关键词<input name="query" maxlength="120" value="${e(parameters.query || '')}" placeholder="留空读取最新公开电报"></label><label>条数<input name="limit" type="number" min="1" max="100" value="${e(parameters.limit ?? 20)}"></label>`;
  else if (section === 'industry') fields = `<label>行业、主题或公司<input name="query" maxlength="120" value="${e(parameters.query || '')}" required placeholder="例如 光模块产业链"></label><label>资料条数<input name="limit" type="number" min="1" max="100" value="${e(parameters.limit ?? 20)}"></label>`;
  else fields = `<label>证券或关键词<input name="query" maxlength="120" value="${e(parameters.query || '')}" required></label>`;
  return `<form class="workbench-query-form" data-workbench-query data-capability="${e(capability.id)}"><div class="workbench-form-grid">${common}${fields}</div>${selectedSource !== requestedSource ? '<p class="notice warning">此前选择的来源当前不可调用，已回到自动选择；请核对来源后再提交。</p>' : ''}<div class="button-row"><button class="button primary" type="submit" ${callable && !busy ? '' : 'disabled'}>${callable ? '查询并生成快照' : '当前没有可调用来源'}</button><span class="muted small">查询只在提交后联网；页面打开不会取数或产生费用。</span></div></form>`;
}

function queryResult(query) {
  if (!query) return '<div class="empty compact"><h3>尚未查询</h3><p>选择参数后生成会话隔离的数据快照，再交给 FinGPT 或 Claw。</p></div>';
  const dataset = query.dataset;
  return `<section class="desk-result"><div class="section-heading"><h2>最近查询</h2><span class="badge ${query.status === 'completed' ? 'live' : query.status === 'failed' ? 'danger' : ''}">${e(query.status)}</span></div>${dataset ? `<dl class="desk-metrics"><div><dt>来源</dt><dd>${e(dataset.provider || dataset.source || '未知')}</dd></div><div><dt>结果</dt><dd>${e(dataset.status || '未知')}</dd></div><div><dt>行数</dt><dd>${e(dataset.row_count ?? '未知')}</dd></div><div><dt>截止时间</dt><dd>${e(dataset.as_of || dataset.actual_range?.end_date || '来源未提供')}</dd></div></dl>${dataset.missing?.length ? `<p class="notice warning">缺失：${dataset.missing.map(e).join('、')}</p>` : ''}${dataset.limitations?.length ? `<p class="notice warning">限制：${dataset.limitations.map(e).join('、')}</p>` : ''}` : `<p class="muted">${query.status === 'failed' ? `查询失败：${e(query.failure_code || '未知错误')}` : '查询执行中，完成后显示实际数据集。'}</p>`}</section>`;
}

function renderIndexWorkspace({ catalog, queries, queryDraft, busy, asset }) {
  const capabilities = catalog.capabilities || [];
  const form = (id, title) => {
    const capability = capabilities.find(item => item.id === id);
    const draft = queryDraft[id];
    return `<section class="desk-hero"><h2>${title}</h2>${queryForm('indexes', capability, catalog, draft, asset, busy) || '<p>查询能力尚不可用，可刷新目录后重试。</p>'}</section>`;
  };
  const query = latestQuery(queries, 'indexes');
  const indexRows = (query?.previewRows || []).map(row => query.capability === 'index_data' ? {
    asset: row.asset ?? row['代码'],
    name: row.name ?? row['简称'],
    as_of: row.as_of ?? row['时间'],
    price: row.price ?? row.close ?? row['收盘价'],
    change_pct: row.change_pct ?? row['涨跌幅'],
  } : row);
  const columns = query?.capability === 'index_data'
    ? [['asset', '代码'], ['name', '名称'], ['as_of', '行情日期'], ['price', '指数点位'], ['change_pct', '涨跌幅（%）']]
    : [['asset', '代码'], ['date', '交易日'], ['open', '开盘'], ['high', '最高'], ['low', '最低'], ['close', '收盘']];
  const shown = indexRows.length ? `<div class="table-scroll"><table><caption>快照前 ${indexRows.length} 行</caption><thead><tr>${columns.map(([, label]) => `<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>${indexRows.map(row => `<tr>${columns.map(([key]) => `<td>${e(row[key] ?? '—')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '';
  const failure = query?.previewError ? '<p class="notice warning" role="status">快照明细读取失败，可以刷新重试。</p>' : '';
  return `${renderAssetTabs('indexes')}<header class="page-header workbench-header"><h1>指数</h1><button class="button" data-refresh>刷新目录与查询状态</button></header>${form('index_data', '最新报价')}${form('market_bars', '历史日线（不复权）')}${queryResult(query)}${failure}${shown}`;
}

export function readWorkbenchQuery(form) {
  const values = new FormData(form);
  const parameters = {};
  for (const [name, value] of values.entries()) {
    if (name === 'source' || value === '') continue;
    parameters[name] = ['limit', 'year'].includes(name) ? Number(value) : String(value);
  }
  return { capability: form.getAttribute('data-capability'), source: String(values.get('source') || 'auto'), parameters };
}

export function renderWorkbench({ section = 'assets', catalog = {}, queries = [], queryDraft = {}, busy = false, assetState = {}, etfState = {} } = {}) {
  if (!SECTIONS.some(item => item[0] === section)) section = 'assets';
  if (section === 'etf-paper') return renderEtfPaper({ ...etfState, busy });
  if (section === 'assets') return `${renderAssetTabs(activeAssetTab(assetState.route))}${renderAssetWorkspace({ ...assetState, busy })}`;
  if (section === 'bonds') return `${renderAssetTabs(section)}<section class="desk-hero"><h1>债券</h1><p>债券查询待接入。档案、行情和收益率数据将按已核验的来源逐项开放。</p></section>`;
  if (section === 'indexes') return renderIndexWorkspace({ catalog, queries, queryDraft, busy, asset: assetState.route?.asset });
  const definition = SECTIONS.find(item => item[0] === section);
  const capability = (catalog.capabilities || []).find(item => item.id === definition[3]);
  const query = latestQuery(queries, section);
  const sessionId = query?.session_id || '';
  const datasetIds = query?.dataset?.dataset_id ? [query.dataset.dataset_id] : [];
  const funds = section === 'funds';
  const header = `<header class="page-header workbench-header"><div><div class="eyebrow">${funds ? 'ASSET OBSERVATION' : 'RESEARCH INTELLIGENCE'}</div><h1>${funds ? '资产观察' : '研究情报'}</h1><p class="muted">${funds ? '查询基金基本资料、净值、分红与披露持仓，保存快照后继续研究。' : '按新闻、研报和公告检索研究主题，保存来源与截止时间后继续研究。'}</p></div><button class="button" data-refresh>刷新目录与查询状态</button></header>`;
  const tabs = funds ? renderAssetTabs(section) : `${renderIntelligenceNavigation('search')}${navigation(section, searchTabs, '主题检索类型')}`;
  return `${header}${tabs}<section class="desk-hero"><div><span class="eyebrow">${funds ? '基金数据' : '主题检索'}</span><h2>${e(definition[2])}</h2><p>${capability ? `${e(capability.description || '按需查询并保存真实数据快照')} · ${capability.source_count ?? 0} 个登记来源，${capability.callable_source_count ?? 0} 个当前可调用。` : '能力目录尚未提供此查询，刷新后重试；已有查询快照仍保留。'}</p></div><div class="button-row"><button class="button" data-workbench-handoff="fingpt" data-source-session="${e(sessionId)}" data-dataset-ids="${e(JSON.stringify(datasetIds))}" ${sessionId && datasetIds.length && !busy ? '' : 'disabled'}>交给 FinGPT</button><button class="button primary" data-workbench-handoff="claw" data-source-session="${e(sessionId)}" data-dataset-ids="${e(JSON.stringify(datasetIds))}" ${sessionId && datasetIds.length && !busy ? '' : 'disabled'}>交给 Claw</button></div></section>${queryForm(section, capability, catalog, queryDraft, '', busy)}${queryResult(query)}`;
}
