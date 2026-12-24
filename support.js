// Comfy Dhows page engine: renders the page template, then updates only what changed.
(function () {
  class DCLogic {
    constructor(props) { this.props = props || {}; this.state = {}; }
    setState(p) { Object.assign(this.state, typeof p === 'function' ? p(this.state) : p); if (this.__render) this.__render(); }
    forceUpdate() { if (this.__render) this.__render(); }
  }
  window.DCLogic = DCLogic;
  const HOLE = /\{\{\s*([^}]+?)\s*\}\}/g;
  const whole = (s) => { const m = (s || '').match(/^\s*\{\{\s*([^}]+?)\s*\}\}\s*$/); return m && m[1]; };
  const get = (p, scope) => {
    p = p.trim();
    if (p === 'true') return true; if (p === 'false') return false;
    if (/^-?\d+(\.\d+)?$/.test(p)) return +p;
    return p.split('.').reduce((o, k) => (o == null ? undefined : o[k]), scope);
  };
  const TEXTY = ['text', 'date', 'email', 'tel', 'search', 'number', 'password', 'url'];
  const IMG = /^\/img\/([0-9a-f]{32})\.jpg$/, W = [480, 800, 1200, 1800];
  function picture(el, node, src) {
    const m = IMG.exec(src); if (!m) return el.setAttribute('src', src);
    const hero = !!node.closest('.hero,.hp');
    if (hero) el.setAttribute('fetchpriority', 'high'); else el.setAttribute('loading', 'lazy');
    el.setAttribute('decoding', 'async');
    el.setAttribute('sizes', hero ? '(max-width:820px) 160vw, 100vw' : 'auto, (max-width:820px) 100vw, 50vw');
    el.setAttribute('srcset', W.map((w) => '/img/' + m[1] + '-' + w + '.webp ' + w + 'w').join(', '));
    el.setAttribute('src', '/img/' + m[1] + '-1200.webp');
  }
  function proc(node, scope, out) {
    if (node.nodeType === 3) { out.appendChild(document.createTextNode(node.textContent.replace(HOLE, (_, p) => { const v = get(p, scope); return v == null ? '' : v; }))); return; }
    if (node.nodeType !== 1) return;
    const tag = node.tagName.toLowerCase();
    if (tag === 'helmet') return;
    if (tag === 'sc-if') { if (get(whole(node.getAttribute('value')), scope)) [...node.childNodes].forEach((c) => proc(c, scope, out)); return; }
    if (tag === 'sc-for') {
      const list = get(whole(node.getAttribute('list')), scope) || [];
      const as = node.getAttribute('as');
      list.forEach((it, i) => { const sc = Object.create(scope); sc[as] = it; sc.$index = i; [...node.childNodes].forEach((c) => proc(c, sc, out)); });
      return;
    }
    const el = node.namespaceURI && node.namespaceURI !== 'http://www.w3.org/1999/xhtml'
      ? document.createElementNS(node.namespaceURI, node.tagName) : document.createElement(tag);
    const props = {}, on = {};
    for (const a of [...node.attributes]) {
      const w = whole(a.value);
      if (a.name.startsWith('on') && w) {
        const fn = get(w, scope); if (typeof fn !== 'function') continue;
        let ev = a.name.slice(2).toLowerCase();
        if (ev === 'change') { const t = (node.getAttribute('type') || 'text').toLowerCase(); if (tag === 'textarea' || (tag === 'input' && TEXTY.includes(t))) ev = 'input'; }
        on[ev] = fn; continue;
      }
      let v = w ? get(w, scope) : a.value.replace(HOLE, (_, p) => { const x = get(p, scope); return x == null ? '' : x; });
      if (['value', 'checked', 'disabled'].includes(a.name)) props[a.name] = a.name === 'value' ? (v == null ? '' : String(v)) : !!v;
      if (v === false || v == null) continue;
      if (tag === 'img' && a.name === 'src') { picture(el, node, String(v)); continue; }
      if (a.name === 'aria-label' && tag === 'button' && /^Close/.test(v)) el.setAttribute('data-close', '');
      el.setAttribute(a.name, v === true ? '' : String(v));
    }
    listen(el, on);
    [...node.childNodes].forEach((c) => proc(c, scope, el));
    out.appendChild(el);
    el.__p = props; apply(el, props);
  }
  function listen(el, on) {
    el.__h = on; el.__l = el.__l || {};
    for (const ev in on) if (!el.__l[ev]) { el.__l[ev] = 1; el.addEventListener(ev, (e) => { const f = el.__h[ev]; if (f) f(e); }); }
  }
  function apply(el, p) { for (const k in p) if (el[k] !== p[k]) { try { el[k] = p[k]; } catch (e) {} } }
  // Same kind of element, and the same thing if it carries a name.
  const key = (n) => (n.nodeType === 1 ? n.id || n.getAttribute('aria-labelledby') || n.getAttribute('data-key') || (n.tagName === 'IFRAME' ? n.getAttribute('data-src') : '') : '');
  const same = (a, b) => a.nodeType === b.nodeType && (a.nodeType !== 1 || (a.tagName === b.tagName && key(a) === key(b)));
  function morph(o, n) {
    if (o.nodeType === 3) { if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue; return; }
    for (const a of [...o.attributes]) if (!n.hasAttribute(a.name) && !(a.name === 'open' && o.tagName === 'DETAILS') && a.name !== 'tabindex' && !(a.name === 'src' && o.tagName === 'IFRAME')) o.removeAttribute(a.name);
    for (const a of [...n.attributes]) if (o.getAttribute(a.name) !== a.value && !(a.name === 'open' && o.tagName === 'DETAILS')) o.setAttribute(a.name, a.value);
    listen(o, n.__h || {});
    kids(o, n);
    if (o.tagName === 'SELECT') { if (o.value !== n.value) o.value = n.value; }
    o.__p = n.__p; apply(o, n.__p || {});
  }
  function kids(o, n) {
    const next = [...n.childNodes]; let cur = o.firstChild;
    next.forEach((x, i) => {
      if (cur && !same(cur, x)) {
        let j = cur.nextSibling; while (j && !same(j, x)) j = j.nextSibling;
        const stays = next.slice(i + 1).some((y) => y.nodeType === 1 && same(cur, y));
        if (j && !stays) { while (cur !== j) { const t = cur.nextSibling; cur.remove(); cur = t; } }
      }
      if (cur && same(cur, x)) { const t = cur.nextSibling; morph(cur, x); cur = t; } else o.insertBefore(x, cur);
    });
    while (cur) { const t = cur.nextSibling; cur.remove(); cur = t; }
  }
  // Pop-ups: move focus in, keep it in, close on Escape, stop the page behind from scrolling, give focus back.
  const root = document.documentElement;
  let shown = null, opener = null, last = null;
  const FOC = 'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex="0"]';
  const top = () => { const d = document.querySelectorAll('[role=dialog]'); return d[d.length - 1] || null; };
  document.addEventListener('click', (e) => { last = e.target.closest && e.target.closest('a,button'); }, true);
  function dialogs() {
    const d = top(); if (d === shown) return;
    if (d) {
      if (!shown) { opener = last; const gap = innerWidth - root.clientWidth; document.body.style.paddingRight = gap ? gap + 'px' : ''; root.classList.add('modal'); }
      d.setAttribute('tabindex', '-1'); d.focus({ preventScroll: true });
    } else {
      root.classList.remove('modal'); document.body.style.paddingRight = '';
      if (opener && opener.isConnected) opener.focus({ preventScroll: true });
    }
    shown = d;
  }
  const pop = () => document.querySelector('[aria-controls="guests-pop"][aria-expanded="true"]');
  document.addEventListener('pointerdown', (e) => { const p = pop(); if (p && !p.parentNode.contains(e.target)) p.click(); });
  document.addEventListener('keydown', (e) => {
    const d = top();
    if (e.key === 'Escape') { const b = d ? d.querySelector('[data-close]') : pop(); if (b) b.click(); return; }
    if (e.key !== 'Tab' || !d) return;
    const f = [...d.querySelectorAll(FOC)].filter((x) => x.offsetParent !== null); if (!f.length) return;
    const a = document.activeElement, first = f[0], end = f[f.length - 1];
    if (!d.contains(a) || (e.shiftKey && (a === first || a === d))) { e.preventDefault(); (e.shiftKey ? end : first).focus(); }
    else if (!e.shiftKey && a === end) { e.preventDefault(); first.focus(); }
  });
  // Maps come from Google and can be slow: fetch them only after the page itself has finished loading.
  function maps() { if (document.readyState === 'complete') document.querySelectorAll('iframe[data-src]:not([src])').forEach((f) => { f.src = f.dataset.src; }); }
  addEventListener('load', maps);
  // Sideways sliders: position dots, arrows, and one small nudge the first time they come into view.
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  function rails() {
    document.querySelectorAll('.rctl').forEach((c) => {
      const r = c.nextElementSibling, n = r.children.length, dots = c.querySelector('.rdots'); if (!n || !c.offsetParent) return;
      const step = n > 1 ? r.children[1].offsetLeft - r.children[0].offsetLeft : 1, end = r.scrollLeft + r.clientWidth >= r.scrollWidth - 4;
      const at = end ? n - 1 : Math.min(n - 1, Math.round(r.scrollLeft / step));
      if (dots.children.length !== n) dots.innerHTML = '<i></i>'.repeat(n);
      [...dots.children].forEach((d, i) => d.classList.toggle('on', i === at));
      const b = c.querySelectorAll('button'); b[0].disabled = r.scrollLeft < 4; b[1].disabled = end;
      const y = r.getBoundingClientRect();
      if (!r.__seen && y.top < innerHeight * 0.7 && y.bottom > 0) { r.__seen = true; if (r.scrollLeft < 4) r.classList.add('nudge'); }
    });
    const ft = document.querySelector('footer'); root.classList.toggle('foot', !!ft && ft.getBoundingClientRect().top < innerHeight - 60);
    const cats = document.querySelector('.cats');
    if (cats) {
      const box = cats.firstElementChild, line = cats.getBoundingClientRect().bottom + 40; let on = null;
      cats.querySelectorAll('a').forEach((a) => { const s = document.getElementById(a.getAttribute('href').slice(1)); if (s && s.getBoundingClientRect().top <= line) on = a; });
      cats.querySelectorAll('a').forEach((a) => { if (a === on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
      if (on && cats.__on !== on) { cats.__on = on; box.scrollTo({ left: on.offsetLeft - 60, behavior: still() ? 'auto' : 'smooth' }); }
      cats.classList.toggle('more', box.scrollLeft + box.clientWidth < box.scrollWidth - 6);
      root.classList.toggle('past', !!on && scrollY > 180);
    }
  }
  let tick = 0;
  const soon = () => { if (!tick) tick = requestAnimationFrame(() => { tick = 0; rails(); }); };
  document.addEventListener('scroll', soon, true); addEventListener('resize', soon); addEventListener('load', soon);
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('.rctl [data-dir]'); if (!b) return;
    const r = b.parentNode.nextElementSibling, step = r.children[1].offsetLeft - r.children[0].offsetLeft;
    const from = Date.now() - (r.__at || 0) < 900 ? r.__to : Math.round(r.scrollLeft / step);
    r.__to = Math.max(0, Math.min(r.children.length - 1, from + +b.dataset.dir)); r.__at = Date.now();
    r.classList.remove('nudge'); r.scrollTo({ left: step * r.__to, behavior: still() ? 'auto' : 'smooth' });
  });
  document.addEventListener('DOMContentLoaded', () => {
    const host = document.querySelector('x-dc');
    const tpl = document.getElementById('dc-tpl').content;
    const helmet = tpl.querySelector('helmet');
    if (helmet) [...helmet.children].forEach((n) => document.head.appendChild(n.cloneNode(true)));
    const code = document.querySelector('script[data-dc-script]').textContent;
    const Component = new Function('DCLogic', code + '\nreturn Component;')(DCLogic);
    const c = new Component({});
    c.__render = () => {
      const vals = c.renderVals();
      const frag = document.createDocumentFragment();
      [...tpl.childNodes].forEach((n) => proc(n, vals, frag));
      if (window.CDH_TRANSLATE) window.CDH_TRANSLATE(frag);
      if (host.firstChild) kids(host, frag); else host.appendChild(frag);
      dialogs();
      rails(); maps();
    };
    c.__render();
    if (c.componentDidMount) c.componentDidMount();
    const h = location.hash.length > 1 && document.getElementById(location.hash.slice(1));
    if (h) h.scrollIntoView();
  });
})();
