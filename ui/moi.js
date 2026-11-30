import { normalizeCompany, normalizeContact, normalizeProfile, APP_VERSION,
         resumeRecherche, manquesProfil } from '../engine/model.js';
import { fullPayload, parseInput } from '../engine/exchange.js';
import { encryptOC2 } from '../engine/crypto.js';
import { fmtSize, todayISO, esc } from '../engine/utils.js';
import { mergeTombs } from '../engine/sync.js';
import { docGet, docPut, effacerCetAppareil } from '../engine/storage.js';
import { sansFilet, FILET_MIN_PISTES } from '../engine/assist.js';
import { listDocs, docKind, docTitle, pickPdf, removeDoc } from './docs.js';
import { S, bus, saveData, saveProfile, saveOrphans, saveTombs, logJ, choisirTheme } from './state.js';
import { $, ic, toast, btn, openSheet, confirmSheet, showUndo, bindDeleteGesture,
         lockRowHTML, bindLockRow, choixHTML } from './dom.js';
import { openProfil, openTemplates } from './profil.js';
import { openAppareils } from './direct.js';
import { getSync, loadDevices } from './synclive.js';
import { isProtected, openProtectFlow, openManageSheet, verrouLabel, requireCode } from './verrou.js';
import { openDiagnostic } from './diagnostic.js';
import { proposerInstallation, installer } from './installer.js';
import { enregistrerFichier, partagePossible } from './fichier.js';
import { mergePreviewInto, messageLecture } from './recevoir.js';

export function downloadBackup(pass){
  const doIt = async () => {
    const payload = fullPayload(S.companies, S.profile, S.orphans, S.tombs);
    const txt = pass ? await encryptOC2(payload, pass) : JSON.stringify(payload);
    const nom = 'opn-contact-copie-' + todayISO() + '.oc';
    if (await enregistrerFichier(txt, nom, 'Copie Opn Contact') === 'renonce') return;
    S.profile.flags.lastBackupAt = Date.now();
    saveProfile();
    logJ('Copie gardée' + (pass ? ' (chiffrée)' : ''));
    toast(pass ? 'Copie chiffrée ✓' : 'Copie gardée ✓');
    bus.refresh();
  };
  return doIt();
}
function restoreFile(file){
  const r = new FileReader();
  r.onload = () => treatRestore(String(r.result));
  r.readAsText(file);
}
async function treatRestore(raw, pass){
  let obj;
  try {
    obj = await parseInput(raw, pass);
  } catch (e) {
    if (e.message === 'besoinpass' || e.message === 'motdepasse'){
      askRestorePass(raw, e.message === 'motdepasse' ? pass : null);
      return;
    }
    toast(e.message === 'format' ? 'Ce fichier n’est pas une copie Opn Contact.' : messageLecture(e.message));
    return;
  }
  if (obj.kind === 'share'){
    mergePreviewInto(openSheet({ title: 'Recevoir', icon: 'inbox' }), obj);
    return;
  }
  restaurerObjet(obj, { dejaProuve: true });
}
export async function restaurerObjet(obj, { dejaProuve = false } = {}){
  if (!dejaProuve && !(await requireCode('Ton code, pour restaurer'))) return false;
  const n = obj.companies.length;
  const cur = S.companies.length;
  const ok = await confirmSheet({
    title: 'Restaurer cette copie ?', icon: 'reload', danger: true, okLabel: 'Tout remplacer',
    msg: `Le fichier contient <b>${n} piste${n > 1 ? 's' : ''}</b>${obj.profile ? ', le profil' : ''}${obj.orphans ? ', ' + obj.orphans.length + ' contact(s) à rattacher' : ''}.<br>
          Ta base actuelle (<b>${cur} piste${cur > 1 ? 's' : ''}</b>) sera <b>entièrement remplacée</b>.`
  });
  if (!ok) return false;
  const snap = {
    companies: JSON.stringify(S.companies),
    profile: JSON.stringify(S.profile),
    orphans: JSON.stringify(S.orphans),
    tombs: JSON.stringify(S.tombs)
  };
  S.companies = obj.companies.map(normalizeCompany);
  if (obj.profile) S.profile = normalizeProfile(obj.profile);
  S.orphans = Array.isArray(obj.orphans) ? obj.orphans.map(normalizeContact) : [];
  S.tombs = mergeTombs(Array.isArray(obj.tombs) ? obj.tombs : [], []);
  saveData(); saveProfile(); saveOrphans(); saveTombs();
  logJ('Copie restaurée : ' + n + ' piste(s)');
  bus.refresh();
  showUndo(`${ic('check', 'ic-14')} Restauré : ${n} piste${n > 1 ? 's' : ''}.`, () => {
    S.companies = JSON.parse(snap.companies).map(normalizeCompany);
    S.profile = normalizeProfile(JSON.parse(snap.profile));
    S.orphans = JSON.parse(snap.orphans).map(normalizeContact);
    S.tombs = mergeTombs(JSON.parse(snap.tombs), []);
    saveData(); saveProfile(); saveOrphans(); saveTombs();
    logJ('Restauration annulée');
    bus.refresh();
  });
  return true;
}
function askRestorePass(raw, faux){
  const sh = openSheet({ title: 'Copie protégée', icon: 'lock', focus: '#rsPass' });
  sh.body.innerHTML =
    `<div class="field"><label for="rsPass">Mot de passe de la copie</label>
       <input id="rsPass" type="password" autocomplete="off" aria-describedby="rsPassErr">
       <p class="hint warn" id="rsPassErr" hidden>Ce n’est pas le bon mot de passe.</p></div>`;
  const champ = sh.body.querySelector('#rsPass');
  if (faux != null){
    champ.value = faux;
    champ.setAttribute('aria-invalid', 'true');
    sh.body.querySelector('#rsPassErr').hidden = false;
    requestAnimationFrame(() => champ.select());
  }
  const go = () => { const p = champ.value; sh.close(); treatRestore(raw, p); };
  champ.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  sh.setFoot([btn('Déverrouiller', 'btn-primary', go)]);
}

