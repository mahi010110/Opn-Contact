
const VERBES = {
  todo:   ['Envoyer la candidature', 'Trouver un contact', 'Appeler'],
  active: ['Relancer', 'Appeler', 'Repasser sur place'],
  reply:  ['Répondre', 'Préparer l’entretien', 'Envoyer le CV']
};
export function nextActionSuggestions(c){
  const base = VERBES[(c && c.status) || 'todo'] || VERBES.todo;
  const dejaLa = String((c && c.nextActionText) || '').trim().toLowerCase();
  return base.filter(v => v.toLowerCase() !== dejaLa);
}

export function dueFollowups(companies, today){
  const out = [];
  for (const c of (companies || [])){
    if (c.closedReason || !c.nextAction) continue;
    if (c.nextAction > today) continue;
    const lateDays = daysBetween(c.nextAction, today);
    const touches = (c.history || []).filter(h => /envoyé|relance|préparé/i.test(h.t)).length;
    out.push({ id: c.id, name: c.name, when: c.nextAction, lateDays,
      verb: c.nextActionText || 'Faire le point', touches });
  }
  out.sort((a, b) => (b.lateDays - a.lateDays) || (b.touches - a.touches));
  return out;
}
export const SILENCE_RELANCE = 7;
export const SILENCE_DERNIERE = 21;
export const SILENCE_TROP_TARD = 45;

export function derniereTrace(c, today){
  const hist = (c.history || []).map(h => h && h.d).filter(Boolean).sort();
  const jour = hist.length ? hist[hist.length - 1]
    : (Number(c.updatedAt) > 1e12 ? new Date(c.updatedAt).toISOString().slice(0, 10) : null);
  if (!jour || jour > today) return 0;
  return daysBetween(jour, today);
}

export function silentPistes(companies, today){
  const out = [];
  for (const c of (companies || [])){
    if (c.closedReason || c.nextAction) continue;
    if (!c.status || c.status === 'todo') continue;
    const jours = derniereTrace(c, today);
    if (jours < SILENCE_RELANCE) continue;
    const cran = jours >= SILENCE_TROP_TARD ? 'late'
               : jours >= SILENCE_DERNIERE ? 'now' : 'soon';
    out.push({ id: c.id, name: c.name, jours, cran, status: c.status,
      geste: cran === 'late' ? 'clore' : 'relancer' });
  }
  const poids = s => (s === 'reply' ? 2 : 1);
  out.sort((a, b) => (b.jours - a.jours) || (poids(b.status) - poids(a.status))
                  || String(a.name).localeCompare(String(b.name), 'fr'));
  return out;
}

const RE_DONNE = /^Donné \(([^)]+)\)\s*:\s*(\d+)\s*piste/;
const RE_RECU  = /^Reçu (?:du (groupe)|de (la promo|.+?))\s*:\s*\+(\d+)\s*piste\(?s?\)?(?:\s*,\s*(\d+)\s*complét)?/;
export function exchangeLog(journal, limit = 8){
  const out = [];
  let i = -1;
  for (const e of (journal || [])){
    i++;
    const txt = e && typeof e.txt === 'string' ? e.txt : '';
    const t = Number.isFinite(+(e && e.t)) ? +e.t : 0;
    const ids = Array.isArray(e && e.ids) ? e.ids.filter(x => typeof x === 'string' && x) : [];
    let m = RE_DONNE.exec(txt);
    if (m){ out.push({ i, t, sens: 'donne', canal: m[1], n: +m[2], qui: '', ids }); continue; }
    m = RE_RECU.exec(txt);
    if (m){
      const qui = m[1] ? '' : m[2];
      out.push({ i, t, sens: 'recu', canal: '', n: +m[3], enrichi: +(m[4] || 0), ids,
        qui: qui === 'la promo' ? '' : qui });
    }
  }
  out.sort((a, b) => (b.t || 0) - (a.t || 0));
  return limit > 0 ? out.slice(0, limit) : out;
}
export function canalCourt(canal){
  const c = String(canal || '').toLowerCase();
  if (!c) return '';
  if (c.includes('groupe') || c.includes('promo')) return 'groupe';
  if (c.includes('qr')) return 'QR';
  return String(canal);
}

function daysBetween(a, b){
  const d1 = Date.UTC(...a.split('-').map((n, i) => i === 1 ? +n - 1 : +n));
  const d2 = Date.UTC(...b.split('-').map((n, i) => i === 1 ? +n - 1 : +n));
  return Math.round((d2 - d1) / 86400000);
}


export function aDemarrer(c){
  return !!c && !c.closedReason && (!c.status || c.status === 'todo') && !c.nextAction;
}

