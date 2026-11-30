import { uid } from '../engine/utils.js';
import { normalizeProfile } from '../engine/model.js';
import { fullPayload } from '../engine/exchange.js';
import { syncMerge, syncPrivateMerge } from '../engine/sync.js';
import { edAvailable, makeDeviceKeys, recoveryKeys, ringInit, ringAddDevice,
         ringCommand, ringTransfer, ringRecover, ringRekey, ringRename, nomAppareil,
         mergeRing, actionsFor, deviceIn, edSign, edVerify } from '../engine/ring.js';
import { SYNC_KEY, RELAYS_KEY, TURN_KEY, DEVICE_KEY, DEVICES_KEY, RING_KEY,
         CAMPAIGNS_KEY, MISSIONS_KEY, kvGet, kvSet, effacerCetAppareil } from '../engine/storage.js';
import { causeLiaison, relayTally, liaisonStage, RELAIS_DEFAUT, TURN_DEFAUT,
         PORTAGE_APRES_MS, PORTAGE_RELANCE_MS, PORTAGE_PAS_MS } from '../engine/transport.js';
import { clePortage, sceller, ouvrir as ouvrirMessage, recolte, makeCleEchange, cleEntre,
         decouperScelle, rassemblerScelle } from '../engine/portage.js';
import { fnv } from '../engine/crypto.js';
import { S, bus, applySynced, saveProfile, logJ } from './state.js';
import { ic, toast, showUndo } from './dom.js';

let libP = null;
let libM = null;
const loadLib = () => libP || (libP = import('../assets/vendor/trystero-nostr.min.js')
  .then(m => (libM = m), e => { libP = null; throw e; }));

const relaisQuiRepondent = new Set();
const relaisQuiPortent = new Set();
const relaisQuiRefusent = new Set();
function ecouterRelais(socks){
  for (const k in (socks || {})){
    const s = socks[k];
    if (!s || s.__ocEcoute) continue;
    s.__ocEcoute = true;
    s.addEventListener('message', e => {
      relaisQuiRepondent.add(k);
      const d = e && e.data;
      if (typeof d !== 'string' || d.length > 2048) return;
      if (d.indexOf('"OK"') < 0 && d.indexOf('"EVENT"') < 0) return;
      let m;
      try { m = JSON.parse(d); } catch (x) { return; }
      if (!Array.isArray(m)) return;
      if (m[0] === 'OK' && m[2] === false){ relaisQuiRefusent.add(k); return; }
      if (m[0] === 'OK' && m[2] === true){ relaisQuiPortent.add(k); relaisQuiRefusent.delete(k); return; }
      if (m[0] === 'EVENT'){ relaisQuiPortent.add(k); relaisQuiRefusent.delete(k); }
    });
  }
}
function ecouterTot(){
  for (const d of [0, 60, 150, 300, 600, 1000, 1500])
    setTimeout(() => { try { ecouterRelais(libM && libM.getRelaySockets()); } catch (e) {} }, d);
}

export const relaySnapshot = () => {
  const socks = libM && libM.getRelaySockets();
  ecouterRelais(socks);
  return relayTally(socks, relaisQuiRepondent, relaisQuiRefusent, relaisQuiPortent);
};

const GRACE_MS = 12000;

export function watchLiaison(getPeers, cb){
  const t0 = Date.now();
  let rtcFail = false, cause = '';
  const tick = () => cb(liaisonStage({
    relays: relaySnapshot(), peers: getPeers(), exchanged: getPeers() > 0,
    rtcFail, graceOver: Date.now() - t0 > GRACE_MS
  }), cause);
  const iv = setInterval(tick, 2000);
  return { stop: () => clearInterval(iv), tick,
    fail: err => { rtcFail = true; cause = causeLiaison(err); dernierEchec = cause; tick(); } };
}

let dernierEchec = '';
export const echecLiaison = () => dernierEchec;

