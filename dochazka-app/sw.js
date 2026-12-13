const C='dochazka-v23-koncept';
const CORE=['./','./index.html','./manifest.webmanifest','./icon-192.png','./icon-512.png','./apple-touch-icon.png',
 './invoice.css?v=archiv-1','./ares.mjs?v=texty-1','./invoice-core.mjs?v=texty-1','./invoice-ui.mjs?v=koncept-finalni-1','./invoice-archive.mjs?v=archiv-1','./invoice-calendar.mjs?v=terminy-1','./invoice-mail-copy.mjs?v=faktura-6','./invoice-pdf.mjs?v=finalni-1','./attendance-mail.mjs?v=koncept-1','./gmail-auth.mjs','./gmail-draft.mjs?v=koncept-1',
 './invoice-vendor/pdf.min.mjs','./invoice-vendor/pdf.worker.min.mjs','./invoice-vendor/jspdf.umd.min.js','./invoice-vendor/DejaVuSans.ttf'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(CORE)));self.skipWaiting();});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('dochazka-v')&&x!==C).map(x=>caches.delete(x)))));self.clients.claim();});
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET')return;
 const u=new URL(e.request.url);
 const fonts=u.hostname==='fonts.googleapis.com'||u.hostname==='fonts.gstatic.com';
 if(u.origin!==self.location.origin&&!fonts)return; // kurzy apod. vždy čerstvé ze sítě
 const net=fetch(e.request).then(res=>{if(res&&(res.ok||res.type==='opaque')){const cp=res.clone();caches.open(C).then(c=>c.put(e.request,cp));}return res;});
 if(e.request.mode==='navigate'){e.respondWith(net.catch(()=>caches.match(e.request).then(r=>r||caches.match('./index.html'))));return;}
 e.respondWith(caches.match(e.request).then(r=>r||net));
});
