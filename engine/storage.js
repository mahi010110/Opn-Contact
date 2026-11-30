import { sealValue, openValue, isSealed } from './vault.js';

export const DATA_KEY = 'oc_data_v3';
export const PROFILE_KEY = 'oc_profile_v1';
export const JOURNAL_KEY = 'oc_journal_v1';
export const ORPHANS_KEY = 'oc_orphans_v1';
export const TOMBS_KEY = 'oc_tombs_v1';
export const GROUP_KEY = 'oc_group_v1';
export const SYNC_KEY = 'oc_sync_v1';
export const RELAYS_KEY = 'oc_relays_v1';
export const TURN_KEY = 'oc_turn_v1';
export const DEVICE_KEY = 'oc_device_v1';
export const DEVICES_KEY = 'oc_devices_v1';
export const PROMO_KEY = 'oc_promo_v1';
export const VAULT_KEY = 'oc_vault_v1';
export const RING_KEY = 'oc_devring_v1';
export const CAMPAIGNS_KEY = 'oc_campaigns_v1';
export const MAIL_KEY = 'oc_mail_v1';
export const AI_KEY = 'oc_ai_v1';
export const MISSIONS_KEY = 'oc_missions_v1';
export const ORDINATEUR_KEY = 'oc_companion_v1';
export const ANALYSIS_KEY = 'oc_analysis_v1';
export const PROPOSALS_KEY = 'oc_proposals_v1';
export const VUS_KEY = 'oc_vus_v1';
export const RESEAU_KEY = 'oc_reseau_v1';
export const MESSAGES_KEY = 'oc_messages_v1';
export const FILS_KEY = 'oc_fils_v1';
export const GROUPES_KEY = 'oc_groupes_v1';
export const BROUILLONS_KEY = 'oc_brouillons_v1';
export const MOI_KEY = 'oc_moi_v1';
export const THEME_KEY = 'oc_theme';
export const PREVERSION_KEY = 'oc_preversion_v1';
export const VIEW_KEY = 'oc_view';
export const OLD_V2 = 'oc_data_v2';
export const OLD_V1 = 'ais_stage_targets_v1';

let backend = 'memory';
const mem = {};
let kvDb = null;

function kvOpenIdb(){
  return new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error('noidb'));
    const open = indexedDB.open('oc_kv_v1', 1);
    open.onupgradeneeded = () => { open.result.createObjectStore('kv'); };
    open.onerror = () => rej(open.error || new Error('idb'));
    open.onsuccess = () => res(open.result);
  });
}
async function ensureDb(){
  if (kvDb) return kvDb;
  kvDb = await kvOpenIdb();
  kvDb.onclose = () => { kvDb = null; };
  return kvDb;
}
async function kvIdbReq(mode, fn){
  for (let essai = 0; ; essai++){
    try {
      const db = await ensureDb();
      return await new Promise((res, rej) => {
        let rq;
        try { rq = fn(db.transaction('kv', mode).objectStore('kv')); }
        catch (e) { return rej(e); }
        rq.onsuccess = () => res(rq.result);
        rq.onerror = () => rej(rq.error || new Error('idb'));
      });
    } catch (e) {
      kvDb = null;
      if (essai) throw e;
    }
  }
}

const CACHE_KV = 'oc-kv-v1';
const cacheUrl = k => 'oc-kv/' + encodeURIComponent(k);
let kvCache = null;
async function cacheReady(){
  if (kvCache) return kvCache;
  kvCache = await caches.open(CACHE_KV);
  return kvCache;
}

export async function kvInit(){
  if (window.storage){
    try { await window.storage.set('oc_probe', '1'); backend = 'hote'; return; } catch (e) {}
  }
  try {
    await kvIdbReq('readwrite', s => s.put('1', 'oc_probe'));
    backend = 'idb';
    return;
  } catch (e) { kvDb = null; }
  try { localStorage.setItem('oc_probe', '1'); backend = 'local'; return; } catch (e) {}
  try {
    const c = await cacheReady();
    await c.put(cacheUrl('oc_probe'), new Response('1'));
    const r = await c.match(cacheUrl('oc_probe'));
    if (r && await r.text() === '1'){ backend = 'cache'; return; }
  } catch (e) { kvCache = null; }
  backend = 'memory';
}
async function rawGet(k){
  try {
    if (backend === 'hote'){ const r = await window.storage.get(k); return r ? r.value : null; }
    if (backend === 'idb'){
      const v = await kvIdbReq('readonly', s => s.get(k));
      if (v !== undefined && v !== null) return v;
      try { return localStorage.getItem(k); } catch (e) { return null; }
    }
    if (backend === 'local') return localStorage.getItem(k);
    if (backend === 'cache'){
      const r = await (await cacheReady()).match(cacheUrl(k));
      return r ? await r.text() : null;
    }
    return mem[k] ?? null;
  } catch (e) { return null; }
}
async function rawSet(k, v){
  try {
    if (backend === 'hote'){ await window.storage.set(k, v); return true; }
    if (backend === 'idb'){ await kvIdbReq('readwrite', s => s.put(v, k)); return true; }
    if (backend === 'local'){ localStorage.setItem(k, v); return true; }
    if (backend === 'cache'){ await (await cacheReady()).put(cacheUrl(k), new Response(v)); return true; }
    mem[k] = v; return false;
  } catch (e) { return false; }
}
export async function kvDel(k){
  try {
    if (backend === 'hote'){
      if (typeof window.storage.delete === 'function') await window.storage.delete(k);
      else await window.storage.set(k, '');
      return true;
    }
    if (backend === 'idb'){ await kvIdbReq('readwrite', s => s.delete(k)); }
    if (backend === 'cache') await (await cacheReady()).delete(cacheUrl(k));
    try { localStorage.removeItem(k); } catch (e) {}
    if (backend === 'memory') delete mem[k];
    return true;
  } catch (e) { return false; }
}

