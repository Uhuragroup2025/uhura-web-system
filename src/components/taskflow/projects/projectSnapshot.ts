/**
 * Cómo va un proyecto hoy: horas, tareas y alertas, calculadas de sus tareas. Es la misma cuenta para la lista de
 * proyectos, el proyecto y la ficha del cliente (§27), para que no digan cosas distintas.
 */
import type { ProjectSummaryItem, TaskItem } from '../types';
import { isInternalProject, normalizeProjectType } from '../types';
import { projectAlerts } from '../health/projectAlerts';
import { projectCycles, taskCycleKey } from '../schedule/feeCycles';
import { todayLocalIso } from '../schedule/scheduleEngine';

interface SnapshotOptions {
  /** Mes que se mira en un fee: null = el mes en curso, 'all' = contrato completo. */
  cycleKey?: string | null;
  /** Horas de reuniones registradas: en un cliente salen de las vendidas (§60.4). */
  meetingHours?: (projectId: string, monthKey?: string) => number;
}

export const projectSnapshot = (prj: ProjectSummaryItem, tasks: TaskItem[], opts: SnapshotOptions = {}) => {
  const allProjectTasks = tasks.filter(
    (t) =>
      t.projectId === prj.id ||
      t.projectName?.toLowerCase() === prj.name.toLowerCase() ||
      t.board?.toLowerCase() === prj.name.toLowerCase()
  );

  // Fee mensual: ciclos vivos de la vigencia (con renovaciones) y vista filtrada por mes
  const isFeePrj = normalizeProjectType(prj.projectType) === 'fee_monthly';
  const cycles = projectCycles(prj, allProjectTasks, todayLocalIso(), opts.meetingHours && ((key) => opts.meetingHours!(prj.id, key)));
  const activeCycleKey = cycles.find((c) => c.status === 'active')?.monthKey || prj.currentMonthCycle || cycles[cycles.length - 1]?.monthKey || null;
  // Antes de «Iniciar proyecto» las tareas convertidas aún no tienen mes: se muestran todas (#18).
  const feeKickedOff = Boolean(prj.contractStartDate) && prj.isKickedOff !== false;
  // La tarjeta de un fee muestra el mes en curso contra la bolsa del mes (27 Nov 2026). Antes sumaba las
  // horas de todo el contrato contra la bolsa de un solo mes (98 h / 42 h, en rojo).
  const viewCycleKey = isFeePrj && feeKickedOff && cycles.length > 0
    ? (opts.cycleKey === 'all' ? null : (opts.cycleKey || activeCycleKey))
    : null;
  const viewCycle = cycles.find((c) => c.monthKey === viewCycleKey) || null;
  const projectTasks = viewCycleKey ? allProjectTasks.filter((t) => taskCycleKey(t, prj.contractStartDate) === viewCycleKey) : allProjectTasks;

  const tasksAssignedHours = projectTasks.reduce((acc, t) => acc + (t.budgetedHours || 0), 0);
  const projectSoldHours = prj.soldHours || prj.budgetedHours || 0;
  
  // Rollup from deliverables roleBudgets if defined
  const deliverablesQuoted = prj.deliverables?.reduce(
    (sum, d) => sum + (d.roleBudgets?.reduce((rSum, r) => rSum + (r.quotedHours || 0), 0) || 0),
    0
  ) || 0;

  // Proyecto manual (§37.14): las horas vendidas que escribió Comercial mandan, aunque el líder importe el alcance
  const baseBudgetedHours = prj.soldHoursFixed && projectSoldHours > 0
    ? projectSoldHours
    : deliverablesQuoted > 0
    ? deliverablesQuoted
    : (projectSoldHours > 0 ? projectSoldHours : tasksAssignedHours);
  // En un ciclo: bolsa del mes + horas trasladadas del mes anterior
  // Interno por meses sin horas estimadas: cuentan las de sus tareas del mes
  const cycleHours = viewCycle ? viewCycle.quotedHours + (viewCycle.rolloverHoursIn || 0) : 0;
  const effectiveBudgetedHours = viewCycle ? (cycleHours > 0 || !isInternalProject(prj) ? cycleHours : tasksAssignedHours) : baseBudgetedHours;

  const totalConsumedSeconds = projectTasks.reduce((acc, t) => acc + (t.consumedSeconds || 0), 0);
  const consumedHours = totalConsumedSeconds / 3600 + (opts.meetingHours?.(prj.id, viewCycleKey || undefined) || 0);
  const completedTasksCount = projectTasks.filter((t) => t.completed || t.status === 'Done').length;
  const inReviewCount = projectTasks.filter((t) => t.status === 'Review').length;
  const totalTasksCount = projectTasks.length;

  // Alertas (§57): «attention» es lo que ya pasó; «plan», lo que conviene ajustar y no cambia la salud
  const alerts = projectAlerts({ ...prj, consumedHours, budgetedHours: effectiveBudgetedHours, soldHours: effectiveBudgetedHours }, projectTasks, { allTasks: allProjectTasks });
  const healthStatus: ProjectSummaryItem['healthStatus'] = alerts.attention ? (alerts.attention.level === 'risk' ? 'rojo' : 'amarillo') : 'verde';

  return {
    ...prj,
    budgetedHours: effectiveBudgetedHours,
    tasksAssignedHours,
    consumedHours,
    completedTasksCount,
    inReviewCount,
    totalTasksCount,
    healthStatus,
    healthNote: alerts.attention?.text || 'Va bien',
    alerts,
    deliverables: prj.deliverables || [],
    coreTeam: prj.coreTeam || [],
    monthlyCycles: cycles,
    rolloverPolicy: prj.rolloverPolicy || 'none',
    tasks: projectTasks,
    allTasks: allProjectTasks,
    activeCycleKey,
    viewCycleKey
  };
};