async function sha256hex(s){
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(h)).map(b => b.toString(16).padStart(2, '0')).join('');
}
export async function openRoom(kind, phrase, callbacks){
  const { joinRoom } = await loadLib();
  const id = kind + '-' + (await sha256hex('opencontact·' + kind + '·' + phrase)).slice(0, 24);
  const cfg = { appId: 'opencontact', password: phrase };
  cfg.relayConfig = { urls: RELAIS_DEFAUT };
  try {
    const urls = JSON.parse(await kvGet(RELAYS_KEY) || 'null');
    if (Array.isArray(urls) && urls.length) cfg.relayConfig = { urls };
  } catch (e) {}
  cfg.turnConfig = TURN_DEFAUT;
  try {
    const turn = JSON.parse(await kvGet(TURN_KEY) || 'null');
    if (Array.isArray(turn) && turn.length) cfg.turnConfig = turn;
  } catch (e) {}
  if (!cfg.turnConfig.length) delete cfg.turnConfig;
  const r = joinRoom(cfg, id, callbacks);
  ecouterTot();
  return r;
}
export async function ouvrirPortage(code, surMessage, espace = 'rdv'){
  const lib = await loadLib();
  const T = lib.relayTopic;
  const k = await clePortage(code, espace);
  const moi = lib.selfId;
  const vus = new Set();
  const abonnes = new Map();
  let ferme = false;
  const recevoir = async (t, contenu) => {
    if (ferme || vus.has(contenu)) return;
    if (vus.size > 400) vus.clear();
    vus.add(contenu);
    const m = await ouvrirMessage(k, contenu);
    if (m && m.de !== moi && !ferme) surMessage(m);
  };
  const rattraper = () => {
    for (const c of T.clients()) if (!abonnes.has(c)) abonnes.set(c, T.subscribe(c, k.sujet, recevoir));
  };
  rattraper();
  const iv = setInterval(rattraper, 1000);
  return {
    moi,
    envoyer: async msg => {
      if (ferme) return;
      const txt = await sceller(k, Object.assign({ de: moi }, msg));
      for (const c of T.clients()) T.publish(c, k.sujet, txt).catch(() => {});
    },
    fermer: () => {
      if (ferme) return;
      ferme = true;
      clearInterval(iv);
      for (const stop of abonnes.values()) try { stop(); } catch (e) {}
      abonnes.clear();
    }
  };
}

export async function leaveRoom(r){
  if (!r) return;
  try { r.onPeerJoin = null; r.onPeerLeave = null; } catch (e) {}
  try { await r.leave(); } catch (e) {}
}
export function makePhrase(){
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  const u = crypto.getRandomValues(new Uint8Array(10));
  const c = i => abc[u[i] % abc.length];
  return [0, 1, 2, 3, 4].map(c).join('') + '-' + [5, 6, 7, 8, 9].map(c).join('');
}

function guessName(){
  const ua = navigator.userAgent;
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad'
    : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows'
    : /Mac/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Appareil';
  const br = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox'
    : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  return os + (br ? ' · ' + br : '');
}
let selfP = null;
export function deviceSelf(){
  if (!selfP) selfP = (async () => {
    try {
      const d = JSON.parse(await kvGet(DEVICE_KEY) || 'null');
      if (d && d.id) return d;
    } catch (e) {}
    const d = { id: uid(), name: guessName() };
    await kvSet(DEVICE_KEY, JSON.stringify(d));
    return d;
  })().catch(e => { selfP = null; throw e; });
  return selfP.then(d => Object.assign({}, d));
}
export async function loadDevices(){
  try { return JSON.parse(await kvGet(DEVICES_KEY) || '[]') || []; } catch (e) { return []; }
}
async function upsertDevice(id, name){
  const list = (await loadDevices()).filter(d => d && d.id && d.id !== id);
  list.unshift({ id, name: String(name || 'Appareil').slice(0, 40), seen: Date.now() });
  list.sort((a, b) => (b.seen || 0) - (a.seen || 0));
  await kvSet(DEVICES_KEY, JSON.stringify(list.slice(0, 12)));
}
export async function removeDevice(id){
  const list = (await loadDevices()).filter(d => d.id !== id);
  await kvSet(DEVICES_KEY, JSON.stringify(list));
}
export const DEVICES_MAX = 5;

export function nomDe(id, annonce){
  const d = getRing() && deviceIn(getRing(), id);
  return (d && d.name) || annonce || 'Appareil';
}
let nomAdopte = null;
async function adopterMonNom(){
  const self = await deviceSelf();
  const d = getRing() && deviceIn(getRing(), self.id);
  if (!d || !d.name || d.name === self.name) return false;
  const renomme = Object.assign({}, self, { name: d.name });
  await kvSet(DEVICE_KEY, JSON.stringify(renomme));
  selfP = Promise.resolve(renomme);
  nomAdopte = d.name;
  if (sendHello) sendHello();
  return true;
}

