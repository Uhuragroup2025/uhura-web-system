/**
 * El periodo que se mira en Capacidad (§50.7): cómo se llama y cómo se pasa de semana a mes sin perder el lugar.
 * Solo hacia adelante: 0 = el actual, 1 = el siguiente. Lo pasado está en Tiempos.
 */

export type CapacityView = 'today' | 'week' | 'month';

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const noon = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`);
const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** «4 al 8 ene», «28 dic al 1 ene», «29 dic». */
const short = (iso: string) => `${noon(iso).getDate()} ${MONTHS[noon(iso).getMonth()].slice(0, 3)}`;
const range = (a: string, b: string) => (a.slice(0, 7) === b.slice(0, 7) ? `${noon(a).getDate()} al ${short(b)}` : `${short(a)} al ${short(b)}`);
const mondayOf = (d: Date) => { const m = new Date(d); m.setDate(m.getDate() - ((m.getDay() + 6) % 7)); return m; };

/** Lunes a viernes de un mes (con festivos): 0 = el mes en curso, 1 = el siguiente. */
export function monthWeekdaysOf(todayIso: string, offset: number): string[] {
  const t = noon(todayIso);
  const d = new Date(t.getFullYear(), t.getMonth() + offset, 1, 12);
  const month = d.getMonth();
  const out: string[] = [];
  for (; d.getMonth() === month; d.setDate(d.getDate() + 1)) if (d.getDay() !== 0 && d.getDay() !== 6) out.push(isoOf(d));
  return out;
}

/** Al pasar de «Semana» a «Mes»: el mes en que empieza la semana que se estaba viendo. */
export function monthOffsetOfWeek(todayIso: string, weekOffset: number): number {
  if (weekOffset <= 0) return 0;
  const t = noon(todayIso);
  const m = mondayOf(t);
  m.setDate(m.getDate() + weekOffset * 7);
  return Math.max(0, (m.getFullYear() - t.getFullYear()) * 12 + m.getMonth() - t.getMonth());
}

/** Al pasar de «Mes» a «Semana»: la primera semana que empieza en ese mes. En el mes actual, esta semana. */
export function weekOffsetOfMonth(todayIso: string, monthOffset: number): number {
  if (monthOffset <= 0) return 0;
  const first = monthWeekdaysOf(todayIso, monthOffset).find((iso) => noon(iso).getDay() === 1)!;
  return Math.max(0, Math.round((noon(first).getTime() - mondayOf(noon(todayIso)).getTime()) / (7 * 86400000)));
}

/** La semana de un día: 0 = esta, 1 = la próxima. */
export const weekOffsetOfDay = (todayIso: string, iso: string): number =>
  Math.max(0, Math.round((mondayOf(noon(iso)).getTime() - mondayOf(noon(todayIso)).getTime()) / (7 * 86400000)));

/** Título del periodo, sus fechas, y cómo empieza la frase: «Esta semana tienes…», «En enero tienes…». */
export function periodName(view: CapacityView, offset: number, days: string[], todayIso: string): { title: string; dates: string; when: string } {
  const [first, last] = [days[0] || todayIso, days[days.length - 1] || todayIso];
  if (view === 'today') return { title: 'Hoy', dates: `${WEEKDAYS[noon(todayIso).getDay()]} ${short(todayIso)}`, when: 'Hoy' };
  if (view === 'month') {
    const name = MONTHS[noon(first).getMonth()];
    return { title: `${name[0].toUpperCase()}${name.slice(1)} ${first.slice(0, 4)}`, dates: '', when: offset === 0 ? 'Este mes' : `En ${name}` };
  }
  const dates = range(first, last);
  if (offset === 0) return { title: 'Esta semana', dates, when: 'Esta semana' };
  if (offset === 1) return { title: 'Próxima semana', dates, when: 'La próxima semana' };
  return { title: `En ${offset} semanas`, dates, when: 'Esa semana' };
}
