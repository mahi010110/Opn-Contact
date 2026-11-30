import { esc } from '../engine/utils.js';

export const $ = s => document.querySelector(s);
export const $$ = s => Array.from(document.querySelectorAll(s));

export function ic(name, cls){
  const u = `url(assets/icons/${name}.svg)`;
  return `<span class="ic${cls ? ' ' + cls : ''}" style="-webkit-mask-image:${u};mask-image:${u}" aria-hidden="true"></span>`;
}

export function el(html){
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}
export function choixHTML(options, actuel, { attr = 'data-choix', ids = {} } = {}){
  return `<div class="pick-list" role="radiogroup">${options.map(([v, mot]) => {
    const on = String(v) === String(actuel);
    return `<button class="pick pick-choix" role="radio" aria-checked="${on}" ${attr}="${esc(String(v))}"${ids[v] ? ` id="${ids[v]}"` : ''}>
      <b>${esc(mot)}</b>${on ? ic('check', 'ic-14') : ''}</button>`;
  }).join('')}</div>`;
}
export const voirAutres = n => n === 1 ? 'Voir l’autre' : 'Voir les ' + n + ' autres';
export function btn(label, cls, fn, icon){
  const b = el(`<button class="btn ${cls || ''}">${icon ? ic(icon, 'ic-14') + ' ' : ''}${esc(label)}</button>`);
  if (fn) b.addEventListener('click', fn);
  return b;
}

function barX(onClose){
  const b = el('<button class="bar-x" aria-label="Fermer">✕</button>');
  b.addEventListener('click', onClose);
  return b;
}
function bindBarSwipe(bar, dismiss){
  if (!matchMedia('(pointer:coarse)').matches) return;
  let x0 = null, y0 = null, dx = 0, active = false;
  const auRepos = () => {
    x0 = null; dx = 0; active = false;
    bar.style.transition = ''; bar.style.transform = ''; bar.style.opacity = '';
  };
  bar.addEventListener('touchstart', e => {
    auRepos();
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
  }, { passive: true });
  bar.addEventListener('touchmove', e => {
    if (x0 == null) return;
    const mx = e.touches[0].clientX - x0, my = e.touches[0].clientY - y0;
    if (!active){
      if (Math.abs(mx) < 12 || Math.abs(mx) < Math.abs(my) * 1.4) return;
      active = true;
    }
    dx = mx;
    bar.style.transition = 'none';
    bar.style.transform = `translateX(calc(-50% + ${dx}px))`;
    bar.style.opacity = String(Math.max(.25, 1 - Math.abs(dx) / 260));
  }, { passive: true });
  bar.addEventListener('touchend', () => {
    if (x0 == null) return;
    x0 = null;
    bar.style.transition = '';
    if (active && Math.abs(dx) > 64){ dismiss(Math.sign(dx)); return; }
    auRepos();
  });
  bar.addEventListener('touchcancel', () => { if (x0 != null) auRepos(); });
}

let annonceT = null, annonceDire = '';
export function annoncer(msg){
  annonceDire = String(msg || '');
  if (annonceT) return;
  annonceT = setTimeout(() => {
    annonceT = null;
    const n = document.getElementById('annonce');
    if (!n) return;
    n.textContent = '';
    requestAnimationFrame(() => { n.textContent = annonceDire; });
  }, 60);
}

let toastTimer = null;
function hideToast(){
  const t = $('#toast');
  t.classList.remove('on');
  t.style.transform = '';
  t.style.opacity = '';
}
export function toast(msg){
  const t = $('#toast');
  t.innerHTML = '';
  t.append(document.createTextNode(msg), barX(hideToast));
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 3400);
}
bindBarSwipe(document.getElementById('toast'), hideToast);

const stack = [];
let poussees = 0;
let internes = 0;
let aRendre = 0;
let aPoser = 0;
let parRetour = false;

