import assert from 'node:assert/strict';
import type { ProjectDeliverable, TaskItem } from '../types';
import { buildFeeCycles, monthStartDate } from './feeCycles';
import { autoPrepareMonth, autoRows, buildMonthRows, createMonth, deliverablesInMonth, isOtherMonthName, monthDeliverableName, monthPlanProblem, monthToPrepare, renameMonth, sameDayIn } from './monthPlan';

const cyclesAt = (todayIso: string, start = '2026-12-01') => buildFeeCycles({ contractStartDate: start, periods: [{ months: 6, monthlyHours: 40 }], tasks: [], todayIso });
const user = (id: string, name: string, status = 'Active') => ({ id, name, status, initials: 'X', avatarBg: '', jobTitle: '' }) as any;
const users = [user('a', 'Ana'), user('b', 'Beto'), user('z', 'Zoe', 'Inactive')];
const task = (id: string, extra: Partial<TaskItem> = {}): TaskItem => ({
  id, title: id, projectId: 'p', projectName: 'P', deliverableId: 'd1', frente: 'Parrilla', status: 'Done', completed: true, priority: 'Medium',
  assignee: { id: 'a', name: 'Ana' }, budgetedHours: 4, consumedSeconds: 3600, timeLogs: [{ id: 'l' }], messages: [{ id: 'm' }], ...extra
} as unknown as TaskItem);
const dels = [{ id: 'd1', projectId: 'p', name: 'Parrilla', order: 1, status: 'in_progress', roleBudgets: [] }, { id: 'd2', projectId: 'p', name: 'Enero 2027', order: 2, status: 'in_progress', roleBudgets: [] }] as ProjectDeliverable[];
const jan = cyclesAt('2027-01-25');
const [dic, ene, feb] = jan;

// Nombres con el mes
assert.equal(renameMonth('Weekly enero 2027', '2027-01', '2027-02'), 'Weekly febrero 2027');
assert.equal(renameMonth('Enero 2027', '2027-01', '2027-02'), 'Febrero 2027');
assert.equal(renameMonth('Cierre de diciembre de 2026', '2026-12', '2027-01'), 'Cierre de enero de 2027');
assert.equal(renameMonth('Plan 2027 de Eneroz', '2027-01', '2027-02'), 'Plan 2027 de Eneroz');

assert.equal(isOtherMonthName('Capacitaciones · Enero 2027', '2027-02'), true);
assert.equal(isOtherMonthName('Capacitaciones · Enero 2027', '2027-01'), false);
assert.equal(isOtherMonthName('Campaña de diciembre', '2027-02'), false);

// Fechas: mismo día; si no se trabaja, el siguiente hábil, sin salirse del mes
assert.equal(sameDayIn('2027-01-14', ene, feb), '2027-02-15'); // domingo 14 → lunes 15
assert.equal(sameDayIn('2026-12-10', dic, ene), '2027-01-12'); // domingo 10 y lunes 11 festivo → martes 12
assert.equal(sameDayIn('2027-01-29', ene, feb), '2027-02-26'); // último hábil → último hábil
assert.equal(sameDayIn('2026-12-01', dic, ene), '2027-01-04'); // 1 de enero, viernes festivo
// Contrato desde el 23
const odd = cyclesAt('2027-01-25', '2026-11-23');
assert.equal(sameDayIn('2026-12-02', odd[0], odd[1]), '2027-01-04');
assert.equal(sameDayIn('2026-11-25', odd[0], odd[1]), '2026-12-28'); // Navidad es viernes

// Cuándo toca
const inJan = [task('t1', { cycleKey: '2027-01', scheduledDate: '2027-01-12', dueDate: '2027-01-14' })];
assert.equal(monthToPrepare(jan, inJan, [], '2026-12-01', '2027-01-25')?.monthKey, '2027-02');
assert.equal(monthToPrepare(cyclesAt('2027-01-10'), inJan, [], '2026-12-01', '2027-01-10'), null); // falta mucho
assert.equal(monthToPrepare(jan, inJan, ['2027-02'], '2026-12-01', '2027-01-25'), null); // ya se preparó
assert.equal(monthToPrepare(cyclesAt('2027-02-03'), inJan, [], '2026-12-01', '2027-02-03')?.monthKey, '2027-02'); // empezó sin preparar
// Una tarea suelta en febrero no lo da por preparado antes de empezar
assert.equal(monthToPrepare(jan, [...inJan, task('x', { cycleKey: '2027-02' })], [], '2026-12-01', '2027-01-25')?.monthKey, '2027-02');

