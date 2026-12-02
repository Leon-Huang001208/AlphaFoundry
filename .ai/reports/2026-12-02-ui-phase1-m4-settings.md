<!-- architecture-review {"group":"ui","structure":"unchanged","reason":"M4 refactored Settings into SettingsWorkbench.tsx inside existing ui_frontend shell, wired zero-backend-change flows in app.mjs/connections.mjs/settings.mjs/theme.js, and fixed M3 shell polish issues without changing package/module boundaries.","diagrams":[]} -->

# M4 Settings Workbench & M3 Polish Report (2026-12-02)

## Summary

- Refactored Research Web Settings into `app/research_web/ui_frontend/src/SettingsWorkbench.tsx` supporting all 8 sections (`general`, `users`, `model`, `data`, `local`, `channels`, `hot`, `docs`) while preserving `<a href="#/settings/<id>">` links (`server/profile.css` visibility rules & `adminOnly` gating) and imperative empty mount hosts for `replaceWith` legacy islands.
- Completed 6-dimension persisted appearance controls + reset-to-defaults + cross-tab `rwb-appearance-change` sync via `app/research_web/ui/theme.js`.
- Wired zero-backend-change flows: `ext_finance_mcp` secret & probe support (`connections.mjs`), elevated Tabbit CLI card (`#/settings/local`), `GET /api/research/runtime` diagnostics (`#/settings/model`), `GET/PUT /api/research/delivery-channels` & `GET/PUT /api/research/assets/chart-preferences` (`#/settings/channels`), and `GET /api/server/discovery-tracking-status` diagnostics (`#/settings/general`, `404` -> standalone mode).
- Applied M3 Challenger polish fixes: `2.9375rem` mobile/coarse touch targets, mobile `.context-panel` focus trap & `Escape` focus restore, static `aria-expanded` on `#main` session toolbar HTML synced post-paint to preserve `#prompt` focus, hidden `.menu-toggle` + guarded `toggleSidebar` on `nativeFinGPTEntry`, controlled `value` on `#workspace-select`, and HTML escaping for shell className + `rail.links`.
- Documented pending backend confirmations in `docs/research-web-ui-phase1-pending.md` and updated `docs/research-web-ui.md`.
