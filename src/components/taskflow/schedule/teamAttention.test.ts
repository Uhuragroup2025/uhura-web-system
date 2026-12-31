import type { TaskItem, UserItem } from '../types';
import { initialUsers } from '../mockData';
import { directReports, dueSoonDays, dueSoonText, reportsTo, planNoticeInSight, seesPlanNotices } from './teamAttention';

let failed = 0;
const check = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : `: ${JSON.stringify(got)} ≠ ${JSON.stringify(want)}`}`);
};
const today = '2026-12-30'; // miércoles; el 1 de enero es festivo
const task = (o: Partial<TaskItem> = {}) => ({ id: 't', title: 'T', status: 'To Do', completed: false, ...o }) as TaskItem;

check('vence hoy', dueSoonDays(task({ dueDate: today }), today), 0);
check('vence en 3 días hábiles, con festivo y fin de semana', dueSoonDays(task({ dueDate: '2027-01-05' }), today), 3);
check('en 4 días hábiles todavía no avisa', dueSoonDays(task({ dueDate: '2027-01-06' }), today), null);
check('ya venció: va como vencida', dueSoonDays(task({ dueDate: '2026-12-29' }), today), null);
check('entregada a revisión no se recuerda', dueSoonDays(task({ dueDate: today, status: 'Review' }), today), null);
check('terminada no se recuerda', dueSoonDays(task({ dueDate: today, completed: true }), today), null);
check('bloqueada ya sale como bloqueo', dueSoonDays(task({ dueDate: today, isBlocked: true }), today), null);
const near = (iso: string) => `el ${iso}`;
check('textos', ['2026-12-30', '2026-12-31', '2027-01-04'].map((d) => dueSoonText(d, today, near)), ['Vence hoy', 'Vence mañana', 'Vence el 2027-01-04']);

check('lo que no alcanza para fin de enero no se dice en diciembre', planNoticeInSight('2027-01-31', today), false);
check('se dice desde 7 días antes', [planNoticeInSight('2027-01-31', '2027-01-23'), planNoticeInSight('2027-01-31', '2027-01-24')], [false, true]);
check('la lista del plan no le sale al colaborador', ['collaborator', 'leader', 'commercial', 'executive', 'system_admin'].map(seesPlanNotices), [false, true, true, true, true]);

// El equipo sale del «Líder directo» de cada perfil
const names = (id: string) => directReports(initialUsers, id).map((u) => u.name.split(' ')[0]).sort();
check('equipo de Paola', names('u-2'), ['Laura', 'Oscar']);
check('equipo de Camilo Vélez', names('u-14'), ['Juan', 'Nayeliz', 'Simón']);
check('equipo de Diego Cadavid (sin quien ya no está)', names('u-4'), ['Diego', 'Esmeralda', 'Juan', 'Sara']);
check('a Ana le sale lo de Laura Salazar, no lo de los líderes ni Comercial', names('u-1'), ['Laura']);
const nueva = { id: 'u-99', name: 'Persona Nueva', status: 'Active', leaderId: 'u-8' } as UserItem;
check('alguien nuevo aparece solo con su líder', directReports([...initialUsers, nueva], 'u-8').map((u) => u.name), ['Persona Nueva']);
check('nadie se reporta a sí mismo', reportsTo({ id: 'u-1', leaderId: 'u-1' } as UserItem, 'u-1'), false);

if (failed) { console.error(`${failed} fallas`); process.exit(1); }
console.log('teamAttention: todo bien');
