// Comfy Dhows site translation layer: picks the language, loads its phrase file, and translates each render.
(function () {
  var LANGS = { en: 'English', it: 'Italiano', de: 'Deutsch', fr: 'Français', es: 'Español', pt: 'Português', zh: '中文' };
  var LOCALE = { en: 'en-GB', it: 'it-IT', de: 'de-DE', fr: 'fr-FR', es: 'es-ES', pt: 'pt-PT', zh: 'zh-CN' };
  var m = location.pathname.match(/^\/(it|de|fr|es|pt|zh)(\/|$)/);
  var lang = m ? m[1] : null, saved = null;
  try { saved = localStorage.getItem('cdh_lang'); } catch (e) {}
  var q = new URLSearchParams(location.search).get('lang');
  if (!lang && q && LANGS[q]) lang = q;
  if (!lang && saved && LANGS[saved]) lang = saved;
  if (!lang) {
    var prefs = navigator.languages || [navigator.language || 'en'];
    for (var i = 0; i < prefs.length; i++) { var c = String(prefs[i] || '').slice(0, 2).toLowerCase(); if (LANGS[c]) { lang = c; break; } }
  }
  lang = lang || 'en';
  if (m) try { localStorage.setItem('cdh_lang', lang); } catch (e) {}
  window.CDH_LANG = lang;
  window.CDH_LOCALE = LOCALE[lang];
  document.documentElement.lang = lang === 'zh' ? 'zh-Hans' : lang;
  window.CDH_DICT = window.CDH_DICT || {};
  if (lang !== 'en' && !window.CDH_DICT[lang]) document.write('<script src="/i18n/' + lang + '.js"><\/script>');

  var cache = {}, rx = null, rxLang = null;
  function dict() { return window.CDH_DICT[window.CDH_LANG] || null; }
  function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function fragRx(d) {
    if (rxLang === window.CDH_LANG) return rx;
    var keys = Object.keys(d).filter(function (k) { return k.length > 1; }).sort(function (a, b) { return b.length - a.length; });
    rx = new RegExp(keys.map(function (k) {
      return (/^\p{L}/u.test(k) ? '(?<!\\p{L})' : '') + esc(k) + (/\p{L}$/u.test(k) ? '(?!\\p{L})' : '');
    }).join('|'), 'gu');
    rxLang = window.CDH_LANG; cache = {};
    return rx;
  }
  function tr(s, d) {
    var core = s.replace(/\s+/g, ' ').trim();
    if (!core || !/\p{L}/u.test(core)) return s;
    if (Object.prototype.hasOwnProperty.call(d, core)) return keepSpace(s, d[core]);
    if (Object.prototype.hasOwnProperty.call(cache, core)) return keepSpace(s, cache[core]);
    var out = core.replace(fragRx(d), function (k) { return d[k]; });
    cache[core] = out;
    return keepSpace(s, out);
  }
  function keepSpace(orig, txt) {
    var lead = /^\s/.test(orig) ? ' ' : '', tail = /\s$/.test(orig) ? ' ' : '';
    return lead + txt + tail;
  }
  var ATTRS = ['placeholder', 'aria-label', 'alt', 'title'];
  function translate(root) {
    var d = dict();
    syncSwitcher(root);
    if (!d) return;
    var tas = root.querySelectorAll ? root.querySelectorAll('textarea[placeholder]') : [];
    for (var j = 0; j < tas.length; j++) { var p = tas[j].getAttribute('placeholder'), px = tr(p, d); if (px !== p) tas[j].setAttribute('placeholder', px); }
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode: function (n) {
        if (n.nodeType === 1) {
          var t = n.tagName;
          if (t === 'SCRIPT' || t === 'STYLE' || t === 'TEXTAREA' || (n.hasAttribute && n.hasAttribute('data-noi18n'))) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var n;
    while ((n = w.nextNode())) {
      if (n.nodeType === 3) { var v = tr(n.nodeValue, d); if (v !== n.nodeValue) n.nodeValue = v; continue; }
      for (var i = 0; i < ATTRS.length; i++) {
        var a = n.getAttribute(ATTRS[i]);
        if (a) { var x = tr(a, d); if (x !== a) n.setAttribute(ATTRS[i], x); }
      }
    }
  }
  function syncSwitcher(root) {
    var sels = root.querySelectorAll ? root.querySelectorAll('.lang select') : [];
    for (var i = 0; i < sels.length; i++) {
      sels[i].value = window.CDH_LANG;
      var code = sels[i].parentNode.querySelector('.lang-code');
      if (code) code.textContent = window.CDH_LANG === 'zh' ? '中文' : window.CDH_LANG.toUpperCase();
    }
  }
  window.CDH_TRANSLATE = translate;

  document.addEventListener('change', function (e) {
    var s = e.target;
    if (!s.matches || !s.matches('.lang select')) return;
    var to = s.value; if (!LANGS[to]) return;
    try { localStorage.setItem('cdh_lang', to); } catch (err) {}
    var file = location.pathname.replace(/^\/(it|de|fr|es|pt|zh)(\/|$)/, '/').split('/').pop() || '';
    var params = new URLSearchParams(location.search); params.delete('lang');
    var qs = params.toString();
    location.href = (to === 'en' ? '/' : '/' + to + '/') + file + (qs ? '?' + qs : '') + location.hash;
  });
})();
