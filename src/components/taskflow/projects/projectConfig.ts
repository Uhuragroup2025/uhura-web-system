/**
 * «Editar proyecto» (§54.2): desde el 30 Dic 2026, los mismos campos y el mismo orden que «Nuevo proyecto».
 * Aquí van las reglas de qué cambia al guardar; la ventana es `ProjectConfigModal.tsx`.
 *
 *  1. El primer responsable es el principal: recibe los avisos y revisa las tareas sin Project Lead.
 *  2. Las horas vendidas que se escriben aquí mandan sobre la suma de los entregables (§37.14). En un fee son las
 *     del mes: valen desde el mes en curso y los meses cerrados no cambian. Con el contrato vencido, la bolsa
 *     nueva se acuerda en «Renovar fee».
 *  3. Fechas: se cambian aquí mientras el proyecto no haya iniciado. Después, «Ajustar» (§69.5) o «Renovar
 *     fee», que también mueven las tareas.
 *  4. Plan original: se fija una sola vez. «Iniciar proyecto» lo respeta.
 *  5. Fee: se escribe la mensualidad y los meses; el contrato completo lo calcula ECO (§56.4).
 *  6. Horas por rol (§56.2): si se cambian aquí, mandan sobre las que suman los entregables.
 *  7. Interno · no facturable: sin valor, sin horas no facturables y sin entidad fiscal.
 */
import type { DeliverableRoleBudget, FeeRolloverPolicy, ProjectMonthlyCycle, ProjectSummaryItem } from '../types';
import { isInternalProject, normalizeProjectType } from '../types';
import { contractEndDate } from '../schedule/feeCycles';
import { quotedHoursByRole } from '../tasks/roleBag';

export type HolidayCalendar = 'person' | 'CO' | 'MX';

type RoleRow = { key: string; role: string; hours: string };

export interface ProjectConfigDraft {
  name: string;
  code: string;
  /** El primero es el principal. */
  responsibles: string[];
  isFee: boolean;
  nonBillable: boolean;
  hours: string;
  /** COP sin IVA. En un fee, la mensualidad; en un proyecto único, todo el proyecto. */
  value?: number;
  /** Fee: meses del contrato. */
  months: number;
  startDate: string;
  endDate: string;
  holidayCalendar: HolidayCalendar;
  /** Horas vendidas de cada rol. */
  roleRows: RoleRow[];
  nonBillableRows: RoleRow[];
  accountManagerId: string;
  driveFolderUrl: string;
  brief: string;
  rollover: FeeRolloverPolicy;
  fixPlan: boolean;
  taxEntityId: string | null;
}

const iso = (v?: string | null) => (v || '').slice(0, 10);
const toHours = (v: string) => Number(String(v).replace(',', '.')) || 0;

/** Meses del contrato entre dos fechas: 1 Ene – 31 Dic = 12; 23 Nov – 22 Dic = 1. */
export function contractMonthsBetween(start: string, end: string): number {
  for (let n = 1; n <= 120; n++) if (contractEndDate(start, n) >= end) return n;
  return 120;
}

/** Horas que muestra el campo: las del mes en un fee, las del proyecto en uno único. */
export function soldHoursOf(p: ProjectSummaryItem, cycles: ProjectMonthlyCycle[] = []): number {
  if (normalizeProjectType(p.projectType) === 'fee_monthly') return cycles[cycles.length - 1]?.quotedHours || p.budgetedHours || p.soldHours || 0;
  const own = p.soldHours || p.budgetedHours || 0;
  if (p.soldHoursFixed && own > 0) return own;
  const scope = (p.deliverables || []).reduce((s, d) => s + (d.roleBudgets || []).reduce((r, b) => r + (b.quotedHours || 0), 0), 0);
  return scope || own;
}

/** Meses del contrato: los de sus fechas; si aún no tiene, los que se escribieron al crearlo. */
function monthsOf(p: ProjectSummaryItem): number {
  if (p.contractStartDate && p.contractEndDate) return contractMonthsBetween(iso(p.contractStartDate), iso(p.contractEndDate));
  if (p.contractMonths) return p.contractMonths;
  const [start, end] = [iso(p.startDate), iso(p.forecastEndDate) || iso(p.endDate)];
  return start && end && end >= start ? contractMonthsBetween(start, end) : 6;
}

/** Valor completo en COP de lo que está escrito. */
export const totalValueOf = (d: Pick<ProjectConfigDraft, 'value' | 'isFee' | 'months'>): number | undefined => (d.value ? d.value * (d.isFee ? d.months || 1 : 1) : undefined);

/** Al cambiar de tipo, el valor total se conserva: 57 millones del proyecto son 9,5 al mes en un fee de 6 meses. */
export function withProjectType(d: ProjectConfigDraft, isFee: boolean): ProjectConfigDraft {
  if (isFee === d.isFee) return d;
  const total = totalValueOf(d);
  return { ...d, isFee, value: total && Math.round(isFee ? total / (d.months || 1) : total) };
}

