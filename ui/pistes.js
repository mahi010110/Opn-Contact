import { esc, distKm, todayISO } from '../engine/utils.js';
import { STATUSES, CLOSE_REASONS, DOMAINS, pushHist } from '../engine/model.js';
import { filterOrphans, searchHint } from '../engine/filter.js';
import { chercherPistes, raisonDe, propositions, elargir, retirer, contexteRecherche,
         correction } from '../engine/requete.js';
import { silentPistes } from '../engine/assist.js';
import { S, bus, isClosed, hasDemo, addDemo, ctLabel, deletePiste, undeletePiste,
         removeOrphan, saveOrphans, saveData, logJ } from './state.js';
import { $, ic, toast, showUndo, bindDeleteGesture, softReorder, topSheet, collerEnHaut,
         clavier, annoncer, voirAutres } from './dom.js';
import { openAffinerSheet, filterState, filterOn, filterClear, filterArgs } from './affiner.js';
import { sortState, sortArgs, sortHasDist, sortChipHTML, bindSortChip, sortIsDefault, withPos } from './sort.js';
import { dueMarkHTML, silenceMarkHTML } from './dates.js';
import { openFiche } from './fiche.js';
import { openCapture } from './capture.js';
import { openContactEditor, openAttach } from './contact.js';
import { openProspect } from './prospect.js';


let q = '';
const st = sortState('recent');
let interp = null;
let barreActive = false;
let premierId = null;
let posDemandee = false;
const mqFine = matchMedia('(pointer:fine)');
const procheActif = () => !!(interp && interp.etiquettes.some(e => e.cle === 'proche'));

const ft = filterState();
const ftOn = () => filterOn(ft);
const ftClear = () => filterClear(ft);

const CAP_LIST = 60;
const CAP_COL = 40;
const expanded = new Set();
function capped(items, key, cap){
  if (items.length <= cap || expanded.has(key)) return { shown: items, more: 0 };
  return { shown: items.slice(0, cap), more: items.length - cap };
}
const moreBtn = (key, n) =>
  `<button class="linklike tr-more" data-more="${key}">${voirAutres(n)}</button>`;

const mqWide = matchMedia('(min-width:901px)');
mqWide.addEventListener('change', () => { if (S.route === 'pistes') renderPistes(); });

const libre = e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return false;
  if (topSheet() || document.querySelector('.lock')) return false;
  const t = e.target;
  return !(t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || '')));
};
document.addEventListener('keydown', e => {
  if (e.key !== '/' || !libre(e)) return;
  if (S.route !== 'pistes') return;
  const inp = document.querySelector('#piQ');
  if (!inp) return;
  e.preventDefault();
  inp.focus();
  inp.select();
});
document.addEventListener('keydown', e => {
  if ((e.key !== 'n' && e.key !== 'N') || !libre(e)) return;
  e.preventDefault();
  openCapture();
});

const kmBit = c => ((sortHasDist(st) || procheActif()) && st.userPos && c.lat != null)
  ? Math.round(distKm(st.userPos.lat, st.userPos.lng, c.lat, c.lng)) + '\u00a0km' : '';

const silenceOf = c => silentPistes([c], todayISO())[0] || null;

function dueHTML(c){
  if (isClosed(c)) return '';
  if (!c.nextAction) return silenceMarkHTML(silenceOf(c));
  return dueMarkHTML(c.nextAction);
}

function hintHTML(c, skip){
  if (!q || !interp) return '';
  const r = raisonDe(c, interp, ctxDernier);
  const h = r.mots.length ? searchHint(c, r.mots.join(' '), { skip }) : null;
  if (!r.accent && !h) return '';
  let out = '', i = 0;
  if (h){
    for (const [s, l] of h.marks){
      out += esc(h.text.slice(i, s)) + '<mark>' + esc(h.text.slice(s, s + l)) + '</mark>';
      i = s + l;
    }
    out += esc(h.text.slice(i));
  }
  return `<div class="ri-hit">${r.accent ? `<span class="ri-why">${esc(r.accent)}</span>` : ''}${
    r.accent && h ? ' · ' : ''}${out}</div>`;
}

function sousLigne(bits){
  return bits.map((x, i) => {
    const point = i < bits.length - 1 ? '\u00a0·' : '';
    return x.startsWith('<b>') ? x + point : `<span class="nw">${x}${point}</span>`;
  }).join(' ');
}

