
export const RELAIS_DEFAUT = [
  'wss://nostr-relay.corb.net',
  'wss://nostr.sathoarder.com',
  'wss://nos.lol',
  'wss://bucket.coracle.social',
  'wss://relay.froth.zone',
  'wss://nostr-01.yakihonne.com',
  'wss://nostr.data.haus'
];

export const TURN_DEFAUT = [];

export const SANS_PAIR_DONNEUR_MS = 45000;
export const SANS_PAIR_RECEVEUR_MS = 15000;

export const PORTAGE_APRES_MS = 4000;
export const PORTAGE_RELANCE_MS = 3000;
export const PORTAGE_SILENCE_MS = 12000;
export const PORTAGE_PAS_MS = 150;

export function relayTally(socks, repondu, refus, portent){
  const t = { total: 0, open: 0, pending: 0, vivants: 0, refus: 0, muets: 0 };
  for (const k in (socks || {})){
    const s = socks[k];
    if (!s) continue;
    t.total++;
    if (s.readyState === 1){
      t.open++;
      const parle = !repondu || repondu.has(k);
      const porte = !!(portent && portent.has(k));
      const refuse = !!(refus && refus.has(k)) && !porte;
      if (refuse) t.refus++;
      if (parle && !refuse) t.vivants++;
      if (parle && !refuse && portent && !porte) t.muets++;
    } else if (s.readyState === 0) t.pending++;
  }
  return t;
}

export function liaisonStage({ relays, peers, exchanged, rtcFail, graceOver }){
  if (peers > 0) return exchanged ? 'on' : 'link';
  const r = relays || { total: 0, open: 0 };
  if (r.total && !r.open) return graceOver ? 'norelay' : 'connecting';
  if (rtcFail) return 'rtcfail';
  if (!r.total || !r.open) return 'connecting';
  const vivants = r.vivants === undefined ? r.open : r.vivants;
  if (!vivants) return graceOver ? 'norelay' : 'connecting';
  return 'wait';
}

export function causeLiaison(err){
  const t = String((err && err.error) || err || '').toLowerCase();
  if (!t) return 'inconnu';
  if (t.includes('incorrect room password')) return 'motdepasse';
  if (t.includes('urls and credentials')) return 'turnmuet';
  if (t.includes('configure turn servers')) return 'sansturn';
  return 'inconnu';
}

export const TURN_MAX = 4;
export function parseTurn(raw){
  const lines = String(raw || '').split(/\n+/).map(x => x.trim()).filter(Boolean);
  if (lines.length > TURN_MAX) throw new Error('quatre');
  const out = [];
  for (const line of lines){
    const parts = line.split(/\s+/);
    if (parts.length !== 3) throw new Error('adresse');
    const [url, username, credential] = parts;
    if (!/^turns?:[^\s/@?]+/.test(url)) throw new Error('adresse');
    out.push({ urls: url, username, credential });
  }
  return out;
}
export const turnText = list => (list || [])
  .map(e => [e.urls, e.username, e.credential].filter(Boolean).join(' ')).join('\n');