const tasks = [
  task('copys-dic', { title: 'Copys', cycleKey: '2026-12', scheduledDate: '2026-12-10', dueDate: '2026-12-14' }),
  task('viejo', { title: 'Informe anual', cycleKey: '2026-12', scheduledDate: '2026-12-10', dueDate: '2026-12-14' }),
  task('copys', { title: 'Copys', cycleKey: '2027-01', scheduledDate: '2027-01-12', dueDate: '2027-01-14' }),
  task('piezas', { title: 'Piezas', cycleKey: '2027-01', scheduledDate: '2027-01-18', dueDate: '2027-01-20', repeatsMonthly: true, dependsOnTaskIds: ['copys', 'suelta'], assignee: { id: 'z', name: 'Zoe' } as any }),
  task('suelta', { title: 'Campaña de lanzamiento', cycleKey: '2027-01', scheduledDate: '2027-01-18', dueDate: '2027-01-20' }),
  task('w1', { title: 'Curso', cycleKey: '2027-01', deliverableId: 'd2', frente: 'Enero 2027', repeatsMonthly: true, spreadEvenly: true, participantGroupId: 'g', budgetedHours: 2 }),
  task('w2', { title: 'Curso', cycleKey: '2027-01', deliverableId: 'd2', frente: 'Enero 2027', repeatsMonthly: true, spreadEvenly: true, participantGroupId: 'g', budgetedHours: 2, assignee: { id: 'b', name: 'Beto' } as any }),
  task('compromiso', { cycleKey: '2027-01', meetingId: 'm' }),
  task('ajuste', { cycleKey: '2027-01', isRework: true } as any)
];
const plan = buildMonthRows({ tasks, cycles: jan, target: feb, deliverables: dels, users, contractStart: '2026-12-01', todayIso: '2027-01-25' });
const row = (title: string) => plan.rows.find((r) => r.title === title)!;
assert.equal(plan.base?.monthKey, '2027-01');
// «Copys» ya venía de diciembre: marcada. La campaña es nueva de enero: sin marcar. Lo viejo queda aparte
assert.deepEqual(plan.rows.map((r) => [r.title, r.selected, r.older]), [['Copys', true, false], ['Piezas', true, false], ['Campaña de lanzamiento', false, false], ['Curso', true, false], ['Informe anual', false, true]]);
assert.deepEqual([row('Copys').start, row('Copys').due], ['2027-02-12', '2027-02-15']);
assert.equal(row('Piezas').personId, '');
assert.equal(row('Piezas').personLeft, 'Zoe');
assert.equal(row('Curso').peopleLabel, '2 personas');
assert.equal(row('Curso').deliverableName, 'Febrero 2027');
assert.equal(autoRows(plan.rows).length, 3);

// Crear
const made = createMonth({ rows: plan.rows, tasks, target: feb, users, projectId: 'p', deliverables: dels });
assert.equal(made.created.length, 4);
assert.equal(made.placed.length, 0);
assert.equal(new Set(made.created.map((t) => t.id)).size, 4);
const newCopys = made.created.find((t) => t.title === 'Copys')!;
const newPiezas = made.created.find((t) => t.title === 'Piezas')!;
assert.equal(newCopys.cycleKey, '2027-02');
assert.equal(newCopys.repeatsMonthly, true);
assert.deepEqual([newCopys.status, newCopys.completed, newCopys.consumedSeconds, newCopys.timeLogs, newCopys.messages], ['To Do', false, 0, [], []]);
assert.deepEqual(newPiezas.dependsOnTaskIds, [newCopys.id]); // la que no se eligió ya no la frena
assert.equal(newPiezas.assignee?.name, 'Sin asignar');
const febDel = made.deliverables.find((d) => d.name === 'Febrero 2027')!;
assert.equal(made.deliverables.length, 3);
const curso = made.created.filter((t) => t.title === 'Curso');
assert.deepEqual(curso.map((t) => [t.deliverableId, t.assignee?.name, t.scheduledDate, t.dueDate]), [[febDel.id, 'Ana', '2027-02-01', '2027-02-26'], [febDel.id, 'Beto', '2027-02-01', '2027-02-26']]);
assert.equal(curso[0].participantGroupId, curso[1].participantGroupId);
assert.notEqual(curso[0].participantGroupId, 'g');

