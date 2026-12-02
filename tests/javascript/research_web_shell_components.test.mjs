import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const rootDir = path.resolve(new URL('../../', import.meta.url).pathname);
const readText = (relPath) => fs.readFileSync(path.join(rootDir, relPath), 'utf8');
const shellDistEntry = path.join(rootDir, 'app/research_web/ui/shell-dist/shell.js');
const REACT_ELEMENT_TYPE = Symbol.for('react.transitional.element');

function h(type, props, ...children) {
  const normalizedProps = props ? { ...props } : {};
  if (children.length === 1) normalizedProps.children = children[0];
  else if (children.length > 1) normalizedProps.children = children;
  return {
    $$typeof: REACT_ELEMENT_TYPE,
    type,
    key: normalizedProps.key ?? null,
    props: normalizedProps,
  };
}

function createMinimalDom() {
  const listenersSymbol = Symbol('listeners');

  function matchSimpleSelector(el, selector) {
    if (!el || el.nodeType !== 1) return false;
    const sel = selector.trim();
    if (!sel) return false;
    if (sel === '*') return true;

    const parts = sel.match(/(\[[^\]]+\]|#[a-zA-Z0-9_-]+|\.[a-zA-Z0-9_-]+|:[a-zA-Z0-9_-]+(?:\([^)]*\))?|[a-zA-Z0-9_-]+)/g);
    if (!parts) return false;
    for (const part of parts) {
      if (part.startsWith('#')) {
        if (el.getAttribute('id') !== part.slice(1)) return false;
      } else if (part.startsWith('.')) {
        const classes = (el.getAttribute('class') || '').split(/\s+/).filter(Boolean);
        if (!classes.includes(part.slice(1))) return false;
      } else if (part.startsWith('[')) {
        const inner = part.slice(1, -1);
        const eq = inner.indexOf('=');
        if (eq === -1) {
          if (!el.hasAttribute(inner)) return false;
        } else {
          const attrName = inner.slice(0, eq).trim();
          const expected = inner.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
          if (el.getAttribute(attrName) !== expected) return false;
        }
      } else if (part === ':disabled') {
        if (!el.disabled) return false;
      } else if (part === ':not(:disabled)') {
        if (el.disabled) return false;
      } else if (part.startsWith(':not(')) {
        const inner = part.slice(5, -1);
        if (matchSimpleSelector(el, inner)) return false;
      } else if (el.tagName.toLowerCase() !== part.toLowerCase()) {
        return false;
      }
    }
    return true;
  }

  function matchSelector(el, selectorGroup) {
    return selectorGroup
      .split(',')
      .map((s) => s.trim())
      .some((sel) => {
        const tokens = sel.split(/\s+/).filter(Boolean);
        if (tokens.length === 1) return matchSimpleSelector(el, tokens[0]);
        let current = el;
        if (!matchSimpleSelector(current, tokens[tokens.length - 1])) return false;
        for (let i = tokens.length - 2; i >= 0; i -= 1) {
          let ancestor = current.parentNode;
          while (ancestor && !matchSimpleSelector(ancestor, tokens[i])) {
            ancestor = ancestor.parentNode;
          }
          if (!ancestor) return false;
          current = ancestor;
        }
        return true;
      });
  }

  class DomEvent {
    constructor(type, init = {}) {
      this.type = type;
      this.bubbles = Boolean(init.bubbles);
      this.cancelable = Boolean(init.cancelable);
      this.defaultPrevented = false;
      this.target = null;
      this.currentTarget = null;
      this.key = init.key ?? '';
      this.code = init.code ?? '';
      this.shiftKey = Boolean(init.shiftKey);
      this.ctrlKey = Boolean(init.ctrlKey);
      this.altKey = Boolean(init.altKey);
      this.metaKey = Boolean(init.metaKey);
      this._propagationStopped = false;
    }
    preventDefault() {
      this.defaultPrevented = true;
    }
    stopPropagation() {
      this._propagationStopped = true;
    }
    stopImmediatePropagation() {
      this._propagationStopped = true;
    }
  }

  class DomNode {
    constructor(nodeType, nodeName, ownerDocument) {
      this.nodeType = nodeType;
      this.nodeName = nodeName;
      this.ownerDocument = ownerDocument;
      this.parentNode = null;
      this.childNodes = [];
      this[listenersSymbol] = new Map();
    }
    get firstChild() {
      return this.childNodes[0] ?? null;
    }
    get lastChild() {
      return this.childNodes[this.childNodes.length - 1] ?? null;
    }
    get nextSibling() {
      if (!this.parentNode) return null;
      const idx = this.parentNode.childNodes.indexOf(this);
      return idx >= 0 ? this.parentNode.childNodes[idx + 1] ?? null : null;
    }
    get previousSibling() {
      if (!this.parentNode) return null;
      const idx = this.parentNode.childNodes.indexOf(this);
      return idx > 0 ? this.parentNode.childNodes[idx - 1] ?? null : null;
    }
    get parentElement() {
      return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null;
    }
    get isConnected() {
      let curr = this;
      while (curr) {
        if (curr === this.ownerDocument || curr === this.ownerDocument?.documentElement) return true;
        curr = curr.parentNode;
      }
      return false;
    }
    contains(other) {
      let curr = other;
      while (curr) {
        if (curr === this) return true;
        curr = curr.parentNode;
      }
      return false;
    }
    appendChild(child) {
      return this.insertBefore(child, null);
    }
    insertBefore(child, referenceNode) {
      if (child.nodeType === 11) {
        for (const item of [...child.childNodes]) {
          this.insertBefore(item, referenceNode);
        }
        return child;
      }
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = this;
      if (!referenceNode) {
        this.childNodes.push(child);
      } else {
        const idx = this.childNodes.indexOf(referenceNode);
        if (idx === -1) this.childNodes.push(child);
        else this.childNodes.splice(idx, 0, child);
      }
      return child;
    }
    removeChild(child) {
      const idx = this.childNodes.indexOf(child);
      if (idx !== -1) {
        this.childNodes.splice(idx, 1);
        child.parentNode = null;
      }
      return child;
    }
    addEventListener(type, handler, options) {
      const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
      if (!this[listenersSymbol].has(type)) this[listenersSymbol].set(type, []);
      const list = this[listenersSymbol].get(type);
      if (!list.some((item) => item.handler === handler && item.capture === capture)) {
        list.push({ handler, capture });
      }
    }
    removeEventListener(type, handler, options) {
      const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
      const list = this[listenersSymbol].get(type);
      if (!list) return;
      const idx = list.findIndex((item) => item.handler === handler && item.capture === capture);
      if (idx !== -1) list.splice(idx, 1);
    }
    dispatchEvent(event) {
      event.target = this;
      const path = [];
      let curr = this;
      while (curr) {
        path.push(curr);
        curr = curr.parentNode;
      }
      for (let i = path.length - 1; i >= 1; i -= 1) {
        if (event._propagationStopped) break;
        const target = path[i];
        event.currentTarget = target;
        const handlers = target[listenersSymbol]?.get(event.type);
        if (handlers) {
          for (const { handler, capture } of [...handlers]) {
            if (!capture) continue;
            if (typeof handler === 'function') handler.call(target, event);
            else if (handler && typeof handler.handleEvent === 'function') handler.handleEvent(event);
          }
        }
      }
      if (!event._propagationStopped) {
        event.currentTarget = this;
        const selfHandlers = this[listenersSymbol]?.get(event.type);
        if (selfHandlers) {
          for (const { handler } of [...selfHandlers]) {
            if (typeof handler === 'function') handler.call(this, event);
            else if (handler && typeof handler.handleEvent === 'function') handler.handleEvent(event);
          }
        }
      }
      if (event.bubbles) {
        for (let i = 1; i < path.length; i += 1) {
          if (event._propagationStopped) break;
          const target = path[i];
          event.currentTarget = target;
          const handlers = target[listenersSymbol]?.get(event.type);
          if (handlers) {
            for (const { handler, capture } of [...handlers]) {
              if (capture) continue;
              if (typeof handler === 'function') handler.call(target, event);
              else if (handler && typeof handler.handleEvent === 'function') handler.handleEvent(event);
            }
          }
        }
      }
      return !event.defaultPrevented;
    }
    get textContent() {
      if (this.nodeType === 3 || this.nodeType === 8) return this._data;
      return this.childNodes.map((child) => child.textContent).join('');
    }
    set textContent(value) {
      if (this.nodeType === 3 || this.nodeType === 8) {
        this._data = String(value ?? '');
        return;
      }
      for (const child of [...this.childNodes]) this.removeChild(child);
      if (value !== undefined && value !== null && value !== '') {
        this.appendChild(this.ownerDocument.createTextNode(String(value)));
      }
    }
  }

  class DomText extends DomNode {
    constructor(data, ownerDocument) {
      super(3, '#text', ownerDocument);
      this._data = String(data ?? '');
    }
    get nodeValue() { return this._data; }
    set nodeValue(v) { this._data = String(v ?? ''); }
    get data() { return this._data; }
    set data(v) { this._data = String(v ?? ''); }
  }

  class DomComment extends DomNode {
    constructor(data, ownerDocument) {
      super(8, '#comment', ownerDocument);
      this._data = String(data ?? '');
    }
    get nodeValue() { return this._data; }
    set nodeValue(v) { this._data = String(v ?? ''); }
  }

  class DomElement extends DomNode {
    constructor(tagName, ownerDocument) {
      super(1, tagName.toUpperCase(), ownerDocument);
      this.tagName = tagName.toUpperCase();
      this.namespaceURI = 'http://www.w3.org/1999/xhtml';
      this._attrs = new Map();
      this._value = '';
      this._checked = false;
      this.style = {
        setProperty() {},
        removeProperty() {},
      };
      this.dataset = new Proxy({}, {
        get: (_, prop) => {
          const attr = 'data-' + String(prop).replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
          return this._attrs.get(attr);
        },
        set: (_, prop, val) => {
          const attr = 'data-' + String(prop).replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
          if (val === undefined) this._attrs.delete(attr);
          else this._attrs.set(attr, String(val));
          return true;
        },
      });
    }
    get id() { return this.getAttribute('id') || ''; }
    set id(v) { this.setAttribute('id', v); }
    get className() { return this.getAttribute('class') || ''; }
    set className(v) { this.setAttribute('class', v); }
    get htmlFor() { return this.getAttribute('for') || ''; }
    set htmlFor(v) { this.setAttribute('for', v); }
    get hidden() { return this.hasAttribute('hidden'); }
    set hidden(v) { if (v) this.setAttribute('hidden', ''); else this.removeAttribute('hidden'); }
    get disabled() { return this.hasAttribute('disabled'); }
    set disabled(v) { if (v) this.setAttribute('disabled', ''); else this.removeAttribute('disabled'); }
    get type() {
      if (this.hasAttribute('type')) return this.getAttribute('type');
      return this.tagName === 'BUTTON' ? 'submit' : 'text';
    }
    set type(v) { this.setAttribute('type', v); }
    get options() {
      return this.querySelectorAll('option');
    }
    get selected() {
      return Boolean(this._selected);
    }
    set selected(v) {
      this._selected = Boolean(v);
    }
    get defaultSelected() {
      return this.hasAttribute('selected');
    }
    set defaultSelected(v) {
      if (v) this.setAttribute('selected', '');
      else this.removeAttribute('selected');
    }
    get defaultValue() {
      return this.getAttribute('value') || '';
    }
    set defaultValue(v) {
      this.setAttribute('value', v);
    }
    get value() {
      if (this.tagName === 'SELECT') {
        const opts = this.querySelectorAll('option');
        const selected = opts.find((o) => o._selected);
        return selected ? selected.getAttribute('value') ?? selected.textContent : this._value;
      }
      if (this.tagName === 'OPTION') {
        return this.hasAttribute('value') ? this.getAttribute('value') : this.textContent;
      }
      return this._value || this.getAttribute('value') || '';
    }
    set value(v) {
      this._value = String(v ?? '');
      if (this.tagName === 'SELECT') {
        for (const opt of this.querySelectorAll('option')) {
          opt._selected = (opt.getAttribute('value') ?? opt.textContent) === this._value;
        }
      }
    }
    get checked() { return Boolean(this._checked); }
    set checked(v) { this._checked = Boolean(v); }
    get defaultChecked() { return this.hasAttribute('checked'); }
    set defaultChecked(v) {
      if (v) this.setAttribute('checked', '');
      else this.removeAttribute('checked');
      this._checked = Boolean(v);
    }
    get open() { return this.hasAttribute('open'); }
    set open(v) { if (v) this.setAttribute('open', ''); else this.removeAttribute('open'); }
    get tabIndex() {
      const raw = this.getAttribute('tabindex');
      return raw === null ? -1 : Number(raw);
    }
    set tabIndex(v) { this.setAttribute('tabindex', String(v)); }
    get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
    get innerHTML() { return this.textContent; }
    set innerHTML(v) { this.textContent = v; }
    setAttribute(name, value) {
      const key = String(name).toLowerCase();
      this._attrs.set(key, String(value ?? ''));
      if (key === 'value') this._value = String(value ?? '');
      if (key === 'checked') this._checked = true;
    }
    getAttribute(name) {
      const val = this._attrs.get(String(name).toLowerCase());
      return val === undefined ? null : val;
    }
    hasAttribute(name) {
      return this._attrs.has(String(name).toLowerCase());
    }
    removeAttribute(name) {
      const key = String(name).toLowerCase();
      this._attrs.delete(key);
      if (key === 'checked') this._checked = false;
    }
    matches(selector) {
      return matchSelector(this, selector);
    }
    closest(selector) {
      let curr = this;
      while (curr && curr.nodeType === 1) {
        if (matchSelector(curr, selector)) return curr;
        curr = curr.parentNode;
      }
      return null;
    }
    querySelectorAll(selector) {
      const found = [];
      const walk = (node) => {
        for (const child of node.childNodes) {
          if (child.nodeType === 1) {
            if (matchSelector(child, selector)) found.push(child);
            walk(child);
          }
        }
      };
      walk(this);
      return found;
    }
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] ?? null;
    }
    focus() {
      this.ownerDocument.activeElement = this;
    }
    blur() {
      if (this.ownerDocument.activeElement === this) {
        this.ownerDocument.activeElement = this.ownerDocument.body;
      }
    }
    showModal() {
      this.setAttribute('open', '');
    }
    close() {
      if (!this.open) return;
      this.removeAttribute('open');
      this.dispatchEvent(new DomEvent('close', { bubbles: false }));
    }
    click() {
      if (this.disabled) return;
      if (this.tagName === 'INPUT' && (this.type === 'checkbox' || this.type === 'radio')) {
        if (this.type === 'checkbox') {
          this._checked = !this._checked;
        } else {
          const formScope = this.closest('fieldset') || this.ownerDocument.body;
          const groupName = this.getAttribute('name');
          for (const input of formScope.querySelectorAll('input')) {
            if (input.type === 'radio' && input.getAttribute('name') === groupName) {
              input._checked = input === this;
            }
          }
        }
      }
      this.dispatchEvent(new DomEvent('click', { bubbles: true, cancelable: true }));
    }
  }

  class DomDocument extends DomNode {
    constructor() {
      super(9, '#document', null);
      this.ownerDocument = this;
      this.documentElement = new DomElement('html', this);
      this.head = new DomElement('head', this);
      this.body = new DomElement('body', this);
      this.documentElement.appendChild(this.head);
      this.documentElement.appendChild(this.body);
      this.appendChild(this.documentElement);
      this.activeElement = this.body;
      this.defaultView = null;
      this.oninput = null;
    }
    createElement(tag) { return new DomElement(tag, this); }
    createElementNS(_ns, tag) { return new DomElement(tag, this); }
    createTextNode(data) { return new DomText(data, this); }
    createComment(data) { return new DomComment(data, this); }
    createDocumentFragment() { return new DomNode(11, '#document-fragment', this); }
    getElementById(id) { return this.documentElement.querySelector(`#${id}`); }
    querySelector(sel) { return this.documentElement.querySelector(sel); }
    querySelectorAll(sel) { return this.documentElement.querySelectorAll(sel); }
  }

  const document = new DomDocument();
  const windowObj = {
    document,
    navigator: { userAgent: 'node-dom-shim' },
    Node: DomNode,
    Element: DomElement,
    HTMLElement: DomElement,
    HTMLDialogElement: DomElement,
    HTMLInputElement: DomElement,
    HTMLSelectElement: DomElement,
    HTMLButtonElement: DomElement,
    HTMLIFrameElement: class HTMLIFrameElement extends DomElement {},
    Text: DomText,
    Comment: DomComment,
    Event: DomEvent,
    KeyboardEvent: DomEvent,
    MouseEvent: DomEvent,
    FocusEvent: DomEvent,
    requestAnimationFrame: (fn) => setTimeout(() => fn(Date.now()), 0),
    cancelAnimationFrame: (id) => clearTimeout(id),
    addEventListener() {},
    removeEventListener() {},
  };
  windowObj.window = windowObj;
  document.defaultView = windowObj;
  return { document, window: windowObj, DomEvent };
}

