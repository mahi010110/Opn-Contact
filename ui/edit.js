import { esc, debounce, surUnRang } from '../engine/utils.js';
import { DOMAINS, POSITIONS, VECU, pushHist } from '../engine/model.js';
import { suggestAddresses } from '../engine/geo.js';
import { bus, saveData, logJ } from './state.js';
import { openSheet, toast, btn, clavier, champGrandit, champAOuvrir } from './dom.js';

const FIELDS = ['name','city','domain','desc','website','address','techs','process','tips'];

export function sharedFieldsHTML(c){
  return (
    `<div class="ed-form">
     <div class="grid2">
       <div class="field fld-1l"><label for="edName">Entreprise *</label>
         <textarea id="edName" rows="1" autocomplete="off" enterkeyhint="next" ${clavier('nom')}>${esc(c.name)}</textarea></div>
       <div class="field"><label for="edCity">Ville</label><input id="edCity" value="${esc(c.city)}" ${clavier('nom')}></div>
     </div>
     <div class="field"><label for="edDomain">Domaine</label>
       <select id="edDomain">${Object.keys(DOMAINS).map(k =>
         `<option value="${k}"${c.domain === k ? ' selected' : ''}>${DOMAINS[k].label}</option>`).join('')}</select></div>
     <div class="field"><label for="edDesc">En un mot</label>
       <textarea id="edDesc" class="ta-s" placeholder="Ce qu'elle fait, pourquoi elle t'intéresse">${esc(c.desc)}</textarea></div>
     <div class="grid2">
       <div class="field"><label for="edWebsite">Site web</label>
         <input id="edWebsite" type="url" value="${esc(c.website)}" placeholder="https://…" autocomplete="off" ${clavier('lien')}></div>
       <div class="field ac-wrap fld-adr"><label for="edAddress">Adresse</label>
         <textarea id="edAddress" rows="2" placeholder="Ex : 12 rue du Rempart\n31000 Toulouse" autocomplete="off" ${clavier('nom')}>${esc(c.address)}</textarea>
         <div class="ac-list" id="edAc" hidden></div></div>
     </div>
     <div class="field fld-1l"><label for="edTechs">Technos</label>
       <textarea id="edTechs" rows="1" placeholder="Ex : SOC, Fortinet, Linux" autocomplete="off" enterkeyhint="done" ${clavier('nom')}>${esc(c.techs)}</textarea></div>
     <div class="field"><label id="edPosL">Postes recherchés</label>
       <div class="datechips" role="group" aria-labelledby="edPosL">
         ${Object.keys(POSITIONS).map(k =>
           `<button class="dchip${c.positions.includes(k) ? ' on' : ''}" data-p="${k}"
                    aria-pressed="${c.positions.includes(k)}">${POSITIONS[k]}</button>`).join('')}
       </div></div>
     <div class="field"><label id="edVecuL">J’y suis passé</label>
       <div class="datechips" role="group" aria-labelledby="edVecuL">
         ${Object.keys(VECU).map(k =>
           `<button class="dchip${c.vecu === k ? ' on' : ''}" data-v="${k}"
                    aria-pressed="${c.vecu === k}">${VECU[k].quoi}</button>`).join('')}
       </div></div>
     <div class="field"><label for="edProcess">Process de recrutement</label>
       <textarea id="edProcess" class="ta-s" placeholder="Ex : CV → entretien RH → test technique">${esc(c.process)}</textarea></div>
     <div class="field"><label for="edTips">Conseils pour postuler</label>
       <textarea id="edTips" class="ta-s" placeholder="Ex : passer par le forum, citer tel projet…">${esc(c.tips)}</textarea></div>
     </div>`);
}

