import { isMovable, moveOutcome, placementOn, reassign } from './moveTask';
import { planPersonAgenda, type AgendaTask } from './personalAgenda';
import { isScheduledForDay } from '../auth/taskVisibility';
import { agendaWork } from '../tasks/taskEngine';
import type { TaskItem } from '../types';

let fails = 0;
const check = (name: string, ok: boolean) => { if (!ok) { fails++; console.error('✗', name); } else console.log('✓', name); };
const MON = '2027-02-01'; const TUE = '2027-02-02'; const WED = '2027-02-03'; const THU = '2027-02-04'; const FRI = '2027-02-05';
const plan = (tasks: AgendaTask[], todayIso = MON) => planPersonAgenda(tasks, { capacityOf: () => 8, todayIso });
const on = (r: ReturnType<typeof plan>, id: string) => Array.from(r.byTask.get(id)?.entries() || []).sort().map(([d, h]) => `${d.slice(8)}:${Number(h.toFixed(1))}`).join();

const a: AgendaTask = { id: 'a', hours: 4, start: MON, due: FRI, priority: 'low' };
const urgent: AgendaTask = { id: 'u', hours: 6, start: MON, due: FRI, priority: 'urgent' };
check('sin día elegido, lo urgente va primero', on(plan([a, urgent]), 'u') === '01:6');
check('la que se mueve queda en su día aunque sea de prioridad baja', on(plan([{ ...a, plannedDay: WED }, urgent]), 'a') === '03:4');
check('al ponerla hoy, corre a la que no estaba puesta a mano', on(plan([{ ...a, plannedDay: MON }, urgent]), 'u') === '01:2.4,02:3.6');
check('no se apilan 10 h: 8 h ese día y 2 h el siguiente', on(plan([{ ...a, hours: 10, plannedDay: TUE }]), 'a') === '02:8,03:2');
check('nunca se pasa de la entrega: lo que falta queda el último día y se avisa', (() => { const r = plan([{ ...a, hours: 10, due: TUE, plannedDay: TUE }]); return on(r, 'a') === '02:10' && r.late[0].missingHours === 2; })());
check('vencida y puesta el martes: sigue el miércoles y sigue vencida', (() => { const r = plan([{ ...a, hours: 9, due: '2027-01-20', start: '2027-01-20', plannedDay: TUE }]); return on(r, 'a') === '02:8,03:1' && r.late[0].overdue; })());
check('si el día elegido ya pasó, vuelve a la regla normal', on(plan([{ ...a, plannedDay: MON }], WED), 'a') === '03:4');
check('adelantada antes de su inicio y sin terminar: sigue en curso', on(plan([{ ...a, start: THU, plannedDay: MON }], TUE), 'a') === '02:4');

const task = (extra: Partial<TaskItem> = {}) => ({ id: 't', title: 'T', status: 'To Do', completed: false, scheduledDate: MON, dueDate: THU, assignee: { id: 'a', name: 'Ana', initials: 'A', avatarBg: '#000' }, ...extra }) as TaskItem;
check('Mi Día: hoy sale lo que se puso hoy', isScheduledForDay(task({ scheduledDate: THU, plannedDay: MON }), MON));
check('Mi Día: lo que se pasó al miércoles ya no es de hoy', !isScheduledForDay(task({ plannedDay: WED }), MON) && isScheduledForDay(task({ plannedDay: WED }), WED));
check('Mi Día: al día siguiente sigue en curso', isScheduledForDay(task({ plannedDay: WED }), THU));

const place = (t: TaskItem, d: string, dayOff = false, allTasks: TaskItem[] = [t]) => placementOn(t, d, { todayIso: TUE, allTasks, dayOff });
check('no se pone en el pasado ni en un día libre', place(task(), MON) === 'past' && place(task(), WED, true) === 'off');
check('hasta la entrega se puede; después se pregunta', place(task(), THU) === 'ok' && place(task(), FRI) === 'after-due');
check('una vencida se puede poner cualquier día', place(task({ dueDate: MON }), FRI) === 'ok');
const previa = task({ id: 'p', dueDate: WED });
check('si espera a otra, no antes de que esa termine', place(task({ dependsOnTaskIds: ['p'] }), WED, false, [previa]) === 'waiting' && place(task({ dependsOnTaskIds: ['p'] }), THU, false, [previa]) === 'ok');
check('entregada, terminada o «Todo el mes» no se mueve', isMovable(task()) && !isMovable(task({ status: 'Review' })) && !isMovable(task({ completed: true })) && !isMovable(task({ spreadEvenly: true })));

const cami = { id: 'c', name: 'Camilo' }; const ana = { id: 'a', name: 'Ana' };
const r1 = reassign(task({ assigneeIds: ['a'], assigneeAllocations: [{ userId: 'a', userName: 'Ana', estimatedHours: 3 }] }), ana, cami);
check('cambia el responsable, sus ids y sus horas', r1.assignee?.name === 'Camilo' && r1.assigneeIds?.join() === 'c' && r1.assigneeAllocations?.[0].userId === 'c');
const conApoyo = task({ assigneeIds: ['a', 'b'], collaborators: [{ name: 'Beto', initials: 'B', avatarBg: '#000' }] as TaskItem['collaborators'] });
const r2 = reassign(conApoyo, { id: 'b', name: 'Beto' }, cami);
check('si la hacía como apoyo, el responsable no cambia', r2.assignee?.name === 'Ana' && r2.collaborators?.[0].name === 'Camilo' && r2.assigneeIds?.join() === 'a,c');
const r3 = reassign(conApoyo, ana, { id: 'b', name: 'Beto' });
check('si pasa a quien ya apoyaba, no queda dos veces', r3.assignee?.name === 'Beto' && r3.collaborators?.length === 0 && r3.assigneeIds?.join() === 'b');
check('sin responsable: queda con quien la recibe', reassign(task({ assignee: { name: 'Sin asignar', initials: '', avatarBg: '' } }), null, cami).assigneeIds?.join() === 'c');

const full: AgendaTask = { id: 'f', hours: 6, start: MON, due: MON, priority: 'high' };
const out = moveOutcome(plan([full, a]), plan([full, { ...a, hours: 8, plannedDay: MON }]), 'a', MON);
check('dice qué tarea deja de alcanzar', out.landed === MON && out.pushed.map((p) => p.id).join() === 'f');

check('un ajuste ocupa sus horas, no lo que sobró de la tarea', (() => { const w = agendaWork(task({ budgetedHours: 6, consumedSeconds: 7 * 3600, adjustment: { hours: 2, loggedBefore: 6 } })); return w.hours === 2 && w.logged === 1; })());

if (fails) { console.error(`${fails} fallas`); process.exit(1); }
