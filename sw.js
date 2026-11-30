const CACHE = 'oc-v307';
const PRECACHE = [
  './', './index.html', './app.js', './theme.js', './tests.js', './engine/agenda.js',
  './engine/assist.js', './engine/clavier.js', './engine/crypto.js', './engine/destinations.js',
  './engine/diagnostic.js', './engine/exchange.js', './engine/filter.js', './engine/geo.js',
  './engine/lieux.js', './engine/merge.js', './engine/model.js', './engine/parcours.js',
  './engine/portage.js', './engine/requete.js', './engine/ring.js', './engine/score.js',
  './engine/storage.js', './engine/sync.js', './engine/transport.js', './engine/utils.js',
  './engine/vault.js', './ui/actions.js', './ui/affiner.js', './ui/capture.js',
  './ui/contact.js', './ui/dates.js', './ui/diagnostic.js', './ui/direct.js', './ui/docs.js',
  './ui/dom.js', './ui/donner.js', './ui/echanger.js', './ui/edit.js', './ui/fiche.js',
  './ui/fichier.js', './ui/installer.js', './ui/mail.js', './ui/moi.js', './ui/pistes.js',
  './ui/profil.js', './ui/prospect.js', './ui/qr.js', './ui/qui.js', './ui/recevoir.js',
  './ui/sort.js', './ui/state.js', './ui/synclive.js', './ui/today.js', './ui/tplfield.js',
  './ui/verrou.js', './ui/zone-visible.js',
  './confidentialite.html', './aide.html', './doc.css', './assets/vendor/qrcode-generator.mjs',
  './assets/vendor/jsQR.js', './assets/vendor/trystero-nostr.min.js', './manifest.webmanifest',
  './icon.svg',
  './styles/app.css', './styles/tokens/fonts.css', './styles/tokens/colors.css',
  './styles/tokens/typography.css', './styles/tokens/spacing.css', './styles/tokens/effects.css',
  './styles/tokens/base.css',
  './assets/fonts/IBMPlexMono-Medium.woff2', './assets/fonts/IBMPlexMono-Regular.woff2',
  './assets/fonts/IBMPlexMono-SemiBold.woff2', './assets/fonts/PublicSans-Italic[wght].woff2',
  './assets/fonts/PublicSans[wght].woff2', './assets/fonts/Silkscreen-Bold.woff2',
  './assets/fonts/Silkscreen-Regular.woff2',
  './assets/icons/archive.svg', './assets/icons/arrow-left.svg', './assets/icons/attachment.svg',
  './assets/icons/briefcase.svg', './assets/icons/building.svg', './assets/icons/calendar.svg',
  './assets/icons/check.svg', './assets/icons/checkbox-on.svg', './assets/icons/checkbox.svg',
  './assets/icons/chevron-down.svg', './assets/icons/chevron-left.svg',
  './assets/icons/chevron-right.svg', './assets/icons/clipboard.svg', './assets/icons/clock.svg',
  './assets/icons/close.svg', './assets/icons/contact.svg', './assets/icons/copy.svg',
  './assets/icons/directions.svg', './assets/icons/download.svg',
  './assets/icons/external-link.svg', './assets/icons/file.svg', './assets/icons/filter.svg',
  './assets/icons/flag.svg', './assets/icons/folder.svg', './assets/icons/gps.svg',
  './assets/icons/grid-3x3.svg', './assets/icons/inbox.svg', './assets/icons/lightbulb.svg',
  './assets/icons/link.svg', './assets/icons/lock.svg', './assets/icons/logout.svg',
  './assets/icons/mail.svg', './assets/icons/map-pin.svg', './assets/icons/message-text.svg',
  './assets/icons/monitor.svg', './assets/icons/moon.svg', './assets/icons/note.svg',
  './assets/icons/pencil.svg', './assets/icons/phone.svg', './assets/icons/plus.svg',
  './assets/icons/radio.svg', './assets/icons/reload.svg', './assets/icons/search.svg',
  './assets/icons/settings-2.svg', './assets/icons/share.svg', './assets/icons/shield.svg',
  './assets/icons/sparkles.svg', './assets/icons/square-alert.svg', './assets/icons/switch.svg',
  './assets/icons/trash.svg', './assets/icons/undo.svg', './assets/icons/user.svg',
  './assets/icons/users.svg', './assets/icons/zap.svg',
  './assets/logo/piste-a-reseau.svg'];


self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(c => c.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys
        .filter(k => k !== CACHE && k !== 'oc-kv-v1')
        .map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  let req = e.request;
  if (e.request.mode === 'navigate'){
    const nom = url.pathname.split('/').pop();
    req = new Request(/\.html$/.test(nom) ? './' + nom : './index.html');
  }
  e.respondWith(
    caches.open(CACHE).then(async c => {
      const cached = await c.match(req);
      const fresh = fetch(req).then(r => {
        if (r && r.ok) c.put(req, r.clone());
        return r;
      }).catch(() => null);
      return cached || fresh.then(r => r || cached);
    })
  );
});
