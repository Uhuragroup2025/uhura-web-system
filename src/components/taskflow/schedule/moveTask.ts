/**
 * Mover una tarea en el calendario (§48): a otro día, a otra persona o las dos cosas a la vez.
 * Mover de día NO cambia la entrega. Pasar de la entrega solo se puede moviéndola también, y se pregunta antes.
 */
import type { TaskItem, UserItem } from '../types';
import { earliestStartAfterDependencies, isWaitingOnDependencies } from '../tasks/taskDependencies';
import { inReview } from './dayBlocks';
import type { AgendaResult } from './personalAgenda';

type Person = Pick<UserItem, 'id' | 'name'> & Partial<Pick<UserItem, 'initials' | 'avatarBg' | 'avatarUrl' | 'officialRole' | 'jobTitle'>>;

const iso = (v?: string | null) => (v && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : '');
const same = (a?: string, b?: string) => Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase());

export const isUnassigned = (t: Pick<TaskItem, 'assignee' | 'assigneeIds'>) => {
  const who = (t.assignee?.name || '').trim();
  return !t.assigneeIds?.length && !t.assignee?.id && (!who || who === '-' || /^sin asignar/i.test(who));
};

/** ¿Se puede coger? Lo entregado o terminado ya pasó, y «Todo el mes» se reparte solo. */
export const isMovable = (t: TaskItem) => !t.completed && t.status !== 'Done' && !inReview(t) && !t.spreadEvenly;

/** Por qué no se puede, para decirlo; «after-due» es la única que se puede resolver ahí mismo. */
export type Placement = 'ok' | 'after-due' | 'past' | 'off' | 'waiting' | 'not-yours';

/** ¿Cabe la tarea en ese día, por sus fechas? `dayOff`: festivo o la persona no está. */
export function placementOn(t: TaskItem, day: string, opts: { todayIso: string; allTasks: TaskItem[]; dayOff: boolean }): Placement {
  if (day < opts.todayIso) return 'past';
  if (opts.dayOff) return 'off';
  // Espera a otra tarea: no antes de que esa termine
  if (isWaitingOnDependencies(t, opts.allTasks) && day < earliestStartAfterDependencies(t, opts.allTasks, opts.todayIso)) return 'waiting';
  const due = iso(t.dueDate);
  // Una vencida ya se pasó: se pone cualquier día y sigue vencida hasta que alguien mueva la entrega
  return due && due >= opts.todayIso && day > due ? 'after-due' : 'ok';
}

const toAssignee = (u: Person): TaskItem['assignee'] => ({
  id: u.id, name: u.name, initials: u.initials || u.name.slice(0, 2).toUpperCase(), avatarBg: u.avatarBg || '#501f92', role: u.officialRole || u.jobTitle, avatarUrl: u.avatarUrl
});

/** Cambia una persona por otra en toda la tarea: responsable o colaborador, sus ids y sus horas repartidas. */
export function reassign(t: TaskItem, from: Pick<Person, 'id' | 'name'> | null, to: Person): Partial<TaskItem> {
  const next = toAssignee(to);
  const others = (t.collaborators || []).filter((c) => !same(c?.name, to.name));
  const asCollaborator = Boolean(from && !same(t.assignee?.name, from.name) && t.assignee?.id !== from.id && others.some((c) => same(c?.name, from.name)));
  const isTo = !asCollaborator || same(t.assignee?.name, to.name);
  const allocations = (t.assigneeAllocations || []).reduce<NonNullable<TaskItem['assigneeAllocations']>>((out, a) => {
    const moved = from && (a.userId === from.id || same(a.userName, from.name))
      ? { ...a, userId: to.id, userName: to.name, userInitials: next.initials, userAvatarBg: next.avatarBg, userAvatarUrl: to.avatarUrl } : a;
    const prev = out.find((x) => x.userId === moved.userId);
    if (prev) prev.estimatedHours += moved.estimatedHours; else out.push({ ...moved });
    return out;
  }, []);
  return {
    assignee: asCollaborator ? t.assignee : next,
    collaborators: others.flatMap((c) => (from && same(c?.name, from.name) ? (isTo ? [] : [next as NonNullable<TaskItem['collaborators']>[number]]) : [c])),
    assigneeIds: Array.from(new Set([...(asCollaborator ? [] : [to.id]), ...(t.assigneeIds || []).filter((id) => id !== from?.id), to.id])),
    assigneeAllocations: t.assigneeAllocations ? allocations : undefined
  };
}

/** Qué pasó al mover, para decirlo en una línea: cuánto quedó ese día y qué tareas dejan de alcanzar su entrega. */
export function moveOutcome(before: AgendaResult, after: AgendaResult, taskId: string, day: string) {
  const days = Array.from(after.byTask.get(taskId)?.entries() || []).filter(([d, h]) => d >= day && h > 0.05).sort(([a], [b]) => a.localeCompare(b));
  const late = new Set(before.late.map((l) => l.id));
  return {
    /** Primer día en que quedó con horas (si ese día ya estaba lleno, es otro). */
    landed: days[0]?.[0] || day,
    /** Días en los que sigue porque no cupo todo. */
    goesOn: days.slice(1).map(([d]) => d),
    /** Horas de más en el último día, si no alcanza antes de su entrega. */
    missing: after.late.find((l) => l.id === taskId && !l.overdue)?.missingHours || 0,
    /** Otras tareas de la persona que por este cambio ya no alcanzan. */
    pushed: after.late.filter((l) => l.id !== taskId && !late.has(l.id)).map((l) => ({ id: l.id, due: l.due }))
  };
}