export async function renommerSoi(brut){
  await loadRingSt();
  if (getRing()) return false;
  const nom = nomAppareil(brut);
  if (!nom) return false;
  const self = await deviceSelf();
  if (nom === self.name) return true;
  const renomme = Object.assign({}, self, { name: nom });
  await kvSet(DEVICE_KEY, JSON.stringify(renomme));
  selfP = Promise.resolve(renomme);
  nomAdopte = nom;
  logJ('Appareil renommé : ' + self.name + ' → ' + nom);
  if (sendHello) sendHello();
  emit();
  return true;
}

let ringSt = null;
let ringLoaded = false;
async function loadRingSt(){
  if (ringLoaded) return ringSt;
  ringLoaded = true;
  try { ringSt = JSON.parse(await kvGet(RING_KEY) || 'null'); } catch (e) { ringSt = null; }
  return ringSt;
}
const saveRingSt = () => kvSet(RING_KEY, JSON.stringify(ringSt));
export const getRing = () => (ringSt && ringSt.ring) || null;
export async function anneauLu(){
  await loadRingSt();
  return getRing();
}
export async function amMain(){
  const r = getRing();
  if (!r) return false;
  return r.main === (await deviceSelf()).id;
}
export async function ensureKeys(){
  await loadRingSt();
  if (ringSt && ringSt.keys) return ringSt.keys;
  if (!(await edAvailable())) return null;
  const keys = await makeDeviceKeys();
  ringSt = Object.assign({ ring: null, applied: [] }, ringSt || {}, { keys });
  await saveRingSt();
  return keys;
}
async function ensureEchange(){
  await loadRingSt();
  if (ringSt && ringSt.xkeys) return ringSt.xkeys;
  let xkeys;
  try { xkeys = await makeCleEchange(); } catch (e) { return null; }
  ringSt = Object.assign({ ring: null, keys: null, applied: [] }, ringSt || {}, { xkeys });
  await saveRingSt();
  return xkeys;
}
export async function ensureRing(recoveryPhrase){
  const keys = await ensureKeys();
  if (!keys) return false;
  if (ringSt.ring) return true;
  const self = await deviceSelf();
  const rec = await recoveryKeys(recoveryPhrase);
  ringSt.ring = await ringInit(self, keys.pub, keys.seed, rec.pub);
  await saveRingSt();
  logJ('Appareil principal : ' + self.name);
  sendRing();
  emit();
  return true;
}
export async function recoverRing(oldPhrase, newPhrase){
  const keys = await ensureKeys();
  if (!keys) return false;
  const self = await deviceSelf();
  const newRec = await recoveryKeys(newPhrase);
  if (ringSt.ring){
    const oldRec = await recoveryKeys(oldPhrase);
    ringSt.ring = await ringRecover(ringSt.ring, oldRec.seed, self, keys.pub, newRec.pub);
  } else {
    ringSt.ring = await ringInit(self, keys.pub, keys.seed, newRec.pub);
  }
  ringSt.applied = [];
  await saveRingSt();
  logJ('Récupération : cet appareil devient le principal');
  sendRing();
  emit();
  return true;
}
export async function rekeyRing(newPhrase){
  await loadRingSt();
  if (!ringSt || !ringSt.ring || !ringSt.keys) return false;
  if (!(await amMain())) return false;
  const self = await deviceSelf();
  const newRec = await recoveryKeys(newPhrase);
  ringSt.ring = await ringRekey(ringSt.ring, ringSt.keys.seed, self.id, newRec.pub);
  await saveRingSt();
  sendRing();
  emit();
  return true;
}
export async function ringDo(cmd, targetId){
  if (!(await amMain())) return false;
  ringSt.ring = await ringCommand(ringSt.ring, ringSt.keys.seed, cmd, targetId);
  await saveRingSt();
  if (cmd === 'remove' || cmd === 'ban' || cmd === 'wipe') await removeDevice(targetId);
  logJ('Commande appareil : ' + cmd + ' → ' + targetId);
  sendRing();
  emit();
  return true;
}
export async function ringRenommer(targetId, brut){
  if (!(await amMain())) return false;
  const self = await deviceSelf();
  const avant = nomDe(targetId);
  ringSt.ring = await ringRename(ringSt.ring, ringSt.keys.seed, self.id, targetId, brut);
  await saveRingSt();
  await adopterMonNom();
  logJ('Appareil renommé : ' + avant + ' → ' + nomAppareil(brut));
  sendRing();
  emit();
  return true;
}
export async function ringMakeMain(targetId){
  if (!(await amMain())) return false;
  ringSt.ring = await ringTransfer(ringSt.ring, ringSt.keys.seed, targetId);
  await saveRingSt();
  logJ('Rôle principal transféré');
  sendRing();
  emit();
  return true;
}
async function onRingMsg(incoming){
  await loadRingSt();
  const mine = getRing();
  const r = await mergeRing(mine, incoming);
  if (!r.changed) return;
  ringSt = Object.assign({ keys: null, applied: [] }, ringSt || {}, { ring: r.ring });
  await saveRingSt();
  if (r.recovered) toast('Ton appareil principal a changé — récupération d’urgence.');
  await adopterMonNom();
  const self = await deviceSelf();
  const acts = actionsFor(r.ring, self.id, ringSt.applied);
  for (const a of acts){
    ringSt.applied = (ringSt.applied || []).concat([a.cid]).slice(-80);
    await saveRingSt();
    if (a.cmd === 'lock'){
      document.dispatchEvent(new CustomEvent('oc:ringlock'));
      toast('Verrouillé depuis ton appareil principal.');
    } else if (a.cmd === 'remove' || a.cmd === 'ban'){
      await breakLink();
      toast('Cet appareil a été retiré de tes appareils.');
    } else if (a.cmd === 'wipe'){
      logJ('Effacement demandé par l’appareil principal');
      await effacerCetAppareil();
      location.replace(location.pathname);
      return;
    }
  }
  emit();
}
let sendRingRaw = null;
function sendRing(){
  const r = getRing();
  if (r && sendRingRaw) sendRingRaw(r);
  if (r && portageSync) portageSync.ring(r);
}

