/**
 * Capacidad del equipo y sugerencias de colaborador (19 Nov 2026).
 *
 * POR QUÉ
 *   El alcance se cotiza por ROL, no por persona. Entre la cotización y la ejecución la persona
 *   propuesta puede llenarse con otros proyectos, salir a vacaciones o recibir más tareas. ECO mira la
 *   agenda real y, cuando alguien está lleno, propone a otra persona del mismo rol (o de un rol afín)
 *   con espacio. SIEMPRE ES UNA SUGERENCIA: el líder puede elegir a cualquier otra persona a mano.
 *
 * DÓNDE SE USA (una sola regla para todo ECO)
 *   1. Al «Iniciar proyecto»: el motor ubica cada tarea en el primer día con espacio
 *      (`placeByCapacity`) y reporta las que no caben, con «Asignar a…».
 *   2. Proyecto en curso: tarjeta «Carga del equipo» en el Resumen (`suggestLoadRebalance`).
 *   3. Al asignar o cambiar el colaborador de una tarea (nueva tarea y detalle de la tarea):
 *      `checkAssignment` avisa si la persona ya pasa el 80 % de su jornada en esos días y ofrece
 *      alternativas; se puede asignar igual.
 *   4. Alcance de New Business: `withUpcomingUtilization` da la ocupación real de las próximas
 *      4 semanas para proponer, entre varias personas del mismo rol, a la que tiene más espacio.
 *
 * REGLAS (en orden)
 *   1. Jornada: la del perfil (40 h / 5 = 8 h); se planea hasta el 80 % (6,4 h, `PLANNING_RATIO`). Sin fines de semana ni festivos de Colombia.
 *      Las ausencias (vacaciones, incapacidades, permisos de Google Calendar) restan sus horas del
 *      día (`impactHoursPerDay`); un día de vacaciones completo deja 0 h.
 *   2. Carga del día de una persona = horas de TODAS sus tareas abiertas, en todos los proyectos,
 *      ubicadas con su agenda (`personalAgenda.ts`, 27 Nov 2026): lo más prioritario primero y cada
 *      tarea en los primeros días con espacio entre su inicio y su entrega. La entrega es el límite.
 *   3. Día ocupado: la carga ya es ≥ 80 % de la capacidad del día (el 20 % restante es para
 *      chats, correos y reuniones). Asignarle algo más ese día genera el aviso (`checkAssignment`).
 *   4. Tarea en sobrecarga (tarjeta del proyecto): en los días que ocupa desde hoy, la persona pasa
 *      el 100 % de su capacidad en más de 0,5 h en total. Las tareas de días pasados no cuentan.
 *   5. Solo se propone mover tareas SIN EMPEZAR (por hacer y sin horas registradas). Una tarea en
 *      curso suma a la carga, pero no se propone cambiarla de manos a mitad de camino.
 *   6. Candidatos sugeridos: personas activas cuyo rol oficial o profesional es el rol cotizado
 *      («mismo rol») o un rol afín (`AFFINE_ROLE_GROUPS`, hoy Digital Designer ↔ Front-End Dev).
 *      Para elegir a mano se listan todos; los de otro rol quedan marcados «otro rol».
 *   7. Espacio del candidato = Σ (capacidad del día − su carga del día) en la ventana de la tarea
 *      (desde hoy o su día de trabajo, lo que sea más tarde, hasta la fecha límite). Para sugerirlo
 *      debe ser ≥ horas de la tarea.
 *   8. Orden: mismo rol, luego rol afín, luego otro rol; dentro de cada grupo, más espacio primero
 *      (empate: orden alfabético).
 *   9. Al sugerirle una tarea a alguien, esas horas se le reservan antes de evaluar la siguiente:
 *      «Aplicar todas» nunca lo deja por encima de su jornada.
 *  10. Si nadie cumple, casi siempre el problema son las fechas y no la persona (12 h en un solo día hábil no
 *      le caben a nadie): se propone la primera entrega en que le cabe a quien ya la tiene (`fitsBy`, §54.1).
 *  11. Elegir a alguien a mano es una decisión: la alerta de esa tarea se cierra, aunque no le quepa, y se dice
 *      cuánto le cabe. Vuelve si cambian la persona, las horas o la entrega (`loadKey`).
 *
 * BACKEND (Indunova): mismo cálculo en `GET /api/projects/:id/load-suggestions` y
 * `GET /api/capacity/check?userId&start&due&hours&role` (para el aviso al asignar). Reasignar es un
 * PATCH de la tarea (cambia el colaborador; horas cotizadas y rol de la tarea no cambian). «Ignorar»
 * se guarda por tarea y líder, y la sugerencia vuelve si cambian las fechas o la carga.
 */
