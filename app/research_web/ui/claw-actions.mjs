/**
 * Claw workspace projects, automation drafts, schedules, and case actions.
 */
import {
  automationDraftBody,
  captureAutomationDraftEdits,
  clawCases,
  clawNavigationCurrent,
  renderClawConnections,
  renderClawProject,
  renderClawSchedules,
} from './claw-workspace.mjs';
import { prepareClawExampleDraft } from './core.mjs';

export function createClawActions({
  api,
  root,
  controller,
  getCatalog,
  getState,
  getPageGeneration,
  getReportWorkflowsAllowed,
  getAutomationBusy,
  loadCatalog,
  showRoute,
  render,
  setSuccess,
  researchPage,
  openWorkspacePreview,
  safeLog,
  document = globalThis.document,
  window = globalThis.window,
  history = globalThis.history,
}) {
  const workspace = {
    projects: [],
    detail: null,
    busy: false,
    error: '',
    newName: '',
    targetSession: '',
    renameEdits: new Map(),
  };
  const draftEdits = new Map();

  async function loadProjects() {
    const state = getState();
    const ticket = getPageGeneration();
    const projectId = state.route.projectId || 'default';
    if (workspace.detail?.id !== projectId) workspace.targetSession = '';
    workspace.error = '';
    workspace.detail = null;
    render();
    try {
      const mode = state.route.page;
      const projects = await api.projects(mode);
      const detail = await api.project(mode, projectId);
      if (
        ticket !== getPageGeneration() ||
        !['claw', 'fingpt'].includes(getState().route.page) ||
        getState().route.clawView !== 'projects'
      ) {
        return;
      }
      workspace.projects = projects.items;
      workspace.detail = detail;
      if (!detail.sessions.some((s) => s.id === workspace.targetSession)) workspace.targetSession = '';
    } catch (error) {
      if (ticket !== getPageGeneration()) return;
      workspace.error = error.message;
      safeLog('claw_project_load_failed', { status: error.code || 'request_failed' });
    }
    render();
  }

  async function runAction(action) {
    const state = getState();
    if (workspace.busy) return;
    workspace.busy = true;
    workspace.error = '';
    state.error = '';
    render();
    const ticket = getPageGeneration();
    try {
      await action();
    } catch (error) {
      if (ticket === getPageGeneration()) {
        workspace.error = error.message;
        state.error = error.message;
      }
      safeLog('claw_action_failed', { status: error.code || 'request_failed' });
    } finally {
      workspace.busy = false;
      render();
    }
  }

  function mainPage() {
    const state = getState();
    const catalog = getCatalog();
    const view = state.route.clawView || 'sessions';
    if (view === 'projects') return renderClawProject(workspace);
    if (view === 'skills') return renderClawConnections(catalog.capabilities, catalog.tools);
    if (view === 'plans') {
      return (
        renderClawSchedules(
          catalog.automations,
          catalog.automationRuns,
          getAutomationBusy() || catalog.pending.has('automations') || catalog.pending.has('automationRuns'),
          catalog.errors.automations || '',
        ) + (getReportWorkflowsAllowed() ? '<p><a class="text-button" href="#/reports">打开报告生产</a></p>' : '')
      );
    }
    return researchPage();
  }

  function handleInput(event) {
    const target = event.target;
    const draftForm = target.closest?.('[data-claw-draft-form]');
    if (draftForm) {
      draftEdits.set(
        draftForm.dataset.clawDraftForm,
        captureAutomationDraftEdits(new FormData(draftForm), draftEdits.get(draftForm.dataset.clawDraftForm)),
      );
      return true;
    }
    if (target.closest?.('[data-claw-project-create]')) {
      workspace.newName = target.value;
      return true;
    }
    const renameForm = target.closest?.('[data-claw-project-update]');
    if (renameForm) {
      workspace.renameEdits.set(renameForm.dataset.clawProjectUpdate, target.value);
      return true;
    }
    return false;
  }

  async function handleChange(target) {
    const state = getState();
    if (target.matches?.('[data-claw-project-select]')) {
      history.pushState(null, '', `#/${state.route.page}?view=projects&project=${encodeURIComponent(target.value)}`);
      await showRoute();
      return true;
    }
    if (target.matches?.('[data-claw-session-project]') && target.value) {
      const sid = target.dataset.clawSessionProject;
      const projectId = target.value;
      await runAction(async () => {
        await api.moveClawSession(sid, projectId);
        await loadProjects();
        await loadCatalog(['sessions']);
      });
      return true;
    }
    if (target.matches?.('[data-claw-reference-target]')) {
      workspace.targetSession = target.value;
      return true;
    }
    const changedDraft = target.closest?.('[data-claw-draft-form]');
    if (changedDraft) {
      draftEdits.set(
        changedDraft.dataset.clawDraftForm,
        captureAutomationDraftEdits(
          new FormData(changedDraft),
          draftEdits.get(changedDraft.dataset.clawDraftForm),
        ),
      );
      if (target.name === 'kind') render();
      return true;
    }
    return false;
  }

  async function handleSubmit(form) {
    const state = getState();
    if (form.matches?.('[data-claw-project-create]')) {
      const name = String(new FormData(form).get('name') || '');
      const ticket = getPageGeneration();
      await runAction(async () => {
        const project = await api.createProject(state.route.page, { name });
        workspace.newName = '';
        if (!clawNavigationCurrent(ticket, getPageGeneration())) return;
        history.pushState(
          null,
          '',
          `#/${state.route.page}?view=projects&project=${encodeURIComponent(project.id)}`,
        );
        await showRoute();
      });
      return true;
    }
    if (form.matches?.('[data-claw-project-update]')) {
      const projectId = form.dataset.clawProjectUpdate;
      const name = String(new FormData(form).get('name') || '');
      await runAction(async () => {
        await api.updateProject(state.route.page, projectId, { name });
        workspace.renameEdits.delete(projectId);
        await loadProjects();
      });
      return true;
    }
    if (form.matches?.('[data-claw-draft-form]')) {
      const sid = state.detail?.id;
      const draftId = form.dataset.clawDraftForm;
      const draft = state.detail?.automation_drafts?.find((d) => d.id === draftId);
      if (!sid || !draft || workspace.busy) return true;
      let body;
      try {
        body =
          draft.operation === 'update' || draft.status === 'confirmed'
            ? structuredClone(draft.body)
            : automationDraftBody(draft.body, new FormData(form));
      } catch (error) {
        state.error = error.message;
        render();
        return true;
      }
      const ticket = getPageGeneration();
      await runAction(async () => {
        let result;
        try {
          result = await api.confirmAutomationDraft(
            sid,
            draftId,
            body,
            draft.operation !== 'update' &&
              (draft.body.target_kind === 'research_task' || Boolean(draft.body.research_task)),
          );
        } catch (error) {
          if (ticket === getPageGeneration() && getState().detail?.id === sid) await controller.refresh();
          throw error;
        }
        if (ticket !== getPageGeneration() || getState().detail?.id !== sid) return;
        draftEdits.delete(draftId);
        setSuccess(result.enabled === false ? '任务已保存但尚未启用，请重试启用。' : '日程定义已确认。');
        await controller.refresh();
        await loadCatalog(['automations', 'automationRuns']);
      });
      return true;
    }
    return false;
  }

  async function handleClick(data) {
    const state = getState();
    const catalog = getCatalog();
    if ('clawProjectRefresh' in data) { await loadProjects(); return true; }
    if ('clawProjectArchive' in data) {
      await runAction(async () => {
        await api.updateProject(state.route.page, data.clawProjectArchive, { archived: data.archived === 'true' });
        await loadProjects();
      });
      return true;
    }
    if ('clawNewSession' in data) {
      const ticket = getPageGeneration();
      await runAction(async () => {
        const created = await api.create({ mode: state.route.page, project_id: data.clawNewSession });
        if (!clawNavigationCurrent(ticket, getPageGeneration())) return;
        history.pushState(null, '', `#/${state.route.page}?session=${encodeURIComponent(created.id)}`);
        await showRoute();
        await loadCatalog(['sessions']);
      });
      return true;
    }
    if ('clawReference' in data) {
      const target = root.querySelector('[data-claw-reference-target]')?.value;
      if (!target) {
        state.error = '请先显式选择接收会话。';
        render();
        return true;
      }
      const ticket = getPageGeneration();
      await runAction(async () => {
        const file = await api.referenceClawFile(target, {
          source_session_id: data.sourceSession,
          file_id: data.clawReference,
          expected_sha256: data.sha256,
        });
        controller.addAttachmentsForSession(target, [file]);
        if (!clawNavigationCurrent(ticket, getPageGeneration())) return;
        history.pushState(null, '', `#/${state.route.page}?session=${encodeURIComponent(target)}`);
        await showRoute();
        if (getState().detail?.id === target) {
          setSuccess('已复制所选文件并加入当前会话草稿；尚未发送研究。');
        }
      });
      return true;
    }
    if ('clawDraftDismiss' in data) {
      const sid = state.detail?.id;
      if (!sid) return true;
      await runAction(async () => {
        await api.dismissAutomationDraft(sid, data.clawDraftDismiss);
        draftEdits.delete(data.clawDraftDismiss);
        await controller.refresh();
      });
      return true;
    }
    if ('clawScheduleRefresh' in data) {
      if (
        state.route.page !== 'claw' ||
        state.route.clawView !== 'plans' ||
        catalog.pending.has('automations') ||
        catalog.pending.has('automationRuns')
      ) {
        return true;
      }
      const ticket = getPageGeneration();
      await loadCatalog(['automations', 'automationRuns']);
      if (ticket === getPageGeneration() && state.route.page === 'claw' && state.route.clawView === 'plans') {
        document.querySelector('[data-claw-schedule-refresh]')?.focus({ preventScroll: true });
      }
      return true;
    }
    if ('workspacePreview' in data) {
      const file = state.detail?.files?.find((item) => item.id === data.workspacePreview);
      if (file) {
        openWorkspacePreview(file.id);
        render();
        document.querySelector('[data-close-preview]')?.focus({ preventScroll: true });
      } else {
        safeLog('claw_workspace_preview_missing', {});
      }
      return true;
    }
    if ('clawCase' in data || 'clawEditTask' in data) {
      const prompt =
        'clawEditTask' in data
          ? `请查询任务 ID ${data.clawEditTask} 的当前定义。我想修改它，请先澄清修改内容，提出同一任务的待确认变更。`
          : clawCases.find((c) => c.id === data.clawCase)?.text;
      if (prompt) {
        const prepared = await prepareClawExampleDraft(controller, prompt, {
          currentGeneration: getPageGeneration,
          navigate: () => {
            const current = getState().route;
            if (current.clawView || current.sessionId || current.page !== 'claw') {
              history.pushState(null, '', '#/claw');
              return showRoute();
            }
          },
        });
        if (prepared) {
          render();
          document.querySelector('#prompt')?.focus();
        }
      }
      return true;
    }
    return false;
  }

  return {
    workspace,
    draftEdits,
    loadProjects,
    runAction,
    mainPage,
    handleInput,
    handleChange,
    handleSubmit,
    handleClick,
  };
}
