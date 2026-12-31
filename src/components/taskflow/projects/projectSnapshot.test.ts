import assert from 'node:assert/strict';
import { projectSnapshot } from './projectSnapshot';
import { buildFeeCycles } from '../schedule/feeCycles';
import type { ProjectSummaryItem } from '../types';

// Decidido por Pao el 30 Dic 2026 (§60.4): las reuniones con el cliente cuentan para la alerta del 80 %
const project = {
  id: 'p1', name: 'Tienda', code: 'T-1', clientName: 'C', projectType: 'fixed_project', budgetedHours: 100, soldHours: 100,
  status: 'Activo', isKickedOff: true, startDate: '2026-11-03', endDate: '2099-12-18', deliverables: []
} as unknown as ProjectSummaryItem;
assert.equal(projectSnapshot(project, [], { meetingHours: () => 79 }).alerts.attention?.kind, undefined);
assert.equal(projectSnapshot(project, [], { meetingHours: () => 80 }).alerts.attention?.kind, 'hours');

// En un fee gastan la bolsa de su mes y bajan el saldo que pasa al siguiente
const [jan, feb] = buildFeeCycles({
  contractStartDate: '2027-01-01', periods: [{ months: 2, monthlyHours: 40 }], rolloverPolicy: 'carry_over', tasks: [],
  todayIso: '2027-02-10', meetingHours: (key) => (key === '2027-01' ? 32 : 0)
});
assert.deepEqual([jan.executedHours, feb.rolloverHoursIn, feb.executedHours], [32, 8, 0]);

console.log('Todo bien');
