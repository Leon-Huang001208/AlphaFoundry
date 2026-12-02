import {
  completionStamp,
  orderedProjects,
  recentNavigationSessions,
} from './conversation-navigation.mjs';
import { isRunning, sessionHash } from './core.mjs';
import { escapeHTML as e } from './markdown.mjs';
import { moduleKey, moduleTitle, secondaryEntries } from './module-navigation.mjs';
import { researchSessionPage } from './qa-navigation.mjs';
import { renderWorkflowPlan } from './capabilities.mjs';
import { renderResearchPanel } from './research-report.mjs';
import {
  filterGlobalSearch,
  primaryRailModel,
  renderLockedWorkflowSummary,
  renderPrimaryRail,
} from './shell.mjs';
import { renderActivities, renderDatasets, renderFiles, renderDelivery, statusText } from './views.mjs';

const PAGE_LABELS = {
  fingpt: 'FinGPT',
  claw: 'Claw',
  qa: 'FinGPT',
  specialist: '专业协作',
};

const SESSION_BADGE_LABELS = {
  claw: 'CLAW',
  qa: 'FinGPT',
  specialist: '专业协作',
};

export function searchResultsModel(query, sessions = [], skills = [], { native = null } = {}) {
  const queryText = String(query || '').trim();
  const isClawNative = native?.mode === 'claw';
  if (!queryText && !isClawNative) {
    return {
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
  }
  const current = isClawNative && native?.query === queryText;
  const nativeItems = current ? native.items || [] : [];
  const snippets = new Map(nativeItems.map((item) => [item.id, item.snippet]));
  const results = queryText
    ? filterGlobalSearch(
        query,
        native ? (sessions || []).filter((item) => item.mode === 'claw') : sessions,
        skills,
      )
    : (sessions || [])
        .filter((item) => item.mode === 'claw')
        .slice(0, 8)
        .map((item) => ({ kind: 'session', item }));
  const known = new Set(results.filter((row) => row.kind === 'session').map((row) => row.item.id));
  for (const item of nativeItems) {
    if (!known.has(item.id)) {
      results.push({ kind: 'session', item });
      known.add(item.id);
    }
  }

  const sessionRows = [];
  const capabilityRows = [];
  for (const { kind, item } of results) {
    if (kind === 'session') {
      sessionRows.push({
        id: String(item.id || ''),
        title: item.title || '未命名会话',
        href: sessionHash(item),
        pageLabel: PAGE_LABELS[researchSessionPage(item)] || '研究',
        snippet: snippets.has(item.id) ? String(snippets.get(item.id) || '') : undefined,
      });
    } else {
      const detailAttr =
        kind === 'tool'
          ? 'data-tool-detail'
          : kind === 'data'
            ? 'data-data-capability-detail'
            : kind === 'report-workflow'
              ? 'data-report-workflow-detail'
              : item.enabled === false
                ? 'data-skill-detail'
                : 'data-skill-shortcut';
      capabilityRows.push({
        kind,
        id: String(item.id || ''),
        name: String(item.name || ''),
        description: item.description || '此能力未提供描述。',
        detailAttr,
      });
    }
  }

  const hasResults = sessionRows.length > 0 || capabilityRows.length > 0;
  return {
    isClawNative,
    pending: Boolean(current && native.pending),
    error: current && native.error ? String(native.error) : '',
    unavailableCount: current && !native.pending && native.unavailable_count > 0 ? Number(native.unavailable_count) : 0,
    hasMore: Boolean(current && native.has_more),
    heading: !queryText && hasResults ? '最近 Claw 会话' : '',
    emptyText: !hasResults ? '没有匹配的真实会话或能力。' : '',
    sessions: sessionRows,
    capabilities: capabilityRows,
  };
}

export function topbarModel({
  secondaryOpen = false,
  route = null,
  page = 'fingpt',
  settingsSection = '',
  canManageNews = true,
  account = globalThis.__RWB_ACCOUNT__ || null,
  detail = null,
  runtimeLabel = '',
  runtime = null,
  search = '',
  sessions = [],
  skills = [],
  searchOpen = false,
  nativeSearch = null,
  contextOpen = false,
  nativeFinGPTEntry = false,
} = {}) {
  let runtimeStatus = null;
  if (runtime && (!runtime.connected || runtime.credential_configured === false)) {
    const [label, tone] = runtime.connected
      ? ['需要配置模型', 'warning']
      : runtime.health_check_passed
        ? ['研究服务连接中', 'warning']
        : ['研究服务不可用', 'danger'];
    runtimeStatus = {
      label,
      tone,
      title: String(runtime.message || runtimeLabel || label),
    };
  }
  const activeRoute = route || { page };
  const activePage = activeRoute.page || page;
  const moduleLabel = moduleTitle(activeRoute);
  let sectionLabel = '';
  if (!['fingpt', 'claw', 'qa', 'specialist'].includes(activePage)) {
    const activeEntry = secondaryEntries(activeRoute, { account, canManageNews, settingsSection })
      .find((entry) => entry.active);
    if (activeEntry?.label && activeEntry.label !== moduleLabel) {
      sectionLabel = activeEntry.label;
    }
  }
  const hasContextControl = Boolean(
    detail && ['fingpt', 'claw', 'qa', 'specialist'].includes(activePage),
  );
  return {
    secondaryOpen: Boolean(secondaryOpen),
    searchOpen: Boolean(searchOpen),
    searchQuery: String(search || ''),
    breadcrumb: moduleLabel ? { moduleLabel, sectionLabel } : null,
    hasContextControl,
    hasSidebarControl: !nativeFinGPTEntry,
    contextOpen: Boolean(contextOpen),
    runtimeStatus,
    searchResults: searchResultsModel(search, sessions, skills, { native: nativeSearch }),
  };
}

function toSessionRowModel(session, currentSessionId, openMenuId) {
  const active = currentSessionId === session.id;
  const busy = ['running', 'busy'].includes(session.status);
  const title = session.title || '未命名会话';
  const status = session.waitingForAnswer ? 'waiting_input' : session.status;
  const statusLabel = statusText(status);
  const glyph =
    status === 'waiting_input' || ['waiting_approval', 'awaiting_approval'].includes(status)
      ? 'question'
      : busy
        ? 'spinner'
        : status === 'completed'
          ? 'completedCircle'
          : ['failed', 'cancelled', 'interrupted'].includes(status)
            ? 'close'
            : 'history';
  const showStatusMarker = !(status === 'completed' && session.completionSeen);
  return {
    id: String(session.id || ''),
    href: sessionHash(session),
    title,
    statusLabel: statusLabel || '',
    glyph,
    isExecuting: Boolean(busy && status !== 'waiting_input'),
    showStatusMarker,
    active,
    menuOpen: openMenuId === session.id,
    historyWarning: session.history_warning ? String(session.history_warning) : undefined,
  };
}

export function sidebarModel({
  route = {},
  sessions = [],
  qaSessions = [],
  workspaces = [],
  selectedWorkspace = '',
  collapsed = false,
  mobileOpen = false,
  detail = null,
  navigation = null,
  openMenuId = null,
  canManageNews = true,
  settingsSection = '',
  account = globalThis.__RWB_ACCOUNT__ || null,
  nativeFinGPTEntry = false,
} = {}) {
  if (nativeFinGPTEntry) return { mode: 'hidden' };
  const page = route.page || 'fingpt';
  if (['qa', 'specialist'].includes(page)) {
    const specialist = page === 'specialist';
    const title = specialist ? '专业协作' : 'FinGPT';
    const selected = route.sessionId || null;
    const links = [
      { href: `#/${page}`, label: '新建研究', active: false },
      ...qaSessions.map((item) => ({
        href: sessionHash(item),
        label: item.title || '未命名研究',
        active: selected === item.id,
      })),
    ];
    return {
      mode: 'module',
      title,
      ariaLabel: `${title}历史`,
      navAriaLabel: `${title}历史`,
      listClassName: 'qa-history',
      emptyText: qaSessions.length ? '' : '暂无历史研究',
      links,
      collapsed: Boolean(collapsed),
      mobileOpen: Boolean(mobileOpen),
    };
  }

  if (!['fingpt', 'claw'].includes(page)) {
    const title = moduleTitle(route);
    const links = secondaryEntries(route, { account, canManageNews, settingsSection });
    return {
      mode: 'module',
      title,
      ariaLabel: `${title}子页面`,
      navAriaLabel: `${title}视图`,
      links,
      collapsed: Boolean(collapsed),
      mobileOpen: Boolean(mobileOpen),
    };
  }

  const s = navigation || {
    metadata: { mode: page, revision: 0, pinned: [], project_order: [] },
    projects: [],
    view: { expanded: [], limit: 10 },
    loaded: false,
  };
  const label = page === 'claw' ? 'Claw' : 'FinGPT';
  const sessionId = route.sessionId || null;
  const rows = sessions
    .filter((row) => row.mode === page && !row.deleted_at)
    .map((row) => {
      const current =
        row.id === detail?.id
          ? {
              ...row,
              status: detail.status || row.status,
              updated_at: detail.updated_at ?? row.updated_at,
              waitingForAnswer: Boolean(detail.questions?.length),
            }
          : row;
      return {
        ...current,
        completionSeen: s.view.seenCompletions?.[row.id] === completionStamp(current),
      };
    });
  const projects = orderedProjects(s.projects || [], s.metadata);
  const pinnedRaw = (s.metadata?.pinned || []).filter((item) =>
    item.kind === 'session'
      ? rows.some((row) => row.id === item.id)
      : projects.some((project) => project.id === item.id),
  );
  const pinnedProjectIds = new Set(
    pinnedRaw.filter((p) => p.kind === 'project').map((p) => p.id),
  );
  const pinnedSessionIds = new Set(
    pinnedRaw.filter((p) => p.kind === 'session').map((p) => p.id),
  );
  const recent = recentNavigationSessions(rows, projects, s.metadata);

  const toProjectModel = (project) => {
    const expanded = (s.view?.expanded || []).includes(project.id);
    const members = expanded
      ? rows
          .filter(
            (row) =>
              project.id !== 'default' &&
              (row.project_id || 'default') === project.id &&
              !pinnedSessionIds.has(row.id),
          )
          .map((row) => toSessionRowModel(row, sessionId, openMenuId))
      : [];
    return {
      id: String(project.id),
      name: String(project.name || ''),
      expanded,
      pinned: pinnedProjectIds.has(project.id),
      members,
    };
  };

  let projectMenu = null;
  if (s.menu) {
    const activeProject = projects.find((p) => p.id === s.menu);
    if (activeProject) {
      const isPinned = pinnedProjectIds.has(activeProject.id);
      projectMenu = {
        projectId: String(activeProject.id),
        projectName: String(activeProject.name || ''),
        group: isPinned ? 'pinned' : 'project',
        pinned: isPinned,
        position: s.menuPosition || { left: 76, top: 80 },
        busy: Boolean(s.busy),
        mode: page,
      };
    }
  }

  const pinnedItems = pinnedRaw
    .map((item) => {
      if (item.kind === 'project') {
        const proj = projects.find((p) => p.id === item.id);
        return proj ? { kind: 'project', id: proj.id, project: toProjectModel(proj) } : null;
      }
      const sess = rows.find((row) => row.id === item.id);
      return sess
        ? { kind: 'session', id: sess.id, session: toSessionRowModel(sess, sessionId, openMenuId) }
        : null;
    })
    .filter(Boolean);

  const unpinnedProjects = projects
    .filter((p) => !pinnedProjectIds.has(p.id))
    .map(toProjectModel);

  const limit = Number.isInteger(s.view?.limit) ? s.view.limit : 10;
  const recentSessions = recent
    .filter((row, index) => index < limit || isRunning(row.status))
    .map((row) => toSessionRowModel(row, sessionId, openMenuId));

  return {
    mode: 'conversation',
    page,
    label,
    collapsed: Boolean(collapsed),
    mobileOpen: Boolean(mobileOpen),
    clawView: route.clawView || 'sessions',
    workspaces: (workspaces || []).map((w) => ({ id: String(w.id), name: String(w.name || '') })),
    selectedWorkspace: String(selectedWorkspace || ''),
    hasDetail: Boolean(detail),
    busy: Boolean(s.busy),
    loaded: Boolean(s.loaded),
    error: String(s.error || ''),
    collapsedSections: [...(s.view?.collapsedSections || [])],
    pinnedItems,
    projects: unpinnedProjects,
    recentSessions,
    hasMoreRecent: recent.length > limit,
    projectMenu,
  };
}

export function contextPanelModel({
  detail,
  selectedTab = 'activity',
  mobileOpen = false,
  selectedPreview = null,
  busy = false,
  workflow = null,
  researchStage = null,
} = {}) {
  if (!detail) return null;
  const panelHtml = ['plan', 'evidence', 'notes', 'report'].includes(selectedTab)
    ? renderResearchPanel(detail, selectedTab, researchStage)
    : selectedTab === 'datasets'
      ? renderDatasets(detail?.id, detail?.datasets) ||
        '<p class="muted small context-empty">本会话暂无研究资料。</p>'
      : selectedTab === 'files'
        ? `<section class="context-section"><div class="section-heading"><h3>文件</h3>${detail ? `<button class="text-button" data-refresh-files ${busy ? 'disabled' : ''}>刷新</button>` : ''}</div>${renderFiles(detail?.files || [], selectedPreview, { blockReportExports: detail.research_quality?.status === 'invalid' })}</section>`
        : `${renderLockedWorkflowSummary(detail)}${renderDelivery(detail?.delivery)}${renderWorkflowPlan(workflow || detail.capability)}${renderActivities(detail)}`;
  const badgeLabel = SESSION_BADGE_LABELS[researchSessionPage(detail)] || 'FINGPT';
  return {
    mobileOpen: Boolean(mobileOpen),
    badgeLabel,
    selectedTab,
    panelHtml,
  };
}

export function renderLegacyShell({ className, topbar, rail, sidebar, page, context, overlays }) {
  return `<div class="${e(className)}">${topbar}<div class="navigation-column">${renderPrimaryRail(rail)}${sidebar}</div><main id="main" tabindex="-1"><div class="page-content">${page}</div></main>${context}</div>${overlays}`;
}

export { moduleKey, primaryRailModel };
