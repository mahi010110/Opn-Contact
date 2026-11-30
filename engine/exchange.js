import { decryptOC2, unsealOC1, bytesToB64, b64ToBytes } from './crypto.js';
import { APP_VERSION } from './model.js';

function extraSans(extra, prives){
  if (!extra || typeof extra !== 'object') return null;
  const out = {};
  for (const k of Object.keys(extra)) if (!prives.includes(k)) out[k] = extra[k];
  return Object.keys(out).length ? out : null;
}
export function communityView(c, keep, moi){
  const garder = keep ? new Set(keep) : null;
  const out = {
    name: c.name, city: c.city, domain: c.domain, desc: c.desc, address: c.address,
    website: c.website, techs: c.techs, positions: c.positions, process: c.process, tips: c.tips,
    contacts: (c.contacts || []).filter(t => !t.pourMoi && (!garder || garder.has(t.id))).map(t => {
      const ct = { name: t.name, role: t.role, email: t.email, phone: t.phone, link: t.link, note: t.note, conf: t.conf };
      const ex = extraSans(t.extra, ['activatedAt', 'src', 'via', 'accord', 'pourMoi']);
      if (ex) ct.extra = ex;
      return ct;
    }),
    lat: c.lat, lng: c.lng, verifiedAt: c.verifiedAt, confirmations: c.confirmations, updatedAt: c.updatedAt
  };
  if (c.siren) out.siren = c.siren;
  const qui = String(c.vecuQui || moi || '').trim();
  if (c.vecu && qui){
    out.vecu = c.vecu;
    out.vecuQui = qui;
  }
  const ex = extraSans(c.extra, ['nextActionCt', 'suite', 'offre']);
  if (ex) out.extra = ex;
  return out;
}
const b64url = u8 => bytesToB64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function b64urlToBytes(s){
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return b64ToBytes(s);
}
export async function encodeOCQ(list, keep, moi){
  if (typeof CompressionStream === 'undefined') throw new Error('noqr');
  const json = new TextEncoder().encode(JSON.stringify(sharePayload(list, keep, moi)));
  const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return 'OCQ1.' + b64url(new Uint8Array(await new Response(stream).arrayBuffer()));
}
export const OCQ_OUT_MAX = 4000000;
export async function decodeOCQ(compact){
  return gonflerBorne(b64urlToBytes(String(compact).slice(5)));
}
export async function gonflerBorne(bytes){
  if (typeof DecompressionStream === 'undefined') throw new Error('noqr');
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const parts = [];
  let size = 0;
  try {
    for (;;){
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > OCQ_OUT_MAX){
        reader.cancel().catch(() => {});
        throw new Error('troplourd');
      }
      parts.push(value);
    }
  } catch (e) {
    throw new Error(e.message === 'troplourd' ? 'troplourd' : 'format');
  }
  try { return JSON.parse(await new Blob(parts).text()); }
  catch (e) { throw new Error('format'); }
}

const RDV_ABC = 'abcdefghjkmnpqrstuvwxyz23456789';
export function makeRdvCode(){
  const u = crypto.getRandomValues(new Uint8Array(10));
  const c = i => RDV_ABC[u[i] % RDV_ABC.length];
  return [0, 1, 2, 3, 4].map(c).join('') + '-' + [5, 6, 7, 8, 9].map(c).join('');
}
export function rdvNorm(txt){
  const s = String(txt || '').toLowerCase().split('').filter(ch => RDV_ABC.includes(ch)).join('');
  return (s.length >= 8 && s.length <= 24) ? s : '';
}
export const rdvWrap = code => 'OCR1.' + code;
export function rdvParse(raw){
  const s = String(raw || '').trim();
  if (!/^OCR1\./i.test(s)) return null;
  return rdvNorm(s.slice(5)) || null;
}

export const linkWrap = phrase => 'OCL1.' + String(phrase || '').trim().toLowerCase();
export function linkParse(raw){
  const s = String(raw || '').trim();
  if (!/^OCL1\./i.test(s)) return null;
  const p = s.slice(5).trim().toLowerCase();
  return /^[a-z0-9][a-z0-9-]{3,39}$/.test(p) ? p : null;
}

export const OCQP_CHUNK = 800;
export const OCQP_MAX = 512;
export function splitOCQ(ocq, size){
  size = size || OCQP_CHUNK;
  ocq = String(ocq);
  if (ocq.length <= size) return [ocq];
  const n = Math.ceil(ocq.length / size);
  return Array.from({ length: n }, (_, i) =>
    'OCQP.' + (i + 1) + '.' + n + '.' + ocq.slice(i * size, (i + 1) * size));
}
export function makeOCQJoiner(){
  let total = 0;
  let parts = {};
  return raw => {
    const m = /^OCQP\.(\d+)\.(\d+)\./.exec(String(raw || ''));
    if (!m) return null;
    const i = +m[1], n = +m[2];
    if (n < 2 || i < 1 || i > n || n > OCQP_MAX) return null;
    if (total && n !== total){ total = 0; parts = {}; }
    total = n;
    parts[i] = String(raw).slice(m[0].length);
    const got = Object.keys(parts).length;
    const done = got === n;
    return { done, got, total: n,
             text: done ? Array.from({ length: n }, (_, k) => parts[k + 1]).join('') : '' };
  };
}

export async function parseInput(raw, pass){
  const s = String(raw || '').trim();
  if (!s) throw new Error('vide');
  if (s.length > 4000000) throw new Error('troplourd');
  const compact = s.replace(/\s+/g, '');
  let obj;
  if (compact.startsWith('OC2.')){
    if (!pass) throw new Error('besoinpass');
    obj = await decryptOC2(compact, pass);
  } else if (compact.startsWith('OC1.')){
    obj = unsealOC1(compact);
  } else if (compact.startsWith('OCQ1.')){
    obj = await decodeOCQ(compact);
  } else {
    try { obj = JSON.parse(s); } catch (e) { throw new Error('format'); }
  }
  if (Array.isArray(obj)) obj = { companies: obj };
  if (!obj || !Array.isArray(obj.companies)) throw new Error('format');
  obj.companies = obj.companies.filter(x => x && typeof x === 'object' && x.name);
  if (obj.companies.length > 2000) throw new Error('tropdepistes');
  return obj;
}
export function sharePayload(list, keep, moi){
  const pick = typeof keep === 'function' ? keep : () => null;
  return { v: 4, app: APP_VERSION, kind: 'share',
    companies: list.map(c => communityView(c, pick(c), moi)) };
}
export function fullPayload(companies, profile, orphans, tombs){
  const out = { v: 4, app: APP_VERSION, kind: 'full', profile, companies };
  if (Array.isArray(orphans) && orphans.length) out.orphans = orphans;
  if (Array.isArray(tombs) && tombs.length) out.tombs = tombs;
  return out;
}
