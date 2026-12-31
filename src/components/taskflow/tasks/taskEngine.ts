import {
  TaskItem,
  TaskStatus,
  CanonicalTaskStatus,
  ProjectDeliverable,
  DeliverableRoleBudget,
  TaskAssigneeAllocation
} from '../types';
import { todayLocalIso } from '../schedule/scheduleEngine';
import { isWithClient } from './clientWait';

/**
 * Normaliza cualquier estado de tarea al estándar canónico:
 * 'todo' | 'in_progress' | 'in_review' | 'completed'
 */
export function normalizeTaskStatus(status: TaskStatus): CanonicalTaskStatus {
  switch (status) {
    case 'To Do':
    case 'todo':
      return 'todo';
    case 'In Progress':
    case 'in_progress':
      return 'in_progress';
    case 'Review':
    case 'in_review':
      return 'in_review';
    case 'Done':
    case 'completed':
      return 'completed';
    default:
      return 'todo';
  }
}

/**
 * Retorna la etiqueta legible en español para un estado de tarea
 */
export function getTaskStatusLabel(status: TaskStatus): string {
  const canonical = normalizeTaskStatus(status);
  switch (canonical) {
    case 'todo':
      return 'Por hacer';
    case 'in_progress':
      return 'En proceso';
    case 'in_review':
      return 'En revisión';
    case 'completed':
      return 'Completada';
  }
}

/**
 * Retorna los estilos visuales para un estado canónico
 */
export function getTaskStatusBadgeClass(status: TaskStatus): string {
  const canonical = normalizeTaskStatus(status);
  switch (canonical) {
    case 'todo':
      return 'bg-[#f1f5f9] text-[#475569] border-[#e2e8f0]';
    case 'in_progress':
      return 'bg-[#fffbeb] text-[#b45309] border-[#fde68a]';
    case 'in_review':
      return 'bg-[#f5f3ff] text-[#501f92] border-[#ddd6fe]';
    case 'completed':
      return 'bg-[#ecfdf5] text-[#15803d] border-[#bbf7d0]';
  }
}

/**
 * Calcula el esfuerzo total estimado para una tarea:
 * Si cuenta con `assigneeAllocations`, es estrictamente la suma de sus horas.
 * Fallback a `estimatedHours` o `budgetedHours`.
 */
export function calculateTaskEstimatedHours(task: Partial<TaskItem>): number {
  if (task.assigneeAllocations && task.assigneeAllocations.length > 0) {
    const sum = task.assigneeAllocations.reduce((acc, a) => acc + (Number(a.estimatedHours) || 0), 0);
    return Math.round(sum * 100) / 100;
  }
  if (task.estimatedHours !== undefined && task.estimatedHours !== null) {
    return Number(task.estimatedHours) || 0;
  }
  return Number(task.budgetedHours) || 0;
}

/**
 * Retorna las horas consumidas reales de una tarea en formato decimal
 */
export function getTaskConsumedHours(task: TaskItem): number {
  if (task.timeLogs && task.timeLogs.length > 0) {
    const totalSeconds = task.timeLogs.reduce((sum, log) => sum + (log.durationSeconds || 0), 0);
    return Math.round((totalSeconds / 3600) * 100) / 100;
  }
  return Math.round(((task.consumedSeconds || 0) / 3600) * 100) / 100;
}

/**
 * Horas ya trabajadas por el equipo de la tarea, sin el tiempo de apoyo de otras personas (§43.2). La agenda y
 * Capacidad descuentan solo estas: si alguien revisa o ayuda una hora, al responsable no le queda menos trabajo.
 */
export function teamLoggedHours(task: Pick<TaskItem, 'consumedSeconds' | 'timeLogs'>): number {
  const support = (task.timeLogs || []).reduce((s, l) => s + (l.isAdHocSupport && !l.isDeleted ? l.durationSeconds || 0 : 0), 0);
  return Math.max(0, (task.consumedSeconds || 0) - support) / 3600;
}

type WorkFields = Pick<TaskItem, 'budgetedHours' | 'consumedSeconds' | 'timeLogs' | 'adjustment' | 'adjustmentReserveHours' | 'reworks'>;

/** Lo mínimo que queda para hacer la tarea al apartar horas de ajustes. */
export const MIN_MAKE_HOURS = 0.25;

/** Horas apartadas para ajustes (§64.1). Nunca son todas: siempre queda algo para hacerla. */
export const reserveHours = (task: Pick<TaskItem, 'budgetedHours' | 'adjustmentReserveHours'>): number =>
  Math.max(0, Math.min(task.adjustmentReserveHours || 0, (task.budgetedHours || 0) - MIN_MAKE_HOURS));

/** Horas para hacerla: las de la tarea menos las apartadas. */
export const makeHours = (task: Pick<TaskItem, 'budgetedHours' | 'adjustmentReserveHours'>): number => (task.budgetedHours || 0) - reserveHours(task);

/** Lo que ya gastaron los ajustes: lo trabajado desde la primera devolución (§65.2). */
const adjustmentSpent = (task: WorkFields): number => {
  const from = task.reworks?.find((r) => r.loggedBefore !== undefined)?.loggedBefore ?? task.adjustment?.loggedBefore;
  return from === undefined ? 0 : Math.max(0, teamLoggedHours(task) - from);
};

