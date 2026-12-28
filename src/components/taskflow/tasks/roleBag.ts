/**
 * Bolsa de horas por rol del proyecto (15 Dic 2026, decidido por Pao).
 *
 * - La bolsa de cada rol es la suma de las horas aprobadas de ese rol en todos los entregables del
 *   proyecto (las que trae la cotización o pone Comercial al crear el proyecto). No se mide por
 *   entregable: así quien baja el alcance a tareas ve cuánto le queda del rol en todo el proyecto.
 * - Fee mensual: la bolsa por rol es POR MES. Cada ciclo se reinicia y solo cuentan las tareas de
 *   ese ciclo (cada mes se vuelven a crear las mismas actividades del alcance inicial).
 * - Es una guía, nunca un bloqueo: la tarea se crea aunque pase la bolsa. El exceso queda visible en
 *   la salud del proyecto; no se manda notificación.
 * - Niveles: «ok» (hay espacio), «near» (con la tarea llega al 90 % o más), «over» (la pasa) y
 *   «unquoted» (el rol no tiene horas aprobadas en el proyecto) y «no_bag» (el proyecto no tiene horas
 *   aprobadas por rol: no hay con qué comparar y no se marca nada en rojo).
 */
import type { DeliverableRoleBudget, ProjectDeliverable, ProjectSummaryItem, TaskItem } from '../types';
import { normalizeProjectType } from '../types';
import { calculateTaskEstimatedHours } from './taskEngine';
import { taskCycleKey, monthLabel } from '../schedule/feeCycles';

export type RoleBagLevel = 'ok' | 'near' | 'over' | 'unquoted' | 'no_bag';

/** Umbral del aviso ámbar: con la tarea se llega a este porcentaje de la bolsa. */
export const ROLE_BAG_NEAR_RATIO = 0.9;

