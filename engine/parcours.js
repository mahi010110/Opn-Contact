import { normName, uid } from './utils.js';

export const PARCOURS = {
  stage:      { label: 'Stage' },
  alternance: { label: 'Alternance' },
  emploi:     { label: 'Emploi' }
};
export const PARCOURS_MAX = 20;
const MOIS = /^\d{4}-(0[1-9]|1[0-2])$/;
const ID_OK = /^[\w:-]{1,64}$/;

export function normalizeParcours(arr){
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const x of arr){
    if (!x || typeof x !== 'object') continue;
    const entreprise = String(x.entreprise || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!entreprise || !PARCOURS[x.quoi]) continue;
    const debut = MOIS.test(x.debut) ? x.debut : '';
    let fin = MOIS.test(x.fin) ? x.fin : '';
    if (debut && fin && fin < debut) fin = '';
    const e = { id: ID_OK.test(String(x.id || '')) ? String(x.id) : uid(), entreprise, quoi: x.quoi, debut, fin };
    if (x.pisteId && ID_OK.test(String(x.pisteId))) e.pisteId = String(x.pisteId);
    out.push(e);
    if (out.length >= PARCOURS_MAX) break;
  }
  return out;
}

const enCours = e => !!(e.debut && !e.fin);
const cle = e => e.fin || e.debut || '';
function trier(l){
  return l.slice().sort((a, b) => (enCours(b) - enCours(a)) || cle(b).localeCompare(cle(a)));
}

export function parcoursDe(profile, companies){
  const saisis = normalizeParcours(profile && profile.parcours);
  const lies = new Set(saisis.map(e => e.pisteId).filter(Boolean));
  const noms = new Set(saisis.map(e => normName(e.entreprise)));
  const deduits = [];
  for (const c of companies || []){
    if (!c || c.vecuQui || (c.vecu !== 'stage' && c.vecu !== 'alternance')) continue;
    if (lies.has(c.id) || noms.has(normName(c.name))) continue;
    deduits.push({ id: 'piste:' + c.id, entreprise: c.name, quoi: c.vecu, debut: '', fin: '',
                   pisteId: c.id, deduit: true });
  }
  return trier([...saisis, ...deduits]);
}

const an = m => m ? m.slice(0, 4) : '';
export function periodeParcours(e){
  const d = an(e && e.debut), f = an(e && e.fin);
  if (d && !f) return 'depuis ' + d;
  if (d && f) return d === f ? d : d + '-' + f;
  return f;
}

export function phraseParcours(list, max = 2){
  return (list || []).slice(0, max).map(e => {
    const p = periodeParcours(e);
    return `${e.quoi} chez ${e.entreprise}${p ? ` (${p})` : ''}`;
  }).join(', ');
}
