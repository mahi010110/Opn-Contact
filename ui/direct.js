import { esc } from '../engine/utils.js';
import { linkWrap, linkParse } from '../engine/exchange.js';
import { RELAYS_KEY, TURN_KEY, kvGet, kvSet } from '../engine/storage.js';
import { parseTurn, turnText } from '../engine/transport.js';
import { openSheet, confirmSheet, toast, btn, ic, clavier } from './dom.js';
import { makeQrSvg, startScan } from './qr.js';
import { getSync, startSync, breakLink, keepMyProfile, makePhrase, deviceSelf, loadDevices,
         removeDevice, DEVICES_MAX, getRing, anneauLu, amMain, ringDo, ringMakeMain,
         ringRenommer, renommerSoi, nomDe } from './synclive.js';
import { deviceIn, nomAppareil } from '../engine/ring.js';
import { requireCode } from './verrou.js';

const relayList = async () => {
  try {
    const urls = JSON.parse(await kvGet(RELAYS_KEY) || '[]');
    return Array.isArray(urls) ? urls.filter(x => typeof x === 'string').slice(0, 8) : [];
  } catch (e) { return []; }
};
const turnList = async () => {
  try {
    const t = JSON.parse(await kvGet(TURN_KEY) || '[]');
    return Array.isArray(t) ? t : [];
  } catch (e) { return []; }
};
const relaySettingsHTML = (urls, turn, extra) =>
  `<details class="srt-adv sy-relays" style="margin-top:14px">
     <summary>${ic('settings-2', 'ic-14')} ${extra ? 'Réglages du lien' : 'Connexion avancée'}</summary>
     ${extra || ''}
     ${extra ? '<div class="lbl-row" style="margin-top:14px"><label>Connexion</label></div>' : ''}
     <p class="hint">Seulement si ton réseau bloque la liaison — sinon, laisse vide.</p>
     <div class="field"><label for="syRelays">Relais personnalisés</label>
       <textarea id="syRelays" class="ta-s" spellcheck="false" autocapitalize="off"
         placeholder="wss://relais.exemple.org">${esc(urls.join('\n'))}</textarea></div>
     <div class="field"><label for="syTurn">Serveur TURN — si la liaison directe échoue</label>
       <textarea id="syTurn" class="ta-s" spellcheck="false" autocapitalize="off"
         placeholder="turns:relais.exemple.org:443 utilisateur motdepasse">${esc(turnText(turn))}</textarea></div>
     <div class="pc-actions"><button class="btn btn-sm btn-primary" id="sySaveRelays">Enregistrer</button>
       <button class="btn btn-sm" id="syPublicRelays"${urls.length || (turn && turn.length) ? '' : ' hidden'}>Réinitialiser</button></div>
   </details>`;
function parseRelays(raw){
  const values = String(raw || '').split(/[\n,]+/).map(x => x.trim()).filter(Boolean);
  if (values.length > 8) throw new Error('huit');
  const out = [];
  for (const value of values){
    let u;
    try { u = new URL(value); } catch (e) { throw new Error('adresse'); }
    if (u.protocol !== 'wss:' || !u.hostname || u.username || u.password) throw new Error('adresse');
    if (!out.includes(u.href)) out.push(u.href);
  }
  return out;
}
function wireRelays(q, phrase, rerender){
  const save = async (urls, turn) => {
    await kvSet(RELAYS_KEY, JSON.stringify(urls));
    await kvSet(TURN_KEY, JSON.stringify(turn));
    if (phrase) await startSync(phrase, true);
    toast(urls.length || turn.length
      ? 'Réglages enregistrés — la liaison redémarre.'
      : 'Réglage d’origine rétabli.');
    rerender();
  };
  q('#sySaveRelays')?.addEventListener('click', async () => {
    let urls;
    try { urls = parseRelays(q('#syRelays').value); }
    catch (e) { toast(e.message === 'huit' ? 'Huit relais maximum.' : 'Adresse attendue : wss://…'); return; }
    let turn;
    try { turn = parseTurn(q('#syTurn').value); }
    catch (e) { toast(e.message === 'quatre' ? 'Quatre serveurs TURN maximum.' : 'TURN attendu : turns:hôte:port utilisateur motdepasse'); return; }
    await save(urls, turn);
  });
  q('#syPublicRelays')?.addEventListener('click', () => save([], []));
}
const agoLabel = t => {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 2) return 'à l’instant';
  if (m < 60) return 'il y a ' + m + ' min';
  const h = Math.round(m / 60);
  if (h < 24) return 'il y a ' + h + ' h';
  return 'il y a ' + Math.round(h / 24) + ' j';
};

