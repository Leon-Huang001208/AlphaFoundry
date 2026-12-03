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


function safeText(value, fallback = '') {
  return value == null ? fallback : String(value);
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function formatPct(value) {
  if (value == null || value === '') return '--';
  const num = Number(value);
  if (!Number.isFinite(num)) return String(value);
  return `${num > 0 ? '+' : ''}${num.toFixed(2)}%`;
}

function toneFromNumber(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num === 0) return 'flat';
  return num > 0 ? 'up' : 'down';
}

export function workspaceNoticesModel({ error = '', visibleErrors = [], success = '', labelFor = (k) => k } = {}) {
  const out = [];
  if (error) out.push({ id: 'err-main', tone: 'error', text: String(error) });
  for (const [name, msg] of asArray(visibleErrors)) {
    out.push({ id: `err-${name}`, tone: 'error', text: `${labelFor(name)}：${msg}` });
  }
  if (success) out.push({ id: 'ok-main', tone: 'success', text: String(success) });
  return out;
}

export function fingptWorkspaceModel({
  page = 'fingpt',
  accountNamespace = 'single-user',
  route = {},
  state = {},
  detail = state.detail || null,
  catalog = {},
  contextExpanded = false,
  notices = [],
  quickSkills = [],
  landingRecipes = [],
  specialist = null,
  qaMountHtml = '',
  answerFeedback = null,
  copiedTransient = '',
  slashOpen = false,
  slashItems = [],
  tabbitOpen = false,
  tabbitCandidates = [],
  composerMenu = null,
  clawCommandRows = [],
  questionDrafts = null,
  onSelectSession = undefined,
  onModelChange = undefined,
  onResearchDepthChange = undefined,
  onResearchAsOfChange = undefined,
  onResearchSourceChange = undefined,
  onSelectSkill = undefined,
  onSubmit = undefined,
  onCancel = undefined,
  onNewSession = undefined,
  onPromptChange = undefined,
  onRemoveAttachment = undefined,
  onConfirmSpecialist = undefined,
} = {}) {
  const sessionId = safeText(detail?.id || state.activeSessionId || '');
  const sessionTitle = safeText(detail?.title || state.activeSessionTitle || '');
  const rawSessions = asArray(catalog?.sessions).length ? asArray(catalog.sessions) : asArray(state.sessions);
  const sessions = rawSessions.map((s) => ({
    id: safeText(s?.id),
    title: safeText(s?.title || s?.name || s?.id || '未命名会话'),
    updatedAt: safeText(s?.updated_at || s?.updatedAt),
    mode: safeText(s?.mode || s?.kind),
    active: Boolean(sessionId && s?.id === sessionId),
  }));

  const rawMessages = asArray(detail?.messages).length
    ? asArray(detail.messages)
    : asArray(state.messages || state.rounds);
  const messages = rawMessages.map((msg, idx) => {
    const id = safeText(msg?.id || msg?.message_id || `msg-${idx}`);
    const role = msg?.role === 'user' || msg?.role === 'system' ? msg.role : 'assistant';
    const citations = asArray(msg?.citations).map((c, cIdx) => ({
      id: safeText(c?.id || `${id}-cit-${cIdx}`),
      title: safeText(c?.title || c?.label || c?.url || '引用来源'),
      source: safeText(c?.source || c?.publisher),
      href: c?.href || c?.url ? safeText(c.href || c.url) : undefined,
      publishedAt: safeText(c?.published_at || c?.publishedAt),
      snippet: safeText(c?.snippet || c?.summary),
    }));
    const artifacts = asArray(msg?.artifacts).map((a, aIdx) => ({
      id: safeText(a?.id || `${id}-art-${aIdx}`),
      title: safeText(a?.title || a?.name || '研究产物'),
      kind: safeText(a?.kind),
      format: safeText(a?.format),
      href: a?.href || a?.url ? safeText(a.href || a.url) : undefined,
      summary: safeText(a?.summary),
      previewText: safeText(a?.preview_text || a?.previewText),
      downloadName: safeText(a?.download_name || a?.downloadName),
    }));
    const toolSteps = asArray(msg?.tool_steps || msg?.toolSteps || msg?.steps).map((s, sIdx) => ({
      id: safeText(s?.id || `${id}-step-${sIdx}`),
      name: safeText(s?.name || s?.tool || s?.title || '工具调用'),
      status: safeText(s?.status || 'done'),
      summary: safeText(s?.summary || s?.output_summary),
      detail: safeText(s?.detail),
    }));
    const charts = asArray(msg?.charts).map((ch, chIdx) => ({
      id: safeText(ch?.id || `${id}-chart-${chIdx}`),
      title: safeText(ch?.title),
      kind: ch?.option ? 'echarts' : 'bar',
      labels: asArray(ch?.labels).map((l) => safeText(l)),
      series: asArray(ch?.series),
      option: ch?.option || undefined,
      caption: safeText(ch?.caption),
    }));
    const feedbackValue =
      (answerFeedback && typeof answerFeedback.get === 'function' ? answerFeedback.get(id) : answerFeedback?.[id]) ||
      msg?.feedback ||
      '';
    return {
      id,
      role,
      title: safeText(msg?.title),
      content: safeText(msg?.content || msg?.text || msg?.answer || ''),
      thinking: safeText(msg?.thinking || msg?.reasoning),
      timestamp: safeText(msg?.timestamp || msg?.created_at),
      streaming: Boolean(msg?.streaming),
      stopped: Boolean(msg?.stopped),
      error: msg?.error ? safeText(msg.error) : undefined,
      feedback: ['good', 'bad', 'up', 'down'].includes(feedbackValue) ? feedbackValue : '',
      modelLabel: safeText(msg?.model || msg?.modelLabel),
      citations,
      artifacts,
      toolSteps,
      charts,
      packs: asArray(msg?.packs),
      approvals: asArray(msg?.approvals),
    };
  });

  const rawModelInput = asArray(catalog?.models).length ? asArray(catalog.models) : asArray(state.models);
  const modelOptions = [];
  for (const entry of rawModelInput) {
    if (entry && typeof entry === 'object' && Array.isArray(entry.models)) {
      for (const m of entry.models) {
        const modelId = safeText(typeof m === 'string' ? m : m?.id || m?.name || m?.value);
        if (!modelId) continue;
        modelOptions.push({
          value: JSON.stringify({ provider: entry.provider || 'default', model: modelId }),
          label: safeText(typeof m === 'string' ? m : m?.name || m?.label || modelId),
          disabled: Boolean(m?.disabled),
        });
      }
    } else if (entry) {
      modelOptions.push({
        value: safeText(typeof entry === 'string' ? entry : entry?.id || entry?.value || entry?.name),
        label: safeText(typeof entry === 'string' ? entry : entry?.label || entry?.name || entry?.id),
        disabled: Boolean(entry?.disabled),
      });
    }
  }
  const activeRuntimeModel = safeText(catalog?.runtime?.model || state.model || '');
  const matchedModelOption = modelOptions.find(
    (opt) => opt.value === activeRuntimeModel || opt.label === activeRuntimeModel || opt.value.includes(`"model":"${activeRuntimeModel}"`),
  );
  if (!modelOptions.length) {
    modelOptions.push({ value: activeRuntimeModel || 'default', label: activeRuntimeModel || '默认模型' });
  }

  const resolvedQuickSkills = asArray(quickSkills).length
    ? asArray(quickSkills)
    : asArray(catalog?.capabilities)
        .filter((c) => !c?.kind || c.kind === 'skill')
        .map((c) => ({
          id: safeText(c?.id),
          label: safeText(c?.name || c?.title || c?.id),
          prompt: safeText(c?.description || ''),
          active: Boolean(state.capability?.id && state.capability.id === c?.id),
        }));

  const streaming = Boolean(
    state.streaming ||
      state.busy ||
      state.stopping ||
      (detail &&
        (['running', 'queued', 'cancelling'].includes(detail.status) || detail.can_cancel || detail.can_recheck_stop)),
  );

  const researchDepthOptions = [
    { value: 'quick', label: '快速分析' },
    { value: 'deep', label: '深度研究' },
    { value: 'agent', label: 'Agent 协作' },
    { value: 'specialist', label: '专家深研' },
  ];
  const validModes = new Set(['quick', 'deep', 'agent', 'specialist']);
  const resolvedResearchMode = validModes.has(state.researchMode)
    ? state.researchMode
    : validModes.has(state.researchDepth)
      ? state.researchDepth
      : 'quick';

  const validSources = new Set(['datahub', 'web', 'uploads']);
  const researchSourceOptions = [
    { value: 'datahub', label: 'DataHub' },
    { value: 'web', label: '网页检索' },
    { value: 'uploads', label: '上传资料' },
  ];
  const rawScopes = Array.isArray(state.sourceScope)
    ? state.sourceScope.filter((s) => validSources.has(s))
    : typeof state.researchSourceScope === 'string' && validSources.has(state.researchSourceScope)
      ? [state.researchSourceScope]
      : [];
  const researchSourceScopes = rawScopes.length ? rawScopes : ['datahub', 'web'];

  const rawPendingQuestion = asArray(detail?.questions).find(
    (q) => q && (q.status === 'pending' || (!q.answered && q.status !== 'submitted' && q.status !== 'dismissed')),
  );
  const questionDraftState =
    rawPendingQuestion && questionDrafts && typeof questionDrafts.get === 'function'
      ? questionDrafts.get(JSON.stringify([String(sessionId || ''), String(rawPendingQuestion.id || '')])) || null
      : null;
  const qItems = asArray(rawPendingQuestion?.items);
  const qIndex = questionDraftState && Number.isInteger(questionDraftState.index)
    ? Math.max(0, Math.min(questionDraftState.index, Math.max(0, qItems.length - 1)))
    : 0;
  const mappedPendingQuestion = state.pendingQuestionnaire || (rawPendingQuestion
    ? {
        id: safeText(rawPendingQuestion.id),
        title: safeText(rawPendingQuestion.title || rawPendingQuestion.header || '研究确认'),
        subtitle: safeText(rawPendingQuestion.subtitle || ''),
        status: 'pending',
        activeIndex: qIndex,
        collapsed: Boolean(questionDraftState?.collapsed),
        steps: qItems.map((item, idx) => {
          const itemDraft = questionDraftState?.items?.[idx] || {};
          return {
            id: safeText(item?.id || `q-${idx}`),
            question: safeText(item?.question || item?.header || `问题 ${idx + 1}`),
            multiSelect: item?.multiSelect === true,
            options: asArray(item?.options).map((opt) => ({
              value: safeText(opt?.label || opt?.value),
              label: safeText(opt?.label || opt?.value),
              description: safeText(opt?.description || ''),
            })),
            selected: asArray(itemDraft.selected).map((v) => safeText(v)),
            custom: safeText(itemDraft.custom || ''),
            skipped: Boolean(itemDraft.skipped),
          };
        }),
        fields: qItems.map((item, idx) => ({
          id: safeText(item?.id || `q-${idx}`),
          label: safeText(item?.question || item?.header || `问题 ${idx + 1}`),
          type: 'select',
          options: asArray(item?.options).map((opt) => ({
            value: safeText(opt?.label || opt?.value),
            label: safeText(opt?.label || opt?.value),
          })),
        })),
      }
    : null);

  const sessionApprovals = asArray(detail?.approvals || state.approvals).map((a, idx) => ({
    id: safeText(a?.id || `approval-${idx}`),
    title: safeText(a?.title || '需要你的授权'),
    detail: safeText(a?.detail || ''),
    risk: safeText(a?.risk || ''),
    status: a?.status || 'pending',
  }));

  const resolvedClawCommands = asArray(clawCommandRows).length
    ? asArray(clawCommandRows).map((r, idx) => ({
        id: safeText(r?.value || r?.id || `cm-${idx}`),
        label: safeText(r?.label || r?.title || r?.value || '指令'),
        description: safeText(r?.description || r?.meta || ''),
        disabled: Boolean(r?.disabled),
      }))
    : asArray(state.clawCommandItems);

  const resolvedSlashItems = asArray(slashItems).length
    ? asArray(slashItems)
    : asArray(state.slashItems).length
      ? asArray(state.slashItems)
      : asArray(catalog?.capabilities).map((c) => ({
          id: safeText(c?.id),
          label: safeText(c?.name || c?.title || c?.id),
          command: c?.slug ? `/${safeText(c.slug)}` : undefined,
          description: safeText(c?.description || ''),
        }));
  const resolvedTabbitItems = asArray(tabbitCandidates).length
    ? asArray(tabbitCandidates).map((t, idx) => ({
        id: safeText(t?.tab_id ?? t?.id ?? `tab-${idx}`),
        label: safeText(t?.title || t?.url || '标签页'),
        description: safeText(t?.url || ''),
      }))
    : asArray(state.tabbitItems);

  const pageTitle =
    page === 'qa'
      ? '机构投研快问 (QA)'
      : page === 'specialist'
        ? '专家深度研究 (Specialist)'
        : page === 'claw'
          ? 'Claw 协作会话'
          : 'FinGPT 机构投研对话';

  return {
    page,
    accountNamespace: safeText(accountNamespace || 'single-user'),
    routeHash: safeText(route?.raw || ''),
    title: pageTitle,
    subtitle: safeText(state.sessionSubtitle || ''),
    notices,
    sessionId,
    sessionTitle,
    sessionModel: safeText(detail?.model || activeRuntimeModel || ''),
    contextExpanded: Boolean(contextExpanded),
    canUpgrade: Boolean(detail && detail.mode !== 'claw'),
    upgradeDisabled: Boolean(state.busy || ['running', 'queued', 'cancelling'].includes(detail?.status)),
    sendDisabled: Boolean(state.busy || state.loading || (route?.sessionId && !detail)),
    sessions,
    messages,
    streaming,
    busy: Boolean(state.busy || state.stopping),
    loading: Boolean(state.loading || state.loadingSession),
    error: state.sessionError
      ? safeText(state.sessionError)
      : route?.sessionId && !detail && !state.loading
        ? '暂时无法读取这个会话，请检查连接后重试。'
        : null,
    draft: safeText(state.draft || ''),
    composerKey: safeText(accountNamespace || 'single-user'),
    model: safeText(matchedModelOption?.value || modelOptions[0]?.value || 'default'),
    modelOptions,
    researchDepth: resolvedResearchMode,
    researchDepthOptions,
    researchAsOf: safeText(state.researchAsOf || ''),
    researchSourceScope: researchSourceScopes[0],
    researchSourceScopes,
    researchSourceOptions,
    selectedSkill: safeText(state.skillId || state.selectedSkill || state.capability?.id || ''),
    skillOptions: asArray(catalog?.capabilities || state.skills).map((s) => ({
      value: safeText(s?.id || s?.name),
      label: safeText(s?.label || s?.title || s?.name || s?.id),
    })),
    quickSkills: resolvedQuickSkills,
    slashMenuOpen: Boolean(slashOpen || state.slashMenuOpen),
    slashQuery: safeText(state.slashQuery || ''),
    slashItems: resolvedSlashItems,
    tabbitMenuOpen: Boolean(tabbitOpen || state.tabbitMenuOpen),
    tabbitItems: resolvedTabbitItems,
    clawCommandsOpen: Boolean(composerMenu?.entry || state.clawCommandsOpen),
    clawCommandItems: resolvedClawCommands,
    clawCommandView: safeText(composerMenu?.view || 'root'),
    clawCommandQuery: safeText(composerMenu?.query || ''),
    copiedTransient: safeText(copiedTransient || ''),
    attachments: asArray(state.attachments).map((att, idx) => ({
      id: safeText(att?.id || `att-${idx}`),
      name: safeText(att?.name || att?.filename || '附件'),
      sizeLabel: safeText(att?.sizeLabel || ''),
      kind: safeText(att?.kind || ''),
    })),
    specialist,
    landingRecipes: asArray(landingRecipes),
    researchAttention: asArray(state.researchAttention),
    approvals: sessionApprovals,
    pendingQuestionnaire: mappedPendingQuestion,
    historyQuestionnaires: asArray(state.historyQuestionnaires),
    qaRouteQuery: safeText(route?.qaQuery || ''),
    qaMountHtml,
    onSelectSession,
    onModelChange,
    onResearchDepthChange,
    onResearchAsOfChange,
    onResearchSourceChange,
    onSelectSkill,
    onSubmit,
    onCancel,
    onNewSession,
    onPromptChange,
    onRemoveAttachment,
    onConfirmSpecialist,
  };
}

