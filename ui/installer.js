import { openSheet, ic } from './dom.js';

let invite = null;
let installeeIci = false;

export function ecouterInstallation(){
  window.addEventListener('beforeinstallprompt', e => { invite = e; });
  window.addEventListener('appinstalled', () => {
    installeeIci = true;
    invite = null;
    document.dispatchEvent(new CustomEvent('oc:installee'));
  });
}

export function estInstallee(){
  return installeeIci
    || matchMedia('(display-mode: standalone)').matches
    || navigator.standalone === true;
}
export const proposerInstallation = () =>
  !estInstallee() && matchMedia('(pointer:coarse)').matches;

const surIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export async function installer(){
  if (invite){
    const e = invite;
    invite = null;
    try {
      await e.prompt();
      const choix = await e.userChoice;
      if (choix && choix.outcome === 'accepted'){
        installeeIci = true;
        document.dispatchEvent(new CustomEvent('oc:installee'));
      }
      return;
    } catch (err) { }
  }
  const ios = surIOS();
  const sh = openSheet({ title: 'Installer l’app', icon: 'download' });
  sh.body.innerHTML =
    `<ol class="inst-pas">
       ${ios
         ? `<li>Touche <b>${ic('share', 'ic-14')} Partager</b>. Si tu ne le vois pas, il est dans le menu <b>⋯</b>.</li>
            <li>Choisis <b>Sur l’écran d’accueil</b>, puis <b>Ajouter</b>.</li>`
         : `<li>Ouvre le menu <b>⋮</b> du navigateur.</li>
            <li>Choisis <b>Installer l’application</b> ou <b>Ajouter à l’écran d’accueil</b>.</li>`}
     </ol>
     ${ios ? '<p class="hint">Installée, l’app garde tes pistes même si tu ne l’ouvres pas pendant un moment.</p>' : ''}`;
}
