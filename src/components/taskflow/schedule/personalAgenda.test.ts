/** Agenda y carga de cada persona (§34.29, §49). Correr: npx tsx src/components/taskflow/schedule/personalAgenda.test.ts */
import { planPersonAgenda } from './personalAgenda';
import { buildLoadContext, rankCandidates, withUpcomingUtilization } from './teamLoadAdvisor';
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
check('si se entrega hoy y cabe en la jornada completa, no avisa', plan(8, 6, 6, T).late.length === 0);
check('si pasa de la jornada completa, avisa lo que falta', near(plan(10, 6, 6, T).late[0]?.missingHours, 2));
const done = planPersonAgenda([{ id: 'd', hours: 5, done: true, actualByDay: new Map([[T, 2]]) }, { id: 'x', hours: 20, start: T, due: '2027-01-08' }], { capacityOf: () => 8, todayIso: T, workedToday: 2 });
check('una terminada hoy no se cuenta dos veces', near(done.byDay.get(T), 6.4) && done.spentToday === 0);
check('lo pendiente no incluye lo terminado', near(done.pending.get(T), 4.4));

// Orden y avisos (§58)
const many = (list: Parameters<typeof planPersonAgenda>[0]) => planPersonAgenda(list, { capacityOf: () => 8, todayIso: T });
const first = many([{ id: 'alta', hours: 6, start: T, due: '2027-01-08', priority: 'high' }, { id: 'vencida', hours: 4, start: '2026-12-22', due: '2026-12-23', priority: 'low' }]);
check('lo vencido va antes que una de prioridad alta', near(first.byTask.get('vencida')?.get(T), 4) && near(first.byDay.get(T), 6.4) && near(first.byTask.get('alta')?.get('2026-12-30'), 3.6));
const handed = many([{ id: 'd', hours: 12, done: true, start: '2026-12-28', due: '2027-01-08' }]);
check('entregada sin tiempo registrado: no ocupa de hoy en adelante', !Array.from(handed.byDay.keys()).some((d) => d >= T) && near(handed.byDay.get('2026-12-28'), 6.4));
const halves = many([{ id: 'r', hours: 6, start: '2026-12-22', due: '2026-12-23', plannedDay: '2026-12-30', plannedDayHours: 3 }]);
check('una vencida y repartida es un solo aviso', halves.late.length === 1 && halves.late[0].overdue);
const onDue = many([{ id: 'r', hours: 10, start: T, due: '2026-12-30', plannedDay: '2026-12-30', plannedDayHours: 4 }]);
check('repartida el día de la entrega: solo falta el resto', onDue.late.length === 1 && near(onDue.late[0].missingHours, 6));
const festivo = many([{ id: 'f', hours: 2, start: '2027-01-01', due: '2027-01-01' }]);
check('se entrega en festivo: avisa que no alcanza', near(festivo.pending.get('2027-01-04'), 2) && near(festivo.late[0]?.missingHours, 2) && festivo.late[0]?.dayOff === true && !halves.late[0].dayOff);

// No la entregó: al día siguiente sigue de primera, solo con lo que falta (§58.8). Hoy llena la jornada y no avisa
const setup = { id: 's', hours: 7.5, start: T, due: T };
const jornada = planPersonAgenda([setup], { capacityOf: () => 8, todayIso: T, meetingsOn: () => ({ hours: 0.5, logged: 0 }) });
check('7 h 30 min y una reunión de 30 min: lleno, sin alerta', near(jornada.byDay.get(T), 7.5) && jornada.late.length === 0);
const manana = planPersonAgenda([{ ...setup, loggedHours: 5, actualByDay: new Map([[T, 5]]) }, { id: 'alta', hours: 6, start: '2026-12-30', due: '2027-01-08', priority: 'high' }], { capacityOf: () => 8, todayIso: '2026-12-30' });
check('trabajó 5 h: mañana siguen las 2 h 30 min que faltan, antes que una Alta', near(manana.pendingByTask.get('s')?.get('2026-12-30'), 2.5) && near(manana.pendingByTask.get('alta')?.get('2026-12-30'), 3.9));