/** Fin del contrato según el inicio y los meses escritos. */
export const feeEndDate = (d: Pick<ProjectConfigDraft, 'startDate' | 'months'>): string => (d.startDate && d.months >= 1 ? contractEndDate(d.startDate, d.months) : '');

export const roleHoursOf = (rows: RoleRow[]): number => Number(rows.reduce((s, r) => s + (r.role ? toHours(r.hours) : 0), 0).toFixed(1));

const sameRows = (a: RoleRow[], b: RoleRow[]) => JSON.stringify(a.map((r) => [r.role, toHours(r.hours)])) === JSON.stringify(b.map((r) => [r.role, toHours(r.hours)]));

export function configDraftOf(p: ProjectSummaryItem, opts: { responsibles: string[]; soldValue?: number; taxEntityId?: string | null; cycles?: ProjectMonthlyCycle[] }): ProjectConfigDraft {
  const isFee = normalizeProjectType(p.projectType) === 'fee_monthly';
  const months = monthsOf(p);
  const total = p.soldValueCOP ?? opts.soldValue;
  return {
    name: p.name,
    code: p.code || '',
    responsibles: opts.responsibles,
    isFee,
    nonBillable: isInternalProject(p),
    hours: String(soldHoursOf(p, opts.cycles) || ''),
    value: total && isFee ? Math.round(total / months) : total,
    months,
    startDate: iso(p.contractStartDate) || iso(p.startDate),
    endDate: iso(p.contractEndDate) || iso(p.forecastEndDate) || iso(p.endDate),
    holidayCalendar: p.holidayCalendar || 'person',
    roleRows: [...quotedHoursByRole(p.deliverables, p.roleBudgets).values()].filter((r) => r.hours > 0).map((r, i) => ({ key: `role-${i}`, role: r.roleName, hours: String(Number(r.hours.toFixed(1))) })),
    accountManagerId: p.accountManagerId || '',
    driveFolderUrl: p.driveFolderUrl || '',
    brief: p.brief || '',
    nonBillableRows: (p.nonBillableRoleBudgets || []).map((r) => ({ key: r.id, role: r.roleName, hours: String(r.quotedHours) })),
    rollover: p.rolloverPolicy || 'none',
    fixPlan: false,
    taxEntityId: p.taxEntityId ?? opts.taxEntityId ?? null
  };
}

/** Fee en curso: qué meses toca un cambio de bolsa. */
export function feeHoursScope(cycles: ProjectMonthlyCycle[] = []): 'all' | 'from_now' | 'ended' {
  if (!cycles.some((c) => c.status === 'closed')) return 'all';
  return cycles.every((c) => c.status === 'closed') ? 'ended' : 'from_now';
}

/** Qué falta para guardar, en palabras. */
export function configProblems(d: ProjectConfigDraft, initial: ProjectConfigDraft = d): string[] {
  // Lo que ya venía así no frena: solo se revisa el reparto si alguien lo tocó
  const touchedHours = !sameRows(d.roleRows, initial.roleRows) || toHours(d.hours) !== toHours(initial.hours);
  const roleHours = roleHoursOf(d.roleRows);
  const roleNames = d.roleRows.map((r) => r.role).filter(Boolean);
  const rows = d.nonBillable ? [] : d.nonBillableRows;
  const roles = rows.map((r) => r.role).filter(Boolean);
  return [
    !d.name.trim() && 'el nombre',
    d.responsibles.length === 0 && 'al menos un responsable',
    !d.nonBillable && toHours(d.hours) <= 0 && 'las horas vendidas',
    d.driveFolderUrl.trim() !== initial.driveFolderUrl.trim() && !(d.nonBillable && !d.driveFolderUrl.trim()) && !/^https?:\/\/\S+\.\S+/.test(d.driveFolderUrl.trim()) && 'el enlace de la carpeta de Drive',
    d.isFee && !(d.months >= 1) && 'los meses del contrato',
    !d.isFee && d.startDate && d.endDate && d.endDate < d.startDate && 'una entrega posterior al inicio',
    touchedHours && d.roleRows.some((r) => !r.role || toHours(r.hours) <= 0) && 'el rol y las horas de cada fila de «Horas por rol»',
    touchedHours && new Set(roleNames).size !== roleNames.length && 'un solo renglón por rol en «Horas por rol»',
    touchedHours && toHours(d.hours) > 0 && roleHours > toHours(d.hours) + 0.05 && `que las horas por rol no pasen las ${d.nonBillable ? 'estimadas' : 'vendidas'} (${roleHours} de ${toHours(d.hours)} h)`,
    d.fixPlan && (!d.startDate || !(d.isFee ? feeEndDate(d) : d.endDate)) && 'las dos fechas, para fijar el plan',
    rows.some((r) => !r.role || toHours(r.hours) <= 0) && 'el rol y las horas de cada fila no facturable',
    new Set(roles).size !== roles.length && 'un solo renglón por rol en las no facturables'
  ].filter(Boolean) as string[];
}

