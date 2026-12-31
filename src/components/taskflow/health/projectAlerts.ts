/**
 * Alertas del proyecto en dos momentos (§57, 29 Dic 2026).
 *
 * - AJUSTES DEL PLAN: el plan no cuadra (un rol pasa sus horas, tareas sin responsable). No ha pasado nada
 *   malo todavía. En gris, solo para quien puede editar el proyecto, y nunca cambian su salud.
 * - ATENCIÓN: ya pasó algo (una fecha, un bloqueo, más horas de las previstas). Es lo único que pone un
 *   proyecto en «Atención» o «Riesgo».
 */
import type { ProjectSummaryItem, TaskItem } from '../types';
import { isInternalProject, normalizeProjectType } from '../types';
import { teamLoggedHours } from '../tasks/taskEngine';
import { fmtHours, roleBagOverruns } from '../tasks/roleBag';
import { todayLocalIso } from '../schedule/scheduleEngine';
import { isClientLate } from '../tasks/clientWait';
import { isUnassigned } from '../schedule/moveTask';
import { calculateBusinessDays, evaluateProjectHealth } from './projectHealthEngine';

export interface ProjectAlerts {
  /** ¿Ya hay trabajo? Horas cargadas o alguna tarea empezada, entregada o terminada. */
  started: boolean;
  /** Lo que ya pasó, en una frase. null = va bien. */
  attention: { level: 'attention' | 'risk'; text: string; /** Qué lo causa: decide a dónde lleva la alerta. */ kind: 'hours' | 'delivery' | 'moved' | 'inputs' | 'tasks' } | null;
  /** Lo que conviene ajustar en el plan. */
  plan: string[];
}

const isOpen = (t: TaskItem) => !t.completed && !t.isArchived && t.status !== 'Done' && (t.status as string) !== 'completed';
const NOT_STARTED = ['to do', 'todo', 'pending', 'backlog', 'por hacer', ''];
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const hasWorkStarted = (project: Pick<ProjectSummaryItem, 'consumedHours'>, tasks: TaskItem[]): boolean =>
  (project.consumedHours || 0) > 0 || tasks.some((t) => t.completed || teamLoggedHours(t) > 0 || !NOT_STARTED.includes(String(t.status || '').replace('_', ' ').toLowerCase()));

/** Ajustes del plan. En un fee, los roles se miden con las horas del mes. */
export function planNotes(project: ProjectSummaryItem, tasks: TaskItem[], todayIso?: string): string[] {
  // Un fee que aún no empieza se mide con su primer mes, no con el de hoy
  const today = todayIso || todayLocalIso();
  const start = (project.contractStartDate || '').slice(0, 10);
  const notes = roleBagOverruns(project, tasks, start > today ? start : today).map((o) =>
    o.unquoted
      ? `${o.roleName}: ${fmtHours(o.plannedHours)} en tareas y ninguna vendida`
      : `${o.roleName}: ${fmtHours(o.plannedHours)} en tareas y ${fmtHours(o.quotedHours)} vendidas`
  );
  const noOwner = tasks.filter((t) => isOpen(t) && isUnassigned(t) && !(t.collaborators || []).length).length;
  if (noOwner > 0) notes.push(`${plural(noOwner, 'tarea', 'tareas')} sin responsable`);
  return notes;
}

/** Siempre con nombre: «El cliente debe «Credenciales de Shopify»». */
const owedText = (project: ProjectSummaryItem, today: string): string => {
  const names = (project.dependencies || []).filter((d) => d.blocking && d.status === 'pending' && d.expectedDate && d.expectedDate.slice(0, 10) < today).map((d) => `«${d.title}»`);
  return `El cliente debe ${names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}` : names[0]}`;
};

/** `tasks`: las del mes que se ve en un fee; `allTasks`: todas las del proyecto. */
export function projectAlerts(project: ProjectSummaryItem, tasks: TaskItem[], opts: { todayIso?: string; allTasks?: TaskItem[] } = {}): ProjectAlerts {
  const closed = Boolean(project.closure) || ['cerrado', 'completado', 'completed', 'archivado', 'cancelled'].includes(String(project.status || '').toLowerCase());
  if (closed) return { started: true, attention: null, plan: [] };

  const plan = planNotes(project, opts.allTasks || tasks, opts.todayIso);
  const started = hasWorkStarted(project, tasks);
  const { status, vectors, triggeredGuardrail: rule } = evaluateProjectHealth({ project, customTasks: tasks, currentDateStr: opts.todayIso });
  const { burn, schedule, dependencies: dep, friction } = vectors;

  // Las horas vendidas mandan primero: 100 % y 80 % (Dirección, 30 Nov 2026). Un interno no vende horas: no avisa por ellas
  const sells = !isInternalProject(project);
  const allDone = tasks.length > 0 && !tasks.some(isOpen);
  const used = burn.totalBudget > 0 ? burn.consumedHours / burn.totalBudget : 0;
  const over = burn.consumedHours - burn.totalBudget;
  if (sells && used > 1) return { started, plan, attention: { level: 'risk', text: `Pasó las horas vendidas por ${fmtHours(over)}`, kind: 'hours' } };

  // La entrega ya pasó y queda trabajo: se dice siempre, salvo que haya algo en riesgo
  const today = opts.todayIso || todayLocalIso();
  const delivery = (project.forecastEndDate || project.endDate || '').slice(0, 10);
  const isFixed = normalizeProjectType(project.projectType) === 'fixed_project';
  if (status !== 'risk' && isFixed && delivery && delivery < today && tasks.some(isOpen)) {
    return { started, plan, attention: { level: 'attention', text: `La entrega pasó hace ${plural(calculateBusinessDays(delivery, today), 'día hábil', 'días hábiles')}`, kind: 'delivery' } };
  }

  if (status !== 'healthy') {
    const text =
      rule === 'G-R3' || rule === 'G-A3' ? owedText(project, today)
      : rule === 'G-R2' || rule === 'G-R6' || rule === 'G-A2' ? `La entrega se movió ${plural(schedule.deltaDays, 'día hábil', 'días hábiles')}`
      : sells && (rule === 'G-R1' || rule === 'G-A1') ? 'Las tareas están tomando más de lo estimado'
      : rule === 'G-A8' ? 'El cliente cambió el alcance'
      : rule === 'G-A7' ? `${plural(friction.additionalIterationsCount, 'ronda', 'rondas')} del cliente por fuera de las incluidas`
      : rule === 'G-A4' && friction.rAct >= 2 ? `${friction.rAct} tareas en ajustes`
      : friction.tOverdue > 0 ? plural(friction.tOverdue, 'tarea vencida', 'tareas vencidas')
      : '';
    if (text) return { started, plan, attention: { level: status, text, kind: rule === 'G-R3' || rule === 'G-A3' ? 'inputs' : rule === 'G-R2' || rule === 'G-R6' || rule === 'G-A2' ? 'moved' : 'tasks' } };
  }
  // El cliente se pasó de la fecha en que debía responder (§70)
  const owes = tasks.find((t) => !t.isArchived && isClientLate(t, today));
  if (owes) return { started, plan, attention: { level: 'attention', text: `El cliente debe la respuesta de «${owes.title}»`, kind: 'tasks' } };
  if (sells && !allDone && used >= 0.8) return { started, plan, attention: { level: 'attention', text: `Usó el ${Math.round(used * 100)} % de las horas vendidas`, kind: 'hours' } };
  return { started, plan, attention: null };
}

export const planTitle = (a: Pick<ProjectAlerts, 'started'>) => (a.started ? 'Por ajustar en el plan' : 'Por ajustar antes de empezar');
