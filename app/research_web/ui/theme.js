(function () {
  'use strict';
  const STORAGE_KEY = 'research-web.appearance.v1';
  const normalize = value => ['light', 'dark', 'system'].includes(value) ? value : 'system';
  const APPEARANCE_OPTIONS = Object.freeze({
    glass: ['frosted', 'solid', 'clear'],
    motion: ['system', 'reduced'],
    density: ['comfortable', 'compact'],
    contrast: ['standard', 'high'],
    fontScale: ['default', 'compact', 'large'],
    railMode: ['standard', 'compact'],
  });
  const appearanceKey = name => `rwb.appearance.${name}.v1`;

  function createAppearanceController({ root, storage, log = () => {} }) {
    const preferences = {};
    const set = (name, value, { persist = true } = {}) => {
      if (!Object.hasOwn(APPEARANCE_OPTIONS, name)) return;
      const options = APPEARANCE_OPTIONS[name];
      const normalized = options.includes(value) ? value : options[0];
      preferences[name] = normalized;
      root.dataset[name] = normalized;
      if (persist) {
        try { storage?.setItem(appearanceKey(name), normalized); }
        catch { log('appearance_storage_write_failed'); }
      }
      return normalized;
    };
    for (const name of Object.keys(APPEARANCE_OPTIONS)) {
      let value;
      try { value = storage?.getItem(appearanceKey(name)); }
      catch { log('appearance_storage_read_failed'); }
      set(name, value, { persist: false });
    }
    return {
      get: name => (Object.hasOwn(APPEARANCE_OPTIONS, name) ? preferences[name] : undefined),
      set,
      snapshot: () => ({ ...preferences }),
      keys: () => Object.keys(APPEARANCE_OPTIONS),
    };
  }

  function createThemeController({ root, storage, systemDark = false, log = () => {} }) {
    let preference = 'system';
    let osDark = Boolean(systemDark);
    try { preference = normalize(storage?.getItem(STORAGE_KEY)); }
    catch { log('theme_storage_read_failed'); }
    function apply() {
      const resolved = preference === 'system' ? (osDark ? 'dark' : 'light') : preference;
      root.dataset.theme = resolved;
      root.dataset.themePreference = preference;
      root.style.colorScheme = resolved;
      return resolved;
    }
    apply();
    return {
      get preference() { return preference; },
      get resolved() { return root.dataset.theme; },
      setPreference(value, { persist = true } = {}) {
        preference = normalize(value);
        if (persist) {
          try { storage?.setItem(STORAGE_KEY, preference); }
          catch { log('theme_storage_write_failed'); }
        }
        const resolved = apply();
        log('theme_changed');
        return resolved;
      },
      setSystemDark(value) { osDark = Boolean(value); if (preference === 'system') apply(); },
    };
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      createThemeController,
      createAppearanceController,
      STORAGE_KEY,
      APPEARANCE_OPTIONS,
      appearanceKey,
    };
    return;
  }
  // Fixed event names only: no storage contents, document text or exception bodies.
  const log = event => console.info('[research-web]', event);
  let storage, system;
  try { storage = window.localStorage; } catch { log('theme_storage_unavailable'); }
  try { system = window.matchMedia('(prefers-color-scheme: dark)'); }
  catch { log('theme_system_preference_unavailable'); }
  const controller = createThemeController({ root: document.documentElement, storage, systemDark: system?.matches, log });
  const appearance = createAppearanceController({ root: document.documentElement, storage, log });
  const syncControls = () => {
    document.querySelectorAll('[data-theme-option]').forEach(input => {
      input.checked = input.value === controller.preference;
    });
    document.querySelectorAll('select[data-appearance-option]').forEach(select => {
      select.value = appearance.get(select.dataset.appearanceOption);
    });
    document.querySelectorAll('input[data-appearance-option]').forEach(input => {
      const name = input.dataset.appearanceOption;
      if (!Object.hasOwn(APPEARANCE_OPTIONS, name)) return;
      const current = appearance.get(name);
      if (input.type === 'checkbox') {
        const onValue = input.dataset.onValue || APPEARANCE_OPTIONS[name][1] || '';
        input.checked = current === onValue;
      } else {
        input.checked = input.value === current;
      }
    });
  };
  window.ResearchWebTheme = { controller, appearance, syncControls };
  window.__RWB_APPEARANCE__ = {
    controller,
    appearance,
    syncControls,
    options: APPEARANCE_OPTIONS,
    STORAGE_KEY,
    appearanceKey,
  };
  document.addEventListener('DOMContentLoaded', syncControls, { once: true });
  document.addEventListener('change', event => {
    const target = event.target;
    if (!target || typeof target.matches !== 'function') return;
    if (target.matches('[data-theme-option]')) controller.setPreference(target.value);
    else if (target.matches('select[data-appearance-option]')) {
      appearance.set(target.dataset.appearanceOption, target.value);
    } else if (target.matches('input[data-appearance-option]')) {
      const name = target.dataset.appearanceOption;
      if (!Object.hasOwn(APPEARANCE_OPTIONS, name)) return;
      if (target.type === 'checkbox') {
        const options = APPEARANCE_OPTIONS[name];
        const onValue = target.dataset.onValue || options[1] || '';
        const offValue = target.dataset.offValue || options[0] || '';
        appearance.set(name, target.checked ? onValue : offValue);
      } else {
        appearance.set(name, target.value);
      }
    } else return;
    syncControls();
  });
  const onSystemChange = event => { controller.setSystemDark(event.matches); syncControls(); };
  if (system?.addEventListener) system.addEventListener('change', onSystemChange);
  else if (system?.addListener) system.addListener(onSystemChange);
  window.addEventListener('storage', event => {
    if (!storage || event.storageArea !== storage) return;
    if (event.key === STORAGE_KEY || event.key === null) {
      controller.setPreference(event.newValue, { persist: false });
    }
    for (const name of Object.keys(APPEARANCE_OPTIONS)) {
      if (event.key === appearanceKey(name) || event.key === null) {
        appearance.set(name, event.newValue, { persist: false });
      }
    }
    syncControls();
  });
})();
