import {esc} from './vitrina.js';

export function publicStore({action,icon,primary,modal,sheet,qr,refresh,count,menu,closeWifi,activeWifi}){
  const bridge=window.CajaIOS?.vivo;
  let address='',opening=false,error='',identity='',slug='';
  try{slug=localStorage.getItem('ism.enlace')||''}catch{}
  const normalized=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .replace(/[^a-z0-9]+/g,'-').slice(0,40).replace(/^-|-$/g,'');
  function show(){
    const name=normalized(slug||menu().name);
    const content=address?`<div class="liveqr"></div><strong>${esc(address)}</strong>
        <p>Tu tienda está abierta. Si bloqueas el iPhone o sales de la app, se cerrará.</p>
        ${primary('enviarLink',icon('link')+'Compartir enlace')+action('pedidos','Ver pedidos ('+count()+')','text')+action('apagar','Cerrar tienda','text')}`:
      opening?'<p>Conectando tu tienda…</p>'+action('apagar','Cancelar','text'):
      `<label>Nombre del enlace<input maxlength="40" id="slug" autocapitalize="none" spellcheck="false" value="${esc(name)}" required></label>
        <p>Quien tenga el enlace podrá ver el menú y enviar pedidos de práctica desde cualquier red.</p>
        <p>La pantalla se mantendrá encendida. Al salir de la app o bloquear el iPhone se cerrará la tienda.</p>
        ${activeWifi()?'<p>Se cerrará el QR de Wi-Fi.</p>':''}
        <p class="note" role="status">${esc(error)}</p>
        ${identity&&error?'<small>Identificador de activación</small><code>'+esc(identity)+'</code>':''}
        ${primary('publicar','Abrir mi tienda en internet')}`;
    modal(address?'Tienda en vivo':'Publicar mi tienda','<div id="online">'+content+'</div>');
    if(address)sheet.querySelector('.liveqr').append(qr(address));
  }
  function update(){
    refresh();
    if(sheet.open&&sheet.querySelector('#online'))show();
  }
  window.enVivo=(url,reason,id)=>{
    address=url;error=reason;identity=id;opening=false;update();
  };
  function stop(){
    if(address||opening)bridge?.('','');
    address='';opening=false;error='';
  }
  function handle(k){
    if(!bridge)return;
    if(k==='internet')show();
    if(k==='publicar'&&!opening){
      const input=sheet.querySelector('#slug');
      slug=normalized(input.value);
      if(slug.length<3){
        sheet.querySelector('[role=status]').textContent='Escribe al menos tres letras o números.';
        return;
      }
      try{localStorage.setItem('ism.enlace',slug)}catch{}
      if(activeWifi())closeWifi();
      error='';opening=true;show();
      bridge(slug,JSON.stringify(menu()));
    }
    if(k==='enviarLink'&&address)bridge('@share','');
    if(k==='apagar'){stop();update()}
  }
  return {handle,stop,active:()=>!!address||opening,live:()=>!!address,update,
    button:()=>bridge?primary('internet',icon('link')+(address?'Ver mi tienda en vivo':'Publicar en internet')):''};
}