import { inReview } from './dayBlocks';
import type { TaskItem, TeamAbsenceEvent, TimeLog, UserItem } from '../types';
import { agendaWork, teamLoggedHours } from '../tasks/taskEngine';
import { allocateTaskHours, businessDaysInRange, DEFAULT_DAILY_CAPACITY, PLANNING_RATIO, todayLocalIso } from './scheduleEngine';
import { hasAffineRole, isEligibleTeamMember, matchesQuotedRole } from '../newbusiness/teamCandidates';
import { makeUserResolver } from '../projects/teamFromTasks';
import { planPersonAgenda, type AgendaResult, type AgendaTask } from './personalAgenda';
import { earliestStartAfterDependencies } from '../tasks/taskDependencies';
import { logIsoDate } from '../time/dayStreak';

export const OVERLOAD_TOLERANCE_HOURS = 0.5;
export const BUSY_DAY_RATIO = PLANNING_RATIO; // regla global de planeación (80 %)

type Fit = 'own' | 'affine' | 'cover';

export interface CandidateOption {
  user: UserItem;
  fit: Fit;
  /** Horas libres en la ventana. */
  freeHours: number;
  /** Día más cargado de la ventana, en % de su capacidad (999 = ausente). */
  peakPct: number;
}

export interface LoadSuggestion {
  taskId: string;
  taskTitle: string;
  role: string;
  hours: number;
  from: string;
  overHours: number;
  peakPct: number;
  fromAbsent: boolean;
  windowStart: string;
  windowEnd: string;
  to?: { user: UserItem; freeHours: number; fit: 'own' | 'affine' };
  /** Primera entrega en que le cabe a quien ya la tiene, sin atrasarle otra tarea. */
  fitsBy?: string;
  /** Todas las personas para elegir a mano (orden de la regla 8). */
  options: CandidateOption[];
}

const isOpen = (t: TaskItem) => !t.completed && t.status !== 'Done' && t.status !== 'completed';
const notStarted = (t: TaskItem) => isOpen(t) && teamLoggedHours(t) === 0 && t.status !== 'In Progress' && t.status !== 'in_progress' && t.status !== 'Review' && t.status !== 'in_review';
const iso = (v?: string | null) => (v || '').slice(0, 10);
const isIso = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

type Named = { id?: string; name?: string } | null | undefined;

/**
 * Lo que le toca a una persona en una tarea y lo que ya trabajó en ella. Una sola regla para Mi Día, Capacidad y
 * los avisos al asignar (§49). Si la hacen varias: las horas repartidas o, sin reparto, partes iguales; y a cada
 * una se le descuenta solo su propio tiempo.
 */
