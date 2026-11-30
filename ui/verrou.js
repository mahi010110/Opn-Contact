import { esc, todayISO } from '../engine/utils.js';
import { bytesToB64, b64ToBytes, encryptOC2 } from '../engine/crypto.js';
import { fullPayload } from '../engine/exchange.js';
import { PIN_LEN, makeVaultPhrase, phraseUnknownWords,
         createVault, unlockWithPin, unlockWithPhrase, unlockWithPrf,
         setPin, addPrfWrap, removePrfWrap,
         rotateVaultResumable, prevKeyOf, clearPrev } from '../engine/vault.js';
import { VAULT_KEY, kvGet, kvSet, kvDel, effacerCetAppareil,
         vaultAttach, vaultDetach, vaultSealAll, vaultOpenAll, vaultReseal } from '../engine/storage.js';
import { enregistrerFichier, partagePossible } from './fichier.js';
import { ensureRing, recoverRing, rekeyRing } from './synclive.js';
import { S, bus, logJ } from './state.js';
import { el, ic, btn, toast, openSheet, confirmSheet, sheetOpen, clavier } from './dom.js';

let meta = null;
let lockEl = null;
let lastTouch = Date.now();
let idleTimer = null;

export const isProtected = () => !!meta;

const saveMeta = () => kvSet(VAULT_KEY, JSON.stringify(meta));
const isDesktop = () => matchMedia('(min-width:901px)').matches;
const IDLE_MS = () => (isDesktop() ? 15 : 5) * 60000;

function padUI(root, onFull, opts){
  opts = opts || {};
  let code = '';
  let off = false;
  root.innerHTML =
    `<div class="lock-dots" role="status" aria-label="Code">${
      Array.from({ length: PIN_LEN }, () => '<span class="dot"></span>').join('')}</div>
     <div class="lock-pad">${
      [1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => `<button class="pad-k" data-d="${d}">${d}</button>`).join('')}
      ${opts.bio ? `<button class="pad-k pad-side" data-bio aria-label="Déverrouiller par empreinte">${ic('shield', 'ic-20')}</button>` : '<span></span>'}
      <button class="pad-k" data-d="0">0</button>
      <button class="pad-k pad-side" data-back aria-label="Effacer">${ic('arrow-left', 'ic-20')}</button>
     </div>
     <p class="lock-msg" role="alert"></p>`;
  const dots = Array.from(root.querySelectorAll('.dot'));
  const msg = root.querySelector('.lock-msg');
  const paint = () => dots.forEach((d, i) => d.classList.toggle('on', i < code.length));
  const push = d => {
    if (off || code.length >= PIN_LEN) return;
    code += d;
    msg.textContent = '';
    paint();
    if (code.length === PIN_LEN){ const c = code; setTimeout(() => onFull(c), 60); }
  };
  root.addEventListener('click', e => {
    const k = e.target.closest('.pad-k');
    if (!k) return;
    if (k.dataset.d != null) push(k.dataset.d);
    else if (k.hasAttribute('data-back')){ code = code.slice(0, -1); paint(); }
    else if (k.hasAttribute('data-bio') && opts.onBio) opts.onBio();
  });
  const api = {
    clear(){ code = ''; paint(); },
    say(t){ msg.textContent = t || ''; },
    shake(t){
      api.clear();
      api.say(t);
      const z = root.querySelector('.lock-dots');
      z.classList.remove('lock-err');
      void z.offsetWidth;
      z.classList.add('lock-err');
    },
    disable(v){ off = !!v; root.classList.toggle('pad-off', off); },
    key(e){
      if (/^[0-9]$/.test(e.key)){ e.preventDefault(); push(e.key); }
      else if (e.key === 'Backspace'){ e.preventDefault(); code = code.slice(0, -1); paint(); }
    }
  };
  return api;
}

function failDelay(n){
  if (n < 5) return 0;
  return [30, 60, 300][Math.min(n - 5, 2)] * 1000;
}
async function registerFail(){
  meta.guard = meta.guard || { n: 0, until: 0 };
  meta.guard.n++;
  const d = failDelay(meta.guard.n);
  if (d) meta.guard.until = Date.now() + d;
  await saveMeta();
}
async function clearFails(){
  if (meta.guard){ delete meta.guard; await saveMeta(); }
}

