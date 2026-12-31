import type { ProjectDependency, ProjectSummaryItem } from '../types';
import { followUpsOf, openInputs, withFollowUp, withReceived } from './clientInputs';

let failed = 0;
const check = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : `: ${JSON.stringify(got)} ≠ ${JSON.stringify(want)}`}`);
};
const dep = (id: string, o: Partial<ProjectDependency> = {}) =>
  ({ id, projectId: 'p', title: id, type: 'access', ownerType: 'client', followUpOwnerUserId: 'u', requestedAt: '2026-12-01', expectedDate: '2026-12-28', status: 'pending', blocking: true, ...o }) as ProjectDependency;
const project = (dependencies: ProjectDependency[]) => ({ id: 'p', name: 'P', dependencies }) as ProjectSummaryItem;
const get = (p: ProjectSummaryItem, id: string) => p.dependencies!.find((d) => d.id === id)!;

let p = project([dep('a', { followUpNotes: 'Se pidió por correo', lastFollowUpAt: '2026-12-20T10:00:00Z', followUpOwnerName: 'Catalina' }), dep('b')]);
p = withFollowUp(p, 'a', ' Prometió enviarlo mañana ', 'Paola', '2026-12-29T10:00:00Z');
p = withFollowUp(p, 'a', 'No contestó', 'Diego', '2026-12-30T10:00:00Z');
check('ninguna nota se pierde, la más reciente primero', followUpsOf(get(p, 'a')).map((n) => `${n.byName}: ${n.note}`), ['Diego: No contestó', 'Paola: Prometió enviarlo mañana', 'Catalina: Se pidió por correo']);
check('la última es la que ve el resto de ECO', get(p, 'a').followUpNotes, 'No contestó');
check('no toca los otros insumos', followUpsOf(get(p, 'b')), []);
p = withReceived(p, 'a', '2026-12-30T12:00:00Z');
check('recibido conserva las notas', [get(p, 'a').status, followUpsOf(get(p, 'a')).length], ['received', 3]);

const list = openInputs(project([
  dep('lejos', { expectedDate: '2027-01-20' }), dep('pronto', { expectedDate: '2027-01-04' }), dep('vencido'), dep('muy vencido', { expectedDate: '2026-12-10' }), dep('listo', { status: 'received' })
]), '2026-12-30');
check('por resolver: vencidos y los que vienen pronto', list.map((x) => [x.dep.id, x.daysLate, x.daysLeft]), [['muy vencido', 13, 0], ['vencido', 2, 0], ['pronto', 0, 2]]);

if (failed) { console.error(`${failed} fallas`); process.exit(1); }
console.log('clientInputs: todo bien');