// Preparar otra vez no ofrece lo que ya está; en marzo, lo que se saltó sigue disponible
const again = buildMonthRows({ tasks: [...tasks, ...made.created], cycles: jan, target: feb, deliverables: made.deliverables, users, contractStart: '2026-12-01', todayIso: '2027-01-25' });
assert.deepEqual(again.rows.map((r) => r.title), ['Campaña de lanzamiento', 'Informe anual']);
assert.equal(again.already.count, 4);
const mar = cyclesAt('2027-02-25')[3];
const next = buildMonthRows({ tasks: [...tasks, ...made.created], cycles: jan, target: mar, deliverables: made.deliverables, users, contractStart: '2026-12-01', todayIso: '2027-02-25' });
assert.deepEqual(next.rows.filter((r) => r.selected).map((r) => [r.title, r.deliverableName]), [['Copys', 'Parrilla'], ['Piezas', 'Parrilla'], ['Curso', 'Marzo 2027']]);
assert.deepEqual(next.rows.filter((r) => r.older).map((r) => r.title), ['Campaña de lanzamiento', 'Informe anual']);

// Mes ya empezado: nada nace vencido
const late = buildMonthRows({ tasks, cycles: cyclesAt('2027-02-17'), target: cyclesAt('2027-02-17')[2], deliverables: dels, users, contractStart: '2026-12-01', todayIso: '2027-02-17' });
assert.deepEqual([late.rows[0].start, late.rows[0].due], ['2027-02-17', '2027-02-17']);

// Primer mes: las del alcance entran con las fechas del plan, sin duplicarse
const scope = [task('s1', { status: 'todo', completed: false, date: '', timeLogs: [] } as any), task('s2', { status: 'todo', completed: false, date: '', spreadEvenly: true } as any)];
const first = buildMonthRows({ tasks: scope, cycles: jan, target: dic, deliverables: dels, users, contractStart: '2026-12-01', todayIso: '2026-12-01', suggested: { s1: { scheduledDate: '2026-12-03', dueDate: '2026-12-04' } } });
assert.equal(first.base, null);
assert.deepEqual(first.rows.map((r) => [r.selected, r.start, r.due]), [[true, '2026-12-03', '2026-12-04'], [true, '2026-12-01', '2026-12-31']]);
const started = createMonth({ rows: first.rows.map((r) => (r.id === 's2' ? { ...r, selected: false } : r)), tasks: scope, target: dic, users, projectId: 'p', deliverables: dels });
assert.deepEqual(started.placed.map((t) => [t.id, t.cycleKey]), [['s1', '2026-12']]);

// Primer mes: las fechas que ya puso quien lidera se conservan (§72.1)
const kept = (dated: Record<string, { scheduledDate: string; dueDate: string }>, calendar?: 'CO' | 'MX') => buildMonthRows({ tasks: scope, cycles: jan, target: dic, deliverables: dels, users, contractStart: '2026-12-01', todayIso: '2026-12-01', suggested: { s1: { scheduledDate: '2026-12-03', dueDate: '2026-12-04' } }, dated, calendar }).rows[0];
const s1 = (scheduledDate: string, dueDate: string) => { const r = kept({ s1: { scheduledDate, dueDate } }); return [r.start, r.due, r.keepsDates]; };
assert.deepEqual(s1('2026-12-15', '2026-12-17'), ['2026-12-15', '2026-12-17', true]);
// Va de noviembre a mayo: queda solo la parte de este mes, y el siguiente nace como otra
assert.deepEqual(s1('2026-11-01', '2027-05-31'), ['2026-12-01', '2026-12-31', true]);
// Era de otro mes: toma la fecha que propone el plan
assert.deepEqual(s1('2026-10-05', '2026-10-09'), ['2026-12-03', '2026-12-04', false]);
// Festivos de México: febrero empieza el martes 2; con los de Colombia, el lunes 1
const firstInFeb = (calendar?: 'CO' | 'MX') => buildMonthRows({ tasks, cycles: cyclesAt('2027-01-20'), target: feb, deliverables: dels, users, contractStart: '2026-12-01', todayIso: '2027-01-20', calendar }).rows.map((r) => r.start).sort()[0];
assert.ok(firstInFeb('MX') >= '2027-02-02');

