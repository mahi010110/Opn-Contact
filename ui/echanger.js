import { esc, localISO, todayISO } from '../engine/utils.js';
import { STATUSES } from '../engine/model.js';
import { canalCourt, exchangeLog, recuesDormantes, jamaisDonnees } from '../engine/assist.js';
import { S, saveJournal, isClosed } from './state.js';
import { $, ic, openSheet, bindDeleteGesture, showUndo, voirAutres } from './dom.js';
import { frDate, diffDays } from './dates.js';
import { openFiche } from './fiche.js';

const mqWide = matchMedia('(min-width:901px)');
mqWide.addEventListener('change', () => { if (S.profile && S.route === 'echanger') renderEchanger(); });

function quand(t){
  if (!t) return '';
  const iso = localISO(new Date(t));
  const d = diffDays(iso);
  return d === 0 ? 'aujourd’hui' : d === -1 ? 'hier' : frDate(iso);
}

function contenuEchange(x, rappel = true){
  const pistes = x.ids.map(id => S.companies.find(c => c.id === id)).filter(Boolean);
  const perdues = x.ids.length - pistes.length;
  const donne = x.sens === 'donne';
  return {
    donne,
    titre: donne ? 'Ce que tu as donné' : 'Ce que tu as reçu',
    icone: donne ? 'share' : 'inbox',
    html:
      `${rappel ? `<p class="ec-quand">${esc(donne ? canalCourt(x.canal) : (x.qui || 'groupe'))} · ${quand(x.t)}</p>` : ''}
       ${pistes.length ? `<div class="pick-list">${pistes.map(c =>
          `<button class="pick" data-id="${esc(c.id)}">
             <div class="pk-m"><b>${esc(c.name)}</b>
               <span class="pk-s">${esc([STATUSES[c.status] && STATUSES[c.status].label, c.city]
                 .filter(Boolean).join(' · '))}</span></div>
             ${ic('chevron-right', 'ic-14')}
           </button>`).join('')}</div>` : ''}
       ${perdues ? `<p class="hint">${perdues} piste${perdues > 1 ? 's' : ''} ${
          perdues > 1 ? 'ne sont plus' : 'n’est plus'} dans ton suivi.</p>` : ''}`
  };
}
function bindContenu(zone, avant){
  zone.querySelectorAll('[data-id]').forEach(b =>
    b.addEventListener('click', () => {
      const c = S.companies.find(p => p.id === b.dataset.id);
      if (avant) avant();
      if (c) openFiche(c);
    }));
}
function openEchange(x){
  const k = contenuEchange(x);
  const sh = openSheet({ title: k.titre, icon: k.icone });
  sh.body.innerHTML = k.html;
  bindContenu(sh.body, () => sh.close());
}

const FIL_CAP = 50;
let filDeplie = false;
function filVisible(){
  const tous = exchangeLog(S.journal, 0);
  return filDeplie ? tous : tous.slice(0, FIL_CAP);
}

function filHTML(){
  const fil = filVisible();
  const reste = exchangeLog(S.journal, 0).length - fil.length;
  const corps = !fil.length
    ? `<p class="ec-rien">Les pistes que tu donnes et celles que tu reçois s’inscrivent ici.</p>`
    : fil.map((x, i) => {
        const sens = x.sens === 'donne' ? 'Donné' : 'Reçu';
        const avec = x.sens === 'donne' ? canalCourt(x.canal) : (x.qui || 'groupe');
        const compte = x.n > 0
          ? x.n + ' piste' + (x.n > 1 ? 's' : '')
          : (x.enrichi > 0
              ? x.enrichi + ' complétée' + (x.enrichi > 1 ? 's' : '')
              : 'rien de neuf');
        const dedans =
          `<span class="ec-dir">${esc(sens)}</span>
           <span class="ec-quoi"><span class="ec-avec">${esc(avec)}</span>
             <span class="ec-n">${esc(compte)}</span></span>
           <span class="ec-when">${quand(x.t)}</span>`;
        const dedansLigne = x.ids.length
          ? `<button class="ec-row ec-open sw-cible" data-fil="${i}">${dedans}${ic('chevron-right', 'ic-14')}</button>`
          : `<div class="ec-row">${dedans}</div>`;
        return `<div class="ec-l" data-l="${i}"><div class="sw-in">${dedansLigne}</div></div>`;
      }).join('') +
      (reste ? `<button class="linklike tr-more" id="ecMore">${voirAutres(reste)}</button>` : '');
  const n = exchangeLog(S.journal, 0).length;
  return `<section class="tranche ec-fil${fil.length ? '' : ' ec-vide'}">
            <h2 class="tr-h">${ic('switch', 'ic-14')} Tes échanges${n ? ` <span class="tr-n">${n}</span>` : ''}</h2>
            <div class="ec-body">${corps}</div>
          </section>`;
}

