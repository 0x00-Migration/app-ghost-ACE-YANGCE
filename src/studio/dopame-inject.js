(function () {
  'use strict';

  // Never inject inside preview iframes (e.g. Ghost Design & Branding preview iframe)
  if (window.self !== window.top) return;
  if (window.__DOPAME_GHOST_INJECTED__) return;
  window.__DOPAME_GHOST_INJECTED__ = true;

  var STORAGE_KEY = 'dopame_ghost_lang';

  function getLang() {
    try {
      var q = new URLSearchParams(window.location.search).get('lang');
      if (q === 'en' || q === 'zh') {
        localStorage.setItem(STORAGE_KEY, q);
        return q;
      }
      var saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'en' || saved === 'zh') return saved;
    } catch (_) {}
    return 'zh';
  }

  var LABELS = {
    zh: {
      navAria: 'Dopame 快速切换栏',
      home: '博客首页',
      admin: '管理后台',
      studio: '出版工作台',
      langToggle: 'EN',
      langToggleAria: '切换为英文',
    },
    en: {
      navAria: 'Dopame Quick Switcher',
      home: 'Blog',
      admin: 'Admin',
      studio: 'Studio',
      langToggle: 'ZH',
      langToggleAria: 'Switch language to Chinese',
    },
  };

  function injectQuickNav() {
    if (document.getElementById('dopame-quick-nav')) return;

    var style = document.createElement('style');
    style.id = 'dopame-quick-nav-style';
    style.textContent =
      '#dopame-quick-nav{position:fixed;right:14px;bottom:14px;z-index:2147483000;display:inline-flex;align-items:center;gap:4px;padding:5px 7px;border-radius:999px;background:rgba(15,23,42,0.88);backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,0.16);box-shadow:0 8px 24px rgba(0,0,0,0.22);font:600 12px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#f8fafc;}' +
      '#dopame-quick-nav a,#dopame-quick-nav button{appearance:none;border:none;background:transparent;color:#e2e8f0;text-decoration:none;padding:6px 10px;border-radius:999px;cursor:pointer;font:inherit;line-height:1;white-space:nowrap;}' +
      '#dopame-quick-nav a:hover,#dopame-quick-nav button:hover{background:rgba(255,255,255,0.14);color:#ffffff;}' +
      '#dopame-quick-nav a[aria-current="page"]{background:#2563eb;color:#ffffff;}' +
      '#dopame-quick-nav a:focus-visible,#dopame-quick-nav button:focus-visible{outline:2px solid #60a5fa;outline-offset:2px;}' +
      '#dopame-quick-nav .dqn-sep{width:1px;height:14px;background:rgba(255,255,255,0.2);margin:0 2px;}';
    (document.head || document.documentElement).appendChild(style);

    var nav = document.createElement('nav');
    nav.id = 'dopame-quick-nav';

    var renderNav = function () {
      var lang = getLang();
      var dict = LABELS[lang] || LABELS.zh;
      var path = window.location.pathname || '/';
      var isAdmin = path.indexOf('/ghost') === 0;
      var isStudio = path.indexOf('/_studio') === 0;
      var isHome = !isAdmin && !isStudio;

      nav.setAttribute('aria-label', dict.navAria);
      nav.innerHTML = '';

      var makeLink = function (href, text, current) {
        var a = document.createElement('a');
        a.href = href;
        a.textContent = text;
        if (current) a.setAttribute('aria-current', 'page');
        return a;
      };

      nav.appendChild(makeLink('/', dict.home, isHome));
      nav.appendChild(makeLink('/ghost/', dict.admin, isAdmin));
      nav.appendChild(makeLink('/_studio?lang=' + lang, dict.studio, isStudio));

      var sep = document.createElement('span');
      sep.className = 'dqn-sep';
      sep.setAttribute('aria-hidden', 'true');
      nav.appendChild(sep);

      var langBtn = document.createElement('button');
      langBtn.type = 'button';
      langBtn.textContent = dict.langToggle;
      langBtn.setAttribute('aria-label', dict.langToggleAria);
      langBtn.addEventListener('click', function () {
        var next = getLang() === 'zh' ? 'en' : 'zh';
        try {
          localStorage.setItem(STORAGE_KEY, next);
        } catch (_) {}
        renderNav();
      });
      nav.appendChild(langBtn);
    };

    renderNav();
    (document.body || document.documentElement).appendChild(nav);
  }

  // WAI-ARIA Enhancer: guarantees 0 unnamed interactive controls across Ghost public theme & Admin SPA
  function humanizeToken(raw) {
    if (!raw) return '';
    return String(raw)
      .replace(/^https?:\/\/[^/]+/, '')
      .replace(/^#\/?/, '')
      .replace(/[-_./:#?=&]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function hasAccessibleName(el) {
    var ariaLabel = (el.getAttribute('aria-label') || '').trim();
    if (ariaLabel) return true;

    var labelledBy = (el.getAttribute('aria-labelledby') || '').trim();
    if (labelledBy) {
      var parts = labelledBy.split(/\s+/);
      for (var i = 0; i < parts.length; i++) {
        var ref = document.getElementById(parts[i]);
        if (ref && (ref.textContent || '').trim()) return true;
      }
    }

    var title = (el.getAttribute('title') || '').trim();
    if (title) return true;

    var tag = el.tagName.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') {
      if (el.id) {
        try {
          var lbl = document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
          if (lbl && (lbl.textContent || '').trim()) return true;
        } catch (_) {}
      }
      var parentLbl = el.closest('label');
      if (parentLbl && (parentLbl.textContent || '').trim()) return true;
      if ((el.getAttribute('placeholder') || '').trim()) return true;
      if (tag === 'input' && (el.type === 'submit' || el.type === 'button' || el.type === 'reset') && (el.value || '').trim()) {
        return true;
      }
      return false;
    }

    var text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
    if (text) return true;

    var img = el.querySelector('img[alt]');
    if (img && (img.getAttribute('alt') || '').trim()) return true;

    var svgTitle = el.querySelector('svg title');
    if (svgTitle && (svgTitle.textContent || '').trim()) return true;

    return false;
  }

  function inferLabel(el) {
    var tag = el.tagName.toLowerCase();
    var attrs = [
      'data-test-nav',
      'data-test-button',
      'data-test-link',
      'data-test-input',
      'data-tooltip',
      'placeholder',
      'name',
      'id',
    ];
    for (var i = 0; i < attrs.length; i++) {
      var v = el.getAttribute(attrs[i]);
      if (v && v.trim()) {
        var clean = humanizeToken(v);
        if (clean) return clean.charAt(0).toUpperCase() + clean.slice(1);
      }
    }

    if (tag === 'a') {
      var href = el.getAttribute('href') || '';
      if (href === '/' || href === '#/' || href === '#/dashboard') return 'Home';
      var hrefLabel = humanizeToken(href);
      if (hrefLabel) return 'Open ' + hrefLabel;
      return 'Navigation link';
    }

    var cls = typeof el.className === 'string' ? el.className : '';
    if (/search/i.test(cls)) return 'Search';
    if (/close|dismiss|cancel/i.test(cls)) return 'Close';
    if (/menu|burger|nav|toggle/i.test(cls)) return 'Toggle menu';
    if (/settings|gear|cog/i.test(cls)) return 'Settings';
    if (/user|avatar|profile|account/i.test(cls)) return 'User menu';
    if (/add|new|plus|create/i.test(cls)) return 'Create new';
    if (/edit|pencil/i.test(cls)) return 'Edit';
    if (/delete|trash|remove/i.test(cls)) return 'Delete';
    if (/more|dots|ellipsis|action/i.test(cls)) return 'More actions';
    if (/dark|light|theme|night/i.test(cls)) return 'Toggle theme';
    if (/back|prev/i.test(cls)) return 'Go back';
    if (/next|forward/i.test(cls)) return 'Next';

    var role = el.getAttribute('role') || '';
    if (role === 'switch' || (tag === 'input' && el.type === 'checkbox')) return 'Toggle option';
    if (tag === 'input' || tag === 'textarea') return 'Text input';
    if (tag === 'select') return 'Select option';
    if (role === 'tab') return 'Tab';
    return 'Action button';
  }

  var INTERACTIVE_SELECTOR =
    'a[href], button, input:not([type="hidden"]), select, textarea, ' +
    '[role="button"], [role="link"], [role="switch"], [role="checkbox"], ' +
    '[role="tab"], [role="menuitem"], [role="textbox"], [role="combobox"], [role="searchbox"]';

  function enhanceA11y() {
    var nodes = document.querySelectorAll(INTERACTIVE_SELECTOR);
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.getAttribute('aria-hidden') === 'true') continue;
      if (hasAccessibleName(el)) continue;
      var label = inferLabel(el);
      el.setAttribute('aria-label', label);
      el.setAttribute('data-dopame-a11y', 'enhanced');
    }
  }

  function boot() {
    injectQuickNav();
    enhanceA11y();

    var timer = null;
    var schedule = function () {
      if (timer) return;
      timer = setTimeout(function () {
        timer = null;
        injectQuickNav();
        enhanceA11y();
      }, 150);
    };

    if (typeof MutationObserver !== 'undefined' && document.documentElement) {
      var obs = new MutationObserver(schedule);
      obs.observe(document.documentElement, {
        childList: true,
        subtree: true,
      });
    }

    window.addEventListener('hashchange', schedule);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
