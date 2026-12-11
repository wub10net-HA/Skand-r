const C="indkob-v10",F=["./","index.html","style.css","app.js","manifest.json","icon.svg","apple-touch-icon.png","icon-192.png","icon-512.png","stores.js","offers.json"];
self.addEventListener("install",e=>e.waitUntil(caches.open(C).then(c=>c.addAll(F))));
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n!==C).map(n=>caches.delete(n))))));
self.addEventListener("fetch",e=>{if(new URL(e.request.url).origin!==location.origin||e.request.method!=="GET")return;e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request)));});