function reprendreHTML(){
  const dort = recuesDormantes(S.companies, S.journal, todayISO());
  if (dort.length){
    const n = dort.length;
    return `<section class="tranche ec-repr">
        <h2 class="tr-h">${ic('inbox', 'ic-14')} Reçues, jamais reprises
          <span class="tr-n">${n}</span></h2>
        <div class="rows">${dort.slice(0, 3).map(x =>
          `<button class="ec-rep" data-rep="${esc(x.id)}">
             <span class="rep-m"><b>${esc(x.name)}</b>
               <span>${esc([x.qui ? 'de ' + x.qui : 'du groupe', x.city,
                 x.contacts ? x.contacts + ' contact' + (x.contacts > 1 ? 's' : '') : '']
                 .filter(Boolean).join(' · '))}</span></span>
             <span class="mark mark-${x.cran}">${x.jours} j</span>
           </button>`).join('')}</div>
      </section>`;
  }
  const jamais = jamaisDonnees(S.companies, S.journal);
  if (!jamais.length) return '';
  const n = jamais.length;
  return `<section class="tranche ec-repr">
      <h2 class="tr-h">${ic('share', 'ic-14')} Jamais données
        <span class="tr-n">${n}</span></h2>
      <div class="rows">${jamais.slice(0, 3).map(x =>
        `<button class="ec-rep" data-rep="${esc(x.id)}">
           <span class="rep-m"><b>${esc(x.name)}</b>
             <span>${esc([STATUSES[x.status] && STATUSES[x.status].label, x.city]
               .filter(Boolean).join(' · '))}</span></span>
         </button>`).join('')}</div>
    </section>`;
}

function bindFil(root){
  const fil = filVisible();
  root.querySelectorAll('[data-fil]').forEach(b =>
    b.addEventListener('click', () => { const x = fil[+b.dataset.fil]; if (x) openEchange(x); }));
  root.querySelectorAll('.ec-l').forEach(node => {
    const x = fil[+node.dataset.l];
    if (!x) return;
    bindDeleteGesture(node, () => {
      const e = S.journal[x.i];
      if (!e) return;
      S.journal.splice(x.i, 1);
      saveJournal();
      renderEchanger();
      showUndo('Ligne retirée du fil.', () => {
        S.journal.splice(x.i, 0, e);
        saveJournal();
        renderEchanger();
      });
    }, 'cette ligne du fil');
  });
  root.querySelector('#ecMore')?.addEventListener('click', () => {
    const avant = filVisible().length;
    filDeplie = true;
    renderEchanger();
    root.querySelectorAll('.ec-l').forEach((n, i) => { if (i >= avant) n.classList.add('ec-neuve'); });
  });
}

export function renderEchanger(){
  const root = $('#view-echanger');
  const wide = mqWide.matches;
  const aDonner = S.companies.some(c => !c.demo && !isClosed(c));
  const verbes = `${aDonner ? `<button class="btn btn-primary" id="rzDonner">${ic('share', 'ic-14')} Donner</button>` : ''}
     <button class="btn${aDonner ? '' : ' btn-primary'}" id="rzRecevoir">${ic('inbox', 'ic-14')} Recevoir</button>`;
  const defile = root.querySelector('.bx-zone')?.scrollTop || 0;
  const repr = wide ? reprendreHTML() : '';
  root.innerHTML =
    `<div class="page-inner${wide ? ' page-wide' : ''} ec-boite">
       <div class="td-head"><h1>Échanger</h1>${wide ? `<div class="rz-verbes">${verbes}</div>` : ''}</div>
       ${wide
         ? `<div class="bx-seule">${repr}${filHTML()}</div>`
         : `<div class="bx-zone">${filHTML()}</div><div class="rz-pied">${verbes}</div>`}
     </div>`;
  const zone = root.querySelector('.bx-zone');
  if (zone && defile) zone.scrollTop = defile;
  bindFil(root);
  root.querySelector('#rzDonner')?.addEventListener('click', async () => (await import('./donner.js')).openDonner());
  root.querySelector('#rzRecevoir')?.addEventListener('click', async () => (await import('./recevoir.js')).openRecevoir());
  root.querySelectorAll('[data-rep]').forEach(btn =>
    btn.addEventListener('click', () => {
      const c = S.companies.find(x => x.id === btn.dataset.rep);
      if (c) openFiche(c);
    }));
}
