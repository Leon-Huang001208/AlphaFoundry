/**
 * Asset observation workspace, terminal chart/intraday/minute-k/capital-flow bridge.
 */
import { createAssetChartController } from './asset-chart.mjs';
import { createAssetWorkspaceController } from './asset-controller.mjs';
import { createAssetIntraday } from './asset-intraday.mjs';
import { createAssetMinuteK } from './asset-minute-k.mjs';
import { assetHref, selectAssetObservation } from './asset-navigation.mjs';
import { createAssetNewsController, renderAssetNews } from './asset-news.mjs';
import { projectAssetObservation } from './asset-projection.mjs';
import { mountAssetSearch } from './asset-search.mjs';
import { mountCapitalFlow, updateAssetSummary, updateAssetTopic } from './asset-workspace.mjs';

const emptyAssetHistory = Object.freeze([]);

export function createAssetPageBridge({
  api,
  root,
  getState,
  getPageGeneration,
  getWorkbenchBusy,
  setWorkbenchBusy,
  getAssetResearchState,
  syncAssetResearch,
  notice,
  getSuccess,
  render,
  safeLog,
  document = globalThis.document,
  window = globalThis.window,
  location = globalThis.location,
}) {
  let assetState = { observations: [], observation: null, rows: {}, watchlists: [], notes: [], alerts: [], notifications: [] };
  let assetCapitalFlow = null;
  let assetSearch = null;
  let assetTopicNavigation = 0;
  let configuredAssetHistory = null;
  let configuredAssetSignature = '';

  const isAssetPage = () => {
    const route = getState().route;
    return ['assets', 'workbench'].includes(route.page) && route.section === 'assets' && route.assetView !== 'dossiers';
  };

  const assetIntraday = createAssetIntraday({ api });
  const assetChartOptions = {
    onIndicatorPreferencesChange: (preferences) => {
      void assetWorkspace.savePreferences(preferences.panels, assetState.preferences.chip_settings, preferences);
    },
    onPanelsChange: (panels) => {
      void assetWorkspace.savePreferences(panels);
    },
    onChipSettingsChange: (settings) => {
      void assetWorkspace.savePreferences(assetState.preferences.panels, settings);
    },
    onHistoryRequest: (request) => {
      if (request.action === 'cancel') return assetWorkspace.stopHistory();
      return assetWorkspace.startHistory(
        request.scope || 'recent',
        request.adjustment || 'none',
        request.action === 'retry' ? assetState.historyJob?.id : undefined,
        request.source,
        request.includeChipInputs === true,
      );
    },
  };
  const assetChart = createAssetChartController(assetChartOptions);
  const assetMinuteK = createAssetMinuteK({ api, intraday: assetIntraday, chartOptions: assetChartOptions });

  const assetWorkspace = createAssetWorkspaceController({
    api,
    onChange: () => {
      assetState = assetWorkspace.state;
      if (isAssetPage() && !paintAssetWorkspace()) render();
    },
  });
  assetState = assetWorkspace.state;

  const assetNews = createAssetNewsController({
    onChange: () => {
      const route = getState().route;
      if (!isAssetPage() || assetNews.state.asset !== route.asset || assetNews.state.view !== route.assetView) return;
      const slot = root.querySelector('[data-asset-news-slot]');
      if (!slot) return;
      const active = document.activeElement;
      const focused = slot.contains(active);
      const selected = active?.dataset?.assetNewsSelect;
      const action =
        selected !== undefined
          ? `[data-asset-news-select="${selected}"]`
          : active?.hasAttribute?.('data-asset-news-more')
            ? '[data-asset-news-more]'
            : '[data-asset-news-refresh]';
      const scroll = slot.querySelector('.asset-news-list')?.scrollTop || 0;
      const previousRows = slot.querySelectorAll('[data-asset-news-select]').length;
      slot.innerHTML = renderAssetNews(assetNews.state);
      const list = slot.querySelector('.asset-news-list');
      if (list) list.scrollTop = scroll;
      if (focused) {
        (
          slot.querySelector(action) ||
          slot.querySelector(`[data-asset-news-select="${previousRows}"]`) ||
          slot.querySelector('[data-asset-news-refresh]')
        )?.focus({ preventScroll: true });
      }
    },
  });

  window.addEventListener('blur', () => assetChart.cancel());
  window.addEventListener('pointerup', () => assetChart.cancel());
  window.addEventListener('pointercancel', () => assetChart.cancel());

  function topicProps() {
    return {
      ...assetState,
      research: getAssetResearchState(),
      route: getState().route,
      news: assetNews.state,
      busy: getWorkbenchBusy(),
    };
  }

  function mountTopicIndicators(page) {
    const observation = selectAssetObservation(
      assetState.observation ? [assetState.observation] : [],
      getState().route,
    );
    assetCapitalFlow?.dispose();
    assetCapitalFlow = mountCapitalFlow(
      page,
      projectAssetObservation(observation ? assetState.rows : {}, observation || {}),
    );
  }

  function paintAssetTopic() {
    const page = root.querySelector('[data-asset-identity]');
    if (page?.dataset?.rwbReactAsset === 'true') {
      mountTopicIndicators(page);
      const newsSlot = page.querySelector('[data-asset-news-slot]');
      if (newsSlot) newsSlot.innerHTML = renderAssetNews(assetNews.state);
      return true;
    }
    if (!updateAssetTopic(page, topicProps())) return false;
    mountTopicIndicators(page);
    return true;
  }

  function terminalMetadata(observation = assetState.observation) {
    const route = getState().route;
    const dataset = observation?.blocks?.history?.dataset;
    const history = dataset?.asset_history;
    const historySource =
      history?.source ||
      (history?.canonical_version === 'asset-history-1'
        ? 'tinysoft'
        : history?.canonical_version === 'asset-history-raw-2'
          ? 'unknown'
          : observation?.request_parameters?.section_sources?.history ||
            observation?.request_parameters?.source ||
            observation?.source ||
            'tinysoft');
    return {
      ...dataset,
      accountIdentity: String(globalThis.__RWB_USER_ID__ || 'single-user'),
      frequency: observation?.request_parameters?.frequency || 'daily',
      adjustment: dataset?.asset_history?.adjustment || observation?.request_parameters?.adjustment || 'qfq',
      assetIdentity: `${observation?.asset_type || route.assetType || 'stock'}:${observation?.asset || route.asset || ''}`,
      historyJob: assetState.historyJob,
      historySource,
      canLoadHistory: Boolean(observation?.id) && historySource !== 'unknown',
      asset: observation?.asset,
      name: assetState.rows.overview?.[0]?.name || assetState.rows.overview?.[0]?.['简称'],
      currentQuote: projectAssetObservation(assetState.rows, observation || {}).basic,
    };
  }

  function configureTerminal() {
    const route = getState().route;
    const observation = selectAssetObservation(assetState.observation ? [assetState.observation] : [], route);
    const key = `${observation?.asset_type || route.assetType}:${observation?.asset || route.asset}:${observation?.blocks?.history?.dataset?.dataset_id || ''}`;
    const rows = observation ? assetState.rows.history || emptyAssetHistory : emptyAssetHistory;
    const metadata = terminalMetadata(observation);
    const signature = JSON.stringify({
      key,
      accountIdentity: metadata.accountIdentity,
      dataset: observation?.blocks?.history?.dataset,
      frequency: metadata.frequency,
      adjustment: metadata.adjustment,
      historySource: metadata.historySource,
      historyJob: metadata.historyJob,
      panels: assetState.preferences?.panels,
      chipSettings: assetState.preferences?.chip_settings,
      favorites: assetState.preferences?.favorites,
      indicatorSettings: assetState.preferences?.indicator_settings,
    });
    if (configuredAssetHistory === rows && configuredAssetSignature === signature) return;
    if (assetChart.configure(rows, key, metadata, assetState.preferences) !== false) {
      configuredAssetHistory = rows;
      configuredAssetSignature = signature;
    }
  }

  function paintAssetWorkspace() {
    const route = getState().route;
    const state = getState();
    const page = root.querySelector('[data-asset-identity]');
    if (page?.dataset?.rwbReactAsset === 'true') return false;
    if (!updateAssetSummary(page, topicProps()) || !paintAssetTopic()) return false;
    configureTerminal();
    syncAssetResearch();
    assetIntraday.mount(
      page,
      selectAssetObservation(assetState.observation ? [assetState.observation] : [], route),
      String(globalThis.__RWB_USER_ID__ || 'single-user'),
    );
    assetMinuteK.mount(
      page,
      selectAssetObservation(assetState.observation ? [assetState.observation] : [], route),
      String(globalThis.__RWB_USER_ID__ || 'single-user'),
      assetState.preferences,
    );
    assetSearch?.update({ asset: route.asset || assetState.observation?.asset || '' });
    const notices = page.querySelector('[data-asset-workspace-notices]');
    if (notices) notices.insertAdjacentHTML('afterbegin', `${notice(state.error)}${notice(getSuccess(), 'success')}`);
    return true;
  }

  function setMetricsDrawer(open, focus = true) {
    const panel = root.querySelector('.asset-wind-metrics');
    const trigger = root.querySelector('[data-asset-metrics-toggle]');
    if (!panel || !trigger) return;
    panel.classList.toggle('is-open', open);
    trigger.setAttribute('aria-expanded', String(open));
    if (open) {
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      if (focus) panel.querySelector('[data-asset-metrics-close]')?.focus({ preventScroll: true });
    } else {
      panel.removeAttribute('role');
      panel.removeAttribute('aria-modal');
      if (focus) trigger.focus({ preventScroll: true });
    }
  }

  function mountIndicators(keepTerminal = false) {
    if (!isAssetPage()) return;
    const route = getState().route;
    const page = root.querySelector('[data-asset-identity]');
    if (!page) return;
    try {
      configureTerminal();
      if (!keepTerminal) assetChart.mount(page.querySelector('[data-asset-chart-slot]'));
      assetIntraday.mount(
        page,
        selectAssetObservation(assetState.observation ? [assetState.observation] : [], route),
        String(globalThis.__RWB_USER_ID__ || 'single-user'),
      );
      assetMinuteK.mount(
        page,
        selectAssetObservation(assetState.observation ? [assetState.observation] : [], route),
        String(globalThis.__RWB_USER_ID__ || 'single-user'),
        assetState.preferences,
      );
      mountTopicIndicators(page);
      const newsSlot = page.querySelector('[data-asset-news-slot]');
      if (newsSlot && !newsSlot.childElementCount) {
        newsSlot.innerHTML = renderAssetNews(assetNews.state);
      }
    } catch (error) {
      safeLog('asset_indicators_mount_failed', { error: error.name });
    }
  }

  function mountSearchSlot() {
    const route = getState().route;
    const assetSearchSlot = root.querySelector('[data-asset-search-slot]');
    if (assetSearchSlot) {
      assetSearch = mountAssetSearch(assetSearchSlot, {
        api,
        account: () => globalThis.__RWB_USER_ID__ || 'local',
        asset: route.asset || assetState.observation?.asset || '',
        onSelect: (item) => {
          location.hash = assetHref(item.asset, 'stock', route.assetView || 'overview');
        },
      });
    }
  }

  function disposeBeforePaint(persistentAssetTerminal) {
    assetSearch?.dispose();
    assetSearch = null;
    if (!persistentAssetTerminal) {
      assetMinuteK.dispose();
      assetIntraday.dispose();
      assetChart.dispose();
    }
    assetCapitalFlow?.dispose();
    assetCapitalFlow = null;
  }

  async function pollObservation(record, ticket) {
    const deadline = Date.now() + 240000;
    while (
      record.status === 'running' &&
      Date.now() < deadline &&
      ticket === getPageGeneration() &&
      isAssetPage()
    ) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      if (ticket !== getPageGeneration() || !isAssetPage()) return record;
      record = await api.assetObservation(record.id);
      if (ticket !== getPageGeneration()) return record;
      assetState.observation = record;
      render();
    }
    return record;
  }

  async function handleClick(event, loadAssetWorkspace) {
    if (!isAssetPage()) return false;
    const state = getState();
    const route = state.route;
    if (event.target.closest?.('[data-asset-metrics-toggle]')) {
      setMetricsDrawer(!root.querySelector('.asset-wind-metrics')?.classList.contains('is-open'));
      return true;
    }
    if (event.target.closest?.('[data-asset-metrics-close]')) {
      setMetricsDrawer(false);
      return true;
    }
    if (assetChart.handle(event)) return true;
    if (event.target.closest?.('[data-asset-news-refresh]')) {
      await assetNews.activate(route, { refresh: true });
      return true;
    }
    const newsRow = event.target.closest?.('[data-asset-news-select]');
    if (newsRow) {
      assetNews.select(Number(newsRow.dataset.assetNewsSelect));
      return true;
    }
    if (event.target.closest?.('[data-asset-news-more]')) {
      assetNews.more();
      return true;
    }
    const loadBlock = event.target.closest?.('[data-asset-block-load]');
    if (loadBlock) {
      event.preventDefault();
      delete assetState.errors.topic;
      try {
        await assetWorkspace.loadBlock(loadBlock.dataset.assetBlockLoad, { refresh: true });
      } catch (error) {
        assetState.errors.topic = error.message || '区块读取失败，请重试。';
        safeLog('asset_block_load_failed', { status: 'error' });
        paintAssetTopic();
      }
      return true;
    }
    const refreshBlock = event.target.closest?.('[data-asset-block-refresh]');
    if (refreshBlock && assetState.observation && !getWorkbenchBusy()) {
      const ticket = getPageGeneration();
      setWorkbenchBusy(true);
      state.error = '';
      render();
      try {
        const record = await api.refreshAssetBlock(
          assetState.observation.id,
          refreshBlock.dataset.assetBlockRefresh,
          crypto.randomUUID(),
        );
        await pollObservation(record, ticket);
        if (ticket === getPageGeneration()) await loadAssetWorkspace();
      } catch (error) {
        if (ticket === getPageGeneration()) state.error = error.message;
        safeLog('asset_block_refresh_failed');
      } finally {
        if (ticket === getPageGeneration() && isAssetPage()) {
          setWorkbenchBusy(false);
          render();
        }
      }
      return true;
    }
    return false;
  }

  function handleKeydown(event) {
    if (!isAssetPage()) return false;
    const metrics = root.querySelector('.asset-wind-metrics.is-open');
    if (metrics && event.key === 'Escape') {
      event.preventDefault();
      setMetricsDrawer(false);
      return true;
    }
    if (metrics && event.key === 'Tab') {
      const focusable = [
        ...metrics.querySelectorAll('button, a[href], input, select, textarea, [tabindex="0"]'),
      ].filter((item) => !item.disabled);
      const first = focusable[0];
      const last = focusable.at(-1);
      if (
        (event.shiftKey && document.activeElement === first) ||
        (!event.shiftKey && document.activeElement === last)
      ) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
        return true;
      }
    }
    if (event.key === 'Escape') {
      const menu = event.target.closest?.('.asset-header-actions details[open]');
      if (menu) {
        event.preventDefault();
        menu.open = false;
        menu.querySelector('summary')?.focus();
        return true;
      }
    }
    return false;
  }

  return {
    get state() {
      return assetState;
    },
    set state(val) {
      assetState = val;
    },
    get topicNavigation() {
      return assetTopicNavigation;
    },
    set topicNavigation(val) {
      assetTopicNavigation = val;
    },
    isAssetPage,
    assetWorkspace,
    assetNews,
    assetChart,
    assetIntraday,
    assetMinuteK,
    topicProps,
    mountTopicIndicators,
    paintAssetTopic,
    paintAssetWorkspace,
    configureTerminal,
    setMetricsDrawer,
    mountIndicators,
    mountSearchSlot,
    disposeBeforePaint,
    pollObservation,
    handleClick,
    handleKeydown,
  };
}
