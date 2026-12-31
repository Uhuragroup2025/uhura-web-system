/**
 * «Preparar febrero» (§56.6, 29 Dic 2026). Vale para los fees y para los proyectos internos que van por meses.
 *
 * Quien lidera elige qué tareas del mes anterior se hacen otra vez, con sus fechas, horas y persona.
 * Reemplaza dos cosas: «Iniciar proyecto» en un fee (el primer mes también se prepara) y la copia automática
 * del primer mes, que repetía todo sin dejar elegir.
 *
 *  - La lista sale del último mes con tareas. Vienen marcadas las que se repiten; las sueltas, sin marcar.
 *  - Lo que no se elige un mes sigue disponible después en «De meses anteriores»: nada se pierde.
 *  - Una tarea creada así queda como «se repite»: el mes siguiente ya viene marcada.
 *  - No se copian el tiempo, los comentarios, los entregables ni las aprobaciones.
 *  - Los compromisos de reunión y los ajustes no se ofrecen: son de una sola vez.
 *  - Si nadie prepara el mes, el primer día ECO crea las que vienen marcadas (`autoPrepareMonth`).
 */
import type { ProjectDeliverable, ProjectMonthlyCycle, ProjectSummaryItem, TaskItem, UserItem } from '../types';
import { isBusinessDay, type HolidayCountry } from '../health/projectHealthEngine';
import { calculateTaskEstimatedHours, scaleReserve } from '../tasks/taskEngine';
import { projectCycles, taskCycleKey } from './feeCycles';
import { toBusinessDay } from './scheduleEngine';

/** Tarea del alcance que aún no se ha puesto en ningún mes. */
export const NO_MONTH = 'sin-mes';
/** «Preparar febrero» se ofrece desde estos días antes de que empiece el mes. */
export const PREPARE_NOTICE_DAYS = 15;

export type MonthRef = Pick<ProjectMonthlyCycle, 'monthKey' | 'monthLabel' | 'startDate' | 'endDate' | 'status'>;

