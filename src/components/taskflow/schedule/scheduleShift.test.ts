import { applyShift, applyShiftToTasks, lateInputs, minShift, planDaysShift, planEditedSteps, planLateInputs, planReceivedInput } from './scheduleShift';
import { buildExistingLoad } from './scheduleEngine';
import type { ProjectSummaryItem, TaskItem } from '../types';

let fails = 0;
const check = (name: string, ok: boolean, got?: unknown) => { if (!ok) { fails++; console.error('✗', name, got ?? ''); } else console.log('✓', name); };
const T = '2026-12-29'; // martes
const steps = [
  { id: 'd1', name: 'Diseño', productionDays: 5, qaDays: 0, rounds: [] },
  { id: 'd2', name: 'Tienda', productionDays: 6, qaDays: 1, rounds: [{ label: 'Staging', kind: 'approval' as const, reviewDays: 2, adjustDays: 1 }] },
  { id: 'd3', name: 'Publicación', productionDays: 2, qaDays: 0, rounds: [] }
];
const project = {
  id: 'p', name: 'Tienda', projectType: 'fixed_project', startDate: '2026-11-23', endDate: '2026-12-16', baselineEndDate: '2026-12-16', forecastEndDate: '2026-12-16', isKickedOff: true,
  phaseSteps: steps,
  dependencies: [{ id: 'x', projectId: 'p', deliverableId: 'd2', title: 'Credenciales', type: 'access', ownerType: 'client', followUpOwnerUserId: 'u', requestedAt: '2026-11-23', expectedDate: '2026-11-30', status: 'pending', blocking: true }],
  deliverables: [
    { id: 'd1', projectId: 'p', name: 'Diseño', order: 1, status: 'in_progress', startDate: '2026-11-23', dueDate: '2026-11-27', roleBudgets: [] },
    { id: 'd2', projectId: 'p', name: 'Tienda', order: 2, status: 'pending', startDate: '2026-11-30', dueDate: '2026-12-14', roleBudgets: [] },
    { id: 'd3', projectId: 'p', name: 'Publicación', order: 3, status: 'pending', startDate: '2026-12-15', dueDate: '2026-12-16', roleBudgets: [] }
  ]
} as unknown as ProjectSummaryItem;
const task = (id: string, deliverableId: string, scheduledDate: string, dueDate: string, extra: Partial<TaskItem> = {}) =>
  ({ id, title: id, deliverableId, projectId: 'p', status: 'To Do', completed: false, scheduledDate, dueDate, budgetedHours: 6, consumedSeconds: 0, assignee: { name: id === 'atrasada' || id === 'atrasada2' ? 'Laura' : `P-${id}` }, ...extra }) as TaskItem;
const tasks = [
  task('hecha', 'd1', '2026-11-23', '2026-11-24', { status: 'Done', completed: true }),
  task('revision', 'd1', '2026-11-24', '2026-11-25', { status: 'Review' }),
  task('atrasada', 'd1', '2026-11-25', '2026-11-26'),
  task('atrasada2', 'd1', '2026-11-26', '2026-11-27'),
  task('vigente', 'd1', '2027-01-07', '2027-01-08'),
  task('montaje', 'd2', '2026-11-30', '2026-12-03'),
  task('encurso', 'd2', '2026-12-28', '2026-12-30', { status: 'In Progress', plannedDay: T }),
  task('publicar', 'd3', '2026-12-15', '2026-12-16')
];
const capacityOf = (moving: TaskItem[]) => ({
  assigneeOf: (id: string) => moving.find((t) => t.id === id)?.assignee?.name,
  existingLoad: buildExistingLoad(tasks, new Set(moving.map((t) => t.id))),
  dailyCapacity: 8
});
const input = { project, tasks, todayIso: T, capacityOf };

