/** Agenda y carga de cada persona (§34.29, §49). Correr: npx tsx src/components/taskflow/schedule/personalAgenda.test.ts */
import { planPersonAgenda } from './personalAgenda';
import { buildLoadContext, rankCandidates } from './teamLoadAdvisor';
import { businessDaysInRange, todayLocalIso } from './scheduleEngine';
import type { TaskItem, TimeLog, UserItem } from '../types';

let fails = 0;
const check = (name: string, ok: boolean) => { if (!ok) { fails++; console.error('✗', name); } else console.log('✓', name); };
const near = (a: number | undefined, b: number) => Math.abs((a || 0) - b) < 0.05;
const T = '2026-12-29';
const plan = (hours: number, logged: number, workedToday: number, due = '2027-01-08') =>
  planPersonAgenda([{ id: 'x', hours, loggedHours: logged, start: T, due }], { capacityOf: () => 8, todayIso: T, workedToday });

check('sin nada hecho, hoy se planean 6,4 h', near(plan(20, 0, 0).byDay.get(T), 6.4));
check('con 3 h hechas, hoy solo caben 3,4 h más', near(plan(20, 3, 3).byDay.get(T), 3.4));
check('lo que no cabe hoy pasa al día siguiente', near(plan(9, 3, 3).byDay.get('2026-12-30'), 2.6));
check('con el día lleno, hoy no se planea nada más', !plan(20, 7, 7).byDay.get(T));
check('el tiempo en otra tarea también ocupa el día', near(plan(20, 0, 3).byDay.get(T), 3.4));
check('si se entrega hoy y ya no cabe, lo avisa', near(plan(8, 6, 6, T).late[0]?.missingHours, 1.6));
const done = planPersonAgenda([{ id: 'd', hours: 5, done: true, actualByDay: new Map([[T, 2]]) }, { id: 'x', hours: 20, start: T, due: '2027-01-08' }], { capacityOf: () => 8, todayIso: T, workedToday: 2 });
check('una terminada hoy no se cuenta dos veces', near(done.byDay.get(T), 6.4) && done.spentToday === 0);
check('lo pendiente no incluye lo terminado', near(done.pending.get(T), 4.4));

// Con la fecha real: `buildLoadContext` mira hoy
const today = todayLocalIso();
const day = businessDaysInRange(today, '2099-12-31')[0];
const ana = { id: 'a', name: 'Ana Ruiz', capacityHours: 40, status: 'Active' } as UserItem;
const leo = { id: 'l', name: 'Leo Paz', capacityHours: 20, status: 'Active' } as UserItem;
const task = (extra: Partial<TaskItem>) => ({ id: 't', title: 'T', status: 'To Do', completed: false, budgetedHours: 10, consumedSeconds: 0, scheduledDate: day, dueDate: '2099-12-31', assignee: ana, ...extra }) as TaskItem;
const ctx = (tasks: TaskItem[], timeLogs: TimeLog[] = []) => buildLoadContext({ allTasks: tasks, users: [ana, leo], timeLogs });
check('la jornada sale del perfil: 20 h a la semana son 3,2 h por día', near(ctx([task({ assignee: leo as unknown as TaskItem['assignee'] })]).used('l', day), 3.2));
const total = (c: ReturnType<typeof ctx>, k: string) => Array.from(c.agendaOf(k).pending.values()).reduce((s, h) => s + h, 0);
const both = task({ collaborators: [ana, leo] as unknown as TaskItem['collaborators'], timeLogs: [{ id: '1', taskId: 't', userId: 'a', durationSeconds: 5 * 3600, date: '2026-01-05' } as TimeLog], consumedSeconds: 5 * 3600 });
check('entre dos, a cada una le toca su parte y solo descuenta su tiempo', near(total(ctx([both]), 'a'), 0) && near(total(ctx([both]), 'l'), 5));
check('una archivada no ocupa', total(ctx([task({ isArchived: true })]), 'a') === 0);
if (day === today) {
  const log = { id: '9', taskId: 'otra', userId: 'a', durationSeconds: 4 * 3600, date: today } as TimeLog;
  check('quien ya trabajó 4 h hoy tiene 2,4 h libres', near(rankCandidates(ctx([], [log]), { users: [ana], role: '', windowStart: today, windowEnd: today })[0]?.freeHours, 2.4));
}
if (fails) process.exit(1);
