/**
 * Mi semana (§46): qué va en cada día. No calcula nada nuevo: lee la misma agenda que Mi Día.
 * - Hoy y los días que vienen: lo que la agenda pone ese día, en el orden de Mi Día.
 * - Hoy, además, lo que ya se terminó. Los días que pasaron: lo que de verdad se trabajó.
 */
import type { TaskItem } from '../types';
import { compareForDay, inReview } from './dayBlocks';
import { applyDayOrder, type DayOrder } from './dayOrder';

export interface WeekItem {
  id: string;
  title: string;
  hours: number;
  /** Ya trabajado (día pasado) o terminado hoy. */
  done: boolean;
  task?: TaskItem;
}

export interface WorkLog { iso: string; taskId?: string; title: string; hours: number }

const round = (n: number) => Number(n.toFixed(1));

/** Horas cargadas en un día, sumadas por tarea. Primero por ID: en un fee la misma tarea se repite cada mes con el mismo nombre. */
export function workedOn(iso: string, logs: WorkLog[], allTasks: TaskItem[]): WeekItem[] {
  const out = new Map<string, WeekItem>();
  logs.filter((l) => l.iso === iso).forEach((l) => {
    const task = allTasks.find((t) => t.id === l.taskId) || (l.taskId ? undefined : allTasks.find((t) => t.title.toLowerCase() === l.title.toLowerCase()));
    const id = task?.id || l.taskId || l.title;
    const prev = out.get(id);
    out.set(id, { id, title: task?.title || l.title || 'Horas cargadas', hours: (prev?.hours || 0) + l.hours, done: true, task });
  });
  return Array.from(out.values());
}

export function planDay(
  iso: string,
  opts: { todayIso: string; myTasks: TaskItem[]; allTasks: TaskItem[]; hoursOf: (taskId: string, iso: string) => number; logs: WorkLog[]; /** Orden elegido a mano (§48.9). */ order?: DayOrder }
): WeekItem[] {
  if (iso < opts.todayIso) return workedOn(iso, opts.logs, opts.allTasks);
  const day = opts.myTasks
    .map((task) => ({ id: task.id, title: task.title, hours: round(opts.hoursOf(task.id, iso)), done: Boolean(task.completed) || task.status === 'Done' || inReview(task), task }))
    .filter((x) => x.hours > 0)
    .sort((a, b) => Number(a.done) - Number(b.done) || compareForDay(opts.todayIso)(a.task, b.task));
  return [...applyDayOrder(day.filter((x) => !x.done), (x) => x.id, opts.order), ...day.filter((x) => x.done)];
}