check('cuenta los días hábiles de atraso', lateInputs(project, T)[0].daysLate === 19, lateInputs(project, T)[0].daysLate);
const s = planLateInputs(input)!;
const after = applyShift(project, s, { cause: 'client_input_delay', dependencyId: 'x', nowIso: `${T}T10:00:00Z` });
const moved = applyShiftToTasks(tasks, s);
const get = (id: string, list = moved) => list.find((t) => t.id === id)!;
const pend = (l: TaskItem[]) => l.filter((t) => !t.completed && t.status !== 'Review');
const del = (id: string, p = after) => p.deliverables!.find((d) => d.id === id)!;

check('el entregable frenado arranca el día hábil siguiente', del('d2').startDate === '2026-12-30', del('d2'));
check('lo que sigue también se corre y la entrega es el último día', del('d3').startDate! > del('d2').dueDate! && after.forecastEndDate === del('d3').dueDate && after.endDate === after.forecastEndDate);
check('el entregable anterior no cambia', del('d1').dueDate === '2026-11-27');
check('la línea base no se mueve', after.baselineEndDate === '2026-12-16');
check('las tareas se mueven con su entregable', get('montaje').scheduledDate! >= '2026-12-30' && get('publicar').dueDate! <= after.forecastEndDate! && get('publicar').scheduledDate! >= del('d3').startDate!);
check('lo terminado y lo entregado no se tocan', get('hecha') === tasks[0] && get('revision') === tasks[1]);
check('ninguna pendiente queda con entrega pasada', pend(moved).every((t) => t.dueDate! >= T));
check('la atrasada de otro entregable va desde hoy', get('atrasada').scheduledDate === T);
check('dos atrasadas de la misma persona no se montan', get('atrasada2').dueDate! > T, get('atrasada2').dueDate);
check('la que tenía fecha vigente en otro entregable no cambia', get('vigente') === tasks[4]);
check('lo que ya empezó conserva su inicio y suelta el día elegido', get('encurso').scheduledDate === '2026-12-28' && get('encurso').plannedDay === undefined);
check('queda en el historial como atraso del cliente', after.scheduleHistory!.length === 1 && after.scheduleHistory![0].cause === 'client_input_delay' && after.scheduleHistory![0].dependencyId === 'x');

const again = planLateInputs({ ...input, project: after, tasks: moved })!;
check('repetirlo el mismo día no suma nada', again.changes === false && again.deliveryTo === after.forecastEndDate, again);
const tomorrow = planLateInputs({ ...input, project: after, tasks: moved, todayIso: '2026-12-30' })!;
check('al otro día suma solo un día hábil', tomorrow.changes && tomorrow.deliveryTo > after.forecastEndDate! && del('d2', applyShift(after, tomorrow, { cause: 'client_input_delay', nowIso: 'n' })).startDate === '2026-12-31');

const own = planLateInputs({ ...input, ends: { d2: '2027-01-20' } })!;
const ownD = (id: string) => own.patch.deliverables!.find((d) => d.id === id)!;
check('fecha a mano en un entregable: queda ese día y lo que sigue se corre', ownD('d2').dueDate === '2027-01-20' && ownD('d3').startDate === '2027-01-21' && own.deliveryTo === ownD('d3').dueDate, [ownD('d2'), ownD('d3')]);
check('fecha a mano: sus tareas van con ella', own.taskDates.publicar.scheduledDate >= '2027-01-21' && own.taskDates.publicar.dueDate <= own.deliveryTo);
const late = planLateInputs({ ...input, ends: { delivery: '2027-01-29' } })!;
check('entrega a mano: solo se corre el último entregable', late.deliveryTo === '2027-01-29' && late.patch.deliverables![1].dueDate === del('d2').dueDate, [late.deliveryTo, late.patch.deliverables]);
check('entrega a mano: se guarda y no vuelve a pedir nada ese día', planLateInputs({ ...input, project: applyShift(project, late, { cause: 'client_input_delay', nowIso: 'n' }), tasks: applyShiftToTasks(tasks, late) })!.changes === false);
check('una fecha antes de lo que cabe no se aplica', planLateInputs({ ...input, ends: { delivery: '2026-12-31', d2: '2026-12-30' } })!.deliveryTo === s.deliveryTo);
check('un día no hábil pasa al siguiente hábil', planLateInputs({ ...input, ends: { delivery: '2027-01-30' } })!.deliveryTo === '2027-02-01');

