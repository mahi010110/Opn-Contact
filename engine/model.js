import { uid, extractCity, todayISO, fmtDate } from './utils.js';
import { normalizeParcours, parcoursDe, phraseParcours } from './parcours.js';

export const APP_VERSION = '1.0.0';

export const DOMAINS = {
  esn:     { label:'ESN / Services IT',       color:'#4C9FD8' },
  cyber:   { label:'Cybersécurité',           color:'#9B7FD4' },
  cloud:   { label:'Cloud / Hébergeur',       color:'#2FA98C' },
  dsi:     { label:'DSI / Grande entreprise', color:'#D89A3C' },
  public:  { label:'Secteur public',          color:'#D97B54' },
  startup: { label:'Startup / PME tech',      color:'#D56D9B' },
  industrie:{ label:'Industrie / BTP',        color:'#8D6E63' },
  commerce:{ label:'Commerce / Services',     color:'#5C6BC0' },
  sante:   { label:'Santé / Social',          color:'#43A047' },
  autre:   { label:'Autre',                   color:'#8A99A6' }
};
export const STATUSES = {
  todo:   { label:'À contacter', color:'#8A99A6' },
  active: { label:'En cours',    color:'#4C9FD8' },
  reply:  { label:'Réponse',     color:'#9B7FD4' }
};
export const LEGACY_STATUSES = { sent:'active', followup:'active', interview:'reply' };

export const RECHERCHES = {
  stage:      { label: 'Stage',      un: 'un stage',       type: 'stage' },
  alternance: { label: 'Alternance', un: 'une alternance', type: 'alternance' },
  emploi:     { label: 'Emploi',     un: 'un emploi',      type: '' }
};
const ISO_JOUR = /^\d{4}-\d{2}-\d{2}$/;
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet',
              'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const MOIS_COURT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.',
                    'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const jourDe = iso => {
  if (!ISO_JOUR.test(String(iso || ''))) return null;
  const [y, m, d] = iso.split('-').map(Number);
  const t = Date.UTC(y, m - 1, d);
  const u = new Date(t);
  return u.getUTCMonth() === m - 1 && u.getUTCDate() === d ? { y, m, d, t } : null;
};
export function dateLongue(iso, annee = true, court = false){
  const j = jourDe(iso);
  if (!j) return '';
  return (j.d === 1 ? '1er' : String(j.d)) + ' ' + (court ? MOIS_COURT : MOIS)[j.m - 1]
    + (annee ? ' ' + j.y : '');
}
export function dureeRecherche(debut, fin, recherche){
  const a = jourDe(debut), b = jourDe(fin);
  if (!a || !b || b.t < a.t) return null;
  const jours = Math.round((b.t - a.t) / 86400000) + 1;
  const semaines = Math.round(jours / 7);
  if (recherche !== 'alternance' && semaines < 13){
    if (semaines < 1) return jours + ' jour' + (jours > 1 ? 's' : '');
    return semaines + ' semaine' + (semaines > 1 ? 's' : '');
  }
  const mois = Math.max(1, Math.round(jours / 30.44));
  if (mois % 12 === 0) return (mois / 12) + ' an' + (mois > 12 ? 's' : '');
  return mois + ' mois';
}
export const periodeValide = (debut, fin) => !debut || !fin || dureeRecherche(debut, fin, '') !== null;
export function phraseRecherche(p){
  p = p || {};
  const cle = RECHERCHES[p.recherche] ? p.recherche : '';
  const r = RECHERCHES[cle || 'stage'];
  if (!cle) return r.un;
  const d = jourDe(p.debut), f = cle === 'emploi' ? null : jourDe(p.fin);
  const duree = d && f ? dureeRecherche(p.debut, p.fin, cle) : null;
  if (cle === 'stage' && duree)
    return `${r.un} de ${duree}, du ${dateLongue(p.debut, d.y !== f.y)} au ${dateLongue(p.fin)}`;
  if (duree) return `${r.un} de ${duree} à partir du ${dateLongue(p.debut)}`;
  if (d) return `${r.un} à partir du ${dateLongue(p.debut)}`;
  return r.un;
}
const POSTES_DE = { stage: ['stage'], alternance: ['alternance'], emploi: ['cdi', 'cdd'] };
export function prendCeQueJeCherche(c, recherche){
  const voulus = POSTES_DE[recherche];
  const postes = (c && c.positions) || [];
  if (!voulus || !postes.length) return null;
  return postes.some(p => voulus.includes(p));
}
export const PREND_MOT = { stage: 'prend des stagiaires', alternance: 'prend des alternants', emploi: 'recrute' };
export function resumeRecherche(p){
  p = p || {};
  const r = RECHERCHES[p.recherche];
  if (!r) return '';
  const d = jourDe(p.debut), f = p.recherche === 'emploi' ? null : jourDe(p.fin);
  const duree = d && f ? dureeRecherche(p.debut, p.fin, p.recherche) : null;
  if (p.recherche === 'stage' && duree)
    return `${r.label} · ${dateLongue(p.debut, d.y !== f.y, true)} → ${dateLongue(p.fin, true, true)}`;
  if (d) return `${r.label} · ${duree ? duree + ' ' : ''}dès le ${dateLongue(p.debut, true, true)}`;
  return r.label;
}
export function manquesProfil(p){
  p = p || {};
  const out = [];
  if (!String(p.formation || '').trim()) out.push('formation');
  if (!String(p.ecole || '').trim()) out.push('école');
  if (!RECHERCHES[p.recherche]) out.push('ce que tu cherches');
  if (!String(p.email || '').trim()) out.push('email');
  return out;
}
export const emailPlausible = s => /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(String(s || '').trim());
export const CLOSE_REASONS = {
  won:      { label:'Décroché',  color:'#2FA070' },
  rejected: { label:'Refusé',    color:'#D96A74' },
  dropped:  { label:'Abandonné', color:'#8A99A6' }
};
export const POSITIONS = { stage:'Stage', alternance:'Alternance', cdi:'CDI', cdd:'CDD', freelance:'Freelance' };