async function flushReact() {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await new Promise((resolve) => setTimeout(resolve, 0));
}

test('all 13 shell primitives are exported and shell.css obeys strict token rules', () => {
  const componentsSrc = readText('app/research_web/ui_frontend/src/components.tsx');
  const entrySrc = readText('app/research_web/ui_frontend/src/entry.tsx');
  const shellCss = readText('app/research_web/ui_frontend/src/styles/shell.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const tokensCss = readText('app/research_web/ui/tokens.css');
  const appearanceCss = readText('app/research_web/ui/appearance.css');

  for (const name of [
    'GlassSurface',
    'GlassCard',
    'GlassModal',
    'Button',
    'Badge',
    'Field',
    'SecretInput',
    'Select',
    'ToggleSwitch',
    'SegmentedControl',
    'Tabs',
    'StatusBanner',
    'StateView',
  ]) {
    assert.match(componentsSrc, new RegExp(`export function ${name}\\b`), `components.tsx missing ${name}`);
    assert.match(entrySrc, new RegExp(`\\b${name}\\b`), `entry.tsx missing ${name}`);
  }

  const barePx = [...shellCss.matchAll(/(\d+(?:\.\d+)?)px\b/g)]
    .map((m) => Number(m[1]))
    .filter((v) => v > 3);
  assert.deepEqual(barePx, [], `shell.css has bare px > 3: ${barePx.join(', ')}`);
  assert.deepEqual([...shellCss.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map((m) => m[0]), []);
  assert.match(shellCss, /@media\s*\(max-width:\s*40rem\)\s*\{[\s\S]*?\.rwb-tabs\[data-orientation='vertical'\]\s*\{[\s\S]*?grid-template-columns:\s*minmax\(0,\s*1fr\);/);

  const definedVars = new Set(
    [...`${tokensCss}\n${appearanceCss}\n${shellCss}`.matchAll(/(--[a-zA-Z0-9_-]+)\s*:/g)].map((m) => m[1]),
  );
  for (const match of shellCss.matchAll(/var\((--[a-zA-Z0-9_-]+)\s*(,)?/g)) {
    if (!match[2]) {
      assert.ok(definedVars.has(match[1]), `Unresolved CSS variable without fallback in shell.css: ${match[1]}`);
    }
  }
});

test('all 13 shell primitives mount in React 19 with full ARIA, className merging, and keyboard behavior', async (t) => {
  if (!fs.existsSync(shellDistEntry)) {
    if (process.env.RWB_REQUIRE_SHELL_DIST === '1') {
      assert.fail(`shell-dist/shell.js missing while RWB_REQUIRE_SHELL_DIST=1: ${shellDistEntry}`);
    }
    t.skip('shell-dist/shell.js is not built in pre-build unit lane');
    return;
  }

  const dom = createMinimalDom();
  const prevGlobals = {};
  const patchedKeys = [
    'window', 'document', 'Node', 'Element', 'HTMLElement', 'HTMLDialogElement',
    'HTMLInputElement', 'HTMLSelectElement', 'HTMLButtonElement', 'HTMLIFrameElement',
    'Text', 'Comment', 'Event', 'KeyboardEvent', 'MouseEvent', 'FocusEvent',
    'requestAnimationFrame', 'cancelAnimationFrame',
  ];
  for (const key of patchedKeys) {
    prevGlobals[key] = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: dom.window[key],
    });
  }

  const container = dom.document.createElement('div');
  dom.document.body.appendChild(container);

  const shell = await import(pathToFileURL(shellDistEntry).href);
  let handle = null;
  try {
    handle = shell.mountResearchShell(container, { marker: 'unit-test-shell' });
    await flushReact();

    // 1-4: GlassSurface, GlassCard, Button, Badge
    let buttonClicks = 0;
    handle.render({
      children: h(
        'div',
        null,
        h(shell.GlassSurface, { elevation: 'raised', interactive: true, className: 'custom-surface', 'aria-label': '表面' }, '表面内容'),
        h(
          shell.GlassCard,
          {
            title: '卡片标题',
            subtitle: '卡片副标题',
            glass: true,
            elevated: true,
            compact: true,
            className: 'custom-card',
            actions: h(shell.Badge, { tone: 'success', size: 'sm', className: 'custom-badge' }, '正常'),
            footer: h('span', { className: 'card-foot' }, '页脚'),
          },
          h('p', null, '卡片正文'),
        ),
        h(shell.Button, { variant: 'primary', size: 'lg', pressed: true, className: 'custom-btn', onClick: () => { buttonClicks += 1; } }, '主操作'),
        h(shell.Button, { pending: true, className: 'pending-btn', onClick: () => { buttonClicks += 1; } }, '处理中'),
      ),
    });
    await flushReact();

    const surface = container.querySelector('.rwb-shell-surface');
    assert.ok(surface.className.includes('custom-surface'));
    assert.equal(surface.getAttribute('data-elevation'), 'raised');
    assert.equal(surface.getAttribute('data-interactive'), 'true');

    const card = container.querySelector('.rwb-card');
    assert.ok(card.className.includes('custom-card'));
    assert.equal(card.getAttribute('data-glass'), 'true');
    assert.equal(card.getAttribute('data-elevated'), 'true');
    assert.equal(card.getAttribute('data-compact'), 'true');
    assert.equal(card.querySelector('.rwb-card-subtitle')?.textContent, '卡片副标题');
    assert.equal(card.querySelector('.rwb-card-footer .card-foot')?.textContent, '页脚');
    assert.ok(card.querySelector('.rwb-badge')?.className.includes('custom-badge'));
    assert.equal(card.querySelector('.rwb-badge')?.getAttribute('data-tone'), 'success');

    const primaryBtn = container.querySelector('.custom-btn');
    assert.ok(primaryBtn.className.includes('rwb-button'));
    assert.equal(primaryBtn.getAttribute('data-variant'), 'primary');
    assert.equal(primaryBtn.getAttribute('data-size'), 'lg');
    assert.equal(primaryBtn.getAttribute('aria-pressed'), 'true');
    primaryBtn.click();
    assert.equal(buttonClicks, 1);

    const pendingBtn = container.querySelector('.pending-btn');
    assert.equal(pendingBtn.disabled, true);
    assert.equal(pendingBtn.getAttribute('aria-busy'), 'true');
    pendingBtn.click();
    assert.equal(buttonClicks, 1);

    // 5-7: Field, SecretInput, Select
    handle.render({
      children: h(
        'div',
        null,
        h(
          shell.Field,
          { id: 'api-token', label: '访问密钥', description: '仅保存在系统凭据库', error: '密钥格式无效', required: true },
          (attrs) => h(shell.SecretInput, { ...attrs, className: 'custom-secret', defaultValue: 'sk-123' }),
        ),
        h(
          shell.Select,
          { className: 'custom-select', invalid: true, 'aria-label': '模式选择', defaultValue: 'clear' },
          h('option', { value: 'frosted' }, '磨砂'),
          h('option', { value: 'clear' }, '通透'),
        ),
      ),
    });
    await flushReact();

    const secretInput = container.querySelector('#api-token');
    assert.ok(secretInput.className.includes('rwb-secret-field'));
    assert.ok(secretInput.className.includes('custom-secret'));
    assert.equal(secretInput.getAttribute('type'), 'password');
    assert.equal(secretInput.getAttribute('autocomplete'), 'off');
    assert.equal(secretInput.getAttribute('aria-invalid'), 'true');
    assert.equal(secretInput.getAttribute('aria-required'), 'true');
    assert.equal(secretInput.getAttribute('aria-describedby'), 'api-token-description api-token-error');
    assert.equal(container.querySelector('#api-token-error')?.getAttribute('role'), 'alert');

    const secretToggle = container.querySelector('.rwb-secret-input button');
    assert.equal(secretToggle.getAttribute('aria-pressed'), 'false');
    secretToggle.click();
    await flushReact();
    assert.equal(secretInput.getAttribute('type'), 'text');
    assert.equal(secretToggle.getAttribute('aria-pressed'), 'true');

    const selectEl = container.querySelector('.custom-select');
    assert.ok(selectEl.className.includes('rwb-select'));
    assert.equal(selectEl.getAttribute('aria-invalid'), 'true');

    // 8-10: ToggleSwitch, SegmentedControl, Tabs
    let toggleEvents = [];
    let segValue = 'frosted';
    let tabValue = 'a';
    const renderInteractiveControls = () => {
      handle.render({
        children: h(
          'div',
          null,
          h(shell.ToggleSwitch, {
            label: '高对比度',
            description: '增强边框与文本对比度',
            defaultChecked: false,
            onChange: (e) => toggleEvents.push(e.target.checked),
          }),
          h(shell.SegmentedControl, {
            label: '玻璃层级',
            options: [
              { value: 'frosted', label: '磨砂' },
              { value: 'solid', label: '不透明', disabled: true },
              { value: 'clear', label: '通透' },
            ],
            value: segValue,
            onChange: (next) => {
              segValue = next;
              renderInteractiveControls();
            },
          }),
          h(shell.Tabs, {
            label: '设置分类',
            orientation: 'vertical',
            items: [
              { value: 'a', label: '常规', panel: h('div', null, '常规内容') },
              { value: 'b', label: '禁用项', disabled: true, panel: h('div', null, '禁用内容') },
              { value: 'c', label: '高级', panel: h('div', null, '高级内容') },
            ],
            value: tabValue,
            onChange: (next) => {
              tabValue = next;
              renderInteractiveControls();
            },
          }),
        ),
      });
    };
    renderInteractiveControls();
    await flushReact();

    const switchEl = container.querySelector('input[role="switch"]');
    assert.equal(switchEl.getAttribute('aria-checked'), 'false');
    const enterEvent = new dom.DomEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    switchEl.dispatchEvent(enterEvent);
    assert.equal(enterEvent.defaultPrevented, true);
    await flushReact();
    assert.equal(switchEl.getAttribute('aria-checked'), 'true');
    assert.deepEqual(toggleEvents, [true]);

    const radioGroup = container.querySelector('[role="radiogroup"]');
    assert.ok(radioGroup);
    const segRadios = radioGroup.querySelectorAll('input[type="radio"]');
    assert.equal(segRadios[1].disabled, true);
    segRadios[0].focus();
    segRadios[0].dispatchEvent(new dom.DomEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await flushReact();
    assert.equal(segValue, 'clear');
    assert.equal(dom.document.activeElement, segRadios[2]);

    const tablist = container.querySelector('[role="tablist"]');
    assert.equal(tablist.getAttribute('aria-orientation'), 'vertical');
    const tabBtns = tablist.querySelectorAll('[role="tab"]');
    assert.equal(tabBtns[1].disabled, true);
    tabBtns[0].focus();
    tabBtns[0].dispatchEvent(new dom.DomEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    await flushReact();
    assert.equal(tabValue, 'c');
    assert.equal(dom.document.activeElement, tabBtns[2]);
    assert.equal(container.querySelectorAll('[role="tabpanel"]')[2].hidden, false);

    // 11-13: GlassModal (focus trap, Escape, backdrop click, focus restoration), StatusBanner, StateView
    let modalOpen = false;
    let dismissed = 0;
    const renderModalScene = () => {
      handle.render({
        children: h(
          'div',
          null,
          h(shell.Button, { id: 'open-modal-btn', onClick: () => { modalOpen = true; renderModalScene(); } }, '打开弹窗'),
          h(
            shell.GlassModal,
            {
              title: '验证弹窗',
              open: modalOpen,
              size: 'lg',
              onClose: () => {
                modalOpen = false;
                renderModalScene();
              },
              footer: h(shell.Button, { id: 'modal-confirm-btn', variant: 'primary' }, '确认'),
            },
            h('input', { id: 'modal-input', type: 'text', placeholder: '输入值' }),
          ),
          h(shell.StatusBanner, { tone: 'danger', title: '连接失败', onDismiss: () => { dismissed += 1; } }, '请检查配置'),
          h(shell.StateView, { title: '正在加载', variant: 'loading', action: h(shell.Button, null, '重试') }),
          h(shell.StateView, { title: '加载错误', variant: 'error' }),
        ),
      });
    };
    renderModalScene();
    await flushReact();

    const triggerBtn = container.querySelector('#open-modal-btn');
    triggerBtn.focus();
    assert.equal(dom.document.activeElement, triggerBtn);

    triggerBtn.click();
    await flushReact();
    const dialogEl = container.querySelector('dialog.rwb-dialog');
    assert.equal(dialogEl.open, true);
    assert.equal(dialogEl.getAttribute('aria-modal'), 'true');
    assert.equal(dialogEl.getAttribute('data-size'), 'lg');

    const closeBtn = dialogEl.querySelector('header button');
    const confirmBtn = dialogEl.querySelector('#modal-confirm-btn');
    assert.equal(dom.document.activeElement, closeBtn);

    // Tab wrap backward from first -> last
    closeBtn.dispatchEvent(new dom.DomEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
    assert.equal(dom.document.activeElement, confirmBtn);

    // Tab wrap forward from last -> first
    confirmBtn.dispatchEvent(new dom.DomEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    assert.equal(dom.document.activeElement, closeBtn);

    // Clicking inside surface must NOT close modal
    dialogEl.querySelector('.rwb-dialog-surface').dispatchEvent(new dom.DomEvent('click', { bubbles: true }));
    await flushReact();
    assert.equal(modalOpen, true);

    // Clicking dialog backdrop MUST close modal and restore focus
    dialogEl.dispatchEvent(new dom.DomEvent('click', { bubbles: true }));
    await flushReact();
    assert.equal(modalOpen, false);
    assert.equal(dialogEl.open, false);
    assert.equal(dom.document.activeElement, triggerBtn);

    // Reopen and close via Escape
    triggerBtn.click();
    await flushReact();
    assert.equal(dialogEl.open, true);
    dialogEl.dispatchEvent(new dom.DomEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await flushReact();
    assert.equal(dialogEl.open, false);
    assert.equal(dom.document.activeElement, triggerBtn);

    // StatusBanner & StateView
    const statusBanner = container.querySelector('.rwb-status');
    assert.equal(statusBanner.getAttribute('role'), 'alert');
    statusBanner.querySelector('.rwb-status-actions button').click();
    assert.equal(dismissed, 1);

    const stateViews = container.querySelectorAll('.rwb-state');
    assert.equal(stateViews[0].getAttribute('role'), 'status');
    assert.equal(stateViews[0].getAttribute('aria-busy'), 'true');
    assert.equal(stateViews[1].getAttribute('role'), 'alert');

    // Hardening edge cases:
    // 1. All-disabled Tabs: none selected, none tabIndex=0, all panels hidden
    // 2. Single-enabled SegmentedControl & Tabs: ArrowRight/Home/End do not fire redundant onChange
    // 3. GlassModal: tabIndex=-1 on dialog, [inert] excluded from focus trap, closeOnEscape=false respected
    let redundantSegCalls = 0;
    let redundantTabCalls = 0;
    let lockedEscapeCalls = 0;
    handle.render({
      children: h(
        'div',
        null,
        h(shell.Tabs, {
          label: '全部禁用标签',
          items: [
            { value: 'd1', label: '禁用1', disabled: true, panel: h('div', null, '面板1') },
            { value: 'd2', label: '禁用2', disabled: true, panel: h('div', null, '面板2') },
          ],
          value: 'd1',
          onChange: () => { redundantTabCalls += 1; },
        }),
        h(shell.SegmentedControl, {
          label: '单可用分段',
          options: [
            { value: 'only', label: '唯一可用' },
            { value: 'off', label: '禁用', disabled: true },
          ],
          value: 'only',
          onChange: () => { redundantSegCalls += 1; },
        }),
        h(shell.Tabs, {
          label: '单可用标签',
          items: [
            { value: 'only-tab', label: '唯一标签', panel: h('div', null, '唯一面板') },
            { value: 'off-tab', label: '禁用标签', disabled: true, panel: h('div', null, '禁用面板') },
          ],
          value: 'only-tab',
          onChange: () => { redundantTabCalls += 1; },
        }),
        h(
          shell.GlassModal,
          {
            title: '不可Escape关闭弹窗',
            open: true,
            closeOnEscape: false,
            onClose: () => { lockedEscapeCalls += 1; },
            footer: h('div', { inert: true }, h(shell.Button, { id: 'inert-btn' }, '惰性按钮')),
          },
          h('input', { id: 'active-modal-input', type: 'text' }),
        ),
      ),
    });
    await flushReact();

    const tablists = container.querySelectorAll('[role="tablist"]');
    const allDisabledTabs = tablists[0].querySelectorAll('[role="tab"]');
    assert.equal(allDisabledTabs[0].getAttribute('aria-selected'), 'false');
    assert.equal(allDisabledTabs[0].getAttribute('tabindex'), '-1');
    assert.equal(container.querySelectorAll('[role="tabpanel"]')[0].hidden, true);
    assert.equal(container.querySelectorAll('[role="tabpanel"]')[1].hidden, true);

    const singleSegRadio = container.querySelector('.rwb-segments input[type="radio"]');
    singleSegRadio.dispatchEvent(new dom.DomEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    assert.equal(redundantSegCalls, 0);

    const singleTabBtn = tablists[1].querySelector('[role="tab"]');
    singleTabBtn.dispatchEvent(new dom.DomEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    assert.equal(redundantTabCalls, 0);

    const lockedDialog = container.querySelector('dialog.rwb-dialog');
    assert.equal(lockedDialog.getAttribute('tabindex'), '-1');
    const modalCloseBtn = lockedDialog.querySelector('header button');
    const modalInput = lockedDialog.querySelector('#active-modal-input');
    modalInput.focus();
    // Tab from modalInput must skip inert #inert-btn and wrap back to header close button
    modalInput.dispatchEvent(new dom.DomEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    assert.equal(dom.document.activeElement === modalCloseBtn, true);

    lockedDialog.dispatchEvent(new dom.DomEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    lockedDialog.dispatchEvent(new dom.DomEvent('cancel', { bubbles: false, cancelable: true }));
    await flushReact();
    assert.equal(lockedEscapeCalls, 0);
  } finally {
    handle?.dispose();
    await flushReact();
    for (const key of patchedKeys) {
      if (prevGlobals[key]) Object.defineProperty(globalThis, key, prevGlobals[key]);
      else delete globalThis[key];
    }
  }
});
