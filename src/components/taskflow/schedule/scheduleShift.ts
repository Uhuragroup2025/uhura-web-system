/**
 * Recalcular el cronograma de un proyecto único (§52, 29 Dic 2026).
 *
 * Una sola regla para todos los caminos: el insumo que no llega o llegó tarde, el cambio de fecha a mano y la tarea
 * que se movió para más tarde.
 * Mueve entregables, tareas pendientes y entrega. No toca lo terminado, lo entregado ni la línea base, y ninguna
 * tarea pendiente queda con una entrega que ya pasó. Primero se muestra (`ScheduleShift`) y luego se aplica.
 */
import { addBusinessDays, calculateBusinessDays } from '../health/projectHealthEngine';
import { businessDaysInRange, toBusinessDay, DEFAULT_DAILY_CAPACITY, PLANNABLE_DAILY_HOURS, PLANNING_RATIO, type CapacityContext } from './scheduleEngine';
import { computePhaseSchedule, detectPhaseOverflow, notBeforeFromDependencies, phaseWorkDays, planTasksFromPhases, type PhaseSteps } from './clientTimeline';
import { predecessorsOf } from '../tasks/taskDependencies';
import type { ProjectDependency, ProjectScheduleChange, ProjectSummaryItem, ScheduleChangeCause, TaskItem } from '../types';

export interface DateMove { id: string; label: string; from: string; to: string; /** Entregable al que pertenece. */ phaseId: string; kind?: 'approval'; /** Nombre de la tarea que espera, cuando se corre por eso (§52.6). */ waitsFor?: string }
/** Fechas de fin elegidas a mano en la ventana: por entregable, o `delivery` para la entrega del proyecto. */
export type ChosenEnds = Record<string, string>;
export interface TaskDates { scheduledDate: string; dueDate: string }

export interface ScheduleShift {
  /** Entregables y aprobaciones que cambian de fecha. */
  milestones: DateMove[];
  /** Tareas pendientes que cambian (la fecha es su entrega). */
  tasks: DateMove[];
  /** La tarea que alguien movió y que arrastra lo demás (§52.6). No está en `tasks`: ya quedó con su fecha. */
  moved?: DateMove;
  /** Entregables en orden, para agrupar las tareas. */
  phases: { id: string; name: string }[];
  taskDates: Record<string, TaskDates>;
  deliveryFrom: string;
  deliveryTo: string;
  /** Falso: el cronograma ya cuenta con este cambio. */
  changes: boolean;
  /** Lo que se guarda en el proyecto al confirmar. */
  patch: Partial<ProjectSummaryItem>;
}

type CapacityOf = (moving: TaskItem[]) => CapacityContext;
type Phase = { id: string; name: string; start: string; end: string; rounds: { presentation: string }[] };

const day = (v?: string | null) => (v || '').slice(0, 10);
const isDone = (t: TaskItem) => Boolean(t.completed) || t.status === 'Done' || (t.status as string) === 'completed';
/** Pendiente = falta trabajo. Lo entregado (en revisión) conserva sus fechas. */
const isPending = (t: TaskItem) => !isDone(t) && t.status !== 'Review';
const later = (a: string, b: string) => (a > b ? a : b);

/** Desde qué fecha puede empezar cada entregable: insumos del cliente y cambios hechos a mano. */
export function projectNotBefore(project: Pick<ProjectSummaryItem, 'dependencies' | 'phaseNotBefore'>): Record<string, string> {
  const out = { ...notBeforeFromDependencies(project.dependencies) };
  Object.entries(project.phaseNotBefore || {}).forEach(([id, d]) => { out[id] = out[id] ? later(out[id], d) : d; });
  return out;
}

/** Insumos bloqueantes que el cliente no ha entregado y cuya fecha acordada ya pasó. El más atrasado, primero. */
export function lateInputs(project: Pick<ProjectSummaryItem, 'dependencies'>, todayIso: string): (ProjectDependency & { daysLate: number })[] {
  return (project.dependencies || [])
    .filter((d) => d.blocking && d.status === 'pending' && d.expectedDate && day(d.expectedDate) < todayIso)
    .map((d) => ({ ...d, daysLate: calculateBusinessDays(day(d.expectedDate), todayIso) }))
    .filter((d) => d.daysLate > 0)
    .sort((a, b) => b.daysLate - a.daysLate);
}