const live = {
  state: 'off',
  peers: 0,
  relays: { total: 0, open: 0, pending: 0 },
  exchanged: false,
  rtcFail: false,
  cause: '',
  since: 0,
  phrase: '',
  lastStats: null,
  prevProfile: null
};
export const getSync = () => live;
const emit = () => document.dispatchEvent(new CustomEvent('oc:sync'));

let watchIv = null;
function refreshStage(force){
  if (!room) return;
  const relays = relaySnapshot();
  const stage = liaisonStage({
    relays, peers: recompter(), exchanged: live.exchanged,
    rtcFail: live.rtcFail, graceOver: Date.now() - live.since > GRACE_MS
  });
  const moved = stage !== live.state ||
    relays.open !== live.relays.open || relays.total !== live.relays.total;
  live.relays = relays;
  live.state = stage;
  if (moved || force) emit();
}
function startWatch(){
  stopWatch();
  watchIv = setInterval(() => refreshStage(false), 2000);
}
function stopWatch(){
  if (watchIv){ clearInterval(watchIv); watchIv = null; }
}

let room = null;
let sendFull = null;
let sendHello = null;
let directs = 0;
let portageSync = null;
const recompter = () => (live.peers = directs + (portageSync ? portageSync.horsDirect().length : 0));
let lastSent = '';
let sendJob = null;
let sendAgain = false;
let gen = 0;

const parseList = raw => {
  try { const v = JSON.parse(raw || '[]'); return Array.isArray(v) ? v : []; }
  catch (e) { return []; }
};
async function privateState(){
  const [campaigns, missions] = await Promise.all([kvGet(CAMPAIGNS_KEY), kvGet(MISSIONS_KEY)]);
  return { campaigns: parseList(campaigns), missions: parseList(missions) };
}
async function writePrivateState(next){
  await Promise.all([
    kvSet(CAMPAIGNS_KEY, JSON.stringify(next.campaigns || [])),
    kvSet(MISSIONS_KEY, JSON.stringify(next.missions || []))
  ]);
  document.dispatchEvent(new CustomEvent('oc:campaigns-sync'));
  document.dispatchEvent(new CustomEvent('oc:change'));
}