// Tres niveles (§71). Enero tiene 19 días hábiles: 121,6 h al 80 % y 152 h con la jornada completa
const month = (spread: boolean, big = 80) => many([['a', big], ['b', 26], ['c', 13], ['d', 10], ['e', 8], ['f', 3]].map(([id, hours]) => ({ id: String(id), hours: Number(hours), start: '2027-01-01', due: '2027-01-29', spread })));
const missing = (r: ReturnType<typeof many>) => r.late.reduce((n, l) => n + l.missingHours, 0);
const extra = (r: ReturnType<typeof many>) => Array.from(r.tight.values()).reduce((n, h) => n + h, 0);
const most = (r: ReturnType<typeof many>) => Math.max(...r.byDay.values());
check('120 h: normal, ningún día pasa del 80 %', month(true, 60).late.length === 0 && near(extra(month(true, 60)), 0) && most(month(true, 60)) < 6.401);
check('140 h: lleno y sin alerta, con fechas o «Todo el mes»', [true, false].every((s) => month(s).late.length === 0 && near(extra(month(s)), 18.4) && most(month(s)) <= 8.001));
check('182 h: no cabe ni con la jornada completa, faltan 30 h', near(missing(month(true, 122)), 30) && near(missing(month(false, 122)), 30));
const before = many([{ id: 'x', hours: 10, start: T, due: '2026-12-30' }, { id: 'y', hours: 6, start: T, due: '2027-01-08' }]);
check('lo que pasa del 80 % no le quita espacio a lo que ya cabía', before.late.length === 0 && near(before.byTask.get('x')?.get(T), 6.4) && near(before.byTask.get('y')?.get('2026-12-30'), 2.8));

// Festivos del proyecto (§72.2): el 11 Ene es festivo solo en Colombia y el 1 Feb solo en México
const mx = (calendar: 'CO' | 'MX' | undefined, from: string, to: string) => planPersonAgenda([{ id: 'm', hours: 6, start: from, due: to, calendar }], { capacityOf: () => 8, todayIso: T });
check('11 Ene: recibe horas solo del cliente de México', near(mx('MX', '2027-01-11', '2027-01-12').byDay.get('2027-01-11'), 6) && near(mx(undefined, '2027-01-11', '2027-01-12').byDay.get('2027-01-12'), 6));
check('1 Feb: las horas de México pasan al otro día', near(mx('MX', '2027-02-01', '2027-02-02').byDay.get('2027-02-02'), 6) && near(mx('CO', '2027-02-01', '2027-02-02').byDay.get('2027-02-01'), 6));
const twoCalendars = planPersonAgenda([{ id: 'm', hours: 5, start: '2027-01-11', due: '2027-01-11', calendar: 'MX' }, { id: 'c', hours: 5, start: '2027-01-11', due: '2027-01-15', calendar: 'CO' }], { capacityOf: () => 8, todayIso: T });
check('la misma persona: el festivo queda solo con lo de México', near(twoCalendars.byDay.get('2027-01-11'), 5) && near(twoCalendars.byTask.get('c')?.get('2027-01-12'), 5) && twoCalendars.late.length === 0);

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
const used = (list: TaskItem[]) => withUpcomingUtilization([ana, leo], list).map((u) => u.utilizedPercent || 0);
check('New Business cuenta lo vencido', used([task({ scheduledDate: '2026-01-05', dueDate: '2026-01-06', budgetedHours: 30 })])[0] > 0);
check('New Business no cuenta lo ya trabajado', used([task({ consumedSeconds: 10 * 3600 })])[0] === 0);
check('New Business cuenta a todas las personas de la tarea', used([task({ collaborators: [ana, leo] as unknown as TaskItem['collaborators'] })])[1] > 0);
if (fails) process.exit(1);
