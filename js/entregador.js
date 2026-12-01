/* =========================================================
   Celular do entregador (link só dele, sem senha):
   liga o GPS, vê as entregas, abre a rota, liga pro cliente e marca "Entregue".
   Enquanto esta página fica aberta, a loja e o cliente veem onde ele está.
   ========================================================= */
const sb=supabase.createClient(GB_CONFIG.SUPABASE_URL,GB_CONFIG.SUPABASE_KEY,{auth:{persistSession:false}});
const K=new URLSearchParams(location.search).get("k")||"";
const app=document.getElementById("app");
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const brl=v=>"R$ "+Number(v||0).toFixed(2).replace(".",",").replace(/\B(?=(\d{3})+(?!\d))/g,".");
const digits=s=>String(s||"").replace(/\D/g,"");
const hm=d=>new Date(d).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"});
const optName=x=>/^\d+\/\d+ /.test(x.name)||!(x.qty>1)?x.name:x.qty+"x "+x.name;
const OPEN=new Set();
let ME=null, gps={on:false,id:null,last:null,sent:null,err:"",pos:null}, wake=null, sure={};
try{gps.want=localStorage.getItem("gb_gps_"+K)==="1"}catch{}

function km(a,b,c,d){const R=6371,r=x=>x*Math.PI/180,x=Math.sin(r(c-a)/2)**2+Math.cos(r(a))*Math.cos(r(c))*Math.sin(r(d-b)/2)**2;return 2*R*Math.asin(Math.sqrt(x))}
async function load(){
  const {data,error}=await sb.rpc("courier_me",{p_token:K});
  if(error){if(!ME)app.innerHTML=`<div class="card"><b>Sem conexão.</b><p class="muted">Confira a internet do celular. Tentando de novo…</p></div>`;return}
  if(!data||!data.ok){stopGps();app.innerHTML=`<div class="card"><h2 style="margin:0 0 6px">🔗 Link inválido</h2><p class="muted">${data&&data.erro==="loja_bloqueada"?"A loja está fora do ar no momento.":"Esse link de entregador não existe ou foi desativado. Peça um link novo pra loja."}</p></div>`;return}
  ME=data; alertNew(); draw();
}
function gpsBox(){
  if(!("geolocation" in navigator)) return `<div class="gps err">Este celular não tem GPS no navegador.</div>`;
  if(gps.err) return `<button class="gps err" id="gp">⚠️ ${esc(gps.err)} · toque pra tentar de novo</button>`;
  if(gps.on) return `<div class="gps on" id="gp">✅ ONLINE · pronto pra receber entregas</div>`;
  return `<button class="gps off" id="gp">📍 FICAR ONLINE (toque aqui)</button>`;
}
const PAYTXT=o=>{const tr=o.change_for&&+o.change_for>+o.total?+o.change_for-o.total:0;
  return /dinheiro/i.test(o.payment_method||"")?`💵 Dinheiro${tr?` · paga com ${brl(o.change_for)} → <b style="color:var(--y)">levar ${brl(tr)} de troco</b>`:" · sem troco"}`:/fiado/i.test(o.payment_method||"")?"📒 Fiado · não cobrar":/pix/i.test(o.payment_method||"")?"⚡ Pix":"💳 "+esc(o.payment_method||"")};
const ADDR=o=>[[o.street,o.street_number].filter(Boolean).join(", "),o.neighborhood].filter(Boolean).join(" - ");
const distTxt=d=>d<1?Math.round(d*1000)+" m":d.toFixed(1).replace(".",",")+" km";
// barrinha das etapas: Loja → Saída → Cheguei → Entregue
function steps(o){const st=[["🏪","Loja",1],["🛵","Saída",o.status==="saiu_entrega"],["📍","Cheguei",!!o.arrived_at],["✔","Entregue",0]];
  const cur=st.findIndex(x=>!x[2]);
  return `<div class="stp">${st.map((x,i)=>`<div class="${i<cur?"ok":i===cur?"now":""}"><span>${x[0]}</span>${x[1]}</div>`).join("")}</div>`}
