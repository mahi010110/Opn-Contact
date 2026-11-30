import { esc } from '../engine/utils.js';
import { STATUSES, DOMAINS } from '../engine/model.js';
import { openSheet, ic, clavier, annoncer } from './dom.js';
import { sortSectionHTML, bindSortSection, sortIsDefault } from './sort.js';

export const filterState = () => ({ status: [], domain: [] });
export const filterOn = ft => !!(ft.status.length || ft.domain.length);
export const filterClear = ft => { ft.status = []; ft.domain = []; };
export const filterArgs = ft => ({ status: ft.status, domain: ft.domain });
export const affineCount = (ft, st) =>
  ft.status.length + ft.domain.length + (st && !sortIsDefault(st) ? 1 : 0);
const bascule = (arr, k) => {
  const i = arr.indexOf(k);
  if (i < 0) arr.push(k); else arr.splice(i, 1);
};

export function openAffinerSheet(ft, st, o, onChange){
  o = o || {};
  const sh = openSheet({ title: 'Affiner', icon: 'filter' });
  const render = () => {
    const pool = typeof o.pool === 'function' ? (o.pool() || []) : null;
    const compte = (champ, k) => pool ? pool.filter(c => (c[champ] || 'autre') === k).length : null;
    const chip = (grp, defs, sel, k, eteint) => {
      const on = sel.includes(k);
      const n = compte(grp === 'st' ? 'status' : 'domain', k);
      const mort = eteint && !on;
      return `<button class="fl-chip${on ? ' on' : ''}${mort ? ' fl-off' : ''}"
                 data-${grp}="${k}" aria-pressed="${on}"${mort ? ' disabled' : ''}>
         <span class="dotc" style="background:${defs[k].color}"></span>${defs[k].label}${
        n == null ? '' : `<span class="fl-n">${n}</span>`}</button>`;
    };
    const chipsSt = () => Object.keys(STATUSES)
      .map(k => chip('st', STATUSES, ft.status, k, pool && !compte('status', k))).join('');
    const chipsDom = () => Object.keys(DOMAINS)
      .filter(k => !pool || compte('domain', k) || ft.domain.includes(k))
      .map(k => chip('dom', DOMAINS, ft.domain, k, false)).join('');
    const dom = chipsDom();
    sh.body.innerHTML =
      `${o.withStatus === false ? '' :
        `<div class="lbl-row"><label>Statut</label></div>
         <div class="fl-grid">${chipsSt()}</div>`}
       ${dom ? `<div class="lbl-row"><label>Domaine</label></div>
                <div class="fl-grid">${dom}</div>` : ''}
       ${sortSectionHTML(st)}`;
    sh.body.querySelectorAll('[data-st]').forEach(b =>
      b.addEventListener('click', () => { bascule(ft.status, b.dataset.st); onChange(); render(); }));
    sh.body.querySelectorAll('[data-dom]').forEach(b =>
      b.addEventListener('click', () => { bascule(ft.domain, b.dataset.dom); onChange(); render(); }));
    bindSortSection(sh.body, st, () => { onChange(); render(); });
  };
  render();
  return sh;
}

export function affinerBtnHTML(ft, st, o){
  const n = affineCount(ft, st);
  const lbl = n ? `Affiner — ${n} actif${n > 1 ? 's' : ''}` : 'Affiner';
  if (o && o.seg)
    return (
      `<button class="lb-seg${n ? ' on' : ''}" data-affiner
               aria-label="${lbl}" title="${lbl}">${ic('filter', 'ic-14')}</button>`);
  if (o && o.leger)
    return (
      `<button class="lb-act${n ? ' on' : ''}" data-affiner
               aria-label="${lbl}" title="${lbl}">${ic('filter', 'ic-14')}<span>Affiner</span>${
        n ? `<span class="af-n">${n}</span>` : ''}</button>`);
  return (
    `<button class="btn icon-btn${n ? ' sort-on af-btn' : ''}" data-affiner
             aria-label="${lbl}" title="${lbl}">${ic('filter', 'ic-14')}${
      n ? `<span class="af-n">${n}</span>` : ''}</button>`);
}
export function bindAffinerBtn(root, ft, st, o, onChange){
  root.querySelector('[data-affiner]')?.addEventListener('click', () =>
    openAffinerSheet(ft, st, o || {}, onChange));
}

export function barreListeHTML(o){
  return (
    `<div class="stick-guet" aria-hidden="true"></div>
     <div class="listbar lb-cmd">
       <div class="lb-box">
         <button class="lb-seg lb-all" data-tout aria-pressed="${!!o.tout}"
                 aria-label="${o.tout ? 'Ne rien garder' : 'Tout garder'} — ${o.n | 0} piste${(o.n | 0) > 1 ? 's' : ''} sur ${o.total | 0}">
           ${ic(o.tout ? 'checkbox-on' : 'checkbox', 'ic-20')}
         </button>
         <div class="lb-find">
           <span class="ic ic-14 srch-i" aria-hidden="true"></span>
           <input class="lb-q" data-q type="search" value="${esc(o.q || '')}"
                  placeholder="Chercher une piste…" aria-label="Chercher une piste" ${clavier('cherche')}>
         </div>
         ${affinerBtnHTML(o.ft, o.st, { seg: true })}
       </div>
     </div>`);
}

export function majTout(zone, o){
  const b = zone.querySelector('[data-tout]');
  if (!b) return;
  const n = o.n | 0;
  b.setAttribute('aria-pressed', !!o.tout);
  b.setAttribute('aria-label',
    `${o.tout ? 'Ne rien garder' : 'Tout garder'} — ${n} piste${n > 1 ? 's' : ''} sur ${o.total | 0}`);
  b.innerHTML = ic(o.tout ? 'checkbox-on' : 'checkbox', 'ic-20');
}

export function bindBarreListe(zone, o){
  const inp = zone.querySelector('[data-q]');
  let h = null;
  inp?.addEventListener('input', () => {
    clearTimeout(h);
    h = setTimeout(() => o.onQ(inp.value), 180);
  });
  inp?.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    if (!inp.value){ inp.blur(); return; }
    clearTimeout(h);
    inp.value = '';
    o.onQ('');
  });
  zone.addEventListener('click', e => { if (e.target.closest('[data-tout]')) o.onTout(); });
  zone.querySelector('[data-pli]')?.addEventListener('click', o.onPli);
  bindAffinerBtn(zone, o.ft, o.st, { pool: o.pool }, o.onAffine);
}

export function direCombien(k, q){
  if (!q) return;
  annoncer(k ? `${k} piste${k > 1 ? 's' : ''} trouvée${k > 1 ? 's' : ''}`
             : 'Aucune piste pour « ' + q + ' »');
}
export const rienTrouveHTML = () =>
  `<p class="hint" style="text-align:center;margin:14px 0">${ic('search', 'ic-14')} Aucune piste ne correspond.</p>`;