export function marketWorkspaceModel({
  route = {},
  state = {},
  marketController = null,
  dashboard = {},
  notices = [],
} = {}) {
  const view = ['dashboard', 'overview', 'quotes', 'sectors', 'calendar', 'workbench'].includes(route?.marketView)
    ? route.marketView
    : 'dashboard';
  const tabs = [
    { id: 'dashboard', label: '三市看板', href: '#/market?view=dashboard', active: view === 'dashboard' },
    { id: 'overview', label: '市场总览', href: '#/market?view=overview', active: view === 'overview' },
    { id: 'quotes', label: '实时行情', href: '#/market?view=quotes', active: view === 'quotes' },
    { id: 'sectors', label: '板块热图', href: '#/market?view=sectors', active: view === 'sectors' },
    { id: 'calendar', label: '财经日历', href: '#/market?view=calendar', active: view === 'calendar' },
    { id: 'workbench', label: '每日工作流', href: '#/market?view=workbench', active: view === 'workbench' },
  ];

  const mkt = marketController?.legacy?.state || state.market || {};
  const terminal = state.marketTerminal || {};
  const calendar = marketController?.calendar?.state || state.marketCalendar || {};
  const daily = state.marketDaily || {};
  const sections = mkt.snapshot?.sections || {};

  const overviewPayload = mkt.overview || terminal.overview || sections.quotes?.summary || {};
  const rawBreadth = overviewPayload.breadth || {};
  const advancers = rawBreadth.advancers ?? rawBreadth.up;
  const decliners = rawBreadth.decliners ?? rawBreadth.down;
  const overviewMetrics = [];
  if (advancers != null || decliners != null) {
    overviewMetrics.push({
      label: '涨跌家数',
      value: `${advancers ?? 0} / ${decliners ?? 0}`,
      tone: (advancers ?? 0) >= (decliners ?? 0) ? 'up' : 'down',
    });
  }
  const turnover = overviewPayload.turnover ?? overviewPayload.amount;
  if (turnover != null) {
    overviewMetrics.push({ label: '两市成交额', value: safeText(turnover) });
  }
  for (const item of asArray(overviewPayload.metrics)) {
    overviewMetrics.push({
      label: safeText(item?.label),
      value: safeText(item?.value),
      change: safeText(item?.change),
      tone: item?.tone || 'default',
    });
  }

  const quotesList = asArray(mkt.quotes?.items).length
    ? asArray(mkt.quotes.items)
    : asArray(mkt.quotes?.rows || mkt.quotes || sections.quotes?.rows);
  const quotesColumns = [
    { key: 'code', label: '代码', sortable: true },
    { key: 'name', label: '名称', sortable: true },
    { key: 'price', label: '最新价', align: 'right', sortable: true },
    { key: 'change_pct', label: '涨跌幅', align: 'right', sortable: true },
    { key: 'volume', label: '成交量', align: 'right', sortable: true },
  ];
  const mapRow = (item, idx) => {
    const assetId = safeText(item?.asset || item?.symbol || item?.code || '');
    const symbol = assetId || `row-${idx}`;
    const pct = item?.change_pct ?? item?.changePct ?? item?.pct;
    return {
      id: symbol,
      symbol,
      href: assetId ? `#/assets/${encodeURIComponent(assetId)}` : undefined,
      cells: {
        code: symbol,
        name: safeText(item?.name || symbol),
        price: item?.price != null ? safeText(item.price) : '--',
        change_pct: formatPct(pct),
        volume: item?.volume != null ? safeText(item.volume) : '--',
      },
      toneMap: { change_pct: toneFromNumber(pct), changePct: toneFromNumber(pct) },
    };
  };

  const sectorKind = mkt.kind === 'concept' ? 'concept' : mkt.heatmapMode === 'concept' ? 'concept' : 'industry';
  const sectorPeriod = safeText(mkt.period || mkt.heatmapPeriod || 'today');
  const rawHeatmap = asArray(mkt.sectors?.items).length
    ? asArray(mkt.sectors.items)
    : asArray(sections[sectorKind]?.rows || overviewPayload.sectors || mkt.heatmap);
  const heatmapTiles = rawHeatmap.map((tile, idx) => ({
    id: safeText(tile?.board_id || tile?.id || tile?.code || `sector-${idx}`),
    name: safeText(tile?.name || tile?.sector || '板块'),
    changePct: formatPct(tile?.change_pct ?? tile?.changePct),
    valueLabel: safeText(tile?.net_inflow ?? tile?.main_net ?? tile?.amount ?? ''),
    tone: toneFromNumber(tile?.change_pct ?? tile?.changePct),
    href: '#/market?view=sectors',
  }));

  const flowRowsRaw = asArray(sections[`flows:${sectorKind}:${sectorPeriod}`]?.rows);
  const sectorFlowColumns = asArray(mkt.sectorFlowColumns).length
    ? asArray(mkt.sectorFlowColumns)
    : flowRowsRaw.length
      ? [
          { key: 'name', label: '板块' },
          { key: 'changePct', label: '涨跌幅', align: 'right' },
          { key: 'mainNet', label: '主力净流入', align: 'right' },
        ]
      : [];
  const sectorFlowRows = asArray(mkt.sectorFlowRows).length
    ? asArray(mkt.sectorFlowRows)
    : flowRowsRaw.map((r, idx) => ({
        id: safeText(r?.board_id || `flow-${idx}`),
        cells: {
          name: safeText(r?.name || r?.board_id || '板块'),
          changePct: formatPct(r?.change_pct),
          mainNet: r?.main_net != null ? safeText(r.main_net) : '--',
        },
      }));

  const calendarColumns = [
    { key: 'date', label: '日期' },
    { key: 'market', label: '市场' },
    { key: 'category', label: '分类' },
    { key: 'title', label: '事件' },
    { key: 'impact', label: '重要性' },
  ];
  const calendarDayItems = asArray(calendar.events?.days).flatMap((d) =>
    asArray(d?.items).map((ev) => ({ ...(ev && typeof ev === 'object' ? ev : {}), date: ev?.date || d?.date })),
  );
  const calendarRawItems = calendarDayItems.length
    ? calendarDayItems
    : asArray(calendar.events?.items || calendar.items || calendar.events);
  const calendarRows = calendarRawItems.map((ev, idx) => ({
    id: safeText(ev?.id || `cal-${idx}`),
    cells: {
      date: safeText(ev?.date || ev?.published_at || ev?.occurrence_start || '--'),
      market: safeText(ev?.market || '--'),
      category: safeText(ev?.category || '--'),
      title: safeText(ev?.title || ev?.name || ev?.event || '事件'),
      impact: safeText(ev?.impact || ev?.importance || '--'),
    },
  }));

  const calendarCategory = safeText(calendar.category || 'economic');
  const calendarCategoryOptions = [
    { value: 'economic', label: '经济数据' },
    { value: 'ipo', label: '新股发行' },
    { value: 'notify', label: '交易提醒' },
    { value: 'report', label: '财报发行' },
    { value: 'inst', label: '机构交易' },
  ];
  const calendarMarketOptions = [
    { value: 'all', label: '全部市场' },
    { value: 'ab', label: 'A股' },
    { value: 'hk', label: '港股' },
    { value: 'us', label: '美股' },
  ];
  const calendarSubtypeOptions =
    calendarCategory === 'ipo'
      ? [
          { value: 'ipo_listed', label: '今日上市' },
          { value: 'ipo_subscribe', label: '今日申购' },
          { value: 'ipo_lottery', label: '中签公布' },
        ]
      : calendarCategory === 'notify'
        ? [
            { value: 'notify_attend', label: '股东大会' },
            { value: 'notify_divide', label: '分红派息' },
            { value: 'notify_suspend', label: '停复牌' },
            { value: 'notify_contract', label: '重大经营合同' },
          ]
        : [];

  let resolvedDailyStatus = daily.status || null;
  if (view === 'workbench' && typeof marketController?.bootstrap?.render === 'function') {
    const html = String(marketController.bootstrap.render() || '');
    const stripTags = (s) => safeText(String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));
    const groupMeta = [
      { id: 'events', title: '事件与交易日历' },
      { id: 'scores', title: '六维研究证据' },
    ];
    const groups = [];
    const blocks = html.split('<section class="md-initial-group"').slice(1);
    blocks.forEach((blk, idx) => {
      const meta = groupMeta[idx] || { id: idx === 0 ? 'events' : 'scores', title: '工作流分组' };
      const titleMatch = /<h3>(.*?)<\/h3>/s.exec(blk);
      const detailMatch = /<h3>.*?<\/h3><p>(.*?)<\/p>/s.exec(blk);
      const statusMatch = /<p role="status">(.*?)<\/p>/s.exec(blk);
      const previewBtnMatch = /<button[^>]*data-market-daily-action="preview"[^>]*>/i.exec(blk);
      const executeBtnMatch = /<button[^>]*data-market-daily-action="execute"[^>]*>(.*?)<\/button>/is.exec(blk);
      const rangeMatch = /<p>(核对范围：.*?)<\/p>/s.exec(blk);
      const liMatches = [...blk.matchAll(/<li>(.*?)<\/li>/gs)];
      groups.push({
        id: blk.includes('data-market-daily-group="scores"') ? 'scores' : meta.id,
        title: titleMatch ? stripTags(titleMatch[1]) : meta.title,
        detail: detailMatch ? stripTags(detailMatch[1]) : '',
        stage: 'live',
        message: statusMatch ? stripTags(statusMatch[1]) : '',
        canPreview: Boolean(previewBtnMatch && !/\bdisabled\b/i.test(previewBtnMatch[0])),
        canExecute: Boolean(executeBtnMatch && !/\bdisabled\b/i.test(executeBtnMatch[0])),
        executeLabel: executeBtnMatch ? stripTags(executeBtnMatch[1]) : '执行一次性导入',
        rangeText: rangeMatch ? stripTags(rangeMatch[1]) : undefined,
        items: liMatches.map((m) => ({ label: stripTags(m[1]), detail: '' })),
      });
    });
    if (groups.length) {
      resolvedDailyStatus = {
        state: groups.some((g) => g.canExecute) ? 'ready' : 'idle',
        summary: '预检先核对来源与缺口；确认后才导入。这里不会启用采集日程或正式评分。',
        groups,
      };
    }
  }

  const filters = mkt.filters || {};
  const limit = Number(filters.limit || 50);
  const offset = Number(filters.offset || 0);
  const quotesTotalCount = Number(mkt.quotes?.total ?? mkt.quotesTotalCount ?? quotesList.length);
  const quotesTotalPages = Math.max(1, Number(mkt.quotesTotalPages || Math.ceil(quotesTotalCount / limit)));
  const quotesPage = Number(mkt.quotesPage || Math.floor(offset / limit) + 1);

  return {
    marketView: view,
    title: tabs.find((t) => t.id === view)?.label || '市场行情工作台',
    subtitle: '跨市场指数、行业资金与财经日历协同看板',
    notices,
    loading: Boolean(view === 'dashboard' ? dashboard.loading : view === 'calendar' ? calendar.loading : mkt.loading && !mkt.snapshot),
    error: view === 'dashboard' ? dashboard.error : view === 'calendar' ? (calendar.error ? safeText(calendar.error) : null) : mkt.error ? safeText(mkt.error) : null,
    updatedAt: dashboard.updatedAt || safeText(mkt.updatedAt || mkt.snapshot?.market_state?.trade_date || ''),
    replayDate: dashboard.replayDate || null,
    replayMode: Boolean(dashboard.replayMode),
    selectedIndexCode: dashboard.selectedIndexCode || null,
    selectedEventId: dashboard.selectedEventId || null,
    selectedEvent: dashboard.selectedEvent || null,
    tabs,
    indices: dashboard.indices || [],
    detailIndex: dashboard.detailIndex || null,
    timelineDays: dashboard.timelineDays || [],
    dayEvents: dashboard.dayEvents || [],
    calendarMonthLabel: dashboard.calendarMonthLabel || '',
    eventsExpanded: Boolean(dashboard.eventsExpanded),
    dayExpanded: Boolean(dashboard.dayExpanded),
    overviewMetrics,
    overviewChart: terminal.chartPanel || null,
    styleMatrix: asArray(terminal.styleMatrix),
    gainers: asArray(overviewPayload.gainers).map(mapRow),
    losers: asArray(overviewPayload.losers).map(mapRow),
    heatmapMode: sectorKind,
    heatmapPeriod: sectorPeriod,
    heatmapTiles,
    sectorFlowColumns,
    sectorFlowRows,
    marketFlowColumns: asArray(mkt.marketFlowColumns),
    marketFlowHistory: asArray(mkt.marketFlowHistory),
    quotesQuery: safeText(mkt.draftSearch ?? filters.search ?? mkt.quotesQuery ?? ''),
    quotesMarket: safeText(filters.exchange || mkt.quotesMarket || 'all'),
    quotesBoard: safeText(filters.board || mkt.quotesBoard || 'all'),
    quotesSortKey: safeText(filters.sort || mkt.quotesSortKey || ''),
    quotesSortDir: (filters.direction || mkt.quotesSortDir) === 'asc' ? 'asc' : 'desc',
    quotesColumns,
    quotesRows: quotesList.map(mapRow),
    quotesPage,
    quotesTotalPages,
    quotesTotalCount,
    calendarMode: calendar.mode === 'month' ? 'month' : 'week',
    calendarCategory,
    calendarMarket: safeText(calendar.market || 'all'),
    calendarSubtype: safeText(calendar.subtype || 'ipo_listed'),
    calendarCategoryOptions,
    calendarMarketOptions,
    calendarSubtypeOptions,
    calendarColumns,
    calendarRows,
    calendarMonthCells: asArray(calendar.monthCells),
    dailyStatus: resolvedDailyStatus,
  };
}

