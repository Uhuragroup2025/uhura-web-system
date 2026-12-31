/**
 * Agenda de cada persona (27 Nov 2026, aprobado por Uhura).
 *
 * LA FECHA DE ENTREGA ES EL LÍMITE, NO EL DÍA DE TRABAJO
 *   Antes cada tarea llenaba la jornada desde su inicio sin mirar las demás tareas de la persona: si el
 *   lunes ya estaba lleno, igual se apilaba ahí (sobrecarga falsa) y una tarea urgente no pasaba delante
 *   de una que tenía margen hasta el viernes.
 *
 * REGLAS (en orden)
 *   1. Se agenda primero lo vencido (30 Dic 2026, §58.2) y después lo más prioritario: Urgente → Alta → Media →
 *      Baja. A igual prioridad, la que se entrega antes; luego la que empieza antes.
 *   2. Cada tarea ocupa los PRIMEROS días con espacio entre su inicio (o hoy, si ya empezó) y su fecha de
 *      entrega, hasta el 80 % de la jornada real (8 h → 6,4 h; 30 Nov 2026, antes 85 %). El resto queda
 *      para coordinación e imprevistos.
 *   3. El 80 % es la medida para planear, no un tope (30 Dic 2026, §71). Lo que no cupo usa después lo que queda de
 *      la jornada, hasta el 100 %, en los mismos días: la persona queda «Llena» y no hay alerta. Solo lo que pasa
 *      de la jornada completa es «no cabe antes de la entrega»: queda en el día de entrega y ECO le avisa al líder.
 *      Nunca se pasa de la entrega.
 *   4. Una tarea vencida se agenda desde hoy y se marca como que no cabe.
 *   5. Se agendan las horas que FALTAN (horas de la tarea − horas ya cargadas). Las tareas terminadas
 *      quedan donde estaban (desde su inicio), como historia.
 *   6. Si entra una tarea Urgente o Alta, las de menor prioridad con margen se corren a los días
 *      siguientes de su ventana, solas. Si alguna ya no alcanza, aparece en el aviso.
 *   7. «Todo el mes» (fee, 15 Dic 2026, §37.13; decidido por Pao): las actividades continuas del fee
 *      (publicar, gestionar comentarios…) se reparten PAREJO en los días hábiles de su ventana:
 *      30 h en 19 días ≈ 1,6 h al día. A igual prioridad se ubican antes que las tareas con fecha, que
 *      llenan lo que queda. Si un día no tiene espacio, su parte pasa a los días siguientes; lo que no
 *      quepa en ningún día es «no cabe» (regla 3).
 *   8. Día elegido a mano (§48): va primero que todo, desde ese día y hasta la jornada completa (8 h); lo que no
 *      cabe sigue los días siguientes, sin pasarse de la entrega. Si ese día ya pasó, vale la regla normal.
 *      Repartida (§48.1): ese día solo van las horas elegidas; el resto sigue desde el día siguiente, con la regla normal.
 *   9. Lo que ya se trabajó hoy ocupa el día (§49): con 3 h registradas quedan 3 h 24 min para planear hoy, no
 *      otras 6 h 24 min. Cuenta todo lo registrado hoy, también en tareas de otras personas.
 *  10. Reuniones del calendario conectado (§63.3): usan primero el 20 % que queda libre (1 h 36 min de 8 h). Solo lo
 *      que pase de ahí le quita espacio a las tareas: con 1 h de reunión caben las mismas 6 h 24 min; con 3 h, 5 h.
 *  11. Festivos del proyecto (§72.2): cada tarea usa el calendario de su proyecto y, si no tiene, el de la persona. Un
 *      festivo de Colombia puede recibir solo horas de un cliente de México, y al revés.
 *
 * BACKEND (Indunova): mismo cálculo en `GET /api/agenda?userId&from&to` y en
 * `GET /api/capacity/check` (aviso al asignar). Se recalcula al crear, mover, reasignar o terminar una
 * tarea y al cambiar prioridad, horas, fechas o ausencias.
 */
