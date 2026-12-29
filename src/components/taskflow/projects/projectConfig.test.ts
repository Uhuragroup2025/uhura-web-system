import assert from 'node:assert/strict';
import { applyProjectConfig, configDraftOf, configProblems, contractMonthsBetween, soldHoursOf } from './projectConfig';
import { buildFeeCycles } from '../schedule/feeCycles';
import type { ProjectSummaryItem } from '../types';

const base = {
  id: 'p1', name: 'Tienda', code: 'T-1', clientName: 'C', leadName: 'Paola (Lead PM)', leadAvatarBg: '', projectType: 'fixed_project', serviceBase: '',
  budgetedHours: 100, soldHours: 100, status: 'Activo', healthStatus: 'verde', startDate: '2026-11-03', endDate: '2026-12-18', baselineStartDate: '2026-11-03', baselineEndDate: '2026-12-18',
  deliverables: [{ id: 'd', roleBudgets: [{ id: 'r', roleId: 'x', roleName: 'x', quotedHours: 108 }] }]
} as unknown as ProjectSummaryItem;
const draft = (p: ProjectSummaryItem) => configDraftOf(p, { responsibles: ['Paola Monsalve'], soldValue: 45_000_000, taxEntityId: 't1' });
const save = (p: ProjectSummaryItem, patch: object, started = true) => { const i = draft(p); return applyProjectConfig(p, { ...i, ...patch }, i, { started }); };

// Meses del contrato
assert.equal(contractMonthsBetween('2027-01-01', '2027-12-31'), 12);
assert.equal(contractMonthsBetween('2026-11-23', '2026-12-22'), 1);
assert.equal(contractMonthsBetween('2027-01-01', '2027-01-10'), 1);

// Guardar sin cambios no fija las horas del alcance ni el valor de la cotización, ni pierde al líder
const same = save(base, {});
assert.equal(soldHoursOf(base), 108);
assert.equal(same.budgetedHours, 100);
assert.equal(same.soldHoursFixed, undefined);
assert.equal(same.soldValueCOP, undefined);
assert.equal(same.leadName, 'Paola (Lead PM)');
assert.equal(same.projectType, 'fixed_project');

// Horas escritas: mandan sobre el alcance
const hours = save(base, { hours: '120' });
assert.deepEqual([hours.budgetedHours, hours.soldHours, hours.soldHoursFixed], [120, 120, true]);
assert.equal(soldHoursOf(hours), 120);

// Principal: el primero de la lista
assert.equal(save(base, { responsibles: ['Diego Cadavid', 'Paola Monsalve'] }).leadName, 'Diego Cadavid');

// Fechas: solo antes de iniciar. El plan original se fija una vez
assert.equal(save(base, { endDate: '2027-02-01' }).endDate, '2026-12-18');
assert.equal(save(base, { fixPlan: true, endDate: '2027-02-01' }).baselineEndDate, '2026-12-18');
const pending = { ...base, baselineStartDate: undefined, baselineEndDate: undefined, isKickedOff: false } as ProjectSummaryItem;
const planned = save(pending, { endDate: '2027-02-01', fixPlan: true }, false);
assert.deepEqual([planned.endDate, planned.baselineStartDate, planned.baselineEndDate], ['2027-02-01', '2026-11-03', '2027-02-01']);

// Fee: las horas son del mes; con renovación, las del último periodo
const fee = { ...base, projectType: 'fee_monthly', budgetedHours: 42, soldHours: 42, contractMonths: 3, contractStartDate: '2026-09-01', contractEndDate: '2026-11-30', deliverables: [] } as unknown as ProjectSummaryItem;
assert.equal(save(fee, { hours: '50' }).budgetedHours, 50);
// Fee en curso: la bolsa nueva vale desde este mes; lo cerrado no cambia y las renovaciones futuras la toman
const running = { ...fee, contractMonths: 6, contractRenewals: [{ renewedAt: '', renewedByName: '', addedMonths: 3, monthlyHours: 42 }] } as ProjectSummaryItem;
const cyclesOf = (x: ProjectSummaryItem, today: string) => buildFeeCycles({
  contractStartDate: '2026-09-01', todayIso: today, tasks: [], rolloverPolicy: 'none', hourChanges: x.monthlyHourChanges,
  periods: [{ months: 3, monthlyHours: x.budgetedHours }, ...(x.contractRenewals || []).map((r) => ({ months: r.addedMonths, monthlyHours: r.monthlyHours }))]
});
const change = (x: ProjectSummaryItem, today: string, hours: string) => {
  const cycles = cyclesOf(x, today);
  const i = configDraftOf(x, { responsibles: ['P'], cycles });
  return applyProjectConfig(x, { ...i, hours }, i, { started: true, cycles });
};
const hoursBy = (x: ProjectSummaryItem) => cyclesOf(x, '2026-10-15').map((c) => c.quotedHours);
const oct = change(running, '2026-10-15', '60');
assert.deepEqual(hoursBy(oct), [42, 60, 60, 60, 60, 60]);
assert.equal(soldHoursOf(oct, cyclesOf(oct, '2026-10-15')), 60);
assert.deepEqual(hoursBy(change(oct, '2026-12-10', '70')), [42, 60, 60, 70, 70, 70]);
// Primer mes en curso: cambia todo el contrato. Contrato vencido: no cambia nada
assert.deepEqual(hoursBy(change(running, '2026-09-15', '60')), [60, 60, 60, 60, 60, 60]);
assert.deepEqual(hoursBy(change(running, '2027-04-01', '60')), [42, 42, 42, 42, 42, 42]);
assert.equal(save(fee, { rollover: 'carry_over' }).rolloverPolicy, 'carry_over');
assert.equal(save({ ...fee, contractStartDate: null, contractEndDate: null, startDate: '2027-01-01', endDate: '2027-06-30' } as ProjectSummaryItem, { endDate: '2027-12-31' }, false).contractMonths, 12);
// De proyecto único a fee, ya iniciado: queda con contrato
const toFee = save(base, { isFee: true });
assert.deepEqual([toFee.projectType, toFee.contractMonths, toFee.contractStartDate], ['fee_monthly', 2, '2026-11-03']);

// No facturables, festivos e interno
const nb = save(base, { nonBillableRows: [{ key: 'a', role: 'Product Lead', hours: '6' }], holidayCalendar: 'MX' });
assert.equal(nb.nonBillableRoleBudgets![0].quotedHours, 6);
assert.equal(nb.holidayCalendar, 'MX');
assert.equal(save(nb, { holidayCalendar: 'person', nonBillableRows: [] }).nonBillableRoleBudgets, undefined);
assert.equal(save(base, { nonBillable: true }).nonBillable, true);

// Lo que falta
assert.deepEqual(configProblems(draft(base)), []);
assert.equal(configProblems({ ...draft(base), name: ' ', responsibles: [], hours: '' }).length, 3);
assert.equal(configProblems({ ...draft(base), nonBillable: true, hours: '' }).length, 0);
assert.equal(configProblems({ ...draft(base), nonBillableRows: [{ key: 'a', role: '', hours: '' }] }).length, 1);
console.log('projectConfig ok');