interface PlanInput { project: ProjectSummaryItem; tasks: TaskItem[]; todayIso: string; capacityOf?: CapacityOf; ends?: ChosenEnds }

const phaseIdOf = (project: ProjectSummaryItem, t: TaskItem) => {
  const dels = project.deliverables || [];
  return dels.some((d) => d.id === t.deliverableId) ? t.deliverableId! : dels.find((d) => d.name === t.frente)?.id || '';
};
const currentDelivery = (p: ProjectSummaryItem) => day(p.forecastEndDate || p.endDate || p.baselineEndDate);

/** Los entregables como están guardados, para proyectos que no tienen pasos. */
const savedPhases = (project: ProjectSummaryItem): Phase[] => (project.deliverables || [])
  .filter((d) => day(d.startDate) && day(d.dueDate))
  .map((d) => ({ id: d.id, name: d.name, start: day(d.startDate), end: day(d.dueDate), rounds: [] }));

const phasesOf = (project: ProjectSummaryItem, steps?: PhaseSteps[]): Phase[] =>
  steps?.length && project.startDate ? computePhaseSchedule(day(project.startDate), steps, projectNotBefore(project)).phases : savedPhases(project);

/** Días hábiles que hay de `from` a `to`, sin contar `from`. */
export const businessDaysAfter = (from: string, to: string) => (to > from ? businessDaysInRange(from, to).filter((d) => d > from).length : 0);

/**
 * Aplica las fechas elegidas a mano: ese entregable arranca más tarde y lo que sigue se corre con él.
 * Una fecha anterior a la calculada no se aplica: el trabajo no cabe.
 */
function withChosenEnds(project: ProjectSummaryItem, steps: PhaseSteps[], ends: ChosenEnds = {}): ProjectSummaryItem {
  return steps.reduce((acc, step, i) => {
    const wanted = later(ends[step.id] || '', i === steps.length - 1 ? ends.delivery || '' : '');
    const phase = phasesOf(acc, steps).find((p) => p.id === step.id);
    const extra = wanted && phase ? businessDaysAfter(phase.end, toBusinessDay(wanted)) : 0;
    return extra > 0 ? { ...acc, phaseNotBefore: { ...(acc.phaseNotBefore || {}), [step.id]: addBusinessDays(phase!.start, extra) } } : acc;
  }, project);
}

/** Las fechas de fin que calculó ECO: son lo más pronto que se puede elegir a mano. */
export const endsOf = (shift: ScheduleShift): ChosenEnds => ({
  delivery: shift.deliveryTo,
  ...Object.fromEntries(shift.milestones.filter((m) => m.kind !== 'approval').map((m) => [m.phaseId, m.to]))
});

/** Trabajo atrasado: se acomoda desde hoy en los espacios libres de la persona. */
function placeFromToday(t: TaskItem, hours: number, todayIso: string, ctx?: CapacityContext): TaskDates {
  const cap = (ctx?.dailyCapacity || DEFAULT_DAILY_CAPACITY) * PLANNING_RATIO;
  const person = ctx?.assigneeOf(t.id);
  const load = (person && ctx?.existingLoad.get(person)) || new Map<string, number>();
  let left = Math.max(0.25, hours);
  let first = '';
  let d = toBusinessDay(todayIso);
  for (let i = 0; i < 260; i++) {
    const take = Math.min(left, Math.max(0, cap - (load.get(d) || 0)));
    if (take > 0.01) {
      first = first || d;
      load.set(d, (load.get(d) || 0) + take);
      left -= take;
      if (left <= 0.01) break;
    }
    d = addBusinessDays(d, 1);
  }
  if (person && ctx) ctx.existingLoad.set(person, load);
  return { scheduledDate: first || d, dueDate: d };
}

