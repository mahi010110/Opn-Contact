const SEUIL = 120;

export function amenerDansFeuille(el){
  const b = el && el.closest && el.closest('.modal-b');
  if (!b) return;
  const r = el.getBoundingClientRect(), z = b.getBoundingClientRect();
  if (r.bottom > z.bottom - 8) b.scrollTop += Math.min(r.bottom - z.bottom + 8, r.top - z.top - 8);
  else if (r.top < z.top + 8) b.scrollTop -= z.top + 8 - r.top;
}

export function suivreZoneVisible(){
  const vv = window.visualViewport;
  if (!vv) return;
  const racine = document.documentElement;
  let raf = 0, ouvert = false;
  const maj = () => {
    raf = 0;
    const couvert = window.innerHeight - vv.height - vv.offsetTop;
    const etait = ouvert;
    ouvert = vv.scale <= 1.01 && couvert > SEUIL;
    racine.classList.toggle('clavier-ouvert', ouvert);
    if (ouvert){
      racine.style.setProperty('--zone-top', Math.max(0, Math.round(vv.offsetTop)) + 'px');
      racine.style.setProperty('--zone-h', Math.round(vv.height) + 'px');
    } else {
      racine.style.removeProperty('--zone-top');
      racine.style.removeProperty('--zone-h');
    }
    if (ouvert && !etait) requestAnimationFrame(() => amenerDansFeuille(document.activeElement));
  };
  const planifier = () => { if (!raf) raf = requestAnimationFrame(maj); };
  vv.addEventListener('resize', planifier);
  vv.addEventListener('scroll', planifier);
  maj();
}