/** Lo que queda apartado para otro ajuste. Si hacerla costó más de lo previsto, eso también lo baja. */
export const reserveLeft = (task: WorkFields): number =>
  Math.max(0, Math.min(reserveHours(task) - adjustmentSpent(task), (task.budgetedHours || 0) - teamLoggedHours(task)));

/** Empieza un ajuste con sus horas. */
export const startAdjustment = (task: WorkFields, hours: number): Pick<TaskItem, 'adjustment'> => ({ adjustment: { hours, loggedBefore: teamLoggedHours(task) } });

/** Se volvió a entregar: el ajuste quedó hecho. */
export const closeAdjustment = (): Pick<TaskItem, 'adjustment'> => ({ adjustment: undefined });

/** Si cambian las horas de la tarea sin decir nada de lo apartado, se conserva la misma proporción. */
export const scaleReserve = (task: Pick<TaskItem, 'budgetedHours' | 'adjustmentReserveHours'>, newHours: number): number | undefined => {
  const kept = reserveHours(task);
  return kept > 0 && task.budgetedHours > 0 ? Math.round((kept * newHours / task.budgetedHours) * 4) / 4 || undefined : undefined;
};

/** Cambiar las horas de una tarea: lo repartido entre personas sube o baja igual. `reserve` = horas apartadas, si se cambian a la vez. */
export const withTaskHours = (task: TaskItem, hours: number, reserve?: number): Partial<TaskItem> => {
  const shares = task.assigneeAllocations;
  const sum = (shares || []).reduce((s, a) => s + (a.estimatedHours || 0), 0);
  return {
    budgetedHours: hours,
    ...(task.estimatedHours !== undefined ? { estimatedHours: hours } : {}),
    ...(shares?.length ? { assigneeAllocations: shares.map((a) => ({ ...a, estimatedHours: Math.round((sum > 0 ? (a.estimatedHours * hours) / sum : hours / shares.length) * 100) / 100 })) } : {}),
    adjustmentReserveHours: reserve === undefined ? scaleReserve(task, hours) : reserve || undefined
  };
};

/**
 * Lo que la agenda debe ubicar (§48.4): las horas para hacerla y las ya trabajadas, sin lo apartado para ajustes
 * (§64.1). Con un ajuste en curso son las del ajuste: la tarea ya se había entregado, así que ni lo que sobró ni lo
 * que se gastó antes cuenta.
 */
export function agendaWork(task: WorkFields): { hours: number; logged: number } {
  const logged = teamLoggedHours(task);
  return task.adjustment
    ? { hours: task.adjustment.hours, logged: Math.max(0, logged - task.adjustment.loggedBefore) }
    : { hours: makeHours(task), logged };
}

export interface RoleBudgetWarningResult {
  hasWarning: boolean;
  roleName: string;
  quotedHours: number;
  existingTasksHours: number;
  newTaskHours: number;
  totalProjectedHours: number;
  exceededHours: number;
  warningMessage?: string;
}

/**
 * Decisión 2: Evalúa si la suma de tareas planificadas supera las horas cotizadas del rol.
 * Emite una alerta visible clara, NUNCA bloquea la operación.
 */
export function checkRoleBudgetWarning(
  deliverable: ProjectDeliverable | undefined,
  roleId: string,
  newTaskEstimatedHours: number,
  existingTasks: TaskItem[],
  editingTaskId?: string
): RoleBudgetWarningResult {
  if (!deliverable || !roleId) {
    return {
      hasWarning: false,
      roleName: roleId || '',
      quotedHours: 0,
      existingTasksHours: 0,
      newTaskHours: newTaskEstimatedHours,
      totalProjectedHours: newTaskEstimatedHours,
      exceededHours: 0
    };
  }

  // Buscar horas cotizadas para ese rol en este entregable
  const roleBudget = deliverable.roleBudgets?.find(
    (rb) => rb.roleId === roleId || rb.roleName === roleId
  );
  const quotedHours = roleBudget ? roleBudget.quotedHours : 0;

  // Sumar horas de las otras tareas existentes en este entregable bajo el mismo rol
  const otherTasksSameRole = existingTasks.filter((t) => {
    if (editingTaskId && t.id === editingTaskId) return false;
    const sameDeliverable = t.deliverableId === deliverable.id;
    const sameRole = (t.budgetedRoleId === roleId) || (t.budgetedRole === roleId);
    return sameDeliverable && sameRole;
  });

  const existingTasksHours = otherTasksSameRole.reduce(
    (sum, t) => sum + calculateTaskEstimatedHours(t),
    0
  );

  const totalProjectedHours = existingTasksHours + newTaskEstimatedHours;
  const exceededHours = Math.max(0, totalProjectedHours - quotedHours);
  const hasWarning = quotedHours > 0 && exceededHours > 0;

  let warningMessage: string | undefined;
  if (hasWarning) {
    warningMessage = `Las tareas planificadas suman ${totalProjectedHours.toFixed(1)}h frente a ${quotedHours.toFixed(1)}h cotizadas (+${exceededHours.toFixed(1)}h).`;
  }

  return {
    hasWarning,
    roleName: roleBudget?.roleName || roleId,
    quotedHours,
    existingTasksHours,
    newTaskHours: newTaskEstimatedHours,
    totalProjectedHours,
    exceededHours,
    warningMessage
  };
}