function buildShift({ project, tasks, todayIso, capacityOf }: PlanInput, opts: {
  next: ProjectSummaryItem;
  before: Phase[];
  after: Phase[];
  deliveryTo: string;
  /** Recorre las tareas estos días hábiles. Sin él, se vuelven a acomodar dentro de su entregable. */
  shiftDays?: number;
  /** Vuelve a acomodar todas, no solo las de los entregables que se mueven (cronograma editado con el cliente). */
  replanAll?: boolean;
}): ScheduleShift {
  const { next, before, after, shiftDays, replanAll } = opts;
  const was = new Map(before.map((p) => [p.id, p]));
  const moved = after.filter((p) => { const b = was.get(p.id); return !b || b.start !== p.start || b.end !== p.end; });
  const movedIds = new Set(moved.map((p) => p.id));

  const pending = tasks.filter(isPending);
  const dueOf = (t: TaskItem) => day(t.dueDate) || day(t.scheduledDate);
  const replan = pending.filter((t) => Boolean(shiftDays) || (replanAll && phaseIdOf(project, t)) || movedIds.has(phaseIdOf(project, t)));
  const overdue = pending.filter((t) => !replan.includes(t) && dueOf(t) && dueOf(t) < todayIso);
  const moving = [...overdue, ...replan];
  const ctx = moving.length && capacityOf ? capacityOf(moving) : undefined;
  const hoursLeft = (t: TaskItem) => Math.max(0.25, (t.budgetedHours || 0) - (t.consumedSeconds || 0) / 3600);

  const taskDates: Record<string, TaskDates> = {};
  const fromToday = (t: TaskItem) => { taskDates[t.id] = placeFromToday(t, hoursLeft(t), todayIso, ctx); };
  overdue.sort((a, b) => dueOf(a).localeCompare(dueOf(b))).forEach(fromToday);

  const planned = shiftDays === undefined && replan.length
    ? planTasksFromPhases(
        computedPhases(after),
        replan.map((t) => ({ id: t.id, deliverableId: phaseIdOf(project, t), budgetedHours: hoursLeft(t), title: t.title })),
        ctx
      ).tasks
    : {};
  replan.forEach((t) => {
    const start = day(t.scheduledDate) || dueOf(t);
    // A mano: lo que ya estaba planeado para después de la entrega no se corre otra vez
    if (shiftDays !== undefined && dueOf(t) > currentDelivery(project)) return;
    if (!start && shiftDays !== undefined) return; // sin fecha: sigue sin fecha
    const slot = shiftDays !== undefined
      ? { scheduledDate: addBusinessDays(start, shiftDays), dueDate: addBusinessDays(dueOf(t), shiftDays) }
      : planned[t.id];
    if (!slot || slot.dueDate < todayIso) {
      // Su entregable ya pasó: si tiene una fecha que sirve se queda con ella; si no, desde hoy
      if (dueOf(t) < todayIso) fromToday(t);
      return;
    }
    // Lo que ya empezó conserva su inicio
    const keepStart = t.status === 'In Progress' && start && start < slot.scheduledDate;
    taskDates[t.id] = { scheduledDate: keepStart ? start : later(slot.scheduledDate, toBusinessDay(todayIso)), dueDate: slot.dueDate };
    if (taskDates[t.id].dueDate < taskDates[t.id].scheduledDate) taskDates[t.id].dueDate = taskDates[t.id].scheduledDate;
  });

  const taskMoves: DateMove[] = pending
    .filter((t) => taskDates[t.id] && (taskDates[t.id].dueDate !== day(t.dueDate) || taskDates[t.id].scheduledDate !== day(t.scheduledDate)))
    .map((t) => ({ id: t.id, label: t.title, from: day(t.dueDate), to: taskDates[t.id].dueDate, phaseId: phaseIdOf(project, t) }));
  const milestones = milestoneMoves(before, moved, todayIso);

  const deliveryFrom = currentDelivery(project);
  return {
    milestones,
    tasks: taskMoves,
    phases: after.map((p) => ({ id: p.id, name: p.name })),
    taskDates,
    deliveryFrom,
    deliveryTo: opts.deliveryTo,
    changes: milestones.length > 0 || taskMoves.length > 0 || opts.deliveryTo !== deliveryFrom,
    patch: projectPatch(project, next, moved, opts.deliveryTo)
  };
}

/** Entregables y aprobaciones que cambian de fecha. */
const milestoneMoves = (before: Phase[], moved: Phase[], todayIso: string): DateMove[] => {
  const was = new Map(before.map((p) => [p.id, p]));
  return moved.flatMap((p) => {
    const b = was.get(p.id);
    const rows = p.rounds.flatMap((r, i) => {
      const prev = b?.rounds[i]?.presentation;
      return prev && prev !== r.presentation && r.presentation >= todayIso ? [{ id: `${p.id}-${i}`, label: `Aprobación · ${p.name}`, from: prev, to: r.presentation, phaseId: p.id, kind: 'approval' as const }] : [];
    });
    return b && b.end !== p.end ? [...rows, { id: p.id, label: p.name, from: b.end, to: p.end, phaseId: p.id }] : rows;
  });
};

