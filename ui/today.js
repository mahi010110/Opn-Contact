import { esc, todayISO } from '../engine/utils.js';
import { DOMAINS, STATUSES, prendCeQueJeCherche, PREND_MOT } from '../engine/model.js';
import { porteurs } from '../engine/requete.js';
import { scoreOf } from '../engine/score.js';
import { dueFollowups, silentPistes, aDemarrer } from '../engine/assist.js';
import { S, bus, isClosed, markDone, hasDemo, addDemo, removeDemo } from './state.js';
import { $, ic, openSheet, voirAutres } from './dom.js';
import { frToday, frDate, dueMarkHTML, silenceMarkHTML } from './dates.js';
import { askNextAction, reportAction, askClose } from './actions.js';
import { openMail } from './mail.js';
import { openFiche } from './fiche.js';
import { openCapture } from './capture.js';
import { ouvrirSur } from './pistes.js';

const CAP = 8;
const expanded = new Set();

const mqWide = matchMedia('(min-width:901px)');
mqWide.addEventListener('change', () => { if (S.route === 'aujourdhui') renderToday(); });

function doneTodayCount(){
  const start = new Date(); start.setHours(0, 0, 0, 0);
  return S.journal.filter(e => e.t >= +start &&
    (e.txt.startsWith('Fait :') || e.txt.startsWith('Email envoyé') || e.txt.startsWith('Clôturée'))).length;
}
function receivedTodayCount(){
  const today = todayISO();
  return S.companies.filter(c =>
    (c.history || []).some(h => h.t === 'Reçue via partage' && h.d === today)).length;
}

function rowHTML(c){
  const verb = c.nextActionText || 'Faire le point';
  const today = todayISO();
  const when = c.nextAction < today ? dueMarkHTML(c.nextAction)
             : c.nextAction > today ? `<span class="act-when">${frDate(c.nextAction)}</span>` : '';
  return (
    `<div class="act-row" data-id="${c.id}">
       <div class="act-under act-under-done">${ic('check', 'ic-14')} Fait</div>
       <div class="act-under act-under-report">${ic('calendar', 'ic-14')} Reporter</div>
       <div class="act-in">
         <div class="act-main sw-cible" role="button" tabindex="0" aria-label="Ouvrir ${esc(c.name)}">
           <b class="act-verb">${esc(c.name)}</b>
           <span class="act-sub">${when}<span class="act-do">${esc(verb)}</span></span>
         </div>
         <div class="act-btns">
           <button class="abtn" data-a="mail" aria-label="Écrire à ${esc(c.name)}" title="Écrire">${ic('mail')}</button>
           <button class="abtn" data-a="report" aria-label="Reporter ${esc(c.name)}" title="Reporter">${ic('calendar')}</button>
           <button class="abtn abtn-ok" data-a="done" aria-label="Fait" title="Fait">${ic('check')}</button>
         </div>
       </div>
     </div>`);
}
const DEBUT = 3;
const joignable = c => (c.contacts || []).some(t => t.email);
const porteePar = c => porteurs(c, null)[0] || null;
const rangPrend = c => { const v = prendCeQueJeCherche(c, S.profile.recherche); return v === true ? 2 : v === null ? 1 : 0; };
function parOuCommencer(sansAction){
  return sansAction.slice().sort((a, b) =>
    (!!porteePar(b) - !!porteePar(a)) ||
    (rangPrend(b) - rangPrend(a)) ||
    (joignable(b) - joignable(a)) ||
    (scoreOf(b) - scoreOf(a)) ||
    a.name.localeCompare(b.name, 'fr')).slice(0, DEBUT);
}
function startRowHTML(c){
  const n = (c.contacts || []).length;
  const bits = [
    c.city,
    n ? n + ' contact' + (n > 1 ? 's' : '') : '',
    c.domain && c.domain !== 'autre' ? (DOMAINS[c.domain] || DOMAINS.autre).label : ''
  ].filter(Boolean);
  const porte = porteePar(c);
  const prend = !porte && prendCeQueJeCherche(c, S.profile.recherche) === true;
  const pourquoi = porte
    ? `<span class="act-vecu">${esc(porte.prenom + ' ' + porte.court)}</span>`
    : prend ? `<span class="act-vecu">${esc(PREND_MOT[S.profile.recherche])}</span>` : '';
  return (
    `<div class="act-row act-start" data-id="${c.id}">
       <div class="act-in">
         <div class="act-main sw-cible" role="button" tabindex="0" aria-label="Ouvrir ${esc(c.name)}">
           <b class="act-verb">${esc(c.name)}</b>
           <span class="act-sub">${pourquoi}<span class="act-who">${esc(bits.join(' · '))}</span></span>
         </div>
         <div class="act-btns">
           ${joignable(c)
             ? `<button class="abtn" data-a="mail" aria-label="Écrire à ${esc(c.name)}" title="Écrire">${ic('mail')}</button>` : ''}
           <button class="abtn abtn-ok" data-a="plan" aria-label="Planifier ${esc(c.name)}" title="Planifier">${ic('calendar')}</button>
         </div>
       </div>
     </div>`);
}
function silenceRowHTML(sil){
  const c = S.companies.find(x => x.id === sil.id);
  if (!c) return '';
  const bits = [(STATUSES[c.status] || {}).label, c.city].filter(Boolean);
  const clore = sil.geste === 'clore';
  return (
    `<div class="act-row act-quiet" data-id="${c.id}">
       <div class="act-in">
         <div class="act-main sw-cible" role="button" tabindex="0" aria-label="Ouvrir ${esc(c.name)}">
           <b class="act-verb">${esc(c.name)}</b>
           <span class="act-sub">${silenceMarkHTML(sil)}<span class="act-who">${esc(bits.join(' · '))}</span></span>
         </div>
         <div class="act-btns">
           ${joignable(c)
             ? `<button class="abtn" data-a="mail" aria-label="Écrire à ${esc(c.name)}" title="Écrire">${ic('mail')}</button>` : ''}
           ${clore
             ? `<button class="abtn" data-a="clore" aria-label="Clôturer ${esc(c.name)}" title="Clôturer">${ic('archive')}</button>`
             : `<button class="abtn abtn-ok" data-a="plan" aria-label="Relancer ${esc(c.name)}" title="Relancer">${ic('calendar')}</button>`}
         </div>
       </div>
     </div>`);
}
function silenceHTML(items, total){
  const more = total > items.length
    ? `<button class="linklike tr-more" data-tr="quiet">${voirAutres(total - items.length)}</button>` : '';
  return `<section class="tranche tr-quiet">
            <h2 class="tr-h">${ic('clock', 'ic-14')} Sans nouvelles <span class="tr-n">${total}</span></h2>
            <div class="tr-rows">${items.map(silenceRowHTML).join('')}${more}</div>
          </section>`;
}

