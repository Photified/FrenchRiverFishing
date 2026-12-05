"use strict";

const PREFIX = "french-river-bass:";
const NAME = PREFIX + "beta-0.7.0";
const PATHS = [
  "./", "./index.html", "./style.css?v=0.7.0", "./fish-model.js?v=0.7.0", "./species-models.js?v=0.7.0", "./lake-render.js?v=0.7.0", "./lure-mesh.js?v=0.7.0", "./river-world.js?v=0.7.0", "./tournament.js?v=0.7.0", "./scene.js?v=0.7.0", "./game.js?v=0.7.0",
  "./manifest.webmanifest?v=0.7.0", "./icon-192.png", "./icon-512.png", "./icon-maskable.png",
  "./art/river-gravel.webp", "./art/smallmouth.webp", "./art/smallmouth-angles.webp",
  "./art/angler-ready.webp", "./art/angler-back.webp", "./art/angler-release.webp",
  "./art/angler-aim.webp", "./art/angler-load.webp", "./art/angler-swing.webp", "./art/angler-settle.webp",
  "./art/angler-lip.webp", "./art/angler-lift.webp", "./art/angler-show.webp", "./art/angler-hold.webp",
  "./art/angler-perch-lift.webp", "./art/angler-perch-show.webp", "./art/angler-walleye-lift.webp", "./art/angler-walleye-show.webp",
  "./art/angler-pike-lift.webp", "./art/angler-pike-show.webp",
  "./art/perch-skin.webp", "./art/perch-angles.webp", "./art/walleye-skin.webp", "./art/walleye-angles.webp",
  "./art/pike-skin.webp", "./art/pike-angles.webp", "./art/water-channel.webp", "./art/water-lilies.webp",
  "./art/water-cove.webp", "./art/water-narrows.webp", "./art/boat-materials.webp", "./art/boat-hull.webp",
  "./art/water-cottage-dock.webp", "./art/cottage-overhead.webp",
  "./art/paul-welcome.png", "./art/paul-guide.png", "./art/paul-weigh-in.png", "./art/paul-celebrate.png"
];
const ASSETS = new Set(PATHS.slice(1).map(path => new URL(path, self.registration.scope).href));

self.addEventListener("install", event => {
  const currentFiles = PATHS.map(path => new Request(path,{cache:"reload"}));
  event.waitUntil(caches.open(NAME).then(cache => cache.addAll(currentFiles)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith(PREFIX) && key !== NAME).map(key => caches.delete(key))
  )).then(() => self.clients.claim()));
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || !url.href.startsWith(self.registration.scope)) return;
  if (request.mode === "navigate") {
    const home = new URL("./index.html", self.registration.scope).href;
    event.respondWith(fetch(request).catch(() => caches.open(NAME).then(cache => cache.match(home))));
  } else if (ASSETS.has(url.href)) {
    event.respondWith(caches.open(NAME).then(async cache => (await cache.match(request)) || fetch(request)));
  }
});
