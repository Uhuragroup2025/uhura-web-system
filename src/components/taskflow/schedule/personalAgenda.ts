/**
 * Agenda de cada persona (27 Nov 2026, aprobado por Uhura).
 *
 * LA FECHA DE ENTREGA ES EL LÍMITE, NO EL DÍA DE TRABAJO
 *   Antes cada tarea llenaba la jornada desde su inicio sin mirar las demás tareas de la persona: si el
 *   lunes ya estaba lleno, igual se apilaba ahí (sobrecarga falsa) y una tarea urgente no pasaba delante
 *   de una que tenía margen hasta el viernes.
 *
 * REGLAS (en orden)
 *   1. Se agenda primero lo más prioritario: Urgente → Alta → Media → Baja. A igual prioridad, la que se
 *      entrega antes; luego la que empieza antes.
 *   2. Cada tarea ocupa los PRIMEROS días con espacio entre su inicio (o hoy, si ya empezó) y su fecha de
 *      entrega, hasta el 80 % de la jornada real (8 h → 6,4 h; 30 Nov 2026, antes 85 %). El resto queda
 *      para coordinación e imprevistos y no se usa: si no cabe, es «no cabe» (regla 3).
 *   3. Si aun así no cabe antes de su entrega, lo que falta queda en el día de entrega y la tarea se marca
 *      «no cabe antes de la entrega»: ECO avisa a la persona y a su líder. Nunca se pasa de la entrega.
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
 *
 * BACKEND (Indunova): mismo cálculo en `GET /api/agenda?userId&from&to` y en
 * `GET /api/capacity/check` (aviso al asignar). Se recalcula al crear, mover, reasignar o terminar una
 * tarea y al cambiar prioridad, horas, fechas o ausencias.
 */
import { allocateTaskHours, businessDaysInRange, PLANNING_RATIO, todayLocalIso } from './scheduleEngine';

/** Regla global: se agenda hasta el 80 % de la jornada real (`PLANNING_RATIO`). */
export const AGENDA_FILL_RATIO = PLANNING_RATIO;

export interface AgendaTask {
  id: string;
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
}

export interface AgendaLate {
  id: string;
  /** Horas que no caben antes de la entrega. */
  missingHours: number;
  due: string;
  overdue: boolean;
}

export interface AgendaResult {
  byTask: Map<string, Map<string, number>>;
  byDay: Map<string, number>;
  late: AgendaLate[];
}

const isIso = (v?: string | null) => Boolean(v && /^\d{4}-\d{2}-\d{2}/.test(v));
const day = (v?: string | null) => (isIso(v) ? v!.slice(0, 10) : '');

export const priorityRank = (p?: string | null): number => {
  const v = String(p || '').toLowerCase();
  if (v === 'urgent' || v === 'critical' || v === 'urgente') return 0;
  if (v === 'high' || v === 'alta') return 1;
  if (v === 'low' || v === 'baja') return 3;
  return 2;
};

export function planPersonAgenda(
  tasks: AgendaTask[],
  opts: { capacityOf: (d: string) => number; todayIso?: string }
): AgendaResult {
  const today = opts.todayIso || todayLocalIso();
  const byTask = new Map<string, Map<string, number>>();
  const byDay = new Map<string, number>();
  const late: AgendaLate[] = [];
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
    allocateTaskHours(t.hours, start, day(t.due) || start).forEach((h, d) => add(t.id, d, h));
  });

  // Regla 1: orden de prioridad
  const open = tasks
    .filter((t) => !t.done)
    .map((t) => ({ t, start: day(t.start) || day(t.due), due: day(t.due) || day(t.start) }))
    .filter((x) => x.start && x.due)
    .sort((a, b) =>
      priorityRank(a.t.priority) - priorityRank(b.t.priority) ||
      Number(Boolean(b.t.spread)) - Number(Boolean(a.t.spread)) || // regla 7: lo continuo reserva su parte del día primero
      a.due.localeCompare(b.due) ||
      a.start.localeCompare(b.start) ||
      (a.t.id < b.t.id ? -1 : a.t.id > b.t.id ? 1 : 0) // orden simple: una tarea nueva («~nueva») queda al final de sus iguales
    );

  open.forEach(({ t, start, due }) => {
    // Lo que ya se trabajó en días pasados se pinta donde se hizo (Capacidad no muestra «hecho» sin plan)
    t.actualByDay?.forEach((h, d) => { if (d < today) add(t.id, d, h); });
    let remaining = Math.max(0, (t.hours || 0) - (t.loggedHours || 0));
    if (remaining <= 0) return;
    const overdue = due < today;
    const from = start > today ? start : today;
    // No puede empezar antes de su entrega (p. ej. espera a otra tarea que termina después): no cabe
    const startsAfterDue = from > due;
    const to = overdue || startsAfterDue ? from : due;
    const days = businessDaysInRange(from, to);
    // Regla 7: parejo en la ventana. La parte de cada día se recalcula con lo que falta y los días que quedan
    if (t.spread && days.length > 1) {
      days.forEach((d, i) => {
        if (remaining <= 0) return;
        const share = remaining / (days.length - i);
        const room = Math.max(0, opts.capacityOf(d) * AGENDA_FILL_RATIO - (byDay.get(d) || 0));
        const take = Math.min(share, room);
        if (take > 0.001) { add(t.id, d, take); remaining -= take; }
      });
    }
    // Regla 2: hasta el 80 % de la jornada de cada día (en «todo el mes», solo lo que no cupo parejo)
    days.forEach((d) => {
      if (remaining <= 0) return;
      const room = Math.max(0, opts.capacityOf(d) * AGENDA_FILL_RATIO - (byDay.get(d) || 0));
      const take = Math.min(remaining, room);
      if (take > 0.001) { add(t.id, d, take); remaining -= take; }
    });
    // Reglas 3 y 4: lo que no cabe queda en el último día y se avisa
    if (remaining > 0.05 || overdue || startsAfterDue) {
      if (remaining > 0.05) add(t.id, days[days.length - 1], remaining);
      late.push({ id: t.id, missingHours: Number(Math.max(0, startsAfterDue ? t.hours - (t.loggedHours || 0) : remaining).toFixed(1)), due, overdue });
    }
  });

  return { byTask, byDay, late };
}

/** Horas de la agenda en un conjunto de días. */
export const agendaHoursIn = (map: Map<string, number> | undefined, days: string[]) =>
  Number(days.reduce((s, d) => s + (map?.get(d) || 0), 0).toFixed(1));
