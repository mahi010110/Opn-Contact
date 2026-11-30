import { esc, uid } from '../engine/utils.js';
import { defaultTemplates, RECHERCHES, dureeRecherche, periodeValide, emailPlausible,
         jetonsRecherche } from '../engine/model.js';
import { S, bus, saveProfile } from './state.js';
import { openSheet, confirmSheet, toast, showUndo, btn, ic, clavier, champGrandit, champAOuvrir } from './dom.js';
import { tplField, tplSample, TPL_LABELS } from './tplfield.js';
import { PARCOURS, parcoursDe, periodeParcours, normalizeParcours } from '../engine/parcours.js';

const CHAMPS = ['name', 'formation', 'ecole', 'recherche', 'debut', 'fin', 'rythme',
                'phone', 'email', 'cvUrl', 'portfolio'];
const DATES = {
  stage:      ['Du', 'Au'],
  alternance: ['Début', 'Fin'],
  emploi:     ['Disponible dès le', null]
};

export function openProfil(onDone, opts = {}){
  const p = S.profile;
  const d = Object.fromEntries(CHAMPS.map(k => [k, p[k] || '']));
  d.parcours = normalizeParcours(p.parcours);
  const lire = () => Object.fromEntries(CHAMPS.map(k => [k, String(d[k] || '').trim()]));
  const etat = () => JSON.stringify([lire(), d.parcours]);
  const init = etat();
  const sh = openSheet({
    title: 'Mon profil', icon: 'user', focus: opts.focus || (d.name ? champAOuvrir('#pfName') : '#pfName'),
    guard: () => etat() === init || confirmSheet({
      title: 'Quitter sans enregistrer ?', icon: 'square-alert', danger: true,
      okLabel: 'Quitter',
      msg: 'Tes changements ne sont pas enregistrés.'
    })
  });
  const q = s => sh.body.querySelector(s);
  const un = (id, label, val, attrs = '') =>
    `<div class="field fld-1l"><label for="${id}">${label}</label>
       <textarea id="${id}" rows="1" ${attrs}>${esc(val)}</textarea></div>`;
  sh.body.innerHTML =
    `<fieldset class="pf-grp"><legend>Nom et formation</legend>
       <div class="field"><label for="pfName">Prénom et nom</label>
         <input id="pfName" value="${esc(d.name)}" placeholder="Ex : Sam Martin" autocomplete="name" ${clavier('nom')}></div>
       <div class="grid2">
         ${un('pfFormation', 'Formation', d.formation, 'placeholder="Ex : BTS SIO 2e année" autocomplete="off" enterkeyhint="next"')}
         ${un('pfEcole', 'École', d.ecole, `placeholder="Ex : Lycée Gustave Eiffel" autocomplete="off" enterkeyhint="next" ${clavier('nom')}`)}
       </div>
     </fieldset>
     <fieldset class="pf-grp"><legend id="pfParL">Mon parcours</legend>
       <div id="pfPar"></div>
     </fieldset>
     <fieldset class="pf-grp"><legend id="pfRechL">Ce que tu cherches</legend>
       <div class="datechips" role="group" aria-labelledby="pfRechL">
         ${Object.keys(RECHERCHES).map(k =>
           `<button class="dchip${d.recherche === k ? ' on' : ''}" data-r="${k}"
                    aria-pressed="${d.recherche === k}">${RECHERCHES[k].label}</button>`).join('')}
       </div>
       <div id="pfRech"></div>
     </fieldset>
     <fieldset class="pf-grp"><legend>Coordonnées</legend>
       <div class="grid2">
         <div class="field"><label for="pfEmail">Email</label>
           <input id="pfEmail" type="email" value="${esc(d.email)}" autocomplete="email" inputmode="email"
                  aria-describedby="pfEmailErr" ${clavier('email')}>
           <p class="hint warn" id="pfEmailErr" hidden>Adresse incomplète (exemple : prenom.nom@gmail.com).</p></div>
         <div class="field"><label for="pfPhone">Téléphone</label>
           <input id="pfPhone" type="tel" value="${esc(d.phone)}" autocomplete="tel" inputmode="tel" ${clavier('tel')}></div>
       </div>
     </fieldset>
     <fieldset class="pf-grp"><legend>Liens</legend>
       <div class="grid2">
         <div class="field"><label for="pfCv">Lien de ton CV</label>
           <input id="pfCv" type="url" value="${esc(d.cvUrl)}" placeholder="https://…" autocomplete="url" ${clavier('lien')}></div>
         <div class="field"><label for="pfPortfolio">LinkedIn ou portfolio</label>
           <input id="pfPortfolio" type="url" value="${esc(d.portfolio)}" placeholder="https://…" autocomplete="url" ${clavier('lien')}></div>
       </div>
     </fieldset>
     <div class="pf-ap" aria-labelledby="pfApL">
       <span class="pf-ap-l" id="pfApL">Aperçu de ton email</span>
       <div class="pf-ap-t" id="pfAp"></div>
     </div>`;

  const rendreRecherche = () => {
    const box = q('#pfRech');
    const lb = DATES[d.recherche];
    if (!lb){ box.innerHTML = ''; return; }
    const duree = d.recherche !== 'emploi' ? dureeRecherche(d.debut, d.fin, d.recherche) : null;
    box.innerHTML =
      `<div class="grid2 grid2-tight pf-dates">
         <div class="field"><label for="pfDebut">${lb[0]}</label>
           <input id="pfDebut" type="date" value="${esc(d.debut)}"></div>
         ${lb[1] ? `<div class="field"><div class="lbl-row"><label for="pfFin">${lb[1]}</label>
             <span class="fld-n pf-duree" id="pfDuree">${duree || ''}</span></div>
           <input id="pfFin" type="date" value="${esc(d.fin)}" aria-describedby="pfPerErr"></div>` : ''}
       </div>
       <p class="hint warn" id="pfPerErr" hidden>La date de fin est avant la date de début.</p>
       ${d.recherche === 'alternance'
         ? un('pfRythme', 'Rythme', d.rythme, 'placeholder="Ex : 3 jours en entreprise, 2 à l’école" autocomplete="off" enterkeyhint="done"')
         : ''}`;
    for (const [id, k] of [['#pfDebut', 'debut'], ['#pfFin', 'fin']]){
      const inp = q(id);
      if (!inp) continue;
      const maj = () => { d[k] = inp.value; majDuree(); apercu(); };
      inp.addEventListener('input', maj);
      inp.addEventListener('change', maj);
    }
    const ry = q('#pfRythme');
    if (ry) branche1l(ry, v => { d.rythme = v; apercu(); });
  };
  const majDuree = () => {
    const el = q('#pfDuree');
    const ok = periodeValide(d.debut, d.fin);
    if (el) el.textContent = ok ? (dureeRecherche(d.debut, d.fin, d.recherche) || '') : '';
    if (ok) montrerErreur('#pfFin', '#pfPerErr', false);
  };
  sh.body.querySelectorAll('.dchip[data-r]').forEach(b =>
    b.addEventListener('click', () => {
      const etait = d.recherche === b.dataset.r;
      d.recherche = etait ? '' : b.dataset.r;
      sh.body.querySelectorAll('.dchip[data-r]').forEach(o => {
        const on = o.dataset.r === d.recherche;
        o.classList.toggle('on', on);
        o.setAttribute('aria-pressed', String(on));
      });
      rendreRecherche();
      apercu();
    }));

  function branche1l(ta, surChange){
    ta.addEventListener('input', () => {
      if (/[\r\n]/.test(ta.value)){
        const i = ta.selectionStart;
        ta.value = ta.value.replace(/[\r\n]+/g, ' ');
        ta.selectionStart = ta.selectionEnd = i;
      }
      surChange(ta.value);
    });
    champGrandit(ta);
    ta.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const tous = [...sh.body.querySelectorAll('input, textarea, button.dchip')];
      const suiv = tous[tous.indexOf(ta) + 1];
      if (suiv) suiv.focus(); else ta.blur();
    });
  }
  branche1l(q('#pfFormation'), v => { d.formation = v; apercu(); });
  branche1l(q('#pfEcole'), v => { d.ecole = v; apercu(); });
  for (const [id, k] of [['#pfName', 'name'], ['#pfPhone', 'phone'], ['#pfEmail', 'email'],
                         ['#pfCv', 'cvUrl'], ['#pfPortfolio', 'portfolio']])
    q(id).addEventListener('input', e => { d[k] = e.target.value; apercu(); });

  function montrerErreur(champ, msg, oui){
    const c = q(champ), m = q(msg);
    if (!c || !m) return;
    m.hidden = !oui;
    if (oui) c.setAttribute('aria-invalid', 'true'); else c.removeAttribute('aria-invalid');
  }
  const emailFaux = () => d.email.trim() && !emailPlausible(d.email);
  q('#pfEmail').addEventListener('blur', () => montrerErreur('#pfEmail', '#pfEmailErr', emailFaux()));
  q('#pfEmail').addEventListener('input', () => { if (!emailFaux()) montrerErreur('#pfEmail', '#pfEmailErr', false); });

  const rendreParcours = () => {
    const l = parcoursDe({ parcours: d.parcours }, S.companies);
    q('#pfPar').innerHTML =
      `${l.length ? `<div class="pick-list pf-par">${l.map(e =>
         `<button class="pick" data-par="${esc(e.id)}"><div class="pk-m"><b>${esc(e.entreprise)}</b><span>${
           esc([PARCOURS[e.quoi].label, periodeParcours(e)].filter(Boolean).join(' · '))}</span></div>${
           ic('chevron-right', 'ic-14')}</button>`).join('')}</div>` : ''}
       <button class="btn btn-sm" id="pfParAdd">${ic('plus', 'ic-14')} Ajouter</button>`;
    q('#pfParAdd').addEventListener('click', () => ouvrirExperience(null));
    sh.body.querySelectorAll('[data-par]').forEach(b =>
      b.addEventListener('click', () => ouvrirExperience(l.find(e => e.id === b.dataset.par))));
  };
  function ouvrirExperience(e){
    const neuve = !e;
    const x = { entreprise: '', quoi: 'stage', debut: '', fin: '', ...(e || {}) };
    const ex = openSheet({ title: neuve ? 'Ajouter à mon parcours' : 'Mon parcours', icon: 'briefcase',
      focus: neuve ? '#exNom' : null });
    const eq = s => ex.body.querySelector(s);
    const periode = () => periodeParcours({ debut: x.debut, fin: x.fin });
    ex.body.innerHTML =
      `<div class="field"><label for="exNom">Entreprise</label>
         <input id="exNom" value="${esc(x.entreprise)}" autocomplete="organization" aria-describedby="exNomErr" ${clavier('nom')}>
         <p class="hint warn" id="exNomErr" hidden>Écris le nom de l’entreprise.</p></div>
       <div class="datechips ex-quoi" role="group" aria-label="Stage, alternance ou emploi">
         ${Object.keys(PARCOURS).map(k =>
           `<button class="dchip${x.quoi === k ? ' on' : ''}" data-q="${k}" aria-pressed="${x.quoi === k}">${PARCOURS[k].label}</button>`).join('')}
       </div>
       <div class="grid2 grid2-tight">
         <div class="field"><label for="exDebut">Début</label>
           <input id="exDebut" type="month" value="${esc(x.debut)}"></div>
         <div class="field"><div class="lbl-row"><label for="exFin">Fin</label>
             <span class="fld-n" id="exPer">${esc(x.debut ? periode() : '')}</span></div>
           <input id="exFin" type="month" value="${esc(x.fin)}" aria-describedby="exFinErr"></div>
       </div>
       <p class="hint warn" id="exFinErr" hidden>La fin est avant le début.</p>`;
    ex.body.querySelectorAll('.dchip[data-q]').forEach(b => b.addEventListener('click', () => {
      x.quoi = b.dataset.q;
      ex.body.querySelectorAll('.dchip[data-q]').forEach(o => {
        o.classList.toggle('on', o === b);
        o.setAttribute('aria-pressed', String(o === b));
      });
    }));
    for (const [id, k] of [['#exDebut', 'debut'], ['#exFin', 'fin']]){
      const maj = () => {
        x[k] = eq(id).value;
        eq('#exPer').textContent = x.debut ? periode() : '';
        if (!(x.debut && x.fin && x.fin < x.debut)) eq('#exFinErr').hidden = true;
      };
      eq(id).addEventListener('input', maj);
      eq(id).addEventListener('change', maj);
    }
    eq('#exNom').addEventListener('input', ev => {
      x.entreprise = ev.target.value;
      if (x.entreprise.trim()) eq('#exNomErr').hidden = true;
    });
    const foot = [btn('Enregistrer', 'btn-primary', () => {
      if (!x.entreprise.trim()){ eq('#exNomErr').hidden = false; eq('#exNom').focus(); return; }
      if (x.debut && x.fin && x.fin < x.debut){ eq('#exFinErr').hidden = false; eq('#exFin').focus(); return; }
      const id = e && !e.deduit ? e.id : uid();
      const neuf = { id, entreprise: x.entreprise.trim(), quoi: x.quoi, debut: x.debut, fin: x.fin,
                     ...(e && e.pisteId ? { pisteId: e.pisteId } : {}) };
      const i = d.parcours.findIndex(y => y.id === id);
      if (i >= 0) d.parcours[i] = neuf; else d.parcours.push(neuf);
      d.parcours = normalizeParcours(d.parcours);
      ex.close(null, true);
      rendreParcours();
      apercu();
    })];
    if (e && !e.deduit) foot.unshift(btn('Retirer', 'btn-ghost btn-danger', () => {
      d.parcours = d.parcours.filter(y => y.id !== e.id);
      ex.close(null, true);
      rendreParcours();
      apercu();
    }, 'trash'));
    ex.setFoot(foot);
  }

  const APERCU = ['Je suis en {{formation}} et je cherche {{recherche}}.', 'Rythme : {{rythme}}',
                  'Expérience : {{parcours}}', 'Mon CV : {{cv}}', '', '{{moi}}', '{{ecole}}', '{{tel}} — {{email}}'];
  function apercu(){
    const v = { moi: d.name.trim(), formation: d.formation.trim(), tel: d.phone.trim(),
                email: d.email.trim(), cv: d.cvUrl.trim(), ...jetonsRecherche(d, S.companies) };
    q('#pfAp').innerHTML = APERCU
      .filter(l => !l.includes('{{rythme}}') || d.recherche === 'alternance')
      .map(l => l.replace(/\{\{(\w+)\}\}/g, (s, k) => v[k]
        ? esc(v[k]) : `<span class="pf-creux">${esc(TPL_LABELS[k] || k)}</span>`))
      .map(l => l ? `<p>${l}</p>` : '<p class="pf-ap-sep"></p>').join('');
  }

  rendreRecherche();
  rendreParcours();
  apercu();
  sh.setFoot([
    btn('Enregistrer', 'btn-primary', () => {
      const v = lire();
      if (v.email && !emailPlausible(v.email)){
        montrerErreur('#pfEmail', '#pfEmailErr', true);
        q('#pfEmail').focus();
        return;
      }
      if (DATES[v.recherche]?.[1] && !periodeValide(v.debut, v.fin)){
        montrerErreur('#pfFin', '#pfPerErr', true);
        q('#pfFin')?.focus();
        return;
      }
      for (const k of CHAMPS) p[k] = v[k];
      p.parcours = normalizeParcours(d.parcours);
      saveProfile();
      sh.close(null, true);
      bus.refresh();
      if (onDone) onDone();
    })
  ]);
}

