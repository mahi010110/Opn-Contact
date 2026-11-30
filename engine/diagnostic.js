import { fmtSize } from './utils.js';

const NAVIGATEURS = [
  [/\bedg(?:e|a|ios)?\/(\d+)/i, 'Edge'],
  [/\bopr\/(\d+)/i, 'Opera'],
  [/\bsamsungbrowser\/(\d+)/i, 'Samsung Internet'],
  [/\b(?:firefox|fxios)\/(\d+)/i, 'Firefox'],
  [/\b(?:chrome|crios)\/(\d+)/i, 'Chrome'],
  [/\bversion\/(\d+)[\d.]*\s+(?:mobile\/\S+\s+)?safari/i, 'Safari']
];
export function browserFromUA(ua){
  const s = String(ua || '');
  for (const [re, nom] of NAVIGATEURS){
    const m = s.match(re);
    if (m) return { nom, version: m[1] };
  }
  return { nom: 'inconnu', version: '' };
}

const SYSTEMES = [
  [/\bandroid\b/i, 'Android'],
  [/\b(?:iphone|ipad|ipod)\b/i, 'iOS'],
  [/\bwindows nt\b/i, 'Windows'],
  [/\bmac os x\b/i, 'macOS'],
  [/\bcros\b/i, 'ChromeOS'],
  [/\b(?:linux|x11)\b/i, 'Linux']
];
export function systemFromUA(ua){
  const s = String(ua || '');
  for (const [re, nom] of SYSTEMES) if (re.test(s)) return nom;
  return 'inconnu';
}

const STOCKAGE = {
  hote: 'stockage hôte',
  idb: 'IndexedDB',
  local: 'localStorage',
  cache: 'Cache API',
  memory: 'mémoire (rien ne survit)'
};

const n = v => Number(v) || 0;
const compte = a => (Array.isArray(a) ? a.length : 0);

function poids(x){
  let o = 0;
  for (const part of [x.companies, x.orphans, x.tombs, x.journal, x.profile]){
    if (part == null) continue;
    try { o += JSON.stringify(part).length; } catch (e) {}
  }
  return o;
}

export function diagnosticData(x){
  x = x || {};
  const nav = browserFromUA(x.ua);
  const companies = Array.isArray(x.companies) ? x.companies : [];
  const documents = Array.isArray(x.documents) ? x.documents : [];
  const profile = x.profile || {};
  return {
    navigateur: nav.nom + (nav.version ? ' ' + nav.version : ''),
    systeme: systemFromUA(x.ua),
    langue: String(x.langue || '').slice(0, 5),
    largeur: n(x.largeur),
    hauteur: n(x.hauteur),
    installee: !!x.installee,
    theme: x.theme === 'dark' ? 'sombre' : 'clair',
    enLigne: x.enLigne !== false,
    stockage: STOCKAGE[x.backend] || STOCKAGE.memory,
    octets: poids(x),
    pistes: companies.length,
    contacts: companies.reduce((t, c) => t + compte(c && c.contacts), 0),
    arattacher: compte(x.orphans),
    suppressions: compte(x.tombs),
    documents: documents.length,
    octetsDocs: documents.reduce((t, d) => t + n(d && d.size), 0),
    modeles: compte(profile.templates),
    journal: compte(x.journal),
    protection: !!x.protection,
    relie: !!x.relie,
    relais: n(x.relais && x.relais.total),
    relaisJoints: n(x.relais && x.relais.open),
    relaisVivants: n(x.relais && x.relais.vivants),
    relaisRefus: n(x.relais && x.relais.refus),
    relaisMuets: n(x.relais && x.relais.muets),
    echec: String((x.echec || '')).slice(0, 20)
  };
}

export function diagnosticText(d){
  d = d || {};
  const ecran = d.largeur + '×' + d.hauteur;
  const taille = o => (o ? fmtSize(o) : '0 Ko');
  return [
    `Appareil : ${d.navigateur} · ${d.systeme} · ${ecran} · ${d.langue}`,
    `Affichage : ${d.installee ? 'installée' : 'onglet'} · thème ${d.theme} · ` +
      (d.enLigne ? 'en ligne' : 'hors ligne'),
    `Stockage : ${d.stockage} · ${taille(d.octets)} · ` +
      (d.protection ? 'protection activée' : 'sans protection') + ' · ' +
      (d.relie ? 'appareils reliés' : 'appareils non reliés'),
    `Transport : ${d.relais} relais · ${d.relaisJoints} joint(s) · ` +
      `${d.relaisVivants} qui porte(nt)` +
      (d.relaisRefus ? ` · ${d.relaisRefus} qui refuse(nt) de relayer` : '') +
      (d.relaisMuets ? ` · ${d.relaisMuets} qui avale(nt) en silence` : '') +
      (d.echec ? ` · dernier échec : ${d.echec}` : ''),
    `Suivi : ${d.pistes} piste(s) · ${d.contacts} contact(s) · ` +
      `${d.arattacher} à rattacher · ${d.suppressions} suppression(s)`,
    `Documents : ${d.documents} (${taille(d.octetsDocs)}) · ` +
      `${d.modeles} modèle(s) · journal ${d.journal} ligne(s)`
  ].join('\n');
}
