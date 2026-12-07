// Painel de gestão — Geladão Brothers
const sb = supabase.createClient(GB_CONFIG.SUPABASE_URL, GB_CONFIG.SUPABASE_KEY);
const root = document.getElementById("root"), ov = document.getElementById("ov");

/* ---------- utilidades ---------- */
const brl=v=>"R$ "+Number(v||0).toFixed(2).replace(".",",").replace(/\B(?=(\d{3})+(?!\d))/g,".");
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const num=v=>{if(v===""||v==null)return null;let s=String(v).replace(/[^\d,.\-]/g,"");s=s.includes(",")?s.replace(/\./g,"").replace(",","."):s;const n=parseFloat(s);return isNaN(n)?null:n};
const money=v=>v==null?"":Number(v).toFixed(2).replace(".",",");
const digits=s=>String(s||"").replace(/\D/g,"");
const dt=d=>new Date(d).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"});
const hm=d=>new Date(d).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"});
const seqTag=o=>!o||!o.customer_seq||o.type==="balcao"&&!o.customer_phone?"":o.customer_seq==1?"⭐ 1º pedido":"🔁 "+o.customer_seq+"º pedido";
const ago=d=>{const m=Math.round((Date.now()-new Date(d))/6e4);return m<60?m+" min":Math.floor(m/60)+" h "+(m%60)+" min"};
const startOfDay=(off=0)=>{const d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()-off);return d};
const $=(s,el=document)=>el.querySelector(s), $$=(s,el=document)=>[...el.querySelectorAll(s)];
function toast(msg){const t=document.createElement("div");t.className="toast";t.textContent=msg;document.body.append(t);setTimeout(()=>t.remove(),2200)}
async function q(p){const {data,error}=await p;if(error){console.error(error);toast("Erro: "+error.message);throw error}return data}
const STATUS={novo:"Novo",em_preparo:"Em preparo",saiu_entrega:"Saiu p/ entrega",pronto:"Pronto p/ retirada",concluido:"Concluído",cancelado:"Cancelado"};
const pill=s=>`<span class="pill p-${s}">${STATUS[s]||({ativo:"Ativo",em_falta:"Em falta",inativo:"Oculto"})[s]||s}</span>`;

/* ---------- modal lateral ---------- */
function drawer(title,body,foot){
  ov.innerHTML=`<div class="ov"><div class="dr" role="dialog" aria-modal="true"><div class="hd"><b>${title}</b><button class="x" data-x aria-label="Fechar">✕</button></div><div class="bd">${body}</div>${foot?`<div class="ft">${foot}</div>`:""}</div></div>`;
  $("[data-x]",ov).onclick=closeDr; $(".ov",ov).onclick=e=>{if(e.target.classList.contains("ov"))closeDr()};
  return $(".dr",ov);
}
function closeDr(){ov.innerHTML=""}
document.addEventListener("keydown",e=>{if(e.key==="Escape")closeDr()});

/* formulário genérico: fields = [{k,l,t:'text'|'money'|'int'|'select'|'check'|'area'|'img'|'color',o:[[v,l]],w:'g2'}] */
function formHTML(fields,v){
  return fields.map(f=>{
    const val=v?.[f.k]; const id="f_"+f.k;
    if(f.t==="check") return `<label class="chk"><input type="checkbox" id="${id}" ${val?"checked":""}> ${f.l}</label>`;
    if(f.t==="select") return `<label class="fld"><span>${f.l}</span><select id="${id}" class="in">${f.o.map(([a,b])=>`<option value="${esc(a)}" ${String(a)===String(val??"")?"selected":""}>${esc(b)}</option>`).join("")}</select></label>`;
    if(f.t==="area") return `<label class="fld"><span>${f.l}</span><textarea id="${id}" class="in" rows="3">${esc(val)}</textarea></label>`;
    if(f.t==="img") return `<div class="fld"><span>${f.l}</span><div class="imgup">${val?`<img src="${esc(val)}" alt="" id="${id}_pv">`:`<div class="ph" id="${id}_pv"></div>`}<div class="grid" style="gap:6px"><input type="file" accept="image/*" id="${id}_file" class="in"><input type="hidden" id="${id}" value="${esc(val||"")}">${val?`<button class="btn o sm" type="button" data-rmimg="${id}">Remover foto</button>`:""}</div></div></div>`;
    if(f.t==="color") return `<label class="fld"><span>${f.l}</span><input type="color" id="${id}" class="in" style="height:42px;padding:4px" value="${esc(val||"#FFC400")}"></label>`;
    const ph=f.t==="money"?"0,00":"";
    return `<label class="fld"><span>${f.l}</span><input id="${id}" class="in" ${f.t==="money"||f.t==="int"?'inputmode="decimal"':""} placeholder="${f.ph||ph}" value="${esc(f.t==="money"?money(val):val??"")}"></label>`;
  }).join("");
}
/* ---------- diminui a foto antes de enviar (cardápio abre rápido) ---------- */
async function shrinkImage(blob,max){
  let bmp; try{bmp=await createImageBitmap(blob)}catch{return null}
  const sc=Math.min(1,max/Math.max(bmp.width,bmp.height)), w=Math.round(bmp.width*sc), h=Math.round(bmp.height*sc);
  const c=document.createElement("canvas"); c.width=w; c.height=h; c.getContext("2d").drawImage(bmp,0,0,w,h);
  const tb=(t,qq)=>new Promise(r=>c.toBlob(r,t,qq));
  let out=await tb("image/webp",0.92);
  if(!out||out.type!=="image/webp"){ const png=/png/i.test(blob.type||""); out=await tb(png?"image/png":"image/jpeg",0.85); }
  return out&&out.size<blob.size?out:(sc<1?out:null);
}
const imgMax=id=>/banner/.test(id)?2000:/logo/.test(id)?800:1400;
async function uploadImage(blob,max){
  const small=await shrinkImage(blob,max)||blob;
  const ext=(small.type.split("/")[1]||"jpg").replace("jpeg","jpg");
  const path=`${Date.now()}-${Math.random().toString(36).slice(2,8)}.${ext}`;
  await q(sb.storage.from("fotos").upload(path,small,{cacheControl:"31536000",upsert:false,contentType:small.type||undefined}));
  return sb.storage.from("fotos").getPublicUrl(path).data.publicUrl;
}
function wireImgs(el){
  $$("input[type=file]",el).forEach(inp=>inp.onchange=async()=>{
    const file=inp.files[0]; if(!file) return; const id=inp.id.replace(/_file$/,"");
    const pv=$("#"+id+"_pv",el); inp.disabled=true;
    try{
      let small=false; try{const bm=await createImageBitmap(file); small=Math.max(bm.width,bm.height)<600}catch{}
      if(small&&!confirm("⚠️ Essa foto é pequena (baixa resolução) e vai aparecer borrada no cardápio.\n\nO ideal é uma foto com pelo menos 800 pixels (ex.: baixada do site da marca ou tirada com o celular).\n\nUsar mesmo assim?")) return;
      const url=await uploadImage(file,imgMax(id));
      $("#"+id,el).value=url; const img=document.createElement("img"); img.src=url; img.id=id+"_pv"; pv.replaceWith(img); toast("Foto enviada");
    }finally{inp.disabled=false}
  });
  $$("[data-rmimg]",el).forEach(b=>b.onclick=()=>{const id=b.dataset.rmimg;$("#"+id,el).value="";const pv=$("#"+id+"_pv",el);const d=document.createElement("div");d.className="ph";d.id=id+"_pv";pv.replaceWith(d);b.remove()});
}
function readForm(fields,el){
  const o={}; fields.forEach(f=>{const i=$("#f_"+f.k,el); if(!i) return;
    if(f.t==="check") o[f.k]=i.checked; else if(f.t==="money") o[f.k]=num(i.value); else if(f.t==="int") o[f.k]=i.value===""?null:parseInt(i.value);
    else if(f.t==="select") o[f.k]=f.num?(i.value===""?null:+i.value):i.value; else o[f.k]=i.value.trim()===""&&f.nullable!==false?null:i.value.trim();});
  return o;
}

/* ---------- ponte com a extensão do WhatsApp Web ---------- */
const IN_WA=new URLSearchParams(location.search).get("modo")==="whats"&&window.parent!==window;
const waBridge={onChat:null,
  ask(){if(IN_WA)parent.postMessage({gb:"chat"},"*")},
  insert(text){if(IN_WA){parent.postMessage({gb:"insert",text},"*");toast("Resumo colado no WhatsApp")}}};
window.addEventListener("message",e=>{if(!String(e.origin).startsWith("chrome-extension://"))return;const d=e.data||{};if(d.gb==="chat-info"&&waBridge.onChat)waBridge.onChat(d);if(d.gb==="no-chat")toast("Abra uma conversa no WhatsApp primeiro")});

/* ---------- login ---------- */
const loginUser=v=>String(v||"").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/\s+/g,".").replace(/[^a-z0-9._-]/g,"");
const loginEmail=v=>String(v||"").includes("@")?String(v).trim().toLowerCase():loginUser(v)+"@equipe.geladao.app";
async function boot(){
  // caixa offline: se já entrou neste computador antes e está sem internet, abre direto no caixa
  const prof=OFF.loadProfile();
  if(prof&&!(await OFF.check())) return shellOffline(prof);
  let session=null; try{session=(await sb.auth.getSession()).data.session}catch{}
  if(!session&&prof&&!(await OFF.check())) return shellOffline(prof);
  session?shell():loginView();
}
function loginView(msg){
  root.innerHTML=`<div class="login"><form id="lf"><div style="display:flex;align-items:center;gap:12px"><img src="/img/vyntra-192.png" alt="" style="width:52px;height:52px"><div><h1 style="margin:0;letter-spacing:.04em">VYNTRA</h1><div style="color:var(--y);font-weight:800;font-size:12px;letter-spacing:.12em">GESTÃO INTELIGENTE</div></div></div><p>Entre com o seu usuário (ex.: <b>joao</b>) ou e-mail e a sua senha.</p>
    <label class="fld"><span>Usuário ou e-mail</span><input id="em" class="in" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
    <label class="fld"><span>Senha</span><input id="pw" class="in" type="password" autocomplete="current-password" required></label>
    <p class="err" id="e" ${msg?"":"hidden"}>${esc(msg||"")}</p><button class="btn" id="go">Entrar</button></form></div>`;
  $("#lf").onsubmit=async e=>{e.preventDefault();$("#go").disabled=true;
    const {error}=await sb.auth.signInWithPassword({email:loginEmail($("#em").value),password:$("#pw").value});
    if(error){$("#go").disabled=false;$("#e").hidden=false;$("#e").textContent=OFF.isNetErr(error)?"Sem internet agora. Pra usar o caixa offline, o login precisa ter sido feito neste computador antes, com internet.":"Usuário ou senha incorretos.";return}
    shell();};
}

/* ---------- estrutura ---------- */
let S={}, page="pedidos", newCount=0;
const MENU=[["Operação",[["pedidos","🧾","Pedidos"],["novo","➕","Novo pedido (telefone)"],["historico","📋","Histórico"],["caixa","💰","Caixa / venda balcão"],["mesas","🍽️","Mesas e comandas"],["cozinha","🍳","Cozinha (tela de preparo)"],["aovivo","🗺️","Entregas ao vivo"],["devolucoes","🔄","Trocas e devoluções"]]],
  ["Cardápio",[["catalogo","🍺","Catálogo"],["complementos","🧊","Complementos"],["destaques","🔥","Destaques e promoções"]]],
  ["Clientes",[["clientes","👥","Clientes e fiado"],["promocoes","📣","Promoções no WhatsApp"],["avaliacoes","⭐","Avaliações"],["cupons","🎟️","Cupons"],["fidelidade","🏆","Fidelidade"]]],
  ["Gestão",[["desempenho","📈","Financeiro e lucro"],["estoque","📦","Estoque"],["inventario","📋","Inventário (contagem)"],["validades","📅","Validades"],["financeiro","💸","Despesas e contas"],["delivery","🛵","Delivery e bairros"],["entregadores","🏍️","Entregadores"],["chatbot","🤖","Chatbot e avisos"],["ia","🧠","Conectar à IA"],["equipe","🪪","Equipe e acessos"],["config","⚙️","Configurações"]]]];
/* ---------- quem está logado: dono pode tudo, funcionário só o básico ---------- */
let ME={role:"dono",name:"",email:"",id:null};
const OWNER=()=>ME.role==="dono";
const SID=()=>ME.store_id||1;                                           // loja de quem está logado
const STORE_URL=()=>ME.domain?"https://"+ME.domain+"/":location.origin+(ME.store_slug?"/"+ME.store_slug:"/");   // link do cardápio desta loja
/* o que o dono pode liberar pra cada funcionário (o caixa é sempre liberado) */
const PERMS=[["pedidos","🧾 Pedidos do cardápio (ver, aceitar e mudar status)"],["novo","➕ Fazer pedido por telefone"],["historico","📋 Ver histórico de pedidos"],
  ["entregas","🏍️ Mandar pedido pro entregador"],["cancelar","❌ Cancelar pedido"],
  ["resumo","💰 Ver os valores do caixa (vendido no turno e dinheiro esperado)"],["desconto","🏷️ Dar desconto no caixa"],["fiado_vender","📒 Vender no fiado"],
  ["estoque","📦 Consultar estoque"],["clientes","👥 Consultar clientes e quem deve no fiado"],["fiado_receber","💵 Receber pagamento de fiado"],
  ["mesas","🍽️ Atender mesas (abrir mesa, lançar pedido e fechar conta)"],["cozinha","🍳 Usar a tela da cozinha (marcar pedido pronto)"],["devolucao","🔄 Fazer troca e devolução"],["inventario","📋 Fazer inventário (contagem) e lançar validade"]];
const PERM_OLD=["pedidos","novo","historico","entregas","cancelar","resumo","desconto","fiado_vender","estoque","clientes"];   // quem foi criado antes desta versão
const PERM_NEW=["resumo"];                                                                                                      // padrão de funcionário novo
const can=k=>OWNER()||(ME.perms||[]).includes(k);
const canSee=p=>OWNER()||p==="caixa"||p==="ia"||(["pedidos","novo","historico","estoque","clientes","cozinha","mesas"].includes(p)&&can(p))||(p==="aovivo"&&(can("entregas")||can("pedidos")))||(p==="devolucoes"&&can("devolucao"))||(p==="inventario"&&can("inventario"))||(p==="validades"&&(can("inventario")||can("estoque")));
const home=()=>canSee("pedidos")?"pedidos":!OWNER()&&can("mesas")?"mesas":!OWNER()&&can("cozinha")?"cozinha":"caixa";
async function loadMe(){
  const gu=await sb.auth.getUser(); if(gu.error&&OFF.isNetErr(gu.error)) throw gu.error;
  const user=gu.data&&gu.data.user; if(!user) throw new Error("Sessão expirada"); ME.email=user.email||""; ME.id=user.id;
  const r=await sb.from("staff").select("*").eq("user_id",user.id).maybeSingle();
  if(r.error&&OFF.isNetErr(r.error)) throw r.error;
  if(r.error){ME.role="dono";ME.name=ME.email.split("@")[0];return true}   // parte 9 ainda não rodada: tudo liberado
  if(!r.data||!r.data.active){ME.block=r.data?"bloqueado":"sem_cadastro";try{const a0=await sb.rpc("my_access");ME.admin=!!(a0.data&&a0.data.admin)}catch{}return false}
  const a=await sb.rpc("my_access");
  if(!a.error&&a.data&&!a.data.ok){ME.block=a.data.reason;ME.name=a.data.name||"";ME.schedule=a.data.schedule;ME.storeName=a.data.store||"";return false}
  ME.role=r.data.role; ME.name=r.data.name||r.data.username||ME.email.split("@")[0]; ME.perms=Array.isArray(r.data.perms)?r.data.perms:PERM_OLD;
  ME.store_id=r.data.store_id||1; ME.store_slug=(a.data&&a.data.store_slug)||""; ME.admin=!!(a.data&&a.data.admin);
  try{const d=await sb.rpc("my_store_domain");if(!d.error&&d.data)ME.domain=d.data}catch{}   // domínio próprio (parte 25)
  return true;
}
const DOW=["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"];
function schedTxt(sc){if(!sc||!sc.start)return "Qualquer horário";const d=(sc.days||[0,1,2,3,4,5,6]).slice().sort();
  const days=d.length===7?"Todos os dias":d.length&&d.every((x,i)=>i===0||x===d[i-1]+1)&&d.length>2?DOW[d[0]]+" a "+DOW[d[d.length-1]]:d.map(x=>DOW[x]).join(", ");
  return days+", "+sc.start+" às "+sc.end}
async function setOpen(v){
  const r=await sb.rpc("set_store_open",{p_open:v});
  if(r.error&&/set_store_open|function/i.test(r.error.message)) return q(sb.from("store_settings").update({is_open:v}).eq("id",SID()));
  if(r.error) throw (toast(r.error.message),r.error);
}
let OFFLINE_BOOT=false;
function shellOffline(prof){
  OFFLINE_BOOT=true; OFF.set(false);
  Object.assign(ME,prof.me||{}); S=prof.s||{};
  shellUI();
}
async function shell(){
  let ok;
  try{ok=await loadMe()}catch(e){const pf=OFF.loadProfile();if(pf&&(OFF.isNetErr(e)||!(await OFF.check())))return shellOffline(pf);if(/expirada/.test(e.message||""))return loginView();throw e}
  if(!ok){root.innerHTML=`<div class="login"><div class="card grid" style="max-width:380px">${ME.block==="fora_horario"?`<h1>Fora do seu horário</h1><p>Oi, ${esc(ME.name)}! Seu horário de trabalho é <b>${esc(schedTxt(ME.schedule))}</b>. Você pode entrar até 30 minutos antes de começar.</p>`:ME.block==="loja_bloqueada"?`<h1>Loja bloqueada</h1><p>O sistema da loja <b>${esc(ME.storeName||"")}</b> está bloqueado no momento. Fale com o suporte do sistema pra regularizar.</p>`:ME.block==="bloqueado"?`<h1>Acesso bloqueado</h1><p>O seu acesso foi bloqueado pelo dono da loja.</p>`:`<h1>Acesso bloqueado</h1><p>O login <b>${esc(ME.email)}</b> ainda não foi liberado. Peça pro dono da loja liberar em <b>Equipe e acessos</b>.</p>`}${ME.admin?'<a class="btn o" href="/admin/">🏢 Painel do dono do sistema</a>':""}<button class="btn" id="lo">Sair</button></div></div>`;$("#lo").onclick=async()=>{await sb.auth.signOut();location.reload()};return}
  try{S=await q(sb.from("store_settings").select("*").eq("id",SID()).single())}catch(e){const pf=OFF.loadProfile();if(pf&&OFF.isNetErr(e))return shellOffline(pf);throw e}
  OFF.saveProfile({role:ME.role,name:ME.name,email:ME.email,id:ME.id,perms:ME.perms,store_id:ME.store_id,store_slug:ME.store_slug,domain:ME.domain},S);
  shellUI();
}
function shellUI(){
  root.innerHTML=`<div class="mobilebar"><button class="x" id="mb" aria-label="Menu">☰</button><b>${esc(S.name)}</b></div>
  <div class="shell"><aside class="side" id="side"><div class="brand"><div class="lg">${S.logo_url?`<img src="${esc(S.logo_url)}" alt="">`:"GB"}</div><div><b>${esc(S.name)}</b><small>${esc(ME.name)} · ${OWNER()?"Dono":"Funcionário"}</small></div></div>
    <button class="openbtn" id="ob"></button><button class="openbtn off" id="snd"></button><button class="openbtn off" id="wab"></button><nav class="menu" id="menu"></nav>
    <a class="btn o sm" href="${STORE_URL()}" target="_blank" rel="noopener" style="margin:14px 10px 0;display:flex">Ver cardápio ↗</a>${ME.admin?'<a class="btn o sm" href="/admin/" style="margin:8px 10px 0;display:flex">🏢 Lojas do sistema</a>':""}
    <button class="out" id="swu" style="margin-bottom:0">🔄 Trocar usuário</button><button class="out" id="lo">Sair</button></aside><main class="main" id="main"></main></div>`;
  $("#mb").onclick=()=>$("#side").classList.toggle("open");
  $("#side").onclick=e=>{if(e.target.id==="side")$("#side").classList.remove("open")};
  $("#lo").onclick=async()=>{
    if(OFF.isOff()){toast("Sem internet agora. Pra sair, espere a internet voltar (senão o caixa offline não abre).");return}
    const r=await sb.from("cash_sessions").select("id,user_id,operator").is("closed_at",null).limit(1);
    const mine=r.data&&r.data[0]&&(r.data[0].user_id?r.data[0].user_id===ME.id:r.data[0].operator===ME.name);
    if(mine&&!confirm("Seu caixa ainda está ABERTO. O certo é fechar o caixa antes de sair.\n\nSair mesmo assim?")){go("caixa");return}
    await sb.auth.signOut();location.reload()};
  $("#swu").onclick=()=>OFF.isOff()?toast("Sem internet: pra trocar de funcionário, feche o caixa e abra outro."):switchUser();
  if(window.PRN) PRN.cfg().user=ME.name;
  OFF.banner();
  if(OFFLINE_BOOT){   // aberto sem internet: só o caixa; quando a internet voltar, envia tudo e recarrega o painel completo
    $("#ob").hidden=true;$("#wab").hidden=true;$("#snd").hidden=true;
    $("#lo").onclick=()=>toast("Sem internet agora. Pra sair, espere a internet voltar.");
    $("#swu").onclick=()=>toast("Sem internet: o próximo funcionário abre o caixa dele em Caixa → Fechar caixa → Abrir outro caixa.");
    OFF.onChange(async v=>{if(!v)return;await OFF.sync();if(!window.__cxBusy&&!ov.innerHTML)location.reload();else toast("🟢 Internet voltou! Termine esta venda: depois o painel atualiza sozinho.")});
    menu(); go("caixa"); return;
  }
  lotsSoon();
  $("#ob").onclick=async()=>{S.is_open=!S.is_open;await setOpen(S.is_open);openBtn();toast(S.is_open?"Loja aberta":"Loja fechada")};
  $("#snd").onclick=e=>{e.stopPropagation();unlockAudio();soundDrawer()};
  $("#snd").oncontextmenu=e=>{e.preventDefault();soundOn=!soundOn;try{localStorage.setItem("gb_sound",soundOn?"on":"off")}catch{};soundBtn()};
  if(!OWNER()) setInterval(async()=>{const a=await sb.rpc("my_access");if(!a.error&&a.data&&!a.data.ok){ME.block=a.data.reason;ME.schedule=a.data.schedule;shell()}},300000);
  if(!canSee("pedidos")){$("#snd").hidden=true}
  $("#wab").onclick=()=>{refreshWa();toast(waOnline()?"✅ A extensão do WhatsApp está ligada: as mensagens vão sozinhas":"A extensão do WhatsApp não está aberta. Abra o WhatsApp Web com o painel da extensão no computador da loja.")};
  refreshWa(); setInterval(refreshWa,30000);
  openBtn(); soundBtn(); menu(); if(canSee("pedidos"))listenOrders(); go(location.hash.slice(1)||home());
}
function openBtn(){const b=$("#ob");b.className="openbtn"+(S.is_open?"":" off");b.innerHTML=`<i></i>${S.is_open?"Loja aberta · clique p/ fechar":"Loja fechada · clique p/ abrir"}`}
function menu(){
  $("#menu").innerHTML=MENU.map(([s,items])=>[s,items.filter(([k])=>canSee(k))]).filter(([,items])=>items.length).map(([s,items])=>`<div class="sec">${s}</div>`+items.map(([k,i,l])=>`<button data-p="${k}" aria-current="${page===k}"><span>${i}</span>${l}${k==="pedidos"&&newCount?`<span class="badge">${newCount}</span>`:""}${k==="validades"&&window.__lotsSoon?`<span class="badge" title="Vencendo em até 7 dias">${window.__lotsSoon}</span>`:""}</button>`).join("")).join("")+`<div class="sec">Ajuda</div><a href="/ajuda/" target="_blank" rel="noopener" style="display:flex;gap:10px;align-items:center;padding:9px 12px;border-radius:10px;text-decoration:none;color:inherit;font-weight:600"><span>🎓</span>Curso rápido (como usar)</a>`;
  $$("#menu [data-p]").forEach(b=>b.onclick=()=>{go(b.dataset.p);$("#side").classList.remove("open")});
}
const PAGES={};
PAGES.entregadores=m=>pageEntregadores(m);
PAGES.devolucoes=m=>pageDevolucoes(m);
PAGES.cozinha=(m,soft)=>pageCozinha(m,soft);
PAGES.mesas=m=>pageMesas(m);
PAGES.aovivo=m=>pageAoVivo(m);
PAGES.inventario=m=>pageInventario(m);
PAGES.validades=m=>pageValidades(m);
PAGES.chatbot=m=>pageChatbot(m);
PAGES.ia=m=>pageIA(m);
// leitor de código de barras (USB): no caixa, se nada estiver selecionado, os números vão direto pra busca
document.addEventListener("keydown",e=>{if(page!=="caixa"||ov.innerHTML)return;const t=document.activeElement;if(t&&/INPUT|TEXTAREA|SELECT/.test(t.tagName))return;
  const ps=$("#ps");if(ps&&/^[0-9]$/.test(e.key)){ps.focus();}});
function go(p){if(!PAGES[p]||!canSee(p))p=home();window.__cxBusy=false;
  if(OFF.isOff()&&p!=="caixa"){page=p;location.hash=p;menu();closeDr();$("#main").innerHTML=`<div class="top"><h1>Sem internet</h1></div><div class="card grid" style="max-width:520px"><b style="font-size:16px">🔴 A internet caiu</b><p class="muted" style="margin:0">Enquanto estiver sem internet, só o <b>Caixa</b> funciona (vender, sangria, abrir e fechar turno). Tudo fica guardado neste computador e vai pro sistema sozinho quando a internet voltar.</p><button class="btn" id="gocx">💰 Ir pro caixa</button></div>`;$("#gocx").onclick=()=>go("caixa");return}if(p!==page){const mm=$("#main");if(mm)mm._tab=null}page=p;location.hash=p;menu();closeDr();const m=$("#main");m.innerHTML='<div class="empty">Carregando…</div>';PAGES[p](m).catch(e=>{m.innerHTML=`<div class="empty">Não foi possível carregar. ${esc(e.message||"")}</div>`})}

window.addEventListener("vyntra-sync",()=>{if(page==="caixa"&&!window.__cxBusy&&!ov.innerHTML&&!OFFLINE_BOOT){const m=$("#main");if(m)PAGES.caixa(m).catch(()=>{})}});
/* ---------- avisos de pedido novo ---------- */
let audioCtx=null, soundOn=(()=>{try{return localStorage.getItem("gb_sound")!=="off"}catch{return true}})(), lastNew=null;
function unlockAudio(){if(!audioCtx){try{audioCtx=new (window.AudioContext||window.webkitAudioContext)()}catch{}}if(audioCtx&&audioCtx.state==="suspended")audioCtx.resume();soundBtn()}
document.addEventListener("click",unlockAudio);
/* ---------- sons de pedido novo (feitos no próprio navegador, não precisa baixar nada) ---------- */
const SOUNDS={campainha:"🛎️ Campainha (dim-dom)",sino:"🔔 Sino de balcão",celular:"📱 Toque de celular",caixa:"💰 Caixa registradora",alerta:"🚨 Alerta forte",bipe:"📟 Bipe (o antigo)"};
let soundType=(()=>{try{return localStorage.getItem("gb_sound_type")||"campainha"}catch{return "campainha"}})();
let soundVol=(()=>{try{return +(localStorage.getItem("gb_sound_vol")||"0.9")}catch{return 0.9}})();
function tone(f,t,dur,type="sine",vol=0.5,attack=0.01){const A=audioCtx,o=A.createOscillator(),g=A.createGain();o.type=type;o.frequency.value=f;o.connect(g);g.connect(A.destination);
  const s=A.currentTime+t,v=Math.max(0.0002,vol*soundVol);g.gain.setValueAtTime(0.0001,s);g.gain.exponentialRampToValueAtTime(v,s+attack);g.gain.exponentialRampToValueAtTime(0.0001,s+dur);o.start(s);o.stop(s+dur+0.05)}