export function bindSharedFields(root){
  const q = s => root.querySelector(s);
  root.querySelectorAll('.dchip').forEach(b =>
    b.addEventListener('click', () => {
      if (b.dataset.v){
        const etait = b.classList.contains('on');
        root.querySelectorAll('.dchip[data-v]').forEach(o => {
          o.classList.remove('on'); o.setAttribute('aria-pressed', 'false');
        });
        if (etait) return;
        b.classList.add('on'); b.setAttribute('aria-pressed', 'true');
        return;
      }
      b.classList.toggle('on');
      b.setAttribute('aria-pressed', b.classList.contains('on'));
    }));

  let picked = null;
  const acBox = q('#edAc');
  const acHide = () => { acBox.hidden = true; acBox.innerHTML = ''; };
  const acSearch = debounce(async v => {
    if (v.length < 4){ acHide(); return; }
    const sug = await suggestAddresses(v);
    if (surUnRang(q('#edAddress').value) !== v) return;
    if (!sug.length){ acHide(); return; }
    acBox.innerHTML = sug.map((s, i) =>
      `<button type="button" class="ac-item" data-i="${i}">${esc(s.label)}</button>`).join('');
    acBox.hidden = false;
    acBox.querySelectorAll('.ac-item').forEach(b =>
      b.addEventListener('pointerdown', e => {
        e.preventDefault();
        picked = sug[+b.dataset.i];
        q('#edAddress').value = picked.label;
        pousseAdresse();
        if (!q('#edCity').value.trim() && picked.city) q('#edCity').value = picked.city;
        acHide();
      }));
  }, 350);
  root.querySelectorAll('textarea.ta-s').forEach(champGrandit);

  const pousseAdresse = champGrandit(q('#edAddress'));

  const unRang = (ta, suivant) => {
    ta.addEventListener('input', () => {
      if (!/[\r\n]/.test(ta.value)) return;
      const i = ta.selectionStart;
      ta.value = ta.value.replace(/[\r\n]+/g, ' ');
      ta.selectionStart = ta.selectionEnd = i;
    });
    champGrandit(ta);
    ta.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      if (suivant) suivant.focus(); else ta.blur();
    });
  };
  unRang(q('#edName'), q('#edCity'));
  unRang(q('#edTechs'));

  q('#edAddress').addEventListener('input', e => { picked = null; acSearch(surUnRang(e.target.value)); });
  q('#edAddress').addEventListener('blur', () => setTimeout(acHide, 150));

  return {
    nom: () => q('#edName').value.trim(),
    focusNom: () => q('#edName').focus(),
    apply(c){
      const addrBefore = c.address;
      c.name = q('#edName').value.trim();
      c.city = q('#edCity').value.trim();
      c.domain = q('#edDomain').value;
      c.desc = q('#edDesc').value.trim();
      c.website = q('#edWebsite').value.trim();
      c.address = q('#edAddress').value.replace(/^[\s\r\n]+|[\s\r\n]+$/g, '');
      c.techs = q('#edTechs').value.trim();
      c.process = q('#edProcess').value.trim();
      c.tips = q('#edTips').value.trim();
      if (picked){ c.lat = picked.lat; c.lng = picked.lng; }
      else if (c.address !== addrBefore){ c.lat = null; c.lng = null; }
      c.positions = Array.from(root.querySelectorAll('.dchip.on[data-p]')).map(b => b.dataset.p);
      const v = root.querySelector('.dchip.on[data-v]');
      if (v){ c.vecu = v.dataset.v; delete c.vecuQui; }
      else { delete c.vecu; delete c.vecuQui; }
    }
  };
}

export function openEditPiste(c, onDone){
  const sh = openSheet({ title: 'Modifier', icon: 'pencil', className: 'modal-fiche', focus: champAOuvrir('#edName') });
  sh.body.innerHTML =
    `<div style="margin:0 0 14px"><span class="tag-share">partagé</span></div>
     ${sharedFieldsHTML(c)}`;
  const champs = bindSharedFields(sh.body);

  sh.setFoot([
    btn('Enregistrer', 'btn-primary', () => {
      if (!champs.nom()){ toast('Le nom de la structure est obligatoire.'); champs.focusNom(); return; }
      const snap = () => JSON.stringify(FIELDS.map(f => c[f]).concat([c.positions, c.lat, c.lng]));
      const before = snap();
      champs.apply(c);
      if (snap() !== before){
        pushHist(c, 'Fiche complétée');
        logJ('Fiche complétée : ' + c.name, c.id);
        c.updatedAt = Date.now();
        saveData();
      }
      sh.close();
      bus.refresh();
      if (onDone) onDone();
    })
  ]);
}
