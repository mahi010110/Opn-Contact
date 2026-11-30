import { todayISO, localISO, fmtDate, uid } from '../engine/utils.js';
import { CLOSE_REASONS, normalizeCompany, normalizeContact,
         normalizeProfile, pushHist } from '../engine/model.js';
import { contactKey } from '../engine/merge.js';
import { mergeTombs } from '../engine/sync.js';
import { DATA_KEY, PROFILE_KEY, JOURNAL_KEY, ORPHANS_KEY, TOMBS_KEY, THEME_KEY, GROUP_KEY,
         OLD_V2, OLD_V1, kvInit, kvGet, kvSet, kvDel, getBackend } from '../engine/storage.js';
import { sheetOpen } from './dom.js';

export const S = {
  companies: [],
  orphans: [],
  tombs: [],
  profile: null,
  journal: [],
  theme: 'light',
  themeChoix: 'auto',
  route: 'aujourdhui'
};
const tard = new Set();
let prevu = false;
export function apresImage(fn){
  tard.add(fn);
  if (prevu) return;
  prevu = true;
  requestAnimationFrame(() => setTimeout(() => {
    prevu = false;
    const l = [...tard];
    tard.clear();
    l.forEach(f => f());
  }, 0));
}
const rafraichir = () => bus.refresh();
export const bus = {
  refresh(){},
  apresImage(){ apresImage(rafraichir); }
};

export function setSaveWarn(bad){
  const w = document.getElementById('saveWarn');
  if (w) w.hidden = !bad;
}
const tabs = ('BroadcastChannel' in window) ? new BroadcastChannel('oc_tabs') : null;
let selfTab = Math.random().toString(36).slice(2);
function tellTabs(){
  if (tabs) tabs.postMessage(selfTab);
  document.dispatchEvent(new CustomEvent('oc:change'));
}
if (tabs) tabs.addEventListener('message', e => {
  if (e.data === selfTab) return;
  if (sheetOpen()){ S.stale = true; return; }
  reloadFromStorage();
});
export async function reloadFromStorage(){
  S.stale = false;
  await loadAll();
  bus.refresh();
}

export function saveData(){ kvSet(DATA_KEY, JSON.stringify(S.companies)).then(ok => setSaveWarn(!ok)); tellTabs(); }
export function saveProfile(){
  S.profile.updatedAt = Date.now();
  kvSet(PROFILE_KEY, JSON.stringify(S.profile)).then(ok => setSaveWarn(!ok));
  tellTabs();
}
export function saveOrphans(){ kvSet(ORPHANS_KEY, JSON.stringify(S.orphans)).then(ok => setSaveWarn(!ok)); tellTabs(); }
export function saveTombs(){ kvSet(TOMBS_KEY, JSON.stringify(S.tombs)); }
export function applySynced(r){
  S.companies = r.companies;
  S.orphans = r.orphans;
  S.tombs = r.tombs;
  if (r.profile) S.profile = r.profile;
  kvSet(DATA_KEY, JSON.stringify(S.companies)).then(ok => setSaveWarn(!ok));
  kvSet(ORPHANS_KEY, JSON.stringify(S.orphans));
  kvSet(TOMBS_KEY, JSON.stringify(S.tombs));
  kvSet(PROFILE_KEY, JSON.stringify(S.profile));
  tellTabs();
}
const JOURNAL_IDS_MAX = 200;
export function saveJournal(){ kvSet(JOURNAL_KEY, JSON.stringify(S.journal)); }
export function logJ(txt, cid, ids){
  const e = { t: Date.now(), txt, cid: cid || null };
  const l = (ids || []).filter(Boolean);
  if (l.length) e.ids = l.slice(0, JOURNAL_IDS_MAX);
  S.journal.push(e);
  if (S.journal.length > 200) S.journal = S.journal.slice(-200);
  kvSet(JOURNAL_KEY, JSON.stringify(S.journal));
}

