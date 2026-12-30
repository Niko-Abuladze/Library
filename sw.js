/* Keeps the library opening even with no signal or if GitHub Pages hiccups:
   network first, then the last copy saved on the device. */
const CACHE = "niko-library-v21";
const SHELL = ["./", "index.html", "assets/app.css?v=21", "assets/app.js?v=21", "assets/data.js?v=21", "assets/editions.js?v=21", "manifest.webmanifest", "icons/favicon.svg", "icons/apple-touch-icon.png", "assets/scene.js?v=21", "assets/vendor/three.module.min.js", "assets/vendor/EffectComposer.js", "assets/vendor/RenderPass.js", "assets/vendor/UnrealBloomPass.js", "assets/vendor/OutputPass.js", "assets/vendor/ShaderPass.js", "assets/vendor/MaskPass.js", "assets/vendor/Pass.js", "assets/vendor/CopyShader.js", "assets/vendor/LuminosityHighPassShader.js", "assets/vendor/OutputShader.js", "assets/vendor/RoomEnvironment.js"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  const fonts = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  const fbScripts = url.hostname === "www.gstatic.com" && url.pathname.startsWith("/firebasejs/");
  if (!sameOrigin && !fonts && !fbScripts) return;   /* the database itself always goes straight to the network */
  // always ask the server first and skip the browser's own cache, so a new version shows at once
  e.respondWith((sameOrigin ? fetch(req.url, { cache: "no-cache", credentials: "same-origin" }) : fetch(req)).then(res => {
    if (res && (res.ok || res.type === "opaque")){ const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: false }).then(r => r || caches.match(req.url.split("?")[0])).then(r => r || (req.mode === "navigate" ? caches.match("index.html") : undefined))));
});