function showLock(){
  return new Promise(resolve => {
    lockEl = el(
      `<div class="lock" role="dialog" aria-modal="true" aria-label="Opn Contact est verrouillé">
         <div class="lock-in">
           <div class="lock-title">OPEN-CONTACT</div>
           <div class="lock-state">Verrouillé</div>
           <div class="lock-body"></div>
           <button class="linklike" id="lkForgot">Code oublié ?</button>
         </div>
       </div>`);
    document.body.append(lockEl);
    document.documentElement.classList.add('oc-locked');
    const hasBio = !!(meta.wraps && meta.wraps.prf) && !!navigator.credentials;
    const done = un => {
      document.documentElement.classList.remove('oc-locked');
      document.removeEventListener('keydown', onKey, true);
      clearInterval(waitTimer);
      lockEl.remove();
      lockEl = null;
      lastTouch = Date.now();
      resolve(un);
    };
    let busy = false;
    const pad = padUI(lockEl.querySelector('.lock-body'), async code => {
      busy = true;
      pad.disable(true);
      try {
        const un = await unlockWithPin(meta, code);
        await clearFails();
        done(un);
      } catch (e) {
        busy = false;
        await registerFail();
        refreshWait();
        if (!(meta.guard && meta.guard.until > Date.now())) pad.shake('Ce n’est pas ça.');
      }
    }, {
      bio: hasBio,
      onBio: () => tryBioUnlock().then(un => { if (un){ clearFails(); done(un); } })
    });
    const refreshWait = () => {
      if (busy) return;
      const until = (meta.guard && meta.guard.until) || 0;
      const left = Math.ceil((until - Date.now()) / 1000);
      if (left > 0){
        pad.disable(true);
        pad.say('Réessaie dans ' + (left > 90 ? Math.ceil(left / 60) + ' min' : left + ' s') + '.');
      } else {
        pad.disable(false);
        if (until) pad.say('');
      }
    };
    const waitTimer = setInterval(refreshWait, 1000);
    refreshWait();
    const onKey = e => {
      if (sheetOpen()) return;
      pad.key(e);
    };
    document.addEventListener('keydown', onKey, true);
    lockEl.querySelector('#lkForgot').addEventListener('click', () =>
      openRecovery(un => done(un)));
    if (hasBio) tryBioUnlock().then(un => { if (un && lockEl){ clearFails(); done(un); } }).catch(() => {});
  });
}