function openDeviceSheet(d, onDone, { principal = false, soi = false } = {}){
  const sh = openSheet({ title: nomDe(d.id, d.name), icon: 'switch' });
  const avance = principal && !soi;
  sh.body.innerHTML =
    `<p class="hint" style="margin:0 0 10px">${soi ? 'Cet appareil.' : 'Vu ' + agoLabel(d.seen || 0) + '.'}</p>
     ${principal || (soi && !getRing()) ? `<button class="btn btn-sm" id="dvRename">${ic('pencil', 'ic-14')} Renommer</button>` : ''}
     ${soi ? '' : `<div class="pick-sortie">
       <button class="btn btn-sm btn-danger" id="dvRemove">${ic('trash', 'ic-14')} ${principal ? 'Retirer de mes appareils' : 'Retirer de la liste'}</button>
     </div>`}
     ${avance ? `<details class="srt-adv" style="margin-top:10px">
       <summary>Sécurité avancée</summary>
       <div class="pick-list">
         <button class="pick" id="dvLock"><b>Verrouiller cet appareil</b></button>
         <button class="pick" id="dvMain"><b>En faire l’appareil principal</b></button>
         <button class="pick" id="dvBan"><b>Retirer et changer les clés</b></button>
       </div>
       <div class="pick-list pick-sortie">
         <button class="pick pick-danger" id="dvWipe"><b>${ic('trash', 'ic-14')} Effacer ses données</b></button>
       </div>
     </details>` : ''}`;
  const q = s => sh.body.querySelector(s);
  q('#dvRename')?.addEventListener('click', () => openRenommer(d, () => { sh.close(null, true); onDone(); }));
  const doCmd = async (cmd, confirmOpts, doneMsg) => {
    if (confirmOpts && !await confirmSheet(confirmOpts)) return;
    if (!await requireCode('Ton code, pour confirmer')) return;
    if (cmd === 'main') await ringMakeMain(d.id);
    else await ringDo(cmd, d.id);
    sh.close(null, true);
    toast(doneMsg);
    onDone();
  };
  const nom = esc(nomDe(d.id, d.name));
  q('#dvRemove')?.addEventListener('click', async () => {
    if (principal) return doCmd('remove', { title: 'Retirer cet appareil ?', danger: true, okLabel: 'Retirer', icon: 'trash',
      msg: `<b>${nom}</b> sort de tes appareils et ne se synchronisera plus. Rien n’y est effacé.` },
      'Retiré — il l’apprendra à sa prochaine connexion.');
    const ok = await confirmSheet({
      title: 'Retirer cet appareil ?', danger: true, okLabel: 'Retirer', icon: 'trash',
      msg: `<b>${nom}</b> sort de la liste. Il connaît encore la phrase — pour l’écarter vraiment, change aussi la phrase de liaison.`
    });
    if (!ok) return;
    if (!await requireCode('Ton code, pour retirer')) return;
    await removeDevice(d.id);
    sh.close(null, true);
    onDone();
  });
  if (!avance) return;
  q('#dvLock').addEventListener('click', () =>
    doCmd('lock', null, 'Il se verrouillera dès qu’il se reconnectera.'));
  q('#dvMain').addEventListener('click', () =>
    doCmd('main', { title: 'Transférer le rôle ?', okLabel: 'Transférer', icon: 'switch',
      msg: `<b>${nom}</b> devient ton appareil principal. Celui-ci redevient un appareil ordinaire.` },
      'Rôle transféré ✓'));
  q('#dvBan').addEventListener('click', () =>
    doCmd('ban', { title: 'Retirer et changer les clés ?', danger: true, okLabel: 'Retirer', icon: 'trash',
      msg: `<b>${nom}</b> est écarté et les clés du groupe changent. Il connaît encore la phrase de liaison — <b>change-la aussi</b> pour l’écarter vraiment.` },
      'Écarté. Pense à changer la phrase de liaison.'));
  q('#dvWipe').addEventListener('click', () =>
    doCmd('wipe', { title: 'Effacer ses données ?', danger: true, okLabel: 'Effacer', icon: 'square-alert',
      msg: `<b>${nom}</b> effacera ses données Opn Contact à sa prochaine connexion. Si quelqu’un l’en empêche, change aussi les clés et la phrase.` },
      'Demandé — il effacera à sa prochaine connexion.'));
}

