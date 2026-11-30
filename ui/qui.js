import { esc } from '../engine/utils.js';
import { openSheet, ic } from './dom.js';

export const whoName = t => t.name || t.email || t.phone || 'sans nom';

export const whoCandidates = (c, verbe) =>
  (c.contacts || []).filter(t => verbe === 'ecrire' ? !!t.email : true);

export function whoLabel(cts, keep){
  const n = cts.length;
  if (!n) return null;
  const gardes = cts.filter(t => keep.has(t.id));
  if (gardes.length === 1) return whoName(gardes[0]);
  if (gardes.length === n) return whoName(gardes[0]) + ' +' + (n - 1);
  return gardes.length + ' sur ' + n;
}

export function whoInline(c, keep, verbe){
  const cts = whoCandidates(c, verbe);
  if (cts.length !== 1) return '';
  return ic(verbe === 'ecrire' ? 'mail' : 'contact', 'ic-14') + ' ' + esc(whoName(cts[0]));
}

export function whoLineHTML(c, keep, verbe){
  const cts = whoCandidates(c, verbe);
  if (!cts.length)
    return verbe === 'ecrire'
      ? `<button class="pk-who pk-add" data-addct="${esc(c.id)}">${ic('plus', 'ic-14')} ajoute quelqu’un</button>`
      : '';
  if (cts.length === 1) return '';
  return `<button class="pk-who" data-who="${esc(c.id)}"
                  aria-label="Contacts visés chez ${esc(c.name)}">
            ${ic(verbe === 'ecrire' ? 'mail' : 'contact', 'ic-14')}
            <span>${esc(whoLabel(cts, keep))}</span>${ic('chevron-down', 'ic-14')}
          </button>`;
}

export function openWhoPicker(c, keep, o){
  o = o || {};
  const verbe = o.verbe || 'donner';
  const cts = whoCandidates(c, verbe);
  const sh = openSheet({
    title: verbe === 'ecrire' ? 'Destinataires' : 'Contacts',
    icon: 'contact'
  });
  const inverse = verbe !== 'ecrire';
  const render = () => {
    sh.body.innerHTML =
      `<div class="na-company">${esc(c.name)}</div>
       <div class="pick-list${inverse ? ' pk-inverse' : ''}">
         ${cts.map(t =>
           `<button class="pick pk${keep.has(t.id) ? ' on' : ''}" data-ct="${esc(t.id)}" aria-pressed="${keep.has(t.id)}">
              ${ic('checkbox', 'ic-20 ic-off')}${ic('checkbox-on', 'ic-20 ic-on')}
              <div class="pk-m"><b>${esc(whoName(t))}</b>
                <span class="pk-s">${esc([t.role, t.email || t.phone].filter(Boolean).join(' · ')) || '—'}</span></div>
            </button>`).join('')}
         ${o.onAdd ? `<button class="pick" data-addct><b>${ic('plus', 'ic-14')} Ajouter quelqu’un</b></button>` : ''}
       </div>`;
    sh.body.querySelectorAll('[data-ct]').forEach(b =>
      b.addEventListener('click', () => {
        const id = b.dataset.ct;
        keep.has(id) ? keep.delete(id) : keep.add(id);
        b.classList.toggle('on', keep.has(id));
        b.setAttribute('aria-pressed', keep.has(id));
        if (o.onChange) o.onChange(keep);
      }));
    sh.body.querySelector('[data-addct]')?.addEventListener('click', () => {
      sh.close();
      o.onAdd();
    });
  };
  render();
  return sh;
}