function openRecovery(onUnlocked){
  const sh = openSheet({ title: 'Code oublié', icon: 'lock', focus: '#rcPhrase',
    guard: () => true });
  const q = s => sh.body.querySelector(s);
  let oldPhrase = '', un = null, newPin = '', newPhrase = '';

  const stepPhrase = () => {
    sh.body.innerHTML = stepsHTML(1, 4) +
      `<div class="field"><label for="rcPhrase">Ta phrase de secours</label>
         <textarea id="rcPhrase" rows="3" autocomplete="off" ${clavier('secret')}
           placeholder="Les 12 mots, dans l’ordre, séparés par des espaces"></textarea>
         <p class="hint" id="rcHint" hidden></p></div>
       <button class="linklike" id="rcPerdue">Je n’ai plus ma phrase</button>`;
    q('#rcPerdue').addEventListener('click', stepPerdue);
    sh.setFoot([btn('Vérifier', 'btn-primary', async () => {
      const phrase = q('#rcPhrase').value;
      const bad = phraseUnknownWords(phrase);
      const hint = q('#rcHint');
      if (bad.length){
        hint.hidden = false;
        hint.textContent = 'Mot inconnu : « ' + bad[0] + ' » — vérifie l’orthographe.';
        hint.classList.add('warn');
        return;
      }
      try { un = await unlockWithPhrase(meta, phrase); }
      catch (e) {
        hint.hidden = false;
        hint.textContent = 'Ce n’est pas la bonne phrase. Vérifie l’ordre des mots.';
        hint.classList.add('warn');
        return;
      }
      oldPhrase = phrase;
      stepNewPin();
    })]);
  };

  const stepPerdue = () => {
    sh.setTitle('Phrase perdue');
    sh.body.innerHTML =
      `<p class="hint warn">Sans ta phrase, personne ne peut rouvrir les données de cet appareil. Tu peux seulement les effacer et repartir de zéro.</p>
       <p class="hint">Tes pistes restent sur tes autres appareils reliés, et dans tes copies sans mot de passe.</p>`;
    sh.setFoot([
      btn('← Retour', 'btn-ghost', stepPhrase),
      btn('Tout effacer', 'btn-danger', async () => {
        await effacerCetAppareil();
        location.replace(location.pathname);
      }, 'trash')
    ]);
  };


  const stepNewPin = () => {
    sh.setTitle('Nouveau code');
    sh.body.innerHTML = stepsHTML(2, 4) + '<div id="rcPad"></div>';
    sh.setFoot(null);
    newCodePad(q('#rcPad'), code => {
      newPin = code;
      newPhrase = makeVaultPhrase();
      phraseCeremony(sh, newPhrase, doRotate, [3, 4]);
    });
  };

  const doRotate = async () => {
    sh.setTitle('Renouvellement…');
    sh.body.innerHTML = '';
    sh.setFoot(null);
    const rot = await rotateVaultResumable(meta, { phrase: oldPhrase }, newPin, newPhrase);
    meta = rot.meta;
    await saveMeta();
    await vaultReseal(rot.oldKey, rot.key);
    meta = clearPrev(meta);
    await saveMeta();
    un = { key: rot.key, gen: meta.gen };
    await recoverRing(oldPhrase, newPhrase).catch(() => {});
    logJ('Récupération d’urgence : protection et phrase renouvelées');
    backupCeremony(sh, newPhrase, finish,
      'Une nouvelle copie chiffrée, à garder ailleurs. '
      + 'Tes anciennes copies s’ouvrent encore avec l’ancienne phrase.', [4, 4]);
  };

  const finish = () => {
    sh.close(null, true);
    toast('Récupéré ✓ — cet appareil est ton appareil principal.');
    oldPhrase = newPhrase = newPin = '';
    onUnlocked(un);
  };

  stepPhrase();
}

export function isWeakPin(code){
  if (/^(\d)\1+$/.test(code)) return true;
  const asc = '01234567890123456789', desc = '98765432109876543210';
  return asc.includes(code) || desc.includes(code);
}

const stepsHTML = (i, n) =>
  `<div class="pf-steps" role="img" aria-label="Étape ${i} sur ${n}">${
    Array.from({ length: n }, (_, k) => `<span${k < i ? ' class="on"' : ''}></span>`).join('')}</div>`;