export function personWork(t: TaskItem, keyOf: (p: Named) => string, key: string): { hours: number; logged: number } | null {
  const shares = new Map<string, number>();
  const work = agendaWork(t);
  if (!t.adjustment && t.assigneeAllocations?.length) {
    t.assigneeAllocations.forEach((a) => { const k = keyOf({ id: a.userId, name: a.userName }); if (k) shares.set(k, (shares.get(k) || 0) + (a.estimatedHours || 0)); });
  } else {
    const owners = new Set([t.assignee, ...(t.collaborators || []), ...(t.assigneeIds || []).map((id) => ({ id }))].map(keyOf).filter(Boolean));
    owners.forEach((k) => shares.set(k, work.hours / owners.size));
  }
  const hours = shares.get(key);
  if (hours === undefined) return null;
  if (shares.size === 1) return { hours, logged: work.logged };
  const logs = (t.timeLogs || []).filter((l) => !l.isDeleted && !l.isAdHocSupport);
  const own = logs.filter((l) => keyOf({ id: l.userId, name: l.userName }) === key).reduce((s, l) => s + (l.durationSeconds || 0) / 3600, 0);
  return { hours, logged: t.adjustment || logs.length === 0 ? work.logged / shares.size : own };
}

/** Quién es, por id o por nombre. «-» es «sin responsable». */
export const makeKeyOf = (users: Pick<UserItem, 'id' | 'name'>[]) => {
  const resolveId = makeUserResolver(users as UserItem[]);
  const ids = new Set(users.map((u) => u.id));
  return (p: Named): string => (p?.id && ids.has(p.id) ? p.id : p?.name && p.name !== '-' ? resolveId(p.name) || p.name : '');
};

