import { esc, normName, extractCity, surUnRang, distKm, todayISO, localISO } from './engine/utils.js';
import { KDF_ITER, encryptOC2, decryptOC2, deriveKey, bytesToB64,
         fnv, ocKeystream, unsealOC1 } from './engine/crypto.js';
import { APP_VERSION, VECU, normalizeCompany, normalizeContact, normalizeProfile, pushHist,
         fillTpl, CLOSE_REASONS, TROUS, crochets, remplirTrous, safeUrl, summarizeChanges,
         RECHERCHES, dateLongue, dureeRecherche, periodeValide, phraseRecherche,
         resumeRecherche, manquesProfil, emailPlausible, majModelesDefaut,
         defaultTemplates, prendCeQueJeCherche, PREND_MOT, modeleConseille, PROMPTS_MAX,
         PROMPT_MAX_LEN, nextActionContact } from './engine/model.js';
import { communityView, parseInput, sharePayload, fullPayload, encodeOCQ, splitOCQ,
         makeOCQJoiner, OCQP_CHUNK, makeRdvCode, rdvNorm, rdvWrap, rdvParse, linkWrap,
         linkParse } from './engine/exchange.js';
import { findMatch, mergeIncoming, contactKey } from './engine/merge.js';
import { syncMerge, mergeTombs, TOMBS_MAX } from './engine/sync.js';
import { filterCompanies, filterOrphans, searchHint, NATURAL_DIR } from './engine/filter.js';
import { scoreOf } from './engine/score.js';
import { DATA_KEY, PROFILE_KEY, JOURNAL_KEY, ORPHANS_KEY, TOMBS_KEY, SYNC_KEY,
         RELAYS_KEY, TURN_KEY, DEVICE_KEY, DEVICES_KEY, PROMO_KEY, VAULT_KEY,
         ANALYSIS_KEY, VUS_KEY, RESEAU_KEY, GROUPES_KEY, MESSAGES_KEY, FILS_KEY, BROUILLONS_KEY, MOI_KEY, SEALABLE, THEME_KEY, VIEW_KEY, OLD_V2, OLD_V1, CLES_A_EFFACER,
         PREVERSION_KEY,
         kvGet, kvSet, kvDel, vaultActive, vaultDetach, vaultReseal } from './engine/storage.js';
import { DESTINATIONS, ACCUEIL, routeDe, destination, titreDe, navigation } from './engine/destinations.js';
import { causeLiaison, relayTally, liaisonStage, parseTurn, turnText, TURN_MAX, RELAIS_DEFAUT } from './engine/transport.js';
import { clePortage, sceller as scellerPortage, ouvrir as ouvrirPortageMsg, decouper, rassembler, recolte,
         PORTAGE_PART, PORTAGE_PARTS_MAX, makeCleEchange, cleEntre, decouperScelle, rassemblerScelle } from './engine/portage.js';
import { VAULT_WORDS, PHRASE_LEN, makeVaultPhrase, normVaultPhrase, phraseUnknownWords,
         createVault, unlockWithPin, unlockWithPhrase, unlockWithPrf,
         setPin, addPrfWrap, rotateVault,
         rotateVaultResumable, prevKeyOf, clearPrev,
         sealValue, openValue, isSealed } from './engine/vault.js';
import { edAvailable, makeDeviceKeys, recoveryKeys, ringInit, ringAddDevice,
         ringCommand, ringTransfer, ringRecover, ringRekey, ringRename, nomAppareil,
         mergeRing, actionsFor, verifyRing, deviceIn } from './engine/ring.js';
import { dueFollowups, contactFromSignature, exchangeLog, nextActionSuggestions,
         silentPistes, derniereTrace, recuesDormantes, jamaisDonnees, canalCourt,
         SILENCE_RELANCE, SILENCE_DERNIERE, SILENCE_TROP_TARD, sansFilet, FILET_MIN_PISTES,
         FILET_JOURS, aDemarrer } from './engine/assist.js';
import { rappelICS, lienAgendaGoogle, formeAgenda, RAPPEL_HEURE } from './engine/agenda.js';
import { normalizeParcours, parcoursDe, periodeParcours, phraseParcours, PARCOURS_MAX } from './engine/parcours.js';
import { interpreter, retirer, remplacer, chercherPistes, raisonDe, propositions, elargir,
         contexteRecherche, deptDuCp, villeFrequente, metierDuMoment, fraicheur,
         correction, fautes, fautesPermises } from './engine/requete.js';
import { browserFromUA, systemFromUA, diagnosticData, diagnosticText } from './engine/diagnostic.js';

