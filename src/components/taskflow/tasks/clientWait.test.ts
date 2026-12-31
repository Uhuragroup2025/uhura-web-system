import assert from 'node:assert/strict';
import type { TaskItem } from '../types';
import { clientWaitText, isClientLate, isClientOnTime, isWithClient, shownStatus } from './clientWait';
import { delayOf, delayText, inheritedDelay, inheritedDelayText } from './taskDelay';
import { earliestStartAfterDependencies, isWaitingOnDependencies, tasksUnlockedBy, waitingLabel } from './taskDependencies';
import { getTaskRiskAnalysis } from './taskEngine';
import { compareForDay, dueLabel } from '../schedule/dayBlocks';
import { myDayTasks } from '../schedule/nextUp';
import { projectAlerts } from '../health/projectAlerts';

// Semana del lunes 11 al viernes 15 de mayo de 2026: sin festivos
const task = (p: Partial<TaskItem>): TaskItem => ({ id: 't', title: 'T', status: 'To Do', completed: false, budgetedHours: 4, consumedSeconds: 0, projectName: 'P', ...p } as TaskItem);
const sent = { sentAt: '2026-05-12T10:00:00-05:00', sentBy: 'Diego', expectedDate: '2026-05-14' };
const portada = task({ id: 'a', title: 'Portada', status: 'Review', startDate: '2026-05-11', dueDate: '2026-05-12', clientReview: sent, deliverables: [{ id: 'd', submittedIso: '2026-05-12T09:00:00-05:00', status: 'submitted' }] as TaskItem['deliverables'] });
const artes = task({ id: 'b', title: 'Artes', startDate: '2026-05-13', scheduledDate: '2026-05-13', dueDate: '2026-05-15', dependsOnTaskIds: ['a'] });
const all = [portada, artes];

// Quién espera a quién
assert.equal(isWithClient(portada), true);
assert.equal(isWithClient({ ...portada, status: 'In Progress' }), false);
assert.equal(isWithClient({ ...portada, completed: true, status: 'Done' }), false);
assert.deepEqual([isClientOnTime(portada, '2026-05-13'), isClientOnTime(portada, '2026-05-14'), isClientLate(portada, '2026-05-14'), isClientLate(portada, '2026-05-15')], [true, false, false, true]);
assert.deepEqual([shownStatus(portada), shownStatus({ ...portada, clientReview: undefined })], ['Client', 'Review']);
assert.deepEqual(['2026-05-13', '2026-05-14', '2026-05-15'].map((d) => clientWaitText(portada, d, String)), ['El cliente responde 2026-05-14', 'El cliente responde hoy: pregúntale', 'El cliente debía responder 2026-05-14']);

// La que depende de ella no empieza, y se cuenta el día en que él debe responder
assert.equal(isWaitingOnDependencies(artes, all), true);
assert.equal(waitingLabel(artes, all), 'Portada (el cliente)');
assert.equal(earliestStartAfterDependencies(artes, all, '2026-05-13'), '2026-05-15');
// Aprobó el cliente: se habilita
const aprobada = { ...portada, status: 'Done', completed: true, approvedAt: '2026-05-15T09:00:00-05:00' } as TaskItem;
assert.deepEqual(tasksUnlockedBy('a', [aprobada, artes]).map((t) => t.id), ['b']);

// Nadie sale vencido
assert.equal(dueLabel(portada, '2026-05-13', String), null);
assert.equal(getTaskRiskAnalysis(portada, '2026-05-13').isOverdue, false);
assert.equal(getTaskRiskAnalysis({ ...portada, clientReview: undefined }, '2026-05-13').isOverdue, true);
assert.ok(compareForDay('2026-05-13')({ ...portada, priority: 'Baja' } as unknown as TaskItem, task({ dueDate: '2026-05-11', priority: 'Baja' as TaskItem['priority'] })) > 0);

// Mi Día de quien la revisa: nada mientras el cliente está a tiempo; vuelve el día en que debía responder
const dayOf = (iso: string) => myDayTasks([portada], { relationOf: () => 'reviewer', todayIso: iso }).today.length;
assert.deepEqual([dayOf('2026-05-13'), dayOf('2026-05-14'), dayOf('2026-05-15')], [0, 1, 1]);

// De quién es el atraso
assert.equal(delayText(portada, '2026-05-12'), null);
assert.equal(delayText(portada, '2026-05-15'), 'Espera la respuesta del cliente');
assert.equal(inheritedDelayText(inheritedDelay(artes, all, '2026-05-14')!, 'Camilo'), '«Portada» espera la respuesta del cliente. Si responde en la fecha, a Camilo le queda 1 día.');
assert.equal(inheritedDelayText(inheritedDelay(artes, [{ ...portada, clientReview: { ...sent, expectedDate: '2026-05-15' } }, artes], '2026-05-14')!), '«Portada» espera la respuesta del cliente. Si responde en la fecha, no te alcanza: conviene mover la entrega.');
assert.deepEqual(delayOf(aprobada, '2026-05-15'), { kind: 'client', days: 3 });
assert.equal(delayText(aprobada, '2026-05-15'), 'El cliente aprobó 3 días tarde');
assert.match(inheritedDelayText(inheritedDelay(artes, [aprobada, artes], '2026-05-15')!), /^El cliente aprobó «Portada» 3 días tarde\. Te queda 1 día\.$/);
// La demora fue nuestra: se envió dos días tarde y el cliente respondió ese mismo día
assert.deepEqual(delayOf({ ...aprobada, clientReview: { ...sent, sentAt: '2026-05-14T09:00:00-05:00' }, approvedAt: '2026-05-14T15:00:00-05:00' }, '2026-05-15'), { kind: 'approved', days: 2 });

// Proyecto: a tiempo no dice nada; cuando el cliente se pasa, lo dice de él
const project = { id: 'p', name: 'P', projectType: 'fixed_project', soldHours: 100, budgetedHours: 100, consumedHours: 0, deliverables: [], dependencies: [], reworkRounds: [], baselineEndDate: '2026-06-30', forecastEndDate: '2026-06-30', endDate: '2026-06-30' } as unknown as Parameters<typeof projectAlerts>[0];
assert.equal(projectAlerts(project, all, { todayIso: '2026-05-14' }).attention, null);
assert.equal(projectAlerts(project, all, { todayIso: '2026-05-15' }).attention?.text, 'El cliente debe la respuesta de «Portada»');

console.log('clientWait ok');