/** Lo que se guarda en el proyecto. La línea base es lo pactado: se guarda antes del primer cambio y no se mueve. */
const projectPatch = (project: ProjectSummaryItem, next: ProjectSummaryItem, moved: Phase[], deliveryTo: string): Partial<ProjectSummaryItem> => {
  const byId = new Map(moved.map((p) => [p.id, p]));
  return {
    dependencies: next.dependencies,
    phaseNotBefore: next.phaseNotBefore,
    phaseSteps: next.phaseSteps,
    deliverables: (project.deliverables || []).map((d) => {
      const p = byId.get(d.id);
      return p ? ({ ...d, startDate: p.start, dueDate: p.end, endDate: p.end } as typeof d) : d;
    }),
    baselineEndDate: project.baselineEndDate || currentDelivery(project) || undefined,
    endDate: deliveryTo,
    forecastEndDate: deliveryTo
  };
};

// `planTasksFromPhases` recibe las fases completas; las guardadas (sin pasos) se tratan como producción seguida.
const computedPhases = (phases: Phase[]) => phases.map((p) => {
  if ('productionStart' in p) return p as never;
  return { ...p, productionStart: p.start, productionEnd: p.end, productionDays: 1, qaStart: p.end, qaEnd: p.end, qaDays: 0, qaDay: p.end, rounds: [] } as never;
});

/**
 * Insumos que no han llegado: el cronograma como quedaría si llegan hoy (el entregable arranca el día hábil siguiente).
 * Se guarda con qué fecha se contó (`assumedArrivalDate`), así que repetirlo el mismo día no suma nada.
 */
export function planLateInputs(input: PlanInput): ScheduleShift | null {
  const { project, todayIso } = input;
  const late = lateInputs(project, todayIso);
  if (!late.length || !currentDelivery(project)) return null;
  const ids = new Set(late.map((d) => d.id));
  const counted: ProjectSummaryItem = { ...project, dependencies: (project.dependencies || []).map((d) => (ids.has(d.id) ? { ...d, assumedArrivalDate: todayIso } : d)) };
  const steps = project.phaseSteps as PhaseSteps[] | undefined;
  const before = phasesOf(project, steps);
  if (steps?.length && project.startDate && late.every((d) => steps.some((s) => s.id === d.deliverableId))) {
    const next = withChosenEnds(counted, steps, input.ends);
    const after = phasesOf(next, steps);
    return buildShift(input, { next, before, after, deliveryTo: later(currentDelivery(project), after[after.length - 1].end) });
  }
  // Sin pasos o sin entregable asociado: todo lo pendiente se corre los días de atraso que aún no se han contado
  const days = Math.max(...late.map((d) => calculateBusinessDays(later(day(d.expectedDate), day(d.assumedArrivalDate)), todayIso)));
  const extra = input.ends?.delivery ? businessDaysAfter(addBusinessDays(currentDelivery(project), Math.max(0, days)), toBusinessDay(input.ends.delivery)) : 0;
  return shiftPending(input, counted, Math.max(0, days) + extra);
}

/** Insumo que ya llegó y corre el cronograma: las dependencias traen `receivedAt` y `shiftsSchedule`. */
export function planReceivedInput(input: PlanInput, dependencies: ProjectDependency[]): ScheduleShift | null {
  const { project } = input;
  const steps = project.phaseSteps as PhaseSteps[] | undefined;
  if (!steps?.length || !project.startDate) return null;
  const next = withChosenEnds({ ...project, dependencies }, steps, input.ends);
  const unshifted = { ...project, dependencies: dependencies.map((d) => ({ ...d, shiftsSchedule: project.dependencies?.find((x) => x.id === d.id)?.shiftsSchedule })) };
  const after = phasesOf(next, steps);
  return buildShift(input, { next, before: phasesOf(unshifted, steps), after, deliveryTo: later(currentDelivery(project), after[after.length - 1].end) });
}

