/**
 * Mi Día por bloques (§44): una tarea «Ahora», las demás en orden en «Después», lo que ya va justo de tiempo en
 * «Empieza pronto» (§50.3) y lo que se puede adelantar en «Si alcanzas» (§62). Sin hora exacta: solo orden y duración.
 *
 * El orden no se decide aquí: llega ya ordenado con la regla de la agenda (vencidas, prioridad, entrega).
 */
import type { TaskItem } from '../types';
import type { TaskRelation } from '../auth/taskVisibility';
import { makeTaskComparator, taskScheduleDate } from '../auth/taskVisibility';
import { priorityRank } from './personalAgenda';
import { agendaWork } from '../tasks/taskEngine';
import { isWithClient } from '../tasks/clientWait';
import { applyDayOrder, type DayOrder } from './dayOrder';

export interface DayBlock {
  task: TaskItem;
  /** «revisar»: la hizo otra persona y está esperando mi revisión. */
  kind: 'hacer' | 'revisar';
  /** Horas que la agenda pone hoy (0 si no tiene). */
  hours: number;
  /** En «Si alcanzas»: el día en que le tocaba. */
  day?: string;
}

/** Menos de 15 minutos libres no alcanzan para empezar otra cosa (§62). */
export const MIN_ROOM_HOURS = 0.25;

export interface DayBlocks {
  now: DayBlock | null;
  next: DayBlock[];
  /** Empieza pronto (§50.3): no es de hoy, pero ya no le alcanza el tiempo antes de su entrega. */
  soon: DayBlock[];
  /** Lo que puede adelantar, solo si el día deja espacio (§62): por prioridad y luego por el día más cercano. */
  ahead: DayBlock[];
  /** Ya entregadas o terminadas hoy: no piden nada más. */
  delivered: TaskItem[];
  /** Horas de «Ahora» y «Después». */
  totalHours: number;
  /** Horas que le quedan hoy después de «Ahora» y «Después». */
  freeHours: number;
}

/** El orden del día, uno solo para Mi Día y para la semana: vencidas, prioridad (Urgente → Baja) y entrega. */
export function compareForDay(todayIso: string) {
  const byDate = makeTaskComparator(todayIso);
  const overdue = (t: TaskItem) => { const d = taskScheduleDate(t); return d && d < todayIso && !t.completed && !isWithClient(t) ? 0 : 1; };
  return (a: TaskItem, b: TaskItem) =>
    Number(Boolean(a.completed)) - Number(Boolean(b.completed)) ||
    overdue(a) - overdue(b) ||
    priorityRank(String(a.priority || '')) - priorityRank(String(b.priority || '')) ||
    byDate(a, b);
}

/** Entregada: ya salió de sus manos. Las horas que no usó quedan libres en su agenda (§47.4). */
export const inReview = (t: Pick<TaskItem, 'status'>) => t.status === 'Review' || (t.status as string) === 'in_review';

export const isBlockedTask = (t: TaskItem) => Boolean(t.isBlocked || t.blockedReason);

/** Lo que le falta a la tarea: horas de la tarea menos las ya cargadas. */
export const pendingHours = (t: TaskItem) => { const w = agendaWork(t); return Math.max(0, w.hours - w.logged); };