function bell(f,t,dur,vol){[[1,1],[2.01,0.45],[3.02,0.25],[4.2,0.12]].forEach(([m,a])=>tone(f*m,t,dur*(1.1-m*0.12),"sine",vol*a,0.005))}
const PLAY={
  campainha:()=>{bell(659,0,1.4,0.55);bell(523,0.45,1.8,0.55)},
  sino:()=>{bell(1318,0,1.2,0.4);bell(1318,0.25,1.4,0.4)},
  celular:()=>{for(let r=0;r<2;r++)for(let i=0;i<10;i++){const t=r*1.1+i*0.08;tone(i%2?1320:1046,t,0.07,"triangle",0.35,0.004)}},
  caixa:()=>{for(let i=0;i<6;i++)tone(300+Math.random()*900,i*0.025,0.05,"square",0.12,0.002);bell(2093,0.18,1.0,0.35);bell(2637,0.26,1.2,0.3)},
  alerta:()=>{for(let i=0;i<4;i++){tone(988,i*0.36,0.16,"sawtooth",0.28);tone(740,i*0.36+0.18,0.16,"sawtooth",0.28)}},
  bipe:()=>{[[0,880],[0.18,1175],[0.36,880],[0.54,1175],[0.9,880],[1.08,1175]].forEach(([t,f])=>tone(f,t,0.16,"square",0.35,0.02))}
};
function beep(kind,force){
  if((!soundOn&&!force)||!audioCtx||audioCtx.state!=="running")return;
  try{(PLAY[kind||soundType]||PLAY.campainha)()}catch{}
}
function soundDrawer(){
  unlockAudio();
  drawer("🔔 Som de pedido novo",`<p class="muted" style="margin-top:0">O som <b>toca sem parar</b> (a cada 4 segundos) enquanto tiver pedido <b>novo</b> esperando. Para quando você <b>aceita</b> o pedido.</p>
    <div class="grid" style="gap:8px">${Object.entries(SOUNDS).map(([k,l])=>`<div class="row" style="flex-wrap:nowrap;gap:8px"><button class="btn ${k===soundType?"":"o"}" data-st="${k}" style="flex:1;justify-content:flex-start">${k===soundType?"✅ ":""}${l}</button><button class="btn o" data-pl="${k}" title="Ouvir">▶ Ouvir</button></div>`).join("")}</div>
    <label class="fld" style="margin-top:12px"><span>Volume</span><input type="range" id="vol" min="0.2" max="1" step="0.1" value="${soundVol}"></label>
    <button class="btn ${soundOn?"r":""}" id="sonf" style="margin-top:8px">${soundOn?"🔕 Desligar o som":"🔔 Ligar o som"}</button>`);
  $$("[data-pl]",ov).forEach(b=>b.onclick=()=>beep(b.dataset.pl,true));
  $$("[data-st]",ov).forEach(b=>b.onclick=()=>{soundType=b.dataset.st;try{localStorage.setItem("gb_sound_type",soundType)}catch{};beep(soundType,true);soundDrawer();toast("Som escolhido: "+SOUNDS[soundType])});
  $("#vol",ov).oninput=e=>{soundVol=+e.target.value;try{localStorage.setItem("gb_sound_vol",soundVol)}catch{}};
  $("#vol",ov).onchange=()=>beep(soundType,true);
  $("#sonf",ov).onclick=()=>{soundOn=!soundOn;try{localStorage.setItem("gb_sound",soundOn?"on":"off")}catch{};soundBtn();soundDrawer()};
}
function soundBtn(){const b=$("#snd");if(!b)return;const ready=audioCtx&&audioCtx.state==="running";
  b.className="openbtn"+(soundOn&&ready?"":" off");b.innerHTML=`<i></i>${!soundOn?"🔕 Som desligado · clique p/ ligar":ready?"🔔 Som ligado · clique p/ escolher":"🔔 Clique aqui p/ ativar o som"}`}
async function countNew(){
  const {count,error}=await sb.from("orders").select("id",{count:"exact",head:true}).eq("status","novo"); if(error) return;
  const n=count||0;
  if(lastNew!==null&&n>lastNew){beep();toast("🔔 Pedido novo chegou!");if(page==="pedidos"&&!ov.innerHTML)PAGES.pedidos($("#main"),true)}
  if(window.PRN) PRN.tick(sb,S,addrOf);
  lastNew=n; newCount=n; menu(); document.title=(newCount?`(${newCount}) 🔔 `:"")+S.name+" · VYNTRA";
}
function listenOrders(){
  countNew();
  sb.channel("orders").on("postgres_changes",{event:"*",schema:"public",table:"orders"},()=>{
    countNew(); if(page==="pedidos"&&!ov.innerHTML) PAGES.pedidos($("#main"),true); if(page==="cozinha"&&!ov.innerHTML) PAGES.cozinha($("#main"),true);
  }).subscribe();
  setInterval(countNew,15000);                                   // confere a cada 15 s, mesmo sem conexão ao vivo
  setInterval(()=>{if(newCount>0)beep()},4000);                  // toca sem parar enquanto tiver pedido sem aceitar
  setInterval(()=>{if(page==="pedidos"&&!ov.innerHTML)PAGES.pedidos($("#main"),true)},60000);
}

/* ================= PEDIDOS ================= */
PAGES.pedidos=async(m,soft)=>{
  const since=startOfDay(1).toISOString();
  const rows=await q(sb.from("orders").select("*").or(`status.in.(novo,em_preparo,saiu_entrega,pronto),created_at.gte.${since}`).order("created_at",{ascending:false}).limit(300));
  const today=rows.filter(o=>new Date(o.created_at)>=startOfDay()&&o.status!=="cancelado");
  const cols=[["novo","Novos"],["em_preparo","Em preparo"],["saida","Saiu / Pronto"],["concluido","Concluídos hoje"]];
  const inCol=(o,c)=>c==="saida"?["saiu_entrega","pronto"].includes(o.status):c==="concluido"?o.status==="concluido"&&new Date(o.created_at)>=startOfDay():o.status===c;
  m.innerHTML=`<div class="top"><h1>Pedidos</h1><div class="row"><button class="btn o" id="prnb">${PRN.badge()}</button><button class="btn" id="np">➕ Novo pedido</button></div></div>
    <div class="stats"><div class="stat"><small>Pedidos hoje</small><b>${today.length}</b></div><div class="stat"><small>Vendido hoje</small><b>${brl(today.reduce((s,o)=>s+ +o.total,0))}</b></div>
    <div class="stat"><small>Ticket médio</small><b>${brl(today.length?today.reduce((s,o)=>s+ +o.total,0)/today.length:0)}</b></div><div class="stat"><small>Aguardando aceitar</small><b style="color:${newCount?"var(--y)":"inherit"}">${rows.filter(o=>o.status==="novo").length}</b></div></div>
    ${audioCtx&&audioCtx.state==="running"?"":`<p class="alert" style="margin:0 0 12px">🔔 O navegador só libera o som depois de um clique. <b>Clique em qualquer lugar desta tela</b> (ou no botão "Ativar o som" do menu) toda vez que abrir o painel.</p>`}
    <div class="board">${cols.map(([c,l])=>{const list=rows.filter(o=>inCol(o,c));return `<div class="col"><h3><span>${l}</span><span class="muted">${list.length}</span></h3>${list.map(o=>`<button class="oc ${o.status==="novo"?"new":""}" data-o="${o.id}"><div class="h"><span>#${o.number} · ${esc(o.customer_name||"Balcão")}${seqTag(o)?` <small style="color:var(--y);font-weight:700">${seqTag(o)}</small>`:""}</span><span class="price">${brl(o.total)}</span></div><div class="m">${o.type==="delivery"?"🛵 "+esc(o.neighborhood||""):o.type==="retirada"?"🏪 Retirada":"🧾 Balcão"} · ${esc(o.payment_method||"")} · há ${ago(o.created_at)}${o.courier_id?" · 🏍️":""}</div></button>`).join("")||'<p class="muted" style="margin:6px">Nenhum</p>'}</div>`}).join("")}</div>`;
  $("#np").onclick=()=>go("novo");
  $$("[data-o]",m).forEach(b=>b.onclick=()=>orderDrawer(+b.dataset.o));
};
/* ---------- tirar / incluir item num pedido que já chegou ----------
   Ex.: a Coca 2 L acabou → tira só ela. Cliente lembrou de mais uma cerveja → inclui.
   O banco devolve/baixa o estoque e recalcula o total. */
async function editOrderItems(o,items){
  const prods=await q(sb.from("products").select("id,name,price,promo_price,price_tiers,status").neq("status","inativo").order("name"));
  const rem=items.map(i=>({...i,n:0})), add=[];
  const unit=p=>{let u=o.type==="balcao"?+p.price:+(p.promo_price??p.price);return u};
  const fmt=n=>String(+n).replace(".",",");
  const dr=drawer(`✏️ Itens do pedido #${o.number}`,`
    <b>Tirar do pedido</b><div class="muted" style="font-size:12.5px;margin-top:-4px">Toque no − pra tirar (ex.: produto que acabou). O estoque volta sozinho.</div>
    <div class="grid" style="gap:6px">${rem.map((i,k)=>`<div class="line"><div style="min-width:0"><b>${fmt(i.qty)}x ${esc(i.name)}</b><div class="muted" style="font-size:12px">${brl(i.unit_price)} cada</div></div>
      <div class="row" style="flex-wrap:nowrap"><button class="icb" data-rp="${k}">−</button><b id="rq${k}" style="min-width:56px;text-align:center">—</b><button class="icb" data-rm="${k}">+</button><button class="btn o sm" data-ra="${k}">Tirar tudo</button></div></div>`).join("")}</div>
    <b style="margin-top:8px">Incluir no pedido</b>
    <input class="in" id="ps" placeholder="🔎 Buscar produto (ex.: heineken, gelo, coca)" autocomplete="off">
    <div id="pl" class="grid" style="gap:4px;max-height:210px;overflow:auto"></div>
    <div id="al" class="grid" style="gap:6px"></div>
    <label class="fld"><span>Motivo de tirar (opcional, sai na nota)</span><input class="in" id="rr" placeholder="Ex.: acabou, cliente desistiu"></label>
    <div class="line big"><span>Novo total</span><span class="price" id="nt">${brl(o.total)}</span></div>
    <p class="muted" style="margin:0;font-size:12.5px">A taxa de entrega não muda. Produto com complemento (sabor, adicional) entra só com o preço base.</p><p class="err" id="e" hidden></p>`,
    `<button class="btn o" id="cb">Voltar</button><button class="btn" id="sv">Salvar itens</button>`);
  const newTotal=()=>{const d=rem.reduce((s,i)=>s+ +i.unit_price*i.n,0), a=add.reduce((s,x)=>s+unit(x.p)*x.n,0);
    const sub=+o.subtotal-d+a, disc=Math.min(+o.discount||0,sub+(+o.delivery_fee||0));return Math.round((sub+(+o.delivery_fee||0)+(+o.service_fee||0)-disc)*100)/100};
  const upd=()=>{rem.forEach((i,k)=>{$("#rq"+k,dr).innerHTML=i.n?`<span style="color:var(--red)">−${fmt(i.n)}</span>`:"—"});
    $("#al",dr).innerHTML=add.map((x,k)=>`<div class="line"><div style="min-width:0"><b style="color:var(--green)">+ ${esc(x.p.name)}</b><div class="muted" style="font-size:12px">${brl(unit(x.p))} cada</div></div>
      <div class="row" style="flex-wrap:nowrap"><button class="icb" data-am="${k}">−</button><b style="min-width:22px;text-align:center">${x.n}</b><button class="icb" data-ap="${k}">+</button></div></div>`).join("");
    $$("[data-ap]",dr).forEach(b=>b.onclick=()=>{add[+b.dataset.ap].n++;upd()});
    $$("[data-am]",dr).forEach(b=>b.onclick=()=>{const x=add[+b.dataset.am];x.n--;if(x.n<=0)add.splice(add.indexOf(x),1);upd()});
    $("#nt",dr).textContent=brl(newTotal())};
  $$("[data-rp]",dr).forEach(b=>b.onclick=()=>{const i=rem[+b.dataset.rp];if(i.n<+i.qty)i.n++;upd()});
  $$("[data-rm]",dr).forEach(b=>b.onclick=()=>{const i=rem[+b.dataset.rm];if(i.n>0)i.n--;upd()});
  $$("[data-ra]",dr).forEach(b=>b.onclick=()=>{const i=rem[+b.dataset.ra];i.n=+i.qty;upd()});
  const norm=t=>String(t||"").normalize("NFD").replace(/[̀-ͯ]/g,"").toLowerCase();
  $("#ps",dr).oninput=e=>{const t=norm(e.target.value).trim();
    $("#pl",dr).innerHTML=!t?"":prods.filter(p=>t.split(/\s+/).every(w=>norm(p.name).includes(w))).slice(0,12).map(p=>`<button class="line" data-pa="${p.id}" style="text-align:left;cursor:pointer"><span>${esc(p.name)}${p.status!=="ativo"?' <span class="muted">(em falta)</span>':""}</span><b>${brl(unit(p))}</b></button>`).join("")||'<p class="muted" style="margin:0">Nada encontrado.</p>';
    $$("[data-pa]",dr).forEach(b=>b.onclick=()=>{const p=prods.find(x=>x.id===+b.dataset.pa);const x=add.find(y=>y.p===p);x?x.n++:add.push({p,n:1});$("#ps",dr).value="";$("#pl",dr).innerHTML="";upd()})};
  $("#cb",dr).onclick=()=>orderDrawer(o.id);
  $("#sv",dr).onclick=async e=>{const R=rem.filter(i=>i.n>0), A=add.filter(x=>x.n>0);
    const err=t=>{$("#e",dr).hidden=false;$("#e",dr).textContent=t};
    if(!R.length&&!A.length) return err("Tire ou inclua pelo menos um item.");
    if(!A.length&&R.every(i=>i.n>=+i.qty)&&R.length===rem.length) return err("Pra tirar todos os itens, cancele o pedido.");
    e.target.disabled=true;e.target.textContent="Salvando…";
    let r;
    if(A.length){r=await sb.rpc("add_order_items",{p:{order_id:o.id,items:A.map(x=>({product_id:x.p.id,qty:x.n}))}});
      if(r.error){e.target.disabled=false;e.target.textContent="Salvar itens";return err(/add_order_items/.test(r.error.message)?"Falta ativar essa função no banco (parte 31).":r.error.message)}}
    if(R.length){r=await sb.rpc("remove_order_items",{p:{order_id:o.id,reason:$("#rr",dr).value.trim(),items:R.map(i=>({order_item_id:i.id,qty:i.n}))}});
      if(r.error){e.target.disabled=false;e.target.textContent="Salvar itens";return err(/remove_order_items/.test(r.error.message)?"Falta ativar essa função no banco (parte 31).":r.error.message)}}
    const tot=+r.data.total, parts=[];
    if(R.length) parts.push("tiramos "+R.map(i=>fmt(i.n)+"x "+i.name).join(", ")+($("#rr",dr).value.trim()?" ("+$("#rr",dr).value.trim()+")":""));
    if(A.length) parts.push("incluímos "+A.map(x=>x.n+"x "+x.p.name).join(", "));
    const msg=`Oi${o.customer_name?", "+String(o.customer_name).trim().split(/\s+/)[0]:""}! Seu pedido #${o.number} foi atualizado: ${parts.join(" e ")}.\nNovo total: *${brl(tot)}*`;
    toast("✅ Pedido atualizado");if(page==="pedidos")PAGES.pedidos($("#main"));
    const wa=o.customer_phone&&digits(o.customer_phone).length>=10?waURL(o.customer_phone,msg):"";
    const d2=drawer(`✅ Pedido #${o.number} atualizado`,`<p style="font-size:16px;margin-top:0">Novo total: <b class="price">${brl(tot)}</b></p>
      ${o.change_for?`<p>💵 Cliente paga com ${brl(o.change_for)} → <b style="color:var(--green)">levar ${brl(Math.max(0,o.change_for-tot))} de troco</b></p>`:""}
      ${wa?`<p class="muted" style="margin:0 0 4px">Mensagem pro cliente:</p><div style="white-space:pre-wrap;padding:10px;border-radius:10px;background:rgba(61,220,132,.10)">${esc(msg)}</div>`:""}`,
      `<button class="btn o" id="ok2">Ver pedido</button>${wa?`<a class="btn" href="${wa}" target="_blank" rel="noopener" id="w2">📲 Avisar o cliente</a>`:""}`);
    $("#ok2",d2).onclick=()=>orderDrawer(o.id);
  };
  upd();
}
/* ---------- corrigir o endereço de um pedido (cliente digitou/marcou errado) ----------
   Muda o endereço e o ponto no mapa do pedido. A tela do entregador pega a rota nova sozinha. */