/** Cronograma editado con el cliente: manda lo que diga el cronograma, aunque la entrega quede antes. */
export function planEditedSteps(input: PlanInput, steps: PhaseSteps[]): ScheduleShift | null {
  const { project } = input;
  if (!steps.length || !project.startDate) return null;
  const next = { ...project, phaseSteps: steps };
  // Se compara con lo guardado: la fecha de un insumo se pudo cambiar en esa misma vista antes de aplicar
  const after = phasesOf(next, steps);
  return buildShift(input, { next, before: savedPhases(project), after, deliveryTo: after[after.length - 1].end, replanAll: true });
}

function shiftPending(input: PlanInput, base: ProjectSummaryItem, days: number): ScheduleShift {
  const { project, tasks } = input;
  const steps = project.phaseSteps as PhaseSteps[] | undefined;
  const before = phasesOf(project, steps);
  const deliveryTo = addBusinessDays(currentDelivery(project), days);
  const finished = (p: Phase) => {
    const own = tasks.filter((t) => phaseIdOf(project, t) === p.id);
    return (project.deliverables || []).find((d) => d.id === p.id)?.status === 'completed' || (own.length > 0 && own.every(isDone));
  };
  // Lo que ya pasó y seguiría en el pasado se queda como está; siempre se corre al menos el último
  const pendingPhases = before.filter((p) => !finished(p));
  const open = pendingPhases.filter((p, i) => i === pendingPhases.length - 1 || addBusinessDays(p.end, Math.max(0, days)) >= input.todayIso);
  if (days <= 0) return buildShift(input, { next: base, before, after: before, deliveryTo, shiftDays: 0 });
  const phaseNotBefore = { ...(project.phaseNotBefore || {}) };
  open.forEach((p) => { phaseNotBefore[p.id] = addBusinessDays(p.start, days); });
  const next = { ...base, phaseNotBefore };
  const openIds = new Set(open.map((p) => p.id));
  const after = steps?.length && project.startDate
    ? phasesOf({ ...next, dependencies: project.dependencies }, steps)
    : before.map((p) => (openIds.has(p.id) ? { ...p, start: addBusinessDays(p.start, days), end: addBusinessDays(p.end, days) } : p));
  const lastEnd = after.reduce((max, p) => later(max, p.end), '');
  return buildShift(input, { next, before, after, deliveryTo: later(deliveryTo, lastEnd), shiftDays: days });
}

/** Cambio de fecha a mano: todo lo pendiente se corre los mismos días hábiles. */
export const planDaysShift = (input: PlanInput, days: number): ScheduleShift | null =>
  currentDelivery(input.project) && days > 0 ? shiftPending(input, input.project, days) : null;

/** Mínimo de un cambio a mano: la entrega no puede quedar antes de hoy ni de la última tarea pendiente. */
export function minShift(project: ProjectSummaryItem, tasks: TaskItem[], todayIso: string): { days: number; lastTask: string | null } {
  const delivery = currentDelivery(project);
  const lastDue = tasks.filter(isPending).reduce((max, t) => later(max, day(t.dueDate)), '');
  const floor = later(todayIso, lastDue);
  if (!delivery || delivery >= floor) return { days: 1, lastTask: null };
  return { days: Math.max(1, businessDaysInRange(delivery, floor).filter((d) => d > delivery).length), lastTask: lastDue > todayIso ? lastDue : null };
}

/** ¿La nueva fecha es más tarde y sirve para recalcular? Adelantar una tarea o dejarla vencida no mueve nada más. */
const movesLater = (t: TaskItem, dueDate: string, todayIso: string) => Boolean(dueDate) && dueDate >= todayIso && dueDate > (day(t.dueDate) || day(t.scheduledDate));

/**
 * Una tarea se movió para más tarde (§52.6): qué arrastra. `tasks` trae las tareas del proyecto como estaban ANTES.
 *   1. Las que dependen de ella («Se habilita cuando termine…»), y las que dependen de esas, solo si ya no alcanzan
 *      a empezar después. Conservan sus días de trabajo. Las que no dependen se quedan quietas.
 *   2. Si alguna sale de la producción de su entregable (proyecto único iniciado), ese entregable se alarga y los
 *      siguientes se corren con sus tareas.
 * Null si no arrastra nada.
 */