const DOC_KINDS = {
  cv: { label: 'CV', add: 'Ajouter un CV', vide: 'Aucun CV enregistré.' },
  lm: { label: 'Lettres', add: 'Ajouter une lettre', vide: 'Aucune lettre enregistrée.' }
};

function openDocs(kind, onChange){
  const k = DOC_KINDS[kind];
  const sh = openSheet({ title: k.label, icon: 'attachment' });
  const render = async () => {
    const docs = (await listDocs()).filter(d => docKind(d.key) === kind);
    if (!sh.body.isConnected) return;
    sh.body.innerHTML = (docs.length
      ? docs.map(d =>
          `<div class="doc-row" data-key="${esc(d.key)}">
             <div class="sw-in">
               <div class="doc-name" role="button" tabindex="0" aria-label="Voir ${esc(docTitle(d))}">${esc(docTitle(d))}</div>
               <span class="doc-size">${fmtSize(d.size)}</span>
             </div>
           </div>`).join('')
      : `<p class="doc-vide">${k.vide}</p>`)
      + (kind === 'cv'
        ? `<p class="hint">L’app ne peut pas joindre ton CV à un email.</p>
           <button class="linklike" id="docLien">${ic('link', 'ic-14')} Ajouter un lien</button>`
        : `<p class="hint">L’app ne peut pas joindre ta lettre à un email : écris-la dans le message.</p>`);
    sh.body.querySelector('#docLien')?.addEventListener('click', () => {
      sh.close();
      openProfil(null, { focus: '#pfCv' });
    });
    sh.body.querySelectorAll('.doc-name').forEach(m => {
      const open = async () => {
        const doc = await docGet(m.closest('.doc-row').dataset.key).catch(() => null);
        if (!doc) return;
        const url = URL.createObjectURL(new Blob([doc.blob], { type: doc.type || 'application/pdf' }));
        window.open(url, '_blank', 'noopener');
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      };
      m.addEventListener('click', open);
      m.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); open(); }
      });
    });
    sh.body.querySelectorAll('.doc-row').forEach(row => {
      const d = docs.find(x => x.key === row.dataset.key);
      if (!d) return;
      bindDeleteGesture(row, async () => {
        await removeDoc(d.key).catch(() => {});
        render();
        if (onChange) onChange();
        showUndo(`${ic('check', 'ic-14')} « ${esc(docTitle(d))} » retiré.`, async () => {
          const { key, ...val } = d;
          await docPut(key, val).catch(() => {});
          render();
          if (onChange) onChange();
        });
      }, docTitle(d));
    });
    if (onChange) onChange();
  };
  sh.setFoot([btn(k.add, 'btn-primary', () => pickPdf(kind, render), 'plus')]);
  render();
}

