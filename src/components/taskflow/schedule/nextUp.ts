/**
 * Lo de hoy y lo que sigue de una persona. Una sola regla para Mi Día y para el aviso «Sigue» de las demás
 * pantallas (§50.6): así nunca dicen dos cosas distintas.
 */
import type { TaskItem } from '../types';
import { isScheduledForDay, taskReviewers, type TaskRelation } from '../auth/taskVisibility';
import { isWaitingOnDependencies } from '../tasks/taskDependencies';
import { compareForDay, type DayBlocks } from './dayBlocks';

/** Tareas de hoy y próximas de una persona, ya en orden: vencidas, prioridad y entrega. */
export function myDayTasks(tasks: TaskItem[], opts: { relationOf: (t: TaskItem) => TaskRelation; activeTaskId?: string | null; todayIso: string }) {
  const order = compareForDay(opts.todayIso);
  const today = tasks
    .filter((t) => {
      if (t.isArchived) return false;
      if (opts.activeTaskId === t.id) return true;
      const relation = opts.relationOf(t);
      if (relation === 'reviewer') return true;
      // «Se habilita cuando termine…»: mientras espera, va en «En espera», no en lo de hoy
      return relation === 'owner' && isScheduledForDay(t, opts.todayIso) && !isWaitingOnDependencies(t, tasks);
    })
    .sort(order);
  const inToday = new Set(today);
  // Entregadas (en revisión) no se «adelantan»
  const upcoming = tasks
    .filter((t) => !t.completed && !t.isArchived && t.status !== 'Review' && !inToday.has(t) && opts.relationOf(t) === 'owner' && !isWaitingOnDependencies(t, tasks))
    .sort(order);
  return { today, upcoming };
}

/** «Entregaste «X». La revisa Diego.» o «Terminaste «X».» */
export const doneText = (t: TaskItem) => {
  if (t.completed || t.status === 'Done') return `Terminaste «${t.title}».`;
  const who = taskReviewers(t).map((r) => r?.name?.split(' ')[0]).filter(Boolean);
  return `Entregaste «${t.title}». ${who.length === 1 ? `La revisa ${who[0]}.` : 'Quedó en revisión.'}`;
};

/** Lo que dice el aviso después de entregar: la siguiente y su botón, o que ya terminó lo de hoy. */
export function nextUpNotice(done: TaskItem, blocks: Pick<DayBlocks, 'now'>, activeTaskId?: string | null): { title: string; detail: string; action: 'Iniciar' | 'Continuar' | 'Revisar' | null; task: TaskItem | null } {
  const now = blocks.now;
  if (!now) return { title: 'Terminaste lo de hoy', detail: doneText(done), action: null, task: null };
  // Ya está en otra con el cronómetro andando: se le confirma y no se toca su tiempo
  if (now.task.id === activeTaskId) return { title: `Sigues en «${now.task.title}»`, detail: doneText(done), action: null, task: now.task };
  const started = (now.task.consumedSeconds || 0) > 0 && now.task.status !== 'To Do';
  return {
    title: `Sigue «${now.task.title}»`,
    detail: doneText(done),
    action: now.kind === 'revisar' ? 'Revisar' : started ? 'Continuar' : 'Iniciar',
    task: now.task
  };
}