function openRenommer(d, onDone){
  const sh = openSheet({ title: 'Renommer', icon: 'pencil', focus: '#dvNom' });
  sh.body.innerHTML =
    `<div class="field"><label for="dvNom">Nom de l’appareil</label>
       <input id="dvNom" maxlength="40" autocomplete="off" ${clavier('nom')} aria-describedby="dvNomErr"
         value="${esc(nomDe(d.id, d.name))}">
       <p class="hint warn" id="dvNomErr" hidden>Donne-lui un nom.</p></div>`;
  const champ = sh.body.querySelector('#dvNom');
  requestAnimationFrame(() => champ.select());
  const go = async () => {
    if (!nomAppareil(champ.value)){
      champ.setAttribute('aria-invalid', 'true');
      sh.body.querySelector('#dvNomErr').hidden = false;
      champ.focus();
      return;
    }
    if (getRing()) await ringRenommer(d.id, champ.value);
    else await renommerSoi(champ.value);
    sh.close(null, true);
    onDone();
  };
  champ.addEventListener('input', () => {
    if (!nomAppareil(champ.value)) return;
    champ.removeAttribute('aria-invalid');
    sh.body.querySelector('#dvNomErr').hidden = true;
  });
  champ.addEventListener('keydown', e => { if (e.key === 'Enter'){ e.preventDefault(); go(); } });
  sh.setFoot([btn('Enregistrer', 'btn-primary', go)]);
}