function debutHTML(items){
  return `<section class="tranche tr-start">
            <h2 class="tr-h">${ic('zap', 'ic-14')} Par où commencer</h2>
            <div class="tr-rows">${items.map(startRowHTML).join('')}</div>
          </section>`;
}

function trancheHTML(key, label, icon, items, open){
  if (!items.length) return '';
  const cap = expanded.has(key) ? items.length : CAP;
  const rows = items.slice(0, cap).map(rowHTML).join('');
  const more = items.length > cap
    ? `<button class="linklike tr-more" data-tr="${key}">${voirAutres(items.length - cap)}</button>` : '';
  const head = `${ic(icon, 'ic-14')} ${label} <span class="tr-n">${items.length}</span>`;
  if (key === 'soon'){
    return `<details class="tranche tr-${key}"${open ? ' open' : ''}>
              <summary class="tr-h"><h2>${head}</h2></summary><div class="tr-rows">${rows}${more}</div>
            </details>`;
  }
  return `<section class="tranche tr-${key}">
            <h2 class="tr-h">${head}</h2><div class="tr-rows">${rows}${more}</div>
          </section>`;
}

function colHTML(key, label, icon, items, vide){
  const cap = expanded.has(key) ? items.length : CAP;
  const more = items.length > cap
    ? `<button class="linklike tr-more" data-tr="${key}">${voirAutres(items.length - cap)}</button>` : '';
  return `<section class="bcol tr-${key}" aria-label="${label}">
            <h2 class="bcol-h">${ic(icon, 'ic-14')} ${label} <span class="tr-n">${items.length}</span></h2>
            ${items.length
              ? `<div class="bcol-rows">${items.slice(0, cap).map(rowHTML).join('')}${more}</div>`
              : `<div class="bcol-empty">${vide}</div>`}
          </section>`;
}

function triageItems(){
  const items = [];
  if (S.orphans.length) items.push({
    n: S.orphans.length, icon: 'contact', label: 'Contacts à rattacher',
    open: () => { location.hash = '#/pistes'; } });
  const recv = receivedTodayCount();
  if (recv) items.push({
    n: recv, icon: 'inbox', label: 'Reçu du groupe',
    open: () => { location.hash = '#/pistes'; } });
  return { items, total: items.reduce((s, x) => s + x.n, 0) };
}
function openTriage(items){
  if (items.length === 1){ items[0].open(); return; }
  const sh = openSheet({ title: 'À trier', icon: 'inbox' });
  sh.body.innerHTML =
    `<div class="pick-list">${items.map((x, i) =>
      `<button class="pick" data-i="${i}">
         <b>${ic(x.icon, 'ic-14')} ${esc(x.label)}</b><span>${x.n}</span>
       </button>`).join('')}</div>`;
  sh.body.querySelectorAll('.pick').forEach(b =>
    b.addEventListener('click', () => { sh.close(); items[+b.dataset.i].open(); }));
}