/** Reglas 1 y 2: capacidad y carga por persona y día. */
export function buildLoadContext(params: { allTasks: TaskItem[]; users: UserItem[]; absences?: TeamAbsenceEvent[]; timeLogs?: TimeLog[]; dailyCapacity?: number; excludeTaskIds?: Set<string> }) {
  const cap = params.dailyCapacity || DEFAULT_DAILY_CAPACITY;
  const today = todayLocalIso();
  const personKey = makeKeyOf(params.users);
  const keyOf = (name?: string) => personKey({ name });
  // La jornada sale del perfil (§34.18)
  const weekly = new Map(params.users.map((u) => [u.id, u.capacityHours]));
  const dayOf = (key: string) => (weekly.get(key) ? weekly.get(key)! / 5 : cap);
  const absenceHours = new Map<string, Map<string, number>>();
  (params.absences || []).filter((a) => a.status !== 'cancelled').forEach((a) => {
    const perDay = absenceHours.get(a.userId) || new Map<string, number>();
    businessDaysInRange(a.startDate, a.endDate).forEach((d) => perDay.set(d, Math.min(dayOf(a.userId), (perDay.get(d) || 0) + (a.allDay ? dayOf(a.userId) : a.impactHoursPerDay || dayOf(a.userId)))));
    absenceHours.set(a.userId, perDay);
  });
  const capacityOfBase = (key: string, d: string) => Math.max(0, dayOf(key) - (absenceHours.get(key)?.get(d) || 0));
  // Lo que cada persona ya trabajó hoy ocupa su día, sea en sus tareas o de apoyo (regla 9 de la agenda)
  const workedToday = new Map<string, number>();
  const seenLogs = new Set<string>();
  [...(params.timeLogs || []), ...params.allTasks.flatMap((t) => t.timeLogs || [])].forEach((l) => {
    if (seenLogs.has(l.id) || l.isDeleted || logIsoDate(l) !== today) return;
    seenLogs.add(l.id);
    const key = personKey({ id: l.userId, name: l.userName });
    if (key) workedToday.set(key, (workedToday.get(key) || 0) + (l.durationSeconds || 0) / 3600);
  });
  const workedOf = (key: string) => workedToday.get(key) || 0;
  // Regla 2: agenda de cada persona (prioridad, luego entrega), no cada tarea por su cuenta
  const tasksByKey = new Map<string, AgendaTask[]>();
  const taskById = new Map<string, TaskItem>();
  params.allTasks.forEach((t) => {
    if (!isOpen(t) || t.isArchived || inReview(t) || params.excludeTaskIds?.has(t.id)) return;
    // «Se habilita cuando termine…»: no se agenda antes de que terminen las que espera
    const start = earliestStartAfterDependencies(t, params.allTasks) || iso(t.scheduledDate) || iso(t.dueDate);
    if (!isIso(start)) return;
    // Todas las personas de la tarea, no solo la primera
    const people = new Set([t.assignee, ...(t.collaborators || []), ...(t.assigneeIds || []).map((id) => ({ id })), ...(t.assigneeAllocations || []).map((a) => ({ id: a.userId, name: a.userName }))].map(personKey).filter(Boolean));
    people.forEach((key) => {
      const work = personWork(t, personKey, key);
      if (!work) return;
      taskById.set(t.id, t);
      const list = tasksByKey.get(key) || [];
      list.push({ id: t.id, hours: work.hours, loggedHours: work.logged, plannedDay: t.plannedDay, start, due: iso(t.dueDate) || start, priority: String(t.priority || ''), spread: Boolean(t.spreadEvenly) });
      tasksByKey.set(key, list);
    });
  });
  const agendas = new Map<string, AgendaResult>();
  tasksByKey.forEach((list, key) => agendas.set(key, planPersonAgenda(list, { capacityOf: (d) => capacityOfBase(key, d), todayIso: today, workedToday: workedOf(key) })));
  const load = new Map<string, Map<string, number>>();
  agendas.forEach((a, key) => load.set(key, a.byDay));
  const reserved = new Map<string, Map<string, number>>();
  const capacityOf = capacityOfBase;
  const used = (key: string, d: string) => (load.get(key)?.get(d) || 0) + (reserved.get(key)?.get(d) || 0) + (d === today ? workedOf(key) : 0);
  const isAbsent = (key: string, d: string) => (absenceHours.get(key)?.get(d) || 0) > 0;
  const reserve = (key: string, days: string[], hours: number) => {
    const perDay = reserved.get(key) || new Map<string, number>();
    let remaining = hours;
    days.forEach((d) => {
      if (remaining <= 0) return;
      const take = Math.min(remaining, Math.max(0, capacityOf(key, d) * PLANNING_RATIO - used(key, d)));
      if (take > 0) perDay.set(d, (perDay.get(d) || 0) + take);
      remaining -= take;
    });
    reserved.set(key, perDay);
  };
  const agendaOf = (key: string): AgendaResult => agendas.get(key) || { byTask: new Map(), byDay: new Map(), pending: new Map(), pendingByTask: new Map(), spentToday: workedOf(key), late: [] };
  const tasksOf = (key: string): AgendaTask[] => tasksByKey.get(key) || [];
  return { cap, keyOf, workedOf, capacityOf, used, isAbsent, reserve, agendaOf, tasksOf, taskById, agendas };
}
export type LoadContext = ReturnType<typeof buildLoadContext>;

const pct = (ctx: LoadContext, key: string, d: string) => (ctx.capacityOf(key, d) > 0 ? Math.round((ctx.used(key, d) / ctx.capacityOf(key, d)) * 100) : 999);

/** Reglas 6–8: todas las personas activas para una ventana, en orden de sugerencia. */
export function rankCandidates(ctx: LoadContext, params: { users: UserItem[]; role: string; windowStart: string; windowEnd: string; excludeKey?: string }): CandidateOption[] {
  const window = businessDaysInRange(params.windowStart, params.windowEnd >= params.windowStart ? params.windowEnd : params.windowStart);
  const order: Record<Fit, number> = { own: 0, affine: 1, cover: 2 };
  return params.users
    .filter(isEligibleTeamMember)
    .filter((u) => u.id !== params.excludeKey)
    .map((u) => {
      const fit: Fit = params.role && matchesQuotedRole(u, params.role) ? 'own' : params.role && hasAffineRole(u, params.role) ? 'affine' : 'cover';
      // Libre = lo que se puede planear (hasta el 80 % de su jornada), igual que la agenda
      // Redondeado por día, igual que Capacidad
      const free = window.reduce((acc, d) => acc + Number(Math.max(0, ctx.capacityOf(u.id, d) * PLANNING_RATIO - ctx.used(u.id, d)).toFixed(1)), 0);
      const peakPct = window.length ? Math.max(...window.map((d) => pct(ctx, u.id, d))) : 0;
      return { user: u, fit, freeHours: Number(free.toFixed(1)), peakPct };
    })
    .sort((a, b) => order[a.fit] - order[b.fit] || b.freeHours - a.freeHours || a.user.name.localeCompare(b.user.name));
}