export function planDayBlocks(
  /** Tareas de hoy, ya ordenadas. */
  today: TaskItem[],
  /** Próximas tareas propias, ya ordenadas. */
  upcoming: TaskItem[],
  opts: {
    relationOf: (t: TaskItem) => TaskRelation;
    hoursTodayOf: (t: TaskItem) => number;
    activeTaskId?: string | null;
    todayIso: string;
    maxAhead?: number;
    /** ¿No le alcanza el tiempo antes de su entrega? */
    tightOf?: (t: TaskItem) => boolean;
    /** Horas que le quedan hoy, sin contar lo ya trabajado. Sin este dato, no se limita. */
    roomHours?: number;
    /** Día en que la agenda pone la tarea, si no es hoy. */
    dayOf?: (t: TaskItem) => string | null | undefined;
    /** El orden que se eligió a mano para hoy (§48.9). El cronómetro sigue mandando. */
    order?: DayOrder;
  }
): DayBlocks {
  const toBlock = (task: TaskItem): DayBlock => {
    const kind = opts.relationOf(task) === 'reviewer' ? 'revisar' : 'hacer';
    return { task, kind, hours: kind === 'hacer' ? opts.hoursTodayOf(task) : 0 };
  };

  const delivered: TaskItem[] = [];
  let must: DayBlock[] = [];
  const spare: DayBlock[] = [];

  today.forEach((t) => {
    const isActive = opts.activeTaskId === t.id;
    const b = toBlock(t);
    // Entregada o terminada: ya salió de sus manos y la siguiente sube, aunque falte guardar el tiempo (§47.1)
    if (t.completed || (b.kind === 'hacer' && inReview(t))) { delivered.push(t); return; }
    // El cronómetro manda: lo que está corriendo siempre es «Ahora»
    if (isActive) { must.push(b); return; }
    // Bloqueada: no se puede ejecutar; va en «Requiere tu atención»
    if (b.kind === 'hacer' && isBlockedTask(t)) return;
    const due = taskScheduleDate(t);
    const dueLater = Boolean(due && due > opts.todayIso);
    // La agenda no le dio espacio hoy y su entrega es después: no es obligación de hoy
    if (b.kind === 'hacer' && dueLater && b.hours <= 0 && pendingHours(t) > 0) { spare.push(b); return; }
    must.push(b);
  });

  must = applyDayOrder(must, (b) => b.task.id, opts.order);
  const activeIndex = must.findIndex((b) => b.task.id === opts.activeTaskId);
  if (activeIndex > 0) must.unshift(...must.splice(activeIndex, 1));

  const seen = new Set(today.map((t) => t.id));
  const later = [...spare, ...upcoming.filter((t) => !seen.has(t.id) && !isBlockedTask(t)).map(toBlock)];
  const tight = (b: DayBlock) => Boolean(opts.tightOf?.(b.task));
  const soon = later.filter(tight);
  const totalHours = Number(must.reduce((s, b) => s + b.hours, 0).toFixed(1));
  const freeHours = Math.max(0, (opts.roomHours ?? Infinity) - totalHours);
  // La misma regla de todo ECO: primero la prioridad. A igual prioridad (todas nacen en Media), lo del día más cercano
  const ahead = freeHours < MIN_ROOM_HOURS ? [] : later
    .filter((b) => !tight(b))
    .map((b) => ({ ...b, day: opts.dayOf?.(b.task) || b.task.scheduledDate?.slice(0, 10) || taskScheduleDate(b.task) || undefined }))
    .sort((a, b) =>
      priorityRank(String(a.task.priority || '')) - priorityRank(String(b.task.priority || '')) ||
      (a.day || '9999').localeCompare(b.day || '9999'))
    .slice(0, opts.maxAhead ?? 3);

  return {
    now: must[0] || null,
    next: must.slice(1),
    soon,
    ahead,
    delivered,
    totalHours,
    freeHours
  };
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

/** «Vencida hace 3 días», «Entrega hoy», «Entrega mañana» o la fecha. */
export function dueLabel(t: TaskItem, todayIso: string, format: (iso: string) => string): { text: string; tone: 'late' | 'today' | 'later' } | null {
  const due = taskScheduleDate(t);
  if (!due || isWithClient(t)) return null; // ya no depende del equipo (§70)
  const d = daysBetween(todayIso, due);
  if (d < 0) return { text: `Vencida hace ${-d} día${d === -1 ? '' : 's'}`, tone: 'late' };
  if (d === 0) return { text: 'Entrega hoy', tone: 'today' };
  if (d === 1) return { text: 'Entrega mañana', tone: 'later' };
  return { text: `Entrega ${format(due)}`, tone: 'later' };
}
