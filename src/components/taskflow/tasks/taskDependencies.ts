/**
 * «Se habilita cuando termine…» (27 Nov 2026, aprobado por Uhura).
 *
 * Caso real: campaña de Black Friday en un fee mensual. «Subir banners a la landing» se habilita cuando
 * terminan los creativos; «Prender pauta», cuando terminan la landing y los creativos de pauta. Hoy ese
 * «go» se da por Google Chat y nadie lo ve en ECO.
 *
 * REGLAS
 *   1. Una tarea puede esperar a una o varias tareas del mismo proyecto.
 *   2. Se habilita cuando TODAS quedan terminadas (aprobadas, o terminadas sin revisión). Entregada no basta.
 *   3. Al habilitarse, a quien la hace le llega: «Ya puedes empezar "{Tarea}"».
 *   4. Mientras espera: en Mi Día va en «En espera» (no en lo de hoy) y la tarea dice «En espera de: …».
 *   5. La agenda no la ubica antes del día hábil siguiente a la entrega de la última que espera (o a hoy, si
 *      esa ya se venció). Si se corre y no alcanza su fecha, sale el aviso de siempre.
 *      Si la anterior espera al cliente, cuenta el día en que él debe responder (§70).
 *   6. No bloquea del todo: si alguien la inicia antes, ECO avisa y deja seguir.
 */
import type { TaskItem } from '../types';
import { addBusinessDays } from '../health/projectHealthEngine';
import { todayLocalIso } from '../schedule/scheduleEngine';
import { isWithClient } from './clientWait';

export const isTaskFinished = (t?: Pick<TaskItem, 'completed' | 'status'> | null) =>
  Boolean(t && (t.completed || t.status === 'Done' || t.status === 'completed'));

/** Ids que espera la tarea (incluye el campo anterior de una sola dependencia). */
export const dependencyIdsOf = (t: Pick<TaskItem, 'dependsOnTaskIds' | 'dependencyTaskId'>): string[] =>
  Array.from(new Set([...(t.dependsOnTaskIds || []), ...(t.dependencyTaskId ? [t.dependencyTaskId] : [])]));

export const predecessorsOf = (t: TaskItem, all: TaskItem[]): TaskItem[] => {
  const ids = dependencyIdsOf(t);
  if (ids.length === 0) {
    // Datos anteriores: solo el título
    if (!t.dependencyTaskTitle) return [];
    const byTitle = all.find((x) => x.id !== t.id && x.title.toLowerCase() === t.dependencyTaskTitle!.toLowerCase());
    return byTitle ? [byTitle] : [];
  }
  return ids.map((id) => all.find((x) => x.id === id)).filter((x): x is TaskItem => Boolean(x));
};

/** Tareas que puede esperar: abiertas, del mismo proyecto (y mes, en un fee) y que no la estén esperando a ella. */
export const dependencyOptions = (t: TaskItem, all: TaskItem[]): TaskItem[] => {
  const waitsFor = (from: TaskItem, seen = new Set<string>()): boolean =>
    dependencyIdsOf(from).some((id) => {
      if (id === t.id) return true;
      if (seen.has(id)) return false;
      seen.add(id);
      const next = all.find((x) => x.id === id);
      return Boolean(next && waitsFor(next, seen));
    });
  const chosen = dependencyIdsOf(t);
  return all.filter((x) => x.id !== t.id && !x.isArchived && x.projectName === t.projectName && (chosen.includes(x.id) || (!isTaskFinished(x) && (!t.cycleKey || x.cycleKey === t.cycleKey) && !waitsFor(x))));
};

/** Las que todavía no terminan. */
export const pendingPredecessors = (t: TaskItem, all: TaskItem[]) => predecessorsOf(t, all).filter((p) => !isTaskFinished(p));

export const isWaitingOnDependencies = (t: TaskItem, all: TaskItem[]) => !isTaskFinished(t) && pendingPredecessors(t, all).length > 0;

/** «Landing (Laura) · Creativos de pauta (Diego)» */
export const waitingLabel = (t: TaskItem, all: TaskItem[]) =>
  pendingPredecessors(t, all)
    .map((p) => isWithClient(p) ? `${p.title} (el cliente)` : `${p.title}${p.assignee?.name && p.assignee.name !== '-' ? ` (${p.assignee.name.split(' ')[0]})` : ''}`)
    .join(' · ');

const iso = (v?: string | null) => (v && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : '');

/** Regla 5: primer día en que la agenda puede ubicar la tarea. */
export function earliestStartAfterDependencies(t: TaskItem, all: TaskItem[], todayIso = todayLocalIso()): string {
  const own = iso(t.scheduledDate) || iso(t.dueDate);
  const pending = pendingPredecessors(t, all);
  if (pending.length === 0) return own;
  const lastDue = pending.map((p) => (isWithClient(p) ? iso(p.clientReview!.expectedDate) : '') || iso(p.dueDate) || iso(p.scheduledDate) || todayIso).reduce((a, b) => (a > b ? a : b), todayIso);
  const after = addBusinessDays(lastDue < todayIso ? todayIso : lastDue, 1);
  return own && own > after ? own : after;
}

/**
 * Regla 3: al terminar `finishedId`, tareas que quedan habilitadas (todas sus anteriores terminadas).
 * `all` debe tener ya la tarea terminada con su nuevo estado.
 */
export const tasksUnlockedBy = (finishedId: string, all: TaskItem[]) =>
  all.filter((t) => !isTaskFinished(t) && dependencyIdsOf(t).includes(finishedId) && pendingPredecessors(t, all).length === 0);