export const VECU = {
  alternance: { quoi:'Alternance',           label:'J’y ai été en alternance',
                court:'y a été en alternance', tu:'y as été en alternance',   poids:4 },
  stage:      { quoi:'Stage',                label:'J’y ai fait mon stage',
                court:'y a fait son stage',    tu:'y as fait ton stage',      poids:3 },
  entretien:  { quoi:'Entretien',            label:'J’y ai passé un entretien',
                court:'y a passé un entretien', tu:'y as passé un entretien', poids:2 },
  connait:    { quoi:'Je connais quelqu’un', label:'J’y connais quelqu’un',
                court:'y connaît quelqu’un',   tu:'y connais quelqu’un',      poids:1 }
};

const KNOWN_CT = ['id','name','role','email','phone','link','note','conf','extra',
  'activatedAt','src',
  'via', 'accord',
  'pourMoi'];
const KNOWN_C  = ['id','name','city','domain','desc','address','website','techs','positions','siren',
  'process','tips','contacts','lat','lng','vecu','vecuQui','status','notes','appliedAt','nextAction',
  'nextActionText','closedAt','closedReason','nextActionCt',
  'history','verifiedAt','confirmations','demo','createdAt','updatedAt','extra',
  'contact','email','phone'];
export function safeUrl(u){
  u = String(u || '').trim();
  if (!u) return '';
  if (/^https?:\/\//i.test(u)) return u;
  if (/^[\w-]+(\.[\w-]+)+(:\d+)?([\/?#]\S*)?$/i.test(u)) return 'https://' + u;
  return '';
}
const ID_RE = /^[A-Za-z0-9._-]{1,64}$/;
export const safeId = v => (typeof v === 'string' && ID_RE.test(v)) ? v : uid();
export const isoDay = v => { const m = /^(\d{4}-\d{2}-\d{2})(?:$|T)/.exec(String(v || '')); return m ? m[1] : ''; };
const BAD_KEYS = ['__proto__', 'constructor', 'prototype'];
function keepExtra(x, known){
  const base = {};
  const src = (x.extra && typeof x.extra === 'object' && !Array.isArray(x.extra)) ? x.extra : null;
  if (src) for (const k of Object.keys(src)) if (!BAD_KEYS.includes(k)) base[k] = src[k];
  for (const k of Object.keys(x)) if (!known.includes(k) && !BAD_KEYS.includes(k)) base[k] = x[k];
  return Object.keys(base).length ? base : null;
}
export function normalizeContact(x){
  x = x || {};
  const out = {
    id: safeId(x.id),
    name: String(x.name || '').trim(),
    role: String(x.role || '').trim(),
    email: String(x.email || '').trim(),
    phone: String(x.phone || '').trim(),
    link: safeUrl(x.link),
    note: String(x.note || '').trim(),
    conf: (x.conf === 'ok' || x.conf === 'doubt') ? x.conf : ''
  };
  const xe = (x.extra && typeof x.extra === 'object' && !Array.isArray(x.extra)) ? x.extra : {};
  const act = isoDay(x.activatedAt || xe.activatedAt);
  if (act) out.activatedAt = act;
  if (x.src === 'promo' || xe.src === 'promo') out.src = 'promo';
  const via = String(x.via || xe.via || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (via) out.via = via;
  if (via && (x.accord === true || xe.accord === true)) out.accord = true;
  if (x.pourMoi === true || xe.pourMoi === true) out.pourMoi = true;
  const extra = keepExtra(x, KNOWN_CT);
  if (extra){
    delete extra.pourMoi;
    delete extra.activatedAt;
    delete extra.src;
    delete extra.via;
    delete extra.accord;
    if (Object.keys(extra).length) out.extra = extra;
  }
  return out;
}
export const nextActionContact = c =>
  (c && c.nextActionCt && (c.contacts || []).find(t => t.id === c.nextActionCt)) || null;
export function contactHasData(ct){ return !!(ct.name || ct.role || ct.email || ct.phone || ct.link || ct.note); }
export function normalizeCompany(x){
  let contacts = Array.isArray(x.contacts) ? x.contacts.map(normalizeContact) : [];
  if (!contacts.length && (x.contact || x.email || x.phone)){
    contacts = [normalizeContact({ name: x.contact, email: x.email, phone: x.phone })];
  }
  contacts = contacts.filter(contactHasData);
  let status = x.status;
  let closedAt = isoDay(x.closedAt);
  let closedReason = CLOSE_REASONS[x.closedReason] ? x.closedReason : '';
  if (status === 'won' || status === 'rejected'){
    if (!closedReason) closedReason = status === 'won' ? 'won' : 'rejected';
    if (!closedAt) closedAt = x.updatedAt ? new Date(x.updatedAt).toISOString().slice(0,10) : todayISO();
    status = 'reply';
  } else if (LEGACY_STATUSES[status]) status = LEGACY_STATUSES[status];
  const out = {
    id: safeId(x.id),
    name: String(x.name || '').trim(),
    city: String(x.city || '').trim() || extractCity(x.address),
    domain: DOMAINS[x.domain] ? x.domain : 'autre',
    desc: x.desc || '',
    address: x.address || '',
    website: x.website || '',
    techs: x.techs || '',
    positions: Array.isArray(x.positions) ? x.positions.filter(p => POSITIONS[p]) : [],
    process: x.process || '',
    tips: x.tips || '',
    contacts,
    lat: (typeof x.lat === 'number') ? x.lat : null,
    lng: (typeof x.lng === 'number') ? x.lng : null,
    status: STATUSES[status] ? status : 'todo',
    notes: x.notes || '', appliedAt: isoDay(x.appliedAt), nextAction: isoDay(x.nextAction),
    nextActionText: String(x.nextActionText || '').trim(),
    closedAt, closedReason,
    history: Array.isArray(x.history) ? x.history.slice(-40) : [],
    verifiedAt: isoDay(x.verifiedAt),
    confirmations: Number(x.confirmations) || 0,
    demo: !!x.demo,
    createdAt: x.createdAt || Date.now(), updatedAt: x.updatedAt || Date.now()
  };
  const siren = String(x.siren == null ? '' : x.siren).replace(/\s/g, '');
  if (/^\d{9}$/.test(siren)) out.siren = siren;
  if (VECU[x.vecu]){
    out.vecu = x.vecu;
    const qui = String(x.vecuQui || '').trim().slice(0, 40);
    if (qui) out.vecuQui = qui;
  }
  const xe = (x.extra && typeof x.extra === 'object' && !Array.isArray(x.extra)) ? x.extra : {};
  const nact = [x.nextActionCt, xe.nextActionCt]
    .find(v => typeof v === 'string' && ID_RE.test(v));
  if (nact) out.nextActionCt = nact;
  const extra = keepExtra(x, KNOWN_C);
  if (extra){
    delete extra.nextActionCt;
    if (Object.keys(extra).length) out.extra = extra;
  }
  return out;
}
const SIGNATURE = `Bien à vous,
{{moi}}
{{ecole}}
{{tel}} — {{email}}`;
const MODELE_CANDIDATURE = `Bonjour {{contact}},

{{via}}
[Une phrase précise sur ce qu'ils font. Pas « votre entreprise m'intéresse » — ils le lisent dix fois par jour.]

Je suis en {{formation}} et je cherche {{recherche}}.
Rythme : {{rythme}}
Expérience : {{parcours}}
Mon CV : {{cv}}
Je peux passer en parler quand vous voulez.

${SIGNATURE}`;
const CANDIDATURE_6_47 = MODELE_CANDIDATURE.replace('{{via}}\n', '');
const CANDIDATURE_6_31 = CANDIDATURE_6_47.replace('Expérience : {{parcours}}\n', '');
const MODELE_RELANCE = `Bonjour {{contact}},

Je reviens vers vous au sujet de ma candidature.

[Du neuf depuis : un projet fini, une techno apprise, une actu de chez eux. Une relance qui n'apporte rien n'appelle rien.]

Toujours très motivé pour vous rejoindre — je reste dispo.

${SIGNATURE}`;
const MODELES_ANCIENS = {
  'Candidature spontanée': {
    avant: [{ subject: 'Candidature {{type}} {{formation}} — {{moi}}', body: CANDIDATURE_6_47 },
            { subject: 'Candidature {{type}} {{formation}} — {{moi}}', body: CANDIDATURE_6_31 }, { subject: 'Candidature stage {{formation}} — {{moi}}', body: `Bonjour {{contact}},

[Une phrase précise sur ce qu'ils font. Pas « votre entreprise m'intéresse » — ils le lisent dix fois par jour.]

Je suis en {{formation}} et je cherche un stage. Mon CV : {{cv}}
Je peux passer en parler quand vous voulez.

Bien à vous,
{{moi}} — {{tel}} — {{email}}` }],
    apres: { subject: 'Candidature {{type}} {{formation}} — {{moi}}', body: MODELE_CANDIDATURE }
  },
  'Relance': {
    avant: [{ subject: 'Toujours intéressé — {{formation}} chez {{entreprise}}', body: `Bonjour {{contact}},

Je reviens vers vous au sujet de ma candidature pour un stage.

[Du neuf depuis : un projet fini, une techno apprise, une actu de chez eux. Une relance qui n'apporte rien n'appelle rien.]

Toujours très motivé pour vous rejoindre — je reste dispo.

Bien à vous,
{{moi}} — {{tel}} — {{email}}` }],
    apres: { subject: 'Toujours intéressé — {{formation}} chez {{entreprise}}', body: MODELE_RELANCE }
  }
};
export function majModelesDefaut(templates){
  if (!Array.isArray(templates)) return templates;
  return templates.map(t => {
    const m = t && MODELES_ANCIENS[t.name];
    if (!m || !m.avant.some(a => t.subject === a.subject && t.body === a.body)) return t;
    return { ...t, subject: m.apres.subject, body: m.apres.body };
  });
}
export function defaultTemplates(){
  return [
    { id: uid(), name: 'Candidature spontanée', subject: 'Candidature {{type}} {{formation}} — {{moi}}',
      body: MODELE_CANDIDATURE },
    { id: uid(), name: 'Relance', subject: 'Toujours intéressé — {{formation}} chez {{entreprise}}',
      body: MODELE_RELANCE },
    { id: uid(), name: 'Remerciement après entretien', subject: 'Merci pour notre échange — {{moi}}',
      body: `Bonjour {{contact}},

Merci pour le temps que vous m'avez accordé lors de notre entretien. Notre échange a confirmé mon envie de rejoindre {{entreprise}}.

[1 phrase : un point marquant de l'entretien]

Je reste à votre disposition pour toute information complémentaire.

Bien cordialement,
{{moi}} — {{tel}}` }
  ];
}
export const PROMPTS_MAX = 8;
export const PROMPT_MAX_LEN = 4000;
export function defaultPrompts(){
  return [{
    name: 'Mes emails → pistes',
    text: `Voici des emails liés à ma recherche de stage / alternance / emploi :

[colle ici tes emails — expéditeur, objet, corps]

Extrais-en les entreprises et contacts utiles, et rends UNIQUEMENT un JSON valide (aucun texte autour) à ce format exact :
{"v":4,"kind":"share","companies":[{"name":"","city":"","domain":"esn|cyber|cloud|dsi|public|startup|industrie|commerce|sante|autre","desc":"","website":"","techs":"","positions":["stage","alternance","cdi","cdd","freelance"],"process":"","tips":"","contacts":[{"name":"","role":"","email":"","phone":"","link":"","note":""}]}]}

Règles : n'invente rien — champ inconnu = vide ; une entrée par entreprise ; regroupe les contacts d'une même entreprise ; "note" = le contexte de l'échange (ex : « a répondu le 12/06, propose un entretien ») ; ignore newsletters et refus automatiques.

Je collerai ce JSON dans Opn Contact : Ajouter → Recevoir → Texte.`
  }];
}
export function defaultProfile(){
  return { name:'', formation:'', ecole:'', recherche:'', debut:'', fin:'', rythme:'',
           phone:'', email:'', cvUrl:'', portfolio:'', letter:'',
           templates: defaultTemplates(), prompts: defaultPrompts(),
           parcours: [], confirmedIds: [], flags: {}, updatedAt: 0 };
}
export function normalizeProfile(raw){
  const profile = defaultProfile();
  if (raw && typeof raw === 'object')
    for (const k of Object.keys(raw)) if (!BAD_KEYS.includes(k)) profile[k] = raw[k];
  if (!Array.isArray(profile.templates) || !profile.templates.length) profile.templates = defaultTemplates();
  else profile.templates = majModelesDefaut(profile.templates);
  for (const k of ['ecole', 'rythme']) profile[k] = String(profile[k] || '').trim().slice(0, 120);
  if (!RECHERCHES[profile.recherche]) profile.recherche = '';
  for (const k of ['debut', 'fin']) if (!jourDe(profile[k])) profile[k] = '';
  if (!Array.isArray(profile.prompts) || !profile.prompts.length) profile.prompts = defaultPrompts();
  profile.prompts = profile.prompts.slice(0, PROMPTS_MAX).map(p => ({
    name: (String((p && p.name) || '').trim() || 'Prompt').slice(0, 60),
    text: String((p && p.text) || '').slice(0, PROMPT_MAX_LEN)
  }));
  profile.parcours = normalizeParcours(profile.parcours);
  if (!Array.isArray(profile.confirmedIds)) profile.confirmedIds = [];
  if (!profile.flags || typeof profile.flags !== 'object') profile.flags = {};
  profile.updatedAt = Number(profile.updatedAt) || 0;
  return profile;
}
export function pushHist(c, t){
  (c.history = c.history || []).push({ d: todayISO(), t });
  if (c.history.length > 40) c.history = c.history.slice(-40);
}
export function summarizeChanges(before, after){
  const parts = [];
  if (after.status !== before.status && STATUSES[after.status])
    parts.push('Statut → ' + STATUSES[after.status].label);
  if (after.nextAction !== before.nextAction || after.nextActionText !== before.nextActionText){
    if (after.nextAction)
      parts.push('À faire : ' + (after.nextActionText || 'faire le point') + ' — ' + fmtDate(after.nextAction));
    else if (before.nextAction)
      parts.push('Action retirée');
  }
  if (after.notes !== before.notes) parts.push('Notes modifiées');
  return parts.join(' · ');
}
const SEP_AVANT = /[ \t]+[—–·|-][ \t]*\{\{(\w+)\}\}/g;
const SEP_APRES = /\{\{(\w+)\}\}[ \t]*[—–·|-][ \t]+/g;
const ETIQUETTE = /:[ \t]*\{\{(\w+)\}\}[ \t]*$/;
function refermeLigne(ligne, creux){
  if (!/\{\{(\w+)\}\}/.test(ligne)) return ligne;
  const troue = ligne.replace(/\{\{(\w+)\}\}/g, (s, k) => creux(k) ? '' : s) !== ligne;
  if (!troue) return ligne;
  const et = ligne.match(ETIQUETTE);
  if (et && creux(et[1])) return null;
  const out = ligne
    .replace(SEP_AVANT, (s, k) => creux(k) ? '' : s)
    .replace(SEP_APRES, (s, k) => creux(k) ? '' : s)
    .replace(/\{\{(\w+)\}\}/g, (s, k) => creux(k) ? '' : s)
    .replace(/[ \t]+([,.])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .trimEnd();
  return /[\p{L}\p{N}]/u.test(out) ? out : null;
}
const MODELE_PAR_STATUT = { todo: 'Candidature spontanée', active: 'Relance' };
export function modeleConseille(templates, c){
  const nom = MODELE_PAR_STATUT[c && c.status];
  const i = nom ? (templates || []).findIndex(t => t && t.name === nom) : -1;
  return i >= 0 ? i : 0;
}
export function jetonsRecherche(profile, companies){
  const p = profile || {};
  const r = RECHERCHES[p.recherche] || RECHERCHES.stage;
  return {
    ecole: String(p.ecole || '').trim(),
    type: r.type,
    recherche: phraseRecherche(p),
    rythme: p.recherche === 'alternance' ? String(p.rythme || '').trim() : '',
    parcours: phraseParcours(parcoursDe(p, companies))
  };
}
export const TROUS = { formation: 'ta formation', moi: 'ton nom' };
export const phraseVia = ct => !ct || !ct.via ? ''
  : ct.accord ? `${ct.via} vous a parlé de moi.` : `${ct.via} m’a conseillé de vous écrire.`;
export function fillTpl(str, c, ct, profile, { trous = false, companies } = {}){
  const m = {
    entreprise: c.name || '',
    contact: (ct && ct.name) || 'Madame, Monsieur',
    ville: c.city || extractCity(c.address),
    moi: profile.name || '', formation: profile.formation || '',
    tel: profile.phone || '', email: profile.email || '',
    cv: profile.cvUrl || '', portfolio: profile.portfolio || '',
    via: phraseVia(ct),
    ...jetonsRecherche(profile, companies)
  };
  const trou = k => trous && !m[k] && Object.hasOwn(TROUS, k);
  const creux = k => !m[k] && !trou(k);
  return String(str || '')
    .split('\n').map(l => refermeLigne(l, creux)).filter(l => l !== null).join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/\{\{(\w+)\}\}/g, (_, k) => m[k] || (trou(k) ? '[' + TROUS[k] + ']' : ''));
}
export function crochets(texte){
  const out = [];
  for (const m of String(texte || '').matchAll(/\[[^\[\]]{1,400}\]/g))
    out.push({ debut: m.index, fin: m.index + m[0].length, texte: m[0] });
  return out;
}
export function remplirTrous(texte, profile){
  const p = profile || {};
  const v = { formation: String(p.formation || '').trim(), moi: String(p.name || '').trim() };
  let out = String(texte || '');
  for (const [k, mot] of Object.entries(TROUS)) if (v[k]) out = out.split('[' + mot + ']').join(v[k]);
  return out;
}