export function openTemplates(){
  const sh = openSheet({ title: 'Modèles d’emails', icon: 'mail' });
  const render = () => {
    sh.body.innerHTML =
      `<div class="pcard" style="margin:0">
         ${S.profile.templates.map((t, i) =>
           `<button class="rg-row${i === S.profile.templates.length - 1 ? ' rg-last' : ''}" data-i="${i}">
              <span class="rg-n">${esc(t.name)}</span>
              ${ic('chevron-right', 'ic-14')}
            </button>`).join('')}
       </div>`;
    sh.body.querySelectorAll('.rg-row').forEach(b =>
      b.addEventListener('click', () => editTemplate(S.profile.templates[+b.dataset.i], render)));
    sh.setFoot([
      btn('Modèles de départ', 'btn-ghost', async () => {
        const ok = await confirmSheet({
          title: 'Revenir aux modèles de départ ?', danger: true, okLabel: 'Réinitialiser',
          msg: 'Tes modèles actuels seront remplacés par les trois modèles d’origine.'
        });
        if (!ok) return;
        S.profile.templates = defaultTemplates();
        saveProfile();
          render();
      }),
      btn('Nouveau modèle', 'btn-primary', () =>
        editTemplate({ id: uid(), name: '', subject: '', body: '' }, render, true), 'plus')
    ]);
  };
  render();
}