export type TaskRiskLevel = 'normal' | 'attention' | 'critical';

export interface TaskRiskAnalysis {
  riskLevel: TaskRiskLevel;
  isBlocked: boolean;
  isOverdue: boolean;
  isOverconsumed: boolean;
  consumedHours: number;
  estimatedHours: number;
  burnRatio: number;
  message?: string;
  badgeClass: string;
}

/**
 * Función centralizada para evaluar la salud y riesgo de una tarea
 * sin duplicar lógica en componentes
 */
export function getTaskRiskAnalysis(task: TaskItem, referenceDate?: string): TaskRiskAnalysis {
  const isBlocked = !!(task.isBlocked || task.blockerInfo?.isBlocked);
  const consumedHours = getTaskConsumedHours(task);
  const estimatedHours = calculateTaskEstimatedHours(task);
  const canonicalStatus = normalizeTaskStatus(task.status);
  const isCompleted = canonicalStatus === 'completed';

  const today = referenceDate || todayLocalIso();
  const targetDate = task.targetDate || task.dueDate;
  const withClient = isWithClient(task); // espera al cliente: no vence (§70)
  const isOverdue = !isCompleted && !withClient && !!targetDate && targetDate < today;

  const burnRatio = estimatedHours > 0 ? consumedHours / estimatedHours : 0;
  const isOverconsumed = estimatedHours > 0 && consumedHours > estimatedHours;

  let riskLevel: TaskRiskLevel = 'normal';
  let message = 'En orden';
  let badgeClass = 'bg-[#ecfdf5] text-[#15803d] border-[#bbf7d0]';

  if (isBlocked) {
    riskLevel = 'critical';
    message = task.blockedReason ? `Bloqueada: ${task.blockedReason}` : 'Bloqueada por impedimento';
    badgeClass = 'bg-[#fef2f2] text-[#dc2626] border-[#fecaca]';
  } else if (isOverdue) {
    riskLevel = 'critical';
    message = `Vencida (${targetDate})`;
    badgeClass = 'bg-[#fef2f2] text-[#dc2626] border-[#fecaca]';
  } else if (burnRatio > 1.2 && !isCompleted) {
    riskLevel = 'critical';
    message = `Desvío grave (+${(consumedHours - estimatedHours).toFixed(1)}h sobre estimación)`;
    badgeClass = 'bg-[#fef2f2] text-[#dc2626] border-[#fecaca]';
  } else if (isOverconsumed && !isCompleted) {
    riskLevel = 'attention';
    message = `Sobreconsumo (+${(consumedHours - estimatedHours).toFixed(1)}h)`;
    badgeClass = 'bg-[#fffbeb] text-[#b45309] border-[#fde68a]';
  } else if (burnRatio >= 0.8 && canonicalStatus === 'in_progress') {
    // Alerta al 80 % de las horas cotizadas (Dirección, 30 Nov 2026), no solo cuando ya se pasaron
    riskLevel = 'attention';
    message = 'Ya usó el 80 % de las horas cotizadas';
    badgeClass = 'bg-[#fffbeb] text-[#b45309] border-[#fde68a]';
  } else if (targetDate === today && !isCompleted && !withClient) {
    riskLevel = 'attention';
    message = 'Vence hoy';
    badgeClass = 'bg-[#fffbeb] text-[#b45309] border-[#fde68a]';
  }

  return {
    riskLevel,
    isBlocked,
    isOverdue,
    isOverconsumed,
    consumedHours,
    estimatedHours,
    burnRatio,
    message,
    badgeClass
  };
}

/**
 * Estructura de eventos desacoplados para ECO
 */
export type TaskEventType =
  | 'TASK_CREATED'
  | 'TASK_STATUS_CHANGED'
  | 'TASK_BLOCKED'
  | 'TASK_UNBLOCKED'
  | 'TASK_REWORK_LOGGED'
  | 'TASK_OVERRUN_ALERT';

export interface TaskEvent {
  id: string;
  type: TaskEventType;
  taskId: string;
  projectId?: string;
  deliverableId?: string;
  budgetedRoleId?: string;
  timestamp: string;
  payload: Record<string, any>;
}

export function createTaskBuckyEvent(
  type: TaskEventType,
  task: TaskItem,
  payload: Record<string, any> = {}
): TaskEvent {
  return {
    id: `evt-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
    type,
    taskId: task.id,
    projectId: task.projectId,
    deliverableId: task.deliverableId,
    budgetedRoleId: task.budgetedRoleId || task.budgetedRole,
    timestamp: new Date().toISOString(),
    payload: {
      title: task.title,
      status: task.status,
      isBlocked: task.isBlocked,
      blockedReason: task.blockedReason,
      ...payload
    }
  };
}
