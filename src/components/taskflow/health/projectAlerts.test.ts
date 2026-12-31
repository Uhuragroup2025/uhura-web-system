import type { ProjectSummaryItem, TaskItem } from '../types';
import { planTitle, projectAlerts } from './projectAlerts';

let failed = 0;
const check = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : `: ${JSON.stringify(got)} ≠ ${JSON.stringify(want)}`}`);
};
const today = '2027-01-04';
const task = (id: string, o: Partial<TaskItem> = {}) =>
  ({ id, title: id, status: 'To Do', completed: false, budgetedHours: 8, consumedSeconds: 0, budgetedRole: 'Diseño', scheduledDate: '2027-01-05', dueDate: '2027-01-15', date: '2027-01-05', assignee: { name: 'Ana', initials: 'A', avatarBg: '' }, ...o }) as TaskItem;
const project = (o: Partial<ProjectSummaryItem> = {}) =>
  ({ id: 'p', name: 'P', clientName: 'C', projectType: 'fixed_project', status: 'Activo', healthStatus: 'verde', soldHours: 20, budgetedHours: 20, consumedHours: 0, startDate: '2027-01-04', endDate: '2027-02-01', roleBudgets: [{ roleId: 'Diseño', roleName: 'Diseño', quotedHours: 8 }], ...o }) as ProjectSummaryItem;
const run = (p: ProjectSummaryItem, t: TaskItem[]) => projectAlerts(p, t, { todayIso: today });

// Planeado: el caso de «Marca UHURA 2027», en amarillo con 0 horas porque un rol pasa su bolsa
let a = run(project(), [task('a'), task('b')]);
check('un rol pasa sus horas y no hay trabajo: sin atención', a.attention, null);
check('sale como ajuste del plan', a.plan, ['Diseño: 16 h en tareas y 8 h vendidas']);
check('título antes de empezar', planTitle(a), 'Por ajustar antes de empezar');

// En marcha, el exceso por rol sigue siendo del plan
a = run(project({ consumedHours: 2 }), [task('a', { status: 'In Progress', consumedSeconds: 7200 }), task('b')]);
check('en marcha y dentro de lo estimado: sin atención', a.attention, null);
check('título en marcha', planTitle(a), 'Por ajustar en el plan');

// El caso de la portada de Yamaha: 6,9 h de 17 h, una tarea entregada a revisión y una terminada de 1 h
a = run(project({ soldHours: 17, budgetedHours: 17, roleBudgets: [], consumedHours: 6.9 }), [
  task('entregada', { status: 'Review', consumedSeconds: 5.9 * 3600 }), task('lista', { status: 'Done', completed: true, budgetedHours: 1, consumedSeconds: 3600 }), task('c')
]);
check('entregada a revisión no parece atraso', a.attention, null);

// Hechos
a = run(project({ roleBudgets: [], consumedHours: 14 }), [task('a', { status: 'In Progress', consumedSeconds: 14 * 3600 }), task('b')]);
check('una tarea de 8 h ya lleva 14 h', a.attention, { level: 'attention', text: 'Las tareas están tomando más de lo estimado', kind: 'tasks' });
a = run(project({ roleBudgets: [], consumedHours: 22 }), [task('a', { status: 'In Progress', consumedSeconds: 22 * 3600 })]);
check('pasó lo vendido: riesgo', a.attention, { level: 'risk', text: 'Pasó las horas vendidas por 2 h', kind: 'hours' });
a = run(project({ roleBudgets: [] }), ['a', 'b', 'c'].map((id) => task(id, { dueDate: '2026-12-29' })));
check('vencidas sin haber empezado sí avisan', a.attention, { level: 'attention', text: '3 tareas vencidas', kind: 'tasks' });
a = run(project({ roleBudgets: [], consumedHours: 16.5 }), [task('a', { status: 'Done', completed: true, budgetedHours: 16, consumedSeconds: 16.5 * 3600 }), task('b', { budgetedHours: 4 })]);
check('80 % de las horas', a.attention, { level: 'attention', text: 'Usó el 83 % de las horas vendidas', kind: 'hours' });

// Un fee que empieza el mes entrante ya muestra sus ajustes
a = projectAlerts(project({ projectType: 'fee_monthly', contractStartDate: '2027-01-01' }), [task('a'), task('b')], { todayIso: '2026-12-29' });
check('fee sin empezar: mide su primer mes', a.plan, ['Diseño: 16 h en tareas y 8 h vendidas']);

a = run(project({ roleBudgets: [], endDate: '2026-12-29' }), [task('a', { dueDate: '2027-01-08' })]);
check('la entrega ya pasó', a.attention, { level: 'attention', text: 'La entrega pasó hace 3 días hábiles', kind: 'delivery' });

// El insumo se dice por su nombre
const owed = (title: string) => ({ id: title, projectId: 'p', title, type: 'access', ownerType: 'client', followUpOwnerUserId: 'u', requestedAt: '2026-11-03', expectedDate: '2026-12-10', status: 'pending', blocking: true });
a = run(project({ roleBudgets: [], dependencies: [owed('Credenciales de Shopify')] as ProjectSummaryItem['dependencies'] }), [task('a')]);
check('insumo que frena', a.attention && [a.attention.text, a.attention.kind], ['El cliente debe «Credenciales de Shopify»', 'inputs']);
a = run(project({ roleBudgets: [], dependencies: [owed('A'), owed('B')] as ProjectSummaryItem['dependencies'] }), [task('a')]);
check('dos insumos', a.attention?.text, 'El cliente debe «A» y «B»');

// Interno: no vende horas
a = run(project({ projectType: 'internal_non_billable', nonBillable: true, roleBudgets: [], consumedHours: 25 }), [task('a', { status: 'Done', completed: true, consumedSeconds: 25 * 3600 })]);
check('interno que pasa sus horas: sin atención', a.attention, null);

// Sin responsable
a = run(project({ roleBudgets: [] }), [task('a', { assignee: { name: '-', initials: '', avatarBg: '' } }), task('b')]);
check('sin responsable es del plan', [a.attention, a.plan], [null, ['1 tarea sin responsable']]);
a = run(project({ roleBudgets: [] }), [task('a', { assignee: { name: 'Sin asignar (Diseño)', initials: '', avatarBg: '' } })]);
check('«Sin asignar (Rol)» también es sin responsable', a.plan, ['1 tarea sin responsable']);
// Cerrado
a = run(project({ status: 'Cerrado', consumedHours: 40 }), [task('a')]);
check('cerrado: nada que avisar', [a.attention, a.plan], [null, []]);

if (failed) { console.error(`${failed} fallas`); process.exit(1); }
console.log('projectAlerts: todo bien');
