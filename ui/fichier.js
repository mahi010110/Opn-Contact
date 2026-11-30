

export function partagePossible(){
  return matchMedia('(pointer:coarse)').matches && typeof navigator.canShare === 'function'
    && typeof navigator.share === 'function';
}

function fichierPartageable(txt, nom){
  for (const [n, type] of [[nom, 'application/octet-stream'], [nom + '.txt', 'text/plain']]){
    const f = new File([txt], n, { type });
    try { if (navigator.canShare({ files: [f] })) return f; } catch (e) {}
  }
  return null;
}

export function telecharger(txt, nom){
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([txt], { type: 'application/octet-stream' }));
  a.download = nom;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export async function enregistrerFichier(txt, nom, titre){
  const f = partagePossible() ? fichierPartageable(txt, nom) : null;
  if (!f){ telecharger(txt, nom); return 'telechargement'; }
  try {
    await navigator.share({ files: [f], title: titre });
    return 'partage';
  } catch (e) {
    if (e && e.name === 'AbortError') return 'renonce';
    telecharger(txt, nom);
    return 'telechargement';
  }
}

