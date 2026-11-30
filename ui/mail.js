import { esc, todayISO } from '../engine/utils.js';
import { fillTpl, crochets, remplirTrous, pushHist, modeleConseille } from '../engine/model.js';
import { SILENCE_RELANCE } from '../engine/assist.js';
import { S, bus, saveData, logJ, activateContact } from './state.js';
import { openSheet, toast, btn, el, ic, champGrandit } from './dom.js';
import { askNextAction } from './actions.js';
import { openProfil } from './profil.js';

const webH = w => /^https?:\/\//i.test(w) ? w : 'https://' + w;
function savoirHTML(c){
  const lignes = [
    c.desc ? ['En bref', esc(c.desc)] : null,
    c.techs ? ['Technos', esc(c.techs)] : null,
    c.tips ? ['Conseils', esc(c.tips)] : null,
    (!c.desc && !c.techs && !c.tips && c.website)
      ? ['Site', `<a href="${esc(webH(c.website))}" target="_blank" rel="noopener">${
          esc(c.website.replace(/^https?:\/\//i, '').replace(/\/$/, ''))} ${ic('external-link', 'ic-14')}</a>`] : null
  ].filter(Boolean);
  if (!lignes.length) return '';
  return `<div class="ml-know"><span class="ml-know-h">À savoir</span>
    ${lignes.map(([l, v]) => `<div class="fk"><span class="fk-l">${l}</span><span class="fk-v">${v}</span></div>`).join('')}
  </div>`;
}

