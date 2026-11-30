import { DOMAINS, STATUSES, POSITIONS } from './model.js';
import { scoreOf } from './score.js';
import { distKm } from './utils.js';

export const NATURAL_DIR = {
  recent: 'desc', action: 'asc', dist: 'asc', score: 'desc',
  az: 'asc', status: 'asc', contacts: 'desc'
};
export const SORT_LEVELS_MAX = 3;

const collator = new Intl.Collator('fr');
const STATUS_ORD = Object.keys(STATUSES);
const KEY_FNS = {
  recent:   c => c.updatedAt || 0,
  az:       c => c.name,
  action:   c => c.nextAction || null,
  score:    c => scoreOf(c),
  status:   c => STATUS_ORD.indexOf(c.status),
  contacts: c => (c.contacts || []).length,
  dist:     (c, pos) => c.lat == null ? null : distKm(pos.lat, pos.lng, c.lat, c.lng)
};
const STR_KEY = { az: 1, action: 1 };

export function fold(s){
  return String(s == null ? '' : s)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[‘’‛`]/g, "'")
    .toLowerCase();
}
export function foldAligned(s){
  const str = String(s == null ? '' : s);
  let out = '';
  for (const ch of str){
    const f = fold(ch);
    if (f.length === ch.length){ out += f; continue; }
    const low = ch.toLowerCase();
    out += (low.length === ch.length) ? low : ch;
  }
  return out;
}
export function queryWords(q){
  return fold(q).split(/\s+/).filter(Boolean);
}

export function blobOf(c){
  const cts = (c.contacts || []).map(t => [t.name, t.role, t.email, t.phone, t.note].join(' ')).join(' ');
  const pos = (c.positions || []).map(p => POSITIONS[p]).join(' ');
  return fold([c.name, c.city, c.address, c.desc, c.techs, c.tips, c.process,
          DOMAINS[c.domain]?.label, pos, cts].join(' '));
}
const retenu = (v, sel) => {
  if (sel == null || sel === '') return true;
  if (Array.isArray(sel)) return !sel.length || sel.includes(v);
  return v === sel;
};
export function filterCompanies(companies, opts){
  const { domain = '', status = '', sort = 'recent', dir = '', userPos = null } = opts || {};
  const words = queryWords(opts && opts.q);
  const arr = companies.filter(c => {
    if (!retenu(c.domain, domain)) return false;
    if (!retenu(c.status, status)) return false;
    if (words.length){
      const b = blobOf(c);
      if (!words.every(w => b.includes(w))) return false;
    }
    return true;
  });
  let levels = (opts && Array.isArray(opts.sorts) && opts.sorts.length)
    ? opts.sorts : [{ sort, dir }];
  levels = levels
    .filter(l => l && KEY_FNS[l.sort] && (l.sort !== 'dist' || userPos))
    .slice(0, SORT_LEVELS_MAX);
  if (!levels.length) levels = [{ sort: 'recent', dir: '' }];
  const signs = levels.map(l => ((l.dir || NATURAL_DIR[l.sort] || 'desc') === 'asc') ? 1 : -1);
  const strs = levels.map(l => STR_KEY[l.sort] || 0);
  const deco = arr.map(c => ({ c, k: levels.map(l => KEY_FNS[l.sort](c, userPos)) }));
  deco.sort((A, B) => {
    for (let i = 0; i < levels.length; i++){
      const va = A.k[i], vb = B.k[i];
      if (va == null || vb == null){
        if (va != null) return -1;
        if (vb != null) return 1;
        continue;
      }
      const d = strs[i] ? collator.compare(va, vb) : va - vb;
      if (d) return signs[i] * d;
    }
    return (B.c.updatedAt || 0) - (A.c.updatedAt || 0);
  });
  return deco.map(x => x.c);
}

function hintFields(c){
  const out = [];
  const put = (field, text) => { const s = String(text || '').trim(); if (s) out.push({ field, text: s }); };
  (c.contacts || []).forEach(t =>
    put('contact', [[t.name, t.role].filter(Boolean).join(' — '), t.email, t.phone, t.note]
      .filter(Boolean).join(' · ')));
  put('techs', c.techs);
  put('desc', c.desc);
  put('tips', c.tips);
  put('process', c.process);
  put('address', c.address);
  put('positions', (c.positions || []).map(p => POSITIONS[p]).filter(Boolean).join(', '));
  put('domain', DOMAINS[c.domain] && DOMAINS[c.domain].label);
  put('name', c.name);
  put('city', c.city);
  return out;
}
export const HINT_MAX = 64;
function excerpt(text, words, max){
  const low = foldAligned(text);
  const found = [];
  for (const w of words){
    let i = low.indexOf(w);
    while (i >= 0){ found.push([i, w.length]); i = low.indexOf(w, i + w.length); }
  }
  if (!found.length) return null;
  found.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged = [];
  for (const [s, l] of found){
    const last = merged[merged.length - 1];
    if (last && s <= last[0] + last[1]) last[1] = Math.max(last[1], s + l - last[0]);
    else merged.push([s, l]);
  }
  const first = merged[0][0];
  let a = Math.max(0, first - 12);
  if (a > 0){
    const back = text.lastIndexOf(' ', a);
    const debut = back >= 0 ? back + 1 : 0;
    if (first - debut < max) a = debut;
    else {
      const sp = text.indexOf(' ', a - 1);
      if (sp >= 0 && sp < first) a = sp + 1;
    }
  }
  const b = Math.min(text.length, a + max);
  const head = a > 0 ? '…' : '';
  return {
    text: head + text.slice(a, b) + (b < text.length ? '…' : ''),
    marks: merged.filter(([s]) => s >= a && s < b)
      .map(([s, l]) => [s - a + head.length, Math.min(l, b - s)])
  };
}
export function searchHint(c, q, opts){
  const words = queryWords(q);
  if (!words.length) return null;
  const skip = new Set((opts && opts.skip) || []);
  const max = (opts && opts.max) || HINT_MAX;
  const fields = hintFields(c);
  if (skip.size){
    const vu = fold(fields.filter(f => skip.has(f.field)).map(f => f.text).join(' '));
    if (words.every(w => vu.includes(w))) return null;
  }
  for (const f of fields){
    if (skip.has(f.field)) continue;
    const cut = excerpt(f.text, words, max);
    if (cut) return { field: f.field, text: cut.text, marks: cut.marks };
  }
  return null;
}

export function filterOrphans(orphans, q){
  const words = queryWords(q);
  const arr = (orphans || []).slice();
  if (!words.length) return arr;
  return arr.filter(o => {
    const b = fold([o.name, o.role, o.email, o.phone, o.note, o.link,
      (o.extra && o.extra.company) || ''].join(' '));
    return words.every(w => b.includes(w));
  });
}
