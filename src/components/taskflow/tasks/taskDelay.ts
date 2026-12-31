/**
 * De quién es el atraso (§64.2).
 *
 * Una tarea puede empezar tarde porque la anterior llegó tarde. El atraso se queda en la tarea que se demoró y la
 * siguiente solo dice cuántos días le quedan: nadie aparece en rojo por el tiempo de otro.
 *
 * REGLAS
 *   1. El atraso se cuenta en días hábiles contra la entrega máxima de esa tarea.
 *   2. Cuenta la primera entrega: un ajuste pedido después no la convierte en «se entregó tarde».
 *   3. Si se entregó a tiempo y se aprobó tarde, el atraso es de la revisión, no de quien la hizo.
 *   4. Si la siguiente se pasó más días de los que perdió por la anterior, ese atraso ya es suyo.
 *   5. A la siguiente se le dice solo si perdió días: la anterior terminó (o sigue abierta) cuando ya se podía empezar.
 *   6. Aprobada por nosotros y enviada al cliente: lo que se demore él no es de nadie del equipo (§70).
 */
import type { TaskItem } from '../types';
import { addBusinessDays, calculateBusinessDays } from '../health/projectHealthEngine';
import { businessDaysInRange } from '../schedule/scheduleEngine';
import { isTaskFinished, predecessorsOf } from './taskDependencies';
import { isWithClient } from './clientWait';

