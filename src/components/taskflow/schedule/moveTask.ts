/**
 * Mover una tarea en el calendario (§48): a otro día, a otra persona o las dos cosas a la vez.
 * Mover de día NO cambia la entrega. Pasar de la entrega solo se puede moviéndola también, y se pregunta antes.
 */
import type { TaskItem, UserItem } from '../types';
import { earliestStartAfterDependencies, isWaitingOnDependencies } from '../tasks/taskDependencies';
import { inReview } from './dayBlocks';
import { businessDaysInRange } from './scheduleEngine';
import type { AgendaResult } from './personalAgenda';
import { roleFit } from '../projects/teamFromTasks';
import { isEligibleTeamMember } from '../newbusiness/teamCandidates';

type Person = Pick<UserItem, 'id' | 'name'> & Partial<Pick<UserItem, 'initials' | 'avatarBg' | 'avatarUrl' | 'officialRole' | 'jobTitle'>>;

const iso = (v?: string | null) => (v && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : '');
const same = (a?: string, b?: string) => Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase());

export const isUnassigned = (t: Pick<TaskItem, 'assignee' | 'assigneeIds'>) => {
  const who = (t.assignee?.name || '').trim();
  return !t.assigneeIds?.length && !t.assignee?.id && (!who || who === '-' || /^sin asignar/i.test(who));
};

/** Todas las personas de la tarea ya no están (usuario inactivo): nadie la va a hacer. `keyOf`: id de cada persona. */
export const ownersGone = (t: Pick<TaskItem, 'assignee' | 'collaborators' | 'assigneeIds'>, users: Pick<UserItem, 'id' | 'status'>[], keyOf: (p: { id?: string; name?: string }) => string) => {
  const people = [t.assignee, ...(t.collaborators || []), ...(t.assigneeIds || []).map((id) => ({ id }))].filter(Boolean).map((p) => keyOf(p as { id?: string; name?: string })).filter(Boolean);
  return people.length > 0 && people.every((k) => users.find((u) => u.id === k)?.status === 'Inactive');
};

/** La tarea sin las personas que ya no están, para pasarla a otra sin que se queden con parte de las horas. */
export const withoutOwners = (t: TaskItem): TaskItem => ({ ...t, collaborators: [], assigneeIds: [], assigneeAllocations: undefined });

/** ¿Se puede coger? Lo entregado o terminado ya pasó. «Todo el mes» solo se pasa a otra persona: no tiene un día (§48.7). */
export const isMovable = (t: TaskItem) => !t.completed && t.status !== 'Done' && !inReview(t);

/**
 * La persona no tiene el rol que pide la tarea (§48.8): se avisa, no se bloquea. Un rol afín no avisa.
 * Propone a quien sí tiene el rol (o uno afín) y más espacio; `freeOf` son sus horas libres hasta la entrega.
 */
export function roleMismatch(t: Pick<TaskItem, 'budgetedRole'>, to: UserItem, users: UserItem[], freeOf: (userId: string) => number, fromId?: string | null): { role: string; best?: { user: UserItem; free: number; own: boolean } } | null {
  const role = t.budgetedRole || '';
  if (!role || roleFit(to, role) !== 'cover') return null;
  const order = { own: 0, affine: 1, cover: 2 };
  const best = users
    .filter((u) => isEligibleTeamMember(u) && u.id !== to.id && u.id !== fromId && roleFit(u, role) !== 'cover')
    .map((user) => ({ user, fit: order[roleFit(user, role)], free: freeOf(user.id) }))
    .filter((x) => x.free > 0.05)
    .sort((a, b) => a.fit - b.fit || b.free - a.free || a.user.name.localeCompare(b.user.name, 'es'))[0];
  return { role, best: best && { user: best.user, free: best.free, own: best.fit === 0 } };
}

/** Por qué no se puede, para decirlo; «whole-month»: es de todo el mes y no tiene un día. «after-due» es la única que se puede resolver ahí mismo. */
export type Placement = 'ok' | 'after-due' | 'past' | 'off' | 'waiting' | 'not-yours' | 'whole-month';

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

export interface SplitPlan {
  /** Día en que empieza: el elegido, o el siguiente con espacio si ese día no cabe nada. */
  day: string;
  /** Horas de ese día, contando lo que ya se trabajó en él. Vacío: va completa. */
  dayHours?: number;
  /** Entrega nueva, si hay que correrla para que quepa. */
  due?: string;
  /** Cómo queda repartida. */
  parts: { day: string; hours: number }[];
}

