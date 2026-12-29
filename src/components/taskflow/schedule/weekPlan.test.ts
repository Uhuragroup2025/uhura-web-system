import { planDay, workedOn, type WorkLog } from './weekPlan';
import { buildLoadContext } from './teamLoadAdvisor';
import type { TaskItem, UserItem } from '../types';

let fails = 0;
const check = (name: string, ok: boolean) => { if (!ok) { fails++; console.error('✗', name); } else console.log('✓', name); };
const T = '2026-12-29';
const task = (id: string, extra: Partial<TaskItem> = {}) =>
  ({ id, title: `Tarea ${id}`, status: 'To Do', completed: false, scheduledDate: T, dueDate: '2026-12-31', priority: 'medium', ...extra }) as TaskItem;

const a = task('a'); const b = task('b', { priority: 'urgent' }); const c = task('c', { completed: true, status: 'Done' });
const vencida = task('v', { dueDate: '2026-12-22', scheduledDate: '2026-12-22', priority: 'low' });
const hours: Record<string, Record<string, number>> = { a: { [T]: 2, '2026-12-30': 4 }, b: { [T]: 1.25 }, c: { [T]: 0.5 }, v: { [T]: 1 } };
const logs: WorkLog[] = [
  { iso: '2026-12-28', taskId: 'a', title: 'Tarea a', hours: 1 },
  { iso: '2026-12-28', taskId: 'a', title: 'Tarea a', hours: 0.5 },
  { iso: '2026-12-28', taskId: 'otra', title: 'Tarea a', hours: 1 },
  { iso: '2026-12-28', title: 'Reunión', hours: 0.25 }
];
const plan = (iso: string) => planDay(iso, { todayIso: T, myTasks: [a, b, c, vencida], allTasks: [a, b, c, vencida], hoursOf: (id, d) => hours[id]?.[d] || 0, logs });

const today = plan(T);
check('hoy va en el orden de Mi Día: vencida, urgente, normal y al final lo terminado', today.map((x) => x.id).join() === 'v,b,a,c');
check('solo lo terminado sale como hecho', today.filter((x) => x.done).map((x) => x.id).join() === 'c');
check('un día que viene trae solo lo que la agenda pone ese día', plan('2026-12-30').map((x) => `${x.id}:${x.hours}`).join() === 'a:4');
const past = plan('2026-12-28');
check('un día que pasó trae lo trabajado, sumado por tarea', past[0].id === 'a' && past[0].hours === 1.5 && past.every((x) => x.done));
check('dos tareas con el mismo nombre no se mezclan', past.length === 3 && past.some((x) => x.id === 'otra'));
check('sin horas ni registros, el día queda vacío', plan('2026-12-31').length === 0 && workedOn('2026-12-31', logs, [a]).length === 0);

// Entregada con 2 h de 6 h: las 4 h que no usó quedan libres (§47.4)
const laura = { id: 'l', name: 'Laura Gómez' };
const free = (status: string) => {
  const t = task('e', { status: status as TaskItem['status'], assignee: laura as TaskItem['assignee'], budgetedHours: 6, consumedSeconds: 7200, scheduledDate: '2099-01-05', dueDate: '2099-01-05' });
  return buildLoadContext({ allTasks: [t], users: [laura as unknown as UserItem] }).used('l', '2099-01-05');
};
check('en proceso, ocupa lo que le falta', free('In Progress') > 0);
check('entregada, deja de ocupar tiempo', free('Review') === 0);
const entregada = planDay(T, { todayIso: T, myTasks: [task('e', { status: 'Review', priority: 'urgent' }), a], allTasks: [], hoursOf: () => 2, logs: [] });
check('entregada hoy sale como hecha, al final', entregada.map((x) => `${x.id}${x.done}`).join() === 'afalse,etrue');
if (fails) process.exit(1);
