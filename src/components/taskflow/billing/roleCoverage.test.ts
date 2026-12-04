/**
 * Pruebas de la matriz rol cotizado vs. ejecutado (§35):
 *   npx tsx src/components/taskflow/billing/roleCoverage.test.ts
 */
import { leaderRoleCoverage, coverageAlerts, lastMonths } from './roleCoverage';
import type { TaskItem, TimeLogItem, UserItem } from '../types';

let passed = 0;
let failed = 0;
const check = (name: string, cond: boolean, detail?: unknown) => {
  if (cond) passed++;
  else { failed++; console.error('✗', name, detail ?? ''); }
};

const users = [
  { id: 'lead', name: 'Líder Producto', officialRole: 'Product Lead', accessLevel: 'leader' },
  { id: 'colab', name: 'Diseñadora', officialRole: 'Creative Designer', accessLevel: 'collaborator' }
] as unknown as UserItem[];
const tasks = [
  { id: 't-design', projectId: 'p1', budgetedRole: 'Creative Designer' },
  { id: 't-own', projectId: 'p1', budgetedRole: 'Product Lead' },
  { id: 't-front', projectId: 'p1', budgetedRole: 'Front-End Dev' }
] as unknown as TaskItem[];
const log = (id: string, userId: string, taskId: string, date: string, hours: number) =>
  ({ id, userId, taskId, date, durationSeconds: hours * 3600 }) as unknown as TimeLogItem;
const logs = [
  log('a', 'lead', 't-design', '2026-10-05', 12),
  log('b', 'lead', 't-design', '2026-10-20', 10),  // octubre: 22 h cubriendo Creativo
  log('c', 'lead', 't-design', '2026-11-03', 25),  // noviembre: 25 h → alerta (2 meses > 20 h)
  log('d', 'lead', 't-own', '2026-11-04', 30),     // su rol: no cuenta
  log('e', 'lead', 't-front', '2026-11-05', 8),    // rol afín: no cuenta
  log('f', 'colab', 't-front', '2026-11-06', 9)    // no es líder: no cuenta
];
const deps = {
  isLeader: (u: UserItem) => (u as any).accessLevel === 'leader',
  roleFit: (u: UserItem, role: string) => (u.officialRole === role ? 'own' : role === 'Front-End Dev' && u.officialRole === 'Product Lead' ? 'affine' : 'cover') as 'own' | 'affine' | 'cover',
  areaForRole: (role: string) => (role === 'Creative Designer' ? 'creativo' : role === 'Front-End Dev' ? 'producto' : null),
  hourlyCost: (u: UserItem) => (u.id === 'lead' ? 100_000 : null)
};

const cells = leaderRoleCoverage(tasks, logs, users, deps);
check('dos celdas (oct y nov, Creativo)', cells.length === 2, cells);
check('octubre 22 h', cells[0].month === '2026-10' && cells[0].hours === 22, cells[0]);
check('noviembre 25 h', cells[1].month === '2026-11' && cells[1].hours === 25, cells[1]);
check('costo de noviembre', cells[1].cost === 2_500_000, cells[1]);
check('rol cubierto', cells[1].roles['Creative Designer'] === 25, cells[1]);

const alerts = coverageAlerts(cells, '2026-11');
check('alerta en Creativo', alerts.length === 1 && alerts[0].area === 'creativo', alerts);
check('sin alerta con un solo mes', coverageAlerts(cells, '2026-10').length === 0);
check('sin alerta si un mes no pasa de 20 h', coverageAlerts(cells.map((c) => c.month === '2026-10' ? { ...c, hours: 20 } : c), '2026-11').length === 0);
check('meses hacia atrás cruzan el año', lastMonths('2027-01', 3).join(',') === '2026-11,2026-12,2027-01');

console.log(`roleCoverage: ${passed} pasaron, ${failed} fallaron`);
if (failed > 0) process.exit(1);
