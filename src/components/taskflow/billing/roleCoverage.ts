/**
 * Matriz rol cotizado vs. rol ejecutado (§35 · pedido de Ana, 4 Dic 2026).
 *
 * Cada mes, cuántas horas registraron los LÍDERES en tareas de otro rol (un rol que no es el suyo ni afín:
 * `roleFit === 'cover'`) y lo que costaron. Se agrupa por el ÁREA DEL ROL COTIZADO de la tarea, que es donde
 * falta gente. Si un área pasa de 20 h al mes dos meses seguidos, se revisa si se contrata o se apoya con
 * externos.
 *
 * Módulo puro: quien llama inyecta quién es líder, el «encaje» de rol y el costo por hora.
 */
import type { TaskItem, TimeLogItem, UserItem } from '../types';

export const ROLE_COVERAGE_THRESHOLD_HOURS = 20;
export const ROLE_COVERAGE_CONSECUTIVE_MONTHS = 2;

export interface RoleCoverageCell {
  month: string;          // YYYY-MM
  area: string;           // área del rol cotizado (producto, creativo, growth u «otra»)
  hours: number;
  cost: number;           // COP; solo de las horas con salario registrado
  hoursWithoutCost: number;
  roles: Record<string, number>; // rol cotizado → horas
}

export interface RoleCoverageDeps {
  isLeader: (user: UserItem) => boolean;
  /** 'own' | 'affine' | 'cover' (projects/teamFromTasks.ts › roleFit). */
  roleFit: (user: UserItem, role: string) => 'own' | 'affine' | 'cover';
  areaForRole: (role: string) => string | null;
  hourlyCost: (user: UserItem, date: string) => number | null;
}

/** Celdas mes × área con las horas que los líderes cubrieron de otro rol. */
export function leaderRoleCoverage(
  tasks: TaskItem[],
  timeLogs: TimeLogItem[],
  users: UserItem[],
  deps: RoleCoverageDeps
): RoleCoverageCell[] {
  const taskById = new Map(tasks.map((t) => [t.id, t]));
  const userById = new Map(users.map((u) => [u.id, u]));
  const seen = new Set<string>();
  const logs = [...timeLogs, ...tasks.flatMap((t) => (t.timeLogs || []) as TimeLogItem[])]
    .filter((l) => !seen.has(l.id) && Boolean(seen.add(l.id)));
  const cells = new Map<string, RoleCoverageCell>();
  logs.forEach((log) => {
    if (log.isDeleted || !log.userId) return;
    const user = userById.get(log.userId);
    if (!user || !deps.isLeader(user)) return;
    const task = taskById.get(log.taskId);
    const role = (task?.budgetedRole || log.budgetedRoleId || '').trim();
    if (!role || deps.roleFit(user, role) !== 'cover') return;
    const month = (log.date || '').slice(0, 7);
    if (!month) return;
    const area = deps.areaForRole(role) || 'otra';
    const key = `${month}|${area}`;
    const cell = cells.get(key) || { month, area, hours: 0, cost: 0, hoursWithoutCost: 0, roles: {} };
    const h = (log.durationSeconds || 0) / 3600;
    cell.hours += h;
    cell.roles[role] = (cell.roles[role] || 0) + h;
    const rate = deps.hourlyCost(user, log.date);
    if (rate === null) cell.hoursWithoutCost += h;
    else cell.cost += h * rate;
    cells.set(key, cell);
  });
  return [...cells.values()].sort((a, b) => a.month.localeCompare(b.month) || a.area.localeCompare(b.area));
}

const prevMonth = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

/**
 * Áreas en alerta al cierre de `month`: más de 20 h cubiertas en ese mes y en los anteriores consecutivos
 * (2 meses seguidos por defecto).
 */
export function coverageAlerts(
  cells: RoleCoverageCell[],
  month: string,
  threshold = ROLE_COVERAGE_THRESHOLD_HOURS,
  consecutive = ROLE_COVERAGE_CONSECUTIVE_MONTHS
): { area: string; months: string[]; hours: number[] }[] {
  const hoursAt = (m: string, area: string) => cells.find((c) => c.month === m && c.area === area)?.hours || 0;
  const areas = [...new Set(cells.map((c) => c.area))];
  return areas.flatMap((area) => {
    const months: string[] = [];
    let m = month;
    for (let i = 0; i < consecutive; i++) { months.unshift(m); m = prevMonth(m); }
    const hours = months.map((mm) => hoursAt(mm, area));
    return hours.every((h) => h > threshold) ? [{ area, months, hours }] : [];
  });
}

export const lastMonths = (month: string, count: number): string[] => {
  const out: string[] = [];
  let m = month;
  for (let i = 0; i < count; i++) { out.unshift(m); m = prevMonth(m); }
  return out;
};
