
export const DESTINATIONS = Object.freeze([
  Object.freeze({ id: 'aujourdhui', titre: 'Aujourd’hui' }),
  Object.freeze({ id: 'pistes', titre: 'Mes pistes' }),
  Object.freeze({ id: 'echanger', titre: 'Échanger' }),
  Object.freeze({ id: 'moi', titre: 'Moi' })
]);
export const ACCUEIL = 'aujourdhui';

export function navigation(){
  return { ids: ['aujourdhui', 'pistes', 'echanger', 'moi'], alias: { reseau: 'echanger' } };
}
export function routeDe(hash){
  return String(hash || '').replace(/^#\/?/, '').replace(/[/?].*$/, '').toLowerCase();
}

export function destination(hash, { ids = navigation().ids, alias = {} } = {}){
  let r = routeDe(hash);
  const vus = new Set();
  let ancienne = false;
  while (!ids.includes(r) && Object.prototype.hasOwnProperty.call(alias, r) && !vus.has(r)){
    vus.add(r);
    r = alias[r];
    ancienne = true;
  }
  if (!ids.includes(r)) return { id: ACCUEIL, ancienne: false };
  return { id: r, ancienne };
}

export function titreDe(id, liste = DESTINATIONS){
  const d = liste.find(x => x.id === id);
  return d ? d.titre : '';
}