export async function runSelfTests(){
  const R = [];
  const eq = (a, b) => {
    if (JSON.stringify(a) !== JSON.stringify(b))
      throw new Error(`attendu ${JSON.stringify(b)}, obtenu ${JSON.stringify(a)}`);
  };
  const ok = v => { if (!v) throw new Error('condition fausse'); };
  const tests = {
    'esc neutralise le HTML': () =>
      eq(esc('<b a="1">&\''), '&lt;b a=&quot;1&quot;&gt;&amp;&#39;'),
    'normName : accents & ponctuation': () =>
      eq(normName('Éco-Truc & Cie'), 'ecotruccie'),
    'extractCity retire le code postal': () =>
      eq(extractCity('12 rue X, 59000 Lille'), 'Lille'),
    'extractCity lit la dernière ligne d’une adresse multi-ligne': () =>
      eq(extractCity('12 rue du Rempart Saint-Étienne\n31000 Toulouse'), 'Toulouse'),
    'extractCity : une ligne vide en fin ne décale rien': () =>
      eq(extractCity('12 rue X\n59000 Lille\n\n'), 'Lille'),
    'extractCity : le cas d’UNE ligne ne bouge pas': () =>
      eq(extractCity('12 rue X, 59000 Lille'), extractCity('12 rue X, 59000 Lille')),
    'surUnRang recolle les lignes par une virgule': () =>
      eq(surUnRang('12 rue du Rempart\n31000 Toulouse'), '12 rue du Rempart, 31000 Toulouse'),
    'surUnRang laisse une valeur d’une ligne intacte': () =>
      eq(surUnRang('12 rue X, 59000 Lille'), '12 rue X, 59000 Lille'),
    'surUnRang ne rend rien pour du vide': () => eq(surUnRang('\n  \n'), ''),
    'distKm Paris–Lille ≈ 204': () =>
      ok(Math.abs(distKm(48.8566, 2.3522, 50.6329, 3.0573) - 204) < 8),
    'OC2 : aller-retour (format versionné)': async () => {
      const src = { a: 1, t: 'héllo' };
      const enc = await encryptOC2(src, 'mdp');
      ok(enc.startsWith('OC2.1.' + KDF_ITER + '.'));
      eq(await decryptOC2(enc, 'mdp'), src);
    },
    'OC2 : rejette un mauvais mot de passe': async () => {
      const enc = await encryptOC2({ a: 1 }, 'bon');
      try { await decryptOC2(enc, 'mauvais'); throw new Error('accepté !'); }
      catch (e) { eq(e.message, 'motdepasse'); }
    },
    'OC2 : lit l’ancien format v3 (150 000 it.)': async () => {
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const key = await deriveKey('x', salt, 150000);
      const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode('{"k":9}')));
      const legacy = 'OC2.' + bytesToB64(salt) + '.' + bytesToB64(iv) + '.' + bytesToB64(ct);
      eq(await decryptOC2(legacy, 'x'), { k: 9 });
    },
    'OC1 : lecture compatible': () => {
      const data = new TextEncoder().encode('{"companies":[]}');
      const ks = ocKeystream(fnv('OpenContact·communauté·v1'), data.length);
      const out = new Uint8Array(data.length);
      for (let i = 0; i < data.length; i++) out[i] = data[i] ^ ks[i];
      const body = bytesToB64(out);
      eq(unsealOC1('OC1.' + fnv(body).toString(16) + '.' + body), { companies: [] });
    },
    'OCR1 : code de rendez-vous — généré, encapsulé, relu': () => {
      const code = makeRdvCode();
      ok(/^[a-z2-9]{5}-[a-z2-9]{5}$/.test(code));
      eq(rdvParse(rdvWrap(code)), rdvNorm(code));
      eq(rdvParse('OCR1. K7M3P-9XQ2F '), 'k7m3p9xq2f');
      eq(rdvParse('OCQ1.abc'), null);
      eq(linkParse(linkWrap('k7m3p-9xq2f')), 'k7m3p-9xq2f');
      eq(linkParse(' OCL1.K7M3P-9XQ2F '), 'k7m3p-9xq2f');
      eq(linkParse(rdvWrap('k7m3p9xq2f')), null);
      eq(rdvParse(linkWrap('k7m3p-9xq2f')), null);
      eq(linkParse('OCL1.'), null);
      eq(linkParse('OCL1.-abc'), null);
      eq(linkParse('n’importe quoi'), null);
      eq(rdvNorm('hello'), '');
    },
    'normalizeCompany : héritage v1, domaine inconnu, extra (D3)': () => {
      const c = normalizeCompany({ name: 'X', contact: 'Ana', email: 'a@b.fr', domain: 'zzz', champFutur: 42 });
      eq(c.domain, 'autre');
      eq(c.contacts.length, 1);
      eq(c.contacts[0].email, 'a@b.fr');
      eq(c.extra, { champFutur: 42 });
    },
    'les champs privés d’une version antérieure (pourMoi, suite, offre) ne sortent dans aucun partage': () => {
      const c = normalizeCompany({ id: 'p1', name: 'Kiabi', status: 'active', suite: { quoi: 'x' }, offre: { poste: 'Admin' },
        contacts: [{ id: 'c1', name: 'Julie', email: 'j@k.test', pourMoi: true }, { id: 'c2', name: 'Marc', email: 'm@k.test' }] });
      eq(c.contacts.find(t => t.id === 'c1').pourMoi, true);
      ok(!(c.contacts.find(t => t.id === 'c1').extra || {}).pourMoi);
      const v = communityView(c);
      eq(v.contacts.map(t => t.name), ['Marc']);
      ok(!JSON.stringify(v).includes('Admin') && !JSON.stringify(v).includes('"suite"') && !JSON.stringify(v).includes('pourMoi'));
      const c2 = normalizeCompany({ id: 'p2', name: 'Advens', contacts: [{ id: 'c3', name: 'Léa', extra: { pourMoi: true } }] });
      eq(communityView(c2).contacts.length, 0);
    },
    'communityView : aucune fuite privée': () => {
      const v = communityView(normalizeCompany({
        name: 'X', status: 'active', notes: 'secret',
        appliedAt: '2026-01-01', nextAction: '2026-02-01', nextActionText: 'Relancer',
        closedAt: '2026-03-01', closedReason: 'dropped',
        history: [{ d: '2026-01-01', t: 'x' }]
      }));
      for (const k of ['status', 'notes', 'appliedAt', 'nextAction', 'nextActionText',
                       'closedAt', 'closedReason', 'history', 'id', 'demo']) ok(!(k in v));
    },
    'contact : champs d’action optionnels — absents quand vides, gardés quand posés': () => {
      const nu = normalizeContact({ name: 'A' });
      ok(!('activatedAt' in nu)); ok(!('src' in nu));
      const on = normalizeContact({ name: 'A', activatedAt: '2026-07-01T10:00:00Z', src: 'promo' });
      eq(on.activatedAt, '2026-07-01');
      eq(on.src, 'promo');
      ok(!('activatedAt' in normalizeContact({ name: 'A', activatedAt: 'zzz' })));
      ok(!('src' in normalizeContact({ name: 'A', src: 'autre' })));
      const c = normalizeCompany({ name: 'X', nextActionCt: 'ct_1', contacts: [{ id: 'ct_1', name: 'A' }] });
      eq(c.nextActionCt, 'ct_1');
      ok(!('nextActionCt' in normalizeCompany({ name: 'X' })));
      ok(!('nextActionCt' in normalizeCompany({ name: 'X', nextActionCt: '"><b>' })));
      ok(nextActionContact(c) === c.contacts[0]);
      eq(nextActionContact(normalizeCompany({ name: 'X', nextActionCt: 'ct_9' })), null);
    },
    'contact : migration en lecture — les champs remontent d’extra (vieil appareil)': () => {
      const ct = normalizeContact({ name: 'A', extra: { activatedAt: '2026-06-01', src: 'promo', garde: 1 } });
      eq(ct.activatedAt, '2026-06-01'); eq(ct.src, 'promo'); eq(ct.extra, { garde: 1 });
      const c = normalizeCompany({ name: 'X', extra: { nextActionCt: 'ct_9', garde: 2 } });
      eq(c.nextActionCt, 'ct_9'); eq(c.extra, { garde: 2 });
      ok(!('extra' in normalizeContact({ name: 'A', extra: { src: 'promo' } })));
    },
    'communityView ne fuit rien — champs et doublons d’extra purgés': () => {
      const v = communityView({ name: 'X', nextActionCt: 'ct_1',
        extra: { nextActionCt: 'ct_1', garde: 1 },
        contacts: [{ name: 'Ana', activatedAt: '2026-06-01', src: 'promo',
                     extra: { activatedAt: '2026-06-01', src: 'promo', garde: 2 } }] });
      ok(!('nextActionCt' in v)); eq(v.extra, { garde: 1 });
      ok(!('activatedAt' in v.contacts[0])); ok(!('src' in v.contacts[0]));
      eq(v.contacts[0].extra, { garde: 2 });
    },
    'fusion — activation entrante vidée, contact reçu marqué « promo »': () => {
      const comps = [normalizeCompany({ name: 'Alpha', city: 'Lille',
        contacts: [{ name: 'Ana', email: 'ana@x.fr', activatedAt: '2026-05-01' }] })];
      mergeIncoming([
        { name: 'Alpha', city: 'Lille', contacts: [
          { name: 'Ana', email: 'ana@x.fr', activatedAt: '2026-06-15' },
          { name: 'Rémi', email: 'remi@x.fr', activatedAt: '2026-06-15' }] },
        { name: 'Beta', nextActionCt: 'ct_1', contacts: [{ name: 'Zoé', email: 'z@x.fr', activatedAt: '2026-01-01' }] }
      ], comps);
      const a = comps[0], b = comps[1];
      eq(a.contacts[0].activatedAt, '2026-05-01');
      ok(!('src' in a.contacts[0]));
      ok(!a.contacts[1].activatedAt);
      eq(a.contacts[1].src, 'promo');
      ok(!b.nextActionCt);
      ok(!b.contacts[0].activatedAt); eq(b.contacts[0].src, 'promo');
    },
    'statuts : migration v5 → 3 crans + clôture': () => {
      eq(normalizeCompany({ name: 'X', status: 'sent' }).status, 'active');
      eq(normalizeCompany({ name: 'X', status: 'followup' }).status, 'active');
      eq(normalizeCompany({ name: 'X', status: 'interview' }).status, 'reply');
      eq(normalizeCompany({ name: 'X', status: 'inconnu' }).status, 'todo');
      const won = normalizeCompany({ name: 'X', status: 'won', updatedAt: Date.UTC(2026, 0, 15) });
      eq(won.closedReason, 'won'); eq(won.closedAt, '2026-01-15'); eq(won.status, 'reply');
      const rej = normalizeCompany({ name: 'X', status: 'rejected' });
      eq(rej.closedReason, 'rejected'); ok(!!rej.closedAt);
      const c = normalizeCompany({ name: 'X', status: 'active', closedReason: 'dropped', closedAt: '2026-02-02' });
      eq(c.status, 'active'); eq(c.closedReason, 'dropped'); eq(c.closedAt, '2026-02-02');
      eq(normalizeCompany({ name: 'X', closedReason: 'zzz' }).closedReason, '');
    },
    'findMatch : même ville = fusion, ville ≠ = nouvelle': () => {
      const comps = [normalizeCompany({ name: 'Capgemini', city: 'Lille' })];
      ok(findMatch({ name: 'capgemini', city: 'LILLE' }, comps) === comps[0]);
      ok(findMatch({ name: 'Capgemini', city: 'Paris' }, comps) === null);
    },
    'findMatch : homonymes ambigus → nouvelle piste (B8)': () => {
      const two = [
        normalizeCompany({ name: 'Capgemini', city: 'Lille' }),
        normalizeCompany({ name: 'Capgemini', city: 'Paris' })
      ];
      ok(findMatch({ name: 'Capgemini' }, two) === null);
      const one = [normalizeCompany({ name: 'Capgemini', city: 'Lille' })];
      ok(findMatch({ name: 'Capgemini' }, one) === one[0]);
    },
    'fusion : complète sans écraser · conflits (D2) · ✓→? (S5) · privé exclu': () => {
      const comps = [normalizeCompany({
        name: 'Alpha', city: 'Lille', desc: 'garde-moi',
        contacts: [{ name: 'Ana', email: 'ana@x.fr' }]
      })];
      const st = mergeIncoming([
        { name: 'Alpha', city: 'Lille', desc: 'autre desc', techs: 'Azure',
          contacts: [
            { name: 'Ana Dupont', email: 'ana@x.fr', phone: '0601', conf: 'ok' },
            { name: 'Rémi', email: 'remi@x.fr', conf: 'ok' }
          ] },
        { name: 'Beta', status: 'won', notes: 'privé du voisin',
          nextActionText: 'Relancer', nextAction: '2026-01-01', closedReason: 'dropped' }
      ], comps);
      const a = comps[0], b = comps[1];
      eq(st.addedC, 1); eq(st.enriched, 1); eq(st.addedCt, 1); eq(st.conflicts, 2);
      eq(a.desc, 'garde-moi'); eq(a.techs, 'Azure');
      eq(a.contacts[0].name, 'Ana'); eq(a.contacts[0].phone, '0601');
      eq(a.contacts[0].conf, 'doubt'); eq(a.contacts[1].conf, 'doubt');
      eq(b.status, 'todo'); eq(b.notes, '');
      eq(b.nextAction, ''); eq(b.nextActionText, '');
      eq(b.closedAt, ''); eq(b.closedReason, '');
    },
    'parseInput : garde-fous de taille (D4)': async () => {
      try { await parseInput('x'.repeat(4000001)); throw new Error('accepté !'); }
      catch (e) { eq(e.message, 'troplourd'); }
      const many = JSON.stringify({ companies: Array.from({ length: 2001 }, (_, i) => ({ name: 'c' + i })) });
      try { await parseInput(many); throw new Error('accepté !'); }
      catch (e) { eq(e.message, 'tropdepistes'); }
    },
    'parseInput : un fichier qui n’est pas un .oc rend « format », jamais l’erreur brute': async () => {
      for (const brut of ['%PDF-1.4\n%âãÏÓ\n1 0 obj', 'bonjour', '{ "companies": [', '\u0089PNG\r\n']){
        try { await parseInput(brut); throw new Error('accepté : ' + brut); }
        catch (e) { eq(e.message, 'format'); }
      }
    },

    'OC2 : contenu altéré → refusé (tag GCM)': async () => {
      const enc = await encryptOC2({ a: 1 }, 'mdp');
      const p = enc.split('.');
      const ct = Array.from(atob(p[5]), ch => ch.charCodeAt(0));
      ct[0] ^= 0xFF;
      p[5] = btoa(String.fromCharCode.apply(null, ct));
      try { await decryptOC2(p.join('.'), 'mdp'); throw new Error('accepté !'); }
      catch (e) { eq(e.message, 'motdepasse'); }
    },
    'OCQ1 : bombe de décompression → refusée (troplourd)': async () => {
      if (typeof CompressionStream === 'undefined') return;
      const raw = new TextEncoder().encode('"' + 'x'.repeat(4200000) + '"');
      const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'));
      const u8 = new Uint8Array(await new Response(stream).arrayBuffer());
      ok(u8.length < 100000);
      const b64url = bytesToB64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      try { await parseInput('OCQ1.' + b64url); throw new Error('accepté !'); }
      catch (e) { eq(e.message, 'troplourd'); }
    },
    'sécurité : un id piégé est régénéré, un id normal est gardé (S2)': () => {
      eq(normalizeCompany({ name: 'X', id: 'c_abc_12345' }).id, 'c_abc_12345');
      const evil = normalizeCompany({ name: 'X', id: '"><img src=x onerror=alert(1)>' });
      ok(/^[A-Za-z0-9._-]{1,64}$/.test(evil.id));
      const ct = normalizeContact({ name: 'A', id: '"><b>' });
      ok(/^[A-Za-z0-9._-]{1,64}$/.test(ct.id));
    },
    'sécurité : une date piégée est vidée, une date ISO passe (S3)': () => {
      const c = normalizeCompany({ name: 'X', nextAction: '<img src=x>', appliedAt: 'zzz',
        closedAt: '2026-01-05T10:00:00Z', closedReason: 'won', verifiedAt: '2026-02-03' });
      eq(c.nextAction, ''); eq(c.appliedAt, '');
      eq(c.closedAt, '2026-01-05');
      eq(c.verifiedAt, '2026-02-03');
      eq(normalizeCompany({ name: 'X', nextAction: '2026-03-01' }).nextAction, '2026-03-01');
    },
    'sécurité : « __proto__ » reçu = donnée ignorée, jamais un détournement (S4)': () => {
      const evil = JSON.parse('{"name":"X","futur":1,"__proto__":{"pwned":1},"extra":{"__proto__":{"pwned":2},"garde":3}}');
      const c = normalizeCompany(evil);
      ok(!('pwned' in {}));
      ok(!('pwned' in c));
      eq(c.extra.futur, 1); eq(c.extra.garde, 3);
      ok(!Object.keys(c.extra).includes('__proto__'));
      const p = normalizeProfile(JSON.parse('{"name":"Moi","__proto__":{"pwned":4}}'));
      ok(!('pwned' in {}));
      eq(p.name, 'Moi');
      const r = syncMerge({ companies: [{ id: '__proto__', name: 'Y', updatedAt: 5 }],
                            tombs: [{ id: '__proto__', t: 1 }] },
                          { companies: [], tombs: [] });
      ok(!('pwned' in {}));
      eq(r.companies.length, 1);
      eq(r.companies[0].name, 'Y');
    },

    'transport : causeLiaison nomme la panne, et se tait quand elle ne sait pas': () => {
      eq(causeLiaison({ error: 'incorrect room password when decrypting offer' }), 'motdepasse');
      eq(causeLiaison({ error: 'incorrect room password when decrypting answer' }), 'motdepasse');
      eq(causeLiaison({ error: 'could not connect to peer abc after exchanging SDP; '
        + 'configure TURN servers with turnConfig or rtcConfig.iceServers' }), 'sansturn');
      eq(causeLiaison({ error: 'could not connect to peer abc after exchanging SDP; '
        + 'check that your TURN server URLs and credentials are reachable by both peers' }), 'turnmuet');
      eq(causeLiaison('incorrect room password when decrypting offer'), 'motdepasse');
      eq(causeLiaison({ error: 'quelque chose de neuf' }), 'inconnu');
      eq(causeLiaison(null), 'inconnu');
      eq(causeLiaison(undefined), 'inconnu');
      eq(causeLiaison({}), 'inconnu');
    },
    'transport : relayTally compte les sockets par état, ET ceux qui PORTENT': () => {
      const vide = { total: 0, open: 0, pending: 0, vivants: 0, refus: 0, muets: 0 };
      eq(relayTally(null), vide);
      eq(relayTally({}), vide);
      const socks = { a: { readyState: 1 }, b: { readyState: 0 }, c: { readyState: 3 }, d: null };
      eq(relayTally(socks), { total: 3, open: 1, pending: 1, vivants: 1, refus: 0, muets: 0 });
      eq(relayTally(socks, new Set(), new Set(), new Set()),
         { total: 3, open: 1, pending: 1, vivants: 0, refus: 0, muets: 0 });
      eq(relayTally(socks, new Set(['a']), new Set(), new Set()),
         { total: 3, open: 1, pending: 1, vivants: 1, refus: 0, muets: 1 });
      eq(relayTally(socks, new Set(['a'])), { total: 3, open: 1, pending: 1, vivants: 1, refus: 0, muets: 0 });
      eq(relayTally({ z: { readyState: 3 } }, new Set(['z'])),
         { total: 1, open: 0, pending: 0, vivants: 0, refus: 0, muets: 0 });
    },
    'transport : AVALER EN SILENCE n’est ni répondre ni refuser': () => {
      const socks = { a: { readyState: 1 }, b: { readyState: 1 } };
      const avale = relayTally(socks, new Set(['a', 'b']), new Set(), new Set());
      eq(avale, { total: 2, open: 2, pending: 0, vivants: 2, refus: 0, muets: 2 });
      eq(liaisonStage({ peers: 0, exchanged: false, rtcFail: false, graceOver: true,
                        relays: avale }), 'wait');
      eq(liaisonStage({ peers: 0, exchanged: false, rtcFail: false, graceOver: true,
                        relays: relayTally(socks, new Set(['a', 'b']), new Set(['a', 'b']), new Set()) }), 'norelay');
    },
    'transport : RÉPONDRE N’EST PAS RELAYER — un relais qui refuse ne vit pas': () => {
      const socks = { a: { readyState: 1 }, b: { readyState: 1 } };
      const ont = new Set(['a', 'b']);
      eq(relayTally(socks, ont), { total: 2, open: 2, pending: 0, vivants: 2, refus: 0, muets: 0 });
      eq(relayTally(socks, ont, new Set(['a']), ont),
         { total: 2, open: 2, pending: 0, vivants: 2, refus: 0, muets: 0 });
      eq(relayTally(socks, ont, new Set(['a']), new Set(['b'])),
         { total: 2, open: 2, pending: 0, vivants: 1, refus: 1, muets: 0 });
      eq(relayTally(socks, ont, new Set(['a', 'b']), new Set()),
         { total: 2, open: 2, pending: 0, vivants: 0, refus: 2, muets: 0 });
      eq(liaisonStage({ peers: 0, exchanged: false, rtcFail: false, graceOver: true,
                        relays: { total: 2, open: 2, vivants: 0, refus: 2 } }), 'norelay');
      eq(relayTally({ z: { readyState: 0 } }, new Set(['z']), new Set(['z'])),
         { total: 1, open: 0, pending: 1, vivants: 0, refus: 0, muets: 0 });
    },
    'transport : des sockets ouverts mais muets ne sont pas une attente': () => {
      const base = { peers: 0, exchanged: false, rtcFail: false, graceOver: true };
      eq(liaisonStage({ ...base, relays: { total: 9, open: 7, vivants: 0 } }), 'norelay');
      eq(liaisonStage({ ...base, graceOver: false, relays: { total: 9, open: 7, vivants: 0 } }),
         'connecting');
      eq(liaisonStage({ ...base, relays: { total: 9, open: 7, vivants: 1 } }), 'wait');
      eq(liaisonStage({ ...base, peers: 1, exchanged: true,
        relays: { total: 9, open: 7, vivants: 0 } }), 'on');
    },
    'transport : la salle seule ne vaut jamais « à jour »': () => {
      const base = { relays: { total: 5, open: 0 }, peers: 0, exchanged: false, rtcFail: false, graceOver: false };
      eq(liaisonStage(base), 'connecting');
      eq(liaisonStage({ ...base, graceOver: true }), 'norelay');
      eq(liaisonStage({ ...base, relays: { total: 5, open: 2 } }), 'wait');
      eq(liaisonStage({ ...base, relays: { total: 5, open: 2 }, rtcFail: true }), 'rtcfail');
      eq(liaisonStage({ ...base, rtcFail: true, graceOver: true }), 'norelay');
      eq(liaisonStage({ ...base, relays: { total: 5, open: 2 }, peers: 1 }), 'link');
      eq(liaisonStage({ ...base, relays: { total: 5, open: 2 }, peers: 1, exchanged: true }), 'on');
    },
    'transport : la liste de relais garde son ancrage et sa largeur': () => {
      for (const r of ['wss://nostr-relay.corb.net', 'wss://nostr.sathoarder.com'])
        eq(RELAIS_DEFAUT.includes(r), true);
      eq(RELAIS_DEFAUT.length > 5, true);
      eq(RELAIS_DEFAUT.every(u => /^wss:\/\/[a-z0-9.\-]+(\/[\w\-/]*)?$/.test(u)), true);
      eq(new Set(RELAIS_DEFAUT).size, RELAIS_DEFAUT.length);
      for (const r of ['wss://basspistol.org', 'wss://relay.libernet.app',
                       'wss://hornetstorage.net/relay', 'wss://purplerelay.com'])
        eq(RELAIS_DEFAUT.includes(r), false);
      for (const r of ['wss://relay.damus.io', 'wss://relay.mostro.network', 'wss://relay.mostr.pub'])
        eq(RELAIS_DEFAUT.includes(r), false);
    },
    'portage : aller-retour d’un partage découpé, parts dans le désordre et en double': async () => {
      const list = Array.from({ length: 60 }, (_, i) => ({ id: 'p' + i, name: 'Piste ' + i,
        city: 'Lille', contacts: [{ id: 'c' + i, name: 'Contact ' + i, email: 'c' + i + '@ex.test' }] }));
      const payload = sharePayload(list, null, '');
      const k = await clePortage('abcde23456');
      const { x, n, parts } = await decouper(payload, 120);
      ok(n > 2);
      const rec = recolte();
      eq(rec.manque(), null);
      let fini = null;
      const ordre = parts.map((_, i) => i).reverse();
      for (const i of [ordre[0], ...ordre]){
        const m = await ouvrirPortageMsg(k, await scellerPortage(k, { t: 'part', de: 'A', x, i, n, d: parts[i] }));
        ok(m);
        fini = rec.ajouter(m) || fini;
        if (!fini) ok(rec.manque().length > 0);
      }
      ok(fini);
      eq(await rassembler(fini), JSON.parse(JSON.stringify(payload)));
    },
    'portage : sans le bon code, un message ne s’ouvre pas': async () => {
      const k1 = await clePortage('abcde23456');
      const k2 = await clePortage('abcde23457');
      ok(k1.sujet !== k2.sujet);
      ok(/^oc-portage-[0-9a-f]{32}$/.test(k1.sujet));
      ok(!k1.sujet.includes('abcde'));
      const txt = await scellerPortage(k1, { t: 'demande', de: 'B', r: 'r1', manque: null });
      eq(await ouvrirPortageMsg(k2, txt), null);
      eq((await ouvrirPortageMsg(k1, txt)).r, 'r1');
      eq(await ouvrirPortageMsg(k1, 'bruit.pas-du-base64'), null);
      eq(await ouvrirPortageMsg(k1, txt.slice(0, -4) + 'AAAA'), null);
    },
    'portage : un message mal formé est refusé, même scellé': async () => {
      const k = await clePortage('abcde23456');
      for (const m of [
        { t: 'ordre', de: 'A' },
        { t: 'part', de: 'A', x: 'x', i: 3, n: 3, d: 'QQ==' },
        { t: 'part', de: 'A', x: 'x', i: 0, n: PORTAGE_PARTS_MAX + 1, d: 'QQ==' },
        { t: 'part', de: 'A', x: 'x', i: 0, n: 1, d: 'Q'.repeat(PORTAGE_PART * 2) },
        { t: 'demande', de: 'A', r: 'r', manque: [-1] },
        { t: 'recu', de: '', r: 'r' }
      ]) eq(await ouvrirPortageMsg(k, await scellerPortage(k, m)), null);
    },
    'portage : un groupe et un rendez-vous ne partagent jamais un sujet': async () => {
      const rdv = await clePortage('abcde23456');
      const grp = await clePortage('abcde23456', 'groupe');
      ok(rdv.sujet !== grp.sujet);
      const txt = await scellerPortage(grp, { t: 'present', de: 'C' });
      eq(await ouvrirPortageMsg(rdv, txt), null);
      eq((await ouvrirPortageMsg(grp, txt)).t, 'present');
    },
    'portage : la récolte d’un groupe suit plusieurs envois et les oublie': async () => {
      const rec = recolte();
      const m = (x, i, n) => ({ t: 'part', de: 'A', x, i, n, d: 'QQ==' });
      eq(rec.ajouter(m('x1', 0, 2)), null);
      eq(rec.ajouter(m('x2', 1, 3)), null);
      eq(rec.manque('x1'), [1]);
      eq(rec.manque('x2'), [0, 2]);
      ok(rec.ajouter(m('x1', 1, 2)));
      rec.oublier('x1');
      eq(rec.manque('x1'), null);
      eq(rec.enCours(), ['x2']);
    },
    'portage : deux appareils fabriquent la même clé, un troisième non': async () => {
      const A = await makeCleEchange(), B = await makeCleEchange(), C = await makeCleEchange();
      const kAB = await cleEntre(A.priv, B.pub, 'dev-a', 'dev-b');
      const kBA = await cleEntre(B.priv, A.pub, 'dev-b', 'dev-a');
      const kCB = await cleEntre(C.priv, B.pub, 'dev-a', 'dev-b');
      const privee = { kind: 'full', companies: [{ name: 'Piste', notes: 'note intime' }] };
      const e = await decouperScelle(privee, kAB, 40);
      ok(e.n > 1);
      eq(await rassemblerScelle(e.parts, kBA), privee);
      let e1 = '', e2 = '';
      try { await rassemblerScelle(e.parts, kCB); } catch (x) { e1 = x.message; }
      try { await rassembler(e.parts); } catch (x) { e2 = x.message; }
      eq(e1, 'motdepasse');
      eq(e2, 'format');
    },
    'portage : la présence d’un appareil se valide, une présence tronquée non': async () => {
      const k = await clePortage('abcde23456', 'appareils');
      const A = await makeCleEchange();
      const bon = { t: 'hello', de: 's1', id: 'dev-a', nom: 'iPhone · Safari', pub: '', sig: '', xpub: A.pub };
      eq((await ouvrirPortageMsg(k, await scellerPortage(k, bon))).xpub, A.pub);
      eq(await ouvrirPortageMsg(k, await scellerPortage(k, Object.assign({}, bon, { xpub: 'court' }))), null);
      eq(await ouvrirPortageMsg(k, await scellerPortage(k, Object.assign({}, bon, { id: '' }))), null);
    },
    'portage : un envoi trop gros refuse de se découper': async () => {
      const u = new Uint8Array(PORTAGE_PART * (PORTAGE_PARTS_MAX + 16));
      for (let i = 0; i < u.length; i += 65536) crypto.getRandomValues(u.subarray(i, i + 65536));
      let e = '';
      try { await decouper({ bruit: bytesToB64(u) }); } catch (x) { e = x.message; }
      eq(e, 'troplourd');
    },
    'transport : parseTurn accepte le bon, refuse le reste': () => {
      eq(parseTurn(''), []);
      eq(parseTurn('turns:r.exemple.org:443 moi secret'),
        [{ urls: 'turns:r.exemple.org:443', username: 'moi', credential: 'secret' }]);
      eq(turnText(parseTurn('turns:a.fr:443 u p\nturn:b.fr:3478 v q')), 'turns:a.fr:443 u p\nturn:b.fr:3478 v q');
      let e1 = ''; try { parseTurn('wss://pas-turn.fr u p'); } catch (e) { e1 = e.message; }
      eq(e1, 'adresse');
      let e2 = ''; try { parseTurn('turn:a.fr:3478'); } catch (e) { e2 = e.message; }
      eq(e2, 'adresse');
      let e3 = ''; try { parseTurn('turn:a.fr un deux trois'); } catch (e) { e3 = e.message; }
      eq(e3, 'adresse');
      let e4 = ''; try { parseTurn(Array.from({ length: TURN_MAX + 1 }, (x, i) => 'turn:h' + i + '.fr u p').join('\n')); } catch (e) { e4 = e.message; }
      eq(e4, 'quatre');
    },

    'contrat : clés de stockage inchangées': () => {
      eq(DATA_KEY, 'oc_data_v3');
      eq(PROFILE_KEY, 'oc_profile_v1');
      eq(JOURNAL_KEY, 'oc_journal_v1');
      eq(ORPHANS_KEY, 'oc_orphans_v1');
      eq(TOMBS_KEY, 'oc_tombs_v1');
      eq(SYNC_KEY, 'oc_sync_v1');
      eq(RELAYS_KEY, 'oc_relays_v1');
      eq(TURN_KEY, 'oc_turn_v1');
      ok(SEALABLE.has(TURN_KEY));
      eq(DEVICE_KEY, 'oc_device_v1');
      eq(DEVICES_KEY, 'oc_devices_v1');
      eq(PROMO_KEY, 'oc_promo_v1');
      eq(VAULT_KEY, 'oc_vault_v1');
      eq(RESEAU_KEY, 'oc_reseau_v1');
      ok(SEALABLE.has(RESEAU_KEY));
      eq(GROUPES_KEY, 'oc_groupes_v1');
      ok(SEALABLE.has(GROUPES_KEY));
      eq(MESSAGES_KEY, 'oc_messages_v1');
      ok(SEALABLE.has(MESSAGES_KEY));
      eq(FILS_KEY, 'oc_fils_v1');
      ok(SEALABLE.has(FILS_KEY));
      eq(BROUILLONS_KEY, 'oc_brouillons_v1');
      ok(SEALABLE.has(BROUILLONS_KEY));
      eq(THEME_KEY, 'oc_theme');
      eq(PREVERSION_KEY, 'oc_preversion_v1');
      ok(!SEALABLE.has(PREVERSION_KEY));
      eq(VIEW_KEY, 'oc_view');
      eq(OLD_V2, 'oc_data_v2');
      eq(OLD_V1, 'ais_stage_targets_v1');
    },
    'dates : todayISO est en heure locale, jamais UTC': () => {
      const d = new Date();
      const manuel = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
                     '-' + String(d.getDate()).padStart(2, '0');
      eq(todayISO(), manuel);
      eq(localISO(new Date(2026, 0, 5)), '2026-01-05');
    },
    'liens : safeUrl neutralise les schémas dangereux (S1)': () => {
      eq(safeUrl('javascript:alert(1)'), '');
      eq(safeUrl('data:text/html,x'), '');
      eq(safeUrl('vbscript:x'), '');
      eq(safeUrl('https://linkedin.com/in/ana'), 'https://linkedin.com/in/ana');
      eq(safeUrl('HTTP://x.fr/y'), 'HTTP://x.fr/y');
      eq(safeUrl('linkedin.com/in/ana'), 'https://linkedin.com/in/ana');
      eq(safeUrl(''), '');
      eq(normalizeContact({ name: 'A', link: 'javascript:alert(1)' }).link, '');
      eq(normalizeContact({ name: 'A', link: 'linkedin.com/in/a' }).link, 'https://linkedin.com/in/a');
    },
    'sync appareils : LWW par updatedAt, ajouts, tombstones': () => {
      const A = {
        companies: [
          normalizeCompany({ id: 'c1', name: 'Alpha', notes: 'version A', updatedAt: 100 }),
          normalizeCompany({ id: 'c2', name: 'Beta', updatedAt: 100 })
        ],
        orphans: [], profile: normalizeProfile({ name: 'Moi A', updatedAt: 50 }), tombs: []
      };
      const B = {
        companies: [
          normalizeCompany({ id: 'c1', name: 'Alpha', notes: 'version B plus récente', status: 'active', updatedAt: 200 }),
          normalizeCompany({ id: 'c3', name: 'Gamma', updatedAt: 100 })
        ],
        orphans: [normalizeContact({ id: 'o1', name: 'Léo' })],
        profile: normalizeProfile({ name: 'Moi B', updatedAt: 80 }),
        tombs: [{ id: 'c2', t: 300 }]
      };
      const r = syncMerge(B, A);
      eq(r.stats.addedC, 1);
      eq(r.stats.updatedC, 1);
      eq(r.stats.removedC, 1);
      eq(r.stats.addedO, 1);
      eq(r.stats.profile, 'remote');
      const names = r.companies.map(c => c.name).sort();
      eq(names, ['Alpha', 'Gamma']);
      const alpha = r.companies.find(c => c.id === 'c1');
      eq(alpha.notes, 'version B plus récente');
      eq(alpha.status, 'active');
      eq(r.profile.name, 'Moi B');
      eq(r.tombs, [{ id: 'c2', t: 300 }]);
    },
    'sync appareils : une fiche modifiée APRÈS suppression ressuscite': () => {
      const local = { companies: [normalizeCompany({ id: 'c1', name: 'X', updatedAt: 500 })], tombs: [] };
      const remote = { companies: [], tombs: [{ id: 'c1', t: 400 }] };
      const r = syncMerge(remote, local);
      eq(r.companies.length, 1);
      eq(r.stats.removedC, 0);
    },
    'sync appareils : idempotente et symétrique (convergence)': () => {
      const A = { companies: [normalizeCompany({ id: 'c1', name: 'X', updatedAt: 100 })], tombs: [{ id: 'z', t: 10 }] };
      const B = { companies: [normalizeCompany({ id: 'c1', name: 'X ancien', updatedAt: 50 }),
                              normalizeCompany({ id: 'c2', name: 'Y', updatedAt: 60 })], tombs: [] };
      const ab = syncMerge(B, A);
      const ab2 = syncMerge(B, { companies: ab.companies, tombs: ab.tombs });
      eq(ab2.stats.addedC + ab2.stats.updatedC + ab2.stats.removedC, 0);
      const ba = syncMerge(A, B);
      eq(ab.companies.map(c => c.id).sort(), ba.companies.map(c => c.id).sort());
      eq(ab.companies.find(c => c.id === 'c1').name, ba.companies.find(c => c.id === 'c1').name);
    },
    'sync appareils : mergeTombs plafonne et garde les plus récentes': () => {
      const many = Array.from({ length: TOMBS_MAX + 50 }, (_, i) => ({ id: 'k' + i, t: i }));
      const m = mergeTombs(many, [{ id: 'k0', t: 9999 }]);
      eq(m.length, TOMBS_MAX);
      eq(m[0], { id: 'k0', t: 9999 });
    },
    'profil : prompts IA — un seul défaut, bornés (8 × 4 000)': () => {
      const p = normalizeProfile({});
      eq(p.prompts.length, 1);
      eq(p.prompts[0].name, 'Mes emails → pistes');
      ok(p.prompts[0].text.includes('"kind":"share"'));
      const many = normalizeProfile({ prompts: Array.from({ length: 12 }, (_, i) => ({ name: 'P' + i, text: 'x'.repeat(9000) })) });
      eq(many.prompts.length, PROMPTS_MAX);
      eq(many.prompts[0].text.length, PROMPT_MAX_LEN);
      eq(normalizeProfile({ prompts: [{ text: 'y' }] }).prompts[0].name, 'Prompt');
    },
    'contrat : OCQP — découpe du QR animé et réassemblage dans le désordre': () => {
      const court = 'OCQ1.petit';
      eq(splitOCQ(court), [court]);
      const long = 'OCQ1.' + 'x'.repeat(OCQP_CHUNK * 2 + 100);
      const parts = splitOCQ(long);
      eq(parts.length, 3);
      ok(parts.every((p, i) => p.startsWith('OCQP.' + (i + 1) + '.3.')));
      const j = makeOCQJoiner();
      let r = null;
      for (const p of [parts[2], parts[0], parts[1]]) r = j(p);
      eq(r.done, true);
      eq(r.text, long);
      eq(j('OCQ1.abc'), null);
      const j2 = makeOCQJoiner();
      j2(parts[0]); j2(parts[0]);
      eq(j2(parts[0]).got, 1);
    },
    'contrat : enveloppe « full » — champ tombs optionnel': () => {
      const prof = normalizeProfile({ name: 'Moi' });
      ok(!('tombs' in fullPayload([], prof)));
      eq(fullPayload([], prof, null, [{ id: 'a', t: 1 }]).tombs, [{ id: 'a', t: 1 }]);
    },
    'contrat : schéma d’une piste normalisée (27 champs exacts)': () => {
      eq(Object.keys(normalizeCompany({ name: 'X' })).sort(),
         ['address','appliedAt','city','closedAt','closedReason','confirmations','contacts',
          'createdAt','demo','desc','domain','history','id','lat','lng','name','nextAction',
          'nextActionText','notes','positions','process','status','techs','tips',
          'updatedAt','verifiedAt','website'].sort());
    },
    'contrat : schéma d’un contact normalisé (8 champs exacts)': () => {
      eq(Object.keys(normalizeContact({ name: 'A' })).sort(),
         ['conf','email','id','link','name','note','phone','role'].sort());
    },
    'contrat : enveloppe « share » — v4, sans profil ni champ privé': () => {
      const p = sharePayload([normalizeCompany({ name: 'X', status: 'active', notes: 'privé',
        appliedAt: '2026-01-01', nextActionText: 'Relancer', closedReason: 'dropped' })]);
      eq(p.v, 4); eq(p.kind, 'share'); eq(p.app, APP_VERSION);
      ok(!('profile' in p));
      for (const k of ['status','notes','appliedAt','nextAction','nextActionText',
                       'closedAt','closedReason','history','id','demo']) ok(!(k in p.companies[0]));
    },
    'contrat : enveloppe « full » — v4, avec profil (sauvegarde complète)': () => {
      const prof = normalizeProfile({ name: 'Moi' });
      const p = fullPayload([normalizeCompany({ name: 'X', notes: 'privé' })], prof);
      eq(p.v, 4); eq(p.kind, 'full'); eq(p.app, APP_VERSION);
      ok(p.profile === prof);
      eq(p.companies[0].notes, 'privé');
      ok(!('orphans' in p));
      const o = [normalizeContact({ name: 'Léo', email: 'leo@x.fr' })];
      eq(fullPayload([], prof, o).orphans, o);
    },
    'contrat : OCQ1 — aller-retour compact (QR), sans privé': async () => {
      if (typeof CompressionStream === 'undefined') return;
      const src = normalizeCompany({ name: 'Oméga', city: 'Arras', techs: 'PfSense',
        status: 'active', notes: 'privé', contacts: [{ name: 'Zoé', email: 'z@x.fr' }] });
      const txt = await encodeOCQ([src]);
      ok(txt.startsWith('OCQ1.'));
      ok(!txt.includes('+') && !txt.includes('/') && !txt.includes('='));
      const obj = await parseInput(txt);
      eq(obj.kind, 'share');
      eq(obj.companies[0].name, 'Oméga'); eq(obj.companies[0].techs, 'PfSense');
      ok(!('notes' in obj.companies[0]) && !('status' in obj.companies[0]));
      const dest = [];
      mergeIncoming(obj.companies, dest);
      eq(dest[0].contacts[0].email, 'z@x.fr');
    },
    'contrat : partage → réception, aller-retour sans perte (clair)': async () => {
      const src = normalizeCompany({ name: 'Gamma', city: 'Lyon', domain: 'cloud',
        techs: 'K8s', contacts: [{ name: 'Léa', email: 'lea@x.fr' }] });
      const obj = await parseInput(JSON.stringify(sharePayload([src])));
      eq(obj.kind, 'share');
      const dest = [];
      const st = mergeIncoming(obj.companies, dest);
      eq(st.addedC, 1);
      eq(dest[0].name, 'Gamma'); eq(dest[0].city, 'Lyon'); eq(dest[0].techs, 'K8s');
      eq(dest[0].contacts[0].email, 'lea@x.fr');
      eq(dest[0].status, 'todo'); eq(dest[0].notes, '');
    },
    'contrat : partage chiffré — mot de passe exigé puis accepté': async () => {
      const txt = await encryptOC2(sharePayload([normalizeCompany({ name: 'Delta' })]), 'promo2026');
      try { await parseInput(txt); throw new Error('accepté sans mot de passe !'); }
      catch (e) { eq(e.message, 'besoinpass'); }
      const obj = await parseInput(txt, 'promo2026');
      eq(obj.companies[0].name, 'Delta');
    },
    'OC1 : contenu altéré → refusé': () => {
      try { unsealOC1('OC1.abcd.QUJDRA=='); throw new Error('accepté !'); }
      catch (e) { eq(e.message, 'altéré'); }
    },
    'fusion : idempotente (re-fusionner le même fichier n’ajoute rien)': () => {
      const incoming = [{ name: 'Epsilon', city: 'Nice', contacts: [{ name: 'Sam', email: 's@x.fr' }] }];
      const dest = [];
      mergeIncoming(incoming, dest);
      const st2 = mergeIncoming(incoming, dest);
      eq(dest.length, 1);
      eq(st2.addedC, 0); eq(st2.addedCt, 0); eq(st2.conflicts, 0);
    },
    'profil : normalizeProfile répare les invariants': () => {
      const p = normalizeProfile(null);
      ok(Array.isArray(p.templates) && p.templates.length >= 1);
      ok(Array.isArray(p.confirmedIds));
      ok(p.flags && typeof p.flags === 'object');
      const q = normalizeProfile({ name: 'Moi', templates: 'cassé', confirmedIds: null, flags: 3 });
      eq(q.name, 'Moi');
      ok(Array.isArray(q.templates) && q.templates.length >= 1);
      ok(Array.isArray(q.confirmedIds));
      ok(q.flags && typeof q.flags === 'object');
    },
    'gabarits : fillTpl remplit piste, contact et profil': () => {
      const c = normalizeCompany({ name: 'Zeta', city: 'Lille' });
      const prof = normalizeProfile({ name: 'Ana B', formation: 'AIS' });
      eq(fillTpl('{{contact}} / {{entreprise}} ({{ville}}) — {{moi}}, {{formation}}', c, null, prof),
         'Madame, Monsieur / Zeta (Lille) — Ana B, AIS');
      eq(fillTpl('{{contact}}', c, { name: 'Léo' }, prof), 'Léo');
    },
    'gabarits : un jeton vide referme son trou, jamais « — » ni « en formation , »': () => {
      const c = normalizeCompany({ name: 'Zeta' });
      const vide = normalizeProfile({});
      eq(fillTpl('Candidature spontanée — {{formation}}', c, null, vide), 'Candidature spontanée');
      eq(fillTpl('Bonjour,\nVous trouverez mon CV ici : {{cv}}\nMerci.', c, null, vide),
         'Bonjour,\nMerci.');
      eq(fillTpl('Merci,\n{{moi}} — {{tel}} — {{email}}', c, null, vide), 'Merci,');
      eq(fillTpl('En formation {{formation}}, je cherche.', c, null, vide),
         'En formation, je cherche.');
      const plein = normalizeProfile({ name: 'Ana B', formation: 'AIS', phone: '06', email: 'a@b.fr' });
      eq(fillTpl('Merci,\n{{moi}} — {{tel}} — {{email}}', c, null, plein),
         'Merci,\nAna B — 06 — a@b.fr');
      eq(fillTpl('Merci {{moi}} !\nBien à vous : {{email}}', c, null, plein),
         'Merci Ana B !\nBien à vous : a@b.fr');
    },
    'profil : école et recherche se normalisent — un choix connu, une date qui existe, ou rien': () => {
      const p = normalizeProfile({ ecole: '  Lycée Eiffel  ', recherche: 'cdi', debut: '2027-02-31', fin: 'demain', rythme: 7 });
      eq(p.ecole, 'Lycée Eiffel');
      eq(p.recherche, '');
      eq(p.debut, '');
      eq(p.fin, '');
      eq(p.rythme, '7');
      const vieux = normalizeProfile({ name: 'Moi' });
      eq(vieux.ecole, ''); eq(vieux.recherche, ''); eq(vieux.debut, '');
      ok(Object.keys(RECHERCHES).join() === 'stage,alternance,emploi');
    },
    'recherche : la durée se déduit des deux dates, bornes incluses': () => {
      eq(dateLongue('2027-09-01'), '1er septembre 2027');
      eq(dateLongue('2027-01-06', false), '6 janvier');
      eq(dateLongue('2027-02-14', true, true), '14 févr. 2027');
      eq(dateLongue('2027-02-30'), '');
      eq(dureeRecherche('2027-01-04', '2027-02-05', 'stage'), '5 semaines');
      eq(dureeRecherche('2027-01-06', '2027-01-08', 'stage'), '3 jours');
      eq(dureeRecherche('2027-03-01', '2027-08-31', 'stage'), '6 mois');
      eq(dureeRecherche('2027-09-01', '2029-08-31', 'alternance'), '2 ans');
      eq(dureeRecherche('2027-09-01', '2028-08-31', 'alternance'), '1 an');
      eq(dureeRecherche('2027-09-01', '2029-02-28', 'alternance'), '18 mois');
      eq(dureeRecherche('2027-02-01', '2027-01-01', 'stage'), null);
      ok(!periodeValide('2027-02-01', '2027-01-01'));
      ok(periodeValide('2027-02-01', ''));
    },
    'recherche : la phrase du mail dit le type, la durée et la période': () => {
      eq(phraseRecherche({}), 'un stage');
      eq(phraseRecherche({ recherche: 'stage', debut: '2027-01-04', fin: '2027-02-12' }),
         'un stage de 6 semaines, du 4 janvier au 12 février 2027');
      eq(phraseRecherche({ recherche: 'stage', debut: '2026-12-14', fin: '2027-02-19' }),
         'un stage de 10 semaines, du 14 décembre 2026 au 19 février 2027');
      eq(phraseRecherche({ recherche: 'stage', debut: '2027-01-04' }), 'un stage à partir du 4 janvier 2027');
      eq(phraseRecherche({ recherche: 'alternance', debut: '2027-09-01', fin: '2029-08-31' }),
         'une alternance de 2 ans à partir du 1er septembre 2027');
      eq(phraseRecherche({ recherche: 'emploi', debut: '2027-07-01', fin: '2027-09-01' }),
         'un emploi à partir du 1er juillet 2027');
      eq(resumeRecherche({ recherche: 'stage', debut: '2027-01-04', fin: '2027-02-12' }), 'Stage · 4 janv. → 12 févr. 2027');
      eq(resumeRecherche({ recherche: 'alternance', debut: '2027-09-01', fin: '2029-08-31' }), 'Alternance · 2 ans dès le 1er sept. 2027');
      eq(resumeRecherche({}), '');
    },
    'profil : ce qui manque à un mail de candidature, dans l’ordre du mail': () => {
      eq(manquesProfil({}).join(), 'formation,école,ce que tu cherches,email');
      eq(manquesProfil({ formation: 'BTS', ecole: 'X', recherche: 'stage', email: 'a@b.fr' }).length, 0);
      ok(emailPlausible('sam.martin@lycee.fr'));
      ok(!emailPlausible('sam.martin@lycee'));
      ok(!emailPlausible('sam.martin.lycee.fr'));
      ok(!emailPlausible('sam martin@lycee.fr'));
    },
    'modèle de candidature : sans lien de CV, la présentation RESTE': () => {
      const c = normalizeCompany({ name: 'Zeta' });
      const [cand] = defaultTemplates();
      const sansCv = normalizeProfile({ name: 'Ana B', formation: 'BTS SIO', email: 'a@b.fr' });
      ok(fillTpl(cand.body, c, null, sansCv).includes('Je suis en BTS SIO et je cherche un stage.'));
      ok(!fillTpl(cand.body, c, null, sansCv).includes('Mon CV'));
      const alt = normalizeProfile({ name: 'Ana B', formation: 'BTS SIO', ecole: 'CFA Afia', recherche: 'alternance',
        debut: '2027-09-01', fin: '2029-08-31', rythme: '3 jours / 2 jours', email: 'a@b.fr' });
      const mail = fillTpl(cand.body, c, null, alt);
      ok(mail.includes('je cherche une alternance de 2 ans à partir du 1er septembre 2027.'));
      ok(mail.includes('\nRythme : 3 jours / 2 jours\n'));
      ok(mail.endsWith('Ana B\nCFA Afia\na@b.fr'));
      eq(fillTpl(cand.subject, c, null, alt), 'Candidature alternance BTS SIO — Ana B');
      ok(!fillTpl(cand.body, c, null, { ...alt, recherche: 'stage' }).includes('Rythme'));
      eq(fillTpl(cand.subject, c, null, { ...alt, recherche: 'emploi' }), 'Candidature BTS SIO — Ana B');
    },
    'par où commencer : seulement ce qui n’a jamais démarré': () => {
      ok(aDemarrer(normalizeCompany({ name: 'Neuve' })));
      ok(aDemarrer(normalizeCompany({ name: 'À contacter', status: 'todo' })));
      ok(!aDemarrer(normalizeCompany({ name: 'Écrite', status: 'active' })));
      ok(!aDemarrer(normalizeCompany({ name: 'Répondu', status: 'reply' })));
      ok(!aDemarrer(normalizeCompany({ name: 'Planifiée', status: 'todo', nextAction: '2026-10-08' })));
      ok(!aDemarrer(normalizeCompany({ name: 'Close', status: 'todo', closedReason: Object.keys(CLOSE_REASONS)[0] })));
      ok(!aDemarrer(null));
    },
    'agenda : le rappel .ics suit la RFC 5545 — heure locale, alarme, échappement, lignes de 75 octets': () => {
      const ics = rappelICS({ uid: 'p-1/2026', titre: 'Relancer Marc — Aztek, Lille; RH', date: '2026-10-08',
        details: 'Prochaine action\nOpenContact', maintenant: new Date('2026-10-01T10:00:00Z') });
      const l = ics.split('\r\n');
      ok(ics.endsWith('\r\n'), 'fin de ligne CRLF');
      eq(l[0], 'BEGIN:VCALENDAR');
      ok(l.includes('DTSTART:20261008T' + RAPPEL_HEURE.replace(':', '') + '00'), 'heure flottante, sans fuseau');
      ok(l.includes('DTEND:20261008T091500'));
      ok(l.includes('DTSTAMP:20261001T100000Z'));
      ok(l.includes('UID:p-12026@opencontact'), 'UID sans caractère spécial');
      ok(l.includes('TRIGGER:PT0M') && l.includes('BEGIN:VALARM'), 'une alarme fait sonner le téléphone');
      ok(ics.includes('SUMMARY:Relancer Marc — Aztek\\, Lille\\; RH'), 'virgule et point-virgule échappés');
      ok(ics.includes('DESCRIPTION:Prochaine action\\nOpenContact'), 'retour à la ligne échappé');
      const enc = new TextEncoder();
      ok(l.every(x => enc.encode(x).length <= 75), 'aucune ligne au-delà de 75 octets');
      const long = rappelICS({ titre: 'é'.repeat(120), date: '2026-10-08' });
      ok(long.split('\r\n').every(x => enc.encode(x).length <= 75), 'le pliage compte en octets, pas en caractères');
      ok(long.split('\r\n').some(x => x.startsWith(' ')), 'la suite d’une ligne pliée commence par une espace');
      eq(rappelICS({ titre: 'x', date: '2026-13-45' }), '');
      eq(rappelICS({ titre: '  ', date: '2026-10-08' }), '');
    },
    'agenda : le lien Google pré-remplit le titre et les deux heures, et la forme suit l’appareil': () => {
      const u = new URL(lienAgendaGoogle({ titre: 'Relancer Marc — Aztek', date: '2026-10-08', details: 'OpenContact' }));
      eq(u.origin + u.pathname, 'https://calendar.google.com/calendar/render');
      eq(u.searchParams.get('action'), 'TEMPLATE');
      eq(u.searchParams.get('text'), 'Relancer Marc — Aztek');
      eq(u.searchParams.get('dates'), '20261008T090000/20261008T091500');
      eq(u.searchParams.get('details'), 'OpenContact');
      eq(lienAgendaGoogle({ titre: 'x', date: 'demain' }), '');
      eq(formeAgenda('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15'), 'ics');
      eq(formeAgenda('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15'), 'ics');
      eq(formeAgenda('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/128.0'), 'google');
      eq(formeAgenda('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0'), 'google');
      eq(formeAgenda(''), 'google');
    },
    'barre : cent phrases réelles → leurs étiquettes, et l’ambiguïté reste texte': () => {
      const ctx = { today: '2026-10-01', villes: ['Hem', 'Lille', 'Paris'], prenoms: ['Awa', 'Jean-Marc', 'Léa'] };
      const sig = q => {
        const r = interpreter(q, ctx);
        return [r.etiquettes.map(e => e.famille + ':' + e.label).join(' '),
                r.texte.length ? '| ' + r.texte.join(' ') : ''].filter(Boolean).join(' ');
      };
      const R = 'recherche:', M = 'metier:', L = 'lieu:', S = 'statut:', G = 'groupe:';
      const TABLE = {
        'alternance': R + 'Alternance', 'Alternance': R + 'Alternance', 'alternant': R + 'Alternance',
        'alternants': R + 'Alternance', 'apprentissage': R + 'Alternance', 'contrat pro': R + 'Alternance',
        'contrat de professionnalisation': R + 'Alternance', 'alternance alternant': R + 'Alternance',
        'stage': R + 'Stage', 'stages': R + 'Stage', 'stagiaire': R + 'Stage',
        'stage de fin d’études': R + 'Stage', 'emploi': R + 'Emploi', 'job': R + 'Emploi',
        'CDI': R + 'CDI', 'cdd': R + 'CDD', 'freelance': R + 'Freelance',
        'cyber': M + 'Cybersécurité', 'cybersécurité': M + 'Cybersécurité', 'Cybersecurite': M + 'Cybersécurité',
        'sécurité informatique': M + 'Cybersécurité', 'entreprise cyber': M + 'Cybersécurité',
        'cloud': M + 'Cloud', 'hébergeur': M + 'Cloud', 'data center': M + 'Cloud',
        'data': M + 'Data', 'big data': M + 'Data', 'ESN': M + 'ESN', 'SSII': M + 'ESN', 'l’ESN': M + 'ESN',
        'dev': M + 'Développement', 'développeur web': M + 'Développement', 'SLAM': M + 'Développement',
        'web': M + 'Développement', 'réseau': M + 'Réseau', 'réseaux': M + 'Réseau',
        'systèmes et réseaux': M + 'Réseau', 'SISR': M + 'Réseau', 'admin sys': M + 'Réseau',
        'support': M + 'Support', 'helpdesk': M + 'Support', 'help desk': M + 'Support',
        'startup': M + 'Startup', 'start-up': M + 'Startup', 'secteur public': M + 'Secteur public',
        'collectivités': M + 'Secteur public', 'grande entreprise': M + 'Grande entreprise',
        'industrie': M + 'Industrie', 'santé': M + 'Santé',
        'Lille': L + 'Lille', 'lille': L + 'Lille', 'Lyon': L + 'Lyon', 'Saint-Étienne': L + 'Saint-Étienne',
        'St-Etienne': L + 'Saint-Étienne', 'saint étienne': L + 'Saint-Étienne',
        'Villeneuve-d\'Ascq': L + 'Villeneuve-d’Ascq', 'villeneuve d’ascq': L + 'Villeneuve-d’Ascq',
        'Aix-en-Provence': L + 'Aix-en-Provence', 'Le Mans': L + 'Le Mans', 'La Rochelle': L + 'La Rochelle',
        'Clermont-Ferrand': L + 'Clermont-Ferrand', 'Paris': L + 'Paris',
        'Issy-les-Moulineaux': L + 'Issy-les-Moulineaux', 'Lens': L + 'Lens', 'Hem': L + 'Hem',
        '59': L + 'Nord (59)', '75': L + 'Paris (75)', '69': L + 'Rhône (69)', '2A': L + 'Corse-du-Sud (2A)',
        '974': L + 'La Réunion (974)', '59000': L + '59000', 'Nord': L + 'Nord (59)',
        'Gironde': L + 'Gironde (33)', 'Haute-Garonne': L + 'Haute-Garonne (31)',
        'Hauts-de-France': L + 'Hauts-de-France', 'IDF': L + 'Île-de-France', 'île-de-france': L + 'Île-de-France',
        'PACA': L + 'Provence-Alpes-Côte d’Azur', 'Bretagne': L + 'Bretagne',
        'près de moi': L + 'Près de moi', 'autour de moi': L + 'Près de moi',
        'à contacter': S + 'À contacter', 'a contacter': S + 'À contacter', 'en cours': S + 'En cours',
        'réponse': S + 'Réponse', 'entretien': S + 'Réponse', 'sans nouvelles': S + 'Sans nouvelles',
        'sans réponse': S + 'Sans nouvelles', 'à relancer': S + 'À relancer', 'en retard': S + 'En retard',
        'aujourd’hui': S + 'Aujourd’hui', 'cette semaine': S + 'Cette semaine', 'à planifier': S + 'À planifier',
        'clôturées': S + 'Clôturées', 'décroché': S + 'Décroché', 'refusé': S + 'Refusé', 'refus': S + 'Refusé',
        'abandonné': S + 'Abandonné',
        'recommandées': G + 'Recommandées', 'piston': G + 'Recommandées', 'Léa': G + 'Léa', 'lea': G + 'Léa',
        'Jean-Marc': G + 'Jean-Marc', 'PME': 'taille:PME', 'TPE': 'taille:TPE', 'petite entreprise': 'taille:TPE',
        'ETI': 'taille:ETI', 'pme lille': 'taille:PME ' + L + 'Lille',
        'Orange': '| orange', 'Capgemini': '| capgemini', 'Fortinet': '| fortinet', 'pentest': '| pentest',
        'SOC': '| soc', 'Var': '| var', '20': '| 20', '00123': '| 00123', '123': '| 123',
        'Webhelp': '| webhelp', 'Lillebonne': '| lillebonne', 'Toulousaine': '| toulousaine',
        'c++': '| c++', 'C#': '| c#', 'node.js': '| node.js', '"Lens"': '| lens', '« Lille »': '| lille',
        'Groupe Ravenel': '| groupe ravenel',
        'alternance Lille': R + 'Alternance ' + L + 'Lille', 'alternance à Lille': R + 'Alternance ' + L + 'Lille',
        'stage cyber Lyon': R + 'Stage ' + M + 'Cybersécurité ' + L + 'Lyon',
        'cyber 69': M + 'Cybersécurité ' + L + 'Rhône (69)',
        'alternance BTS SIO SISR': R + 'Alternance ' + M + 'Réseau',
        'stage dev chez Capgemini à Toulouse': R + 'Stage ' + M + 'Développement ' + L + 'Toulouse | capgemini',
        'Orange Lille': L + 'Lille | orange', 'orange, lille': L + 'Lille | orange',
        'cdi paris': R + 'CDI ' + L + 'Paris', 'en cours Lyon': S + 'En cours ' + L + 'Lyon',
        'sans nouvelles cyber': S + 'Sans nouvelles ' + M + 'Cybersécurité',
        'Léa alternance': G + 'Léa ' + R + 'Alternance', 'Lumen Data': M + 'Data | lumen',
        'Mairie de Lille': L + 'Lille | mairie',
        'alternance idf réseau': R + 'Alternance ' + L + 'Île-de-France ' + M + 'Réseau',
        'cybersécurité Hauts-de-France alternance': M + 'Cybersécurité ' + L + 'Hauts-de-France ' + R + 'Alternance',
        'le': '', '': '', '   ': ''
      };
      ok(Object.keys(TABLE).length >= 100);
      const faux = Object.entries(TABLE).filter(([q, v]) => sig(q) !== v).map(([q, v]) => `${q} → ${sig(q)} (attendu ${v})`);
      if (faux.length) throw new Error(faux.join(' ; '));
    },
    'barre : aucun mot perdu — chaque mot finit dans une étiquette, le texte ou la liaison': () => {
      const ctx = { today: '2026-10-01', villes: ['Lille'], prenoms: ['Léa'] };
      for (const q of ['stage dev chez Capgemini à Toulouse', 'alternance BTS SIO SISR Lille', '"Lens" c++ Orange',
                       'Léa en cours 59 Fortinet', 'l’ESN de la région parisienne', 'sans nouvelles à Lyon',
                       'Saint-Étienne 42000 node.js']){
        const r = interpreter(q, ctx);
        r.jetons.forEach((t, k) => {
          const d = r.destins[k];
          ok(['etiquette', 'texte', 'liaison'].includes(d));
          if (d === 'texte') ok(r.texte.some(x => x.includes(t.mot)));
          if (d === 'etiquette') ok(r.etiquettes.some(e => e.spans.some(([a, b]) => t.debut >= a && t.fin <= b)));
        });
      }
    },
    'barre : retirer une étiquette retire SES mots du champ, et le mot de liaison qui la précède': () => {
      const ctx = { today: '2026-10-01', villes: [], prenoms: [] };
      const sans = (q, famille) => retirer(q, interpreter(q, ctx).etiquettes.find(e => e.famille === famille).spans);
      eq(sans('alternance à Lille', 'lieu'), 'alternance');
      eq(sans('stage cyber Lyon', 'metier'), 'stage Lyon');
      eq(sans('cherche l’ESN', 'metier'), 'cherche');
      eq(sans('alternance alternant Lyon', 'recherche'), 'Lyon');
      eq(sans('sans nouvelles à Lille', 'statut'), 'à Lille');
      eq(retirer('"Lens" Lille', [[0, 6]]), 'Lille');
      eq(remplacer('alternance Lille', interpreter('alternance Lille', ctx).etiquettes[1].spans, '59'), 'alternance 59');
      eq(remplacer('alternance à Lille', interpreter('alternance à Lille', ctx).etiquettes[1].spans, '59'), 'alternance 59');
      eq(remplacer('à Lille en cours', interpreter('à Lille en cours', ctx).etiquettes[0].spans, '59'), '59 en cours');
      eq(deptDuCp('59650'), '59'); eq(deptDuCp('20190'), '2A'); eq(deptDuCp('20200'), '2B');
      eq(deptDuCp('97400'), '974'); eq(deptDuCp('5965'), '');
    },
    'barre : chercher — ce qui correspond pleinement passe devant, et la raison se lit': () => {
      const P = (o) => normalizeCompany({ status: 'todo', domain: 'esn', ...o });
      const A = P({ id: 'a', name: 'Advalys', city: 'Lille', positions: ['alternance'], vecu: 'alternance', vecuQui: 'Léa', updatedAt: 1 });
      const B = P({ id: 'b', name: 'Bureau Muet', city: 'Lille', positions: [], updatedAt: 3 });
      const C = P({ id: 'c', name: 'Cabinet Stages', city: 'Lille', positions: ['stage'], updatedAt: 4 });
      const D = P({ id: 'd', name: 'Delta Lyon', city: 'Lyon', positions: ['alternance'], updatedAt: 5 });
      const E = P({ id: 'e', name: 'Écho', city: 'Lille', positions: ['alternance'], updatedAt: 2 });
      const ctx = contexteRecherche([A, B, C, D, E], '2026-10-01');
      const r = chercherPistes([A, B, C, D, E], { q: 'alternance Lille', ctx, pertinence: true });
      eq(r.liste.map(c => c.id), ['a', 'e', 'b']);
      eq(raisonDe(A, r.interp).accent, 'Léa y a été en alternance');
      eq(raisonDe(E, r.interp).accent, 'prend des alternants');
      eq(raisonDe(B, r.interp).accent, '');
      eq(chercherPistes([A, B, C, D, E], { q: 'alternance Lille', ctx }).liste.map(c => c.id), ['e', 'a', 'b']);
    },
    'barre : une étiquette ne perd JAMAIS ce que le texte trouvait (sauf numéro et état)': () => {
      const P = (o) => normalizeCompany({ status: 'todo', domain: 'esn', ...o });
      const L = [
        P({ id: '1', name: 'Lyon Data Center', city: 'Villeurbanne' }),
        P({ id: '2', name: 'Cyberdéfense Sud', city: 'Toulouse', domain: 'esn' }),
        P({ id: '3', name: 'Atelier', city: 'Paris', contacts: [{ name: 'Léa Fontaine', email: 'l@a.test' }] }),
        P({ id: '4', name: 'Breizh Net', city: 'Nantes', desc: 'clients en Bretagne' }),
        P({ id: '5', name: 'Alt', city: 'Lille', positions: ['stage'], desc: 'ouvre l’alternance en 2027' }),
        P({ id: '6', name: 'Phone', city: 'Lyon', contacts: [{ name: 'X', phone: '06 59 12 34 56' }] }),
        P({ id: '7', name: 'Note', city: 'Lyon', status: 'todo', notes: 'attendre la réponse' })
      ];
      const ctx = { today: '2026-10-01', villes: ['Lille', 'Lyon'], prenoms: ['Léa'] };
      for (const q of ['lyon', 'cyber', 'léa', 'bretagne', 'alternance']){
        const texte = filterCompanies(L, { q }).map(c => c.id).sort();
        const barre = chercherPistes(L, { q, ctx }).liste.map(c => c.id);
        for (const id of texte) if (!barre.includes(id)) throw new Error(`« ${q} » perd la piste ${id}`);
      }
      eq(chercherPistes(L, { q: 'lyon', ctx }).liste.map(c => c.id).slice(-1), ['1']);
      ok(!chercherPistes(L, { q: '59', ctx }).liste.some(c => c.id === '6'));
      ok(!chercherPistes(L, { q: 'réponse', ctx }).liste.some(c => c.id === '7'));
    },
    'barre : les mots de l’écran se cherchent — sans nouvelles, en retard, à planifier, clôturées': () => {
      const P = (o) => normalizeCompany({ status: 'todo', domain: 'esn', ...o });
      const today = '2026-10-01';
      const L = [
        P({ id: 'muet', name: 'Muet', status: 'active', history: [{ d: '2026-09-01', t: 'Mail envoyé' }], updatedAt: 1 }),
        P({ id: 'tard', name: 'Tard', status: 'active', nextAction: '2026-09-28', nextActionText: 'Relancer' }),
        P({ id: 'auj', name: 'Auj', status: 'reply', nextAction: today, nextActionText: 'Appeler' }),
        P({ id: 'neuf', name: 'Neuf', status: 'todo' }),
        P({ id: 'fin', name: 'Fin', status: 'active', closedReason: 'won' })
      ];
      const ctx = { today, villes: [], prenoms: [] };
      const ids = q => chercherPistes(L, { q, ctx }).liste.map(c => c.id).sort();
      eq(ids('sans nouvelles'), ['muet']);
      eq(ids('en retard'), ['tard']);
      eq(ids('aujourd’hui'), ['auj']);
      eq(ids('à relancer'), ['muet', 'tard']);
      eq(ids('à planifier'), ['neuf']);
      eq(ids('en cours'), ['muet', 'tard']);
      eq(ids('décroché'), ['fin']);
      eq(ids('clôturées'), ['fin']);
      ok(!ids('en cours').includes('fin'));
    },
    'barre : proposer quand c’est vide — jamais une recherche sans réponse, le profil d’abord': () => {
      const P = (o) => normalizeCompany({ status: 'todo', domain: 'esn', ...o });
      const L = [
        P({ id: '1', name: 'Un', city: 'Lille', positions: ['alternance'], vecu: 'stage', vecuQui: 'Awa' }),
        P({ id: '2', name: 'Deux', city: 'Lille' }),
        P({ id: '3', name: 'Trois', city: 'Lyon', positions: ['stage'] })
      ];
      const ctx = contexteRecherche(L, '2026-10-01');
      eq(villeFrequente(L), 'Lille');
      const p = propositions(L, { recherche: 'alternance' }, ctx);
      eq(p[0].q, 'alternance Lille');
      eq(p[0].label, 'Alternance · Lille');
      eq(p[0].n, 2);
      ok(p.every(x => x.n > 0));
      ok(p.some(x => x.q === 'recommandées' && x.n === 1));
      ok(!p.some(x => x.q === 'sans nouvelles'));
      eq(propositions([], { recherche: 'stage' }, ctx), []);
    },
    'barre : élargir — une ville gagne son département, une recherche vide propose ce qu’on retrouve': () => {
      const P = (o) => normalizeCompany({ status: 'todo', domain: 'esn', ...o });
      const L = [
        P({ id: '1', name: 'Un', city: 'Lille', address: '1 rue X\n59000 Lille' }),
        P({ id: '2', name: 'Deux', city: 'Villeneuve-d’Ascq', address: '2 av Y\n59650 Villeneuve-d’Ascq' }),
        P({ id: '3', name: 'Orange Business', city: 'Paris' })
      ];
      const ctx = contexteRecherche(L, '2026-10-01');
      const e = elargir(L, 'Lille', { ctx });
      eq(e[0].label, 'Nord (59)'); eq(e[0].q, '59'); eq(e[0].n, 2); eq(e[0].genre, 'autour');
      const v = elargir(L, 'Orange Lille', { ctx });
      ok(v.length && v.every(x => x.genre === 'sans' && x.n > 0));
      ok(v.some(x => x.q === 'Orange' && x.label === 'Lille'));
    },
    'contrat : le SIREN — neuf chiffres ou rien, il voyage, il reconnaît la même entreprise sous un autre nom': () => {
      eq(normalizeCompany({ name: 'A', siren: '326 820 065' }).siren, '326820065');
      eq(normalizeCompany({ name: 'A', siren: '12345' }).siren, undefined);
      eq(normalizeCompany({ name: 'A' }).siren, undefined);
      ok(!('siren' in (normalizeCompany({ name: 'A', siren: 'x' }).extra || {})));
      eq(communityView(normalizeCompany({ name: 'A', siren: '326820065' })).siren, '326820065');
      const mes = [normalizeCompany({ id: 'm', name: 'Sopra Steria', city: 'Lille', siren: '326820065' })];
      const st = mergeIncoming([{ name: 'SOPRA STERIA GROUP', city: 'Annecy', siren: '326820065', website: 'https://soprasteria.test' }], mes);
      eq(st.addedC, 0); eq(mes.length, 1); eq(mes[0].website, 'https://soprasteria.test');
      const h = [normalizeCompany({ id: 'h', name: 'Atelier', city: 'Lyon', siren: '111111111' })];
      eq(mergeIncoming([{ name: 'Atelier', city: 'Lyon', siren: '222222222' }], h).addedC, 1);
      const v = [normalizeCompany({ id: 'v', name: 'Lumen Data', city: 'Lille' })];
      mergeIncoming([{ name: 'Lumen Data', city: 'Lille', siren: '333333333' }], v);
      eq(v[0].siren, '333333333');
    },
    'sources : le métier du moment — tes pistes engagées, le récent d’abord': () => {
      const t = '2026-10-05';
      const P = (domain, status, d, o) => normalizeCompany({ name: 'P' + Math.random(), domain, status,
        history: d ? [{ d, t: 'x' }] : [], createdAt: Date.parse('2024-01-01'), ...o });
      eq(fraicheur(P('cyber', 'active', '2026-10-03'), t), 100);
      eq(fraicheur(P('cyber', 'active', '2026-09-25'), t), 70);
      eq(fraicheur(P('cyber', 'active', '2025-01-01'), t), 10);
      eq(metierDuMoment([P('cyber', 'active', '2026-10-01'), P('cyber', 'reply', '2026-09-28')], t), 'cyber');
      eq(metierDuMoment([P('cyber', 'active', '2026-10-01')], t), '');
      eq(metierDuMoment([P('cyber', 'todo', '2026-10-01'), P('cyber', 'todo', '2026-10-01')], t), '');
      eq(metierDuMoment([P('cloud', 'active', '2025-03-01'), P('cloud', 'reply', '2025-03-02'),
                         P('cyber', 'active', '2026-10-02'), P('cyber', 'reply', '2026-10-01')], t), 'cyber');
      eq(metierDuMoment([P('cloud', 'active', '2026-10-02'), P('cyber', 'active', '2026-10-02')], t), '');
      const ctxL = { today: t, villes: ['Lille', 'Paris'], prenoms: [] };
      const L = [P('cyber', 'active', '2026-10-01', { city: 'Lille' }), P('cyber', 'reply', '2026-09-30', { city: 'Lille' }),
                 P('esn', 'todo', '', { city: 'Lille' }), P('esn', 'todo', '', { city: 'Paris' })];
      const pr = propositions(L, normalizeProfile({ recherche: 'alternance' }), ctxL);
      eq(pr[0].q, 'alternance Lille');
      eq(pr[1].q, 'alternance cyber Lille');
      const L2 = [P('cyber', 'active', '2026-10-01', { city: 'Lille' }), P('cyber', 'reply', '2026-09-30', { city: 'Lille' }),
                  P('esn', 'todo', '', { city: 'Paris' })];
      const pr2 = propositions(L2, normalizeProfile({ recherche: 'alternance' }), ctxL);
      eq(pr2[0].q, 'alternance Lille');
      ok(!pr2.some(x => x.q === 'alternance cyber Lille'));
    },
    'à ta mesure : une faute de frappe se PROPOSE, jamais ne s’applique': () => {
      eq(fautes('lile', 'lille', 1), 1); eq(fautes('stgae', 'stage', 1), 1);
      eq(fautes('abcd', 'wxyz', 1), 2);
      eq([fautesPermises('abc'), fautesPermises('lile'), fautesPermises('toulouze')], [0, 1, 2]);
      const C = q => correction(q);
      eq(C('alternance Lile').q, 'alternance Lille'); eq(C('alternance Lile').label, 'Lille');
      eq(C('stgae Lille').q, 'stage Lille');
      eq(C('saint etiene').q, 'Saint-Étienne');
      eq(C('alternanse').label, 'Alternance');
      eq(C('stage reseua').label, 'Réseau');
      for (const q of ['alternance Lille', 'Orange', 'Thales', 'Sopra', 'pme', 'abc', '59', '', 'devis', 'Lidl', 'Alten', 'Vinci'])
        eq(C(q), null, q);
      eq(correction('Lilly', null, t => t === 'Lilly'), null);
      ok(correction('Lilly'));
    },
    'mon parcours : ce qui se saisit, ce qui se déduit des pistes, et rien d’inventé': () => {
      const l = normalizeParcours([
        { id: 'a', entreprise: '  Sopra   Steria ', quoi: 'stage', debut: '2025-04', fin: '2025-06' },
        { entreprise: 'Advens', quoi: 'alternance', debut: '2025-09', fin: '2025-03' },
        { entreprise: 'X', quoi: 'cdi' }, { entreprise: '', quoi: 'stage' }, null, 'texte',
        { id: '<script>', entreprise: 'Y', quoi: 'emploi', debut: '2024-13', pisteId: 'p 1' }
      ]);
      eq(l.length, 3);
      eq(l[0], { id: 'a', entreprise: 'Sopra Steria', quoi: 'stage', debut: '2025-04', fin: '2025-06' });
      eq(l[1].fin, ''); eq(l[1].debut, '2025-09');
      ok(l[2].id !== '<script>'); eq(l[2].debut, ''); eq(l[2].pisteId, undefined);
      eq(normalizeParcours(Array.from({ length: 30 }, (_, i) => ({ entreprise: 'E' + i, quoi: 'stage' }))).length, PARCOURS_MAX);
      eq(normalizeParcours('x'), []);
      const pistes = [
        normalizeCompany({ id: 'p1', name: 'Advens', vecu: 'alternance' }),
        normalizeCompany({ id: 'p2', name: 'Wavestone', vecu: 'stage', vecuQui: 'Léa' }),
        normalizeCompany({ id: 'p3', name: 'Orange', vecu: 'entretien' }),
        normalizeCompany({ id: 'p4', name: 'Sopra Steria', vecu: 'stage' })
      ];
      const tout = parcoursDe({ parcours: [{ id: 's', entreprise: 'SOPRA STERIA', quoi: 'stage', debut: '2025-04', fin: '2025-06' }] }, pistes);
      eq(tout.map(e => e.entreprise), ['SOPRA STERIA', 'Advens']);
      eq(tout[1].deduit, true); eq(tout[1].pisteId, 'p1');
      eq(parcoursDe({ parcours: [{ entreprise: 'Advens SAS', quoi: 'alternance', debut: '2025-09', pisteId: 'p1' }] }, pistes)
        .map(e => e.entreprise), ['Advens SAS', 'Sopra Steria']);
      const tri = parcoursDe({ parcours: [{ entreprise: 'A', quoi: 'stage', debut: '2023-01', fin: '2023-03' },
        { entreprise: 'B', quoi: 'emploi', debut: '2024-06', fin: '2024-08' },
        { entreprise: 'C', quoi: 'alternance', debut: '2025-09' }] }, []);
      eq(tri.map(e => e.entreprise), ['C', 'B', 'A']);
      eq(periodeParcours({ debut: '2025-09' }), 'depuis 2025');
      eq(periodeParcours({ debut: '2024-09', fin: '2025-06' }), '2024-2025');
      eq(periodeParcours({ debut: '2025-04', fin: '2025-06' }), '2025');
      eq(periodeParcours({}), '');
      eq(phraseParcours(tri), 'alternance chez C (depuis 2025), emploi chez B (2024)');
      eq(phraseParcours([]), '');
    },
    'mon parcours : la ligne « Expérience » du mail, et elle part quand il n’y a rien': () => {
      const c = normalizeCompany({ name: 'Aztek' });
      const [cand] = defaultTemplates();
      const p = normalizeProfile({ name: 'Inès Martin', formation: 'BTS SIO',
        parcours: [{ entreprise: 'Sopra Steria', quoi: 'stage', debut: '2025-04', fin: '2025-06' }] });
      const m = fillTpl(cand.body, c, null, p, { companies: [normalizeCompany({ id: 'p1', name: 'Advens', vecu: 'alternance' })] });
      ok(m.includes('Expérience : stage chez Sopra Steria (2025), alternance chez Advens'));
      const vide = fillTpl(cand.body, c, null, normalizeProfile({ name: 'Inès', formation: 'BTS SIO' }), { companies: [] });
      ok(!vide.includes('Expérience'));
      ok(fillTpl(cand.body, c, null, p).includes('Expérience : stage chez Sopra Steria (2025)'));
      const ancien = { ...cand, body: cand.body.replace('{{via}}\n', '').replace('Expérience : {{parcours}}\n', '') };
      eq(majModelesDefaut([ancien])[0].body, cand.body);
      const retouche = { ...ancien, body: ancien.body + ' ' };
      eq(majModelesDefaut([retouche])[0].body, retouche.body);
      eq(normalizeProfile({}).parcours, []);
    },
    'qui m’a donné ce contact : le mail le dit, le partage jamais': () => {
      const ct = normalizeContact({ id: 'k1', name: 'Julie Marchand', email: 'julie@advens.test', via: '  Karim  ' });
      eq(ct.via, 'Karim');
      ok(!('via' in normalizeContact({ id: 'k2', name: 'X' })));
      const c = normalizeCompany({ id: 'a1', name: 'Advens', contacts: [ct, { id: 'k3', name: 'Y', extra: { via: 'Léa' } }] });
      const part = JSON.stringify(sharePayload([c]));
      ok(!/Karim|Léa|"via"/.test(part), 'le prénom de l’ami ne voyage pas : ' + part);
      const brut = JSON.stringify(communityView({ name: 'Advens', contacts: [{ name: 'Y', via: 'Léa', extra: { via: 'Léa', garde: 1 } }] }));
      ok(!/Léa|"via"/.test(brut) && /"garde":1/.test(brut), 'un contact brut laisse sortir qui l’a donné : ' + brut);
      const chez = [];
      mergeIncoming([{ name: 'Advens', contacts: [{ name: 'Y', email: 'y@x.fr', extra: { via: 'Léa' } }] }], chez);
      ok(!chez[0].contacts[0].via && !(chez[0].contacts[0].extra || {}).via, 'la fusion garde un « via » reçu : ' + JSON.stringify(chez[0].contacts[0]));
      const tpl = defaultTemplates()[0];
      const avec = fillTpl(tpl.body, c, ct, { name: 'Tom Durand', formation: 'BTS SIO' });
      ok(/^Bonjour Julie Marchand,\n\nKarim m’a conseillé de vous écrire\.\n\[Une phrase/.test(avec), avec.slice(0, 120));
      const sans = fillTpl(tpl.body, c, { name: 'Paul' }, { name: 'Tom Durand', formation: 'BTS SIO' });
      ok(/^Bonjour Paul,\n\n\[Une phrase/.test(sans), sans.slice(0, 80));
      const prevenu = normalizeContact({ id: 'k4', name: 'Julie Marchand', email: 'julie@advens.test', via: 'Karim', accord: true });
      eq(prevenu.accord, true);
      ok(fillTpl(tpl.body, c, prevenu, { name: 'Tom Durand', formation: 'BTS SIO' }).startsWith('Bonjour Julie Marchand,\n\nKarim vous a parlé de moi.\n'));
      ok(!('accord' in normalizeContact({ id: 'k5', name: 'X', accord: true })));
      eq(normalizeContact({ id: 'k6', name: 'X', via: 'Léa', extra: { accord: true } }).accord, true);
      ok(!/accord/.test(JSON.stringify(communityView({ name: 'Advens', contacts: [{ name: 'Y', via: 'Léa', accord: true, extra: { accord: true } }] }))));
      const recu = [];
      mergeIncoming([{ name: 'Advens', contacts: [{ name: 'Y', email: 'y@x.fr', via: 'Léa', accord: true }] }], recu);
      ok(!('accord' in recu[0].contacts[0]) && !('via' in recu[0].contacts[0]));
      const d672 = { ...tpl, body: tpl.body.replace('{{via}}\n', '') };
      eq(majModelesDefaut([d672])[0].body, tpl.body);
      eq(majModelesDefaut([{ ...d672, body: d672.body + '!' }])[0].body, d672.body + '!');
    },
    'premier mail : un manque qui rendrait le mail FAUX devient un crochet, jamais un trou muet': () => {
      const c = normalizeCompany({ name: 'Aztek' });
      const [cand] = defaultTemplates();
      const vide = normalizeProfile({});
      const brouillon = fillTpl(cand.body, c, null, vide, { trous: true });
      ok(brouillon.includes('Je suis en [' + TROUS.formation + '] et je cherche un stage.'));
      ok(brouillon.endsWith('Bien à vous,\n[' + TROUS.moi + ']'));
      ok(!/Mon CV|Rythme|—/.test(brouillon.split('\n\n').slice(2).join('\n\n')));
      eq(crochets(fillTpl(cand.body, c, null, vide)).length, 1);
      const plein = normalizeProfile({ name: 'Ana B', formation: 'BTS SIO', email: 'a@b.fr' });
      eq(fillTpl(cand.body, c, null, plein, { trous: true }), fillTpl(cand.body, c, null, plein));
      ok(!/\[/.test(fillTpl(cand.subject, c, null, vide)));
    },
    'premier mail : les crochets se trouvent tous, dans l’ordre, à leur place exacte': () => {
      const c = normalizeCompany({ name: 'Aztek' });
      const [cand] = defaultTemplates();
      const brouillon = fillTpl(cand.body, c, null, normalizeProfile({}), { trous: true });
      const cr = crochets(brouillon);
      eq(cr.length, 3);
      ok(/^\[Une phrase précise/.test(cr[0].texte));
      eq(cr[1].texte, '[' + TROUS.formation + ']');
      eq(cr[2].texte, '[' + TROUS.moi + ']');
      for (const x of cr) eq(brouillon.slice(x.debut, x.fin), x.texte);
      eq(crochets('Bonjour,\nRien à remplir ici.').length, 0);
      eq(crochets('').length, 0);
      eq(crochets(null).length, 0);
      eq(crochets('Je suis [en BTS').length, 0);
    },
    'premier mail : compléter son profil en écrivant remplit les trous SUR PLACE, sans toucher au reste': () => {
      const c = normalizeCompany({ name: 'Aztek' });
      const [cand] = defaultTemplates();
      const brouillon = fillTpl(cand.body, c, null, normalizeProfile({}), { trous: true });
      const ecrit = brouillon.replace(crochets(brouillon)[0].texte, 'Votre SOC managé pour les PME m’intéresse.');
      const apres = remplirTrous(ecrit, normalizeProfile({ name: 'Ana B', formation: 'BTS SIO' }));
      ok(apres.includes('Votre SOC managé pour les PME m’intéresse.'));
      ok(apres.includes('Je suis en BTS SIO et je cherche un stage.'));
      ok(apres.endsWith('Bien à vous,\nAna B'));
      eq(crochets(apres).length, 0);
      const moitie = remplirTrous(ecrit, normalizeProfile({ name: 'Ana B' }));
      eq(crochets(moitie).map(x => x.texte).join(), '[' + TROUS.formation + ']');
      eq(remplirTrous(ecrit, normalizeProfile({})), ecrit);
    },
    'modèles de départ : un modèle jamais retouché passe à la version du jour, un modèle retouché jamais': () => {
      const ancien = { id: 'a1', name: 'Candidature spontanée', subject: 'Candidature stage {{formation}} — {{moi}}',
        body: 'Bonjour {{contact}},\n\n[Une phrase précise sur ce qu\'ils font. Pas « votre entreprise m\'intéresse » — ils le lisent dix fois par jour.]\n\nJe suis en {{formation}} et je cherche un stage. Mon CV : {{cv}}\nJe peux passer en parler quand vous voulez.\n\nBien à vous,\n{{moi}} — {{tel}} — {{email}}' };
      const retouche = { ...ancien, id: 'a2', body: ancien.body.replace('Bonjour', 'Salut') };
      const [neuf, garde] = majModelesDefaut([ancien, retouche]);
      eq(neuf.id, 'a1');
      ok(neuf.body.includes('{{recherche}}'));
      eq(neuf.subject, 'Candidature {{type}} {{formation}} — {{moi}}');
      ok(garde === retouche);
      eq(JSON.stringify(majModelesDefaut([neuf])), JSON.stringify([neuf]));
      const p = normalizeProfile({ templates: [ancien, retouche] });
      ok(p.templates[0].body.includes('{{recherche}}'));
      eq(p.templates[1].body, retouche.body);
    },
    'sans filet : ne parle que quand RIEN ne rattraperait la perte': () => {
      const J = 86400000, now = Date.UTC(2027, 0, 31);
      const base = { pistes: 24, derniereCopie: 0, appareils: [], maintenant: now };
      ok(sansFilet(base));
      ok(!sansFilet({ ...base, pistes: FILET_MIN_PISTES - 1 }));
      ok(!sansFilet({ ...base, derniereCopie: now - 3 * J }));
      ok(sansFilet({ ...base, derniereCopie: now - (FILET_JOURS + 1) * J }));
      ok(!sansFilet({ ...base, appareils: [{ id: 'b', seen: now - 2 * J }] }));
      ok(sansFilet({ ...base, appareils: [{ id: 'b', seen: now - 90 * J }] }));
      ok(!sansFilet());
    },
    'recherche : une piste prend-elle ce que tu cherches ? oui, non — ou on ne sait pas': () => {
      const alt = { positions: ['alternance', 'cdi'] };
      eq(prendCeQueJeCherche(alt, 'alternance'), true);
      eq(prendCeQueJeCherche(alt, 'stage'), false);
      eq(prendCeQueJeCherche(alt, 'emploi'), true);
      eq(prendCeQueJeCherche({ positions: [] }, 'stage'), null);
      eq(prendCeQueJeCherche(alt, ''), null);
      ok(PREND_MOT.alternance && PREND_MOT.stage && PREND_MOT.emploi);
    },
    'effacer cet appareil : une seule liste, qui n’oublie pas les vieilles clés': () => {
      ok(CLES_A_EFFACER.includes(OLD_V2) && CLES_A_EFFACER.includes(OLD_V1));
      for (const k of [DATA_KEY, PROFILE_KEY, JOURNAL_KEY, ORPHANS_KEY, TOMBS_KEY, SYNC_KEY,
                       RELAYS_KEY, TURN_KEY, DEVICE_KEY, DEVICES_KEY, PROMO_KEY, VAULT_KEY, ANALYSIS_KEY, VUS_KEY, RESEAU_KEY, GROUPES_KEY, MESSAGES_KEY, FILS_KEY, BROUILLONS_KEY, MOI_KEY])
        ok(CLES_A_EFFACER.includes(k), k + ' doit partir');
      for (const k of SEALABLE) ok(CLES_A_EFFACER.includes(k), k + ' (scellable) doit partir');
      ok(!CLES_A_EFFACER.includes(THEME_KEY));
      ok(CLES_A_EFFACER.includes(PREVERSION_KEY));
    },
    'destinations : une ancienne adresse mène toujours quelque part': () => {
      eq(DESTINATIONS.map(d => d.id), ['aujourdhui', 'pistes', 'echanger', 'moi']);
      eq(navigation().ids, ['aujourdhui', 'pistes', 'echanger', 'moi']);
      eq(destination('#/reseau', navigation()), { id: 'echanger', ancienne: true });
      eq(destination('#/echanger', navigation()), { id: 'echanger', ancienne: false });
      eq(titreDe('echanger'), 'Échanger');
      eq(routeDe('#/pistes'), 'pistes');
      eq(routeDe('#pistes'), 'pistes');
      eq(routeDe('#/Pistes/'), 'pistes');
      eq(routeDe(''), '');
      eq(destination('#/pistes'), { id: 'pistes', ancienne: false });
      eq(destination('#/nimporte'), { id: ACCUEIL, ancienne: false });
      eq(destination(''), { id: 'aujourdhui', ancienne: false });
      const ids = ['aujourdhui', 'reseau'];
      eq(destination('#/echanger', { ids, alias: { echanger: 'reseau' } }), { id: 'reseau', ancienne: true });
      eq(destination('#/vieux', { ids, alias: { vieux: 'echanger', echanger: 'reseau' } }), { id: 'reseau', ancienne: true });
      eq(destination('#/a', { ids, alias: { a: 'b', b: 'a' } }), { id: 'aujourdhui', ancienne: false });
      eq(destination('#/reseau', { ids, alias: { reseau: 'aujourdhui' } }), { id: 'reseau', ancienne: false });
      eq(destination('#/constructor', { ids }), { id: 'aujourdhui', ancienne: false });
      eq(titreDe('reseau'), '');
      eq(titreDe('inconnu'), '');
    },
    'composeur : le modèle arrive pré-choisi d’après le statut de la piste': () => {
      const tpls = defaultTemplates();
      eq(modeleConseille(tpls, { status: 'todo' }), 0);
      eq(modeleConseille(tpls, { status: 'active' }), 1);
      eq(modeleConseille(tpls, { status: 'reply' }), 0);
      eq(modeleConseille([{ name: 'Ma relance' }, { name: 'Autre' }], { status: 'active' }), 0);
      eq(modeleConseille([], null), 0);
    },
    'score : borné 0–100, croissant avec la complétude': () => {
      const vide = scoreOf(normalizeCompany({ name: 'X' }));
      const pleine = scoreOf(normalizeCompany({
        name: 'X', city: 'Lille', desc: 'd', website: 'w', techs: 't', process: 'p', tips: 'c',
        positions: ['stage'], contacts: [{ name: 'A', email: 'a@b.fr' }],
        lat: 50, lng: 3, verifiedAt: new Date().toISOString().slice(0,10), confirmations: 3
      }));
      ok(vide >= 0 && vide <= 100 && pleine >= 0 && pleine <= 100);
      ok(pleine > vide);
    },
    'filtres : q / domaine / statut + tri A→Z (sans lire l’écran)': () => {
      const list = [
        normalizeCompany({ name: 'Bravo', city: 'Paris', domain: 'cyber', status: 'active', techs: 'Azure' }),
        normalizeCompany({ name: 'Alpha', city: 'Lille', domain: 'esn' })
      ];
      eq(filterCompanies(list, { q: 'azure' }).map(c => c.name), ['Bravo']);
      eq(filterCompanies(list, { domain: 'esn' }).map(c => c.name), ['Alpha']);
      eq(filterCompanies(list, { status: 'active' }).map(c => c.name), ['Bravo']);
      eq(filterCompanies(list, { sort: 'az' }).map(c => c.name), ['Alpha', 'Bravo']);
    },
    'filtres : plusieurs valeurs s’additionnent, les familles se croisent': () => {
      const list = [
        normalizeCompany({ name: 'Cyb', domain: 'cyber', status: 'todo' }),
        normalizeCompany({ name: 'Cloud', domain: 'cloud', status: 'active' }),
        normalizeCompany({ name: 'Esn', domain: 'esn', status: 'todo' })
      ];
      eq(filterCompanies(list, { domain: ['cyber', 'cloud'], sort: 'az' }).map(c => c.name),
         ['Cloud', 'Cyb']);
      eq(filterCompanies(list, { domain: ['cyber', 'cloud'], status: ['todo'] }).map(c => c.name),
         ['Cyb']);
      eq(filterCompanies(list, { domain: [], status: [] }).length, 3);
      eq(filterCompanies(list, { domain: 'esn' }).map(c => c.name), ['Esn']);
    },
    'recherche : les accents se plient, et DEUX mots cherchent deux mots': () => {
      const list = [
        normalizeCompany({ name: 'Cyberdéfense Lyon', city: 'Lyon', domain: 'cyber',
          techs: 'SOC managé, Fortinet', contacts: [{ name: 'Léa Bérard', role: 'RH' }] }),
        normalizeCompany({ name: 'CloudNine', city: 'Lille', domain: 'cloud',
          desc: 'Société d’hébergement, agréée HDS' }),
        normalizeCompany({ name: 'Thales', city: 'Gennevilliers', domain: 'cyber' })
      ];
      const noms = q => filterCompanies(list, { q }).map(c => c.name);
      eq(noms('cyberdefense'), ['Cyberdéfense Lyon']);
      eq(noms('societe'), ['CloudNine']);
      eq(noms('berard'), ['Cyberdéfense Lyon']);
      eq(noms('Bérard'), ['Cyberdéfense Lyon']);
      eq(noms('cyber lyon'), ['Cyberdéfense Lyon']);
      eq(noms('lyon cyber'), ['Cyberdéfense Lyon']);
      eq(noms('lea cyber'), ['Cyberdéfense Lyon']);
      eq(noms('  CYBER  ').length, 2);
      eq(noms('zzz'), []);
      eq(noms('').length, 3);
      eq(noms("d'hebergement"), ['CloudNine']);
    },
    'recherche : la ligne dit POURQUOI elle est là — sauf si c’est déjà à l’écran': () => {
      const c = normalizeCompany({ name: 'Cyberdéfense Lyon', city: 'Lyon', domain: 'cyber',
        techs: 'SOC managé, Fortinet', contacts: [{ name: 'Léa Bérard', role: 'RH' }] });
      const vu = { skip: ['name', 'city'] };
      eq(searchHint(c, 'cyber', vu), null);
      const h = searchHint(c, 'soc', vu);
      eq(h.field, 'techs');
      eq(h.text.slice(h.marks[0][0], h.marks[0][0] + h.marks[0][1]), 'SOC');
      const b = searchHint(c, 'berard', vu);
      eq(b.field, 'contact');
      eq(b.text.slice(b.marks[0][0], b.marks[0][0] + b.marks[0][1]), 'Bérard');
      eq(searchHint(c, 'lea cyber', vu).field, 'contact');
      const long = normalizeCompany({ name: 'X',
        desc: 'a'.repeat(120) + ' agréée HDS depuis 2019 ' + 'b'.repeat(120) });
      const e = searchHint(long, 'hds', { skip: ['name', 'city'], max: 40 });
      eq(e.text.slice(e.marks[0][0], e.marks[0][0] + e.marks[0][1]), 'HDS');
      ok(e.text.length <= 42, 'l’extrait tient dans sa fenêtre');
      const porte = normalizeCompany({ name: 'Thales', techs: 'Cybersécurité, SOC' });
      eq(searchHint(porte, 'soc', vu).text, 'Cybersécurité, SOC');
      eq(searchHint(c, '', vu), null);
      eq(searchHint(c, 'zzz', vu), null);
    },
    'recherche : le bac « à rattacher » suit, l’écran ne se contredit plus': () => {
      const bac = [
        { name: 'Nadia Rahmani', role: 'RH', email: 'n.rahmani@orange.fr', extra: { company: 'Orange Cyberdefense' } },
        { name: 'Paul Mercier', phone: '0612345678' }
      ];
      eq(filterOrphans(bac, 'nadia').map(o => o.name), ['Nadia Rahmani']);
      eq(filterOrphans(bac, 'rahmani orange').map(o => o.name), ['Nadia Rahmani']);
      eq(filterOrphans(bac, '0612').map(o => o.name), ['Paul Mercier']);
      eq(filterOrphans(bac, 'zzz'), []);
      eq(filterOrphans(bac, '').length, 2);
      eq(filterOrphans(null, 'x'), []);
    },
    'tri « À faire » : la prochaine action la plus proche d’abord, sans rien de prévu à la fin': () => {
      const list = [
        normalizeCompany({ name: 'SansRien', updatedAt: 900 }),
        normalizeCompany({ name: 'Loin', nextAction: '2030-06-01', updatedAt: 1 }),
        normalizeCompany({ name: 'Retard', nextAction: '2020-01-01', updatedAt: 1 })
      ];
      eq(filterCompanies(list, { sort: 'action' }).map(c => c.name), ['Retard', 'Loin', 'SansRien']);
    },
    'tri « Près de moi » : distance croissante, sans coordonnées à la fin': () => {
      const list = [
        normalizeCompany({ name: 'SansCoord' }),
        normalizeCompany({ name: 'Paris', lat: 48.85, lng: 2.35 }),
        normalizeCompany({ name: 'Lille', lat: 50.63, lng: 3.06 })
      ];
      eq(filterCompanies(list, { sort: 'dist', userPos: { lat: 50.69, lng: 3.17 } }).map(c => c.name),
         ['Lille', 'Paris', 'SansCoord']);
      eq(filterCompanies(list, { sort: 'dist', dir: 'desc', userPos: { lat: 50.69, lng: 3.17 } }).map(c => c.name),
         ['Paris', 'Lille', 'SansCoord']);
    },
    'tri : ↑↓ inverse chaque critère, les vides restent en fin': () => {
      const list = [
        normalizeCompany({ name: 'Bravo', updatedAt: 300 }),
        normalizeCompany({ name: 'Alpha', nextAction: '2030-06-01', updatedAt: 100 }),
        normalizeCompany({ name: 'Charlie', nextAction: '2020-01-01', updatedAt: 200 })
      ];
      eq(filterCompanies(list, { sort: 'az', dir: 'desc' }).map(c => c.name), ['Charlie', 'Bravo', 'Alpha']);
      eq(filterCompanies(list, { sort: 'action', dir: 'desc' }).map(c => c.name), ['Alpha', 'Charlie', 'Bravo']);
      eq(filterCompanies(list, { sort: 'recent', dir: 'asc' }).map(c => c.name), ['Alpha', 'Charlie', 'Bravo']);
    },
    'tri multi-niveaux : principal + départages, chacun son sens (3 max)': () => {
      const list = [
        normalizeCompany({ name: 'ActifLoin', status: 'active', nextAction: '2030-01-01', updatedAt: 1 }),
        normalizeCompany({ name: 'ActifTot', status: 'active', nextAction: '2026-01-01', updatedAt: 2 }),
        normalizeCompany({ name: 'Todo', status: 'todo', updatedAt: 3 })
      ];
      eq(filterCompanies(list, { sorts: [{ sort: 'status' }, { sort: 'action' }] }).map(c => c.name),
         ['Todo', 'ActifTot', 'ActifLoin']);
      eq(filterCompanies(list, { sorts: [{ sort: 'status' }, { sort: 'action', dir: 'desc' }] }).map(c => c.name),
         ['Todo', 'ActifLoin', 'ActifTot']);
      eq(filterCompanies(list, { sorts: [{ sort: 'dist' }, { sort: 'zzz' }, { sort: 'az' }] }).map(c => c.name),
         ['ActifLoin', 'ActifTot', 'Todo']);
      eq(filterCompanies(list, { sorts: [{ sort: 'az' }, { sort: 'recent' }, { sort: 'action' }, { sort: 'score' }] }).length, 3);
    },
    'tri : dir absent = sens naturel du critère': () => {
      eq(NATURAL_DIR.recent, 'desc'); eq(NATURAL_DIR.az, 'asc'); eq(NATURAL_DIR.action, 'asc');
      const list = [normalizeCompany({ name: 'A', updatedAt: 1 }), normalizeCompany({ name: 'B', updatedAt: 2 })];
      eq(filterCompanies(list, { sort: 'recent' }).map(c => c.name),
         filterCompanies(list, { sort: 'recent', dir: 'desc' }).map(c => c.name));
    },
    'fiche : le « Confirmer » résume ce qui a réellement changé': () => {
      const avant = { status: 'todo', notes: '', nextAction: '', nextActionText: '' };
      eq(summarizeChanges(avant, { status: 'active', notes: 'vu au forum', nextAction: '2026-01-05', nextActionText: 'Relancer' }),
         'Statut → En cours · À faire : Relancer — 05/01/2026 · Notes modifiées');
      eq(summarizeChanges(avant, Object.assign({}, avant)), '');
      eq(summarizeChanges({ status: 'todo', notes: '', nextAction: '2026-01-05', nextActionText: 'X' },
                          { status: 'todo', notes: '', nextAction: '', nextActionText: '' }),
         'Action retirée');
    },
    'prochaine action : changer le « Quoi ? » seul se valide (non-régression)': async () => {
      const { askNextAction } = await import('./ui/actions.js');
      const c = normalizeCompany({ name: 'TestQuoi', nextAction: '2030-01-02', nextActionText: 'Relancer' });
      let got = null;
      const sh = askNextAction(c, {
        preset: 'Relancer', presetDate: '2030-01-02',
        onPick: (txt, iso) => { got = { txt, iso }; }
      });
      try {
        sh.body.querySelector('#naTxt').value = 'Relancer Mme Z';
        const okBtn = sh.ov.querySelector('.modal-f .btn-primary');
        ok(okBtn);
        okBtn.click();
        eq(got, { txt: 'Relancer Mme Z', iso: '2030-01-02' });
        ok(sh.ov.classList.contains('ov-out') || !document.body.contains(sh.ov));
      } finally {
        try { sh.close(null, true); } catch (e) {}
      }
    },
    'historique : pushHist plafonne à 40 entrées': () => {
      const c = normalizeCompany({ name: 'X' });
      for (let i = 0; i < 50; i++) pushHist(c, 't' + i);
      eq(c.history.length, 40);
      eq(c.history[39].t, 't49');
    },
    'doublons : contactKey — email > téléphone > nom+rôle': () => {
      eq(contactKey({ email: ' Ana@X.fr ' }), 'e:ana@x.fr');
      eq(contactKey({ phone: '06 01 02 03 04' }), 'p:0601020304');
      eq(contactKey({ name: 'Ana', role: 'RH' }), 'n:anarh');
      eq(contactKey({}), '');
    },
    'coffre : liste de mots — 256, uniques, phrase normalisée': () => {
      eq(VAULT_WORDS.length, 256);
      eq(new Set(VAULT_WORDS).size, 256);
      ok(VAULT_WORDS.every(w => /^[a-z]{3,9}$/.test(w)));
      eq(normVaultPhrase('  Éclair   FORÊT, chien '), 'eclair foret chien');
      eq(phraseUnknownWords('aigle zzz ancre'), ['zzz']);
      const r = makeVaultPhrase(n => new Uint8Array(n));
      eq(r, Array(PHRASE_LEN).fill(VAULT_WORDS[0]).join(' '));
    },
    'coffre : vecteurs stables — méta v1, OCV1, déverrouillage': async () => {
      let n = 0;
      const rnd = len => { const u = new Uint8Array(len); for (let i = 0; i < len; i++) u[i] = (n++) & 255; return u; };
      const phrase = makeVaultPhrase(rnd);
      eq(phrase, 'aigle ancre avion balai balle bambou banane barque bassin bateau biche bijou');
      const { meta, key } = await createVault('123456', phrase, { rnd, iter: 15000, at: 1752624000000 });
      eq(JSON.stringify(meta), '{"v":1,"gen":1,"at":1752624000000,"wraps":{"pin":{"it":15000,"s":"LC0uLzAxMjM0NTY3ODk6Ow==","i":"PD0+P0BBQkNERUZH","c":"orzOHlSEfKCq8U0YCZfi+MbyTvblwxdJyoJvZwsGA3F2YcW3woL6OQSh87xmSTcI"},"phrase":{"it":15000,"s":"SElKS0xNTk9QUVJTVFVWVw==","i":"WFlaW1xdXl9gYWJj","c":"MhygJSivFk2uv1yv13efdkeiCjokvjtsppmnWv0GRh9MWqj38reXiHqaDoQV5q7y"}}}');
      const u = await unlockWithPin(meta, '123456');
      const env = await sealValue(u.key, 'oc_test', 'secret-value', rnd);
      eq(env, 'OCV1.ZGVmZ2hpamtsbW5v.CYeg+aWD3YHyn/RP7tmFlR8op+Fo22JbQ24ZGA==');
      ok(isSealed(env));
      eq(await openValue(key, 'oc_test', env), 'secret-value');
    },
    'coffre : mauvais code, phrase tolérante, AAD lié au nom': async () => {
      const rnd = len => crypto.getRandomValues(new Uint8Array(len));
      const phrase = makeVaultPhrase(rnd);
      const { meta, key } = await createVault('123456', phrase, { iter: 15000 });
      try { await unlockWithPin(meta, '000000'); throw new Error('accepté !'); }
      catch (e) { eq(e.message, 'code'); }
      try { await unlockWithPhrase(meta, 'aigle aigle aigle'); throw new Error('accepté !'); }
      catch (e) { eq(e.message, 'phrase'); }
      const u = await unlockWithPhrase(meta, '  ' + phrase.toUpperCase() + ' ');
      ok(!!u.key);
      const env = await sealValue(key, 'oc_sync_v1', 'ma phrase de liaison');
      try { await openValue(key, 'oc_data_v3', env); throw new Error('ouvert !'); }
      catch (e) { eq(e.message, 'coffre'); }
    },
    'coffre : nouveau code, PRF, rotation (gén. +1, ancien code refusé)': async () => {
      const phrase = makeVaultPhrase();
      const { meta } = await createVault('111111', phrase, { iter: 15000 });
      const meta2 = await setPin(meta, { pin: '111111' }, '222222', { iter: 15000 });
      ok(!!(await unlockWithPin(meta2, '222222')).key);
      try { await setPin(meta, { pin: '999999' }, '333333', { iter: 15000 }); throw new Error('accepté !'); }
      catch (e) { eq(e.message, 'code'); }
      const secret = new Uint8Array(32).fill(7);
      const meta3 = await addPrfWrap(meta2, { pin: '222222' }, secret, 'cred-1', { iter: 15000 });
      ok(!!(await unlockWithPrf(meta3, secret)).key);
      try { await unlockWithPrf(meta3, new Uint8Array(32).fill(8)); throw new Error('accepté !'); }
      catch (e) { eq(e.message, 'secret'); }
      const rot = await rotateVault(meta3, '444444', makeVaultPhrase(), { iter: 15000 });
      eq(rot.meta.gen, 2);
      try { await unlockWithPin(rot.meta, '222222'); throw new Error('accepté !'); }
      catch (e) { eq(e.message, 'code'); }
      ok(!!(await unlockWithPin(rot.meta, '444444')).key);
    },
    'coffre : rotation interrompue — reprise par `prev`, rien de perdu': async () => {
      const phrase = makeVaultPhrase();
      const { meta, key } = await createVault('111111', phrase, { iter: 15000 });
      const e1 = await sealValue(key, 'k1', 'valeur-1');
      const e2 = await sealValue(key, 'k2', 'valeur-2');
      try { await rotateVaultResumable(meta, { pin: '999999' }, '222222', makeVaultPhrase(), { iter: 15000 }); throw new Error('accepté !'); }
      catch (e) { eq(e.message, 'code'); }
      const rot = await rotateVaultResumable(meta, { phrase }, '222222', makeVaultPhrase(), { iter: 15000 });
      eq(rot.meta.gen, 2);
      ok(isSealed(rot.meta.prev));
      const n1 = await sealValue(rot.key, 'k1', await openValue(rot.oldKey, 'k1', e1));
      const pk = await prevKeyOf(rot.meta, rot.key);
      ok(!!pk);
      eq(await openValue(pk, 'k2', e2), 'valeur-2');
      eq(await openValue(rot.key, 'k1', n1), 'valeur-1');
      const done = clearPrev(rot.meta);
      ok(!done.prev);
      eq(await prevKeyOf(done, rot.key), null);
      try { await unlockWithPin(rot.meta, '111111'); throw new Error('accepté !'); }
      catch (e) { eq(e.message, 'code'); }
    },
    'anneau : signé, vérifié, TOFU, falsification refusée': async () => {
      if (!(await edAvailable())) return;
      const kA = await makeDeviceKeys(), kB = await makeDeviceKeys();
      const rec = await recoveryKeys('aigle ancre avion', 15000);
      let ring = await ringInit({ id: 'A', name: 'Pixel' }, kA.pub, kA.seed, rec.pub);
      ok(await verifyRing(ring, kA.pub));
      ring = await ringAddDevice(ring, kA.seed, { id: 'B', name: 'MacBook', pub: kB.pub });
      eq(ring.devices.length, 2);
      const mB = await mergeRing(null, ring);
      ok(mB.changed);
      const forged = await ringCommand(ring, kB.seed, 'wipe', 'A');
      ok(!(await mergeRing(mB.ring, forged)).changed);
    },
    'anneau : seul le principal renomme — un nom changé ailleurs est refusé': async () => {
      eq(nomAppareil('  iPhone   de\tSam \n'), 'iPhone de Sam');
      eq(nomAppareil('x'.repeat(60)).length, 40);
      if (!(await edAvailable())) return;
      const kA = await makeDeviceKeys(), kB = await makeDeviceKeys();
      const rec = await recoveryKeys('x', 15000);
      let ring = await ringInit({ id: 'A', name: 'iPhone · Safari' }, kA.pub, kA.seed, rec.pub);
      ring = await ringAddDevice(ring, kA.seed, { id: 'B', name: 'iPhone · Safari', pub: kB.pub });
      const chezB = (await mergeRing(null, ring)).ring;
      const r2 = await ringRename(ring, kA.seed, 'A', 'B', 'iPhone de Léa');
      ok(await verifyRing(r2, kA.pub));
      eq(r2.seq, ring.seq + 1);
      const m = await mergeRing(chezB, r2);
      ok(m.changed);
      eq(deviceIn(m.ring, 'B').name, 'iPhone de Léa');
      try { await ringRename(chezB, kB.seed, 'B', 'B', 'Moi'); throw new Error('accepté !'); }
      catch (e) { eq(e.message, 'principal'); }
      const falsifie = JSON.parse(JSON.stringify(r2));
      falsifie.devices.find(d => d.id === 'A').name = 'Usurpé';
      falsifie.seq += 1;
      ok(!(await mergeRing(m.ring, falsifie)).changed);
      try { await ringRename(r2, kA.seed, 'A', 'B', '   '); throw new Error('accepté !'); }
      catch (e) { eq(e.message, 'vide'); }
      eq((await ringRename(r2, kA.seed, 'A', 'B', ' iPhone de Léa ')).seq, r2.seq);
    },
    'anneau : commandes ciblées, appliquées une seule fois': async () => {
      if (!(await edAvailable())) return;
      const kA = await makeDeviceKeys(), kB = await makeDeviceKeys();
      const rec = await recoveryKeys('x', 15000);
      let ring = await ringInit({ id: 'A', name: 'A' }, kA.pub, kA.seed, rec.pub);
      ring = await ringAddDevice(ring, kA.seed, { id: 'B', name: 'B', pub: kB.pub });
      ring = await ringCommand(ring, kA.seed, 'lock', 'B', 'c1');
      const acts = actionsFor(ring, 'B', []);
      eq(acts, [{ cid: 'c1', cmd: 'lock' }]);
      eq(actionsFor(ring, 'B', ['c1']), []);
      eq(actionsFor(ring, 'A', []), []);
    },
    'anneau : bannir = génération +1, le retour d’un banni est ignoré': async () => {
      if (!(await edAvailable())) return;
      const kA = await makeDeviceKeys(), kB = await makeDeviceKeys();
      const rec = await recoveryKeys('x', 15000);
      let ring = await ringInit({ id: 'A', name: 'A' }, kA.pub, kA.seed, rec.pub);
      ring = await ringAddDevice(ring, kA.seed, { id: 'B', name: 'B', pub: kB.pub });
      const banned = await ringCommand(ring, kA.seed, 'ban', 'B');
      eq(banned.gen, 2);
      ok(!deviceIn(banned, 'B'));
      ok(!(await mergeRing(banned, ring)).changed);
    },
    'anneau : transfert du rôle signé par l’ancien principal': async () => {
      if (!(await edAvailable())) return;
      const kA = await makeDeviceKeys(), kB = await makeDeviceKeys();
      const rec = await recoveryKeys('x', 15000);
      let ring = await ringInit({ id: 'A', name: 'A' }, kA.pub, kA.seed, rec.pub);
      ring = await ringAddDevice(ring, kA.seed, { id: 'B', name: 'B', pub: kB.pub });
      const mB = await mergeRing(null, ring);
      const t = await ringTransfer(ring, kA.seed, 'B');
      const mB2 = await mergeRing(mB.ring, t);
      ok(mB2.changed);
      eq(mB2.ring.main, 'B');
      eq(deviceIn(mB2.ring, 'A').role, 'member');
    },
    'anneau : le principal renouvelle la clé de secours SANS l’ancienne phrase': async () => {
      if (!(await edAvailable())) return;
      const kA = await makeDeviceKeys(), kB = await makeDeviceKeys();
      const rec = await recoveryKeys('phrase perdue', 15000);
      let ring = await ringInit({ id: 'A', name: 'A' }, kA.pub, kA.seed, rec.pub);
      ring = await ringAddDevice(ring, kA.seed, { id: 'B', name: 'B', pub: kB.pub });
      const mB = await mergeRing(null, ring);
      const neuve = await recoveryKeys('phrase neuve', 15000);
      const rk = await ringRekey(ring, kA.seed, 'A', neuve.pub);
      const mB2 = await mergeRing(mB.ring, rk);
      ok(mB2.changed, 'B accepte : signé par le principal qu’il connaît');
      ok(!mB2.recovered, 'ce n’est pas une récupération — personne n’est écarté');
      eq(mB2.ring.recovery, neuve.pub);
      eq(mB2.ring.gen, 1);
      eq(mB2.ring.main, 'A');
      eq((mB2.ring.devices || []).length, 2);
      const secours = await ringRecover(mB2.ring, neuve.seed, { id: 'B', name: 'B' }, kB.pub,
        (await recoveryKeys('encore une autre', 15000)).pub);
      ok((await mergeRing(mB2.ring, secours)).recovered, 'la phrase neuve ouvre bien le secours');
      const vieux = await ringRecover(mB2.ring, rec.seed, { id: 'B', name: 'B' }, kB.pub, neuve.pub);
      ok(!(await mergeRing(mB2.ring, vieux)).recovered, 'l’ancienne phrase ne récupère plus');
      let refus = '';
      try { await ringRekey(mB2.ring, kB.seed, 'B', neuve.pub); }
      catch (e) { refus = e.message; }
      eq(refus, 'principal');
    },
    'anneau : récupération par la phrase — vraie acceptée, fausse refusée': async () => {
      if (!(await edAvailable())) return;
      const kA = await makeDeviceKeys(), kB = await makeDeviceKeys();
      const rec = await recoveryKeys('bonne phrase', 15000);
      let ring = await ringInit({ id: 'A', name: 'A' }, kA.pub, kA.seed, rec.pub);
      ring = await ringAddDevice(ring, kA.seed, { id: 'B', name: 'B', pub: kB.pub });
      const newRec = await recoveryKeys('phrase renouvelee', 15000);
      const good = await ringRecover(ring, rec.seed, { id: 'B', name: 'B' }, kB.pub, newRec.pub);
      const mA = await mergeRing(ring, good);
      ok(mA.changed && mA.recovered);
      eq(mA.ring.main, 'B');
      eq(mA.ring.gen, 2);
      const badRec = await recoveryKeys('mauvaise phrase', 15000);
      const bad = await ringRecover(ring, badRec.seed, { id: 'B', name: 'B' }, kB.pub, newRec.pub);
      ok(!(await mergeRing(ring, bad)).changed);
    },
    'diagnostic : le navigateur et le système, au grain qui sert': () => {
      const nav = ua => browserFromUA(ua).nom + ' ' + browserFromUA(ua).version;
      eq(nav('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0'), 'Edge 130');
      eq(nav('Mozilla/5.0 (Windows NT 10.0) Chrome/129.0.0.0 Safari/537.36 OPR/115.0.0.0'), 'Opera 115');
      eq(nav('Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36'), 'Chrome 130');
      eq(nav('Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36'), 'Samsung Internet 27');
      eq(nav('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 CriOS/130.0.0.0 Mobile/15E148 Safari/604.1'), 'Chrome 130');
      eq(nav('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1'), 'Safari 17');
      eq(nav('Mozilla/5.0 (X11; Linux x86_64; rv:131.0) Gecko/20100101 Firefox/131.0'), 'Firefox 131');
      eq(browserFromUA('').nom, 'inconnu');
      eq(systemFromUA('Mozilla/5.0 (Linux; Android 15; Pixel 9) Mobile'), 'Android');
      eq(systemFromUA('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X)'), 'iOS');
      eq(systemFromUA('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'Windows');
      eq(systemFromUA('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'), 'macOS');
      eq(systemFromUA('Mozilla/5.0 (X11; CrOS x86_64)'), 'ChromeOS');
      eq(systemFromUA('Mozilla/5.0 (X11; Linux x86_64)'), 'Linux');
      eq(systemFromUA(''), 'inconnu');
    },
    'diagnostic : rien de personnel n’en sort — que des nombres': () => {
      const secrets = ['Dassault Systèmes', 'Jean Dupont', 'jean.dupont@exemple.fr',
        '06 12 34 56 78', '12 rue des Lilas, 31000 Toulouse', 'Relance envoyée',
        'Mahi Étudiant', 'mahi@exemple.fr', 'Mon modèle de relance'];
      const d = diagnosticData({
        ua: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36',
        langue: 'fr-FR', largeur: 390, hauteur: 844, theme: 'dark', backend: 'idb',
        installee: true, enLigne: false, protection: true, relie: true,
        companies: [
          { name: 'Dassault Systèmes', address: '12 rue des Lilas, 31000 Toulouse',
            contacts: [{ name: 'Jean Dupont', email: 'jean.dupont@exemple.fr', phone: '06 12 34 56 78' }] },
          { name: 'Autre Boîte', contacts: [] }
        ],
        orphans: [{ name: 'Jean Dupont', email: 'jean.dupont@exemple.fr' }],
        tombs: [{ id: 'c1', t: 1 }, { id: 'c2', t: 2 }, { id: 'c3', t: 3 }],
        journal: [{ t: 1, txt: 'Relance envoyée' }],
        profile: { name: 'Mahi Étudiant', email: 'mahi@exemple.fr',
                   templates: [{ name: 'Mon modèle de relance', body: 'Bonjour' }] },
        documents: [{ key: 'cv_1', size: 240000 }, { key: 'lm_1', size: 180000 }]
      });
      eq([d.pistes, d.contacts, d.arattacher, d.suppressions], [2, 1, 1, 3]);
      eq([d.documents, d.modeles, d.journal], [2, 1, 1]);
      eq(d.navigateur + ' · ' + d.systeme, 'Chrome 130 · Android');
      eq([d.installee, d.enLigne, d.protection, d.relie, d.theme], [true, false, true, true, 'sombre']);
      eq(d.stockage, 'IndexedDB');
      ok(d.octets > 0 && d.octetsDocs === 420000);
      const txt = diagnosticText(d);
      const brut = JSON.stringify(d) + '\n' + txt;
      for (const s of secrets)
        if (brut.includes(s)) throw new Error('« ' + s +' » a fui dans le diagnostic');
      eq(txt.split('\n').length, 6);
      ok(/Transport : \d+ relais · \d+ joint\(s\) · \d+ qui porte\(nt\)/.test(txt));
      ok(txt.startsWith('Appareil : '));
      ok(!/\d+\.\d+\.\d+/.test(txt));
      ok(txt.includes('390×844') && txt.includes('2 piste(s)') && txt.includes('hors ligne'));
    },
    'diagnostic : une app vide se raconte quand même, sans mentir sur les poids': () => {
      const txt = diagnosticText(diagnosticData({ backend: 'memory' }));
      eq(txt.split('\n').length, 6);
      ok(txt.includes('mémoire (rien ne survit)'));
      ok(txt.includes('Transport : 0 relais · 0 joint(s) · 0 qui porte(nt)'));
      ok(txt.includes('Documents : 0 (0 Ko)'));
      ok(txt.includes('sans protection') && txt.includes('appareils non reliés'));
      ok(txt.includes('inconnu') && txt.includes('0×0'));
    },
    'diagnostic : les relais qui refusent ET ceux qui avalent se disent': () => {
      const avec = diagnosticText(diagnosticData({
        relais: { total: 9, open: 9, vivants: 5, refus: 4 } }));
      ok(avec.includes('9 relais · 9 joint(s) · 5 qui porte(nt) · 4 qui refuse(nt) de relayer'));
      const silence = diagnosticText(diagnosticData({
        relais: { total: 10, open: 10, vivants: 0, refus: 0, muets: 10 } }));
      ok(silence.includes('10 relais · 10 joint(s) · 0 qui porte(nt) · 10 qui avale(nt) en silence'));
      ok(!silence.includes('refuse'));
      const sans = diagnosticText(diagnosticData({
        relais: { total: 9, open: 9, vivants: 9, refus: 0, muets: 0 } }));
      ok(!sans.includes('refuse') && !sans.includes('avale'));
      eq(avec.split('\n').length, 6);
      eq(sans.split('\n').length, 6);
      eq(silence.split('\n').length, 6);
    },
    'aides : relances dues — retard d’abord, pistes travaillées ensuite': () => {
      const comps = [
        { id: 'c1', name: 'A', nextAction: '2026-07-01', history: [{ t: 'Email envoyé' }, { t: 'Relance envoyée' }] },
        { id: 'c2', name: 'B', nextAction: '2026-07-01' },
        { id: 'c3', name: 'C', nextAction: '2026-07-16' },
        { id: 'c4', name: 'D', nextAction: '2026-08-01' },
        { id: 'c5', name: 'E', nextAction: '2026-07-01', closedReason: 'won' }
      ];
      eq(dueFollowups(comps, '2026-07-16').map(x => x.id), ['c1', 'c2', 'c3']);
      eq(dueFollowups(comps, '2026-07-16')[0].lateDays, 15);
    },
    'vécu : vocabulaire fermé, et un nom qui ne déborde pas': () => {
      eq(normalizeCompany({ name: 'A', vecu: 'stage' }).vecu, 'stage');
      eq(normalizeCompany({ name: 'A', vecu: 'patron' }).vecu, undefined);
      eq(normalizeCompany({ name: 'A' }).vecu, undefined);
      eq(normalizeCompany({ name: 'A', vecuQui: 'Léa' }).vecuQui, undefined);
      eq(normalizeCompany({ name: 'A', vecu: 'stage', vecuQui: '  Léa  ' }).vecuQui, 'Léa');
      eq(normalizeCompany({ name: 'A', vecu: 'stage', vecuQui: 'x'.repeat(200) }).vecuQui.length, 40);
    },
    'vécu : il voyage AVEC un prénom, et seulement s’il existe': () => {
      const c = normalizeCompany({ name: 'Adrastia', vecu: 'stage', status: 'reply', notes: 'privé' });
      const sans = normalizeCompany({ name: 'Ostral', status: 'reply', notes: 'privé' });
      const p = sharePayload([c, sans], null, 'Léa');
      eq(p.companies[0].vecu, 'stage');
      eq(p.companies[0].vecuQui, 'Léa');
      eq(p.companies[1].vecu, undefined);
      eq(p.companies[1].vecuQui, undefined);
      eq(p.companies[0].status, undefined);
      eq(p.companies[0].notes, undefined);
    },
    'vécu : la fusion garde le PLUS FORT, jamais le premier arrivé': () => {
      const mien = [normalizeCompany({ name: 'Adrastia', vecu: 'connait', vecuQui: 'Sam' })];
      mergeIncoming([{ name: 'Adrastia', vecu: 'alternance', vecuQui: 'Léa' }], mien);
      eq(mien[0].vecu, 'alternance');
      eq(mien[0].vecuQui, 'Léa');
      mergeIncoming([{ name: 'Adrastia', vecu: 'entretien', vecuQui: 'Tom' }], mien);
      eq(mien[0].vecu, 'alternance');
      eq(mien[0].vecuQui, 'Léa');
      const vide = [normalizeCompany({ name: 'Ostral' })];
      mergeIncoming([{ name: 'Ostral', vecu: 'stage', vecuQui: 'Awa' }], vide);
      eq(vide[0].vecu, 'stage');
      eq(vide[0].vecuQui, 'Awa');
    },
    'vécu : l’ordre du vocabulaire est le contrat de tri': () => {
      const p = k => VECU[k].poids;
      ok(p('alternance') > p('stage') && p('stage') > p('entretien') && p('entretien') > p('connait'));
      eq(Object.keys(VECU).length, 4);
    },
    'aides : sans nouvelles — jamais les pistes qu’on n’a pas engagées': () => {
      const c = (id, o) => Object.assign({ id, name: id, status: 'active',
        history: [{ d: '2026-06-01', t: 'Statut → En cours' }] }, o);
      const l = silentPistes([
        c('engagee'),
        c('jamais', { status: 'todo' }),
        c('planifiee', { nextAction: '2026-07-20' }),
        c('close', { closedReason: 'rejected' }),
        c('fraiche', { history: [{ d: '2026-07-12', t: 'x' }] })
      ], '2026-07-15');
      eq(l.map(x => x.id), ['engagee']);
    },
    'aides : reçues et jamais reprises — qui compte, et à partir de quand': () => {
      const J = jour => Date.UTC(2026, 6, jour);
      const journal = [
        { t: J(1),  txt: 'Reçu de Léa : +3 piste(s)',    ids: ['dort', 'lancee', 'planif'] },
        { t: J(9),  txt: 'Reçu du groupe : +1 piste(s)', ids: ['fraiche'] },
        { t: J(5),  txt: 'Reçu de Awa : +1 piste(s)',    ids: ['dort'] },
        { t: J(2),  txt: 'Donné (QR) : 1 piste(s)',      ids: ['mienne'] }
      ];
      const c = (id, o) => Object.assign({ id, name: id, status: 'todo' }, o);
      const l = recuesDormantes([
        c('dort'),
        c('lancee', { status: 'active' }),
        c('planif', { nextAction: '2026-07-20' }),
        c('fraiche'),
        c('mienne'),
        c('close', { closedReason: 'rejected' })
      ], journal, '2026-07-15');
      eq(l.map(x => x.id), ['dort']);
      eq(l[0].qui, 'Léa');
      eq(l[0].jours, 14);
      const w = (id, o) => Object.assign({ id, name: id, status: 'todo' }, o);
      const meme = [{ t: J(1), txt: 'Reçu de Léa : +3 piste(s)', ids: ['nue', 'deux', 'mail'] }];
      const tri = recuesDormantes([
        w('nue'),
        w('deux', { contacts: [{ name: 'A' }, { name: 'B' }] }),
        w('mail', { contacts: [{ name: 'C', email: 'c@x.test' }] })
      ], meme, '2026-07-15');
      eq(tri.map(x => x.id), ['mail', 'deux', 'nue']);
      eq(recuesDormantes([c('fraiche')],
        [{ t: J(9), txt: 'Reçu du groupe : +1 piste(s)', ids: ['fraiche'] }],
        new Date(J(9 + SILENCE_RELANCE)).toISOString().slice(0, 10)).length, 1);
      eq(recuesDormantes([c('fraiche')],
        [{ t: J(9), txt: 'Reçu du groupe : +1 piste(s)', ids: ['fraiche'] }],
        new Date(J(9 + SILENCE_RELANCE - 1)).toISOString().slice(0, 10)).length, 0);
    },
    'aides : jamais données — muet tant qu’on n’a jamais donné': () => {
      const c = (id, o) => Object.assign({ id, name: id, status: 'todo', updatedAt: 1 }, o);
      const pistes = [c('a', { updatedAt: 3 }), c('b', { updatedAt: 9 }),
                      c('close', { closedReason: 'won' }), c('demo', { demo: true })];
      eq(jamaisDonnees(pistes, [{ t: 1, txt: 'Reçu du groupe : +1 piste(s)', ids: ['a'] }]), []);
      const l = jamaisDonnees(pistes, [{ t: 1, txt: 'Donné (QR) : 1 piste(s)', ids: ['a'] }]);
      eq(l.map(x => x.id), ['b']);
    },
    'aides : sans nouvelles — trois crans, tirés des données de relance': () => {
      const a = j => silentPistes([{ id: 'x', name: 'X', status: 'active',
        history: [{ d: '2026-07-15', t: 'x' }] }],
        new Date(Date.UTC(2026, 6, 15 + j)).toISOString().slice(0, 10))[0];
      eq(a(SILENCE_RELANCE - 1), undefined);
      eq(a(SILENCE_RELANCE).cran, 'soon');
      eq(a(SILENCE_DERNIERE - 1).cran, 'soon');
      eq(a(SILENCE_DERNIERE).cran, 'now');
      eq(a(SILENCE_TROP_TARD - 1).cran, 'now');
      eq(a(SILENCE_TROP_TARD).cran, 'late');
      eq(a(SILENCE_RELANCE).geste, 'relancer');
      eq(a(SILENCE_TROP_TARD).geste, 'clore');
    },
    'aides : sans nouvelles — le plus long d’abord, une réponse pèse plus': () => {
      const c = (id, jour, status) => ({ id, name: id, status,
        history: [{ d: jour, t: 'x' }] });
      const l = silentPistes([
        c('vieux', '2026-06-01', 'active'),
        c('recent', '2026-07-01', 'active'),
        c('recent-repondu', '2026-07-01', 'reply')
      ], '2026-07-20');
      eq(l.map(x => x.id), ['vieux', 'recent-repondu', 'recent']);
    },
    'aides : la dernière trace vient de l’historique, pas d’updatedAt': () => {
      const c = { id: 'x', name: 'X', status: 'active',
        history: [{ d: '2026-06-01', t: 'Statut → En cours' }],
        updatedAt: Date.UTC(2026, 6, 14) };
      eq(derniereTrace(c, '2026-07-15'), 44);
      eq(derniereTrace({ updatedAt: Date.UTC(2026, 6, 1) }, '2026-07-15'), 14);
      eq(derniereTrace({ history: [{ d: '2027-01-01', t: 'x' }] }, '2026-07-15'), 0);
      eq(derniereTrace({ updatedAt: 9 }, '2026-07-15'), 0);
      eq(silentPistes([{ id: 'v', name: 'Vieille', status: 'applied', updatedAt: 9 }], '2026-07-15'), []);
    },
    'aides : les verbes proposés suivent l’état de la piste': () => {
      const v = s => nextActionSuggestions({ status: s });
      ok(v('todo')[0] === 'Envoyer la candidature', 'à contacter : envoyer d’abord');
      ok(v('active')[0] === 'Relancer', 'en cours : relancer d’abord');
      ok(v('reply')[0] === 'Répondre', 'réponse : répondre d’abord');
      ok(v('todo').length === 3 && v('active').length === 3, 'trois verbes, pas plus');
      ok(nextActionSuggestions({ status: 'zzz' }).length === 3, 'état inconnu : le défaut');
      ok(nextActionSuggestions(null).length === 3, 'aucune piste : le défaut');
      const dup = nextActionSuggestions({ status: 'active', nextActionText: '  relancer ' });
      ok(!dup.some(x => x.toLowerCase() === 'relancer'), 'le libellé déjà posé disparaît');
      ok(dup.length === 2, 'les deux autres restent');
    },
    'aides : canalCourt dit le canal avec le mot du bouton': () => {
      eq(canalCourt('partage en groupe'), 'groupe');
      eq(canalCourt('QR rendez-vous'), 'QR');
      eq(canalCourt('QR'), 'QR');
      eq(canalCourt('fichier'), 'fichier');
      eq(canalCourt('fichier chiffré'), 'fichier chiffré');
      eq(canalCourt('partage promo'), 'groupe');
      eq(canalCourt('pigeon voyageur'), 'pigeon voyageur');
      eq(canalCourt(''), '');
      eq(canalCourt(null), '');
      eq(canalCourt(undefined), '');
      const fil = exchangeLog([
        { t: 1, txt: 'Donné (partage en groupe) : 7 piste(s)' },
        { t: 2, txt: 'Donné (QR rendez-vous) : 2 piste(s)' }
      ]);
      eq(fil.map(x => x.canal).join(','), 'QR rendez-vous,partage en groupe');
      eq(fil.map(x => canalCourt(x.canal)).join(','), 'QR,groupe');
    },
    'fusion : les pistes touchées sont nommées — « Tes échanges » les rouvre': () => {
      const comps = [normalizeCompany({ id: 'pi-ex', name: 'Alpha', city: 'Lille' })];
      const st = mergeIncoming([
        { name: 'Alpha', city: 'Lille', techs: 'Azure' },
        { name: 'Beta', city: 'Paris' },
        { name: 'Alpha', city: 'Lille' }
      ], comps);
      eq(st.addedC, 1); eq(st.enriched, 1);
      eq(st.ids.length, 2);
      eq(st.ids.includes('pi-ex'), true);
      eq(st.ids.includes(comps.find(c => c.name === 'Beta').id), true);
      eq(st.ids.every(id => comps.some(c => c.id === id)), true);
      const c2 = [normalizeCompany({ id: 'pi-un', name: 'Gamma' })];
      const st2 = mergeIncoming([
        { name: 'Gamma', city: 'Nantes' },
        { name: 'Gamma', techs: 'Kubernetes' }
      ], c2);
      eq(st2.ids, ['pi-un']);
    },
    'aides : signature collée → contact, sans jamais inventer': () => {
      const got = contactFromSignature(
        'Nadia Rahmani\nResponsable RH — Orange Cyberdefense\nnadia.rahmani@orange.fr\nTél : +33 6 12 34 56 78\nwww.orangecyberdefense.com');
      eq(got.name, 'Nadia Rahmani');
      ok(/Responsable RH/.test(got.role));
      eq(got.email, 'nadia.rahmani@orange.fr');
      ok(got.phone.replace(/\D/g, '').length >= 9);
      ok(/orangecyberdefense/.test(got.link));
      eq(contactFromSignature('theo.vasseur@ovh.com').name, 'Theo Vasseur');
      eq(contactFromSignature('Bonjour, cordialement'), null);
    },
    'partage : ne faire sortir que les personnes retenues': () => {
      const c = normalizeCompany({ name: 'Capgemini', contacts: [
        { id: 'ct1', name: 'Léa', email: 'lea@cap.fr' },
        { id: 'ct2', name: 'Marc', email: 'marc@cap.fr' },
        { id: 'ct3', name: 'Sofia', email: 'sofia@cap.fr' }
      ] });
      eq(communityView(c).contacts.length, 3);
      eq(sharePayload([c]).companies[0].contacts.length, 3);
      const deux = communityView(c, ['ct1', 'ct3']);
      eq(deux.contacts.map(t => t.name).join(','), 'Léa,Sofia');
      eq(deux.name, 'Capgemini');
      eq(communityView(c, []).contacts.length, 0);
      const p = sharePayload([c], x => x.id === c.id ? ['ct2'] : null);
      eq(p.companies[0].contacts.map(t => t.name).join(','), 'Marc');
      ok(!('id' in p.companies[0].contacts[0]));
      ok(!('activatedAt' in p.companies[0].contacts[0]));
    },
    'analyse e-mails : résultat sensible scellé au repos': () => {
      eq(ANALYSIS_KEY, 'oc_analysis_v1');
      ok(SEALABLE.has(ANALYSIS_KEY));
    },
    'verrou : codes triviaux refusés (suites, répétitions)': async () => {
      const { isWeakPin } = await import('./ui/verrou.js');
      ok(isWeakPin('000000'));
      ok(isWeakPin('123456'));
      ok(isWeakPin('654321'));
      ok(isWeakPin('901234'));
      ok(!isWeakPin('280941'));
    },
    'stockage : valeur scellée sans clé = `verrou`, jamais un null': async () => {
      if (vaultActive()) return;
      const probe = 'oc_probe_vault';
      const { key } = await createVault('123456', makeVaultPhrase(), { iter: 15000 });
      const env = await sealValue(key, probe, '{"x":1}');
      await kvSet(probe, env);
      try { await kvGet(probe); throw new Error('lisible !'); }
      catch (e) { eq(e.message, 'verrou'); }
      eq(await openValue(key, probe, env), '{"x":1}');
      await kvDel(probe);
      eq(await kvGet(probe), null);
    },
    'stockage : re-scellement reprenable — l’enveloppe déjà migrée est reconnue': async () => {
      if (vaultActive()) return;
      let p0 = null, r0 = null;
      try { p0 = await kvGet(PROMO_KEY); r0 = await kvGet(RELAYS_KEY); }
      catch (e) { return; }
      const vOld = await createVault('111111', makeVaultPhrase(), { iter: 15000 });
      const vNew = await createVault('222222', makeVaultPhrase(), { iter: 15000 });
      await kvSet(PROMO_KEY, await sealValue(vOld.key, PROMO_KEY, 'ancienne'));
      await kvSet(RELAYS_KEY, await sealValue(vNew.key, RELAYS_KEY, 'deja-migree'));
      const n = await vaultReseal(vOld.key, vNew.key);
      eq(n, 1);
      eq(await kvGet(PROMO_KEY), 'ancienne');
      eq(await kvGet(RELAYS_KEY), 'deja-migree');
      vaultDetach();
      await (p0 == null ? kvDel(PROMO_KEY) : kvSet(PROMO_KEY, p0));
      await (r0 == null ? kvDel(RELAYS_KEY) : kvSet(RELAYS_KEY, r0));
    }
  };
  for (const name of Object.keys(tests)){
    try { await tests[name](); R.push({ test: name, résultat: '✓' }); }
    catch (e) { R.push({ test: name, résultat: '✗ ' + (e && e.message) }); }
  }
  const ko = R.filter(r => r.résultat !== '✓').length;
  console.table(R);
  if (ko) console.warn('Auto-tests :', ko, 'échec(s) sur', R.length);
  window.__ocTests = R;
  return R;
}