import type { HolidayCountry } from '../health/projectHealthEngine';
import { allocateTaskHours, businessDaysInRange, PLANNING_RATIO, todayLocalIso } from './scheduleEngine';

/** Regla global: se agenda hasta el 80 % de la jornada real (`PLANNING_RATIO`). */
export const AGENDA_FILL_RATIO = PLANNING_RATIO;

export interface AgendaTask {
  id: string;
  /** Festivos con los que se planea: los del proyecto o, si no tiene, los de la persona (regla 11). */
  calendar?: HolidayCountry;
  /** Horas que le tocan a esta persona en la tarea. */
  hours: number;
  /** Horas ya cargadas (no se vuelven a agendar). */
  loggedHours?: number;
  start?: string | null;
  due?: string | null;
  priority?: string | null;
  done?: boolean;
  /** Terminadas: horas registradas por día. Si las hay, la tarea se pinta donde se trabajó de verdad. */
  actualByDay?: Map<string, number>;
  /** «Todo el mes» (regla 7): se reparte parejo en su ventana en vez de llenar los primeros días. */
  spread?: boolean;
  /** Día elegido a mano (regla 8). */
  plannedDay?: string | null;
  /** Repartida: horas que van en el día elegido. Vacío = todas las que quepan. */
  plannedDayHours?: number | null;
}

export interface AgendaLate {
  id: string;
  /** Horas que no caben antes de la entrega. */
  missingHours: number;
  due: string;
  overdue: boolean;
  /** Se entrega en festivo o fin de semana y antes no hay un día hábil: no le faltan horas, le falta un día (§58.4). */
  dayOff?: boolean;
}

export interface AgendaResult {
  byTask: Map<string, Map<string, number>>;
  byDay: Map<string, number>;
  /** Solo lo que falta por hacer, por día (de hoy en adelante). */
  pending: Map<string, number>;
  pendingByTask: Map<string, Map<string, number>>;
  /** Horas ya trabajadas hoy que no están en `byDay` (regla 9). */
  spentToday: number;
  late: AgendaLate[];
  /** Horas de cada tarea que cupieron solo porque el día pasó del 80 % (regla 3). */
  tight: Map<string, number>;
  /** Reuniones de cada día (regla 10). */
  meetingsOn?: (d: string) => MeetingTime | undefined;
}

/** Reuniones de una persona en un día (§63.3). `hours`: lo que duran, o lo que duraron si ya registró su tiempo. */
export interface MeetingTime { hours: number; logged: number }

/** Lo que queda para tareas en un día, después de las reuniones que no caben en la parte libre (regla 10). */
export const dayRoom = (capacity: number, ratio: number, meetingHours = 0): number =>
  Math.max(0, capacity * ratio - Math.max(0, meetingHours - capacity * (1 - ratio)));

const isIso = (v?: string | null) => Boolean(v && /^\d{4}-\d{2}-\d{2}/.test(v));
const day = (v?: string | null) => (isIso(v) ? v!.slice(0, 10) : '');

const shiftDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

export const priorityRank = (p?: string | null): number => {
  const v = String(p || '').toLowerCase();
  if (v === 'urgent' || v === 'critical' || v === 'urgente') return 0;
  if (v === 'high' || v === 'alta') return 1;
  if (v === 'low' || v === 'baja') return 3;
  return 2;
};