function itemsBox(o){return `<details data-d="${o.id}" ${OPEN.has(o.id)?"open":""}><summary class="muted">Ver itens (${o.items.length})</summary>${o.items.map(i=>`<div>${+i.qty}x ${esc(i.name)}${(i.options||[]).length?` <span class="muted">(${i.options.map(x=>esc(optName(x))).join(", ")})</span>`:""}</div>`).join("")}</details>`}
function cardLoja(o){
  return `<div class="card eo">${steps(o)}<div class="row" style="justify-content:space-between"><h2>#${o.number}</h2><span class="muted">${o.assigned_at?"recebido "+hm(o.assigned_at):""}</span></div>
    <div class="big">👤 ${esc(o.customer_name||"Cliente")}</div><div>📍 ${esc(ADDR(o))}</div>
    <div class="pay">💰 Cobrar <span style="font-size:18px">${brl(o.total)}</span><br><span style="font-weight:600">${PAYTXT(o)}</span></div>
    ${itemsBox(o)}${o.notes?`<div class="muted">📝 ${esc(o.notes)}</div>`:""}
    <button class="btn bigb" data-go="${o.id}">🛵 SAÍDA · sair com este pedido</button></div>`}
function cardRota(o,p){
  const addr=ADDR(o), dest=o.lat&&o.lng?`${o.lat},${o.lng}`:encodeURIComponent(addr+", Fortaleza");
  const dist=p&&o.lat&&o.lng?km(p.lat,p.lng,o.lat,o.lng):null;
  const wa=digits(o.customer_phone).length>=10?"https://wa.me/"+(digits(o.customer_phone).length<=11?"55":"")+digits(o.customer_phone)+"?text="+encodeURIComponent(o.arrived_at?`Olá, ${(o.customer_name||"").split(" ")[0]}! Aqui é o entregador do ${ME.store}. Cheguei com seu pedido #${o.number}, estou aqui na frente 🏍️`:`Olá, ${(o.customer_name||"").split(" ")[0]}! Aqui é o entregador do ${ME.store}. Estou chegando com seu pedido #${o.number} 🏍️`):"";
  const mainBtn=o.arrived_at
    ?`<div class="arr">📍 Você chegou às ${hm(o.arrived_at)}</div><button class="btn g bigb" data-ok="${o.id}">${sure[o.id]?"Toque de novo pra confirmar ✔":"✔ CONCLUIR ENTREGA"}</button>`
    :`<button class="btn bigb" data-ar="${o.id}">📍 CHEGUEI NO CLIENTE${dist!=null&&dist<0.3?` <small style="font-weight:700">(você está a ${distTxt(dist)})</small>`:""}</button>`;
  return `<div class="card eo">${steps(o)}<div class="row" style="justify-content:space-between"><h2>#${o.number}</h2>${dist!=null?`<b style="color:var(--y)">${distTxt(dist)}</b>`:""}</div>
    <div class="big">👤 ${esc(o.customer_name||"Cliente")}</div>
    <div class="big">📍 ${esc(addr)}</div>${o.complement?`<div>🏠 ${esc(o.complement)}</div>`:""}${o.reference?`<div>📌 Ref.: ${esc(o.reference)}</div>`:""}
    <div class="pay">💰 Cobrar <span style="font-size:18px">${brl(o.total)}</span><br><span style="font-weight:600">${PAYTXT(o)}</span></div>
    ${itemsBox(o)}${o.notes?`<div class="muted">📝 ${esc(o.notes)}</div>`:""}
    <div class="acts"><a class="btn o" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=driving">🗺️ Rota (Maps)</a><a class="btn o" target="_blank" rel="noopener" href="https://waze.com/ul?${o.lat&&o.lng?`ll=${o.lat},${o.lng}`:"q="+encodeURIComponent(addr)}&navigate=yes">🚗 Waze</a>
      ${o.customer_phone?`<a class="btn o" href="tel:${digits(o.customer_phone)}">📞 Ligar</a>`:""}${wa?`<a class="btn o" target="_blank" rel="noopener" href="${wa}">💬 ${o.arrived_at?'"Cheguei"':'"Estou chegando"'}</a>`:""}</div>
    ${mainBtn}</div>`}