function newCodePad(root, onDone){
  let first = '';
  const pad = padUI(root, code => {
    if (!first){
      if (isWeakPin(code)){ pad.shake('Trop facile à deviner.'); return; }
      first = code;
      pad.clear();
      pad.say('Encore une fois, pour confirmer.');
      return;
    }
    if (code !== first){ first = ''; pad.shake('Pas le même code — recommence.'); return; }
    onDone(code);
  });
  return pad;
}
function phraseCeremony(sh, phrase, onOk, etape){
  const q = s => sh.body.querySelector(s);
  const pas = etape ? stepsHTML(etape[0], etape[1]) : '';
  const show = () => {
    sh.setTitle('Ta phrase de secours');
    sh.body.innerHTML =
      pas + `<ol class="phrase-grid">${phrase.split(' ').map(w => `<li>${esc(w)}</li>`).join('')}</ol>
       <p class="hint warn">Écris-la sur papier : sans elle, rien ne se récupère.</p>
       <p class="hint">Personne n’a besoin de ces mots, pas même Opn Contact.</p>`;
    sh.setFoot([btn('Je l’ai écrite', 'btn-primary', verify)]);
  };
  const verify = () => {
    const words = phrase.split(' ');
    const a = Math.floor(Math.random() * 6), b = 6 + Math.floor(Math.random() * 6);
    sh.setTitle('Vérifions');
    sh.body.innerHTML =
      pas + `
       <div class="grid2 grid2-tight">
         <div class="field"><label for="vw1">Mot n°${a + 1}</label>
           <input id="vw1" autocomplete="off" ${clavier('secret')}></div>
         <div class="field"><label for="vw2">Mot n°${b + 1}</label>
           <input id="vw2" autocomplete="off" ${clavier('secret')}></div>
       </div>
       <p class="hint" id="vwHint" hidden></p>`;
    sh.setFoot([
      btn('Revoir la phrase', 'btn-ghost', show),
      btn('Continuer', 'btn-primary', () => {
        const w1 = q('#vw1').value.trim().toLowerCase();
        const w2 = q('#vw2').value.trim().toLowerCase();
        if (w1 !== words[a] || w2 !== words[b]){
          q('#vwHint').hidden = false;
          q('#vwHint').textContent = 'Ce n’est pas ça — reprends ton papier.';
          q('#vwHint').classList.add('warn');
          return;
        }
        onOk();
      })
    ]);
  };
  show();
}
function backupCeremony(sh, phrase, onOk, introTxt, etape){
  sh.setTitle('Ta copie');
  const pas = etape ? stepsHTML(etape[0], etape[1]) : '';
  const quoiHTML =
    `<ul class="rc-lines cp-what">
       <li class="cp-file" hidden></li>
       <li>${ic('briefcase', 'ic-14')} <b>${S.companies.length}</b> piste${S.companies.length > 1 ? 's' : ''}</li>
       ${S.orphans.length ? `<li>${ic('contact', 'ic-14')} <b>${S.orphans.length}</b> contact${S.orphans.length > 1 ? 's' : ''} à rattacher</li>` : ''}
       <li>${ic('user', 'ic-14')} ton profil, tes modèles</li>
       <li>${ic('lock', 'ic-14')} chiffrée par ta phrase de secours</li>
     </ul>`;
  sh.body.innerHTML = pas +
    (introTxt ? `<p class="pd" style="margin:0 0 10px">${introTxt}</p>` : '') + quoiHTML;
  const fname = 'opn-contact-copie-' + todayISO() + '.oc';
  const partage = partagePossible();
  const bDl = btn(partage ? 'Enregistrer la copie' : 'Télécharger la copie', 'btn-primary', async () => {
    const txt = await encryptOC2(fullPayload(S.companies, S.profile, S.orphans, S.tombs), phrase);
    const fait = await enregistrerFichier(txt, fname, 'Copie Opn Contact');
    if (fait === 'renonce') return;
    const li = sh.body.querySelector('.cp-file');
    if (li){
      li.hidden = false;
      li.innerHTML = `${ic('check', 'ic-14')} <b>${esc(fname)}</b>`;
    }
    toast(fait === 'partage' ? 'Copie enregistrée ✓' : 'Copie téléchargée — garde-la aussi ailleurs.');
    bEnd.disabled = false;
    bEnd.classList.add('btn-primary');
    bDl.classList.remove('btn-primary');
  }, 'download');
  const bEnd = btn('Terminer', '', onOk);
  bEnd.disabled = true;
  sh.setFoot([bDl, bEnd]);
}

export function bioAvailable(){
  return !!(window.PublicKeyCredential && navigator.credentials &&
            window.isSecureContext);
}
export const bioEnrolled = () => !!(meta && meta.wraps && meta.wraps.prf);
async function tryBioUnlock(){
  const w = meta.wraps && meta.wraps.prf;
  if (!w || !w.e) return null;
  try {
    const cred = await navigator.credentials.get({ publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      allowCredentials: [{ type: 'public-key', id: b64ToBytes(w.id) }],
      userVerification: 'required',
      extensions: { prf: { eval: { first: b64ToBytes(w.e) } } }
    } });
    const r = cred.getClientExtensionResults();
    const secret = r.prf && r.prf.results && r.prf.results.first;
    if (!secret) return null;
    return await unlockWithPrf(meta, new Uint8Array(secret));
  } catch (e) { return null; }
}
export async function enrollBio(pin){
  const cred = await navigator.credentials.create({ publicKey: {
    rp: { name: 'Opn Contact' },
    user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'opn-contact', displayName: 'Opn Contact' },
    challenge: crypto.getRandomValues(new Uint8Array(32)),
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
    extensions: { prf: {} }
  } });
  const evalIn = crypto.getRandomValues(new Uint8Array(32));
  const got = await navigator.credentials.get({ publicKey: {
    challenge: crypto.getRandomValues(new Uint8Array(32)),
    allowCredentials: [{ type: 'public-key', id: cred.rawId }],
    userVerification: 'required',
    extensions: { prf: { eval: { first: evalIn } } }
  } });
  const r = got.getClientExtensionResults();
  const secret = r.prf && r.prf.results && r.prf.results.first;
  if (!secret) throw new Error('prf');
  meta = await addPrfWrap(meta, { pin }, new Uint8Array(secret), bytesToB64(new Uint8Array(cred.rawId)));
  meta.wraps.prf.e = bytesToB64(evalIn);
  await saveMeta();
}
export async function dropBio(){
  meta = removePrfWrap(meta);
  await saveMeta();
}

