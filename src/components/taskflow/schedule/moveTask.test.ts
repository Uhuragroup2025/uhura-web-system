import { isMovable, moveOutcome, ownersGone, placementOn, proposeSplit, reassign, roleMismatch, withoutOwners } from './moveTask';
import { planPersonAgenda, type AgendaTask } from './personalAgenda';
import { isScheduledForDay } from '../auth/taskVisibility';
import { agendaWork } from '../tasks/taskEngine';
import type { TaskItem, UserItem } from '../types';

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
check('entregada o terminada no se mueve; «Todo el mes» sí se puede pasar a otra persona', isMovable(task()) && !isMovable(task({ status: 'Review' })) && !isMovable(task({ completed: true })) && isMovable(task({ spreadEvenly: true })));

// «Todo el mes» (§48.7): toma una parte de cada día, no el día completo
const mes: AgendaTask = { id: 'm', hours: 5, start: MON, due: FRI, spread: true };
check('«Todo el mes»: 5 h en 5 días es 1 h por día', on(plan([mes]), 'm') === '01:1,02:1,03:1,04:1,05:1');
check('con una tarea de entrega el mismo día no hay horas de más ni alerta', (() => { const r = plan([mes, { ...a, hours: 5, due: MON }]); return r.byDay.get(MON) === 6 && r.late.length === 0; })());
check('si un día está lleno, su parte pasa a los otros y tampoco alerta', (() => { const r = plan([mes, { ...a, hours: 8, plannedDay: WED }]); return on(r, 'm') === '01:1,02:1,04:1.5,05:1.5' && r.late.length === 0; })());

// Rol (§48.8)
const person = (id: string, name: string, officialRole: string) => ({ id, name, email: `${id}@x.co`, status: 'Active', officialRole }) as unknown as UserItem;
const team = [person('o', 'Oscar', 'Front-End Dev'), person('l', 'Laura', 'Digital Designer'), person('e', 'Esmeralda', 'Content Creator'), person('z', 'Zoe', 'Content Creator')];
const textos = task({ budgetedRole: 'Content Creator' });
check('otro rol: avisa y propone a quien lo tiene y tiene más espacio', roleMismatch(textos, team[0], team, (id) => ({ e: 3, z: 9 }[id] || 0))?.best?.user.id === 'z');
check('otro rol y nadie con espacio: avisa sin proponer', (() => { const r = roleMismatch(textos, team[0], team, () => 0); return Boolean(r) && !r!.best; })());
check('no propone a quien ya la tenía', roleMismatch(textos, team[0], team, () => 5, 'e')?.best?.user.id === 'z');
check('su rol, un rol afín o una tarea sin rol: no pregunta', !roleMismatch(textos, team[2], team, () => 5) && !roleMismatch(task({ budgetedRole: 'Front-End Dev' }), team[1], team, () => 5) && !roleMismatch(task(), team[0], team, () => 5));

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

// Repartir (§48.1): el día queda con horas de más
const split = (mine: AgendaTask, others: AgendaTask[], day: string, todayIso = MON) => proposeSplit({
  taskId: mine.id, day, due: mine.due!, todayIso, before: plan([...others, mine], todayIso),
  simulate: (c) => plan([...others, { ...mine, plannedDay: c.day, plannedDayHours: c.dayHours, due: c.due || mine.due }], todayIso),
  overOn: (r, d) => (r.byDay.get(d) || 0) - 8
});
const said = (p: ReturnType<typeof split>) => p && `${p.dayHours ?? '-'}|${p.due?.slice(8) ?? '-'}|${p.parts.map((x) => `${x.day.slice(8)}:${Number(x.hours.toFixed(1))}`).join()}`;
check('horas elegidas ese día y el resto al siguiente', on(plan([{ ...a, plannedDay: MON, plannedDayHours: 1.5 }]), 'a') === '01:1.5,02:2.5');
check('lo ya trabajado hoy cuenta en la parte de hoy', on(plan([{ ...a, loggedHours: 1, actualByDay: new Map([[MON, 1]]), plannedDay: MON, plannedDayHours: 1.5 }]), 'a') === '01:0.5,02:2.5');
check('si el día repartido ya pasó, sigue lo que falta', on(plan([{ ...a, plannedDay: MON, plannedDayHours: 1 }], TUE), 'a') === '02:4');
check('vencida y repartida: no se apila', on(plan([{ ...a, due: '2027-01-20', start: '2027-01-20', plannedDay: MON, plannedDayHours: 2 }]), 'a') === '01:2,02:2');
check('10 h que se entregan ese día: 8 h y 2 h, y se corre la entrega', said(split({ ...a, hours: 10, due: MON }, [], MON)) === '8|02|01:8,02:2');
check('no le quita el día a otra que se entrega hoy', said(split({ ...a, hours: 4, due: MON }, [{ ...full, hours: 5 }], MON)) === '3|02|01:3,02:1');
check('si ese día no cabe nada, propone pasarla completa', said(split({ ...a, hours: 4, due: MON }, [{ ...full, hours: 8 }], MON)) === '-|02|02:4');

