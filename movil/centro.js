import {businessCopy,copyView} from './respaldo.js';
import {mobileAction,publicStore} from './publicar.js';
import {initial,stages,menu,snapshot,changeItem,advance,receive,adopt,key,command,cleanLabel} from './negocio.js';
import {esc,photo,storefront,price,catalog,browse} from './vitrina.js';

export function business({app,sheet,icon,action,modal,hide,primary,sales,home,qr,review,paid}){
  const host=mobileAction('tienda');
  let state=initial(), page='inicio', url='', opening=false, message='', locked=false;
  try{
    const prior=JSON.parse(localStorage.getItem(key));
    if(prior&&Array.isArray(prior.items)&&Array.isArray(prior.orders))state=prior;
  }catch{locked=true}
  const pending=()=>state.orders.filter(o=>o.step<3);
  const online=publicStore({action,icon,primary,modal,sheet,qr,
    refresh:()=>{if(page==='resumen'||page==='tienda'||page==='pedidos')render(page,true)},
    count:()=>pending().length,menu:()=>snapshot(state),closeWifi:stop,activeWifi:()=>!!url||opening});
  const btn=(k,t)=>action(k,t,'text');
  const title=(label,k,text)=>`<div class="bar"><h2>${label}</h2>${k?action(k,text):''}</div>`;
  const entry=(label,name,value,max)=>`<label>${label}<input name="${name}" maxlength="${max}" value="${esc(value)}" required></label>`;
  const prompt=(chat,mic,role,hint)=>`<div class="prompt">${action(chat,'<img src="./codia.svg" alt=""><span><b>CoDiA de '+role+'</b><small>'+hint+'</small></span>','assistant')}
    ${action(mic,icon('mic'),'speak','Hablar con CoDiA de '+role)}</div>`;
  const names={inicio:'Inicio',tienda:'Mi tienda',pedidos:'Pedidos',caja:'Caja',cuenta:'Cuenta'};
  const dock=()=>`<nav class="dock" aria-label="Secciones">${Object.entries(names).map(([k,n])=>action(k,icon(k)+'<span>'+n+(k==='pedidos'&&pending().length?' ('+pending().length+')':'')+'</span>',(page===k||k==='tienda'&&['vista','resumen'].includes(page)||k==='inicio'&&page==='muestra')?'here':'')).join('')}</nav>`;
  const mark=()=>`<div class="brand"><img src="./icon-192.png" alt="">ISyMarket</div><span class="tag">Práctica</span>`;
  const orderLine=o=>action('order'+o.number,`<span class="num">#${o.number}</span><div><b>${stages[o.step]}</b><small>${o.rows.map(r=>r.qty+' × '+esc(r.name)).join(', ')}</small></div><b>${price(o.total)}</b>${icon('right')}`,'line');
  const empty=()=>`<div class="empty">${icon('pedidos')}<div><b>Aún no hay pedidos</b><small>Prueba tu menú como cliente.</small></div>${action('vista','Ver menú')}</div>`;

  const isPhoto=p=>!['item','cafe','concha'].includes(p.photo);
  let selectedShop;
  const explore=marketplace({action,icon,mark,modal,primary,sheet,prompt,
    canOrder:()=>!locked&&JSON.stringify(snapshot(state))===JSON.stringify(snapshot(initial())),
    openMenu:shop=>{selectedShop=shop;hide();render('muestra')}});
  function sellerOverview(){
    const {today,total}=sales();
    return `<div class="balance"><div><small>Ventas de hoy</small><strong>${price(total)}</strong>
        ${action('ventas',today.length+' '+(today.length===1?'venta':'ventas')+' de práctica'+icon('right'))}</div>
        ${action('caja',icon('plus')+'Cobrar','collect')}</div>
      ${prompt('chat','hablar','tu tienda','Ventas, pedidos y productos')}`;
  }
  function dashboard(){
    return `<div class="cover maincover"><nav>${mark()}</nav>
      <h1>${esc(state.name)}</h1>
      ${action('tienda',icon('shop')+(online.live()||online.published()?'Abierta en internet':url?'Abierta en Wi-Fi':'Administrar tienda')+icon('right'),'shoplink')}</div>
      <section class="inside overview">
      ${sellerOverview()}
      ${title('Pedidos', 'pedidos','Ver todos')}
      ${pending().slice(0,2).map(orderLine).join('')||empty()}
      ${title('Tus productos','nuevo',icon('plus')+' Agregar')}
      <div class="strip">${state.items.map((p,i)=>({p,i})).sort((a,b)=>Number(isPhoto(b.p))-Number(isPhoto(a.p))).map(({p,i})=>action('editar'+i,photo(p)+'<b>'+esc(p.name)+'</b><small>'+(p.available?price(p.price):'Agotado')+'</small>','tile')).join('')}</div>
      </section>`;
  }
  function store(){
    return `<div class="cover maincover"><nav>${mark()}</nav><h1>${esc(state.name)}</h1><p>${esc(state.line)}</p>
      ${action('resumen',icon('history')+'Resumen de ventas'+icon('right'),'shoplink')}</div>
      <section class="inside overview">
      ${sellerOverview()}
      <div class="duo">${action('perfil',icon('edit')+'Editar tienda')+action('vista',icon('shop')+'Ver menú')}</div>
      ${online.button()}
      ${host&&!online.active()?action('red',icon('qr')+(url?'Ver QR de mi tienda':'Compartir por Wi-Fi'),mobileAction('vivo')?'text':'primary'):''}
      ${title('Productos','nuevo',icon('plus')+' Agregar')}
      ${state.items.map((p,i)=>action('editar'+i,photo(p)+'<div><b>'+esc(p.name)+'</b><small>'+(p.available?'Disponible':'Agotado')+'</small></div><b>'+price(p.price)+'</b>'+icon('right'),'line')).join('')}</section>`;
  }
  // This device's profile never goes in snapshot(), the storefront or a signed seller session.
  const notify=mobileAction('avisos');
  let alerts={enabled:false,failed:false},alertMessage='',configuring=false;
  const profileKey='ism.perfil.local.v1';
  let profile={name:'',email:''};
  try{
    const saved=JSON.parse(localStorage.getItem(profileKey));
    if(typeof saved?.name==='string'&&typeof saved.email==='string')profile=saved;
  }catch{}
  window.abrirPedidos=()=>{if(!sheet.open)route('pedidos')};
  window.avisosEstado=(info,message,done)=>{
    const changed=typeof info.enabled==='boolean'&&(alerts.enabled!==info.enabled||alerts.failed!==info.failed);
    if(typeof info.enabled==='boolean')alerts=info;
    if(done){configuring=false;alertMessage=message}
    else if(changed)alertMessage='';
    if((changed||done)&&page==='cuenta')render(page,true);
  };
  const shared = document.documentElement.dataset.identidad === 'sandbox';
  const phone = !shared && mobileAction('cuenta');
  let identity, linked=false, accountNote='';
  const backup=phone && mobileAction('respaldo');
  let copying=false,autoCopy=false,copyNote='',timer,copyOpen=false;
  function scheduleCopy(){
    clearTimeout(timer);
    if(!backup||!autoCopy||!linked||locked)return;
    timer=setTimeout(()=>{
      if(!autoCopy||!linked||locked)return;
      if(copying){scheduleCopy();return}
      try{
        if(!localStorage.getItem(key))return;
        backup('auto',businessCopy(state));
      }catch{copyNote='No se pudo leer el negocio guardado.'}
    },1500);
  }
  if(backup){
    window.respaldoEstado=(active,busy,note,data)=>{
      const started=active&&!autoCopy;
      autoCopy=active;copying=busy;copyNote=note;
      if(started)scheduleCopy();
      if(page==='cuenta')render(page,true);
      if(data&&page==='cuenta'&&linked&&!sheet.open){
        copyOpen=true;
        modal('Tienda y pedidos',copyView(data)+btn('close','Cerrar'));
        sheet.addEventListener('close',()=>{copyOpen=false},{once:true});
      }
    };
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden&&copyOpen)hide();
      if(!document.hidden&&autoCopy)scheduleCopy();
    });
  }
  if(phone){
    window.cuentaEstado=(user,active,note)=>{
      identity=user;linked=active;accountNote=note;
      if(active&&user&&autoCopy)scheduleCopy();
      if(!active){
        autoCopy=false;copyNote='';copying=false;
        clearTimeout(timer);
        if(copyOpen)hide();
      }
      if(page==='cuenta')render(page,true);
    };
    document.addEventListener('visibilitychange',()=>{
      if(!document.hidden&&page==='cuenta')phone('me');
    });
  }
  async function refreshIdentity(){
    if(phone)return phone('me');
    if(!shared)return;
    try{
      const response=await fetch('/auth/me',{cache:'no-store'});
      if(!response.ok)throw Error();
      identity=(await response.json()).user;
    }catch{identity=undefined}
    if(page==='cuenta')render(page,true);
  }
  if(shared){
    refreshIdentity();
    window.addEventListener('pageshow',e=>{if(e.persisted)refreshIdentity()});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshIdentity()});
  }
  function account(){
    const current=shared||linked?identity:profile;
    const label=current?.name||(linked?'Cuenta vinculada':shared?'Cuenta ISyMarket':'Mi perfil');
    const subtitle=current?.email||(linked?'Toca para actualizar':shared?(identity===null?'Iniciar sesión o crear cuenta':'Abrir cuenta'):'Agregar nombre y correo');
    const initials=(current?.name||'').split(' ').slice(0,2).map(w=>Array.from(w)[0]).join('').toUpperCase();
    const status=alerts.failed?'Revisa la conexión de Avisos':alerts.enabled?'Activados para la tienda':'Recibe el folio con el teléfono bloqueado';
    const line=(key,pic,text,sub)=>action(key,'<span class="accountIcon">'+icon(pic)+'</span><div><b>'+text+'</b><small>'+esc(sub)+'</small></div>'+icon('right'),'line');
    return '<div class="top accountHead"><nav>'+mark()+'</nav><h1>Cuenta</h1></div>'+
      '<section class="inside profile">'+action(linked?'actualizarCuenta':shared?'cuentaWeb':'datosPerfil','<span class="avatar">'+(initials?esc(initials):icon('cuenta'))+'</span><div><b>'+esc(label)+'</b><small>'+esc(subtitle)+'</small></div>'+icon(shared||linked?'right':'edit'),'line profileCard')+
      '<p class="localOnly">'+(shared||linked?'Cuenta compartida · Modo práctica':'Perfil local · Sin vincular a la web')+'</p>'+
      (phone?((linked?line('salirCuenta','cuenta',window.CajaAndroid?'Cerrar sesión en Android':'Cerrar sesión en el iPhone','Volver a mi perfil local'):
        line('enlazarCuenta','cuenta','Vincular con la web','Usar un código de mi cuenta de práctica'))+
        '<p role="status" class="note">'+esc(accountNote)+'</p>'):'')+
      (backup&&linked&&identity?
        title('Copia privada')+
        line('configCopia','tienda',autoCopy?'Sincronización activada':'Sincronizar tienda y pedidos',
          autoCopy?'Actualizar o pausar la copia':'Guardar en mi cuenta de práctica')+
        line('verCopia','history','Ver mi copia','Consultar la última versión guardada')+
        '<p class="note" role="status">'+esc(copyNote)+'</p>':'')+
      title('Mi negocio')+
      line('tienda','tienda',esc(state.name),online.published()?'Tienda publicada':'Administrar tienda')+
      (notify?line('avisos','bell','Avisos de pedidos',configuring?'Conectando…':status)+
      '<p role="status" class="note">'+esc(alertMessage)+'</p>':'')+
      line('ventas','history','Mis ventas','Historial de práctica de este dispositivo')+
      title('Privacidad')+'<p class="privateNote">'+(backup&&linked?'La copia incluye productos, fotos y pedidos de práctica si la activas. Tus ventas siguen en el teléfono.':shared||linked?'La cuenta se comparte con la web de práctica. Las ventas y la tienda siguen en este dispositivo.':'Tu nombre y correo se guardan solo en este dispositivo. Los clientes no los ven en el menú.')+'</p></section>';
  }
  function editProfile(){
    modal('Mi perfil','<form id="details">'+entry('Nombre','owner',profile.name,50)+
      '<label>Correo electrónico (opcional)<input type="email" name="email" maxlength="160" autocomplete="email" value="'+esc(profile.email)+'"></label>'+
      '<p class="note">Guardar aquí no crea una cuenta en la web.</p><p role="alert"></p><button class="primary">Guardar perfil</button>'+
      (profile.name?btn('olvidarPerfil','Quitar datos del perfil'):'')+'</form>');
    const form=sheet.querySelector('form');
    form.onsubmit=e=>{
      e.preventDefault();
      const name=cleanLabel(form.elements.owner.value),email=form.elements.email.value.trim();
      const error=form.querySelector('[role=alert]');
      if(!name){error.textContent='Escribe tu nombre.';return}
      try{localStorage.setItem(profileKey,JSON.stringify({name,email}))}
      catch{error.textContent='No se pudo guardar en este dispositivo.';return}
      profile={name,email};hide();render('cuenta');
    };
  }
  function configure(){
    if(configuring||!notify)return;
    modal('Avisos de pedidos','<div class="instructions">'+
      '<p>Recibe el folio de cada pedido del enlace permanente, incluso con ISyMarket cerrada.</p>'+
      (window.CajaAndroid?'<ol><li>Te copiaremos un código de un solo uso.</li><li>Abre Avisos en Chrome, pega el código y permite las notificaciones.</li></ol>':
      '<ol><li>Te copiaremos un código temporal y abriremos la página de Avisos.</li><li>En Safari toca <b>Compartir → Agregar a inicio</b>.</li><li>Abre <b>Avisos</b>, pega el código y permite las notificaciones.</li></ol>')+
      '<p class="note">El código dura 10 minutos. No lo compartas. Solo puedes vincular un teléfono a la vez.</p>'+
      primary('activarAvisos',alerts.enabled?'Vincular de nuevo':'Copiar código y abrir Avisos')+
      (alerts.enabled?btn('quitarAvisos','Desactivar avisos'):'')+'</div>');
  }
  function orders(){
    const closed=state.orders.filter(o=>o.step>=3);
    return `<div class="top"><nav>${mark()}</nav><h1>Pedidos</h1><p>Para recoger en el mostrador</p></div>
      <section class="inside">${title('Pendientes · '+pending().length,mobileAction('permanente')?'sincronizar':'','Actualizar')}${online.status()}${pending().map(orderLine).join('')||empty()}
      ${closed.length?title('Anteriores')+closed.map(orderLine).join(''):''}
      <p class="note">La entrega y el cobro se registran por separado.</p></section>`;
  }
  function render(k=page,keep=false){
    const y=keep?app.querySelector('.scroll')?.scrollTop:0;
    page=k;
    app.className=k==='caja'?'':'centro';
    if(k==='caja'){home();return}
    app.innerHTML='<div class="scroll"></div>'+dock();
    const body=app.querySelector('.scroll');
    if(k==='inicio'){
      explore.mount(body,keep);
    }else if(k==='muestra'){
      body.innerHTML='<div class="top peek">'+action('inicio',icon('back')+'Volver')+'Tienda</div><div id="menu"></div>';
      const {name,tagline,products,example,orderable}=selectedShop;
      storefront(body.querySelector('#menu'),{name,line:tagline,items:products,example,rev:initial().rev},
        orderable?data=>insert(data):null);
      if(selectedShop.search){
        const box=body.querySelector('.productSearch input');
        box.value=selectedShop.search;
        box.dispatchEvent(new Event('input'));
      }
    }else if(k==='vista'){
      body.innerHTML='<div class="top peek">'+action('tienda',icon('back')+'Volver')+'Vista del cliente</div><div id="menu"></div>';
      storefront(body.querySelector('#menu'),snapshot(state),data=>insert(data));
    }else body.innerHTML=({resumen:dashboard,tienda:store,pedidos:orders,cuenta:account})[k]();
    body.scrollTop=y||0;
  }
  function persist(change){
    if(locked)throw Error('No se puede guardar en este dispositivo.');
    const next=JSON.parse(JSON.stringify(state));
    const result=change(next);
    try{ localStorage.setItem(key,JSON.stringify(next)) }
    catch{throw Error('No se pudo guardar. Libera espacio o usa una foto más pequeña.')}
    if(state.rev!==next.rev){if(url||opening)stop();online.changed()}
    state=next;
    scheduleCopy();
    return result;
  }
  function insert(data,kept=false){
    const n=persist(s=>(kept?adopt:receive)(s,data).number);
    if(['vista','muestra','inicio'].includes(page))app.querySelector('.dock').outerHTML=dock();
    else if(!['caja','muestra','inicio'].includes(page))render(page,true);
    if(sheet.open&&sheet.querySelector('#wifi'))network();
    if((online.live()||online.published())&&sheet.open&&sheet.querySelector('#online'))online.update();
    return n;
  }
  // Orders the permanent link stored while the phone was away. Returns the folio once saved here.
  window.cursorPedidos=()=>state.webCursor||0;
  window.adoptarPedido=text=>{
    try{return insert(JSON.parse(text),true)}catch{return 0}
  };
  window.recibirPedido=text=>{
    if(!url&&!online.live())return 0;
    try{return insert(JSON.parse(text))}catch{return 0}
  };
  function stop(){url='';opening=false;message='';host?.('')}
  window.tiendaLocal=(link,error)=>{
    if(link||error)opening=false;
    url=link;message=error;
    if(page==='resumen'||page==='tienda')render(page,true);
    if(sheet.open&&sheet.querySelector('#wifi'))network();
  };
  function network(){
    const content=url?`<div id="shopqr"></div><p>Escanea desde otro celular en el mismo Wi-Fi. Mantén ISyMarket en pantalla.</p>${btn('pedidos','Ver pedidos ('+pending().length+')')+primary('parar','Dejar de compartir')}`:
      `<p>Quien escanee el QR en tu Wi-Fi podrá ver el menú y pedir de práctica. Usa una red de confianza.</p>
      <p>Al salir de la app, bloquear el teléfono o editar el menú tendrás que compartir un QR nuevo.</p>
      <p class="note">${esc(message)}</p>${opening?'<p>Preparando el QR…</p>':primary('abrir','Crear QR del menú')}`;
    modal('Compartir menú','<div id="wifi">'+content+'</div>');
    if(url)sheet.querySelector('#shopqr').append(qr(url));
  }
  function edit(i,available){
    const p=state.items[i]||{name:'',available:true,photo:'item'};
    const item=i!==undefined;
    const adding=item&&i===state.items.length;
    const content=item?`${entry('Producto','product',p.name,42)}
      <label>Precio en pesos<input name="amount" inputmode="decimal" placeholder="0.00" maxlength="9" required value="${p.price?(p.price/100).toFixed(2):''}"></label>
      <label class="toggle"><input type="checkbox" name="shown" ${(available??p.available)?'checked':''}>Disponible para vender</label>
      <label class="picker">${photo(p)}<span>Elegir foto</span><input type="file" accept="image/*"></label>`:
      entry('Nombre de tu negocio','shop',state.name,48)+entry('Descripción','line',state.line,100);
    modal(item?adding?'Nuevo producto':'Editar producto':'Mi tienda',`<form id="details">${content}
      <p role="alert">${url||opening||online.active()?'Al guardar se cerrará la tienda. Vuelve a abrirla para compartir los cambios.':''}${online.published()?' Tu enlace permanente mostrará el menú anterior hasta que publiques los cambios.':''}</p>
      <button class="primary">Guardar cambios</button></form>`);
    const form=sheet.querySelector('form'),file=form.querySelector('[type=file]'),alert=form.querySelector('[role=alert]');
    let image=p.photo;
    if(file)file.onchange=async()=>{
      const f=file.files[0];if(!f)return;
      form.querySelector('button').disabled=true;
      try{
        if(f.size>15000000)throw Error();
        const img=new Image();
        img.src=await new Promise((ok,fail)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=fail;r.readAsDataURL(f)});
        await img.decode();
        const canvas=document.createElement('canvas');
        const scale=Math.min(1,480/Math.max(img.width,img.height));
        canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);
        canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
        const encoded=canvas.toDataURL('image/jpeg',.8);
        if(!encoded.startsWith('data:image/jpeg;'))throw Error();
        image=encoded;
        form.querySelector('.photo').outerHTML=photo({photo:image});
        alert.textContent='';
      }catch{alert.textContent='Prueba con una foto JPG o PNG más pequeña.'}
      finally{form.querySelector('button').disabled=false}
    };
    form.onsubmit=e=>{
      e.preventDefault();
      if(form.querySelector('button').disabled)return;
      const fields=form.elements;
      try{
        persist(s=>{
          if(item)changeItem(s,i,fields.product.value,fields.amount.value,fields.shown.checked,image);
          else{
            const name=cleanLabel(fields.shop.value),line=cleanLabel(fields.line.value);
            if(!name||!line)throw Error('Completa el nombre y la descripción.');
            Object.assign(s,{name,line,rev:s.rev+1});
          }
        });
        hide();render('tienda');
        if(adding)app.querySelector('.scroll').scrollTop=app.querySelector('.scroll').scrollHeight;
      }catch(e){alert.textContent=e.message}
    };
  }
  function detail(n){
    const o=state.orders.find(o=>o.number===n);
    if(!o)return;
    const settled=paid(o.id);
    const items=o.rows.map(r=>`<div class="row"><span>${r.qty} × ${esc(r.name)}</span><b>${price(r.amount)}</b></div>`).join('');
    modal('Pedido #'+n,`<p>${stages[o.step]} · ${new Date(o.at).toLocaleString('es-MX')}</p><div class="receipt">${items}<div class="row"><b>Total</b><b>${price(o.total)}</b></div></div>
      <p class="note">Pedido de práctica · ${settled?'Cobro simulado registrado':'Sin cobro real'}</p>
      ${!settled&&o.step<4?action('cobrarPedido',icon('caja')+'Cobrar '+price(o.total),'text'):''}
      ${o.step<3?primary('siguiente',['Empezar a preparar','Marcar como listo','Entregar pedido'][o.step])+btn('cancelar','Cancelar pedido'):''}`);
    function update(cancel){
      try{persist(s=>advance(s,o.id,o.step,cancel));hide();render('pedidos')}
      catch(e){modal('Revisa el pedido','<p>'+esc(e.message)+'</p>')}
    }
    if(!settled&&o.step<4)sheet.querySelector('[data-act=cobrarPedido]').onclick=()=>review({...o,orderId:o.id},'order'+n);
    if(o.step<3){
      sheet.querySelector('[data-act=siguiente]').onclick=()=>update(false);
      sheet.querySelector('[data-act=cancelar]').onclick=()=>{
        modal('¿Cancelar el pedido #'+n+'?',primary('anular','Sí, cancelar pedido')+btn('order'+n,'Conservar pedido'));
        sheet.querySelector('[data-act=anular]').onclick=()=>update(true);
      };
    }
  }
  function route(k,cmd){
    if(page==='inicio'&&k==='directorio'&&cmd){hide();explore.search(cmd);return}
    if(page==='inicio'&&explore.handle(k))return;
    online.handle(k);
    if(shared&&k==='cuentaWeb'){location.assign('/');return}
    if(k==='cuenta'||k==='actualizarCuenta')refreshIdentity();
    if(phone&&!linked&&k==='enlazarCuenta')phone('pair');
    if(phone&&linked&&k==='salirCuenta')phone('logout');
    if(backup&&linked&&identity&&!copying){
      if(k==='verCopia')backup('read','');
      if(k==='configCopia'){
        if(locked){modal('Copia privada','Revisa el almacenamiento de tu teléfono.');return}
        try{
          if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(state));
          backup('manage',businessCopy(state));
        }catch{modal('Copia privada','No hay espacio para guardar tu tienda.')}
      }
    }
    if(k==='datosPerfil'&&!shared)editProfile();
    if(k==='olvidarPerfil')modal('Quitar perfil local','<p>Se quitarán tu nombre y correo de este dispositivo. Tu tienda y pedidos se conservan.</p>'+primary('confirmarPerfil','Quitar nombre y correo')+btn('close','Cancelar'));
    if(k==='confirmarPerfil'){
      try{localStorage.removeItem(profileKey)}
      catch{modal('Mi perfil','No se pudo actualizar el perfil.');return}
      profile={name:'',email:''};hide();render('cuenta');
    }
    if(k==='avisos')configure();
    if(notify&&!configuring&&['activarAvisos','quitarAvisos'].includes(k)){
      hide();configuring=true;alertMessage='';render('cuenta');notify(k);
    }
    if(k==='nuevo'){edit(state.items.length);return}
    if(/^editar\d+$/.test(k)){edit(+k.slice(6));return}
    if(cmd&&k===cmd.go&&/^stock\d+$/.test(k)){edit(cmd.i,cmd.available);return}
    if(/^order\d+$/.test(k)){detail(+k.slice(5));return}
    if(Object.hasOwn(names,k)||k==='vista'||k==='resumen'){hide();render(k);return}
    if(k==='perfil')edit();
    if(k==='red'&&host)network();
    if(k==='abrir'&&host&&!opening){opening=true;message='';network();host(JSON.stringify(snapshot(state)))}
    if(k==='parar'){stop();hide();render('tienda')}
  }
  if(backup)refreshIdentity();
  return {render,route,guide:explore.guide,menu:()=>menu(state),name:()=>state.name,command:t=>command(state,t),
    product:i=>state.items[i],refresh:()=>{if(!['caja','muestra','inicio'].includes(page))render(page,true)},
    back:()=>{if(page==='inicio')return false;render(['vista','resumen'].includes(page)?'tienda':'inicio');return true}};
}