/**
 * La tarea no cabe en el día donde la soltaron (§48.1): cómo repartirla sin pasar de la jornada ni dejar por fuera otra tarea.
 * `simulate` calcula la agenda de la persona con ese cambio; `overOn`, las horas de más de un día.
 */
export function proposeSplit(p: {
  taskId: string;
  day: string;
  due: string;
  todayIso: string;
  before: AgendaResult;
  simulate: (change: { day?: string; dayHours?: number; due?: string }) => AgendaResult;
  overOn: (agenda: AgendaResult, day: string) => number;
  /** Horas que la persona ya trabajó hoy en esta tarea, si se reparte hoy: la agenda las resta de la parte del día. */
  doneThatDay?: number;
  /** Condición extra: si se reparte otra, la que se movió sigue completa ese día. */
  accept?: (agenda: AgendaResult) => boolean;
}): SplitPlan | null {
  const { taskId, day, simulate } = p;
  const done = p.doneThatDay || 0;
  const later = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const overdue = p.due < p.todayIso;
  const far = overdue ? p.due : later(p.due > day ? p.due : day, 30);
  const partsOf = (a: AgendaResult) => Array.from(a.pendingByTask.get(taskId)?.entries() || []).filter(([, h]) => h > 0.05).sort(([a1], [b1]) => a1.localeCompare(b1)).map(([d, h]) => ({ day: d, hours: h }));
  const baseline = Math.max(0, p.overOn(p.before, day));
  const fits = (a: AgendaResult) => p.overOn(a, day) <= 0.05 || p.overOn(a, day) <= baseline + 0.05;
  const all = partsOf(simulate({ day })).find((x) => x.day === day)?.hours || 0;
  // De más a menos horas ese día, sin que otra tarea deje de alcanzar. Si no se puede, completa al siguiente día con espacio
  const calm = (a: AgendaResult) => moveOutcome(p.before, a, taskId, day).pushed.length === 0;
  const tries = Array.from({ length: Math.ceil(all * 2) }, (_, i) => (Math.ceil(all * 2) - i - 1) / 2)
    .filter((h) => h >= 0.5)
    .map((h) => ({ agenda: simulate({ day, dayHours: h + done, due: far }) }))
    .filter(({ agenda }) => fits(agenda) && (!p.accept || p.accept(agenda)))
    .map(({ agenda }) => ({ agenda, parts: partsOf(agenda) }))
    .filter((x) => x.parts.length > 1 && x.parts[0].day === day);
  // Completa en otro día: se simula con ese día elegido, que es como se guarda. Primero los que siguen, sin mover la entrega;
  // si no hay, uno anterior; si tampoco, el siguiente con espacio aunque se corra la entrega
  const next = businessDaysInRange(later(day, 1), later(day, 30)).filter((d) => d > day);
  const before = businessDaysInRange(p.todayIso, day).filter((d) => d < day && d >= p.todayIso);
  const wholeOn = (d: string) => {
    const agenda = simulate({ day: d, due: far });
    const parts = partsOf(agenda);
    return parts[0]?.day === d && p.overOn(agenda, d) <= 0.05 ? { agenda, parts, inTime: overdue || parts[parts.length - 1].day <= p.due } : undefined;
  };
  const find = (days: string[], ok: (x: NonNullable<ReturnType<typeof wholeOn>>) => boolean) => {
    for (const d of days) { const x = wholeOn(d); if (x && ok(x)) return x; }
    return undefined;
  };
  const best = tries.find((x) => calm(x.agenda));
  const whole = best ? undefined
    : find(next.filter((d) => overdue || d <= p.due), (x) => x.inTime && calm(x.agenda))
      || find(before, (x) => x.inTime && calm(x.agenda))
      || find(next, (x) => calm(x.agenda));
  const chosen = best || whole || tries[0];
  const split = Boolean(chosen && chosen !== whole);
  const plan = chosen?.parts || [];
  if (plan.length === 0) return null;
  const end = plan[plan.length - 1].day;
  // Con lo ya trabajado hoy: al guardarla, la agenda lo vuelve a restar
  return { day: plan[0].day, dayHours: split ? Number((plan[0].hours + done).toFixed(2)) : undefined, due: !overdue && end > p.due ? end : undefined, parts: plan };
}