function rowHTML(c){
  const closed = isClosed(c);
  const premier = c.id === premierId;
  const bits = [];
  if (closed) bits.push('<b>' + CLOSE_REASONS[c.closedReason].label + '</b>');
  else {
    if (c.nextAction) bits.push('<b>' + esc(c.nextActionText || 'Faire le point') + '</b>');
    else if (c.status !== 'todo') bits.push(silenceOf(c) ? 'sans nouvelles' : 'à planifier');
    bits.push(STATUSES[c.status].label);
  }
  if (kmBit(c)) bits.push(kmBit(c));
  if (c.city) bits.push(esc(c.city));
  return (
    `<div class="row-item${closed ? ' row-closed' : ''}${premier ? ' est-premier' : ''}" data-id="${c.id}">
       <div class="sw-in">
         ${premier ? '<kbd class="kbd-enter" aria-hidden="true">↵</kbd>' : ''}
         <div class="ri-main sw-cible" role="button" tabindex="0" aria-label="Ouvrir ${esc(c.name)}">
           <h3>${esc(c.name)}</h3>
           <div class="ri-sub">${sousLigne(bits)}</div>
           ${hintHTML(c, ['name', 'city'])}
         </div>
         ${dueHTML(c)}
       </div>
     </div>`);
}

function cardHTML(c){
  const bits = [kmBit(c), c.city, c.domain !== 'autre' ? DOMAINS[c.domain].label : ''].filter(Boolean);
  const bitsAvant = [kmBit(c), c.city].filter(Boolean);
  const bitsApres = [c.domain !== 'autre' ? DOMAINS[c.domain].label : ''].filter(Boolean);
  const sil = c.nextAction ? null : silenceOf(c);
  const na = c.nextAction
    ? `<span class="bc-na">${esc(c.nextActionText || 'Faire le point')} ${dueHTML(c)}</span>`
    : sil
      ? `<span class="bc-na">sans nouvelles ${silenceMarkHTML(sil)}</span>`
      : `<span class="bc-na bc-none">à planifier</span>`;
  const foot = (c.contacts || []).length
    ? ic('contact', 'ic-14') + ' ' + c.contacts.length : '';
  const premier = c.id === premierId;
  return (
    `<div class="bcard${premier ? ' est-premier' : ''}" data-id="${c.id}" draggable="true">
       <div class="sw-in">
         ${premier ? '<kbd class="kbd-enter" aria-hidden="true">↵</kbd>' : ''}
         <div class="bc-main" role="button" tabindex="0" aria-label="Ouvrir ${esc(c.name)}">
           <b>${esc(c.name)}</b>
           ${(bits.length || foot)
             ? `<span class="bc-sub">${[
                 ...bitsAvant.map(esc), foot, ...bitsApres.map(esc)
               ].filter(Boolean).join(' · ')}</span>`
             : ''}
           ${na}
           ${hintHTML(c, ['name', 'city', 'domain'])}
         </div>
       </div>
     </div>`);
}

function boardHTML(alive){
  return `<div class="board">${Object.keys(STATUSES).map(k => {
    const col = alive.filter(c => c.status === k);
    const { shown, more } = capped(col, 'col-' + k, CAP_COL);
    return `<section class="bcol" data-st="${k}" aria-label="${STATUSES[k].label}">
              <h2 class="bcol-h" style="--c:${STATUSES[k].color}">${STATUSES[k].label} <span class="tr-n">${col.length}</span></h2>
              <div class="bcol-rows">${shown.map(cardHTML).join('') || '<div class="bcol-empty">—</div>'}${more ? moreBtn('col-' + k, more) : ''}</div>
            </section>`;
  }).join('')}</div>`;
}

function moveStatus(id, k){
  const c = S.companies.find(x => x.id === id);
  if (!c || isClosed(c) || !STATUSES[k] || c.status === k) return;
  const glisse = softReorder('#piBody .row-item, #piBody .bcard');
  c.status = k;
  pushHist(c, 'Statut → ' + STATUSES[k].label);
  logJ(c.name + ' — Statut → ' + STATUSES[k].label, c.id);
  c.updatedAt = Date.now();
  saveData();
  bus.refresh();
  glisse();
}

