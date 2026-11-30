import { esc, todayISO } from '../engine/utils.js';
import { STATUSES } from '../engine/model.js';
import { sharePayload, encodeOCQ, splitOCQ, makeRdvCode, rdvNorm, rdvWrap } from '../engine/exchange.js';
import { filterCompanies } from '../engine/filter.js';
import { encryptOC2 } from '../engine/crypto.js';
import { S, isClosed, logJ } from './state.js';
import { openSheet, toast, btn, ic, softReorder, lockRowHTML, bindLockRow, collerEnHaut } from './dom.js';
import { sortState, sortArgs } from './sort.js';
import { filterState, filterArgs, barreListeHTML, bindBarreListe, majTout,
         direCombien, rienTrouveHTML } from './affiner.js';
import { openRoom, leaveRoom, watchLiaison, ouvrirPortage } from './synclive.js';
import { SANS_PAIR_DONNEUR_MS, PORTAGE_SILENCE_MS, PORTAGE_RELANCE_MS, PORTAGE_PAS_MS } from '../engine/transport.js';
import { decouper } from '../engine/portage.js';
import { makeQrSvg } from './qr.js';
import { whoCandidates, whoLineHTML, whoInline, openWhoPicker } from './qui.js';

const moiQui = () => String((S.profile && S.profile.name) || '').trim().split(/\s+/)[0] || '';

const QR_HARD_MAX = 1800;