const sendState = () => {
  if (!(sendFull && directs) && !(portageSync && portageSync.horsDirect().length)) return;
  if (sendJob){ sendAgain = true; return; }
  sendJob = (async () => {
    do {
      sendAgain = false;
      const priv = await privateState();
      const payload = Object.assign(fullPayload(S.companies, S.profile, S.orphans, S.tombs), priv);
      const j = JSON.stringify(payload);
      if (sendFull && directs && j !== lastSent){
        lastSent = j;
        sendFull(payload);
      }
      if (portageSync) portageSync.envoyer(payload, j);
    } while (sendAgain);
  })().catch(() => {}).finally(() => {
    sendJob = null;
    if (sendAgain) sendState();
  });
};
document.addEventListener('oc:change', () => sendState());
window.addEventListener('online', () => {
  if (live.phrase && (live.state === 'err' || live.state === 'off' || live.state === 'norelay'))
    join(live.phrase, true);
});

async function closeRoom(){
  stopWatch();
  const old = room;
  room = null;
  sendFull = null;
  sendHello = null;
  sendRingRaw = null;
  lastSent = '';
  if (portageSync){ portageSync.fermer(); portageSync = null; }
  directs = 0;
  live.peers = 0;
  live.relays = { total: 0, open: 0, pending: 0 };
  live.exchanged = false;
  live.rtcFail = false;
  live.cause = '';
  await leaveRoom(old);
}

async function join(phrase, force){
  if (!force && live.phrase === phrase && (room || live.state === 'connecting')) return;
  const my = ++gen;
  live.phrase = phrase;
  live.state = 'connecting';
  live.since = Date.now();
  emit();
  await closeRoom();
  if (my !== gen) return;
  const self = await deviceSelf();
  let r;
  try {
    r = await openRoom('sync', phrase, {
      onJoinError: e => {
        if (my !== gen) return;
        live.cause = causeLiaison(e);
        dernierEchec = live.cause;
        if (!live.rtcFail) logJ('Sync appareils : pair en vue, liaison en échec (' + live.cause + ')');
        live.rtcFail = true;
        refreshStage(false);
      }
    });
  } catch (e) {
    if (my !== gen) return;
    live.state = 'err';
    emit();
    return;
  }
  if (my !== gen){ await leaveRoom(r); return; }
  room = r;
  startWatch();
  refreshStage(false);

  const keys = await ensureKeys();
  if (my !== gen) return;
  const hello = r.makeAction('hello');
  sendHello = () => hello.send({ id: self.id, name: nomAdopte || self.name, pub: keys ? keys.pub : '' });
  const appareilDuPair = new Map();
  hello.onMessage = async (obj, meta) => {
    if (!obj || !obj.id || obj.id === self.id) return;
    const pid = meta && meta.peerId;
    if (pid) appareilDuPair.set(pid, obj.id);
    if (portageSync) portageSync.direct(obj.id, true);
    await upsertDevice(obj.id, obj.name);
    if (obj.pub && await amMain() && !deviceIn(getRing(), obj.id)){
      ringSt.ring = await ringAddDevice(getRing(), ringSt.keys.seed, obj);
      await saveRingSt();
      sendRing();
    }
    emit();
  };
  const ringAct = r.makeAction('ring');
  sendRingRaw = d => { try { ringAct.send(d); } catch (e) {} };
  ringAct.onMessage = obj => { onRingMsg(obj).catch(() => {}); };

  const full = r.makeAction('full');
  sendFull = d => full.send(d);
  let receiveQueue = Promise.resolve();
  const recevoirComplet = obj => { receiveQueue = receiveQueue.then(async () => {
    if (my !== gen) return;
    if (!obj || obj.kind !== 'full' || !Array.isArray(obj.companies)) return;
    const r2 = syncMerge(obj, { companies: S.companies, orphans: S.orphans,
                                profile: S.profile, tombs: S.tombs });
    const minePrivate = await privateState();
    const rPriv = syncPrivateMerge(obj, minePrivate);
    const st = r2.stats;
    const changed = st.addedC + st.updatedC + st.removedC + st.addedO +
      (st.profile === 'remote' ? 1 : 0) + rPriv.stats.campaigns + rPriv.stats.missions;
    if (changed){
      const snap = {
        companies: JSON.stringify(S.companies), orphans: JSON.stringify(S.orphans),
        profile: JSON.stringify(S.profile), tombs: JSON.stringify(S.tombs),
        campaigns: JSON.stringify(minePrivate.campaigns), missions: JSON.stringify(minePrivate.missions)
      };
      if (st.profile === 'remote' && !live.prevProfile) live.prevProfile = snap.profile;
      applySynced(r2);
      if (rPriv.stats.campaigns || rPriv.stats.missions) await writePrivateState(rPriv);
      bus.refresh();
      live.lastStats = Object.assign({ t: Date.now(), campaigns: rPriv.stats.campaigns,
        missions: rPriv.stats.missions }, st);
      logJ('Sync appareils : +' + st.addedC + ', ' + st.updatedC + ' maj, ' + st.removedC + ' suppr.');
      showUndo(`${ic('check', 'ic-14')} Appareils synchronisés.`, () => {
        applySynced({
          companies: JSON.parse(snap.companies), orphans: JSON.parse(snap.orphans),
          profile: JSON.parse(snap.profile), tombs: JSON.parse(snap.tombs)
        });
        writePrivateState({ campaigns: JSON.parse(snap.campaigns), missions: JSON.parse(snap.missions) });
        live.lastStats = null;
        live.prevProfile = null;
        bus.refresh();
        emit();
      });
    }
    live.exchanged = true;
    refreshStage(true);
    sendState();
  }).catch(() => {}); };
  full.onMessage = recevoirComplet;

  r.onPeerJoin = () => {
    directs++;
    recompter();
    refreshStage(true);
    if (sendHello) sendHello();
    sendRing();
    sendState();
  };
  r.onPeerLeave = pid => {
    directs = Math.max(0, directs - 1);
    const dev = appareilDuPair.get(pid);
    if (dev && portageSync) portageSync.direct(dev, false);
    if (!recompter()) live.exchanged = false;
    refreshStage(true);
  };

  try { await ouvrirPortageSync(phrase, self, keys, my, recevoirComplet); } catch (e) {}
}