// Qué falta
assert.equal(monthPlanProblem(plan.rows.map((r) => ({ ...r, selected: false })), feb), 'Elige al menos una tarea.');
assert.match(monthPlanProblem(plan.rows.map((r) => ({ ...r, due: '2027-03-02' })), feb), /se salen de febrero/);
assert.equal(monthPlanProblem(plan.rows, feb), '');

// Entregables del mes: preparado, solo los elegidos; sin preparar, los que no son de otro mes
const byMonth = { projectType: 'fee_monthly' as const, contractStartDate: '2026-12-01', isKickedOff: true, deliverables: [...made.deliverables, { ...made.deliverables[0], id: 'sin-uso', name: 'Compromisos' }, { ...made.deliverables[0], id: 'a-mano', name: 'Taller', monthKey: '2027-02' }] };
const seen = (month: string, preparedMonths: string[]) => deliverablesInMonth({ ...byMonth, preparedMonths }, month, [...tasks, ...made.created]).map((d) => d.name);
assert.deepEqual(seen('2027-02', ['2027-02']), ['Parrilla', 'Febrero 2027', 'Taller']);
assert.deepEqual(seen('2027-03', []), ['Parrilla', 'Compromisos']);
assert.equal(deliverablesInMonth({ ...byMonth, projectType: 'fixed_project' }, '2027-02', []).length, byMonth.deliverables.length);
assert.equal(monthDeliverableName([{ name: 'Parrilla' }, { name: 'Diciembre 2026' }], '2027-01'), 'Enero 2027');
assert.equal(monthDeliverableName([{ name: 'Parrilla' }], '2027-01'), '');

// Una tarea suelta en el mes en curso no lo da por listo: «Preparar febrero» sigue disponible
const febStart = cyclesAt('2027-02-01');
const loose = task('suelta-feb', { title: 'Llamar', cycleKey: '2027-02' });
assert.equal(monthToPrepare(febStart, [...inJan, loose], ['2027-01'], '2026-12-01', '2027-02-01')?.monthKey, '2027-02');
assert.equal(monthToPrepare(febStart, [...inJan, loose], ['2027-02'], '2026-12-01', '2027-02-01'), null);
// Si nadie lo preparó, el primer día ECO crea solo las que se repiten, y una sola vez
const project = { id: 'p', projectType: 'fee_monthly', contractStartDate: '2026-12-01', contractMonths: 6, budgetedHours: 40, isKickedOff: true, deliverables: dels } as any;
const auto = autoPrepareMonth({ project, tasks: [...tasks, loose], users, todayIso: '2027-02-01' })!;
assert.deepEqual([auto.monthKey, auto.created.map((t) => t.title)], ['2027-02', ['Copys', 'Piezas', 'Curso', 'Curso']]);
assert.equal(autoPrepareMonth({ project: { ...project, preparedMonths: ['2027-02'] }, tasks: [...tasks, loose, ...auto.created], users, todayIso: '2027-02-01' }), null);
assert.equal(autoPrepareMonth({ project: { ...project, preparedMonths: ['2027-01'] }, tasks, users, todayIso: '2027-01-31' }), null); // todavía es enero

