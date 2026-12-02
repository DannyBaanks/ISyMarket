const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { test } = require('node:test');

class Element {
  constructor(tag) {
    this.tagName = tag;
    this.children = [];
    this.attributes = {};
    this.listeners = {};
    this.className = '';
    this.classList = { toggle() {}, add() {}, remove() {} };
    this.isConnected = true;
    this.hidden = false;
    this.value = '';
    this.scrollHeight = 0;
  }
  set innerHTML(value) {
    this._html = value;
    if (this.id === 'wb-asst-dialog') {
      this.parts = {
        '.wb-asst-log': new Element('div'),
        '.wb-asst-head': new Element('div'),
        '.wb-asst-form': new Element('form')
      };
      this.parts['.wb-asst-form'].parts = {
        input: new Element('input'),
        label: new Element('label'),
        button: new Element('button')
      };
    }
  }
  get innerHTML() { return this._html; }
  appendChild(child) { this.children.push(child); child.parentNode = this; return child; }
  remove() {
    this.isConnected = false;
    if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(x => x !== this);
  }
  setAttribute(key, value) { this.attributes[key] = String(value); }
  getAttribute(key) { return this.attributes[key]; }
  querySelector(selector) {
    if (this.parts && this.parts[selector]) return this.parts[selector];
    if (selector === 'input' || selector === 'label' || selector === 'button') return this.parts?.[selector];
    return null;
  }
  addEventListener(name, fn) { (this.listeners[name] ||= []).push(fn); }
  fire(name, event = {}) { for (const fn of this.listeners[name] || []) fn({ preventDefault() {}, ...event }); }
  focus() {}
}

function openAssistant() {
  const config = {
    brain_endpoint: '/.netlify/functions/assistant-brain', thinking: { es: 'pensando' },
    whatsapp: '525568160882', title: { es: 'Asistente' },
    greeting: { es: 'Hola' }, suggestions: [{ es: 'Quiero cotizar mi evento' }],
    order: {
      triggers: ['cotiz'],
      start_button: { es: 'Preparar solicitud' },
      steps: [
        { key: 'nombre', label: { es: 'Nombre' }, wa_label: { es: 'Nombre' }, ask: { es: '¿Cuál es tu nombre?' } },
        { key: 'evento', label: { es: 'Evento' }, wa_label: { es: 'Evento' }, ask: { es: 'Tipo de evento?' }, options: [{ es: 'Boda' }] },
        { key: 'fecha', label: { es: 'Fecha' }, wa_label: { es: 'Fecha' }, ask: { es: '¿Qué fecha?' } },
        { key: 'invitados', label: { es: 'Invitados' }, wa_label: { es: 'Invitados' }, ask: { es: '¿Cuántos invitados?' } },
        { key: 'lugar', label: { es: 'Lugar' }, wa_label: { es: 'Lugar' }, ask: { es: '¿Dónde?' } },
        { key: 'duracion', label: { es: 'Duración' }, wa_label: { es: 'Servicio' }, ask: { es: '¿Cuántas horas?' } },
        { key: 'alcohol', label: { es: 'Destilado' }, wa_label: { es: 'Destilado' }, ask: { es: '¿Qué destilado?' }, options: [{ es: 'Lo platicamos' }] },
        { key: 'paquete', label: { es: 'Gama' }, wa_label: { es: 'Gama' }, ask: { es: '¿Qué gama?' }, options: [{ es: 'Premium' }] }
      ],
      done: { es: 'Solicitud lista' }, mike_prefix: { es: 'Solicitud Tobalá' },
      send_mike: { es: 'Enviar a WhatsApp' }, copy_record: { es: 'Descargar' }, copied: { es: 'Descargada' }
    },
    intents: [{ keywords: ['disponib', 'fecha', 'dias'], answer: { es: 'La disponibilidad la confirma Mike por WhatsApp.' } }],
    fallback: { retry: { es: 'Reformula' }, handoff: { es: 'Habla con Mike' }, button: { es: 'WhatsApp' }, wa_prefix: { es: 'Hola' } }
  };
  const cfgEl = new Element('script'); cfgEl.textContent = JSON.stringify(config);
  const body = new Element('body');
  const listeners = {};
  const document = {
    documentElement: { lang: 'es' }, body,
    getElementById(id) { return id === 'iesy-assistant' ? cfgEl : null; },
    createElement(tag) { return new Element(tag); },
    addEventListener(name, fn) { listeners[name] = fn; }
  };
  const sent = [];
  const opened = [];
  const sandbox = {
    document, location: { protocol: 'https:' },
    window: { open: (...args) => opened.push(args) },
    fetch: async (_url, options) => { sent.push(JSON.parse(options.body)); return { ok: true, json: async () => ({ text: 'La fecha la confirma Mike; tengo los datos de tu boda.' }) }; },
    URL: { createObjectURL: () => 'blob:test' }, Blob, Date, console
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('./assistant.js'), 'utf8'), sandbox);
  const fab = body.children[0];
  const box = body.children[1];
  fab.fire('click');
  const log = box.querySelector('.wb-asst-log');
  const userSubmit = value => {
    const form = box.querySelector('.wb-asst-form');
    form.querySelector('input').value = value;
    form.fire('submit');
  };
  const clickChip = label => {
    const button = log.children.flatMap(x => x.children || []).find(x => x.textContent === label);
    assert.ok(button, `chip ${label} exists`);
    button.fire('click');
  };
  const messages = () => log.children.filter(x => x.className.startsWith('wb-asst-msg'));
  return { log, userSubmit, clickChip, messages, sent, opened };
}