// The public browser never reads the seller's draft, remote backup, sales or profile.
// Only a pristine example menu can accept a local practice order from this screen.
function marketplace({action,icon,mark,modal,primary,sheet,prompt,canOrder,openMenu}){
  const sample=initial();
  const examples={
    shops:[{name:sample.name,tagline:'Panadería y café',products:sample.items}],
    services:[
      {name:'Fotografía de producto',provider:'Estudio Luz',category:'Fotografía',price:45000,days:2,
        description:'Una sesión de estudio con cinco fotos editadas para tu catálogo.'},
      {name:'Diseño de logotipo',provider:'Taller Mistral',category:'Diseño',price:80000,days:5,
        description:'Dos propuestas para tu marca y una ronda de ajustes. Entrega en SVG y PNG.'},
      {name:'Afinación de bicicleta',provider:'Ciclo Norte',category:'Taller',price:26000,days:1,
        description:'Ajuste de frenos, revisión de cambios y lubricación de cadena. Las refacciones se cotizan aparte.'}
    ]
  };
  const glyphs={
    search:'M16 16l5 5 M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
    case:'M9 7V4h6v3 M3 7h18v13H3z M3 11q9 5 18 0 M12 12v3',
    camera:'M2 7h5l2-3h6l2 3h5v13H2z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
    pen:'M3 21l3-11 10-6 4 4-6 10z M3 21l8-8 M14 5l5 5 M13 12a1.4 1.4 0 1 1-2.8 0 1.4 1.4 0 1 1 2.8 0',
    bike:'M10 16a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M22 16a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M6 16l4-8 3 8H6 M10 8h6l-3 8 M18 16L15 5h-3 M7 6h3'
  };
  const art=name=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+glyphs[name]+'"/></svg>';
  const filters=[['all','Todo',icon('grid')],['shops','Tiendas',icon('shop')],['services','Servicios',art('case')]];
  const norm=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  let query='',filter='all',root,data,mode,request=0;
  const packaged=document.querySelector('meta[name="isymarket-catalogo"]')?.content;
  const live=document.documentElement.dataset.directorio==='web'&&!window.CajaAndroid&&!window.CajaIOS;
  function source(){
    if(mode==='loading')return 'Buscando publicaciones…';
    if(mode==='web')return 'Publicaciones de ISyMarket';
    if(mode==='snapshot')return 'Catálogo incluido · Solo consulta';
    if(mode==='error')return 'No pudimos abrir el directorio.';
    return 'Catálogo de ejemplo';
  }
  function matcher(value){
    const words=norm(value).split(/\s+/).filter(Boolean);
    return text=>words.every(word=>norm(text).includes(word));
  }
  function results(){
    const matches=matcher(query);
    const shops=[],services=[];
    if(filter!=='services')data?.shops.forEach((s,i)=>{
      const label=s.name+' '+s.tagline;
      const match=s.products.find(item=>matches(label+' '+item.name+' '+(item.category||'')));
      if(!match&&!matches(label))return;
      const example=mode==='example';
      const caption=matches(label)?(s.tagline||'Tienda')+' · '+s.products.length+(s.products.length===1?' producto':' productos'):match.name+' · '+price(match.price);
      shops.push(action('shopCard'+i,
        (example?'':icon('shop'))+'<span><b>'+esc(s.name)+'</b><small>'+esc(caption)+'</small></span>'+icon('next'),
        example?'marketHero':'marketShop'));
    });
    if(filter!=='shops')data?.services.forEach((s,i)=>{
      if(!matches([s.name,s.category,s.provider,s.description].join(' ')))return;
      const mark=mode==='example'?['camera','pen','bike'][i]:'case';
      services.push(action('serviceCard'+i,
        '<span class="serviceMark '+mark+'">'+art(mark)+'</span><span><b>'+esc(s.name)+'</b><small>'+esc(s.provider)+'</small></span>'+
        '<strong>'+price(s.price)+'</strong>'+icon('right'),'marketService'));
    });
    const group=(label,list)=>list.length?'<section><h2>'+label+'</h2>'+list.join('')+'</section>':'';
    const n=shops.length+services.length;
    root.querySelector('[role=status]').textContent=n===1?'1 resultado':n+' resultados';
    root.querySelector('.source').textContent=source();
    root.querySelector('.matches').innerHTML=group('Tiendas',shops)+group('Servicios',services)||
      (mode==='loading'?'':mode==='error'?action('refreshMarket','Volver a intentar','text'):
        '<div class="noMatch">'+art('search')+'<b>'+(query.trim()?'Sin resultados para «'+esc(query.trim())+'»':'Todavía no hay publicaciones aquí')+
        '</b>'+(query||filter!=='all'?action('resetMarket','Ver todo','text'):'')+'</div>');
  }
  function draw(){
    const bar=root.querySelector('.marketFilters');
    for(const b of bar.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.act==='filter-'+filter));
    results();
  }
  async function refresh(){
    const ticket=++request;
    if(!live){
      data=packaged?JSON.parse(packaged):examples;
      mode=packaged?'snapshot':'example';
    }else{
      mode='loading';data=null;draw();
      const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),4500);
      try{
        const response=await fetch('./directorio.json',{cache:'no-store',credentials:'omit',signal:abort.signal});
        if(!response.ok)throw Error();
        const next=await response.json();
        if(ticket!==request)return;
        if(!Array.isArray(next?.shops)||!Array.isArray(next.services)||
          !next.shops.every(s=>typeof s?.name==='string'&&Array.isArray(s.products)&&s.products.every(validItem))||
          !next.services.every(validItem))throw Error();
        data=next;mode='web';
      }catch{
        if(ticket!==request)return;
        mode='error';data=null;
      }finally{clearTimeout(timer)}
    }
    if(root.isConnected)draw();
  }
  function validItem(item){
    return typeof item?.name==='string'&&Number.isSafeInteger(item.price)&&item.price>=0;
  }
  function mount(body,keep){
    root=body;
    document.title='ISyMarket · Explorar';
    body.innerHTML=`<div class="marketHead"><nav>${mark()}</nav>
      <h1>¿Qué buscas hoy?</h1>
      <label>${art('search')}<input type="search" placeholder="Tiendas, productos o servicios" aria-label="Buscar tiendas, productos o servicios" maxlength="100" enterkeyhint="search" autocomplete="off"></label></div>
      <div class="inside discover">
        ${prompt('guide','guideVoice','ISyMarket','¿En qué te ayudo?')}
        <div class="marketFilters" role="group" aria-label="Mostrar">${filters.map(([key,name,image])=>action('filter-'+key,image+name)).join('')}</div>
        <div class="source"></div><div class="count" role="status"></div>
        <div class="matches"></div>
      </div>`;
    const input=body.querySelector('input');
    input.value=query;
    input.oninput=()=>{query=input.value;results()};
    input.onkeydown=e=>{if(e.key==='Enter')input.blur()};
    if(keep&&data)draw();else refresh();
  }
  function handle(k){
    const choice=filters.find(([key])=>k==='filter-'+key);
    if(choice){filter=choice[0];draw();return true}
    if(k==='refreshMarket'){refresh();return true}
    if(k==='resetMarket'){
      filter='all';query='';root.querySelector('input').value='';draw();return true;
    }
    const shopAction=/^(shopCard|visitShop)(\d+)$/.exec(k);
    if(shopAction){
      const s=data?.shops[Number(shopAction[2])];
      if(!s)return true;
      const example=mode==='example';
      const orderable=example&&canOrder();
      if(orderable||shopAction[1]==='visitShop'){
        const search=sheet.querySelector('.shopPreview input')?.value||'';
        openMenu({...s,example,orderable,search});
        return true;
      }
      modal(esc(s.name),'<div class="shopPreview"><p>'+esc(s.tagline)+'</p>'+catalog(s.products)+
        '<div class="shopActions"><small>'+source()+' · Solo consulta</small>'+
        primary('visitShop'+shopAction[2],icon('shop')+'Ver tienda'+icon('next'))+
        action('close','Volver a explorar','text')+'</div></div>');
      browse(sheet,s.products);
      return true;
    }
    if(/^serviceCard\d+$/.test(k)){
      const s=data.services[Number(k.slice(11))];
      modal(esc(s.name),'<div class="serviceInfo"><b>'+esc(s.provider)+'</b><p>'+esc(s.description||s.category)+'</p>'+
        '<strong>'+price(s.price)+' MXN</strong>'+(Number.isSafeInteger(s.days)?'<p>Entrega en '+s.days+(s.days===1?' día':' días')+'</p>':'')+
        '</div><p class="note">'+source()+' · Solo consulta</p>'+primary('close','Volver a explorar'));
      return true;
    }
    return false;
  }
  function search(cmd){
    filter=cmd.filter;
    query=cmd.query;
    root.querySelector('input').value=query;
    draw();
    root.querySelector('.marketFilters').scrollIntoView({block:'start'});
  }
  function guide(text){
    const answer=marketGuide(norm(text));
    if(!answer.query||!data)return answer;
    const matches=matcher(answer.query);
    if(answer.filter!=='services'){
      for(const shop of data.shops){
        const item=shop.products.find(p=>matches(p.name));
        if(item)return {...answer,text:item.name+' · '+price(item.price)+' en '+shop.name+'. '+source()+'.'};
      }
    }
    if(answer.filter!=='shops'){
      const service=data.services.find(s=>matches(s.name));
      if(service)return {...answer,text:service.name+' · '+price(service.price)+' con '+service.provider+'. '+source()+'.'};
    }
    return answer;
  }
  return {mount,handle,search,guide};
}

