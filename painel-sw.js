// VYNTRA · guarda as telas do PAINEL neste computador pra abrir mesmo sem internet.
// Sempre tenta a internet primeiro (assim as atualizações chegam na hora);
// só usa a cópia guardada quando a internet não responde.
// O cardápio do cliente e o banco de dados NÃO passam por aqui.
const CACHE="vyntra-painel-v1";
const SHELL=["/painel/","/painel/manifest.webmanifest","/css/painel.css","/js/config.js","/js/offline.js","/js/impressora.js","/js/financeiro.js","/js/extras.js","/js/gestao.js","/js/cozinha.js","/js/mesas.js","/js/entregas.js","/js/estoque.js","/js/ia.js","/js/importar.js","/js/painel.js","/img/vyntra-192.png","/img/vyntra-32.png","/img/vyntra-apple.png",
  "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/dist/umd/supabase.js"];

self.addEventListener("install",e=>{e.waitUntil(caches.open(CACHE).then(c=>Promise.all(SHELL.map(u=>c.add(new Request(u,{cache:"reload"})).catch(()=>{})))).then(()=>self.skipWaiting()))});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith("vyntra-painel-")&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});

const isPainelPage=u=>u.origin===location.origin&&/^\/painel\/?(index\.html)?$/.test(u.pathname);
const isPainelAsset=u=>u.origin===location.origin&&(SHELL.includes(u.pathname)||/^\/(js|css)\//.test(u.pathname)||/^\/img\/vyntra/.test(u.pathname));
const isLib=u=>u.href.startsWith("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@")||u.host==="fonts.googleapis.com"||u.host==="fonts.gstatic.com";

function timeout(ms){return new Promise((_,ko)=>setTimeout(()=>ko(new Error("timeout")),ms))}
async function networkFirst(req,key){
  const c=await caches.open(CACHE);
  const net=fetch(req).then(r=>{if(r&&r.ok&&r.type!=="opaqueredirect")c.put(key||req,r.clone()).catch(()=>{});return r});
  net.catch(()=>{});
  try{ return await Promise.race([net,timeout(8000)]); }
  catch(e){
    const hit=await c.match(key||req,{ignoreSearch:true});
    if(hit) return hit;
    return net;                                   // sem cópia guardada: espera a internet mesmo
  }
}
async function cacheFirst(req){
  const c=await caches.open(CACHE); const hit=await c.match(req);
  if(hit) return hit;
  const r=await fetch(req); if(r&&(r.ok||r.type==="opaque")) c.put(req,r.clone()).catch(()=>{}); return r;
}

self.addEventListener("fetch",e=>{
  const req=e.request; if(req.method!=="GET") return;
  let u; try{u=new URL(req.url)}catch{return}
  if(u.pathname==="/painel/whats.html") return;              // tela da extensão do WhatsApp: fica como está
  if(req.mode==="navigate"){ if(isPainelPage(u)) e.respondWith(networkFirst(req,"/painel/")); return; }
  if(isPainelAsset(u)){ e.respondWith(networkFirst(req,u.pathname)); return; }
  if(isLib(u)){ e.respondWith(cacheFirst(req)); return; }
  // todo o resto (cardápio, banco de dados, fotos dos produtos…) segue normal, sem passar pelo cache
});