export function planTaskMove(input: { project: ProjectSummaryItem; tasks: TaskItem[]; todayIso: string; taskId: string; scheduledDate: string; dueDate: string }): ScheduleShift | null {
  const { project, tasks, todayIso, taskId } = input;
  const target = tasks.find((t) => t.id === taskId);
  const due = day(input.dueDate);
  if (!target || !isPending(target) || !movesLater(target, due, todayIso)) return null;
  const own = (t: TaskItem): TaskDates => ({ scheduledDate: day(t.scheduledDate) || day(t.dueDate), dueDate: day(t.dueDate) || day(t.scheduledDate) });
  const movable = tasks.filter((t) => t.id !== taskId && isPending(t) && !t.spreadEvenly && own(t).dueDate);
  const movableIds = new Set(movable.map((t) => t.id));

  /** Las que se corren porque esperan a otra (no por su entregable). */
  let pushed = new Set<string>();
  /** Las fechas de todas, contando los entregables que arrancan más tarde: días hábiles y ventana nueva. */
  const datesWith = (movedPhases: Record<string, { days: number; start: string; end: string }>) => {
    pushed = new Set();
    const done = new Map<string, TaskDates>([[taskId, { scheduledDate: day(input.scheduledDate) || due, dueDate: due }]]);
    const visiting = new Set<string>();
    const datesOf = (t: TaskItem): TaskDates => {
      const known = done.get(t.id);
      if (known) return known;
      const was = own(t);
      if (!movableIds.has(t.id) || visiting.has(t.id)) return was;
      visiting.add(t.id);
      const started = t.status === 'In Progress';
      const phase = movedPhases[phaseIdOf(project, t)];
      let out = was;
      // Va con su entregable, salvo que ya estuviera planeada para esos días. Siempre queda dentro de la ventana nueva
      if (phase && was.scheduledDate < phase.start) {
        const end = later(addBusinessDays(was.dueDate, phase.days), phase.start);
        const dueDate = end > phase.end ? phase.end : end;
        const start = later(addBusinessDays(was.scheduledDate, phase.days), phase.start);
        out = { scheduledDate: started ? was.scheduledDate : start > dueDate ? dueDate : start, dueDate: later(dueDate, was.dueDate) };
      }
      const waits = predecessorsOf(t, tasks).filter((p) => !isDone(p) && own(p).dueDate);
      if (waits.length) {
        const freeAfter = (get: (p: TaskItem) => TaskDates) => addBusinessDays(waits.map((p) => get(p).dueDate).reduce(later), 1);
        const start = freeAfter(datesOf);
        const extra = businessDaysAfter(later(was.scheduledDate, freeAfter(own)), start);
        if (extra > 0) {
          pushed.add(t.id);
          const hours = Math.max(0.25, (t.budgetedHours || 0) - (t.consumedSeconds || 0) / 3600);
          const fits = addBusinessDays(start, Math.ceil(hours / PLANNABLE_DAILY_HOURS) - 1);
          const end = later(addBusinessDays(was.dueDate, extra), fits);
          out = { scheduledDate: started ? was.scheduledDate : later(out.scheduledDate, start), dueDate: later(out.dueDate, end) };
        }
      }
      visiting.delete(t.id);
      done.set(t.id, out);
      return out;
    };
    movable.forEach(datesOf);
    return done;
  };

  let dates = datesWith({});
  const steps = project.isKickedOff && project.startDate ? (project.phaseSteps as PhaseSteps[] | undefined) : undefined;
  const before = phasesOf(project, steps);
  let after = before;
  let nextSteps = steps;
  // Un entregable a la vez, en orden: lo que se alarga corre a los siguientes, y sus tareas pueden alargar el suyo
  (steps || []).forEach((step) => {
    const last = [target, ...movable]
      .filter((t) => phaseIdOf(project, t) === step.id && (t.id === taskId || pushed.has(t.id)))
      .sort((a, b) => dates.get(b.id)!.dueDate.localeCompare(dates.get(a.id)!.dueDate));
    const overflow = last
      .map((t) => detectPhaseOverflow({ startDate: day(project.startDate), steps: nextSteps!, notBefore: projectNotBefore(project), phaseId: step.id, newDueDate: dates.get(t.id)!.dueDate, taskTitle: t.title }))
      .find(Boolean);
    if (!overflow) return;
    nextSteps = overflow.nextSteps;
    after = overflow.after.phases;
    // Las tareas del entregable que se alarga no se corren; las de los siguientes, lo mismo que su entregable
    dates = datesWith(Object.fromEntries(overflow.after.phases.flatMap((p, i) => {
      const days = businessDaysAfter(before[i].start, p.start);
      const work = phaseWorkDays(p);
      return days > 0 ? [[p.id, { days, start: p.start, end: work[work.length - 1] || p.end }]] : [];
    })));
  });

  /** De las que espera, la última en terminar: la que la frena. */
  const waitsFor = (t: TaskItem) => predecessorsOf(t, tasks)
    .filter((p) => !isDone(p) && own(p).dueDate)
    .map((p) => ({ title: p.title, due: (dates.get(p.id) || own(p)).dueDate }))
    .sort((a, b) => b.due.localeCompare(a.due))[0]?.title;
  const moves: DateMove[] = movable
    .filter((t) => dates.get(t.id)!.dueDate !== own(t).dueDate || dates.get(t.id)!.scheduledDate !== own(t).scheduledDate)
    .map((t) => ({ id: t.id, label: t.title, from: day(t.dueDate), to: dates.get(t.id)!.dueDate, phaseId: phaseIdOf(project, t), waitsFor: pushed.has(t.id) ? waitsFor(t) : undefined }));
  const moved = after.filter((p, i) => p.start !== before[i].start || p.end !== before[i].end);
  const milestones = milestoneMoves(before, moved, todayIso);
  if (!moves.length && !milestones.length) return null;
  const deliveryFrom = currentDelivery(project);
  const lastEnd = moved.length ? after[after.length - 1].end : '';
  const deliveryTo = deliveryFrom && lastEnd ? later(deliveryFrom, lastEnd) : deliveryFrom;
  return {
    milestones,
    tasks: moves,
    moved: { id: taskId, label: target.title, from: own(target).dueDate, to: due, phaseId: phaseIdOf(project, target) },
    phases: (project.deliverables || []).map((d) => ({ id: d.id, name: d.name })),
    taskDates: Object.fromEntries(moves.map((m) => [m.id, dates.get(m.id)!])),
    deliveryFrom,
    deliveryTo,
    changes: true,
    patch: moved.length ? projectPatch(project, { ...project, phaseSteps: nextSteps }, moved, deliveryTo) : {}
  };
}

