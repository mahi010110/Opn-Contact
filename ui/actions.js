import { esc } from '../engine/utils.js';
import { CLOSE_REASONS } from '../engine/model.js';
import { S, bus, setNextAction, closePiste, saveProfile } from './state.js';
import { openSheet, toast, btn } from './dom.js';
import { plusDaysISO, nextMondayISO, frDate } from './dates.js';
import { nextActionSuggestions } from '../engine/assist.js';
import { rappelICS, lienAgendaGoogle, formeAgenda } from '../engine/agenda.js';

const DATE_CHOICES = [
  ['Demain', () => plusDaysISO(1)],
  ['+3 jours', () => plusDaysISO(3)],
  ['+7 jours', () => plusDaysISO(7)],
  ['Lundi', nextMondayISO]
];
const dateChoices = () => {
  const vus = new Set();
  return DATE_CHOICES.map(([nom, fn]) => [nom, fn()])
    .filter(([, iso]) => !vus.has(iso) && vus.add(iso));
};

const agendaHTML = id =>
  `<label class="ckline"><input type="checkbox" id="${id}"${(S.profile.flags || {}).rappelAgenda ? ' checked' : ''}> Me le rappeler dans mon agenda</label>`;
function caseAgenda(root, id){
  const box = root.querySelector('#' + id);
  box.addEventListener('change', () => {
    S.profile.flags = S.profile.flags || {};
    S.profile.flags.rappelAgenda = box.checked;
    saveProfile();
  });
  return () => box.checked;
}
export function ouvrirAgenda(c, txt, iso){
  const titre = (txt || 'Faire le point') + ' — ' + c.name;
  const details = 'Prochaine action notée dans Opn Contact.';
  if (formeAgenda(navigator.userAgent) === 'ics'){
    const ics = rappelICS({ uid: c.id + '-' + iso, titre, date: iso, details });
    if (!ics) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
    a.download = 'rappel-' + iso + '.ics';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return;
  }
  const url = lienAgendaGoogle({ titre, date: iso, details });
  if (url) window.open(url, '_blank', 'noopener');
}

function bindDateOk(root, inputSel, okSel, pick){
  const inp = root.querySelector(inputSel);
  const okB = root.querySelector(okSel);
  const sync = () => { okB.hidden = !inp.value; };
  inp.addEventListener('input', sync);
  inp.addEventListener('change', sync);
  okB.addEventListener('click', () => { if (inp.value) pick(inp.value); });
}

export function askNextAction(c, opts){
  opts = opts || {};
  const conseille = !opts.presetDate && opts.conseil > 0 ? plusDaysISO(opts.conseil) : null;
  const choix = dateChoices().filter(([, iso]) => iso !== conseille);
  const verbes = nextActionSuggestions(c);
  const valeur = opts.preset != null ? opts.preset : (c.nextActionText || verbes[0] || '');
  const sh = openSheet({
    title: opts.title || 'Prochaine action ?',
    icon: 'calendar',
    focus: valeur ? null : '#naTxt',
    onClose: () => { if (opts.onDone) opts.onDone(); }
  });
  sh.body.innerHTML =
    `<div class="na-company">${esc(c.name)}</div>
     <div class="field"><label for="naTxt">Quoi ?</label>
       <input id="naTxt" value="${esc(valeur)}" list="naSug"
              placeholder="Ex : Relancer le RH" autocomplete="off">
       <datalist id="naSug">${verbes.map(v => `<option value="${esc(v)}"></option>`).join('')}</datalist>
     </div>
     <div class="field"><label id="naWhen">Quand ?</label>
       <div class="datechips" role="group" aria-labelledby="naWhen">
         ${choix.map(([nom, iso], i) =>
           `<button class="dchip dchip-d" data-i="${i}"><b>${nom}</b><span>${frDate(iso)}</span></button>`).join('')}
       </div>
     </div>
     <div class="field"><label for="naDate">Ou une date précise</label>
       <div class="date-row">
         <input id="naDate" type="date" min="${plusDaysISO(0)}">
         <button class="btn btn-primary" id="naOk" hidden>OK</button>
       </div></div>
     ${agendaHTML('naAgenda')}`;
  const veutAgenda = caseAgenda(sh.body, 'naAgenda');
  const pick = iso => {
    const txt = sh.body.querySelector('#naTxt').value.trim() || 'Faire le point';
    if (veutAgenda()) ouvrirAgenda(c, txt, iso);
    if (opts.onPick){
      opts.onPick(txt, iso);
      sh.close();
      return;
    }
    setNextAction(c, txt, iso, opts.ctId);
    sh.close();
    bus.refresh();
  };
  sh.body.querySelectorAll('.dchip-d').forEach(b =>
    b.addEventListener('click', () => pick(choix[+b.dataset.i][1])));
  bindDateOk(sh.body, '#naDate', '#naOk', pick);
  if (opts.presetDate){
    sh.body.querySelector('#naTxt').addEventListener('keydown', e => {
      if (e.key === 'Enter') pick(opts.presetDate);
    });
    sh.setFoot([btn('OK — garder ' + frDate(opts.presetDate), 'btn-primary', () => pick(opts.presetDate))]);
  }
  else if (conseille){
    sh.setFoot([btn('Dans ' + opts.conseil + ' jours', 'btn-primary', () => pick(conseille))]);
  }
  return sh;
}

