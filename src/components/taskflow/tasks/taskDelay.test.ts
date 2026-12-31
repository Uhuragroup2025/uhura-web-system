import assert from 'node:assert/strict';
import type { TaskItem, TaskRework } from '../types';
import { delayOf, delayText, inheritedDelay, inheritedDelayText } from './taskDelay';
import { agendaWork, closeAdjustment, makeHours, reserveHours, reserveLeft, startAdjustment, withTaskHours } from './taskEngine';
import { pendingHours } from '../schedule/dayBlocks';
import { makeKeyOf, personWork } from '../schedule/teamLoadAdvisor';
import { reserveProblem } from './AdjustmentReserveField';

const task = (p: Partial<TaskItem>): TaskItem => ({ id: 't', title: 'T', status: 'To Do', completed: false, budgetedHours: 4, consumedSeconds: 0, ...p } as TaskItem);
const worked = (t: TaskItem, h: number): TaskItem => ({ ...t, consumedSeconds: (t.consumedSeconds || 0) + h * 3600 });
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.01, `${a} ≠ ${b}`);

// ── Horas apartadas (§64.1): 40 h, 30 para hacerla y 10 para ajustes ──
let parrilla = task({ budgetedHours: 40, adjustmentReserveHours: 10 });
assert.deepEqual(agendaWork(parrilla), { hours: 30, logged: 0 });
assert.equal(makeHours(parrilla), 30);
parrilla = worked(parrilla, 28);
close(pendingHours(parrilla), 2);
// El cliente pide un ajuste de 4 h: entran solo esas 4
const from = (t: TaskItem) => ({ reworks: [...(t.reworks || []), { loggedBefore: startAdjustment(t, 1).adjustment!.loggedBefore } as TaskRework] });
parrilla = { ...parrilla, ...startAdjustment(parrilla, 4), ...from(parrilla) };
close(pendingHours(parrilla), 4);
parrilla = worked(parrilla, 3);
close(pendingHours(parrilla), 1);
close(reserveLeft(parrilla), 7);
parrilla = { ...parrilla, ...closeAdjustment() };
assert.equal(parrilla.adjustment, undefined);
close(reserveLeft(parrilla), 7);
// Segundo ajuste: lo apartado sigue bajando
parrilla = worked({ ...parrilla, ...startAdjustment(parrilla, 7), ...from(parrilla) }, 7);
close(reserveLeft(parrilla), 0);
// Hacerla costó más de lo previsto: queda menos para ajustes
close(reserveLeft(worked(task({ budgetedHours: 40, adjustmentReserveHours: 10 }), 35)), 5);
// Sin apartar, todo sigue igual
assert.deepEqual(agendaWork(task({ budgetedHours: 8 })), { hours: 8, logged: 0 });
assert.equal(reserveLeft(task({ budgetedHours: 8 })), 0);
// Nunca se aparta todo
assert.equal(reserveHours(task({ budgetedHours: 4, adjustmentReserveHours: 9 })), 3.75);
assert.equal(reserveProblem(4, 4) !== null, true);
assert.equal(reserveProblem(4, 1), null);
// Varias personas: a cada una se le descuenta su parte
const users = [{ id: 'a', name: 'Ana Uno' }, { id: 'b', name: 'Beto Dos' }];
const shared = task({ budgetedHours: 40, adjustmentReserveHours: 10, assigneeAllocations: [{ userId: 'a', estimatedHours: 20 }, { userId: 'b', estimatedHours: 20 }] as TaskItem['assigneeAllocations'] });
close(personWork(shared, makeKeyOf(users), 'a')!.hours, 15);
// Cambiar las horas: se reparte igual y lo apartado conserva la proporción, salvo que se diga otra cosa
const half = { ...shared, ...withTaskHours(shared, 20) };
assert.equal(half.adjustmentReserveHours, 5);
close(personWork(half, makeKeyOf(users), 'b')!.hours, 7.5);
assert.equal(withTaskHours(shared, 20, 0).adjustmentReserveHours, undefined);