// Con tiempo registrado hoy, lo que dice el aviso es lo que queda al guardarla
const conTiempo: AgendaTask = { id: 'b', hours: 10, loggedHours: 1, start: MON, due: MON, actualByDay: new Map([[MON, 1]]) };
const hoy4: AgendaTask = { id: 'h', hours: 4, start: MON, due: MON, priority: 'high' };
const agendaCon = (c: { day?: string; dayHours?: number; due?: string } = {}) => planPersonAgenda([hoy4, { ...conTiempo, plannedDay: c.day, plannedDayHours: c.dayHours, due: c.due || MON }], { capacityOf: () => 8, todayIso: MON, workedToday: 1 });
const pConTiempo = proposeSplit({ taskId: 'b', day: MON, due: MON, todayIso: MON, doneThatDay: 1, before: planPersonAgenda([hoy4], { capacityOf: () => 8, todayIso: MON, workedToday: 1 }), simulate: agendaCon, overOn: (r, d) => (r.byDay.get(d) || 0) + (d === MON ? r.spentToday : 0) - 8 })!;
check('repartir con tiempo registrado hoy: guardada queda como dice el aviso', (() => {
  const saved = agendaCon({ day: pConTiempo.day, dayHours: pConTiempo.dayHours, due: pConTiempo.due }).pendingByTask.get('b')!;
  return pConTiempo.parts.length > 1 && pConTiempo.parts[0].day === MON && pConTiempo.parts.every((x) => Math.abs((saved.get(x.day) || 0) - x.hours) < 0.02) && saved.size === pConTiempo.parts.length;
})());

check('un ajuste ocupa sus horas, no lo que sobró de la tarea', (() => { const w = agendaWork(task({ budgetedHours: 6, consumedSeconds: 7 * 3600, adjustment: { hours: 2, loggedBefore: 6 } })); return w.hours === 2 && w.logged === 1; })());

// Lo que dice el aviso es lo que se guarda (§58)
const lleno = (d: string, hours = 8): AgendaTask => ({ id: `lleno${d}`, hours, start: MON, due: d, plannedDay: d });
const igual = (mine: AgendaTask, others: AgendaTask[], day: string) => {
  const p = split(mine, others, day);
  if (!p) return false;
  const saved = plan([...others, { ...mine, plannedDay: p.day, plannedDayHours: p.dayHours, due: p.due || mine.due }]).pendingByTask.get(mine.id)!;
  return saved.size === p.parts.length && p.parts.every((x) => near(saved.get(x.day), x.hours));
};
const near = (x: number | undefined, y: number) => Math.abs((x || 0) - y) < 0.05;
const seis = { ...a, id: 'z', hours: 6, due: FRI, priority: 'medium' };
check('día lleno: pasa completa al siguiente, con las horas que quedan guardadas', igual(seis, [lleno(THU), lleno(MON, 5), lleno(TUE, 5), lleno(WED, 5)], THU) && said(split(seis, [lleno(THU)], THU)) === '-|-|05:6');
check('día lleno y tarea larga: el reparto dicho es el guardado', igual({ ...seis, hours: 10, due: '2027-02-12' }, [lleno(MON), lleno(TUE), lleno(WED), lleno(THU)], THU));
check('si después no hay espacio, propone un día anterior', said(split({ ...seis, due: THU }, [lleno(THU)], THU)) === '-|-|01:6');

// Quien ya no está (§58)
const eva = { id: 'e', name: 'Eva Ríos', status: 'Inactive' } as UserItem; const teo = { id: 't', name: 'Teo Gil', status: 'Active' } as UserItem;
const idOf = (p: { id?: string; name?: string }) => p.id || [eva, teo].find((u) => u.name === p.name)?.id || '';
const suya = { ...task({}), assignee: { id: 'e', name: 'Eva Ríos' }, assigneeIds: ['e'], collaborators: [] } as unknown as TaskItem;
check('de alguien inactivo: queda sin responsable', ownersGone(suya, [eva, teo], idOf) && !ownersGone({ ...suya, assigneeIds: ['e', 't'] }, [eva, teo], idOf));
check('al pasarla, la persona anterior ya no cuenta', reassign(withoutOwners(suya), null, teo).assigneeIds?.join() === 't');

if (fails) { console.error(`${fails} fallas`); process.exit(1); }
