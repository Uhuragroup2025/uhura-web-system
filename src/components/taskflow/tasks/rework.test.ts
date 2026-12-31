import assert from 'node:assert/strict';
import type { TaskItem, TaskRework, TimeLog } from '../types';
import { isClientRound, isQuotedRound, nextClientRound, reworkLabel, reworkMessage, reworkTotals, reworkWorkedHours } from './rework';
import { closeAdjustment, reserveLeft, startAdjustment } from './taskEngine';

const internal = { origin: 'internal' as const };
const client = { origin: 'client' as const };

// El caso de Pao: uno interno y después uno del cliente. Es la ronda 1 del cliente, no la 2
assert.equal(reworkLabel([internal, client], 1), 'Cliente · ronda 1');
assert.equal(nextClientRound([internal, client]), 2);
assert.equal(nextClientRound([]), 1);
assert.equal(reworkLabel([internal], 0), 'Interno');
assert.equal(reworkLabel([client, internal, client], 2), 'Cliente · ronda 2');
assert.equal(isClientRound(client), true);
// Un registro viejo con motivo cuenta igual: el motivo ya no se usa
assert.equal(isClientRound({ origin: 'client', rootCause: 'scope_change' } as TaskRework), true);
// Fee mensual: sale de la bolsa del mes, no es ronda
const fee = { ...client, monthlyBag: true };
assert.equal(isClientRound(fee), false);
assert.equal(nextClientRound([fee, fee, fee]), 1);
assert.equal(reworkLabel([fee, fee], 1), 'Cliente · ajuste del mes');
assert.deepEqual([isQuotedRound(1), isQuotedRound(2), isQuotedRound(3), isQuotedRound(2, 1), isQuotedRound(3, 5)], [false, false, true, true, true]);
assert.equal(reworkMessage('Interno', 1.5, 'Falta el menú'), '🔁 Devuelta · Interno · 1 h 30 min\nFalta el menú');

// Tiempo trabajado: desde que se devuelve hasta la siguiente devolución
type T = Pick<TaskItem, 'reworks' | 'consumedSeconds' | 'timeLogs' | 'budgetedHours' | 'adjustmentReserveHours' | 'adjustment'>;
let t: T = { budgetedHours: 40, adjustmentReserveHours: 10, consumedSeconds: 0, timeLogs: [], reworks: [] };
const work = (h: number, support = false) => {
  t = { ...t, consumedSeconds: t.consumedSeconds + h * 3600, timeLogs: [...(t.timeLogs || []), { durationSeconds: h * 3600, isAdHocSupport: support } as TimeLog] };
};
const giveBack = (kind: Pick<TaskRework, 'origin'>, hours: number) => {
  const adjustment = startAdjustment(t, hours);
  t = { ...t, ...adjustment, reworks: [...(t.reworks || []), { ...kind, loggedBefore: adjustment.adjustment!.loggedBefore } as TaskRework] };
};
work(28);
giveBack(internal, 2);
assert.equal(reworkWorkedHours(t, 0), 0);
work(1.5);
t = { ...t, ...closeAdjustment() };
// La hora guardada después de entregar (cronómetro corriendo) también es del ajuste, y baja lo apartado
work(0.5);
work(3, true); // la revisión del líder no es retrabajo de quien la hace
assert.equal(reworkWorkedHours(t, 0), 2);
assert.equal(reserveLeft(t), 8);
giveBack(client, 4);
work(3);
assert.equal(reworkWorkedHours(t, 0), 2);
assert.equal(reworkWorkedHours(t, 1), 3);
assert.equal(reserveLeft(t), 5);

// Un registro viejo no inventa horas
assert.equal(reworkWorkedHours({ ...t, reworks: [{ ...client } as TaskRework] }, 0), null);

// Totales del proyecto: del cliente e internos
const totals = reworkTotals([t, { consumedSeconds: 7200, timeLogs: [], reworks: [{ ...client, loggedBefore: 1 } as TaskRework] }]);
assert.deepEqual([totals.count, totals.hours], [3, 6]);
assert.deepEqual(totals.groups.map((g) => [g.key, g.count, g.hours]), [['client', 2, 4], ['internal', 1, 2]]);
assert.equal(reworkTotals([]).count, 0);
console.log('rework ok');
