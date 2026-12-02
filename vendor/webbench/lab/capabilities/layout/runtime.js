/* cap.web.layout — runtime: i18n hydration + reveal. Generado por el Web Laboratory. */
(function () {
  var inline = document.getElementById('iesy-content');
  var data = JSON.parse(inline.textContent);
  var ui = {
    es: { skip: 'Ir al contenido', nav: 'Navegación principal', openMenu: 'Abrir menú', closeMenu: 'Cerrar menú', languages: 'Idioma', languageNames: { es: 'Español', en: 'Inglés' } },
    en: { skip: 'Skip to content', nav: 'Main navigation', openMenu: 'Open menu', closeMenu: 'Close menu', languages: 'Language', languageNames: { es: 'Spanish', en: 'English' } }
  };

  function currentUi(lang) { return ui[lang] || ui.es; }

  function refreshPersonality(lang) {
    var cfgEl = document.getElementById('iesy-personality');
    if (!cfgEl) return;
    var cfg;
    try { cfg = JSON.parse(cfgEl.textContent); } catch (e) { return; }
    function text(v) { return v && typeof v === 'object' ? (v[lang] || v.es || '') : (v || ''); }
    var personalities = cfg.personalities || [];
    var fab = document.querySelector('.wb-pers-fab');
    if (fab) fab.setAttribute('aria-label', text(cfg.label));
    document.querySelectorAll('.wb-pers-opt').forEach(function (button, index) {
      var node = Array.from(button.childNodes).filter(function (n) { return n.nodeType === 3; })[0];
      if (node && personalities[index]) node.nodeValue = text(personalities[index].label);
    });
    document.querySelectorAll('.wb-pers-gate-name').forEach(function (name, index) {
      if (personalities[index]) name.textContent = text(personalities[index].label);
    });
    var gateTitle = document.querySelector('.wb-pers-gate-title');
    var gateHint = document.querySelector('.wb-pers-gate-hint');
    var gateSkip = document.querySelector('.wb-pers-gate-skip');
    if (gateTitle && cfg.gate) gateTitle.textContent = text(cfg.gate.title);
    if (gateHint && cfg.gate) gateHint.textContent = text(cfg.gate.hint);
    if (gateSkip && cfg.gate) gateSkip.textContent = text(cfg.gate.skip);
  }

  function apply(lang) {
    if (data.languages.indexOf(lang) < 0) return;
    var labels = currentUi(lang);
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-iesy]').forEach(function (el) {
      var entry = data.strings[el.getAttribute('data-iesy')];
      if (entry && entry[lang] != null) el.textContent = entry[lang];
    });
    document.querySelectorAll('.wb-lang').forEach(function (b) {
      var active = b.getAttribute('data-lang') === lang;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', String(active));
      b.setAttribute('aria-label', (labels.languageNames[b.getAttribute('data-lang')] || b.textContent) + (active ? (lang === 'en' ? ', selected' : ', seleccionado') : ''));
    });
    var skip = document.querySelector('.wb-skip');
    var nav = document.querySelector('.wb-nav');
    var langs = document.querySelector('.wb-langs');
    var navToggle = document.querySelector('.wb-nav-toggle');
    if (skip) skip.textContent = labels.skip;
    if (nav) nav.setAttribute('aria-label', labels.nav);
    if (langs) langs.setAttribute('aria-label', labels.languages);
    if (navToggle) navToggle.setAttribute('aria-label', navToggle.getAttribute('aria-expanded') === 'true' ? labels.closeMenu : labels.openMenu);
    refreshPersonality(lang);
    document.dispatchEvent(new CustomEvent('iesy:lang', { detail: lang }));
    try { localStorage.setItem('iesy.lang', lang); } catch (e) {}
  }

  document.querySelectorAll('.wb-lang').forEach(function (b) {
    b.addEventListener('click', function () { apply(b.getAttribute('data-lang')); });
  });

  var topbar = document.querySelector('.wb-topbar');
  var navToggle = document.querySelector('.wb-nav-toggle');
  if (topbar && navToggle) {
    function closeNav(returnFocus) {
      if (!topbar.classList.contains('is-nav-open')) return;
      topbar.classList.remove('is-nav-open');
      navToggle.setAttribute('aria-expanded', 'false');
      navToggle.setAttribute('aria-label', currentUi(document.documentElement.lang).openMenu);
      if (returnFocus) navToggle.focus();
    }
    navToggle.addEventListener('click', function () {
      var open = topbar.classList.toggle('is-nav-open');
      navToggle.setAttribute('aria-expanded', String(open));
      navToggle.setAttribute('aria-label', open ? currentUi(document.documentElement.lang).closeMenu : currentUi(document.documentElement.lang).openMenu);
    });
    topbar.querySelectorAll('.wb-nav a').forEach(function (link) {
      link.addEventListener('click', function () { closeNav(false); });
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') closeNav(true);
    });
  }

  var brand = document.querySelector('.wb-brand');
  if (brand && !/(^|\/)index\.html$/.test(location.pathname) && !/\/$/.test(location.pathname)) {
    brand.setAttribute('href', 'index.html');
  }

  document.querySelectorAll('img:not([width]), img:not([height])').forEach(function (img) {
    function setNaturalSize() {
      if (!img.getAttribute('width') && img.naturalWidth) img.setAttribute('width', img.naturalWidth);
      if (!img.getAttribute('height') && img.naturalHeight) img.setAttribute('height', img.naturalHeight);
    }
    if (img.complete) setNaturalSize(); else img.addEventListener('load', setNaturalSize, { once: true });
  });

  /* Hook externo: si content.json existe junto al HTML (hosting http),
     sobreescribe los textos sin re-materializar. */
  fetch('content.json').then(function (r) { return r.json(); }).then(function (fresh) {
    data = fresh; boot();
  }).catch(boot);

  var booted = false;
  function boot() {
    if (booted) return; booted = true;
    var saved = null;
    try { saved = localStorage.getItem('iesy.lang'); } catch (e) {}
    apply(saved || data['default']);
  }

  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); }
    });
  }, { threshold: 0.12 });
  document.querySelectorAll('.wb-reveal').forEach(function (el) { io.observe(el); });
})();

/* TOBALA_PRO_UI */
(function () {
  if (!document.querySelector(".wb-grain")) {
    var g = document.createElement("div");
    g.className = "wb-grain";
    g.setAttribute("aria-hidden", "true");
    document.body.appendChild(g);
  }
  var nodes = document.querySelectorAll(".wb-reveal");
  if (!nodes.length) return;
  if (!("IntersectionObserver" in window)) {
    nodes.forEach(function (n) { n.classList.add("is-in"); });
    return;
  }
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (e.isIntersecting) {
        e.target.classList.add("is-in");
        io.unobserve(e.target);
      }
    });
  }, { threshold: 0.12, rootMargin: "0px 0px -8% 0px" });
  nodes.forEach(function (n) { io.observe(n); });
})();
