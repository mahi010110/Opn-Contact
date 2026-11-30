import { diagnosticData, diagnosticText } from '../engine/diagnostic.js';
import { getBackend } from '../engine/storage.js';
import { esc } from '../engine/utils.js';
import { listDocs } from './docs.js';
import { getSync, relaySnapshot, echecLiaison } from './synclive.js';
import { isProtected } from './verrou.js';
import { S } from './state.js';
import { btn, toast, openSheet } from './dom.js';
import { partagePossible } from './fichier.js';

export async function collectDiagnostic(){
  const sy = getSync();
  return diagnosticData({
    ua: navigator.userAgent,
    langue: navigator.language,
    largeur: window.innerWidth,
    hauteur: window.innerHeight,
    installee: matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
    theme: document.documentElement.dataset.theme || S.theme,
    enLigne: navigator.onLine !== false,
    backend: getBackend(),
    protection: isProtected(),
    relie: !!sy.phrase,
    relais: relaySnapshot(),
    echec: echecLiaison(),
    companies: S.companies,
    orphans: S.orphans,
    tombs: S.tombs,
    journal: S.journal,
    profile: S.profile,
    documents: await listDocs().catch(() => [])
  });
}

export async function openDiagnostic(){
  const txt = diagnosticText(await collectDiagnostic());
  const sh = openSheet({ title: 'Signaler un problème', icon: 'square-alert' });
  sh.body.innerHTML =
    `<pre class="diag" tabindex="0" aria-label="Texte de diagnostic">${esc(txt)}</pre>`;
  const copier = async () => {
    try { await navigator.clipboard.writeText(txt); toast('Copié — colle-le où tu veux.'); }
    catch (e) { toast('Copie impossible ici — sélectionne le texte.'); }
  };
  sh.setFoot([partagePossible()
    ? btn('Envoyer', 'btn-primary', async () => {
        try { await navigator.share({ text: txt }); }
        catch (e) { if (!e || e.name !== 'AbortError') await copier(); }
      }, 'share')
    : btn('Copier', 'btn-primary', copier, 'copy')]);
  return sh;
}
