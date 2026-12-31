/** Mover una tarea para más tarde: qué arrastra (§52.6). */
import { applyShift, applyShiftToTasks, planTaskMove } from './scheduleShift';
import { computePhaseSchedule } from './clientTimeline';
import type { ProjectSummaryItem, TaskItem } from '../types';

let fails = 0;
const check = (name: string, ok: boolean, got?: unknown) => { if (!ok) { fails++; console.error('✗', name, got ?? ''); } else console.log('✓', name); };
const T = '2026-12-29'; // martes; festivos 1 y 11 de enero
const task = (id: string, scheduledDate: string, dueDate: string, waits: string[] = [], extra: Partial<TaskItem> = {}) =>
  ({ id, title: id, projectId: 'f', status: 'To Do', completed: false, scheduledDate, dueDate, budgetedHours: 4, consumedSeconds: 0, dependsOnTaskIds: waits, assignee: { name: id }, ...extra }) as TaskItem;
const fee = { id: 'f', name: 'Fee', projectType: 'monthly_retainer', isKickedOff: true, startDate: '2026-12-01', endDate: '2027-05-31', deliverables: [] } as unknown as ProjectSummaryItem;
const tasks = [
  task('banners', '2026-12-28', '2026-12-29'),
  task('landing', '2026-12-30', '2026-12-31', ['banners']),
  task('pauta', '2027-01-04', '2027-01-04', ['landing', 'banners']),
  task('reporte', '2027-01-20', '2027-01-20', ['pauta']),
  task('suelta', '2026-12-30', '2026-12-30'),
  task('entregada', '2026-12-30', '2026-12-30', ['banners'], { status: 'Review' }),
  task('continua', '2026-12-30', '2026-12-31', ['banners'], { spreadEvenly: true })
];
const move = (dueDate: string, list = tasks, taskId = 'banners', project = fee) => planTaskMove({ project, tasks: list, todayIso: T, taskId, scheduledDate: '2026-12-28', dueDate });

const s = move('2026-12-31')!;
check('la que depende empieza al día hábil siguiente y conserva sus días', s.taskDates.landing?.scheduledDate === '2027-01-04' && s.taskDates.landing?.dueDate === '2027-01-05', s.taskDates.landing);
check('la que depende de esa también se corre', s.taskDates.pauta?.dueDate === '2027-01-06', s.taskDates.pauta);
check('la que todavía alcanza no se mueve', !s.taskDates.reporte);
check('sin dependencia, no se mueve', !s.taskDates.suelta);
check('lo entregado y «Todo el mes» no se mueven', !s.taskDates.entregada && !s.taskDates.continua);
check('la que se movió no sale en la lista', !s.tasks.some((t) => t.id === 'banners'));
check('dice cuál se movió, con la fecha que tenía', s.moved?.id === 'banners' && s.moved.from === '2026-12-29' && s.moved.to === '2026-12-31', s.moved);
check('cada una dice a cuál espera', s.tasks.find((t) => t.id === 'landing')?.waitsFor === 'banners' && s.tasks.find((t) => t.id === 'pauta')?.waitsFor === 'landing', s.tasks);
check('en un fee no cambia la entrega ni el proyecto', s.deliveryTo === s.deliveryFrom && Object.keys(s.patch).length === 0);
check('adelantar no mueve nada', move('2026-12-28') === null);
check('una fecha que ya pasó no recalcula', planTaskMove({ project: fee, tasks: [task('banners', '2026-12-10', '2026-12-11'), task('x', '2026-12-14', '2026-12-14', ['banners'])], todayIso: T, taskId: 'banners', scheduledDate: '2026-12-15', dueDate: '2026-12-16' }) === null);
check('si nada depende de ella, no pregunta', move('2027-01-05', tasks, 'suelta') === null);
check('la dependencia ya terminada no frena', move('2026-12-31', tasks.map((t) => (t.id === 'landing' ? { ...t, status: 'Done', completed: true } as TaskItem : t))) === null);
const gap = move('2026-12-31', [task('banners', '2026-12-28', '2026-12-29'), task('larga', '2026-12-28', '2027-01-08', ['banners'])])!;
check('la que ya tenía días de sobra se corre solo lo que se corrió la anterior', gap.taskDates.larga?.dueDate === '2027-01-13', gap.taskDates.larga);
const going = move('2026-12-31', [task('banners', '2026-12-28', '2026-12-29'), task('ya', '2026-12-28', '2026-12-30', ['banners'], { status: 'In Progress' })])!;
check('la que ya empezó conserva su inicio', going.taskDates.ya?.scheduledDate === '2026-12-28' && going.taskDates.ya.dueDate > '2026-12-31', going.taskDates.ya);
check('dos que se esperan entre sí no traban el cálculo', move('2027-01-05', [task('banners', '2026-12-28', '2026-12-29', ['otra']), task('otra', '2026-12-30', '2026-12-30', ['banners'])]) !== null);
const again = applyShiftToTasks(tasks, s).map((t) => (t.id === 'banners' ? { ...t, dueDate: '2026-12-31' } : t));
check('otro día más corre un día más', move('2027-01-04', again)!.taskDates.landing.scheduledDate === '2027-01-05');
const alone = tasks.map((t) => (t.id === 'banners' ? { ...t, dueDate: '2027-01-08' } : t));
const lateAsk = move('2027-01-12', alone)!.taskDates.landing;
check('si antes se movió sola, la que depende nunca queda con la entrega antes del inicio', lateAsk.scheduledDate === '2027-01-13' && lateAsk.dueDate >= lateAsk.scheduledDate, lateAsk);