async function renderDocs(){
  const box = $('#moiDocs');
  if (!box) return;
  const docs = await listDocs();
  const kinds = Object.keys(DOC_KINDS);
  box.innerHTML = kinds.map((kind, i) => {
    const n = docs.filter(d => docKind(d.key) === kind).length;
    const etat = [n ? n + ' document' + (n > 1 ? 's' : '') : '',
                  kind === 'cv' && S.profile.cvUrl ? 'lien ajouté' : ''].filter(Boolean).join(' · ');
    return `<button class="rg-row${i === kinds.length - 1 ? ' rg-last' : ''}" data-kind="${kind}">
              <span class="rg-n">${DOC_KINDS[kind].label}</span>
              <span class="rg-s">${etat || 'aucun'}</span>
              ${ic('chevron-right', 'ic-14')}
            </button>`;
  }).join('');
  box.querySelectorAll('[data-kind]').forEach(b =>
    b.addEventListener('click', () => openDocs(b.dataset.kind, renderDocs)));
}

function syncLabel(){
  const sy = getSync();
  if (!sy.phrase) return 'non relié';
  if (sy.state === 'on') return sy.peers + ' relié' + (sy.peers > 1 ? 's' : '');
  if (sy.state === 'link') return 'premier échange…';
  if (sy.state === 'err' || sy.state === 'norelay') return 'pas de connexion';
  if (sy.state === 'rtcfail') return 'rien ne passe';
  return 'en attente';
}

const rgRow = (id, nom, etat, last, dep) =>
  `<button class="rg-row${last ? ' rg-last' : ''}${dep ? ' rg-dep' : ''}" id="${id}">
     <span class="rg-n">${nom}</span>
     <span class="rg-s"${id === 'moiSync' ? ' id="moiSyncSt"' : (id === 'moiComp' ? ' id="moiCompSt"' : '')}>${etat}</span>
     ${ic('chevron-right', 'ic-14')}
   </button>`;

const MOT_THEME = { auto: 'automatique', light: 'clair', dark: 'sombre' };

function reglagesRowsHTML(){
  const rows = [
    ['moiVerrou', 'Protection', verrouLabel(), false],
    ['moiSync', 'Mes appareils', syncLabel(), false]
  ];
  if (proposerInstallation()) rows.push(['moiInstall', 'Installer l’app', 'pas installée', false]);
  rows.push(['moiTheme', 'Thème', MOT_THEME[S.themeChoix] || 'automatique', false]);
  rows.push(['moiAidePage', 'Aide et confidentialité', '', false]);
  rows.push(['moiDiag', 'Signaler un problème', '', false]);
  return (
    rows.map(([id, nom, etat, dep], i) => rgRow(id, nom, etat, i === rows.length - 1, dep)).join('') +
    `<div class="rg-foot">
       <div class="pick-list">
         <button class="pick" id="moiRestore"><b>${ic('reload', 'ic-14')} Restaurer une copie</b></button>
       </div>
       <input type="file" id="moiRestoreFile" accept=".oc,.txt,.json,application/octet-stream,application/json,text/plain" hidden>
       ${(S.companies.length || S.profile.name)
         ? `<div class="pick-list pick-sortie">
              <button class="pick pick-danger" id="moiEfface"><b>${ic('trash', 'ic-14')} Effacer cet appareil</b></button>
            </div>` : ''}
     </div>`);
}
let appareilsVus = null;
function etatFilet(){
  if (appareilsVus === null) return false;
  return sansFilet({
    pistes: S.companies.length,
    derniereCopie: (S.profile.flags || {}).lastBackupAt || 0,
    appareils: appareilsVus
  });
}
function relireAppareils(){
  const avant = etatFilet();
  loadDevices().then(list => {
    appareilsVus = Array.isArray(list) ? list : [];
    if (etatFilet() !== avant && S.route === 'moi') renderMoi();
  }).catch(() => {});
}