export const choixTheme = v => (v === 'light' || v === 'dark') ? v : 'auto';
const mqSombre = matchMedia('(prefers-color-scheme: dark)');
export const themeVoulu = choix => choix === 'auto' ? (mqSombre.matches ? 'dark' : 'light') : choix;
export function applyTheme(t){
  S.theme = t;
  document.documentElement.dataset.theme = t;
  document.getElementById('metaTheme').content = (t === 'dark') ? '#1E232B' : '#F7F6F1';
}
export function choisirTheme(choix, persist = true){
  S.themeChoix = choixTheme(choix);
  applyTheme(themeVoulu(S.themeChoix));
  if (persist) kvSet(THEME_KEY, S.themeChoix);
  try { localStorage.setItem(THEME_KEY, S.themeChoix); } catch (e) {}
}
mqSombre.addEventListener('change', () => { if (S.themeChoix === 'auto') applyTheme(themeVoulu('auto')); });

export async function loadAll(){
  await kvInit();
  const [t, pRaw, jRaw, oRaw, tbRaw, raw] = await Promise.all(
    [THEME_KEY, PROFILE_KEY, JOURNAL_KEY, ORPHANS_KEY, TOMBS_KEY, DATA_KEY].map(kvGet));
  S.themeChoix = choixTheme(t);
  S.theme = themeVoulu(S.themeChoix);
  let p = null;
  try { p = JSON.parse(pRaw); } catch (e) {}
  S.profile = normalizeProfile(p);
  try { S.journal = JSON.parse(jRaw) || []; } catch (e) { S.journal = []; }
  if (!Array.isArray(S.journal)) S.journal = [];
  try { S.orphans = (JSON.parse(oRaw) || []).map(normalizeContact); } catch (e) { S.orphans = []; }
  try { S.tombs = mergeTombs(JSON.parse(tbRaw) || [], []); } catch (e) { S.tombs = []; }
  kvDel(GROUP_KEY).catch(() => {});
  if (raw){
    try { S.companies = (JSON.parse(raw) || []).map(normalizeCompany); } catch (e) { S.companies = []; }
  }
  if (!S.companies.length){
    for (const k of [OLD_V2, OLD_V1]){
      const old = await kvGet(k);
      if (!old) continue;
      try {
        const arr = JSON.parse(old) || [];
        if (arr.length){ S.companies = arr.map(normalizeCompany); saveData(); break; }
      } catch (e) {}
    }
  }
  if (getBackend() === 'memory') setSaveWarn(true);
}

export const isClosed = c => !!c.closedReason;

export function setNextAction(c, text, dateISO, ctId){
  c.nextActionText = String(text || '').trim();
  c.nextAction = dateISO || '';
  if (ctId && (c.contacts || []).some(t => t.id === ctId)) c.nextActionCt = ctId;
  else delete c.nextActionCt;
  c.updatedAt = Date.now();
  if (c.nextAction) pushHist(c, 'À faire : ' + (c.nextActionText || 'faire le point') + ' — ' + fmtDate(c.nextAction));
  saveData();
}
export function activateContact(c, ct){
  if (!ct || ct.activatedAt) return;
  ct.activatedAt = todayISO();
  c.updatedAt = Date.now();
  saveData();
}
export function markDone(c){
  const label = c.nextActionText || 'l’action prévue';
  pushHist(c, 'Fait : ' + label);
  logJ('Fait : ' + label + ' — ' + c.name, c.id);
  c.nextAction = '';
  c.nextActionText = '';
  delete c.nextActionCt;
  c.updatedAt = Date.now();
  saveData();
}
export function closePiste(c, reason){
  if (!CLOSE_REASONS[reason]) return;
  c.closedReason = reason;
  c.closedAt = todayISO();
  c.nextAction = '';
  c.nextActionText = '';
  delete c.nextActionCt;
  c.updatedAt = Date.now();
  pushHist(c, 'Clôturée — ' + CLOSE_REASONS[reason].label);
  logJ('Clôturée (' + CLOSE_REASONS[reason].label + ') : ' + c.name, c.id);
  saveData();
}
export function reopenPiste(c){
  c.closedReason = '';
  c.closedAt = '';
  c.updatedAt = Date.now();
  pushHist(c, 'Rouverte');
  logJ('Rouverte : ' + c.name, c.id);
  saveData();
}
export function deletePiste(c){
  S.companies = S.companies.filter(x => x.id !== c.id);
  S.tombs = mergeTombs(S.tombs, [{ id: c.id, t: Date.now() }]);
  saveTombs();
  saveData();
  logJ('Supprimée : ' + c.name);
}
export function undeletePiste(c){
  S.tombs = S.tombs.filter(t => t.id !== c.id);
  c.updatedAt = Date.now();
  S.companies.push(c);
  saveTombs();
  saveData();
}