function draw(){
  const os=ME.orders||[], p=gps.pos, loja=os.filter(o=>o.status!=="saiu_entrega"), rota=os.filter(o=>o.status==="saiu_entrega");
  document.title=(os.length?`(${os.length}) `:"")+"Entregador · "+ME.store;
  let top="";
  if(!rota.length&&!loja.length) top=ME.at_store_at
    ?`<div class="card stc on"><div style="font-size:34px">🏪</div><b>Você está na loja desde ${hm(ME.at_store_at)}</b><span class="muted">Aguardando a loja te passar um pedido. Ele aparece aqui sozinho.</span><button class="link" id="ls">Saí da loja sem pedido</button></div>`
    :`<button class="btn bigb" id="cl" style="font-size:18px;padding:20px">🏪 CHEGUEI NA LOJA</button><p class="muted" style="margin:-4px 0 0;font-size:12.5px;text-align:center">Toque quando chegar na loja pra pegar entregas.</p>`;
  else if(!rota.length&&loja.length&&!ME.at_store_at) top=`<button class="btn o" id="cl" style="justify-content:center">🏪 Marcar que cheguei na loja</button>`;
  app.innerHTML=`<div class="row" style="justify-content:space-between"><div><b style="font-size:18px">🏍️ ${esc(ME.name)}</b><div class="muted">${esc(ME.store)} · ${ME.done_today} entregue(s) hoje</div></div><button class="btn o sm" id="rf">↻</button></div>
    <div id="gpsb">${gpsBox()}</div>
    <p class="muted" style="margin:-4px 0 0;font-size:12.5px">Deixe esta página <b>aberta na tela</b> durante as entregas (a tela não apaga sozinha). Se abrir a rota no Maps ou Waze, <b>volte pra cá</b> quando der.</p>
    ${top}
    ${loja.length?`<div class="sec">📦 Pegar na loja (${loja.length})</div>${loja.length>1?`<button class="btn bigb" data-go="all">🛵 SAÍDA · sair com todos (${loja.length})</button>`:""}${loja.map(cardLoja).join("")}`:""}
    ${rota.length?`<div class="sec">🛵 Em rota (${rota.length})</div>${rota.map(o=>cardRota(o,p)).join("")}`:""}
    ${ME.store_phone?`<a class="btn o" style="justify-content:center" target="_blank" rel="noopener" href="https://wa.me/${digits(ME.store_phone).length<=11?"55":""}${digits(ME.store_phone)}">💬 Falar com a loja</a>`:""}
    <p class="muted" style="text-align:center;font-size:11px">Sistema VYNTRA</p>`;
  wire();
}
// aviso de pedido novo: vibra e toca um bipe
let SEEN=null;
function alertNew(){const ids=(ME.orders||[]).map(o=>o.id);
  if(SEEN&&ids.some(id=>!SEEN.has(id))){try{navigator.vibrate&&navigator.vibrate([300,150,300,150,300])}catch{}
    try{const a=new (window.AudioContext||window.webkitAudioContext)();[0,.25,.5].forEach(t=>{const o=a.createOscillator(),g=a.createGain();o.frequency.value=880;g.gain.value=.25;o.connect(g);g.connect(a.destination);o.start(a.currentTime+t);o.stop(a.currentTime+t+.15)})}catch{}}
  SEEN=new Set(ids)}
async function act(btn,fn,args,okMsg){btn.disabled=true;const t=btn.innerHTML;btn.textContent="Salvando…";
  const {data,error}=await sb.rpc(fn,Object.assign({p_token:K},args));
  if(error||!data){btn.disabled=false;btn.innerHTML=t;alert("Não deu pra salvar. Confira a internet e tente de novo.");return false}
  if(okMsg)flash(okMsg); await load(); return true}
