/**
 * «Editar proyecto» (§54.2, 29 Dic 2026): los mismos campos y el mismo orden que producción.
 * Aquí van las reglas de qué cambia al guardar; la ventana es `ProjectConfigModal.tsx`.
 *
 *  1. El primer responsable es el principal: recibe los avisos y revisa las tareas sin Project Lead.
 *  2. Las horas vendidas que se escriben aquí mandan sobre la suma de los entregables (§37.14). En un fee son las
 *     del mes: valen desde el mes en curso y los meses cerrados no cambian. Con el contrato vencido, la bolsa
 *     nueva se acuerda en «Renovar fee».
 *  3. Fechas: se cambian aquí mientras el proyecto no haya iniciado. Después, «Cambiar fechas» (§52) o «Renovar
 *     fee», que también mueven las tareas.
 *  4. Plan original: se fija una sola vez. «Iniciar proyecto» lo respeta.
 *  5. Interno · no facturable: sin valor, sin horas no facturables y sin entidad fiscal.
 */
import type { DeliverableRoleBudget, FeeRolloverPolicy, ProjectMonthlyCycle, ProjectSummaryItem } from '../types';
import { isInternalProject, normalizeProjectType } from '../types';
import { contractEndDate } from '../schedule/feeCycles';

export type HolidayCalendar = 'person' | 'CO' | 'MX';

export interface ProjectConfigDraft {
  name: string;
  code: string;
  /** El primero es el principal. */
  responsibles: string[];
  isFee: boolean;
  nonBillable: boolean;
  hours: string;
  /** Valor del contrato completo, en COP y sin IVA. */
  value?: number;
  startDate: string;
  endDate: string;
  holidayCalendar: HolidayCalendar;
  nonBillableRows: { key: string; role: string; hours: string }[];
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

export function configDraftOf(p: ProjectSummaryItem, opts: { responsibles: string[]; soldValue?: number; taxEntityId?: string | null; cycles?: ProjectMonthlyCycle[] }): ProjectConfigDraft {
  return {
    name: p.name,
    code: p.code || '',
    responsibles: opts.responsibles,
    isFee: normalizeProjectType(p.projectType) === 'fee_monthly',
    nonBillable: isInternalProject(p),
    hours: String(soldHoursOf(p, opts.cycles) || ''),
    value: p.soldValueCOP ?? opts.soldValue,
    startDate: iso(p.contractStartDate) || iso(p.startDate),
    endDate: iso(p.contractEndDate) || iso(p.forecastEndDate) || iso(p.endDate),
    holidayCalendar: p.holidayCalendar || 'person',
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
export function configProblems(d: ProjectConfigDraft): string[] {
  const rows = d.nonBillable ? [] : d.nonBillableRows;
  const roles = rows.map((r) => r.role).filter(Boolean);
  return [
    !d.name.trim() && 'el nombre',
    d.responsibles.length === 0 && 'al menos un responsable',
    !d.nonBillable && toHours(d.hours) <= 0 && 'las horas vendidas',
    d.startDate && d.endDate && d.endDate < d.startDate && 'un fin posterior al inicio',
    d.fixPlan && (!d.startDate || !d.endDate) && 'las dos fechas, para fijar el plan',
    rows.some((r) => !r.role || toHours(r.hours) <= 0) && 'el rol y las horas de cada fila no facturable',
    new Set(roles).size !== roles.length && 'un solo renglón por rol en las no facturables'
  ].filter(Boolean) as string[];
}

/**
 * Proyecto con los cambios de la ventana. Solo toca lo que cambió frente a `initial`, para no «fijar» sin querer
 * las horas que salen del alcance ni el valor que viene de la cotización.
 */
export function applyProjectConfig(p: ProjectSummaryItem, d: ProjectConfigDraft, initial: ProjectConfigDraft, opts: { started: boolean; cycles?: ProjectMonthlyCycle[] }): ProjectSummaryItem {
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

  if (d.value !== initial.value) {
    next.soldValueCOP = d.value || undefined;
    if (!p.soldCurrency || p.soldCurrency === 'COP') next.soldValue = d.value || undefined;
  }

  if (!opts.started && (d.startDate !== initial.startDate || d.endDate !== initial.endDate)) {
    next.startDate = d.startDate || undefined;
    next.endDate = d.endDate || undefined;
  }
  if (d.isFee && d.startDate && d.endDate && (!p.contractMonths || (!opts.started && (d.startDate !== initial.startDate || d.endDate !== initial.endDate)))) {
    next.contractMonths = contractMonthsBetween(d.startDate, d.endDate);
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
