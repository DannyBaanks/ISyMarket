/* cap.web.assistant — runtime. Casi-dummy por diseño: intents por keywords,
   flujo de orden declarado en contrato, fallback humano. Cero LLM. */
(function () {
  var cfgEl = document.getElementById('iesy-assistant');
  if (!cfgEl) return;
  var cfg = JSON.parse(cfgEl.textContent);

  function lang() { return document.documentElement.lang || 'es'; }
  function t(v) { return (v && typeof v === 'object') ? (v[lang()] || v.es || '') : (v || ''); }
  var ui = {
    es: { trigger: 'Abrir asistente', close: 'Cerrar asistente', input: 'Escribe tu mensaje', send: 'Enviar mensaje', dialog: 'Conversación con el asistente' },
    en: { trigger: 'Open assistant', close: 'Close assistant', input: 'Type your message', send: 'Send message', dialog: 'Assistant conversation' }
  };
  function labels() { return ui[lang()] || ui.es; }
  function norm(s) {
    return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  }

  /* ---- UI ---- */
  var fab = document.createElement('button');
  fab.className = 'wb-asst-fab'; fab.textContent = '💬';
  fab.type = 'button'; fab.id = 'wb-asst-trigger';
  fab.setAttribute('aria-expanded', 'false');
  fab.setAttribute('aria-controls', 'wb-asst-dialog');
  var box = document.createElement('div');
  box.className = 'wb-asst'; box.id = 'wb-asst-dialog'; box.hidden = true;
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-labelledby', 'wb-asst-title');
  box.innerHTML = '<div class="wb-asst-head" id="wb-asst-title"></div><div class="wb-asst-log" role="log" aria-live="polite" aria-relevant="additions text"></div>' +
    '<form class="wb-asst-form"><label class="wb-sr-only" for="wb-asst-input"></label><input id="wb-asst-input" autocomplete="off"><button type="submit"><span aria-hidden="true">➤</span></button></form>';
  document.body.appendChild(fab); document.body.appendChild(box);
  var log = box.querySelector('.wb-asst-log');
  var form = box.querySelector('.wb-asst-form');
  var input = form.querySelector('input');
  var inputLabel = form.querySelector('label');
  var sendButton = form.querySelector('button');
  var transcript = [];
  var localized = [];

  function bindText(el, source) {
    el.textContent = t(source);
    localized.push({ el: el, source: source });
  }

  function refreshLanguage() {
    var l = labels();
    fab.setAttribute('aria-label', box.hidden ? l.trigger : l.close);
    box.setAttribute('aria-label', l.dialog);
    inputLabel.textContent = l.input;
    input.setAttribute('placeholder', l.input);
    sendButton.setAttribute('aria-label', l.send);
    box.querySelector('.wb-asst-head').textContent = t(cfg.title);
    localized = localized.filter(function (item) {
      if (!item.el.isConnected) return false;
      item.el.textContent = t(item.source);
      return true;
    });
  }

  function msg(text, who, source) {
    var el = document.createElement('div');
    el.className = 'wb-asst-msg ' + who;
    el.textContent = text;
    if (source) localized.push({ el: el, source: source });
    log.appendChild(el); log.scrollTop = log.scrollHeight;
    transcript.push((who === 'bot' ? '🤖 ' : '🙂 ') + text);
  }
  function chips(items) {
    var wrap = document.createElement('div');
    wrap.className = 'wb-asst-actions';
    items.forEach(function (it) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'wb-asst-chip'; b.textContent = it.label;
      if (it.source) localized.push({ el: b, source: it.source });
      b.addEventListener('click', function () { wrap.remove(); it.run(); });
      wrap.appendChild(b);
    });
    log.appendChild(wrap); log.scrollTop = log.scrollHeight;
  }

  /* ---- orden (flujo declarado en cfg.order.steps) ---- */
  var order = null;
  var completedOrder = null;
  function availabilityQuestion(text) {
    return /\b(disponib|availability|available|libres?|que dias|que fechas|hay fechas|tienen fecha)\b/i.test(norm(text));
  }
  function availabilityReply() {
    var intent = cfg.intents.filter(function (item) {
      return item.keywords.some(function (keyword) { return /disponib|availab|fecha|date|dias|libre/i.test(norm(keyword)); });
    })[0];
    return intent ? t(intent.answer) : (lang() === 'en'
      ? 'The team confirms date availability directly; I can collect your event details for them.'
      : 'Mike confirma las fechas directamente por WhatsApp; puedo reunir los datos de tu evento para que lo revise.');
  }
  function invalidAnswer(step) {
    var key = step.key;
    var msgText = key === 'nombre'
      ? (lang() === 'en' ? 'I didn’t catch your name. What should I call you?' : 'No alcancé a identificar tu nombre. ¿Cómo te llamas?')
      : key === 'invitados'
        ? (lang() === 'en' ? 'Please give me an approximate number of guests, for example 120.' : 'Dime un número aproximado de invitados, por ejemplo 120.')
        : key === 'duracion'
          ? (lang() === 'en' ? 'Service is quoted from 1 to 6 hours. How many hours do you need?' : 'El servicio se cotiza de 1 a 6 horas. ¿Cuántas horas necesitas?')
          : (lang() === 'en' ? 'Please share an approximate date.' : 'Compárteme una fecha aproximada, por favor.');
    msg(msgText, 'bot');
    ask();
  }
  function normalizeAnswer(step, value) {
    var clean = value.trim().replace(/\s+/g, ' ');
    if (step.key === 'nombre') {
      if (!/^[\p{L}][\p{L}\p{M} .'-]{1,79}$/u.test(clean) || availabilityQuestion(clean)) return null;
      return clean;
    }
    if (step.key === 'invitados') {
      var guests = clean.match(/\d{1,5}/);
      if (!guests || Number(guests[0]) < 1 || Number(guests[0]) > 10000) return null;
      return guests[0] + ' aprox.';
    }
    if (step.key === 'duracion') {
      var hours = clean.match(/\d{1,2}/);
      if (!hours || Number(hours[0]) < 1 || Number(hours[0]) > 6) return null;
      return hours[0] + (lang() === 'en' ? ' hours' : ' horas');
    }
    if (step.key === 'fecha' && clean.length < 2) return null;
    return clean;
  }
  function startOrder() {
    order = { step: 0, data: {} };
    ask();
  }
  function ask() {
    var step = cfg.order.steps[order.step];
    msg(t(step.ask), 'bot', step.ask);
    if (step.options) {
      chips(step.options.map(function (op) {
        return { label: t(op), source: op, run: function () { answer(t(op)); } };
      }));
    }
  }
  function answer(value) {
    msg(value, 'user');
    var step = cfg.order.steps[order.step];
    var normalized = normalizeAnswer(step, value);
    if (normalized === null) { invalidAnswer(step); return; }
    order.data[step.key] = normalized;
    order.step++;
    if (order.step < cfg.order.steps.length) { ask(); return; }
    finishOrder();
  }
  function finishOrder() {
    var d = order.data;
    completedOrder = {};
    var summary = cfg.order.steps.map(function (step) {
      if (!Object.prototype.hasOwnProperty.call(d, step.key)) return null;
      var label = t(step.label) || step.key;
      completedOrder[step.key] = { label: label, value: d[step.key] };
      return label + ': ' + d[step.key];
    }).filter(Boolean).join('\n');
    order = null;
    msg(t(cfg.order.done) + '\n\n' + summary, 'bot');
    var mikeText = t(cfg.order.mike_prefix) + ' ' +
      cfg.order.steps.map(function (step) {
        return Object.prototype.hasOwnProperty.call(d, step.key)
          ? (t(step.wa_label) || t(step.label) || step.key) + ': ' + d[step.key]
          : null;
      }).filter(Boolean).join('\n');
    var reqId = 'req-' + Date.now();
    var record = [
      'Identity: ' + reqId,
      'Layer: Request',
      'Source: assistant',
      'status: solicitud'
    ].concat(Object.keys(d).map(function (k) {
      return k + ': "' + d[k].replace(/"/g, "'") + '"';
    })).join('\n') + '\n';
    chips([
      { label: t(cfg.order.send_mike), run: function () {
          window.open('https://wa.me/' + cfg.whatsapp + '?text=' + encodeURIComponent(mikeText), '_blank', 'noopener');
        } },
      { label: t(cfg.order.copy_record), run: function () {
          var a = document.createElement('a');
          a.href = URL.createObjectURL(new Blob([record], { type: 'text/plain' }));
          a.download = reqId + '.iesy';
          a.click();
          msg(t(cfg.order.copied), 'bot', cfg.order.copied);
        } }
    ]);
  }

  /* ---- intents -> LLM -> Mike ---- */
  var misses = 0;
  var history = [];
  function remember(role, content) {
    history.push({ role: role, content: content });
    if (history.length > 8) history.shift();
  }
  function llmReply(text) {
    remember('user', text);
    var wait = document.createElement('div');
    wait.className = 'wb-asst-msg bot';
    wait.textContent = t(cfg.thinking);
    log.appendChild(wait); log.scrollTop = log.scrollHeight;
    fetch(cfg.brain_endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: history, lang: lang(), order: completedOrder })
    }).then(function (r) {
      if (!r.ok) throw new Error('upstream');
      return r.json();
    }).then(function (d) {
      wait.remove();
      if (!d.text) throw new Error('empty');
      misses = 0;
      remember('assistant', d.text);
      msg(d.text, 'bot');
    }).catch(function () {
      wait.remove();
      misses++;
      if (misses >= 2) { escalate(); } else { msg(t(cfg.fallback.retry), 'bot', cfg.fallback.retry); }
    });
  }
  function reply(text) {
    var q = norm(text);
    if (order && availabilityQuestion(text)) {
      msg(text, 'user');
      msg(availabilityReply(), 'bot');
      ask();
      return;
    }
    if (order) { answer(text); return; }
    if (cfg.order.triggers.some(function (k) { return q.indexOf(norm(k)) >= 0; })) {
      startOrder(); return;
    }
    for (var i = 0; i < cfg.intents.length; i++) {
      var it = cfg.intents[i];
      if (it.keywords.some(function (k) { return q.indexOf(norm(k)) >= 0; })) {
        misses = 0; msg(t(it.answer), 'bot', it.answer);
        if (it.keywords.some(function (k) { return /disponib|availab|fecha|date|dias|libre/i.test(norm(k)); })) {
          chips([{ label: t(cfg.order.start_button), source: cfg.order.start_button, run: startOrder }]);
        }
        return;
      }
    }
    if (cfg.brain_endpoint && location.protocol !== 'file:') { llmReply(text); return; }
    misses++;
    if (misses >= 2) { escalate(); } else { msg(t(cfg.fallback.retry), 'bot', cfg.fallback.retry); }
  }
  function escalate() {
    misses = 0;
    msg(t(cfg.fallback.handoff), 'bot', cfg.fallback.handoff);
    chips([{ label: t(cfg.fallback.button), source: cfg.fallback.button, run: function () {
      var text = t(cfg.fallback.wa_prefix) + '\n' + transcript.slice(-8).join('\n');
      window.open('https://wa.me/' + cfg.whatsapp + '?text=' + encodeURIComponent(text), '_blank', 'noopener');
    } }]);
  }

  /* ---- eventos ---- */
  var opened = false;
  function setOpen(open) {
    box.hidden = !open;
    box.classList.toggle('is-open', open);
    fab.setAttribute('aria-expanded', String(open));
    refreshLanguage();
    if (open) input.focus(); else fab.focus();
  }
  fab.addEventListener('click', function () {
    var opening = box.hidden;
    setOpen(opening);
    if (!opened) {
      opened = true;
      box.querySelector('.wb-asst-head').textContent = t(cfg.title);
      msg(t(cfg.greeting), 'bot', cfg.greeting);
      chips(cfg.suggestions.map(function (s) {
        return { label: t(s), source: s, run: function () { reply(t(s)); } };
      }));
    }
  });
  box.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') { event.preventDefault(); setOpen(false); }
  });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var v = input.value.trim();
    if (!v) return;
    input.value = '';
    reply(v);
  });
  document.addEventListener('iesy:lang', refreshLanguage);
  refreshLanguage();
})();