export async function initVerrou(){
  const raw = await kvGet(VAULT_KEY);
  if (!raw){ meta = null; return false; }
  try { meta = JSON.parse(raw); } catch (e) { meta = null; return false; }
  const un = await showLock();
  vaultAttach(un.key);
  if (meta.prev){
    try {
      const pk = await prevKeyOf(meta, un.key);
      if (pk){
        await vaultReseal(pk, un.key);
        meta = clearPrev(meta);
        await saveMeta();
        logJ('Rotation du coffre reprise et terminée après interruption');
      }
    } catch (e) {}
  }
  vaultSealAll().catch(() => {});
  startIdleWatch();
  return true;
}
export function lockNow(){
  if (!meta || lockEl) return;
  showLock().then(() => bus.refresh());
}
function startIdleWatch(){
  const touch = () => { lastTouch = Date.now(); };
  ['pointerdown', 'keydown', 'touchstart'].forEach(ev =>
    document.addEventListener(ev, touch, { passive: true, capture: true }));
  clearInterval(idleTimer);
  idleTimer = setInterval(() => {
    if (meta && !lockEl && Date.now() - lastTouch > IDLE_MS()) lockNow();
  }, 20000);
}

function proofPad(sh, onOk){
  const root = sh.body.querySelector('.rq-pad');
  const pad = padUI(root, async code => {
    pad.disable(true);
    try {
      await unlockWithPin(meta, code);
      await clearFails();
      onOk(code);
    } catch (e) {
      await registerFail();
      if (!holdIfGuarded()){ pad.disable(false); pad.shake('Ce n’est pas ça.'); }
    }
  });
  const holdIfGuarded = () => {
    if (!root.isConnected) return true;
    const left = Math.ceil((((meta.guard && meta.guard.until) || 0) - Date.now()) / 1000);
    if (left <= 0) return false;
    pad.clear();
    pad.disable(true);
    pad.say('Réessaie dans ' + (left > 90 ? Math.ceil(left / 60) + ' min' : left + ' s') + '.');
    setTimeout(() => { if (root.isConnected && !holdIfGuarded()){ pad.disable(false); pad.say(''); } }, 1000);
    return true;
  };
  holdIfGuarded();
  sh.ov.addEventListener('keydown', e => pad.key(e));
  return pad;
}
export function requireCode(title){
  if (!meta) return Promise.resolve(true);
  return new Promise(resolve => {
    let okv = false;
    const sh = openSheet({
      title: title || 'Ton code', icon: 'lock', className: 'modal-confirm',
      onClose: () => resolve(okv)
    });
    sh.body.innerHTML = '<div id="rqPad" class="rq-pad"></div>';
    proofPad(sh, () => { okv = true; sh.close(null, true); });
  });
}

export function openProtectFlow(){
  if (meta){ openManageSheet(); return; }
  let pin = '', phrase = '', saved = false;
  const sh = openSheet({
    title: 'Protéger tes données', icon: 'lock', focus: '.x'
  });
  const q = s => sh.body.querySelector(s);

  const stepPin = () => {
    sh.setTitle('Choisis ton code');
    sh.body.innerHTML = stepsHTML(1, 3) + `<div id="lkPad"></div>`;
    sh.setFoot(null);
    newCodePad(q('#lkPad'), code => {
      pin = code;
      phrase = phrase || makeVaultPhrase();
      phraseCeremony(sh, phrase, () => backupCeremony(sh, phrase, finish, null, [3, 3]), [2, 3]);
    });
  };

  const finish = async () => {
    const made = await createVault(pin, phrase);
    meta = made.meta;
    await saveMeta();
    vaultAttach(made.key);
    await vaultSealAll();
    await ensureRing(phrase).catch(() => {});
    startIdleWatch();
    saved = true;
    logJ('Données protégées (verrouillage activé)');
    sh.close(null, true);
    bus.refresh();
    toast('Protégé ✓');
    pin = phrase = '';
  };

  stepPin();
}

