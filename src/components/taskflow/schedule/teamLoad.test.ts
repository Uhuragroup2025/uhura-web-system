import assert from 'node:assert/strict';
import type { TaskItem } from '../types';

// Los datos de ejemplo se mueven con el calendario: el reloj se fija antes de cargarlos, para que la prueba no cambie de un día a otro
const today = '2026-12-29';
const RealDate = Date;
globalThis.Date = class extends RealDate {
  constructor(...args: unknown[]) { super(...((args.length ? args : [`${today}T10:00:00`]) as [string])); }
  static now() { return new RealDate(`${today}T10:00:00`).getTime(); }
} as DateConstructor;
const { buildLoadContext, suggestLoadRebalance } = await import('./teamLoadAdvisor');
const { reassign } = await import('./moveTask');
const { initialTasks, initialUsers } = await import('../mockData');
const id = 't-bs-8';
const suggest = (tasks: TaskItem[]) => suggestLoadRebalance({ projectTasks: tasks.filter((t) => t.id === id), allTasks: tasks, users: initialUsers, absences: [], todayIso: today })[0];
const patch = (p: Partial<TaskItem>) => initialTasks.map((t) => (t.id === id ? { ...t, ...p } : t));

// 12 h en un solo día hábil: no es la persona, son las fechas. Se propone la primera entrega en que le cabe
const s = suggest(initialTasks);
assert.equal(s.to, undefined);
assert.equal(s.fitsBy, '2027-01-05');
// Con otra persona sigue sin caber; con la entrega propuesta, la alerta se va
const task = initialTasks.find((t) => t.id === id)!;
const other = initialUsers.find((u) => u.name.startsWith('Diego Alejandro'))!;
const moved = reassign(task, { id: task.assignee!.id!, name: task.assignee!.name }, other);
assert.equal(suggest(patch(moved)).from, other.name);
assert.equal(suggest(patch({ dueDate: s.fitsBy })), undefined);
// Al cambiar de persona no queda nadie de antes en la tarea
assert.deepEqual(moved.assigneeIds, [other.id]);
// «Todo el mes» no propone entrega
assert.equal(suggest(patch({ spreadEvenly: true }))?.fitsBy, undefined);

// Mi Día: una tarea repartida (4 h para hoy) no vuelve a pedir lo que ya se registró hoy (§48.1)
const later = '2027-01-06';
const person = initialUsers.find((u) => u.status !== 'Inactive')!;
const split = { ...task, id: 'repartida', status: 'In Progress', completed: false, spreadEvenly: false, dependsOnTaskIds: undefined, dependencyTaskId: undefined, collaborators: [], assigneeAllocations: undefined, estimatedHours: undefined, budgetedHours: 10, consumedSeconds: 4 * 3600, assignee: { id: person.id, name: person.name, initials: '', avatarBg: '' }, assigneeIds: [person.id], scheduledDate: today, dueDate: later, plannedDay: today, plannedDayHours: 4, timeLogs: [{ id: 'hoy', taskId: 'repartida', userId: person.id, userName: person.name, durationSeconds: 4 * 3600, date: today }] } as unknown as TaskItem;
const agenda = buildLoadContext({ allTasks: [split], users: initialUsers, absences: [] }).agendaOf(person.id);
assert.equal(agenda.pendingByTask.get('repartida')?.get(today) || 0, 0);
assert.equal(Math.round(Array.from(agenda.pendingByTask.get('repartida')?.values() || []).reduce((a, b) => a + b, 0)), 6);
console.log('teamLoad ok');
