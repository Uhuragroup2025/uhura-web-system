/**
 * El orden de un día, elegido a mano (§48.9): mover una tarea antes o después de otra, o de una reunión, sin cambiarla de día.
 * Es de cada persona y de cada día. No cambia las horas ni la entrega: solo qué va primero, y Mi Día lo muestra igual.
 * Las reuniones no se mueven: van a su hora. Una tarea puesta antes de una reunión guarda esa hora.
 */
export interface DayOrder {
  /** Tareas en el orden elegido. */
  ids: string[];
  /** Tarea → hora (HH:MM) de la reunión que va después de ella. Sin dato: después de todas las reuniones. */
  before: Record<string, string>;
}
/** `usuario|AAAA-MM-DD` → su orden. */
export type DayOrders = Record<string, DayOrder>;
export const dayOrderKey = (userId: string, iso: string) => `${userId}|${iso}`;

/** Un renglón del día: reunión o tarea. */
export interface DayEntry { id: string; kind: 'meeting' | 'task'; title: string; hours: number; time?: string; done?: boolean }

/** Desde qué hora se puede poner trabajo en un día. */
export const DAY_START = '08:00';
/** Menos de 15 minutos no alcanzan para poner algo. */
const MIN_GAP = 15;
const LAST = '99:99';
const mins = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

/** Las tareas del día en el orden elegido. Lo que llegó después de ordenar conserva su puesto de siempre. */
export function applyDayOrder<T>(list: T[], idOf: (x: T) => string, order?: DayOrder): T[] {
  if (!order) return list;
  const known = order.ids.flatMap((id) => list.filter((x) => idOf(x) === id));
  const set = new Set(known);
  const slot = (x: T) => order.before[idOf(x)] || LAST;
  let i = 0;
  return list.map((x) => (set.has(x) ? known[i++] : x)).sort((a, b) => slot(a).localeCompare(slot(b)));
}

/** El día completo, de arriba abajo. `tasks` ya viene ordenado; lo terminado queda al final. */
export function layoutDay(meetings: DayEntry[], tasks: DayEntry[], order?: DayOrder): DayEntry[] {
  const open = tasks.filter((t) => !t.done);
  const out: DayEntry[] = [];
  let i = 0;
  meetings.slice().sort((a, b) => (a.time || '').localeCompare(b.time || '')).forEach((m) => {
    while (i < open.length && (order?.before[open[i].id] || LAST) <= (m.time || '00:00')) out.push(open[i++]);
    out.push(m);
  });
  return [...out, ...open.slice(i), ...tasks.filter((t) => t.done)];
}

export type PlaceResult =
  | { ok: true; order: DayOrder; same: boolean; /** Lo que le sigue y lo que va justo antes. */ next?: DayEntry; prev?: DayEntry; /** Cabe completa antes de la que sigue. */ fits: boolean }
  | { ok: false; reason: 'day-start' | 'started' | 'no-gap'; meeting: DayEntry };

/** Pone la tarea antes de `beforeId` (o de última) y dice si hay espacio: antes de una reunión tiene que haber tiempo libre. */
export function placeInDay(entries: DayEntry[], task: { id: string; title: string; hours: number }, beforeId: string | null, opts: { isToday: boolean; now: string }): PlaceResult {
  const day = entries.filter((e) => !e.done || e.kind === 'meeting');
  const was = day.map((e) => e.id).join();
  const rest = day.filter((e) => e.id !== task.id);
  // «Antes de sí misma» es dejarla donde estaba
  const anchor = beforeId === task.id ? day[day.findIndex((e) => e.id === task.id) + 1]?.id : beforeId;
  const at = anchor ? rest.findIndex((e) => e.id === anchor) : -1;
  const next = [...rest];
  next.splice(at < 0 ? rest.length : at, 0, { kind: 'task', ...task });
  const pos = next.findIndex((e) => e.id === task.id);
  const meeting = next.slice(pos + 1).find((e) => e.kind === 'meeting');
  let fits = true;
  if (meeting?.time) {
    const start = mins(meeting.time);
    const now = opts.isToday ? mins(opts.now) : 0;
    const prevEnd = next.slice(0, pos).filter((e) => e.kind === 'meeting' && e.time).reduce((max, e) => Math.max(max, mins(e.time!) + e.hours * 60), 0);
    if (now >= start) return { ok: false, reason: 'started', meeting };
    if (start - Math.max(mins(DAY_START), prevEnd, now) < MIN_GAP) return { ok: false, reason: prevEnd > mins(DAY_START) || now > mins(DAY_START) ? 'no-gap' : 'day-start', meeting };
    // Lo que va entre la reunión anterior y esta
    const from = next.slice(0, pos).map((e) => e.kind).lastIndexOf('meeting') + 1;
    const planned = next.slice(from, next.indexOf(meeting)).reduce((s, e) => s + e.hours * 60, 0);
    fits = planned <= start - Math.max(mins(DAY_START), prevEnd, now) + 1;
  }
  const before: Record<string, string> = {};
  let time: string | undefined;
  for (let i = next.length - 1; i >= 0; i--) {
    if (next[i].kind === 'meeting') time = next[i].time || '00:00';
    else if (time) before[next[i].id] = time;
  }
  return { ok: true, order: { ids: next.filter((e) => e.kind === 'task').map((e) => e.id), before }, same: next.map((e) => e.id).join() === was, next: next[pos + 1], prev: next[pos - 1], fits };
}