const rec = (at: string) => after.dependencies!.map((d) => ({ ...d, status: 'received' as const, receivedAt: at, shiftsSchedule: true }));
check('si llega el día que se contó, ya no corre nada', planReceivedInput({ ...input, project: after, tasks: moved }, rec(T))!.changes === false);
const r = planReceivedInput(input, project.dependencies!.map((d) => ({ ...d, status: 'received' as const, receivedAt: T, shiftsSchedule: true })))!;
check('recibido tarde da lo mismo que contar con que llega hoy', r.deliveryTo === s.deliveryTo && JSON.stringify(r.taskDates) === JSON.stringify(s.taskDates));

check('a mano: mínimo de días para no entregar en el pasado', minShift(project, tasks.filter((t) => t.id !== 'vigente' && t.id !== 'encurso'), T).days === 8);
const m = planDaysShift(input, 10)!;
const mp = applyShift(project, m, { cause: 'scope_change', nowIso: 'n' });
check('a mano: el mínimo cuenta la última tarea pendiente', minShift(project, tasks, T).lastTask === '2027-01-08');
check('a mano: la entrega corre justo esos días', mp.scheduleHistory![0].deltaBusinessDays === 10 && mp.deliverables!.find((d) => d.id === 'd3')!.dueDate === mp.forecastEndDate, [mp.forecastEndDate, mp.deliverables]);
check('a mano: también mueve tareas y ninguna queda en el pasado', pend(applyShiftToTasks(tasks, m)).every((t) => t.dueDate! >= T) && m.tasks.length >= 4);
check('a mano: no reescribe lo que ya pasó', mp.deliverables![0].dueDate === '2026-11-27' && m.milestones.every((x) => x.to >= T), m.milestones);
check('a mano: lo planeado para después de la entrega no se corre dos veces', !m.taskDates.vigente);
const m2 = planDaysShift({ ...input, project: mp, tasks: applyShiftToTasks(tasks, m) }, 3)!;
check('a mano dos veces: suma los días de las dos', applyShift(mp, m2, { cause: 'other', nowIso: 'n' }).scheduleHistory![0].deltaBusinessDays === 3 && m2.milestones.length > 0);

const bare = { ...project, phaseSteps: undefined } as ProjectSummaryItem;
const b = planLateInputs({ ...input, project: bare })!;
const bp = applyShift(bare, b, { cause: 'client_input_delay', nowIso: 'n' });
check('sin pasos: también se puede elegir la entrega', planLateInputs({ ...input, project: bare, ends: { delivery: '2027-02-10' } })!.deliveryTo === '2027-02-10');
check('sin pasos: corre los días de atraso y no los repite', bp.scheduleHistory![0].deltaBusinessDays === 19 && planLateInputs({ ...input, project: bp, tasks: applyShiftToTasks(tasks, b) })!.changes === false);

const e = planEditedSteps(input, steps.map((x) => ({ ...x, productionDays: x.id === 'd3' ? 30 : x.productionDays })))!;
check('cronograma editado: tampoco deja tareas en el pasado', pend(applyShiftToTasks(tasks, e)).every((t) => t.dueDate! >= T) && e.patch.phaseSteps![2].productionDays === 30);
const agreed = { ...project, dependencies: project.dependencies!.map((d) => ({ ...d, expectedDate: '2027-01-12' })) };
const ag = planEditedSteps({ ...input, project: agreed }, steps)!;
check('nueva fecha acordada con el cliente: también mueve los entregables', ag.patch.deliverables![1].startDate === '2027-01-12' && ag.deliveryTo > '2027-01-12');
check('sin insumos atrasados no hay nada que recalcular', planLateInputs({ ...input, project: { ...project, dependencies: [] } }) === null);

if (fails) process.exit(1);