function bindBoardDrag(body){
  let dragId = null;
  const clearHints = () =>
    body.querySelectorAll('.bcol.drop-ok').forEach(x => x.classList.remove('drop-ok'));
  body.querySelectorAll('.bcard').forEach(card => {
    card.addEventListener('dragstart', e => {
      dragId = card.dataset.id;
      card.classList.add('drag-src');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', dragId);
    });
    card.addEventListener('dragend', () => {
      card.classList.remove('drag-src');
      clearHints();
      dragId = null;
    });
  });
  body.querySelectorAll('.bcol').forEach(col => {
    col.addEventListener('dragover', e => {
      if (!dragId) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      clearHints();
      col.classList.add('drop-ok');
    });
    col.addEventListener('dragleave', e => {
      if (!col.contains(e.relatedTarget)) col.classList.remove('drop-ok');
    });
    col.addEventListener('drop', e => {
      e.preventDefault();
      clearHints();
      const id = dragId || e.dataTransfer.getData('text/plain');
      if (id) moveStatus(id, col.dataset.st);
    });
  });
}

const ICONE_ETAT = { silence: 'clock', relancer: 'clock', retard: 'clock', jour: 'clock',
  semaine: 'calendar', planifier: 'calendar', prevu: 'calendar',
  cloturee: 'archive', won: 'archive', rejected: 'archive', dropped: 'archive' };
const pastille = col => `<span class="dotc" style="background:${col}"></span>`;
function marqueEtiquette(e){
  if (e.famille === 'metier' && e.domaine && DOMAINS[e.domaine]) return pastille(DOMAINS[e.domaine].color);
  if (e.famille === 'statut' && STATUSES[e.cle]) return pastille(STATUSES[e.cle].color);
  const nom = e.famille === 'recherche' ? 'briefcase'
    : e.famille === 'metier' ? 'monitor'
    : e.famille === 'lieu' ? (e.cle === 'proche' ? 'gps' : 'map-pin')
    : e.famille === 'groupe' ? (e.cle === 'recommandee' ? 'users' : 'user')
    : e.famille === 'taille' ? 'building'
    : (ICONE_ETAT[e.cle] || 'flag');
  return ic(nom, 'ic-14');
}

let ctxDernier = null;
const ctxBarre = () => (ctxDernier = contexteRecherche(S.companies, todayISO()));

function propsHTML(){
  if (q || !barreActive || ftOn() || !sortIsDefault(st)) return '';
  const props = propositions(S.companies, S.profile, ctxBarre());
  return props.length
    ? `<div class="props-pan" role="group" aria-label="Recherches proposées">${props.map(p =>
        `<button class="prop-chip" data-prop="${esc(p.q)}"
                 aria-label="Chercher ${esc(p.label)} — ${p.n} piste${p.n > 1 ? 's' : ''}">${
           ic('search', 'ic-14')}${esc(p.label)}<span class="fl-n">${p.n}</span></button>`).join('')}</div>`
    : '';
}

function chipsRowHTML(){
  const bits = [];
  (interp ? interp.etiquettes : []).forEach((e, i) => bits.push(
    `<button class="st-chip et-chip" data-et="${i}" aria-label="Retirer « ${esc(e.label)} »">${
       marqueEtiquette(e)}${esc(e.label)}${ic('close', 'ic-12')}</button>`));
  if (q){
    const ctx = ctxBarre();
    const c = correction(q, ctx, t => chercherPistes(S.companies, { q: t, ctx }).liste.length > 0);
    if (c) bits.push(
      `<button class="prop-chip" data-prop="${esc(c.q)}" aria-label="Corriger en « ${esc(c.label)} »">${
         marqueEtiquette(c.etiquette)}${esc(c.label)} ?</button>`);
  }
  if (q) for (const x of elargir(S.companies, q, { ctx: ctxBarre(), filtres: filtresVue() }).filter(x => x.genre === 'autour'))
    bits.push(
      `<button class="prop-chip" data-prop="${esc(x.q)}"
               aria-label="Élargir à ${esc(x.label)} — ${x.gagne} piste${x.gagne > 1 ? 's' : ''} de plus">${
         ic('map-pin', 'ic-14')}${esc(x.label)}<span class="fl-n">+${x.gagne}</span></button>`);
  const etiq = (grp, defs, k) =>
    `<button class="st-chip" data-clear="${grp}" data-k="${k}" aria-label="Retirer le filtre ${defs[k].label}">
       <span class="dotc" style="background:${defs[k].color}"></span>${defs[k].label}${ic('close', 'ic-12')}</button>`;
  ft.status.forEach(k => bits.push(etiq('st', STATUSES, k)));
  ft.domain.forEach(k => bits.push(etiq('dom', DOMAINS, k)));
  const sc = sortChipHTML(st);
  if (sc) bits.push(sc);
  return bits.length ? `<div class="chips-row">${bits.join('')}</div>` : '';
}
const filtresVue = () => ({ ...filterArgs(ft), ...sortArgs(st) });