export function openAppareils(){
  let onSync = null;
  const stopCam = () => { if (stopCam.fn){ stopCam.fn(); stopCam.fn = null; } };
  stopCam.fn = null;
  const sh = openSheet({
    title: 'Mes appareils', icon: 'switch', clearToast: true,
    onClose: () => { stopCam(); if (onSync){ document.removeEventListener('oc:sync', onSync); onSync = null; } }
  });
  const q = s => sh.body.querySelector(s);

  const statusHTML = () => {
    const sy = getSync();
    const reessayer = ` <button class="btn btn-sm" id="syRetry">Réessayer</button>`;
    if (sy.state === 'on')
      return `${ic('radio', 'ic-14')} <b>${sy.peers}</b> appareil${sy.peers > 1 ? 's' : ''} relié${sy.peers > 1 ? 's' : ''} — à jour`;
    if (sy.state === 'link')
      return `${ic('radio', 'ic-14')} <b>${sy.peers}</b> appareil${sy.peers > 1 ? 's' : ''} relié${sy.peers > 1 ? 's' : ''} — premier échange…`;
    if (sy.state === 'wait')
      return `${ic('clock', 'ic-14')} En attente de ton autre appareil`;
    if (sy.state === 'norelay' && sy.relays && sy.relays.refus)
      return `${ic('square-alert', 'ic-14')} Pas de connexion — les relais refusent la liaison${reessayer}`;
    if (sy.state === 'norelay' || sy.state === 'err')
      return `${ic('square-alert', 'ic-14')} Pas de connexion — ton réseau la bloque ?${reessayer}`;
    if (sy.state === 'rtcfail' && sy.cause === 'motdepasse')
      return `${ic('square-alert', 'ic-14')} Ce n’est pas la même phrase des deux côtés — refais la liaison`;
    if (sy.state === 'rtcfail' && sy.cause === 'turnmuet')
      return `${ic('square-alert', 'ic-14')} Ton serveur TURN ne répond pas — vérifie-le dans Connexion avancée`;
    if (sy.state === 'rtcfail')
      return `${ic('square-alert', 'ic-14')} Ton autre appareil est là, mais rien ne passe — essaie Connexion avancée`;
    return `${ic('clock', 'ic-14')} Connexion…`;
  };

  const roleOf = id => {
    const r = getRing();
    const d = r && deviceIn(r, id);
    return d ? (r.main === id ? 'main' : d.role) : '';
  };
  const roleTag = id => {
    const role = roleOf(id);
    if (role === 'main') return ' <span class="tag-main">principal</span>';
    return '';
  };

  async function renderLinked(){
    const sy = getSync();
    const self = await deviceSelf();
    const devs = await loadDevices();
    const st = sy.lastStats;
    const anneau = await anneauLu();
    const iAmMain = await amMain();
    const soiOuvert = (iAmMain && !!roleOf(self.id)) || !anneau;
    const relays = await relayList();
    const turn = await turnList();
    sh.setTitle('Mes appareils');
    sh.body.innerHTML =
      `<div class="sy-phrase"><span>${esc(sy.phrase)}</span></div>
       <div class="sy-link">
           <div class="qr-wrap qr-mini" id="syQr" role="img" aria-label="QR de la phrase de liaison"></div>
           <button class="btn btn-sm" id="syCopy">${ic('copy', 'ic-14')} Copier la phrase</button>
         </div>
       <div class="sy-status" id="syStatus">${statusHTML()}</div>
       <div class="sy-log">${st ? `
         <ul class="rc-lines">
           ${st.addedC ? `<li>${ic('plus', 'ic-14')} <b>${st.addedC}</b> reçue${st.addedC > 1 ? 's' : ''}</li>` : ''}
           ${st.updatedC ? `<li>${ic('pencil', 'ic-14')} <b>${st.updatedC}</b> mise${st.updatedC > 1 ? 's' : ''} à jour</li>` : ''}
           ${st.removedC ? `<li>${ic('trash', 'ic-14')} <b>${st.removedC}</b> supprimée${st.removedC > 1 ? 's' : ''}</li>` : ''}
           ${st.addedO ? `<li>${ic('contact', 'ic-14')} <b>${st.addedO}</b> contact${st.addedO > 1 ? 's' : ''} à rattacher</li>` : ''}
           ${st.profile === 'remote' ? `<li>${ic('user', 'ic-14')} profil : la version la plus récente a été prise
              ${sy.prevProfile ? '<button class="btn btn-sm" id="syKeepProf">Garder plutôt la mienne</button>' : ''}</li>` : ''}
         </ul>` : ''}</div>
       <div class="sy-devs">
         ${devs.length ? '<div class="lbl-row" style="margin-bottom:6px"><label>Appareils reliés</label></div>' : ''}
         ${soiOuvert
           ? `<button class="dev-row dev-open" data-soi="1"><b>${esc(nomDe(self.id, self.name))}</b>${roleTag(self.id)}
                <span class="dev-sub">cet appareil</span>${ic('chevron-right', 'ic-14')}</button>`
           : `<div class="dev-row"><b>${esc(nomDe(self.id, self.name))}</b>${roleTag(self.id)}<span class="dev-sub">cet appareil</span></div>`}
         ${devs.map(d =>
           `<button class="dev-row dev-open" data-dev="${esc(d.id)}"><b>${esc(nomDe(d.id, d.name))}</b>${roleTag(d.id)}
              <span class="dev-sub">${agoLabel(d.seen || 0)}</span>${ic('chevron-right', 'ic-14')}</button>`).join('')}
         ${1 + devs.length > DEVICES_MAX
           ? `<p class="hint warn" style="margin-top:6px">Plus de ${DEVICES_MAX} appareils — change la phrase pour écarter les inconnus.</p>`
           : ''}
       </div>
       ${relaySettingsHTML(relays, turn,
         `<div class="lk-set">
            <button class="btn btn-sm" id="syNewPhrase">Changer la phrase</button>
            <div class="pick-sortie">
              <button class="btn btn-sm btn-danger" id="syBreak">${ic('logout', 'ic-14')} Rompre le lien</button>
            </div>
          </div>`)}`;

    q('#syRetry')?.addEventListener('click', () => startSync(sy.phrase, true));
    q('#syKeepProf')?.addEventListener('click', keepMyProfile);
    q('#syNewPhrase')?.addEventListener('click', async () => {
      if (await requireCode('Ton code, pour changer la phrase')) renderStart(true);
    });
    sh.body.querySelectorAll('[data-dev]').forEach(b =>
      b.addEventListener('click', () => {
        const d = devs.find(x => x.id === b.dataset.dev);
        if (d) openDeviceSheet(d, render, { principal: iAmMain && !!roleOf(d.id) });
      }));
    q('[data-soi]')?.addEventListener('click', () =>
      openDeviceSheet(self, render, { principal: iAmMain && !!roleOf(self.id), soi: true }));
    wireRelays(q, sy.phrase, render);
    makeQrSvg(linkWrap(sy.phrase))
      .then(svg => { const n = q('#syQr'); if (n) n.innerHTML = svg; })
      .catch(() => { const n = q('#syQr'); if (n) n.remove(); });
    q('#syCopy')?.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(sy.phrase); toast('Phrase copiée.'); }
      catch (e) { toast('Copie impossible ici — tape-la à la main.'); }
    });
    q('#syBreak')?.addEventListener('click', async () => {
      const ok = await confirmSheet({
        title: 'Rompre le lien ?', danger: true, okLabel: 'Rompre', icon: 'switch',
        msg: 'Cet appareil ne se synchronisera plus. Rien n’est effacé — tes pistes restent ici, les autres appareils gardent les leurs.'
      });
      if (!ok) return;
      if (!await requireCode('Ton code, pour rompre le lien')) return;
      await breakLink();
      render();
    });
    sh.setFoot(null);
  }

  async function renderStart(changing){
    const relays = await relayList();
    const turn = await turnList();
    sh.setTitle('Mes appareils');
    sh.body.innerHTML =
      `${changing
         ? '<p class="hint" style="margin:0 0 12px">Nouvelle phrase = nouveau lien — à retaper sur les autres appareils.</p>'
         : ''}
       <div class="pick-list">
         <button class="pick" id="syNew"><b>${ic('plus', 'ic-14')} Relier un autre appareil</b></button>
         <button class="pick" id="syJoin"><b>${ic('switch', 'ic-14')} Relier cet appareil</b></button>
       </div>
       ${relaySettingsHTML(relays, turn)}`;
    sh.setFoot(changing ? [btn('← Retour', 'btn-ghost', render)] : null);
    wireRelays(q, '', render);
    q('#syNew').addEventListener('click', () => { startSync(makePhrase()); render(); });
    q('#syJoin').addEventListener('click', () => {
      sh.body.innerHTML =
        `<div class="scan-box" id="syScanBox" hidden><video id="syVideo" playsinline muted></video><div class="scan-mark"></div></div>
         <button class="btn btn-sm" id="syScan">${ic('grid-3x3', 'ic-14')} Scanner le QR</button>
         <p class="hint" id="syScanHint" hidden></p>
         <div class="field" style="margin-top:12px"><label for="syPhrase">Ou tape la phrase</label>
           <input id="syPhrase" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="ex : k7m3p-9xq2f"></div>`;
      const go = v => {
        const p = String(v ?? q('#syPhrase').value).trim().toLowerCase();
        if (!p) return;
        stopCam();
        startSync(p);
        render();
      };
      q('#syScan').addEventListener('click', async () => {
        q('#syScanBox').hidden = false;
        q('#syScan').hidden = true;
        try {
          stopCam();
          stopCam.fn = await startScan(q('#syVideo'), raw => {
            const p = linkParse(raw);
            if (!p){
              const h = q('#syScanHint');
              if (h){ h.hidden = false; h.textContent = 'Ce QR n’est pas une phrase de liaison.'; h.classList.add('warn'); }
              return true;
            }
            go(p);
            return false;
          });
        } catch (e) {
          q('#syScanBox').hidden = true;
          const h = q('#syScanHint');
          if (h){ h.hidden = false; h.textContent = e.message === 'camera-refusee'
            ? 'La caméra est bloquée. Autorise-la dans les réglages du navigateur, ou tape la phrase.'
            : 'Pas de caméra ici. Tape la phrase affichée sur l’autre appareil.'; }
          q('#syPhrase').focus();
        }
      });
      q('#syPhrase').addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
      sh.setFoot([btn('← Retour', 'btn-ghost', () => { stopCam(); renderStart(changing); }),
                  btn('Relier', 'btn-primary', () => go())]);
    });
  }

  function render(){
    if (getSync().phrase) renderLinked();
    else renderStart(false);
  }
  onSync = () => {
    if (sh.body.querySelector('#syPhrase')) return;
    if (sh.body.querySelector('.sy-relays[open]')){
      const el = sh.body.querySelector('#syStatus');
      if (el){
        el.innerHTML = statusHTML();
        el.querySelector('#syRetry')?.addEventListener('click', () => startSync(getSync().phrase, true));
      }
      return;
    }
    render();
  };
  document.addEventListener('oc:sync', onSync);
  render();
}
