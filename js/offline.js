// =========================================================
//  VYNTRA · CAIXA OFFLINE
//  Se a internet da loja cair, o caixa continua: as vendas, sangrias e
//  aberturas/fechamentos de turno ficam guardados NESTE computador
//  (IndexedDB do navegador) e são enviados sozinhos quando a internet volta.
//  Cada coisa feita offline ganha um código único, então nada entra duplicado.
// =========================================================
(function(){
  const DBN="vyntra-offline", VER=1;
  let dbp=null;
  function db(){
    if(dbp) return dbp;
    dbp=new Promise((ok,ko)=>{
      let r; try{r=indexedDB.open(DBN,VER)}catch(e){ko(e);return}
      r.onupgradeneeded=()=>{const d=r.result;
        if(!d.objectStoreNames.contains("kv")) d.createObjectStore("kv");
        if(!d.objectStoreNames.contains("fila")) d.createObjectStore("fila",{keyPath:"seq",autoIncrement:true});};
      r.onsuccess=()=>ok(r.result); r.onerror=()=>ko(r.error);
    });
    return dbp;
  }
  function tx(store,mode,fn){return db().then(d=>new Promise((ok,ko)=>{const t=d.transaction(store,mode),s=t.objectStore(store);let out;const r=fn(s);if(r)r.onsuccess=()=>out=r.result;t.oncomplete=()=>ok(out);t.onerror=()=>ko(t.error);t.onabort=()=>ko(t.error)}))}
  const kvGet=k=>tx("kv","readonly",s=>s.get(k)).catch(()=>undefined);
  const kvSet=(k,v)=>tx("kv","readwrite",s=>s.put(v,k)).catch(e=>console.warn("offline kv",e));
  const kvDel=k=>tx("kv","readwrite",s=>s.delete(k)).catch(()=>{});
  const filaAll=()=>tx("fila","readonly",s=>s.getAll()).then(x=>x||[]).catch(()=>[]);
  const filaAdd=item=>tx("fila","readwrite",s=>s.add(item));
  const filaPut=item=>tx("fila","readwrite",s=>s.put(item));
  const filaDel=seq=>tx("fila","readwrite",s=>s.delete(seq));

  const meStore=()=>{try{return (typeof ME!=="undefined"&&ME&&ME.store_id)||null}catch{return null}};
  const uuid=()=>{try{return crypto.randomUUID()}catch{return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,c=>{const r=Math.random()*16|0;return (c==="x"?r:(r&3|8)).toString(16)})}};

  /* ---------- tem internet? ----------
     navigator.onLine fica "true" quando o roteador está ligado mesmo sem internet,
     então a gente pergunta pro servidor de verdade (com tempo limite). */
  let online=navigator.onLine!==false, forced=false, timer=null;
  const listeners=new Set();
  async function ping(){
    if(navigator.onLine===false) return false;
    const C=window.GB_CONFIG||{}; if(!C.SUPABASE_URL) return true;
    const ac=new AbortController(); const to=setTimeout(()=>ac.abort(),5000);
    try{await fetch(C.SUPABASE_URL+"/auth/v1/health",{headers:{apikey:C.SUPABASE_KEY},cache:"no-store",signal:ac.signal});return true}
    catch{return false}finally{clearTimeout(to)}
  }
  function set(v){const was=online;online=v;if(was!==v){listeners.forEach(f=>{try{f(v)}catch(e){console.error(e)}});banner()}}
  async function check(){const v=await ping();set(v);if(v)sync();schedule();return v}
  function schedule(){clearTimeout(timer);timer=setTimeout(check,online?30000:12000)}
  window.addEventListener("online",()=>check());
  window.addEventListener("offline",()=>set(false));
  // erro de rede no meio de uma ação (ex.: "Failed to fetch") → entra no modo offline na hora
  const isNetErr=e=>{const m=String((e&&(e.message||e.details))||e||"");return /failed to fetch|networkerror|network request failed|load failed|fetch failed|err_internet|err_name|timed? ?out|aborted/i.test(m)};

  /* ---------- fotos do sistema guardadas neste computador ---------- */
  const K=(k,store)=>k+":"+(store||((meStore())||1));
  const profileKey="vyntra_off_perfil";
  function saveProfile(me,s){try{localStorage.setItem(profileKey,JSON.stringify({me,s,at:Date.now()}))}catch{}}
  function loadProfile(){try{return JSON.parse(localStorage.getItem(profileKey)||"null")}catch{return null}}

  /* ---------- envio (sincronização) ---------- */
  let syncing=null, lastErr="";
  async function pending(store){const all=await filaAll();return store?all.filter(x=>x.store_id===store):all}
  function sync(){if(syncing)return syncing;syncing=doSync().finally(()=>{syncing=null;banner()});return syncing}
  async function doSync(){
    if(!online||typeof sb==="undefined") return {sent:0};
    const store=meStore(); if(!store) return {sent:0};
    let items=await pending(store); if(!items.length){lastErr="";return {sent:0}}
    // sessão do login ainda válida? (o supabase renova sozinho quando a internet volta)
    try{const {data}=await sb.auth.getSession();if(!data||!data.session){lastErr="Entre com o seu login pra enviar as vendas feitas sem internet.";return {sent:0}}}catch(e){lastErr="";return {sent:0}}
    items.sort((a,b)=>a.seq-b.seq);
    let sent=0, errs=0; lastErr="";
    for(const it of items){
      const p={...it.payload,kind:it.kind,uuid:it.uuid};
      // turno aberto offline que já foi fechado: manda o fechamento junto (assim não bate com outro caixa aberto)
      if(it.kind==="session"){const cl=items.find(x=>x.kind==="close"&&x.payload.session_uuid===it.uuid);if(cl)Object.assign(p,{closed_at:cl.payload.closed_at,closing_amount:cl.payload.closing_amount,expected_amount:cl.payload.expected_amount,closed_by:cl.payload.closed_by,notes:cl.payload.notes})}
      let r;
      try{r=await sb.rpc("offline_sync",{p})}catch(e){r={error:e}}
      if(r.error){
        if(isNetErr(r.error)){set(false);schedule();break}
        errs++; it.tries=(it.tries||0)+1; it.error=r.error.message||String(r.error); await filaPut(it);
        if(/offline_sync|function|schema cache/i.test(it.error)){lastErr="Falta rodar a parte 33 do banco no Supabase.";break}
        continue;
      }
      if(r.data&&r.data.ok===false){it.error=r.data.reason==="outro_caixa_aberto"?"Tem outro caixa aberto no sistema. Feche ele pra este turno ser enviado.":(r.data.reason||"recusado");errs++;await filaPut(it);continue}
      // deu certo: guarda o id do servidor no turno local e tira da fila
      if(it.kind==="session"&&r.data&&r.data.id){const cur=await kvGet(K("cur",store));if(cur&&cur.uuid===it.uuid){cur.id=r.data.id;await kvSet(K("cur",store),cur)}}
      if(it.kind==="sale"&&r.data&&r.data.number){await markSynced(store,it.uuid,r.data.number)}
      await filaDel(it.seq); sent++;
    }
    if(errs&&!lastErr) lastErr=errs+" lançamento(s) não foram aceitos pelo sistema. Toque aqui pra ver.";
    if(sent){window.dispatchEvent(new CustomEvent("vyntra-sync",{detail:{sent}}));if(typeof toast==="function")toast("✅ "+sent+" lançamento(s) do modo offline enviados pro sistema")}
    return {sent,errs};
  }
  // vendas offline já enviadas: guarda o número de verdade (só pra mostrar)
  async function markSynced(store,u,number){const m=(await kvGet(K("nums",store)))||{};m[u]=number;const keys=Object.keys(m);if(keys.length>2000)keys.slice(0,keys.length-2000).forEach(k=>delete m[k]);await kvSet(K("nums",store),m)}

  /* ---------- faixa de aviso no topo ---------- */
  let bannerEl=null;
  async function banner(){
    if(!document.body) return;
    const store=meStore(); const n=store?(await pending(store)).length:0;
    const show=!online||n||lastErr;
    if(!show){if(bannerEl){bannerEl.remove();bannerEl=null}document.body.classList.remove("has-offbar");return}
    if(!bannerEl){bannerEl=document.createElement("div");bannerEl.id="offbar";document.body.prepend(bannerEl);bannerEl.onclick=showQueue}
    document.body.classList.add("has-offbar");
    bannerEl.className=online?(lastErr?"warn":"sync"):"off";
    bannerEl.innerHTML=!online?`<b>🔴 Sem internet</b> · o caixa continua funcionando neste computador${n?` · <b>${n}</b> lançamento(s) guardado(s) pra enviar`:""} · <u>não limpe o histórico do navegador</u>`
      :lastErr?`<b>⚠️ ${esc2(lastErr)}</b>`:`<b>🔄 Enviando ${n} lançamento(s) do modo offline…</b>`;
  }
  const esc2=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  async function showQueue(){
    if(typeof drawer!=="function") return;
    const store=meStore(); const it=(await pending(store)).sort((a,b)=>a.seq-b.seq);
    const L={session:"🔓 Abertura de caixa",close:"🔒 Fechamento de caixa",move:"💸 Sangria / suprimento",sale:"🧾 Venda"};
    const dr=drawer("Lançamentos guardados neste computador",`<p class="muted" style="margin-top:0">${online?"A internet está ok. Eles são enviados sozinhos; se algum deu erro, aparece abaixo.":"Sem internet agora. Assim que voltar, tudo é enviado sozinho, sem precisar apertar nada."}</p>
      ${it.map(x=>`<div class="line"><span>${L[x.kind]||x.kind} · ${new Date(x.created_at).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"})}${x.payload&&x.payload.total!=null?" · R$ "+Number(x.payload.total).toFixed(2).replace(".",","):""}${x.error?`<div class="err" style="font-size:12px">${esc2(x.error)}</div>`:""}</span></div>`).join("")||'<p class="muted">Nada pendente. ✓</p>'}
      <button class="btn o sm" id="offbk" style="margin-top:10px">💾 Salvar cópia de segurança (arquivo)</button>`,online&&it.length?`<button class="btn" id="offsy">🔄 Enviar agora</button>`:"");
    const b=dr.querySelector("#offsy"); if(b) b.onclick=async()=>{b.disabled=true;await check();await sync();showQueue()};
    dr.querySelector("#offbk").onclick=backup;
  }
  // cópia de segurança: baixa um arquivo com tudo que está guardado (pra pen drive, se a internet ficar dias fora)
  async function backup(){
    const store=meStore();
    const data={sistema:"VYNTRA caixa offline",loja:store,gerado_em:new Date().toISOString(),fila:await pending(store),turno_atual:await kvGet(K("cur",store)),turnos:await kvGet(K("turnos",store))};
    const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,1)],{type:"application/json"}));
    a.download="vyntra-caixa-offline-"+new Date().toISOString().slice(0,16).replace(/[:T]/g,"-")+".json";document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1000);
  }

  // pede ao navegador pra não apagar esses dados sozinho
  try{navigator.storage&&navigator.storage.persist&&navigator.storage.persist()}catch{}
  // guarda as telas do painel neste computador (pra abrir sem internet)
  if("serviceWorker" in navigator&&/^\/painel\/?(index\.html)?$/.test(location.pathname)){
    window.addEventListener("load",()=>navigator.serviceWorker.register("/painel-sw.js",{scope:"/"}).catch(e=>console.warn("sw",e)));
  }

  window.OFF={
    get online(){return online}, isOff:()=>!online, check, set, isNetErr, onChange:f=>listeners.add(f),
    uuid, kvGet, kvSet, kvDel, K, pending, filaAdd, sync, banner, backup, saveProfile, loadProfile, showQueue,
    async add(kind,payload,extra){const it={kind,uuid:(extra&&extra.uuid)||uuid(),store_id:(meStore())||1,created_at:new Date().toISOString(),payload};await filaAdd(it);banner();return it},
    async nextNum(){const k=K("seq");const n=((await kvGet(k))||0)+1;await kvSet(k,n);return "OFF-"+n},
  };
  schedule();
})();