export function planPersonAgenda(
  tasks: AgendaTask[],
  opts: { capacityOf: (d: string) => number; todayIso?: string; workedToday?: number; meetingsOn?: (d: string) => MeetingTime | undefined }
): AgendaResult {
  const today = opts.todayIso || todayLocalIso();
  const byTask = new Map<string, Map<string, number>>();
  const byDay = new Map<string, number>();
  const pending = new Map<string, number>();
  const pendingByTask = new Map<string, Map<string, number>>();
  const late: AgendaLate[] = [];
  const tight = new Map<string, number>();
  /** Lo que no cupo al 80 %, en el mismo orden (regla 3). */
  const leftovers: Array<{ t: AgendaTask; days: string[]; remaining: number; asked: number; due: string; overdue: boolean; startsAfterDue: boolean; dayOff: boolean }> = [];
  const add = (taskId: string, d: string, h: number) => {
    if (h <= 0) return;
    const m = byTask.get(taskId) || new Map<string, number>();
    m.set(d, (m.get(d) || 0) + h);
    byTask.set(taskId, m);
    byDay.set(d, (byDay.get(d) || 0) + h);
  };

  // Regla 5: lo terminado queda donde estaba
  tasks.filter((t) => t.done).forEach((t) => {
    if (t.actualByDay && t.actualByDay.size > 0) { t.actualByDay.forEach((h, d) => add(t.id, d, h)); return; }
    const start = day(t.start) || day(t.due);
    if (!start || !(t.hours > 0)) return;
    // Sin tiempo registrado: solo en días que ya pasaron. De hoy en adelante no ocupa, ya está entregada
    allocateTaskHours(t.hours, start, day(t.due) || start).forEach((h, d) => { if (d < today) add(t.id, d, h); });
  });

  // Regla 9: lo de las tareas terminadas hoy ya quedó en `byDay`
  const spentToday = Math.max(0, (opts.workedToday || 0) - (opts.meetingsOn?.(today)?.logged || 0) - (byDay.get(today) || 0));
  const roomOn = (d: string, ratio: number) => Math.max(0, dayRoom(opts.capacityOf(d), ratio, opts.meetingsOn?.(d)?.hours) - (byDay.get(d) || 0) - (d === today ? spentToday : 0));
  const plan = (taskId: string, d: string, h: number) => {
    add(taskId, d, h);
    if (h <= 0) return;
    pending.set(d, (pending.get(d) || 0) + h);
    const m = pendingByTask.get(taskId) || new Map<string, number>();
    m.set(d, (m.get(d) || 0) + h);
    pendingByTask.set(taskId, m);
  };

  // Regla 1: orden de prioridad
  const open = tasks
    .filter((t) => !t.done)
    .map((t) => {
      const picked = day(t.plannedDay);
      const start = day(t.start) || day(t.due);
      // Si el día elegido ya pasó, la tarea ya empezó aunque su inicio fuera después
      return { t, start: picked && picked < start ? picked : start, due: day(t.due) || day(t.start), picked: picked >= today ? picked : '', only: undefined as number | undefined, skip: 0, rest: false };
    })
    .flatMap((x) => {
      if (!x.picked || !x.t.plannedDayHours) return [x];
      // Repartida: lo de ese día va primero; lo demás, desde el siguiente día hábil
      const left = Math.max(0, (x.t.hours || 0) - (x.t.loggedHours || 0));
      const doneThatDay = x.picked === today ? x.t.actualByDay?.get(today) || 0 : 0;
      const first = Math.min(left, Math.max(0, x.t.plannedDayHours - doneThatDay));
      const next = businessDaysInRange(shiftDays(x.picked, 1), shiftDays(x.picked, 15), x.t.calendar)[0];
      return [{ ...x, only: first }, { ...x, picked: '', start: next, skip: first, rest: true }];
    })
    .filter((x) => x.start && x.due)
    .sort((a, b) =>
      Number(Boolean(b.picked)) - Number(Boolean(a.picked)) || a.picked.localeCompare(b.picked) || // regla 8
      Number(b.due < today) - Number(a.due < today) || // lo vencido va antes que cualquier prioridad
      priorityRank(a.t.priority) - priorityRank(b.t.priority) ||
      Number(Boolean(b.t.spread)) - Number(Boolean(a.t.spread)) || // regla 7: lo continuo reserva su parte del día primero
      a.due.localeCompare(b.due) ||
      a.start.localeCompare(b.start) ||
      (a.t.id < b.t.id ? -1 : a.t.id > b.t.id ? 1 : 0) // orden simple: una tarea nueva («~nueva») queda al final de sus iguales
    );

  open.forEach(({ t, start, due, picked, only, skip, rest }) => {
    // Lo que ya se trabajó en días pasados se pinta donde se hizo (Capacidad no muestra «hecho» sin plan)
    if (!rest) t.actualByDay?.forEach((h, d) => { if (d < today) add(t.id, d, h); });
    let remaining = only ?? Math.max(0, (t.hours || 0) - (t.loggedHours || 0) - skip);
    if (remaining <= 0) return;
    const asked = remaining;
    const overdue = due < today;
    const from = picked || (start > today ? start : today);
    // No puede empezar antes de su entrega (p. ej. espera a otra tarea que termina después, o se entrega en festivo): no cabe
    const startsAfterDue = from > due || businessDaysInRange(from, due, t.calendar)[0] > due;
    // Vencida y puesta en un día: 8 h ese día y el resto en los siguientes, no todo apilado
    const to = overdue && (picked || rest) ? businessDaysInRange(from, shiftDays(from, 30), t.calendar).pop() || from : overdue || startsAfterDue ? from : due;
    const days = businessDaysInRange(from, to, t.calendar);
    // Regla 7: parejo en la ventana. La parte de cada día se recalcula con lo que falta y los días que quedan
    if (t.spread && days.length > 1) {
      days.forEach((d, i) => {
        if (remaining <= 0) return;
        const share = remaining / (days.length - i);
        const take = Math.min(share, roomOn(d, AGENDA_FILL_RATIO));
        if (take > 0.001) { plan(t.id, d, take); remaining -= take; }
      });
    }
    // Regla 2: hasta el 80 % de la jornada de cada día (en «todo el mes», solo lo que no cupo parejo)
    days.forEach((d) => {
      if (remaining <= 0) return;
      const take = Math.min(remaining, roomOn(d, d === picked ? 1 : AGENDA_FILL_RATIO));
      if (take > 0.001) { plan(t.id, d, take); remaining -= take; }
    });
    if (remaining > 0.05 || overdue || startsAfterDue) leftovers.push({ t, days, remaining, asked, due, overdue, startsAfterDue, dayOff: startsAfterDue && !overdue && from <= due });
  });

  // Regla 3: cuando ya se planeó todo al 80 %, lo que faltó usa el resto de la jornada de esos mismos días
  leftovers.forEach(({ t, days, remaining: left, asked, due, overdue, startsAfterDue, dayOff }) => {
    let remaining = left;
    const fill = (d: string, max: number) => {
      const take = Math.min(remaining, max, roomOn(d, 1));
      if (take > 0.001) { plan(t.id, d, take); remaining -= take; tight.set(t.id, (tight.get(t.id) || 0) + take); }
    };
    if (t.spread && days.length > 1) days.forEach((d, i) => fill(d, remaining / (days.length - i)));
    days.forEach((d) => fill(d, remaining));
    // Reglas 3 y 4: lo que pasa de la jornada completa queda en el último día y se avisa
    if (remaining > 0.05) plan(t.id, days[days.length - 1], remaining);
    else if (!overdue && !startsAfterDue) return; // cupo dentro de la jornada
    // Un solo aviso por tarea, aunque esté repartida en dos partes
    const missing = startsAfterDue && !overdue ? asked : Math.max(0, remaining);
    const said = late.find((l) => l.id === t.id);
    if (said) said.missingHours = Number((said.missingHours + missing).toFixed(1));
    else late.push({ id: t.id, missingHours: Number(missing.toFixed(1)), due, overdue, ...(dayOff && { dayOff }) });
  });

  return { byTask, byDay, pending, pendingByTask, spentToday, late, tight, meetingsOn: opts.meetingsOn };
}