export const SEALABLE = new Set([DATA_KEY, PROFILE_KEY, JOURNAL_KEY, ORPHANS_KEY,
  TOMBS_KEY, GROUP_KEY, SYNC_KEY, RELAYS_KEY, TURN_KEY, DEVICE_KEY, DEVICES_KEY, PROMO_KEY, RING_KEY,
  CAMPAIGNS_KEY, MAIL_KEY, AI_KEY, MISSIONS_KEY, ORDINATEUR_KEY, ANALYSIS_KEY,
  PROPOSALS_KEY, VUS_KEY, RESEAU_KEY, GROUPES_KEY, MESSAGES_KEY, FILS_KEY, BROUILLONS_KEY, MOI_KEY]);
let vKey = null;
export function vaultAttach(key){ vKey = key || null; }
export function vaultDetach(){ vKey = null; }
export function vaultActive(){ return !!vKey; }

export async function kvGet(k){
  const raw = await rawGet(k);
  if (raw == null || !isSealed(raw)) return raw;
  if (!vKey) throw new Error('verrou');
  return openValue(vKey, k, raw);
}
export async function kvSet(k, v){
  if (vKey && SEALABLE.has(k) && v != null && !isSealed(v))
    v = await sealValue(vKey, k, String(v));
  return rawSet(k, v);
}
export async function vaultSealAll(){
  let n = 0;
  for (const k of SEALABLE){
    const raw = await rawGet(k);
    if (raw != null && raw !== '' && !isSealed(raw)){ await kvSet(k, raw); n++; }
  }
  return n;
}
export async function vaultOpenAll(){
  if (!vKey) throw new Error('verrou');
  let n = 0;
  for (const k of SEALABLE){
    const raw = await rawGet(k);
    if (raw != null && isSealed(raw)){ await rawSet(k, await openValue(vKey, k, raw)); n++; }
  }
  return n;
}
export async function vaultReseal(oldKey, newKey){
  let n = 0;
  for (const k of SEALABLE){
    const raw = await rawGet(k);
    if (raw == null || !isSealed(raw)) continue;
    let clear;
    try { clear = await openValue(oldKey, k, raw); }
    catch (e) {
      try { await openValue(newKey, k, raw); continue; }
      catch (e2) { throw new Error('coffre'); }
    }
    await rawSet(k, await sealValue(newKey, k, clear));
    n++;
  }
  vKey = newKey;
  return n;
}
export function getBackend(){ return backend; }

function idbReq(mode, fn){
  return new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error('noidb'));
    const open = indexedDB.open('oc_docs_v1', 1);
    open.onupgradeneeded = () => { open.result.createObjectStore('docs'); };
    open.onerror = () => rej(open.error || new Error('idb'));
    open.onsuccess = () => {
      const db = open.result;
      let rq;
      try { rq = fn(db.transaction('docs', mode).objectStore('docs')); }
      catch (e) { db.close(); return rej(e); }
      rq.onsuccess = () => { res(rq.result); db.close(); };
      rq.onerror = () => { rej(rq.error || new Error('idb')); db.close(); };
    };
  });
}
export const docGet = k => idbReq('readonly', s => s.get(k));
export const docPut = (k, v) => idbReq('readwrite', s => s.put(v, k));
export const docDel = k => idbReq('readwrite', s => s.delete(k));
export const docClear = () => idbReq('readwrite', s => s.clear());

export const CLES_A_EFFACER = [DATA_KEY, PROFILE_KEY, JOURNAL_KEY, ORPHANS_KEY, TOMBS_KEY, GROUP_KEY,
  SYNC_KEY, RELAYS_KEY, TURN_KEY, PROMO_KEY, DEVICE_KEY, DEVICES_KEY, RING_KEY, VAULT_KEY,
  CAMPAIGNS_KEY, MAIL_KEY, AI_KEY, MISSIONS_KEY, ORDINATEUR_KEY, ANALYSIS_KEY, PROPOSALS_KEY, VUS_KEY,
  RESEAU_KEY, GROUPES_KEY, MESSAGES_KEY, FILS_KEY, BROUILLONS_KEY, MOI_KEY, PREVERSION_KEY, OLD_V2, OLD_V1];
export async function effacerCetAppareil(){
  for (const k of CLES_A_EFFACER) await kvDel(k);
  await docClear().catch(() => {});
}
export function docList(){
  return new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error('noidb'));
    const open = indexedDB.open('oc_docs_v1', 1);
    open.onupgradeneeded = () => { open.result.createObjectStore('docs'); };
    open.onerror = () => rej(open.error || new Error('idb'));
    open.onsuccess = () => {
      const db = open.result;
      let keys = null, vals = null;
      const done = () => {
        if (!keys || !vals) return;
        res(keys.map((k, i) => Object.assign({ key: String(k) }, vals[i])));
        db.close();
      };
      try {
        const s = db.transaction('docs').objectStore('docs');
        const kq = s.getAllKeys();
        const vq = s.getAll();
        kq.onsuccess = () => { keys = kq.result; done(); };
        vq.onsuccess = () => { vals = vq.result; done(); };
        kq.onerror = vq.onerror = () => { rej(new Error('idb')); db.close(); };
      } catch (e) { db.close(); rej(e); }
    };
  });
}
