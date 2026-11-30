import { bytesToB64, b64ToBytes } from './crypto.js';
import { gonflerBorne } from './exchange.js';

export const PORTAGE_PART = 9000;
export const PORTAGE_PARTS_MAX = 64;
export const PORTAGE_ITER = 100000;
const TYPES = ['demande', 'part', 'recu', 'repli', 'present', 'hello', 'ring'];

const selDe = espace => espace === 'rdv' ? 'opencontact·portage·v1' : 'opencontact·portage·' + espace + '·v1';
export async function clePortage(code, espace = 'rdv'){
  if (!(crypto && crypto.subtle)) throw new Error('nocrypto');
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(code)),
    'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: new TextEncoder().encode(selDe(espace)), iterations: PORTAGE_ITER, hash: 'SHA-256' },
    base, 48 * 8));
  const sujet = 'oc-portage-' + Array.from(bits.subarray(0, 16)).map(b => b.toString(16).padStart(2, '0')).join('');
  const cle = await crypto.subtle.importKey('raw', bits.subarray(16, 48), { name: 'AES-GCM' }, false,
    ['encrypt', 'decrypt']);
  return { sujet, cle };
}

export async function sceller(k, msg){
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k.cle,
    new TextEncoder().encode(JSON.stringify(msg))));
  return bytesToB64(iv) + '.' + bytesToB64(ct);
}

export async function ouvrir(k, txt){
  try {
    const s = String(txt || '');
    if (s.length > PORTAGE_PART * 3) return null;
    const [a, b] = s.split('.');
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBytes(a) }, k.cle, b64ToBytes(b));
    const m = JSON.parse(new TextDecoder().decode(pt));
    return messageValide(m) ? m : null;
  } catch (e) { return null; }
}

const idOk = x => typeof x === 'string' && x.length > 0 && x.length <= 64;
const texte = (x, max) => x == null || (typeof x === 'string' && x.length <= max);
const entier = (x, max) => Number.isInteger(x) && x >= 0 && x < max;
export function messageValide(m){
  if (!m || typeof m !== 'object' || !TYPES.includes(m.t) || !idOk(m.de)) return false;
  if (m.t === 'present') return true;
  if (m.t === 'hello')
    return idOk(m.id) && texte(m.nom, 80) && texte(m.pub, 100) && texte(m.sig, 200)
      && typeof m.xpub === 'string' && m.xpub.length >= 40 && m.xpub.length <= 200;
  if (m.t === 'ring') return !!m.ring && typeof m.ring === 'object' && !Array.isArray(m.ring);
  if (m.pour != null && !idOk(m.pour)) return false;
  if (m.t === 'demande')
    return idOk(m.r) && (m.x == null || idOk(m.x)) && (m.manque == null
      || (Array.isArray(m.manque) && m.manque.length <= PORTAGE_PARTS_MAX
          && m.manque.every(i => entier(i, PORTAGE_PARTS_MAX))));
  if (m.t === 'recu' || m.t === 'repli') return idOk(m.r);
  return idOk(m.x) && Number.isInteger(m.n) && m.n >= 1 && m.n <= PORTAGE_PARTS_MAX
    && entier(m.i, m.n) && typeof m.d === 'string' && m.d.length > 0
    && m.d.length <= Math.ceil(PORTAGE_PART / 3) * 4;
}

async function compresser(payload){
  if (typeof CompressionStream === 'undefined') throw new Error('noqr');
  const json = new TextEncoder().encode(JSON.stringify(payload));
  const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
export async function decouper(payload, taille = PORTAGE_PART){
  return morceler(await compresser(payload), taille);
}
function morceler(z, taille){
  const n = Math.max(1, Math.ceil(z.length / taille));
  if (n > PORTAGE_PARTS_MAX) throw new Error('troplourd');
  const parts = [];
  for (let i = 0; i < n; i++) parts.push(bytesToB64(z.subarray(i * taille, (i + 1) * taille)));
  const x = bytesToB64(crypto.getRandomValues(new Uint8Array(9)));
  return { x, n, parts };
}

const recoller = parts => {
  const morceaux = parts.map(b64ToBytes);
  const tout = new Uint8Array(morceaux.reduce((s, m) => s + m.length, 0));
  let o = 0;
  for (const m of morceaux){ tout.set(m, o); o += m.length; }
  return tout;
};
export async function rassembler(parts){
  return gonflerBorne(recoller(parts));
}

const ECDH = { name: 'ECDH', namedCurve: 'P-256' };
const octets = s => new TextEncoder().encode(s);
export async function makeCleEchange(){
  const k = await crypto.subtle.generateKey(ECDH, true, ['deriveBits']);
  return {
    pub: bytesToB64(new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey))),
    priv: bytesToB64(new Uint8Array(await crypto.subtle.exportKey('pkcs8', k.privateKey)))
  };
}
export async function cleEntre(privB64, pubB64, idA, idB){
  const priv = await crypto.subtle.importKey('pkcs8', b64ToBytes(privB64), ECDH, false, ['deriveBits']);
  const pub = await crypto.subtle.importKey('raw', b64ToBytes(pubB64), ECDH, false, []);
  const secret = await crypto.subtle.deriveBits({ name: 'ECDH', public: pub }, priv, 256);
  const hk = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: octets('opencontact·appareils·v1'),
      info: octets([String(idA), String(idB)].sort().join('|')) },
    hk, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function decouperScelle(payload, cle, taille = PORTAGE_PART){
  const z = await compresser(payload);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cle, z));
  const tout = new Uint8Array(12 + ct.length);
  tout.set(iv, 0); tout.set(ct, 12);
  return morceler(tout, taille);
}
export async function rassemblerScelle(parts, cle){
  const tout = recoller(parts);
  let z;
  try { z = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: tout.subarray(0, 12) }, cle, tout.subarray(12))); }
  catch (e) { throw new Error('motdepasse'); }
  return gonflerBorne(z);
}

export function recolte(){
  const envois = new Map();
  let courant = null;
  const reste = e => e.parts.reduce((k, p) => k + (p ? 0 : 1), 0);
  return {
    ajouter(m){
      if (!m || m.t !== 'part') return null;
      let e = envois.get(m.x);
      if (!e){
        if (envois.size >= 4) return null;
        e = { n: m.n, parts: new Array(m.n).fill(null) };
        envois.set(m.x, e);
      }
      if (e.n !== m.n) return null;
      e.parts[m.i] = m.d;
      if (!courant || reste(e) < reste(courant)) courant = e;
      return reste(e) === 0 ? e.parts.slice() : null;
    },
    manque(x){
      const e = x == null ? courant : envois.get(x);
      if (!e) return null;
      const out = [];
      e.parts.forEach((p, i) => { if (!p) out.push(i); });
      return out;
    },
    oublier(x){
      const e = envois.get(x);
      envois.delete(x);
      if (e && e === courant) courant = null;
    },
    enCours: () => [...envois.keys()],
    avance(){ return courant ? { recues: courant.n - reste(courant), n: courant.n } : null; }
  };
}