function bindSyncLive(root){
  if (root.__onSync) document.removeEventListener('oc:sync', root.__onSync);
  root.__onSync = () => {
    if (root.hidden){ document.removeEventListener('oc:sync', root.__onSync); root.__onSync = null; return; }
    const lbl = root.querySelector('#moiSyncSt');
    if (lbl) lbl.textContent = syncLabel();
    relireAppareils();
  };
  document.addEventListener('oc:sync', root.__onSync);
}

function bindReglages(box){
  const q = s => box.querySelector(s);
  q('#moiVerrou').addEventListener('click', () =>
    isProtected() ? openManageSheet() : openProtectFlow());
  q('#moiSync').addEventListener('click', openAppareils);
  q('#moiAidePage').addEventListener('click', () =>
    window.open('aide.html', '_blank', 'noopener'));
  q('#moiDiag').addEventListener('click', openDiagnostic);
  const rf = q('#moiRestoreFile');
  q('#moiRestore').addEventListener('click', async () => {
    if (await requireCode('Ton code, pour restaurer')) rf.click();
  });
  rf.addEventListener('change', () => { if (rf.files[0]) restoreFile(rf.files[0]); });
  q('#moiInstall')?.addEventListener('click', installer);
  q('#moiTheme')?.addEventListener('click', openTheme);
  q('#moiEfface')?.addEventListener('click', effacerIci);
}
export function openTheme(){
  const sh = openSheet({ title: 'Thème', icon: 'moon' });
  const dessiner = () => {
    sh.body.innerHTML = choixHTML([['auto', 'Automatique'], ['light', 'Clair'], ['dark', 'Sombre']], S.themeChoix, { attr: 'data-theme-choix' });
    sh.body.querySelectorAll('[data-theme-choix]').forEach(b => b.addEventListener('click', () => {
      choisirTheme(b.dataset.themeChoix);
      dessiner();
      sh.body.querySelector(`[data-theme-choix="${S.themeChoix}"]`)?.focus({ preventScroll: true });
      const st = document.querySelector('#moiTheme .rg-s');
      if (st) st.textContent = MOT_THEME[S.themeChoix];
    }));
  };
  dessiner();
}

document.addEventListener('oc:installee', () => { if (S.route === 'moi') renderMoi(); });

let reglagesOpen = false;
const mqWideMoi = matchMedia('(min-width:901px)');
mqWideMoi.addEventListener('change', () => { if (S.route === 'moi') renderMoi(); });

export function closeReglages(){
  if (!reglagesOpen) return false;
  reglagesOpen = false;
  renderMoi();
  return true;
}
function bindEdgeBack(root){
  let x0 = null, y0 = null;
  root.addEventListener('touchstart', e => {
    const t = e.touches[0];
    x0 = t.clientX <= 24 ? t.clientX : null;
    y0 = t.clientY;
  }, { passive: true });
  root.addEventListener('touchend', e => {
    if (x0 == null) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - x0, dy = Math.abs(t.clientY - y0);
    x0 = null;
    if (dx > 60 && dy < 50) closeReglages();
  });
  root.addEventListener('touchcancel', () => { x0 = null; });
}