export function openDonner(){
  const alive = () => S.companies.filter(c => !isClosed(c) && !c.demo);
  if (!alive().length){
    toast(S.companies.some(c => c.demo && !isClosed(c))
      ? 'Les pistes d’exemple ne se donnent pas — ajoute la tienne.'
      : 'Rien à donner pour l’instant — ajoute d’abord une piste.');
    return;
  }
  const unsel = new Set();
  const st = sortState('recent');
  const ft = filterState();
  let qs = '';
  const chosen = () => alive().filter(c => !unsel.has(c.id));
  const keepMap = new Map();
  const keepOf = c => {
    if (!keepMap.has(c.id)) keepMap.set(c.id, new Set(whoCandidates(c, 'donner').map(t => t.id)));
    return keepMap.get(c.id);
  };
  const keepFn = c => { const s = keepMap.get(c.id); return s ? [...s] : null; };
  const cutCount = () => chosen().reduce((n, c) => {
    const s = keepMap.get(c.id);
    return n + (s ? whoCandidates(c, 'donner').length - s.size : 0);
  }, 0);
  let room = null;
  let rdvWatch = null;
  let portage = null;
  let gen = 0;
  let leaving = Promise.resolve();
  const leaveRdv = () => {
    if (rdvWatch){ rdvWatch.stop(); rdvWatch = null; }
    if (portage){ portage.fermer(); portage = null; }
    const old = room;
    room = null;
    leaving = leaving.then(() => leaveRoom(old));
    return leaving;
  };
  const enter = () => { gen++; leaveRdv(); return gen; };
  const titre = 'Donner';
  const sh = openSheet({ title: titre, icon: 'share', className: 'modal-donner', onClose: () => { gen++; leaveRdv(); } });
  const q = s => sh.body.querySelector(s);

  const stepHow = () => {
    enter();
    sh.setTitle(titre);
    const wide = matchMedia('(min-width:901px)').matches;
    const bQR = btn('QR', wide ? '' : 'btn-primary', stepQR, 'grid-3x3');
    const bFile = btn('Fichier', wide ? 'btn-primary' : '', stepFile, 'file');
    const bText = btn('Texte', '', donnerTexte, 'clipboard');
    bQR.id = 'dnQR'; bFile.id = 'dnFile'; bText.id = 'dnText';
    const sCut = document.createElement('span');
    sCut.className = 'dn-cut';
    sCut.hidden = true;
    sh.setFoot(wide ? [sCut, bFile, bText, bQR] : [sCut, bQR, bFile, bText]);
    sh.body.innerHTML = barreListeHTML({ q: qs, ft, st, tout: !unsel.size,
      n: chosen().length, total: alive().length }) + '<div id="dnItems"></div>';

    const syncCount = () => {
      const k = chosen().length;
      const t = alive().length;
      const cut = cutCount();
      majTout(sh.body, { tout: !unsel.size, n: k, total: t });
      const bouts = [];
      if (k !== t) bouts.push(`${k} / ${t} piste${t > 1 ? 's' : ''}`);
      if (cut) bouts.push(cut + ' personne' + (cut > 1 ? 's' : '') + ' écartée' + (cut > 1 ? 's' : ''));
      sCut.hidden = !bouts.length;
      sCut.textContent = bouts.join(' · ');
      for (const b of [bQR, bFile, bText]) b.disabled = !k;
    };
    const listed = () => filterCompanies(alive(), { q: qs, ...filterArgs(ft), ...sortArgs(st) });
    const renderItems = () => {
      const box = q('#dnItems');
      if (!box) return;
      const list = listed();
      box.innerHTML = !list.length ? rienTrouveHTML() :
        `<div class="pick-list pk-inverse">
           ${list.map(c =>
             `<div class="pk-duo${unsel.has(c.id) ? ' pk-out' : ''}">
                <button class="pick pk${unsel.has(c.id) ? '' : ' on'}" data-id="${c.id}" aria-pressed="${!unsel.has(c.id)}">
                  ${ic('checkbox', 'ic-20 ic-off')}${ic('checkbox-on', 'ic-20 ic-on')}
                  <div class="pk-m"><b>${esc(c.name)}</b>
                    <span class="pk-s">${STATUSES[c.status].label}${c.city ? ' · ' + esc(c.city) : ''}${
                      whoInline(c, keepOf(c), 'donner') && ' · ' + whoInline(c, keepOf(c), 'donner')
                      || ''}</span></div>
                </button>
                ${whoLineHTML(c, keepOf(c), 'donner')}
              </div>`).join('')}
         </div>`;
      box.querySelectorAll('.pk').forEach(b =>
        b.addEventListener('click', () => {
          const id = b.dataset.id;
          unsel.has(id) ? unsel.delete(id) : unsel.add(id);
          b.classList.toggle('on', !unsel.has(id));
          b.parentElement.classList.toggle('pk-out', unsel.has(id));
          b.setAttribute('aria-pressed', !unsel.has(id));
          syncCount();
        }));
      box.querySelectorAll('[data-who]').forEach(b =>
        b.addEventListener('click', () => {
          const c = alive().find(x => x.id === b.dataset.who);
          if (c) openWhoPicker(c, keepOf(c), { verbe: 'donner', onChange: renderItems });
        }));
      syncCount();
      direCombien(list.length, qs);
    };
    const glisser = () => { const play = softReorder('.modal-b .pk'); renderItems(); play(); };
    bindBarreListe(sh.body, {
      ft, st, pool: alive,
      onQ: v => { qs = v; glisser(); },
      onTout: () => {
        const rienDecoche = unsel.size === 0;
        unsel.clear();
        if (rienDecoche) alive().forEach(c => unsel.add(c.id));
        renderItems();
      },
      onAffine: glisser
    });
    collerEnHaut(sh.body.querySelector('.stick-guet'), sh.body.querySelector('.listbar'));
    renderItems();
  };

  const stepQR = async () => {
    const my = enter();
    const n = chosen().length;
    const ids = chosen().map(c => c.id);
    let compact = null;
    try { compact = await encodeOCQ(chosen(), keepFn, moiQui()); } catch (e) {}
    if (my !== gen) return;
    if (compact && compact.length <= QR_HARD_MAX){ stepQRData(compact, n, ids); return; }
    if (navigator.onLine){ stepQRRdv(compact, n, ids); return; }
    if (compact){ stepQRData(compact, n, ids); return; }
    toast('Le QR n’est pas disponible sur ce navigateur — passe par le fichier.');
    stepFile();
  };

  const stepQRData = async (compact, n, ids) => {
    const my = enter();
    const parts = compact.length > QR_HARD_MAX ? splitOCQ(compact) : [compact];
    let svgs;
    try {
      svgs = await Promise.all(parts.map(makeQrSvg));
    } catch (e) {
      if (my !== gen) return;
      toast('Le QR n’est pas disponible ici — passe par le fichier.');
      stepFile();
      return;
    }
    if (my !== gen) return;
    sh.setTitle('QR');
    sh.body.innerHTML =
      `<div class="qr-wrap" role="img" aria-label="QR à faire scanner">${svgs[0]}</div>
       <p class="qr-prog dn-n" id="dnN">${n} piste${n > 1 ? 's' : ''}</p>
       ${svgs.length > 1 ? `<div class="qr-prog" id="dnQrProg">partie 1/${svgs.length} — laisse défiler</div>` : ''}
`;
    if (svgs.length > 1){
      let i = 0;
      const t = setInterval(() => {
        const wrap = q('.qr-wrap'), prog = q('#dnQrProg');
        if (!wrap || !document.body.contains(wrap)){ clearInterval(t); return; }
        i = (i + 1) % svgs.length;
        wrap.innerHTML = svgs[i];
        prog.textContent = `partie ${i + 1}/${svgs.length} — laisse défiler`;
      }, 900);
    }
    logJ('Donné (QR) : ' + n + ' piste(s)', null, ids);
    sh.setFoot([btn('← Retour', 'btn-ghost', stepHow), btn('Fichier plutôt', '', stepFile)]);
  };

  const stepQRRdv = async (compact, n, ids) => {
    const my = enter();
    await leaving;
    if (my !== gen) return;
    const fallback = auto => {
      if (auto) toast(compact ? 'Liaison impossible — QR hors ligne.'
        : 'Liaison impossible — passe par le fichier.');
      if (compact) stepQRData(compact, n, ids); else stepFile();
    };
    sh.setTitle('QR');
    sh.body.innerHTML = `<div class="qr-prog">${ic('clock', 'ic-14')} Connexion…</div>`;
    sh.setFoot([btn('← Retour', 'btn-ghost', stepHow)]);
    const code = makeRdvCode();
    let r, svg;
    let sent = 0;
    const servis = new Set();
    let demandeVue = 0;
    let echecDepuis = 0;
    const depuis = Date.now();
    const w = watchLiaison(() => sent, (stage, cause) => {
      if (my !== gen || sent) return;
      const el = q('#dnRdvSt');
      if (!el) return;
      const portageVif = demandeVue && Date.now() - demandeVue < PORTAGE_SILENCE_MS;
      if (stage === 'wait' && !portageVif && Date.now() - depuis > SANS_PAIR_DONNEUR_MS){
        w.stop();
        fallback(true);
        return;
      }
      if (stage === 'norelay'){
        w.stop();
        fallback(true);
        return;
      }
      if (stage === 'rtcfail' && cause !== 'motdepasse'){
        if (!echecDepuis) echecDepuis = Date.now();
        if (!portageVif && Date.now() - echecDepuis > PORTAGE_SILENCE_MS){
          w.stop();
          fallback(true);
          return;
        }
      }
      if (portageVif){
        el.innerHTML = `${ic('radio', 'ic-14')} Relié — envoi…`;
        return;
      }
      if (stage === 'rtcfail' && cause === 'motdepasse')
        el.innerHTML = `${ic('square-alert', 'ic-14')} Ce n’est pas le même code`;
      else if (stage === 'wait' || stage === 'rtcfail')
        el.innerHTML = `${ic('clock', 'ic-14')} En attente…`;
      else
        el.innerHTML = `${ic('clock', 'ic-14')} Connexion…`;
    });
    try {
      [r, svg] = await Promise.all([openRoom('give', rdvNorm(code), { onJoinError: e => w.fail(e) }),
        makeQrSvg(rdvWrap(code))]);
    } catch (e) {
      w.stop();
      if (my === gen) fallback(true);
      return;
    }
    if (my !== gen){ w.stop(); await leaveRoom(r); return; }
    room = r;
    rdvWatch = w;
    sh.body.innerHTML =
      `<div class="qr-wrap" role="img" aria-label="QR de rendez-vous">${svg}</div>
       <div class="sy-phrase"><span>${esc(code)}</span></div>
       <div class="qr-prog" id="dnRdvSt">${ic('clock', 'ic-14')} Connexion…</div>
       <button class="linklike" id="dnOffline" style="display:flex;margin:2px auto 0">${
         compact ? 'Passer au QR hors ligne' : 'Passer par le fichier'}</button>`;
    q('#dnOffline').addEventListener('click', () => fallback(false));
    const give = r.makeAction('give');
    const payload = sharePayload(chosen(), keepFn, moiQui());
    const servi = qui => {
      if (my !== gen || servis.has(qui)) return;
      servis.add(qui);
      sent = servis.size;
      if (sent === 1) logJ('Donné (QR rendez-vous) : ' + n + ' piste(s)', null, ids);
      const el = q('#dnRdvSt');
      if (el) el.innerHTML = `${ic('check', 'ic-14')} Envoyé ✓ — ${sent} appareil${sent > 1 ? 's' : ''}`;
    };
    r.onPeerJoin = peerId => {
      give.send(payload);
      servi(peerId || 'direct-' + servis.size);
    };
    let decoupe = null;
    let file = Promise.resolve();
    const recents = new Map();
    const occupe = new Set();
    try {
      const p = await ouvrirPortage(rdvNorm(code), m => {
        if (my !== gen) return;
        if (m.t === 'recu'){ servi(m.de); return; }
        if (m.t === 'repli'){
          if (!sent){ w.stop(); fallback(true); }
          return;
        }
        if (m.t !== 'demande' || servis.has(m.de)) return;
        demandeVue = Date.now();
        const cle = m.r + ':' + JSON.stringify(m.manque || null);
        if (occupe.has(m.r) || Date.now() - (recents.get(cle) || 0) < PORTAGE_RELANCE_MS - 500) return;
        recents.set(cle, Date.now());
        occupe.add(m.r);
        if (!sent){
          const el = q('#dnRdvSt');
          if (el) el.innerHTML = `${ic('radio', 'ic-14')} Relié — envoi…`;
        }
        file = file.then(async () => {
          if (!decoupe) decoupe = decouper(payload);
          const { x, n: total, parts } = await decoupe;
          const quoi = Array.isArray(m.manque) && m.manque.length
            ? m.manque.filter(i => i < total) : parts.map((_, i) => i);
          for (const i of quoi){
            if (my !== gen) return;
            await p.envoyer({ t: 'part', x, i, n: total, d: parts[i] });
            await new Promise(res => setTimeout(res, PORTAGE_PAS_MS));
          }
        }).catch(() => {}).finally(() => occupe.delete(m.r));
      });
      if (my !== gen) p.fermer(); else portage = p;
    } catch (e) { }
  };

  const parti = () => toast('Parti ✓');

  const donnerTexte = async () => {
    const list = chosen();
    if (!list.length) return;
    const ids = list.map(c => c.id);
    const txt = JSON.stringify(sharePayload(list, keepFn, moiQui()));
    const noter = () => logJ('Donné (texte) : ' + list.length + ' piste(s)', null, ids);
    if (navigator.share){
      try {
        await navigator.share({ title: 'Pistes Opn Contact', text: txt });
        noter();
        parti();
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(txt);
      noter();
      toast('Copié — colle-le où tu veux.');
    } catch (e) { toast('Copie impossible ici — passe par Fichier.'); }
  };

  const stepFile = () => {
    enter();
    const n = chosen().length;
    const ids = chosen().map(c => c.id);
    const fname = 'opn-contact-pistes-' + todayISO() + '.oc';
    sh.setTitle('Fichier');
    const dl = `<b>${ic('download', 'ic-14')} Télécharger</b>`;
    sh.body.innerHTML =
      `<p class="qr-prog dn-n" id="dnN">${n} piste${n > 1 ? 's' : ''}</p>` +
      (navigator.share
        ? `<div class="pick-list">
             <button class="pick" id="dnShare"><b>${ic('share', 'ic-14')} Partager</b></button>
             <button class="pick" id="dnDl">${dl}</button>
           </div>`
        : `<button class="btn btn-sm" id="dnDl">${dl}</button>`) +
      `
       <div style="margin-top:12px">${lockRowHTML({ id: 'dnCrypt' })}</div>
       <p class="hint" id="dnWarn" hidden>Perdu = irrécupérable.</p>`;
    const lock = bindLockRow(sh.body, 'dnCrypt', on => { q('#dnWarn').hidden = !on; });
    const make = async () => {
      const pass = lock.value();
      if (lock.on() && !pass){
        toast('Choisis un mot de passe — ou referme le cadenas.');
        q('#dnCryptPass').focus();
        return null;
      }
      const payload = sharePayload(chosen(), keepFn, moiQui());
      const txt = pass ? await encryptOC2(payload, pass) : JSON.stringify(payload);
      logJ('Donné (fichier' + (pass ? ' chiffré' : '') + ') : ' + n + ' piste(s)', null, ids);
      return txt;
    };
    const share = q('#dnShare');
    if (share) share.addEventListener('click', async () => {
      const txt = await make();
      if (txt == null) return;
      const file = new File([txt], fname, { type: 'application/octet-stream' });
      try {
        if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: 'Pistes Opn Contact' });
        else await navigator.share({ title: 'Pistes Opn Contact', text: txt });
        parti();
      } catch (e) { }
    });
    q('#dnDl').addEventListener('click', async () => {
      const txt = await make();
      if (txt == null) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([txt], { type: 'application/octet-stream' }));
      a.download = fname;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      toast('Fichier téléchargé ✓');
    });
    sh.setFoot([btn('← Retour', 'btn-ghost', stepHow)]);
  };

  stepHow();
}
