// Minimal local stand-in for the Design canvas runtime, for previewing .dc.html pages only.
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
    const props = {};
    for (const a of [...node.attributes]) {
      const w = whole(a.value);
      if (a.name.startsWith('on') && w) {
        const fn = get(w, scope); if (typeof fn !== 'function') continue;
        let ev = a.name.slice(2).toLowerCase();
        if (ev === 'change') { const t = (node.getAttribute('type') || 'text').toLowerCase(); if (tag === 'textarea' || (tag === 'input' && TEXTY.includes(t))) ev = 'input'; }
        el.addEventListener(ev, fn);
        continue;
      }
      let v = w ? get(w, scope) : a.value.replace(HOLE, (_, p) => { const x = get(p, scope); return x == null ? '' : x; });
      if (['value', 'checked', 'disabled'].includes(a.name)) props[a.name] = v;
      if (v === false || v == null) continue;
      el.setAttribute(a.name, v === true ? '' : String(v));
    }
    [...node.childNodes].forEach((c) => proc(c, scope, el));
    out.appendChild(el);
    for (const k in props) { try { el[k] = k === 'value' ? (props[k] == null ? '' : props[k]) : !!props[k]; } catch (e) {} }
  }
  document.addEventListener('DOMContentLoaded', () => {
    const host = document.querySelector('x-dc');
    const tplEl = document.getElementById('dc-tpl');
    const tpl = tplEl ? tplEl.content.cloneNode(true) : host.cloneNode(true);
    const helmet = tpl.querySelector('helmet');
    if (helmet) [...helmet.children].forEach((n) => document.head.appendChild(n.cloneNode(true)));
    const code = document.querySelector('script[data-dc-script]').textContent;
    const Component = new Function('DCLogic', code + '\nreturn Component;')(DCLogic);
    const c = new Component({});
    const FOC = 'input,textarea,button,a,select';
    c.__render = () => {
      const act = document.activeElement; let idx = -1, sel = null;
      if (act && host.contains(act)) { idx = [...host.querySelectorAll(FOC)].indexOf(act); try { sel = [act.selectionStart, act.selectionEnd]; } catch (e) {} }
      const vals = c.renderVals();
      const frag = document.createDocumentFragment();
      [...tpl.childNodes].forEach((n) => proc(n, vals, frag));
      if (window.CDH_TRANSLATE) window.CDH_TRANSLATE(frag);
      const keep = 'moveBefore' in Element.prototype ? [...host.querySelectorAll('iframe[data-keep]')] : [], marks = [];
      frag.querySelectorAll('iframe[data-keep]').forEach((nf) => { const i = keep.findIndex((o) => o.getAttribute('src') === nf.getAttribute('src')); if (i < 0) return; const o = keep.splice(i, 1)[0]; const m = document.createComment('keep'); nf.replaceWith(m); document.body.moveBefore(o, null); marks.push([m, o]); });
      host.replaceChildren(frag);
      marks.forEach(([m, o]) => { m.parentNode.moveBefore(o, m); m.remove(); });
      if (idx >= 0) { const t = host.querySelectorAll(FOC)[idx]; if (t) { t.focus(); if (sel && sel[0] != null) try { t.setSelectionRange(sel[0], sel[1]); } catch (e) {} } }
    };
    c.__render();
    if (c.componentDidMount) c.componentDidMount();
  });
})();