function orphansHTML(){
  const list = filterOrphans(S.orphans, q);
  if (!list.length) return '';
  return (
    `<details class="tranche tr-orph"${q ? ' open' : ''}>
       <summary class="tr-h"><h2>${ic('contact', 'ic-14')} Contacts à rattacher <span class="tr-n">${list.length}</span></h2></summary>
       <div class="rows">${list.map(o => {
         const title = ctLabel(o);
         const sameAsTitle = v => String(v || '').trim().toLocaleLowerCase() === String(title).trim().toLocaleLowerCase();
         const contact = [o.email, o.phone].filter(v => v && !sameAsTitle(v))[0] || '';
         const sub = [o.role, contact, (o.extra && o.extra.company) ? '→ ' + o.extra.company + ' ?' : '']
           .filter(Boolean).map(esc).join(' · ');
         return `<div class="orow" data-oid="${o.id}">
                   <div class="sw-in">
                     <div class="o-main" role="button" tabindex="0" aria-label="Modifier ${esc(title)}">
                       <h3>${esc(title)}</h3>
                       <div class="o-sub">${sub || 'à compléter'}</div>
                     </div>
                     <button class="btn btn-sm" data-attach="${o.id}">Rattacher</button>
                   </div>
                 </div>`;
       }).join('')}</div>
     </details>`);
}

function removeRow(id){
  const c = S.companies.find(x => x.id === id);
  if (!c) return;
  deletePiste(c);
  bus.refresh();
  showUndo(`${ic('check', 'ic-14')} « ${esc(c.name)} » supprimée.`, () => {
    undeletePiste(c);
    bus.refresh();
  });
}

export function ouvrirSur(texte){
  q = texte;
  ftClear();
  const enHaut = () => { const v = $('#view-pistes'); if (v) v.scrollTop = 0; };
  if (location.hash.replace('#/', '#') === '#pistes'){ renderPistes(); enHaut(); return; }
  window.addEventListener('hashchange', enHaut, { once: true });
  location.hash = '#/pistes';
}