const norm = (s?: string | null) =>
  (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

type BagProject = Pick<ProjectSummaryItem, 'projectType' | 'contractStartDate'> & {
  deliverables?: ProjectDeliverable[];
  roleBudgets?: DeliverableRoleBudget[];
};

export const isMonthlyBag = (project: BagProject) => normalizeProjectType(project.projectType) === 'fee_monthly';

export const taskRoleName = (t: Pick<TaskItem, 'budgetedRole' | 'budgetedRoleId'>) => t.budgetedRole || t.budgetedRoleId || '';

/**
 * Horas aprobadas por rol (clave normalizada). En fee, son horas por mes.
 * Si el proyecto trae su propia bolsa por rol (creado a mano con «Horas por rol», §37.12), esa manda;
 * si no, se suman los entregables.
 */
export function quotedHoursByRole(deliverables: ProjectDeliverable[] = [], projectBudgets?: DeliverableRoleBudget[]): Map<string, { roleName: string; hours: number }> {
  const out = new Map<string, { roleName: string; hours: number }>();
  const sources: { roleBudgets?: DeliverableRoleBudget[] }[] = projectBudgets && projectBudgets.length > 0 ? [{ roleBudgets: projectBudgets }] : deliverables;
  sources.forEach((d) =>
    (d.roleBudgets || []).forEach((rb) => {
      const name = rb.roleName || rb.roleId;
      const k = norm(name);
      if (!k) return;
      const row = out.get(k) || { roleName: name, hours: 0 };
      row.hours += Number(rb.quotedHours) || 0;
      out.set(k, row);
    })
  );
  return out;
}

/** Ciclo (fee) de una fecha. Para proyectos únicos devuelve ''. */
export function bagCycleKey(project: BagProject, isoDate?: string | null): string {
  if (!isMonthlyBag(project)) return '';
  const iso = (isoDate || new Date().toISOString()).slice(0, 10);
  return taskCycleKey({ date: iso, dueDate: iso, scheduledDate: undefined, cycleKey: undefined } as Pick<TaskItem, 'cycleKey' | 'scheduledDate' | 'dueDate' | 'date'>, project.contractStartDate);
}

/** Tareas que descuentan de la bolsa: todas en proyecto único; en fee, solo las del ciclo. */
export function tasksInBag(project: BagProject, tasks: TaskItem[], cycleKey: string): TaskItem[] {
  if (!isMonthlyBag(project) || !cycleKey) return tasks;
  return tasks.filter((t) => taskCycleKey(t, project.contractStartDate) === cycleKey);
}

export interface RoleBagStatus {
  roleName: string;
  quotedHours: number;     // bolsa del rol (en fee, del mes)
  plannedHours: number;    // horas de las demás tareas del rol
  newTaskHours: number;
  withTaskHours: number;   // planeadas + esta tarea
  remainingHours: number;  // lo que queda después de esta tarea (negativo = exceso)
  ratio: number;           // withTask / quoted (0 si no hay bolsa)
  level: RoleBagLevel;
  isMonthly: boolean;
  cycleLabel?: string;     // «Diciembre 2026» en fee
}

export function evaluateRoleBag(params: {
  project: BagProject;
  deliverables?: ProjectDeliverable[];
  tasks: TaskItem[];
  role: string;
  newTaskHours: number;
  editingTaskId?: string;
  taskDate?: string | null;
}): RoleBagStatus {
  const { project, tasks, role, editingTaskId } = params;
  const newTaskHours = Math.max(0, Number(params.newTaskHours) || 0);
  const bags = quotedHoursByRole(params.deliverables || project.deliverables, project.roleBudgets);
  const bag = bags.get(norm(role));
  const quotedHours = bag?.hours || 0;
  const cycleKey = bagCycleKey(project, params.taskDate);
  const plannedHours = tasksInBag(project, tasks, cycleKey)
    .filter((t) => t.id !== editingTaskId && norm(taskRoleName(t)) === norm(role))
    .reduce((s, t) => s + calculateTaskEstimatedHours(t), 0);
  const withTaskHours = plannedHours + newTaskHours;
  const ratio = quotedHours > 0 ? withTaskHours / quotedHours : 0;
  const level: RoleBagLevel =
    bags.size === 0 ? 'no_bag'
    : quotedHours <= 0 ? 'unquoted'
    : withTaskHours > quotedHours + 0.05 ? 'over'
    : ratio >= ROLE_BAG_NEAR_RATIO ? 'near'
    : 'ok';
  return {
    roleName: bag?.roleName || role,
    quotedHours,
    plannedHours,
    newTaskHours,
    withTaskHours,
    remainingHours: quotedHours - withTaskHours,
    ratio,
    level,
    isMonthly: isMonthlyBag(project),
    cycleLabel: cycleKey ? monthLabel(cycleKey) : undefined
  };
}

export interface RoleBagOverrun {
  roleName: string;
  quotedHours: number;
  plannedHours: number;
  exceededHours: number;
  unquoted: boolean;
}

/**
 * Roles que pasan su bolsa con las tareas creadas (en fee, las del ciclo actual) y roles con tareas
 * sin horas aprobadas. Alimenta la salud del proyecto.
 */
export function roleBagOverruns(project: BagProject, tasks: TaskItem[], todayIso?: string): RoleBagOverrun[] {
  const bags = quotedHoursByRole(project.deliverables, project.roleBudgets);
  if (bags.size === 0) return []; // sin horas por rol aprobadas no hay contra qué comparar
  const scoped = tasksInBag(project, tasks, bagCycleKey(project, todayIso));
  const planned = new Map<string, { roleName: string; hours: number }>();
  scoped.forEach((t) => {
    const name = taskRoleName(t);
    const k = norm(name);
    if (!k) return;
    const row = planned.get(k) || { roleName: name, hours: 0 };
    row.hours += calculateTaskEstimatedHours(t);
    planned.set(k, row);
  });
  const out: RoleBagOverrun[] = [];
  planned.forEach((p, k) => {
    const quoted = bags.get(k)?.hours || 0;
    const exceeded = p.hours - quoted;
    if (p.hours > 0 && exceeded > 0.05) {
      out.push({ roleName: bags.get(k)?.roleName || p.roleName, quotedHours: quoted, plannedHours: p.hours, exceededHours: exceeded, unquoted: quoted <= 0 });
    }
  });
  return out.sort((a, b) => b.exceededHours - a.exceededHours);
}

/** «1,5» → texto de horas en es-CO sin ceros de más. */
export const fmtHours = (h: number) => `${(Math.round(h * 10) / 10).toLocaleString('es-CO')} h`;

/** Fila de «Consolidado de Horas por Servicio» en la Matriz (§40.1). */
export interface ServiceHoursRow {
  name: string;
  tasksCount: number;
  completedCount: number;
  quotedHours: number;             // aprobadas del entregable; si no tiene, la suma de sus tareas
  plannedHours: number;            // suma de las horas de sus tareas
  toScheduleHours: number | null;  // aprobadas − planeadas; null si el entregable no tiene horas aprobadas
  executedHours: number;
}

const approvedHoursOf = (d: ProjectDeliverable) =>
  (d.roleBudgets || []).reduce((s, r) => s + (Number(r.quotedHours) || 0), 0) || Number(d.totalQuotedHours) || 0;

/**
 * Horas por entregable. Los entregables con horas aprobadas salen aunque no tengan tareas: ahí está
 * justo el espacio por agendar. En fee, `tasks` son las del mes que se está viendo.
 */
export function serviceHoursRows(deliverables: ProjectDeliverable[] = [], tasks: TaskItem[] = []): ServiceHoursRow[] {
  const groups = new Map<string, TaskItem[]>();
  tasks.forEach((t) => {
    const name = t.frente || 'General / Sin frente';
    groups.set(name, [...(groups.get(name) || []), t]);
  });
  const findDeliverable = (name: string, own: TaskItem[]) =>
    deliverables.find((d) => norm(d.name) === norm(name)) || deliverables.find((d) => own.some((t) => t.deliverableId === d.id));
  const seen = new Set<string>();
  const rows = Array.from(groups.entries()).map(([name, own]): ServiceHoursRow => {
    const d = findDeliverable(name, own);
    // Dos grupos del mismo entregable: las horas aprobadas cuentan una sola vez
    const approved = d && !seen.has(d.id) ? approvedHoursOf(d) : 0;
    if (d) seen.add(d.id);
    const plannedHours = own.reduce((s, t) => s + (t.budgetedHours || 0), 0);
    return {
      name,
      tasksCount: own.length,
      completedCount: own.filter((t) => t.completed || t.status === 'Done').length,
      quotedHours: approved > 0 ? approved : plannedHours,
      plannedHours,
      toScheduleHours: approved > 0 ? approved - plannedHours : null,
      executedHours: own.reduce((s, t) => s + (t.consumedSeconds || 0) / 3600, 0)
    };
  });
  deliverables.forEach((d) => {
    const approved = approvedHoursOf(d);
    if (seen.has(d.id) || approved <= 0) return;
    rows.push({ name: d.name, tasksCount: 0, completedCount: 0, quotedHours: approved, plannedHours: 0, toScheduleHours: approved, executedHours: 0 });
  });
  return rows;
}