export function reportAction(c){
  const choix = dateChoices();
  const sh = openSheet({ title: 'Reporter', icon: 'calendar' });
  sh.body.innerHTML =
    `<div class="na-company">${esc(c.nextActionText || 'Faire le point')} — ${esc(c.name)}</div>
     <div class="datechips" role="group" aria-label="Reporter à">
       ${choix.map(([nom, iso], i) =>
         `<button class="dchip dchip-d" data-i="${i}"><b>${nom}</b><span>${frDate(iso)}</span></button>`).join('')}
     </div>
     <div class="field" style="margin-top:12px"><label for="rpDate">Ou une date précise</label>
       <div class="date-row">
         <input id="rpDate" type="date" min="${plusDaysISO(0)}">
         <button class="btn btn-primary" id="rpOk" hidden>OK</button>
       </div></div>
     ${agendaHTML('rpAgenda')}`;
  const veutAgenda = caseAgenda(sh.body, 'rpAgenda');
  const pick = iso => {
    if (veutAgenda()) ouvrirAgenda(c, c.nextActionText, iso);
    setNextAction(c, c.nextActionText, iso, c.nextActionCt);
    sh.close();
    toast('Reporté à ' + frDate(iso) + '.');
    bus.refresh();
  };
  sh.body.querySelectorAll('.dchip-d').forEach(b =>
    b.addEventListener('click', () => pick(choix[+b.dataset.i][1])));
  bindDateOk(sh.body, '#rpDate', '#rpOk', pick);
}

export function askClose(c, opts){
  opts = opts || {};
  const sh = openSheet({ title: 'Clôturer la piste', icon: 'archive' });
  sh.body.innerHTML =
    `<div class="na-company">${esc(c.name)}</div>
     <div class="pick-list">
       ${Object.keys(CLOSE_REASONS).map(k =>
         `<button class="pick pick-close" data-r="${k}" style="--c:${CLOSE_REASONS[k].color}">
            <b>${CLOSE_REASONS[k].label}</b>
          </button>`).join('')}
     </div>`;
  sh.body.querySelectorAll('.pick-close').forEach(b =>
    b.addEventListener('click', () => {
      closePiste(c, b.dataset.r);
      sh.close();
      toast(b.dataset.r === 'won'
        ? 'Décroché, félicitations !'
        : 'Piste clôturée (' + CLOSE_REASONS[b.dataset.r].label + ').');
      if (opts.onDone) opts.onDone();
      bus.refresh();
    }));
}