export interface MonthRow {
  id: string;
  /** Una tarea, o varias iguales con una persona cada una (proyecto interno, `participantGroupId`). */
  taskIds: string[];
  title: string;
  deliverableId?: string;
  deliverableName: string;
  /** Vacío = falta elegir a la persona. */
  personId: string;
  /** Tarea de varias personas: se conservan todas y aquí solo se nombran. */
  peopleLabel?: string;
  /** Quien la hacía ya no está en el equipo: hay que elegir a otra persona. */
  personLeft?: string;
  /** Tarea de varias personas: quienes ya no están en el equipo y quedan por fuera. */
  leftOut?: string[];
  hours: number;
  /** «Todo el mes» (§37.13): sin fechas propias. */
  wholeMonth: boolean;
  /** Primer mes: conserva las fechas que ya tenía (§72.1). */
  keepsDates?: boolean;
  start: string;
  due: string;
  selected: boolean;
  /** Mes del que sale; vacío si todavía no estaba en ningún mes. */
  fromKey: string;
  /** No salió del mes que se está copiando, sino de uno más viejo. */
  older: boolean;
  /** Quedó sin terminar en un mes que ya cerró: sigue abierta allá, esta es otra. */
  unfinished: boolean;
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const isoDay = (v?: string | null) => (v && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : '');
const clean = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const monthIndex = (key: string) => { const [y, m] = key.split('-').map(Number); return y * 12 + (m - 1); };

/** «febrero». Si el contrato empieza pasado el día 10, sus fechas («23 Nov – 22 Dic»): ahí un solo mes confundiría. */
export const monthName = (c: Pick<MonthRef, 'monthKey' | 'monthLabel' | 'startDate'>): string =>
  !c.startDate || Number(c.startDate.slice(8, 10)) <= 10 ? MONTHS[Number(c.monthKey.slice(5, 7)) - 1] : c.monthLabel;

/** «Weekly enero 2027» → «Weekly febrero 2027». Solo cambia el nombre del mes que se está copiando. */
export function renameMonth(text: string, fromKey: string, toKey: string): string {
  const [fromYear, toYear] = [fromKey.slice(0, 4), toKey.slice(0, 4)];
  const from = MONTHS[Number(fromKey.slice(5, 7)) - 1];
  const to = MONTHS[Number(toKey.slice(5, 7)) - 1];
  if (!from || !to) return text;
  return text.replace(new RegExp(`(?<!\\p{L})${from}(?!\\p{L})((?:\\s+(?:de\\s+)?)${fromYear})?`, 'giu'), (hit, year?: string) => {
    const name = hit[0] === hit[0].toUpperCase() ? to[0].toUpperCase() + to.slice(1) : to;
    return name + (year ? year.replace(fromYear, toYear) : '');
  });
}

/** «Enero 2027» no se muestra al ver febrero: ese mes tiene el suyo. Sin mes y año en el nombre, siempre se ve. */
export function isOtherMonthName(name: string, viewKey: string): boolean {
  const key = monthInName(name);
  return Boolean(key) && key !== viewKey;
}
/** «Capacitaciones · Enero 2027» → «2027-01». */
function monthInName(name: string): string {
  const m = clean(name).match(new RegExp(`(?:^|[^a-z])(${MONTHS.join('|')}) (?:de )?(\\d{4})(?!\\d)`));
  return m ? `${m[2]}-${String(MONTHS.indexOf(m[1]) + 1).padStart(2, '0')}` : '';
}

type MonthlyProject = Pick<ProjectSummaryItem, 'projectType' | 'contractStartDate' | 'isKickedOff' | 'deliverables' | 'preparedMonths'>;
/** ¿El proyecto ya va por meses? */
export const runsByMonth = (p: MonthlyProject) => p.projectType === 'fee_monthly' && Boolean(p.contractStartDate) && p.isKickedOff !== false;

/**
 * Entregables que se ven y se pueden elegir en un mes: los que tienen tareas ese mes y los que se crearon para ese mes.
 * Al preparar el mes, solo quedan los elegidos: ECO no trae otros por su cuenta (Pao, 29 Dic 2026).
 */
export function deliverablesInMonth(p: MonthlyProject, monthKey: string | null | undefined, projectTasks: TaskItem[]): ProjectDeliverable[] {
  const all = p.deliverables || [];
  if (!monthKey || !runsByMonth(p)) return all;
  const inUse = new Set(projectTasks.filter((t) => !t.isArchived && taskCycleKey(t, p.contractStartDate) === monthKey).map((t) => t.deliverableId));
  const chosen = p.preparedMonths?.includes(monthKey);
  return all.filter((d) => {
    if (inUse.has(d.id)) return true;
    const own = d.monthKey || monthInName(d.name);
    return own ? own === monthKey : !chosen;
  });
}

/** Si el equipo lleva un entregable por mes («Enero 2027»), el nombre que le toca a otro mes. */
export function monthDeliverableName(deliverables: Pick<ProjectDeliverable, 'name'>[], monthKey: string): string {
  const last = deliverables.map((d) => ({ name: d.name, key: monthInName(d.name) })).filter((d) => d.key).sort((a, b) => a.key.localeCompare(b.key)).pop();
  return last ? renameMonth(last.name, last.key, monthKey) : '';
}

const firstWorkDay = (c: MonthRef, cal?: HolidayCountry) => toBusinessDay(c.startDate!, cal);
const lastWorkDay = (c: MonthRef, cal?: HolidayCountry) => {
  const d = new Date(`${c.endDate}T00:00:00Z`);
  while (!isBusinessDay(d, cal)) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

/**
 * Mismo día en el mes nuevo. En fin de semana o festivo, el siguiente día hábil; nunca se sale del mes.
 * Lo que era el último día hábil sigue siéndolo.
 */
export function sameDayIn(iso: string, from: MonthRef, to: MonthRef, cal?: HolidayCountry): string {
  if (iso >= lastWorkDay(from, cal)) return lastWorkDay(to, cal);
  const [y, m, d] = iso.split('-').map(Number);
  const idx = y * 12 + (m - 1) + monthIndex(to.monthKey) - monthIndex(from.monthKey);
  const [ty, tm] = [Math.floor(idx / 12), idx % 12];
  const lastDay = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  const moved = toBusinessDay(`${ty}-${String(tm + 1).padStart(2, '0')}-${String(Math.min(d, lastDay)).padStart(2, '0')}`, cal);
  return moved < firstWorkDay(to, cal) ? firstWorkDay(to, cal) : moved > lastWorkDay(to, cal) ? lastWorkDay(to, cal) : moved;
}

/** Los compromisos de reunión y los ajustes son de una sola vez: no se copian ni cuentan para saber si algo se repite. */
const canRepeat = (t: TaskItem) => !t.isArchived && !t.meetingId && !t.isRework;
const tasksIn = (tasks: TaskItem[], key: string, contractStart?: string | null) => tasks.some((t) => !t.isArchived && taskCycleKey(t, contractStart) === key);

/**
 * Un mes está listo si ya cerró o si alguien lo preparó. Tener una tarea suelta no lo deja listo: las que se repiten
 * se perderían. El primer mes con tareas sí cuenta, porque antes no hay nada que repetir.
 */
export function isPrepared(c: MonthRef, tasks: TaskItem[], prepared: string[] = [], contractStart?: string | null, firstKey = ''): boolean {
  if (c.status === 'closed' || prepared.includes(c.monthKey)) return true;
  if (c.status !== 'active' || !tasksIn(tasks, c.monthKey, contractStart)) return false;
  return !tasks.some((t) => { const k = taskCycleKey(t, contractStart); return canRepeat(t) && k && k >= firstKey && k < c.monthKey; });
}

/** El mes que toca preparar: el primero sin preparar, si ya empezó o empieza pronto. */
export function monthToPrepare(cycles: MonthRef[], tasks: TaskItem[], prepared: string[] | undefined, contractStart: string | null | undefined, todayIso: string): MonthRef | null {
  const due = cycles.filter((c) =>
    c.startDate && !isPrepared(c, tasks, prepared, contractStart, cycles[0].monthKey) &&
    (Date.parse(c.startDate) - Date.parse(todayIso)) / 86400000 <= PREPARE_NOTICE_DAYS);
  // Si el mes en curso ya tiene tareas y toca el siguiente, va primero el siguiente
  return due.find((c) => !(c.status === 'active' && tasksIn(tasks, c.monthKey, contractStart))) || due[0] || null;
}

type Person = Pick<UserItem, 'id' | 'name' | 'initials' | 'avatarBg' | 'jobTitle' | 'status'>;
type Named = { id?: string; name?: string } | null | undefined;

/** La persona, por id o, si la tarea solo guarda el nombre, por nombre. */
const findPerson = (users: Person[], p: Named) => users.find((u) => (p?.id ? u.id === p.id : Boolean(p?.name) && clean(u.name) === clean(p!.name!)));
const hasLeft = (users: Person[], p: Named) => findPerson(users, p)?.status === 'Inactive';

export function buildMonthRows(p: {
  tasks: TaskItem[];
  cycles: MonthRef[];
  target: MonthRef;
  deliverables?: Pick<ProjectDeliverable, 'id' | 'name'>[];
  users: Person[];
  contractStart?: string | null;
  todayIso: string;
  /** Meses que ya se prepararon con la lista (`preparedMonths`). */
  prepared?: string[];
  /** Primer mes: fechas que propone el cronograma según la agenda de cada persona. */
  suggested?: Record<string, { scheduledDate: string; dueDate: string }>;
  /** Primer mes: fechas que ya puso quien lidera. Se conservan (§72.1). */
  dated?: Record<string, { scheduledDate: string; dueDate: string }>;
  /** Festivos del proyecto (§72.2). */
  calendar?: HolidayCountry;
}): { base: MonthRef | null; rows: MonthRow[]; already: { count: number; hours: number } } {
  const { target, cycles, contractStart } = p;
  const cycleOf = new Map(cycles.map((c) => [c.monthKey, c]));
  const keyOf = (t: TaskItem) => { const k = taskCycleKey(t, contractStart); return cycleOf.has(k) ? k : ''; };
  const own = p.tasks.filter((t) => !t.isArchived);
  const inTarget = own.filter((t) => keyOf(t) === target.monthKey);
  const offered = own.filter(canRepeat);
  const past = offered.filter((t) => { const k = keyOf(t); return k && k < target.monthKey; });
  const base = [...cycles].reverse().find((c) => past.some((t) => keyOf(t) === c.monthKey)) || null;
  const firstKey = cycles[0]?.monthKey;
  const delName = (t: TaskItem) => p.deliverables?.find((d) => d.id === t.deliverableId)?.name || t.frente || 'Sin entregable';
  /** Misma tarea en otro mes: mismo entregable y mismo nombre, sin contar el nombre del mes. */
  const sameness = (t: TaskItem) => {
    const k = keyOf(t);
    const n = (s: string) => clean(k ? renameMonth(s, k, target.monthKey) : s);
    return `${n(delName(t))}|${n(t.title)}`;
  };
  const personOf = (t: TaskItem) => findPerson(p.users, t.assignee)?.id || clean(t.assignee?.name || '');
  // Lo que ya está en el mes nuevo se descuenta de a una: primero la de la misma persona y, si no, cualquiera igual.
  // En una tarea de varias personas, cada quien tiene la suya
  const takenNames = new Set(inTarget.map(sameness));
  const alreadyThere = (list: TaskItem[]): Set<string> => {
    const left = inTarget.map((t) => ({ same: sameness(t), person: personOf(t) }));
    const out = new Set<string>();
    [true, false].forEach((samePerson) => list.forEach((t) => {
      if (out.has(t.id) || (!samePerson && t.participantGroupId)) return;
      const i = left.findIndex((x) => x.same === sameness(t) && (!samePerson || x.person === personOf(t)));
      if (i >= 0) { left.splice(i, 1); out.add(t.id); }
    }));
    return out;
  };

  const toRow = (all: TaskItem[], from: MonthRef | null, older: boolean): MonthRow => {
    // Quien ya no está en el equipo no recibe la suya. Si no queda nadie, se elige quién la hace
    const staying = all.filter((x) => !hasLeft(p.users, x.assignee));
    const group = staying.length ? staying : all.slice(0, 1);
    const t = group[0];
    const others = (t.collaborators || []).filter((c) => !hasLeft(p.users, c)).length;
    const person = findPerson(p.users, t.assignee);
    const active = person && person.status !== 'Inactive' ? person : undefined;
    const gone = [...(staying.length ? all.filter((x) => !staying.includes(x)).map((x) => x.assignee) : []), ...(t.collaborators || []).filter((c) => hasLeft(p.users, c))]
      .map((x) => findPerson(p.users, x)!.name);
    const wholeMonth = Boolean(t.spreadEvenly);
    const start = isoDay(t.scheduledDate) || isoDay(t.startDate) || isoDay(t.date);
    const due = isoDay(t.dueDate) || start;
    const plan = p.suggested?.[t.id];
    const [first, last] = [firstWorkDay(target, p.calendar), lastWorkDay(target, p.calendar)];
    // Primer mes: manda la fecha que ya tenía. Si la tarea sigue en otros meses, queda solo la parte de este
    const set = from ? undefined : p.dated?.[t.id];
    const kept = set && set.dueDate >= target.startDate! && set.scheduledDate <= target.endDate!
      ? { scheduledDate: set.scheduledDate < target.startDate! ? first : set.scheduledDate, dueDate: set.dueDate > target.endDate! ? last : set.dueDate } : undefined;
    const dates = kept || plan;
    let newStart = wholeMonth || (!from && !dates) ? first : from ? sameDayIn(start || first, from, target, p.calendar) : dates!.scheduledDate;
    let newDue = wholeMonth || (!from && !dates) ? last : from ? sameDayIn(due || last, from, target, p.calendar) : dates!.dueDate;
    // El mes ya va andando: nada nace vencido
    const today = toBusinessDay(p.todayIso, p.calendar);
    if (!kept && today <= last) { if (newStart < today) newStart = today; }
    if (newDue < newStart) newDue = newStart;
    const repeated = t.repeatsMonthly ?? ((keyOf(t) === firstKey && !p.prepared?.includes(firstKey)) || past.some((x) => keyOf(x) < keyOf(t) && sameness(x) === sameness(t)));
    return {
      id: t.id,
      taskIds: group.map((x) => x.id),
      title: from ? renameMonth(t.title, from.monthKey, target.monthKey) : t.title,
      deliverableId: t.deliverableId,
      deliverableName: from ? renameMonth(delName(t), from.monthKey, target.monthKey) : delName(t),
      personId: active?.id || '',
      peopleLabel: group.length > 1 ? `${group.length} personas` : others > 0 && active ? `${(t.assignee?.name || '').split(' ')[0]} y ${others} más` : undefined,
      personLeft: person && !active ? person.name : undefined,
      leftOut: gone.length ? gone : undefined,
      hours: calculateTaskEstimatedHours(t),
      wholeMonth,
      keepsDates: Boolean(kept) && !wholeMonth,
      start: newStart,
      due: newDue,
      selected: from ? repeated && !older : true,
      fromKey: from?.monthKey || '',
      older,
      unfinished: from?.status === 'closed' && !older && !(t.completed || t.status === 'Done')
    };
  };

  const rows: MonthRow[] = [];
  const add = (list: TaskItem[], from: MonthRef | null, older: boolean) => {
    const groups = new Map<string, TaskItem[]>();
    const there = older ? new Set<string>() : alreadyThere(list);
    list.filter((t) => !there.has(t.id)).forEach((t) => { const k = t.participantGroupId || t.id; groups.set(k, [...(groups.get(k) || []), t]); });
    [...groups.values()].forEach((g) => {
      // De meses viejos, cada tarea sale una sola vez (la más reciente). En el mes que se copia salen todas.
      if (older && (takenNames.has(sameness(g[0])) || seen.has(sameness(g[0])))) return;
      seen.add(sameness(g[0]));
      rows.push(toRow(g, from, older));
    });
  };
  const seen = new Set<string>();
  // Las que nunca han estado en un mes (alcance por repartir) solo vienen marcadas en el primer mes
  const unplaced = offered.filter((t) => !keyOf(t) && !(t.completed || t.status === 'Done'));
  if (base) {
    add(past.filter((t) => keyOf(t) === base.monthKey), base, false);
    [...cycles].reverse().filter((c) => c.monthKey < base.monthKey).forEach((c) => add(past.filter((t) => keyOf(t) === c.monthKey), c, true));
    add(unplaced, null, true);
    rows.forEach((r) => { if (r.older) r.selected = false; });
  } else {
    add(unplaced, null, false);
  }
  // Primero los entregables que se repiten; los que solo eran de ese mes, al final
  const repeats = new Set(rows.filter((r) => r.selected).map((r) => r.deliverableName));
  rows.sort((a, b) => Number(a.older) - Number(b.older) || Number(repeats.has(b.deliverableName)) - Number(repeats.has(a.deliverableName)));
  return { base, rows, already: { count: inTarget.length, hours: inTarget.reduce((s, t) => s + calculateTaskEstimatedHours(t), 0) } };
}

/** Horas de una fila: en una tarea de varias personas con una tarea cada una, las horas son por persona. */
export const rowHours = (r: MonthRow) => r.hours * r.taskIds.length;
/** Lo que ECO crea solo si nadie prepara el mes. */
export const autoRows = (rows: MonthRow[]) => rows.filter((r) => r.selected);

/** Qué falta para crear, o vacío. Una tarea sin persona se puede crear: queda «Sin responsable». */
export function monthPlanProblem(rows: MonthRow[], target: MonthRef): string {
  const chosen = rows.filter((r) => r.selected);
  if (chosen.length === 0) return 'Elige al menos una tarea.';
  const noHours = chosen.find((r) => !(r.hours > 0));
  if (noHours) return `Falta poner las horas de «${noHours.title}».`;
  const badDates = chosen.find((r) => !r.wholeMonth && (!r.start || !r.due || r.due < r.start));
  if (badDates) return `Revisa las fechas de «${badDates.title}»: la entrega va después del inicio.`;
  const outside = chosen.find((r) => !r.wholeMonth && (r.start < target.startDate! || r.due > target.endDate!));
  if (outside) return `Las fechas de «${outside.title}» se salen de ${monthName(target)}.`;
  return '';
}

/** Crea las tareas elegidas. Las que no estaban en ningún mes se ponen en este; las demás son copias nuevas. */
export function createMonth(p: {
  rows: MonthRow[];
  tasks: TaskItem[];
  target: MonthRef;
  users: Person[];
  projectId: string;
  deliverables: ProjectDeliverable[];
  createdBy?: { id: string; name: string };
  nowIso?: string;
  calendar?: HolidayCountry;
}): { created: TaskItem[]; placed: TaskItem[]; deliverables: ProjectDeliverable[] } {
  const { target } = p;
  const now = p.nowIso || new Date().toISOString();
  const byId = new Map(p.tasks.map((t) => [t.id, t]));
  const chosen = p.rows.filter((r) => r.selected);
  const newId = new Map<string, string>();
  chosen.forEach((r) => r.taskIds.forEach((id) => newId.set(id, r.fromKey ? `${id.split('@')[0]}@${target.monthKey}-${newId.size}` : id)));

  // Entregable con el mes en el nombre («Enero 2027»): el mes nuevo tiene el suyo
  const deliverables = [...p.deliverables];
  const deliverableFor = (r: MonthRow): string | undefined => {
    const current = p.deliverables.find((d) => d.id === r.deliverableId);
    if (!current || clean(current.name) === clean(r.deliverableName)) return r.deliverableId;
    const same = deliverables.find((d) => clean(d.name) === clean(r.deliverableName));
    if (same) return same.id;
    const made: ProjectDeliverable = {
      ...current, id: `${current.id.split('@')[0]}@${target.monthKey}`, name: r.deliverableName, monthKey: target.monthKey, order: deliverables.length + 1,
      status: 'pending', progressPercentage: 0, totalExecutedHours: 0, startDate: target.startDate, dueDate: target.endDate
    };
    deliverables.push(made);
    return made.id;
  };

  const created: TaskItem[] = [];
  const placed: TaskItem[] = [];
  chosen.forEach((r) => {
    const deliverableId = deliverableFor(r);
    const start = r.wholeMonth ? firstWorkDay(target, p.calendar) : r.start;
    const due = r.wholeMonth ? lastWorkDay(target, p.calendar) : r.due;
    r.taskIds.forEach((id) => {
      const t = byId.get(id);
      if (!t) return;
      const before = calculateTaskEstimatedHours(t);
      const scale = before > 0 ? r.hours / before : 1;
      // Quienes la hacen con alguien más, sin los que ya no están en el equipo
      const team = (t.collaborators || []).filter((c) => !hasLeft(p.users, c));
      const idOf = (x: Named) => findPerson(p.users, x)?.id || x?.id || '';
      let who: Partial<TaskItem>;
      if (r.peopleLabel) {
        const shares = t.assigneeAllocations?.filter((a) => !hasLeft(p.users, { id: a.userId, name: a.userName }));
        // Lo que tenía quien se fue se reparte entre los demás: la tarea conserva sus horas
        const sum = shares?.reduce((n, a) => n + a.estimatedHours, 0) || 0;
        who = {
          collaborators: t.collaborators && team,
          assigneeIds: t.assigneeIds?.filter((id) => !hasLeft(p.users, { id })),
          assigneeAllocations: shares?.length ? shares.map((a) => ({ ...a, estimatedHours: Number((sum > 0 ? (a.estimatedHours * r.hours) / sum : a.estimatedHours * scale).toFixed(2)) })) : undefined
        };
      } else {
        const person = p.users.find((u) => u.id === r.personId);
        const rest = team.filter((c) => !person || idOf(c) !== person.id);
        who = {
          // Sin persona elegida queda «Sin asignar», también si la tarea solo guardaba el nombre
          assignee: person && person.id === t.assignee?.id
            ? t.assignee
            : person
              ? { id: person.id, name: person.name, initials: person.initials, avatarBg: person.avatarBg, role: person.jobTitle }
              : { name: 'Sin asignar', initials: '--', avatarBg: 'bg-[#94a3b8]' },
          collaborators: t.collaborators && rest,
          assigneeIds: [person?.id, ...rest.map(idOf)].filter((x): x is string => Boolean(x)),
          assigneeAllocations: undefined
        };
      }
      const planned: Partial<TaskItem> = {
        ...who,
        id: newId.get(id)!,
        title: r.title,
        cycleKey: target.monthKey,
        repeatsMonthly: true,
        budgetedHours: r.hours,
        adjustmentReserveHours: scaleReserve(t, r.hours),
        ...(t.estimatedHours !== undefined ? { estimatedHours: r.hours } : {}),
        spreadEvenly: r.wholeMonth || undefined,
        date: start, startDate: start, scheduledDate: start, dueDate: due,
        baselineStartDate: start, baselineDueDate: due,
        dueStatus: 'normal', dueText: `Fecha límite: ${due}`
      };
      if (!r.fromKey) { placed.push({ ...t, ...planned }); return; }
      const deps = (t.dependsOnTaskIds || (t.dependencyTaskId ? [t.dependencyTaskId] : [])).map((d) => newId.get(d)).filter(Boolean) as string[];
      created.push({
        ...t,
        ...planned,
        deliverableId,
        ...(deliverableId !== t.deliverableId ? { frente: r.deliverableName, fase: r.deliverableName, department: r.deliverableName } : {}),
        createdAt: now, createdByUserId: p.createdBy?.id, createdByName: p.createdBy?.name,
        participantGroupId: t.participantGroupId ? `${t.participantGroupId.split('@')[0]}@${target.monthKey}` : undefined,
        dependsOnTaskIds: deps.length ? deps : undefined, dependencyTaskId: deps[0],
        dependencyTaskTitle: deps[0] ? t.dependencyTaskTitle : undefined,
        targetDate: null,
        // Nace limpia: nada del mes anterior
        status: 'To Do', completed: false, completedAt: undefined, progressPercent: undefined,
        consumedSeconds: 0, executionSeconds: 0, managementSeconds: 0, timeLogs: [], messages: [], reworks: [], deliverables: [],
        acceptanceCriteria: t.acceptanceCriteria?.map((c) => ({ ...c, completed: false })),
        approvedBy: undefined, approvedAt: undefined, clientReview: undefined, activityLog: undefined, planChange: undefined, plannedDay: undefined, adjustment: undefined,
        isBlocked: false, blockedReason: null, blockedAt: null, blockerInfo: undefined,
        isRecalibrated: undefined, recalibrationDays: undefined, recalibrationReason: undefined, originalDueDate: undefined,
        externalCorId: undefined
      } as TaskItem);
    });
  });
  return { created, placed, deliverables };
}


/**
 * Si nadie preparó el mes, el primer día ECO crea las que vienen marcadas (§56.6): ningún mes pierde lo que se repite.
 * Devuelve null si el mes ya está listo o si no hay nada que se repita.
 */
export function autoPrepareMonth(p: { project: ProjectSummaryItem; tasks: TaskItem[]; users: Person[]; todayIso: string; nowIso?: string }): { monthKey: string; created: TaskItem[]; placed: TaskItem[]; deliverables: ProjectDeliverable[] } | null {
  const { project, tasks, users, todayIso } = p;
  if (!runsByMonth(project)) return null;
  const cycles = projectCycles(project, tasks, todayIso);
  const target = cycles.find((c) => c.status === 'active');
  if (!target || isPrepared(target, tasks, project.preparedMonths, project.contractStartDate, cycles[0].monthKey)) return null;
  const { rows } = buildMonthRows({ tasks, cycles, target, deliverables: project.deliverables, users, contractStart: project.contractStartDate, prepared: project.preparedMonths, todayIso, calendar: project.holidayCalendar });
  const auto = autoRows(rows);
  if (auto.length === 0) return null;
  return { monthKey: target.monthKey, ...createMonth({ rows: auto, tasks, target, users, projectId: project.id, deliverables: project.deliverables || [], createdBy: { id: 'eco', name: 'ECO' }, calendar: project.holidayCalendar, nowIso: p.nowIso }) };
}