function flash(m){const d=document.createElement("div");d.className="flash";d.textContent=m;document.body.appendChild(d);setTimeout(()=>d.remove(),2600)}
function wire(){
  const g=document.getElementById("gp"); if(g&&!gps.on) g.onclick=startGps;
  document.getElementById("rf").onclick=load;
  const cl=document.getElementById("cl"); if(cl) cl.onclick=()=>{if(!gps.on)startGps();act(cl,"courier_at_store",{p_on:true},"🏪 Pronto! A loja já sabe que você chegou")};
  const ls=document.getElementById("ls"); if(ls) ls.onclick=()=>act(ls,"courier_at_store",{p_on:false});
  app.querySelectorAll("[data-d]").forEach(d=>d.ontoggle=()=>{d.open?OPEN.add(+d.dataset.d):OPEN.delete(+d.dataset.d)});
  app.querySelectorAll("[data-go]").forEach(b=>b.onclick=()=>{if(!gps.on)startGps();act(b,"courier_depart",{p_order:b.dataset.go==="all"?null:+b.dataset.go},"🛵 Saída registrada · boa entrega!")});
  app.querySelectorAll("[data-ar]").forEach(b=>b.onclick=()=>act(b,"courier_arrived",{p_order:+b.dataset.ar},"📍 Chegada registrada"));
  app.querySelectorAll("[data-ok]").forEach(b=>b.onclick=async()=>{const id=+b.dataset.ok;
    if(!sure[id]){sure[id]=1;draw();setTimeout(()=>{if(sure[id]){delete sure[id];if(ME)draw()}},5000);return}
    delete sure[id];
    const left=(ME.orders||[]).filter(o=>o.status==="saiu_entrega"&&o.id!==id).length;
    await act(b,"courier_done",{p_order:id},left?"✔ Entrega concluída!":"✔ Entrega concluída! Volte pra loja e toque em CHEGUEI NA LOJA")});
}
/* ---------- GPS ---------- */
async function keepAwake(){try{if("wakeLock" in navigator&&document.visibilityState==="visible"){wake=await navigator.wakeLock.request("screen")}}catch{}}
function startGps(){
  if(!("geolocation" in navigator)) return;
  gps.err=""; try{localStorage.setItem("gb_gps_"+K,"1")}catch{}
  if(gps.id!=null) navigator.geolocation.clearWatch(gps.id);
  gps.id=navigator.geolocation.watchPosition(onPos,e=>{gps.on=false;gps.err=e.code===1?"Você não deixou usar a localização. Libere nas configurações do navegador":"Não achei o sinal do GPS";redrawGps()},{enableHighAccuracy:true,maximumAge:5000,timeout:30000});
  gps.on=true; keepAwake(); redrawGps();
}
function stopGps(user){if(gps.id!=null)navigator.geolocation.clearWatch(gps.id);gps.id=null;gps.on=false;if(user){try{localStorage.setItem("gb_gps_"+K,"0")}catch{}}redrawGps()}
async function onPos(p){
  const c=p.coords; gps.pos={lat:c.latitude,lng:c.longitude}; gps.on=true; gps.err="";
  const moved=!gps.last||km(gps.last.lat,gps.last.lng,c.latitude,c.longitude)>0.03;
  if(gps.sent&&Date.now()-gps.sent<10000&&!moved) return redrawGps();
  if(gps.sent&&Date.now()-gps.sent<4000) return;
  gps.sent=Date.now(); gps.last={lat:c.latitude,lng:c.longitude};
  try{await sb.rpc("courier_ping",{p_token:K,p_lat:c.latitude,p_lng:c.longitude,p_acc:Math.round(c.accuracy||0)})}catch{}
  if(ME) draw();
}
function redrawGps(){const b=document.getElementById("gpsb");if(b){b.innerHTML=gpsBox();const g=document.getElementById("gp");if(g&&!gps.on)g.onclick=startGps}}
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"){keepAwake();load()}});
// manda a posição de novo a cada 30 s mesmo parado (pra loja saber que está online)
setInterval(()=>{if(gps.on&&gps.last&&Date.now()-(gps.sent||0)>30000){gps.sent=Date.now();sb.rpc("courier_ping",{p_token:K,p_lat:gps.last.lat,p_lng:gps.last.lng,p_acc:null}).then(()=>{},()=>{})}redrawGps()},5000);
setInterval(load,20000);
if(!K){app.innerHTML=`<div class="card"><h2 style="margin:0 0 6px">🔗 Falta o link</h2><p class="muted">Abra o link que a loja mandou no seu WhatsApp.</p></div>`}
else{load().then(()=>{if(ME&&gps.want)startGps()})}