function rendreEntree(){
  if (poussees - aRendre <= 0) return;
  if (aPoser){ aPoser--; poussees--; return; }
  aRendre++;
  queueMicrotask(() => {
    if (!aRendre) return;
    aRendre--;
    poussees--;
    internes++;
    history.back();
  });
}
function prendreEntree(){
  if (aRendre){ aRendre--; return; }
  poussees++;
  if (internes){ aPoser++; return; }
  history.pushState({ oc: poussees }, '', location.href);
}
addEventListener('popstate', () => {
  if (internes){
    internes--;
    if (!internes) for (; aPoser > 0; aPoser--) history.pushState({ oc: poussees - aPoser + 1 }, '', location.href);
    return;
  }
  if (!poussees) return;
  poussees--;
  const dessus = stack[stack.length - 1];
  if (!dessus) return;
  parRetour = true;
  dessus.close();
  parRetour = false;
  if (stack.includes(dessus)){
    poussees++;
    history.pushState({ oc: poussees }, '', location.href);
  }
});
const wideModal = matchMedia('(min-width:901px)');
function focusables(root){
  return Array.from(root.querySelectorAll(
    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )).filter(x => x.offsetParent !== null);
}
let posee = { x: 0, y: 0 };
function installDeplacement(ov, modal, signal){
  const h = ov.querySelector('.modal-h');
  h.title = 'Glisser pour déplacer · double-clic pour recentrer';
  const repos = () => {
    const r = modal.getBoundingClientRect();
    return { l: r.left - posee.x, t: r.top - posee.y, w: r.width };
  };
  const serre = rp => {
    posee.x = Math.max(80 - rp.l - rp.w, Math.min(innerWidth - rp.l - 80, posee.x));
    posee.y = Math.max(-rp.t, Math.min(innerHeight - rp.t - 44, posee.y));
  };
  const pose = () => {
    modal.style.transform = (posee.x || posee.y) ? `translate(${posee.x}px,${posee.y}px)` : '';
  };
  let id = null, ax = 0, ay = 0, rp = null;
  h.addEventListener('pointerdown', e => {
    if (e.button !== 0 || (e.target.closest && e.target.closest('button'))) return;
    id = e.pointerId; rp = repos();
    ax = e.clientX - posee.x; ay = e.clientY - posee.y;
    modal.style.transition = 'none';
    h.classList.add('mh-drag');
    try { h.setPointerCapture(id); } catch (x) {}
    e.preventDefault();
  }, { signal });
  h.addEventListener('pointermove', e => {
    if (id == null || e.pointerId !== id) return;
    posee.x = e.clientX - ax; posee.y = e.clientY - ay;
    serre(rp); pose();
  }, { signal });
  const fin = () => {
    if (id == null) return;
    try { h.releasePointerCapture(id); } catch (x) {}
    id = null; rp = null;
    modal.style.transition = '';
    h.classList.remove('mh-drag');
  };
  h.addEventListener('pointerup', fin, { signal });
  h.addEventListener('pointercancel', fin, { signal });
  h.addEventListener('dblclick', e => {
    if (e.target.closest && e.target.closest('button')) return;
    posee = { x: 0, y: 0 }; pose();
  }, { signal });
  addEventListener('resize', () => {
    if (!modal.getClientRects().length) return;
    serre(repos()); pose();
  }, { signal });
  return { pose, serre, repos };
}

const sortants = new Set();
function solderSorties(){ for (const oter of [...sortants]) oter(); }

const CLES_FOCUS = ['id', 'data-fil', 'data-id', 'data-ami', 'data-groupe'];
function rendreFocus(el){
  if (!el || !el.focus) return;
  let cible = el;
  if (!el.isConnected){
    const k = CLES_FOCUS.find(a => el.getAttribute && el.getAttribute(a));
    cible = k ? document.querySelector(`[${k}="${CSS.escape(el.getAttribute(k))}"]`) : null;
  }
  if (cible) try { cible.focus(); } catch (e) {}
}

