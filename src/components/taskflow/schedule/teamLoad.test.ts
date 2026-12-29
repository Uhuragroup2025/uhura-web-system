import assert from 'node:assert/strict';
import { suggestLoadRebalance } from './teamLoadAdvisor';
import { reassign } from './moveTask';
import { initialTasks, initialUsers } from '../mockData';
import type { TaskItem } from '../types';

const today = '2026-12-29';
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
console.log('teamLoad ok');
