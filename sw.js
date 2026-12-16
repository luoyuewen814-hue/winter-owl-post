// Only the published, generic tower enters Cache Storage. User gifts never do.
const assets={"icon-180.png":"f2462accfb8fea22c9bbdbb2bc062b363847639d49914103c049d1659f69db60","icon-192.png":"ce039b51ff426cb22e5445e6d593006108f362b4fe639c8da9d58df26771f10e","icon-512.png":"857bad5332596b8ba06c2360c1c8c26814736dbe0e1921824d8fb4c87fafb7aa","manifest.webmanifest":"1501a92eb7564a2f573837d2eeff2cb2120a45cb88a1262c950ff94b99ccb7da","./":"8796eca848e36536af899c6569cbcdcff2b035689531f26a2be5e77ed267a74b"};
const scope=new URL(self.registration.scope);
const prefix='winter-tower:'+scope.pathname+':';
const version=prefix+'fcba1e1abecc3434';
const absolute=key=>new URL(key,scope).href;
const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
async function verified(key){
  const url=absolute(key);
  for(const backoff of [0,600,1800]){
    if(backoff)await new Promise(done=>setTimeout(done,backoff));
    try{
      const res=await fetch(url,{cache:backoff?'reload':'force-cache',mode:'same-origin',redirect:'error',credentials:'omit'});
      if(res.status===200 && await digest(await res.clone().arrayBuffer())===assets[key])return res;
    }catch{
      // A connection can fail halfway through the download. Never cache a partial response.
      if(!self.navigator.onLine)break;
    }
  }
  throw Error('Incomplete release: '+key);
}
async function install(){
  const entries=await Promise.all(Object.keys(assets).map(async key=>[absolute(key),await verified(key)]));
  const cache=await caches.open(version);
  try{
    // Commit the HTML last. Earlier releases remain usable if a download fails.
    for(const [url,res] of entries)await cache.put(url,res);
  }catch(e){await caches.delete(version);throw e}
  await self.skipWaiting();
}
self.addEventListener('install',event=>event.waitUntil(install()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  await self.clients.claim();
  for(const name of await caches.keys())if(name.startsWith(prefix)&&name!==version)await caches.delete(name);
})()));
self.addEventListener('message',event=>{
  if(event.data!=='tower-status'||!event.ports.length)return;
  event.waitUntil((async()=>{
    const cache=await caches.open(version);
    const all=await Promise.all(Object.keys(assets).map(key=>cache.match(absolute(key),{ignoreVary:true})));
    event.ports[0].postMessage({ready:all.every(Boolean)});
  })());
});
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);
  if(url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return;
  const rel=url.pathname.slice(scope.pathname.length);
  const key=rel===''||rel==='index.html'?'./':rel;
  if(!Object.prototype.hasOwnProperty.call(assets,key))return;
  event.respondWith((async()=>{
    const cache=await caches.open(version);
    const cached=await cache.match(absolute(key),{ignoreVary:true});
    if(cached)return cached;
    try{
      const res=await verified(key);
      await cache.put(absolute(key),res.clone()).catch(()=>{});
      return res;
    }catch{ return fetch(req); }
  })());
});