export function renderToday(){
  const root = $('#view-aujourdhui');
  const today = todayISO();
  const alive = S.companies.filter(c => !isClosed(c));
  const byDate = (a, b) => a.nextAction.localeCompare(b.nextAction) || (b.updatedAt || 0) - (a.updatedAt || 0);
  const lateOrder = dueFollowups(alive, today).map(x => x.id);
  const late = alive.filter(c => c.nextAction && c.nextAction < today)
    .sort((a, b) => lateOrder.indexOf(a.id) - lateOrder.indexOf(b.id));
  const due = alive.filter(c => c.nextAction === today).sort(byDate);
  const soon = alive.filter(c => c.nextAction && c.nextAction > today).sort(byDate);
  const noAction = alive.filter(c => !c.nextAction);
  const aLancer = noAction.filter(aDemarrer);
  const done = doneTodayCount();
  const triage = triageItems();

  const wide = mqWide.matches;
  const rienAFaire = !late.length && !due.length;
  const muettes = silentPistes(alive, today);
  const rienDePrevu = rienAFaire && !soon.length;
  const debut = !muettes.length && rienDePrevu && aLancer.length ? parOuCommencer(aLancer) : [];
  const suggestion = muettes.length
    ? { html: () => silenceHTML(expanded.has('quiet') ? muettes : muettes.slice(0, DEBUT), muettes.length) }
    : debut.length ? { html: () => debutHTML(debut) } : null;
  const alaPlace = rienDePrevu && suggestion;
  const silencieuses = new Set(muettes.map(c => c.id));
  const aPlanifier = noAction.filter(c => !silencieuses.has(c.id));
  const aJour = rienAFaire && !aPlanifier.length;
  const tableau = wide && alive.length && !alaPlace;
  let html =
    `<div class="page-inner${tableau ? ' page-wide' : ''}">
       <div class="td-head">
         <h1>Aujourd’hui</h1>
         <div class="td-date">${frToday()}</div>
       </div>
       ${done && S.companies.length
         ? `<div class="done-line">${ic('check', 'ic-14')} ${done} action${done > 1 ? 's' : ''} faite${done > 1 ? 's' : ''} aujourd’hui</div>` : ''}`;


  if (!alive.length && !S.companies.length){
    html +=
      `<div class="td-empty">
         <div class="tde-ic">${ic('zap', 'ic-24')}</div>
         <h2>Ta recherche, un jour à la fois</h2>
         <div class="tde-actions">
           <button class="btn btn-primary" id="tdeAdd">${ic('plus', 'ic-14')} Ajouter une piste</button>
           <button class="btn" id="tdeDemo">Voir un exemple</button>
         </div>
       </div>`;
  } else if (alaPlace){
    html += suggestion.html();
  } else if (tableau){
    html +=
      `<div class="board td-board">
         ${colHTML('late', 'En retard', 'square-alert', late, 'Rien en retard ✓')}
         ${colHTML('due', 'Aujourd’hui', 'zap', due, aJour ? 'Tout est à jour ✓' : 'Rien de prévu aujourd’hui')}
         ${colHTML('soon', 'Bientôt', 'calendar', soon,
           noAction.length ? 'Rien de planifié' : 'Rien en vue')}
       </div>`;
  } else if (rienAFaire){
    html += aJour
      ? `<div class="td-empty td-clear">
           <div class="tde-ic ok">${ic('check', 'ic-24')}</div>
           <h2>Tout est à jour</h2>
         </div>`
      : `<div class="td-empty td-clear">
           <div class="tde-ic">${ic('calendar', 'ic-24')}</div>
           <h2>Rien de prévu aujourd’hui</h2>
         </div>`;
  } else {
    html += trancheHTML('late', 'En retard', 'square-alert', late);
    html += trancheHTML('due', 'Aujourd’hui', 'zap', due);
  }
  if (!wide) html += trancheHTML('soon', 'Bientôt', 'calendar', soon, false);
  if (suggestion && !alaPlace) html += suggestion.html();
  let pied = '';
  if (triage.total){
    pied += `<button class="td-triage" id="tdTriage">${ic('inbox', 'ic-14')} À trier <span class="tr-n">${triage.total}</span></button>`;
  }
  const aLEcran = new Set(debut.map(c => c.id));
  if (aPlanifier.some(c => !aLEcran.has(c.id))){
    pied += `<button class="td-foot linklike" id="tdNoAct">${aPlanifier.length} piste${aPlanifier.length > 1 ? 's' : ''} à planifier →</button>`;
  }
  if (hasDemo()){
    pied += `<button class="td-foot linklike" id="tdRmDemo">Retirer les pistes d’exemple</button>`;
  }
  if (pied) html += `<div class="td-under">${pied}</div>`;
  html += '</div>';
  root.innerHTML = html;

  const byId = id => S.companies.find(x => x.id === id);
  root.querySelectorAll('.act-row:not(.act-start):not(.act-quiet)').forEach(row => {
    const c = byId(row.dataset.id);
    if (!c) return;
    row.querySelector('.act-main').addEventListener('click', () => openFiche(c));
    row.querySelector('.act-main').addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); openFiche(c); }
    });
    row.querySelector('[data-a="mail"]').addEventListener('click', () =>
      openMail(c, { ctId: c.nextActionCt }));
    row.querySelector('[data-a="report"]').addEventListener('click', () => reportAction(c));
    row.querySelector('[data-a="done"]').addEventListener('click', () => finishRow(row, c));
    bindSwipe(row, c);
  });
  root.querySelectorAll('.act-quiet').forEach(row => {
    const c = byId(row.dataset.id);
    if (!c) return;
    const ouvrir = () => openFiche(c);
    row.querySelector('.act-main').addEventListener('click', ouvrir);
    row.querySelector('.act-main').addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); ouvrir(); }
    });
    row.querySelector('[data-a="mail"]')?.addEventListener('click', () => openMail(c));
    row.querySelector('[data-a="plan"]')?.addEventListener('click', () =>
      askNextAction(c, { title: 'Relancer quand ?' }));
    row.querySelector('[data-a="clore"]')?.addEventListener('click', () => askClose(c, {}));
  });
  root.querySelectorAll('.act-start').forEach(row => {
    const c = byId(row.dataset.id);
    if (!c) return;
    const ouvrir = () => openFiche(c);
    row.querySelector('.act-main').addEventListener('click', ouvrir);
    row.querySelector('.act-main').addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); ouvrir(); }
    });
    row.querySelector('[data-a="mail"]')?.addEventListener('click', () => openMail(c));
    row.querySelector('[data-a="plan"]').addEventListener('click', () =>
      askNextAction(c, { title: 'Et ensuite ?' }));
  });
  root.querySelectorAll('.tr-more').forEach(b =>
    b.addEventListener('click', () => { expanded.add(b.dataset.tr); renderToday(); }));
  root.querySelector('#tdTriage')?.addEventListener('click', () => openTriage(triage.items));
  root.querySelector('#tdNoAct')?.addEventListener('click', () => ouvrirSur('à planifier'));
  root.querySelector('#tdeAdd')?.addEventListener('click', () => openCapture());
  root.querySelector('#tdeDemo')?.addEventListener('click', () => { addDemo(); bus.refresh(); });
  root.querySelector('#tdRmDemo')?.addEventListener('click', () => { removeDemo(); bus.refresh(); });
}