export interface AssignmentCheck {
  busyDays: { date: string; pct: number }[];
  peakPctWithTask: number;
  absent: boolean;
  /** ¿Cabe antes de su entrega, con la agenda de la persona y su prioridad? */
  fits: boolean;
  /** Horas que no alcanzan antes de la entrega. */
  missingHours: number;
  /** Tareas de la persona que, con esta, ya no alcanzan antes de su entrega. */
  displaced: { id: string; title: string; due: string }[];
  alternatives: CandidateOption[];
}

/**
 * Regla 3 (27 Nov 2026, con la agenda): al asignar, ¿le cabe a la persona antes de la entrega?
 * Se agenda la tarea nueva junto con las suyas, por prioridad. Avisa si no cabe, si está ausente o si,
 * por ser más prioritaria, deja a otra tarea suya sin alcanzar su entrega. Sugiere personas del rol con espacio.
 */
export function checkAssignment(ctx: LoadContext, params: { users: UserItem[]; personName: string; role: string; start: string; due: string; hours: number; priority?: string; todayIso?: string; spread?: boolean }): AssignmentCheck | null {
  const key = ctx.keyOf(params.personName);
  const today = params.todayIso || todayLocalIso();
  const start = isIso(params.start) ? (params.start > today ? params.start : today) : today;
  const due = isIso(params.due) && params.due >= start ? params.due : start;
  if (!key || !(params.hours > 0)) return null;
  const window = businessDaysInRange(start, due);
  const base = ctx.agendaOf(key);
  // La nueva va al final entre las de igual prioridad y entrega: solo pasa delante si es más prioritaria
  const withNew = planPersonAgenda(
    [...ctx.tasksOf(key), { id: '~nueva', hours: params.hours, start, due, priority: params.priority, spread: params.spread }],
    { capacityOf: (d) => ctx.capacityOf(key, d), todayIso: today, workedToday: ctx.workedOf(key) }
  );
  const newLate = withNew.late.find((l) => l.id === '~nueva');
  const baseLate = new Set(base.late.map((l) => l.id));
  const displaced = withNew.late
    .filter((l) => l.id !== '~nueva' && !baseLate.has(l.id))
    .map((l) => ({ id: l.id, title: ctx.taskById.get(l.id)?.title || 'Otra tarea', due: l.due }));
  const busyDays = window
    .map((d) => ({ date: d, pct: pct(ctx, key, d) }))
    .filter((x) => x.pct >= BUSY_DAY_RATIO * 100);
  const peakPctWithTask = window.length
    ? Math.max(...window.map((d) => (ctx.capacityOf(key, d) > 0 ? Math.round((((withNew.byDay.get(d) || 0) + (d === today ? withNew.spentToday : 0)) / ctx.capacityOf(key, d)) * 100) : 999)))
    : 0;
  const absent = window.every((d) => ctx.isAbsent(key, d));
  const fits = !newLate;
  const result = { busyDays, peakPctWithTask, absent, fits, missingHours: newLate?.missingHours || 0, displaced };
  if (fits && displaced.length === 0 && !absent) return { ...result, alternatives: [] };
  const alternatives = rankCandidates(ctx, { users: params.users, role: params.role, windowStart: start, windowEnd: due, excludeKey: key })
    .filter((c) => c.fit !== 'cover' && c.freeHours >= params.hours)
    .slice(0, 3);
  return { ...result, alternatives };
}