export function openMail(c, opts){
  opts = opts || {};
  const cts = (c.contacts || []).filter(t => t.email);
  const tpls = S.profile.templates;
  let logged = false;
  let done = false;
  const advance = () => { if (opts.onDone){ const f = opts.onDone; opts.onDone = null; f(); } };
  const sh = openSheet({
    title: 'Écrire',
    icon: 'mail', className: 'modal-compose', focus: cts.length ? '#mSubj' : '#mBody',
    onClose: () => { oublier(); if (done) return; done = true; if (opts.onQuit) opts.onQuit(); }
  });
  const initIdx = Math.max(0, cts.findIndex(t => t.id === opts.ctId));
  const tplInit = modeleConseille(tpls, c);
  sh.body.innerHTML =
    `<p class="ml-pour" id="mPour"><b>${esc(c.name)}</b>${opts.progress ? `<span class="ml-n">${esc(opts.progress)}</span>` : ''}</p>
     <div class="grid2">
       <div class="field">${cts.length > 1
         ? `<label for="mTo">Destinataire</label>
            <select id="mTo">${cts.map((t, i) => `<option value="${i}"${i === initIdx ? ' selected' : ''}>${esc(t.name || t.email)}${t.role ? ' — ' + esc(t.role) : ''}</option>`).join('')}</select>`
         : `<label>Destinataire</label>
            <p class="fld-ro">${cts.length
              ? esc(cts[0].name || cts[0].email) + (cts[0].role ? ' — ' + esc(cts[0].role) : '')
              : 'Aucun email sur cette piste'}</p>`}</div>
       <div class="field"><label for="mTpl">Modèle</label>
         <select id="mTpl">${tpls.map((t, i) => `<option value="${i}"${i === tplInit ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div>
     </div>
     <div class="field fld-subj"><label for="mSubj">Objet<span class="fld-n" id="mSubjN" aria-hidden="true"></span></label><textarea id="mSubj" rows="1" enterkeyhint="next"></textarea></div>
     ${savoirHTML(c)}
     <div class="field fld-body"><label for="mBody">Message</label><textarea id="mBody" aria-describedby="mTrou"></textarea>
       <p class="hint warn" id="mTrou" hidden>Remplace le texte entre crochets.</p>
</div>
     <p class="hint" id="mHint"></p>`;

  const q = s => sh.body.querySelector(s);
  const currentCt = () => { const m = q('#mTo'); return (m ? cts[+m.value] : cts[0]) || (c.contacts || [])[0] || null; };
  const OBJET_CIBLE = 60, OBJET_LIGNES = 4;
  function auTexte(t, plafond){
    t.style.height = 'auto';
    const bord = t.offsetHeight - t.clientHeight;
    t.style.height = Math.ceil(Math.min(t.scrollHeight, plafond) + bord) + 'px';
  }
  let objetVu = null;
  const pousserCorps = champGrandit(q('#mBody'));
  function syncObjet(force){
    const t = q('#mSubj');
    if (!t || (!force && t.value === objetVu)) return;
    if (t.value.includes('\n')) t.value = t.value.replace(/\s*\n+\s*/g, ' ');
    objetVu = t.value;
    const st = getComputedStyle(t);
    auTexte(t, (parseFloat(st.lineHeight) || 20) * OBJET_LIGNES
      + parseFloat(st.paddingTop) + parseFloat(st.paddingBottom));
    q('#mSubjN').textContent = t.value.length + '/' + OBJET_CIBLE;
  }
  const aMail = document.createElement('a');
  aMail.className = 'btn';
  aMail.textContent = 'Ouvrir dans Mail';
  aMail.style.textDecoration = 'none';
  aMail.addEventListener('click', e => {
    if (!pasPret()) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  });
  function pasPret(){
    const t = q('#mBody');
    const [x] = crochets(t.value);
    q('#mTrou').hidden = !x;
    if (!x){ t.removeAttribute('aria-invalid'); return false; }
    t.setAttribute('aria-invalid', 'true');
    t.focus();
    t.setSelectionRange(x.debut, x.fin);
    return true;
  }

  const genere = { objet: '', corps: '' };
  function fill(){
    const t = tpls[+q('#mTpl').value || 0];
    if (!t) return;
    const ct = currentCt();
    q('#mSubj').value = genere.objet = fillTpl(t.subject, c, ct, S.profile, { companies: S.companies });
    q('#mBody').value = genere.corps = fillTpl(t.body, c, ct, S.profile, { trous: true, companies: S.companies });
    sync();
  }
  function apresProfil(){
    if (!sh.body.isConnected) return;
    const touche = q('#mBody').value !== genere.corps;
    if (!touche && q('#mSubj').value === genere.objet){ fill(); return; }
    q('#mBody').value = remplirTrous(q('#mBody').value, S.profile);
    if (q('#mSubj').value === genere.objet){
      const t = tpls[+q('#mTpl').value || 0];
      if (t) q('#mSubj').value = genere.objet = fillTpl(t.subject, c, currentCt(), S.profile, { companies: S.companies });
    }
    sync();
  }
  let manual = false;
  let lastEmail = null;
  const syncFoot = () => {
    const ct = currentCt();
    const email = (ct && ct.email) || '';
    if (email === lastEmail) return;
    lastEmail = email;
    const foot = [];
    bCopy.classList.toggle('btn-primary', !email && !manual);
    aMail.classList.toggle('btn-primary', !manual);
    bMarked.classList.add('btn-primary');
    if (manual){
      foot.push(email ? aMail : bCopy);
      foot.push(bMarked);
    } else {
      foot.push(bCopy);
      if (email) foot.push(aMail);
    }
    sh.setFoot(foot);
    if (opts.onDone) sh.ov.querySelector('.modal-f').prepend(bSkip);
  };
  const parti = () => { if (manual) return; manual = true; lastEmail = null; syncFoot(); };
  let copie = false;
  const auRetour = () => { if (copie && sh.body.isConnected) parti(); };
  const surVisible = () => { if (!document.hidden) auRetour(); };
  document.addEventListener('visibilitychange', surVisible);
  window.addEventListener('focus', auRetour);
  const surTaille = () => { if (sh.body.isConnected) syncObjet(true); };
  window.addEventListener('resize', surTaille);
  const oublier = () => {
    document.removeEventListener('visibilitychange', surVisible);
    window.removeEventListener('focus', auRetour);
    window.removeEventListener('resize', surTaille);
  };
  function sync(){
    syncObjet();
    pousserCorps();
    if (!q('#mTrou').hidden && !crochets(q('#mBody').value).length){
      q('#mTrou').hidden = true;
      q('#mBody').removeAttribute('aria-invalid');
    }
    const ct = currentCt();
    const email = ct && ct.email;
    if (email){
      aMail.href = 'mailto:' + encodeURIComponent(email) +
        '?subject=' + encodeURIComponent(q('#mSubj').value) +
        '&body=' + encodeURIComponent(q('#mBody').value);
      q('#mHint').textContent = email;
    } else {
      aMail.removeAttribute('href');
      q('#mHint').textContent = 'Pas d’email — Copier, puis LinkedIn ou le site.';
    }
    if (!S.profile.name || !String(S.profile.formation || '').trim() || !S.profile.recherche){
      const b = el(`<button class="linklike" id="mProfil">Compléter mon profil</button>`);
      b.addEventListener('click', () => openProfil(apresProfil));
      q('#mHint').classList.add('hint-act');
      q('#mHint').append(' ', b);
    }
    syncFoot();
  }

  function logPrep(){
    if (logged) return;
    logged = true;
    const ct = currentCt();
    const who = ct ? (ct.name || ct.email) : '';
    if (ct) activateContact(c, ct);
    pushHist(c, 'Email préparé' + (who ? ' — ' + who : ''));
    logJ('Email préparé : ' + c.name + (who ? ' (' + who + ')' : ''), c.id);
    saveData();
  }
  function markSentAndFollow(){
    const ct = currentCt();
    const who = ct ? (ct.name || ct.email) : '';
    if (ct) activateContact(c, ct);
    pushHist(c, 'Email envoyé' + (who ? ' — ' + who : ''));
    logJ('Email envoyé : ' + c.name + (who ? ' (' + who + ')' : ''), c.id);
    if (c.status === 'todo') c.status = 'active';
    if (!c.appliedAt) c.appliedAt = todayISO();
    c.updatedAt = Date.now();
    saveData();
    done = true;
    sh.close();
    bus.refresh();
    askNextAction(c, {
      title: 'Et ensuite ?',
      preset: 'Relancer' + (who ? ' ' + who : ''),
      conseil: SILENCE_RELANCE,
      ctId: ct && ct.id,
      onDone: advance
    });
  }
  q('#mTo')?.addEventListener('change', fill);
  q('#mTpl').addEventListener('change', fill);
  q('#mSubj').addEventListener('input', sync);
  q('#mSubj').addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    q('#mBody').focus();
  });
  q('#mBody').addEventListener('input', sync);
  aMail.addEventListener('click', logPrep);
  const bCopy = btn('Copier', '', async () => {
    if (pasPret()) return;
    logPrep();
    try {
      await navigator.clipboard.writeText('Objet : ' + q('#mSubj').value + '\n\n' + q('#mBody').value);
      toast('Message copié.');
    } catch (e) {
      q('#mBody').select();
      toast('Sélectionné — copie avec Ctrl/Cmd+C.');
    }
    copie = true;
  }, 'copy');
  const bMarked = btn('Envoyée ✓', '', markSentAndFollow);

  const bSkip = btn('Passer →', 'btn-ghost', () => { done = true; sh.close(); advance(); });

  aMail.addEventListener('click', parti);
  fill();
}
