/* StudyForge v8 Offline-First App Shell + CDN Runtime/Pre-Warm Cache Service Worker */
const SHELL_CACHE = 'studyforge-v8-shell-v133';
const CDN_CACHE = 'studyforge-v8-cdn-v1';
// The scanned body is large and rarely changes, so it is kept through app updates once it has been opened
const BODY_CACHE = 'studyforge-v8-body-v1';
const APP_SHELL = [
  './',
  './index.html',
  './oauth-callback.html',
  './oauth-callback.js',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './styles/theme.css',
  './styles/reader.css',
  './js/27-app-catalog.js',
  './js/01a-core-ai.js',
  './js/19-workload-optimizer.js',
  './js/01b-tts-words-i18n.js',
  './js/02-navigation-state.js',
  './js/brain-matrix.js',
  './js/21-behavior-telemetry.js',
  './js/29-game-link.js',
  './js/36-game-cloud.js',
  './js/31-decision-learner.js',
  './js/35-answer-feedback.js',
  './js/32-remember.js',
  './js/33-shift.js',
  './js/34-discover.js',
  './js/35-shared-sync.js',
  './js/20-personal-neural-net.js',
  './js/26-journal-companion.js',
  './data/journal-companion-pretrain.json',
  './js/11-research-engine.js',
  './js/03-wordhunt-eye-coach.js',
  './js/04a-anatomy-data.js',
  './js/04b-3d-labs-pdf.js',
  './js/40-body-atlas.js',
  './js/41-body-scenes.js',
  './js/42-body-scenes-more.js',
  './js/43-mechanisms.js',
  './js/44-body-view.js',
  './js/45-real-stage.js',
  './js/46-real-chemistry.js',
  './js/47-real-physics.js',
  './js/48-real-engineering.js',
  './models/body/manifest.json',
  './models/body/mechanisms.txt',
  './models/body/conditions.txt',
  './models/body/studio-light.png',
  './js/05-views-journal-mind-read.js',
  './js/05b-views-journal-tracking.js',
  './js/05c-views-reader.js',
  './js/06a-views-study-tracking.js',
  './js/06b-views-plan-settings.js',
  './js/06c-views-finance.js',
  './js/06d-views-models.js',
  './js/06e-views-notes.js',
  './js/06f-views-test-library.js',
  './js/07-home-hub.js',
  './js/08a-events.js',
  './js/08b-sync-boot.js',
  './js/25-notify.js',
  './js/29-study-topics.js',
  './js/30-literature-picks.js',
  './js/22-briefing.js',
  './js/24-program-reference.js',
  './js/23-ui-tweaks.js',
  './js/09-palette-shortcuts.js',
  './js/10a-problems-catalog.js',
  './js/10b-problems-engine.js',
  './js/12-cross-link-router.js',
  './js/15-image-occlusion.js',
  './js/16-notes-to-cards-engine.js',
  './js/17-picture-to-notes.js',
  './js/18-apple-pencil-reader.js',
  './js/14-autonomous-fund-security.js',
  './js/13-worker-sim.js',
  './js/28-drive-cloud.js'
];
const CDN_PREWARM = [
  'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js',
  'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js',
  'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
  'https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:ital,wght@0,400;0,700;1,400&family=Cormorant+Garamond:ital,wght@0,500;0,600;1,400;1,500&family=Lexend:wght@300;400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap'
];
const CDN_HOSTS = new Set([
  'cdnjs.cloudflare.com',
  'cdn.jsdelivr.net',
  'fonts.googleapis.com',
  'fonts.gstatic.com'
]);

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => caches.open(CDN_CACHE).then(cache =>
        Promise.allSettled(CDN_PREWARM.map(u => cache.add(u).catch(() => {})))
      ))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const data = event.notification.data || {};
  const route = Array.isArray(data.route) ? data.route : [];
  const hash = route[0] ? '#' + route[0] + (route[1] ? '/' + route[1] : '') : '';
  let openUrl = './index.html?sfNotify=1';
  try { openUrl += '&n=' + encodeURIComponent(JSON.stringify(data || {})); } catch (_) {}
  openUrl += hash;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async list => {
    const client = list.find(c => c && 'focus' in c) || list[0];
    if (!client) return self.clients.openWindow(openUrl);
    const answered = deliverClick(client, data);
    try { await client.focus(); } catch (_) {}
    if (await answered) return client;
    // The window is still loading and has no listener yet, so load the destination directly.
    try { return await client.navigate(openUrl); } catch (_) { return client; }
  }));
});

function deliverClick(client, data) {
  return new Promise(resolve => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(false), 2500);
    channel.port1.onmessage = () => { clearTimeout(timer); resolve(true); };
    client.postMessage({ sfNotifyClick: data }, [channel.port2]);
  });
}

self.addEventListener('activate', event => {
  const keep = new Set([SHELL_CACHE, CDN_CACHE, BODY_CACHE]);
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => !keep.has(k)).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Skip Electron desktop loopback bridge endpoints
  if (url.pathname.startsWith('/__desktop/') || url.pathname === '/sf-cloud' || url.pathname === '/sf-game' || url.pathname === '/job-proxy') return;

  // Cache Three.js, PDF.js, Fonts, and EN/FR Scrabble dictionaries once fetched so offline launches work 100%
  if (url.origin !== self.location.origin) {
    if (!CDN_HOSTS.has(url.hostname)) return;
    event.respondWith(
      caches.open(CDN_CACHE).then(async cache => {
        const hit = await cache.match(req);
        const net = fetch(req).then(res => {
          if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()).catch(() => {});
          return res;
        }).catch(() => hit);
        return hit || net;
      })
    );
    return;
  }

  // Body meshes and the other models carry their version in the address: a copy on the device is always the right one
  if (/\/models\/(body\/[\w-]+\.(bin|jpg)|real\/[\w-]+\.(glb|jpg|png))$/.test(url.pathname)) {
    event.respondWith(caches.open(BODY_CACHE).then(async cache => {
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res && res.ok) {
        const copy = res.clone();
        const old = (await cache.keys()).filter(k => new URL(k.url).pathname === url.pathname);
        cache.put(req, copy).then(() => Promise.all(old.map(k => cache.delete(k)))).catch(() => {});
      }
      return res;
    }));
    return;
  }

  // Same-origin app shell: network-first so updates appear fast, offline cache fallback always ready
  event.respondWith(
    fetch(req)
      .then(res => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(SHELL_CACHE).then(cache => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req).then(hit => hit || (req.mode === 'navigate' ? caches.match('./index.html') : undefined)))
  );
});