// Inicio can suggest navigation or a public search. It has no seller state or write actions.
function marketGuide(text){
  const q=text.replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
  const section=(go,label,text)=>({go,label,text});
  const directory=(filter,query,label,text)=>({go:'directorio',filter,query,label,text});
  if(/^(hola )?(que es|como se usa|como funciona|para que sirve|que puedo hacer en) (isy ?market|esta app|la app)$/.test(q))
    return directory('all','','Explorar todo','ISyMarket reúne tiendas y servicios. En Inicio puedes explorar el catálogo. En Mi tienda puedes ofrecer productos y en Caja ensayar cobros.');
  if(/\b(cuenta|perfil|registro|registrarme|sesion|vincular|vinculo|avisos|notificaciones|sincronizar|respaldo)\b/.test(q))
    return section('cuenta','Abrir Cuenta','En Cuenta puedes revisar tu perfil y las opciones de vinculación y avisos de este dispositivo.');
  if(/\b(pedidos|mi pedido|entregas|pedido pendiente)\b/.test(q))
    return section('pedidos','Ver pedidos','En Pedidos puedes revisar los que recibió tu tienda y seguir cada entrega.');
  if(/\b(vender|vendo|publicar|publico|mi tienda|negocio|inventario|stock|ventas|vendi|agotar|agotado|se acabo|se acabaron|agregar (un )?producto|crear (una )?tienda|abrir (una )?tienda)\b/.test(q))
    return section('tienda','Ir a Mi tienda','En Mi tienda puedes editar tu escaparate, agregar productos y consultar las ventas de hoy con CoDiA.');
  if(/\b(caja|cobrar|cobrale|cobro|pagos?|pagar|tarjeta|nfc|qr|codi)\b/.test(q))
    return section('caja','Abrir Caja','En Caja puedes ensayar un cobro por QR, enlace o sin contacto. En esta práctica no se mueve dinero.');
  if(/\b(comprar|compro|hacer un pedido)$/.test(q))
    return directory('shops','','Ver tiendas','Abre una tienda para ver su menú. Si permite pedidos de práctica, elige los productos y revisa el total.');
  const filter=/\bservicios?\b/.test(q)?'services':/\b(tiendas?|productos?)\b/.test(q)?'shops':'all';
  const query=q.replace(/\b(hola|codia|isymarket|por favor|buscame|busca|busco|buscar|muestrame|ver|quiero|necesito|comprar|encuentro|encontrar|donde|cuanto|cuesta|hay|que|ofrecen|disponibles|servicios?|tiendas?|productos?|el|la|los|las|de|un|una)\b/g,' ').replace(/\s+/g,' ').trim();
  if(!query&&filter!=='all'){
    return filter==='services'
      ?directory(filter,'','Ver servicios','Elige un servicio para ver quién lo ofrece, su precio y el plazo de entrega si está publicado.')
      :directory(filter,'','Ver tiendas','Explora las tiendas y busca productos dentro de cada menú.');
  }
  if(!query||/\b(ayuda|ayudame|puedes|funciona|haces|sirve|opciones|puedo hacer)\b/.test(q))
    return directory('all','','Explorar todo','Te ayudo a encontrar tiendas y servicios, empezar a vender, revisar pedidos o configurar tu cuenta.');
  return directory(filter,query.slice(0,100),'Buscar en Inicio','Puedo buscar «'+query.slice(0,100)+'» en el catálogo de Inicio.');
}