function editTemplate(t, onBack, isNew){
  const sh = openSheet({ title: isNew ? 'Nouveau modèle' : t.name, icon: 'pencil', className: 'modal-fiche', focus: isNew ? '#tpName' : champAOuvrir('#tpName') });
  const sample = tplSample(null, null);
  sh.body.innerHTML =
    `<div class="field"><label for="tpName">Nom du modèle</label>
       <input id="tpName" value="${esc(t.name)}" placeholder="Ex : Relance après forum"></div>
     <div class="field"><label>Objet</label><div id="tpSubject"></div></div>
     <div class="field"><label>Message</label><div id="tpBody"></div></div>
     <p class="tpl-insert">Tape <b>@</b> pour insérer un prénom, une entreprise…</p>`;
  const fSubj = tplField(sh.body.querySelector('#tpSubject'), { value: t.subject, sample, multiline: false });
  const fBody = tplField(sh.body.querySelector('#tpBody'), { value: t.body, sample });
  const v = s => sh.body.querySelector(s).value;
  const foot = [
    btn('Enregistrer', 'btn-primary', () => {
      const name = v('#tpName').trim();
      if (!name){ toast('Donne un nom au modèle.'); return; }
      t.name = name;
      t.subject = fSubj.get();
      t.body = fBody.get();
      if (isNew) S.profile.templates.push(t);
      saveProfile();
      sh.close();
      onBack();
    })
  ];
  if (!isNew && S.profile.templates.length > 1){
    foot.unshift(btn('Supprimer', 'btn-ghost btn-danger', () => {
      const rang = S.profile.templates.findIndex(x => x.id === t.id);
      S.profile.templates = S.profile.templates.filter(x => x.id !== t.id);
      saveProfile();
      sh.close();
      onBack();
      showUndo(`${ic('trash', 'ic-14')} « ${esc(t.name)} » retiré.`, () => {
        S.profile.templates.splice(Math.max(0, rang), 0, t);
        saveProfile();
        onBack();
      });
    }, 'trash'));
  }
  sh.setFoot(foot);
}