function editOrderAddr(o){
  let pos=o.lat!=null&&o.lng!=null?{lat:+o.lat,lng:+o.lng}:null;
  const F=[{k:"street",l:"Rua"},{k:"street_number",l:"Número"},{k:"neighborhood",l:"Bairro"},{k:"complement",l:"Complemento"},{k:"reference",l:"Ponto de referência"}];
  const dr=drawer(`✏️ Endereço do pedido #${o.number}`,`${formHTML(F,o)}
    <label class="fld"><span>Ou cole aqui a localização que o cliente mandou no WhatsApp (link do Maps ou números)</span><input class="in" id="ll" placeholder="Ex.: https://maps.google.com/?q=-3.7319,-38.5267"></label>
    <div class="row"><button class="btn o sm" id="fx">🔎 Achar no mapa pelo endereço</button></div>
    <p class="muted" id="lm" style="margin:0">${pos?`Ponto atual: <a target="_blank" rel="noopener" href="https://maps.google.com/?q=${pos.lat},${pos.lng}">conferir no mapa ↗</a>`:"Este pedido ainda não tem ponto no mapa."}</p>
    ${o.customer_id?'<label class="chk"><input type="checkbox" id="sc" checked> Salvar também no cadastro do cliente (pros próximos pedidos)</label>':""}
    <p class="muted" style="margin:0;font-size:12.5px">A taxa de entrega do pedido não muda. Se o pedido já está com o entregador, a rota nova aparece no celular dele em uns 20 segundos.</p><p class="err" id="e" hidden></p>`,
    `<button class="btn o" id="cb">Voltar</button><button class="btn" id="sv">Salvar endereço</button>`);
  const show=(t)=>{$("#lm",dr).innerHTML=`${t} <a target="_blank" rel="noopener" href="https://maps.google.com/?q=${pos.lat},${pos.lng}">conferir no mapa ↗</a>`};
  const fromLink=v=>{const m=String(v).match(/(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})/);return m?{lat:+m[1],lng:+m[2]}:null};
  $("#ll",dr).oninput=e=>{const p=fromLink(e.target.value);if(p){pos=p;show("📍 Localização do link pega.")}else if(e.target.value.trim())$("#lm",dr).textContent=/goo\.gl|maps\.app/i.test(e.target.value)?"Esse link curto não dá pra ler aqui. Abra o link, e na barra de endereço copie o link comprido (com os números), ou peça pro cliente mandar o endereço escrito.":"Não achei a localização nesse texto."};
  const geocode=async()=>{const v=readForm(F,dr);const near=S.store_lat!=null?`&viewbox=${+S.store_lng-0.4},${+S.store_lat+0.4},${+S.store_lng+0.4},${+S.store_lat-0.4}&bounded=1`:"";
    const tries=[[v.street,v.street_number,v.neighborhood],[v.street,v.neighborhood],[v.street,v.street_number],[v.neighborhood]].map(a=>a.filter(Boolean).join(", ")).filter(Boolean);
    for(const t of tries){try{const r=await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br${near}&q=${encodeURIComponent(t)}`);const j=await r.json();if(j[0])return{lat:+j[0].lat,lng:+j[0].lon,exact:t===tries[0]}}catch{}}
    return null};
  $("#fx",dr).onclick=async()=>{$("#lm",dr).textContent="Buscando…";const p=await geocode();if(!p){$("#lm",dr).textContent="Não achei no mapa. Confira a rua ou cole a localização do cliente.";return}pos=p;show(p.exact?"📍 Achei pelo endereço.":"📍 Achei só aproximado (rua ou bairro) — confira.")};
  $("#cb",dr).onclick=()=>orderDrawer(o.id);
  $("#sv",dr).onclick=async()=>{const v=readForm(F,dr);if(!v.street){$("#e",dr).hidden=false;$("#e",dr).textContent="Informe a rua.";return}
    $("#sv",dr).disabled=true;
    const changed=["street","street_number","neighborhood"].some(k=>(v[k]||"")!==(o[k]||""));
    if(changed&&!fromLink($("#ll",dr).value)){const p=await geocode();if(p)pos=p}
    const up={...v,address:[v.street,v.street_number].filter(Boolean).join(", ")};if(pos){up.lat=pos.lat;up.lng=pos.lng}
    const r=await sb.from("orders").update(up).eq("id",o.id);
    if(r.error){$("#sv",dr).disabled=false;$("#e",dr).hidden=false;$("#e",dr).textContent="Não salvou: "+r.error.message;return}
    if(o.customer_id&&$("#sc",dr)&&$("#sc",dr).checked) await sb.from("customers").update({...v,address:up.address}).eq("id",o.customer_id);
    toast("📍 Endereço do pedido corrigido");if(page==="pedidos")PAGES.pedidos($("#main"));orderDrawer(o.id)};
}
const WA_LABEL={em_preparo:"Pedido aceito / em preparo",saiu_entrega:"Saiu para entrega",pronto:"Pronto para retirada",concluido:"Concluído (agradecimento + avaliação)"};
const WA_DEFAULT={em_preparo:"Olá, {nome}! 😃 Recebemos seu pedido *#{numero}* no {loja} e já estamos preparando. 🍻\nTotal: {total}",saiu_entrega:"🛵 {nome}, seu pedido *#{numero}* saiu para entrega! Já já chega aí. 🍻",pronto:"✅ {nome}, seu pedido *#{numero}* está pronto pra retirada aqui no {loja}!",concluido:"Obrigado pela preferência, {nome}! 🙏💛\nEsperamos te encontrar em breve.\nO {loja} agradece! 🍻\n\n⭐ Avalie seu pedido, leva 10 segundos:\n{link_avaliacao}"};
const notifyOn=()=>{try{return localStorage.getItem("gb_notify")!=="off"}catch{return true}};
function waText(o,status){
  const tpl=((S.wa_templates||{})[status])||WA_DEFAULT[status]; if(!tpl) return null;
  const first=String(o.customer_name||"").trim().split(/\s+/)[0]||"";
  return tpl.replace(/\{nome\}/g,first).replace(/\{numero\}/g,o.number).replace(/\{loja\}/g,S.name).replace(/\{total\}/g,brl(o.total))
    .replace(/\{link_pedido\}/g,`${STORE_URL()}${STORE_URL().endsWith("/")?"":"/"}?pedido=${o.id}&tel=${digits(o.customer_phone)}`)
    .replace(/\{link_avaliacao\}/g,`${STORE_URL()}${STORE_URL().endsWith("/")?"":"/"}?avaliar=${o.id}&tel=${digits(o.customer_phone)}`);
}
function waLink(o,status){const txt=waText(o,status), ph=digits(o.customer_phone); if(!txt||ph.length<10) return null; return waURL(ph,txt)}
// coloca a mensagem na fila: a extensão do WhatsApp envia sozinha (sem abrir o WhatsApp aqui)
async function waQueue(phone,text,kind,order_id){
  if(digits(phone).length<10||!text) return false;
  const r=await sb.from("wa_outbox").insert({phone:digits(phone),text,kind:kind||null,order_id:order_id||null});
  return !r.error;
}
const waAuto=()=>Object.assign({enabled:true,types:["delivery","retirada"],statuses:["em_preparo","saiu_entrega","pronto","concluido"]},S.wa_auto||{});
// a extensão do WhatsApp deu sinal de vida nos últimos 2 minutos?
const waOnline=()=>!!(S.wa_seen_at&&Date.now()-new Date(S.wa_seen_at).getTime()<120000);
async function refreshWa(){const r=await sb.from("store_settings").select("wa_seen_at,wa_auto").eq("id",SID()).single();if(!r.error){S.wa_seen_at=r.data.wa_seen_at;S.wa_auto=r.data.wa_auto}waBadge()}
function waBadge(){const b=$("#wab");if(!b)return;const on=waOnline()&&waAuto().enabled;b.className="openbtn"+(on?"":" off");
  b.innerHTML=`<i></i>${on?"📲 WhatsApp automático ligado":"📲 WhatsApp automático desligado"}`;b.title=on?"A extensão está aberta: os avisos vão sozinhos pro cliente":"A extensão do WhatsApp não está aberta em nenhum computador: o painel abre o WhatsApp pra você enviar"}
function waURL(phone,txt){const ph=digits(phone).replace(/^55(?=\d{10,11}$)/,"");return `https://api.whatsapp.com/send?phone=55${ph}${txt?"&text="+encodeURIComponent(txt):""}`}
const NEXT={novo:["em_preparo","✅ Aceitar pedido"],em_preparo:[null,""],saiu_entrega:["concluido","✔️ Entregue / concluir"],pronto:["concluido","✔️ Retirado / concluir"]};
async function orderDrawer(id){
  const o=await q(sb.from("orders").select("*,order_items(*)").eq("id",id).single());
  if(o.courier_id) await couriers();
  const items=o.order_items.sort((a,b)=>a.id-b.id);
  const change=o.change_for?o.change_for-o.total:0;
  const addr=o.type==="delivery"?`${o.street||o.address||""}${o.street_number?", "+o.street_number:""}`:"";
  const maps=o.lat!=null&&o.lng!=null?`https://maps.google.com/?q=${o.lat},${o.lng}`:addr?`https://maps.google.com/?q=${encodeURIComponent(addr+", "+(o.neighborhood||""))}`:"";
  let next=NEXT[o.status]; if(o.status==="em_preparo") next=o.type==="delivery"?["saiu_entrega","🛵 Saiu para entrega"]:["pronto","🏪 Pronto p/ retirada"];
  if(o.status==="em_preparo"&&o.type==="balcao") next=["concluido","✔️ Concluir"];
  const wa=o.customer_phone&&digits(o.customer_phone).length>=10?waURL(o.customer_phone):"";
  await refreshWa();
  const AUTO=!!(waOnline()&&waAuto().enabled&&waAuto().types.includes(o.type));
  const nextWa=next&&next[0]&&notifyOn()&&!AUTO?waLink(o,next[0]):null, curWa=waLink(o,o.status);
  const dr=drawer(`Pedido #${o.number} ${pill(o.status)}`,`
    ${o.courier_id?`<div class="alert" style="margin:0">🏍️ Entregador <b>${esc(((COURIERS||[]).find(c=>c.id===o.courier_id)||{}).name||"…")}</b><br><span style="font-size:12.5px">${[o.assigned_at&&"📦 recebeu "+hm(o.assigned_at),o.dispatched_at?"🛵 saída "+hm(o.dispatched_at):o.status!=="saiu_entrega"&&o.status!=="concluido"&&o.status!=="cancelado"?"⏳ aguardando ele dar SAÍDA":null,o.arrived_at&&"📍 chegou no cliente "+hm(o.arrived_at),o.delivered_at&&"✔ entregue "+hm(o.delivered_at)].filter(Boolean).join(" · ")}</span></div>`:""}
    <div class="muted">${dt(o.created_at)} · ${o.type==="delivery"?"🛵 Entrega"+(o.distance_km!=null?" · "+String(o.distance_km).replace(".",",")+" km":""):o.type==="retirada"?"🏪 Retirada":"🧾 Balcão"}</div>
    ${AUTO?'<div class="muted" style="font-size:12.5px">📲 Aviso automático ligado: a extensão do WhatsApp avisa o cliente sozinha quando o status muda.</div>':o.customer_phone&&o.type!=="balcao"?`<label class="chk"><input type="checkbox" id="nt" ${notifyOn()?"checked":""}> Avisar o cliente no WhatsApp quando eu mudar o status</label>`:""}
    ${noticeLog(o)}
    ${curWa?(AUTO?`<button class="btn o sm" id="rw" style="justify-self:start">📲 Enviar aviso de "${STATUS[o.status]}" de novo</button>`:`<a class="btn o sm" href="${curWa}" target="_blank" rel="noopener" style="justify-self:start">📲 Enviar aviso de "${STATUS[o.status]}" de novo</a>`):""}
    <div class="card"><b>👤 ${esc(o.customer_name||"Cliente balcão")}</b>${seqTag(o)?` <span style="color:var(--y);font-weight:700">· ${seqTag(o)} do cliente</span>`:""}${o.customer_phone?`<div class="muted">${esc(o.customer_phone)}</div>`:""}
      ${o.type==="delivery"?`<div style="margin-top:8px"><b>📍 ${esc(addr)}</b><div class="muted">${esc(o.neighborhood||"")}${o.complement?" · "+esc(o.complement):""}${o.cep?" · CEP "+esc(o.cep):""}</div>${o.reference?`<div>Ref.: ${esc(o.reference)}</div>`:""}<div class="row" style="margin-top:6px"><a href="${maps}" target="_blank" rel="noopener">Abrir no mapa ↗</a>${o.status!=="cancelado"&&o.status!=="concluido"?'<button class="btn o sm" id="ea">✏️ Editar endereço</button>':""}</div></div>`:""}</div>
    <div class="card">${items.map(i=>`<div class="line"><div><b>${i.qty}x</b> ${esc(i.name)}${(i.options||[]).length?`<div class="muted">${i.options.map(x=>esc(kdsOpt(x))).join(", ")}</div>`:""}${i.notes?`<div class="muted">Obs.: ${esc(i.notes)}</div>`:""}</div><b>${brl(i.total)}</b></div>`).join("")}
      <div class="line"><span class="muted">Subtotal</span><span>${brl(o.subtotal)}</span></div>
      ${o.type==="delivery"?`<div class="line"><span class="muted">Taxa de entrega</span><span>${brl(o.delivery_fee)}</span></div>`:""}
      ${+o.discount?`<div class="line"><span class="muted">Desconto ${esc(o.coupon_code||"")}</span><span>- ${brl(o.discount)}</span></div>`:""}
      ${+o.service_fee?`<div class="line"><span class="muted">Serviço (garçom)</span><span>${brl(o.service_fee)}</span></div>`:""}
      <div class="line big"><span>Total</span><span class="price">${brl(o.total)}</span></div>
      ${o.status!=="cancelado"&&o.status!=="concluido"&&can("pedidos")?'<button class="btn o sm" id="ei" style="justify-self:start;margin-top:6px">✏️ Tirar ou incluir item</button>':""}</div>
    <div class="card"><b>💳 ${esc(o.payment_method||"")}</b>${o.change_for?`<div>Cliente paga com <b>${brl(o.change_for)}</b> → <b style="color:var(--green)">levar ${brl(change)} de troco</b></div>`:(/dinheiro/i.test(o.payment_method||"")?'<div class="muted">Não precisa de troco</div>':"")}</div>
    ${o.notes?`<div class="card">📝 ${esc(o.notes)}</div>`:""}
    ${o.status!=="cancelado"&&o.status!=="concluido"?`<label class="fld"><span>Mudar status</span><select class="in" id="st">${Object.entries(STATUS).filter(([k])=>k!=="cancelado"||can("cancelar")).map(([k,l])=>`<option value="${k}" ${k===o.status?"selected":""}>${l}</option>`).join("")}</select></label>`:""}`,
    `${o.type==="delivery"&&o.status!=="cancelado"&&o.status!=="concluido"&&can("entregas")?`<button class="btn o" id="dv">🏍️ ${o.courier_id?"Trocar entregador":"Mandar pro entregador"}</button>`:""}${wa?`<a class="btn o" href="${wa}" target="_blank" rel="noopener">WhatsApp do cliente</a>`:""}<button class="btn o" id="pr">🖨️ Imprimir</button>
     ${o.status!=="cancelado"&&o.status!=="concluido"&&can("cancelar")?`<button class="btn r" id="cc">Cancelar</button>`:""}${next&&next[0]?(nextWa?`<a class="btn" id="nx" href="${nextWa}" target="_blank" rel="noopener">${next[1]} + 📲</a>`:`<button class="btn" id="nx">${next[1]}</button>`):""}`);
  const setSt=async(s,reopen)=>{const u={status:s};if(s==="saiu_entrega"&&!o.dispatched_at)u.dispatched_at=new Date().toISOString();await q(sb.from("orders").update(u).eq("id",o.id));toast(STATUS[s]);countNew();if(page==="pedidos")PAGES.pedidos($("#main"));
    if(reopen&&!AUTO&&notifyOn()&&waLink({...o,status:s},s)) orderDrawer(o.id); else closeDr()};
  if($("#nt",dr)) $("#nt",dr).onchange=e=>{try{localStorage.setItem("gb_notify",e.target.checked?"on":"off")}catch{};orderDrawer(o.id)};
  if($("#nx",dr)) $("#nx",dr).onclick=()=>setSt(next[0]);
  if($("#st",dr)) $("#st",dr).onchange=e=>setSt(e.target.value,true);
  if($("#cc",dr)) $("#cc",dr).onclick=e=>{if(e.target.dataset.sure){setSt("cancelado")}else{e.target.dataset.sure=1;e.target.textContent="Confirmar cancelamento"}};
  $("#pr",dr).onclick=()=>printOrder(o,items,addr,change);
  if($("#ea",dr)) $("#ea",dr).onclick=()=>editOrderAddr(o);
  if($("#ei",dr)) $("#ei",dr).onclick=()=>editOrderItems(o,items);
  if($("#dv",dr)) $("#dv",dr).onclick=()=>courierDrawer(o,items);
  if($("#rw",dr)) $("#rw",dr).onclick=async e=>{e.target.disabled=true;const ok=await waQueue(o.customer_phone,waText(o,o.status),"reenvio",o.id);
    if(ok)toast("📲 Na fila: a extensão do WhatsApp envia em instantes");else{toast("Rode a parte 16 do banco pra enviar sem abrir o WhatsApp");window.open(curWa,"_blank")}};
}
const addrOf=o=>o.type==="delivery"?`${o.street||o.address||""}${o.street_number?", "+o.street_number:""}`:"";
function openPrinter(){
  drawer("🖨️ Impressora deste aparelho",PRN.panelHTML());
  PRN.wire(ov,S,toast);
}
function printOrder(o,items,addr,change){
  if(window.PRN&&PRN.direct()){
    PRN.printOrder(o,items,addr,change,S).then(()=>toast("🧾 Cupom impresso")).catch(e=>{toast("Impressora: "+(e.message||e)+" · abrindo a janela de impressão");htmlOrder(o,items,addr,change)});
    return;
  }
  htmlOrder(o,items,addr,change);
}
function receiptHead(){const c=window.PRN?PRN.cfg():{};const lines=String(c.header||"").split("\n").map(x=>x.trim()).filter(Boolean);
  if(!lines.length){if(S.address)lines.push(S.address);if(S.whatsapp)lines.push("FONE: "+S.whatsapp)}return lines}
function htmlOrder(o,items,addr,change){
  const T={delivery:"ENTREGA",retirada:"RETIRADA",balcao:"BALCÃO"}, wide=!(window.PRN&&PRN.cfg().cols==32);
  const pays=Array.isArray(o.payments)&&o.payments.length?o.payments:[{method:o.payment_method||"—",amount:+o.total}];
  const r=(l,v,b)=>`<div class="rl${b?" b":""}"><span>${l}</span><span>${v}</span></div>`;
  $("#print").innerHTML=`<div class="rc ${wide?"w80":"w58"}">
    <div class="rh">${S.logo_url?`<img src="${esc(S.logo_url)}" alt="">`:""}<div><b>${esc(S.name)}</b>${receiptHead().map(x=>`<div>${esc(x)}</div>`).join("")}</div></div><hr>
    <div class="rl b"><span>${o.type==="balcao"?"RECIBO":"PEDIDO"}: ${o.number}</span><span>${new Date(o.created_at).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"})}</span></div>
    <div>${o.type==="balcao"?"":"<b>"+T[o.type]+"</b> · "}${esc(o.customer_name||"CONSUMIDOR NÃO IDENTIFICADO").toUpperCase()}</div>
    ${seqTag(o)?`<div><b>${o.customer_seq==1?"1º PEDIDO DO CLIENTE (NOVO)":o.customer_seq+"º PEDIDO DO CLIENTE"}</b></div>`:""}
    ${o.customer_phone?`<div>FONE: ${esc(o.customer_phone)}</div>`:""}
    ${o.type==="delivery"?`<div><b>${esc(addr)}</b></div>${o.neighborhood?`<div>BAIRRO: ${esc(o.neighborhood)}</div>`:""}${o.complement?`<div>COMPL.: ${esc(o.complement)}</div>`:""}${o.reference?`<div>REF.: ${esc(o.reference)}</div>`:""}`:""}
    <div>USUÁRIO: ${esc((ME.name||"").toUpperCase())}</div><hr>
    <div class="ri hd"><span>QTD</span><span>DESCRIÇÃO</span><span>UNIT.</span><span>TOTAL</span></div><hr class="t">
    ${items.map(i=>`<div class="ri"><span>${+i.qty}</span><span>${esc(i.name)}${(i.options||[]).map(x=>`<br>+ ${x.qty>1?x.qty+"x ":""}${esc(x.name)}`).join("")}${i.notes?`<br>Obs: ${esc(i.notes)}`:""}</span><span>${money(i.unit_price??(i.total/i.qty))}</span><span>${money(i.total)}</span></div>`).join("")}<hr>
    ${r("Total bruto dos itens",money(o.subtotal))}${r("Desconto",money(o.discount||0))}${o.type==="delivery"?r("Taxa de entrega",money(o.delivery_fee||0)):""}${+o.service_fee?r("Serviço (garçom)",money(o.service_fee)):""}
    ${r("VALOR TOTAL R$",money(o.total),1)}
    ${pays.map(x=>r(esc(String(x.method).toUpperCase()),money(x.amount))).join("")}
    ${r("Troco R$",money(o.change_for&&+o.change_for>+o.total?change:0))}
    ${o.notes?`<hr><div>OBS: ${esc(o.notes)}</div>`:""}<hr>
    <div class="rf">Obrigado pela preferência!<br>Documento sem valor fiscal<br><small>Sistema VYNTRA</small></div></div>`;
  window.print();
}

/* ================= NOVO PEDIDO (BALCÃO / TELEFONE) ================= */
PAGES.novo=async m=>{
  const [cats,prods,zones]=await Promise.all([q(sb.from("categories").select("*").order("sort_order")),q(sb.from("products").select("id,name,price,promo_price,price_tiers,category_id,status").eq("status","ativo").order("name")),q(sb.from("delivery_zones").select("*").eq("active",true).order("neighborhood"))]);
  let cart=[], type=IN_WA?"delivery":"balcao", term="", catF="", custs=null, found=null, done=null;
  const f={name:"",phone:"",zone:zones[0]?String(zones[0].id):"",nb:"",street:"",num:"",comp:"",ref:"",pay:(S.payment_methods||[])[0]||"Pix",troco:"",fee:"",obs:""};
  const KM=S.delivery_mode==="km";
  const base=p=>p.promo_price!=null&&+p.promo_price<+p.price?+p.promo_price:+p.price;
  const pr=p=>{const q=(cart.find(i=>i.p===p)||{n:0}).n;let b=base(p);(p.price_tiers||[]).forEach(x=>{if(q>=x.min_qty&&+x.price<b)b=+x.price});return b};
  const sub=()=>cart.reduce((s,i)=>s+pr(i.p)*i.n,0);
  const feeNow=()=>type!=="delivery"?0:KM?(num(f.fee)||0):+((zones.find(z=>String(z.id)===f.zone)||{}).fee||0);
  async function lookup(){
    const d=digits(f.phone); if(d.length<10){found=null;return}
    if(!custs) custs=await q(sb.from("customers").select("*").limit(5000));
    const c=custs.find(x=>digits(x.phone).slice(-9)===d.slice(-9));
    found=c||null;
    if(c){ if(!f.name)f.name=c.name||""; if(!f.street)f.street=c.street||""; if(!f.num)f.num=c.street_number||""; if(!f.ref)f.ref=c.reference||""; if(!f.comp)f.comp=c.complement||"";
      if(c.neighborhood){f.nb=c.neighborhood;const z=zones.find(z=>z.neighborhood.toLowerCase()===c.neighborhood.toLowerCase());if(z)f.zone=String(z.id)} }
  }
  function fromChat(info){
    if(!info) return; const t=String(info.title||"").trim(), d=digits(t);
    if(d.length>=10&&d.length<=13&&/^[\d\s()+\-]+$/.test(t)){f.phone=t}else if(t){f.name=t}
    if(info.phone) f.phone=info.phone;
    lookup().then(draw);
  }
  waBridge.onChat=fromChat;
  function summary(r){
    const L=[`*Pedido #${r.number} · ${S.name}*`,""];
    cart.forEach(i=>L.push(`${i.n}x ${i.p.name} — ${brl(pr(i.p)*i.n)}`));
    L.push("",`Subtotal: ${brl(r.subtotal)}`);
    if(type==="delivery") L.push(`Entrega: ${+r.delivery_fee?brl(r.delivery_fee):"Grátis"}`);
    if(+r.discount) L.push(`Desconto: - ${brl(r.discount)}`);
    L.push(`*Total: ${brl(r.total)}*`,`Pagamento: ${f.pay}`);
    if(r.change!=null) L.push(`💵 Paga com ${brl(num(f.troco))} · troco de ${brl(r.change)}`);
    if(type==="delivery") L.push("",`📍 ${f.street}, ${f.num}${f.comp?" ("+f.comp+")":""}${(KM?f.nb:(zones.find(z=>String(z.id)===f.zone)||{}).neighborhood)?" - "+(KM?f.nb:(zones.find(z=>String(z.id)===f.zone)||{}).neighborhood):""}`,...(f.ref?["Ref.: "+f.ref]:[]),"",`🛵 Prazo: ${S.delivery_time_min}-${S.delivery_time_max} min`);
    else if(type==="retirada") L.push("",`🏪 Retirada na loja em ${S.prep_time_min||10} min`);
    L.push("","Obrigado pela preferência! 🍻");
    return L.join("\n");
  }
  const draw=()=>{
    if(done) return doneView();
    const list=prods.filter(p=>(!term||p.name.toLowerCase().includes(term))&&(!catF||String(p.category_id)===catF)).slice(0,80);
    const tot=sub()+feeNow();
    const inp=(k,l,extra="")=>`<label class="fld"><span>${l}</span><input class="in" data-f="${k}" value="${esc(f[k])}" ${extra}></label>`;
    m.innerHTML=`<div class="top"><h1>Novo pedido</h1>${IN_WA?`<button class="btn o sm" id="pull">📥 Puxar cliente da conversa</button>`:""}</div>
    <div class="cat2" style="grid-template-columns:minmax(0,1fr) 360px">
      <div><div class="row" style="flex-wrap:nowrap"><input class="in" id="ns" placeholder="Buscar produto…" value="${esc(term)}"><select class="in" id="nc" style="max-width:170px"><option value="">Todas as categorias</option>${cats.map(c=>`<option value="${c.id}" ${String(c.id)===catF?"selected":""}>${esc(c.name)}</option>`).join("")}</select></div>
        <div class="tw" style="margin-top:10px;max-height:${IN_WA?"38vh":"60vh"};overflow:auto"><table><tbody>${list.map(p=>`<tr><td>${esc(p.name)}${(p.price_tiers||[]).length?` <span class="muted" style="font-size:11px">🔥 ${p.price_tiers.map(x=>x.min_qty+"+ "+brl(x.price)).join(" · ")}</span>`:""}</td><td class="num price">${brl(pr(p))}</td><td class="num"><button class="btn sm" data-a="${p.id}" aria-label="Adicionar">+</button></td></tr>`).join("")||'<tr><td class="empty">Nada encontrado.</td></tr>'}</tbody></table></div></div>
      <div class="card grid" style="align-content:start">
        <div class="tabs" style="margin:0">${[["balcao","Balcão"],["retirada","Retirada"],["delivery","Entrega"]].map(([k,l])=>`<button data-t="${k}" aria-current="${type===k}">${l}</button>`).join("")}</div>
        ${cart.map((i,k)=>`<div class="line"><div><b>${i.n}x</b> ${esc(i.p.name)}${pr(i.p)<base(i.p)?` <span style="color:var(--green);font-size:12px">atacado</span>`:""}</div><div class="row" style="flex-wrap:nowrap"><span>${brl(pr(i.p)*i.n)}</span><button class="icb" data-m="${k}" aria-label="Diminuir">−</button><button class="icb" data-p="${k}" aria-label="Aumentar">+</button></div></div>`).join("")||'<p class="muted" style="margin:0">Adicione produtos.</p>'}
        <div class="line"><span class="muted">Subtotal</span><span>${brl(sub())}</span></div>
        ${type==="delivery"?`<div class="line"><span class="muted">Entrega</span><span>${brl(feeNow())}</span></div>`:""}
        <div class="line big"><span>Total</span><span class="price">${brl(tot)}</span></div>
        ${inp("phone","Telefone / WhatsApp",'inputmode="tel"')}
        ${found?`<p class="ok" style="margin:-4px 0 0">✓ Cliente já cadastrado${custs?"":""}, dados preenchidos</p>`:""}
        ${inp("name","Nome do cliente")}
        ${type==="delivery"?`${KM?inp("nb","Bairro")+inp("fee","Taxa de entrega (R$)",'inputmode="decimal" placeholder="0,00"'):`<label class="fld"><span>Bairro</span><select class="in" data-f="zone">${zones.map(z=>`<option value="${z.id}" ${String(z.id)===f.zone?"selected":""}>${esc(z.neighborhood)} · ${brl(z.fee)}</option>`).join("")}</select></label>`}
          <div class="grid" style="grid-template-columns:1fr 80px">${inp("street","Rua")}${inp("num","Nº")}</div>${inp("comp","Complemento")}${inp("ref","Referência")}`:""}
        <label class="fld"><span>Pagamento</span><select class="in" data-f="pay">${(S.payment_methods||[]).concat(["Fiado"]).map(p=>`<option ${p===f.pay?"selected":""}>${esc(p)}</option>`).join("")}</select></label>
        ${/dinheiro/i.test(f.pay)?inp("troco","Troco para (R$)",'inputmode="decimal" placeholder="0,00"')+(num(f.troco)>tot?`<p class="ok" style="margin:-4px 0 0">Levar ${brl(num(f.troco)-tot)} de troco</p>`:""):""}
        ${inp("obs","Observação")}
        <p class="err" id="e" hidden></p><button class="btn" id="fz" ${cart.length?"":"disabled"}>Lançar pedido</button></div></div>`;
    $("#ns").oninput=e=>{term=e.target.value.toLowerCase();const pos=e.target.selectionStart;draw();$("#ns").focus();$("#ns").setSelectionRange(pos,pos)};
    $("#nc").onchange=e=>{catF=e.target.value;draw()};
    if($("#pull"))$("#pull").onclick=()=>waBridge.ask();
    $$("[data-f]",m).forEach(i=>{const k=i.dataset.f;
      i.oninput=()=>{f[k]=i.value; if(k==="fee"||k==="troco"||k==="zone"){const pos=i.selectionStart;draw();const n=$(`[data-f="${k}"]`,m);if(n){n.focus();try{n.setSelectionRange(pos,pos)}catch{}}}};
      i.onchange=async()=>{f[k]=i.value; if(k==="phone"){await lookup();draw()} if(k==="pay"||k==="zone")draw()}});
    $$("[data-a]",m).forEach(b=>b.onclick=()=>{const p=prods.find(x=>x.id==b.dataset.a);const i=cart.find(x=>x.p===p);i?i.n++:cart.push({p,n:1});draw()});
    $$("[data-m]",m).forEach(b=>b.onclick=()=>{const i=cart[+b.dataset.m];i.n--;if(!i.n)cart.splice(+b.dataset.m,1);draw()});
    $$("[data-p]",m).forEach(b=>b.onclick=()=>{cart[+b.dataset.p].n++;draw()});
    $$("[data-t]",m).forEach(b=>b.onclick=()=>{type=b.dataset.t;draw()});
    $("#fz").onclick=async()=>{
      const err=t=>{$("#e").hidden=false;$("#e").textContent=t};
      if(type==="delivery"&&(!f.street||!f.num)) return err("Preencha rua e número.");
      if(f.pay==="Fiado"&&digits(f.phone).length<10) return err("Pra lançar no fiado, informe o telefone do cliente.");
      if(/dinheiro/i.test(f.pay)&&f.troco&&!(num(f.troco)>sub()+feeNow())) return err("O troco precisa ser maior que o total.");
      $("#fz").disabled=true;
      try{
        const z=zones.find(z=>String(z.id)===f.zone);
        const r=await q(sb.rpc("create_order",{p:{customer_name:f.name||"Cliente balcão",customer_phone:f.phone,type,
          zone_id:type==="delivery"&&!KM&&z?z.id:null,fee_override:type==="delivery"?String(feeNow()):"",neighborhood:type==="delivery"?(KM?f.nb:(z||{}).neighborhood||""):"",
          street:f.street,street_number:f.num,complement:f.comp,reference:f.ref,payment_method:f.pay,change_for:/dinheiro/i.test(f.pay)&&f.troco?String(num(f.troco)):"",notes:f.obs,
          items:cart.map(i=>({product_id:i.p.id,qty:i.n}))}}));
        await q(sb.from("orders").update({status:type==="balcao"?"concluido":"em_preparo"}).eq("id",r.id));
        if(f.pay==="Fiado"){const o=await q(sb.from("orders").select("customer_id").eq("id",r.id).single());if(o.customer_id)await q(sb.from("credit_entries").insert({customer_id:o.customer_id,kind:"compra",amount:r.total,description:"Pedido #"+r.number,order_id:r.id}))}
        custs=null; done={r,text:summary(r),phone:f.phone}; toast("Pedido #"+r.number+" lançado");
        if(IN_WA) waBridge.insert(done.text);
        draw();
      }catch(e){$("#fz").disabled=false;err(e.message)}
    };
  };
  function doneView(){
    m.innerHTML=`<div class="top"><h1>Pedido #${done.r.number} lançado ✓</h1></div><div class="card grid" style="max-width:520px">
      ${IN_WA?'<p class="ok" style="margin:0">O resumo foi colado na conversa do WhatsApp. Confira e aperte <b>enviar</b>.</p>':""}
      <pre style="white-space:pre-wrap;margin:0;background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:10px;font:12.5px/1.5 ui-monospace,monospace" id="sm"></pre>
      <div class="row">${IN_WA?'<button class="btn o" id="again">📋 Colar de novo no WhatsApp</button>':`<button class="btn o" id="cp">Copiar resumo</button>${digits(done.phone).length>=10?`<a class="btn o" target="_blank" rel="noopener" href="${waURL(done.phone,done.text)}">📲 Enviar pro cliente</a>`:""}`}
      <button class="btn" id="nw">➕ Novo pedido</button><button class="btn o" id="vp">Ver pedidos</button></div></div>`;
    $("#sm").textContent=done.text;
    if($("#again"))$("#again").onclick=()=>waBridge.insert(done.text);
    if($("#cp"))$("#cp").onclick=async()=>{try{await navigator.clipboard.writeText(done.text);toast("Copiado")}catch{toast("Selecione o texto e copie")}};
    $("#nw").onclick=()=>PAGES.novo(m); $("#vp").onclick=()=>go("pedidos");
  }
  await draw();
  if(IN_WA) waBridge.ask();
};


/* ================= HISTÓRICO ================= */
PAGES.historico=async m=>{
  let from=startOfDay(6).toISOString().slice(0,10), to=new Date().toISOString().slice(0,10), term="", st="";
  const draw=async()=>{
    let qy=sb.from("orders").select("*").gte("created_at",from+"T00:00:00").lte("created_at",to+"T23:59:59").order("created_at",{ascending:false}).limit(500);
    if(st) qy=qy.eq("status",st);
    let rows=await q(qy);
    if(term) rows=rows.filter(o=>String(o.number)===term||(o.customer_name||"").toLowerCase().includes(term.toLowerCase())||digits(o.customer_phone).includes(digits(term)||"§"));
    const ok=rows.filter(o=>o.status!=="cancelado");
    $("#hres").innerHTML=`<div class="stats"><div class="stat"><small>Pedidos</small><b>${ok.length}</b></div><div class="stat"><small>Total</small><b>${brl(ok.reduce((s,o)=>s+ +o.total,0))}</b></div><div class="stat"><small>Taxas de entrega</small><b>${brl(ok.reduce((s,o)=>s+ +o.delivery_fee,0))}</b></div><div class="stat"><small>Cancelados</small><b>${rows.length-ok.length}</b></div></div>
      <div class="tw"><table><thead><tr><th>#</th><th>Data</th><th>Cliente</th><th>Tipo</th><th>Pagamento</th><th>Status</th><th class="num">Total</th></tr></thead><tbody>${rows.map(o=>`<tr data-o="${o.id}" style="cursor:pointer"><td>${o.number}</td><td>${dt(o.created_at)}</td><td>${esc(o.customer_name||"")}</td><td>${o.type==="delivery"?"Entrega":o.type==="retirada"?"Retirada":"Balcão"}</td><td>${esc(o.payment_method||"")}</td><td>${pill(o.status)}</td><td class="num">${brl(o.total)}</td></tr>`).join("")||'<tr><td colspan="7" class="empty">Nenhum pedido nesse período.</td></tr>'}</tbody></table></div>`;
    $$("[data-o]",m).forEach(r=>r.onclick=()=>orderDrawer(+r.dataset.o));
  };
  m.innerHTML=`<div class="top"><h1>Histórico de pedidos</h1></div><div class="row" style="margin-bottom:12px">
    <label class="fld"><span>De</span><input type="date" class="in" id="hf" value="${from}"></label><label class="fld"><span>Até</span><input type="date" class="in" id="ht" value="${to}"></label>
    <label class="fld"><span>Status</span><select class="in" id="hs"><option value="">Todos</option>${Object.entries(STATUS).map(([k,l])=>`<option value="${k}">${l}</option>`).join("")}</select></label>
    <label class="fld" style="flex:1;min-width:180px"><span>Buscar (nº, nome ou telefone)</span><input class="in" id="hq"></label></div><div id="hres"></div>`;
  $("#hf").onchange=e=>{from=e.target.value;draw()}; $("#ht").onchange=e=>{to=e.target.value;draw()}; $("#hs").onchange=e=>{st=e.target.value;draw()};
  let tm; $("#hq").oninput=e=>{clearTimeout(tm);tm=setTimeout(()=>{term=e.target.value.trim();draw()},300)};
  await draw();
};

/* ================= DESEMPENHO ================= */
PAGES.desempenho=m=>finDash(m);

/* ================= CATÁLOGO ================= */
function noticeLog(o){const n=o.notified||{};if(n.antigo)return"";
  const rows=Object.keys(STATUS).map(k=>n["_e_"+k]&&!n[k]?`<div style="color:#FF8A00">⚠️ Aviso "${STATUS[k]}" não foi: ${esc(n["_e_"+k])}${(+n["_t_"+k]||0)<3?" · tentando de novo…":""}</div>`:n[k]&&n["_e_"+k]?`<div style="color:#FF8A00">⚠️ Aviso "${STATUS[k]}" não foi: ${esc(n["_e_"+k])} (tentei 3 vezes · use o botão abaixo)</div>`:n[k]?`<div>✅ Avisado: ${STATUS[k]} às ${hm(n[k])}</div>`:"").filter(Boolean);
  return rows.length?`<div class="muted" style="font-size:12.5px;display:grid;gap:2px">${rows.join("")}</div>`:""}
function askPrint(number,total,doPrint){
  drawer("✔ Venda #"+number+" finalizada",`<p style="font-size:17px;margin:4px 0 14px">Total <b class="price">${brl(total)}</b></p><p style="font-size:18px;margin:0 0 6px"><b>Imprimir cupom?</b></p><p class="muted" style="margin:0;font-size:12.5px">Enter = Sim · Esc = Não</p>`,
    `<button class="btn o" id="apn">Não</button><button class="btn" id="apy">🖨️ Sim, imprimir</button>`);
  const done=()=>{document.removeEventListener("keydown",key,true);closeDr();const f=$("#ps");if(f)f.focus()};
  const key=e=>{if(!$("#apy"))return document.removeEventListener("keydown",key,true);if(e.key==="Enter"){e.preventDefault();e.stopPropagation();done();doPrint()}else if(e.key==="Escape"){e.preventDefault();e.stopPropagation();done()}};
  document.addEventListener("keydown",key,true);
  $("#apy").onclick=()=>{done();doPrint()}; $("#apn").onclick=done; setTimeout(()=>{const b=$("#apy");if(b)b.focus()},30);
}
let catSel=null, priceCalc=()=>{};
function lucroCell(p){const c=+p.cost_price,pr=+p.price;if(!(c>0)||!(pr>0))return'<span class="muted" title="Sem preço de custo">—</span>';
  const mu=(pr-c)/c*100,col=pr<c?"var(--red)":(pr-c)/pr<0.15?"#f39c12":"var(--green)";
  return `<b style="color:${col}">${mu.toFixed(0)}%</b><div class="muted" style="font-size:11.5px">${brl(pr-c)}/un</div>`}
PAGES.catalogo=async m=>{
  const [cats,prods,groups,pcs]=await Promise.all([q(sb.from("categories").select("*").order("sort_order").order("name")),q(sb.from("products").select("*").order("sort_order").order("name")),q(sb.from("complement_groups").select("*").order("name")),q(sb.from("product_complements").select("*"))]);
  if(!catSel||!cats.find(c=>c.id===catSel)) catSel=cats[0]?.id||null;
  let term="";
  const draw=()=>{
    const list=term?prods.filter(p=>p.name.toLowerCase().includes(term)):prods.filter(p=>p.category_id===catSel);
    const cat=cats.find(c=>c.id===catSel);
    m.innerHTML=`<div class="top"><h1>Catálogo</h1><div class="row"><input class="in" id="cq" placeholder="Buscar em todo o catálogo…" style="width:240px" value="${esc(term)}">${OWNER()?'<button class="btn o" id="icw">⬇️ Importar do Cardápio Web</button>':""}<button class="btn" id="npd">➕ Novo produto</button></div></div>
    <div class="cat2"><div class="clist"><div class="row" style="justify-content:space-between"><b>Categorias</b><button class="btn sm" id="nct">➕</button></div>
      ${cats.map((c,i)=>`<div class="ci ${c.id===catSel&&!term?"on":""}"><button class="nm" data-c="${c.id}" style="${c.active?"":"opacity:.45"}">${esc(c.name)} <span class="ct">${prods.filter(p=>p.category_id===c.id).length}</span></button>
        <button class="icb" data-up="${i}" aria-label="Subir">↑</button><button class="icb" data-dn="${i}" aria-label="Descer">↓</button><button class="icb" data-ec="${c.id}" aria-label="Editar">✎</button></div>`).join("")}</div>
      <div><div class="row" style="justify-content:space-between;margin-bottom:10px"><b>${term?"Resultados da busca":esc(cat?.name||"")}</b><span class="muted">${list.length} produtos</span></div>
      <div class="tw"><table><thead><tr><th></th><th>Produto</th><th class="num">Preço</th><th class="num">Promoção</th>${OWNER()?'<th class="num">Lucro</th>':""}<th>Status</th><th></th></tr></thead><tbody>
      ${list.map(p=>`<tr><td>${p.image_url?`<img class="thumb" src="${esc(p.image_url)}" alt="">`:'<div class="thumb"></div>'}</td><td><b>${esc(p.name)}</b>${p.featured?' <span class="pill p-novo">Destaque</span>':""}${p.is_new?' <span class="pill p-novo">Novidade</span>':""}${(p.price_tiers||[]).length?` <span class="pill p-concluido" title="${p.price_tiers.map(x=>x.min_qty+"+ un: "+brl(x.price)).join(" · ")}">🔥 Atacado</span>`:""}${term?`<div class="muted" style="font-size:12px">${esc((cats.find(c=>c.id===p.category_id)||{}).name||"")}</div>`:""}</td>
        <td class="num">${brl(p.price)}</td><td class="num">${p.promo_price!=null?`<span class="price">${brl(p.promo_price)}</span>`:"—"}</td>${OWNER()?`<td class="num">${lucroCell(p)}</td>`:""}
        <td><button data-tg="${p.id}" title="Clique pra alternar entre ativo e em falta">${pill(p.status)}</button></td><td class="num"><button class="btn o sm" data-ep="${p.id}">Editar</button></td></tr>`).join("")||'<tr><td colspan="7" class="empty">Nenhum produto aqui.</td></tr>'}</tbody></table></div></div></div>`;
    let tm; $("#cq").oninput=e=>{clearTimeout(tm);tm=setTimeout(()=>{term=e.target.value.trim().toLowerCase();draw();const i=$("#cq");i.focus();i.setSelectionRange(i.value.length,i.value.length)},250)};
    $$("[data-c]",m).forEach(b=>b.onclick=()=>{catSel=+b.dataset.c;term="";draw()});
    $$("[data-ec]",m).forEach(b=>b.onclick=()=>catForm(cats.find(c=>c.id==b.dataset.ec)));
    $("#nct").onclick=()=>catForm(null,cats.length);
    $$("[data-up],[data-dn]",m).forEach(b=>b.onclick=async()=>{const i=+(b.dataset.up??b.dataset.dn),j=b.dataset.up!=null?i-1:i+1;if(j<0||j>=cats.length)return;
      [cats[i],cats[j]]=[cats[j],cats[i]];await Promise.all(cats.map((c,k)=>c.sort_order!==k?sb.from("categories").update({sort_order:k}).eq("id",c.id):null));cats.forEach((c,k)=>c.sort_order=k);draw()});
    $$("[data-tg]",m).forEach(b=>b.onclick=async()=>{const p=prods.find(x=>x.id==b.dataset.tg);const s=p.status==="ativo"?"em_falta":"ativo";await q(sb.from("products").update({status:s}).eq("id",p.id));p.status=s;draw();toast(p.name+": "+(s==="ativo"?"ativo":"em falta"))});
    $$("[data-ep]",m).forEach(b=>b.onclick=()=>prodForm(prods.find(x=>x.id==b.dataset.ep)));
    $("#npd").onclick=()=>prodForm(null);
    if($("#icw")) $("#icw").onclick=()=>importCWDrawer(()=>PAGES.catalogo(m));
  };
  const CF=[{k:"name",l:"Nome da categoria"},{k:"image_url",l:"Foto da categoria (aparece no bloco)",t:"img"},{k:"active",l:"Mostrar no cardápio",t:"check"}];
  const HAS22=!cats.length||"to_kitchen" in cats[0], DW=[["seg","Seg"],["ter","Ter"],["qua","Qua"],["qui","Qui"],["sex","Sex"],["sab","Sáb"],["dom","Dom"]];
  const hoursHTML=c=>{const av=c&&c.available||null,on=!!av,d=av&&av.days&&av.days.length?av.days:DW.map(x=>x[0]);return `
    <label class="chk"><input type="checkbox" id="kt" ${!c||c.to_kitchen!==false?"checked":""}> <span>🍳 Os itens dessa categoria vão pra <b>tela da cozinha</b> <span class="muted">(desmarque em bebidas, sobremesas prontas…)</span></span></label>
    <label class="chk"><input type="checkbox" id="hon" ${on?"checked":""}> <span>⏰ Só vende em <b>alguns horários</b> <span class="muted">(ex.: marmita só no almoço)</span></span></label>
    <div id="hbx" class="card" style="margin:6px 0 10px;${on?"":"display:none"}"><div class="row" style="flex-wrap:wrap;gap:6px">${DW.map(([k,l])=>`<label class="chk" style="margin:0"><input type="checkbox" data-dw="${k}" ${d.includes(k)?"checked":""}> ${l}</label>`).join("")}</div>
      <div class="row" style="gap:10px;margin-top:8px"><label class="fld" style="flex:1"><span>Começa</span><input type="time" class="in" id="hf" value="${esc(av&&av.from||"11:00")}"></label><label class="fld" style="flex:1"><span>Termina</span><input type="time" class="in" id="ht" value="${esc(av&&av.to||"14:30")}"></label></div>
      <div class="muted" style="font-size:12px">Fora desse horário os produtos aparecem com "⏰ disponível das … às …" e o cliente não consegue pedir. Pode passar da meia-noite (ex.: 18:00 às 02:00).</div></div>`};
  const readHours=dr=>{if(!$("#hon",dr).checked)return null;return {days:$$("[data-dw]",dr).filter(x=>x.checked).map(x=>x.dataset.dw),from:$("#hf",dr).value||null,to:$("#ht",dr).value||null}};
  function catForm(c,n){
    const dr=drawer(c?"Editar categoria":"Nova categoria",formHTML(CF,c||{active:true})+(HAS22?hoursHTML(c):"")+'<p class="err" id="e" hidden></p>',`${c?'<button class="btn r" id="del">Excluir</button>':""}<button class="btn" id="sv">Salvar</button>`);
    wireImgs(dr); if(HAS22) $("#hon",dr).onchange=e=>$("#hbx",dr).style.display=e.target.checked?"":"none";
    $("#sv",dr).onclick=async()=>{const v=readForm(CF,dr);if(!v.name){$("#e",dr).hidden=false;$("#e",dr).textContent="Dê um nome.";return}
      if(HAS22){v.to_kitchen=$("#kt",dr).checked;v.available=readHours(dr);if(v.available&&!v.available.days.length){$("#e",dr).hidden=false;$("#e",dr).textContent="Marque pelo menos um dia.";return}}
      if(c) await q(sb.from("categories").update(v).eq("id",c.id)); else {const r=await q(sb.from("categories").insert({...v,sort_order:n}).select().single());catSel=r.id}
      closeDr();toast("Categoria salva");PAGES.catalogo(m)};
    if(c) $("#del",dr).onclick=async e=>{if(prods.some(p=>p.category_id===c.id)){$("#e",dr).hidden=false;$("#e",dr).textContent="Mova ou exclua os produtos dessa categoria antes. Ou desmarque \"Mostrar no cardápio\" pra só esconder.";return}
      if(!e.target.dataset.sure){e.target.dataset.sure=1;e.target.textContent="Confirmar exclusão";return}
      await q(sb.from("categories").delete().eq("id",c.id));closeDr();toast("Categoria excluída");PAGES.catalogo(m)};
  }
  function prodForm(p){
    const PF=[{k:"name",l:"Nome do produto"},{k:"category_id",l:"Categoria",t:"select",num:true,o:cats.map(c=>[c.id,c.name])},{k:"description",l:"Descrição",t:"area"},
      {k:"price",l:"Preço (R$)",t:"money"},{k:"promo_price",l:"Preço de promoção (R$) · deixe vazio se não tiver",t:"money"},
      {k:"barcode",l:"Código de barras · clique aqui e passe o leitor (ou use o 📷)"},
      {k:"status",l:"Situação",t:"select",o:[["ativo","Ativo (aparece e vende)"],["em_falta","Em falta (aparece como esgotado)"],["inativo","Oculto (não aparece)"]]},
      {k:"image_url",l:"Foto",t:"img"},{k:"featured",l:"Mostrar nos Destaques",t:"check"},{k:"is_new",l:"Selo NOVIDADE",t:"check"},
      {k:"cost_price",l:"Preço de custo (R$) · só você vê",t:"money"},{k:"track_stock",l:"Controlar estoque deste produto",t:"check"},{k:"stock_qty",l:"Estoque atual",t:"money"},{k:"stock_min",l:"Estoque mínimo (avisa quando chegar)",t:"money"},
      {k:"stock_parent_id",l:"📦 Usa o estoque de outro produto? (ex.: o fardo \"12 x Amstel\" usa o estoque da \"Amstel Lata\")",t:"select",num:true,o:[["","Não, tem estoque próprio"]].concat(prods.filter(x=>(!p||x.id!==p.id)&&!x.stock_parent_id).map(x=>[x.id,x.name]))},
      {k:"stock_factor",l:"Quantas unidades saem do estoque a cada 1 vendido (ex.: 12)",t:"money"}];
    const linked=new Set(pcs.filter(x=>p&&x.product_id===p.id).map(x=>x.group_id));
    const dr=drawer(p?"Editar produto":"Novo produto",formHTML(PF,p||{category_id:catSel,status:"ativo"})+
      `<div class="card grid" style="gap:8px"><b>🔥 Preço por quantidade (atacado)</b><p class="muted" style="margin:0;font-size:12px">Ex.: a partir de 12 un sai R$ 6,80 cada; a partir de 24 un, R$ 6,70. Conta tudo desse produto que o cliente colocar na sacola.</p>
        <div id="tiers" class="grid" style="gap:6px"></div><button class="btn o sm" type="button" id="addt" style="justify-self:start">➕ Adicionar faixa</button></div>`+
      (groups.length?`<div class="fld"><span>Complementos que o cliente pode escolher</span>${groups.map(g=>`<label class="chk"><input type="checkbox" data-gr="${g.id}" ${linked.has(g.id)?"checked":""}> ${esc(g.name)}</label>`).join("")}</div>`:"")+'<p class="err" id="e" hidden></p>',
      `${p?'<button class="btn r" id="del">Excluir</button>':""}<button class="btn" id="sv">Salvar</button>`);
    wireImgs(dr);
    priceCalc=()=>{const c=$("#f_cost_price",dr),pv=$("#f_price",dr);if(!c||!pv||$("#pcalc",dr))return;
      const box=document.createElement("div");box.className="card grid";box.id="pcalc";box.style.gap="8px";
      box.innerHTML=`<b>📊 Lucro e porcentagem</b>
        <label class="fld"><span>Quero ganhar quantos % em cima do custo? (preenche o preço sozinho)</span><div class="row" style="flex-wrap:nowrap"><input class="in" id="mk" inputmode="decimal" placeholder="Ex.: 40" style="width:110px"><b>%</b></div></label>
        <div class="row" style="flex-wrap:wrap;gap:6px">${[20,30,40,50,60,80,100].map(n=>`<button type="button" class="btn o sm" data-mk="${n}">${n}%</button>`).join("")}</div>
        <div id="pres" class="grid" style="gap:4px"></div>`;
      c.closest(".fld").after(box);
      const out=()=>{const cost=num(c.value),price=num(pv.value),promo=$("#f_promo_price",dr)?num($("#f_promo_price",dr).value):null;
        const line=(lbl,pr)=>{if(!(cost>0)||!(pr>0))return"";const l=pr-cost,mg=l/pr*100,mu=l/cost*100,col=l<0?"var(--red)":mg<15?"#f39c12":"var(--green)";
          return `<div class="line"><span>${lbl} ${brl(pr)}</span><b style="color:${col}">${l<0?"PREJUÍZO ":"Lucro "}${brl(l)} por unidade</b></div>
          <div class="muted" style="font-size:12.5px;margin:-2px 0 4px">É <b style="color:${col}">${mu.toFixed(1).replace(".",",")}%</b> em cima do custo · margem de <b style="color:${col}">${mg.toFixed(1).replace(".",",")}%</b> do preço de venda</div>`};
        $("#pres",dr).innerHTML=!(cost>0)?'<p class="muted" style="margin:0;font-size:12.5px">Preencha o <b>preço de custo</b> pra ver o lucro e a porcentagem.</p>':(line("Vendendo a",price)||'<p class="muted" style="margin:0">Coloque o preço de venda.</p>')+line("Na promoção a",promo);
        if(document.activeElement!==$("#mk",dr)) $("#mk",dr).value=cost>0&&price>0?((price-cost)/cost*100).toFixed(1).replace(".",",").replace(",0",""):"";};
      const setMk=v=>{const cost=num(c.value);if(!(cost>0)){toast("Coloque primeiro o preço de custo");return}if(v==null)return;pv.value=money(Math.round(cost*(1+v/100)*100)/100);out()};
      $("#mk",dr).oninput=e=>setMk(num(e.target.value));
      $$("[data-mk]",dr).forEach(b=>b.onclick=()=>{$("#mk",dr).value=b.dataset.mk;setMk(+b.dataset.mk)});
      [c,pv,$("#f_promo_price",dr)].forEach(x=>x&&x.addEventListener("input",out)); out();};
    priceCalc();
    {const bc=$("#f_barcode",dr);if(bc){bc.inputMode="numeric";bc.onkeydown=e=>{if(e.key==="Enter")e.preventDefault()};const cb=document.createElement("button");cb.type="button";cb.className="btn o sm";cb.textContent="📷 Ler código com a câmera";cb.style.justifySelf="start";cb.style.marginTop="6px";
      cb.onclick=async()=>{const c=await scanBarcode();if(c){bc.value=c;toast("Código lido: "+c)}};bc.after(cb)}}
    const tierRow=(x={})=>{const r=document.createElement("div");r.className="row";r.style.flexWrap="nowrap";
      r.innerHTML=`<span class="muted" style="white-space:nowrap">A partir de</span><input class="in" data-tm inputmode="numeric" style="width:80px" value="${x.min_qty||""}" placeholder="12"><span class="muted" style="white-space:nowrap">un, R$</span><input class="in" data-tp inputmode="decimal" style="width:100px" value="${x.price!=null?money(x.price):""}" placeholder="6,80"><span class="muted">cada</span><button class="icb" type="button" aria-label="Remover faixa">✕</button>`;
      $("button",r).onclick=()=>r.remove(); $("#tiers",dr).append(r)};
    ((p&&p.price_tiers)||[]).forEach(tierRow);
    $("#addt",dr).onclick=()=>tierRow();
    $("#sv",dr).onclick=async()=>{const v=readForm(PF,dr);
      const tiers=$$("#tiers .row",dr).map(r=>({min_qty:parseInt($("[data-tm]",r).value),price:num($("[data-tp]",r).value)})).filter(x=>x.min_qty>1&&x.price>0).sort((a,b)=>a.min_qty-b.min_qty);
      if(tiers.some(x=>v.price!=null&&x.price>=v.price)){$("#e",dr).hidden=false;$("#e",dr).textContent="O preço por quantidade precisa ser menor que o preço normal ("+brl(v.price)+").";return}
      v.price_tiers=tiers;
      if(!v.name||v.price==null){$("#e",dr).hidden=false;$("#e",dr).textContent="Preencha nome e preço.";return}
      if(v.promo_price!=null&&v.promo_price>=v.price){$("#e",dr).hidden=false;$("#e",dr).textContent="O preço de promoção precisa ser menor que o preço normal.";return}
      v.stock_qty=v.stock_qty??0; v.stock_min=v.stock_min??0;
      if(!prods.length||!("barcode" in prods[0])) delete v.barcode; else {v.barcode=(v.barcode||"").trim()||null;
        const dup=v.barcode&&prods.find(x=>x.barcode===v.barcode&&(!p||x.id!==p.id));if(dup){$("#e",dr).hidden=false;$("#e",dr).textContent=`Esse código de barras já está no produto "${dup.name}".`;return}}
      if(!v.stock_parent_id&&!prods.some(x=>x.stock_parent_id===(p&&p.id))){
        const nm=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/\s+/g," ").trim();
        const mm=String(v.name).match(/^\s*(\d+)\s*x\s*(.+)$/i);
        const par=mm&&+mm[1]>1?prods.find(x=>(!p||x.id!==p.id)&&!x.stock_parent_id&&nm(x.name)===nm(mm[2])):null;
        if(par){v.stock_parent_id=par.id;v.stock_factor=+mm[1];toast(`📦 Ligado ao estoque de "${par.name}" (tira ${mm[1]} un)`)}
      }
      v.stock_factor=v.stock_parent_id?(v.stock_factor||1):1; if(v.stock_parent_id) v.track_stock=false;
      const before=p?+p.stock_qty:0;
      const saved=p?await q(sb.from("products").update(v).eq("id",p.id).select().single()):await q(sb.from("products").insert(v).select().single());
      if(v.track_stock&&+v.stock_qty!==before) await sb.from("stock_movements").insert({product_id:saved.id,kind:"ajuste",qty:+v.stock_qty-before,description:"Ajuste pelo cadastro"});
      const want=$$("[data-gr]",dr).filter(x=>x.checked).map(x=>+x.dataset.gr);
      await sb.from("product_complements").delete().eq("product_id",saved.id);
      if(want.length) await q(sb.from("product_complements").insert(want.map((g,i)=>({product_id:saved.id,group_id:g,sort_order:i}))));
      closeDr();toast("Produto salvo");catSel=saved.category_id;PAGES.catalogo(m)};
    if(p) $("#del",dr).onclick=async e=>{if(!e.target.dataset.sure){e.target.dataset.sure=1;e.target.textContent="Confirmar exclusão";return}
      const {error}=await sb.from("products").delete().eq("id",p.id);
      if(error){await q(sb.from("products").update({status:"inativo"}).eq("id",p.id));toast("Produto tem vendas no histórico, então foi só ocultado")} else toast("Produto excluído");
      closeDr();PAGES.catalogo(m)};
  }
  draw();
};

/* ================= COMPLEMENTOS ================= */
PAGES.complementos=async m=>{
  const [groups,opts]=await Promise.all([q(sb.from("complement_groups").select("*").order("name")),q(sb.from("complement_options").select("*").order("sort_order"))]);
  m.innerHTML=`<div class="top"><h1>Complementos e opções</h1><button class="btn" id="ng">➕ Novo complemento</button></div>
    <p class="muted" style="margin-top:-6px">Ex.: "Gelo Sabores" com as opções Melancia, Limão… Depois ligue o complemento ao produto, na tela de editar produto.<br>🍕 <b>Pizza meio a meio:</b> crie o complemento "Sabores", máximo 2 (ou 3), e em "Como cobrar" escolha <b>sabor mais caro</b> ou <b>média</b>. O preço de cada sabor é o preço da pizza inteira daquele sabor, e o produto "Pizza Grande" fica com preço R$ 0.</p>
    <div class="grid g2">${groups.map(g=>`<div class="card"><div class="row" style="justify-content:space-between"><b>${esc(g.name)}</b><button class="btn o sm" data-eg="${g.id}">Editar</button></div>
      <div class="muted" style="font-size:12px;margin:2px 0 8px">${g.pricing==="maior"?"🍕 Pizza · cobra o mais caro · ":g.pricing==="media"?"🍕 Pizza · cobra a média · ":""}Mín. ${g.min_select} · máx. ${g.max_select}${g.allow_repeat?" · pode repetir":""}${g.active?"":" · desativado"}</div>
      ${opts.filter(o=>o.group_id===g.id).map(o=>`<div class="line"><span style="${o.active?"":"opacity:.45"}">${esc(o.name)}</span><span class="row">${+o.price?brl(o.price):"grátis"}<button class="icb" data-eo="${o.id}" aria-label="Editar">✎</button></span></div>`).join("")}
      <button class="btn o sm" data-no="${g.id}" style="margin-top:8px">➕ Opção</button></div>`).join("")||'<div class="empty">Nenhum complemento ainda.</div>'}</div>`;
  const GF=[{k:"name",l:"Nome (ex.: Gelo Sabores)"},{k:"min_select",l:"Mínimo que o cliente escolhe (0 = opcional)",t:"int"},{k:"max_select",l:"Máximo que pode escolher",t:"int"},{k:"allow_repeat",l:"Pode escolher a mesma opção mais de uma vez",t:"check"},{k:"active",l:"Ativo",t:"check"}];
  if(!groups.length||"pricing" in groups[0]) GF.splice(3,0,{k:"pricing",l:"Como cobrar as opções",t:"select",o:[["soma","Somar o preço de cada opção (normal)"],["maior","🍕 Pizza meio a meio: cobra o sabor MAIS CARO"],["media","🍕 Pizza meio a meio: cobra a MÉDIA dos sabores"]]});
  const OF=[{k:"name",l:"Nome da opção"},{k:"price",l:"Preço adicional (R$)",t:"money"},{k:"image_url",l:"Foto (opcional)",t:"img"},{k:"active",l:"Disponível",t:"check"}];
  const edit=(title,F,v,table,id,extra)=>{const dr=drawer(title,formHTML(F,v)+'<p class="err" id="e" hidden></p>',`${id?'<button class="btn r" id="del">Excluir</button>':""}<button class="btn" id="sv">Salvar</button>`);wireImgs(dr);
    $("#sv",dr).onclick=async()=>{const x={...readForm(F,dr),...extra};if(!x.name){$("#e",dr).hidden=false;$("#e",dr).textContent="Dê um nome.";return}if("price" in x)x.price=x.price??0;if("min_select" in x){x.min_select=x.min_select??0;x.max_select=x.max_select??1}
      id?await q(sb.from(table).update(x).eq("id",id)):await q(sb.from(table).insert(x));closeDr();toast("Salvo");PAGES.complementos(m)};
    if(id)$("#del",dr).onclick=async e=>{if(!e.target.dataset.sure){e.target.dataset.sure=1;e.target.textContent="Confirmar exclusão";return}await q(sb.from(table).delete().eq("id",id));closeDr();PAGES.complementos(m)}};
  $("#ng").onclick=()=>edit("Novo complemento",GF,{min_select:0,max_select:1,active:true,pricing:"soma"},"complement_groups");
  $$("[data-eg]",m).forEach(b=>b.onclick=()=>{const g=groups.find(x=>x.id==b.dataset.eg);edit("Editar complemento",GF,g,"complement_groups",g.id)});
  $$("[data-no]",m).forEach(b=>b.onclick=()=>edit("Nova opção",OF,{active:true},"complement_options",null,{group_id:+b.dataset.no,sort_order:opts.filter(o=>o.group_id==b.dataset.no).length+1}));
  $$("[data-eo]",m).forEach(b=>b.onclick=()=>{const o=opts.find(x=>x.id==b.dataset.eo);edit("Editar opção",OF,o,"complement_options",o.id)});
};

/* ================= DESTAQUES E PROMOÇÕES ================= */
PAGES.destaques=async m=>{
  const [prods,cats]=await Promise.all([q(sb.from("products").select("id,name,price,promo_price,price_tiers,featured,is_new,status,category_id").neq("status","inativo").order("name")),q(sb.from("categories").select("id,name").order("sort_order"))]);
  let term="";
  const tiersTxt=p=>(p.price_tiers||[]).map(x=>`${x.min_qty}+ un: <b>${brl(x.price)}</b>`).join(" · ");
  const withT=prods.filter(p=>(p.price_tiers||[]).length);
  const draw=()=>{
    const list=prods.filter(p=>!term||p.name.toLowerCase().includes(term));
    $("#dl").innerHTML=list.slice(0,150).map(p=>`<tr><td>${esc(p.name)}${(p.price_tiers||[]).length?`<div class="muted" style="font-size:12px;color:var(--green)">🔥 ${tiersTxt(p)}</div>`:""}</td><td class="num">${brl(p.price)}</td>
      <td style="width:130px"><input class="in" data-pp="${p.id}" inputmode="decimal" placeholder="—" value="${money(p.promo_price)}"></td>
      <td><label class="chk"><input type="checkbox" data-ft="${p.id}" ${p.featured?"checked":""}> Destaque</label></td><td><label class="chk"><input type="checkbox" data-nw="${p.id}" ${p.is_new?"checked":""}> Novidade</label></td></tr>`).join("");
    if($("#pbal"))$("#pbal").onchange=async e=>{const v=e.target.checked;const r=await sb.from("store_settings").update({promos_no_balcao:v}).eq("id",SID());
      if(r.error){e.target.checked=!v;toast(/promos_no_balcao/.test(r.error.message)?"Rode a parte 13 do banco no Supabase primeiro":r.error.message);return}S.promos_no_balcao=v;toast(v?"Promoções valendo também no balcão":"Promoções só no cardápio");PAGES.destaques(m)};
    $$("[data-pp]").forEach(i=>i.onchange=async()=>{const p=prods.find(x=>x.id==i.dataset.pp),v=num(i.value);if(v!=null&&v>=p.price){toast("Promoção precisa ser menor que "+brl(p.price));i.value=money(p.promo_price);return}await q(sb.from("products").update({promo_price:v}).eq("id",p.id));p.promo_price=v;toast(v==null?"Promoção removida":"Promoção salva")});
    $$("[data-ft]").forEach(i=>i.onchange=async()=>{await q(sb.from("products").update({featured:i.checked}).eq("id",+i.dataset.ft));prods.find(x=>x.id==i.dataset.ft).featured=i.checked;toast("Salvo")});
    $$("[data-nw]").forEach(i=>i.onchange=async()=>{await q(sb.from("products").update({is_new:i.checked}).eq("id",+i.dataset.nw));prods.find(x=>x.id==i.dataset.nw).is_new=i.checked;toast("Salvo")});
  };
  m.innerHTML=`<div class="top"><h1>Destaques e promoções</h1></div>
    <div class="card grid" style="margin-bottom:14px;border-color:rgba(61,220,132,.35)">
      <div class="row" style="justify-content:space-between"><div><b style="font-size:16px">🔥 Leve mais, pague menos</b><div class="muted" style="font-size:12.5px">Ex.: Heineken R$ 7,00 · levando 12 sai R$ 6,80 cada · levando 24, R$ 6,70. Você escolhe os produtos.</div></div><button class="btn" id="nt">➕ Nova promoção por quantidade</button></div>
      ${withT.length?`<div class="tw"><table><thead><tr><th>Produto</th><th class="num">Preço normal</th><th>Faixas</th><th></th></tr></thead><tbody>${withT.map(p=>`<tr><td><b>${esc(p.name)}</b></td><td class="num">${brl(p.price)}</td><td style="color:var(--green)">${tiersTxt(p)}</td><td class="num"><button class="btn o sm" data-et="${p.id}">Editar</button> <button class="btn o sm" data-rt="${p.id}" style="color:var(--red)">Remover</button></td></tr>`).join("")}</tbody></table></div>`
        :'<p class="muted" style="margin:0">Nenhum produto com promoção por quantidade ainda.</p>'}</div>
    <div class="row" style="justify-content:space-between;margin-bottom:8px"><b>Preço promocional, destaques e novidades</b><input class="in" id="dq" placeholder="Buscar produto…" style="width:240px"></div>
    <p class="muted" style="margin-top:0">Preço de promoção aparece riscado no cardápio e no pop-up de Promoções. Destaques aparecem no topo. Salva sozinho.</p>
    <div class="card" style="margin-bottom:12px"><label class="chk" style="font-weight:600"><input type="checkbox" id="pbal" ${S.promos_no_balcao?"checked":""}> Usar as promoções também no caixa / balcão</label>
      <div class="muted" style="font-size:12.5px;margin-top:4px">${S.promos_no_balcao?"Ligado: o cliente da loja também paga o preço promocional.":"Desligado (recomendado): as promoções valem <b>só no cardápio</b>. No balcão o preço é o normal e o atendente dá desconto se você quiser."}</div></div>
    <div class="stats"><div class="stat"><small>Em promoção</small><b>${prods.filter(p=>p.promo_price!=null).length}</b></div><div class="stat"><small>Destaques</small><b>${prods.filter(p=>p.featured).length}</b></div><div class="stat"><small>Leve mais, pague menos</small><b>${withT.length}</b></div></div>
    <div class="tw"><table><thead><tr><th>Produto</th><th class="num">Preço</th><th>Promoção (R$)</th><th></th><th></th></tr></thead><tbody id="dl"></tbody></table></div>`;
  $("#dq").oninput=e=>{term=e.target.value.toLowerCase();draw()};
  $("#nt").onclick=()=>tierEditor([]);
  $$("[data-et]",m).forEach(b=>b.onclick=()=>tierEditor([+b.dataset.et]));
  $$("[data-rt]",m).forEach(b=>b.onclick=async e=>{if(!e.target.dataset.sure){e.target.dataset.sure=1;e.target.textContent="Confirmar";return}await q(sb.from("products").update({price_tiers:[]}).eq("id",+b.dataset.rt));toast("Promoção removida");PAGES.destaques(m)});
  draw();

  function tierEditor(preIds){
    const sel=new Set(preIds); let ft="", fc="";
    const first=prods.find(p=>p.id===preIds[0]);
    let mode="preco", rows=first&&(first.price_tiers||[]).length?first.price_tiers.map(x=>({q:x.min_qty,v:money(x.price)})):[{q:12,v:""},{q:24,v:""}];
    const dr=drawer(preIds.length===1?"Promoção por quantidade · "+esc(first.name):"Nova promoção por quantidade",`
      <div class="card grid"><b>1. Escolha os produtos</b>
        <div class="row" style="flex-wrap:nowrap"><input class="in" id="ts" placeholder="Buscar (ex.: lata, heineken)…"><select class="in" id="tc" style="max-width:170px"><option value="">Todas as categorias</option>${cats.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select></div>
        <div class="row"><button class="btn o sm" id="ta" type="button">Marcar todos da lista</button><button class="btn o sm" id="tn" type="button">Desmarcar todos</button><span class="muted" id="tcnt"></span></div>
        <div id="tl" style="max-height:34vh;overflow:auto;display:grid;gap:2px"></div></div>
      <div class="card grid"><b>2. Como é o desconto</b>
        <select class="in" id="tm"><option value="preco">Preço final por unidade (R$) · ex.: 6,80</option><option value="reais">R$ a menos por unidade · ex.: 0,20</option><option value="pct">% de desconto · ex.: 3</option></select>
        <div id="tr" class="grid" style="gap:6px"></div><button class="btn o sm" id="tadd" type="button" style="justify-self:start">➕ Adicionar faixa</button>
        <p class="muted" id="tprev" style="margin:0;font-size:12.5px"></p></div><p class="err" id="e" hidden></p>`,
      `<button class="btn" id="tsv">Salvar promoção</button>`);
    const drawList=()=>{
      const list=prods.filter(p=>(!ft||p.name.toLowerCase().includes(ft))&&(!fc||String(p.category_id)===fc));
      $("#tl",dr).innerHTML=list.map(p=>`<label class="chk" style="font-weight:500;padding:4px 2px"><input type="checkbox" data-s="${p.id}" ${sel.has(p.id)?"checked":""}> ${esc(p.name)} <span class="muted">· ${brl(p.price)}</span></label>`).join("")||'<p class="muted">Nada encontrado.</p>';
      $$("[data-s]",dr).forEach(c=>c.onchange=()=>{c.checked?sel.add(+c.dataset.s):sel.delete(+c.dataset.s);upd()});
      upd();
      return list;
    };
    const drawRows=()=>{
      $("#tr",dr).innerHTML=rows.map((r,i)=>`<div class="row" style="flex-wrap:nowrap"><span class="muted" style="white-space:nowrap">A partir de</span><input class="in" data-q="${i}" inputmode="numeric" style="width:76px" value="${r.q}"><span class="muted" style="white-space:nowrap">un →</span><input class="in" data-v="${i}" inputmode="decimal" style="width:100px" value="${esc(r.v)}" placeholder="${mode==="preco"?"6,80":mode==="reais"?"0,20":"3"}"><span class="muted">${mode==="preco"?"R$ cada":mode==="reais"?"R$ a menos":"%"}</span><button class="icb" data-x="${i}" type="button" aria-label="Remover">✕</button></div>`).join("");
      $$("[data-q]",dr).forEach(i=>i.oninput=()=>{rows[+i.dataset.q].q=parseInt(i.value)||"";upd()});
      $$("[data-v]",dr).forEach(i=>i.oninput=()=>{rows[+i.dataset.v].v=i.value;upd()});
      $$("[data-x]",dr).forEach(b=>b.onclick=()=>{rows.splice(+b.dataset.x,1);drawRows()});
      upd();
    };
    const calc=(p,r)=>{const v=num(r.v);if(v==null)return null;const base=+p.price;
      const x=mode==="preco"?v:mode==="reais"?base-v:base*(1-v/100);return Math.round(x*100)/100};
    function upd(){
      $("#tcnt",dr).textContent=sel.size+" selecionado(s)";
      const p=prods.find(x=>sel.has(x.id));
      const ok=rows.filter(r=>r.q>1&&num(r.v)!=null).sort((a,b)=>a.q-b.q);
      $("#tprev",dr).innerHTML=p&&ok.length?`Exemplo · <b>${esc(p.name)}</b> (${brl(p.price)}): `+ok.map(r=>`${r.q}+ un = <b style="color:var(--green)">${brl(calc(p,r))}</b> cada`).join(" · ")+(sel.size>1?` <br>Os outros produtos usam o mesmo cálculo, cada um com o seu preço.`:""):"Marque os produtos e preencha as faixas pra ver o exemplo.";
    }
    let current=[];
    $("#ts",dr).oninput=e=>{ft=e.target.value.toLowerCase();current=drawList()};
    $("#tc",dr).onchange=e=>{fc=e.target.value;current=drawList()};
    $("#ta",dr).onclick=()=>{current.forEach(p=>sel.add(p.id));current=drawList()};
    $("#tn",dr).onclick=()=>{sel.clear();current=drawList()};
    $("#tm",dr).onchange=e=>{mode=e.target.value;rows.forEach(r=>r.v="");drawRows()};
    $("#tadd",dr).onclick=()=>{rows.push({q:"",v:""});drawRows()};
    $("#tsv",dr).onclick=async()=>{
      const err=x=>{$("#e",dr).hidden=false;$("#e",dr).textContent=x};
      if(!sel.size) return err("Marque pelo menos um produto.");
      const ok=rows.filter(r=>r.q>1&&num(r.v)!=null).sort((a,b)=>a.q-b.q);
      if(!ok.length) return err("Preencha pelo menos uma faixa (quantidade a partir de 2 e o valor).");
      const ups=[];
      for(const id of sel){const p=prods.find(x=>x.id===id);
        const tiers=ok.map(r=>({min_qty:r.q,price:calc(p,r)}));
        const bad=tiers.find(x=>!(x.price>0&&x.price<+p.price));
        if(bad) return err(`Em "${p.name}" o preço da faixa ficou ${brl(bad.price)}, que não é menor que o normal (${brl(p.price)}). Ajuste os valores.`);
        ups.push({id,tiers});}
      $("#tsv",dr).disabled=true;
      for(const u of ups) await q(sb.from("products").update({price_tiers:u.tiers}).eq("id",u.id));
      closeDr(); toast(`Promoção salva em ${ups.length} produto(s)`); PAGES.destaques(m);
    };
    current=drawList(); drawRows();
  }
};


/* ================= CLIENTES E FIADO ================= */
PAGES.clientes=async m=>{
  const [cs,bal]=await Promise.all([q(sb.from("customers").select("*").order("name").limit(2000)),q(sb.from("customer_balances").select("id,balance"))]);
  const B=Object.fromEntries(bal.map(b=>[b.id,+b.balance]));
  let term="", onlyDebt=false;
  const draw=()=>{
    const list=cs.filter(c=>(!term||(c.name||"").toLowerCase().includes(term)||digits(c.phone).includes(digits(term)||"§"))&&(!onlyDebt||B[c.id]>0));
    $("#cl").innerHTML=list.slice(0,300).map(c=>`<tr data-c="${c.id}" style="cursor:pointer"><td><b>${esc(c.name)}</b></td><td>${esc(c.phone||"")}</td><td>${esc(c.neighborhood||"")}</td><td class="num">${c.loyalty_points||0}</td><td class="num" style="color:${B[c.id]>0?"var(--red)":"inherit"}">${B[c.id]?brl(B[c.id]):"—"}</td></tr>`).join("")||'<tr><td colspan="5" class="empty">Nenhum cliente.</td></tr>';
    $$("[data-c]",m).forEach(r=>r.onclick=()=>custDrawer(cs.find(c=>c.id==r.dataset.c)));
  };
  m.innerHTML=`<div class="top"><h1>Clientes e fiado</h1><div class="row">${OWNER()?'<button class="btn" id="nc">➕ Novo cliente</button>':'<span class="muted">Só consulta</span>'}</div></div>
    <div class="stats"><div class="stat"><small>Clientes</small><b>${cs.length}</b></div><div class="stat"><small>Devendo no fiado</small><b>${Object.values(B).filter(v=>v>0).length}</b></div><div class="stat"><small>Total a receber</small><b style="color:var(--red)">${brl(Object.values(B).filter(v=>v>0).reduce((s,v)=>s+v,0))}</b></div></div>
    <div class="row" style="margin-bottom:10px"><input class="in" id="cq" placeholder="Buscar nome ou telefone…" style="max-width:320px"><label class="chk"><input type="checkbox" id="od"> Só quem está devendo</label></div>
    <div class="tw"><table><thead><tr><th>Nome</th><th>Telefone</th><th>Bairro</th><th class="num">Pontos</th><th class="num">Fiado</th></tr></thead><tbody id="cl"></tbody></table></div>`;
  $("#cq").oninput=e=>{term=e.target.value.toLowerCase();draw()}; $("#od").onchange=e=>{onlyDebt=e.target.checked;draw()};
  if($("#nc"))$("#nc").onclick=()=>custDrawer(null);
  draw();
  async function custDrawer(c){
    const CF=[{k:"name",l:"Nome"},{k:"phone",l:"Telefone"},{k:"street",l:"Rua"},{k:"street_number",l:"Número"},{k:"neighborhood",l:"Bairro"},{k:"reference",l:"Referência"},{k:"credit_limit",l:"Limite do fiado (R$) · 0 = sem limite",t:"money"},{k:"loyalty_points",l:"Pontos de fidelidade",t:"int"},{k:"notes",l:"Anotações",t:"area"}];
    if(cs.length&&"no_promo" in cs[0]) CF.push({k:"no_promo",l:"Não quer receber promoções no WhatsApp",t:"check"});
    const ent=c?await q(sb.from("credit_entries").select("*").eq("customer_id",c.id).order("created_at",{ascending:false}).limit(100)):[];
    const ords=c?await q(sb.from("orders").select("id,number,total,created_at,status").eq("customer_id",c.id).order("created_at",{ascending:false}).limit(20)):[];
    const bal=c?B[c.id]||0:0;
    const dr=drawer(c?esc(c.name):"Novo cliente",`${c?`<div class="card"><div class="line big"><span>Saldo do fiado</span><span style="color:${bal>0?"var(--red)":"var(--green)"}">${brl(bal)}</span></div>${+c.credit_limit>0&&bal>+c.credit_limit?'<p class="err">Passou do limite do fiado.</p>':""}
      ${can("fiado_receber")?`<div class="grid g2" style="margin-top:8px"><input class="in" id="fv" inputmode="decimal" placeholder="Valor R$"><input class="in" id="fd" placeholder="Descrição (opcional)"></div>
      <label class="fld" style="margin-top:6px"><span>Se for pagamento, pagou com</span><select class="in" id="fm"><option>Dinheiro</option><option>Pix</option><option>Cartão de débito</option><option>Cartão de crédito</option></select></label>
      <div class="row" style="margin-top:8px">${OWNER()?'<button class="btn r sm" id="fc">➕ Lançar compra</button>':""}<button class="btn g sm" id="fp">✔ Registrar pagamento</button></div>`:""}
      ${ent.length?`<div style="margin-top:10px">${ent.map(e=>`<div class="line"><span>${dt(e.created_at)} · ${esc(e.description||(e.kind==="compra"?"Compra":"Pagamento"))}</span><b style="color:${e.kind==="compra"?"var(--red)":"var(--green)"}">${e.kind==="compra"?"+":"−"} ${brl(e.amount)}</b></div>`).join("")}</div>`:""}</div>`:""}
      ${OWNER()?formHTML(CF,c||{credit_limit:0,loyalty_points:0}):`<div class="card">${[["Telefone",c.phone],["Endereço",[c.street,c.street_number].filter(Boolean).join(", ")],["Bairro",c.neighborhood],["Referência",c.reference],["Limite do fiado",+c.credit_limit?brl(c.credit_limit):"Sem limite"],["Pontos",c.loyalty_points||0],["Anotações",c.notes]].filter(x=>x[1]).map(([l,v])=>`<div class="line"><span class="muted">${l}</span><span>${esc(v)}</span></div>`).join("")}</div>`}
      ${ords.length?`<div class="card"><b>Últimos pedidos</b>${ords.map(o=>`<div class="line"><span>#${o.number} · ${dt(o.created_at)} ${pill(o.status)}</span><b>${brl(o.total)}</b></div>`).join("")}</div>`:""}<p class="err" id="e" hidden></p>`,
      `${c&&c.phone?`<a class="btn o" target="_blank" rel="noopener" href="${waURL(c.phone)}">WhatsApp</a>`:""}${OWNER()?'<button class="btn" id="sv">Salvar</button>':""}`);
    if(OWNER())$("#sv",dr).onclick=async()=>{const v=readForm(CF,dr);if(!v.name){$("#e",dr).hidden=false;$("#e",dr).textContent="Informe o nome.";return}v.credit_limit=v.credit_limit??0;v.loyalty_points=v.loyalty_points??0;
      try{c?await q(sb.from("customers").update(v).eq("id",c.id)):await q(sb.from("customers").insert(v));closeDr();toast("Cliente salvo");PAGES.clientes(m)}catch(e){$("#e",dr).hidden=false;$("#e",dr).textContent=/duplicate|unique/i.test(e.message)?"Já existe um cliente com esse telefone.":e.message}};
    const fiado=async kind=>{const v=num($("#fv",dr).value);if(!v||v<=0){toast("Informe o valor");return}const fm=$("#fm",dr)?$("#fm",dr).value:"";
      await q(sb.from("credit_entries").insert({customer_id:c.id,kind,amount:v,description:($("#fd",dr).value.trim()||(kind==="pagamento"?"Pagamento":""))+(kind==="pagamento"&&fm?" · "+fm:"")||null}));
      if(kind==="pagamento"&&/dinheiro/i.test(fm)){const op=(await q(sb.from("cash_sessions").select("id").is("closed_at",null).limit(1)))[0];if(op){await q(sb.from("cash_movements").insert({session_id:op.id,kind:"entrada",amount:v,payment_method:"Dinheiro",description:"Fiado recebido · "+c.name}));toast("💵 Entrou no caixa aberto")}}toast(kind==="compra"?"Compra lançada":"Pagamento registrado");closeDr();await PAGES.clientes(m);};
    if(c&&$("#fc",dr))$("#fc",dr).onclick=()=>fiado("compra"); if(c&&$("#fp",dr))$("#fp",dr).onclick=()=>fiado("pagamento");
  }
};

/* ================= AVALIAÇÕES ================= */
PAGES.avaliacoes=async m=>{
  const rv=await q(sb.from("reviews").select("*,orders(number,customer_phone)").order("created_at",{ascending:false}).limit(500));
  let f=0;
  const stars=n=>"★".repeat(n)+"☆".repeat(5-n);
  const draw=()=>{
    const list=f?rv.filter(r=>f==="bad"?r.rating<=3:r.rating===f):rv;
    $("#rl").innerHTML=list.map(r=>{const ph=r.orders&&r.orders.customer_phone;return `<div class="card" style="border-color:${r.rating<=2?"var(--red)":r.rating===3?"var(--orange)":"var(--line)"}">
      <div class="row" style="justify-content:space-between"><b>${esc(r.customer_name||"Cliente")}</b><span style="color:var(--y);font-size:18px;letter-spacing:2px">${stars(r.rating)}</span></div>
      <div class="muted" style="font-size:12px">Pedido #${r.orders?r.orders.number:"—"} · ${dt(r.created_at)}</div>
      ${r.comment?`<p style="margin:8px 0 0">“${esc(r.comment)}”</p>`:""}
      ${ph&&r.rating<=3?`<a class="btn o sm" style="margin-top:8px" target="_blank" rel="noopener" href="${waURL(ph,`Olá, ${String(r.customer_name||"").split(" ")[0]}! Aqui é do ${S.name}. Vimos sua avaliação do pedido #${r.orders.number} e queremos entender o que aconteceu pra melhorar. 🙏`)}">📲 Falar com o cliente</a>`:""}</div>`}).join("")||'<div class="empty">Nenhuma avaliação aqui ainda.</div>';
  };
  const avg=rv.length?rv.reduce((s,r)=>s+r.rating,0)/rv.length:0;
  const cnt=n=>rv.filter(r=>r.rating===n).length;
  m.innerHTML=`<div class="top"><h1>Avaliações</h1></div>
    <div class="stats"><div class="stat"><small>Nota média</small><b style="color:var(--y)">${rv.length?avg.toFixed(1).replace(".",","):"—"} ★</b></div><div class="stat"><small>Avaliações</small><b>${rv.length}</b></div>
      <div class="stat"><small>5 estrelas</small><b style="color:var(--green)">${cnt(5)}</b></div><div class="stat"><small>Nota 3 ou menos</small><b style="color:${rv.some(r=>r.rating<=3)?"var(--red)":"inherit"}">${rv.filter(r=>r.rating<=3).length}</b></div></div>
    <div class="card" style="margin-bottom:12px">${[5,4,3,2,1].map(n=>`<div class="row" style="flex-wrap:nowrap"><span style="width:28px">${n}★</span><div style="flex:1;height:8px;background:var(--card-2);border-radius:4px;overflow:hidden"><div style="height:100%;width:${rv.length?cnt(n)/rv.length*100:0}%;background:var(--y)"></div></div><span class="muted" style="width:30px;text-align:right">${cnt(n)}</span></div>`).join("")}</div>
    <div class="tabs">${[[0,"Todas"],["bad","Só as ruins (≤3)"],[5,"5★"],[4,"4★"],[3,"3★"],[2,"2★"],[1,"1★"]].map(([k,l])=>`<button data-f="${k}" aria-current="${f===k}">${l}</button>`).join("")}</div>
    <div class="grid g2" id="rl"></div>`;
  $$("[data-f]",m).forEach(b=>b.onclick=()=>{f=b.dataset.f==="bad"?"bad":+b.dataset.f;$$("[data-f]",m).forEach(x=>x.setAttribute("aria-current",x===b));draw()});
  draw();
};

/* ================= CUPONS ================= */
PAGES.cupons=async m=>{
  const cs=await q(sb.from("coupons").select("*").order("id",{ascending:false}));
  const KIND={percent:"% de desconto",fixed:"R$ de desconto",free_delivery:"Entrega grátis"};
  m.innerHTML=`<div class="top"><h1>Cupons de desconto</h1><button class="btn" id="nc">➕ Novo cupom</button></div>
    <div class="tw"><table><thead><tr><th>Código</th><th>Tipo</th><th class="num">Valor</th><th class="num">Pedido mín.</th><th class="num">Usos</th><th>Validade</th><th></th></tr></thead><tbody>
    ${cs.map(c=>`<tr><td><b>${esc(c.code)}</b> ${c.active?"":'<span class="pill p-inativo">Desativado</span>'}</td><td>${KIND[c.kind]}</td><td class="num">${c.kind==="percent"?(+c.value)+"%":c.kind==="fixed"?brl(c.value):"—"}</td><td class="num">${+c.min_order?brl(c.min_order):"—"}</td><td class="num">${c.uses}${c.max_uses?" / "+c.max_uses:""}</td><td>${c.expires_at?new Date(c.expires_at).toLocaleDateString("pt-BR"):"Sem validade"}</td><td class="num"><button class="btn o sm" data-e="${c.id}">Editar</button></td></tr>`).join("")||'<tr><td colspan="7" class="empty">Nenhum cupom ainda.</td></tr>'}</tbody></table></div>`;
  const F=[{k:"code",l:"Código (o cliente digita)"},{k:"kind",l:"Tipo",t:"select",o:Object.entries(KIND)},{k:"value",l:"Valor (% ou R$)",t:"money"},{k:"min_order",l:"Pedido mínimo (R$)",t:"money"},{k:"max_uses",l:"Limite de usos (vazio = sem limite)",t:"int"},{k:"expires",l:"Válido até (vazio = sem validade)"},{k:"active",l:"Ativo",t:"check"}];
  const edit=c=>{const v=c?{...c,expires:c.expires_at?c.expires_at.slice(0,10):""}:{kind:"percent",active:true};
    const dr=drawer(c?"Editar cupom":"Novo cupom",formHTML(F,v)+'<p class="err" id="e" hidden></p>',`${c?'<button class="btn r" id="del">Excluir</button>':""}<button class="btn" id="sv">Salvar</button>`);
    $("#f_expires",dr).type="date";
    $("#sv",dr).onclick=async()=>{const x=readForm(F,dr);x.code=(x.code||"").toUpperCase().replace(/\s/g,"");if(!x.code){$("#e",dr).hidden=false;$("#e",dr).textContent="Informe o código.";return}
      x.expires_at=x.expires?x.expires+"T23:59:59-03:00":null;delete x.expires;x.value=x.value??0;x.min_order=x.min_order??0;
      try{c?await q(sb.from("coupons").update(x).eq("id",c.id)):await q(sb.from("coupons").insert(x));closeDr();toast("Cupom salvo");PAGES.cupons(m)}catch(e){$("#e",dr).hidden=false;$("#e",dr).textContent=/unique|duplicate/i.test(e.message)?"Já existe um cupom com esse código.":e.message}};
    if(c)$("#del",dr).onclick=async e=>{if(!e.target.dataset.sure){e.target.dataset.sure=1;e.target.textContent="Confirmar exclusão";return}await q(sb.from("coupons").delete().eq("id",c.id));closeDr();PAGES.cupons(m)}};
  $("#nc").onclick=()=>edit(null); $$("[data-e]",m).forEach(b=>b.onclick=()=>edit(cs.find(c=>c.id==b.dataset.e)));
};

/* ================= PROMOÇÕES NO WHATSAPP =================
   Manda uma mensagem pra lista de clientes pela fila do WhatsApp.
   A extensão envia devagar (1 a cada ~1 min) pra o número da loja não ser bloqueado. */
PAGES.promocoes=async m=>{
  if(!OWNER()){m.innerHTML='<div class="card">Só o dono pode mandar promoções.</div>';return}
  const [cs,ords,fila]=await Promise.all([q(sb.from("customers").select("*").order("name").limit(5000)),
    q(sb.from("orders").select("customer_id,created_at").not("customer_id","is",null).neq("status","cancelado").order("created_at",{ascending:false}).limit(20000)),
    q(sb.from("wa_outbox").select("id,status,created_at,sent_at").eq("kind","promo").gte("created_at",new Date(Date.now()-3*864e5).toISOString()).limit(5000))]);
  const last={}, cnt={}; ords.forEach(o=>{if(!last[o.customer_id])last[o.customer_id]=o.created_at;cnt[o.customer_id]=(cnt[o.customer_id]||0)+1});
  const ok=cs.filter(c=>digits(c.phone).length>=10&&!c.no_promo);
  const pend=fila.filter(x=>x.status==="pendente"||x.status==="enviando").length, sent=fila.filter(x=>x.status==="enviado").length;
  const days=c=>last[c.id]?(Date.now()-new Date(last[c.id]))/864e5:9999;
  const KEY="gb_promo_txt"; let saved=""; try{saved=localStorage.getItem(KEY)||""}catch{}
  m.innerHTML=`<div class="top"><h1>📣 Promoções no WhatsApp</h1></div>
    <div class="stats"><div class="stat"><small>Clientes salvos</small><b>${cs.length}</b></div><div class="stat"><small>Podem receber</small><b>${ok.length}</b></div>
      <div class="stat"><small>Na fila agora</small><b style="color:${pend?"var(--y)":"inherit"}">${pend}</b></div><div class="stat"><small>Enviadas (3 dias)</small><b>${sent}</b></div></div>
    ${pend?`<p class="alert" style="margin:0 0 12px">📤 Enviando ${pend} mensagem(ns), uma por minuto mais ou menos (~${Math.ceil(pend*1.1)} min). Deixe o computador com o WhatsApp da loja ligado. <button class="btn r sm" id="cx" style="margin-left:8px">Parar o envio</button></p>`:""}
    <div class="grid g2"><div class="card grid">
      <label class="fld"><span>Pra quem mandar</span><select class="in" id="pa">
        <option value="todos">Todos os clientes</option><option value="ativos">Quem comprou nos últimos 30 dias</option>
        <option value="sumidos">Quem não compra há mais de 30 dias</option><option value="fieis">Clientes fiéis (3 pedidos ou mais)</option><option value="novos">Quem só comprou 1 vez</option></select></label>
      <label class="fld"><span>Só deste bairro (opcional)</span><input class="in" id="pb" placeholder="Deixe vazio pra todos os bairros"></label>
      <label class="fld"><span>Mensagem · use {nome} pro primeiro nome do cliente</span><textarea class="in" id="pt" rows="7" placeholder="Ex.: Oi, {nome}! 🍺 Hoje tem Heineken 600 ml por R$ 9,99 no ${esc(S.name||"")}. Peça pelo link 👇">${esc(saved)}</textarea></label>
      <label class="chk"><input type="checkbox" id="pl" checked> Colocar o link do cardápio no fim</label>
      <button class="btn" id="go">Enviar</button>
      <p class="muted" style="margin:0;font-size:12.5px">⚠️ Pra proteger o número da loja, a mensagem sai <b>devagar, uma por vez</b>, pelo computador com a extensão do WhatsApp (das 8h às 21h). Evite mandar pra mais de 200 pessoas por dia e não mande promoção todo dia: se muita gente denunciar como spam, o WhatsApp pode bloquear o número.</p>
    </div>
    <div class="card"><b>Como fica</b><div id="pv" style="white-space:pre-wrap;margin-top:8px;padding:10px;border-radius:10px;background:rgba(61,220,132,.10)"></div>
      <p class="muted" id="pc" style="margin:10px 0 0"></p><div id="pn" style="max-height:260px;overflow:auto;margin-top:6px;font-size:12.5px"></div></div></div>`;
  const pick=()=>{const a=$("#pa").value,b=$("#pb").value.trim().toLowerCase();
    return ok.filter(c=>(a==="todos"||(a==="ativos"&&days(c)<=30)||(a==="sumidos"&&days(c)>30)||(a==="fieis"&&(cnt[c.id]||0)>=3)||(a==="novos"&&(cnt[c.id]||0)===1))&&(!b||(c.neighborhood||"").toLowerCase().includes(b)))};
  const text=c=>{const t=$("#pt").value.trim().replace(/\{nome\}/gi,String(c.name||"").trim().split(/\s+/)[0]||"");
    return t+($("#pl").checked?"\n\n👉 "+STORE_URL():"")+"\n\n_Não quer receber promoções? É só responder NÃO._"};
  const upd=()=>{const L=pick();$("#pv").textContent=$("#pt").value.trim()?text(L[0]||{name:"Maria"}):"Escreva a mensagem ao lado.";
    $("#pc").innerHTML=`<b>${L.length}</b> cliente(s) vão receber${L.length>200?' · <b style="color:var(--red)">muita gente pra um dia só</b>':""}`;
    $("#pn").innerHTML=L.slice(0,200).map(c=>`<div class="line"><span>${esc(c.name)} <span class="muted">${esc(c.neighborhood||"")}</span></span><span class="muted">${esc(c.phone)}</span></div>`).join("")};
  ["#pa","#pb","#pt","#pl"].forEach(k=>{$(k).oninput=upd;$(k).onchange=upd}); upd();
  if($("#cx"))$("#cx").onclick=async()=>{if(!confirm("Parar as mensagens que ainda não saíram?"))return;await q(sb.from("wa_outbox").update({status:"erro",error:"cancelado"}).eq("kind","promo").eq("status","pendente"));toast("Envio parado");PAGES.promocoes(m)};
  $("#go").onclick=async()=>{const L=pick();if(!$("#pt").value.trim()){toast("Escreva a mensagem");return}if(!L.length){toast("Ninguém nesse filtro");return}
    if(!confirm(`Mandar a promoção pra ${L.length} cliente(s)?\n\nVai sair uma por minuto, mais ou menos (~${Math.ceil(L.length*1.1)} min). O computador com o WhatsApp da loja precisa ficar ligado.`))return;
    try{localStorage.setItem(KEY,$("#pt").value)}catch{}
    $("#go").disabled=true;$("#go").textContent="Colocando na fila…";
    const rows=L.map(c=>({phone:digits(c.phone),text:text(c),kind:"promo"}));
    for(let i=0;i<rows.length;i+=200) await q(sb.from("wa_outbox").insert(rows.slice(i,i+200)));
    toast(`📣 ${rows.length} mensagens na fila`);PAGES.promocoes(m)};
};

/* ================= FIDELIDADE ================= */
PAGES.fidelidade=async m=>{
  const top=await q(sb.from("customers").select("id,name,phone,loyalty_points").gt("loyalty_points",0).order("loyalty_points",{ascending:false}).limit(50));
  const F=[{k:"loyalty_enabled",l:"Programa de fidelidade ligado",t:"check"},{k:"loyalty_points_per_real",l:"Pontos ganhos a cada R$ 1,00",t:"money"},{k:"loyalty_reward_points",l:"Pontos pra ganhar o prêmio",t:"int"},{k:"loyalty_reward_text",l:"Prêmio (ex.: R$ 10 de desconto, 1 gelo grátis)"}];
  m.innerHTML=`<div class="top"><h1>Fidelidade</h1></div><div class="grid g2"><div class="card grid">${formHTML(F,S)}<p class="muted" style="margin:0">O cliente ganha pontos quando o pedido é marcado como <b>Concluído</b>. Pra dar o prêmio, abra o cliente em Clientes e tire os pontos usados.</p><button class="btn" id="sv">Salvar</button></div>
    <div class="card"><b>Clientes com mais pontos</b>${top.map(c=>`<div class="line"><span>${esc(c.name)} <span class="muted">${esc(c.phone||"")}</span></span><b style="color:${c.loyalty_points>=S.loyalty_reward_points?"var(--green)":"inherit"}">${c.loyalty_points} pts${c.loyalty_points>=S.loyalty_reward_points?" 🏆":""}</b></div>`).join("")||'<p class="muted">Ninguém com pontos ainda.</p>'}</div></div>`;
  $("#sv").onclick=async()=>{const v=readForm(F,m);v.loyalty_points_per_real=v.loyalty_points_per_real??1;v.loyalty_reward_points=v.loyalty_reward_points??100;await q(sb.from("store_settings").update(v).eq("id",SID()));Object.assign(S,v);toast("Salvo")};
};

/* ================= ESTOQUE ================= */
PAGES.estoque=async m=>{
  const prods=await q(sb.from("products").select("*").order("name"));
  const MOV=!OWNER()&&can("inventario");                       // funcionário que pode lançar entrada/saída
  const reload=()=>PAGES.estoque(m);
  let term="", all=false;
  const draw=()=>{
    const kids=id=>prods.filter(x=>x.stock_parent_id===id);
    const list=prods.filter(p=>!p.stock_parent_id&&(all||p.track_stock)&&(!term||p.name.toLowerCase().includes(term)||(p.barcode&&String(p.barcode)===term.trim())||kids(p.id).some(k=>k.name.toLowerCase().includes(term)||(k.barcode&&String(k.barcode)===term.trim()))));
    const sugg=OWNER()?autoLinks():[];
    const low=prods.filter(p=>p.track_stock&&+p.stock_qty<=+p.stock_min);
    $("#er").innerHTML=`<div class="stats"><div class="stat"><small>Produtos controlados</small><b>${prods.filter(p=>p.track_stock).length}</b></div><div class="stat"><small>Abaixo do mínimo</small><b style="color:${low.length?"var(--red)":"inherit"}">${low.length}</b></div>${OWNER()?`<div class="stat"><small>Valor em estoque (custo)</small><b>${brl(prods.filter(p=>p.track_stock).reduce((s,p)=>s+Math.max(0,+p.stock_qty)*(+p.cost_price||0),0))}</b></div>`:""}</div>
      ${sugg.length?`<div class="alert" style="margin-bottom:12px"><b>📦 Achei ${sugg.length} fardo(s) que podem usar o estoque da unidade</b> (ex.: "${esc(sugg[0].kid.name)}" → ${+sugg[0].f} un de "${esc(sugg[0].par.name)}"). <button class="btn sm" id="al" style="margin-left:6px">Ver e ligar</button></div>`:""}
      ${!prods.some(p=>p.track_stock)?'<p class="alert">Nenhum produto com estoque controlado ainda. Marque "Mostrar todos" abaixo e clique em <b>Controlar</b> nos produtos que quiser acompanhar.</p>':""}
      <div class="tw"><table><thead><tr><th>Produto</th><th class="num">Estoque</th><th class="num">Mínimo</th><th></th></tr></thead><tbody>${list.slice(0,300).map(p=>`<tr><td>${esc(p.name)} ${p.track_stock&&+p.stock_qty<=+p.stock_min?'<span class="pill p-cancelado">Repor</span>':""}${kids(p.id).map(k=>`<div class="muted" style="font-size:12px">↳ ${esc(k.name)} tira ${+k.stock_factor} un${p.track_stock?` · dá <b>${Math.max(0,Math.floor(+p.stock_qty/(+k.stock_factor||1)))}</b>`:""}</div>`).join("")}</td><td class="num"><b>${p.track_stock?+p.stock_qty:"—"}</b></td><td class="num">${p.track_stock?+p.stock_min:"—"}</td>
        <td class="num">${!OWNER()?(p.track_stock?`${MOV?`<button class="btn sm" data-in="${p.id}">Entrada</button> <button class="btn o sm" data-out="${p.id}">Saída</button> `:""}<button class="btn o sm" data-hi="${p.id}">Histórico</button>`:""):p.track_stock?`<button class="btn sm" data-in="${p.id}">Entrada</button> <button class="btn o sm" data-out="${p.id}">Saída</button> <button class="btn o sm" data-aj="${p.id}">Ajustar</button> <button class="btn o sm" data-hi="${p.id}">Histórico</button>`:`<button class="btn sm" data-in="${p.id}">Entrada</button> <button class="btn o sm" data-tr="${p.id}">Controlar</button>`}</td></tr>`).join("")||'<tr><td colspan="4" class="empty">Nada aqui.</td></tr>'}</tbody></table></div>`;
    if($("#al",m))$("#al",m).onclick=()=>{const dr=drawer("Ligar fardos ao estoque da unidade",`<p class="muted" style="margin:0">Cada fardo vendido vai tirar as unidades do estoque do produto da direita. Desmarque o que não estiver certo.</p>
      ${sugg.map((s,i)=>`<label class="chk" style="font-weight:500;align-items:flex-start"><input type="checkbox" data-l="${i}" checked> <span><b>${esc(s.kid.name)}</b><br><span class="muted">tira ${+s.f} un de</span> ${esc(s.par.name)}</span></label>`).join("")}`,`<button class="btn" id="lk">Ligar selecionados</button>`);
      $("#lk",dr).onclick=async()=>{const pick=$$("[data-l]",dr).filter(x=>x.checked).map(x=>sugg[+x.dataset.l]);$("#lk",dr).disabled=true;
        for(const s of pick){await q(sb.from("products").update({stock_parent_id:s.par.id,stock_factor:s.f,track_stock:false}).eq("id",s.kid.id));Object.assign(s.kid,{stock_parent_id:s.par.id,stock_factor:s.f,track_stock:false})}
        closeDr();toast(pick.length+" fardo(s) ligado(s)");draw()}};
    $$("[data-tr]",m).forEach(b=>b.onclick=async()=>{await q(sb.from("products").update({track_stock:true}).eq("id",+b.dataset.tr));prods.find(p=>p.id==b.dataset.tr).track_stock=true;draw();toast("Agora é só lançar a entrada")});
    $$("[data-in]",m).forEach(b=>b.onclick=()=>stockEntryDrawer(prods,prods.find(x=>x.id==b.dataset.in),reload));
    $$("[data-out]",m).forEach(b=>b.onclick=()=>stockExitDrawer(prods,prods.find(x=>x.id==b.dataset.out),reload));
    $$("[data-aj]",m).forEach(b=>b.onclick=()=>{const isIn=false,p=prods.find(x=>x.id==b.dataset.aj);
      const dr=drawer((isIn?"Entrada de estoque · ":"Ajustar estoque · ")+esc(p.name),`<p class="muted">Estoque atual: <b>${+p.stock_qty}</b></p><label class="fld"><span>${isIn?"Quantidade que chegou":"Quantidade correta agora (contagem)"}</span><input class="in" id="qq" inputmode="decimal"></label>${isIn?`<label class="fld"><span>Preço de custo por unidade (opcional)</span><input class="in" id="cp" inputmode="decimal" value="${money(p.cost_price)}"></label><label class="fld"><span>📅 Validade deste lote (opcional · avisa antes de vencer)</span><input class="in" id="vl" type="date"></label>`:""}<label class="fld"><span>Observação</span><input class="in" id="ob" placeholder="${isIn?"Ex.: compra no atacado":"Ex.: contagem do mês"}"></label>${isIn?"":`<label class="fld"><span>Estoque mínimo</span><input class="in" id="mn" inputmode="decimal" value="${+p.stock_min}"></label>`}`,`<button class="btn" id="sv">Salvar</button>`);
      $("#sv",dr).onclick=async()=>{const v=num($("#qq",dr).value);if(v==null){toast("Informe a quantidade");return}
        const novo=isIn?+p.stock_qty+v:v, diff=novo-p.stock_qty, upd={stock_qty:novo};
        if(isIn&&num($("#cp",dr).value)!=null)upd.cost_price=num($("#cp",dr).value); if(!isIn&&num($("#mn",dr).value)!=null)upd.stock_min=num($("#mn",dr).value);
        await q(sb.from("products").update(upd).eq("id",p.id)); if(diff) await q(sb.from("stock_movements").insert({product_id:p.id,kind:isIn?"entrada":"ajuste",qty:diff,description:$("#ob",dr).value.trim()||null}));
        if(isIn&&$("#vl",dr).value){const r=await sb.from("product_lots").insert({product_id:p.id,qty:v,expires_on:$("#vl",dr).value,note:$("#ob",dr).value.trim()||null,created_by_name:ME.name});if(r.error)toast("Rode a parte 19 do banco pra guardar a validade")}
        Object.assign(p,upd);closeDr();draw();toast("Estoque atualizado")}});
    $$("[data-hi]",m).forEach(b=>b.onclick=async()=>{const p=prods.find(x=>x.id==b.dataset.hi);const mv=await q(sb.from("stock_movements").select("*").eq("product_id",p.id).order("created_at",{ascending:false}).limit(100));
      drawer("Histórico · "+esc(p.name),mv.map(x=>`<div class="line"><span>${dt(x.created_at)} · ${({entrada:"Entrada",saida:"Saída",ajuste:"Ajuste",venda:"Venda"})[x.kind]}${x.description?" · "+esc(x.description):""}${x.created_by_name?` <span class="muted">(${esc(x.created_by_name)})</span>`:""}</span><b style="color:${+x.qty<0?"var(--red)":"var(--green)"}">${+x.qty>0?"+":""}${+x.qty}</b></div>`).join("")||'<p class="muted">Sem movimentações.</p>')});
  };
  function autoLinks(){
    const nm=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/\s+/g," ").trim();
    const out=[];
    prods.forEach(k=>{if(k.stock_parent_id)return;const mm=String(k.name).match(/^\s*(\d+)\s*x\s*(.+)$/i);if(!mm)return;
      const par=prods.find(x=>x.id!==k.id&&!x.stock_parent_id&&nm(x.name)===nm(mm[2]));if(par&&+mm[1]>1)out.push({kid:k,par,f:+mm[1]})});
    return out;
  }
  m.innerHTML=`<div class="top"><h1>Estoque${OWNER()||MOV?"":' <small class="muted" style="font-size:13px">· só consulta</small>'}</h1><div class="row"><input class="in" id="eq" placeholder="Buscar produto ou código de barras…" style="width:240px"><label class="chk"><input type="checkbox" id="ea"> Mostrar todos</label></div></div>
    ${OWNER()||MOV?`<div class="row" style="margin-bottom:12px"><button class="btn" id="ein">📥 Entrada de mercadoria</button><button class="btn o" id="eout">📤 Saída (quebra, vencido…)</button>${OWNER()?`<button class="btn o" id="ehist">🧾 Compras</button><label class="chk" style="margin-left:auto" title="Quando o estoque zera, o produto aparece como esgotado no cardápio. Quando chega mercadoria, volta a vender sozinho."><input type="checkbox" id="eauto" ${S.auto_out_of_stock!==false?"checked":""}> Em falta automático ao zerar</label>`:""}</div>`:""}<div id="er"></div>`;
  $("#eq").oninput=e=>{term=e.target.value.toLowerCase();draw()}; $("#ea").onchange=e=>{all=e.target.checked;draw()};
  if($("#ein"))$("#ein").onclick=()=>stockEntryDrawer(prods,null,reload);
  if($("#eout"))$("#eout").onclick=()=>stockExitDrawer(prods,null,reload);
  if($("#ehist"))$("#ehist").onclick=()=>stockEntriesDrawer();
  if($("#eauto"))$("#eauto").onchange=async e=>{if(!await stockAutoOutToggle(e.target.checked))e.target.checked=!e.target.checked};
  draw();
};

/* ================= CAIXA ================= */
/* caixa offline: busca no servidor; se a internet caiu, usa o que está guardado neste computador */
async function cxq(p){const {data,error}=await p;if(error){if(OFF.isNetErr(error)){OFF.set(false);const e=new Error("Sem internet");e.offline=true;throw e}console.error(error);toast("Erro: "+error.message);throw error}return data}
const cxKey=(o)=>o.uuid?"u"+o.uuid:"s"+o.id;
PAGES.caixa=async m=>{
  const KK=k=>OFF.K(k,SID());
  let open=null;
  if(!OFF.isOff()){
    try{await OFF.sync();
      const o=(await cxq(sb.from("cash_sessions").select("*").is("closed_at",null).order("opened_at",{ascending:false}).limit(1)))[0];
      open=o?{...o,uuid:o.client_uuid||null}:null;
      await OFF.kvSet(KK("cur"),open?{id:open.id,uuid:open.uuid,opened_at:open.opened_at,operator:open.operator,opening_amount:open.opening_amount,user_id:open.user_id,opened_by:open.opened_by,closed_at:null}:null);
    }catch(e){if(!e.offline)throw e}
  }
  if(OFF.isOff()){const cur=await OFF.kvGet(KK("cur"));open=cur&&!cur.closed_at?cur:null}
  const email=ME.email||"";
  if(!open){
    let past=[];
    if(!OFF.isOff()){try{past=await cxq(sb.from("cash_sessions").select("*").not("closed_at","is",null).order("opened_at",{ascending:false}).limit(30));await OFF.kvSet(KK("past"),past)}catch(e){if(!e.offline)throw e}}
    if(OFF.isOff()) past=(await OFF.kvGet(KK("past")))||[];
    const loc=((await OFF.kvGet(KK("turnos")))||[]).filter(t=>!past.some(x=>(x.client_uuid&&x.client_uuid===t.uuid)||(t.id&&x.id===t.id)));
    past=loc.concat(past).sort((a,b)=>new Date(b.opened_at)-new Date(a.opened_at)).slice(0,30);
    if(!OWNER()) past=past.filter(s=>s.user_id?s.user_id===ME.id:s.operator===ME.name).slice(0,10);
    m.innerHTML=`<div class="top"><h1>Caixa</h1></div><div class="grid g2"><div class="card grid" style="align-content:start"><b style="font-size:16px">🔒 Caixa fechado · abrir turno</b>${OFF.isOff()?'<p class="alert" style="margin:0">🔴 Sem internet: o turno abre neste computador e vai pro sistema quando a internet voltar.</p>':""}
        <label class="fld"><span>Quem está abrindo o caixa (funcionário)</span><input class="in" id="op" placeholder="Ex.: João" value="${esc(ME.name||"")}" ${OWNER()?"":"readonly"}></label>
        <label class="fld"><span>Dinheiro na gaveta pra começar (troco)</span><input class="in" id="oa" inputmode="decimal" placeholder="0,00"></label>
        <p class="err" id="e" hidden></p><button class="btn" id="abx">🔓 Abrir caixa</button>
        <p class="muted" style="margin:0;font-size:12px">Com o caixa aberto aparece a tela de venda no balcão, com todos os produtos.</p></div>
      <div class="card"><b>Turnos anteriores</b>${past.map(s=>{const dif=s.expected_amount!=null?+s.closing_amount-+s.expected_amount:null;return `<div class="line"><span>👤 ${esc(s.operator||"—")} · ${dt(s.opened_at)} → ${hm(s.closed_at)}${s._local?' · <small class="muted">offline</small>':""}</span><span style="text-align:right"><b>${brl(s.closing_amount)}</b>${dif!=null&&Math.abs(dif)>=0.01?`<div style="font-size:12px;color:${dif<0?"var(--red)":"var(--green)"}">${dif<0?"faltou":"sobrou"} ${brl(Math.abs(dif))}</div>`:""}</span></div>`}).join("")||'<p class="muted">Nenhum ainda.</p>'}</div></div>`;
    $("#abx").onclick=async()=>{const op=$("#op").value.trim();if(!op){$("#e").hidden=false;$("#e").textContent="Informe quem está abrindo o caixa.";return}
      try{localStorage.setItem("gb_operador",op)}catch{}
      $("#abx").disabled=true;
      const oa=num($("#oa").value)||0;
      if(OFF.isOff()){const ses={id:null,uuid:OFF.uuid(),opened_at:new Date().toISOString(),operator:op,opening_amount:oa,user_id:ME.id,opened_by:email,closed_at:null,_local:true};
        await OFF.add("session",{opened_at:ses.opened_at,operator:op,opening_amount:oa,opened_by:email,user_id:ME.id},{uuid:ses.uuid});
        await OFF.kvSet(KK("cur"),ses);toast("Caixa aberto (offline) · bom turno, "+op+"!");PAGES.caixa(m);return}
      try{await cxq(sb.from("cash_sessions").insert({opening_amount:oa,operator:op,opened_by:email}));toast("Caixa aberto · bom turno, "+op+"!");PAGES.caixa(m)}
      catch(err){if(err.offline){$("#abx").disabled=false;toast("🔴 A internet caiu. Toque em Abrir caixa de novo (vai abrir offline).");return}$("#abx").disabled=false;$("#e").hidden=false;$("#e").textContent="Não foi possível abrir: "+err.message+(/operator|column/i.test(err.message)?" · rode a parte 8 do banco no Supabase.":"")}};
    return;
  }
  // ---------- caixa de outra pessoa ainda aberto ----------
  const isMine=open.user_id?open.user_id===ME.id:(open.operator||"")===ME.name;
  if(!isMine&&!m._force){
    m.innerHTML=`<div class="top"><h1>Caixa</h1></div><div class="card grid" style="max-width:560px"><b style="font-size:17px">⚠️ O caixa de ${esc(open.operator||"outra pessoa")} ainda está aberto</b>
      <p class="muted" style="margin:0">Aberto em ${dt(open.opened_at)}. Pra você abrir o seu caixa, o turno anterior precisa ser fechado (contar o dinheiro da gaveta).</p>
      <div class="row"><button class="btn r" id="fo">🔒 Contar e fechar o caixa de ${esc(open.operator||"")}</button>${OWNER()?`<button class="btn o" id="vo">Ver / vender nesse caixa</button>`:""}</div></div>`;
    $("#fo").onclick=()=>{m._force="close";PAGES.caixa(m)};
    if($("#vo"))$("#vo").onclick=()=>{m._force="view";PAGES.caixa(m)};
    return;
  }
  const forceClose=m._force==="close"; m._force=null;
  // ---------- caixa aberto: PDV ----------
  let cats,prods,custs,allP;
  if(!OFF.isOff()){try{[cats,prods,custs,allP]=await Promise.all([cxq(sb.from("categories").select("id,name").eq("active",true).order("sort_order")),
    cxq(sb.from("products").select("*").eq("status","ativo").order("name")),
    cxq(sb.from("customers").select("id,name,phone").order("name").limit(3000)),
    cxq(sb.from("products").select("id,stock_qty,track_stock"))]);
    OFF.kvSet(KK("snap"),{cats,prods,custs,allP,at:new Date().toISOString()})}catch(e){if(!e.offline)throw e}}
  if(OFF.isOff()&&!prods){const sn=await OFF.kvGet(KK("snap"));
    if(!sn){m.innerHTML=`<div class="top"><h1>Caixa</h1></div><div class="card" style="max-width:560px"><b>🔴 Sem internet</b><p class="muted">Este computador ainda não guardou a lista de produtos. Isso acontece sozinho na primeira vez que o caixa é aberto <b>com internet</b> aqui.</p></div>`;return}
    ({cats,prods,custs,allP}=sn)}
  const saveSnap=()=>OFF.kvSet(KK("snap"),{cats,prods,custs,allP,at:new Date().toISOString()});
  const SEE=can("resumo");   // funcionário sem essa permissão fecha o caixa "às cegas" (não vê o valor esperado)
  const PM=[...new Set(["Pix","Dinheiro","Cartão de crédito","Cartão de débito"].concat(S.payment_methods||[]))].concat(can("fiado_vender")?["Fiado"]:[]);
  const ico=x=>/pix/i.test(x)?"⚡":/dinheiro/i.test(x)?"💵":/fiado/i.test(x)?"📒":"💳";
  let cart=[], term="", cat="", pay="Dinheiro", troco="", disc=window.__gbTroca?money(window.__gbTroca.amount):"", cli=null, printIt=!!(window.PRN&&PRN.cfg().balcao!=="nunca"), split=false, parts=[];
  const r2=v=>Math.round(v*100)/100;
  const paid=()=>r2(parts.reduce((s,x)=>s+(num(x.v)||0),0));
  const cashPart=()=>r2(parts.filter(x=>/dinheiro/i.test(x.m)).reduce((s,x)=>s+(num(x.v)||0),0));
  const hasFiado=()=>split?parts.some(x=>/fiado/i.test(x.m)):pay==="Fiado";
  const PROMO=!!S.promos_no_balcao;   // promoções só no cardápio (padrão)
  const base=p=>PROMO&&p.promo_price!=null&&+p.promo_price<+p.price?+p.promo_price:+p.price;
  const pr=p=>{if(!PROMO)return +p.price;const qn=cart.filter(i=>i.p===p).reduce((s,i)=>s+i.n,0);let b=base(p);(p.price_tiers||[]).forEach(x=>{if(qn>=x.min_qty&&+x.price<b)b=+x.price});return b};
  const sub=()=>cart.reduce((s,i)=>s+pr(i.p)*i.n,0), tot=()=>Math.max(0,sub()-(num(disc)||0));
  const stockOf=p=>{if(p.stock_parent_id){const par=allP.find(x=>x.id===p.stock_parent_id);return par&&par.track_stock?Math.floor(+par.stock_qty/(+p.stock_factor||1)):null}return p.track_stock?+p.stock_qty:null};
  const SK=cxKey(open);
  async function summary(){
    let ords=null,mv=null,fresh=false;
    if(!OFF.isOff()){try{[ords,mv]=await Promise.all([cxq(sb.from("orders").select("*").gte("created_at",open.opened_at).neq("status","cancelado").order("created_at",{ascending:false})),open.id?cxq(sb.from("cash_movements").select("*").eq("session_id",open.id).order("created_at",{ascending:false})):[]]);
      OFF.kvSet(KK("sm:"+SK),{ords,mv});fresh=true}catch(e){if(!e.offline)throw e}}
    if(!ords){const sn=(await OFF.kvGet(KK("sm:"+SK)))||{ords:[],mv:[]};ords=sn.ords||[];mv=sn.mv||[]}
    // junta o que foi lançado offline neste computador e ainda não apareceu no sistema
    const so=new Set(ords.map(o=>o.client_uuid).filter(Boolean)), sm=new Set(mv.map(x=>x.client_uuid).filter(Boolean));
    const lv=((await OFF.kvGet(KK("lv:"+SK)))||[]).filter(o=>!so.has(o.client_uuid)), lm=((await OFF.kvGet(KK("lm:"+SK)))||[]).filter(x=>!sm.has(x.client_uuid));
    if(fresh){OFF.kvSet(KK("lv:"+SK),lv);OFF.kvSet(KK("lm:"+SK),lm)}   // o que já chegou no sistema sai da lista local
    ords=lv.concat(ords).sort((a,b)=>new Date(b.created_at)-new Date(a.created_at)); mv=lm.concat(mv).sort((a,b)=>new Date(b.created_at)-new Date(a.created_at));
    const done=ords.filter(o=>o.status==="concluido");
    const byPay={}; done.forEach(o=>{const ps=Array.isArray(o.payments)&&o.payments.length?o.payments:[{method:o.payment_method||"—",amount:+o.total}];ps.forEach(x=>byPay[x.method]=(byPay[x.method]||0)+ +x.amount)});
    const cash=Object.entries(byPay).filter(([k])=>/dinheiro/i.test(k)).reduce((s,[,v])=>s+v,0);
    const sumK=k=>mv.filter(x=>x.kind===k).reduce((s,x)=>s+ +x.amount,0);
    const expected=+open.opening_amount+cash+sumK("entrada")+sumK("suprimento")-sumK("saida")-sumK("sangria");
    return {ords,done,byPay,mv,expected,pending:ords.filter(o=>o.status!=="concluido")};
  }
  let SM=await summary();
  if(window.__gbTroca){toast(`🔄 Troca do pedido #${window.__gbTroca.number}: desconto de ${brl(window.__gbTroca.amount)} já lançado. Passe os produtos novos.`);window.__gbTroca=null}
  const KL={entrada:"Entrada",saida:"Saída / despesa",sangria:"Sangria (retirada)",suprimento:"Suprimento (reforço)"};
  const draw=()=>{
    const list=prods.filter(p=>(!cat||String(p.category_id)===cat)&&(!term||p.name.toLowerCase().includes(term)||(p.barcode&&String(p.barcode).includes(term)))).slice(0,120);
    const t=tot(), isCash=/dinheiro/i.test(pay), tr=num(troco); window.__cxBusy=cart.length>0;
    m.innerHTML=`<div class="top"><div><h1>Caixa · venda no balcão${OFF.isOff()?' <span class="pill p-cancelado" style="vertical-align:middle">🔴 OFFLINE</span>':""}</h1><div class="muted">🟢 Aberto por <b>${esc(open.operator||"—")}</b> desde ${dt(open.opened_at)} · ${SM.done.length} venda(s)${SEE?` · <b style="color:var(--y)">${brl(SM.done.reduce((s,o)=>s+ +o.total,0))}</b>`:""}</div></div>
      <div class="row"><button class="btn o" id="prnb">${PRN.badge()}</button><button class="btn o" id="mvl">📋 Movimentação</button><button class="btn o" id="mvb">💸 Sangria / suprimento</button><button class="btn o" id="swc">🔄 Trocar usuário</button><button class="btn r" id="fc">🔒 Fechar caixa</button></div></div>
    <div class="cat2" style="grid-template-columns:minmax(0,1fr) 380px">
      <div class="grid" style="align-content:start;gap:10px">
        <div class="row" style="flex-wrap:nowrap"><input class="in" id="ps" placeholder="🔍 Buscar produto ou passar o código de barras…" value="${esc(term)}" autocomplete="off">${matchMedia("(pointer:coarse)").matches?`<button class="btn o" id="cam" title="Ler código com a câmera">📷</button>`:""}</div>
        <div class="tabs" style="margin:0"><button data-c="" aria-current="${!cat}">Todos</button>${cats.map(c=>`<button data-c="${c.id}" aria-current="${String(c.id)===cat}">${esc(c.name)}</button>`).join("")}</div>
        <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:8px">${list.map(p=>{const st=stockOf(p),inC=cart.find(i=>i.p===p);return `<button class="card" data-a="${p.id}" style="text-align:left;padding:8px;display:grid;gap:4px;${inC?"border-color:var(--y)":""}">
          ${p.image_url?`<img src="${esc(p.image_url)}" alt="" style="width:100%;aspect-ratio:1;object-fit:cover;border-radius:8px;max-width:100%">`:`<div style="aspect-ratio:1;border-radius:8px;background:var(--card-2);display:grid;place-items:center;color:var(--y);font-weight:900">GB</div>`}
          <b style="font-size:12.5px;line-height:1.2">${esc(p.name)}</b><span class="price">${brl(base(p))}</span>
          <span class="muted" style="font-size:11px">${st!=null?`Estoque: <b style="color:${st<=0?"var(--red)":"inherit"}">${st}</b>`:""}${inC?` · <b style="color:var(--y)">${inC.n} na venda</b>`:""}</span></button>`}).join("")||'<p class="muted">Nada encontrado.</p>'}</div></div>
      <div class="card grid" style="align-content:start;position:sticky;top:12px">
        <b style="font-size:16px">🧾 Venda atual</b>
        ${cart.map((i,k)=>`<div class="line"><div style="min-width:0"><b>${esc(i.p.name)}</b><div class="muted" style="font-size:12px">${brl(pr(i.p))} cada${pr(i.p)<base(i.p)?' · <span style="color:var(--green)">atacado</span>':""}</div></div><div class="row" style="flex-wrap:nowrap"><button class="icb" data-m="${k}" aria-label="Menos">−</button><input class="in" data-q="${k}" inputmode="numeric" value="${i.n}" title="Clique e digite a quantidade" style="width:52px;text-align:center;padding:6px 4px;font-weight:800"><button class="icb" data-p="${k}" aria-label="Mais">+</button><button class="icb" data-rm="${k}" aria-label="Tirar da venda" title="Tirar da venda">🗑</button><span style="width:74px;text-align:right">${brl(pr(i.p)*i.n)}</span></div></div>`).join("")||'<p class="muted" style="margin:0">Toque nos produtos pra adicionar.</p>'}
        <div class="line"><span class="muted">Subtotal</span><span>${brl(sub())}</span></div>
        ${can("desconto")?`<label class="row" style="flex-wrap:nowrap"><span class="muted" style="flex:1">Desconto (R$)</span><input class="in" id="ds" inputmode="decimal" style="width:110px" value="${esc(disc)}" placeholder="0,00"></label>`:""}
        <div class="line big"><span>Total</span><span class="price">${brl(t)}</span></div>
        <div class="row" style="justify-content:space-between"><b style="font-size:13px">${split?"Pagamento dividido · toque pra adicionar cada parte":"Forma de pagamento"}</b><button class="btn o sm" id="spl">${split?"↩ Uma forma só":"➗ Dividir pagamento"}</button></div>
        <div class="grid" style="grid-template-columns:1fr 1fr;gap:6px">${PM.map(x=>`<button class="btn ${!split&&x===pay?"":"o"} sm" data-pay="${esc(x)}">${ico(x)} ${esc(x)}</button>`).join("")}</div>
        ${split?`${parts.map((x,k)=>`<div class="row" style="flex-wrap:nowrap"><span style="flex:1">${ico(x.m)} ${esc(x.m)}</span><input class="in" data-pv="${k}" inputmode="decimal" style="width:110px" value="${esc(x.v)}"><button class="icb" data-px="${k}" aria-label="Tirar">✕</button></div>`).join("")||'<p class="muted" style="margin:0;font-size:12px">Ex.: R$ 100 → toque em 💵 Dinheiro, digite 50; depois toque em ⚡ Pix (o resto entra sozinho).</p>'}
          ${parts.length?(Math.abs(paid()-t)<0.01?'<p class="ok" style="margin:0">✓ Pagamento fechou certinho</p>':paid()<t?`<p class="err" style="margin:0">Falta ${brl(t-paid())}</p>`:`<p class="err" style="margin:0">Passou ${brl(paid()-t)} do total</p>`):""}
          ${cashPart()>0?`<label class="row" style="flex-wrap:nowrap"><span class="muted" style="flex:1">Recebeu em dinheiro (pra troco)</span><input class="in" id="tr" inputmode="decimal" style="width:110px" value="${esc(troco)}" placeholder="0,00"></label>${tr>cashPart()?`<div class="line big" style="color:var(--green)"><span>Troco</span><span>${brl(tr-cashPart())}</span></div>`:""}`:""}`:""}
        ${!split&&isCash?`<label class="row" style="flex-wrap:nowrap"><span class="muted" style="flex:1">Cliente pagou com</span><input class="in" id="tr" inputmode="decimal" style="width:110px" value="${esc(troco)}" placeholder="0,00"></label>
          <div class="row">${[10,20,50,100].filter(v=>v>=t).slice(0,4).map(v=>`<button class="btn o sm" data-v="${v}">${brl(v)}</button>`).join("")}</div>
          ${tr>t?`<div class="line big" style="color:var(--green)"><span>Troco</span><span>${brl(tr-t)}</span></div>`:tr&&tr<t?`<p class="err" style="margin:0">Faltam ${brl(t-tr)}</p>`:""}`:""}
        <div class="fld"><span>Cliente (opcional${hasFiado()?", obrigatório no fiado":""})</span><input class="in" id="cs" list="cl" placeholder="Nome ou telefone" value="${cli?esc(cli.name+" · "+(cli.phone||"")):""}"><datalist id="cl">${custs.map(c=>`<option value="${esc(c.name+" · "+(c.phone||""))}">`).join("")}</datalist></div>
        ${window.PRN&&PRN.cfg().balcao==="perguntar"?"":`<label class="chk"><input type="checkbox" id="pi" ${printIt?"checked":""}> Imprimir cupom</label>`}
        <p class="err" id="e" hidden></p>
        <button class="btn" id="fz" style="padding:14px;font-size:15px;justify-content:space-between" ${cart.length?"":"disabled"}><span>✔ FINALIZAR VENDA</span><span>${brl(t)}</span></button>
        ${cart.length?'<button class="btn o sm" id="cx">Limpar venda</button>':""}
      </div></div>
    ${SEE?"":`<div class="card" style="margin-top:14px"><b>Vendas deste turno</b>${SM.ords.slice(0,15).map(o=>`<div class="line" data-o="${o.id}" style="cursor:pointer"><span>#${o.number} · ${hm(o.created_at)} · ${esc(o.payment_method||"")}</span></div>`).join("")||'<p class="muted">Nenhuma venda ainda.</p>'}</div>`}
    <div class="grid g2" style="margin-top:14px" ${SEE?"":"hidden"}>
      <div class="card"><b>Vendas deste turno</b>${SM.ords.slice(0,15).map(o=>`<div class="line" data-o="${o.id}" style="cursor:pointer"><span>#${o.number} · ${hm(o.created_at)} · ${o.type==="balcao"?"🧾 Balcão":o.type==="delivery"?"🛵 Entrega":"🏪 Retirada"} · ${esc(o.payment_method||"")} ${o.status!=="concluido"?pill(o.status):""}</span><b>${brl(o.total)}</b></div>`).join("")||'<p class="muted">Nenhuma venda ainda.</p>'}</div>
      <div class="card"><b>Por forma de pagamento</b>${Object.entries(SM.byPay).map(([k,v])=>`<div class="line"><span>${esc(k)}</span><b>${brl(v)}</b></div>`).join("")||'<p class="muted">—</p>'}
        <div class="line"><span class="muted">Abertura (troco)</span><span>${brl(open.opening_amount)}</span></div><div class="line big"><span>💵 Dinheiro esperado na gaveta</span><span class="price">${brl(SM.expected)}</span></div>
        ${SM.pending.length?`<p class="muted" style="font-size:12px;margin:6px 0 0">${SM.pending.length} pedido(s) de entrega ainda não concluído(s) não entram na conta.</p>`:""}</div></div>`;
    const ps=$("#ps");
    window.__gbScan=onCode;
    ps.oninput=e=>{term=e.target.value.toLowerCase();const pos=e.target.selectionStart;draw();$("#ps").focus();$("#ps").setSelectionRange(pos,pos)};
    ps.onkeydown=e=>{if(e.key!=="Enter")return;const code=e.target.value.trim();
      if(/^\d{6,}$/.test(code)||prods.some(p=>p.barcode&&String(p.barcode)===code)){term="";draw();onCode(code);return}
      if(list[0]){add(list[0]);term="";draw();$("#ps").focus()}};
    if($("#cam"))$("#cam").onclick=async()=>{const code=await scanBarcode();if(code)onCode(code)};
    $$("[data-c]",m).forEach(b=>b.onclick=()=>{cat=b.dataset.c;draw()});
    $$("[data-a]",m).forEach(b=>b.onclick=()=>{add(prods.find(x=>x.id==b.dataset.a));draw()});
    $$("[data-m]",m).forEach(b=>b.onclick=()=>{const i=cart[+b.dataset.m];i.n--;if(!i.n)cart.splice(+b.dataset.m,1);draw()});
    $$("[data-p]",m).forEach(b=>b.onclick=()=>{cart[+b.dataset.p].n++;draw()});
    $$("[data-q]",m).forEach(inp=>{inp.onfocus=()=>inp.select();
      const set=()=>{const k=+inp.dataset.q,v=parseInt(inp.value,10);if(!cart[k])return;if(v>0)cart[k].n=v;else if(v===0)cart.splice(k,1);draw();const f=$("#ps");if(f)f.focus()};
      inp.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();set()}};inp.onchange=set});
    $$("[data-rm]",m).forEach(b=>b.onclick=()=>{cart.splice(+b.dataset.rm,1);draw()});
    if($("#ds"))$("#ds").onchange=e=>{disc=e.target.value;draw()};
    $$("[data-pay]",m).forEach(b=>b.onclick=()=>{const x=b.dataset.pay;
      if(split){const rest=r2(t-paid());parts.push({m:x,v:rest>0?money(rest):""});draw();const ins=$$("[data-pv]",m);const last=ins[ins.length-1];if(last){last.focus();last.select()}return}
      pay=x;if(!/dinheiro/i.test(pay))troco="";draw()});
    $("#spl").onclick=()=>{split=!split;parts=[];troco="";draw()};
    $$("[data-pv]",m).forEach(i=>i.onchange=()=>{parts[+i.dataset.pv].v=i.value;draw()});
    $$("[data-px]",m).forEach(b=>b.onclick=()=>{parts.splice(+b.dataset.px,1);draw()});
    if($("#tr"))$("#tr").oninput=e=>{troco=e.target.value;const pos=e.target.selectionStart;draw();const n=$("#tr");n.focus();n.setSelectionRange(pos,pos)};
    $$("[data-v]",m).forEach(b=>b.onclick=()=>{troco=b.dataset.v;draw()});
    $("#cs").onchange=e=>{const v=e.target.value;cli=custs.find(c=>(c.name+" · "+(c.phone||""))===v)||(v.trim()?{name:v.trim(),phone:/\d{8,}/.test(digits(v))?v.trim():""}:null)};
    if($("#pi"))$("#pi").onchange=e=>printIt=e.target.checked;
    if($("#cx"))$("#cx").onclick=()=>{cart=[];disc="";troco="";cli=null;draw()};
    $$("[data-o]",m).forEach(r=>r.onclick=()=>openSale(r.dataset.o));
    $("#mvb").onclick=movDrawer; $("#fc").onclick=closeDrawer;
    $("#mvl").onclick=async()=>{SM=await summary();cashMoves(open,SM,SEE)}; $("#swc").onclick=()=>OFF.isOff()?toast("Sem internet: pra trocar de funcionário, feche este caixa e abra outro (Fechar caixa → Abrir outro caixa)."):switchUser();
    $("#fz").onclick=finish;
  };
  // venda feita offline (ainda não está no sistema): mostra os detalhes guardados aqui
  function openSale(id){
    id=String(id);
    if(id.startsWith("L:")){const o=SM.ords.find(x=>String(x.id)===id);if(!o)return;
      const dr=drawer("Venda "+esc(o.number)+" · offline",`<p class="muted" style="margin-top:0">${dt(o.created_at)} · guardada neste computador · vai pro sistema sozinha quando a internet voltar</p>
        ${o.items.map(i=>`<div class="line"><span>${i.qty}x ${esc(i.name)}</span><span>${brl(i.unit_price*i.qty)}</span></div>`).join("")}
        ${+o.discount?`<div class="line"><span class="muted">Desconto</span><span>− ${brl(o.discount)}</span></div>`:""}<div class="line big"><span>Total</span><span class="price">${brl(o.total)}</span></div>
        <div class="line"><span class="muted">Pagamento</span><span>${esc(o.payment_method||"")}</span></div>${o.customer_phone?`<div class="line"><span class="muted">Cliente</span><span>${esc(o.customer_name)}</span></div>`:""}`,
        `<button class="btn o" id="rp">🖨️ Imprimir de novo</button>`);
      $("#rp",dr).onclick=()=>printOrder(o,o.items.map(i=>({...i,total:Math.round(i.unit_price*i.qty*100)/100})),"",o.change_for?o.change_for-o.total:0);return}
    if(OFF.isOff()){toast("Sem internet: os detalhes desta venda aparecem quando a internet voltar.");return}
    orderDrawer(+id);
  }
  function add(p){if(!p)return;const i=cart.find(x=>x.p===p);i?i.n++:cart.push({p,n:1})}
  function onCode(code){
    code=String(code||"").trim(); if(!code) return;
    const hit=prods.find(p=>p.barcode&&String(p.barcode)===code);
    if(hit){add(hit);draw();toast("➕ "+hit.name);const f=$("#ps");if(f)f.focus();return}
    linkCode(code);
  }
  // código que ainda não está em nenhum produto: escolhe o produto uma vez e o código fica ligado pra sempre
  function linkCode(code){
    drawer("🔎 Código não cadastrado",`<p style="margin-top:0">O código <b>${esc(code)}</b> ainda não está em nenhum produto.<br>Escolha qual produto é esse (só precisa fazer <b>uma vez</b>, depois é só passar o leitor):</p>
      <input class="in" id="lk" placeholder="🔍 Digite o nome do produto" autocomplete="off"><div id="lkl" class="grid" style="gap:6px;margin-top:10px"></div>`);
    const list2=()=>{const t=$("#lk").value.toLowerCase().trim();
      $("#lkl").innerHTML=prods.filter(p=>!t||p.name.toLowerCase().includes(t)).slice(0,40).map(p=>`<button class="btn o" style="display:flex;justify-content:space-between;gap:8px;text-align:left" data-lk="${p.id}"><span>${esc(p.name)}${p.barcode?` <small class="muted">(trocar código ${esc(p.barcode)})</small>`:""}</span><b>${brl(p.price)}</b></button>`).join("")||'<p class="muted">Nada encontrado.</p>';
      $$("[data-lk]",ov).forEach(b=>b.onclick=async()=>{b.disabled=true;const p=prods.find(x=>x.id==b.dataset.lk);
        const r=await sb.from("products").update({barcode:code}).eq("id",p.id).select("id");
        if(r.error||!r.data||!r.data.length) toast("Não deu pra guardar o código (peça pro dono ligar no Catálogo). Produto adicionado na venda.");
        else {p.barcode=code;toast("✅ Código ligado a "+p.name)}
        closeDr(); add(p); draw(); const f=$("#ps"); if(f) f.focus();
      });};
    $("#lk").oninput=list2; $("#lk").onkeydown=e=>{if(e.key==="Enter"){const b=$("[data-lk]",ov);if(b)b.click()}}; list2(); setTimeout(()=>$("#lk").focus(),60);
  }
  async function finish(){
    const err=x=>{$("#e").hidden=false;$("#e").textContent=x};
    if(!isMine&&!OWNER()) return err("Esse caixa é de "+(open.operator||"outra pessoa")+". Feche ele e abra o seu.");
    const t=tot(), tr=num(troco);
    let ps=null, method=pay, chg="", note="";
    if(split){
      ps=parts.map(x=>({method:x.m,amount:r2(num(x.v)||0)})).filter(x=>x.amount>0);
      if(ps.length<2) return err("No pagamento dividido, coloque pelo menos 2 formas com valor.");
      if(Math.abs(ps.reduce((s,x)=>s+x.amount,0)-t)>=0.01) return err("A soma das partes tem que dar "+brl(t)+".");
      const cp=cashPart(); if(tr&&tr<cp) return err("O dinheiro recebido é menor que a parte em dinheiro.");
      method=[...new Set(ps.map(x=>x.method))].join(" + ");
      note=" · Pagamento: "+ps.map(x=>x.method+" "+brl(x.amount)).join(" + ")+(tr>cp?" · Troco "+brl(tr-cp):"");
    }else{
      if(/dinheiro/i.test(pay)&&tr&&tr<t) return err("O valor pago é menor que o total.");
      chg=/dinheiro/i.test(pay)&&tr>t?String(tr):"";
    }
    if(hasFiado()&&!(cli&&digits(cli.phone).length>=10)) return err("No fiado, escolha um cliente cadastrado com telefone.");
    $("#fz").disabled=true;
    if(OFF.isOff()) return finishOffline(ps,method,chg,note);
    try{
      const r=await q(sb.rpc("create_order",{p:{customer_name:cli?cli.name:"Venda balcão",customer_phone:cli?cli.phone||"":"",type:"balcao",payment_method:method,
        change_for:chg,discount_override:num(disc)?String(num(disc)):"",notes:"Atendente: "+(open.operator||"")+note,
        items:cart.map(i=>({product_id:i.p.id,qty:i.n}))}}));
      const up={status:"concluido",cash_session_id:open.id}; if(ps) up.payments=ps;
      const u1=await sb.from("orders").update(up).eq("id",r.id);
      if(u1.error){if(ps&&/payments/i.test(u1.error.message)){delete up.payments;await q(sb.from("orders").update(up).eq("id",r.id));toast("Rode a parte 10 do banco pra separar o pagamento dividido no fechamento")}else throw u1.error}
      const fiadoAmt=ps?ps.filter(x=>/fiado/i.test(x.method)).reduce((s,x)=>s+x.amount,0):(pay==="Fiado"?+r.total:0);
      if(fiadoAmt>0){const o=await q(sb.from("orders").select("customer_id").eq("id",r.id).single());if(o.customer_id)await q(sb.from("credit_entries").insert({customer_id:o.customer_id,kind:"compra",amount:fiadoAmt,description:"Balcão #"+r.number,order_id:r.id}))}
      toast(`✔ Venda #${r.number} · ${brl(r.total)}${r.change?` · troco ${brl(r.change)}`:""}`);
      const ask=window.PRN&&PRN.cfg().balcao==="perguntar";
      if(printIt||ask){const doPrint=async()=>{const o=await q(sb.from("orders").select("*,order_items(*)").eq("id",r.id).single());printOrder(o,o.order_items.sort((a,b)=>a.id-b.id),"",o.change_for?o.change_for-o.total:0)};
        if(ask) setTimeout(()=>askPrint(r.number,r.total,doPrint),0); else await doPrint()}
      cart.forEach(i=>{const tgt=i.p.stock_parent_id?allP.find(x=>x.id===i.p.stock_parent_id):allP.find(x=>x.id===i.p.id);if(tgt&&tgt.track_stock)tgt.stock_qty=+tgt.stock_qty-i.n*(i.p.stock_parent_id?(+i.p.stock_factor||1):1)});
      cart=[];disc="";troco="";cli=null;parts=[];split=false; SM=await summary(); draw(); $("#ps").focus();
    }catch(x){$("#fz").disabled=false;
      if(x.offline||OFF.isNetErr(x)){OFF.set(false);draw();$("#e").hidden=false;$("#e").textContent="🔴 A internet caiu agora. O caixa passou pro modo offline: confira a venda e toque em FINALIZAR VENDA de novo.";return}
      err(x.message)}
  }
  // venda sem internet: guarda neste computador (com código único) e manda pro sistema quando a internet voltar
  async function finishOffline(ps,method,chg,note){
    try{
      const u=OFF.uuid(), number=await OFF.nextNum(), now=new Date().toISOString();
      const items=cart.map(i=>({product_id:i.p.id,name:i.p.name,qty:i.n,unit_price:r2(pr(i.p))}));
      const subtotal=r2(items.reduce((s,x)=>s+x.unit_price*x.qty,0)), discount=r2(Math.min(subtotal,num(disc)||0)), total=r2(subtotal-discount);
      const fiadoAmt=ps?r2(ps.filter(x=>/fiado/i.test(x.method)).reduce((s,x)=>s+x.amount,0)):(pay==="Fiado"?total:0);
      const notes="Atendente: "+(open.operator||"")+note+" · venda feita sem internet ("+number+")";
      const cn=cli?cli.name:"Venda balcão", cp=cli?cli.phone||"":"";
      await OFF.add("sale",{session_id:open.id||null,session_uuid:open.uuid||null,created_at:now,customer_name:cn,customer_phone:cp,customer_id:(cli&&cli.id)||null,
        payment_method:method,change_for:chg,discount,payments:ps,notes,items,fiado:fiadoAmt,total},{uuid:u});
      const o={id:"L:"+u,client_uuid:u,number,created_at:now,type:"balcao",status:"concluido",payment_method:method,payments:ps,subtotal,discount,total,delivery_fee:0,
        change_for:chg?+chg:null,customer_name:cli?cli.name:"",customer_phone:cp,notes,items,_local:true};
      const lv=(await OFF.kvGet(KK("lv:"+SK)))||[]; lv.push(o); await OFF.kvSet(KK("lv:"+SK),lv);
      cart.forEach(i=>{const tgt=i.p.stock_parent_id?allP.find(x=>x.id===i.p.stock_parent_id):allP.find(x=>x.id===i.p.id);if(tgt&&tgt.track_stock)tgt.stock_qty=+tgt.stock_qty-i.n*(i.p.stock_parent_id?(+i.p.stock_factor||1):1)});
      saveSnap();
      toast(`✔ Venda ${number} · ${brl(total)}${chg?` · troco ${brl(+chg-total)}`:""} · guardada (sem internet)`);
      const ask=window.PRN&&PRN.cfg().balcao==="perguntar";
      if(printIt||ask){const doPrint=async()=>printOrder(o,items.map(i=>({...i,total:r2(i.unit_price*i.qty)})),"",chg?+chg-total:0);
        if(ask) setTimeout(()=>askPrint(number,total,doPrint),0); else await doPrint()}
      cart=[];disc="";troco="";cli=null;parts=[];split=false; SM=await summary(); draw(); $("#ps").focus();
      if(OFFLINE_BOOT&&OFF.online) setTimeout(()=>{if(!window.__cxBusy&&!ov.innerHTML)location.reload()},2500);
    }catch(x){$("#fz").disabled=false;$("#e").hidden=false;$("#e").textContent="Não deu pra guardar a venda neste computador: "+(x.message||x)}
  }
  function movDrawer(){
    const dr=drawer("Movimento do caixa",`<label class="fld"><span>Tipo</span><select class="in" id="mk">${Object.entries(KL).map(([k,l])=>`<option value="${k}">${l}</option>`).join("")}</select></label>
      <label class="fld"><span>Valor (R$)</span><input class="in" id="mvv" inputmode="decimal"></label><label class="fld"><span>Descrição</span><input class="in" id="mvd" placeholder="Ex.: pagamento do gelo, troco do banco…"></label>
      ${SM.mv.length?`<div class="card">${SM.mv.map(x=>`<div class="line"><span>${hm(x.created_at)} · ${KL[x.kind]}${x.description?" · "+esc(x.description):""}</span><b style="color:${["saida","sangria"].includes(x.kind)?"var(--red)":"var(--green)"}">${["saida","sangria"].includes(x.kind)?"−":"+"} ${brl(x.amount)}</b></div>`).join("")}</div>`:""}`,`<button class="btn" id="sv">Lançar</button>`);
    $("#sv",dr).onclick=async()=>{const v=num($("#mvv",dr).value);if(!v){toast("Informe o valor");return}
      const kind=$("#mk",dr).value, desc=$("#mvd",dr).value.trim()||null;
      if(!OFF.isOff()&&open.id){try{await cxq(sb.from("cash_movements").insert({session_id:open.id,kind,amount:v,description:desc}));closeDr();toast("Lançado");SM=await summary();draw();return}catch(e){if(!e.offline)return}}
      const u=OFF.uuid(), now=new Date().toISOString();
      await OFF.add("move",{session_id:open.id||null,session_uuid:open.uuid||null,move_kind:kind,amount:v,description:desc,created_at:now},{uuid:u});
      const lm=(await OFF.kvGet(KK("lm:"+SK)))||[]; lm.push({id:"L:"+u,client_uuid:u,session_id:open.id||null,kind,amount:v,description:desc,created_at:now,_local:true}); await OFF.kvSet(KK("lm:"+SK),lm);
      closeDr();toast("Lançado (guardado sem internet)");SM=await summary();draw()};
  }
  async function closeDrawer(){
    SM=await summary();
    const dr=drawer("Fechar caixa · "+esc(open.operator||""),`${SEE?"":`<p class="muted" style="margin:0">Conte todo o dinheiro da gaveta e digite o valor abaixo. O dono confere a diferença depois.</p>`}<div class="card" ${SEE?"":"hidden"}>${Object.entries(SM.byPay).map(([k,v])=>`<div class="line"><span>${esc(k)}</span><b>${brl(v)}</b></div>`).join("")||'<p class="muted">Nenhuma venda concluída.</p>'}
      <div class="line big"><span>Total vendido</span><span class="price">${brl(SM.done.reduce((s,o)=>s+ +o.total,0))}</span></div></div>
      <div class="card" ${SEE?"":"hidden"}><div class="line"><span>Abertura</span><span>${brl(open.opening_amount)}</span></div><div class="line big"><span>💵 Dinheiro esperado</span><span class="price">${brl(SM.expected)}</span></div></div>
      ${SM.pending.length?`<div class="alert" style="margin:0"><b>⚠️ Tem ${SM.pending.length} pedido(s) em aberto neste turno.</b> Se fechar agora, eles ficam fora da conta deste caixa. Toque no pedido pra concluir:
        <div class="grid" style="gap:4px;margin-top:8px">${SM.pending.map(o=>`<button class="line" data-po="${o.id}" style="text-align:left;cursor:pointer"><span>#${o.number} · ${hm(o.created_at)} · ${o.type==="delivery"?"🛵 Entrega":o.type==="retirada"?"🏪 Retirada":"🧾 Balcão"} · ${esc(o.customer_name||"")} ${pill(o.status)}</span><b>${brl(o.total)}</b></button>`).join("")}</div></div>`:""}
      <label class="fld"><span>Quanto tem de dinheiro na gaveta agora (contado)</span><input class="in" id="ca" inputmode="decimal"></label><div id="df"></div>
      <label class="fld"><span>Observação</span><input class="in" id="cn"></label>`,`<button class="btn r" id="cb">🔒 Fechar caixa</button>`);
    $$("[data-po]",dr).forEach(b=>b.onclick=()=>{closeDr();openSale(b.dataset.po)});
    $("#ca",dr).oninput=()=>{const v=num($("#ca",dr).value);if(!SEE)return;if(v==null){$("#df",dr).innerHTML="";return}const d=v-SM.expected;$("#df",dr).innerHTML=Math.abs(d)<0.01?'<span class="ok">Caixa bateu certinho ✓</span>':`<span class="${d<0?"err":"ok"}">${d<0?"Faltando":"Sobrando"} ${brl(Math.abs(d))}</span>`};
    $("#cb",dr).onclick=async e=>{const v=num($("#ca",dr).value);if(v==null){toast("Informe o valor contado");return}if(!e.target.dataset.sure){e.target.dataset.sure=1;e.target.textContent="Confirmar fechamento";return}
      const cl={closed_at:new Date().toISOString(),closing_amount:v,expected_amount:Math.round(SM.expected*100)/100,closed_by:email,notes:$("#cn",dr).value.trim()||null};
      let done=false;
      if(!OFF.isOff()&&open.id){try{await cxq(sb.from("cash_sessions").update(cl).eq("id",open.id));done=true}catch(e){if(!e.offline)return}}
      if(!done){   // sem internet: fecha aqui e manda o fechamento depois
        await OFF.add("close",{session_id:open.id||null,session_uuid:open.uuid||null,...cl});
        const tl=(await OFF.kvGet(KK("turnos")))||[]; tl.unshift({...open,...cl,_local:true}); await OFF.kvSet(KK("turnos"),tl.slice(0,30));
      }
      await OFF.kvSet(KK("cur"),null);
      closeDr();turnoFechado({...open,closing_amount:v,expected_amount:Math.round(SM.expected*100)/100,closed_at:new Date().toISOString(),notes:$("#cn",dr).value.trim()||null},SM)};
  }
  function turnoFechado(sess,SM){
    const dif=+sess.closing_amount-+sess.expected_amount, total=SM.done.reduce((s,o)=>s+ +o.total,0);
    const mv=k=>SM.mv.filter(x=>x.kind===k).reduce((s,x)=>s+ +x.amount,0);
    const rows=[["Operador",esc(sess.operator||"—")],["Abertura",dt(sess.opened_at)],["Fechamento",dt(sess.closed_at)],["Vendas",SM.done.length+" · "+brl(total)]]
      .concat(Object.entries(SM.byPay).map(([k,v])=>["&nbsp; "+esc(k),brl(v)]))
      .concat([["Troco inicial",brl(sess.opening_amount)],["Suprimentos",brl(mv("suprimento")+mv("entrada"))],["Sangrias",brl(mv("sangria"))],["Saídas",brl(mv("saida"))],["Dinheiro esperado",brl(sess.expected_amount)],["Dinheiro contado",brl(sess.closing_amount)],[Math.abs(dif)<0.01?"Diferença":dif<0?"FALTOU":"SOBROU",brl(Math.abs(dif))]]);
    if(!SEE) rows.splice(0,rows.length,["Operador",esc(sess.operator||"—")],["Abertura",dt(sess.opened_at)],["Fechamento",dt(sess.closed_at)],["Vendas",String(SM.done.length)],["Dinheiro contado",brl(sess.closing_amount)]);
    m.innerHTML=`<div class="top"><h1>Turno encerrado ✓</h1></div><div class="card grid" style="max-width:520px">
      ${rows.map(([l,v])=>`<div class="line"><span class="muted">${l}</span><b>${v}</b></div>`).join("")}
      ${sess.notes?`<p class="muted" style="margin:0">Obs.: ${esc(sess.notes)}</p>`:""}
      <div class="row"><button class="btn o" id="pf">🖨️ Imprimir fechamento</button><button class="btn" id="sx">🚪 Sair (próximo funcionário entra)</button><button class="btn o" id="nv">Abrir outro caixa</button></div></div>`;
    $("#pf").onclick=()=>{if(window.PRN&&PRN.direct()){PRN.textDoc("FECHAMENTO DE CAIXA",rows,sess.notes).catch(e=>toast("Impressora: "+(e.message||e)));return}$("#print").innerHTML=`<h2>${esc(S.name)}</h2><div style="text-align:center">FECHAMENTO DE CAIXA</div><hr>${rows.map(([l,v])=>`<div>${l.replace(/&nbsp;/g," ")} <span style="float:right">${v}</span></div>`).join("")}<hr>${sess.notes?`<div>Obs.: ${esc(sess.notes)}</div>`:""}<br><div>Assinatura: ____________________</div>`;window.print()};
    $("#sx").onclick=async()=>{if(OFF.isOff()){toast("Sem internet: o próximo funcionário abre o caixa dele aqui mesmo.");PAGES.caixa(m);return}await sb.auth.signOut();location.reload()};
    $("#nv").onclick=()=>PAGES.caixa(m);
  }
  draw(); $("#ps").focus(); if(forceClose) closeDrawer();
};


