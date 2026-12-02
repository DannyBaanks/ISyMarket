/* cap.web.personality — runtime. El visitante elige el vibe;
   los tokens vienen del contrato. La eleccion humana gana sobre scene. */
(function () {
  var cfgEl = document.getElementById('iesy-personality');
  if (!cfgEl) return;
  var cfg = JSON.parse(cfgEl.textContent);
  function lang() { return document.documentElement.lang || 'es'; }
  function t(v) { return (v && typeof v === 'object') ? (v[lang()] || v.es || '') : (v || ''); }
  var root = document.documentElement;

  var vibeTimer = null;
  function fade() {
    root.classList.add('wb-vibing');
    clearTimeout(vibeTimer);
    vibeTimer = setTimeout(function () { root.classList.remove('wb-vibing'); }, 900);
  }
  function apply(p) {
    fade();
    /* limpia overrides previos de personality (scene ya corrio antes) */
    (cfg.personalities || []).forEach(function (q) {
      Object.keys(q.tokens || {}).forEach(function (k) { root.style.removeProperty('--' + k); });
    });
    if (!p) { root.removeAttribute('data-personality'); root.removeAttribute('data-heartbeat'); return; }
    Object.keys(p.tokens || {}).forEach(function (k) {
      root.style.setProperty('--' + k, p.tokens[k]);
    });
    root.setAttribute('data-personality', p.id);
    if (p.heartbeat) root.setAttribute('data-heartbeat', p.heartbeat);
    if (p.heartbeat === 'calm') {
      document.querySelectorAll('.wb-toast').forEach(function (el) { el.remove(); });
    }
  }

  var fab = document.createElement('button');
  fab.className = 'wb-pers-fab'; fab.textContent = '✨';
  fab.setAttribute('aria-label', t(cfg.label));
  var menu = document.createElement('div');
  menu.className = 'wb-pers-menu';
  document.body.appendChild(fab); document.body.appendChild(menu);

  function draw(activeId) {
    menu.innerHTML = '';
    (cfg.personalities || []).forEach(function (p) {
      var b = document.createElement('button');
      b.className = 'wb-pers-opt' + (p.id === activeId ? ' is-on' : '');
      var dot = document.createElement('span');
      dot.className = 'wb-pers-dot';
      dot.style.background = (p.tokens && p.tokens['color-accent']) || 'var(--color-accent)';
      b.appendChild(dot);
      b.appendChild(document.createTextNode(t(p.label)));
      b.addEventListener('click', function () {
        apply(p);
        try { localStorage.setItem('iesy.personality', p.id); } catch (e) {}
        draw(p.id);
        menu.classList.remove('is-open');
      });
      menu.appendChild(b);
    });
  }

  fab.addEventListener('click', function () { menu.classList.toggle('is-open'); });

  var saved = null;
  try { saved = localStorage.getItem('iesy.personality'); } catch (e) {}
  var current = (cfg.personalities || []).filter(function (p) { return p.id === saved; })[0]
    || (cfg.personalities || []).filter(function (p) { return p.id === "luxury"; })[0]
    || (cfg.personalities || [])[0]
    || null;
  if (current) { apply(current); root.classList.remove('wb-vibing'); clearTimeout(vibeTimer); }
  draw(current && current.id);

  /* ------------------------------------------------------------------
     Puerta de entrada. Solo si el visitante todavia no la ha visto nunca
     (llave propia `iesy.gate.seen`: quien ya habia elegido un vibe antes
     de que existiera la puerta ve la puerta una sola vez mas, y quien
     entra desde el menu ✨ no vuelve a verla jamas).
     Si no hay contrato `gate`, la capability se comporta como antes.
  ------------------------------------------------------------------ */
  var gateSeen = false;
  try { gateSeen = !!localStorage.getItem('iesy.gate.seen'); } catch (e) {}
  if (!cfg.gate || gateSeen) return;

  var gate = document.createElement('div');
  gate.className = 'wb-pers-gate';
  gate.setAttribute('role', 'dialog');
  gate.setAttribute('aria-modal', 'true');

  var card = document.createElement('div'); card.className = 'wb-pers-gate-card';
  var h = document.createElement('p'); h.className = 'wb-pers-gate-title'; h.textContent = t(cfg.gate.title);
  var sub = document.createElement('p'); sub.className = 'wb-pers-gate-hint'; sub.textContent = t(cfg.gate.hint);
  card.appendChild(h); card.appendChild(sub);

  var grid = document.createElement('div'); grid.className = 'wb-pers-gate-grid';
  (cfg.personalities || []).forEach(function (p) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'wb-pers-gate-opt';
    /* muestra la paleta real del vibe, no un cuadro de color suelto */
    var sw = document.createElement('span'); sw.className = 'wb-pers-gate-swatch';
    var tk = p.tokens || {};
    sw.style.background = tk['color-bg'] || 'var(--color-bg)';
    sw.style.borderColor = tk['color-line'] || 'var(--color-line)';
    var dot = document.createElement('span'); dot.className = 'wb-pers-gate-dot';
    dot.style.background = tk['color-accent'] || 'var(--color-accent)';
    var bar = document.createElement('span'); bar.className = 'wb-pers-gate-bar';
    bar.style.background = tk['color-heading'] || 'var(--color-heading)';
    sw.appendChild(dot); sw.appendChild(bar);
    var name = document.createElement('span'); name.className = 'wb-pers-gate-name';
    name.textContent = t(p.label);
    b.appendChild(sw); b.appendChild(name);

    /* previsualiza al pasar el cursor: se ve antes de decidir */
    b.addEventListener('mouseenter', function () { apply(p); });
    b.addEventListener('focus', function () { apply(p); });
    b.addEventListener('click', function () { choose(p); });
    grid.appendChild(b);
  });
  /* si sale de la rejilla sin elegir, vuelve a lo que habia */
  grid.addEventListener('mouseleave', function () { apply(current); });
  card.appendChild(grid);

  var skip = document.createElement('button');
  skip.type = 'button'; skip.className = 'wb-pers-gate-skip';
  skip.textContent = t(cfg.gate.skip);
  skip.addEventListener('click', function () { choose(current); });
  card.appendChild(skip);

  gate.appendChild(card);

  function choose(p) {
    if (p) {
      apply(p);
      try { localStorage.setItem('iesy.personality', p.id); } catch (e) {}
      draw(p.id);
    }
    try { localStorage.setItem('iesy.gate.seen', '1'); } catch (e) {}
    root.classList.remove('wb-gated');
    gate.classList.add('is-leaving');
    setTimeout(function () { gate.remove(); }, 420);
  }

  /* Escape = entrar con lo que hay. Nadie queda atrapado en la puerta. */
  gate.addEventListener('keydown', function (e) { if (e.key === 'Escape') choose(current); });

  document.body.appendChild(gate);
  root.classList.add('wb-gated');
  requestAnimationFrame(function () {
    gate.classList.add('is-in');
    var first = grid.querySelector('.wb-pers-gate-opt');
    if (first) first.focus();
  });
})();