/** Decidida o ignorada: vale mientras no cambien la persona, las horas ni la entrega. */
export const loadKey = (taskId: string, person: string, hours: number, due: string) => [taskId, person, hours, due].join('|');

/** Primera entrega, después de la actual, en que la tarea le cabe a la persona sin atrasarle otra. */
function firstDueThatFits(ctx: LoadContext, key: string, taskId: string, due: string, today: string): string | undefined {
  const mine = ctx.tasksOf(key);
  if (mine.find((t) => t.id === taskId)?.spread) return undefined; // «Todo el mes»: su entrega es el fin del mes
  const lateNow = new Set(ctx.agendaOf(key).late.map((l) => l.id));
  const from = due > today ? due : today;
  const limit = new Date(Date.parse(`${from}T00:00:00Z`) + 60 * 86400000).toISOString().slice(0, 10);
  return businessDaysInRange(from, limit).filter((d) => d > due).find((d) => {
    const plan = planPersonAgenda(mine.map((t) => (t.id === taskId ? { ...t, due: d } : t)), { capacityOf: (x) => ctx.capacityOf(key, x), todayIso: today, workedToday: ctx.workedOf(key) });
    return !plan.late.some((l) => l.id === taskId || !lateNow.has(l.id));
  });
}

/** Reglas 4–10: tarjeta «Carga del equipo» de un proyecto en curso. */
export function suggestLoadRebalance(params: {
  projectTasks: TaskItem[];
  allTasks: TaskItem[];
  users: UserItem[];
  absences?: TeamAbsenceEvent[];
  todayIso?: string;
  dailyCapacity?: number;
}): LoadSuggestion[] {
  const today = params.todayIso || todayLocalIso();
  const ctx = buildLoadContext({ allTasks: params.allTasks, users: params.users, absences: params.absences, dailyCapacity: params.dailyCapacity });
  const out: LoadSuggestion[] = [];

  [...params.projectTasks]
    .filter(notStarted)
    .sort((a, b) => iso(a.scheduledDate).localeCompare(iso(b.scheduledDate)) || a.id.localeCompare(b.id))
    .forEach((t) => {
      const name = t.assignee?.name;
      const key = ctx.keyOf(name);
      const start = iso(t.scheduledDate);
      const hours = t.budgetedHours || 0;
      if (!key || name === '-' || !isIso(start) || hours <= 0) return;
      const due = iso(t.dueDate) || start;
      // Días en que la agenda de la persona ubica ESTA tarea (con las demás y el reparto parejo, §37.5 y §37.13)
      const agendaDays = ctx.agendaOf(key).byTask.get(t.id);
      const days = Array.from((agendaDays && agendaDays.size > 0 ? agendaDays : allocateTaskHours(hours, start, due, ctx.cap * PLANNING_RATIO)).keys()).filter((d) => d >= today);
      if (days.length === 0) return;
      const overHours = days.reduce((acc, d) => acc + Math.max(0, ctx.used(key, d) - ctx.capacityOf(key, d)), 0);
      if (overHours <= OVERLOAD_TOLERANCE_HOURS) return;
      const peakPct = Math.max(...days.map((d) => pct(ctx, key, d)));
      const fromAbsent = days.some((d) => ctx.isAbsent(key, d));

      const role = t.budgetedRole || t.assignee?.role || '';
      const windowStart = start > today ? start : today;
      const windowEnd = due >= windowStart ? due : windowStart;
      const options = rankCandidates(ctx, { users: params.users, role, windowStart, windowEnd, excludeKey: key });
      const best = options.find((o) => o.fit !== 'cover' && o.freeHours >= hours);
      if (best) ctx.reserve(best.user.id, businessDaysInRange(windowStart, windowEnd), hours);
      out.push({
        taskId: t.id,
        taskTitle: t.title,
        role,
        hours,
        from: params.users.find((u) => u.id === key)?.name || name || '',
        overHours: Number(overHours.toFixed(1)),
        peakPct,
        fromAbsent,
        windowStart,
        windowEnd,
        fitsBy: best ? undefined : firstDueThatFits(ctx, key, t.id, due, today),
        to: best ? { user: best.user, freeHours: best.freeHours, fit: best.fit as 'own' | 'affine' } : undefined,
        options
      });
    });
  return out;
}

