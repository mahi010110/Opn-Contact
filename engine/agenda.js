
export const RAPPEL_HEURE = '09:00';
const DUREE_MIN = 15;

const jourValide = iso => /^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))
  && !Number.isNaN(Date.parse(iso + 'T00:00:00Z'));
const horodate = (iso, hhmm) => iso.replace(/-/g, '') + 'T' + hhmm.replace(':', '') + '00';
const fin = hhmm => {
  const [h, m] = hhmm.split(':').map(Number);
  const t = h * 60 + m + DUREE_MIN;
  return String(Math.floor(t / 60) % 24).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
};
const echappe = s => String(s || '')
  .replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
function plie(ligne){
  const enc = new TextEncoder();
  const out = [];
  let cur = '', n = 0;
  for (const ch of ligne){
    const b = enc.encode(ch).length;
    if (n + b > (out.length ? 74 : 75)){ out.push(cur); cur = ''; n = 0; }
    cur += ch; n += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}

export function rappelICS({ uid, titre, date, details = '', heure = RAPPEL_HEURE, maintenant = new Date() } = {}){
  if (!jourValide(date) || !String(titre || '').trim()) return '';
  const stamp = maintenant.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Opn Contact//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    'UID:' + String(uid || 'rappel').replace(/[^\w.-]/g, '') + '@opencontact',
    'DTSTAMP:' + stamp,
    'DTSTART:' + horodate(date, heure),
    'DTEND:' + horodate(date, fin(heure)),
    'SUMMARY:' + echappe(titre),
    details ? 'DESCRIPTION:' + echappe(details) : null,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + echappe(titre), 'TRIGGER:PT0M', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'
  ].filter(Boolean).map(plie).join('\r\n') + '\r\n';
}

export function lienAgendaGoogle({ titre, date, details = '', heure = RAPPEL_HEURE } = {}){
  if (!jourValide(date) || !String(titre || '').trim()) return '';
  const p = new URLSearchParams({
    action: 'TEMPLATE',
    text: String(titre),
    dates: horodate(date, heure) + '/' + horodate(date, fin(heure))
  });
  if (details) p.set('details', String(details));
  return 'https://calendar.google.com/calendar/render?' + p.toString().replace('%2F', '/');
}

export function formeAgenda(ua){
  return /iPhone|iPad|iPod|Macintosh|Mac OS X/.test(String(ua || '')) ? 'ics' : 'google';
}