function askCurrentPin(title, then, renonce){
  let prouve = false;
  const s2 = openSheet({ title, icon: 'lock', className: 'modal-confirm',
    onClose: () => { if (!prouve && renonce) renonce(); } });
  s2.body.innerHTML = '<div id="cpPad" class="rq-pad"></div>';
  proofPad(s2, code => { prouve = true; s2.close(null, true); then(code); });
}
export const changerPhrase = () => askCurrentPin('Ton code, pour refaire la phrase', async pin => {
  const s2 = openSheet({ title: 'Nouvelle phrase de secours', icon: 'lock' });
  const neuve = makeVaultPhrase();
  phraseCeremony(s2, neuve, async () => {
    s2.setTitle('Renouvellement…');
    s2.body.innerHTML = '';
    s2.setFoot(null);
    const rot = await rotateVaultResumable(meta, { pin }, pin, neuve);
    meta = rot.meta;
    await saveMeta();
    await vaultReseal(rot.oldKey, rot.key);
    meta = clearPrev(meta);
    await saveMeta();
    await rekeyRing(neuve).catch(() => {});
    logJ('Phrase de secours renouvelée');
    backupCeremony(s2, neuve, () => {
      s2.close(null, true);
      toast('Nouvelle phrase enregistrée ✓');
    }, 'Une copie neuve, chiffrée par cette phrase. Tes anciennes copies s’ouvrent encore avec l’ancienne.', [3, 3]);
  }, [2, 3]);
});

export function openManageSheet(){
  const sh = openSheet({ title: 'Verrouillage', icon: 'lock' });
  const render = () => {
    sh.body.innerHTML =
      `<div class="pick-list">
         <button class="pick" id="vgLock"><b>Verrouiller maintenant</b></button>
         <button class="pick" id="vgPin"><b>Changer mon code</b></button>
         <button class="pick" id="vgPhrase"><b>Changer ma phrase</b></button>
         ${bioAvailable() ? `<button class="pick" id="vgBio"><b>Empreinte ou visage</b><span>${bioEnrolled() ? 'activée' : 'non'}</span></button>` : ''}
       </div>
       <div class="pick-sortie">
         <button class="btn btn-sm btn-danger" id="vgOff">${ic('lock', 'ic-14')} Ne plus protéger</button>
       </div>`;
    const q = s => sh.body.querySelector(s);
    q('#vgLock').addEventListener('click', () => { sh.close(); lockNow(); });
    q('#vgPin').addEventListener('click', changePin);
    q('#vgPhrase').addEventListener('click', changerPhrase);
    q('#vgBio')?.addEventListener('click', async () => {
      if (bioEnrolled()){ await dropBio(); render(); return; }
      askCurrentPin('Ton code actuel', async pin => {
        try { await enrollBio(pin); }
        catch (e) { toast('Pas disponible ici — le code suffit.'); }
        render();
      });
    });
    q('#vgOff').addEventListener('click', async () => {
      const sure = await confirmSheet({ title: 'Ne plus protéger ?', danger: true, okLabel: 'Ne plus protéger', icon: 'lock',
        msg: 'Tes données redeviennent lisibles sur cet appareil, et les connexions qui exigent la protection seront retirées.' });
      if (!sure) return;
      askCurrentPin('Ton code, pour confirmer', async () => {
        await vaultOpenAll();
        await kvDel(VAULT_KEY);
        vaultDetach();
        meta = null;
        logJ('Verrouillage retiré');
        sh.close(null, true);
        bus.refresh();
      });
    });
  };
  const changePin = () => askCurrentPin('Ton code actuel', cur => {
    const s2 = openSheet({ title: 'Nouveau code', icon: 'lock', className: 'modal-confirm' });
    s2.body.innerHTML = '<div id="npPad"></div>';
    newCodePad(s2.body.querySelector('#npPad'), async code => {
      meta = await setPin(meta, { pin: cur }, code);
      await saveMeta();
      logJ('Code du verrouillage changé');
      s2.close(null, true);
      toast('Nouveau code enregistré ✓');
    });
  });
  render();
}

export function verrouLabel(){
  return meta ? 'protégé' : 'non protégé';
}

document.addEventListener('oc:ringlock', () => lockNow());