function finishRow(row, c){
  if (row.classList.contains('act-gone')) return;
  row.classList.add('act-gone');
  setTimeout(() => {
    markDone(c);
    bus.refresh();
    askNextAction(c, { title: 'Et ensuite ?' });
  }, 160);
}

function bindSwipe(row, c){
  if (!matchMedia('(pointer:coarse)').matches) return;
  const inner = row.querySelector('.act-in');
  let x0 = null, y0 = null, dx = 0, active = false;
  const auRepos = () => {
    x0 = null; dx = 0; active = false;
    inner.style.transform = '';
    row.classList.remove('swipe-done', 'swipe-report');
  };
  row.addEventListener('touchstart', e => {
    auRepos();
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
  }, { passive: true });
  row.addEventListener('touchmove', e => {
    if (x0 == null) return;
    const mx = e.touches[0].clientX - x0, my = e.touches[0].clientY - y0;
    if (!active){
      if (Math.abs(mx) < 12 || Math.abs(mx) < Math.abs(my) * 1.4) return;
      active = true;
    }
    dx = Math.max(-96, Math.min(96, mx));
    inner.style.transform = `translateX(${dx}px)`;
    row.classList.toggle('swipe-done', dx > 24);
    row.classList.toggle('swipe-report', dx < -24);
  }, { passive: true });
  row.addEventListener('touchend', () => {
    if (active){
      if (dx > 72){ x0 = null; dx = 0; active = false; finishRow(row, c); return; }
      if (dx < -72) reportAction(c);
    }
    auRepos();
  });
  row.addEventListener('touchcancel', () => { if (x0 != null) auRepos(); });
}
