import { esc } from '../engine/utils.js';
import { STATUSES, nextActionContact } from '../engine/model.js';
import { filterCompanies } from '../engine/filter.js';
import { S, bus, isClosed } from './state.js';
import { openSheet, toast, btn, ic, softReorder, collerEnHaut } from './dom.js';
import { sortState, sortArgs } from './sort.js';
import { filterState, filterArgs, barreListeHTML, bindBarreListe, majTout,
         direCombien, rienTrouveHTML } from './affiner.js';
import { openMail } from './mail.js';
import { openContactEditor } from './contact.js';
import { whoCandidates, whoLineHTML, whoInline, openWhoPicker } from './qui.js';

function defaultCt(c){
  const na = nextActionContact(c);
  if (na && na.email) return na;
  const withMail = (c.contacts || []).filter(t => t.email);
  return withMail.find(t => t.activatedAt) || withMail[0] || null;
}

export function openProspect(){
  const alive = () => S.companies.filter(c => !isClosed(c));
  if (!alive().length) return;
  const sel = new Set();
  const st = sortState('status');
  const ft = filterState();
  const sh = openSheet({ title: 'Prospecter', icon: 'mail' });

  const keepMap = new Map();
  const keepOf = c => {
    if (!keepMap.has(c.id)){
      const d = defaultCt(c);
      keepMap.set(c.id, new Set(d ? [d.id] : []));
    }
    return keepMap.get(c.id);
  };
  const pairsOf = c => {
    const cand = whoCandidates(c, 'ecrire');
    if (!cand.length) return [{ c, ct: null }];
    return cand.filter(t => keepOf(c).has(t.id)).map(ct => ({ c, ct }));
  };
  const allPairs = () => alive().filter(c => sel.has(c.id)).flatMap(pairsOf);
  const nWho = () => allPairs().filter(p => p.ct).length;

  const VERBE = 'Écrire';
  const bGo = btn(VERBE, 'btn-primary', () => {
    const pairs = allPairs();
    if (!pairs.some(p => p.ct)) return;
    sh.close();
    run(pairs);
  });
  let qs = '';
  let syncAll = () => {};
  const sync = () => {
    const n = nWho();
    bGo.textContent = n ? `${VERBE} (${n})` : VERBE;
    bGo.disabled = !n;
    syncAll();
  };

  const pickWho = c => openWhoPicker(c, keepOf(c), {
    verbe: 'ecrire',
    onChange: keep => { if (!keep.size) sel.delete(c.id); renderItems(); sync(); },
    onAdd: () => openContactEditor({ company: c, onDone: () => { sel.add(c.id); renderItems(); sync(); } })
  });

  const listed = () => filterCompanies(alive(), { q: qs, ...filterArgs(ft), ...sortArgs(st) });
  const sansAdresse = c => !whoCandidates(c, 'ecrire').length;
  const redessine = id => {
    renderItems();
    sh.body.querySelector(`.pk[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
  };

  const renderItems = () => {
    const box = sh.body.querySelector('#pkItems');
    if (!box) return;
    const list = listed();
    box.innerHTML = !list.length ? rienTrouveHTML() :
      `<div class="pick-list">
         ${list.map(c =>
           `<div class="pk-duo">
              <button class="pick pk${sel.has(c.id) ? ' on' : ''}" data-id="${c.id}" aria-pressed="${sel.has(c.id)}">
                ${ic('checkbox', 'ic-20 ic-off')}${ic('checkbox-on', 'ic-20 ic-on')}
                <div class="pk-m"><b>${esc(c.name)}</b>
                  <span class="pk-s">${STATUSES[c.status].label}${c.city ? ' · ' + esc(c.city) : ''}${
                    whoInline(c, keepOf(c), 'ecrire') && ' · ' + whoInline(c, keepOf(c), 'ecrire')
                    || (sansAdresse(c) ? ' · sans adresse' : '')}</span></div>
              </button>
              ${sansAdresse(c) && !sel.has(c.id) ? '' : whoLineHTML(c, keepOf(c), 'ecrire')}
            </div>`).join('')}
       </div>`;
    box.querySelectorAll('.pk').forEach(b =>
      b.addEventListener('click', () => {
        const id = b.dataset.id;
        const piste = alive().find(x => x.id === id);
        if (sel.has(id)){ sel.delete(id); }
        else {
          sel.add(id);
          const c = alive().find(x => x.id === id);
          const d = c && !keepOf(c).size && defaultCt(c);
          if (d){ keepOf(c).add(d.id); redessine(id); return; }
        }
        if (piste && sansAdresse(piste)){ redessine(id); return; }
        b.classList.toggle('on', sel.has(id));
        b.setAttribute('aria-pressed', sel.has(id));
        sync();
      }));
    box.querySelectorAll('[data-who]').forEach(b => {
      const c = alive().find(x => x.id === b.dataset.who);
      if (c) b.addEventListener('click', () => pickWho(c));
    });
    box.querySelectorAll('[data-addct]').forEach(b => {
      const c = alive().find(x => x.id === b.dataset.addct);
      if (c) b.addEventListener('click', () =>
        openContactEditor({ company: c, onDone: () => { sel.add(c.id); renderItems(); sync(); } }));
    });
    sync();
    direCombien(list.length, qs);
  };

  const render = () => {
    sh.body.innerHTML = barreListeHTML({ q: qs, ft, st,
      tout: listed().length > 0 && listed().every(c => sel.has(c.id)),
      n: sel.size, total: alive().length }) + '<div id="pkItems"></div>';
    const glisser = () => { const play = softReorder('.modal-b .pk'); renderItems(); play(); };
    syncAll = () => majTout(sh.body, {
      tout: listed().length > 0 && listed().every(c => sel.has(c.id)),
      n: sel.size, total: alive().length });
    bindBarreListe(sh.body, {
      ft, st, pool: alive,
      onQ: v => { qs = v; glisser(); },
      onTout: () => {
        if (sel.size) sel.clear();
        else for (const c of listed()){
          sel.add(c.id);
          const d = !keepOf(c).size && defaultCt(c);
          if (d) keepOf(c).add(d.id);
        }
        renderItems();
      },
      onAffine: glisser
    });
    collerEnHaut(sh.body.querySelector('.stick-guet'), sh.body.querySelector('.listbar'));
    renderItems();
  };
  sh.setFoot([bGo]);
  render();
}

function run(pairs){
  let i = 0;
  const next = () => {
    if (i >= pairs.length){
      toast('Série terminée — ' + pairs.length + ' piste' + (pairs.length > 1 ? 's' : '') + ' traitée' + (pairs.length > 1 ? 's' : '') + ' ✓');
      bus.refresh();
      return;
    }
    const { c, ct } = pairs[i++];
    openMail(c, {
      ctId: ct && ct.id,
      progress: i + '/' + pairs.length,
      onDone: next,
      onQuit: () => { bus.refresh(); }
    });
  };
  next();
}