export function recuesDormantes(companies, journal, today){
  const venue = new Map();
  for (const x of exchangeLog(journal, 0)){
    if (x.sens !== 'recu' || !x.t) continue;
    const jour = new Date(x.t).toISOString().slice(0, 10);
    for (const id of x.ids){
      const dejaVu = venue.get(id);
      if (!dejaVu || jour < dejaVu.jour) venue.set(id, { jour, qui: x.qui || '' });
    }
  }
  const out = [];
  for (const c of (companies || [])){
    if (!c || c.demo || c.closedReason) continue;
    if (c.status !== 'todo' || c.nextAction) continue;
    const v = venue.get(c.id);
    if (!v || v.jour > today) continue;
    const jours = daysBetween(v.jour, today);
    if (jours < SILENCE_RELANCE) continue;
    const cran = jours >= SILENCE_TROP_TARD ? 'late'
               : jours >= SILENCE_DERNIERE ? 'now' : 'soon';
    out.push({ id: c.id, name: c.name, qui: v.qui, jours, cran,
      city: c.city || '', contacts: (c.contacts || []).length,
      joignable: (c.contacts || []).some(t => t && t.email) });
  }
  out.sort((a, b) => (b.joignable - a.joignable)
                  || (b.contacts - a.contacts)
                  || (b.jours - a.jours)
                  || String(a.name).localeCompare(String(b.name), 'fr'));
  return out;
}

export function jamaisDonnees(companies, journal){
  const sorties = new Set();
  let aDejaDonne = false;
  for (const x of exchangeLog(journal, 0)){
    if (x.sens !== 'donne') continue;
    aDejaDonne = true;
    for (const id of x.ids) sorties.add(id);
  }
  if (!aDejaDonne) return [];
  return (companies || [])
    .filter(c => c && !c.demo && !c.closedReason && !sorties.has(c.id))
    .map(c => ({ id: c.id, name: c.name, city: c.city || '',
      status: c.status, updatedAt: c.updatedAt || 0 }))
    .sort((a, b) => (b.updatedAt - a.updatedAt)
                 || String(a.name).localeCompare(String(b.name), 'fr'));
}

const RE_EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const RE_PHONE = /(?:(?:\+|00)\d{1,3}[\s.-]?)?(?:\(?\d{1,4}\)?[\s.-]?){2,5}\d{2,4}/;
const RE_URL = /\b((?:https?:\/\/|www\.)[^\s<>()]+)/i;
const ROLE_HINT = /\b(RH|DRH|DSI|RSSI|CTO|CEO|DG|responsable|charg[ée]e?|recruteu(?:r|se)|manager|directrice?|ing[ée]nieure?|talent|people|consultante?)\b/i;

export function contactFromSignature(text){
  const raw = String(text || '');
  const lines = raw.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const out = {};
  const emailM = raw.match(RE_EMAIL);
  if (emailM) out.email = emailM[0].toLowerCase();
  const phoneM = raw.replace(RE_EMAIL, ' ').match(RE_PHONE);
  if (phoneM && phoneM[0].replace(/\D/g, '').length >= 8) out.phone = phoneM[0].replace(/\s+/g, ' ').trim();
  const urlM = raw.match(RE_URL);
  if (urlM) out.link = urlM[1].replace(/[.,;]$/, '');
  for (const l of lines){
    if (RE_EMAIL.test(l) || /\d/.test(l) || l.length > 48) continue;
    if (/^[A-ZÀ-Ÿ][\wÀ-ÿ'’-]+(?:\s+[A-ZÀ-Ÿ][\wÀ-ÿ'’.-]+){1,3}$/.test(l) && !ROLE_HINT.test(l)){
      out.name = l;
      break;
    }
  }
  for (const l of lines){
    if (l === out.name) continue;
    const m = l.match(ROLE_HINT);
    if (m && l.length <= 60){ out.role = l.replace(/^[-–—•·|]\s*/, '').trim(); break; }
  }
  if (!out.name && out.email){
    const local = out.email.split('@')[0].replace(/\d+/g, '');
    const parts = local.split(/[._-]+/).filter(p => p.length > 1);
    if (parts.length >= 2)
      out.name = parts.slice(0, 2).map(p => p[0].toUpperCase() + p.slice(1)).join(' ');
  }
  return (out.name || out.email || out.phone) ? out : null;
}

export const FILET_MIN_PISTES = 5;
export const FILET_JOURS = 30;
export function sansFilet({ pistes = 0, derniereCopie = 0, appareils = [], maintenant = Date.now() } = {}){
  if (pistes < FILET_MIN_PISTES) return false;
  const seuil = maintenant - FILET_JOURS * 86400000;
  if (Number(derniereCopie) > seuil) return false;
  if ((appareils || []).some(d => d && Number(d.seen) > seuil)) return false;
  return true;
}
