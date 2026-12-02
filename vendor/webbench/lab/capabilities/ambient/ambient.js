/* cap.web.ambient — runtime. El bartender invisible.
   Momentos declarados en contrato; cola con espaciado anti-spam. */
(function () {
  var cfgEl = document.getElementById('iesy-ambient');
  if (!cfgEl) return;
  var cfg = JSON.parse(cfgEl.textContent);
  function lang() { return document.documentElement.lang || 'es'; }
  function t(v) { return (v && typeof v === 'object') ? (v[lang()] || v.es || '') : (v || ''); }
  function calm() { return document.documentElement.getAttribute('data-heartbeat') === 'calm'; }

  var GAP = (cfg.min_gap_s || 12) * 1000;
  var lastShown = 0;
  var queue = [];

  function toast(text) {
    var el = document.createElement('div');
    el.className = 'wb-toast wb-ambient';
    el.textContent = text;
    document.body.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('is-in'); });
    setTimeout(function () {
      el.classList.remove('is-in');
      setTimeout(function () { el.remove(); }, 600);
    }, 6000);
  }

  function pump() {
    if (!queue.length || calm()) return;
    var now = Date.now();
    var wait = Math.max(0, lastShown + GAP - now);
    if (wait > 0) { setTimeout(pump, wait + 50); return; }
    lastShown = now;
    toast(queue.shift());
    if (queue.length) setTimeout(pump, GAP + 100);
  }
  function enqueue(text) {
    if (calm() || !text) return;
    queue.push(text);
    pump();
  }

  (cfg.moments || []).forEach(function (m) {
    var fired = false;
    function fire() {
      if (fired) return;
      fired = true;
      enqueue(t(m.text));
    }
    if (m.trigger === 'delay') {
      setTimeout(fire, (m.at || 5) * 1000);
    } else if (m.trigger === 'section') {
      var target = document.getElementById(m.at);
      if (target) {
        var io = new IntersectionObserver(function (entries) {
          entries.forEach(function (en) {
            if (en.isIntersecting) { fire(); io.disconnect(); }
          });
        }, { threshold: 0.4 });
        io.observe(target);
      }
    } else if (m.trigger === 'scroll') {
      var handler = function () {
        var doc = document.documentElement;
        var pct = 100 * doc.scrollTop / (doc.scrollHeight - doc.clientHeight || 1);
        if (pct >= (m.at || 50)) {
          fire();
          window.removeEventListener('scroll', handler);
        }
      };
      window.addEventListener('scroll', handler, { passive: true });
    }
  });
})();