/**
 * Ocupación real próxima de cada persona (para sugerir colaboradores en el Alcance de New Business).
 * `utilizedPercent` = (horas de sus tareas abiertas que caen en las próximas `weeks` semanas + horas
 * de ausencias en ese periodo) / (8 h × días hábiles del periodo). Reemplaza el % fijo del perfil:
 * entre dos personas del mismo rol, el Alcance propone a la que tiene más espacio de verdad.
 */
export function withUpcomingUtilization(
  users: UserItem[],
  tasks: TaskItem[],
  absences: TeamAbsenceEvent[] = [],
  todayIso = todayLocalIso(),
  weeks = 4,
  dailyCapacity = DEFAULT_DAILY_CAPACITY
): UserItem[] {
  const end = new Date(todayIso);
  end.setUTCDate(end.getUTCDate() + weeks * 7 - 1);
  const endIso = end.toISOString().slice(0, 10);
  const days = businessDaysInRange(todayIso, endIso);
  if (days.length === 0) return users;
  const inRange = (d: string) => d >= todayIso && d <= endIso;
  const resolveId = makeUserResolver(users);
  const hours = new Map<string, number>();
  tasks.forEach((t) => {
    if (!isOpen(t) || t.isArchived || inReview(t)) return; // entregada: ya no ocupa (§47.4)
    const id = resolveId(t.assignee?.name) || t.assignee?.id;
    const start = iso(t.scheduledDate);
    if (!id || !isIso(start)) return;
    allocateTaskHours(t.budgetedHours || 0, start, iso(t.dueDate) || start, dailyCapacity * PLANNING_RATIO).forEach((h, d) => {
      if (inRange(d)) hours.set(id, (hours.get(id) || 0) + h);
    });
  });
  absences.filter((a) => a.status !== 'cancelled').forEach((a) => {
    businessDaysInRange(a.startDate, a.endDate).filter(inRange).forEach(() => {
      hours.set(a.userId, (hours.get(a.userId) || 0) + (a.allDay ? dailyCapacity : a.impactHoursPerDay || 0));
    });
  });
  const capacity = days.length * dailyCapacity;
  return users.map((u) => ({ ...u, utilizedPercent: Math.round(((hours.get(u.id) || 0) / capacity) * 100) }));
}

/**
 * Persona sugerida al elegir el rol de una tarea (27 Nov 2026): la del rol con más horas libres
 * en las fechas de la tarea (en todos sus proyectos y descontando ausencias). Si nadie del rol
 * existe, una de rol afín. `null` si no hay a quién sugerir.
 */
export function bestPersonForRole(params: {
  role: string;
  start?: string;
  due?: string;
  allTasks: TaskItem[];
  users: UserItem[];
  absences?: TeamAbsenceEvent[];
  excludeTaskId?: string;
}): UserItem | null {
  if (!params.role) return null;
  const today = todayLocalIso();
  const start = isIso(params.start || '') ? params.start!.slice(0, 10) : today;
  const due = isIso(params.due || '') && params.due!.slice(0, 10) >= start ? params.due!.slice(0, 10) : start;
  const ctx = buildLoadContext({
    allTasks: params.allTasks,
    users: params.users,
    absences: params.absences,
    excludeTaskIds: params.excludeTaskId ? new Set([params.excludeTaskId]) : undefined
  });
  const ranked = rankCandidates(ctx, { users: params.users, role: params.role, windowStart: start, windowEnd: due });
  return (ranked.find((c) => c.fit === 'own') || ranked.find((c) => c.fit === 'affine'))?.user || null;
}
