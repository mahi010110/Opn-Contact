import { NATURAL_DIR } from '../engine/filter.js';
import { toast } from './dom.js';

export const SORT_LABELS = {
  recent: 'Récentes',
  action: 'À faire',
  status: 'Statut',
  score:  'Complètes',
  az:     'A → Z',
  dist:   'Près de moi'
};

export function sortState(def){
  return { levels: [{ sort: def, dir: '' }], userPos: null, def };
}
export const sortArgs = st => ({ sorts: st.levels, userPos: st.userPos });
export const sortHasDist = st => st.levels.some(l => l.sort === 'dist');
const effDir = l => l.dir || NATURAL_DIR[l.sort] || 'desc';
export const sortIsDefault = st =>
  st.levels.length === 1 && st.levels[0].sort === st.def && !st.levels[0].dir;
function flipDir(l){
  const next = effDir(l) === 'asc' ? 'desc' : 'asc';
  l.dir = (next === (NATURAL_DIR[l.sort] || 'desc')) ? '' : next;
}

export function withPos(st, apply){
  if (st.userPos){ apply(); return; }
  if (!navigator.geolocation){ toast('Pas de géolocalisation sur ce navigateur.'); return; }
  navigator.geolocation.getCurrentPosition(
    p => { st.userPos = { lat: p.coords.latitude, lng: p.coords.longitude }; apply(); },
    e => toast(e && e.code === 1 ? 'Localisation refusée — autorise-la dans les réglages du navigateur.'
      : 'Position introuvable — réessaie dans un instant.'),
    { timeout: 8000, maximumAge: 300000 }
  );
}

export function sortSectionHTML(st, labels = SORT_LABELS){
  const main = st.levels[0];
  return (
    `<div class="lbl-row"><label>Trier</label></div>
     <div class="fl-grid">
       ${Object.keys(labels).map(k =>
         `<button class="fl-chip${main.sort === k ? ' on' : ''}" data-sort-set="${k}"
                  aria-pressed="${main.sort === k}"
                  aria-label="${labels[k]}${main.sort === k ? ' — re-taper pour inverser le sens' : ''}">
            ${labels[k]}${main.sort === k ? ` <span class="srt-dir">${effDir(main) === 'asc' ? '↑' : '↓'}</span>` : ''}
          </button>`).join('')}
     </div>`);
}
export function bindSortSection(box, st, apply){
  box.querySelectorAll('[data-sort-set]').forEach(b =>
    b.addEventListener('click', () => {
      const k = b.dataset.sortSet;
      if (st.levels[0].sort === k){ flipDir(st.levels[0]); apply(); return; }
      const go = () => {
        st.levels = [{ sort: k, dir: '' }, ...st.levels.slice(1).filter(l => l.sort !== k)];
        apply();
      };
      if (k === 'dist') withPos(st, go);
      else go();
    }));
}

export function sortChipHTML(st, labels = SORT_LABELS){
  if (sortIsDefault(st)) return '';
  const names = st.levels.map(l => labels[l.sort]).join(' puis ');
  return (
    `<button class="st-chip" data-sort-clear
             aria-label="Retirer le tri ${names}">${names} ${effDir(st.levels[0]) === 'asc' ? '↑' : '↓'}</button>`);
}
export function bindSortChip(box, st, onChange){
  box.querySelector('[data-sort-clear]')?.addEventListener('click', () => {
    st.levels = [{ sort: st.def, dir: '' }];
    onChange();
  });
}
