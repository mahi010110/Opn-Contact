import { esc } from '../engine/utils.js';
import { parseInput, makeOCQJoiner, rdvParse, rdvNorm } from '../engine/exchange.js';
import { mergeIncoming } from '../engine/merge.js';
import { normalizeCompany } from '../engine/model.js';
import { S, bus, saveData, logJ } from './state.js';
import { openSheet, toast, btn, ic, showUndo, annoncer } from './dom.js';
import { openRoom, leaveRoom, watchLiaison, ouvrirPortage } from './synclive.js';
import { SANS_PAIR_RECEVEUR_MS, PORTAGE_APRES_MS, PORTAGE_RELANCE_MS, PORTAGE_SILENCE_MS } from '../engine/transport.js';
import { recolte, rassembler } from '../engine/portage.js';
import { startScan } from './qr.js';

const ERRS = {
  vide: 'Rien à lire — colle le message reçu en entier.',
  format: 'Ce n’est pas un partage Opn Contact — vérifie le fichier ou le texte reçu.',
  troplourd: 'Trop lourd pour être ouvert (plus de 4 Mo).',
  tropdepistes: 'Plus de 2 000 pistes d’un coup : trop pour être ouvert.',
  altéré: 'Ce fichier a été modifié après l’envoi — demande-le à nouveau.',
  noqr: 'Ce navigateur est trop ancien pour ce contenu — passe par le fichier.'
};
export const messageLecture = code => ERRS[code] || 'Impossible de lire ce contenu.';

