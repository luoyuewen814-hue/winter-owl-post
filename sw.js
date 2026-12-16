// Only the published, generic tower enters Cache Storage. User gifts never do.
const assets={"icon-180.png":"f2462accfb8fea22c9bbdbb2bc062b363847639d49914103c049d1659f69db60","icon-192.png":"ce039b51ff426cb22e5445e6d593006108f362b4fe639c8da9d58df26771f10e","icon-512.png":"857bad5332596b8ba06c2360c1c8c26814736dbe0e1921824d8fb4c87fafb7aa","manifest.webmanifest":"1501a92eb7564a2f573837d2eeff2cb2120a45cb88a1262c950ff94b99ccb7da","tower-ad9499716eaa2ad7aad8.bin":"ad9499716eaa2ad7aad83f84d7ff64cd201bec4c695b3b642950ad996cc7ae0a","tower-a2ae4d27dac04afaaf2d.bin":"a2ae4d27dac04afaaf2d2b0c95249479342617fbd76cbf03db31c5e97eb7b8cf","tower-3d14e04f1407ede59f6c.bin":"3d14e04f1407ede59f6c4deb97c81f91ea0e98539d3a0751600e53a993b79815","tower-5095d0f56b9698403ef7.bin":"5095d0f56b9698403ef703faa4f7664cd41994948acbcc8e31bf590343f0fa61","tower-a3cfa1b888140dfc1698.bin":"a3cfa1b888140dfc1698defc9be153320bd11920a8a39956099e738c562997ce","tower-a3dc2dbb5a2f573577cf.bin":"a3dc2dbb5a2f573577cf66fee330268b7342d982df4356704a6f02200b071389","./":"8bae2c1242f4e88f0dfb8d76ffe2f4797aeb64d721d1c976d4ea1d36cdb0046e"};
const scope=new URL(self.registration.scope);
const prefix='winter-tower:'+scope.pathname+':';
const version=prefix+'d6521fbb5c944fb0';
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
const pieces='tower-parts:'+scope.pathname;
async function assemble(key){
  if(/^tower-[a-f0-9]{20}\.bin$/.test(key)){
    // Reuse only hash-verified bytes. Staging alone never makes a release live.
    try{
      const cached=await caches.match(absolute(key));
      if(cached?.status===200&&await digest(await cached.clone().arrayBuffer())===assets[key])return cached;
    }catch{}
  }
  return verified(key);
}
async function install(){
  const entries=await Promise.all(Object.keys(assets).map(async key=>[absolute(key),await assemble(key)]));
  const cache=await caches.open(version);
  try{
    // Commit the HTML last. Earlier releases remain usable if a download fails.
    for(const [url,res] of entries)await cache.put(url,res);
  }catch(e){await caches.delete(version);throw e}
  await caches.delete(pieces).catch(()=>{});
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
  const key=rel===''||rel==='index.html'||rel==='start.html'||rel==='go.html'||rel==='play.html'?'./':rel;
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

