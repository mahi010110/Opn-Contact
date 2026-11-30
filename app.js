import { APP_VERSION } from './engine/model.js';
import { THEME_KEY, kvInit, kvGet } from './engine/storage.js';
import { initVerrou } from './ui/verrou.js';
import { S, bus, loadAll, reloadFromStorage, choisirTheme } from './ui/state.js';
import { $, $$, toast, installFoldMotion, sheetOpen } from './ui/dom.js';
import { renderToday } from './ui/today.js';
import { renderPistes } from './ui/pistes.js';
import { renderEchanger } from './ui/echanger.js';
import { renderMoi } from './ui/moi.js';
import { openCapture } from './ui/capture.js';
import { downloadBackup, closeReglages } from './ui/moi.js';
import { ecouterInstallation } from './ui/installer.js';
import { initSyncLive } from './ui/synclive.js';
import { destination, titreDe, navigation } from './engine/destinations.js';

ecouterInstallation();

const VIEWS = {
  aujourdhui: renderToday,
  pistes: renderPistes,
  echanger: renderEchanger,
  moi: renderMoi
};

function routeFromHash(){
  const { id, ancienne } = destination(location.hash, navigation());
  if (ancienne) history.replaceState(history.state, '', location.pathname + location.search + '#/' + id);
  return id;
}
function render(){
  if (S.stale && !sheetOpen()){ reloadFromStorage(); return; }
  for (const k in VIEWS) $('#view-' + k).hidden = (k !== S.route);
  VIEWS[S.route]();
  $$('[data-r]').forEach(a => {
    const on = a.dataset.r === S.route;
    a.classList.toggle('on', on);
    if (a.closest('nav')) a.setAttribute('aria-current', on ? 'page' : 'false');
  });
}
const places = Object.create(null);
let routePrec = null;
let premierRendu = true;
function applyRoute(){
  const suivante = routeFromHash();
  const memeOnglet = suivante === routePrec;
  if (!memeOnglet && routePrec){
    const v = $('#view-' + routePrec);
    if (v) places[routePrec] = v.scrollTop;
  }
  S.route = suivante;
  routePrec = suivante;
  render();
  const v = $('#view-' + suivante);
  if (v) v.scrollTop = memeOnglet ? 0 : (places[suivante] || 0);
  document.title = titreDe(suivante) + ' — Opn Contact';
  if (!premierRendu){
    const h = v && v.querySelector('h1');
    if (h){ h.tabIndex = -1; h.focus({ preventScroll: true }); }
  }
  premierRendu = false;
}
export function auSommet(route){
  const v = $('#view-' + route);
  if (!v) return;
  v.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
}
bus.refresh = render;

(async function init(){
  console.info('Opn Contact', APP_VERSION);
  await kvInit();
  choisirTheme(await kvGet(THEME_KEY), false);
  installFoldMotion();
  await initVerrou();
  await loadAll();
  choisirTheme(S.themeChoix, false);
  $('#sbVer').textContent = APP_VERSION;

  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  import('./ui/zone-visible.js').then(m => m.suivreZoneVisible()).catch(() => {});

  window.addEventListener('hashchange', applyRoute);
  $$('[data-r]').forEach(a => a.addEventListener('click', () => {
    if (a.dataset.r === 'moi' && S.route === 'moi') closeReglages();
    if (a.dataset.r === S.route) auSommet(S.route);
  }));
  $('#bnAdd').addEventListener('click', () => openCapture());
  $('#btnAddTop').addEventListener('click', () => openCapture());
  $('#swCopy').addEventListener('click', () => downloadBackup());

  document.addEventListener('keydown', e => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (sheetOpen()) return;
    e.preventDefault();
    if (S.route !== 'pistes') location.hash = '#/pistes';
    setTimeout(() => { try { $('#piQ').focus(); } catch (x) {} }, 60);
  });

  applyRoute();

  setTimeout(() => { initSyncLive().catch(() => {}); }, 2000);

  const sp = new URLSearchParams(location.search);
  if (sp.has('title') || sp.has('text') || sp.has('url')){
    const text = sp.get('text') || '';
    const website = sp.get('url') || (text.match(/https?:\/\/\S+/) || [''])[0];
    let name = (sp.get('title') || '')
      .replace(/\s*[|–—-]\s*(LinkedIn|Indeed|Glassdoor|Welcome to the Jungle|HelloWork).*$/i, '').trim();
    if (!name) name = text.replace(website, '').trim().split('\n')[0].slice(0, 80).trim();
    const desc = text.replace(website, '').trim().slice(0, 300);
    ['title', 'text', 'url'].forEach(k => sp.delete(k));
    history.replaceState(null, '', location.pathname + (sp.toString() ? '?' + sp : '') + location.hash);
    openCapture({ name, website, desc: desc !== name ? desc : '' });
  }

  if ('serviceWorker' in navigator){
    const avaitUnSW = !!navigator.serviceWorker.controller;
    let relu = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!avaitUnSW || relu) return;
      relu = true;
      location.reload();
    });
    navigator.serviceWorker.register('sw.js').then(reg => {
      const demander = () => reg.update().catch(() => {});
      demander();
      document.addEventListener('visibilitychange', () => { if (!document.hidden) demander(); });
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        if (!w) return;
        w.addEventListener('statechange', () => {
          if (w.state === 'installed' && navigator.serviceWorker.controller)
            toast('Nouvelle version — un instant.');
        });
      });
    }).catch(() => {});
  }

  if (new URLSearchParams(location.search).has('test')){
    import('./tests.js').then(m => m.runSelfTests())
      .then(R => {
      window.__ocTests = R;
      const ko = R.filter(r => r.résultat !== '✓').length;
      toast(ko ? `Auto-tests : ${ko} échec(s) sur ${R.length} — détails en console`
               : `Auto-tests : ${R.length}/${R.length} OK ✓`);
      });
  }
})();