export const ctLabel = ct => ct.name || ct.email || ct.phone || 'contact';

export function addOrphan(raw){
  const ct = normalizeContact(raw);
  S.orphans.push(ct);
  saveOrphans();
  logJ('Contact à rattacher : ' + ctLabel(ct));
  return ct;
}
export function removeOrphan(id){
  S.orphans = S.orphans.filter(o => o.id !== id);
  saveOrphans();
}
export function attachContact(c, raw){
  const ct = normalizeContact(raw);
  if (ct.extra){ delete ct.extra.company; if (!Object.keys(ct.extra).length) delete ct.extra; }
  const k = contactKey(ct);
  const known = k ? (c.contacts || []).find(t => contactKey(t) === k) : null;
  if (known){
    for (const f of ['name','role','email','phone','link','note'])
      if (!known[f] && ct[f]) known[f] = ct[f];
    pushHist(c, 'Contact complété : ' + ctLabel(ct));
  } else {
    (c.contacts = c.contacts || []).push(ct);
    pushHist(c, 'Contact ajouté : ' + ctLabel(ct));
  }
  c.updatedAt = Date.now();
  logJ('Contact ' + (known ? 'complété' : 'ajouté') + ' : ' + ctLabel(ct) + ' → ' + c.name, c.id);
  saveData();
  return known ? 'merged' : 'added';
}

export function hasDemo(){ return S.companies.some(c => c.demo); }
export function addDemo(){
  const mk = (x, days, text) => {
    const c = normalizeCompany(Object.assign({ id: uid(), demo: true }, x));
    if (text){
      c.nextActionText = text;
      const d = new Date(); d.setDate(d.getDate() + days);
      c.nextAction = localISO(d);
    }
    c.history = [{ d: todayISO(), t: 'Piste d’exemple' }];
    return c;
  };
  S.companies.push(
    mk({ name: 'Orange Cyberdefense', city: 'Lille', domain: 'cyber', status: 'active',
         desc: 'Filiale cybersécurité d’Orange', techs: 'SOC, EDR, Fortinet',
         contacts: [{ name: 'Nadia Rahmani', role: 'RH', email: 'nadia.rahmani@exemple.fr' }] },
       -4, 'Relancer le RH'),
    mk({ name: 'Damart — DSI', city: 'Roubaix', domain: 'dsi', status: 'todo',
         desc: 'DSI du groupe textile', techs: 'Windows Server, réseau magasin' },
       0, 'Envoyer la candidature'),
    mk({ name: 'OVHcloud', city: 'Roubaix', domain: 'cloud', status: 'reply',
         desc: 'Hébergeur européen', techs: 'Linux, OpenStack',
         contacts: [{ name: 'Théo Vasseur', role: 'Team lead infra', email: 'theo.vasseur@exemple.fr' }] },
       3, 'Préparer l’entretien')
  );
  saveData();
}
export function removeDemo(){
  const ids = new Set(S.companies.filter(c => c.demo).map(c => c.id));
  S.companies = S.companies.filter(c => !c.demo);
  const avant = S.journal.length;
  S.journal = S.journal.filter(e => !(e && e.cid && ids.has(e.cid)));
  if (S.journal.length !== avant) kvSet(JOURNAL_KEY, JSON.stringify(S.journal));
  saveData();
}
