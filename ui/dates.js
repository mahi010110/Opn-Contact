import { todayISO, localISO } from '../engine/utils.js';

const fmt = o => new Intl.DateTimeFormat('fr-FR', o);
const F = { heure: fmt({ hour: '2-digit', minute: '2-digit' }), court: fmt({ weekday: 'short', day: '2-digit', month: '2-digit' }),
  jourCourt: fmt({ weekday: 'short' }), jourMois: fmt({ day: '2-digit', month: '2-digit' }), jourLong: fmt({ weekday: 'long' }),
  long: fmt({ weekday: 'long', day: 'numeric', month: 'long' }), longAn: fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) };

export function plusDaysISO(n){
  const d = new Date();
  d.setDate(d.getDate() + n);
  return localISO(d);
}
export function nextMondayISO(){
  const d = new Date();
  d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7));
  return localISO(d);
}
export function diffDays(iso){
  return Math.round((new Date(iso + 'T12:00:00') - new Date(todayISO() + 'T12:00:00')) / 86400000);
}
export function frDate(iso){
  const d = new Date(iso + 'T12:00:00');
  if (isNaN(d)) return iso;
  return F.court.format(d);
}
export function frToday(){
  return F.long.format(new Date());
}
export function relLabel(iso){
  const n = diffDays(iso);
  if (n === 0) return 'aujourd’hui';
  if (n === 1) return 'demain';
  return (n > 0 ? '+' : '–') + Math.abs(n) + ' j';
}

export function silenceMarkHTML(sil){
  if (!sil) return '';
  return `<span class="mark mark-${sil.cran}">${sil.jours} j</span>`;
}
export function dueMarkHTML(iso){
  if (!iso) return '';
  const n = diffDays(iso);
  const cran = n < 0 ? 'mark-late' : n === 0 ? 'mark-now' : n <= 2 ? 'mark-soon' : 'mark-far';
  return `<span class="mark ${cran}">${relLabel(iso)}</span>`;
}