/** El proyecto con el cambio aplicado y su registro en el historial (solo si la entrega cambió). */
export function applyShift(project: ProjectSummaryItem, shift: ScheduleShift, meta: {
  cause: ScheduleChangeCause; note?: string; dependencyId?: string; taskId?: string; byId?: string; byName?: string; nowIso: string;
}): ProjectSummaryItem {
  const { deliveryFrom, deliveryTo } = shift;
  const record: ProjectScheduleChange | null = deliveryFrom && deliveryFrom !== deliveryTo ? {
    id: `sch-${meta.nowIso}`,
    projectId: project.id,
    previousForecastEndDate: deliveryFrom,
    newForecastEndDate: deliveryTo,
    deltaBusinessDays: deliveryTo > deliveryFrom ? calculateBusinessDays(deliveryFrom, deliveryTo) : -calculateBusinessDays(deliveryTo, deliveryFrom),
    cause: meta.cause,
    dependencyId: meta.dependencyId || null,
    taskId: meta.taskId || null,
    confirmedByUserId: meta.byId || '',
    confirmedByName: meta.byName,
    note: meta.note,
    createdAt: meta.nowIso
  } : null;
  return { ...project, ...shift.patch, scheduleHistory: record ? [record, ...(project.scheduleHistory || [])] : project.scheduleHistory };
}

/** Las tareas con sus fechas nuevas. El día elegido a mano (§48) deja de aplicar. */
export const applyShiftToTasks = (tasks: TaskItem[], shift: ScheduleShift): TaskItem[] => tasks.map((t) => {
  const d = shift.taskDates[t.id];
  if (!d || (d.dueDate === day(t.dueDate) && d.scheduledDate === day(t.scheduledDate))) return t;
  return { ...t, date: d.scheduledDate, startDate: d.scheduledDate, scheduledDate: d.scheduledDate, dueDate: d.dueDate, dueText: `Deadline: ${d.dueDate}`, plannedDay: undefined };
});
