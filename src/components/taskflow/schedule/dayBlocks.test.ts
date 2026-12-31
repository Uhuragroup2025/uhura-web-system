import { planDayBlocks, dueLabel } from './dayBlocks';
import type { TaskItem } from '../types';

let fails = 0;
const check = (name: string, ok: boolean) => { if (!ok) { fails++; console.error('✗', name); } else console.log('✓', name); };
const T = '2026-12-28';
const task = (id: string, extra: Partial<TaskItem> = {}) =>
  ({ id, title: id, status: 'To Do', completed: false, scheduledDate: T, dueDate: T, budgetedHours: 4, consumedSeconds: 0, ...extra }) as TaskItem;
const plan = (today: TaskItem[], upcoming: TaskItem[] = [], o: { hours?: Record<string, number>; active?: string; reviews?: string[] } = {}) =>
  planDayBlocks(today, upcoming, {
    relationOf: (t) => ((o.reviews || []).includes(t.id) ? 'reviewer' : 'owner'),
    hoursTodayOf: (t) => o.hours?.[t.id] ?? 0,
    activeTaskId: o.active,
    todayIso: T
  });
const ids = (b: { task: TaskItem }[]) => b.map((x) => x.task.id).join(',');

const a = task('a'); const b = task('b'); const c = task('c');
let r = plan([a, b, c], [], { hours: { a: 2, b: 1.5, c: 1 } });
check('la primera es «Ahora» y las demás siguen en orden', r.now?.task.id === 'a' && ids(r.next) === 'b,c' && r.totalHours === 4.5);
r = plan([a, b, c], [], { active: 'c' });
check('el cronómetro manda: lo que corre pasa a «Ahora»', r.now?.task.id === 'c' && ids(r.next) === 'a,b');
r = plan([task('a', { status: 'Review' }), b]);
check('al entregar una, la siguiente sube', r.now?.task.id === 'b' && r.delivered.length === 1);
r = plan([task('a', { status: 'Review' }), b], [], { active: 'a' });
check('aunque falte guardar el tiempo de la entregada', r.now?.task.id === 'b' && r.delivered.length === 1);
r = plan([task('a', { status: 'Review' }), b], [], { reviews: ['a'], active: 'a' });
check('revisar con el cronómetro andando sigue siendo «Ahora»', r.now?.task.id === 'a');
r = plan([task('a', { status: 'Review' }), b], [], { reviews: ['a'] });
check('lo que debo revisar sí cuenta como trabajo', r.now?.kind === 'revisar' && r.delivered.length === 0);
r = plan([task('a', { isBlocked: true }), b]);
check('una bloqueada no puede ser «Ahora»', r.now?.task.id === 'b' && r.next.length === 0);
r = plan([task('a', { isBlocked: true }), b], [], { active: 'a' });
check('salvo que ya tenga el cronómetro', r.now?.task.id === 'a');
r = plan([a, task('d', { dueDate: '2026-12-30' })], [task('f', { dueDate: '2027-01-05', scheduledDate: '2027-01-04' })], { hours: { a: 6.4 } });
check('sin espacio hoy y con entrega después: «Si alcanzas»', r.next.length === 0 && ids(r.ahead) === 'd,f');
r = planDayBlocks([a, task('d', { dueDate: '2026-12-30' })], [task('f', { dueDate: '2027-01-05' }), task('g', { dueDate: '2027-01-06' })], { relationOf: () => 'owner', hoursTodayOf: (t) => (t.id === 'a' ? 6.4 : 0), todayIso: T, tightOf: (t) => t.id === 'f' });
check('lo que no alcanza va en «Empieza pronto», no en «Si alcanzas»', ids(r.soon) === 'f' && ids(r.ahead) === 'd,g');
r = plan([task('v', { dueDate: '2026-12-22', consumedSeconds: 5 * 3600 })]);
check('una vencida sin horas pendientes sigue siendo de hoy', r.now?.task.id === 'v');
r = plan([task('e', { dueDate: '2026-12-30', budgetedHours: 0 })]);
check('sin horas estimadas no se esconde', r.now?.task.id === 'e');
r = plan([], [a, b, c, task('d'), task('e')]);
check('día sin tareas: sugiere hasta 3', r.now === null && r.ahead.length === 3);
const room = (roomHours: number, today: TaskItem[], upcoming: TaskItem[], days: Record<string, string> = {}) =>
  planDayBlocks(today, upcoming, { relationOf: () => 'owner', hoursTodayOf: (t) => t.budgetedHours || 0, todayIso: T, roomHours, dayOf: (t) => days[t.id] });
const later = [task('lejos', { scheduledDate: '2027-01-04', dueDate: '2027-01-05', priority: 'Medium' }), task('manana', { scheduledDate: '2026-12-29', dueDate: '2026-12-29', priority: 'Medium' })];
r = room(6.4, [a], later);
check('el día deja espacio y todo está en Media: primero lo de mañana', ids(r.ahead) === 'manana,lejos' && Math.abs(r.freeHours - 2.4) < 0.01);
check('si alguien le subió la prioridad, va primero aunque sea de otro día', ids(room(6.4, [], [later[1], { ...later[0], priority: 'High' } as TaskItem]).ahead) === 'lejos,manana');
check('el día está lleno: no sugiere nada más', room(4.1, [a], later).ahead.length === 0);
check('ya entregó todo y le queda tiempo: sugiere', ids(room(4, [task('x', { status: 'Review' })], later).ahead) === 'manana,lejos');
check('manda el día de la agenda, no el inicio de la tarea', ids(room(6.4, [], later, { lejos: '2026-12-29', manana: '2026-12-30' }).ahead) === 'lejos,manana');
r = plan([task('x', { completed: true })]);
check('terminada hoy: día sin pendientes', r.now === null && r.delivered.length === 1);
check('fechas en palabras', dueLabel(task('v', { dueDate: '2026-12-27' }), T, String)?.text === 'Vencida hace 1 día' && dueLabel(a, T, String)?.text === 'Entrega hoy' && dueLabel(task('m', { dueDate: '2026-12-29' }), T, String)?.text === 'Entrega mañana');

if (fails) { console.error(`${fails} fallas`); process.exit(1); }
console.log('Todo bien');