/** Día local de una fecha «AAAA-MM-DD» o de una marca de tiempo; vacío si no se puede leer («Hoy, 9:00»). */
const dayOf = (v?: string | null): string => {
  if (!v || !/^\d{4}-\d{2}-\d{2}/.test(v)) return '';
  if (v.length === 10) return v;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const first = (days: string[]) => days.filter(Boolean).sort()[0] || '';

/** Día de la primera entrega. */
export const deliveredDay = (t: TaskItem): string =>
  first([
    ...(t.deliverables || []).map((d) => dayOf(d.submittedIso)),
    ...(t.activityLog || []).filter((a) => a.type === 'status_change' && a.newValue === 'Review').map((a) => dayOf(a.timestamp))
  ]);

/** Día en que quedó terminada: aprobada, o terminada sin revisión. */
export const finishedDay = (t: TaskItem): string => (isTaskFinished(t) ? dayOf(t.approvedAt) || dayOf(t.completedAt) : '');

export interface TaskDelay { kind: 'open' | 'delivered' | 'approved' | 'client'; days: number }

/** Cuántos días hábiles se demoró una tarea y en qué paso; null si va a tiempo. */
export function delayOf(t: TaskItem, todayIso: string): TaskDelay | null {
  const due = dayOf(t.dueDate);
  if (!due) return null;
  const finished = finishedDay(t);
  const delivered = deliveredDay(t) || finished;
  const late = (day: string) => calculateBusinessDays(due, day);
  const sent = dayOf(t.clientReview?.sentAt);
  if (sent && (finished || isWithClient(t))) {
    const total = late(finished || todayIso);
    if (total <= 0) return null;
    if (!finished) return { kind: 'client', days: total };
    // Terminada: el atraso es de quien más se demoró. A igual demora, del cliente
    const making = Math.max(0, late(delivered));
    const ours = Math.max(making, late(sent));
    if (total - ours >= Math.max(making, ours - making)) return { kind: 'client', days: total };
    return making > ours - making ? { kind: 'delivered', days: making } : { kind: 'approved', days: ours };
  }
  if (delivered) {
    if (late(delivered) > 0) return { kind: 'delivered', days: late(delivered) };
    // Entregada a tiempo: lo que se pase después es de la revisión o de un ajuste que sigue abierto
    const days = late(finished || todayIso);
    return days > 0 ? { kind: finished || t.status === 'Review' ? 'approved' : 'open', days } : null;
  }
  // Terminada sin fecha de cierre (datos viejos): no se inventa un atraso
  return !isTaskFinished(t) && late(todayIso) > 0 ? { kind: 'open', days: late(todayIso) } : null;
}

const plural = (n: number) => `${n} ${n === 1 ? 'día' : 'días'}`;

/** «Se entregó 2 días tarde». */
export const delayText = (t: TaskItem, todayIso: string): string | null => {
  const d = delayOf(t, todayIso);
  if (!d) return null;
  if (d.kind === 'client') return isTaskFinished(t) ? `El cliente aprobó ${plural(d.days)} tarde` : 'Espera la respuesta del cliente';
  if (d.kind === 'open') return `Va ${plural(d.days)} tarde`;
  if (d.kind === 'delivered') return `Se entregó ${plural(d.days)} tarde`;
  return isTaskFinished(t) ? `Se aprobó ${plural(d.days)} tarde` : `Espera la aprobación hace ${plural(d.days)}`;
};

export interface InheritedDelay { from: TaskItem; delay: TaskDelay; daysLeft: number }

/** El atraso que le llegó a esta tarea desde otra. Si son varias, la que más se demoró. */
export function inheritedDelay(t: TaskItem, all: TaskItem[], todayIso: string): InheritedDelay | null {
  if (isTaskFinished(t) || t.status === 'Review' || t.adjustment) return null; // ya la entregó: no hay nada que explicar
  const due = dayOf(t.dueDate);
  const start = dayOf(t.scheduledDate) || dayOf(t.startDate);
  if (!due || !start) return null;
  const late = predecessorsOf(t, all)
    .map((p) => ({ from: p, delay: delayOf(p, todayIso), until: finishedDay(p) || todayIso }))
    .filter((x): x is { from: TaskItem; delay: TaskDelay; until: string } => Boolean(x.delay) && x.until >= start)
    .sort((a, b) => b.delay.days - a.delay.days)[0];
  if (!late || (due < todayIso && calculateBusinessDays(due, todayIso) > late.delay.days)) return null;
  // Mientras espera al cliente, sus días empiezan al otro día de la fecha en que él debe responder (§70)
  const expected = isWithClient(late.from) ? dayOf(late.from.clientReview!.expectedDate) : '';
  if (expected >= todayIso) {
    const free = addBusinessDays(expected, 1);
    return { from: late.from, delay: late.delay, daysLeft: due < free ? 0 : businessDaysInRange(free > start ? free : start, due).length };
  }
  return { from: late.from, delay: late.delay, daysLeft: due < todayIso ? 0 : businessDaysInRange(todayIso > start ? todayIso : start, due).length };
}

/**
 * «Textos» se entregó 2 días tarde. A Camilo le quedan 3 días.
 * `who` vacío = la lee quien la hace: «Te quedan 3 días».
 */
export const inheritedDelayText = (x: InheritedDelay, who?: string): string => {
  const { from, delay, daysLeft } = x;
  const what = delay.kind === 'open' ? 'va' : delay.kind === 'delivered' ? 'se entregó' : isTaskFinished(from) ? 'se aprobó' : 'espera la aprobación hace';
  const cause = delay.kind === 'client' ? (isTaskFinished(from) ? `El cliente aprobó «${from.title}» ${plural(delay.days)} tarde.` : `«${from.title}» espera la respuesta del cliente.`) : `«${from.title}» ${what} ${plural(delay.days)}${what.startsWith('espera') ? '' : ' tarde'}.`;
  const target = who ? `A ${who} ` : '';
  if (delay.kind === 'client' && !isTaskFinished(from)) {
    const to = who ? `a ${who} ` : '';
    return `${cause} Si responde en la fecha, ${to}${daysLeft === 0 ? `no ${who ? 'le' : 'te'} alcanza: conviene mover la entrega.` : `${who ? 'le' : 'te'} ${daysLeft === 1 ? 'queda 1 día' : `quedan ${daysLeft} días`}.`}`;
  }
  if (daysLeft === 0) return `${cause} ${who ? `A ${who} ya se le` : 'Ya se te'} pasó la fecha por eso: conviene moverla.`;
  const left = daysLeft === 1 ? 'queda 1 día' : `quedan ${daysLeft} días`;
  return `${cause} ${target ? `${target}le ${left}` : `Te ${left}`}.`;
};
