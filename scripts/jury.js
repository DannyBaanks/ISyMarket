const $ = id => document.getElementById(id);
const panel = $("panel");
const element = (tag, text, cls) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  el.textContent = text;
  return el;
};
function link(text, url, cls) {
  const el = element("a", text, cls);
  el.href = url;
  el.target = "_blank";
  el.rel = "noopener noreferrer";
  return el;
}
function row(name, detail, action) {
  const line = element("div", "", "line");
  const label = element("strong", name);
  label.append(element("small", detail));
  line.append(label, action);
  panel.append(line);
}
function info(label, message, command) {
  const d = element("details", "");
  d.append(element("summary",label),element("p",message));
  if (command) d.append(element("code",command));
  panel.append(d);
}
const providers = {
  codex:["ChatGPT", "Codex · Free o de pago", "https://developers.openai.com/codex/cli/"],
  claude:["Claude", "Claude Code", "https://code.claude.com/docs/es/quickstart"],
  grok:["Grok", "Grok CLI", "https://docs.grok.com/build/cli/reference"],
  agy:["Google", "Antigravity", "https://antigravity.google/docs/install/"],
};
function peyCheck() {
  const area = element("section","","pey");
  const title = element("h2","Verifica tu cuenta de Pey");
  const id = element("input","");
  const key = element("input","");
  const hint = element("small","Pega el bankAccountId que te dio Pey al registrar la cuenta CoDi. Se quitan los espacios.");
  const result = element("p","");
  const check = element("button","Verificar Pey","cta");
  const reset = element("button","Limpiar","light");
  const actions = element("div","","buttons");
  actions.append(check,reset);
  result.setAttribute("role","status");
  hint.id = "pey-id-help";
  id.id = "pey-id";
  id.setAttribute("aria-describedby",hint.id);
  key.id = "pey-key";
  for (const field of [id,key]) {
    field.type = "password";
    field.autocomplete = "off";
    field.spellcheck = false;
    field.autocapitalize = "off";
  }
  id.placeholder = "ID de 26 caracteres";
  key.placeholder = "Pega tu API key";
  const describe = (field,label) => {
    const node = element("label",label);
    node.htmlFor = field.id;
    return node;
  };
  area.append(title,element("small","Opcional · Tu servidor local solo consulta el estado en api.pey.mx. La clave se descarta al terminar."),
    describe(id,"1. ID de cuenta de Pey"),id,hint,
    describe(key,"2. API key vinculada a esa cuenta"),key,actions,result,
    link("Abrir portal de Pey ↗","https://portal.pey.mx/"),element("span"," · "),
    link("Cómo obtener la clave ↗","https://docs.pey.mx/docs/tutorials/getting-started/create-an-api-key/"));
  const original = hint.textContent;
  function validate() {
    result.textContent = "";
    result.removeAttribute("data-error");
    const value = id.value.replace(/[\s\u200B]+/g,"");
    const clabe = /^\d{18}$/.test(value.replace(/-/g,""));
    const valid = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/i.test(value);
    const secret = key.value.trim();
    hint.textContent = !value ? original : clabe ? "Parece una CLABE de 18 dígitos. Aquí va el ID de cuenta de Pey."
      : valid ? "ID recibido · 26 caracteres sin espacios." : "Revisa el ID de cuenta (ULID). Recibí "+value.length+" de 26 caracteres sin espacios.";
    hint.dataset.error = String(!!value && !valid);
    id.setAttribute("aria-invalid",hint.dataset.error);
    const invalidKey = !!secret && (!/^[\x21-\x7e]{1,2048}$/.test(secret) || secret===value || /^\d{18}$/.test(secret.replace(/-/g,"")));
    key.setAttribute("aria-invalid",String(invalidKey));
    check.disabled = !valid || !secret || invalidKey;
    if (invalidKey) {
      result.dataset.error = "true";
      result.textContent = "Pega solo la API key de Desarrollador, sin espacios internos ni el prefijo Bearer.";
    } else if (valid) result.textContent = secret ? "Clave recibida. Pulsa Verificar Pey." : "Falta la API key del apartado Desarrollador.";
    return {id:value,key:secret};
  }
  id.oninput = key.oninput = validate;
  reset.onclick = () => { id.value = key.value = ""; validate(); id.focus(); };
  for (const field of [id,key]) field.onkeydown = e => {
    if (e.key !== "Enter" || e.isComposing) return;
    e.preventDefault();
    if (field === id && id.value && id.getAttribute("aria-invalid")==="false") key.focus();
    else if (!check.disabled) check.click();
  };
  check.onclick = async () => {
    const payload = validate();
    if (check.disabled) return;
    key.value = "";
    check.disabled = reset.disabled = key.disabled = id.disabled = true;
    result.textContent = "Consultando el estado en Pey…";
    try {
      const response = await fetch("/setup/check/pey", {
        method:"POST", headers:{"X-Jury":"check","Content-Type":"application/json"},
        redirect:"error", mode:"same-origin", cache:"no-store", referrerPolicy:"no-referrer",
        body:JSON.stringify(payload), signal:AbortSignal.timeout(20000),
      });
      if (response.status===409) {
        result.textContent = "Hay otra consulta en curso. Espera a que termine y vuelve a pegar tu clave.";
        return;
      }
      if (!response.ok) throw new Error();
      const outcome = await response.json();
      result.dataset.error = String(!outcome.ok || outcome.status==="ERROR");
      result.textContent = outcome.message;
      if (outcome.ok) id.value = hint.textContent = "";
    } catch {
      result.dataset.error = "true";
      result.textContent = "No se completó la consulta. Comprueba que el asistente local siga abierto e inténtalo de nuevo.";
    } finally {
      reset.disabled = key.disabled = id.disabled = false;
    }
  };
  validate();
  panel.append(area);
}
function checkLinq(interactive) {
  const label = "Linq";
  const message = element("p", interactive ? "Introduce la clave solo en la terminal de este asistente. La consulta es de solo lectura." : "Para comprobar tu cuenta, ejecuta este comando en una terminal desde la carpeta de ISyMarket.");
  message.setAttribute("role","status");
  const b = element("button","Verificar " + label, "light");
  b.onclick = async () => {
    b.disabled = true;
    message.textContent = "Regresa a la terminal de ISyMarket y sigue las instrucciones para " + label + ".";
    try {
      const r = await fetch("/setup/check/linq",{method:"POST",headers:{"X-Jury":"check"}});
      if (r.status===409) {
        message.textContent = "Termina el paso pendiente en la terminal y vuelve a intentarlo.";
        return;
      }
      if (!r.ok || !(await r.json()).ok) throw new Error();
      message.textContent = label + " respondió. Revisa el resultado en la terminal. La simulación sigue activa.";
    } catch {
      message.textContent = "No se completó la consulta. Revisa la terminal o continúa con la simulación.";
    } finally { b.disabled = false; }
  };
  panel.append(message,interactive ? b : element("code","python3 wizard linq"));
}
let step = 0, version = 0, refresh;
async function draw(n) {
  const epoch = ++version;
  clearInterval(refresh);
  step = n;
  sessionStorage.setItem("ism.jury.step",String(n));
  $("next").disabled = true;
  $("next").onclick = () => { if (step===2) location.assign("/studio"); else show(step+1); };
  for (const b of document.querySelectorAll("[data-step]")) {
    if (Number(b.dataset.step) === n) b.setAttribute("aria-current", "step");
    else b.removeAttribute("aria-current");
  }
  $("counter").textContent = "Configuración · " + (n+1) + " de 3";
  $("back").hidden = n === 0;
  $("skip").hidden = n !== 0;
  $("next").textContent = n === 2 ? "Abrir Studio →" : "Continuar →";
  const [config, status] = await Promise.all(["/v1/config", "/setup/status"].map(url => fetch(url).then(r=>r.json())));
  if (epoch !== version) return;
  panel.replaceChildren();
  if (!n) {
    panel.append(element("h1","Conecta tus cuentas"),element("p","Elige uno o más asistentes de diseño. Si entras con Google, usa la misma cuenta donde veas esa opción. Cada servicio te pedirá su propia autorización."));
    let linked = [];
    try {
      const token = JSON.parse(localStorage.getItem("ism.studio.v1"))?.account?.token;
      if (token) {
        const r = await fetch("/v1/agent/backends",{headers:{Authorization:"Bearer " + token}});
        if (r.ok) linked = (await r.json()).backends.map(b => b.id);
      }
    } catch {}
    if (epoch !== version) return;
    const saved = sessionStorage.getItem("ism.jury.selected")?.split(",") ?? ["codex"];
    const choices = [];
    const selected = () => choices.filter(el => el.checked).map(el => el.value);
    function update() {
      const queue = selected();
      sessionStorage.setItem("ism.jury.selected", queue.join(","));
      $("next").textContent = queue.length ? "Conectar ("+queue.length+") →" : "Continuar →";
    }
    for (const {provider,installed} of config.codia_local) {
      if (!Object.hasOwn(providers,provider)) continue;
      const [name,label,install] = providers[provider];
      if (linked.includes("personal-"+provider)) {
        row(name,label + " · Vinculada",link("Gestionar","/studio?conectar=1","light"));
      } else if (installed) {
        const option = element("label","","line choose");
        const input = element("input","");
        input.type = "checkbox";
        input.value = provider;
        input.checked = saved.includes(provider);
        input.onchange = update;
        const text = element("strong",name);
        text.append(element("small",label));
        choices.push(input);
        option.append(text,input);
        panel.append(option);
      } else row(name,label + " · Opcional",link("Instalar ↗",install));
    }
    update();
    $("next").onclick = () => {
      if (!selected().length) return show(1);
      sessionStorage.setItem("ism.jury.queue",selected().join(","));
      location.assign("/studio?conectar=1&jurado=1");
    };
    panel.append(element("div","Ten abierta la terminal. Studio te dará un código para cada cuenta. Podrás omitir cualquier paso y probar mensajes y pagos sin gastar dinero.","note"));
    info("¿Qué necesito?", "Con ChatGPT puedes usar Codex incluso en el plan Free, sujeto a sus límites. Claude, Grok y Antigravity requieren sus propios clientes y acceso. Tras instalar uno, vuelve a abrir el asistente.");
  } else if (n === 1) {
    panel.append(element("h1","Recibe tu primer pedido"),element("p","Prueba dos bolillos y una concha por $15 MXN. En una sola pantalla verás el chat del cliente y la bandeja del comercio."));
    row("Panadería de prueba","Sin registro ni número propio",link("Probar ahora",status.demo,"cta"));
    row("Linq",status.receive ? "Entrada conectada · "+status.received+" mensajes procesados" : "Opcional · Usa una línea de prueba",link("Crear cuenta ↗","https://linqapp.com/s/sandbox"));
    panel.append(element("div","Elige Horno, pide pan y confirma con Sí. Propón un tiempo desde Studio y acéptalo en el chat. Después podrás simular el pago.","note"));
    panel.append(link("Obtener mi clave de Linq ↗","https://dashboard.linqapp.com/api-tooling"));
    checkLinq(status.interactive);
    if (status.receive) {
      const count = panel.querySelectorAll(".line small")[1];
      refresh = setInterval(async () => {
        try {
          const info = await fetch("/setup/status").then(r=>r.json());
          if (count.isConnected) count.textContent = "Entrada conectada · "+info.received+" mensajes procesados";
        } catch {}
      },4000);
    }
    info("Recibir mensajes de mi línea","Crea una suscripción dedicada en Linq. Expón únicamente el receptor del puerto "+(Number(location.port)+2)+". Consulta GUIA.md antes de continuar. Reinicia el asistente con este comando. Las respuestas y los pagos permanecen simulados.","python3 wizard setup --linq --port "+location.port);
  } else {
    panel.append(element("h1","Del pedido al recibo"));
    peyCheck();
    row("Pey y CoDi","Simulación activa · $0 reales",link("Abrir chat",status.demo,"cta"));
    row("Mi propia tienda","Productos, precios y publicación local",link("Modo Fácil","/descubre","light"));
    panel.append(element("div","En Studio pulsa Preparar, Marcar listo y Entregar. El cliente verá el avance en el chat de prueba.","note"));
    info("Prefiero usar la terminal", "Desde la carpeta de ISyMarket, pega el ID y después la API key. Pulsa Intro tras cada dato oculto.","python3 wizard pey");
  }
  $("next").disabled = false;
}
function show(n) {
  draw(n).catch(()=> {
    if (step===n) panel.replaceChildren(element("p","No pude leer la configuración. Comprueba que la terminal siga abierta y recarga la página."));
  });
}
for (const b of document.querySelectorAll("[data-step]")) b.onclick = () => show(Number(b.dataset.step));
$("back").onclick = () => show(step-1);
window.addEventListener("storage", e => { if (e.key==="ism.studio.v1" && step===0) show(0); });
const directPey = new URLSearchParams(location.search).get("paso")==="cobros";
const initial = directPey ? 2 : Number(sessionStorage.getItem("ism.jury.step"));
if (directPey) history.replaceState(null,"","/setup");
show([1,2].includes(initial) ? initial : 0);