export function renderMoi(){
  const root = $('#view-moi');
  const wide = mqWideMoi.matches;

  if (!wide && reglagesOpen){
    root.innerHTML =
      `<div class="page-inner">
         <div class="td-head td-back">
           <button class="abtn" id="moiBack" aria-label="Retour à Moi">${ic('chevron-left', 'ic-14')}</button>
           <h1>Réglages</h1>
         </div>
         <fieldset class="fset fset-plain">${reglagesRowsHTML()}</fieldset>
       </div>`;
    root.querySelector('#moiBack').addEventListener('click', closeReglages);
    bindEdgeBack(root);
    bindReglages(root);
    bindSyncLive(root);
    return;
  }

  const p = S.profile;
  const manques = manquesProfil(p);
  const pReady = p.name && !manques.length;
  const showBackup = !!(S.companies.length || p.name);

  const objet =
    `<div class="obj${p.name ? ' obj-moi' : ' obj-vide'}">
       ${ic('user', 'ic-24')}
       <div class="obj-m">
         ${p.name
           ? `<span class="obj-n">${esc(p.name)}</span>`
           : `<button class="btn btn-sm btn-primary" id="moiProfil">Remplir mon profil</button>`}
       </div>
       ${p.name ? `<button class="btn btn-sm" id="moiProfil">${pReady ? 'Modifier' : 'Compléter'}</button>` : ''}
       ${p.name ? `<div class="obj-s">${[[p.formation, p.ecole].filter(Boolean).join(' · '),
                                    resumeRecherche(p), p.email].filter(Boolean)
                 .map(v => `<span class="obj-l" title="${esc(v)}">${esc(v)}</span>`).join('')}
                ${manques.length ? `<span class="obj-l obj-creux">À compléter : ${esc(manques.join(', '))}</span>` : ''}</div>` : ''}
     </div>`;

  const envoi =
    `<fieldset class="fset">
       <legend>Ce que j’envoie</legend>
       <button class="rg-row" id="moiTpl">
         <span class="rg-n">Modèles d’emails</span>
         <span class="rg-s">${p.templates.length}</span>
         ${ic('chevron-right', 'ic-14')}
       </button>
       <div id="moiDocs"></div>
     </fieldset>`;

  const filet = showBackup && etatFilet();
  const copie = showBackup ? `
     <fieldset class="fset${filet ? ' fs-alert' : ''}" id="moiCopie">
       <legend>Ma copie <span class="lg-note">privé inclus</span></legend>
       ${filet ? `<p class="hint warn copie-etat" id="moiFilet">${ic('square-alert', 'ic-14')} Tes ${S.companies.length} pistes sont enregistrées seulement sur cet appareil.</p>` : ''}
       ${lockRowHTML({ id: 'moiBk', action: partagePossible() ? 'Enregistrer' : 'Télécharger' })}
     </fieldset>` : '';

  const reglages = `<fieldset class="fset">
       <legend>Réglages</legend>
       ${reglagesRowsHTML()}
     </fieldset>`;

  root.innerHTML =
    `<div class="page-inner${wide ? ' page-wide' : ''}">
       <div class="td-head"><h1>Moi</h1></div>
       ${wide
         ? `<div class="moi-cols"><div>${objet}${envoi}${copie}</div><div>${reglages}</div></div>`
         : objet + envoi + copie +
           `<button class="rg-row rg-last moi-rg" id="moiReglages">
              <span class="rg-n">Réglages</span>
              <span class="rg-s">${verrouLabel()}</span>
              ${ic('chevron-right', 'ic-14')}
            </button>`}
       <p class="moi-ver">Opn Contact ${APP_VERSION}</p>
     </div>`;

  root.querySelector('#moiProfil').addEventListener('click', () => openProfil());
  root.querySelector('#moiTpl').addEventListener('click', openTemplates);
  const bk = root.querySelector('#moiBk') ? bindLockRow(root, 'moiBk') : null;
  root.querySelector('#moiBkDo')?.addEventListener('click', () => downloadBackup(bk.value()));
  if (wide) bindReglages(root);
  else root.querySelector('#moiReglages').addEventListener('click', () => {
    reglagesOpen = true;
    renderMoi();
    root.scrollTop = 0;
  });
  bindSyncLive(root);
  renderDocs();
  relireAppareils();
}

async function effacerIci(){
  if (!(await requireCode('Ton code, pour effacer'))) return;
  const docs = await listDocs().catch(() => []);
  const n = S.companies.length;
  const filet = !sansFilet({ pistes: Math.max(n, FILET_MIN_PISTES),
    derniereCopie: (S.profile.flags || {}).lastBackupAt || 0, appareils: appareilsVus || [] });
  const quoi = [`Tes <b>${n} piste${n > 1 ? 's' : ''}</b>`, 'ton profil'];
  if (docs.length) quoi.push(`tes <b>${docs.length} document${docs.length > 1 ? 's' : ''}</b>`);
  const ok = await confirmSheet({
    title: 'Effacer cet appareil ?', icon: 'trash', danger: true, okLabel: 'Tout effacer',
    msg: `${quoi.slice(0, -1).join(', ')} et ${quoi[quoi.length - 1]} seront supprimés de cet appareil.<br>
          ${filet
            ? 'Tu pourras les récupérer avec ta copie récente ou ton autre appareil.'
            : '<b>Tu n’as ni copie récente ni autre appareil relié</b> : tout sera perdu.'}`
  });
  if (!ok) return;
  await effacerCetAppareil();
  location.replace(location.pathname);
}