export function openRecevoir(){
  let stopScan = null;
  let room = null;
  let rdvWatch = null;
  let gen = 0;
  const halt = () => { if (stopScan){ stopScan(); stopScan = null; } };
  let leaving = Promise.resolve();
  let portage = null;
  const leaveRdv = ({ garderPortage = false } = {}) => {
    if (rdvWatch){ rdvWatch.stop(); rdvWatch = null; }
    if (portage){ if (!garderPortage) portage.fermer(); portage = null; }
    const old = room;
    room = null;
    leaving = leaving.then(() => leaveRoom(old));
    return leaving;
  };
  const sh = openSheet({ title: 'Recevoir', icon: 'inbox', onClose: () => { gen++; halt(); leaveRdv(); } });
  const q = s => sh.body.querySelector(s);

  const menu = () => {
    gen++;
    halt();
    leaveRdv();
    sh.setTitle('Recevoir');
    sh.body.innerHTML =
      `<div class="pick-list">
         <button class="pick" id="rcScan"><b>${ic('grid-3x3', 'ic-14')} QR</b></button>
         <button class="pick" id="rcFile"><b>${ic('folder', 'ic-14')} Fichier</b></button>
         <button class="pick" id="rcPaste"><b>${ic('clipboard', 'ic-14')} Texte</b></button>
       </div>
       <input type="file" id="rcInput" accept=".oc,.txt,.json,application/octet-stream,text/plain,application/json" hidden>`;
    q('#rcScan').addEventListener('click', scan);
    q('#rcFile').addEventListener('click', () => q('#rcInput').click());
    q('#rcPaste').addEventListener('click', paste);
    q('#rcInput').addEventListener('change', e => {
      const f = e.target.files[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => treat(String(r.result));
      r.readAsText(f);
    });
    sh.setFoot(null);
  };

  const scan = async () => {
    sh.setTitle('Scanner');
    sh.body.innerHTML =
      `<div class="scan-box"><video id="rcVideo" playsinline muted></video><div class="scan-mark"></div></div>
       <div class="scan-prog" id="rcProg" hidden></div>
       <p class="hint" style="text-align:center" id="rcScanHint">Vise le QR.</p>
       <div class="field" style="margin-top:10px"><label for="rcCode">Ou le code affiché</label>
         <div class="date-row">
           <input id="rcCode" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="ex : k7m3p-9xq2f">
           <button class="btn btn-primary" id="rcCodeGo" hidden>OK</button>
         </div></div>`;
    sh.setFoot([btn('← Retour', 'btn-ghost', menu)]);
    const codeInp = q('#rcCode');
    const codeGo = q('#rcCodeGo');
    const goCode = () => { const c = rdvNorm(codeInp.value); if (c) joinRdv(c); };
    codeInp.addEventListener('input', () => { codeGo.hidden = !rdvNorm(codeInp.value); });
    codeInp.addEventListener('keydown', e => { if (e.key === 'Enter') goCode(); });
    codeGo.addEventListener('click', goCode);
    const joiner = makeOCQJoiner();
    try {
      stopScan = await startScan(q('#rcVideo'), raw => {
        const code = rdvParse(raw);
        if (code){ joinRdv(code); return false; }
        const part = joiner(raw);
        if (!part){ halt(); treat(raw); return false; }
        if (part.done){ halt(); treat(part.text); return false; }
        const p = q('#rcProg');
        if (p){ p.hidden = false; p.textContent = `QR animé — reçu ${part.got}/${part.total}, continue de viser`; }
        return true;
      });
    } catch (e) {
      const box = q('.scan-box');
      if (box) box.hidden = true;
      const h = q('#rcScanHint');
      const sans = 'tape le code affiché sur l’autre téléphone.';
      if (h) h.textContent = e.message === 'camera-refusee'
        ? 'La caméra est bloquée. Autorise-la dans les réglages du navigateur, ou ' + sans
        : 'Pas de caméra ici. ' + sans.charAt(0).toUpperCase() + sans.slice(1);
    }
  };

  const joinRdv = async code => {
    halt();
    const my = ++gen;
    await leaveRdv();
    if (my !== gen) return;
    sh.setTitle('Réception');
    sh.body.innerHTML = `<div class="qr-prog">${ic('clock', 'ic-14')} Connexion…</div>`;
    sh.setFoot([btn('← Retour', 'btn-ghost', menu)]);
    let r;
    let joined = false, joinedAt = 0;
    let got = false;
    let dernier = 0;
    const rec = recolte();
    const direReception = () => {
      const el = q('#rcRdvSt'), a = rec.avance();
      if (el) el.innerHTML = `${ic('radio', 'ic-14')} Relié — réception…${a && a.n > 1 ? ' ' + a.recues + '/' + a.n : ''}`;
    };
    const demandeId = Math.random().toString(36).slice(2, 12);
    const depuis = Date.now();
    const replier = () => {
      w.stop();
      if (portage && portage.repli) portage.repli();
      leaveRdv();
      toast('Liaison impossible — scanne le QR hors ligne.');
      scan();
    };
    const w = watchLiaison(() => joined ? 1 : 0, (stage, cause) => {
      if (my !== gen || joined || got) return;
      const el = q('#rcRdvSt');
      if (!el) return;
      if (stage === 'norelay'){ replier(); return; }
      if (stage === 'rtcfail' && cause === 'motdepasse'){
        el.innerHTML = `${ic('square-alert', 'ic-14')} Ce n’est pas le même code — refaites le rendez-vous.`;
        return;
      }
      if (dernier){
        if (Date.now() - dernier > PORTAGE_SILENCE_MS){ replier(); return; }
        direReception();
        return;
      }
      const attend = stage === 'wait' || stage === 'rtcfail';
      if (attend && Date.now() - depuis > SANS_PAIR_RECEVEUR_MS){ replier(); return; }
      el.innerHTML = attend ? `${ic('clock', 'ic-14')} En attente de l’autre appareil…`
        : `${ic('clock', 'ic-14')} Connexion…`;
    });
    try {
      r = await openRoom('give', code, { onJoinError: e => w.fail(e) });
    } catch (e) {
      w.stop();
      if (my !== gen) return;
      replier();
      return;
    }
    if (my !== gen){ w.stop(); await leaveRoom(r); return; }
    room = r;
    rdvWatch = w;
    sh.body.innerHTML = `<div class="qr-prog" id="rcRdvSt">${ic('clock', 'ic-14')} Connexion…</div>`;
    const accepter = obj => {
      if (got || my !== gen || !obj || obj.kind !== 'share' || !Array.isArray(obj.companies)) return false;
      obj.companies = obj.companies.filter(x => x && typeof x === 'object' && x.name).slice(0, 2000);
      if (!obj.companies.length) return false;
      if (JSON.stringify(obj.companies).length > 4000000) return false;
      got = true;
      return true;
    };
    const give = r.makeAction('give');
    give.onMessage = obj => {
      if (!accepter(obj)) return;
      leaveRdv();
      mergePreviewInto(sh, obj, { onBack: menu });
    };
    r.onPeerJoin = () => {
      joined = true;
      joinedAt = Date.now();
      const el = q('#rcRdvSt');
      if (el) el.innerHTML = `${ic('radio', 'ic-14')} Relié — réception…`;
    };
    let p = null;
    let t1 = null, iv = null;
    try {
      p = await ouvrirPortage(code, async m => {
        if (got || my !== gen || m.t !== 'part') return;
        dernier = Date.now();
        const parts = rec.ajouter(m);
        if (!parts){ direReception(); return; }
        let obj;
        try { obj = await rassembler(parts); } catch (e) { return; }
        if (!accepter(obj)) return;
        clearTimeout(t1); clearInterval(iv);
        const fini = { t: 'recu', r: demandeId };
        await p.envoyer(fini).catch(() => {});
        setTimeout(() => p.envoyer(fini).catch(() => {}).finally(() => p.fermer()), 1200);
        leaveRdv({ garderPortage: true });
        mergePreviewInto(sh, obj, { onBack: menu });
      });
    } catch (e) { p = null; }
    if (my !== gen){ if (p) p.fermer(); return; }
    if (p){
      const demander = () => {
        if (got || my !== gen) return;
        if (joined && Date.now() - joinedAt < PORTAGE_APRES_MS) return;
        p.envoyer({ t: 'demande', r: demandeId, manque: rec.manque() }).catch(() => {});
      };
      t1 = setTimeout(() => { demander(); iv = setInterval(demander, PORTAGE_RELANCE_MS); }, PORTAGE_APRES_MS);
      portage = {
        fermer: () => { clearTimeout(t1); clearInterval(iv); p.fermer(); },
        repli: () => p.envoyer({ t: 'repli', r: demandeId }).catch(() => {})
      };
    }
  };

  const paste = () => {
    sh.setTitle('Texte');
    sh.body.innerHTML =
      `<div class="field"><label for="rcTxt">Le texte reçu</label>
         <textarea id="rcTxt" style="min-height:140px" placeholder="Colle ici le contenu partagé"></textarea></div>`;
    sh.setFoot([btn('← Retour', 'btn-ghost', menu), btn('Lire', 'btn-primary', () => treat(q('#rcTxt').value))]);
    q('#rcTxt').focus();
  };

  const askPass = (raw, faux) => {
    sh.setTitle('Fichier protégé');
    sh.body.innerHTML =
      `<p class="hint" style="margin:0 0 10px">${ic('lock', 'ic-14')} Chiffré — demande le mot de passe à l’expéditeur.</p>
       <div class="field"><label for="rcPass">Mot de passe</label>
         <input id="rcPass" type="password" autocomplete="off" aria-describedby="rcPassErr">
         <p class="hint warn" id="rcPassErr" hidden>Ce n’est pas le bon mot de passe.</p></div>`;
    const champ = q('#rcPass');
    const go = () => treat(raw, champ.value);
    sh.setFoot([btn('← Retour', 'btn-ghost', menu), btn('Déverrouiller', 'btn-primary', go)]);
    champ.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    if (faux != null){
      champ.value = faux;
      champ.setAttribute('aria-invalid', 'true');
      q('#rcPassErr').hidden = false;
      champ.select();
    }
    champ.focus();
  };

  const treat = async (raw, pass, extra) => {
    halt();
    let obj;
    try {
      obj = await parseInput(raw, pass);
    } catch (e) {
      if (e.message === 'besoinpass'){ askPass(raw); return; }
      if (e.message === 'motdepasse'){ askPass(raw, pass); return; }
      toast(messageLecture(e.message));
      return;
    }
    mergePreviewInto(sh, obj, Object.assign({ onBack: menu }, extra || {}));
  };

  menu();
}

export function openImportMails(){
  const sh = openSheet({ title: 'Depuis mes e-mails', icon: 'sparkles' });
  const q = s => sh.body.querySelector(s);
  const treat = async raw => {
    let obj;
    try {
      obj = await parseInput(raw);
    } catch (e) {
      toast(messageLecture(e.message));
      return;
    }
    mergePreviewInto(sh, obj, { select: true, onBack: mails });
  };
  const mails = () => {
    sh.setTitle('Depuis mes e-mails');
    const prompt = (S.profile.prompts.find(p => /mails?|e-?mails?/i.test(p.name)) || S.profile.prompts[0]);
    sh.body.innerHTML =
      `<ol class="inst-pas mail-pas">
         <li><button class="btn btn-sm" id="rcPrompt">${ic('copy', 'ic-14')} Copier la consigne</button></li>
         <li>Colle-la dans ton assistant IA, avec <span style="white-space:nowrap">tes e-mails</span>.</li>
         <li><label for="rcMailTxt">Colle sa réponse ici :</label>
           <div class="field"><textarea id="rcMailTxt"></textarea></div></li>
       </ol>`;
    q('#rcPrompt').addEventListener('click', async e => {
      const b = e.currentTarget;
      try {
        await navigator.clipboard.writeText(prompt.text);
        b.innerHTML = `${ic('check', 'ic-14')} Consigne copiée`;
        annoncer('Consigne copiée.');
      } catch (err) { toast('Copie impossible ici.'); }
    });
    sh.setFoot([btn('Lire', 'btn-primary', () => treat(q('#rcMailTxt').value))]);
  };
  mails();
}

export function mergePreviewInto(sh, obj, opts){
  opts = opts || {};
  const copieBrute = obj.kind === 'full' ? JSON.parse(JSON.stringify(obj)) : null;
  const dry = mergeIncoming(obj.companies, JSON.parse(JSON.stringify(S.companies)));
  const n = obj.companies.length;
  const unsel = new Set();
  sh.setTitle('Aperçu avant fusion');
  sh.body.innerHTML =
    `<div class="rc-recap">
       <div class="rc-big">${n} piste${n > 1 ? 's' : ''} ${opts.select ? 'proposée' : 'reçue'}${n > 1 ? 's' : ''}</div>
       <ul class="rc-lines">
         <li>${ic('plus', 'ic-14')} <b>${dry.addedC}</b> nouvelle${dry.addedC > 1 ? 's' : ''}</li>
         ${dry.enriched ? `<li>${ic('pencil', 'ic-14')} <b>${dry.enriched}</b> complétée${dry.enriched > 1 ? 's' : ''}</li>` : ''}
         ${dry.addedCt ? `<li>${ic('contact', 'ic-14')} <b>${dry.addedCt}</b> contact${dry.addedCt > 1 ? 's' : ''} ajouté${dry.addedCt > 1 ? 's' : ''}</li>` : ''}
         ${dry.conflicts ? `<li class="rc-warn">${ic('square-alert', 'ic-14')} <b>${dry.conflicts}</b> divergence${dry.conflicts > 1 ? 's' : ''} — l’existant est gardé</li>` : ''}
       </ul>
       ${obj.kind === 'full' ? `<div class="pick-sortie">
            <button class="btn btn-sm btn-danger" id="rcRestore">${ic('reload', 'ic-14')} Restaurer cette copie</button>
          </div>` : ''}
       ${opts.select && n ? `<div class="pick-list pk-inverse" style="margin:10px 0 4px">
         ${obj.companies.slice(0, 200).map((c, i) =>
           `<button class="pick pk on" data-sel="${i}" aria-pressed="true">
              ${ic('checkbox', 'ic-20 ic-off')}${ic('checkbox-on', 'ic-20 ic-on')}
              <div class="pk-m"><b>${esc(c.name || '')}</b>
                <span class="pk-s">${esc([c.city, (c.contacts || []).length ? (c.contacts.length + ' contact' + (c.contacts.length > 1 ? 's' : '')) : ''].filter(Boolean).join(' · '))}</span></div>
            </button>`).join('')}
       </div>` : ''}
       ${opts.onDiscard ? `<button class="linklike" id="rcDiscard">Écarter ces propositions</button>` : ''}
     </div>`;
  const bGo = btn(dry.addedC + dry.enriched + dry.addedCt === 0 ? 'Rien à ajouter' : 'Fusionner', 'btn-primary', () => {
    const chosen = opts.select ? obj.companies.filter((_, i) => !unsel.has(i)) : obj.companies;
    if (!chosen.length){ toast('Tout est décoché — rien à fusionner.'); return; }
    const snapshot = JSON.stringify(S.companies);
    const stats = mergeIncoming(chosen, S.companies);
    saveData();
    logJ('Reçu' + (opts.select ? ' (analyse IA triée)' : ' du groupe') + ' : +' + stats.addedC + ' piste(s), ' + stats.enriched + ' complétée(s)',
      null, stats.ids);
    sh.close();
    bus.refresh();
    offerUndo(snapshot, stats);
    if (opts.onDone) opts.onDone(stats);
  });
  const relabel = () => {
    if (!opts.select) return;
    const kept = n - unsel.size;
    bGo.textContent = kept ? `Fusionner (${kept})` : 'Rien de coché';
  };
  sh.body.querySelectorAll('[data-sel]').forEach(b =>
    b.addEventListener('click', () => {
      const i = +b.dataset.sel;
      unsel.has(i) ? unsel.delete(i) : unsel.add(i);
      b.classList.toggle('on', !unsel.has(i));
      b.setAttribute('aria-pressed', String(!unsel.has(i)));
      relabel();
    }));
  relabel();
  sh.body.querySelector('#rcDiscard')?.addEventListener('click', () => opts.onDiscard());
  sh.body.querySelector('#rcRestore')?.addEventListener('click', async () => {
    const { restaurerObjet } = await import('./moi.js');
    if (await restaurerObjet(copieBrute)) sh.close();
  });
  sh.setFoot(opts.onBack ? [btn('Retour', 'btn-ghost', () => opts.onBack(), 'arrow-left'), bGo] : [bGo]);
}

function offerUndo(snapshot, stats){
  showUndo(
    `${ic('check', 'ic-14')} Fusion faite : +${stats.addedC} nouvelle${stats.addedC > 1 ? 's' : ''}, ${stats.enriched} complétée${stats.enriched > 1 ? 's' : ''}.`,
    () => {
      S.companies = JSON.parse(snapshot).map(normalizeCompany);
      saveData();
      logJ('Fusion annulée');
      bus.refresh();
    });
}