export function renderPistes(){
  const root = $('#view-pistes');
  const wide = mqWide.matches;
  const nAlive = S.companies.filter(c => !isClosed(c)).length;

  root.innerHTML =
    `<div class="page-inner${wide ? ' page-wide' : ''}">
       <div class="td-head">
         <h1>Mes pistes</h1>
         <div class="td-date" id="piCount"></div>
         ${nAlive ? `<button class="btn btn-sm" id="piProspect">${ic('mail', 'ic-14')} Prospecter</button>` : ''}
       </div>
       <div class="stick-guet" aria-hidden="true"></div>
       <div class="search-wrap">
         <input class="search" id="piQ" type="search" placeholder="Métier, ville, entreprise…"
                aria-label="Rechercher une piste" value="${esc(q)}" ${clavier('cherche')}>
         ${wide ? '<kbd class="kbd-hint" aria-hidden="true">/</kbd>' : ''}
         ${wide ? '<kbd class="kbd-hint kbd-bas" aria-hidden="true">↓</kbd>' : ''}
         <button class="btn" id="piAffiner">${ic('filter', 'ic-14')} Affiner</button>
         <div id="piProps"></div>
       </div>
       <div id="piChips"></div>
       <div id="piBody"></div>
     </div>`;

  const openById = id => {
    const c = S.companies.find(x => x.id === id);
    if (c) openFiche(c);
  };
  const input = root.querySelector('#piQ');
  const page = root.querySelector('.page-inner');

  const calculer = () => {
    const r = chercherPistes(S.companies, { q, ctx: ctxBarre(), filtres: filtresVue(),
      pertinence: sortIsDefault(st), userPos: st.userPos });
    interp = r.interp;
    return r.liste;
  };
  const rendreChips = () => {
    const chips = root.querySelector('#piChips');
    const props = root.querySelector('#piProps');
    if (!chips || !props) return;
    chips.innerHTML = chipsRowHTML();
    props.innerHTML = propsHTML();
    bindChips(chips);
    bindChips(props);
  };

  const renderBody = () => {
    const body = root.querySelector('#piBody');
    const all = calculer();
    const alive = all.filter(c => !isClosed(c));
    const closed = all.filter(isClosed);
    if (procheActif() && !st.userPos && !posDemandee){
      posDemandee = true;
      withPos(st, () => { if (S.route === 'pistes') glisser(renderBody); });
    }
    page.classList.toggle('pi-vide', !S.companies.length);
    premierId = (wide && mqFine.matches && q) ? ((alive[0] || closed[0] || {}).id || null) : null;
    rendreChips();

    const tout = S.companies.length;
    const cnt = root.querySelector('#piCount');
    if (cnt) cnt.textContent = (q || ftOn()) && all.length !== tout
      ? `${all.length} sur ${tout}`
      : tout ? `${tout} piste${tout > 1 ? 's' : ''}` : '';
    if (cnt && (q || ftOn())){
      const compris = interp && interp.etiquettes.length
        ? ' — ' + interp.etiquettes.map(e => e.label).join(', ') : '';
      annoncer(`${all.length} piste${all.length > 1 ? 's' : ''} sur ${tout}${compris}.`);
    }

    let html = '';
    html += orphansHTML();
    if (!S.companies.length){
      html +=
        `<div class="td-empty">
           <div class="tde-ic">${ic('briefcase', 'ic-24')}</div>
           <h2>Aucune piste pour l’instant</h2>
           <div class="tde-actions">
             <button class="btn btn-primary" id="piAdd">${ic('plus', 'ic-14')} Ajouter une piste</button>
             ${!hasDemo() ? '<button class="btn" id="piDemo">Voir un exemple</button>' : ''}
           </div>
         </div>`;
    } else if (!all.length){
      const alt = q ? elargir(S.companies, q, { ctx: ctxBarre(), filtres: filtresVue() })
        .filter(x => x.genre === 'sans') : [];
      const retrouver = alt.length ? `<div class="el-alt">${alt.map(x =>
        `<button class="btn btn-sm" data-prop="${esc(x.q)}">Sans « ${esc(x.label)} »<span class="fl-n">${x.n}</span></button>`).join('')}</div>` : '';
      html +=
        `<div class="empty-list">Aucune piste ne correspond${q ? '' : ' au filtre'}.${retrouver}
           ${ftOn() ? '<button class="linklike" id="piFtClear">Tout montrer</button>' : ''}
         </div>`;
    } else {
      if (wide){ if (alive.length || !q) html += boardHTML(alive); }
      else {
        const { shown, more } = capped(alive, 'list', CAP_LIST);
        html += `<div class="rows">${shown.map(rowHTML).join('')}${more ? moreBtn('list', more) : ''}</div>`;
      }
      if (closed.length){
        const { shown, more } = capped(closed, 'closed', CAP_LIST);
        html +=
          `<details class="tranche tr-closed"${q ? ' open' : ''}>
             <summary class="tr-h">${ic('archive', 'ic-14')} Clôturées <span class="tr-n">${closed.length}</span></summary>
             <div class="rows">${shown.map(rowHTML).join('')}${more ? moreBtn('closed', more) : ''}</div>
           </details>`;
      }
    }
    body.innerHTML = html;
    tenirBarre();

    body.querySelectorAll('.row-item, .bcard').forEach(r => {
      const open = () => openById(r.dataset.id);
      r.addEventListener('click', open);
      r.querySelector('[role="button"]').addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); open(); }
      });
      bindDeleteGesture(r, () => removeRow(r.dataset.id),
        (S.companies.find(x => x.id === r.dataset.id) || {}).name);
    });
    if (wide && body.querySelector('.board')) bindBoardDrag(body);
    body.querySelector('#piFtClear')?.addEventListener('click', () => { ftClear(); renderPistes(); });
    body.querySelectorAll('[data-prop]').forEach(b => b.addEventListener('click', () => chercher(b.dataset.prop)));
    body.querySelectorAll('.orow').forEach(r => {
      const o = () => S.orphans.find(x => x.id === r.dataset.oid);
      const edit = () => { const ct = o(); if (ct) openContactEditor({ contact: ct }); };
      r.querySelector('.o-main').addEventListener('click', edit);
      r.querySelector('.o-main').addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); edit(); }
      });
      r.querySelector('[data-attach]').addEventListener('click', () => { const ct = o(); if (ct) openAttach(ct); });
      bindDeleteGesture(r, () => {
        const ct = o();
        if (!ct) return;
        const i = S.orphans.indexOf(ct);
        removeOrphan(ct.id);
        bus.refresh();
        showUndo(`${ic('check', 'ic-14')} « ${esc(ctLabel(ct))} » jeté.`, () => {
          S.orphans.splice(Math.min(i, S.orphans.length), 0, ct);
          saveOrphans();
          bus.refresh();
          toast('Contact récupéré.');
        });
      }, ctLabel(o() || {}));
    });
    body.querySelectorAll('[data-more]').forEach(b =>
      b.addEventListener('click', e => {
        e.stopPropagation();
        expanded.add(b.dataset.more);
        renderBody();
      }));
    body.querySelector('#piAdd')?.addEventListener('click', () => openCapture());
    body.querySelector('#piDemo')?.addEventListener('click', () => { addDemo(); bus.refresh(); toast('Exemple ajouté — retire-le depuis « Aujourd’hui ».'); });
  };

  collerEnHaut(root.querySelector('.stick-guet'), root.querySelector('.search-wrap'));

  const chercher = texte => {
    clearTimeout(h);
    q = texte;
    input.value = texte;
    if (mqFine.matches){ input.focus(); input.setSelectionRange(texte.length, texte.length); }
    else input.blur();
    glisser(renderBody);
  };

  let h = null;
  input.addEventListener('input', () => {
    clearTimeout(h);
    h = setTimeout(() => { q = input.value; glisser(renderBody); }, 180);
  });
  const hautBarre = () => {
    const guet = root.querySelector('.stick-guet');
    if (!guet) return 0;
    const pad = parseFloat(getComputedStyle(root).paddingTop) || 0;
    return root.scrollTop + guet.getBoundingClientRect().top - root.getBoundingClientRect().top - pad;
  };
  const amenerBarre = () => {
    if (mqWide.matches || !matchMedia('(pointer:coarse)').matches) return;
    page.classList.add('pi-cherche');
    requestAnimationFrame(() => {
      if (document.activeElement !== input) return;
      const y = hautBarre();
      if (y > root.scrollTop + 1)
        root.scrollTo({ top: y, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
    });
  };
  const tenirBarre = () => {
    if (!page.classList.contains('pi-cherche') || document.activeElement !== input) return;
    const y = hautBarre();
    if (y > root.scrollTop + 1) root.scrollTop = y;
  };
  let tapBarre = 0;
  input.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') tapBarre = Date.now(); });
  input.addEventListener('focus', () => {
    barreActive = true;
    if (!q) rendreChips();
    if (Date.now() - tapBarre < 1500) amenerBarre();
  });
  input.addEventListener('blur', () => setTimeout(() => {
    if (document.activeElement === input || !input.isConnected) return;
    barreActive = false;
    page.classList.remove('pi-cherche');
    if (!q) rendreChips();
  }, 150));
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter'){
      e.preventDefault();
      if (input.value !== q){ clearTimeout(h); q = input.value; renderBody(); }
      if (premierId){ openById(premierId); return; }
      input.blur();
      return;
    }
    if (e.key === 'ArrowDown'){
      const prop = root.querySelector('#piProps .prop-chip');
      const cible = (!q && prop) || premiere();
      if (cible){ e.preventDefault(); viser(cible); }
      return;
    }
    if (e.key !== 'Escape') return;
    if (!input.value){ input.blur(); return; }
    clearTimeout(h);
    input.value = ''; q = '';
    glisser(renderBody);
  });

  const visible = el => !!el && el.getClientRects().length > 0;
  const cibles = () => [...root.querySelectorAll('#piBody .o-main, #piBody .ri-main, #piBody .bc-main')].filter(visible);
  const premiere = () => (premierId && root.querySelector(`#piBody .bcard[data-id="${premierId}"] .bc-main`)) || cibles()[0] || null;
  const viser = el => {
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'nearest' });
  };
  page.addEventListener('keydown', e => {
    const t = e.target instanceof Element ? e.target : null;
    if (!t || e.altKey || e.ctrlKey || e.metaKey) return;
    const puce = t.closest('#piChips button, #piProps button');
    if (puce && /^Arrow(Left|Right|Up|Down)$/.test(e.key)){
      const puces = [...root.querySelectorAll(puce.closest('#piProps') ? '#piProps button' : '#piChips button')];
      const i = puces.indexOf(puce);
      const vers = e.key === 'ArrowLeft' ? puces[i - 1] : e.key === 'ArrowRight' ? puces[i + 1]
        : e.key === 'ArrowUp' ? input : premiere();
      if (vers){ e.preventDefault(); viser(vers); }
      return;
    }
    const cible = t.closest('.bc-main, .ri-main, .o-main');
    if (!cible || !/^(Arrow(Up|Down|Left|Right)|Escape)$/.test(e.key)) return;
    if (e.key === 'Escape'){ e.preventDefault(); input.focus(); return; }
    const col = cible.closest('.bcol');
    let vers = null;
    if (col){
      const dans = [...col.querySelectorAll('.bc-main')].filter(visible);
      const i = dans.indexOf(cible);
      if (e.key === 'ArrowDown') vers = dans[i + 1];
      else if (e.key === 'ArrowUp') vers = i > 0 ? dans[i - 1] : input;
      else {
        const cols = [...root.querySelectorAll('#piBody .bcol')].filter(c => c.querySelector('.bc-main'));
        const voisine = cols[cols.indexOf(col) + (e.key === 'ArrowRight' ? 1 : -1)];
        if (voisine){
          const l = [...voisine.querySelectorAll('.bc-main')].filter(visible);
          vers = l[Math.min(i, l.length - 1)];
        }
      }
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp'){
      const l = cibles();
      const i = l.indexOf(cible);
      vers = e.key === 'ArrowDown' ? l[i + 1] : (i > 0 ? l[i - 1] : input);
    }
    if (vers){ e.preventDefault(); viser(vers); }
  });

  const glisser = redessine => {
    const play = softReorder('#piBody .row-item, #piBody .bcard');
    redessine();
    play();
  };
  const refresh = () => glisser(renderBody);
  const bindChips = box => {
    box.querySelectorAll('[data-prop], [data-et]').forEach(b =>
      b.addEventListener('mousedown', e => { if (document.activeElement === input) e.preventDefault(); }));
    box.querySelectorAll('[data-prop]').forEach(b => b.addEventListener('click', () => chercher(b.dataset.prop)));
    box.querySelectorAll('[data-et]').forEach(b =>
      b.addEventListener('click', () => {
        const e = interp && interp.etiquettes[Number(b.dataset.et)];
        if (!e) return;
        const auClavier = document.activeElement === b;
        const rang = [...box.querySelectorAll('button')].indexOf(b);
        clearTimeout(h);
        q = retirer(q, e.spans);
        input.value = q;
        glisser(renderBody);
        if (auClavier){
          const reste = [...root.querySelectorAll('#piChips button')];
          (reste[rang] || reste[rang - 1] || input).focus();
        }
      }));
    box.querySelectorAll('[data-clear]').forEach(b =>
      b.addEventListener('click', () => {
        const arr = b.dataset.clear === 'st' ? ft.status : ft.domain;
        const i = arr.indexOf(b.dataset.k);
        if (i >= 0) arr.splice(i, 1);
        refresh();
      }));
    bindSortChip(box, st, refresh);
  };
  root.querySelector('#piAffiner').addEventListener('click', () => openAffinerSheet(ft, st, { withStatus: !mqWide.matches,
    pool: () => S.companies.filter(c => !isClosed(c)) }, refresh));
  root.querySelector('#piProspect')?.addEventListener('click', openProspect);
  renderBody();
}