export function assetWorkspaceModel({
  section = 'assets',
  accountNamespace = 'single-user',
  draftInstanceId = 'default',
  route = {},
  state = {},
  assetState = {},
  assetNewsState = null,
  workbenchQueries = [],
  dataCatalog = {},
  notices = [],
  onSelectTopic = undefined,
  onSelectSymbol = undefined,
  onRefresh = undefined,
  onHandoffToFinGPT = undefined,
} = {}) {
  const observation = assetState.observation || null;
  const rows = assetState.rows || {};
  const symbol = safeText(route?.asset || observation?.asset || '');
  const assetType = safeText(route?.assetType || observation?.asset_type || 'stock');
  const activeTopic = ['overview', 'financials', 'capital', 'holders', 'news', 'announcements', 'materials', 'research'].includes(
    route?.assetView,
  )
    ? route.assetView
    : 'overview';
  const makeTopicHref = (topic) =>
    symbol ? `#/assets?asset=${encodeURIComponent(symbol)}&asset_type=${encodeURIComponent(assetType)}&view=${topic}` : `#/assets?view=${topic}`;
  const topicTabs = [
    { id: 'overview', label: '概览', href: makeTopicHref('overview'), active: activeTopic === 'overview' },
    { id: 'financials', label: '财务', href: makeTopicHref('financials'), active: activeTopic === 'financials' },
    { id: 'capital', label: '资金', href: makeTopicHref('capital'), active: activeTopic === 'capital' },
    { id: 'holders', label: '股东', href: makeTopicHref('holders'), active: activeTopic === 'holders' },
    { id: 'news', label: '资讯', href: makeTopicHref('news'), active: activeTopic === 'news' },
    { id: 'announcements', label: '公告', href: makeTopicHref('announcements'), active: activeTopic === 'announcements' },
    { id: 'materials', label: '资料', href: makeTopicHref('materials'), active: activeTopic === 'materials' },
    { id: 'research', label: '研报', href: makeTopicHref('research'), active: activeTopic === 'research' },
  ];

  const overviewRow = asArray(rows.overview)[0] || {};
  const assetName = safeText(overviewRow.name || overviewRow['简称'] || observation?.name || symbol || '资产工作台');
  const quoteMetrics = [];
  if (overviewRow.price != null) quoteMetrics.push({ label: '最新价', value: safeText(overviewRow.price) });
  if (overviewRow.change_pct != null) {
    quoteMetrics.push({
      label: '涨跌幅',
      value: formatPct(overviewRow.change_pct),
      tone: toneFromNumber(overviewRow.change_pct),
    });
  }
  if (overviewRow.pe_ttm != null) quoteMetrics.push({ label: 'PE(TTM)', value: safeText(overviewRow.pe_ttm) });
  if (overviewRow.pb != null) quoteMetrics.push({ label: 'PB', value: safeText(overviewRow.pb) });

  const topicBlocks = [];
  const pushTableBlock = (id, title, list) => {
    const arr = asArray(list);
    if (!arr.length) return;
    const keys = Object.keys(arr[0]).slice(0, 6);
    topicBlocks.push({
      id,
      title,
      columns: keys.map((k) => ({ key: k, label: k })),
      rows: arr.slice(0, 50).map((row, idx) => ({
        id: `${id}-${idx}`,
        cells: Object.fromEntries(keys.map((k) => [k, safeText(row?.[k], '--')])),
      })),
    });
  };

  if (activeTopic === 'capital') {
    pushTableBlock('capital-activity', '资金流向明细', rows.activity || rows.capital);
    pushTableBlock('capital-margin', '融资融券明细', rows.margin);
  } else if (activeTopic === 'holders') {
    pushTableBlock('holders-summary', '股东结构汇总', rows.holders);
    pushTableBlock('holders-details', '十大股东明细', rows.holder_details);
  } else if (activeTopic === 'announcements') {
    pushTableBlock('announcements-list', '公司公告与事件', rows.events || rows.announcements);
  } else if (activeTopic === 'news') {
    const newsItems = asArray(assetNewsState?.items);
    if (newsItems.length) {
      topicBlocks.push({
        id: 'news-items',
        title: '相关资讯',
        items: newsItems.slice(0, 30).map((item, idx) => ({
          id: safeText(item?.id || `news-${idx}`),
          title: safeText(item?.title || '资讯'),
          meta: safeText(item?.published_at || item?.source || ''),
          summary: safeText(item?.summary || ''),
          href: item?.url || item?.href ? safeText(item.url || item.href) : undefined,
        })),
      });
    }
  } else {
    const topicLabel = topicTabs.find((t) => t.id === activeTopic)?.label || '专题';
    pushTableBlock(`${activeTopic}-table`, `${topicLabel}明细`, rows[activeTopic]);
  }

  const lists = asArray(assetState.watchlists).length ? asArray(assetState.watchlists) : asArray(state.watchlists);
  const rawWatchlistItems = asArray(assetState.watchlistItems).length
    ? asArray(assetState.watchlistItems)
    : lists.flatMap((l) => asArray(l?.items).map((item) => ({ ...item, listName: l?.name })));

  const resolvedSection = ['assets', 'indexes', 'funds', 'bonds'].includes(section) ? section : 'assets';
  const sectionCapabilities = asArray(dataCatalog?.capabilities).filter((cap) => {
    if (resolvedSection === 'indexes') return ['index_data', 'market_bars'].includes(cap?.id);
    if (resolvedSection === 'funds') return cap?.id === 'fund_data';
    return false;
  });
  const latestSectionQuery = asArray(workbenchQueries)
    .filter((q) => q?.section === resolvedSection)
    .reduce((acc, item) => (!acc || (item.created_at || '') > (acc.created_at || '') ? item : acc), null);
  const workbenchItems = asArray(
    latestSectionQuery?.previewRows || state.workbench?.items || state.workbench?.rows,
  );
  const personalNotesRaw = asArray(assetState.personalNotes || assetState.notes).filter(
    (n) => !symbol || !n?.asset || n.asset === symbol,
  );
  const alertsRaw = asArray(assetState.alerts).filter((a) => !symbol || !a?.asset || a.asset === symbol);
  const notificationsRaw = asArray(assetState.notifications).filter(
    (nt) => !symbol || !nt?.asset || nt.asset === symbol,
  );

  return {
    section: resolvedSection,
    accountNamespace: safeText(accountNamespace || 'single-user'),
    draftInstanceId: safeText(draftInstanceId || `${accountNamespace || 'single-user'}:${resolvedSection}`),
    symbol,
    assetType,
    assetIdentity: `${assetType}:${symbol}`,
    assetName,
    marketLabel: safeText(overviewRow.market || observation?.market || ''),
    observationId: safeText(observation?.id || ''),
    activeTopic,
    title: resolvedSection === 'assets' ? assetName : resolvedSection === 'indexes' ? '指数研究工作台' : resolvedSection === 'funds' ? '基金与 ETF 工作台' : '债券研究工作台',
    subtitle: resolvedSection === 'assets' ? 'K 线图谱、财务资金专题与研究笔记联动' : '跨品类标的检索与 FinGPT 协同研究',
    notices,
    loading: Boolean(assetState.loading),
    error: assetState.error ? safeText(assetState.error) : assetState.errors?.workspace ? safeText(assetState.errors.workspace) : null,
    listDrawerOpen: Boolean(assetState.listDrawerOpen),
    moreMenuOpen: Boolean(assetState.moreMenuOpen),
    listsJson: JSON.stringify(lists.map((l) => ({ id: l?.id, name: l?.name }))),
    watchlists: lists.map((l) => ({ id: safeText(l?.id), name: safeText(l?.name || l?.id) })),
    watchlistNames: lists.map((l) => safeText(l?.name || l?.id)).filter(Boolean),
    activeListName: safeText(assetState.activeListName || lists[0]?.name || ''),
    watchlistItems: rawWatchlistItems.map((w) => ({
      symbol: safeText(w?.symbol || w?.asset),
      name: safeText(w?.name || w?.symbol || w?.asset),
      market: safeText(w?.market),
      price: w?.price != null ? safeText(w.price) : undefined,
      changePct: w?.change_pct != null ? formatPct(w.change_pct) : undefined,
      tone: toneFromNumber(w?.change_pct),
      active: (w?.symbol || w?.asset) === symbol,
      listName: safeText(w?.listName || ''),
    })),
    quoteMetrics,
    windMetrics: asArray(assetState.windMetrics),
    windMetricsOpen: Boolean(assetState.windMetricsOpen),
    topicTabs,
    topicBlocks,
    topicLoading: Boolean(assetState.topicLoading),
    topicError: assetState.topicError ? safeText(assetState.topicError) : assetState.errors?.topic ? safeText(assetState.errors.topic) : null,
    personalNotes: personalNotesRaw.map((n, idx) => ({
      id: safeText(n?.id || `note-${idx}`),
      title: safeText(n?.title || n?.asset || '观察笔记'),
      detail: safeText(n?.detail || n?.text || ''),
      updatedAt: safeText(n?.updated_at || n?.updatedAt || ''),
    })),
    alerts: alertsRaw.map((a, idx) => ({
      id: safeText(a?.id || `alert-${idx}`),
      field: safeText(a?.field),
      operator: safeText(a?.operator),
      threshold: a?.threshold ?? '',
      enabled: Boolean(a?.enabled),
      conditionActive: Boolean(a?.condition_active),
    })),
    notifications: notificationsRaw.map((nt, idx) => ({
      id: safeText(nt?.id || `notif-${idx}`),
      field: safeText(nt?.field),
      value: nt?.value ?? '',
    })),
    workbenchQuery: safeText(state.workbenchQuery || ''),
    workbenchHandoffHref: symbol ? `#/fingpt?symbol=${encodeURIComponent(symbol)}` : '#/fingpt',
    fingptHandoffHref: symbol ? `#/fingpt?symbol=${encodeURIComponent(symbol)}` : '#/fingpt',
    workbenchColumns: workbenchItems.length
      ? Object.keys(workbenchItems[0])
          .slice(0, 6)
          .map((k) => ({ key: k, label: k }))
      : [],
    workbenchRows: workbenchItems.map((item, idx) => ({
      id: safeText(item?.symbol || item?.code || item?.asset || `wb-${idx}`),
      symbol: safeText(item?.symbol || item?.code || item?.asset || ''),
      cells: Object.fromEntries(
        Object.keys(item || {})
          .slice(0, 6)
          .map((k) => [k, safeText(item[k], '--')]),
      ),
    })),
    workbenchSummaryCards: asArray(state.workbench?.summaryCards),
    workbenchCapabilities: sectionCapabilities.map((cap) => ({
      id: safeText(cap.id),
      name: safeText(cap.name || cap.id),
      callable: cap.callable !== false,
      description: safeText(cap.description || ''),
      sources: [{ value: 'auto', label: '自动选择' }],
    })),
    workbenchDatasetIds: latestSectionQuery?.dataset?.dataset_id ? [safeText(latestSectionQuery.dataset.dataset_id)] : [],
    workbenchSourceSession: safeText(latestSectionQuery?.session_id || ''),
    workbenchResult: latestSectionQuery
      ? {
          status: safeText(latestSectionQuery.status),
          failureCode: safeText(latestSectionQuery.failure_code || ''),
          provider: safeText(latestSectionQuery.dataset?.provider || latestSectionQuery.dataset?.source || ''),
          resultStatus: safeText(latestSectionQuery.dataset?.status || ''),
          rowCount: latestSectionQuery.dataset?.row_count ?? '',
          asOf: safeText(latestSectionQuery.dataset?.as_of || latestSectionQuery.dataset?.actual_range?.end_date || ''),
        }
      : null,
    onSelectTopic,
    onSelectSymbol,
    onRefresh,
    onHandoffToFinGPT,
  };
}