test('does not treat an availability question as the customer name', () => {
  const chat = openAssistant();
  chat.clickChip('Quiero cotizar mi evento');
  chat.userSubmit('¿Qué días tienen libres?');
  assert.match(chat.messages().at(-2).textContent, /disponibilidad/i);
  assert.match(chat.messages().at(-1).textContent, /nombre/i);
  assert.doesNotMatch(chat.messages().at(-1).textContent, /tipo de evento/i);
});

test('availability question before starting a quote offers the request flow', () => {
  const chat = openAssistant();
  chat.userSubmit('¿Qué días tienen libres?');
  assert.match(chat.messages().at(-1).textContent, /disponibilidad/i);
  chat.clickChip('Preparar solicitud');
  assert.match(chat.messages().at(-1).textContent, /nombre/i);
});

test('answers availability questions during the form without consuming the next answer', () => {
  const chat = openAssistant();
  chat.clickChip('Quiero cotizar mi evento');
  chat.userSubmit('Daniel');
  chat.userSubmit('¿Qué días tienen libres?');
  assert.match(chat.messages().at(-2).textContent, /disponibilidad/i);
  assert.match(chat.messages().at(-1).textContent, /Tipo de evento/i);
});

test('keeps wedding details in a labeled summary and model context after completion', async () => {
  const chat = openAssistant();
  chat.clickChip('Quiero cotizar mi evento');
  chat.userSubmit('Daniel');
  chat.clickChip('Boda');
  chat.userSubmit('El otro mes');
  chat.userSubmit('Como 500');
  chat.userSubmit('San Miguel');
  chat.userSubmit('6');
  chat.clickChip('Lo platicamos');
  chat.clickChip('Premium');

  const done = chat.messages().at(-1).textContent;
  assert.match(done, /Nombre:\s*Daniel/);
  assert.match(done, /Evento:\s*Boda/);
  assert.match(done, /Invitados:\s*500/);
  assert.match(done, /Gama:\s*Premium/);
  assert.doesNotMatch(done, /nombre:|paquete:/);

  chat.userSubmit('¿Puedes resumir lo que te conté?');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(chat.sent.length, 1);
  assert.equal(chat.sent[0].order.nombre.value, 'Daniel');
  assert.equal(chat.sent[0].order.evento.value, 'Boda');
  assert.equal(chat.sent[0].order.invitados.value, '500 aprox.');
  assert.equal(chat.sent[0].order.duracion.value, '6 horas');
  assert.equal(chat.sent[0].order.paquete.value, 'Premium');
  chat.clickChip('Enviar a WhatsApp');
  const whatsappText = decodeURIComponent(chat.opened[0][0].split('?text=')[1]);
  assert.match(whatsappText, /Nombre: Daniel/);
  assert.match(whatsappText, /Invitados: 500 aprox\./);
  assert.match(whatsappText, /Servicio: 6 horas/);
});