/**
 * Proyecto con los cambios de la ventana. Solo toca lo que cambió frente a `initial`, para no «fijar» sin querer
 * las horas que salen del alcance ni el valor que viene de la cotización.
 */
export function applyProjectConfig(p: ProjectSummaryItem, draft: ProjectConfigDraft, initial: ProjectConfigDraft, opts: { started: boolean; cycles?: ProjectMonthlyCycle[]; accountManagerName?: string }): ProjectSummaryItem {
  // En un fee el fin sale del inicio y los meses; si no se tocaron, queda el que tenía
  const contractTouched = draft.isFee && !opts.started && (draft.startDate !== initial.startDate || draft.months !== initial.months || !draft.endDate || !initial.isFee);
  const d = contractTouched ? { ...draft, endDate: feeEndDate(draft) } : draft;
  const next: ProjectSummaryItem = { ...p, name: d.name.trim(), code: d.code.trim() || undefined, responsibleNames: d.responsibles, holidayCalendar: d.holidayCalendar === 'person' ? undefined : d.holidayCalendar };

  if (d.responsibles[0] !== initial.responsibles[0]) next.leadName = d.responsibles[0] || '';

  if (d.isFee !== initial.isFee || d.nonBillable !== initial.nonBillable) {
    next.projectType = d.isFee ? 'fee_monthly' : 'fixed_project';
    next.nonBillable = d.nonBillable || undefined;
  }

  const hours = toHours(d.hours);
  if (hours !== toHours(initial.hours)) {
    const cycles = opts.cycles || [];
    const scope = initial.isFee && d.isFee ? feeHoursScope(cycles) : 'all';
    const from = scope === 'from_now' ? cycles.find((c) => c.status !== 'closed')!.monthKey : cycles[0]?.monthKey || '';
    if (scope !== 'ended') {
      // Las renovaciones que aún no empiezan también quedan con la bolsa nueva
      next.contractRenewals = p.contractRenewals?.map((r, i) => ((cycles.find((c) => c.periodNumber === i + 2)?.monthKey || '') > from ? { ...r, monthlyHours: hours } : r));
      next.monthlyHourChanges = scope === 'from_now' ? [...(p.monthlyHourChanges || []).filter((c) => c.from < from), { from, hours }] : undefined;
    }
    if (scope === 'all') {
      next.budgetedHours = hours;
      next.soldHours = hours;
      next.soldHoursFixed = hours > 0 || undefined;
    }
  }

  // Los valores ya guardados no se recalculan solos (§56.4)
  if (d.value !== initial.value || d.isFee !== initial.isFee || (d.isFee && d.months !== initial.months)) {
    next.soldValueCOP = totalValueOf(d);
    if (!p.soldCurrency || p.soldCurrency === 'COP') next.soldValue = totalValueOf(d);
  }

  if (!sameRows(d.roleRows, initial.roleRows)) {
    const rows = d.roleRows.filter((r) => r.role && toHours(r.hours) > 0).map((r, i) => ({ id: `rb-prj-${i + 1}`, roleId: r.role, roleName: r.role, quotedHours: toHours(r.hours) }));
    next.roleBudgets = rows.length ? rows : undefined;
  }
  if (d.accountManagerId !== initial.accountManagerId) {
    next.accountManagerId = d.accountManagerId || undefined;
    next.accountManagerName = d.accountManagerId ? opts.accountManagerName : undefined;
  }
  if (d.driveFolderUrl.trim() !== initial.driveFolderUrl.trim()) next.driveFolderUrl = d.driveFolderUrl.trim() || null;
  if (d.brief.trim() !== initial.brief.trim()) next.brief = d.brief.trim() || undefined;

  if (!opts.started && (d.startDate !== initial.startDate || d.endDate !== initial.endDate)) {
    next.startDate = d.startDate || undefined;
    next.endDate = d.endDate || undefined;
  }
  if (d.isFee && d.startDate && d.endDate && (!p.contractMonths || (!opts.started && (d.startDate !== initial.startDate || d.endDate !== initial.endDate)))) {
    next.contractMonths = opts.started ? contractMonthsBetween(d.startDate, d.endDate) : d.months;
    // Un proyecto en curso que pasa a fee necesita su contrato para abrir los meses
    if (opts.started) { next.contractStartDate = d.startDate; next.contractEndDate = d.endDate; }
  }
  if (d.fixPlan && !p.baselineEndDate) {
    next.baselineStartDate = d.startDate;
    next.baselineEndDate = d.endDate;
  }

  if (!d.nonBillable) {
    const rows: DeliverableRoleBudget[] = d.nonBillableRows
      .filter((r) => r.role && toHours(r.hours) > 0)
      .map((r) => ({ id: r.key, roleId: r.role, roleName: r.role, quotedHours: toHours(r.hours) }));
    next.nonBillableRoleBudgets = rows.length ? rows : undefined;
    next.taxEntityId = d.taxEntityId;
  }
  if (d.isFee) next.rolloverPolicy = d.rollover;
  return next;
}