const iconeDe = o => o.visage || (o.icon ? ic(o.icon, 'ic-14') : '');
export function openSheet(o){
  o = o || {};
  solderSorties();
  if (o.clearToast) hideToast();
  const ov = el(
    `<div class="overlay open">
      <div class="modal ${o.className || ''}" role="dialog" aria-modal="true" aria-label="${esc(o.title || '')}">
        <div class="modal-h"><h2>${iconeDe(o)}<span class="mh-t">${esc(o.title || '')}</span></h2>
          <button class="x" aria-label="Fermer" title="Fermer">✕</button></div>
        <div class="modal-b"></div>
        <div class="modal-f" hidden></div>
      </div>
    </div>`);
  const body = ov.querySelector('.modal-b');
  const foot = ov.querySelector('.modal-f');
  if (typeof o.body === 'string') body.innerHTML = o.body;
  else if (o.body) body.append(o.body);

  let closed = false;
  const vie = new AbortController();
  const prevFocus = document.activeElement;
  function close(result, force){
    if (closed) return;
    if (!force && o.guard){
      const g = o.guard();
      if (g === false || (g && typeof g.then === 'function')){
        const m = ov.querySelector('.modal');
        if (m) m.style.transform = '';
        if (g !== false) g.then(okv => { if (okv) close(result, true); });
        return;
      }
    }
    closed = true;
    vie.abort();
    if (!parRetour) rendreEntree();
    const i = stack.indexOf(rec);
    if (i >= 0) stack.splice(i, 1);
    ov.classList.add('ov-out');
    ov.setAttribute('aria-hidden', 'true');
    ov.inert = true;
    if (rec.behind){ rec.behind.ov.classList.remove('ov-behind'); rec.behind = null; }
    if (o.onClose) o.onClose(result);
    rendreFocus(prevFocus);
    if (matchMedia('(prefers-reduced-motion:reduce)').matches){ ov.remove(); return; }
    let parti = false;
    const oter = () => {
      if (parti) return;
      parti = true;
      sortants.delete(oter);
      ov.remove();
    };
    sortants.add(oter);
    ov.addEventListener('animationend', e => { if (e.target === ov) oter(); });
    setTimeout(oter, 600);
  }
  const rec = { ov, close, dismissible: o.dismissible !== false };
  const below = stack[stack.length - 1] || null;
  if (wideModal.matches && below && !(o.className || '').includes('modal-confirm')){
    below.ov.classList.add('ov-behind');
    rec.behind = below;
  }
  stack.push(rec);
  prendreEntree();
  ov.addEventListener('click', e => { if (e.target === ov && o.dismissible !== false) close(); });
  ov.querySelector('.x').addEventListener('click', () => close());
  if (matchMedia('(pointer:coarse)').matches && o.dismissible !== false){
    const modal = ov.querySelector('.modal');
    const bindDrag = (zone, guard) => {
      let y0 = null, dy = 0;
      const auRepos = () => {
        y0 = null; dy = 0;
        modal.style.transition = ''; modal.style.transform = '';
      };
      zone.addEventListener('touchstart', e => {
        if (guard && !guard(e)) return;
        auRepos();
        y0 = e.touches[0].clientY;
        modal.style.transition = 'none';
      }, { passive: true });
      zone.addEventListener('touchmove', e => {
        if (y0 == null) return;
        dy = Math.max(0, e.touches[0].clientY - y0);
        modal.style.transform = dy ? `translateY(${dy}px)` : '';
      }, { passive: true });
      zone.addEventListener('touchend', () => {
        if (y0 == null) return;
        modal.style.transition = '';
        if (dy > 90){ y0 = null; close(); return; }
        auRepos();
      });
      zone.addEventListener('touchcancel', () => { if (y0 != null) auRepos(); });
    };
    bindDrag(ov.querySelector('.modal-h'));
    bindDrag(body, e =>
      body.scrollHeight - body.clientHeight <= 4 &&
      !e.target.closest('button, a, input, textarea, select, [role="button"], .datechips'));
  }
  const bougeable = matchMedia('(pointer:fine)').matches
    && !(o.className || '').includes('modal-confirm');
  document.body.append(ov);
  if (bougeable){
    const m = installDeplacement(ov, ov.querySelector('.modal'), vie.signal);
    if (posee.x || posee.y){ m.serre(m.repos()); m.pose(); }
  }
  requestAnimationFrame(function focusOuverture(){
    if (ov.contains(document.activeElement) && document.activeElement !== ov) return;
    const f = (o.focus && ov.querySelector(o.focus)) || ov.querySelector('.x');
    try { f.focus({ preventScroll: true }); } catch (e) {}
  });
  const api = { ov, body, close, ...titreEtPied(ov, foot) };
  return api;
}
function titreEtPied(root, foot){
  return {
    setTitle(t){
      root.querySelector('.modal-h h2 .mh-t').textContent = t;
      root.querySelector('.modal').setAttribute('aria-label', t);
    },
    setFoot(content){
      foot.innerHTML = '';
      foot.hidden = content == null;
      if (content == null) return;
      if (typeof content === 'string') foot.innerHTML = content;
      else foot.append(...[].concat(content));
    }
  };
}
export function topSheet(){ return stack[stack.length - 1] || null; }

