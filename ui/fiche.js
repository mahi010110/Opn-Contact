import { esc, fmtDate, isLate, directionsUrl } from '../engine/utils.js';
import { STATUSES, CLOSE_REASONS, DOMAINS, POSITIONS, VECU, pushHist, summarizeChanges,
         nextActionContact } from '../engine/model.js';
import { scoreOf } from '../engine/score.js';
import { porteurs } from '../engine/requete.js';
import { bus, isClosed, saveData, reopenPiste, logJ, activateContact } from './state.js';
import { openSheet, confirmSheet, toast, btn, ic, montrerChange, suivreLargeur } from './dom.js';
import { frDate, relLabel } from './dates.js';
import { askNextAction, askClose } from './actions.js';
import { openMail } from './mail.js';
import { openEditPiste } from './edit.js';
import { openContactEditor, telHref, smsHref, waHref } from './contact.js';

const webHref = w => /^https?:\/\//i.test(w) ? w : 'https://' + w;
const webLabel = w => w.replace(/^https?:\/\//i, '').replace(/\/$/, '');

const FORM_FIELDS = ['status', 'nextAction', 'nextActionText', 'nextActionCt', 'notes'];

const enVraiHTML = () => `<p class="hint">${ic('users', 'ic-14')} Demande-lui en vrai : bien plus efficace qu’un message.</p>`;
const boutonCopier = (sh, mot) => btn('Copier le message', 'btn-primary', async () => {
  try { await navigator.clipboard.writeText(mot()); toast('Copié ✓'); sh.close(); }
  catch (e) { toast('Copie impossible ici — sélectionne le texte.'); }
}, 'copy');
function openDemander(c, prenom, v){
  const sh = openSheet({ title: 'Demande', icon: 'message-text' });
  const mot = `Salut ${prenom}, tu ${v.tu} chez ${c.name} ? `
            + `Je postule là-bas — tu peux me dire à qui écrire ?`;
  sh.body.innerHTML = enVraiHTML() + `<div class="gr-mot">${esc(mot)}</div>`;
  sh.setFoot([boutonCopier(sh, () => mot)]);
}

const mqWide = matchMedia('(min-width:901px)');
const plisSavoir = new Map();
const savoirOuvert = c => plisSavoir.has(c.id) ? plisSavoir.get(c.id) : true;

export function openFiche(c){
  const draft = {};
  const val = f => (f in draft) ? draft[f] : c[f];
  const dirty = () => FORM_FIELDS.some(f => f in draft && draft[f] !== c[f]);
  const touch = (f, v) => {
    if (v === c[f]) delete draft[f];
    else draft[f] = v;
  };

  let commis = false;
  const sh = openSheet({
    title: 'Fiche', icon: 'briefcase', className: 'modal-fiche',
    guard: () => !dirty() || confirmSheet({
      title: 'Quitter sans enregistrer ?', icon: 'square-alert', danger: true,
      okLabel: 'Quitter',
      msg: 'Tes changements ne sont pas enregistrés.'
    }),
    onClose: () => { if (commis) montrerChange(c.id); }
  });

  const confirm = () => {
    const before = { status: c.status, notes: c.notes, nextAction: c.nextAction, nextActionText: c.nextActionText };
    for (const f of Object.keys(draft)){
      if (f === 'nextActionCt' && !draft[f]) delete c[f];
      else c[f] = draft[f];
    }
    for (const f of Object.keys(draft)) delete draft[f];
    const sum = summarizeChanges(before, c);
    if (sum){
      pushHist(c, sum);
      logJ(c.name + ' — ' + sum, c.id);
      c.updatedAt = Date.now();
      saveData();
      commis = true;
    }
    bus.refresh();
    render();
  };

  const renderFoot = () => {
    const foot = sh.ov.querySelector('.modal-f');
    foot.innerHTML = '';
    foot.hidden = false;
    const d = dirty();
    if (!isClosed(c)) foot.append(btn('Clôturer', 'btn-ghost', () => askClose(c, { onDone: () => {
      ['status', 'nextAction', 'nextActionText', 'nextActionCt'].forEach(f => delete draft[f]);
      render();
    } }), 'archive'));
    const writeTo = () => {
      const p = nextActionContact(c);
      if (p && p.email) return p.id;
      const withMail = (c.contacts || []).filter(t => t.email);
      const pref = withMail.find(t => t.activatedAt || t.src !== 'promo') || withMail[0];
      return pref && pref.id;
    };
    foot.append(btn('Écrire', d ? '' : 'btn-primary', () => openMail(c, { ctId: writeTo() }), 'mail'));
    if (d) foot.append(btn('Confirmer', 'btn-primary', confirm, 'check'));
  };

  const ctRowHTML = (t, ouvert) => {
    const title = t.name || t.email || t.phone;
    const meta = [t.email, t.phone].filter(x => x && x !== title).join(' · ');
    const subBits = [
      t.role ? esc(t.role) : '',
      (t.src === 'promo' && !t.activatedAt) ? 'reçu du groupe' : '',
      t.conf === 'ok' ? '<span class="conf-ok">vérifié ✓</span>'
        : t.conf === 'doubt' ? '<span class="conf-doubt">à confirmer ?</span>' : ''
    ].filter(Boolean).join(' · ');
    const pour = esc(title);
    const acts = [
      t.email ? `<button class="btn" data-write="${t.id}" aria-label="Écrire à ${pour}">${ic('mail', 'ic-14')} Écrire</button>` : '',
      t.phone ? `<a class="btn" data-act="${t.id}" href="${esc(telHref(t.phone))}" aria-label="Appeler ${pour}">${ic('phone', 'ic-14')} Appeler</a>
                 <a class="btn" data-act="${t.id}" href="${esc(smsHref(t.phone))}" aria-label="Envoyer un SMS à ${pour}">${ic('message-text', 'ic-14')} SMS</a>
                 <a class="btn" data-act="${t.id}" href="${esc(waHref(t.phone))}" target="_blank" rel="noopener" aria-label="Écrire à ${pour} sur WhatsApp">${ic('message-text', 'ic-14')} WhatsApp</a>` : '',
      t.link ? `<a class="btn" data-act="${t.id}" href="${esc(t.link)}" target="_blank" rel="noopener" aria-label="Ouvrir le profil de ${pour}">${ic('external-link', 'ic-14')} Profil</a>` : ''
    ].filter(Boolean).join('');
    return (
      `<details class="ctc"${ouvert ? ' open' : ''}>
         <summary><b>${esc(title)}</b>${subBits ? `<span class="ctc-sub">${subBits}</span>` : ''}</summary>
         <div class="ctc-body">
           ${meta ? `<div class="ct-meta">${esc(meta)}</div>` : ''}
           ${acts ? `<div class="ct-acts">${acts}</div>` : ''}
           ${t.note ? `<div class="ct-note">${esc(t.note)}</div>` : ''}
           <button class="linklike" data-ct="${t.id}" aria-label="Modifier ${pour}">${ic('pencil', 'ic-14')} Modifier</button>
         </div>
       </details>`);
  };

  const render = () => {
    const closed = isClosed(c);
    const dirs = directionsUrl(c);
    const score = scoreOf(c);
    const subBits = [c.city, c.domain !== 'autre' ? (DOMAINS[c.domain] || DOMAINS.autre).label : ''].filter(Boolean);
    const cts = c.contacts || [];
    const main = cts.filter(t => t.activatedAt || t.src !== 'promo')
      .sort((a, b) => String(b.activatedAt || '').localeCompare(String(a.activatedAt || '')));
    const knownCts = cts.filter(t => !t.activatedAt && t.src === 'promo');
    const naCtId = val('nextActionCt');
    const naPerson = !closed && val('nextAction') && naCtId
      ? (c.contacts || []).find(t => t.id === naCtId) : null;
    const wide = mqWide.matches;
    sh.ov.querySelector('.modal').setAttribute('aria-label', 'Fiche — ' + c.name);
    const outils =
      `<div class="fi-tools">
         ${wide ? `<span class="fi-score">fiche complète à ${score} %</span>` : ''}
         <button class="btn btn-sm" id="fiEdit" aria-label="${score < 60 ? 'Compléter' : 'Modifier'} la piste ${esc(c.name)}">${ic('pencil', 'ic-14')} ${score < 60 ? 'Compléter' : 'Modifier'}</button>
       </div>`;
    const travail =
      `${closed ? `
         <div class="fi-closed" style="--c:${CLOSE_REASONS[c.closedReason].color}">
           <span class="fic-t">${ic('archive', 'ic-14')} Clôturée — <b>${CLOSE_REASONS[c.closedReason].label}</b>${c.closedAt ? ' · ' + esc(fmtDate(c.closedAt)) : ''}</span>
           <button class="btn btn-sm" id="fiReopen">Rouvrir</button>
         </div>` : `
         <div class="field"><label>Où j’en suis</label>
           <div class="seg3 seg3-statut" role="radiogroup" aria-label="Statut">
             ${Object.keys(STATUSES).map(k =>
               `<button class="seg${val('status') === k ? ' on' : ''}" data-st="${k}" aria-pressed="${val('status') === k}">${STATUSES[k].label}</button>`).join('')}
           </div>
         </div>
         <div class="field"><label>Prochaine action</label>
           <div class="na-box${val('nextAction') && isLate(val('nextAction')) ? ' late' : ''}">
             ${val('nextAction')
               ? `<div class="na-cur"><b>${esc(val('nextActionText') || 'Faire le point')}</b>
                    <span>${frDate(val('nextAction'))} · ${relLabel(val('nextAction'))}${naPerson ? ' · ' + esc(naPerson.name || naPerson.email) : ''}</span></div>
                  <button class="btn btn-sm" id="fiNa" aria-label="Modifier la prochaine action">Modifier</button>`
               : `<div class="na-cur na-none">Aucune</div>
                  <button class="btn btn-sm" id="fiNa">Planifier</button>`}
           </div>
         </div>`}
       <div class="field"><label for="fiNotes">Mes notes ${ic('lock', 'ic-14')} <span class="lbl-soft">privées</span></label>
         <textarea id="fiNotes" rows="1" placeholder="Échange avec M. X le 12/03, rappeler la semaine prochaine…">${esc(val('notes'))}</textarea></div>`;

    const qui = porteurs(c, null).slice(0, 2);
    const aSavoir = !!(c.desc || c.website || c.techs || (c.positions || []).length || c.process || c.tips || c.address);
    const dossier =
      `<div class="field fi-contacts">
         <div class="lbl-row"><label>Contacts</label>
           <button class="btn btn-sm" id="fiCtAdd">${ic('plus', 'ic-14')} Ajouter</button></div>
         ${main.length ? `<div class="ctc-list">${main.map(t => ctRowHTML(t, wide)).join('')}</div>` : ''}
         ${knownCts.length ? `
           <details class="ctc-known"${main.length ? '' : ' open'}>
             <summary>+ ${knownCts.length} personne${knownCts.length > 1 ? 's' : ''} connue${knownCts.length > 1 ? 's' : ''}</summary>
             <div class="ctc-list">${knownCts.map(t => ctRowHTML(t, false)).join('')}</div>
           </details>` : ''}
       </div>
       ${aSavoir ? `
         <details class="fi-hist" id="fiKnow"${savoirOuvert(c) ? ' open' : ''}><summary>À savoir</summary>
           <div class="fi-know">
             ${c.desc ? `<div class="fk"><span class="fk-l">En bref</span><span class="fk-v">${esc(c.desc)}</span></div>` : ''}
             ${c.website ? `<div class="fk"><span class="fk-l">Site</span>
                <a class="fk-v" href="${esc(webHref(c.website))}" target="_blank" rel="noopener">${esc(webLabel(c.website))} ${ic('external-link', 'ic-14')}</a></div>` : ''}
             ${c.techs ? `<div class="fk"><span class="fk-l">Technos</span><span class="fk-v">${esc(c.techs)}</span></div>` : ''}
             ${(c.positions || []).length ? `<div class="fk"><span class="fk-l">Postes</span>
                <span class="fk-v fk-tags">${c.positions.map(p => `<span class="fk-tag">${POSITIONS[p]}</span>`).join('')}</span></div>` : ''}
             ${c.process ? `<div class="fk"><span class="fk-l">Process</span><span class="fk-v">${esc(c.process)}</span></div>` : ''}
             ${c.tips ? `<div class="fk"><span class="fk-l">Conseils</span><span class="fk-v">${esc(c.tips)}</span></div>` : ''}
             ${c.address ? `
               <div class="fk"><span class="fk-l">Adresse</span>
                 <span class="fk-v fk-go fk-lignes">${esc(c.address)}
                   <a class="btn btn-sm" href="${esc(dirs)}" target="_blank" rel="noopener">${ic('directions', 'ic-14')} Itinéraire</a>
                 </span></div>` : ''}
           </div>
         </details>` : ''}
       ${(c.history || []).length ? `
         <details class="fi-hist"><summary>Historique</summary>
           <ul class="timeline">${c.history.slice().reverse().slice(0, 10).map(h =>
             `<li><span class="d">${esc(fmtDate(h.d))}</span><span>${esc(h.t)}</span></li>`).join('')}</ul>
         </details>` : ''}`;

    const v = VECU[c.vecu];
    const vecuHTML = qui.map((p, i) =>
        `<button class="fi-vecu" id="fiVecu${i ? i + 1 : ''}" data-porteur="${i}">${ic('user', 'ic-14')}
           <b>${esc(p.prenom + ' ' + p.court)}</b>${ic('chevron-right', 'ic-14')}</button>`).join('')
      + (v && !c.vecuQui ? `<div class="fi-vecu">${ic('user', 'ic-14')}<b>${v.label}</b></div>` : '');
    const sub =
      `<div class="obj fi-obj">
         ${ic('briefcase', 'ic-16')}
         <div class="obj-m">
           <span class="obj-n">${esc(c.name)}</span>
           <div class="obj-s">${subBits.length ? `<span class="obj-l">${subBits.map(esc).join(' · ')}</span>` : ''}</div>
         </div>
       </div>`;
    sh.body.innerHTML = wide
      ? `<div class="fi-top">${sub}${outils}</div>${vecuHTML}
         <div class="fi-cols"><div>${travail}</div><div>${dossier}</div></div>`
      : `<div class="fi-top">${sub}${outils}</div>${vecuHTML}` + travail + dossier;

    const byCt = id => (c.contacts || []).find(t => t.id === id);
    sh.body.querySelector('#fiEdit').addEventListener('click', () => openEditPiste(c, render));
    sh.body.querySelectorAll('[data-porteur]').forEach(b =>
      b.addEventListener('click', () => { const p = qui[+b.dataset.porteur]; openDemander(c, p.prenom, p); }));
    sh.body.querySelector('#fiKnow')?.addEventListener('toggle', e => plisSavoir.set(c.id, e.currentTarget.open));
    sh.body.querySelector('#fiCtAdd').addEventListener('click', () =>
      openContactEditor({ company: c, onDone: render }));
    sh.body.querySelectorAll('[data-ct]').forEach(b =>
      b.addEventListener('click', () =>
        openContactEditor({ company: c, contact: byCt(b.dataset.ct), onDone: render })));
    sh.body.querySelectorAll('[data-write]').forEach(b =>
      b.addEventListener('click', () => openMail(c, { ctId: b.dataset.write })));
    sh.body.querySelectorAll('[data-act]').forEach(a =>
      a.addEventListener('click', () => {
        const t = byCt(a.dataset.act);
        if (t){ activateContact(c, t); }
      }));
    sh.body.querySelectorAll('.seg').forEach(b =>
      b.addEventListener('click', () => { touch('status', b.dataset.st); render(); }));
    const na = sh.body.querySelector('#fiNa');
    if (na) na.addEventListener('click', () => askNextAction(c, {
      preset: val('nextActionText'),
      presetDate: val('nextAction'),
      onPick: (txt, iso) => { touch('nextActionText', txt); touch('nextAction', iso); touch('nextActionCt', ''); },
      onDone: render
    }));
    const ro = sh.body.querySelector('#fiReopen');
    if (ro) ro.addEventListener('click', () => { reopenPiste(c); render(); bus.refresh(); });
    const notes = sh.body.querySelector('#fiNotes');
    const pousse = net => {
      const depart = notes.style.height;
      notes.style.transition = 'none';
      notes.style.height = 'auto';
      const bord = notes.offsetHeight - notes.clientHeight;
      const cible = Math.max(44, notes.scrollHeight + bord) + 'px';
      notes.style.height = depart || cible;
      void notes.offsetHeight;
      if (net){ notes.style.height = cible; void notes.offsetHeight; }
      notes.style.transition = '';
      notes.style.height = cible;
    };
    notes.addEventListener('input', e => {
      pousse();
      touch('notes', e.target.value);
      renderFoot();
    });
    pousse(true);
    suivreLargeur(notes, () => pousse(true));
    renderFoot();
  };
  render();
  return sh;
}
