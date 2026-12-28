// Building blocks for the pages. Text from add-ons only ever goes in as text, never as HTML.
import { svg } from './icons.js';

export function h(tag, props, ...kids) {
  const [name, ...classes] = tag.split('.'), e = document.createElement(name || 'div');
  if (classes.length) e.className = classes.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style') e.style.cssText = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  add(e, kids);
  return e;
}
export function add(e, kids) {
  for (const k of [kids].flat(3)) if (k || k === 0) e.append(k);
  return e;
}
export function icon(name, text) {
  const e = h('span.icon');
  e.innerHTML = svg(name, text);
  return e;
}
export const button = (name, label, onclick, cls = '') => h('button.pill' + cls, { type: 'button', onclick }, name && icon(name), h('span', null, label));
export const round = (name, label, onclick, text) => h('button.round', { type: 'button', onclick, 'aria-label': label, title: label }, icon(name, text));
export const spinner = () => h('span.spinner');

export const web = url => /^https?:/.test(url || '') ? url : '';
// A picture that fades in, trying each address in turn; `name` shows when there's none.
export function picture(urls, name, lazy = true) {
  const list = [urls].flat().filter(web), box = h('div.art');
  const none = () => { if (name) box.append(h('span.cover', null, name)); };
  if (!list.length) { none(); return box; }
  const img = h('img', { alt: '', loading: lazy ? 'lazy' : 'eager', decoding: 'async', draggable: 'false' });
  img.onload = () => img.classList.add('in');
  img.onerror = () => { list.shift(); if (list.length) img.src = list[0]; else { img.remove(); none(); } };
  img.src = list[0];
  box.append(img);
  return box;
}

let toastTimer;
export function toast(text) {
  const e = document.getElementById('toast');
  e.textContent = text;
  e.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => e.classList.remove('show'), 4500);
}

// A panel over the page. Returns a function that closes it.
export function sheet(title, sub, body, cls = '') {
  const before = document.activeElement;
  const close = () => { box.remove(); document.removeEventListener('keydown', key, true); removeEventListener('hashchange', close); if (before && before.isConnected) before.focus({ preventScroll: true }); };
  const key = e => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(); } };
  const box = h('div.over' + cls, { onclick: e => { if (e.target === box) close(); } },
    h('div.sheet', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabindex: '-1' },
      h('div.sheet-head', null, h('div', null, h('h2', null, title), sub && h('p.dim', null, sub)), round('close', 'Close', () => close())),
      h('div.sheet-body', null, body)));
  (document.fullscreenElement || document.body).append(box);
  document.addEventListener('keydown', key, true);
  addEventListener('hashchange', close);
  box.firstChild.focus({ preventScroll: true });
  return close;
}

// One version in a list, as on the Mac.
export function versionRow(o, best, on, pick) {
  const S = TV.streams;
  return h('button.version' + (on ? '.on' : ''), { type: 'button', onclick: pick },
    h('span.quality', null, S.label(o)),
    h('span.about', null,
      h('b', null, [best ? 'Best match' : '', o.hdr, o.instant ? 'Instant' : ''].filter(Boolean).join('  ·  ') || o.source || 'Version'),
      h('span', null, S.tags(o)),
      h('small', null, S.origin(o)),
      h('small.file', null, S.clean(o.file || ''))),
    icon(on ? 'check' : 'play'));
}
export const go = path => { location.hash = '#/' + path; };
export const enc = encodeURIComponent;