export const sheetOpen = () => !!document.querySelector('.overlay:not(.ov-out)');
export const champAOuvrir = sel => matchMedia('(pointer:fine)').matches ? sel : null;

const msJeton = v =>
  parseFloat(getComputedStyle(document.documentElement).getPropertyValue(v)) || 0;

export function montrerChange(id){
  if (!id || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  setTimeout(() => {
    let n = null;
    try {
      n = document.querySelector(`.view:not([hidden]) [data-id="${CSS.escape(String(id))}"]`);
    } catch (e) {}
    if (!n) return;
    const r = n.getBoundingClientRect();
    if (!r.height || r.bottom <= 0 || r.top >= innerHeight) return;
    n.classList.remove('vu-change');
    void n.offsetWidth;
    n.classList.add('vu-change');
    setTimeout(() => n.classList.remove('vu-change'), msJeton('--dur-vu') + 120);
  }, msJeton('--dur-out') + 30);
}

document.addEventListener('keydown', e => {
  if (!stack.length) return;
  const top = stack[stack.length - 1];
  if (e.key === 'Escape'){ e.preventDefault(); if (top.dismissible) top.close(); return; }
  if (e.key !== 'Tab') return;
  const f = focusables(top.ov);
  if (!f.length){ e.preventDefault(); return; }
  const first = f[0], last = f[f.length - 1];
  if (e.shiftKey && document.activeElement === first){ e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last){ e.preventDefault(); first.focus(); }
});

let undoTimer = null;
export function showUndo(msgHTML, onUndo){
  document.querySelector('.undo-bar')?.remove();
  clearTimeout(undoTimer);
  const bar = el(`<div class="undo-bar"><span>${msgHTML}</span></div>`);
  const partir = (sens = 0) => {
    if (bar.__part) return;
    bar.__part = true;
    clearTimeout(undoTimer);
    if (matchMedia('(prefers-reduced-motion:reduce)').matches){ bar.remove(); return; }
    bar.style.transition = `transform var(--dur-out) var(--ease-in), opacity var(--dur-out) var(--ease-in)`;
    bar.style.transform = sens
      ? `translateX(calc(-50% + ${sens * 140}px))`
      : 'translateX(-50%) translateY(18px)';
    bar.style.opacity = '0';
    setTimeout(() => bar.remove(), 220);
  };
  bar.append(btn('Annuler', 'btn-sm', () => { bar.remove(); onUndo(); }, 'undo'), barX(() => partir()));
  bindBarSwipe(bar, sens => partir(sens));
  document.body.append(bar);
  annoncer(bar.querySelector('span').textContent.trim() + ' Annuler pendant 30 secondes.');
  undoTimer = setTimeout(() => partir(), 30000);
}

function focusApresRetrait(node){
  if (!node.contains(document.activeElement)) return () => {};
  const cle = n => {
    if (!n || !n.dataset) return null;
    for (const k of ['id', 'oid', 'l'])
      if (n.dataset[k] != null && n.dataset[k] !== '')
        return `[data-${k}="${CSS.escape(n.dataset[k])}"]`;
    return null;
  };
  const apres = cle(node.nextElementSibling);
  const avant = cle(node.previousElementSibling);
  const secours = node.closest('.overlay, .view');
  return () => {
    const ligne = (apres && document.querySelector(apres))
               || (avant && document.querySelector(avant));
    const cible = ligne
      ? (ligne.querySelector('button,a[href],[role="button"],[tabindex="0"]') || ligne)
      : (secours && secours.querySelector('h2, .modal-h .x')) || document.getElementById('main');
    if (!cible) return;
    if (!cible.matches('a[href],button,input,select,textarea,summary,[tabindex]')) cible.tabIndex = -1;
    try { cible.focus(); } catch (e) {}
  };
}

const MQ_DOIGT = matchMedia('(pointer:coarse)');
const MEUBLES = new Map();
const meuble = (cle, faire) => {
  if (!MEUBLES.has(cle)) MEUBLES.set(cle, faire());
  return MEUBLES.get(cle).cloneNode(true);
};
export function bindDeleteGesture(node, onDelete, quoi, o){
  o = o || {};
  const mot = o.mot || 'Supprimer', icone = o.icone || 'trash';
  const inner = node.querySelector('.sw-in');
  if (!inner || node.__swDel) return;
  node.__swDel = true;
  node.classList.add('sw');
  let gone = false;
  const vanish = () => {
    if (gone) return;
    gone = true;
    const reprendre = focusApresRetrait(node);
    node.classList.add('sw-gone');
    setTimeout(() => { onDelete(); setTimeout(reprendre, 0); }, 150);
  };
  const nom = String(quoi || '').trim();
  const dit = nom ? mot + (o.mot ? ' : ' : ' ') + nom : mot;
  const del = meuble('del ' + icone, () => {
    const b = document.createElement('button');
    b.className = 'hov-del';
    b.innerHTML = ic(icone, 'ic-14');
    return b;
  });
  del.setAttribute('aria-label', dit); del.title = dit;
  del.addEventListener('click', e => { e.stopPropagation(); vanish(); });
  inner.append(del);
  if (!MQ_DOIGT.matches) return;
  const sous = meuble('sous ' + icone + ' ' + mot, () => {
    const d = document.createElement('div');
    d.className = 'sw-under'; d.setAttribute('aria-hidden', 'true');
    d.innerHTML = `${ic(icone, 'ic-14')} ${esc(mot)}`;
    return d;
  });
  node.prepend(sous);
  let x0 = null, y0 = null, dx = 0, active = false, endedAt = 0;
  const auRepos = () => {
    x0 = null; dx = 0; active = false;
    inner.style.transform = '';
    node.classList.remove('swipe-del');
  };
  node.addEventListener('touchstart', e => {
    auRepos();
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
  }, { passive: true });
  node.addEventListener('touchmove', e => {
    if (x0 == null) return;
    const mx = e.touches[0].clientX - x0, my = e.touches[0].clientY - y0;
    if (!active){
      if (Math.abs(mx) < 12 || Math.abs(mx) < Math.abs(my) * 1.4) return;
      active = true;
    }
    dx = Math.max(-96, Math.min(0, mx));
    inner.style.transform = dx ? `translateX(${dx}px)` : '';
    node.classList.toggle('swipe-del', dx < -24);
  }, { passive: true });
  node.addEventListener('touchend', () => {
    if (x0 == null) return;
    const partir = active && dx < -72;
    if (active) endedAt = Date.now();
    auRepos();
    if (partir) vanish();
  });
  node.addEventListener('touchcancel', () => { if (x0 != null) auRepos(); });
  node.addEventListener('click', e => {
    if (Date.now() - endedAt < 400){ e.stopPropagation(); e.preventDefault(); }
  }, true);
}

export function softReorder(sel){
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return () => {};
  const nodes = document.querySelectorAll(sel);
  if (!nodes.length || nodes.length > 60) return () => {};
  const old = new Map();
  nodes.forEach(n => { if (n.dataset.id) old.set(n.dataset.id, n.getBoundingClientRect()); });
  return () => {
    document.querySelectorAll(sel).forEach(n => {
      const was = n.dataset.id && old.get(n.dataset.id);
      if (!was) return;
      const now = n.getBoundingClientRect();
      const dx = was.left - now.left, dy = was.top - now.top;
      if (!dx && !dy) return;
      n.style.transition = 'none';
      n.style.transform = `translate(${dx}px,${dy}px)`;
      requestAnimationFrame(() => requestAnimationFrame(() => {
        n.style.transition = 'transform var(--dur-3) var(--ease-out)';
        n.style.transform = '';
        n.addEventListener('transitionend', () => { n.style.transition = ''; }, { once: true });
      }));
    });
  };
}

const FOLD_MAX = 620;

function foldAnim(d, de, vers, apres){
  d.__folding = true;
  let fini = false;
  const fin = () => {
    if (fini) return;
    fini = true;
    d.style.transition = d.style.height = d.style.overflow = d.style.flexShrink = '';
    d.__folding = false;
    apres();
  };
  d.style.overflow = 'hidden';
  d.style.flexShrink = '0';
  d.style.height = de + 'px';
  void d.offsetHeight;
  d.style.transition = 'height var(--dur-3) var(--ease-out)';
  d.style.height = vers + 'px';
  d.addEventListener('transitionend', e => {
    if (e.target === d && e.propertyName === 'height') fin();
  });
  setTimeout(fin, 600);
}

const CLAVIERS = {
  nom:      'autocapitalize="words" autocorrect="off" spellcheck="false"',
  coord:    'inputmode="email" autocapitalize="off" autocorrect="off" spellcheck="false"',
  email:    'autocapitalize="off" autocorrect="off" spellcheck="false"',
  tel:      'autocorrect="off" spellcheck="false"',
  lien:     'inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false"',
  cherche:  'enterkeyhint="search" autocapitalize="off" autocorrect="off" spellcheck="false"',
  secret:   'autocapitalize="off" autocorrect="off" spellcheck="false"'
};
export function clavier(genre){ return CLAVIERS[genre] || ''; }

const guetteurs = new Map();
function defileurDe(el){
  for (let p = el.parentElement; p; p = p.parentElement){
    const o = getComputedStyle(p).overflowY;
    if (o === 'auto' || o === 'scroll') return p;
  }
  return null;
}
export function collerEnHaut(sentinelle, cible, classe = 'est-collee'){
  if (!sentinelle || !cible) return;
  const root = defileurDe(sentinelle);
  if (!root || typeof IntersectionObserver !== 'function') return;
  guetteurs.get(root)?.disconnect();
  const io = new IntersectionObserver(([e]) => {
    if (!e.rootBounds) return;
    cible.classList.toggle(classe, e.boundingClientRect.top < e.rootBounds.top);
  }, { root, threshold: 0 });
  io.observe(sentinelle);
  guetteurs.set(root, io);
}

export function installFoldMotion(){
  document.addEventListener('click', e => {
    const sum = e.target.closest && e.target.closest('summary');
    if (!sum) return;
    const d = sum.parentElement;
    if (!d || d.tagName !== 'DETAILS') return;
    if (d.__folding){ e.preventDefault(); return; }
    if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    const etait = d.open;
    const ferme = etait ? (d.open = false, d.getBoundingClientRect().height)
                        : d.getBoundingClientRect().height;
    const ouvert = etait ? (d.open = true, d.getBoundingClientRect().height)
                         : (d.open = true, d.getBoundingClientRect().height);
    if (ouvert - ferme > FOLD_MAX){ d.open = !etait; return; }
    e.preventDefault();
    if (etait) foldAnim(d, ouvert, ferme, () => { d.open = false; });
    else       foldAnim(d, ferme, ouvert, () => {});
  });
}

export function lockRowHTML({ id, action = '', mot = 'Chiffrer', invite = 'Mot de passe' }){
  return (
    `<div class="lockrow" id="${id}">
       ${action ? `<button class="btn btn-sm btn-contour lr-do" id="${id}Do">${action}</button>` : ''}
       <div class="lr-pw">
         <button type="button" class="btn btn-sm btn-contour lr-lock" id="${id}Lock" aria-pressed="false"
                 aria-controls="${id}Pass" aria-label="Protéger par un mot de passe"
                 >${ic('lock', 'ic-14')}<span class="lr-w">${mot}</span></button>
         <input id="${id}Pass" class="lr-pass" type="password" autocomplete="new-password"
                placeholder="${invite}" aria-label="${invite}" disabled>
       </div>
     </div>`);
}
export function bindLockRow(root, id, onToggle){
  const row = root.querySelector('#' + id);
  const lock = root.querySelector('#' + id + 'Lock');
  const pass = root.querySelector('#' + id + 'Pass');
  const set = on => {
    row.classList.toggle('on', on);
    lock.setAttribute('aria-pressed', String(on));
    pass.disabled = !on;
    if (on) pass.focus(); else pass.value = '';
    onToggle?.(on);
  };
  lock.addEventListener('click', () => set(!row.classList.contains('on')));
  pass.addEventListener('keydown', e => {
    if (e.key === 'Escape'){ e.stopPropagation(); set(false); lock.focus(); }
  });
  return { node: row, on: () => row.classList.contains('on'), value: () => (row.classList.contains('on') ? pass.value : '') };
}

export function confirmSheet(o){
  return new Promise(resolve => {
    const s = openSheet({
      title: o.title || 'Confirmer ?',
      icon: o.icon || 'square-alert',
      className: 'modal-confirm',
      body: `<p class="cf-msg">${o.msg || ''}</p>`,
      onClose: v => resolve(!!v)
    });
    s.setFoot([
      btn(o.okLabel || 'Confirmer', o.danger ? 'btn-danger' : 'btn-primary', () => s.close(true))
    ]);
  });
}

let avantLImage = null;
export function avantImage(t){
  if (!avantLImage){ avantLImage = []; requestAnimationFrame(viderAvantImage); }
  avantLImage.push(t);
}
function viderAvantImage(){
  const l = avantLImage;
  avantLImage = null;
  l.forEach(t => t.preparer && t.preparer());
  const v = l.map(t => t.lire());
  l.forEach((t, i) => { if (v[i] != null) t.ecrire(v[i]); });
}
export function champGrandit(ta){
  if (!ta) return;
  let largeur = 0;
  const lire = () => {
    largeur = ta.clientWidth;
    return Math.ceil(ta.scrollHeight + ta.offsetHeight - ta.clientHeight);
  };
  const poser = h => { ta.style.height = h + 'px'; };
  const pousse = () => {
    ta.style.height = 'auto';
    poser(lire());
  };
  pousse.aLImage = () => avantImage({
    preparer: () => { if (ta.isConnected && ta.style.height) ta.style.height = 'auto'; },
    lire: () => ta.isConnected ? lire() : null,
    ecrire: poser
  });
  ta.addEventListener('input', pousse);
  pousse.aLImage();
  suivreLargeur(ta, pousse, () => largeur);
  return pousse;
}
export function suivreLargeur(el, fn, mesuree){
  if (!el || typeof ResizeObserver !== 'function') return;
  let largeur = 0;
  new ResizeObserver(() => {
    const w = el.clientWidth;
    if (!w || w === largeur) return;
    const deja = !largeur && mesuree && mesuree() === w;
    largeur = w;
    if (!deja) fn();
  }).observe(el);
}