// Proyecto único: entregables con pasos
const steps = [
  { id: 'd1', name: 'Diseño', productionDays: 3, qaDays: 0, rounds: [] },
  { id: 'd2', name: 'Tienda', productionDays: 3, qaDays: 0, rounds: [{ label: 'Tienda', kind: 'approval' as const, reviewDays: 2, adjustDays: 1 }] },
  { id: 'd3', name: 'Salida', productionDays: 2, qaDays: 0, rounds: [] }
];
const plan = computePhaseSchedule('2026-12-29', steps);
const ph = (i: number) => plan.phases[i];
const single = {
  id: 'f', name: 'Tienda', projectType: 'fixed_project', isKickedOff: true, startDate: '2026-12-29', endDate: plan.endDate, forecastEndDate: plan.endDate, baselineEndDate: plan.endDate, phaseSteps: steps,
  deliverables: steps.map((d, i) => ({ id: d.id, projectId: 'f', name: d.name, order: i, status: 'pending', startDate: ph(i).start, dueDate: ph(i).end, roleBudgets: [] }))
} as unknown as ProjectSummaryItem;
const inside = (id: string, i: number, waits: string[] = []) => task(id, ph(i).start, ph(i).productionStart || ph(i).start, waits, { deliverableId: steps[i].id });
const work = [inside('a', 0), inside('b', 0), inside('c', 1, ['a']), inside('d', 2)];
const fits = planTaskMove({ project: single, tasks: work, todayIso: T, taskId: 'a', scheduledDate: '2026-12-29', dueDate: '2026-12-30' });
check('si cabe en su entregable y nada depende tan pronto, no pregunta', fits === null, fits);
const over = planTaskMove({ project: single, tasks: work, todayIso: T, taskId: 'a', scheduledDate: '2026-12-29', dueDate: '2027-01-08' })!;
const p2 = applyShift(single, over, { cause: 'internal_execution_delay', taskId: 'a', nowIso: 'n' });
check('si sale de su entregable, corre los siguientes y la entrega', over.deliveryTo > over.deliveryFrom && p2.forecastEndDate === over.deliveryTo && p2.deliverables![2].dueDate === over.deliveryTo, over);
check('las tareas de los siguientes van con su entregable', over.taskDates.c?.scheduledDate >= p2.deliverables![1].startDate! && over.taskDates.d?.dueDate <= over.deliveryTo, over.taskDates);
check('la del mismo entregable sin dependencia se queda', !over.taskDates.b);
check('queda en el historial con la tarea, y la línea base no se mueve', p2.scheduleHistory![0].taskId === 'a' && p2.baselineEndDate === plan.endDate);
const chain = planTaskMove({ project: single, tasks: [inside('a', 0), task('c', ph(1).start, '2027-01-07', ['a'], { deliverableId: 'd2', budgetedHours: 6 })], todayIso: T, taskId: 'a', scheduledDate: '2026-12-29', dueDate: '2027-01-08' })!;
check('la entrega nunca queda antes de una tarea que se corrió', Object.values(chain.taskDates).every((d) => d.dueDate <= chain.deliveryTo), chain);
const early = planTaskMove({ project: single, tasks: [inside('a', 0), task('x', '2027-01-20', '2027-01-22', [], { deliverableId: 'd3' })], todayIso: T, taskId: 'a', scheduledDate: '2026-12-29', dueDate: '2027-01-08' })!;
check('la que ya estaba planeada para después no se corre otra vez ni alarga la entrega', !early.taskDates.x && early.deliveryTo === over.deliveryTo, early.deliveryTo);
const loose = planTaskMove({ project: single, tasks: [inside('a', 0), task('y', T, '2027-01-12', [], { deliverableId: 'd3' })], todayIso: T, taskId: 'a', scheduledDate: '2026-12-29', dueDate: '2027-01-08' })!;
check('la que va con su entregable no se sale de él', loose.taskDates.y.dueDate <= over.deliveryTo && loose.deliveryTo === over.deliveryTo, loose.taskDates.y);
const notStarted = planTaskMove({ project: { ...single, isKickedOff: false }, tasks: work, todayIso: T, taskId: 'a', scheduledDate: '2026-12-29', dueDate: '2027-01-08' })!;
check('sin iniciar, solo se corren las que dependen', Boolean(notStarted.taskDates.c) && !notStarted.taskDates.d && notStarted.milestones.length === 0);

if (fails) process.exit(1);
