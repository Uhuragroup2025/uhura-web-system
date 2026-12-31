/**
 * Lo de hoy y lo que sigue de una persona. Una sola regla para Mi Día y para el aviso «Sigue» de las demás
 * pantallas (§50.6): así nunca dicen dos cosas distintas.
 */
import { isClientOnTime } from '../tasks/clientWait';
import type { TaskItem } from '../types';
import { isScheduledForDay, type TaskRelation } from '../auth/taskVisibility';
import { isWaitingOnDependencies } from '../tasks/taskDependencies';
import { winDetail, winTitle } from '../tasks/taskWin';
import { compareForDay, type DayBlocks } from './dayBlocks';

/** Tareas de hoy y próximas de una persona, ya en orden: vencidas, prioridad y entrega. */
export function myDayTasks(tasks: TaskItem[], opts: { relationOf: (t: TaskItem) => TaskRelation; activeTaskId?: string | null; todayIso: string }) {
  const order = compareForDay(opts.todayIso);
  const today = tasks
    .filter((t) => {
      if (t.isArchived) return false;
      if (opts.activeTaskId === t.id) return true;
      const relation = opts.relationOf(t);
      if (relation === 'reviewer') return !isClientOnTime(t, opts.todayIso); // mientras el cliente está a tiempo no hay nada que revisar (§70)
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

export interface NextUpNotice { title: string; detail: string; action: 'Iniciar' | 'Continuar' | 'Revisar' | null; task: TaskItem | null; /** Era lo último de hoy. */ dayDone: boolean }

/**
 * Lo que dice el aviso después de entregar (§66.1): primero el logro y para qué sirvió, después lo que sigue y su botón.
 * En Mi Día lo que sigue ya lo dice la tarjeta «Sigue esta», y que terminó lo de hoy, el saludo: aquí no se repiten.
 */
export function nextUpNotice(done: TaskItem, blocks: Pick<DayBlocks, 'now'>, opts: { tasks: TaskItem[]; activeTaskId?: string | null; me?: string; inMyDay?: boolean }): NextUpNotice {
  const now = blocks.now;
  const why = winDetail(done, opts.tasks, opts.me);
  const say = (...parts: string[]) => parts.filter(Boolean).join(' ');
  if (opts.inMyDay) return { title: winTitle(done), detail: why, action: null, task: null, dayDone: !now };
  if (!now) return { title: 'Terminaste tus tareas de hoy', detail: say(`${winTitle(done)}.`, why), action: null, task: null, dayDone: true };
  // Ya está en otra con el cronómetro andando: se le confirma y no se toca su tiempo
  if (now.task.id === opts.activeTaskId) return { title: winTitle(done), detail: say(why, `Sigues en «${now.task.title}».`), action: null, task: now.task, dayDone: false };
  const started = (now.task.consumedSeconds || 0) > 0 && now.task.status !== 'To Do';
  return {
    title: winTitle(done),
    detail: say(why, `Sigue «${now.task.title}».`),
    action: now.kind === 'revisar' ? 'Revisar' : started ? 'Continuar' : 'Iniciar',
    task: now.task,
    dayDone: false
  };
}
