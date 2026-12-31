import { myDayTasks, nextUpNotice } from './nextUp';
import { planDayBlocks } from './dayBlocks';
import type { TaskItem } from '../types';

let fails = 0;
const check = (name: string, ok: boolean) => { if (!ok) { fails++; console.error('✗', name); } else console.log('✓', name); };
const T = '2026-12-29';
const task = (id: string, extra: Partial<TaskItem> = {}) =>
  ({ id, title: id, status: 'To Do', completed: false, scheduledDate: T, dueDate: T, budgetedHours: 4, consumedSeconds: 0, ...extra }) as TaskItem;
const after = (all: TaskItem[], doneId: string, reviews: string[] = [], others: string[] = []) => {
  const relationOf = (t: TaskItem) => (others.includes(t.id) ? null : reviews.includes(t.id) ? 'reviewer' as const : 'owner' as const);
  const { today, upcoming } = myDayTasks(all, { relationOf, todayIso: T });
  return nextUpNotice(all.find((t) => t.id === doneId)!, planDayBlocks(today, upcoming, { relationOf, hoursTodayOf: () => 1, todayIso: T }), { tasks: all });
};
const sent = task('a', { status: 'Review', reviewer: { name: 'Paola Monsalve' } as never });

let n = after([sent, task('b'), task('u', { priority: 'Urgent' as never, dueDate: '2026-12-20' })], 'a');
check('sigue la vencida, no la entregada', n.task?.id === 'u' && n.action === 'Iniciar' && n.title === 'Entregaste «a»' && n.detail.endsWith('Sigue «u».'));
check('dice quién revisa la entregada', n.detail.startsWith('Paola ya la puede revisar.'));
n = after([sent, task('b', { status: 'In Progress', consumedSeconds: 3600 })], 'a');
check('si ya la había empezado, «Continuar»', n.action === 'Continuar');
n = after([sent, task('r', { status: 'Review' })], 'a', ['r']);
check('si sigue una revisión, «Revisar»', n.action === 'Revisar');
n = after([sent, task('otra')], 'a', [], ['otra']);
check('nunca sugiere tareas de otra persona', n.task === null);
n = after([task('a', { status: 'Done', completed: true }), task('f', { scheduledDate: '2027-01-05', dueDate: '2027-01-06' })], 'a');
check('sin más para hoy: lo dice y no empuja lo de otro día', n.title === 'Terminaste tus tareas de hoy' && n.action === null && n.detail === 'Terminaste «a».' && n.dayDone);
const b = task('b', { status: 'In Progress' });
n = nextUpNotice(sent, planDayBlocks([sent, b], [], { relationOf: () => 'owner', hoursTodayOf: () => 1, activeTaskId: 'b', todayIso: T }), { tasks: [sent, b], activeTaskId: 'b' });
check('con otra en curso, no ofrece iniciarla de nuevo', n.detail.endsWith('Sigues en «b».') && n.action === null);
n = nextUpNotice(sent, planDayBlocks([sent], [], { relationOf: () => 'owner', hoursTodayOf: () => 1, todayIso: T }), { tasks: [sent], inMyDay: true });
check('en Mi Día: solo el logro, y sabe que era lo último', n.title === 'Entregaste «a»' && n.detail === 'Paola ya la puede revisar.' && n.dayDone);

if (fails) { console.error(`${fails} fallas`); process.exit(1); }
console.log('Todo bien');
