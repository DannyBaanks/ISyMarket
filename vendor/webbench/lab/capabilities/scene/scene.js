/* cap.web.scene — runtime. La pagina deja de lucir igual a las 9am
   y a medianoche. Todo declarado en el contrato; cero negocio aqui. */
(function () {
  var cfgEl = document.getElementById('iesy-scene');
  if (!cfgEl) return;
  var cfg = JSON.parse(cfgEl.textContent);
  function lang() { return document.documentElement.lang || 'es'; }
  function t(v) { return (v && typeof v === 'object') ? (v[lang()] || v.es || '') : (v || ''); }

  /* --- 1. escena por hora del dia --- */
  var hour = new Date().getHours();
  var scene = null;
  (cfg.scenes || []).forEach(function (s) {
    var inRange = s.from <= s.to ? (hour >= s.from && hour < s.to)
                                 : (hour >= s.from || hour < s.to);
    if (inRange) scene = s;
  });
  if (scene) {
    document.documentElement.setAttribute('data-scene', scene.id);
    Object.keys(scene.tokens || {}).forEach(function (k) {
      document.documentElement.style.setProperty('--' + k, scene.tokens[k]);
    });
  }

  /* --- toasts efimeros --- */
  function toast(text, delay) {
    if (!text) return;
    setTimeout(function () {
      var el = document.createElement('div');
      el.className = 'wb-toast';
      el.textContent = text;
      document.body.appendChild(el);
      requestAnimationFrame(function () { el.classList.add('is-in'); });
      setTimeout(function () {
        el.classList.remove('is-in');
        setTimeout(function () { el.remove(); }, 600);
      }, 7000);
    }, delay);
  }

  /* --- 2. memoria: visitante nuevo vs recurrente --- */
  var visits = 1;
  try {
    visits = parseInt(localStorage.getItem('iesy.visits') || '0', 10) + 1;
    localStorage.setItem('iesy.visits', String(visits));
  } catch (e) {}
  if (visits > 1 && cfg.returning) {
    toast(t(cfg.returning), 1400);
  } else if (scene && scene.greeting) {
    toast(t(scene.greeting), 1400);
  }

  /* --- 3. cuenta regresiva al evento del visitante --- */
  try {
    var dateInput = document.querySelector('input[name="fecha"]');
    if (dateInput) {
      dateInput.addEventListener('change', function () {
        if (dateInput.value) localStorage.setItem('iesy.event_date', dateInput.value);
      });
    }
    var stored = localStorage.getItem('iesy.event_date');
    if (stored && cfg.countdown) {
      var days = Math.ceil((new Date(stored + 'T00:00:00') - new Date()) / 86400000);
      if (days > 0) toast(t(cfg.countdown).replace('{days}', days), 4200);
    }
  } catch (e) {}
})();