const PRESENCE_MS = 5000;
const PRESENCE_OUBLI_MS = 16000;
async function ouvrirPortageSync(phrase, self, keys, my, recevoirComplet){
  const xk = await ensureEchange();
  if (!xk || my !== gen) return;
  let sig = '';
  if (keys) try { sig = await edSign(keys.seed, 'oc-xpub:' + self.id + ':' + xk.pub); } catch (e) {}
  const entendus = new Map();
  const parSession = new Map();
  const enDirect = new Set();
  const rec = recolte();
  const envois = new Map();
  const relances = new Map();
  const minuteries = [];
  let file = Promise.resolve();
  let p = null;
  let ferme = false;
  const cleDe = d => d.cle || (d.cle = cleEntre(xk.priv, d.xpub, self.id, d.id));
  const horsDirect = () => {
    const t = Date.now();
    return [...entendus.values()].filter(d => !enDirect.has(d.id)
      && t - d.premier > PORTAGE_APRES_MS && t - d.dernier < PRESENCE_OUBLI_MS);
  };
  const publier = (e, quoi) => (file = file.then(async () => {
    for (const i of quoi){
      if (ferme) return;
      await p.envoyer({ t: 'part', pour: e.pour, x: e.x, i, n: e.n, d: e.parts[i] });
      await new Promise(res => setTimeout(res, PORTAGE_PAS_MS));
    }
  }).catch(() => {}));
  let attente = null, dernier = null;
  const vider = async () => {
    attente = null;
    if (ferme || !dernier) return;
    const { payload, j } = dernier;
    const empreinte = j.length + ':' + fnv(j).toString(36);
    for (const d of horsDirect()){
      if (d.envoye === empreinte) continue;
      d.envoye = empreinte;
      try {
        const e = await decouperScelle(payload, await cleDe(d));
        e.pour = d.id;
        envois.set(e.x, e);
        if (envois.size > 6) envois.delete(envois.keys().next().value);
        publier(e, e.parts.map((_, i) => i));
      } catch (x) { d.envoye = ''; }
    }
  };
  const surHello = async m => {
    if (m.id === self.id) return;
    const anneau = getRing();
    const connu = anneau ? deviceIn(anneau, m.id) : null;
    if (connu && connu.pub && connu.pub !== m.pub) return;
    if (m.pub && m.sig){
      if (!(await edVerify(m.pub, m.sig, 'oc-xpub:' + m.id + ':' + m.xpub).catch(() => false))) return;
    } else if (connu && connu.pub) return;
    const t = Date.now();
    parSession.set(m.de, m.id);
    let d = entendus.get(m.id);
    if (d && d.xpub === m.xpub && t - d.dernier < PRESENCE_OUBLI_MS){ d.dernier = t; return; }
    d = { id: m.id, xpub: m.xpub, premier: t, dernier: t, cle: null, envoye: '' };
    entendus.set(m.id, d);
    await upsertDevice(m.id, m.nom || '');
    if (m.pub && await amMain() && !deviceIn(getRing(), m.id)){
      ringSt.ring = await ringAddDevice(getRing(), ringSt.keys.seed, { id: m.id, name: m.nom, pub: m.pub });
      await saveRingSt();
    }
    minuteries.push(setTimeout(() => {
      if (ferme) return;
      recompter(); refreshStage(true); sendRing(); sendState();
    }, PORTAGE_APRES_MS + 500));
    emit();
  };
  const surPart = async m => {
    if (m.pour !== self.id) return;
    const d = entendus.get(parSession.get(m.de));
    if (!d) return;
    const parts = rec.ajouter(m);
    if (!parts){
      if (!relances.has(m.x)){
        let tours = 0;
        const t = setInterval(() => {
          const manque = rec.manque(m.x);
          if (ferme || !manque || !manque.length || ++tours > 10){ clearInterval(t); relances.delete(m.x); return; }
          p.envoyer({ t: 'demande', r: self.id, x: m.x, manque, pour: d.id }).catch(() => {});
        }, PORTAGE_RELANCE_MS);
        relances.set(m.x, t);
        minuteries.push(t);
      }
      return;
    }
    rec.oublier(m.x);
    clearInterval(relances.get(m.x));
    relances.delete(m.x);
    let obj;
    try { obj = await rassemblerScelle(parts, await cleDe(d)); } catch (e) { return; }
    recevoirComplet(obj);
  };
  p = await ouvrirPortage(phrase, m => {
    if (ferme) return;
    if (m.t === 'hello'){ surHello(m).catch(() => {}); return; }
    if (m.t === 'ring'){ onRingMsg(m.ring).catch(() => {}); return; }
    if (m.t === 'part'){ surPart(m).catch(() => {}); return; }
    if (m.t === 'demande' && m.pour === self.id && m.x && envois.has(m.x)){
      const e = envois.get(m.x);
      const quoi = Array.isArray(m.manque) && m.manque.length ? m.manque.filter(i => i < e.n) : e.parts.map((_, i) => i);
      publier(e, quoi);
    }
  }, 'appareils');
  if (ferme || my !== gen){ p.fermer(); return; }
  const annoncer = () => p.envoyer({ t: 'hello', id: self.id, nom: self.name,
    pub: keys ? keys.pub : '', xpub: xk.pub, sig }).catch(() => {});
  portageSync = {
    horsDirect,
    direct: (id, oui) => { oui ? enDirect.add(id) : enDirect.delete(id); },
    envoyer: (payload, j) => { dernier = { payload, j }; if (!attente) attente = setTimeout(vider, 1500); },
    ring: r => p.envoyer({ t: 'ring', ring: r }).catch(() => {}),
    fermer: () => {
      ferme = true;
      clearTimeout(attente);
      minuteries.forEach(t => { clearTimeout(t); clearInterval(t); });
      p.fermer();
    }
  };
  annoncer();
  minuteries.push(setInterval(annoncer, PRESENCE_MS));
  let compte = live.peers;
  minuteries.push(setInterval(() => {
    const avant = compte;
    compte = recompter();
    if (compte !== avant){
      if (!compte) live.exchanged = false;
      refreshStage(true);
    }
  }, 1000));
}

export async function startSync(phrase, force){
  await kvSet(SYNC_KEY, phrase);
  join(phrase, force);
}
export async function breakLink(){
  gen++;
  await closeRoom();
  live.state = 'off';
  live.phrase = '';
  live.lastStats = null;
  live.prevProfile = null;
  await kvSet(SYNC_KEY, '');
  await kvSet(DEVICES_KEY, '[]');
  emit();
}
export function keepMyProfile(){
  if (!live.prevProfile) return;
  S.profile = normalizeProfile(JSON.parse(live.prevProfile));
  saveProfile();
  live.prevProfile = null;
  emit();
  toast('Profil repris ✓');
}
export async function initSyncLive(){
  const saved = (await kvGet(SYNC_KEY)) || '';
  if (saved) join(saved);
}