// Personas que ya no están: la suya no se crea y se dice quién falta
const group = ['a', 'b', 'z'].map((id) => task(`g-${id}`, { title: 'Taller', cycleKey: '2027-01', repeatsMonthly: true, participantGroupId: 'gt', assignee: { id, name: users.find((u) => u.id === id)!.name } as any }));
const shared = task('entre-varios', { title: 'Informe', cycleKey: '2027-01', repeatsMonthly: true, budgetedHours: 6, assigneeIds: ['a', 'b', 'z'], collaborators: [{ id: 'b', name: 'Beto' }, { name: 'Zoe' }] as any, assigneeAllocations: ['a', 'b', 'z'].map((userId) => ({ userId, userName: '', estimatedHours: 2 })) as any });
const gonePlan = buildMonthRows({ tasks: [...group, shared], cycles: jan, target: feb, deliverables: dels, users, contractStart: '2026-12-01', todayIso: '2027-01-25' });
assert.deepEqual(gonePlan.rows.map((r) => [r.title, r.peopleLabel, r.leftOut]), [['Taller', '2 personas', ['Zoe']], ['Informe', 'Ana y 1 más', ['Zoe']]]);
const goneMade = createMonth({ rows: gonePlan.rows, tasks: [...group, shared], target: feb, users, projectId: 'p', deliverables: dels }).created;
assert.deepEqual(goneMade.filter((t) => t.title === 'Taller').map((t) => t.assignee?.name), ['Ana', 'Beto']);
const informe = goneMade.find((t) => t.title === 'Informe')!;
assert.deepEqual([informe.assigneeIds, informe.collaborators?.map((c) => c.name), informe.assigneeAllocations?.map((a) => a.estimatedHours)], [['a', 'b'], ['Beto'], [3, 3]]);

// «Sin responsable», aunque la tarea solo guarde el nombre
const byName = [task('n', { title: 'Nota', cycleKey: '2027-01', repeatsMonthly: true, assignee: { name: 'Ana X' } as any, assigneeIds: ['x'] })];
const nameRows = buildMonthRows({ tasks: byName, cycles: jan, target: feb, deliverables: dels, users, contractStart: '2026-12-01', todayIso: '2027-01-25' }).rows;
const unnamed = createMonth({ rows: nameRows, tasks: byName, target: feb, users, projectId: 'p', deliverables: dels }).created[0];
assert.deepEqual([unnamed.assignee?.name, unnamed.assigneeIds], ['Sin asignar', []]);

// Mismo nombre, personas distintas: solo se descuenta la que ya está
const pair = [task('r-a', { title: 'Reporte', cycleKey: '2027-01', repeatsMonthly: true }), task('r-b', { title: 'Reporte', cycleKey: '2027-01', repeatsMonthly: true, assignee: { id: 'b', name: 'Beto' } as any })];
const pairRows = (inFeb: TaskItem) => buildMonthRows({ tasks: [...pair, inFeb], cycles: jan, target: feb, deliverables: dels, users, contractStart: '2026-12-01', todayIso: '2027-01-25' }).rows.map((r) => r.id);
assert.deepEqual(pairRows(task('r-a2', { title: 'Reporte', cycleKey: '2027-02' })), ['r-b']);
assert.deepEqual(pairRows(task('r-b2', { title: 'Reporte', cycleKey: '2027-02', assignee: { id: 'b', name: 'Beto' } as any })), ['r-a']);

// En un primer mes ya preparado, lo creado a mano viene sin marcar
const decTasks = [task('d1', { title: 'Copys', cycleKey: '2026-12', repeatsMonthly: true }), task('d2', { title: 'Llamar al proveedor', cycleKey: '2026-12' })];
const marked = (prepared?: string[]) => buildMonthRows({ tasks: decTasks, cycles: jan, target: ene, deliverables: dels, users, contractStart: '2026-12-01', prepared, todayIso: '2026-12-29' }).rows.map((r) => r.selected);
assert.deepEqual(marked(['2026-12']), [true, false]);
assert.deepEqual(marked(), [true, true]);

// Primer día de cada mes del contrato
assert.deepEqual([monthStartDate('2027-02', '2027-01-04'), monthStartDate('2027-02', '2027-01-31'), monthStartDate('2027-02', null)], ['2027-02-04', '2027-02-28', '2027-02-01']);
console.log('monthPlan: OK');