/* ================= DESPESAS ================= */
PAGES.financeiro=m=>finDesp(m);

/* ================= DELIVERY ================= */
PAGES.delivery=async m=>{
  const zs=await q(sb.from("delivery_zones").select("*").order("neighborhood"));
  const KF=[{k:"km_base_fee",l:"Taxa mínima (R$)",t:"money"},{k:"km_base_km",l:"Até quantos km vale a taxa mínima",t:"money"},{k:"km_price",l:"Valor de cada km a mais (R$)",t:"money"},{k:"km_max",l:"Distância máxima de entrega (km)",t:"money"}];
  const F=[{k:"accepts_delivery",l:"Fazer entregas",t:"check"},{k:"accepts_pickup",l:"Aceitar retirada na loja",t:"check"},{k:"delivery_time_min",l:"Tempo de entrega mínimo (min)",t:"int"},{k:"delivery_time_max",l:"Tempo de entrega máximo (min)",t:"int"},{k:"prep_time_min",l:"Tempo pra retirada (min)",t:"int"},{k:"min_order",l:"Pedido mínimo (R$)",t:"money"}];
  const km=S.delivery_mode==="km";
  const ex=d=>+S.km_base_fee+Math.max(0,Math.ceil(d-(+S.km_base_km||0)))*(+S.km_price||0);
  m.innerHTML=`<div class="top"><h1>Delivery e bairros</h1>${km?"":'<button class="btn" id="nz">➕ Novo bairro</button>'}</div>
    <div class="card grid" style="margin-bottom:12px"><b>Como cobrar a entrega</b>
      <div class="tabs" style="margin:0"><button data-mode="bairro" aria-current="${!km}">Por bairro</button><button data-mode="km" aria-current="${km}">Por km (distância)</button></div>
      ${km?`<div class="grid g4">${formHTML(KF,S)}</div>
        <p class="muted" style="margin:0">Exemplo com esses valores: 1 km = ${brl(ex(1))} · 3 km = ${brl(ex(3))} · 5 km = ${brl(ex(5))}. A distância é em linha reta da loja até o cliente (costuma ser um pouco menor que o caminho pelas ruas).</p>
        <div class="grid g3"><label class="fld"><span>Latitude da loja</span><input class="in" id="slat" value="${S.store_lat??""}"></label><label class="fld"><span>Longitude da loja</span><input class="in" id="slng" value="${S.store_lng??""}"></label>
          <div class="fld"><span>&nbsp;</span><div class="row"><button class="btn o sm" id="gps">📍 Usar a localização deste aparelho</button><button class="btn o sm" id="geo">🔎 Buscar pelo endereço da loja</button></div></div></div>
        <p class="muted" style="margin:0" id="locmsg">${S.store_lat!=null?`Localização salva: <a target="_blank" rel="noopener" href="https://maps.google.com/?q=${S.store_lat},${S.store_lng}">conferir no mapa ↗</a>`:'<b style="color:var(--red)">Falta a localização da loja.</b> Estando na loja, clique em "Usar a localização deste aparelho".'}</p>
        <button class="btn" id="svk" style="justify-self:start">Salvar taxa por km</button>`:'<p class="muted" style="margin:0">Cada bairro tem a sua taxa. Cadastre os bairros abaixo.</p>'}</div>
    <div class="grid" style="grid-template-columns:minmax(0,1fr) 320px">${km?'<div class="card muted">Com a cobrança por km, os bairros não são usados.</div>':""}<div class="tw" ${km?"hidden":""}><table><thead><tr><th>Bairro</th><th class="num">Taxa</th><th class="num">Tempo</th><th></th></tr></thead><tbody>
    ${zs.map(z=>`<tr><td><b style="${z.active?"":"opacity:.45"}">${esc(z.neighborhood)}</b>${z.active?"":' <span class="pill p-inativo">Pausado</span>'}</td><td class="num">${+z.fee?brl(z.fee):"Grátis"}</td><td class="num">${z.eta_minutes?z.eta_minutes+" min":"padrão"}</td><td class="num"><button class="btn o sm" data-e="${z.id}">Editar</button></td></tr>`).join("")||'<tr><td colspan="4" class="empty">Cadastre os bairros que vocês entregam. <b>Sem bairro cadastrado o cliente não consegue pedir entrega.</b></td></tr>'}</tbody></table></div>
    <div class="card grid" style="align-content:start">${formHTML(F,S)}<button class="btn" id="sv">Salvar</button></div></div>
    <p class="muted">Dica: use o nome do bairro igual aos Correios (ex.: "Conjunto Ceará"), assim o CEP do cliente já encontra o bairro sozinho.</p>`;
  $("#sv").onclick=async()=>{const v=readForm(F,m);v.min_order=v.min_order??0;await q(sb.from("store_settings").update(v).eq("id",SID()));Object.assign(S,v);toast("Salvo")};
  $$("[data-mode]",m).forEach(b=>b.onclick=async()=>{await q(sb.from("store_settings").update({delivery_mode:b.dataset.mode}).eq("id",SID()));S.delivery_mode=b.dataset.mode;toast(b.dataset.mode==="km"?"Agora a entrega é cobrada por km":"Agora a entrega é cobrada por bairro");PAGES.delivery(m)});
  if(km){
    const setLoc=(la,ln,txt)=>{$("#slat").value=(+la).toFixed(6);$("#slng").value=(+ln).toFixed(6);$("#locmsg").innerHTML=`${txt} <a target="_blank" rel="noopener" href="https://maps.google.com/?q=${la},${ln}">conferir no mapa ↗</a> · clique em Salvar`};
    $("#gps").onclick=()=>{if(!navigator.geolocation){toast("Este aparelho não tem localização");return}$("#locmsg").textContent="Pegando a localização…";
      navigator.geolocation.getCurrentPosition(p=>setLoc(p.coords.latitude,p.coords.longitude,`Localização encontrada (precisão ~${Math.round(p.coords.accuracy)} m).`),()=>{$("#locmsg").textContent="Não deu pra pegar a localização. Permita o acesso à localização no navegador ou use a busca pelo endereço."},{enableHighAccuracy:true,timeout:15000})};
    $("#geo").onclick=async()=>{if(!S.address){toast("Preencha o endereço da loja em Configurações primeiro");return}$("#locmsg").textContent="Buscando…";
      try{const r=await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(S.address)}`);const j=await r.json();
        if(!j[0]){$("#locmsg").textContent="Não achei esse endereço no mapa. Use a localização do aparelho estando na loja.";return}setLoc(j[0].lat,j[0].lon,"Achei pelo endereço.")}catch{$("#locmsg").textContent="A busca falhou. Tente a localização do aparelho."}};
    $("#svk").onclick=async()=>{const v=readForm(KF,m);v.store_lat=parseFloat($("#slat").value);v.store_lng=parseFloat($("#slng").value);if(isNaN(v.store_lat)||isNaN(v.store_lng)){toast("Falta a localização da loja");return}
      v.km_base_fee=v.km_base_fee??0;v.km_base_km=v.km_base_km??0;v.km_price=v.km_price??0;v.km_max=v.km_max??0;
      await q(sb.from("store_settings").update(v).eq("id",SID()));Object.assign(S,v);toast("Taxa por km salva");PAGES.delivery(m)};
  }
  const ZF=[{k:"neighborhood",l:"Nome do bairro"},{k:"fee",l:"Taxa de entrega (R$) · 0 = grátis",t:"money"},{k:"eta_minutes",l:"Tempo de entrega (min) · vazio = padrão",t:"int"},{k:"active",l:"Entregando nesse bairro",t:"check"}];
  const edit=z=>{const dr=drawer(z?"Editar bairro":"Novo bairro",formHTML(ZF,z||{active:true,fee:0})+'<p class="err" id="e" hidden></p>',`${z?'<button class="btn r" id="del">Excluir</button>':""}<button class="btn" id="sv2">Salvar</button>`);
    $("#sv2",dr).onclick=async()=>{const v=readForm(ZF,dr);if(!v.neighborhood){$("#e",dr).hidden=false;$("#e",dr).textContent="Informe o bairro.";return}v.fee=v.fee??0;z?await q(sb.from("delivery_zones").update(v).eq("id",z.id)):await q(sb.from("delivery_zones").insert(v));closeDr();toast("Bairro salvo");PAGES.delivery(m)};
    if(z)$("#del",dr).onclick=async e=>{if(!e.target.dataset.sure){e.target.dataset.sure=1;e.target.textContent="Confirmar exclusão";return}await q(sb.from("delivery_zones").delete().eq("id",z.id));closeDr();PAGES.delivery(m)}};
  if($("#nz"))$("#nz").onclick=()=>edit(null); $$("[data-e]",m).forEach(b=>b.onclick=()=>edit(zs.find(x=>x.id==b.dataset.e)));
};

/* ================= CONFIGURAÇÕES ================= */
/* ================= EQUIPE ================= */
PAGES.equipe=async m=>{
  const r=await sb.from("staff").select("*").order("role").order("name");
  if(r.error){m.innerHTML=`<div class="top"><h1>Equipe e acessos</h1></div><p class="alert">Pra criar logins de funcionário, rode as partes <b>9</b> e <b>11</b> do banco no Supabase.</p>`;return}
  const st=r.data, since=new Date(Date.now()-30*864e5).toISOString();
  const [ss,ords]=await Promise.all([q(sb.from("cash_sessions").select("*").gte("opened_at",since).order("opened_at",{ascending:false})),q(sb.from("orders").select("id,total,status,cash_session_id,created_at").gte("created_at",since).eq("status","concluido"))]);
  const sold=s=>ords.filter(o=>o.cash_session_id===s.id||(!o.cash_session_id&&o.created_at>=s.opened_at&&(!s.closed_at||o.created_at<=s.closed_at))).reduce((a,o)=>a+ +o.total,0);
  const who=x=>x.username?x.username:(x.email||"");
  m.innerHTML=`<div class="top"><h1>Equipe e acessos</h1><button class="btn" id="ns">➕ Novo funcionário</button></div>
    <div class="grid g2"><div class="card"><b>Quem entra no painel</b>${st.map(x=>`<div class="line"><span><b>${esc(x.name||"—")}</b> <span class="muted">· usuário: <b>${esc(who(x))}</b></span><br>${x.role!=="dono"?`<span class="muted" style="font-size:12px">🕒 ${esc(schedTxt(x.schedule))} · ✅ Caixa${(Array.isArray(x.perms)?x.perms:PERM_OLD).map(k=>{const l=(PERMS.find(p=>p[0]===k)||[,""])[1];return l?", "+l.replace(/^\S+\s/,"").split(" (")[0]:""}).join("")}</span><br>`:""}<span class="pill ${x.active?(x.role==="dono"?"p-concluido":"p-em_preparo"):"p-inativo"}">${x.active?(x.role==="dono"?"Dono · acesso total":"Funcionário · acesso que você escolheu"):"Bloqueado"}</span></span><button class="btn o sm" data-s="${x.user_id}">Editar</button></div>`).join("")||'<p class="muted">Ninguém ainda.</p>'}</div>
    <div class="card grid" style="align-content:start"><b>Como funciona a troca de turno</b>
      <ol style="margin:0;padding-left:18px;line-height:1.6"><li><b>João</b> entra com o usuário e a senha dele e abre o caixa.</li><li>No fim do dia ele clica em <b>Fechar caixa</b>, conta o dinheiro da gaveta e clica em <b>Sair</b>.</li><li><b>Vera</b> entra com o usuário e a senha dela e abre o caixa dela.</li></ol>
      <p class="muted" style="margin:0">Cada funcionário vê <b>só o que você marcar</b> no cadastro dele (botão Editar). O caixa é sempre liberado. Lucro, financeiro, despesas e configurações são só seus.</p></div></div>
    <div class="card" style="margin-top:14px"><b>Turnos dos últimos 30 dias</b>
      <div class="tw" style="margin-top:8px"><table><thead><tr><th>Funcionário</th><th>Abriu</th><th>Fechou</th><th class="num">Vendeu</th><th class="num">Gaveta</th><th class="num">Diferença</th></tr></thead><tbody>
      ${ss.map(s=>{const d=s.expected_amount!=null&&s.closing_amount!=null?+s.closing_amount-+s.expected_amount:null;return `<tr><td><b>${esc(s.operator||"—")}</b></td><td>${dt(s.opened_at)}</td><td>${s.closed_at?dt(s.closed_at):'<span class="pill p-novo">Aberto</span>'}</td><td class="num">${brl(sold(s))}</td><td class="num">${s.closing_amount!=null?brl(s.closing_amount):"—"}</td><td class="num" style="color:${d==null||Math.abs(d)<0.01?"inherit":d<0?"var(--red)":"var(--green)"}">${d==null?"—":Math.abs(d)<0.01?"✓ bateu":(d<0?"faltou ":"sobrou ")+brl(Math.abs(d))}</td></tr>`}).join("")||'<tr><td colspan="6" class="empty">Nenhum turno ainda.</td></tr>'}</tbody></table></div></div>`;
  const edit=x=>{const dr=drawer(x?"Editar · "+esc(x.name||""):"Novo funcionário",`
      <label class="fld"><span>Nome (aparece no caixa)</span><input class="in" id="sn" value="${esc(x?x.name||"":"")}" placeholder="Ex.: João"></label>
      <label class="fld"><span>Usuário pra entrar (sem espaço, ex.: joao)</span><input class="in" id="su" value="${esc(x?who(x):"")}" ${x?"readonly":""} autocapitalize="none" spellcheck="false" placeholder="joao"></label>
      <div class="muted" id="sh" style="font-size:12px;margin-top:-6px"></div>
      <label class="fld"><span>${x?"Nova senha (deixe vazio pra manter a atual)":"Senha (mínimo 4 letras ou números)"}</span><input class="in" id="sp" autocomplete="new-password"></label>
      <label class="fld"><span>Acesso</span><select class="in" id="sr"><option value="funcionario">Funcionário · básico</option><option value="dono" ${x&&x.role==="dono"?"selected":""}>Dono · acesso total</option></select></label>
      <div class="card grid" id="pz"><b>✅ O que pode fazer no painel</b><div class="muted" style="font-size:12px;margin-top:-4px">💰 Abrir caixa, vender no balcão, sangria e fechar o caixa: sempre liberado. Marque só o que mais você quer liberar.</div>
        ${PERMS.map(([k,l])=>`<label class="chk" style="font-weight:500"><input type="checkbox" data-pm="${k}" ${(x?(Array.isArray(x.perms)?x.perms:PERM_OLD):PERM_NEW).includes(k)?"checked":""}> ${l}</label>`).join("")}
        <div class="muted" style="font-size:12px">Funcionário <b>nunca</b> vê: lucro, financeiro, despesas, preços de custo, nem mexe em estoque, produtos, promoções ou configurações.</div></div>
      <div class="card grid" id="hz"><b>🕒 Horário de trabalho</b><label class="chk"><input type="checkbox" id="hl" ${x&&x.schedule&&x.schedule.start?"":"checked"}> Pode entrar em qualquer horário</label>
        <div id="hb" class="grid"><div class="row">${DOW.map((d,i)=>`<label class="chk"><input type="checkbox" data-dw="${i}" ${(x&&x.schedule&&x.schedule.days?x.schedule.days:[1,2,3,4,5,6]).includes(i)?"checked":""}> ${d}</label>`).join("")}</div>
        <div class="grid g2"><label class="fld"><span>Começa</span><input class="in" type="time" id="hs" value="${esc(x&&x.schedule&&x.schedule.start||"08:00")}"></label><label class="fld"><span>Termina</span><input class="in" type="time" id="he" value="${esc(x&&x.schedule&&x.schedule.end||"16:00")}"></label></div>
        <p class="muted" style="margin:0;font-size:12px">Fora desse horário o login não entra. Pode entrar 30 min antes e tem 1 h de tolerância no fim. Se o caixa dele ainda estiver aberto, ele consegue entrar pra fechar. Turno da noite (ex.: 18:00 às 02:00) também funciona.</p></div></div><p class="err" id="e" hidden></p>`,
      `${x&&x.user_id!==ME.id?`<button class="btn r" id="bl">${x.active?"Bloquear acesso":"Desbloquear"}</button>`:""}<button class="btn" id="sv">Salvar</button>`);
    const hint=()=>{const u=$("#su",dr).value;$("#sh",dr).innerHTML=u&&!u.includes("@")?`Na tela de login vai digitar: <b>${esc(loginUser(u))}</b>`:""};
    $("#sn",dr).oninput=()=>{if(!x){$("#su",dr).value=loginUser($("#sn",dr).value.split(" ")[0]);hint()}}; $("#su",dr).oninput=hint; hint();
    const err=t=>{$("#e",dr).hidden=false;$("#e",dr).textContent=t};
    const hzv=()=>{$("#hz",dr).hidden=$("#pz",dr).hidden=$("#sr",dr).value==="dono";$("#hb",dr).hidden=$("#hl",dr).checked}; $("#sr",dr).onchange=hzv; $("#hl",dr).onchange=hzv; hzv();
    $("#sv",dr).onclick=async()=>{const name=$("#sn",dr).value.trim(), user=$("#su",dr).value.trim(), pw=$("#sp",dr).value, role=$("#sr",dr).value;
      const days=$$("[data-dw]",dr).filter(c=>c.checked).map(c=>+c.dataset.dw);
      const schedule=role==="dono"||$("#hl",dr).checked?null:{days,start:$("#hs",dr).value,end:$("#he",dr).value};
      const perms=$$("[data-pm]",dr).filter(c=>c.checked).map(c=>c.dataset.pm);
      if(schedule&&(!days.length||!schedule.start||!schedule.end)) return err("Marque os dias e o horário de começo e fim.");
      if(!name) return err("Informe o nome."); if(!x&&!user) return err("Informe o usuário."); if(!x&&pw.length<4) return err("A senha precisa ter pelo menos 4 caracteres.");
      $("#sv",dr).disabled=true;
      try{
        if(!x){const {data,error}=await sb.rpc("create_staff_user",{p_username:user,p_name:name,p_password:pw,p_role:role});if(error)throw error;
          let r2=await sb.from("staff").update({schedule,perms}).eq("email",data.email);
          if(r2.error){r2=await sb.from("staff").update({schedule}).eq("email",data.email);toast("Rode a parte 14 do banco pra salvar as permissões")}}
        else{
          if(x.user_id===ME.id&&role!=="dono") throw new Error("Você não pode tirar o seu próprio acesso de dono.");
          let r2=await sb.from("staff").update({name,role,schedule,perms}).eq("user_id",x.user_id);
          if(r2.error&&/perms/i.test(r2.error.message)){toast("Rode a parte 14 do banco pra salvar as permissões");r2=await sb.from("staff").update({name,role,schedule}).eq("user_id",x.user_id)}
          if(r2.error){if(/schedule/i.test(r2.error.message)){await q(sb.from("staff").update({name,role}).eq("user_id",x.user_id));if(schedule)toast("Rode a parte 12 do banco pra salvar o horário")}else throw r2.error}
          if(pw){if(pw.length<4)throw new Error("A senha precisa ter pelo menos 4 caracteres.");const {error}=await sb.rpc("set_staff_password",{p_user:x.user_id,p_password:pw});if(error)throw error}
        }
        closeDr();toast(x?"Salvo":"Login criado · "+name+" já pode entrar");PAGES.equipe(m);
      }catch(e){$("#sv",dr).disabled=false;err(/create_staff_user|set_staff_password|function/i.test(e.message)?"Rode a parte 11 do banco no Supabase primeiro.":e.message)}};
    if($("#bl",dr))$("#bl",dr).onclick=async()=>{await q(sb.from("staff").update({active:!x.active}).eq("user_id",x.user_id));closeDr();toast(x.active?"Acesso bloqueado":"Acesso liberado");PAGES.equipe(m)};
  };
  $("#ns").onclick=()=>edit(null); $$("[data-s]",m).forEach(b=>b.onclick=()=>edit(st.find(x=>x.user_id===b.dataset.s)));
};

PAGES.config=async m=>{
  S=await q(sb.from("store_settings").select("*").eq("id",SID()).single());
  const F=[{k:"name",l:"Nome da loja"},{k:"whatsapp",l:"WhatsApp que recebe os pedidos (com DDD)"},{k:"address",l:"Endereço da loja"},{k:"logo_url",l:"Logo",t:"img"},{k:"banner_url",l:"Capa do cardápio (faixa do topo)",t:"img"},{k:"primary_color",l:"Cor principal",t:"color"}];
  const DAYS=[["seg","Segunda"],["ter","Terça"],["qua","Quarta"],["qui","Quinta"],["sex","Sexta"],["sab","Sábado"],["dom","Domingo"]];
  const H=S.opening_hours||{}, PAYS=["Pix","Dinheiro","Cartão de crédito","Cartão de débito","Vale-refeição"];
  const custom=(S.payment_methods||[]).filter(p=>!PAYS.includes(p));
  m.innerHTML=`<div class="top"><h1>Configurações</h1><button class="btn" id="sv">Salvar tudo</button></div>
    <div class="grid g2"><div class="card grid" style="align-content:start"><b>Dados da loja</b>${formHTML(F,S)}</div>
    <div class="grid" style="align-content:start"><div class="card grid"><b>Horário de funcionamento</b><p class="muted" style="margin:0;font-size:12px">Se fechar depois da meia-noite, é só colocar o horário (ex.: abre 16:00, fecha 02:00).</p>
      ${DAYS.map(([k,l])=>{const d=H[k]||{open:"16:00",close:"02:00",closed:false};return `<div class="row"><span style="width:70px">${l}</span><input type="time" class="in" style="width:120px" id="h_${k}_o" value="${d.open}"><span class="muted">às</span><input type="time" class="in" style="width:120px" id="h_${k}_c" value="${d.close}"><label class="chk"><input type="checkbox" id="h_${k}_x" ${d.closed?"checked":""}> Fechado</label></div>`}).join("")}</div>
    <div class="card grid"><b>Formas de pagamento</b>${PAYS.map(p=>`<label class="chk"><input type="checkbox" data-pay="${esc(p)}" ${(S.payment_methods||[]).includes(p)?"checked":""}> ${p}</label>`).join("")}
      <label class="fld"><span>Outras (separe por vírgula)</span><input class="in" id="pc" value="${esc(custom.join(", "))}"></label></div>
    <div class="card grid"><b>Mensagens do WhatsApp pro cliente</b><p class="muted" style="margin:0;font-size:12px">Use {nome}, {numero}, {total}, {loja}, {link_pedido} (acompanhar pedido) e {link_avaliacao} (página de avaliação com estrelas). Ao mudar o status do pedido, o WhatsApp abre com a mensagem pronta, é só apertar enviar.</p>
      ${Object.entries(WA_LABEL).map(([k,l])=>`<label class="fld"><span>${l}</span><textarea class="in" rows="3" id="wa_${k}">${esc(((S.wa_templates||{})[k])||WA_DEFAULT[k])}</textarea></label>`).join("")}
      <label class="fld"><span>Link de avaliação no Google (opcional). Quem der 4 ou 5 estrelas no nosso link é convidado a avaliar no Google também</span><input class="in" id="rv" value="${esc(S.review_url||"")}"></label></div>
    <div class="card grid"><b>🖨️ Impressora térmica</b><p class="muted" style="margin:0;font-size:12px">Conecte a impressora Bluetooth ou USB deste aparelho e escolha se imprime sozinho no balcão e nos pedidos novos.</p><button class="btn o" id="prnb">${PRN.badge()}</button></div>
    <div class="card grid"><b>⚡ Deixar o cardápio mais rápido</b><p class="muted" style="margin:0;font-size:12px">Diminui as fotos que já estão no sistema (logo, capa, categorias e produtos) pra abrirem rápido no celular do cliente. A qualidade continua boa. Pode levar alguns minutos, deixe esta tela aberta.</p><button class="btn o" id="opt">⚡ Otimizar fotos agora</button><button class="btn o" id="rst">↩ Voltar as fotos originais (qualidade máxima)</button><div id="optm" class="muted" style="font-size:12.5px"></div></div>
    <div class="card"><b>Link do cardápio pros clientes</b><p style="word-break:break-all"><a href="${STORE_URL()}" target="_blank" rel="noopener">${STORE_URL()}</a></p><button class="btn o sm" id="cpl">Copiar link</button></div></div></div>`;
  wireImgs(m);
  $("#opt").onclick=async e=>{const b=e.target; b.disabled=true; const msg=t=>$("#optm").textContent=t;
    try{
      const [cats,prods]=await Promise.all([q(sb.from("categories").select("id,image_url")),q(sb.from("products").select("id,image_url"))]);
      const jobs=[];
      if(S.logo_url) jobs.push({url:S.logo_url,max:800,save:u=>sb.from("store_settings").update({logo_url:u}).eq("id",SID())});
      if(S.banner_url) jobs.push({url:S.banner_url,max:2000,save:u=>sb.from("store_settings").update({banner_url:u}).eq("id",SID())});
      const byUrl={}; prods.filter(p=>p.image_url).forEach(p=>(byUrl[p.image_url]=byUrl[p.image_url]||[]).push(p.id));
      cats.filter(c=>c.image_url).forEach(c=>jobs.push({url:c.image_url,max:1400,save:u=>sb.from("categories").update({image_url:u}).eq("id",c.id)}));
      Object.entries(byUrl).forEach(([u,ids])=>jobs.push({url:u,max:1400,save:nu=>sb.from("products").update({image_url:nu}).in("id",ids)}));
      let done=0,saved=0,kb=0,skip=0;
      for(const j of jobs){
        done++; msg(`Otimizando ${done} de ${jobs.length}…`);
        try{
          const r=await fetch(j.url,{mode:"cors"}); if(!r.ok) throw 0; const blob=await r.blob();
          if(blob.size<500*1024){skip++;continue}
          const small=await shrinkImage(blob,j.max); if(!small||small.size>=blob.size*0.9){skip++;continue}
          const nu=await uploadImage(small,j.max); const res=await j.save(nu); if(res.error) throw res.error;
          saved++; kb+=(blob.size-small.size)/1024;
        }catch{skip++}
      }
      S=(await sb.from("store_settings").select("*").eq("id",SID()).single()).data||S;
      msg(`✅ Pronto! ${saved} foto(s) otimizada(s), ${Math.round(kb/1024*10)/10} MB a menos. ${skip} já estavam leves ou não deu pra mexer.`);
    }catch(x){msg("Não deu pra terminar: "+(x.message||x))}finally{b.disabled=false}};
  // volta as fotos originais: acha, entre os arquivos guardados, a foto original parecida com cada cópia otimizada
  $("#rst").onclick=async e=>{const b=e.target; b.disabled=true; const msg=t=>$("#optm").textContent=t;
    try{
      msg("Procurando as fotos originais…");
      let files=[],off=0; for(;;){const r=await sb.storage.from("fotos").list("",{limit:1000,offset:off,sortBy:{column:"name",order:"asc"}}); if(r.error)throw r.error; files=files.concat(r.data); if(r.data.length<1000)break; off+=1000}
      const urlOf=n=>sb.storage.from("fotos").getPublicUrl(n).data.publicUrl, nameOf=u=>decodeURIComponent(String(u||"").split("/fotos/")[1]||"");
      const [cats,prods]=await Promise.all([q(sb.from("categories").select("id,image_url")),q(sb.from("products").select("id,image_url"))]);
      const used=[]; if(S.logo_url)used.push({u:S.logo_url,t:"logo"}); if(S.banner_url)used.push({u:S.banner_url,t:"banner"});
      cats.forEach(c=>c.image_url&&used.push({u:c.image_url,t:"cat",id:c.id})); prods.forEach(p=>p.image_url&&used.push({u:p.image_url,t:"prod",id:p.id}));
      const usedNames=new Set(used.map(x=>nameOf(x.u)));
      const opt=[...new Set(used.map(x=>nameOf(x.u)).filter(n=>/\.webp$/i.test(n)))];
      const orig=files.map(f=>f.name).filter(n=>n&&!usedNames.has(n)&&!/\.webp$/i.test(n));
      if(!opt.length){msg("Nenhuma foto otimizada pra voltar.");return}
      const sig=async n=>{try{const r=await fetch(urlOf(n));const bm=await createImageBitmap(await r.blob());const c=document.createElement("canvas");c.width=c.height=16;const x=c.getContext("2d");x.drawImage(bm,0,0,16,16);const d=x.getImageData(0,0,16,16).data;const a=[];for(let i=0;i<d.length;i+=4)a.push((d[i]+d[i+1]+d[i+2])/3);return {a,r:bm.width/bm.height}}catch{return null}};
      const OS={}; let k=0; for(const n of orig){k++;msg(`Lendo as originais ${k} de ${orig.length}…`);OS[n]=await sig(n)}
      let fixed=0; k=0;
      for(const n of opt){k++;msg(`Voltando ${k} de ${opt.length}…`);const s1=await sig(n);if(!s1)continue;
        let best=null,bd=1e9; for(const [on,s2] of Object.entries(OS)){if(!s2||Math.abs(s2.r-s1.r)>0.03)continue;let d=0;for(let i=0;i<256;i++)d+=Math.abs(s1.a[i]-s2.a[i]);if(d<bd){bd=d;best=on}}
        if(!best||bd>256*10)continue;
        const nu=urlOf(best);
        for(const x of used.filter(x=>nameOf(x.u)===n)){
          if(x.t==="logo")await sb.from("store_settings").update({logo_url:nu}).eq("id",SID());
          else if(x.t==="banner")await sb.from("store_settings").update({banner_url:nu}).eq("id",SID());
          else if(x.t==="cat")await sb.from("categories").update({image_url:nu}).eq("id",x.id);
          else await sb.from("products").update({image_url:nu}).eq("id",x.id);
        }
        fixed++;}
      S=(await sb.from("store_settings").select("*").eq("id",SID()).single()).data||S;
      msg(`✅ Pronto! ${fixed} foto(s) voltaram pra original. ${opt.length-fixed>0?(opt.length-fixed)+" não encontrei a original.":""}`);
    }catch(x){msg("Não deu pra terminar: "+(x.message||x))}finally{b.disabled=false}};
  $("#cpl").onclick=async()=>{try{await navigator.clipboard.writeText(STORE_URL());toast("Link copiado")}catch{toast(STORE_URL())}};
  $("#sv").onclick=async()=>{const v=readForm(F,m);
    if(!v.name){toast("Informe o nome da loja");return}
    v.opening_hours=Object.fromEntries(DAYS.map(([k])=>[k,{open:$(`#h_${k}_o`).value||"00:00",close:$(`#h_${k}_c`).value||"00:00",closed:$(`#h_${k}_x`).checked}]));
    v.payment_methods=$$("[data-pay]",m).filter(x=>x.checked).map(x=>x.dataset.pay).concat($("#pc").value.split(",").map(s=>s.trim()).filter(Boolean));
    if(!v.payment_methods.length){toast("Escolha pelo menos uma forma de pagamento");return}
    v.wa_templates=Object.fromEntries(Object.keys(WA_LABEL).map(k=>[k,$("#wa_"+k).value.trim()||WA_DEFAULT[k]]));
    v.review_url=$("#rv").value.trim()||null;
    v.updated_at=new Date().toISOString();
    await q(sb.from("store_settings").update(v).eq("id",SID())); Object.assign(S,v); toast("Configurações salvas"); setTimeout(()=>location.reload(),600);};
};

boot();
document.addEventListener("click",e=>{if(e.target.closest&&e.target.closest("#prnb"))openPrinter()});
if(window.PRN) PRN.setHtml((o,items,addr,change)=>htmlOrder(o,items,addr,change));
// leitor de código de barras USB no caixa: funciona mesmo se o cursor não estiver no campo de busca
(()=>{let buf="",last=0;
  document.addEventListener("keydown",e=>{
    if(page!=="caixa"||!window.__gbScan||ov.innerHTML) return;
    const a=document.activeElement; if(a&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
    const now=Date.now(); if(now-last>80) buf=""; last=now;
    if(e.key==="Enter"){ if(buf.length>=6){ e.preventDefault(); const c=buf; buf=""; window.__gbScan(c) } return }
    if(e.key.length===1&&/[0-9A-Za-z]/.test(e.key)) buf+=e.key;
  },true);
})();