// ── De quién es el atraso (§64.2). Enero de 2027: lunes 4 a viernes 8, 12 (martes, después del festivo) ──
const textos = task({ id: 'textos', title: 'Textos', scheduledDate: '2027-01-12', dueDate: '2027-01-13', assignee: { name: 'Esmeralda' } as TaskItem['assignee'] });
const diseno = task({ id: 'diseno', title: 'Diseño', scheduledDate: '2027-01-14', dueDate: '2027-01-19', dependsOnTaskIds: ['textos'], assignee: { name: 'Camilo' } as TaskItem['assignee'] });
const entregada = (dia: string, p: Partial<TaskItem> = {}) => ({ ...textos, status: 'Review', deliverables: [{ submittedIso: `${dia}T15:00:00-05:00` }], ...p } as TaskItem);
const aprobada = (entrega: string, cierre: string) => entregada(entrega, { status: 'Done', completed: true, completedAt: `${cierre}T17:00:00-05:00` });

// Se entregó 2 días hábiles tarde y a Camilo le quedan 3 (15, 18 y 19)
const tarde = aprobada('2027-01-15', '2027-01-15');
assert.deepEqual(delayOf(tarde, '2027-01-15'), { kind: 'delivered', days: 2 });
const x = inheritedDelay(diseno, [tarde, diseno], '2027-01-15')!;
assert.equal(inheritedDelayText(x, 'Camilo'), '«Textos» se entregó 2 días tarde. A Camilo le quedan 3 días.');
assert.equal(inheritedDelayText(x), '«Textos» se entregó 2 días tarde. Te quedan 3 días.');
// La de Camilo no tiene atraso propio
assert.equal(delayOf(diseno, '2027-01-15'), null);
// Entregada a tiempo y aprobada tarde: es de la revisión
assert.equal(delayText(aprobada('2027-01-13', '2027-01-15'), '2027-01-15'), 'Se aprobó 2 días tarde');
assert.equal(delayText(entregada('2027-01-13'), '2027-01-14'), 'Espera la aprobación hace 1 día');
assert.equal(inheritedDelayText(inheritedDelay(diseno, [entregada('2027-01-13'), diseno], '2027-01-14')!, 'Camilo'), '«Textos» espera la aprobación hace 1 día. A Camilo le quedan 4 días.');
// Sigue abierta y ya se pasó
assert.equal(delayText(textos, '2027-01-14'), 'Va 1 día tarde');
// A tiempo: nada
assert.equal(delayText(aprobada('2027-01-13', '2027-01-13'), '2027-01-20'), null);
assert.equal(inheritedDelay(diseno, [aprobada('2027-01-13', '2027-01-13'), diseno], '2027-01-15'), null);
// Llegó tarde, pero antes de que Camilo pudiera empezar: no perdió días
assert.equal(inheritedDelay({ ...diseno, scheduledDate: '2027-01-18' }, [tarde, diseno], '2027-01-15'), null);
// Se le pasó la fecha por el atraso de la otra…
assert.equal(inheritedDelayText(inheritedDelay(diseno, [tarde, diseno], '2027-01-20')!), '«Textos» se entregó 2 días tarde. Ya se te pasó la fecha por eso: conviene moverla.');
// …pero si se pasó más días de los que perdió, el atraso ya es suyo
assert.equal(inheritedDelay(diseno, [tarde, diseno], '2027-01-25'), null);
assert.equal(delayText(diseno, '2027-01-25'), 'Va 4 días tarde');
// Ya entregó la suya: no hay nada que decir
assert.equal(inheritedDelay({ ...diseno, status: 'Review' }, [tarde, diseno], '2027-01-15'), null);
assert.equal(inheritedDelay({ ...diseno, adjustment: { hours: 2, loggedBefore: 4 } }, [tarde, diseno], '2027-01-15'), null);
console.log('taskDelay ok');
